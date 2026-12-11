import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { peopleDatabase as supabase } from "@/lib/people-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, Plus, Search, Users, Pencil, Trash2, AlertTriangle, Download, FileSpreadsheet } from "lucide-react";

type Regime = "CLT" | "Estatutário";
type Servidor = {
  id: string; nome: string; matricula: string | null; cargo: string | null; cbo: string | null;
  setor_id: string; motorista: boolean; ativo: boolean; observacoes: string | null;
  regime_juridico: Regime | null; data_admissao: string | null; periodo_aquisitivo_inicio: string | null;
  ultimo_gozo_inicio: string | null; ultimo_gozo_fim: string | null;
};
type Ferias = {
  id: string; servidor_id: string; periodo_aquisitivo_inicio: string | null;
  dias_direito: number; inicio: string;
  fim: string; dias_gozo: number; status: string; observacoes: string | null;
  adiantamento_13o: boolean; dias_abono_pecuniario: number;
};
type RegraRegime = {
  regime_juridico: Regime; meses_periodo_aquisitivo: number; dias_direito_padrao: number;
  permitir_parcelamento: boolean; maximo_parcelas: number; minimo_dias_parcela: number;
  permitir_abono_pecuniario: boolean; dias_abono_maximo: number;
  permitir_adiantamento_13o: boolean; dias_alerta_vencimento: number;
  regras_adicionais: string | null;
};
type Setor = { id: string; nome: string };
type AvisoConflito = { mensagem: string; tipo: "motoristas" | "cbo" };
const STATUS = ["Em análise", "Aprovada"] as const;
const dataBR = (v: string | null) => v ? new Date(v + "T12:00:00").toLocaleDateString("pt-BR") : "—";
const hojeISO = () => {
  const agora = new Date();
  return agora.getFullYear() + "-" + String(agora.getMonth() + 1).padStart(2, "0") + "-" + String(agora.getDate()).padStart(2, "0");
};
const normalizar = (v: string | null | undefined) => (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
function dataIsoBR(valor: string) {
  const [ano = NaN, mes = NaN, dia = NaN] = valor.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia));
}
function dataParaIso(data: Date) {
  return data.getUTCFullYear() + "-" + String(data.getUTCMonth() + 1).padStart(2, "0") + "-" + String(data.getUTCDate()).padStart(2, "0");
}
function somarMeses(valor: string, meses: number) {
  const d = dataIsoBR(valor);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimoDia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimoDia));
  return dataParaIso(d);
}
function somarDias(valor: string, dias: number) {
  const d = dataIsoBR(valor);
  d.setUTCDate(d.getUTCDate() + dias);
  return dataParaIso(d);
}
function aniversarioAdmissao(dataAdmissao: string, ano: number) {
  const [, mes = NaN, dia = NaN] = dataAdmissao.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return ano + "-" + String(mes).padStart(2, "0") + "-" + String(Math.min(dia, ultimoDia)).padStart(2, "0");
}
function calcularCicloAquisitivo(dataAdmissao: string, referencia: string, meses = 12) {
  let anoInicio = Number(referencia.slice(0, 4));
  let inicioCiclo = aniversarioAdmissao(dataAdmissao, anoInicio);
  if (inicioCiclo > referencia) {
    anoInicio -= 1;
    inicioCiclo = aniversarioAdmissao(dataAdmissao, anoInicio);
  }
  const fimCiclo = somarDias(somarMeses(inicioCiclo, meses), -1);
  return { inicio: inicioCiclo, fim: fimCiclo };
}
function diasEntre(inicio: string, fim: string) {
  return Math.round((dataIsoBR(fim).getTime() - dataIsoBR(inicio).getTime()) / 86400000) + 1;
}
function mesmoPeriodoAnoAnterior(alvoInicio: string, alvoFim: string, anteriorInicio: string, anteriorFim: string) {
  const inicioAnterior = somarMeses(anteriorInicio, 12);
  const fimAnterior = somarMeses(anteriorFim, 12);
  return inicioAnterior <= alvoFim && fimAnterior >= alvoInicio;
}
function baixarCsv(nome: string, linhas: string[][]) {
  const csv = "\uFEFF" + linhas.map((linha) => linha.map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function GestaoFerias({ userId, onVoltar }: { userId: string; onVoltar: () => void }) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("Todas");
  const [servidorDialog, setServidorDialog] = useState(false);
  const [feriasDialog, setFeriasDialog] = useState(false);
  const [servidorEditando, setServidorEditando] = useState<Servidor | null>(null);
  const [feriasEditando, setFeriasEditando] = useState<Ferias | null>(null);
  const [nome, setNome] = useState("");
  const [matricula, setMatricula] = useState("");
  const [cargo, setCargo] = useState("");
  const [cbo, setCbo] = useState("");
  const [regimeJuridico, setRegimeJuridico] = useState<Regime | "">("");
  const [setorId, setSetorId] = useState("");
  const [motorista, setMotorista] = useState(false);
  const [dataAdmissaoServidor, setDataAdmissaoServidor] = useState("");
  const [ultimoGozoInicio, setUltimoGozoInicio] = useState("");
  const [ultimoGozoFim, setUltimoGozoFim] = useState("");
  const [observacoesServidor, setObservacoesServidor] = useState("");
  const [servidorId, setServidorId] = useState("");
  const diasDireito = "30";
  const [abonoDias, setAbonoDias] = useState("0");
  const [adiantamento13o, setAdiantamento13o] = useState(false);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [status, setStatus] = useState<"Em análise" | "Aprovada">("Em análise");
  const [observacoes, setObservacoes] = useState("");
  const [confirmarConflitos, setConfirmarConflitos] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const agora = new Date();
  const [mesRelatorio, setMesRelatorio] = useState(String(agora.getMonth() + 1).padStart(2, "0"));
  const [anoRelatorio, setAnoRelatorio] = useState(String(agora.getFullYear()));

  const perfilQ = useQuery({
    queryKey: ["ferias-perfil", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_profiles").select("setor_id").eq("user_id", userId).single();
      if (error) throw error;
      return data;
    },
  });
  const setoresQ = useQuery({
    queryKey: ["ferias-setores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("setores").select("id,nome").eq("ativo", true).order("nome");
      if (error) throw error;
      return data as Setor[];
    },
  });
  const servidoresQ = useQuery({
    queryKey: ["ferias-servidores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("gestao_ferias_servidores").select("*").eq("ativo", true).order("nome");
      if (error) throw error;
      return data as Servidor[];
    },
  });
  const feriasQ = useQuery({
    queryKey: ["ferias-registros"],
    queryFn: async () => {
      const { data, error } = await supabase.from("gestao_ferias_registros").select("*").order("inicio", { ascending: false });
      if (error) throw error;
      return data as Ferias[];
    },
  });
  const regrasQ = useQuery({
    queryKey: ["ferias-regras-regime"],
    queryFn: async () => {
      const { data, error } = await supabase.from("gestao_ferias_regras_regime").select("*");
      if (error) throw error;
      return data as RegraRegime[];
    },
  });
  const setorAtual = setoresQ.data?.find((s) => s.id === perfilQ.data?.setor_id);
  const transporteSanitario = normalizar(setorAtual?.nome) === "transporte sanitario";
  const servidores = servidoresQ.data ?? [];
  const ferias = feriasQ.data ?? [];
  const setores = setoresQ.data ?? [];
  const regras = regrasQ.data ?? [];
  const regraPorRegime = Object.fromEntries(regras.map((r) => [r.regime_juridico, r])) as Partial<Record<Regime, RegraRegime>>;
  const filtrados = useMemo(() => servidores.filter((s) => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return !termo || [s.nome, s.matricula ?? "", s.cargo ?? "", s.cbo ?? ""].some((v) => v.toLocaleLowerCase("pt-BR").includes(termo));
  }), [servidores, busca]);
  const feriasVisiveis = useMemo(() => ferias.filter((f) => {
    const correspondeStatus = statusFiltro === "Todas" || f.status === statusFiltro;
    return correspondeStatus && servidores.some((s) => s.id === f.servidor_id);
  }), [ferias, servidores, statusFiltro]);
  const hoje = hojeISO();
  const emFerias = feriasVisiveis.filter((f) => f.inicio <= hoje && f.fim >= hoje).length;
  const proximas = feriasVisiveis.filter((f) => f.inicio > hoje).length;
  const diasProgramados = feriasVisiveis.reduce((total, f) => total + Number(f.dias_gozo || 0), 0);
  const servidorSelecionado = servidores.find((s) => s.id === servidorId) ?? null;
  const regraServidor = servidorSelecionado?.regime_juridico ? regraPorRegime[servidorSelecionado.regime_juridico] : undefined;
  const alertasAquisitivos = servidores.flatMap((servidor) => {
    const admissao = servidor.data_admissao ?? servidor.periodo_aquisitivo_inicio;
    if (!admissao || !servidor.regime_juridico) return [];
    const regra = regraPorRegime[servidor.regime_juridico];
    if (!regra) return [];
    const ciclo = calcularCicloAquisitivo(admissao, hoje, regra.meses_periodo_aquisitivo);
    const faltam = Math.round((dataIsoBR(ciclo.fim).getTime() - dataIsoBR(hoje).getTime()) / 86400000);
    if (faltam < 0 || faltam > regra.dias_alerta_vencimento) return [];
    const usados = ferias
      .filter((f) => f.servidor_id === servidor.id && (
        f.periodo_aquisitivo_inicio === ciclo.inicio ||
        (f.periodo_aquisitivo_inicio === admissao && f.inicio >= ciclo.inicio && f.inicio <= ciclo.fim)
      ))
      .reduce((total, f) => total + Number(f.dias_gozo || 0) + Number(f.dias_abono_pecuniario || 0), 0);
    const saldo = Math.max(0, 30 - usados);
    if (saldo === 0) return [];
    return [{ servidor, vencimento: ciclo.fim, faltam, alerta: regra.dias_alerta_vencimento, saldo }];
  }).sort((a, b) => a.faltam - b.faltam);

  const admissaoForm = servidorSelecionado?.data_admissao ?? servidorSelecionado?.periodo_aquisitivo_inicio ?? null;
  const cicloForm = servidorSelecionado && admissaoForm
    ? calcularCicloAquisitivo(
        admissaoForm,
        inicio || hoje,
        regraServidor?.meses_periodo_aquisitivo ?? 12,
      )
    : null;
  const registrosCicloForm = cicloForm && servidorSelecionado && admissaoForm
    ? ferias.filter((x) =>
        x.id !== feriasEditando?.id &&
        x.servidor_id === servidorSelecionado.id &&
        (
          x.periodo_aquisitivo_inicio === cicloForm.inicio ||
          (x.periodo_aquisitivo_inicio === admissaoForm && x.inicio >= cicloForm.inicio && x.inicio <= cicloForm.fim)
        )
      )
    : [];
  const diasJaComprometidos = registrosCicloForm.reduce((total, x) => total + Number(x.dias_gozo || 0) + Number(x.dias_abono_pecuniario || 0), 0);
  const saldoAntesLancamento = Math.max(0, 30 - diasJaComprometidos);
  const diasGozoForm = inicio && fim && fim >= inicio ? diasEntre(inicio, fim) : 0;
  const saldoDepoisLancamento = saldoAntesLancamento - diasGozoForm - Number(abonoDias || 0);

  const intervaloAlvoInicio = inicio;
  const intervaloAlvoFim = fim;
  const avisosConflito: AvisoConflito[] = useMemo(() => {
    if (!servidorSelecionado || !intervaloAlvoInicio || !intervaloAlvoFim || intervaloAlvoFim < intervaloAlvoInicio) return [];
    return ferias.flatMap<AvisoConflito>((registro) => {
      if (registro.id === feriasEditando?.id) return [];
      const outro = servidores.find((s) => s.id === registro.servidor_id);
      if (!outro || outro.id === servidorSelecionado.id) return [];
      const outraInicio = registro.inicio;
      const outraFim = registro.fim;
      if (!(intervaloAlvoInicio <= outraFim && intervaloAlvoFim >= outraInicio)) return [];
      if (servidorSelecionado.motorista && outro.motorista) {
        return [{ tipo: "motoristas" as const, mensagem: "Coincidência com férias de outro motorista: " + outro.nome + " (" + dataBR(outraInicio) + " a " + dataBR(outraFim) + ")." }];
      }
      if (normalizar(servidorSelecionado.cbo) && normalizar(servidorSelecionado.cbo) === normalizar(outro.cbo)) {
        return [{ tipo: "cbo" as const, mensagem: "Coincidência com servidor do mesmo CBO (" + (servidorSelecionado.cbo ?? "") + "): " + outro.nome + " (" + dataBR(outraInicio) + " a " + dataBR(outraFim) + ")." }];
      }
      return [];
    });
  }, [servidorSelecionado, intervaloAlvoInicio, intervaloAlvoFim, ferias, servidores, feriasEditando]);

  const avisoAnoAnterior = useMemo(() => {
    if (!servidorSelecionado || !intervaloAlvoInicio || !intervaloAlvoFim) return null;
    const inicioUltimoGozo = servidorSelecionado.ultimo_gozo_inicio;
    const fimUltimoGozo = servidorSelecionado.ultimo_gozo_fim;
    if (inicioUltimoGozo && fimUltimoGozo && mesmoPeriodoAnoAnterior(intervaloAlvoInicio, intervaloAlvoFim, inicioUltimoGozo, fimUltimoGozo)) {
      return "Atenção: " + servidorSelecionado.nome + " já usufruiu férias em período coincidente no ano anterior (" + dataBR(inicioUltimoGozo) + " a " + dataBR(fimUltimoGozo) + ").";
    }
    const anterior = ferias.find((item) =>
      item.servidor_id === servidorSelecionado.id &&
      item.id !== feriasEditando?.id &&
      mesmoPeriodoAnoAnterior(intervaloAlvoInicio, intervaloAlvoFim, item.inicio, item.fim)
    );
    return anterior ? "Atenção: " + servidorSelecionado.nome + " já usufruiu férias em período coincidente no ano anterior (" + dataBR(anterior.inicio) + " a " + dataBR(anterior.fim) + ")." : null;
  }, [servidorSelecionado, intervaloAlvoInicio, intervaloAlvoFim, ferias, feriasEditando]);

  function abrirServidor(item?: Servidor) {
    setServidorEditando(item ?? null);
    setNome(item?.nome ?? "");
    setMatricula(item?.matricula ?? "");
    setCargo(item?.cargo ?? "");
    setCbo(item?.cbo ?? "");
    setRegimeJuridico(item?.regime_juridico ?? "");
    setSetorId(item?.setor_id ?? (transporteSanitario ? perfilQ.data?.setor_id ?? "" : setores[0]?.id ?? ""));
    setMotorista(item?.motorista ?? transporteSanitario);
    setDataAdmissaoServidor(item?.data_admissao ?? item?.periodo_aquisitivo_inicio ?? "");
    setUltimoGozoInicio(item?.ultimo_gozo_inicio ?? "");
    setUltimoGozoFim(item?.ultimo_gozo_fim ?? "");
    setObservacoesServidor(item?.observacoes ?? "");
    setServidorDialog(true);
  }

  function abrirFerias(item?: Ferias, servidorPadrao?: string) {
    const servidorPadraoId = item?.servidor_id ?? servidorPadrao ?? servidores[0]?.id ?? "";
    setFeriasEditando(item ?? null);
    setServidorId(servidorPadraoId);
    setAbonoDias(String(item?.dias_abono_pecuniario ?? 0));
    setAdiantamento13o(item?.adiantamento_13o ?? false);
    setInicio(item?.inicio ?? "");
    setFim(item?.fim ?? "");
    setStatus(item?.status === "Aprovada" ? "Aprovada" : "Em análise");
    setObservacoes(item?.observacoes ?? "");
    setConfirmarConflitos(false);
    setFeriasDialog(true);
  }

  async function salvarServidor() {
    if (!nome.trim() || !setorId || !regimeJuridico || !dataAdmissaoServidor) return void toast.error("Informe nome, lotação, regime jurídico e data de entrada na Prefeitura.");
    if (transporteSanitario && !motorista) return void toast.error("A lotação Transporte Sanitário permite cadastrar somente motoristas.");
    if (ultimoGozoInicio && ultimoGozoFim && ultimoGozoFim < ultimoGozoInicio) return void toast.error("O intervalo do último gozo de férias é inválido.");
    setSalvando(true);
    try {
      const payload = {
        nome: nome.trim(), matricula: matricula.trim() || null, cargo: cargo.trim() || null,
        cbo: cbo.trim() || null, regime_juridico: regimeJuridico, setor_id: setorId, motorista,
        data_admissao: dataAdmissaoServidor || null,
        ultimo_gozo_inicio: ultimoGozoInicio || null, ultimo_gozo_fim: ultimoGozoFim || null,
        observacoes: observacoesServidor.trim() || null,
      };
      const { error } = servidorEditando
        ? await supabase.from("gestao_ferias_servidores").update(payload).eq("id", servidorEditando.id)
        : await supabase.from("gestao_ferias_servidores").insert(payload);
      if (error) throw error;
      toast.success(servidorEditando ? "Cadastro atualizado." : "Servidor cadastrado.");
      setServidorDialog(false);
      await qc.invalidateQueries({ queryKey: ["ferias-servidores"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar o servidor."); }
    finally { setSalvando(false); }
  }

  async function salvarFerias() {
    if (!servidorSelecionado || !inicio || !fim || fim < inicio) return void toast.error("Informe servidor e um período de gozo válido.");
    const admissao = servidorSelecionado.data_admissao ?? servidorSelecionado.periodo_aquisitivo_inicio;
    if (!admissao) return void toast.error("Cadastre a data de entrada na Prefeitura no cadastro do servidor.");
    if (!servidorSelecionado.regime_juridico || !regraServidor) return void toast.error("Informe o regime jurídico do servidor e configure suas regras no painel do administrador.");
    if (Number(diasDireito) !== 30) return void toast.error("O direito anual de férias é fixo em 30 dias.");
    if (avisosConflito.length && !confirmarConflitos) return void toast.error("Confirme ciência das coincidências de férias antes de registrar.");

    const regra = regraServidor;
    const ciclo = calcularCicloAquisitivo(admissao, inicio, regra?.meses_periodo_aquisitivo ?? 12);
    const diasGozo = diasEntre(inicio, fim);
    const diasAbono = Number(abonoDias);
    if (fim > ciclo.fim) return void toast.error("O período de gozo deve terminar até " + dataBR(ciclo.fim) + ", antes do encerramento do ciclo aquisitivo.");
    if (regra) {
      const existentesCiclo = ferias.filter((x) =>
        x.id !== feriasEditando?.id &&
        x.servidor_id === servidorSelecionado.id &&
        x.periodo_aquisitivo_inicio === ciclo.inicio
      );
      if (!regra.permitir_parcelamento && existentesCiclo.length > 0) {
        return void toast.error("A regra atual do regime não permite parcelar as férias.");
      }
      if (existentesCiclo.length + 1 > regra.maximo_parcelas) {
        return void toast.error("O limite de parcelas configurado para este regime foi excedido.");
      }
      if (diasGozo < regra.minimo_dias_parcela) return void toast.error("O período de gozo é inferior ao mínimo de dias configurado para uma parcela.");
      if (diasAbono > 0 && !regra.permitir_abono_pecuniario) return void toast.error("O abono pecuniário não está habilitado para este regime nas regras do administrador.");
      if (diasAbono > regra.dias_abono_maximo) return void toast.error("A quantidade de dias de abono supera o limite configurado pelo administrador.");
      if (adiantamento13o && !regra.permitir_adiantamento_13o) return void toast.error("A antecipação proporcional do 13º não está habilitada para este regime.");
    }
    const registrosCiclo = ferias.filter((x) =>
      x.id !== feriasEditando?.id &&
      x.servidor_id === servidorSelecionado.id &&
      (
        x.periodo_aquisitivo_inicio === ciclo.inicio ||
        (x.periodo_aquisitivo_inicio === admissao && x.inicio >= ciclo.inicio && x.inicio <= ciclo.fim)
      )
    );
    const diasUsados = registrosCiclo.reduce((total, x) => total + Number(x.dias_gozo || 0) + Number(x.dias_abono_pecuniario || 0), 0);
    const saldoAntes = Math.max(0, 30 - diasUsados);
    if (diasGozo + diasAbono > saldoAntes) {
      return void toast.error("O lançamento ultrapassa o saldo de " + saldoAntes + " dia(s) disponível(is) neste ciclo. O direito total é de 30 dias.");
    }
    const conflitoMesmoServidor = ferias.some((x) => x.id !== feriasEditando?.id && x.servidor_id === servidorSelecionado.id && inicio <= x.fim && fim >= x.inicio);
    if (conflitoMesmoServidor) return void toast.error("O próprio servidor já possui férias aprovadas em datas coincidentes.");

    setSalvando(true);
    try {
      const payload = {
        servidor_id: servidorSelecionado.id,
        periodo_aquisitivo_inicio: ciclo.inicio,
        dias_direito: 30,
        dias_abono_pecuniario: diasAbono,
        adiantamento_13o: adiantamento13o,
        inicio, fim, status,
        observacoes: observacoes.trim() || null,
      };
      const { error } = feriasEditando
        ? await supabase.from("gestao_ferias_registros").update(payload).eq("id", feriasEditando.id)
        : await supabase.from("gestao_ferias_registros").insert(payload);
      if (error) throw error;
      toast.success(feriasEditando ? "Programação atualizada." : "Férias programadas.");
      setFeriasDialog(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ferias-registros"] }),
        qc.invalidateQueries({ queryKey: ["ferias-servidores"] }),
      ]);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar as férias."); }
    finally { setSalvando(false); }
  }

  async function excluirFerias(item: Ferias) {
    if (!window.confirm("Excluir esta programação de férias?")) return;
    const { error } = await supabase.from("gestao_ferias_registros").delete().eq("id", item.id);
    if (error) return void toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["ferias-registros"] });
    await qc.invalidateQueries({ queryKey: ["ferias-servidores"] });
    toast.success("Programação excluída.");
  }

  const inicioMes = anoRelatorio + "-" + mesRelatorio + "-01";
  const fimMes = dataParaIso(new Date(Date.UTC(Number(anoRelatorio), Number(mesRelatorio), 0)));
  const registrosMes = feriasVisiveis
    .filter((f) => f.inicio <= fimMes && f.fim >= inicioMes)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  function exportarRelatorio() {
    const linhas: string[][] = [
      ["Nome do servidor", "Dias de gozo", "Período de gozo - intervalo", "13º proporcional", "Regime jurídico"],
      ...registrosMes.map((f) => {
        const s = servidores.find((x) => x.id === f.servidor_id);
        return [s?.nome ?? "", String(f.dias_gozo), dataBR(f.inicio) + " a " + dataBR(f.fim), f.adiantamento_13o ? "SIM" : "NÃO", s?.regime_juridico ?? "Não informado"];
      }),
    ];
    baixarCsv("Relatorio_Ferias_" + anoRelatorio + "-" + mesRelatorio + ".csv", linhas);
    toast.success("Relatório mensal exportado em CSV, compatível com Excel.");
  }

  const carregando = perfilQ.isLoading || setoresQ.isLoading || servidoresQ.isLoading || feriasQ.isLoading || regrasQ.isLoading;
  if (carregando) return <div className="p-8 text-sm text-muted-foreground">Carregando Gestão de Férias...</div>;
  if (servidoresQ.isError || feriasQ.isError || setoresQ.isError || regrasQ.isError) return <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Não foi possível carregar a Gestão de Férias. {String(servidoresQ.error?.message ?? feriasQ.error?.message ?? setoresQ.error?.message ?? regrasQ.error?.message ?? "")}</div>;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Button variant="ghost" onClick={onVoltar} className="-ml-3 mb-2"><ArrowLeft className="h-4 w-4" /> Voltar ao painel</Button>
        <h1 className="text-2xl font-bold tracking-tight">Gestão de Férias</h1>
        <p className="text-sm text-muted-foreground">{transporteSanitario ? "Transporte Sanitário · visualização restrita aos motoristas" : "Controle de períodos aquisitivos, programação e histórico de férias dos servidores"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => abrirServidor()}><Users className="h-4 w-4" /> Novo servidor</Button>
        <Button onClick={() => abrirFerias()} disabled={!servidores.length}><Plus className="h-4 w-4" /> Programar férias</Button>
      </div>
    </div>

    {alertasAquisitivos.length > 0 && <section className="space-y-2 rounded-xl border border-amber-400/60 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
      <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5" /> Alertas de período aquisitivo</h2>
      {alertasAquisitivos.map((a) => <div key={a.servidor.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-white/60 p-3 text-sm dark:bg-black/10"><div><strong>{a.servidor.nome}</strong><div>O período aquisitivo vence em {dataBR(a.vencimento)}.</div><div>Saldo não programado: {a.saldo} dia(s).</div></div><Badge variant="outline">{a.faltam === 0 ? "Vence hoje" : a.faltam < 0 ? "Vencido" : "Faltam " + a.faltam + " dias"}</Badge></div>)}
    </section>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Servidores cadastrados</div><div className="mt-1 text-2xl font-bold">{servidores.length}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Em férias hoje</div><div className="mt-1 text-2xl font-bold">{emFerias}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Próximas programações</div><div className="mt-1 text-2xl font-bold">{proximas}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Dias programados</div><div className="mt-1 text-2xl font-bold">{diasProgramados}</div></div>
    </div>

    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Servidores e períodos de férias</h2>
        <div className="flex flex-wrap gap-2">
          <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar nome, matrícula ou CBO..." value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)}>{["Todas", ...STATUS].map((v) => <option key={v}>{v}</option>)}</select>
        </div>
      </div>
      {filtrados.length === 0 ? <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum servidor cadastrado. Use “Novo servidor” para iniciar o cadastro.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-3">Servidor</th><th className="p-3">Lotação</th><th className="p-3">Regime / CBO</th><th className="p-3">Data de ingresso</th><th className="p-3">Último gozo</th><th className="p-3">Próximo início</th><th className="p-3 text-right">Ações</th></tr></thead>
        <tbody>{filtrados.map((s) => {
          const registros = feriasVisiveis.filter((f) => f.servidor_id === s.id).sort((a, b) => a.inicio.localeCompare(b.inicio));
          const proxima = registros.find((f) => f.fim >= hoje);
          const setor = setores.find((x) => x.id === s.setor_id)?.nome ?? "—";
          const regra = s.regime_juridico ? regraPorRegime[s.regime_juridico] : undefined;
          const admissao = s.data_admissao ?? s.periodo_aquisitivo_inicio;
          const vencimento = admissao && regra ? calcularCicloAquisitivo(admissao, hoje, regra.meses_periodo_aquisitivo).fim : null;
          return <tr key={s.id} className="border-b last:border-0">
            <td className="p-3"><div className="font-semibold">{s.nome}</div><div className="text-xs text-muted-foreground">{s.cargo ?? (s.motorista ? "Motorista" : "Cargo não informado")} {s.matricula ? "· Matrícula " + s.matricula : ""}</div></td>
            <td className="p-3">{setor}{s.motorista && <Badge className="ml-2" variant="secondary">Motorista</Badge>}</td>
            <td className="p-3">{s.regime_juridico ?? "Não informado"}<div className="text-xs text-muted-foreground">CBO: {s.cbo ?? "—"}</div></td>
            <td className="p-3">{admissao ? <>{dataBR(admissao)}<div className="text-xs text-muted-foreground">Ciclo atual até: {dataBR(vencimento)}</div></> : "—"}</td>
            <td className="p-3">{s.ultimo_gozo_inicio ? <>{dataBR(s.ultimo_gozo_inicio)} a {dataBR(s.ultimo_gozo_fim)}</> : "—"}</td>
            <td className="p-3">{proxima ? <div>{dataBR(proxima.inicio)} <span className="text-xs text-muted-foreground">até {dataBR(proxima.fim)}</span><div className="text-xs text-muted-foreground">{proxima.status}</div></div> : "—"}</td>
            <td className="p-3"><div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => abrirFerias(undefined, s.id)}><CalendarDays className="h-4 w-4" /> Férias</Button><Button size="icon" variant="ghost" onClick={() => abrirServidor(s)} aria-label="Editar servidor"><Pencil className="h-4 w-4" /></Button></div></td>
          </tr>;
        })}</tbody>
      </table></div>}
    </section>

    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Programações registradas</h2>
      {feriasVisiveis.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma programação para os filtros selecionados.</p> : <div className="space-y-2">{feriasVisiveis.map((f) => {
        const s = servidores.find((x) => x.id === f.servidor_id);
        return <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div className="min-w-0"><div className="font-medium">{s?.nome ?? "Servidor"} · {s?.regime_juridico ?? "Regime não informado"}</div>
            <div className="text-sm text-muted-foreground">Gozo: {dataBR(f.inicio)} a {dataBR(f.fim)} · {f.dias_gozo} dia(s)</div>
            <div className="text-xs text-muted-foreground">13º proporcional: {f.adiantamento_13o ? "Sim" : "Não"} · Abono: {f.dias_abono_pecuniario || 0} dia(s)</div>
            {f.observacoes && <div className="mt-1 text-xs text-muted-foreground">{f.observacoes}</div>}
          </div>
          <div className="flex items-center gap-2"><Badge variant={f.status === "Aprovada" ? "default" : "outline"}>{f.status}</Badge><Button size="icon" variant="ghost" onClick={() => abrirFerias(f)} aria-label="Editar férias"><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => void excluirFerias(f)} aria-label="Excluir férias"><Trash2 className="h-4 w-4" /></Button></div>
        </div>;
      })}</div>}
    </section>

    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="flex items-center gap-2 font-semibold"><FileSpreadsheet className="h-5 w-5" /> Relatório mensal de férias</h2><p className="text-sm text-muted-foreground">Inclui períodos de gozo que tenham pelo menos um dia dentro do mês selecionado.</p></div>
        <div className="flex flex-wrap items-end gap-2"><div className="space-y-1"><Label>Mês</Label><select className="h-10 rounded-md border bg-background px-3 text-sm" value={mesRelatorio} onChange={(e) => setMesRelatorio(e.target.value)}>{Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => <option key={m} value={m}>{new Date(2020, Number(m) - 1, 1).toLocaleDateString("pt-BR", { month: "long" })}</option>)}</select></div><div className="space-y-1"><Label>Ano</Label><Input className="w-28" type="number" min="2000" max="2100" value={anoRelatorio} onChange={(e) => setAnoRelatorio(e.target.value)} /></div><Button onClick={exportarRelatorio} disabled={!anoRelatorio || registrosMes.length === 0}><Download className="h-4 w-4" /> Exportar CSV / Excel</Button></div>
      </div>
      {registrosMes.length === 0 ? <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">Nenhuma férias programada para o mês selecionado.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Nome do servidor</th><th className="p-2">Dias de gozo</th><th className="p-2">Período de gozo - intervalo</th><th className="p-2">13º proporcional</th><th className="p-2">Regime jurídico</th></tr></thead><tbody>{registrosMes.map((f) => { const s = servidores.find((x) => x.id === f.servidor_id); return <tr key={f.id} className="border-b last:border-0"><td className="p-2">{s?.nome ?? "—"}</td><td className="p-2">{f.dias_gozo}</td><td className="p-2">{dataBR(f.inicio)} a {dataBR(f.fim)}</td><td className="p-2">{f.adiantamento_13o ? "SIM" : "NÃO"}</td><td className="p-2">{s?.regime_juridico ?? "Não informado"}</td></tr>; })}</tbody></table></div>}
    </section>

    <Dialog open={servidorDialog} onOpenChange={setServidorDialog}>
      <DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{servidorEditando ? "Editar servidor" : "Cadastrar servidor"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label>Nome completo *</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div className="space-y-1"><Label>Matrícula</Label><Input value={matricula} onChange={(e) => setMatricula(e.target.value)} /></div>
          <div className="space-y-1"><Label>Cargo</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} /></div>
          <div className="space-y-1"><Label>Código CBO</Label><Input value={cbo} onChange={(e) => setCbo(e.target.value)} placeholder="Ex.: 4110-10" /></div>
          <div className="space-y-1"><Label>Regime jurídico *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={regimeJuridico} onChange={(e) => setRegimeJuridico(e.target.value as Regime | "")}><option value="">Selecione</option><option value="CLT">CLT</option><option value="Estatutário">Estatutário</option></select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Lotação *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={setorId} onChange={(e) => setSetorId(e.target.value)} disabled={transporteSanitario}>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={motorista} onChange={(e) => setMotorista(e.target.checked)} disabled={transporteSanitario} /> Motorista</label>
          <div className="space-y-1"><Label>Data de entrada na Prefeitura *</Label><Input type="date" value={dataAdmissaoServidor} onChange={(e) => setDataAdmissaoServidor(e.target.value)} /></div>
          <div className="space-y-1"><Label>Último gozo - início</Label><Input type="date" value={ultimoGozoInicio} onChange={(e) => setUltimoGozoInicio(e.target.value)} /></div>
          <div className="space-y-1"><Label>Último gozo - término</Label><Input type="date" value={ultimoGozoFim} onChange={(e) => setUltimoGozoFim(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea value={observacoesServidor} onChange={(e) => setObservacoesServidor(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setServidorDialog(false)}>Cancelar</Button><Button onClick={() => void salvarServidor()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar servidor"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={feriasDialog} onOpenChange={(open) => { setFeriasDialog(open); if (!open) setConfirmarConflitos(false); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{feriasEditando ? "Editar programação de férias" : "Programar férias"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label>Servidor</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={servidorId} onChange={(e) => { setServidorId(e.target.value); setAdiantamento13o(false); setAbonoDias("0"); setConfirmarConflitos(false); }}>{servidores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
          <div className="space-y-1"><Label>Data de entrada na Prefeitura</Label><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">{dataBR(servidorSelecionado?.data_admissao ?? servidorSelecionado?.periodo_aquisitivo_inicio ?? null)}</div></div>
          <div className="rounded-md bg-muted/40 p-3 text-sm sm:col-span-2"><div className="font-medium">Regime: {servidorSelecionado?.regime_juridico ?? "Não informado"} · Direito anual: 30 dias</div><div className="text-xs text-muted-foreground">{regraServidor ? "Parcelamento: " + (regraServidor.permitir_parcelamento ? "permitido até " + regraServidor.maximo_parcelas + " períodos" : "não permitido") + " · Abono: " + (regraServidor.permitir_abono_pecuniario ? "até " + regraServidor.dias_abono_maximo + " dias" : "não habilitado") : "As regras deste regime ainda não foram configuradas no painel do administrador."}</div></div>
          
          <div className="space-y-1"><Label>Período de gozo - início *</Label><Input type="date" value={inicio} onChange={(e) => { setInicio(e.target.value); setConfirmarConflitos(false); }} /></div>
          <div className="space-y-1"><Label>Período de gozo - término *</Label><Input type="date" value={fim} onChange={(e) => { setFim(e.target.value); setConfirmarConflitos(false); }} /></div>
          <div className="space-y-1"><Label>Direito anual de férias</Label><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm font-medium">30 dias</div></div>
          <div className="rounded-lg border bg-muted/30 p-3 text-sm sm:col-span-2">
            {admissaoForm && cicloForm ? <>
              <div className="font-medium">Saldo deste período aquisitivo: {saldoAntesLancamento} de 30 dias disponíveis</div>
              {diasGozoForm > 0 && saldoDepoisLancamento > 0 && <p className="mt-1 text-amber-800 dark:text-amber-300">Após este gozo, ainda restarão {saldoDepoisLancamento} dia(s) de férias. Esse saldo deverá ser usufruído até {dataBR(cicloForm.fim)}, antes do encerramento do período aquisitivo.</p>}
              {diasGozoForm > 0 && saldoDepoisLancamento === 0 && <p className="mt-1 text-emerald-700 dark:text-emerald-300">Este lançamento utilizará todo o saldo de 30 dias do período aquisitivo.</p>}
              {diasGozoForm > 0 && saldoDepoisLancamento < 0 && <p className="mt-1 text-destructive">O período informado ultrapassa o saldo disponível em {Math.abs(saldoDepoisLancamento)} dia(s).</p>}
              {fim && fim > cicloForm.fim && <p className="mt-1 font-medium text-destructive">O término informado ultrapassa o limite do ciclo aquisitivo: {dataBR(cicloForm.fim)}.</p>}
            </> : <p className="text-amber-800 dark:text-amber-300">Cadastre a data de entrada na Prefeitura no cadastro do servidor para calcular o saldo e o prazo do período aquisitivo.</p>}
          </div>
          <div className="space-y-1"><Label>Situação</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value as "Em análise" | "Aprovada")}>{STATUS.map((v) => <option key={v}>{v}</option>)}</select></div>
          <div className="space-y-1"><Label>Dias de abono pecuniário</Label><Input type="number" min="0" max={regraServidor?.dias_abono_maximo ?? 10} value={abonoDias} onChange={(e) => setAbonoDias(e.target.value)} disabled={!regraServidor?.permitir_abono_pecuniario} /><p className="text-xs text-muted-foreground">{regraServidor?.permitir_abono_pecuniario ? "Limite configurado: " + regraServidor.dias_abono_maximo + " dia(s)." : "Abono não habilitado nas regras do regime."}</p></div>
          <div className="space-y-1"><Label>13º proporcional</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={adiantamento13o ? "sim" : "nao"} onChange={(e) => setAdiantamento13o(e.target.value === "sim")} disabled={!regraServidor?.permitir_adiantamento_13o}><option value="nao">Não</option><option value="sim">Sim</option></select><p className="text-xs text-muted-foreground">{regraServidor?.permitir_adiantamento_13o ? "Confirme se deseja solicitar a antecipação proporcional do 13º." : "Opção não habilitada para este regime nas regras administrativas."}</p></div>
          <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} /></div>
        </div>

        {avisoAnoAnterior && <div className="rounded-lg border border-amber-400/60 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/20 dark:text-amber-100"><div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Histórico semelhante no ano anterior</div><p className="mt-1">{avisoAnoAnterior}</p></div>}
        {avisosConflito.length > 0 && <div className="space-y-2 rounded-lg border border-orange-400/60 bg-orange-50 p-3 text-sm text-orange-950 dark:bg-orange-950/20 dark:text-orange-100"><div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Coincidência de períodos identificada</div><ul className="list-disc space-y-1 pl-5">{avisosConflito.map((a, i) => <li key={i}>{a.mensagem}</li>)}</ul><label className="mt-2 flex items-start gap-2"><input type="checkbox" checked={confirmarConflitos} onChange={(e) => setConfirmarConflitos(e.target.checked)} className="mt-1" /><span>Estou ciente da coincidência e desejo continuar com a programação.</span></label></div>}

        <DialogFooter><Button variant="outline" onClick={() => setFeriasDialog(false)}>Cancelar</Button><Button onClick={() => void salvarFerias()} disabled={salvando || (avisosConflito.length > 0 && !confirmarConflitos)}>{salvando ? "Salvando..." : "Salvar programação"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
