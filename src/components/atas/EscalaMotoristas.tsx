import { Fragment, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowLeftRight, CalendarDays, CalendarClock, Download, FileJson, Plus, RefreshCw, Save, Share2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { gerarPdfEscalaMotoristas } from "@/lib/escala-motoristas-pdf";

type Programacao = Tables<"escala_motoristas_programacoes">;
type Condutor = Tables<"escala_motoristas_condutores">;
type Unidade = Tables<"escala_motoristas_unidades">;
type Servico = Tables<"escala_motoristas_servicos">;
type Turno = "M" | "T";
type AtendimentoEscala = { unidade_id: string; servico_id: string };
type CelulaEscala = { atendimentos?: AtendimentoEscala[]; unidades?: string[]; servicos?: string[]; descricao: string };
type MotoristaEscala = {
  id: string;
  condutor_id: string;
  nome: string;
  veiculo: string;
  placa: string;
  ferias_inicio: string | null;
  ferias_fim: string | null;
  turnos: Record<string, CelulaEscala>;
};
type TarefaCobertura = {
  data: string;
  dia: number;
  turno: Turno;
  tarefas_transferidas: CelulaEscala;
  tarefas_do_substituto: CelulaEscala;
};
type FolgaProgramada = {
  id: string;
  motorista_id: string;
  motorista_nome: string;
  tipo: "solicitada" | "abonada";
  inicio: string;
  fim: string;
  periodo?: "integral" | "meio_periodo";
  turno_folga?: Turno | null;
  substituto_id: string;
  substituto_nome: string;
  veiculo_motorista: string;
  veiculo_substituto: string;
  observacao: string;
  coberturas: TarefaCobertura[];
};
type TransferenciaRegistro = {
  id: string;
  data: string;
  origem_id: string;
  origem_nome: string;
  destino_id: string;
  destino_nome: string;
  veiculo_origem: string;
  veiculo_destino: string;
  tarefas_transferidas: number;
  alerta_veiculo: boolean;
  escopo?: "escala" | "dia" | "periodo";
  data_inicio?: string | null;
  data_fim?: string | null;
  detalhes?: TarefaCobertura[];
};
type DadosEscala = {
  motoristas: MotoristaEscala[];
  folgas: FolgaProgramada[];
  transferencias: TransferenciaRegistro[];
};
type Lembrete = { titulo: string; texto: string };
type FeriasFormulario = { ativo: boolean; inicio: string; fim: string };
type VeiculoFormulario = { veiculo: string; placa: string };
type CelulaEmEdicao = { motoristaId: string; dia: number; turno: Turno };
type AnaliseVeiculo = { diferente: boolean; mensagem: string };

const DIAS = [
  { numero: 1, nome: "Segunda-feira" },
  { numero: 2, nome: "Terça-feira" },
  { numero: 3, nome: "Quarta-feira" },
  { numero: 4, nome: "Quinta-feira" },
  { numero: 5, nome: "Sexta-feira" },
] as const;
const TURNOS: Turno[] = ["M", "T"];
const OBSERVACAO_PADRAO = "Malotes: Passar na Farmácia segunda e terça para retirar malotes e levar para DRS.";
const LEMBRETES_PADRAO: Lembrete[] = [
  { titulo: "PARAFUSO 1", texto: "2ª e 4ª quartas-feiras do mês" },
  { titulo: "PARAFUSO 2", texto: "1ª e 3ª quartas-feiras do mês" },
  { titulo: "BARRA DO AZEITE", texto: "Saúde do Trabalhador até as 21h" },
];

function competenciaAtual() {
  const agora = new Date();
  return agora.getFullYear() + "-" + String(agora.getMonth() + 1).padStart(2, "0");
}
function competenciaNome(valor: string) {
  const partes = valor.split("-").map(Number);
  if (!partes[0] || !partes[1]) return valor;
  return new Date(partes[0], partes[1] - 1, 1, 12).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}
function ultimoDiaCompetencia(valor: string) {
  const partes = valor.split("-").map(Number);
  if (!partes[0] || !partes[1]) return valor + "-31";
  const ultimo = new Date(partes[0], partes[1], 0).getDate();
  return valor + "-" + String(ultimo).padStart(2, "0");
}

function dataHojeLocal(): string {
  const hoje = new Date();
  return hoje.getFullYear() + "-" +
    String(hoje.getMonth() + 1).padStart(2, "0") + "-" +
    String(hoje.getDate()).padStart(2, "0");
}

type StatusEscala = "vigente" | "programada" | "vencida";

function statusDaEscala(competencia: string): StatusEscala {
  const hoje = dataHojeLocal();
  if (hoje < competencia + "-01") return "programada";
  if (hoje > ultimoDiaCompetencia(competencia)) return "vencida";
  return "vigente";
}

function dataBR(valor: string | null | undefined) {
  if (!valor) return "—";
  const partes = valor.split("-");
  return partes.length === 3 ? partes[2] + "/" + partes[1] + "/" + partes[0] : valor;
}
function diasEntre(inicio: string, fim: string) {
  const a = new Date(inicio + "T12:00:00").getTime();
  const b = new Date(fim + "T12:00:00").getTime();
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 86_400_000) + 1 : 0;
}
function intervaloFeriasAlcancaCompetencia(inicio: string | null, fim: string | null, competencia: string) {
  if (!inicio || !fim || fim < inicio || !/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return false;
  return fim >= competencia + "-01" && inicio <= ultimoDiaCompetencia(competencia);
}
function chaveTurno(dia: number, turno: Turno) {
  return dia + "-" + turno;
}
function celulaVazia(): CelulaEscala {
  return { atendimentos: [], descricao: "" };
}
function normalizarAtendimentos(celula: CelulaEscala | undefined): AtendimentoEscala[] {
  if (!celula) return [];
  if (Array.isArray(celula.atendimentos)) return celula.atendimentos.map((item) => ({
    unidade_id: String(item.unidade_id ?? ""),
    servico_id: String(item.servico_id ?? ""),
  }));
  const unidades = Array.isArray(celula.unidades) ? celula.unidades : [];
  const servicos = Array.isArray(celula.servicos) ? celula.servicos : [];
  if (unidades.length === 1) return servicos.length
    ? servicos.map((servico_id) => ({ unidade_id: unidades[0] ?? "", servico_id }))
    : [{ unidade_id: unidades[0] ?? "", servico_id: "" }];
  if (servicos.length === 1) return unidades.map((unidade_id) => ({ unidade_id, servico_id: servicos[0] ?? "" }));
  if (unidades.length === servicos.length) return unidades.map((unidade_id, index) => ({ unidade_id, servico_id: servicos[index] ?? "" }));
  return Array.from({ length: Math.max(unidades.length, servicos.length) }, (_, index) => ({
    unidade_id: unidades[index] ?? "",
    servico_id: servicos[index] ?? "",
  }));
}
function normalizarTexto(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function competenciaAnterior(valor: string) {
  const partes = valor.split("-").map(Number);
  if (!partes[0] || !partes[1]) return "";
  const data = new Date(partes[0], partes[1] - 2, 1, 12);
  return data.getFullYear() + "-" + String(data.getMonth() + 1).padStart(2, "0");
}
function ehColetaDomiciliar(id: string, servicos: Servico[]) {
  return servicos.some((servico) => servico.id === id && normalizarTexto(servico.nome) === "coleta domiciliar");
}
function ehSecretariaSaude(unidade: Unidade) {
  return normalizarTexto(unidade.nome) === "secretaria de saude";
}
function celulaTemAtividade(celula: CelulaEscala | undefined) {
  return !!celula && (normalizarAtendimentos(celula).some((item) => item.unidade_id || item.servico_id) || !!celula.descricao.trim());
}
function clonarCelula(celula: CelulaEscala | undefined): CelulaEscala {
  if (!celula) return celulaVazia();
  return { atendimentos: normalizarAtendimentos(celula), descricao: String(celula.descricao ?? "") };
}
function capacidadeVeiculo(veiculo: string): number | null {
  const nome = normalizarTexto(veiculo);
  if (nome.includes("spin")) return 7;
  if (nome.includes("toro")) return 5;
  return null;
}
function analisarVeiculos(origem: MotoristaEscala, destino: MotoristaEscala): AnaliseVeiculo {
  const veiculoOrigem = origem.veiculo.trim() || "não informado";
  const veiculoDestino = destino.veiculo.trim() || "não informado";
  const diferentes = normalizarTexto(veiculoOrigem) !== normalizarTexto(veiculoDestino);
  if (!diferentes) return { diferente: false, mensagem: "" };
  const capacidadeOrigem = capacidadeVeiculo(veiculoOrigem);
  const capacidadeDestino = capacidadeVeiculo(veiculoDestino);
  const origemLabel = veiculoOrigem.toLocaleUpperCase("pt-BR") + (capacidadeOrigem ? " (" + capacidadeOrigem + " lugares)" : "");
  const destinoLabel = veiculoDestino.toLocaleUpperCase("pt-BR") + (capacidadeDestino ? " (" + capacidadeDestino + " lugares)" : "");
  const alertaCapacidade = capacidadeOrigem && capacidadeDestino && capacidadeDestino < capacidadeOrigem
    ? " O veículo de destino tem menor capacidade e poderá não comportar determinadas tarefas."
    : " Confira se o veículo de destino atende às necessidades das atividades transferidas.";
  return {
    diferente: true,
    mensagem: "Atenção: " + origem.nome + " utiliza " + origemLabel + " e " + destino.nome + " utiliza " + destinoLabel + "." + alertaCapacidade + " Deseja continuar?",
  };
}
function dadosDaProgramacao(valor: Json): DadosEscala {
  const dado = valor as unknown as Partial<DadosEscala>;
  if (!Array.isArray(dado.motoristas)) return { motoristas: [], folgas: [], transferencias: [] };
  const registro = dado as Partial<DadosEscala>;
  return {
    motoristas: dado.motoristas.map((motorista) => ({
      id: String(motorista.id ?? crypto.randomUUID()),
      condutor_id: String(motorista.condutor_id ?? ""),
      nome: String(motorista.nome ?? ""),
      veiculo: String(motorista.veiculo ?? ""),
      placa: String(motorista.placa ?? ""),
      ferias_inicio: motorista.ferias_inicio ?? null,
      ferias_fim: motorista.ferias_fim ?? null,
      turnos: motorista.turnos && typeof motorista.turnos === "object" ? Object.fromEntries(Object.entries(motorista.turnos).map(([key, celula]) => [key, clonarCelula(celula as CelulaEscala)])) : {},
    })),
    folgas: Array.isArray(registro.folgas) ? registro.folgas : [],
    transferencias: Array.isArray(registro.transferencias) ? registro.transferencias : [],
  };
}
function lembretesDaProgramacao(valor: Json): Lembrete[] {
  if (!Array.isArray(valor)) return LEMBRETES_PADRAO.map((item) => ({ ...item }));
  return valor.map((item) => {
    const lembrete = item as { titulo?: unknown; texto?: unknown };
    return { titulo: String(lembrete.titulo ?? ""), texto: String(lembrete.texto ?? "") };
  });
}
function textoDaCelula(celula: CelulaEscala | undefined, unidades: Unidade[], servicos: Servico[]) {
  if (!celula) return "";
  const linhas = normalizarAtendimentos(celula).map((atendimento) => {
    const unidade = unidades.find((item) => item.id === atendimento.unidade_id);
    const servico = servicos.find((item) => item.id === atendimento.servico_id);
    if (!unidade && !servico) return "";
    const nomeUnidade = unidade ? (ehSecretariaSaude(unidade) ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : unidade.nome) : "UNIDADE NÃO INFORMADA";
    return servico ? nomeUnidade + String.fromCharCode(10) + servico.nome : nomeUnidade;
  }).filter(Boolean);
  if (celula.descricao.trim()) linhas.push(celula.descricao.trim());
  return linhas.join(String.fromCharCode(10));
}
export function EscalaMotoristas({ onVoltar }: { onVoltar: () => void }) {
  const qc = useQueryClient();
  const [escalaAtiva, setEscalaAtiva] = useState<Programacao | null>(null);
  const [dados, setDados] = useState<DadosEscala>({ motoristas: [], folgas: [], transferencias: [] });
  const [observacoes, setObservacoes] = useState(OBSERVACAO_PADRAO);
  const [lembretes, setLembretes] = useState<Lembrete[]>(LEMBRETES_PADRAO.map((item) => ({ ...item })));
  const [dialogNova, setDialogNova] = useState(false);
  const [competencia, setCompetencia] = useState(competenciaAtual());
  const [temFerias, setTemFerias] = useState(false);
  const [feriasFormulario, setFeriasFormulario] = useState<Record<string, FeriasFormulario>>({});
  const [veiculosFormulario, setVeiculosFormulario] = useState<Record<string, VeiculoFormulario>>({});
  const [salvando, setSalvando] = useState(false);
  const [excluindoEscalaId, setExcluindoEscalaId] = useState<string | null>(null);
  const [dialogCompartilhar, setDialogCompartilhar] = useState(false);
  const [arquivoCompartilhar, setArquivoCompartilhar] = useState<File | null>(null);
  const [preparandoCompartilhamento, setPreparandoCompartilhamento] = useState(false);
  const [importandoEscala, setImportandoEscala] = useState(false);
  const inputImportacaoRef = useRef<HTMLInputElement>(null);
  const [temaPdf, setTemaPdf] = useState<"institucional" | "executivo" | "experimental">("institucional");
  const [celulaEmEdicao, setCelulaEmEdicao] = useState<CelulaEmEdicao | null>(null);
  const [rascunhoCelula, setRascunhoCelula] = useState<CelulaEscala>(celulaVazia());
  const [replicarAnterior, setReplicarAnterior] = useState(false);
  const [dialogTransferencia, setDialogTransferencia] = useState(false);
  const [origemTransferencia, setOrigemTransferencia] = useState("");
  const [destinoTransferencia, setDestinoTransferencia] = useState("");
  const [escopoTransferencia, setEscopoTransferencia] = useState<"escala" | "dia" | "periodo">("escala");
  const [dataTransferencia, setDataTransferencia] = useState("");
  const [inicioTransferencia, setInicioTransferencia] = useState("");
  const [fimTransferencia, setFimTransferencia] = useState("");
  const [confirmarRiscoTransferencia, setConfirmarRiscoTransferencia] = useState(false);
  const [dialogFolga, setDialogFolga] = useState(false);
  const [folgaMotoristaId, setFolgaMotoristaId] = useState("");
  const [folgaTipo, setFolgaTipo] = useState<"solicitada" | "abonada">("solicitada");
  const [folgaInicio, setFolgaInicio] = useState("");
  const [folgaFim, setFolgaFim] = useState("");
  const [folgaPeriodo, setFolgaPeriodo] = useState<"integral" | "meio_periodo">("integral");
  const [folgaTurno, setFolgaTurno] = useState<Turno>("M");
  const [folgaSubstitutoId, setFolgaSubstitutoId] = useState("");
  const [folgaObservacao, setFolgaObservacao] = useState("");
  const [confirmarRiscoFolga, setConfirmarRiscoFolga] = useState(false);

  const programacoesQ = useQuery({
    queryKey: ["escala-motoristas-programacoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_motoristas_programacoes").select("*").order("competencia", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const condutoresQ = useQuery({
    queryKey: ["escala-motoristas-condutores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_motoristas_condutores").select("*").eq("ativo", true).order("ordem").order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
  const unidadesQ = useQuery({
    queryKey: ["escala-motoristas-unidades"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_motoristas_unidades").select("*").eq("ativo", true).order("ordem").order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });
  const servicosQ = useQuery({
    queryKey: ["escala-motoristas-servicos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("escala_motoristas_servicos").select("*").eq("ativo", true).order("ordem").order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  const condutores = condutoresQ.data ?? [];
  const unidades = unidadesQ.data ?? [];
  const servicos = servicosQ.data ?? [];
  const carregandoCatalogos = condutoresQ.isLoading || unidadesQ.isLoading || servicosQ.isLoading;
  const erroCatalogos = condutoresQ.error ?? unidadesQ.error ?? servicosQ.error;
  const programacoes = useMemo(() => programacoesQ.data ?? [], [programacoesQ.data]);

  function feriasImportadasParaCompetencia(competenciaDestino: string): Record<string, FeriasFormulario> {
    const escalasAnteriores = [...programacoes]
      .filter((item) => item.competencia < competenciaDestino)
      .sort((a, b) => b.competencia.localeCompare(a.competencia));
    return Object.fromEntries(condutores.map((condutor) => {
      let intervalo: { inicio: string; fim: string } | null = null;
      for (const programacao of escalasAnteriores) {
        const motorista = dadosDaProgramacao(programacao.dados).motoristas.find((item) =>
          item.condutor_id === condutor.id || normalizarTexto(item.nome) === normalizarTexto(condutor.nome));
        if (motorista?.ferias_inicio && motorista.ferias_fim &&
            intervaloFeriasAlcancaCompetencia(motorista.ferias_inicio, motorista.ferias_fim, competenciaDestino)) {
          intervalo = { inicio: motorista.ferias_inicio, fim: motorista.ferias_fim };
          break;
        }
      }
      return [condutor.id, {
        ativo: !!intervalo,
        inicio: intervalo?.inicio ?? "",
        fim: intervalo?.fim ?? "",
      }];
    }));
  }

  const competenciaAnteriorSelecionada = competenciaAnterior(competencia);
  const escalaAnteriorDisponivel = programacoes.some((item) => item.competencia === competenciaAnteriorSelecionada);
  const motoristaOrigemTransferencia = dados.motoristas.find((item) => item.id === origemTransferencia) ?? null;
  const motoristaDestinoTransferencia = dados.motoristas.find((item) => item.id === destinoTransferencia) ?? null;
  const analiseTransferencia = motoristaOrigemTransferencia && motoristaDestinoTransferencia
    ? analisarVeiculos(motoristaOrigemTransferencia, motoristaDestinoTransferencia)
    : { diferente: false, mensagem: "" };
  const motoristaDaFolga = dados.motoristas.find((item) => item.id === folgaMotoristaId) ?? null;
  const substitutoDaFolga = dados.motoristas.find((item) => item.id === folgaSubstitutoId) ?? null;
  const analiseFolga = motoristaDaFolga && substitutoDaFolga
    ? analisarVeiculos(motoristaDaFolga, substitutoDaFolga)
    : { diferente: false, mensagem: "" };

  function abrirDialogNova() {
    const competenciaInicial = competenciaAtual();
    const feriasImportadas = feriasImportadasParaCompetencia(competenciaInicial);
    setReplicarAnterior(false);
    setCompetencia(competenciaInicial);
    setVeiculosFormulario(Object.fromEntries(condutores.map((condutor) => [
      condutor.id,
      { veiculo: condutor.veiculo_padrao ?? "", placa: condutor.placa_padrao ?? "" },
    ])));
    setFeriasFormulario(feriasImportadas);
    setTemFerias(Object.values(feriasImportadas).some((item) => item.ativo));
    setDialogNova(true);
  }

  function abrirProgramacao(programacao: Programacao) {
    setEscalaAtiva(programacao);
    setDados(dadosDaProgramacao(programacao.dados));
    setObservacoes(programacao.observacoes_gerais ?? OBSERVACAO_PADRAO);
    setLembretes(lembretesDaProgramacao(programacao.lembretes_operacionais));
    setCelulaEmEdicao(null);
  }

  function fecharEscala() {
    setEscalaAtiva(null);
    setCelulaEmEdicao(null);
  }

  function atualizarVeiculo(motoristaId: string, campo: "veiculo" | "placa", valor: string) {
    setDados((atual) => ({
      ...atual,
      motoristas: atual.motoristas.map((motorista) => motorista.id === motoristaId ? { ...motorista, [campo]: valor } : motorista),
    }));
  }

  function atualizarFerias(motoristaId: string, campo: "ferias_inicio" | "ferias_fim", valor: string) {
    setDados((atual) => ({
      ...atual,
      motoristas: atual.motoristas.map((motorista) => motorista.id === motoristaId ? { ...motorista, [campo]: valor || null } : motorista),
    }));
  }

  function abrirCelula(motorista: MotoristaEscala, dia: number, turno: Turno) {
    setCelulaEmEdicao({ motoristaId: motorista.id, dia, turno });
    let inicial = clonarCelula(motorista.turnos[chaveTurno(dia, turno)]);
    if (turno === "T" && inicial.atendimentos?.some((item) => ehColetaDomiciliar(item.servico_id, servicos))) {
      inicial.atendimentos = inicial.atendimentos.filter((item) => !ehColetaDomiciliar(item.servico_id, servicos));
      toast.warning("Coleta Domiciliar só pode ser programada no período da manhã. A seleção inválida foi removida desta edição.");
    }
    if (!inicial.atendimentos?.length) inicial.atendimentos = [{ unidade_id: "", servico_id: "" }];
    setRascunhoCelula(inicial);
  }

  function alternarItem(lista: string[], item: string) {
    return lista.includes(item) ? lista.filter((id) => id !== item) : [...lista, item];
  }

  function salvarCelula() {
    if (!celulaEmEdicao) return;
    const atendimentos = normalizarAtendimentos(rascunhoCelula);
    if (atendimentos.some((item) => !item.unidade_id && item.servico_id)) {
      toast.error("Selecione uma unidade para o serviço informado.");
      return;
    }
    // A unidade é obrigatória; o serviço é opcional.
    const validos = atendimentos.filter((item) => item.unidade_id);
    if (celulaEmEdicao.turno === "T" && validos.some((item) => ehColetaDomiciliar(item.servico_id, servicos))) {
      toast.error("Regra de bloqueio: Coleta Domiciliar só pode ser cadastrada no período da manhã.");
      return;
    }
    const celulaSalva: CelulaEscala = { atendimentos: validos, descricao: rascunhoCelula.descricao.trim() };
    const key = chaveTurno(celulaEmEdicao.dia, celulaEmEdicao.turno);
    setDados((atual) => ({
      ...atual,
      motoristas: atual.motoristas.map((motorista) => motorista.id === celulaEmEdicao.motoristaId
        ? { ...motorista, turnos: { ...motorista.turnos, [key]: celulaSalva } }
        : motorista),
    }));
    setCelulaEmEdicao(null);
  }

  function atualizarLembrete(index: number, campo: "titulo" | "texto", valor: string) {
    setLembretes((atuais) => atuais.map((item, i) => i === index ? { ...item, [campo]: valor } : item));
  }
  function adicionarLembrete() {
    setLembretes((atuais) => [...atuais, { titulo: "", texto: "" }]);
  }
  function removerLembrete(index: number) {
    setLembretes((atuais) => atuais.filter((_, i) => i !== index));
  }

  function validarFormularioNova() {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) {
      toast.error("Informe uma competência válida.");
      return false;
    }
    if (!condutores.length) {
      toast.error("Cadastre pelo menos um motorista antes de gerar a escala.");
      return false;
    }
    if (temFerias) {
      const selecionadas = Object.entries(feriasFormulario).filter(([, valor]) => valor.ativo);
      if (!selecionadas.length) {
        toast.error("Marque o motorista que estará em férias.");
        return false;
      }
      for (const [condutorId, valor] of selecionadas) {
        const nome = condutores.find((item) => item.id === condutorId)?.nome ?? "Motorista";
        if (!valor.inicio || !valor.fim || valor.fim < valor.inicio) {
          toast.error("Informe o intervalo completo de férias de " + nome + ".");
          return false;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valor.inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(valor.fim)) {
          toast.error("Informe datas válidas para o período de férias de " + nome + ".");
          return false;
        }
      }
    }
    return true;
  }

  async function criarEscala() {
    if (salvando || !validarFormularioNova()) return;
    const escalaAnterior = replicarAnterior
      ? programacoes.find((item) => item.competencia === competenciaAnteriorSelecionada) ?? null
      : null;
    if (replicarAnterior && !escalaAnterior) {
      toast.error("Não existe uma escala cadastrada para a competência anterior selecionada.");
      return;
    }
    const existente = programacoes.find((item) => item.competencia === competencia);
    if (existente) {
      setDialogNova(false);
      abrirProgramacao(existente);
      toast.info("Já existe uma escala para essa competência. Abrimos a programação cadastrada.");
      return;
    }
    setSalvando(true);
    try {
      const motoristas: MotoristaEscala[] = condutores.map((condutor) => {
        const veiculo = veiculosFormulario[condutor.id] ?? { veiculo: condutor.veiculo_padrao ?? "", placa: condutor.placa_padrao ?? "" };
        const ferias = feriasFormulario[condutor.id];
        const motoristaAnterior = escalaAnterior
          ? dadosDaProgramacao(escalaAnterior.dados).motoristas.find((item) =>
              item.condutor_id === condutor.id || normalizarTexto(item.nome) === normalizarTexto(condutor.nome))
          : undefined;
        const turnos: Record<string, CelulaEscala> = {};
        for (const dia of DIAS) {
          for (const turno of TURNOS) {
            const key = chaveTurno(dia.numero, turno);
            const anterior = motoristaAnterior?.turnos[key];
            const atendimentosReplicados = normalizarAtendimentos(anterior as CelulaEscala | undefined)
              .filter((item) => !(turno === "T" && ehColetaDomiciliar(item.servico_id, servicos)));
            turnos[key] = { atendimentos: atendimentosReplicados, descricao: anterior?.descricao ?? "" };
          }
        }
        return {
          id: crypto.randomUUID(),
          condutor_id: condutor.id,
          nome: condutor.nome,
          veiculo: veiculo.veiculo.trim(),
          placa: veiculo.placa.trim(),
          ferias_inicio: temFerias && ferias?.ativo ? ferias.inicio : null,
          ferias_fim: temFerias && ferias?.ativo ? ferias.fim : null,
          turnos,
        };
      });
      const novoDado: DadosEscala = { motoristas, folgas: [], transferencias: [] };
      const observacoesIniciais = escalaAnterior?.observacoes_gerais ?? OBSERVACAO_PADRAO;
      const lembretesIniciais = escalaAnterior
        ? lembretesDaProgramacao(escalaAnterior.lembretes_operacionais)
        : LEMBRETES_PADRAO;
      const { data, error } = await supabase.from("escala_motoristas_programacoes").insert({
        competencia,
        dados: novoDado as unknown as NonNullable<Json>,
        observacoes_gerais: observacoesIniciais,
        lembretes_operacionais: lembretesIniciais as unknown as NonNullable<Json>,
      }).select("*").single();
      if (error) {
        if (error.code === "23505") {
          const { data: concorrente } = await supabase.from("escala_motoristas_programacoes").select("*").eq("competencia", competencia).maybeSingle();
          if (concorrente) {
            setDialogNova(false);
            abrirProgramacao(concorrente);
            toast.info("A escala dessa competência foi criada em outra sessão. Abrimos a programação existente.");
            return;
          }
        }
        throw error;
      }
      setDialogNova(false);
      abrirProgramacao(data);
      await qc.invalidateQueries({ queryKey: ["escala-motoristas-programacoes"] });
      toast.success("Escala criada. Preencha a programação semanal e salve as alterações.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a escala.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEscala(): Promise<boolean> {
    if (!escalaAtiva || salvando) return false;
    const possuiColetaTarde = dados.motoristas.some((motorista) =>
      DIAS.some((dia) => normalizarAtendimentos(motorista.turnos[chaveTurno(dia.numero, "T")])
        .some((item) => ehColetaDomiciliar(item.servico_id, servicos))),
    );
    if (possuiColetaTarde) {
      toast.error("A escala contém Coleta Domiciliar no período da tarde. Corrija os lançamentos antes de salvar.");
      return false;
    }
    setSalvando(true);
    try {
      const { error } = await supabase.from("escala_motoristas_programacoes").update({
        dados: dados as unknown as NonNullable<Json>,
        observacoes_gerais: observacoes,
        lembretes_operacionais: lembretes as unknown as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      }).eq("id", escalaAtiva.id);
      if (error) throw error;
      setEscalaAtiva({
        ...escalaAtiva,
        dados: dados as unknown as NonNullable<Json>,
        observacoes_gerais: observacoes,
        lembretes_operacionais: lembretes as unknown as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      });
      await qc.invalidateQueries({ queryKey: ["escala-motoristas-programacoes"] });
      toast.success("Escala salva com sucesso.");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a escala.");
      return false;
    } finally {
      setSalvando(false);
    }
  }


  function abrirDialogTransferencia() {
    setOrigemTransferencia(dados.motoristas[0]?.id ?? "");
    setDestinoTransferencia(dados.motoristas[1]?.id ?? "");
    const inicioMes = escalaAtiva?.competencia ? escalaAtiva.competencia + "-01" : "";
    const fimMes = escalaAtiva?.competencia ? ultimoDiaCompetencia(escalaAtiva.competencia) : "";
    setEscopoTransferencia("escala");
    setDataTransferencia(inicioMes);
    setInicioTransferencia(inicioMes);
    setFimTransferencia(fimMes);
    setConfirmarRiscoTransferencia(false);
    setDialogTransferencia(true);
  }

  function contarCelulasComAtividades(motorista: MotoristaEscala) {
    return DIAS.reduce((total, dia) => total + TURNOS.filter((turno) =>
      celulaTemAtividade(motorista.turnos[chaveTurno(dia.numero, turno)]),
    ).length, 0);
  }

  function datasAlvoTransferencia(): string[] | null {
    if (!escalaAtiva || escopoTransferencia === "escala") return [];
    const competencia = escalaAtiva.competencia;
    const primeiroDia = competencia + "-01";
    const ultimoDia = ultimoDiaCompetencia(competencia);
    const inicio = escopoTransferencia === "dia" ? dataTransferencia : inicioTransferencia;
    const fim = escopoTransferencia === "dia" ? dataTransferencia : fimTransferencia;

    if (!inicio || !fim || inicio < primeiroDia || inicio > ultimoDia || fim < primeiroDia || fim > ultimoDia || fim < inicio) {
      toast.error("Informe uma data ou período válido dentro da competência da escala.");
      return null;
    }
    if (escopoTransferencia === "dia") {
      const weekday = new Date(inicio + "T12:00:00").getDay();
      if (weekday < 1 || weekday > 5) {
        toast.error("A grade semanal contempla de segunda a sexta-feira. Selecione um dia útil.");
        return null;
      }
      return [inicio];
    }

    const datas: string[] = [];
    const cursor = new Date(inicio + "T12:00:00");
    const limite = new Date(fim + "T12:00:00");
    while (cursor <= limite) {
      const weekday = cursor.getDay();
      if (weekday >= 1 && weekday <= 5) {
        datas.push(
          cursor.getFullYear() + "-" +
          String(cursor.getMonth() + 1).padStart(2, "0") + "-" +
          String(cursor.getDate()).padStart(2, "0"),
        );
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    if (!datas.length) {
      toast.error("O período selecionado não contém dias úteis para transferir.");
      return null;
    }
    return datas;
  }

  function contarCelulasNoEscopo(motorista: MotoristaEscala): number {
    if (escopoTransferencia === "escala") return contarCelulasComAtividades(motorista);
    const datas = datasAlvoTransferencia();
    if (!datas) return 0;
    return datas.reduce((total, data) => {
      const weekday = new Date(data + "T12:00:00").getDay();
      return total + TURNOS.filter((turno) =>
        celulaTemAtividade(motorista.turnos[chaveTurno(weekday, turno)]),
      ).length;
    }, 0);
  }

  function executarTransferencia() {
    const origem = dados.motoristas.find((item) => item.id === origemTransferencia);
    const destino = dados.motoristas.find((item) => item.id === destinoTransferencia);
    if (!origem || !destino || origem.id === destino.id) {
      toast.error("Selecione dois motoristas diferentes.");
      return;
    }
    const analise = analisarVeiculos(origem, destino);
    if (analise.diferente && !confirmarRiscoTransferencia) {
      toast.error("Confirme que deseja prosseguir mesmo com veículos diferentes.");
      return;
    }

    let quantidade = 0;
    let turnosOrigem = { ...origem.turnos };
    let turnosDestino = { ...destino.turnos };
    let detalhes: TarefaCobertura[] = [];
    let datas: string[] = [];

    if (escopoTransferencia === "escala") {
      quantidade = contarCelulasComAtividades(origem);
      if (!quantidade) {
        toast.warning("O motorista selecionado não possui tarefas cadastradas para transferir.");
        return;
      }
      for (const dia of DIAS) {
        for (const turno of TURNOS) {
          const key = chaveTurno(dia.numero, turno);
          const tarefasOrigem = clonarCelula(turnosOrigem[key]);
          if (!celulaTemAtividade(tarefasOrigem)) continue;
          const tarefasDestino = clonarCelula(turnosDestino[key]);
          const atendimentosUnificados = [...normalizarAtendimentos(tarefasDestino), ...normalizarAtendimentos(tarefasOrigem)];
          const atendimentosUnicos = atendimentosUnificados.filter((item, index, lista) =>
            lista.findIndex((outro) => outro.unidade_id === item.unidade_id && outro.servico_id === item.servico_id) === index);
          turnosDestino[key] = {
            atendimentos: atendimentosUnicos,
            descricao: [tarefasDestino.descricao.trim(), tarefasOrigem.descricao.trim()].filter(Boolean).join(" | "),
          };
          turnosOrigem[key] = celulaVazia();
        }
      }
    } else {
      const datasSelecionadas = datasAlvoTransferencia();
      if (!datasSelecionadas) return;
      datas = datasSelecionadas;
      for (const data of datasSelecionadas) {
        const dia = new Date(data + "T12:00:00").getDay();
        for (const turno of (turnoSelecionado ? [turnoSelecionado] : TURNOS)) {
          const key = chaveTurno(dia, turno);
          const tarefasOrigem = clonarCelula(origem.turnos[key]);
          if (!celulaTemAtividade(tarefasOrigem)) continue;
          detalhes.push({
            data,
            dia,
            turno,
            tarefas_transferidas: tarefasOrigem,
            tarefas_do_substituto: clonarCelula(destino.turnos[key]),
          });
        }
      }
      quantidade = detalhes.length;
      if (!quantidade) {
        toast.warning("Não há tarefas na escala do motorista de origem para as datas selecionadas.");
        return;
      }
      // Transferências pontuais são exceções por data: não alteram a rotina semanal recorrente.
    }

    const registro: TransferenciaRegistro = {
      id: crypto.randomUUID(),
      data: new Date().toISOString(),
      origem_id: origem.id,
      origem_nome: origem.nome,
      destino_id: destino.id,
      destino_nome: destino.nome,
      veiculo_origem: origem.veiculo,
      veiculo_destino: destino.veiculo,
      tarefas_transferidas: quantidade,
      alerta_veiculo: analise.diferente,
      escopo: escopoTransferencia,
      data_inicio: escopoTransferencia === "escala" ? null : datas[0] ?? null,
      data_fim: escopoTransferencia === "escala" ? null : datas[datas.length - 1] ?? null,
      detalhes,
    };

    setDados((atual) => ({
      ...atual,
      motoristas: atual.motoristas.map((item) => {
        if (escopoTransferencia !== "escala") return item;
        if (item.id === origem.id) return { ...item, turnos: turnosOrigem };
        if (item.id === destino.id) return { ...item, turnos: turnosDestino };
        return item;
      }),
      transferencias: [...(atual.transferencias ?? []), registro],
    }));
    setDialogTransferencia(false);
    setConfirmarRiscoTransferencia(false);
    const resumoEscopo = escopoTransferencia === "escala"
      ? "da escala inteira"
      : escopoTransferencia === "dia"
        ? "do dia " + dataBR(datas[0])
        : "do período de " + dataBR(datas[0]) + " a " + dataBR(datas[datas.length - 1]);
    toast.success(quantidade + " turno(s) com tarefas " + resumoEscopo + " registrados para " + destino.nome + ". Salve a escala para confirmar.");
  }

  function abrirDialogFolga() {
    setFolgaMotoristaId(dados.motoristas[0]?.id ?? "");
    setFolgaSubstitutoId(dados.motoristas[1]?.id ?? "");
    setFolgaTipo("solicitada");
    setFolgaInicio(escalaAtiva?.competencia ? escalaAtiva.competencia + "-01" : "");
    setFolgaFim(escalaAtiva?.competencia ? ultimoDiaCompetencia(escalaAtiva.competencia) : "");
    setFolgaPeriodo("integral");
    setFolgaTurno("M");
    setFolgaObservacao("");
    setConfirmarRiscoFolga(false);
    setDialogFolga(true);
  }

  function clonarTarefasDia(motorista: MotoristaEscala, substituto: MotoristaEscala, inicio: string, fim: string, turnoSelecionado?: Turno): TarefaCobertura[] {
    const tarefas: TarefaCobertura[] = [];
    const cursor = new Date(inicio + "T12:00:00");
    const limite = new Date(fim + "T12:00:00");
    while (cursor <= limite) {
      const dia = cursor.getDay();
      if (dia >= 1 && dia <= 5) {
        const data = cursor.getFullYear() + "-" + String(cursor.getMonth() + 1).padStart(2, "0") + "-" + String(cursor.getDate()).padStart(2, "0");
        for (const turno of TURNOS) {
          const key = chaveTurno(dia, turno);
          const tarefasOrigem = clonarCelula(motorista.turnos[key]);
          if (!celulaTemAtividade(tarefasOrigem)) continue;
          tarefas.push({
            data,
            dia,
            turno,
            tarefas_transferidas: tarefasOrigem,
            tarefas_do_substituto: clonarCelula(substituto.turnos[key]),
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return tarefas;
  }

  function salvarFolgaProgramada() {
    if (!motoristaDaFolga || !substitutoDaFolga) {
      toast.error("Selecione o motorista e o profissional que fará a cobertura.");
      return;
    }
    if (motoristaDaFolga.id === substitutoDaFolga.id) {
      toast.error("O motorista de cobertura deve ser diferente do profissional afastado.");
      return;
    }
    if (!folgaInicio || !folgaFim || folgaFim < folgaInicio) {
      toast.error("Informe um intervalo válido para a folga.");
      return;
    }
    if (!folgaInicio.startsWith(escalaAtiva!.competencia) || !folgaFim.startsWith(escalaAtiva!.competencia)) {
      toast.error("O período da folga deve estar dentro da competência da escala.");
      return;
    }
    if (analiseFolga.diferente && !confirmarRiscoFolga) {
      toast.error("Confirme a cobertura mesmo com veículos diferentes.");
      return;
    }
    const conflitoFerias = [motoristaDaFolga, substitutoDaFolga].some((motorista) =>
      motorista.ferias_inicio && motorista.ferias_fim &&
      folgaInicio <= motorista.ferias_fim && folgaFim >= motorista.ferias_inicio,
    );
    if (conflitoFerias) {
      toast.error("Um dos motoristas selecionados possui férias que coincidem com o período da folga.");
      return;
    }
    const conflitoFolgaExistente = (dados.folgas ?? []).some((item) => {
      const datasSobrepostas = folgaInicio <= item.fim && folgaFim >= item.inicio;
      const motoristaJaEnvolvido = [motoristaDaFolga.id, substitutoDaFolga.id].some((id) =>
        item.motorista_id === id || item.substituto_id === id,
      );
      const periodoExistente = item.periodo ?? "integral";
      const conflitoDeTurno = folgaPeriodo === "integral"
        || periodoExistente === "integral"
        || folgaTurno === (item.turno_folga ?? "M");
      return datasSobrepostas && motoristaJaEnvolvido && conflitoDeTurno;
    });
    if (conflitoFolgaExistente) {
      toast.error("Um dos motoristas já está envolvido em outra folga ou cobertura nesse intervalo. Verifique os registros existentes.");
      return;
    }
    const coberturas = clonarTarefasDia(
      motoristaDaFolga,
      substitutoDaFolga,
      folgaInicio,
      folgaFim,
      folgaPeriodo === "meio_periodo" ? folgaTurno : undefined,
    );
    const registro: FolgaProgramada = {
      id: crypto.randomUUID(),
      motorista_id: motoristaDaFolga.id,
      motorista_nome: motoristaDaFolga.nome,
      tipo: folgaTipo,
      inicio: folgaInicio,
      fim: folgaFim,
      periodo: folgaPeriodo,
      turno_folga: folgaPeriodo === "meio_periodo" ? folgaTurno : null,
      substituto_id: substitutoDaFolga.id,
      substituto_nome: substitutoDaFolga.nome,
      veiculo_motorista: motoristaDaFolga.veiculo,
      veiculo_substituto: substitutoDaFolga.veiculo,
      observacao: folgaObservacao.trim(),
      coberturas,
    };
    setDados((atual) => ({ ...atual, folgas: [...(atual.folgas ?? []), registro] }));
    setDialogFolga(false);
    setConfirmarRiscoFolga(false);
    toast.success("Folga registrada e tarefas da escala vinculadas à cobertura. Salve a escala para confirmar.");
  }

  function removerFolga(id: string) {
    setDados((atual) => ({ ...atual, folgas: (atual.folgas ?? []).filter((item) => item.id !== id) }));
    toast.success("Registro de folga removido. Salve a escala para confirmar.");
  }

  async function criarArquivoPdfEscala(): Promise<File | null> {
    if (!escalaAtiva || salvando) return null;
    if (!(await salvarEscala())) return null;

    const bytes = await gerarPdfEscalaMotoristas({
      competencia: escalaAtiva.competencia,
      motoristas: dados.motoristas,
      unidades,
      servicos,
      observacoes_gerais: observacoes,
      lembretes_operacionais: lembretes,
      folgas: dados.folgas ?? [],
      transferencias: dados.transferencias ?? [],
      tema: temaPdf,
    });
    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
    return new File([blob], "Escala_Motoristas_" + escalaAtiva.competencia + ".pdf", { type: "application/pdf" });
  }

  function baixarArquivoPdf(arquivo: File) {
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = arquivo.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }



  type PacoteEscala = {
    formato: "cajati-escala-motoristas"; versao: 1; exportado_em: string; competencia: string;
    observacoes_gerais: string; lembretes_operacionais: Lembrete[];
    catalogos: { condutores: Array<{ nome: string; veiculo_padrao: string; placa_padrao: string; ordem: number }>; unidades: Array<{ nome: string; ordem: number }>; servicos: Array<{ nome: string; sigla: string; ordem: number }> };
    dados: { motoristas: Array<Record<string, unknown>>; folgas: FolgaProgramada[]; transferencias: TransferenciaRegistro[] };
  };
  function siglaImportada(nome: string) { return nome.split(/\s+/).filter(Boolean).map((parte) => parte[0]).join("").toLocaleUpperCase("pt-BR").slice(0, 12) || "S/S"; }
  function celulaParaPacote(celula: CelulaEscala | undefined): Record<string, unknown> {
    return { atendimentos: normalizarAtendimentos(celula).map((item) => ({
      unidade_nome: unidades.find((unidade) => unidade.id === item.unidade_id)?.nome ?? "",
      servico_nome: servicos.find((servico) => servico.id === item.servico_id)?.nome ?? "",
    })), descricao: celula?.descricao ?? "" };
  }
  function pacoteParaCelula(valor: unknown, mapaUnidades: Map<string, string>, mapaServicos: Map<string, string>): CelulaEscala {
    const celula = (valor && typeof valor === "object" ? valor : {}) as { atendimentos?: Array<{ unidade_nome?: string; servico_nome?: string }>; descricao?: string };
    return { atendimentos: (celula.atendimentos ?? []).map((item) => ({
      unidade_id: mapaUnidades.get(normalizarTexto(item.unidade_nome ?? "")) ?? "",
      servico_id: item.servico_nome ? (mapaServicos.get(normalizarTexto(item.servico_nome)) ?? "") : "",
    })).filter((item) => item.unidade_id || item.servico_id), descricao: String(celula.descricao ?? "") };
  }
  function criarPacoteEscala(): PacoteEscala {
    if (!escalaAtiva) throw new Error("Abra uma escala antes de exportar.");
    const motoristas = dados.motoristas.map((motorista) => ({
      origem_id: motorista.id, nome: motorista.nome, veiculo: motorista.veiculo, placa: motorista.placa,
      ferias_inicio: motorista.ferias_inicio, ferias_fim: motorista.ferias_fim,
      turnos: Object.fromEntries(Object.entries(motorista.turnos ?? {}).map(([chave, celula]) => [chave, celulaParaPacote(celula)])),
    }));
    const converterCoberturas = (coberturas: TarefaCobertura[]) => coberturas.map((cobertura) => ({
      ...cobertura, tarefas_transferidas: celulaParaPacote(cobertura.tarefas_transferidas) as unknown as CelulaEscala,
      tarefas_do_substituto: celulaParaPacote(cobertura.tarefas_do_substituto) as unknown as CelulaEscala,
    }));
    return {
      formato: "cajati-escala-motoristas", versao: 1, exportado_em: new Date().toISOString(),
      competencia: escalaAtiva.competencia, observacoes_gerais: observacoes, lembretes_operacionais: lembretes,
      catalogos: {
        condutores: motoristas.map((item, ordem) => ({ nome: String(item.nome), veiculo_padrao: String(item.veiculo ?? ""), placa_padrao: String(item.placa ?? ""), ordem: ordem + 1 })),
        unidades: unidades.map((item, ordem) => ({ nome: item.nome, ordem: item.ordem ?? ordem + 1 })),
        servicos: servicos.map((item, ordem) => ({ nome: item.nome, sigla: item.sigla, ordem: item.ordem ?? ordem + 1 })),
      },
      dados: {
        motoristas,
        folgas: (dados.folgas ?? []).map((folga) => ({ ...folga, motorista_id: "", substituto_id: "", coberturas: converterCoberturas(folga.coberturas) as unknown as TarefaCobertura[] })),
        transferencias: (dados.transferencias ?? []).map((item) => ({ ...item, origem_id: "", destino_id: "", detalhes: (item.detalhes ?? []).map((detalhe) => ({ ...detalhe, tarefas_transferidas: celulaParaPacote(detalhe.tarefas_transferidas) as unknown as CelulaEscala, tarefas_do_substituto: celulaParaPacote(detalhe.tarefas_do_substituto) as unknown as CelulaEscala })) })),
      },
    };
  }
  function exportarEscala() {
    try {
      const pacote = criarPacoteEscala();
      const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob); const link = document.createElement("a");
      link.href = url; link.download = "Escala_Motoristas_" + pacote.competencia + ".json";
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      toast.success("Arquivo portátil da escala exportado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível exportar a escala."); }
  }
  async function importarEscalaArquivo(arquivo: File | null) {
    if (!arquivo || importandoEscala) return;
    setImportandoEscala(true);
    try {
      const pacote = JSON.parse(await arquivo.text()) as PacoteEscala;
      if (pacote.formato !== "cajati-escala-motoristas" || pacote.versao !== 1 ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(pacote.competencia) ||
        !Array.isArray(pacote.dados?.motoristas) || !pacote.catalogos) {
        throw new Error("O arquivo não é uma exportação válida de Escala dos Motoristas.");
      }
      const competenciaImportada = pacote.competencia;
      const existente = programacoes.find((item) => item.competencia === competenciaImportada);
      const pergunta = existente
        ? "Já existe uma escala para " + competenciaNome(competenciaImportada) + ". Deseja substituí-la integralmente?"
        : "A escala de " + competenciaNome(competenciaImportada) + " será criada neste banco. Deseja continuar?";
      if (!window.confirm(pergunta)) return;
      const [cq, uq, sq] = await Promise.all([
        supabase.from("escala_motoristas_condutores").select("*"),
        supabase.from("escala_motoristas_unidades").select("*"),
        supabase.from("escala_motoristas_servicos").select("*"),
      ]);
      if (cq.error) throw cq.error; if (uq.error) throw uq.error; if (sq.error) throw sq.error;
      const condutorPorNome = new Map<string, NonNullable<typeof cq.data>[number]>((cq.data ?? []).map((item) => [normalizarTexto(item.nome), item]));
      const unidadePorNome = new Map<string, NonNullable<typeof uq.data>[number]>((uq.data ?? []).map((item) => [normalizarTexto(item.nome), item]));
      const servicoPorNome = new Map<string, NonNullable<typeof sq.data>[number]>((sq.data ?? []).map((item) => [normalizarTexto(item.nome), item]));
      for (const [i, item] of pacote.catalogos.condutores.entries()) {
        if (condutorPorNome.has(normalizarTexto(item.nome))) continue;
        const { data, error } = await supabase.from("escala_motoristas_condutores").insert({
          nome: item.nome, veiculo_padrao: item.veiculo_padrao || null, placa_padrao: item.placa_padrao || null, ordem: item.ordem ?? i + 1, ativo: true,
        }).select("*").single();
        if (error) throw new Error("Falha ao criar motorista " + item.nome + ". A criação de cadastros exige permissão administrativa. " + error.message);
        condutorPorNome.set(normalizarTexto(data.nome), data);
      }
      for (const [i, item] of pacote.catalogos.unidades.entries()) {
        if (unidadePorNome.has(normalizarTexto(item.nome))) continue;
        const { data, error } = await supabase.from("escala_motoristas_unidades").insert({ nome: item.nome, ordem: item.ordem ?? i + 1, ativo: true }).select("*").single();
        if (error) throw new Error("Falha ao criar unidade " + item.nome + ". A criação de cadastros exige permissão administrativa. " + error.message);
        unidadePorNome.set(normalizarTexto(data.nome), data);
      }
      for (const [i, item] of pacote.catalogos.servicos.entries()) {
        if (servicoPorNome.has(normalizarTexto(item.nome))) continue;
        const { data, error } = await supabase.from("escala_motoristas_servicos").insert({
          nome: item.nome, sigla: item.sigla || siglaImportada(item.nome), ordem: item.ordem ?? i + 1, ativo: true,
        }).select("*").single();
        if (error) throw new Error("Falha ao criar serviço " + item.nome + ". A criação de cadastros exige permissão administrativa. " + error.message);
        servicoPorNome.set(normalizarTexto(data.nome), data);
      }
      const mapaUnidades = new Map<string, string>([...unidadePorNome].map(([nome, item]) => [nome, item.id]));
      const mapaServicos = new Map<string, string>([...servicoPorNome].map(([nome, item]) => [nome, item.id]));
      const motoristasImportados: MotoristaEscala[] = pacote.dados.motoristas.map((registro) => {
        const item = registro as { nome: string; veiculo?: string; placa?: string; ferias_inicio?: string | null; ferias_fim?: string | null; turnos?: Record<string, unknown> };
        const cadastro = condutorPorNome.get(normalizarTexto(item.nome));
        if (!cadastro) throw new Error("Motorista não encontrado: " + item.nome);
        return {
          id: crypto.randomUUID(), condutor_id: cadastro.id, nome: cadastro.nome,
          veiculo: String(item.veiculo ?? cadastro.veiculo_padrao ?? ""), placa: String(item.placa ?? cadastro.placa_padrao ?? ""),
          ferias_inicio: item.ferias_inicio ?? null, ferias_fim: item.ferias_fim ?? null,
          turnos: Object.fromEntries(Object.entries(item.turnos ?? {}).map(([key, value]) => [key, pacoteParaCelula(value, mapaUnidades, mapaServicos)])),
        };
      });
      const porNome = new Map(motoristasImportados.map((item) => [normalizarTexto(item.nome), item.id]));
      const folgasImportadas = (pacote.dados.folgas ?? []).map((item) => ({
        ...item, id: crypto.randomUUID(),
        motorista_id: porNome.get(normalizarTexto(item.motorista_nome)) ?? "",
        substituto_id: porNome.get(normalizarTexto(item.substituto_nome)) ?? "",
        coberturas: (item.coberturas ?? []).map((c) => ({
          ...c, tarefas_transferidas: pacoteParaCelula(c.tarefas_transferidas, mapaUnidades, mapaServicos),
          tarefas_do_substituto: pacoteParaCelula(c.tarefas_do_substituto, mapaUnidades, mapaServicos),
        })),
      }));
      const transferenciasImportadas = (pacote.dados.transferencias ?? []).map((item) => ({
        ...item, id: crypto.randomUUID(),
        origem_id: porNome.get(normalizarTexto(item.origem_nome)) ?? "",
        destino_id: porNome.get(normalizarTexto(item.destino_nome)) ?? "",
        detalhes: (item.detalhes ?? []).map((c) => ({
          ...c, tarefas_transferidas: pacoteParaCelula(c.tarefas_transferidas, mapaUnidades, mapaServicos),
          tarefas_do_substituto: pacoteParaCelula(c.tarefas_do_substituto, mapaUnidades, mapaServicos),
        })),
      }));
      const novosDados: DadosEscala = { motoristas: motoristasImportados, folgas: folgasImportadas, transferencias: transferenciasImportadas };
      const { data: salva, error } = await supabase.from("escala_motoristas_programacoes").upsert({
        competencia: competenciaImportada, dados: novosDados as unknown as NonNullable<Json>,
        observacoes_gerais: pacote.observacoes_gerais ?? OBSERVACAO_PADRAO,
        lembretes_operacionais: (pacote.lembretes_operacionais ?? LEMBRETES_PADRAO) as unknown as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      }, { onConflict: "competencia" }).select("*").single();
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["escala-motoristas-programacoes"] });
      abrirProgramacao(salva);
      toast.success("Escala importada. Cadastros ausentes foram criados e vinculados pelo nome.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível importar a escala."); }
    finally { setImportandoEscala(false); if (inputImportacaoRef.current) inputImportacaoRef.current.value = ""; }
  }

  async function excluirEscala(programacao: Programacao) {
    if (excluindoEscalaId) return;
    const competenciaFormatada = competenciaNome(programacao.competencia);
    const confirmar = window.confirm(
      "Deseja realmente excluir a escala de " + competenciaFormatada +
      "? Esta ação não pode ser desfeita e removerá toda a programação dessa competência."
    );
    if (!confirmar) return;

    setExcluindoEscalaId(programacao.id);
    try {
      const { error } = await supabase
        .from("escala_motoristas_programacoes")
        .delete()
        .eq("id", programacao.id);
      if (error) throw error;

      await qc.invalidateQueries({ queryKey: ["escala-motoristas-programacoes"] });
      toast.success("Escala de " + competenciaFormatada + " excluída.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir a escala.");
    } finally {
      setExcluindoEscalaId(null);
    }
  }

  async function baixarPdf() {
    try {
      const arquivo = await criarArquivoPdfEscala();
      if (!arquivo) return;
      baixarArquivoPdf(arquivo);
      toast.success("PDF da escala gerado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o PDF.");
    }
  }

  function navegadorCompartilhaArquivo(arquivo: File | null): boolean {
    return !!arquivo
      && typeof navigator !== "undefined"
      && typeof navigator.share === "function"
      && typeof navigator.canShare === "function"
      && navigator.canShare({ files: [arquivo] });
  }

  async function prepararCompartilhamento() {
    if (!escalaAtiva || salvando || preparandoCompartilhamento) return;
    setPreparandoCompartilhamento(true);
    try {
      const arquivo = await criarArquivoPdfEscala();
      if (!arquivo) return;
      setArquivoCompartilhar(arquivo);
      setDialogCompartilhar(true);
      toast.success("PDF da escala preparado. Escolha como deseja compartilhá-lo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível preparar o PDF da escala.");
    } finally {
      setPreparandoCompartilhamento(false);
    }
  }

  function compartilharArquivoPreparado() {
    const arquivo = arquivoCompartilhar;
    if (!arquivo || !escalaAtiva) return;

    const titulo = "Escala dos Motoristas - " + competenciaNome(escalaAtiva.competencia);
    const mensagem = "Segue a escala dos motoristas referente a " + competenciaNome(escalaAtiva.competencia) + ".";

    if (navegadorCompartilhaArquivo(arquivo)) {
      // A chamada precisa acontecer diretamente no clique deste botão:
      // não inserir await, timer ou outra operação assíncrona antes de navigator.share().
      void navigator.share({ files: [arquivo], title: titulo, text: mensagem })
        .then(() => {
          setDialogCompartilhar(false);
          setArquivoCompartilhar(null);
          toast.success("Compartilhamento concluído.");
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          toast.error(error instanceof Error ? error.message : "Não foi possível compartilhar a escala.");
        });
      return;
    }

    baixarEabrirWhatsApp(arquivo, mensagem);
  }

  function baixarEabrirWhatsApp(arquivo: File, mensagem: string) {
    baixarArquivoPdf(arquivo);
    const textoWhatsApp = mensagem + " O PDF da escala foi baixado; anexe-o nesta conversa antes de enviar.";
    const urlWhatsApp = "https://wa.me/?text=" + encodeURIComponent(textoWhatsApp);
    const janela = window.open(urlWhatsApp, "_blank");
    if (janela) janela.opener = null;
    else window.location.href = urlWhatsApp;
    setDialogCompartilhar(false);
    setArquivoCompartilhar(null);
    toast.info("PDF baixado. Anexe o arquivo na conversa do WhatsApp antes de enviar.");
  }

  const tituloCelula = celulaEmEdicao
    ? (dados.motoristas.find((item) => item.id === celulaEmEdicao.motoristaId)?.nome ?? "Motorista") +
      " - " + (DIAS[celulaEmEdicao.dia - 1]?.nome ?? "") + " - " +
      (celulaEmEdicao.turno === "M" ? "Manhã" : "Tarde")
    : "";

  if (!escalaAtiva) {
    return (
      <section className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Button variant="ghost" size="sm" className="mb-3 -ml-2" onClick={onVoltar}>
              <ArrowLeft className="h-4 w-4" /> Voltar ao painel inicial
            </Button>
            <div className="app-eyebrow">ATENÇÃO BÁSICA · TRANSPORTE SANITÁRIO</div>
            <h2 className="app-page-title flex items-center gap-2"><CalendarDays className="h-6 w-6" /> Escala dos Motoristas</h2>
            <p className="text-sm text-muted-foreground">Crie, edite e gere o PDF da programação semanal por competência.</p>
          </div>
          <input ref={inputImportacaoRef} type="file" accept=".json,application/json" className="hidden" onChange={(event) => void importarEscalaArquivo(event.target.files?.[0] ?? null)} />
          <Button type="button" variant="outline" onClick={() => inputImportacaoRef.current?.click()} disabled={carregandoCatalogos || importandoEscala}>
            <Upload className="h-4 w-4" /> {importandoEscala ? "Importando..." : "Importar escala"}
          </Button>
          <Button onClick={abrirDialogNova} disabled={carregandoCatalogos || programacoesQ.isLoading}>
            <Plus className="h-4 w-4" /> Gerar escala
          </Button>
        </div>

        {erroCatalogos && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            Não foi possível carregar os cadastros da escala. {erroCatalogos instanceof Error ? erroCatalogos.message : ""}
          </div>
        )}
        {programacoesQ.isLoading ? (
          <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando escalas...</div>
        ) : programacoesQ.isError ? (
          <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">
            Não foi possível carregar as escalas. {programacoesQ.error instanceof Error ? programacoesQ.error.message : ""}
          </div>
        ) : programacoes.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-10 text-center">
            <CalendarDays className="mx-auto h-10 w-10 text-muted-foreground" />
            <h3 className="mt-3 font-semibold">Nenhuma escala cadastrada</h3>
            <p className="mt-1 text-sm text-muted-foreground">Clique em "Gerar escala" para criar a primeira programação mensal.</p>
            <Button className="mt-5" onClick={abrirDialogNova} disabled={carregandoCatalogos}>
              <Plus className="h-4 w-4" /> Gerar primeira escala
            </Button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {programacoes.map((programacao) => {
              const status = statusDaEscala(programacao.competencia);
              const vigente = status === "vigente";
              const vencida = status === "vencida";
              return (
                <article
                  key={programacao.id}
                  className={
                    "rounded-xl border bg-card p-4 shadow-sm transition-shadow " +
                    (vigente ? "border-primary bg-primary/5 ring-1 ring-primary/30 shadow-md" :
                      vencida ? "border-destructive/25" : "")
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">Competência</div>
                      <h3 className="mt-1 text-lg font-semibold capitalize">{competenciaNome(programacao.competencia)}</h3>
                    </div>
                    <Badge variant={vigente ? "default" : vencida ? "destructive" : "secondary"}>
                      {vigente ? "Vigente" : vencida ? "Vencida" : "Programada"}
                    </Badge>
                  </div>
                  {vigente && <p className="mt-2 text-xs font-medium text-primary">Escala vigente no mês atual</p>}
                  {vencida && <p className="mt-2 text-xs text-muted-foreground">Competência encerrada em {new Date(ultimoDiaCompetencia(programacao.competencia) + "T12:00:00").toLocaleDateString("pt-BR")}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Atualizada em {new Date(programacao.updated_at).toLocaleDateString("pt-BR")}
                  </p>
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Button variant="outline" onClick={() => abrirProgramacao(programacao)}>
                      Abrir escala
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      title="Excluir escala"
                      aria-label={"Excluir escala de " + competenciaNome(programacao.competencia)}
                      onClick={() => void excluirEscala(programacao)}
                      disabled={excluindoEscalaId !== null}
                    >
                      {excluindoEscalaId === programacao.id
                        ? <RefreshCw className="h-4 w-4 animate-spin" />
                        : <Trash2 className="h-4 w-4" />}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Dialog open={dialogNova} onOpenChange={setDialogNova}>
          <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
            <DialogHeader><DialogTitle>Gerar escala dos motoristas</DialogTitle></DialogHeader>
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="escala-competencia">Competência (mês/ano)</Label>
                  <Input
                    id="escala-competencia"
                    type="month"
                    value={competencia}
                    onChange={(event) => {
                      const proximaCompetencia = event.target.value;
                      setCompetencia(proximaCompetencia);
                      const feriasImportadas = feriasImportadasParaCompetencia(proximaCompetencia);
                      setFeriasFormulario(feriasImportadas);
                      setTemFerias(Object.values(feriasImportadas).some((item) => item.ativo));
                    }}
                  />
                </div>
                <div className="flex items-end rounded-lg border bg-muted/20 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <Checkbox checked={temFerias} onCheckedChange={(value) => setTemFerias(value === true)} />
                    Há motorista(s) em período de férias neste mês?
                  </label>
                </div>
              </div>

              <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                Os períodos de férias podem começar antes ou terminar depois da competência. Quando uma escala de outro mês for criada, as férias já cadastradas em escalas anteriores serão importadas automaticamente se alcançarem a nova competência.
              </p>

              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                <label className="flex cursor-pointer items-start gap-2 text-sm font-medium">
                  <Checkbox checked={replicarAnterior} disabled={!escalaAnteriorDisponivel} onCheckedChange={(value) => setReplicarAnterior(value === true)} />
                  <span>
                    <span className="block">Deseja replicar a escala do mês anterior?</span>
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      {escalaAnteriorDisponivel
                        ? "Será copiada a programação semanal de " + competenciaNome(competenciaAnteriorSelecionada) + ". Veículos e férias serão confirmados para a nova competência."
                        : "Não há escala cadastrada para " + competenciaNome(competenciaAnteriorSelecionada) + ". A nova escala começará vazia."}
                    </span>
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <div>
                  <h3 className="font-semibold">Motoristas e veículos utilizados</h3>
                  <p className="text-xs text-muted-foreground">Confirme o veículo e a placa usados na competência. Os dados foram pré-cadastrados a partir da escala de dezembro/2026.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {condutores.map((condutor) => {
                    const veiculo = veiculosFormulario[condutor.id] ?? { veiculo: "", placa: "" };
                    const ferias = feriasFormulario[condutor.id] ?? { ativo: false, inicio: "", fim: "" };
                    return (
                      <div key={condutor.id} className="space-y-2 rounded-lg border p-3">
                        <div className="font-semibold">{condutor.nome}</div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Veículo</Label>
                            <Input value={veiculo.veiculo} placeholder="Ex.: SPIN" onChange={(event) => setVeiculosFormulario((atual) => ({
                              ...atual, [condutor.id]: { ...veiculo, veiculo: event.target.value },
                            }))} />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Placa</Label>
                            <Input value={veiculo.placa} placeholder="Placa utilizada" onChange={(event) => setVeiculosFormulario((atual) => ({
                              ...atual, [condutor.id]: { ...veiculo, placa: event.target.value },
                            }))} />
                          </div>
                        </div>
                        {temFerias && (
                          <div className="space-y-2 rounded-md bg-muted/30 p-2">
                            <label className="flex items-center gap-2 text-xs font-medium">
                              <Checkbox checked={ferias.ativo} onCheckedChange={(value) => setFeriasFormulario((atual) => ({
                                ...atual, [condutor.id]: { ...ferias, ativo: value === true },
                              }))} />
                              Este motorista estará de férias
                            </label>
                            {ferias.ativo && (
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <Label className="text-xs">Início</Label>
                                  <Input type="date" value={ferias.inicio} onChange={(event) => setFeriasFormulario((atual) => ({
                                    ...atual, [condutor.id]: { ...ferias, inicio: event.target.value },
                                  }))} />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-xs">Término</Label>
                                  <Input type="date" value={ferias.fim} onChange={(event) => setFeriasFormulario((atual) => ({
                                    ...atual, [condutor.id]: { ...ferias, fim: event.target.value },
                                  }))} />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogNova(false)} disabled={salvando}>Cancelar</Button>
              <Button onClick={() => void criarEscala()} disabled={salvando || carregandoCatalogos}>
                {salvando ? "Criando escala..." : "Criar e abrir escala"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" className="mb-3 -ml-2" onClick={fecharEscala}>
            <ArrowLeft className="h-4 w-4" /> Voltar às escalas
          </Button>
          <div className="app-eyebrow">PROGRAMAÇÃO SEMANAL · ATENÇÃO BÁSICA</div>
          <h2 className="app-page-title capitalize">Escala dos Motoristas - {competenciaNome(escalaAtiva.competencia)}</h2>
          <p className="text-sm text-muted-foreground">A tabela representa a rotina de segunda a sexta-feira, nos turnos da manhã e da tarde.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="button" variant="outline" onClick={exportarEscala} disabled={salvando || importandoEscala}><FileJson className="h-4 w-4" /> Exportar escala</Button>
          
          <div className="min-w-[190px]">
            <Label htmlFor="tema-pdf-escala" className="mb-1 block text-xs">Tema do PDF</Label>
            <select
              id="tema-pdf-escala"
              value={temaPdf}
              onChange={(event) => setTemaPdf(event.target.value as "institucional" | "executivo" | "experimental")}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="executivo">Modelo 1 · Executivo escuro</option>
              <option value="institucional">Modelo 2 · Institucional claro</option>
              <option value="experimental">Modelo 3 · Institucional moderno (experimental)</option>
            </select>
          </div>
          <Button variant="outline" onClick={abrirDialogTransferencia} disabled={salvando || dados.motoristas.length < 2}>
            <ArrowLeftRight className="h-4 w-4" /> Transferir tarefas
          </Button>
          <Button variant="outline" onClick={abrirDialogFolga} disabled={salvando || dados.motoristas.length < 2}>
            <CalendarClock className="h-4 w-4" /> Cadastrar folga
          </Button>
          <Button variant="outline" onClick={() => void salvarEscala()} disabled={salvando}>
            <Save className="h-4 w-4" /> {salvando ? "Salvando..." : "Salvar alterações"}
          </Button>
          <Button onClick={() => void baixarPdf()} disabled={salvando}>
            <Download className="h-4 w-4" /> Gerar PDF
          </Button>
          <Button variant="outline" onClick={() => void prepararCompartilhamento()} disabled={salvando || preparandoCompartilhamento}>
            <Share2 className="h-4 w-4" /> {preparandoCompartilhamento ? "Preparando PDF..." : "Compartilhar escala"}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold">Programação semanal</h3>
            <p className="text-xs text-muted-foreground">Clique em qualquer célula para selecionar unidades, serviços e detalhar a atividade.</p>
          </div>
          <Badge variant="outline">{dados.motoristas.length} motoristas</Badge>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[1160px] border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th
                  className="w-[200px] px-3 py-3 text-left font-extrabold"
                  style={{ backgroundColor: temaPdf === "executivo" || temaPdf === "experimental" ? "#1e293b" : "#f1f5f9", color: temaPdf === "executivo" || temaPdf === "experimental" ? "#ffffff" : "#000000", fontWeight: 800 }}
                >MOTORISTA / VEÍCULO</th>
                <th
                  className="w-[88px] border-x px-2 py-3 text-center font-extrabold"
                  style={{ backgroundColor: temaPdf === "executivo" || temaPdf === "experimental" ? "#1e293b" : "#f1f5f9", color: temaPdf === "executivo" || temaPdf === "experimental" ? "#ffffff" : "#000000", borderColor: temaPdf === "executivo" || temaPdf === "experimental" ? "#64748b" : "#cbd5e1", fontWeight: 800 }}
                >PERÍODO</th>
                {DIAS.map((dia) => (
                  <th
                    key={dia.numero}
                    className="min-w-[165px] px-2 py-3 text-center font-extrabold"
                    style={{ backgroundColor: temaPdf === "executivo" || temaPdf === "experimental" ? "#1e293b" : "#f1f5f9", color: temaPdf === "executivo" || temaPdf === "experimental" ? "#ffffff" : "#000000", fontWeight: 800 }}
                  >{dia.nome.toUpperCase()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dados.motoristas.map((motorista) => {
                const emFerias = intervaloFeriasAlcancaCompetencia(
                  motorista.ferias_inicio,
                  motorista.ferias_fim,
                  escalaAtiva.competencia,
                );
                const holidayDays = emFerias ? diasEntre(motorista.ferias_inicio!, motorista.ferias_fim!) : 0;
                return emFerias ? (
                  <tr key={motorista.id} className={temaPdf === "executivo" ? "border-t border-rose-800 bg-rose-950 text-rose-50" : "border-t border-rose-200 bg-rose-50"}>
                    <td className="min-w-[200px] px-3 py-2 align-middle">
                      <div className={"font-bold uppercase " + (temaPdf === "executivo" ? "text-white" : "text-slate-800")}>{motorista.nome}</div>
                      <Input className="mt-1 h-7 border-slate-300 bg-white text-[11px] text-slate-950 placeholder:text-slate-500" value={motorista.veiculo} placeholder="Veículo" aria-label={"Veículo utilizado por " + motorista.nome} onChange={(event) => atualizarVeiculo(motorista.id, "veiculo", event.target.value)} />
                      <Input className="mt-1 h-7 border-slate-300 bg-white text-[11px] text-slate-950 placeholder:text-slate-500" value={motorista.placa} placeholder="Placa" aria-label={"Placa utilizada por " + motorista.nome} onChange={(event) => atualizarVeiculo(motorista.id, "placa", event.target.value)} />
                      <div className="mt-2 grid grid-cols-2 gap-1">
                        <Input aria-label="Início das férias" type="date" className="h-7 border-slate-300 bg-white px-1 text-[10px] text-slate-950" style={{ color: "#020617", backgroundColor: "#ffffff", colorScheme: "light" }} value={motorista.ferias_inicio ?? ""} onChange={(event) => atualizarFerias(motorista.id, "ferias_inicio", event.target.value)} />
                        <Input aria-label="Fim das férias" type="date" className="h-7 border-slate-300 bg-white px-1 text-[10px] text-slate-950" style={{ color: "#020617", backgroundColor: "#ffffff", colorScheme: "light" }} value={motorista.ferias_fim ?? ""} onChange={(event) => atualizarFerias(motorista.id, "ferias_fim", event.target.value)} />
                      </div>
                    </td>
                    <td className={"border-x px-2 text-center font-semibold " + (temaPdf === "executivo" ? "border-rose-800 text-rose-100" : "text-rose-700")}>MANHÃ / TARDE</td>
                    <td colSpan={5} className={"px-2 py-3 text-center font-bold " + (temaPdf === "executivo" ? "text-rose-100" : "text-rose-700")}>
                      FÉRIAS - {dataBR(motorista.ferias_inicio)} A {dataBR(motorista.ferias_fim)} - {holidayDays} DIAS
                    </td>
                  </tr>
                ) : (
                  <Fragment key={motorista.id}>
                    <tr key={motorista.id + "-M"} className={temaPdf === "executivo" ? "border-t-2 border-teal-500 bg-slate-800" : "border-t-2 border-teal-300 bg-teal-50/40"}>
                      <td rowSpan={2} className={"min-w-[200px] border-r px-3 py-2 align-middle " + (temaPdf === "executivo" ? "border-slate-600 bg-slate-800" : "bg-slate-50")}>
                        <div className="font-bold uppercase text-slate-800">{motorista.nome}</div>
                        <Input className="mt-1 h-7 border-slate-300 bg-white text-[11px] text-slate-950 placeholder:text-slate-500" value={motorista.veiculo} placeholder="Veículo" aria-label={"Veículo utilizado por " + motorista.nome} onChange={(event) => atualizarVeiculo(motorista.id, "veiculo", event.target.value)} />
                        <Input className="mt-1 h-7 border-slate-300 bg-white text-[11px] text-slate-950 placeholder:text-slate-500" value={motorista.placa} placeholder="Placa" aria-label={"Placa utilizada por " + motorista.nome} onChange={(event) => atualizarVeiculo(motorista.id, "placa", event.target.value)} />
                        <div className="mt-2 grid grid-cols-2 gap-1">
                          <div className="space-y-0.5">
                            <Label className="text-[9px] font-semibold text-slate-950" style={{ color: "#020617" }}>Início férias</Label>
                            <Input aria-label="Início das férias" type="date" className="h-7 border-slate-300 bg-white px-1 text-[10px] text-slate-950" value={motorista.ferias_inicio ?? ""} onChange={(event) => atualizarFerias(motorista.id, "ferias_inicio", event.target.value)} />
                          </div>
                          <div className="space-y-0.5">
                            <Label className="text-[9px] font-semibold text-slate-950" style={{ color: "#020617" }}>Fim férias</Label>
                            <Input aria-label="Fim das férias" type="date" className="h-7 border-slate-300 bg-white px-1 text-[10px] text-slate-950" value={motorista.ferias_fim ?? ""} onChange={(event) => atualizarFerias(motorista.id, "ferias_fim", event.target.value)} />
                          </div>
                        </div>
                      </td>
                      <td className={"border-x-2 border-y-2 px-2 text-center align-middle " + (temaPdf === "executivo" ? "border-teal-500 bg-teal-950" : "border-teal-300 bg-teal-100")}><span className={"inline-flex min-w-[66px] items-center justify-center rounded-md border px-2 py-2 text-[10px] font-extrabold tracking-wide shadow-sm " + (temaPdf === "executivo" ? "border-teal-400 bg-teal-800 text-teal-50" : "border-teal-400 bg-teal-200 text-teal-950")}>MANHÃ</span></td>
                      {DIAS.map((dia) => {
                        const key = chaveTurno(dia.numero, "M");
                        const celula = motorista.turnos[key];
                        const texto = textoDaCelula(celula, unidades, servicos);
                        const apoio = normalizarAtendimentos(celula).some((atendimento) => {
                          const unidade = unidades.find((item) => item.id === atendimento.unidade_id);
                          return !!unidade && ehSecretariaSaude(unidade);
                        });
                        return (
                          <td key={key} className={"border-x border-y-2 p-1 " + (temaPdf === "executivo"
                            ? apoio ? "border-amber-600 bg-amber-950/70" : "border-slate-600 bg-slate-800"
                            : apoio ? "border-amber-200 bg-amber-50" : "border-slate-300 bg-slate-50/50")}>
                            <button type="button" onClick={() => abrirCelula(motorista, dia.numero, "M")} className={"min-h-[65px] w-full whitespace-pre-wrap rounded-md px-2 py-2 text-left text-[11px] leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " + (temaPdf === "executivo" ? "text-slate-100 hover:bg-slate-700" : "text-slate-900 hover:bg-teal-50")}>
                              {texto || <span className={temaPdf === "executivo" ? "text-slate-400" : "text-muted-foreground/50"}>+ Adicionar atividade</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                    <tr key={motorista.id + "-T"} className={temaPdf === "executivo" ? "border-t-2 border-b-2 border-slate-600 bg-slate-900" : "border-t-2 border-b-2 border-slate-300 bg-slate-50/70"}>
                      <td className={"border-x-2 border-y-2 px-2 text-center align-middle " + (temaPdf === "executivo" ? "border-slate-600 bg-slate-900" : "border-slate-300 bg-slate-200")}><span className={"inline-flex min-w-[66px] items-center justify-center rounded-md border px-2 py-2 text-[10px] font-extrabold tracking-wide shadow-sm " + (temaPdf === "executivo" ? "border-slate-500 bg-slate-700 text-slate-50" : "border-slate-400 bg-slate-300 text-slate-900")}>TARDE</span></td>
                      {DIAS.map((dia) => {
                        const key = chaveTurno(dia.numero, "T");
                        const celula = motorista.turnos[key];
                        const texto = textoDaCelula(celula, unidades, servicos);
                        const apoio = normalizarAtendimentos(celula).some((atendimento) => {
                          const unidade = unidades.find((item) => item.id === atendimento.unidade_id);
                          return !!unidade && ehSecretariaSaude(unidade);
                        });
                        return (
                          <td key={key} className={"border-x border-y-2 p-1 " + (temaPdf === "executivo"
                            ? apoio ? "border-amber-600 bg-amber-950/70" : "border-slate-600 bg-slate-900"
                            : apoio ? "border-amber-200 bg-amber-50" : "border-slate-300 bg-slate-50/50")}>
                            <button type="button" onClick={() => abrirCelula(motorista, dia.numero, "T")} className={"min-h-[65px] w-full whitespace-pre-wrap rounded-md px-2 py-2 text-left text-[11px] leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " + (temaPdf === "executivo" ? "text-slate-100 hover:bg-slate-700" : "text-slate-900 hover:bg-slate-50")}>
                              {texto || <span className={temaPdf === "executivo" ? "text-slate-400" : "text-muted-foreground/50"}>+ Adicionar atividade</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(dados.folgas ?? []).length > 0 && (
        <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-semibold text-amber-950"><CalendarClock className="h-4 w-4" /> Folgas programadas e coberturas</h3>
              <p className="text-xs text-muted-foreground">As atividades são registradas para o substituto nas datas abrangidas, sem modificar a rotina semanal dos demais dias.</p>
            </div>
            <Badge variant="outline">{dados.folgas.length} registro(s)</Badge>
          </div>
          {dados.folgas.map((folga) => (
            <article key={folga.id} className="rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{folga.motorista_nome} <span className="font-normal text-muted-foreground">→</span> {folga.substituto_nome}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {folga.tipo === "solicitada" ? "Folga solicitada pelo motorista" : "Folga abonada"} · {dataBR(folga.inicio)} a {dataBR(folga.fim)} · {(folga.periodo ?? "integral") === "meio_periodo" ? "Meio período (" + ((folga.turno_folga ?? "M") === "M" ? "manhã" : "tarde") + ")" : "Dia todo"}
                  </div>
                </div>
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removerFolga(folga.id)}>
                  <Trash2 className="h-4 w-4" /> Remover registro
                </Button>
              </div>
              {folga.observacao && <p className="mt-2 text-sm">{folga.observacao}</p>}
              {folga.coberturas.length > 0 ? (
                <div className="mt-3 overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[720px] text-xs">
                    <thead className="bg-muted text-left">
                      <tr>
                        <th className="p-2">Data</th><th className="p-2">Turno</th><th className="p-2">Tarefas transferidas</th><th className="p-2">Tarefas próprias do substituto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {folga.coberturas.map((cobertura, index) => (
                        <tr key={folga.id + "-" + index} className="border-t">
                          <td className="whitespace-nowrap p-2">{dataBR(cobertura.data)}</td>
                          <td className="p-2">{cobertura.turno === "M" ? "Manhã" : "Tarde"}</td>
                          <td className="p-2">{textoDaCelula(cobertura.tarefas_transferidas, unidades, servicos) || "—"}</td>
                          <td className="p-2">{textoDaCelula(cobertura.tarefas_do_substituto, unidades, servicos) || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Não havia tarefas semanais cadastradas nos dias úteis desse intervalo.</p>
              )}
            </article>
          ))}
        </section>
      )}

      {(dados.transferencias ?? []).length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h3 className="font-semibold">Histórico de transferências de tarefas</h3>
          <div className="mt-2 space-y-2">
            {dados.transferencias.map((registro) => (
              <div key={registro.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
                <div className="min-w-0 flex-1">
                  <span>{registro.origem_nome} → {registro.destino_nome} · {registro.tarefas_transferidas} turno(s) com tarefas</span>
                  {(registro.detalhes ?? []).length > 0 && (
                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                      {registro.detalhes!.map((detalhe, index) => (
                        <div key={registro.id + "-" + index}>
                          {dataBR(detalhe.data)} · {detalhe.turno === "M" ? "Manhã" : "Tarde"}: {textoDaCelula(detalhe.tarefas_transferidas, unidades, servicos)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {registro.escopo === "dia"
                    ? "Dia " + dataBR(registro.data_inicio ?? null)
                    : registro.escopo === "periodo"
                      ? "Período " + dataBR(registro.data_inicio ?? null) + " a " + dataBR(registro.data_fim ?? null)
                      : "Escala inteira"}
                  {" · " + new Date(registro.data).toLocaleDateString("pt-BR")}
                  {registro.alerta_veiculo ? " · veículos diferentes confirmados" : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-2 rounded-xl border bg-card p-4">
          <div>
            <h3 className="font-semibold">Observações gerais e horários especiais</h3>
            <p className="text-xs text-muted-foreground">Informações válidas para o mês inteiro e que precisam aparecer no PDF.</p>
          </div>
          <Textarea rows={4} value={observacoes} onChange={(event) => setObservacoes(event.target.value)} placeholder="Digite as observações e os horários especiais do mês..." />
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Lembretes operacionais</h3>
              <p className="text-xs text-muted-foreground">Regras recorrentes, dias específicos e horários especiais.</p>
            </div>
            <Button size="sm" variant="outline" onClick={adicionarLembrete}><Plus className="h-4 w-4" /> Adicionar</Button>
          </div>
          {lembretes.map((lembrete, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[150px_1fr_auto]">
              <Input value={lembrete.titulo} onChange={(event) => atualizarLembrete(index, "titulo", event.target.value)} placeholder="Título" />
              <Input value={lembrete.texto} onChange={(event) => atualizarLembrete(index, "texto", event.target.value)} placeholder="Orientação ou horário" />
              <Button variant="ghost" size="icon" aria-label="Remover lembrete" onClick={() => removerLembrete(index)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {lembretes.length === 0 && <p className="text-sm text-muted-foreground">Nenhum lembrete cadastrado.</p>}
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => void salvarEscala()} disabled={salvando}>
          <Save className="h-4 w-4" /> {salvando ? "Salvando..." : "Salvar alterações"}
        </Button>
        <Button onClick={() => void baixarPdf()} disabled={salvando}>
          <Download className="h-4 w-4" /> Gerar PDF da escala
        </Button>
        <Button variant="outline" onClick={() => void prepararCompartilhamento()} disabled={salvando || preparandoCompartilhamento}>
          <Share2 className="h-4 w-4" /> {preparandoCompartilhamento ? "Preparando PDF..." : "Compartilhar escala"}
        </Button>
      </div>

      <Dialog open={dialogCompartilhar} onOpenChange={(open) => {
        setDialogCompartilhar(open);
        if (!open) setArquivoCompartilhar(null);
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="h-5 w-5" /> Compartilhar escala
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              O PDF está pronto. Escolha o compartilhamento do aparelho ou baixe o arquivo para anexá-lo manualmente no WhatsApp.
            </p>
            {arquivoCompartilhar && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{arquivoCompartilhar.name}</p>
                <p className="text-xs text-muted-foreground">
                  {(arquivoCompartilhar.size / (1024 * 1024)).toFixed(2).replace(".", ",")} MB · PDF
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            {navegadorCompartilhaArquivo(arquivoCompartilhar) && (
              <Button onClick={compartilharArquivoPreparado}>
                <Share2 className="h-4 w-4" /> Compartilhar PDF
              </Button>
            )}
            <Button variant="outline" onClick={() => {
              if (!arquivoCompartilhar || !escalaAtiva) return;
              const mensagem = "Segue a escala dos motoristas referente a " + competenciaNome(escalaAtiva.competencia) + ".";
              baixarEabrirWhatsApp(arquivoCompartilhar, mensagem);
            }} disabled={!arquivoCompartilhar}>
              <Download className="h-4 w-4" /> Baixar PDF e abrir WhatsApp
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogTransferencia} onOpenChange={(open) => {
        setDialogTransferencia(open);
        if (!open) setConfirmarRiscoTransferencia(false);
      }}>
        <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ArrowLeftRight className="h-5 w-5" /> Transferir tarefas entre motoristas</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Escolha se deseja transferir a programação semanal inteira ou criar uma transferência pontual para uma data ou período. As tarefas do motorista de origem serão mantidas na escala-base quando a transferência for por data.</p>
            <div className="space-y-1.5">
              <Label>O que deseja transferir?</Label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={escopoTransferencia}
                onChange={(event) => {
                  setEscopoTransferencia(event.target.value as "escala" | "dia" | "periodo");
                  setConfirmarRiscoTransferencia(false);
                }}
              >
                <option value="escala">Toda a escala (programação semanal completa)</option>
                <option value="dia">Somente um dia específico</option>
                <option value="periodo">Um período específico</option>
              </select>
            </div>
            {escopoTransferencia === "dia" && (
              <div className="space-y-1.5">
                <Label>Data da transferência</Label>
                <Input type="date" min={escalaAtiva.competencia + "-01"} max={ultimoDiaCompetencia(escalaAtiva.competencia)} value={dataTransferencia} onChange={(event) => setDataTransferencia(event.target.value)} />
                <p className="text-xs text-muted-foreground">Serão transferidas as tarefas de manhã e/ou tarde existentes para esse dia.</p>
              </div>
            )}
            {escopoTransferencia === "periodo" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Data inicial</Label>
                  <Input type="date" min={escalaAtiva.competencia + "-01"} max={ultimoDiaCompetencia(escalaAtiva.competencia)} value={inicioTransferencia} onChange={(event) => setInicioTransferencia(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Data final</Label>
                  <Input type="date" min={escalaAtiva.competencia + "-01"} max={ultimoDiaCompetencia(escalaAtiva.competencia)} value={fimTransferencia} onChange={(event) => setFimTransferencia(event.target.value)} />
                </div>
                <p className="sm:col-span-2 text-xs text-muted-foreground">A transferência será aplicada somente aos dias úteis do intervalo selecionado e não modificará a programação recorrente dos demais dias.</p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Motorista de origem</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={origemTransferencia} onChange={(event) => { setOrigemTransferencia(event.target.value); setConfirmarRiscoTransferencia(false); }}>
                {dados.motoristas.map((motorista) => <option key={motorista.id} value={motorista.id}>{motorista.nome} — {motorista.veiculo || "Veículo não informado"}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Motorista que receberá as tarefas</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={destinoTransferencia} onChange={(event) => { setDestinoTransferencia(event.target.value); setConfirmarRiscoTransferencia(false); }}>
                {dados.motoristas.map((motorista) => <option key={motorista.id} value={motorista.id}>{motorista.nome} — {motorista.veiculo || "Veículo não informado"}</option>)}
              </select>
            </div>
            {motoristaOrigemTransferencia && motoristaDestinoTransferencia && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <div className="font-medium">Prévia da transferência</div>
                <p className="mt-1 text-muted-foreground">
                  {escopoTransferencia === "escala"
                    ? contarCelulasComAtividades(motoristaOrigemTransferencia) + " célula(s) da escala semanal completa serão movidas. O motorista de origem ficará sem essas tarefas na programação recorrente."
                    : contarCelulasNoEscopo(motoristaOrigemTransferencia) + " turno(s) com tarefas serão registrados para a transferência pontual. A rotina semanal-base dos dois motoristas será preservada."}
                </p>
              </div>
            )}
            {origemTransferencia === destinoTransferencia && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">Escolha dois motoristas diferentes.</p>
            )}
            {analiseTransferencia.diferente && (
              <div className="space-y-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
                <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><p className="font-semibold">{analiseTransferencia.mensagem}</p></div>
                <label className="flex cursor-pointer items-start gap-2">
                  <Checkbox checked={confirmarRiscoTransferencia} onCheckedChange={(value) => setConfirmarRiscoTransferencia(value === true)} />
                  <span>Estou ciente da diferença dos veículos e confirmo que desejo transferir as tarefas mesmo assim.</span>
                </label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogTransferencia(false)}>Cancelar</Button>
            <Button onClick={executarTransferencia} disabled={!motoristaOrigemTransferencia || !motoristaDestinoTransferencia || origemTransferencia === destinoTransferencia || (analiseTransferencia.diferente && !confirmarRiscoTransferencia)}>
              Transferir tarefas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogFolga} onOpenChange={(open) => {
        setDialogFolga(open);
        if (!open) setConfirmarRiscoFolga(false);
      }}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><CalendarClock className="h-5 w-5" /> Cadastrar folga e cobertura</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Tipo de folga</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={folgaTipo} onChange={(event) => setFolgaTipo(event.target.value as "solicitada" | "abonada")}>
                <option value="solicitada">Solicitada pelo motorista</option>
                <option value="abonada">Abonada</option>
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Motorista que terá a folga</Label>
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={folgaMotoristaId} onChange={(event) => { setFolgaMotoristaId(event.target.value); setConfirmarRiscoFolga(false); }}>
                  {dados.motoristas.map((motorista) => <option key={motorista.id} value={motorista.id}>{motorista.nome}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Motorista que fará a cobertura</Label>
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={folgaSubstitutoId} onChange={(event) => { setFolgaSubstitutoId(event.target.value); setConfirmarRiscoFolga(false); }}>
                  {dados.motoristas.map((motorista) => <option key={motorista.id} value={motorista.id}>{motorista.nome}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Duração da folga</Label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={folgaPeriodo}
                onChange={(event) => setFolgaPeriodo(event.target.value as "integral" | "meio_periodo")}
              >
                <option value="integral">Dia todo (manhã e tarde)</option>
                <option value="meio_periodo">Apenas meio período</option>
              </select>
            </div>
            {folgaPeriodo === "meio_periodo" && (
              <div className="space-y-1.5">
                <Label>Período da folga</Label>
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={folgaTurno}
                  onChange={(event) => setFolgaTurno(event.target.value as Turno)}
                >
                  <option value="M">Manhã</option>
                  <option value="T">Tarde</option>
                </select>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Início</Label>
                <Input type="date" min={escalaAtiva.competencia + "-01"} max={ultimoDiaCompetencia(escalaAtiva.competencia)} value={folgaInicio} onChange={(event) => setFolgaInicio(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Término</Label>
                <Input type="date" min={escalaAtiva.competencia + "-01"} max={ultimoDiaCompetencia(escalaAtiva.competencia)} value={folgaFim} onChange={(event) => setFolgaFim(event.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Observação (opcional)</Label>
              <Textarea rows={2} value={folgaObservacao} onChange={(event) => setFolgaObservacao(event.target.value)} placeholder="Motivo ou informação complementar da folga..." />
            </div>
            <p className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
              As tarefas semanais do motorista afastado serão vinculadas ao substituto nas datas úteis abrangidas pelo intervalo. A programação-base permanece preservada para os demais dias; a cobertura será registrada em quadro próprio e no PDF.
            </p>
            {motoristaDaFolga && substitutoDaFolga && motoristaDaFolga.id === substitutoDaFolga.id && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">O motorista de cobertura deve ser diferente do motorista afastado.</p>
            )}
            {analiseFolga.diferente && (
              <div className="space-y-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
                <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><p className="font-semibold">{analiseFolga.mensagem}</p></div>
                <label className="flex cursor-pointer items-start gap-2">
                  <Checkbox checked={confirmarRiscoFolga} onCheckedChange={(value) => setConfirmarRiscoFolga(value === true)} />
                  <span>Estou ciente da diferença dos veículos e confirmo esta cobertura.</span>
                </label>
              </div>
            )}
            {motoristaDaFolga && substitutoDaFolga && motoristaDaFolga.id !== substitutoDaFolga.id && folgaInicio && folgaFim && folgaFim >= folgaInicio && (
              <div className="rounded-lg border p-3 text-sm">
                <div className="font-medium">Atividades que serão incluídas no quadro de cobertura</div>
                <p className="mt-1 text-muted-foreground">{clonarTarefasDia(motoristaDaFolga, substitutoDaFolga, folgaInicio, folgaFim, folgaPeriodo === "meio_periodo" ? folgaTurno : undefined).length} turno(s) com tarefas encontrados no intervalo selecionado.</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogFolga(false)}>Cancelar</Button>
            <Button onClick={salvarFolgaProgramada} disabled={!motoristaDaFolga || !substitutoDaFolga || motoristaDaFolga.id === substitutoDaFolga.id || !folgaInicio || !folgaFim || folgaFim < folgaInicio || (analiseFolga.diferente && !confirmarRiscoFolga)}>
              Registrar folga e cobertura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!celulaEmEdicao} onOpenChange={(open) => !open && setCelulaEmEdicao(null)}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{tituloCelula}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label>Equipes / unidades e respectivos serviços</Label>
                  <p className="text-xs text-muted-foreground">Cadastre uma linha para cada equipe atendida e selecione o serviço correspondente. Se o motorista atender duas unidades no mesmo turno, adicione duas linhas.</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setRascunhoCelula((atual) => ({
                  ...atual, atendimentos: [...normalizarAtendimentos(atual), { unidade_id: "", servico_id: "" }],
                }))}>
                  <Plus className="h-4 w-4" /> Adicionar equipe
                </Button>
              </div>
              <div className="space-y-2">
                {normalizarAtendimentos(rascunhoCelula).map((atendimento, index) => (
                  <div key={"atividade-" + index} className="grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                    <div className="space-y-1">
                      <Label className="text-xs">Unidade atendida / equipe {index + 1}</Label>
                      <select
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        aria-label={"Unidade atendida da equipe " + (index + 1)}
                        value={atendimento.unidade_id}
                        onChange={(event) => setRascunhoCelula((atual) => ({
                          ...atual, atendimentos: normalizarAtendimentos(atual).map((item, i) => i === index ? { ...item, unidade_id: event.target.value } : item),
                        }))}
                      >
                        <option value="">Selecione a unidade</option>
                        {unidades.map((unidade) => <option key={unidade.id} value={unidade.id}>{unidade.nome}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Serviço a realizar (opcional)</Label>
                      <select
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        aria-label={"Serviço da equipe " + (index + 1)}
                        value={atendimento.servico_id}
                        onChange={(event) => setRascunhoCelula((atual) => ({
                          ...atual, atendimentos: normalizarAtendimentos(atual).map((item, i) => i === index ? { ...item, servico_id: event.target.value } : item),
                        }))}
                      >
                        <option value="">Não informar serviço</option>
                        {servicos.map((servico) => (
                          <option key={servico.id} value={servico.id} disabled={celulaEmEdicao?.turno === "T" && ehColetaDomiciliar(servico.id, servicos)}>
                            {servico.nome}{celulaEmEdicao?.turno === "T" && ehColetaDomiciliar(servico.id, servicos) ? " (somente manhã)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <Button type="button" variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10"
                        aria-label={"Remover equipe " + (index + 1)} title="Remover equipe"
                        onClick={() => setRascunhoCelula((atual) => ({
                          ...atual, atendimentos: normalizarAtendimentos(atual).filter((_, i) => i !== index),
                        }))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                {normalizarAtendimentos(rascunhoCelula).length === 0 && (
                  <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhuma equipe adicionada neste turno.</p>
                )}
              </div>
              {celulaEmEdicao?.turno === "T" && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                  <AlertTriangle className="mr-1 inline h-3.5 w-3.5" /> Coleta Domiciliar só pode ser programada no período da manhã.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Descrição complementar / outras atividades</Label>
              <Textarea rows={3} value={rascunhoCelula.descricao} onChange={(event) => setRascunhoCelula((atual) => ({
                ...atual, descricao: event.target.value,
              }))} placeholder="Ex.: DRS + coletas; levar material nas ESF's; buscar malotes..." />
              <p className="text-xs text-muted-foreground">Use este campo para deslocamentos e tarefas que não estejam na lista padronizada.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCelulaEmEdicao(null)}>Cancelar</Button>
            <Button onClick={salvarCelula}>Aplicar na escala</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
