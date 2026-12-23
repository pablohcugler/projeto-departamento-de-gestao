import { useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { gerarRelatorioAdiantamento, type AnexoRelatorio } from "@/lib/relatorio-adiantamento";
import { gerarAnexoIIDespesas, gerarDepositoSaldoRemanescente } from "@/lib/relatorios-prestacao-adiantamento";
import { gerarAnexoIIDiariasMotoristas, gerarRelatorioKmMotoristas, type LinhaDiariaMotorista } from "@/lib/relatorios-diarias-motoristas";
import { criarArquivoZip } from "@/lib/zip";
import { otimizarPdfAnexo } from "@/lib/pdf-compression";
import { QUERY_KEY_LIMITE_ANEXOS, LIMITE_ANEXOS_PADRAO_MB, obterLimiteAnexosMB, validarTamanhoAnexo } from "@/lib/limite-anexos";
import {
  AlertTriangle, ArrowLeft, Calculator, CalendarClock, CheckCircle2, CircleDollarSign,
  FileText, FileImage, Files, Paperclip, Pencil, Plus, RefreshCw, RotateCcw, Search, Settings2, Trash2, Upload, Wallet, X, Download, Archive, Eye, EyeOff, Users,
} from "lucide-react";

type Adiantamento = Tables<"adiantamentos">;
type NotaDespesa = Tables<"adiantamento_notas">;
type DocumentoComplementar = Tables<"adiantamento_nota_documentos">;
type ArquivoPrestacao = Tables<"adiantamento_prestacao_arquivos">;
type Motorista = Tables<"adiantamento_motoristas">;

const LIMITE_DOCUMENTOS_COMPLEMENTARES = 20;
const LIMITE_TOTAL_COMPLEMENTARES_BYTES = 100 * 1024 * 1024;

function somarDias(data: string, dias: number): string {
  if (!data || !Number.isInteger(dias) || dias <= 0) return "";
  const [ano, mes, dia] = data.split("-").map(Number);
  if (!ano || !mes || !dia) return "";
  const resultado = new Date(Date.UTC(ano, mes - 1, dia));
  // O dia do recebimento é o primeiro dia do período.
  resultado.setUTCDate(resultado.getUTCDate() + dias - 1);
  return resultado.toISOString().slice(0, 10);
}

function dataBR(data: string): string {
  if (!data) return "—";
  const [ano, mes, dia] = data.split("-");
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : data;
}

function diferencaDias(dataFinal: string, dataInicial: string): number {
  const [anoFinal = 0, mesFinal = 1, diaFinal = 1] = dataFinal.split("-").map(Number);
  const [anoInicial = 0, mesInicial = 1, diaInicial = 1] = dataInicial.split("-").map(Number);
  const finalUtc = Date.UTC(anoFinal, mesFinal - 1, diaFinal);
  const inicialUtc = Date.UTC(anoInicial, mesInicial - 1, diaInicial);
  return Math.round((finalUtc - inicialUtc) / 86_400_000);
}

function moedaBRL(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return "Não informado";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(valor));
}

function lerValorMonetario(valor: string): number | null {
  const limpo = valor.trim().replace(/R\$|\s/g, "");
  if (!limpo) return null;
  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : limpo;
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalizado)) return null;
  const numero = Number(normalizado);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.round(numero * 100) / 100;
}

function valorParaInput(valor: number | null | undefined): string {
  return valor === null || valor === undefined
    ? ""
    : Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function kmBR(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return "—";
  return Math.round(Number(valor)).toLocaleString("pt-BR");
}

function lerQuilometragem(valor: string): number | null {
  const normalizado = valor.trim().replace(/\s/g, "").replace(/\./g, "");
  if (!/^\d+$/.test(normalizado)) return null;
  const numero = Number(normalizado);
  return Number.isSafeInteger(numero) && numero >= 0 ? numero : null;
}

function cpfValido(valor: string): boolean {
  const cpf = valor.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calcular = (base: string, peso: number) => {
    let soma = 0;
    for (const digito of base) soma += Number(digito) * peso--;
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return calcular(cpf.slice(0, 9), 10) === Number(cpf[9])
    && calcular(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

function formatarCpf(valor: string | null): string {
  if (!valor) return "CPF pendente";
  const cpf = valor.replace(/\D/g, "");
  return cpf.length === 11 ? cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : valor;
}

function dataHojeLocal(): string {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function tamanhoArquivo(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function validarArquivo(file: File, limiteMB: number): string | null {
  const extensao = file.name.split(".").pop()?.toLowerCase() ?? "";
  const extensoesImagem = ["jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif"];
  const mimeValido = file.type === "application/pdf"
    || (file.type.startsWith("image/") && file.type !== "image/svg+xml");
  const extensaoValida = extensao === "pdf" || extensoesImagem.includes(extensao);
  if (!mimeValido && !extensaoValida) return "Anexe somente arquivos PDF ou imagens (JPG, PNG, WEBP, GIF, AVIF ou HEIC).";
  if (file.type === "image/svg+xml" || extensao === "svg") return "Arquivos SVG não são aceitos. Anexe uma imagem em formato raster ou PDF.";
  return validarTamanhoAnexo(file, limiteMB);
}

function validarDocumentoComplementar(file: File, limiteMB: number): string | null {
  const extensao = file.name.split(".").pop()?.toLowerCase() ?? "";
  const extensoesPermitidas = [
    "pdf", "jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif",
    "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt",
  ];
  const mimePermitido = file.type === "application/pdf"
    || file.type.startsWith("image/")
    || file.type === "application/msword"
    || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    || file.type === "application/vnd.ms-excel"
    || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    || file.type === "application/vnd.ms-powerpoint"
    || file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    || file.type === "text/plain";
  if (extensao === "svg" || file.type === "image/svg+xml") return "Arquivos SVG não são aceitos.";
  if (!extensoesPermitidas.includes(extensao) && !mimePermitido) {
    return "Formato não permitido. Use PDF, imagens, Word, Excel, PowerPoint ou TXT.";
  }
  return validarTamanhoAnexo(file, limiteMB);
}

export function Adiantamentos({ onVoltar }: { onVoltar: () => void }) {
  const qc = useQueryClient();
  const limiteAnexosQ = useQuery({
    queryKey: QUERY_KEY_LIMITE_ANEXOS,
    queryFn: obterLimiteAnexosMB,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const limiteAnexosMB = limiteAnexosQ.data ?? LIMITE_ANEXOS_PADRAO_MB;

  const inputArquivo = useRef<HTMLInputElement>(null);
  const inputAnexoPosterior = useRef<HTMLInputElement>(null);
  const [notaParaAnexar, setNotaParaAnexar] = useState<NotaDespesa | null>(null);
  const [anexandoNotaId, setAnexandoNotaId] = useState<string | null>(null);
  const inputDocumentosPosteriores = useRef<HTMLInputElement>(null);
  const [notaParaDocumentos, setNotaParaDocumentos] = useState<NotaDespesa | null>(null);
  const [anexandoDocumentosNotaId, setAnexandoDocumentosNotaId] = useState<string | null>(null);
  const inputDocumentosComplementares = useRef<HTMLInputElement>(null);
  const inputComprovanteDevolucao = useRef<HTMLInputElement>(null);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [mostrarEncerrados, setMostrarEncerrados] = useState(false);
  const [processoSelecionado, setProcessoSelecionado] = useState<Adiantamento | null>(null);
  const [modalidadeProcesso, setModalidadeProcesso] = useState<"convencional" | "diaria_motoristas">("convencional");
  const [dialogMotoristasAberto, setDialogMotoristasAberto] = useState(false);
  const [dialogEditarMotoristaAberto, setDialogEditarMotoristaAberto] = useState(false);
  const [motoristaEditando, setMotoristaEditando] = useState<Motorista | null>(null);
  const [nomeMotorista, setNomeMotorista] = useState("");
  const [cpfMotorista, setCpfMotorista] = useState("");
  const [salvandoMotorista, setSalvandoMotorista] = useState(false);
  const [motoristaId, setMotoristaId] = useState("");
  const [cidadeDestino, setCidadeDestino] = useState("");
  const [kmSaida, setKmSaida] = useState("");
  const [kmRetorno, setKmRetorno] = useState("");
  const [dialogExcluirProcessoAberto, setDialogExcluirProcessoAberto] = useState(false);
  const [senhaExclusaoProcesso, setSenhaExclusaoProcesso] = useState("");
  const [excluindoProcesso, setExcluindoProcesso] = useState(false);
  const permissaoExclusaoQ = useQuery({
    queryKey: ["permissao-exclusao-adiantamento"],
    queryFn: async () => {
      const { data: auth, error } = await supabase.auth.getUser();
      if (error || !auth.user) return { userId: null, admin: false, email: null };
      const { data: admin, error: roleError } = await supabase.rpc("has_role", {
        _user_id: auth.user.id,
        _role: "admin",
      });
      if (roleError) throw roleError;
      return { userId: auth.user.id, admin: admin === true, email: auth.user.email ?? null };
    },
    staleTime: 60_000,
  });

  const [processo1Doc, setProcesso1Doc] = useState("");
  const [dataRecebimento, setDataRecebimento] = useState("");
  const [periodoAplicacao, setPeriodoAplicacao] = useState("");
  const [numeroEmpenho, setNumeroEmpenho] = useState("");
  const [valorRecebidoProcesso, setValorRecebidoProcesso] = useState("");

  const [dialogNotaAberto, setDialogNotaAberto] = useState(false);
  const [salvandoNota, setSalvandoNota] = useState(false);
  const [numeroNota, setNumeroNota] = useState("");
  const [dataNota, setDataNota] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [descricaoNota, setDescricaoNota] = useState("");
  const [justificativaNota, setJustificativaNota] = useState("");
  const [arquivoNota, setArquivoNota] = useState<File | null>(null);
  const [arquivosComplementares, setArquivosComplementares] = useState<File[]>([]);
  const [valorDespesa, setValorDespesa] = useState("");
  const [notaValorEditando, setNotaValorEditando] = useState<NotaDespesa | null>(null);
  const [valorDespesaEdicao, setValorDespesaEdicao] = useState("");
  const [dialogValorNotaAberto, setDialogValorNotaAberto] = useState(false);
  const [dialogJustificativaAberto, setDialogJustificativaAberto] = useState(false);
  const [justificativaEditando, setJustificativaEditando] = useState("");
  const [salvandoJustificativa, setSalvandoJustificativa] = useState(false);
  const [notaExcluindo, setNotaExcluindo] = useState<NotaDespesa | null>(null);
  const [excluindoNota, setExcluindoNota] = useState(false);
  const [gerandoRelatorioNotaId, setGerandoRelatorioNotaId] = useState<string | null>(null);
  const [salvandoValorNota, setSalvandoValorNota] = useState(false);
  const [dialogResumoAberto, setDialogResumoAberto] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [dialogReabrirAberto, setDialogReabrirAberto] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);
  const [comprovanteDevolucao, setComprovanteDevolucao] = useState<File | null>(null);
  const [enviandoComprovante, setEnviandoComprovante] = useState(false);
  const [gerandoPrestacao, setGerandoPrestacao] = useState(false);
  const [dialogArquivosPrestacao, setDialogArquivosPrestacao] = useState(false);

  const [dialogEditarProcessoAberto, setDialogEditarProcessoAberto] = useState(false);
  const [salvandoEdicaoProcesso, setSalvandoEdicaoProcesso] = useState(false);
  const [edicaoProcesso1Doc, setEdicaoProcesso1Doc] = useState("");
  const [edicaoDataRecebimento, setEdicaoDataRecebimento] = useState("");
  const [edicaoPeriodoAplicacao, setEdicaoPeriodoAplicacao] = useState("");
  const [edicaoNumeroEmpenho, setEdicaoNumeroEmpenho] = useState("");

  const consulta = useQuery({
    queryKey: ["adiantamentos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("adiantamentos")
        .select("*")
        .order("data_vencimento", { ascending: true });
      if (error) throw error;
      return data as Adiantamento[];
    },
  });

  const motoristasQ = useQuery({
    queryKey: ["adiantamento-motoristas"],
    enabled: dialogMotoristasAberto
      || modalidadeProcesso === "diaria_motoristas"
      || processoSelecionado?.modalidade === "diaria_motoristas",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("adiantamento_motoristas")
        .select("*")
        .eq("ativo", true)
        .order("nome", { ascending: true });
      if (error) throw error;
      return data as Motorista[];
    },
  });

  const documentosQ = useQuery({
    queryKey: ["adiantamento-nota-documentos", processoSelecionado?.id],
    enabled: !!processoSelecionado?.id,
    queryFn: async () => {
      if (!processoSelecionado?.id) return [];
      const { data, error } = await supabase
        .from("adiantamento_nota_documentos")
        .select("*")
        .eq("adiantamento_id", processoSelecionado.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as DocumentoComplementar[];
    },
  });

  const arquivosPrestacaoQ = useQuery({
    queryKey: ["adiantamento-prestacao-arquivos", processoSelecionado?.id],
    enabled: !!processoSelecionado?.id,
    queryFn: async () => {
      if (!processoSelecionado?.id) return [];
      const { data, error } = await supabase
        .from("adiantamento_prestacao_arquivos")
        .select("*")
        .eq("adiantamento_id", processoSelecionado.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as ArquivoPrestacao[];
    },
  });

  const documentosPorNota = useMemo(() => {
    const porNota = new Map<string, DocumentoComplementar[]>();
    for (const documento of documentosQ.data ?? []) {
      const atuais = porNota.get(documento.nota_id) ?? [];
      atuais.push(documento);
      porNota.set(documento.nota_id, atuais);
    }
    return porNota;
  }, [documentosQ.data]);

  const notasQ = useQuery({
    queryKey: ["adiantamento-notas", processoSelecionado?.id],
    enabled: !!processoSelecionado?.id,
    queryFn: async () => {
      if (!processoSelecionado?.id) return [];
      const { data, error } = await supabase
        .from("adiantamento_notas")
        .select("*")
        .eq("adiantamento_id", processoSelecionado.id)
        .order("data_nota", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as NotaDespesa[];
    },
  });

  const lista = consulta.data ?? [];
  const hojeLocal = dataHojeLocal();
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    const correspondentes = lista.filter((item) => {
      const correspondeBusca = !termo || [
        item.processo_1doc,
        item.numero_empenho,
        dataBR(item.data_recebimento),
        dataBR(item.data_vencimento),
      ].join(" ").toLocaleLowerCase("pt-BR").includes(termo);
      const correspondeStatus = mostrarEncerrados || !item.finalizado;
      return correspondeBusca && correspondeStatus;
    });

    // Processos em execução sempre vêm primeiro. Dentro de cada grupo,
    // mantém a ordenação por data de vencimento.
    return [...correspondentes].sort((a, b) => {
      const statusA = a.finalizado ? 1 : 0;
      const statusB = b.finalizado ? 1 : 0;
      if (statusA !== statusB) return statusA - statusB;
      return a.data_vencimento.localeCompare(b.data_vencimento);
    });
  }, [lista, busca, mostrarEncerrados]);

  const dias = Number(periodoAplicacao);
  const dataVencimento = somarDias(dataRecebimento, dias);

  function abrirCadastroMotorista(motorista?: Motorista) {
    setMotoristaEditando(motorista ?? null);
    setNomeMotorista(motorista?.nome ?? "");
    setCpfMotorista(motorista?.cpf ?? "");
    setDialogMotoristasAberto(false);
    setDialogEditarMotoristaAberto(true);
  }

  async function salvarMotorista(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cpf = cpfMotorista.replace(/\D/g, "");
    if (!nomeMotorista.trim()) {
      toast.error("Informe o nome completo do motorista.");
      return;
    }
    if (cpf && !cpfValido(cpf)) {
      toast.error("Informe um CPF válido com 11 dígitos ou deixe o campo em branco para preencher posteriormente.");
      return;
    }
    setSalvandoMotorista(true);
    const payload = {
      nome: nomeMotorista.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR"),
      cpf: cpf || null,
      updated_at: new Date().toISOString(),
    };
    const resultado = motoristaEditando
      ? await supabase.from("adiantamento_motoristas").update(payload).eq("id", motoristaEditando.id)
      : await supabase.from("adiantamento_motoristas").insert(payload);
    setSalvandoMotorista(false);
    if (resultado.error) {
      toast.error(resultado.error.message.toLowerCase().includes("unique")
        ? "Já existe um motorista cadastrado com esse nome ou CPF."
        : "Não foi possível salvar o motorista: " + resultado.error.message);
      return;
    }
    toast.success(motoristaEditando ? "Cadastro do motorista atualizado." : "Motorista cadastrado.");
    setDialogEditarMotoristaAberto(false);
    setMotoristaEditando(null);
    setNomeMotorista("");
    setCpfMotorista("");
    await qc.invalidateQueries({ queryKey: ["adiantamento-motoristas"] });
    setDialogMotoristasAberto(true);
  }

  function limparFormularioProcesso() {
    setProcesso1Doc("");
    setDataRecebimento("");
    setPeriodoAplicacao("");
    setNumeroEmpenho("");
    setValorRecebidoProcesso("");
    setModalidadeProcesso("convencional");
  }

  function fecharDialogProcesso() {
    if (salvando) return;
    setDialogAberto(false);
    limparFormularioProcesso();
  }

  async function salvarProcesso(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const valorRecebidoNovo = lerValorMonetario(valorRecebidoProcesso);
    if (!processo1Doc.trim() || !dataRecebimento || !Number.isInteger(dias) || dias <= 0 || !dataVencimento || !numeroEmpenho.trim() || valorRecebidoNovo === null) {
      toast.error("Preencha todos os campos com informações válidas, incluindo o valor recebido.");
      return;
    }

    setSalvando(true);
    const { error } = await supabase.from("adiantamentos").insert({
      processo_1doc: processo1Doc.trim(),
      data_recebimento: dataRecebimento,
      periodo_aplicacao_dias: dias,
      data_vencimento: dataVencimento,
      numero_empenho: numeroEmpenho.trim(),
      valor_recebido: valorRecebidoNovo,
      ...(modalidadeProcesso === "diaria_motoristas" ? { modalidade: "diaria_motoristas" as const } : {}),
    });
    setSalvando(false);

    if (error) {
      console.error("Erro ao salvar adiantamento:", error);
      toast.error(error.message.includes("adiantamentos")
        ? "Não foi possível salvar. Confirme se a migração do módulo Adiantamentos já foi aplicada no Lovable Cloud."
        : "Não foi possível cadastrar o processo. " + error.message);
      return;
    }

    toast.success("Processo de adiantamento cadastrado com sucesso.");
    setDialogAberto(false);
    limparFormularioProcesso();
    await qc.invalidateQueries({ queryKey: ["adiantamentos"] });
  }

  async function confirmarExclusaoProcesso() {
    if (!processoSelecionado || excluindoProcesso) return;
    const permissao = permissaoExclusaoQ.data;
    if (!permissao?.userId || !permissao.email
      || (!permissao.admin && processoSelecionado.user_id !== permissao.userId)) {
      toast.error("Você não tem permissão para excluir este processo.");
      return;
    }
    if (!senhaExclusaoProcesso) {
      toast.error("Digite sua senha para confirmar a exclusão.");
      return;
    }
    setExcluindoProcesso(true);
    try {
      const { error: erroSenha } = await supabase.auth.signInWithPassword({
        email: permissao.email,
        password: senhaExclusaoProcesso,
      });
      if (erroSenha) throw new Error("Senha incorreta. O processo não foi excluído.");

      const id = processoSelecionado.id;
      const [{ data: notas, error: erroNotas }, { data: docs, error: erroDocs }, { data: arquivos, error: erroArquivos }] = await Promise.all([
        supabase.from("adiantamento_notas").select("arquivo_caminho").eq("adiantamento_id", id),
        supabase.from("adiantamento_nota_documentos").select("arquivo_caminho").eq("adiantamento_id", id),
        supabase.from("adiantamento_prestacao_arquivos").select("arquivo_caminho").eq("adiantamento_id", id),
      ]);
      if (erroNotas || erroDocs || erroArquivos) {
        throw new Error("Não foi possível listar todos os arquivos vinculados. Nenhum dado foi excluído.");
      }
      const caminhos = [
        ...(notas ?? []).map((item) => item.arquivo_caminho),
        ...(docs ?? []).map((item) => item.arquivo_caminho),
        ...(arquivos ?? []).map((item) => item.arquivo_caminho),
      ].filter((item): item is string => !!item);
      for (let i = 0; i < caminhos.length; i += 100) {
        const { error } = await supabase.storage.from("anexos").remove(caminhos.slice(i, i + 100));
        if (error) throw new Error("Falha ao remover arquivos anexados. O cadastro do processo foi preservado; tente novamente. " + error.message);
      }

      const { error } = await supabase.rpc("excluir_adiantamento", { p_adiantamento_id: id });
      if (error) throw error;

      toast.success("Processo de adiantamento excluído definitivamente.");
      setDialogExcluirProcessoAberto(false);
      setSenhaExclusaoProcesso("");
      setProcessoSelecionado(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["adiantamentos"] }),
        qc.invalidateQueries({ queryKey: ["adiantamento-notas"] }),
        qc.invalidateQueries({ queryKey: ["adiantamento-nota-documentos"] }),
        qc.invalidateQueries({ queryKey: ["adiantamento-prestacao-arquivos"] }),
      ]);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível excluir o processo.");
    } finally {
      setExcluindoProcesso(false);
    }
  }

  function abrirDialogNovaNota() {
    if (!processoSelecionado || processoSelecionado.finalizado) {
      toast.error("Este adiantamento já foi finalizado.");
      return;
    }
    setValorDespesa("");
    setMotoristaId("");
    setCidadeDestino("");
    setKmSaida("");
    setKmRetorno("");
    setDialogNotaAberto(true);
  }

  function limparFormularioNota() {
    setNumeroNota("");
    setDataNota("");
    setFornecedor("");
    setDescricaoNota("");
    setJustificativaNota("");
    setArquivoNota(null);
    setArquivosComplementares([]);
    setValorDespesa("");
    setMotoristaId("");
    setCidadeDestino("");
    setKmSaida("");
    setKmRetorno("");
    if (inputArquivo.current) inputArquivo.current.value = "";
    if (inputDocumentosComplementares.current) inputDocumentosComplementares.current.value = "";
  }

  function fecharDialogNota() {
    if (salvandoNota) return;
    setDialogNotaAberto(false);
    limparFormularioNota();
  }

  function selecionarArquivo(file?: File) {
    if (!file) {
      setArquivoNota(null);
      return;
    }
    const erro = validarArquivo(file, limiteAnexosMB);
    if (erro) {
      setArquivoNota(null);
      if (inputArquivo.current) inputArquivo.current.value = "";
      toast.error(erro);
      return;
    }
    setArquivoNota(file);
  }

  function selecionarDocumentosComplementares(files: FileList | null) {
    if (!files?.length) return;
    const novos = Array.from(files);
    const combinados = [...arquivosComplementares];
    for (const arquivo of novos) {
      const erro = validarDocumentoComplementar(arquivo, limiteAnexosMB);
      if (erro) {
        toast.error(erro);
        continue;
      }
      const duplicado = combinados.some((existente) =>
        existente.name === arquivo.name
        && existente.size === arquivo.size
        && existente.lastModified === arquivo.lastModified
      );
      if (!duplicado) combinados.push(arquivo);
    }
    if (combinados.length > LIMITE_DOCUMENTOS_COMPLEMENTARES) {
      toast.error(`É permitido anexar até ${LIMITE_DOCUMENTOS_COMPLEMENTARES} documentos complementares por nota.`);
      return;
    }
    const tamanhoTotal = combinados.reduce((total, arquivo) => total + arquivo.size, 0);
    if (tamanhoTotal > LIMITE_TOTAL_COMPLEMENTARES_BYTES) {
      toast.error("O conjunto de documentos complementares não pode ultrapassar 100 MB.");
      return;
    }
    setArquivosComplementares(combinados);
    if (inputDocumentosComplementares.current) inputDocumentosComplementares.current.value = "";
  }

  function removerDocumentoComplementar(indice: number) {
    setArquivosComplementares((atuais) => atuais.filter((_, i) => i !== indice));
  }

  async function anexarDocumentosComplementaresPosteriores(files: FileList | null) {
    const nota = notaParaDocumentos;
    if (!files?.length || !nota || !processoSelecionado || processoSelecionado.finalizado || anexandoDocumentosNotaId) return;

    const selecionados = Array.from(files);
    const existentes = documentosPorNota.get(nota.id) ?? [];
    if (existentes.length + selecionados.length > LIMITE_DOCUMENTOS_COMPLEMENTARES) {
      toast.error(`É permitido anexar até ${LIMITE_DOCUMENTOS_COMPLEMENTARES} documentos complementares por nota. Já existem ${existentes.length}.`);
      if (inputDocumentosPosteriores.current) inputDocumentosPosteriores.current.value = "";
      return;
    }

    const tamanhoAtual = existentes.reduce((total, documento) => total + documento.arquivo_tamanho_bytes, 0);
    const tamanhoNovo = selecionados.reduce((total, arquivo) => total + arquivo.size, 0);
    if (tamanhoAtual + tamanhoNovo > LIMITE_TOTAL_COMPLEMENTARES_BYTES) {
      toast.error("O conjunto de documentos complementares não pode ultrapassar 100 MB por nota.");
      if (inputDocumentosPosteriores.current) inputDocumentosPosteriores.current.value = "";
      return;
    }

    for (const arquivo of selecionados) {
      const erro = validarDocumentoComplementar(arquivo, limiteAnexosMB);
      if (erro) {
        toast.error(`${arquivo.name}: ${erro}`);
        if (inputDocumentosPosteriores.current) inputDocumentosPosteriores.current.value = "";
        return;
      }
    }

    setAnexandoDocumentosNotaId(nota.id);
    const caminhosEnviados: string[] = [];
    try {
      const documentosInserir: Array<{
        id: string;
        adiantamento_id: string;
        nota_id: string;
        arquivo_nome: string;
        arquivo_caminho: string;
        arquivo_mime_type: string;
        arquivo_tamanho_bytes: number;
      }> = [];

      for (const arquivo of selecionados) {
        const documentoId = crypto.randomUUID();
        const nomeSeguro = arquivo.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
        const caminho = `adiantamento/${processoSelecionado.id}/${nota.id}/complementares/${documentoId}_${nomeSeguro}`;
        const preparado = await otimizarPdfAnexo(arquivo);
        const erroTamanhoFinal = validarTamanhoAnexo({ name: arquivo.name, size: preparado.arquivo.size }, limiteAnexosMB);
        if (erroTamanhoFinal) throw new Error(erroTamanhoFinal);
        const arquivoParaEnvio = preparado.arquivo;
        const mime = arquivo.type || "application/octet-stream";
        const { error } = await supabase.storage.from("anexos").upload(caminho, arquivoParaEnvio, {
          contentType: mime,
          upsert: false,
        });
        if (error) throw new Error(`Falha ao enviar "${arquivo.name}": ${error.message}`);
        caminhosEnviados.push(caminho);
        documentosInserir.push({
          id: documentoId,
          adiantamento_id: processoSelecionado.id,
          nota_id: nota.id,
          arquivo_nome: arquivo.name,
          arquivo_caminho: caminho,
          arquivo_mime_type: mime,
          arquivo_tamanho_bytes: arquivoParaEnvio.size,
        });
      }

      const { error } = await supabase.from("adiantamento_nota_documentos").insert(documentosInserir);
      if (error) throw new Error("Os arquivos foram enviados, mas não foi possível registrar os documentos: " + error.message);

      toast.success(`${selecionados.length} documento(s) complementar(es) anexado(s) à nota nº ${nota.numero_nota}.`);
      await qc.invalidateQueries({ queryKey: ["adiantamento-nota-documentos", processoSelecionado.id] });
    } catch (erro) {
      if (caminhosEnviados.length > 0) {
        const { error } = await supabase.storage.from("anexos").remove(caminhosEnviados);
        if (error) console.error("Falha ao limpar documentos complementares após erro:", error);
      }
      console.error("Erro ao anexar documentos complementares:", erro);
      toast.error(erro instanceof Error ? erro.message : "Não foi possível anexar os documentos complementares.");
    } finally {
      setAnexandoDocumentosNotaId(null);
      setNotaParaDocumentos(null);
      if (inputDocumentosPosteriores.current) inputDocumentosPosteriores.current.value = "";
    }
  }

  async function anexarArquivoPosterior(file?: File) {
    const nota = notaParaAnexar;
    if (!file || !nota || !processoSelecionado || processoSelecionado.finalizado || anexandoNotaId) return;
    const erroArquivo = validarArquivo(file, limiteAnexosMB);
    if (erroArquivo) {
      toast.error(erroArquivo);
      if (inputAnexoPosterior.current) inputAnexoPosterior.current.value = "";
      return;
    }

    setAnexandoNotaId(nota.id);
    const nomeSeguro = file.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
    const caminho = `adiantamento/${processoSelecionado.id}/${nota.id}/${Date.now()}_${nomeSeguro}`;
    const preparado = await otimizarPdfAnexo(file);
    const erroTamanhoFinal = validarTamanhoAnexo({ name: file.name, size: preparado.arquivo.size }, limiteAnexosMB);
    if (erroTamanhoFinal) throw new Error(erroTamanhoFinal);
    const arquivoParaEnvio = preparado.arquivo;
    const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");
    const { error: erroUpload } = await supabase.storage.from("anexos").upload(caminho, arquivoParaEnvio, {
      contentType: mime,
      upsert: false,
    });
    if (erroUpload) {
      setAnexandoNotaId(null);
      toast.error("Não foi possível enviar o arquivo: " + erroUpload.message);
      return;
    }

    const { error: erroAtualizacao } = await supabase
      .from("adiantamento_notas")
      .update({
        arquivo_nome: file.name,
        arquivo_caminho: caminho,
        arquivo_mime_type: mime,
        arquivo_tamanho_bytes: arquivoParaEnvio.size,
      })
      .eq("id", nota.id)
      .eq("adiantamento_id", processoSelecionado.id);

    if (erroAtualizacao) {
      await supabase.storage.from("anexos").remove([caminho]);
      setAnexandoNotaId(null);
      toast.error("O arquivo foi enviado, mas não foi possível vinculá-lo à nota: " + erroAtualizacao.message);
      return;
    }

    if (nota.arquivo_caminho) {
      const { error: erroRemocao } = await supabase.storage.from("anexos").remove([nota.arquivo_caminho]);
      if (erroRemocao) console.error("O novo arquivo foi salvo, mas o anterior não pôde ser removido:", erroRemocao);
    }

    setAnexandoNotaId(null);
    setNotaParaAnexar(null);
    if (inputAnexoPosterior.current) inputAnexoPosterior.current.value = "";
    toast.success(processoSelecionado.modalidade === "diaria_motoristas" ? "Comprovante da diária anexado." : "Nota fiscal/cupom anexado à despesa.");
    await qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] });
  }

  async function salvarNota(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!processoSelecionado) return;
    const diariaMotorista = processoSelecionado.modalidade === "diaria_motoristas";
    const valorDespesaNumerico = lerValorMonetario(valorDespesa);
    const motorista = motoristasQ.data?.find((item) => item.id === motoristaId);
    const kmSaidaNumerico = lerQuilometragem(kmSaida) ?? NaN;
    const kmRetornoNumerico = lerQuilometragem(kmRetorno) ?? NaN;
    if (!dataNota) {
      toast.error("Informe a data da diária.");
      return;
    }
    if (diariaMotorista) {
      if (!motorista) {
        toast.error("Selecione um motorista cadastrado.");
        return;
      }
      if (!cidadeDestino.trim()) {
        toast.error("Informe a cidade de destino.");
        return;
      }
      if (!Number.isSafeInteger(kmSaidaNumerico) || !Number.isSafeInteger(kmRetornoNumerico)
        || kmSaidaNumerico < 0 || kmRetornoNumerico <= kmSaidaNumerico) {
        toast.error("Informe a quilometragem de saída e de retorno. O KM de retorno deve ser maior que o de saída.");
        return;
      }
    } else if (!numeroNota.trim() || !fornecedor.trim() || !descricaoNota.trim() || !justificativaNota.trim()) {
      toast.error("Preencha o número, data, fornecedor, descrição e justificativa da despesa.");
      return;
    }
    if (valorDespesaNumerico === null) {
      toast.error(diariaMotorista ? "Informe um valor de diária válido, maior que zero." : "Informe um valor de despesa válido, maior que zero.");
      return;
    }
    const proximoNumeroDiaria = Math.max(0, ...(notasQ.data ?? []).map((item) => Number(item.numero_nota) || 0)) + 1;
    const numeroNotaSalvar = diariaMotorista ? String(proximoNumeroDiaria) : numeroNota.trim();
    const fornecedorSalvar = diariaMotorista ? motorista!.nome : fornecedor.trim();
    const descricaoSalvar = diariaMotorista ? "DIÁRIA DE MOTORISTA" : descricaoNota.trim();
    const justificativaSalvar = diariaMotorista
      ? `Destino: ${cidadeDestino.trim()}. KM saída: ${kmBR(kmSaidaNumerico)}. KM retorno: ${kmBR(kmRetornoNumerico)}.`
      : justificativaNota.trim();
    if (arquivoNota) {
      const erroArquivo = validarArquivo(arquivoNota, limiteAnexosMB);
      if (erroArquivo) {
        toast.error(erroArquivo);
        return;
      }
    }

    setSalvandoNota(true);
    const notaId = crypto.randomUUID();
    let caminhoArquivo: string | null = null;
    let mimeArquivo: string | null = null;
    const caminhosEnviados: string[] = [];
    let notaRegistrada = false;
    let arquivoNotaParaEnvio: Blob | File | null = arquivoNota;

    try {
      if (arquivoNota) {
        const nomeSeguro = arquivoNota.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
        caminhoArquivo = `adiantamento/${processoSelecionado.id}/${notaId}/${Date.now()}_${nomeSeguro}`;
        const preparado = await otimizarPdfAnexo(arquivoNota);
        const erroTamanhoFinal = validarTamanhoAnexo({ name: arquivoNota.name, size: preparado.arquivo.size }, limiteAnexosMB);
        if (erroTamanhoFinal) throw new Error(erroTamanhoFinal);
        arquivoNotaParaEnvio = preparado.arquivo;
        mimeArquivo = arquivoNota.type || (arquivoNota.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");

        const { error: erroUpload } = await supabase.storage
          .from("anexos")
          .upload(caminhoArquivo, arquivoNotaParaEnvio, {
            contentType: mimeArquivo,
            upsert: false,
          });
        if (erroUpload) throw new Error("Falha ao anexar a nota fiscal: " + erroUpload.message);
        caminhosEnviados.push(caminhoArquivo);
      }

      const { error } = await supabase.from("adiantamento_notas").insert({
        id: notaId,
        adiantamento_id: processoSelecionado.id,
        numero_nota: numeroNotaSalvar,
        data_nota: dataNota,
        fornecedor: fornecedorSalvar,
        descricao: descricaoSalvar,
        justificativa: justificativaSalvar,
        valor_despesa: valorDespesaNumerico,
        ...(diariaMotorista ? {
          motorista_id: motorista!.id,
          cidade_destino: cidadeDestino.trim(),
          km_saida: kmSaidaNumerico,
          km_retorno: kmRetornoNumerico,
        } : {}),
        arquivo_nome: arquivoNota?.name ?? null,
        arquivo_caminho: caminhoArquivo,
        arquivo_mime_type: mimeArquivo,
        arquivo_tamanho_bytes: arquivoNotaParaEnvio?.size ?? null,
      });
      if (error) throw new Error("Não foi possível registrar a nota: " + error.message);
      notaRegistrada = true;

      if (arquivosComplementares.length > 0) {
        const documentosInserir: Array<{
          id: string;
          adiantamento_id: string;
          nota_id: string;
          arquivo_nome: string;
          arquivo_caminho: string;
          arquivo_mime_type: string;
          arquivo_tamanho_bytes: number;
        }> = [];
        for (const arquivo of arquivosComplementares) {
          const documentoId = crypto.randomUUID();
          const nomeSeguro = arquivo.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
          const caminho = `adiantamento/${processoSelecionado.id}/${notaId}/complementares/${documentoId}_${nomeSeguro}`;
          const preparado = await otimizarPdfAnexo(arquivo);
          const erroTamanhoFinal = validarTamanhoAnexo({ name: arquivo.name, size: preparado.arquivo.size }, limiteAnexosMB);
          if (erroTamanhoFinal) throw new Error(erroTamanhoFinal);
          const arquivoParaEnvio = preparado.arquivo;
          const mime = arquivo.type || "application/octet-stream";
          const { error: erroUpload } = await supabase.storage
            .from("anexos")
            .upload(caminho, arquivoParaEnvio, {
              contentType: mime,
              upsert: false,
            });
          if (erroUpload) {
            throw new Error(`Falha ao anexar o documento complementar "${arquivo.name}": ${erroUpload.message}`);
          }
          caminhosEnviados.push(caminho);
          documentosInserir.push({
            id: documentoId,
            adiantamento_id: processoSelecionado.id,
            nota_id: notaId,
            arquivo_nome: arquivo.name,
            arquivo_caminho: caminho,
            arquivo_mime_type: mime,
            arquivo_tamanho_bytes: arquivoParaEnvio.size,
          });
        }

        const { error: erroDocumentos } = await supabase
          .from("adiantamento_nota_documentos")
          .insert(documentosInserir);
        if (erroDocumentos) {
          throw new Error("Não foi possível registrar os documentos complementares: " + erroDocumentos.message);
        }
      }

      toast.success(diariaMotorista
        ? `Diária de ${motorista!.nome} cadastrada com sucesso.`
        : arquivosComplementares.length > 0
          ? `Nota cadastrada com ${arquivosComplementares.length} documento(s) complementar(es).`
          : "Nota de despesa cadastrada com sucesso.");
      setDialogNotaAberto(false);
      limparFormularioNota();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] }),
        qc.invalidateQueries({ queryKey: ["adiantamento-nota-documentos", processoSelecionado.id] }),
        qc.invalidateQueries({ queryKey: ["adiantamentos"] }),
      ]);
    } catch (erro) {
      if (caminhosEnviados.length > 0) {
        const { error: erroRemocao } = await supabase.storage.from("anexos").remove(caminhosEnviados);
        if (erroRemocao) console.error("Falha ao remover arquivos após erro no registro:", erroRemocao);
      }
      if (notaRegistrada) {
        const { error: erroNota } = await supabase
          .from("adiantamento_notas")
          .delete()
          .eq("id", notaId);
        if (erroNota) console.error("Falha ao remover nota após erro em documentos complementares:", erroNota);
      }
      console.error("Erro ao cadastrar nota:", erro);
      toast.error(erro instanceof Error ? erro.message : "Não foi possível cadastrar a nota.");
    } finally {
      setSalvandoNota(false);
    }
  }

  function abrirEdicaoValorNota(nota: NotaDespesa) {
    if (processoSelecionado?.finalizado) return;
    setNotaValorEditando(nota);
    setValorDespesaEdicao(valorParaInput(nota.valor_despesa));
    setDialogValorNotaAberto(true);
  }

  function abrirEdicaoJustificativa(nota: NotaDespesa) {
    if (processoSelecionado?.finalizado) return;
    setNotaValorEditando(nota);
    setJustificativaEditando(nota.justificativa ?? "");
    setDialogJustificativaAberto(true);
  }

  async function salvarJustificativaNota() {
    if (!notaValorEditando || !processoSelecionado || salvandoJustificativa) return;
    const justificativa = justificativaEditando.trim();
    if (!justificativa) {
      toast.error("Informe a justificativa da nota.");
      return;
    }
    setSalvandoJustificativa(true);
    const { error } = await supabase.from("adiantamento_notas")
      .update({ justificativa })
      .eq("id", notaValorEditando.id)
      .eq("adiantamento_id", processoSelecionado.id);
    setSalvandoJustificativa(false);
    if (error) {
      toast.error("Não foi possível atualizar a justificativa: " + error.message);
      return;
    }
    setDialogJustificativaAberto(false);
    setNotaValorEditando(null);
    setJustificativaEditando("");
    toast.success("Justificativa atualizada.");
    await qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] });
  }

  async function salvarValorNota() {
    if (!notaValorEditando || !processoSelecionado || salvandoValorNota) return;
    const valor = lerValorMonetario(valorDespesaEdicao);
    if (valor === null) {
      toast.error("Informe um valor de despesa válido, maior que zero.");
      return;
    }
    setSalvandoValorNota(true);
    const { error } = await supabase
      .from("adiantamento_notas")
      .update({ valor_despesa: valor })
      .eq("id", notaValorEditando.id);
    setSalvandoValorNota(false);
    if (error) {
      toast.error("Não foi possível atualizar o valor da nota: " + error.message);
      return;
    }
    setDialogValorNotaAberto(false);
    setNotaValorEditando(null);
    setValorDespesaEdicao("");
    toast.success("Valor da despesa atualizado.");
    await qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] });
  }

  async function excluirNota() {
    if (!notaExcluindo || !processoSelecionado || excluindoNota) return;
    if (processoSelecionado.finalizado) {
      toast.error("Não é possível excluir notas de um adiantamento finalizado.");
      return;
    }

    setExcluindoNota(true);
    const nota = notaExcluindo;
    const documentos = documentosPorNota.get(nota.id) ?? [];
    const caminhosArquivos = [
      nota.arquivo_caminho,
      ...documentos.map((documento) => documento.arquivo_caminho),
    ].filter((caminho): caminho is string => Boolean(caminho));

    const { error } = await supabase
      .from("adiantamento_notas")
      .delete()
      .eq("id", nota.id)
      .eq("adiantamento_id", processoSelecionado.id);

    if (error) {
      setExcluindoNota(false);
      toast.error("Não foi possível excluir a nota: " + error.message);
      return;
    }

    if (caminhosArquivos.length > 0) {
      const { error: erroArquivos } = await supabase.storage.from("anexos").remove(caminhosArquivos);
      if (erroArquivos) {
        console.error("Nota excluída, mas houve falha ao remover um ou mais anexos:", erroArquivos);
        toast.warning("Nota excluída, mas não foi possível remover todos os arquivos anexados do armazenamento.");
      } else {
        toast.success("Nota e respectivos documentos excluídos com sucesso.");
      }
    } else {
      toast.success("Nota excluída com sucesso.");
    }

    setExcluindoNota(false);
    setNotaExcluindo(null);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] }),
      qc.invalidateQueries({ queryKey: ["adiantamento-nota-documentos", processoSelecionado.id] }),
    ]);
  }

  function nomeSeguroArquivo(valor: string): string {
    return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "FORNECEDOR";
  }

  async function salvarComprovanteDevolucao() {
    if (!processoSelecionado?.finalizado || !comprovanteDevolucao || enviandoComprovante) return;
    const ext = comprovanteDevolucao.name.split(".").pop()?.toLowerCase() ?? "";
    const mime = comprovanteDevolucao.type.toLowerCase();
    const permitido = mime === "application/pdf" || ["pdf", "jpg", "jpeg", "png"].includes(ext);
    if (!permitido) {
      toast.error("Anexe o comprovante em PDF, JPG ou PNG.");
      return;
    }
    const erroTamanhoComprovante = validarTamanhoAnexo(comprovanteDevolucao, limiteAnexosMB);
    if (erroTamanhoComprovante) {
      toast.error(erroTamanhoComprovante);
      return;
    }

    setEnviandoComprovante(true);
    const id = crypto.randomUUID();
    const nome = comprovanteDevolucao.name;
    const caminho = `adiantamento/${processoSelecionado.id}/prestacao/comprovante_devolucao_${id}_${nomeSeguroArquivo(nome)}`;
    const preparado = await otimizarPdfAnexo(comprovanteDevolucao);
    const erroTamanhoFinal = validarTamanhoAnexo({ name: comprovanteDevolucao.name, size: preparado.arquivo.size }, limiteAnexosMB);
    if (erroTamanhoFinal) {
      setEnviandoComprovante(false);
      toast.error(erroTamanhoFinal);
      return;
    }
    const arquivoParaEnvio = preparado.arquivo;
    const { error: uploadError } = await supabase.storage.from("anexos").upload(caminho, arquivoParaEnvio, {
      contentType: mime || (ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg"),
      upsert: false,
    });
    if (uploadError) {
      setEnviandoComprovante(false);
      toast.error("Não foi possível enviar o comprovante: " + uploadError.message);
      return;
    }

    const { error: insertError } = await supabase.from("adiantamento_prestacao_arquivos").insert({
      adiantamento_id: processoSelecionado.id,
      tipo: "comprovante_devolucao",
      arquivo_nome: nome,
      arquivo_caminho: caminho,
      arquivo_mime_type: mime || (ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg"),
      arquivo_tamanho_bytes: arquivoParaEnvio.size,
    });
    if (insertError) {
      await supabase.storage.from("anexos").remove([caminho]);
      setEnviandoComprovante(false);
      toast.error("O arquivo foi enviado, mas não foi possível registrar o comprovante: " + insertError.message);
      return;
    }

    setComprovanteDevolucao(null);
    if (inputComprovanteDevolucao.current) inputComprovanteDevolucao.current.value = "";
    setEnviandoComprovante(false);
    toast.success("Comprovante de devolução anexado. Agora você pode gerar a prestação de contas.");
    await arquivosPrestacaoQ.refetch();
  }

  async function gerarPrestacaoContas(processoInformado?: Adiantamento) {
    const processoGeracao = processoInformado ?? processoSelecionado;
    if (!processoGeracao?.finalizado || gerandoPrestacao) return;
    setGerandoPrestacao(true);
    const caminhosEnviados: string[] = [];
    try {
      const [notasResult, docsResult, arquivosResult] = await Promise.all([
        notasQ.refetch(),
        documentosQ.refetch(),
        arquivosPrestacaoQ.refetch(),
      ]);
      if (notasResult.error) throw notasResult.error;
      if (docsResult.error) throw docsResult.error;
      if (arquivosResult.error) throw arquivosResult.error;
      const notasAtuais = notasResult.data ?? [];
      const docsAtuais = docsResult.data ?? [];
      const diariaMotorista = processoGeracao.modalidade === "diaria_motoristas";
      let arquivosAtuais = arquivosResult.data ?? [];
      const totalDespesas = notasAtuais.reduce((sum, nota) => sum + (Number(nota.valor_despesa) || 0), 0);
      const recebido = Number(processoGeracao.valor_recebido) || 0;
      const saldo = Math.round((recebido - totalDespesas) * 100) / 100;
      const comprovante = arquivosAtuais.find((item) => item.tipo === "comprovante_devolucao");

      if (arquivosAtuais.some((item) => item.tipo === "pacote_zip")) {
        await arquivosPrestacaoQ.refetch();
        setDialogArquivosPrestacao(true);
        toast.info("A prestação de contas já foi finalizada. Os arquivos estão disponíveis para download.");
        return;
      }

      const baixarAnexo = async (caminho: string, nome: string, mimeType: string, categoria: "nota" | "complementar"): Promise<AnexoRelatorio> => {
        const { data, error } = await supabase.storage.from("anexos").createSignedUrl(caminho, 300);
        if (error || !data?.signedUrl) throw new Error('Não foi possível acessar o arquivo "' + nome + '".');
        const resposta = await fetch(data.signedUrl);
        if (!resposta.ok) throw new Error('Falha ao baixar "' + nome + '" para montar o relatório.');
        let bytes = new Uint8Array(await resposta.arrayBuffer());
        let mimeFinal = (mimeType || "").toLowerCase();
        let nomeFinal = nome;
        if (mimeFinal.startsWith("image/") && !["image/jpeg", "image/jpg", "image/png"].includes(mimeFinal)) {
          try {
            const imagem = await createImageBitmap(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeFinal }));
            const canvas = document.createElement("canvas");
            canvas.width = imagem.width;
            canvas.height = imagem.height;
            const contexto = canvas.getContext("2d");
            if (!contexto) throw new Error("Não foi possível preparar a imagem.");
            contexto.drawImage(imagem, 0, 0);
            imagem.close();
            const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Falha ao converter imagem.")), "image/png"));
            bytes = new Uint8Array(await png.arrayBuffer());
            mimeFinal = "image/png";
            nomeFinal = nome.replace(/\.[^.]+$/, "") + ".png";
          } catch {
            throw new Error('A imagem "' + nome + '" não pôde ser convertida. Converta-a para JPG ou PNG e anexe novamente.');
          }
        }
        if (!(mimeFinal === "application/pdf" || mimeFinal === "image/jpeg" || mimeFinal === "image/jpg" || mimeFinal === "image/png" || /\.(pdf|jpe?g|png)$/i.test(nomeFinal))) {
          throw new Error('O documento complementar "' + nome + '" precisa ser convertido para PDF, JPG ou PNG antes de gerar os arquivos finais.');
        }
        return { nome: nomeFinal, mimeType: mimeFinal, bytes, categoria };
      };

      const entries: Array<{ name: string; bytes: Uint8Array }> = [];
      const registros: Array<{
        adiantamento_id: string;
        nota_id?: string;
        tipo: string;
        arquivo_nome: string;
        arquivo_caminho: string;
        arquivo_mime_type: string;
        arquivo_tamanho_bytes: number;
      }> = [];
      const geracaoId = crypto.randomUUID();
      const nomeProcesso = nomeSeguroArquivo(processoGeracao.processo_1doc);

      const enviarPdf = async (nome: string, bytes: Uint8Array, tipo: string, notaId?: string) => {
        const caminho = "adiantamento/" + processoGeracao.id + "/prestacao/" + geracaoId + "/" + nome;
        const blobOriginal = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
        const preparado = await otimizarPdfAnexo(blobOriginal);
        const pdfOtimo = new Uint8Array(await preparado.arquivo.arrayBuffer());
        const blob = new Blob([pdfOtimo.buffer.slice(pdfOtimo.byteOffset, pdfOtimo.byteOffset + pdfOtimo.byteLength) as ArrayBuffer], { type: "application/pdf" });
        const { error } = await supabase.storage.from("anexos").upload(caminho, blob, { contentType: "application/pdf", upsert: false });
        if (error) throw new Error("Falha ao armazenar " + nome + ": " + error.message);
        caminhosEnviados.push(caminho);
        registros.push({
          adiantamento_id: processoGeracao.id,
          ...(notaId ? { nota_id: notaId } : {}),
          tipo,
          arquivo_nome: nome,
          arquivo_caminho: caminho,
          arquivo_mime_type: "application/pdf",
          arquivo_tamanho_bytes: pdfOtimo.byteLength,
        });
        entries.push({ name: nome, bytes: pdfOtimo });
      };

      const baixarPdfGerado = async (arquivo: ArquivoPrestacao) => {
        const { data, error } = await supabase.storage.from("anexos").createSignedUrl(arquivo.arquivo_caminho, 300);
        if (error || !data?.signedUrl) throw new Error('Não foi possível acessar o PDF já gerado "' + arquivo.arquivo_nome + '".');
        const response = await fetch(data.signedUrl);
        if (!response.ok) throw new Error('Falha ao baixar o PDF "' + arquivo.arquivo_nome + '" para montar o ZIP.');
        entries.push({ name: arquivo.arquivo_nome, bytes: new Uint8Array(await response.arrayBuffer()) });
      };

      // Primeira etapa: gerar e registrar o ANEXO II e todos os relatórios individuais,
      // mesmo quando houver saldo a devolver. O comprovante só é exigido para o depósito e ZIP final.
      let arquivosBase = arquivosAtuais.filter((item) =>
        item.tipo === "anexo_ii"
        || item.tipo === "relatorio_nota"
        || (diariaMotorista && item.tipo === "relatorio_km")
      );
      const baseCompleta = arquivosBase.some((item) => item.tipo === "anexo_ii")
        && (diariaMotorista || notasAtuais.every((nota) => arquivosBase.some((item) => item.tipo === "relatorio_nota" && item.nota_id === nota.id)))
        && (!diariaMotorista || arquivosBase.some((item) => item.tipo === "relatorio_km"));

      if (!baseCompleta) {
        if (arquivosBase.length > 0) {
          const caminhosParciais = arquivosBase.map((item) => item.arquivo_caminho);
          const { error: remocaoErro } = await supabase.storage.from("anexos").remove(caminhosParciais);
          if (remocaoErro) throw new Error("Não foi possível substituir os relatórios parciais: " + remocaoErro.message);
          const { error: exclusaoErro } = await supabase
            .from("adiantamento_prestacao_arquivos")
            .delete()
            .in("id", arquivosBase.map((item) => item.id));
          if (exclusaoErro) throw new Error("Não foi possível atualizar o registro dos relatórios: " + exclusaoErro.message);
          arquivosAtuais = arquivosAtuais.filter((item) => !arquivosBase.some((base) => base.id === item.id));
          arquivosBase = [];
        }

        // Diárias de motoristas são comprovadas pelo checklist próprio; não gerar relatório individual por lançamento.
        if (!diariaMotorista) for (let index = 0; index < notasAtuais.length; index++) {
          const nota = notasAtuais[index];
          if (!nota) continue;
          const anexos: AnexoRelatorio[] = [];
          if (nota.arquivo_caminho && nota.arquivo_nome) {
            anexos.push(await baixarAnexo(nota.arquivo_caminho, nota.arquivo_nome, nota.arquivo_mime_type ?? "", "nota"));
          }
          for (const documento of docsAtuais.filter((doc) => doc.nota_id === nota.id)) {
            anexos.push(await baixarAnexo(documento.arquivo_caminho, documento.arquivo_nome, documento.arquivo_mime_type, "complementar"));
          }
          const pdf = await gerarRelatorioAdiantamento({
            processo: {
              processo_1doc: processoGeracao.processo_1doc,
              numero_empenho: processoGeracao.numero_empenho,
              data_recebimento: processoGeracao.data_recebimento,
              periodo_aplicacao_dias: processoGeracao.periodo_aplicacao_dias,
              data_vencimento: processoGeracao.data_vencimento,
              valor_recebido: processoGeracao.valor_recebido,
            },
            nota: {
              numero_nota: nota.numero_nota,
              data_nota: nota.data_nota,
              fornecedor: nota.fornecedor,
              descricao: nota.descricao,
              justificativa: nota.justificativa || "",
              valor_despesa: nota.valor_despesa,
            },
            totalDespesas,
            anexos,
          });
          const nomeNota = String(index + 1).padStart(2, "0") + " - " + nomeSeguroArquivo(nota.fornecedor).toUpperCase() + ".pdf";
          await enviarPdf(nomeNota, pdf, "relatorio_nota", nota.id);
        }

        if (diariaMotorista) {
          const linhasDiarias: LinhaDiariaMotorista[] = notasAtuais.map((nota, index) => {
            const condutor = nota.fornecedor || null;
            if (!condutor || !nota.cidade_destino || nota.km_saida === null || nota.km_retorno === null) {
              throw new Error("Há uma diária sem motorista, destino ou quilometragem completa. Reabra o processo e corrija o lançamento.");
            }
            return {
              data: nota.data_nota,
              numero: index + 1,
              condutor,
              destino: nota.cidade_destino,
              km_saida: Number(nota.km_saida),
              km_retorno: Number(nota.km_retorno),
              valor_diaria: Number(nota.valor_despesa) || 0,
            };
          });
          const dadosDiarias = {
            processo_1doc: processoGeracao.processo_1doc,
            numero_empenho: processoGeracao.numero_empenho,
            data_recebimento: processoGeracao.data_recebimento,
            data_vencimento: processoGeracao.data_vencimento,
            valor_recebido: recebido,
            linhas: linhasDiarias,
          };
          const anexoII = await gerarAnexoIIDiariasMotoristas(dadosDiarias);
          await enviarPdf("ANEXO II - DIARIAS DE MOTORISTAS.pdf", anexoII, "anexo_ii");
          const relatorioKm = await gerarRelatorioKmMotoristas(dadosDiarias);
          await enviarPdf("KMS RODADOS NO PERIODO.pdf", relatorioKm, "relatorio_km");
        } else {
          const anexoII = await gerarAnexoIIDespesas({
            processo_1doc: processoGeracao.processo_1doc,
            numero_empenho: processoGeracao.numero_empenho,
            data_recebimento: processoGeracao.data_recebimento,
            data_vencimento: processoGeracao.data_vencimento,
            valor_recebido: recebido,
            despesas: notasAtuais.map((nota, index) => ({
              numero: index + 1,
              numero_nota: nota.numero_nota,
              data_nota: nota.data_nota,
              fornecedor: nota.fornecedor,
              descricao: nota.descricao,
              valor_despesa: Number(nota.valor_despesa) || 0,
            })),
          });
          await enviarPdf("ANEXO II - RELATORIO DE DESPESAS.pdf", anexoII, "anexo_ii");
        }

        const { error: baseInsertError } = await supabase.from("adiantamento_prestacao_arquivos").insert(registros);
        if (baseInsertError) throw new Error("Os relatórios foram preparados, mas não foi possível registrá-los no banco: " + baseInsertError.message);
        // A partir daqui os PDFs-base estão persistidos; não remover em caso de falha
        // posterior no depósito ou no ZIP. Uma nova tentativa poderá reutilizá-los.
        caminhosEnviados.splice(0, caminhosEnviados.length);
        registros.splice(0, registros.length);
        await arquivosPrestacaoQ.refetch();
        arquivosBase = (await arquivosPrestacaoQ.refetch()).data ?? [];
      } else {
        if (!diariaMotorista) for (const nota of notasAtuais) {
          const arquivo = arquivosBase.find((item) => item.tipo === "relatorio_nota" && item.nota_id === nota.id);
          if (!arquivo) throw new Error("Relatório individual ausente para a nota " + nota.numero_nota + ".");
          await baixarPdfGerado(arquivo);
        }
        const anexoExistente = arquivosBase.find((item) => item.tipo === "anexo_ii");
        if (!anexoExistente) throw new Error("ANEXO II não localizado entre os arquivos gerados.");
        await baixarPdfGerado(anexoExistente);
        if (diariaMotorista) {
          const kmExistente = arquivosBase.find((item) => item.tipo === "relatorio_km");
          if (!kmExistente) throw new Error("Relatório de quilometragem não localizado entre os arquivos gerados.");
          await baixarPdfGerado(kmExistente);
        }
      }

      // Havendo devolução, a primeira etapa termina aqui. Exibe os PDFs-base e
      // mantém o comprovante obrigatório antes de produzir o depósito e o ZIP.
      if (saldo > 0 && !comprovante) {
        toast.warning(
          "Adiantamento finalizado. Deverá ser devolvido " + moedaBRL(saldo) +
          " ao Fundo Municipal de Saúde. Confira os dados bancários e anexe o comprovante na seção de devolução desta tela."
        );
        await arquivosPrestacaoQ.refetch();
        // Não abrir a janela de arquivos nesta etapa. O usuário deve permanecer
        // na tela do processo para visualizar o aviso, os dados bancários e
        // o botão de anexar o comprovante. A janela de arquivos será aberta
        // somente pelo botão "Prestação de contas" ou após gerar o ZIP final.
        return;
      }

      // Segunda etapa: com o comprovante, gera o documento de depósito e fecha o ZIP.
      if (saldo > 0 && comprovante) {
        const depositoExistente = arquivosAtuais.find((item) => item.tipo === "deposito_saldo");
        if (depositoExistente) {
          await baixarPdfGerado(depositoExistente);
        } else {
          const { data: signed, error } = await supabase.storage.from("anexos").createSignedUrl(comprovante.arquivo_caminho, 300);
          if (error || !signed?.signedUrl) throw new Error("Não foi possível acessar o comprovante de devolução.");
          const response = await fetch(signed.signedUrl);
          if (!response.ok) throw new Error("Falha ao baixar o comprovante de devolução.");
          const proofBytes = new Uint8Array(await response.arrayBuffer());
          const deposito = await gerarDepositoSaldoRemanescente({
            processo_1doc: processoGeracao.processo_1doc,
            numero_empenho: processoGeracao.numero_empenho,
            data_devolucao: new Date().toISOString().slice(0, 10),
            valor_devolvido: saldo,
          }, {
            nome: comprovante.arquivo_nome,
            mimeType: comprovante.arquivo_mime_type,
            bytes: proofBytes,
          });
          await enviarPdf("DEPOSITO DE SALDO REMANESCENTE.pdf", deposito, "deposito_saldo");
        }
      }

      const ordemTipoZip = (name: string) => {
        if (name.toUpperCase().startsWith("ANEXO II")) return 0;
        if (name.toUpperCase().startsWith("KMS RODADOS")) return 1;
        if (name.toUpperCase().startsWith("DEPOSITO")) return 2;
        if (/^\d+\s*-/.test(name)) return 3;
        return 4;
      };
      const ordemZip = [...entries].sort((a, b) => {
        const categoriaA = ordemTipoZip(a.name);
        const categoriaB = ordemTipoZip(b.name);
        if (categoriaA !== categoriaB) return categoriaA - categoriaB;
        if (categoriaA === 3) {
          const sequenciaA = Number(a.name.match(/^(\d+)\s*-/)?.[1] ?? 0);
          const sequenciaB = Number(b.name.match(/^(\d+)\s*-/)?.[1] ?? 0);
          return sequenciaA - sequenciaB;
        }
        return a.name.localeCompare(b.name, "pt-BR");
      });
      const zipBytes = criarArquivoZip(ordemZip);
      const zipName = "PRESTACAO DE CONTAS - PROCESSO " + nomeProcesso + ".zip";
      const zipPath = "adiantamento/" + processoGeracao.id + "/prestacao/" + geracaoId + "/" + zipName;
      const zipBlob = new Blob([zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) as ArrayBuffer], { type: "application/zip" });
      const { error: zipError } = await supabase.storage.from("anexos").upload(zipPath, zipBlob, { contentType: "application/zip", upsert: false });
      if (zipError) throw new Error("Não foi possível armazenar o arquivo ZIP: " + zipError.message);
      caminhosEnviados.push(zipPath);
      registros.push({
        adiantamento_id: processoGeracao.id,
        tipo: "pacote_zip",
        arquivo_nome: zipName,
        arquivo_caminho: zipPath,
        arquivo_mime_type: "application/zip",
        arquivo_tamanho_bytes: zipBytes.byteLength,
      });

      const { error: metadataError } = await supabase.from("adiantamento_prestacao_arquivos").insert(registros);
      if (metadataError) throw new Error("Os arquivos foram preparados, mas não foi possível registrar a etapa final da prestação: " + metadataError.message);

      toast.success("Prestação de contas finalizada. Os arquivos estão prontos para download.");
      await arquivosPrestacaoQ.refetch();
      setDialogArquivosPrestacao(true);
    } catch (error) {
      if (caminhosEnviados.length) {
        const { error: cleanupError } = await supabase.storage.from("anexos").remove(caminhosEnviados);
        if (cleanupError) console.error("Falha ao limpar arquivos de uma geração incompleta:", cleanupError);
      }
      console.error("Erro ao gerar prestação de contas:", error);
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar a prestação de contas.");
    } finally {
      setGerandoPrestacao(false);
    }
  }
  async function baixarArquivoPrestacao(arquivo: ArquivoPrestacao) {
    const { data, error } = await supabase.storage.from("anexos").createSignedUrl(arquivo.arquivo_caminho, 300);
    if (error || !data?.signedUrl) {
      toast.error("Não foi possível acessar o arquivo da prestação de contas.");
      return;
    }
    const link = document.createElement("a");
    link.href = data.signedUrl;
    link.download = arquivo.arquivo_nome;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function baixarTodosArquivosPrestacao() {
    if (!processoSelecionado) return;
    try {
      const { data: arquivosAtualizados, error } = await arquivosPrestacaoQ.refetch();
      if (error) throw error;

      // Exclui o comprovante (já anexado como página do depósito) e ZIPs anteriores.
      // Assim, até um ZIP antigo gerado antes desta correção é reconstruído corretamente.
      const arquivos = (arquivosAtualizados ?? []).filter((arquivo) => {
        const tipo = String(arquivo.tipo ?? "").trim().toLowerCase();
        const nome = String(arquivo.arquivo_nome ?? "").trim().toLowerCase();
        const mime = String(arquivo.arquivo_mime_type ?? "").trim().toLowerCase();
        const ehComprovante = tipo === "comprovante_devolucao";
        const ehZip = tipo === "pacote_zip" || nome.endsWith(".zip")
          || mime === "application/zip" || mime === "application/x-zip-compressed";
        return !ehComprovante && !ehZip;
      });
      if (!arquivos.length) {
        toast.info("Ainda não há relatórios ou documentos finais disponíveis para download.");
        return;
      }

      const ordemTipoArquivoZip: Record<string, number> = {
        anexo_ii: 0,
        relatorio_km: 1,
        deposito_saldo: 2,
        relatorio_nota: 3,
      };
      const arquivosOrdenados = [...arquivos].sort((a, b) => {
        const tipoA = String(a.tipo ?? "").trim().toLowerCase();
        const tipoB = String(b.tipo ?? "").trim().toLowerCase();
        const ordemA = ordemTipoArquivoZip[tipoA] ?? 99;
        const ordemB = ordemTipoArquivoZip[tipoB] ?? 99;
        if (ordemA !== ordemB) return ordemA - ordemB;
        if (tipoA === "relatorio_nota" && tipoB === "relatorio_nota") {
          const sequenciaA = Number(a.arquivo_nome.match(/^(\d+)\s*-/)?.[1] ?? 0);
          const sequenciaB = Number(b.arquivo_nome.match(/^(\d+)\s*-/)?.[1] ?? 0);
          return sequenciaA - sequenciaB;
        }
        return a.arquivo_nome.localeCompare(b.arquivo_nome, "pt-BR");
      });

      const entradas: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const arquivo of arquivosOrdenados) {
        const { data: signed, error: signedError } = await supabase.storage
          .from("anexos")
          .createSignedUrl(arquivo.arquivo_caminho, 300);
        if (signedError || !signed?.signedUrl) {
          throw new Error('Não foi possível acessar "' + arquivo.arquivo_nome + '".');
        }
        const resposta = await fetch(signed.signedUrl);
        if (!resposta.ok) throw new Error('Falha ao baixar "' + arquivo.arquivo_nome + '".');
        entradas.push({
          name: arquivo.arquivo_nome,
          bytes: new Uint8Array(await resposta.arrayBuffer()),
        });
      }

      const zip = criarArquivoZip(entradas);
      const blob = new Blob([zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ARQUIVOS DA PRESTACAO DE CONTAS - PROCESSO " + nomeSeguroArquivo(processoSelecionado.processo_1doc) + ".zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success("Download iniciado. O comprovante está incorporado ao PDF de depósito e não foi incluído separadamente.");
    } catch (erro) {
      console.error("Erro ao baixar todos os arquivos da prestação:", erro);
      toast.error(erro instanceof Error ? erro.message : "Não foi possível baixar todos os arquivos.");
    }
  }
  async function confirmarFinalizacao() {
    if (!processoSelecionado || finalizando) return;
    // Confere previamente se todos os anexos podem ser incorporados aos PDFs,
    // evitando bloquear o processo com arquivos Word/Excel/PowerPoint não conversíveis no navegador.
    const [notasParaConferir, docsParaConferir] = await Promise.all([notasQ.refetch(), documentosQ.refetch()]);
    if (notasParaConferir.error || docsParaConferir.error) {
      toast.error("Não foi possível conferir os anexos das notas antes da finalização.");
      return;
    }
    const notasSemComprovante = (notasParaConferir.data ?? []).filter((nota) => !nota.arquivo_caminho);
    if (notasSemComprovante.length > 0) {
      const pendencias = notasSemComprovante.map((nota) =>
        processoSelecionado.modalidade === "diaria_motoristas"
          ? `diária nº ${nota.numero_nota} — ${nota.fornecedor}`
          : `nota nº ${nota.numero_nota} — ${nota.fornecedor}`
      );
      toast.error(`Não é possível encerrar o adiantamento. Anexe o comprovante de: ${pendencias.join("; ")}.`);
      return;
    }
    const anexosParaConferir = [
      ...(notasParaConferir.data ?? []).filter((nota) => nota.arquivo_caminho).map((nota) => ({
        nome: nota.arquivo_nome ?? "nota fiscal",
        mime: nota.arquivo_mime_type ?? "",
      })),
      ...(docsParaConferir.data ?? []).map((doc) => ({ nome: doc.arquivo_nome, mime: doc.arquivo_mime_type })),
    ];
    const anexosNaoConversiveis = anexosParaConferir.filter((arquivo) => {
      const ext = arquivo.nome.split(".").pop()?.toLowerCase() ?? "";
      const mime = arquivo.mime.toLowerCase();
      return !(mime === "application/pdf" || mime.startsWith("image/") || ["pdf", "jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif"].includes(ext));
    });
    if (anexosNaoConversiveis.length > 0) {
      toast.error(`Converta os seguintes documentos para PDF ou imagem antes de finalizar: ${anexosNaoConversiveis.map((item) => item.nome).join(", ")}.`);
      return;
    }

    setFinalizando(true);
    const { data, error } = await supabase.rpc("finalizar_adiantamento", {
      p_adiantamento_id: processoSelecionado.id,
    });
    setFinalizando(false);
    if (error) {
      toast.error("Não foi possível finalizar o adiantamento: " + error.message);
      return;
    }
    const resultado = data as {
      finalizado?: boolean;
      finalizado_em?: string;
      valor_recebido?: number;
      valor_devolucao?: number;
    };
    // Reconsulta o registro persistido para que a tela use o valor recebido e o
    // status efetivamente gravados no banco, não uma cópia antiga do modal.
    const { data: adiantamentoAtual, error: erroReconsulta } = await supabase
      .from("adiantamentos")
      .select("*")
      .eq("id", processoSelecionado.id)
      .single();
    if (erroReconsulta) {
      console.error("Não foi possível atualizar os dados do adiantamento após a confirmação:", erroReconsulta);
    }

    const processoFinalizado: Adiantamento = {
      ...processoSelecionado,
      ...(adiantamentoAtual ?? {}),
      finalizado: true,
      finalizado_em: adiantamentoAtual?.finalizado_em ?? resultado.finalizado_em ?? new Date().toISOString(),
    };

    // Usa os dados recém-consultados e calcula em centavos. Não usa
    // resultado.valor_devolucao da RPC, pois versões antigas da função podem
    // devolver zero ou um campo desatualizado e pular a etapa de comprovante.
    const totalDespesasConfirmadas = (notasParaConferir.data ?? []).reduce(
      (total, nota) => total + Math.round((Number(nota.valor_despesa) || 0) * 100),
      0,
    );
    const recebidoEmCentavos = Math.round((Number(processoFinalizado.valor_recebido) || 0) * 100);
    const saldoDevolucao = Math.max(0, (recebidoEmCentavos - totalDespesasConfirmadas) / 100);

    setProcessoSelecionado(processoFinalizado);
    setDialogResumoAberto(false);

    await Promise.all([
      qc.invalidateQueries({ queryKey: ["adiantamentos"] }),
      qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] }),
      arquivosPrestacaoQ.refetch(),
    ]);

    if (saldoDevolucao > 0) {
      toast.warning(`Adiantamento finalizado. Deverá ser transferido ${moedaBRL(saldoDevolucao)} ao Fundo Municipal de Saúde. Gerando agora o ANEXO II e os relatórios individuais; o comprovante será exigido para o depósito e o ZIP final.`);
    } else {
      toast.success("Adiantamento confirmado. Gerando os documentos da prestação de contas.");
    }
    // Não interromper a geração quando houver saldo: os relatórios individuais
    // e o ANEXO II são produzidos imediatamente; somente depósito e ZIP aguardam o comprovante.
    await gerarPrestacaoContas(processoFinalizado);
  }

  async function confirmarReabertura() {
    if (!processoSelecionado || reabrindo) return;
    setReabrindo(true);
    const { error } = await supabase.rpc("reabrir_adiantamento", {
      p_adiantamento_id: processoSelecionado.id,
    });
    setReabrindo(false);
    if (error) {
      toast.error("Não foi possível abrir o adiantamento para ajustes: " + error.message);
      return;
    }
    // Os documentos gerados representam a versão anterior da prestação.
    // Ao reabrir, remove os arquivos finais e o comprovante para exigir nova conferência.
    const arquivosAntigos = await supabase
      .from("adiantamento_prestacao_arquivos")
      .select("id, arquivo_caminho")
      .eq("adiantamento_id", processoSelecionado.id);
    if (!arquivosAntigos.error && (arquivosAntigos.data?.length ?? 0) > 0) {
      const caminhosAntigos = arquivosAntigos.data.map((item) => item.arquivo_caminho);
      const { error: erroStorage } = await supabase.storage.from("anexos").remove(caminhosAntigos);
      if (erroStorage) console.error("Falha ao remover arquivos antigos da prestação:", erroStorage);
      const { error: erroMetadados } = await supabase
        .from("adiantamento_prestacao_arquivos")
        .delete()
        .eq("adiantamento_id", processoSelecionado.id);
      if (erroMetadados) console.error("Falha ao invalidar registros antigos da prestação:", erroMetadados);
    }
    setComprovanteDevolucao(null);
    if (inputComprovanteDevolucao.current) inputComprovanteDevolucao.current.value = "";
    setProcessoSelecionado({
      ...processoSelecionado,
      finalizado: false,
      finalizado_em: null,
    });
    setDialogReabrirAberto(false);
    setDialogResumoAberto(false);
    toast.success("Adiantamento reaberto. Os dados e as notas foram preservados e já podem ser ajustados.");
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["adiantamentos"] }),
      qc.invalidateQueries({ queryKey: ["adiantamento-notas", processoSelecionado.id] }),
    ]);
  }

  function abrirEdicaoProcesso() {
    if (!processoSelecionado || processoSelecionado.finalizado) return;
    setEdicaoProcesso1Doc(processoSelecionado.processo_1doc);
    setEdicaoDataRecebimento(processoSelecionado.data_recebimento);
    setEdicaoPeriodoAplicacao(String(processoSelecionado.periodo_aplicacao_dias));
    setEdicaoNumeroEmpenho(processoSelecionado.numero_empenho);
    setDialogEditarProcessoAberto(true);
  }

  async function salvarEdicaoProcesso(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!processoSelecionado || processoSelecionado.finalizado || salvandoEdicaoProcesso) return;
    const periodo = Number(edicaoPeriodoAplicacao);
    const vencimento = somarDias(edicaoDataRecebimento, periodo);
    if (!edicaoProcesso1Doc.trim() || !edicaoDataRecebimento
      || !Number.isInteger(periodo) || periodo <= 0 || !vencimento
      || !edicaoNumeroEmpenho.trim()) {
      toast.error("Preencha todos os dados do processo com valores válidos.");
      return;
    }

    setSalvandoEdicaoProcesso(true);
    const { error } = await supabase
      .from("adiantamentos")
      .update({
        processo_1doc: edicaoProcesso1Doc.trim(),
        data_recebimento: edicaoDataRecebimento,
        periodo_aplicacao_dias: periodo,
        data_vencimento: vencimento,
        numero_empenho: edicaoNumeroEmpenho.trim(),
      })
      .eq("id", processoSelecionado.id);
    setSalvandoEdicaoProcesso(false);

    if (error) {
      toast.error("Não foi possível salvar os ajustes: " + error.message);
      return;
    }

    setProcessoSelecionado({
      ...processoSelecionado,
      processo_1doc: edicaoProcesso1Doc.trim(),
      data_recebimento: edicaoDataRecebimento,
      periodo_aplicacao_dias: periodo,
      data_vencimento: vencimento,
      numero_empenho: edicaoNumeroEmpenho.trim(),
    });
    setDialogEditarProcessoAberto(false);
    toast.success("Dados do adiantamento atualizados.");
    await qc.invalidateQueries({ queryKey: ["adiantamentos"] });
  }

  async function gerarRelatorioNota(nota: NotaDespesa) {
    if (!processoSelecionado || gerandoRelatorioNotaId) return;
    setGerandoRelatorioNotaId(nota.id);
    try {
      const documentosAtualizados = await documentosQ.refetch();
      if (documentosAtualizados.error) throw documentosAtualizados.error;

      const anexos: AnexoRelatorio[] = [];
      const baixarArquivo = async (caminho: string, nome: string, mimeType: string, categoria: "nota" | "complementar") => {
        const { data, error } = await supabase.storage.from("anexos").createSignedUrl(caminho, 300);
        if (error || !data?.signedUrl) throw new Error(`Não foi possível acessar o arquivo "${nome}".`);
        const resposta = await fetch(data.signedUrl);
        if (!resposta.ok) throw new Error(`Falha ao baixar "${nome}" para montar o relatório.`);
        let bytes = new Uint8Array(await resposta.arrayBuffer());
        let mimeFinal = mimeType || "application/octet-stream";
        let nomeFinal = nome;

        if (mimeFinal.startsWith("image/") && !["image/jpeg", "image/jpg", "image/png"].includes(mimeFinal)) {
          try {
            const imagem = await createImageBitmap(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeFinal }));
            const canvas = document.createElement("canvas");
            canvas.width = imagem.width;
            canvas.height = imagem.height;
            const contexto = canvas.getContext("2d");
            if (!contexto) throw new Error("Não foi possível preparar a imagem.");
            contexto.drawImage(imagem, 0, 0);
            imagem.close();
            const png = await new Promise<Blob>((resolve, reject) => {
              canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Falha ao converter imagem.")), "image/png");
            });
            bytes = new Uint8Array(await png.arrayBuffer());
            mimeFinal = "image/png";
            nomeFinal = nome.replace(/\.[^.]+$/, "") + ".png";
          } catch {
            throw new Error(`A imagem "${nome}" não pôde ser convertida. Converta-a para JPG ou PNG e anexe novamente.`);
          }
        }

        anexos.push({ nome: nomeFinal, mimeType: mimeFinal, bytes, categoria });
      };

      if (nota.arquivo_caminho && nota.arquivo_nome) {
        await baixarArquivo(
          nota.arquivo_caminho,
          nota.arquivo_nome,
          nota.arquivo_mime_type ?? "",
          "nota",
        );
      }

      for (const documento of documentosAtualizados.data ?? []) {
        if (documento.nota_id !== nota.id) continue;
        await baixarArquivo(
          documento.arquivo_caminho,
          documento.arquivo_nome,
          documento.arquivo_mime_type,
          "complementar",
        );
      }

      const notasAtualizadas = await notasQ.refetch();
      if (notasAtualizadas.error) throw notasAtualizadas.error;
      const totalDespesas = (notasAtualizadas.data ?? []).reduce(
        (total, item) => total + (Number(item.valor_despesa) || 0),
        0,
      );

      const pdfBytes = await gerarRelatorioAdiantamento({
        processo: {
          processo_1doc: processoSelecionado.processo_1doc,
          numero_empenho: processoSelecionado.numero_empenho,
          data_recebimento: processoSelecionado.data_recebimento,
          periodo_aplicacao_dias: processoSelecionado.periodo_aplicacao_dias,
          data_vencimento: processoSelecionado.data_vencimento,
          valor_recebido: processoSelecionado.valor_recebido,
        },
        nota: {
          numero_nota: nota.numero_nota,
          data_nota: nota.data_nota,
          fornecedor: nota.fornecedor,
          descricao: nota.descricao,
          justificativa: nota.justificativa || "",
          valor_despesa: nota.valor_despesa,
        },
        totalDespesas,
        anexos,
      });

      const blob = new Blob([pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const nomeProcesso = processoSelecionado.processo_1doc.replace(/[^\w.-]+/g, "_");
      const nomeNota = nota.numero_nota.replace(/[^\w.-]+/g, "_");
      link.href = url;
      link.download = `Prestacao_Contas_Adiantamento_${nomeProcesso}_Nota_${nomeNota}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success("Relatório PDF gerado com sucesso.");
    } catch (erro) {
      console.error("Erro ao gerar relatório de prestação de contas:", erro);
      toast.error(erro instanceof Error ? erro.message : "Não foi possível gerar o relatório PDF.");
    } finally {
      setGerandoRelatorioNotaId(null);
    }
  }

  async function abrirArquivo(caminho: string) {
    const { data, error } = await supabase.storage.from("anexos").createSignedUrl(caminho, 300);
    if (error || !data?.signedUrl) {
      toast.error("Não foi possível abrir o documento anexado.");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  if (processoSelecionado) {
    const notas = notasQ.data ?? [];
    const arquivosPrestacao = arquivosPrestacaoQ.data ?? [];
    // O comprovante fica armazenado para montar a página 2 do depósito, mas nunca
    // será apresentado como arquivo avulso na janela de prestação de contas.
    const ehComprovanteDevolucao = (arquivo: ArquivoPrestacao) =>
      String(arquivo.tipo ?? "").trim().toLowerCase() === "comprovante_devolucao";
    const ehArquivoZipPrestacao = (arquivo: ArquivoPrestacao) => {
      const tipo = String(arquivo.tipo ?? "").trim().toLowerCase();
      const nome = String(arquivo.arquivo_nome ?? "").trim().toLowerCase();
      const mime = String(arquivo.arquivo_mime_type ?? "").trim().toLowerCase();
      return tipo === "pacote_zip"
        || nome.endsWith(".zip")
        || mime === "application/zip"
        || mime === "application/x-zip-compressed";
    };
    // Na janela de consulta, mostrar primeiro o ANEXO II, depois o depósito (se houver)
    // e por último os relatórios individuais em ordem numérica. Qualquer ZIP é ocultado,
    // independentemente do tipo que tenha sido gravado no metadado.
    const ordemTipoArquivo: Record<string, number> = {
      anexo_ii: 0,
      relatorio_km: 1,
      deposito_saldo: 2,
      relatorio_nota: 3,
    };
    const arquivosPrestacaoVisiveis = arquivosPrestacao
      .filter((arquivo) => !ehComprovanteDevolucao(arquivo) && !ehArquivoZipPrestacao(arquivo)
        && !(processoSelecionado.modalidade === "diaria_motoristas" && arquivo.tipo === "relatorio_nota"))
      .sort((a, b) => {
        const tipoA = String(a.tipo ?? "").trim().toLowerCase();
        const tipoB = String(b.tipo ?? "").trim().toLowerCase();
        const ordemA = ordemTipoArquivo[tipoA] ?? 99;
        const ordemB = ordemTipoArquivo[tipoB] ?? 99;
        if (ordemA !== ordemB) return ordemA - ordemB;
        if (tipoA === "relatorio_nota" && tipoB === "relatorio_nota") {
          const sequenciaA = Number(a.arquivo_nome.match(/^(\d+)\s*-/)?.[1] ?? 0);
          const sequenciaB = Number(b.arquivo_nome.match(/^(\d+)\s*-/)?.[1] ?? 0);
          return sequenciaA - sequenciaB;
        }
        return a.arquivo_nome.localeCompare(b.arquivo_nome, "pt-BR");
      });
    const comprovanteSalvo = arquivosPrestacao.find(ehComprovanteDevolucao);
    const prestacaoGerada = arquivosPrestacao.some((arquivo) => arquivo.tipo === "pacote_zip");
    const relatoriosIniciaisGerados = arquivosPrestacao.some((arquivo) => arquivo.tipo === "anexo_ii")
      && (processoSelecionado.modalidade === "diaria_motoristas" || notas.every((nota) => arquivosPrestacao.some((arquivo) => arquivo.tipo === "relatorio_nota" && arquivo.nota_id === nota.id)))
      && (processoSelecionado.modalidade !== "diaria_motoristas" || arquivosPrestacao.some((arquivo) => arquivo.tipo === "relatorio_km"));
    const valoresPendentes = notas.filter((nota) => nota.valor_despesa === null || nota.valor_despesa <= 0);
    const totalDespesas = notas.reduce((total, nota) => total + (Number(nota.valor_despesa) || 0), 0);
    const valorRecebidoAtual = processoSelecionado.valor_recebido;
    const saldoFinanceiro = valorRecebidoAtual === null
      ? null
      : Math.round((Number(valorRecebidoAtual) - totalDespesas) * 100) / 100;
    const valorDevolucao = saldoFinanceiro === null ? null : Math.max(0, saldoFinanceiro);
    const despesasExcedentes = saldoFinanceiro !== null && saldoFinanceiro < 0 ? Math.abs(saldoFinanceiro) : 0;
    const podeFinalizar = !processoSelecionado.finalizado
      && valorRecebidoAtual !== null
      && Number(valorRecebidoAtual) > 0
      && valoresPendentes.length === 0
      && despesasExcedentes === 0
      && !notasQ.isLoading
      && !notasQ.isError;
    const diasParaVencer = diferencaDias(processoSelecionado.data_vencimento, hojeLocal);
    const vencido = diasParaVencer < 0;
    const venceHoje = diasParaVencer === 0;
    const estiloPrazo = vencido || venceHoje
      ? "border-destructive/40 bg-destructive/5 text-destructive"
      : diasParaVencer <= 7
        ? "border-amber-500/40 bg-amber-500/5 text-amber-800 dark:text-amber-300"
        : "border-primary/25 bg-primary/5 text-foreground";
    return (
      <section className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Button variant="ghost" size="icon" className="mt-1 shrink-0" onClick={() => setProcessoSelecionado(null)} aria-label="Voltar à lista de adiantamentos">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <div className="app-eyebrow">PROCESSO DE ADIANTAMENTO</div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="app-page-title">{processoSelecionado.processo_1doc}</h2>
                {processoSelecionado.modalidade === "diaria_motoristas" && <Badge variant="outline">Diária de motoristas</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">Empenho nº {processoSelecionado.numero_empenho}</p>
            </div>
          </div>
          <div className="flex w-full flex-col items-end gap-2 sm:w-auto">
            <div className="flex flex-wrap justify-end gap-2">
              {processoSelecionado.finalizado ? (
                <Badge className="self-center"><CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Finalizado</Badge>
              ) : (
                <Button variant="outline" onClick={abrirEdicaoProcesso}>
                  <Settings2 className="h-4 w-4" /> Editar dados do processo
                </Button>
              )}
              <Button onClick={abrirDialogNovaNota} disabled={processoSelecionado.finalizado}>
                <Plus className="h-4 w-4" /> Nova nota
              </Button>
              {permissaoExclusaoQ.data && (permissaoExclusaoQ.data.admin || processoSelecionado.user_id === permissaoExclusaoQ.data.userId) && (
                <Button variant="destructive" onClick={() => {
                  setSenhaExclusaoProcesso("");
                  setDialogExcluirProcessoAberto(true);
                }}>
                  <Trash2 className="h-4 w-4" /> Excluir processo
                </Button>
              )}
            </div>
            <div className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-right sm:w-[300px] ${estiloPrazo}`} role="status" aria-live="polite">
              <CalendarClock className="h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide">Prazo da prestação de contas</div>
                <div className="text-sm font-bold tabular-nums">
                  {vencido
                    ? `Vencido há ${Math.abs(diasParaVencer)} dia(s)`
                    : venceHoje
                      ? "Vence hoje — envie a prestação"
                      : `Faltam ${diasParaVencer} dia(s) para vencer`}
                </div>
                <div className="text-[11px] opacity-80">Até {dataBR(processoSelecionado.data_vencimento)}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Data do recebimento</div><div className="mt-2 text-lg font-semibold tabular-nums">{dataBR(processoSelecionado.data_recebimento)}</div></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Período de aplicação</div><div className="mt-2 text-lg font-semibold tabular-nums">{processoSelecionado.periodo_aplicacao_dias} dia(s)</div></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Data do vencimento</div><div className="mt-2 flex items-center gap-2 text-lg font-semibold tabular-nums">{dataBR(processoSelecionado.data_vencimento)}{vencido && <Badge variant="destructive">Vencido</Badge>}</div></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">{processoSelecionado.modalidade === "diaria_motoristas" ? "Diárias cadastradas" : "Notas cadastradas"}</div><div className="mt-2 text-lg font-semibold tabular-nums">{notas.length}</div></div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-sm text-muted-foreground">Execução financeira</div>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground">Valor recebido</span>
                <span className="font-semibold tabular-nums">{moedaBRL(processoSelecionado.valor_recebido)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t pt-1.5">
                <span className="text-sm text-muted-foreground">Saldo disponível</span>
                <span className={`text-lg font-semibold tabular-nums ${saldoFinanceiro !== null && saldoFinanceiro < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
                  {saldoFinanceiro === null ? "Não informado" : moedaBRL(saldoFinanceiro)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {processoSelecionado.finalizado && (
          <div className="space-y-3 rounded-xl border bg-card p-4">
            {!relatoriosIniciaisGerados && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="min-w-0">
                  <h3 className="font-semibold">Relatórios iniciais ainda não gerados</h3>
                  <p className="text-sm text-muted-foreground">
                    {processoSelecionado.modalidade === "diaria_motoristas"
                      ? "Gere o ANEXO II de diárias e o relatório de KM rodados. Os comprovantes assinados podem ser digitalizados em conjunto e anexados posteriormente, conforme o checklist do motorista."
                      : "Gere agora o ANEXO II e os PDFs individuais de todas as notas. Se houver saldo a devolver, o depósito e o ZIP completo serão liberados após anexar o comprovante."}
                  </p>
                </div>
                <Button onClick={() => void gerarPrestacaoContas()} disabled={gerandoPrestacao}>
                  <FileText className="h-4 w-4" /> {gerandoPrestacao ? "Gerando relatórios..." : processoSelecionado.modalidade === "diaria_motoristas" ? "Gerar relatórios de diárias" : "Gerar ANEXO II e relatórios"}
                </Button>
              </div>
            )}
            {valorDevolucao !== null && valorDevolucao > 0 ? (
              <>
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">Devolução de saldo ao Fundo Municipal de Saúde</h3>
                      {comprovanteSalvo && (
                        <Badge
                          variant="outline"
                          className="inline-flex items-center gap-1 border-emerald-600/35 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> PAGO
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm">Deverá ser devolvido o valor de <strong>{moedaBRL(valorDevolucao)}</strong> ao Fundo Municipal de Saúde.</p>
                  </div>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-sm">
                  <div className="font-semibold">Dados para transferência</div>
                  <div>Banco do Brasil</div>
                  <div>Favorecido: Fundo Municipal de Saúde</div>
                  <div>Agência: 4671-0</div>
                  <div>Conta corrente: 9803-5</div>
                </div>
                {comprovanteSalvo && !prestacaoGerada ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                      <span>Comprovante anexado: <strong>{comprovanteSalvo.arquivo_nome}</strong></span>
                    </span>
                    <Button type="button" onClick={() => void gerarPrestacaoContas()} disabled={gerandoPrestacao}>
                      <CheckCircle2 className="h-4 w-4" /> {gerandoPrestacao ? "Finalizando..." : "Finalizar prestação de contas"}
                    </Button>
                  </div>
                ) : !comprovanteSalvo ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Anexe a imagem ou PDF do comprovante de transferência. Depois de anexar, o botão Finalizar ficará disponível para gerar o depósito de saldo remanescente e o ZIP completo.</p>
                    <input
                      ref={inputComprovanteDevolucao}
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(event) => setComprovanteDevolucao(event.target.files?.[0] ?? null)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" onClick={() => inputComprovanteDevolucao.current?.click()} disabled={enviandoComprovante}>
                        <Upload className="h-4 w-4" /> Selecionar comprovante
                      </Button>
                      {comprovanteDevolucao && <span className="text-sm text-muted-foreground">{comprovanteDevolucao.name}</span>}
                      <Button type="button" onClick={() => void salvarComprovanteDevolucao()} disabled={!comprovanteDevolucao || enviandoComprovante}>
                        {enviandoComprovante ? "Enviando..." : "Anexar comprovante"}
                      </Button>
                      <Button type="button" variant="destructive" disabled title="Anexe e registre o comprovante para habilitar a finalização">
                        <CheckCircle2 className="h-4 w-4" /> Finalizar
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Prestação de contas confirmada</h3>
                  <p className="text-sm text-muted-foreground">{processoSelecionado.modalidade === "diaria_motoristas" ? "Não há saldo a devolver. Gere o ANEXO II, o relatório de KM rodados e o arquivo ZIP para arquivamento." : "Não há saldo a devolver. Gere os relatórios e o arquivo ZIP para arquivamento."}</p>
                </div>
                {relatoriosIniciaisGerados && !prestacaoGerada && (
                  <Button onClick={() => void gerarPrestacaoContas()} disabled={gerandoPrestacao}>
                    <FileText className="h-4 w-4" /> {gerandoPrestacao ? "Gerando arquivos..." : "Gerar prestação de contas"}
                  </Button>
                )}
              </div>
            )}
            {prestacaoGerada && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                <span className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-primary" /> Prestação de contas finalizada. Todos os documentos estão prontos para download.</span>
                <Button onClick={() => {
                  setDialogArquivosPrestacao(true);
                  void arquivosPrestacaoQ.refetch();
                }}>
                  <Archive className="h-4 w-4" /> Visualizar arquivos da prestação de contas
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">{processoSelecionado.modalidade === "diaria_motoristas" ? "Diárias de motoristas" : "Notas de despesas"}</h3>
            <p className="text-sm text-muted-foreground">{processoSelecionado.modalidade === "diaria_motoristas" ? "Cadastre cada diária com condutor, destino e quilometragem. O comprovante assinado é opcional neste momento e pode ser anexado posteriormente em arquivo único." : "Cadastre as notas fiscais e os respectivos comprovantes das despesas deste adiantamento."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {processoSelecionado.finalizado && prestacaoGerada && (
              <Button
                type="button"
                className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500"
                onClick={() => {
                  setDialogArquivosPrestacao(true);
                  void arquivosPrestacaoQ.refetch();
                }}
                aria-label="Abrir arquivos da prestação de contas"
                data-testid="prestacao-contas-trigger"
              >
                <Archive className="h-4 w-4" /> Prestação de contas
              </Button>
            )}
            <Button variant="outline" onClick={() => void notasQ.refetch()} disabled={notasQ.isFetching}>
              <RefreshCw className="h-4 w-4" /> Atualizar notas
            </Button>
            <Button
              variant={processoSelecionado.finalizado ? "outline" : "destructive"}
              onClick={() => {
                setDialogResumoAberto(true);
              }}
              disabled={notasQ.isLoading || notasQ.isError}
            >
              <Calculator className="h-4 w-4" /> {processoSelecionado.finalizado ? "Ver resumo financeiro" : "Finalizar adiantamento"}
            </Button>
          </div>
        </div>

        {notasQ.isLoading ? (
          <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando notas de despesas...</div>
        ) : notasQ.isError ? (
          <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">
            Não foi possível carregar as notas. {notasQ.error instanceof Error ? notasQ.error.message : ""}
            <p className="mt-2 text-xs">Confirme se a migração das notas de adiantamento foi aplicada no banco do Lovable Cloud.</p>
          </div>
        ) : notas.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-muted"><FileText className="h-6 w-6 text-muted-foreground" /></div>
            <h4 className="mt-3 font-semibold">Nenhuma nota cadastrada</h4>
            <p className="mt-1 text-sm text-muted-foreground">Clique em Nova nota para registrar a primeira despesa deste processo.</p>
            <Button className="mt-4" onClick={() => setDialogNotaAberto(true)}><Plus className="h-4 w-4" /> Nova nota</Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <input
              ref={inputDocumentosPosteriores}
              type="file"
              multiple
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,application/pdf,image/*"
              onChange={(event) => void anexarDocumentosComplementaresPosteriores(event.target.files)}
            />
            <ol className="divide-y" aria-label="Notas de despesas em ordem cronológica">
              {notas.map((nota, indice) => {
                const docsDaNota = documentosPorNota.get(nota.id) ?? [];
                return (
                <li key={nota.id} className="relative flex flex-col gap-2 px-3 py-2.5 pr-28 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums text-foreground">
                      {indice + 1}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold leading-5">{processoSelecionado.modalidade === "diaria_motoristas" ? "Diária nº" : "Nota nº"} {nota.numero_nota}</span>
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px] leading-4">{dataBR(nota.data_nota)}</Badge>
                    </div>
                    <div className="text-xs font-semibold leading-4">{nota.fornecedor}</div>
                    <p className="text-xs leading-4 text-muted-foreground">{nota.descricao}</p>
                    {nota.justificativa && <p className="text-xs leading-4 text-muted-foreground"><span className="font-medium">Justificativa:</span> {nota.justificativa}</p>}
                    {!processoSelecionado.finalizado && <Button type="button" size="sm" variant="ghost" className="h-6 w-fit px-1.5 text-[11px]" onClick={() => abrirEdicaoJustificativa(nota)}><Pencil className="mr-1 h-3 w-3" />Editar justificativa</Button>}
                    {processoSelecionado.modalidade === "diaria_motoristas" && (
                      <p className="text-xs leading-4 text-muted-foreground">
                        Destino: {nota.cidade_destino || "—"} · KM saída: {kmBR(nota.km_saida)} · KM retorno: {kmBR(nota.km_retorno)} · Percorrido: {nota.km_saida !== null && nota.km_retorno !== null ? kmBR(nota.km_retorno - nota.km_saida) + " km" : "—"}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-xs font-semibold tabular-nums">
                        {nota.valor_despesa === null ? "Valor não informado" : moedaBRL(nota.valor_despesa)}
                        {processoSelecionado.modalidade === "diaria_motoristas" ? " · diária" : ""}
                      </span>
                      {!processoSelecionado.finalizado && (
                        <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => abrirEdicaoValorNota(nota)}>
                          <Pencil className="mr-1 h-3 w-3" /> {nota.valor_despesa === null ? "Informar valor" : "Ajustar valor"}
                        </Button>
                      )}
                    </div>
                    <input
                      ref={inputAnexoPosterior}
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,application/pdf,image/*"
                      onChange={(event) => void anexarArquivoPosterior(event.target.files?.[0])}
                    />
                    {nota.arquivo_nome ? (
                      <button type="button" className="inline-flex max-w-full items-center gap-1.5 text-xs text-primary hover:underline" onClick={() => void abrirArquivo(nota.arquivo_caminho!)}>
                        <Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{nota.arquivo_nome}</span>
                        {nota.arquivo_tamanho_bytes ? <span className="shrink-0 text-xs text-muted-foreground">({tamanhoArquivo(nota.arquivo_tamanho_bytes)})</span> : null}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><Paperclip className="h-3.5 w-3.5" /> {processoSelecionado.modalidade === "diaria_motoristas" ? "Comprovante assinado não anexado (opcional)" : "Comprovante pendente"}</span>
                    )}
                    {!processoSelecionado.finalizado && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-1 h-7 px-2 text-[11px]"
                        onClick={() => {
                          setNotaParaAnexar(nota);
                          inputAnexoPosterior.current?.click();
                        }}
                        disabled={anexandoNotaId !== null}
                      >
                        <Upload className="mr-1 h-3 w-3" />
                        {anexandoNotaId === nota.id ? "Enviando..." : nota.arquivo_caminho ? "Substituir comprovante" : processoSelecionado.modalidade === "diaria_motoristas" ? "Anexar comprovante assinado (opcional)" : "Anexar nota fiscal/cupom"}
                      </Button>
                    )}
                    <div className="mt-1.5 space-y-1">
                      {docsDaNota.length > 0 && (
                        <div className="space-y-1 rounded-lg bg-muted/30 p-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                          <Files className="h-3.5 w-3.5" /> Documentos complementares ({docsDaNota.length})
                        </div>
                        <ul className="space-y-1">
                          {docsDaNota.map((documento) => (
                            <li key={documento.id}>
                              <button
                                type="button"
                                className="inline-flex max-w-full items-center gap-2 text-xs text-primary hover:underline"
                                onClick={() => void abrirArquivo(documento.arquivo_caminho)}
                              >
                                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{documento.arquivo_nome}</span>
                                <span className="shrink-0 text-muted-foreground">({tamanhoArquivo(documento.arquivo_tamanho_bytes)})</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        </div>
                      )}
                      {!processoSelecionado.finalizado && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => {
                            setNotaParaDocumentos(nota);
                            inputDocumentosPosteriores.current?.click();
                          }}
                          disabled={anexandoDocumentosNotaId !== null}
                        >
                          <Upload className="mr-1 h-3 w-3" />
                          {anexandoDocumentosNotaId === nota.id ? "Enviando documentos..." : "Adicionar documentos complementares"}
                        </Button>
                      )}
                    </div>
                    {documentosQ.isError && (
                      <p className="text-xs text-destructive">Não foi possível carregar os documentos complementares.</p>
                    )}
                    </div>
                  </div>
                  <div className="absolute right-3 top-2.5 flex flex-col items-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-6 gap-1 rounded-full px-2.5 text-[11px]"
                      onClick={() => void gerarRelatorioNota(nota)}
                      disabled={gerandoRelatorioNotaId !== null}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {gerandoRelatorioNotaId === nota.id ? "Gerando..." : "PDF"}
                    </Button>
                    {!processoSelecionado.finalizado && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 rounded-lg px-2 text-[11px] font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setNotaExcluindo(nota)}
                        aria-label={`Excluir nota nº ${nota.numero_nota}`}
                      >
                        <Trash2 className="h-4 w-4" /> Excluir nota
                      </Button>
                    )}
                  </div>
                </li>
                );
              })}
            </ol>
          </div>
        )}

        <Dialog open={dialogArquivosPrestacao} onOpenChange={setDialogArquivosPrestacao}>
          <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Archive className="h-5 w-5" /> Prestação de contas</DialogTitle>
              <DialogDescription>
                Processo {processoSelecionado.processo_1doc} · Empenho nº {processoSelecionado.numero_empenho}. O comprovante de devolução fica incorporado à segunda página do depósito e não é listado separadamente.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">{arquivosPrestacaoVisiveis.length} arquivo(s) para download</span>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void arquivosPrestacaoQ.refetch()} disabled={arquivosPrestacaoQ.isFetching}>
                  <RefreshCw className="h-4 w-4" /> Atualizar lista
                </Button>
                <Button type="button" size="sm" onClick={() => void baixarTodosArquivosPrestacao()} disabled={arquivosPrestacaoVisiveis.length === 0}>
                  <Download className="h-4 w-4" /> Baixar todos
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {arquivosPrestacaoQ.isLoading ? (
                <p className="rounded-lg border p-4 text-sm text-muted-foreground">Carregando arquivos da prestação de contas...</p>
              ) : arquivosPrestacaoVisiveis.length === 0 ? (
                <p className="rounded-lg border p-4 text-sm text-muted-foreground">
                  Nenhum arquivo foi gerado ainda. Após a confirmação, {processoSelecionado.modalidade === "diaria_motoristas" ? "o ANEXO II de diárias e o relatório de KM rodados" : "os relatórios iniciais e o ANEXO II"} serão listados aqui. O depósito e o ZIP completo serão incluídos após anexar o comprovante, quando houver saldo a devolver.
                </p>
              ) : (
                arquivosPrestacaoVisiveis
                  .filter((arquivo) => !ehComprovanteDevolucao(arquivo) && !ehArquivoZipPrestacao(arquivo))
                  .map((arquivo) => (
                  <div key={arquivo.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="h-5 w-5 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{arquivo.arquivo_nome}</div>
                        <div className="text-xs text-muted-foreground">
                          {arquivo.tipo === "pacote_zip" ? "Pacote completo ZIP"
                            : arquivo.tipo === "anexo_ii" ? (processoSelecionado.modalidade === "diaria_motoristas" ? "ANEXO II – Prestação de contas de diárias" : "ANEXO II – Relatório de despesas")
                            : arquivo.tipo === "relatorio_km" ? "Relatório de KM rodados no período"
                            : arquivo.tipo === "deposito_saldo" ? "Depósito de saldo remanescente"
                            : arquivo.tipo === "comprovante_devolucao" ? "Comprovante de transferência"
                            : processoSelecionado.modalidade === "diaria_motoristas" ? "Relatório individual da diária" : "Relatório individual da nota fiscal"}
                          {" · "}{tamanhoArquivo(arquivo.arquivo_tamanho_bytes)}
                        </div>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void (arquivo.tipo === "pacote_zip" ? baixarTodosArquivosPrestacao() : baixarArquivoPrestacao(arquivo))}
                    >
                      <Download className="h-4 w-4" /> Baixar
                    </Button>
                  </div>
                ))
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogArquivosPrestacao(false)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!notaExcluindo} onOpenChange={(aberto) => {
          if (!aberto && !excluindoNota) setNotaExcluindo(null);
        }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <Trash2 className="h-5 w-5" /> Excluir nota de despesa?
              </DialogTitle>
              <DialogDescription>
                Confirme a exclusão da nota nº {notaExcluindo?.numero_nota ?? ""} — {notaExcluindo?.fornecedor ?? ""}.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              Esta ação excluirá permanentemente o cadastro da nota fiscal e seus documentos complementares. Os arquivos anexados também serão removidos do armazenamento.
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNotaExcluindo(null)} disabled={excluindoNota}>
                Cancelar
              </Button>
              <Button type="button" variant="destructive" onClick={() => void excluirNota()} disabled={excluindoNota}>
                <Trash2 className="h-4 w-4" /> {excluindoNota ? "Excluindo..." : "Sim, excluir nota"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogNotaAberto} onOpenChange={(aberto) => { if (!aberto) fecharDialogNota(); else setDialogNotaAberto(true); }}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5" /> {processoSelecionado.modalidade === "diaria_motoristas" ? "Lançar diária de motorista" : "Nova nota de despesa"}</DialogTitle>
              <DialogDescription>{processoSelecionado.modalidade === "diaria_motoristas" ? "Informe o condutor, o destino, a quilometragem e o valor da diária do processo " : "Registre os dados da nota fiscal vinculada ao processo "}{processoSelecionado.processo_1doc}.</DialogDescription>
            </DialogHeader>
            <form id="form-nota-adiantamento" onSubmit={(e) => void salvarNota(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {processoSelecionado.modalidade === "diaria_motoristas" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="diaria-data">Data da diária *</Label>
                      <Input id="diaria-data" type="date" value={dataNota} onChange={(e) => setDataNota(e.target.value)} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="diaria-motorista">Motorista / Condutor *</Label>
                      <select id="diaria-motorista" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)} required className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                        <option value="">Selecione o motorista</option>
                        {(motoristasQ.data ?? []).map((motorista) => <option key={motorista.id} value={motorista.id}>{motorista.nome}</option>)}
                      </select>
                      {motoristasQ.isError && <p className="text-xs text-destructive">Não foi possível carregar o cadastro de motoristas.</p>}
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="diaria-destino">Cidade de destino *</Label>
                      <Input id="diaria-destino" value={cidadeDestino} onChange={(e) => setCidadeDestino(e.target.value)} placeholder="Ex.: São Paulo" maxLength={120} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="diaria-km-saida">KM de saída (ida) *</Label>
                      <Input id="diaria-km-saida" type="text" inputMode="numeric" value={kmSaida} onChange={(e) => setKmSaida(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="Ex.: 90.459" required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="diaria-km-retorno">KM de retorno (volta) *</Label>
                      <Input id="diaria-km-retorno" type="text" inputMode="numeric" value={kmRetorno} onChange={(e) => setKmRetorno(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="Ex.: 90.928" required />
                      {kmSaida && kmRetorno && (lerQuilometragem(kmRetorno) ?? 0) > (lerQuilometragem(kmSaida) ?? 0) && (
                        <p className="text-xs text-muted-foreground">Distância percorrida: {kmBR((lerQuilometragem(kmRetorno) ?? 0) - (lerQuilometragem(kmSaida) ?? 0))} km</p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="nota-numero">Número da Nota *</Label>
                      <Input id="nota-numero" value={numeroNota} onChange={(e) => setNumeroNota(e.target.value)} placeholder="Número da nota fiscal" maxLength={80} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="nota-data">Data *</Label>
                      <Input id="nota-data" type="date" value={dataNota} onChange={(e) => setDataNota(e.target.value)} required />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="nota-fornecedor">Fornecedor *</Label>
                      <Input id="nota-fornecedor" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} placeholder="Nome ou razão social do fornecedor" maxLength={180} required />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="nota-descricao">Descrição sucinta da despesa (título) *</Label>
                      <Input id="nota-descricao" value={descricaoNota} onChange={(e) => setDescricaoNota(e.target.value)} placeholder="Ex.: GARRAFAS PLÁSTICAS" maxLength={180} required />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="nota-justificativa">Justificativa da despesa *</Label>
                      <Textarea id="nota-justificativa" value={justificativaNota} onChange={(e) => setJustificativaNota(e.target.value)} placeholder="Informe a finalidade da aquisição/serviço e sua necessidade para a Administração..." rows={4} maxLength={4000} required />
                    </div>
                  </>
                )}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="nota-valor-despesa">{processoSelecionado.modalidade === "diaria_motoristas" ? "Valor pago a título de diária (R$) *" : "Valor da despesa (R$) *"}</Label>
                  <Input id="nota-valor-despesa" type="text" inputMode="decimal" value={valorDespesa} onChange={(e) => setValorDespesa(e.target.value)} placeholder="Ex.: 250,00" required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>{processoSelecionado.modalidade === "diaria_motoristas" ? "Comprovante assinado da diária (opcional)" : "Nota fiscal (PDF ou imagem)"}</Label>
                  <input
                    ref={inputArquivo}
                    type="file"
                    className="hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,application/pdf,image/*"
                    onChange={(e) => selecionarArquivo(e.target.files?.[0])}
                  />
                  <input
                    ref={inputDocumentosComplementares}
                    type="file"
                    className="hidden"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.avif,.heic,.heif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,application/pdf,image/*,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain"
                    onChange={(e) => selecionarDocumentosComplementares(e.target.files)}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" onClick={() => inputArquivo.current?.click()} disabled={salvandoNota}>
                      <Upload className="h-4 w-4" /> Anexar arquivo
                    </Button>
                    <Button type="button" variant="outline" onClick={() => inputDocumentosComplementares.current?.click()} disabled={salvandoNota}>
                      <Files className="h-4 w-4" /> Documentos complementares
                      {arquivosComplementares.length > 0 ? ` (${arquivosComplementares.length})` : ""}
                    </Button>
                    {arquivoNota && (
                      <Button type="button" variant="ghost" size="icon" aria-label="Remover arquivo selecionado" onClick={() => selecionarArquivo(undefined)} disabled={salvandoNota}>
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  {arquivoNota ? (
                    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                      {arquivoNota.type === "application/pdf" ? <FileText className="h-4 w-4 shrink-0" /> : <FileImage className="h-4 w-4 shrink-0" />}
                      <span className="min-w-0 flex-1 truncate">{arquivoNota.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{tamanhoArquivo(arquivoNota.size)}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Selecione um PDF ou uma imagem. Tamanho máximo: {limiteAnexosMB} MB. O anexo é opcional.</p>
                  )}
                  {arquivosComplementares.length > 0 ? (
                    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                      <div className="text-xs font-semibold text-muted-foreground">
                        Documentos complementares selecionados ({arquivosComplementares.length})
                      </div>
                      <ul className="space-y-2">
                        {arquivosComplementares.map((arquivo, indice) => (
                          <li key={`${arquivo.name}-${arquivo.lastModified}-${indice}`} className="flex min-w-0 items-center gap-2 text-sm">
                            <Files className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1 truncate">{arquivo.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{tamanhoArquivo(arquivo.size)}</span>
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Remover ${arquivo.name}`} onClick={() => removerDocumentoComplementar(indice)} disabled={salvandoNota}>
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Use este botão para anexar vários documentos de apoio, como listas de presença, certificados, comprovantes e relatórios. São aceitos PDF, imagens, Word, Excel, PowerPoint e TXT, até {limiteAnexosMB} MB por arquivo (máximo de 20 arquivos e 100 MB por nota).</p>
                  )}
                </div>
              </div>
            </form>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={fecharDialogNota} disabled={salvandoNota}>Cancelar</Button>
              <Button type="submit" form="form-nota-adiantamento" disabled={salvandoNota}>
                {salvandoNota ? "Salvando nota..." : "Salvar nota"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogJustificativaAberto} onOpenChange={(aberto) => {
          if (!aberto && !salvandoJustificativa) {
            setDialogJustificativaAberto(false);
            setNotaValorEditando(null);
            setJustificativaEditando("");
          }
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Editar justificativa</DialogTitle>
              <DialogDescription>
                {processoSelecionado.modalidade === "diaria_motoristas" ? "Altere a justificativa da diária" : "Altere a justificativa da despesa"} nº {notaValorEditando?.numero_nota}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="nota-justificativa-edicao">Justificativa *</Label>
              <Textarea id="nota-justificativa-edicao" value={justificativaEditando} onChange={(e) => setJustificativaEditando(e.target.value)} rows={5} maxLength={4000} disabled={salvandoJustificativa} placeholder="Descreva a finalidade e a necessidade da despesa." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={salvandoJustificativa} onClick={() => {
                setDialogJustificativaAberto(false);
                setNotaValorEditando(null);
                setJustificativaEditando("");
              }}>Cancelar</Button>
              <Button type="button" disabled={salvandoJustificativa || !justificativaEditando.trim()} onClick={() => void salvarJustificativaNota()}>
                {salvandoJustificativa ? "Salvando..." : "Salvar justificativa"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogValorNotaAberto} onOpenChange={(aberto) => {
          if (!aberto && !salvandoValorNota) {
            setDialogValorNotaAberto(false);
            setNotaValorEditando(null);
            setValorDespesaEdicao("");
          }
        }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Informar valor da despesa</DialogTitle>
              <DialogDescription>
                Nota nº {notaValorEditando?.numero_nota}. Informe ou corrija o valor para que o resumo financeiro seja calculado corretamente.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="nota-valor-edicao">Valor da despesa (R$) *</Label>
              <Input id="nota-valor-edicao" type="text" inputMode="decimal" value={valorDespesaEdicao} onChange={(e) => setValorDespesaEdicao(e.target.value)} placeholder="Ex.: 250,00" disabled={salvandoValorNota} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={salvandoValorNota} onClick={() => {
                setDialogValorNotaAberto(false);
                setNotaValorEditando(null);
              }}>Cancelar</Button>
              <Button type="button" disabled={salvandoValorNota} onClick={() => void salvarValorNota()}>
                {salvandoValorNota ? "Salvando..." : "Salvar valor"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogResumoAberto} onOpenChange={setDialogResumoAberto}>
          <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calculator className="h-5 w-5" /> Resumo de execução financeira
              </DialogTitle>
              <DialogDescription>
                Processo {processoSelecionado.processo_1doc} · Empenho nº {processoSelecionado.numero_empenho}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm text-muted-foreground">Valor do adiantamento recebido</div>
                    <div className="mt-1 text-2xl font-bold tabular-nums">{moedaBRL(valorRecebidoAtual)}</div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-semibold">{processoSelecionado.modalidade === "diaria_motoristas" ? "Diárias registradas" : "Despesas registradas"}</h3>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="bg-muted text-left">
                      <tr>
                        <th className="p-3">{processoSelecionado.modalidade === "diaria_motoristas" ? "Diária" : "Nota"}</th>
                        <th className="p-3">Data</th>
                        <th className="p-3">{processoSelecionado.modalidade === "diaria_motoristas" ? "Condutor" : "Fornecedor"}</th>
                        <th className="p-3">{processoSelecionado.modalidade === "diaria_motoristas" ? "Destino / KM" : "Descrição da despesa"}</th>
                        <th className="p-3 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {notas.map((nota, indice) => (
                        <tr key={nota.id} className="border-t">
                          <td className="p-3">{indice + 1} · {nota.numero_nota}</td>
                          <td className="p-3 whitespace-nowrap">{dataBR(nota.data_nota)}</td>
                          <td className="p-3">{nota.fornecedor}</td>
                          <td className="p-3">
                            {processoSelecionado.modalidade === "diaria_motoristas"
                              ? `${nota.cidade_destino ?? "—"} · Saída: ${kmBR(nota.km_saida)} · Retorno: ${kmBR(nota.km_retorno)}`
                              : nota.descricao}
                          </td>
                          <td className="p-3 text-right font-medium tabular-nums">
                            {nota.valor_despesa === null ? "Pendente" : moedaBRL(nota.valor_despesa)}
                          </td>
                        </tr>
                      ))}
                      {notas.length === 0 && (
                        <tr><td colSpan={5} className="p-5 text-center text-muted-foreground">Nenhuma despesa cadastrada.</td></tr>
                      )}
                    </tbody>
                    <tfoot className="border-t bg-muted/40">
                      <tr>
                        <td colSpan={4} className="p-3 text-right font-semibold">{processoSelecionado.modalidade === "diaria_motoristas" ? "Total das diárias" : "Total das despesas"}</td>
                        <td className="p-3 text-right font-bold tabular-nums">{moedaBRL(totalDespesas)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border p-4">
                <div className="text-sm text-muted-foreground">Valor total a ser devolvido</div>
                <div className={`mt-1 text-3xl font-bold tabular-nums ${despesasExcedentes > 0 ? "text-destructive" : "text-primary"}`}>
                  {valorDevolucao === null ? "Não calculado" : moedaBRL(valorDevolucao)}
                </div>
                {despesasExcedentes > 0 && (
                  <p className="mt-2 flex items-start gap-2 text-sm text-destructive">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    As despesas excedem o valor recebido em {moedaBRL(despesasExcedentes)}. Confira os lançamentos antes de finalizar.
                  </p>
                )}
              </div>

              {!valorRecebidoAtual && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
                  O valor recebido não está informado no cadastro deste processo. Verifique os dados do adiantamento antes de finalizar.
                </div>
              )}
              {valoresPendentes.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
                  Existem {valoresPendentes.length} nota(s) sem valor de despesa. Volte ao processo e use “Informar valor” em cada nota pendente.
                </div>
              )}

              {processoSelecionado.finalizado ? (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Adiantamento finalizado</div>
                  <p className="mt-1 text-muted-foreground">
                    Confirmação registrada em {processoSelecionado.finalizado_em ? new Date(processoSelecionado.finalizado_em).toLocaleString("pt-BR") : "data não informada"}.
                    {prestacaoGerada ? " Os documentos da prestação de contas foram gerados e registrados." : " A prestação de contas documental ainda não está concluída."}
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Confira se o valor recebido, todas as notas e os valores das despesas estão corretos antes de confirmar a prestação de contas.
                  </p>
                  <p className="mt-2 text-muted-foreground">Ao selecionar Sim, o adiantamento será finalizado e não poderá mais receber alterações.</p>
                </div>
              )}
            </div>

            <DialogFooter className="flex-col-reverse sm:flex-row">
              {processoSelecionado.finalizado ? (
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button type="button" variant="outline" onClick={() => setDialogResumoAberto(false)}>Fechar</Button>
                  <Button type="button" onClick={() => {
                    setDialogResumoAberto(false);
                    setDialogReabrirAberto(true);
                  }}>
                    <RotateCcw className="h-4 w-4" /> Abrir para ajustes
                  </Button>
                </div>
              ) : (
                <>
                  <Button type="button" variant="outline" disabled={finalizando} onClick={() => setDialogResumoAberto(false)}>
                    Não, voltar ao adiantamento
                  </Button>
                  <Button type="button" disabled={!podeFinalizar || finalizando} onClick={() => void confirmarFinalizacao()}>
                    <CheckCircle2 className="h-4 w-4" /> {finalizando ? "Finalizando..." : "Sim, confirmar e finalizar"}
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogReabrirAberto} onOpenChange={(aberto) => {
          if (!reabrindo) {
            setDialogReabrirAberto(aberto);
          }
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RotateCcw className="h-5 w-5" /> Abrir adiantamento para ajustes?
              </DialogTitle>
              <DialogDescription>
                O processo {processoSelecionado.processo_1doc} está finalizado. Confirme se deseja reabri-lo.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-amber-900 dark:text-amber-200">
                <p className="flex items-start gap-2 font-medium">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Ao reabrir, o processo voltará a permitir alterações.
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>As notas fiscais e os valores já registrados serão preservados.</li>
                  <li>Será possível incluir novas notas, ajustar valores e editar os dados do processo.</li>
                  <li>Após os ajustes, será possível gerar um novo resumo e finalizar novamente.</li>
                </ul>
              </div>
              <p className="text-xs text-muted-foreground">
                A reabertura ficará registrada no histórico, com data e identificação do usuário responsável.
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={reabrindo} onClick={() => setDialogReabrirAberto(false)}>
                Cancelar
              </Button>
              <Button type="button" disabled={reabrindo} onClick={() => void confirmarReabertura()}>
                <RotateCcw className="h-4 w-4" /> {reabrindo ? "Reabrindo..." : "Sim, abrir para ajustes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogEditarProcessoAberto} onOpenChange={(aberto) => {
          if (!salvandoEdicaoProcesso) setDialogEditarProcessoAberto(aberto);
        }}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Settings2 className="h-5 w-5" /> Ajustar dados do adiantamento
              </DialogTitle>
              <DialogDescription>
                Altere os dados do processo. O vencimento será recalculado considerando o dia do recebimento como o primeiro dia do prazo.
              </DialogDescription>
            </DialogHeader>
            <form id="form-editar-adiantamento" onSubmit={(e) => void salvarEdicaoProcesso(e)} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="editar-adiantamento-processo">Nº do processo (1Doc) *</Label>
                <Input id="editar-adiantamento-processo" value={edicaoProcesso1Doc} onChange={(e) => setEdicaoProcesso1Doc(e.target.value)} maxLength={80} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editar-adiantamento-recebimento">Data do recebimento *</Label>
                <Input id="editar-adiantamento-recebimento" type="date" value={edicaoDataRecebimento} onChange={(e) => setEdicaoDataRecebimento(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editar-adiantamento-periodo">Período de aplicação (dias) *</Label>
                <Input id="editar-adiantamento-periodo" type="number" min={1} step={1} value={edicaoPeriodoAplicacao} onChange={(e) => setEdicaoPeriodoAplicacao(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editar-adiantamento-vencimento">Data do vencimento</Label>
                <Input id="editar-adiantamento-vencimento" type="date" value={somarDias(edicaoDataRecebimento, Number(edicaoPeriodoAplicacao))} readOnly className="bg-muted" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editar-adiantamento-empenho">Nº do empenho *</Label>
                <Input id="editar-adiantamento-empenho" value={edicaoNumeroEmpenho} onChange={(e) => setEdicaoNumeroEmpenho(e.target.value)} maxLength={80} required />
              </div>
            </form>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogEditarProcessoAberto(false)} disabled={salvandoEdicaoProcesso}>Cancelar</Button>
              <Button type="submit" form="form-editar-adiantamento" disabled={salvandoEdicaoProcesso}>
                {salvandoEdicaoProcesso ? "Salvando ajustes..." : "Salvar ajustes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={dialogExcluirProcessoAberto} onOpenChange={(aberto) => {
          if (!excluindoProcesso) {
            setDialogExcluirProcessoAberto(aberto);
            if (!aberto) setSenhaExclusaoProcesso("");
          }
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" /> Excluir processo definitivamente?
              </DialogTitle>
              <DialogDescription>
                Esta exclusão é definitiva e não poderá ser recuperada. Serão excluídos o processo {processoSelecionado?.processo_1doc}, suas notas, documentos complementares, arquivos da prestação de contas e demais registros vinculados.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <p className="font-semibold text-destructive">Atenção: esta ação não pode ser desfeita.</p>
                <p className="mt-1 text-muted-foreground">Para confirmar, digite sua senha de acesso ao sistema.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="senha-excluir-adiantamento">Sua senha *</Label>
                <Input id="senha-excluir-adiantamento" type="password" autoComplete="current-password" value={senhaExclusaoProcesso} onChange={(e) => setSenhaExclusaoProcesso(e.target.value)} disabled={excluindoProcesso} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={excluindoProcesso} onClick={() => setDialogExcluirProcessoAberto(false)}>Cancelar</Button>
              <Button type="button" variant="destructive" disabled={excluindoProcesso || !senhaExclusaoProcesso} onClick={() => void confirmarExclusaoProcesso()}>
                <Trash2 className="h-4 w-4" /> {excluindoProcesso ? "Excluindo..." : "Confirmar exclusão definitiva"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <Button variant="ghost" size="icon" className="mt-1 shrink-0" onClick={onVoltar} aria-label="Voltar ao painel inicial">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <div className="app-eyebrow">GESTÃO FINANCEIRA</div>
            <h2 className="app-page-title flex items-center gap-2"><Wallet className="h-6 w-6" /> Adiantamentos</h2>
            <p className="text-sm text-muted-foreground">Cadastro e acompanhamento dos adiantamentos financeiros recebidos.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setDialogMotoristasAberto(true)}>
            <Users className="h-4 w-4" /> Cadastrar motoristas
          </Button>
          <Button onClick={() => setDialogAberto(true)}>
            <Plus className="h-4 w-4" /> Novo processo
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><FileText className="h-4 w-4" /> Processos cadastrados</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">{lista.length}</div>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarClock className="h-4 w-4" /> A vencer</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">{lista.filter((item) => item.data_vencimento >= hojeLocal).length}</div>
        </div>
        <div className="rounded-xl border border-emerald-600/25 bg-emerald-600/5 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Em execução</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{lista.filter((item) => !item.finalizado).length}</div>
        </div>
        <div className="rounded-xl border border-red-600/25 bg-red-600/5 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-red-700 dark:text-red-400"><CheckCircle2 className="h-4 w-4" /> Finalizados</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">{lista.filter((item) => item.finalizado).length}</div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" placeholder="Buscar por processo 1Doc ou número do empenho..." />
        </div>
        <Button
          type="button"
          size="sm"
          variant={mostrarEncerrados ? "default" : "outline"}
          aria-pressed={mostrarEncerrados}
          onClick={() => setMostrarEncerrados((atual) => !atual)}
          className={mostrarEncerrados ? "" : "border-red-600/30 text-red-700 hover:bg-red-600/5 dark:text-red-400"}
        >
          {mostrarEncerrados ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {mostrarEncerrados ? "Ocultar adiantamentos encerrados" : "Visualizar adiantamentos encerrados"}
          {mostrarEncerrados && <Badge variant="secondary" className="ml-1">{lista.filter((item) => item.finalizado).length}</Badge>}
        </Button>
      </div>

      {consulta.isLoading ? (
        <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando processos de adiantamento...</div>
      ) : consulta.isError ? (
        <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">
          Não foi possível carregar os processos. {consulta.error instanceof Error ? consulta.error.message : ""}
          <p className="mt-2 text-xs">Verifique se a migração do módulo Adiantamentos foi aplicada no banco de dados do Lovable Cloud.</p>
          <Button className="mt-3" size="sm" variant="outline" onClick={() => void consulta.refetch()}><RefreshCw className="h-4 w-4" /> Tentar novamente</Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="bg-muted text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Processo (1Doc)</th>
                <th className="px-4 py-3 font-medium">Data do recebimento</th>
                <th className="px-4 py-3 font-medium">Período de aplicação</th>
                <th className="px-4 py-3 font-medium">Data do vencimento</th>
                <th className="px-4 py-3 font-medium">Nº do empenho</th>
                <th className="px-4 py-3 font-medium">Classificação</th>
                <th className="px-4 py-3 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((item) => {
                const vencido = item.data_vencimento < hojeLocal;
                return (
                  <tr
                    key={item.id}
                    className="cursor-pointer border-t transition-colors hover:bg-muted/50"
                    onClick={() => setProcessoSelecionado(item)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setProcessoSelecionado(item); }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Abrir processo ${item.processo_1doc} para lançar notas de despesas`}
                  >
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">{item.processo_1doc}
                        {item.modalidade === "diaria_motoristas" && <Badge variant="outline" className="text-[10px]">Diárias</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{dataBR(item.data_recebimento)}</td>
                    <td className="px-4 py-3 tabular-nums">{item.periodo_aplicacao_dias} dia(s)</td>
                    <td className="px-4 py-3 tabular-nums">
                      <div className="flex items-center gap-2">
                        {dataBR(item.data_vencimento)}
                        {vencido && <Badge variant="destructive">Vencido</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{item.numero_empenho}</td>
                    <td className="px-4 py-3">
                      {item.finalizado ? (
                        <Badge variant="outline" className="border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-400">
                          Finalizado
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">
                          Em execução
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setProcessoSelecionado(item); }}>
                        Abrir processo
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {filtrados.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  {busca ? "Nenhum processo corresponde à pesquisa." : "Nenhum adiantamento cadastrado. Clique em Novo processo para começar."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogMotoristasAberto} onOpenChange={setDialogMotoristasAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Cadastro de motoristas</DialogTitle>
            <DialogDescription>Cadastre os condutores usados nos processos de diária. Os oito nomes iniciais foram importados da planilha; complete os CPFs pendentes.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={() => abrirCadastroMotorista()}>
              <Plus className="h-4 w-4" /> Novo motorista
            </Button>
          </div>
          {motoristasQ.isLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">Carregando motoristas...</div>
          ) : motoristasQ.isError ? (
            <div className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">
              Não foi possível carregar os motoristas. {motoristasQ.error instanceof Error ? motoristasQ.error.message : ""}
            </div>
          ) : (
            <div className="max-h-[55vh] overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr><th className="p-2.5">Motorista</th><th className="p-2.5">CPF</th><th className="p-2.5 text-right">Ação</th></tr>
                </thead>
                <tbody>
                  {(motoristasQ.data ?? []).map((motorista) => (
                    <tr key={motorista.id} className="border-t">
                      <td className="p-2.5 font-medium">{motorista.nome}</td>
                      <td className="p-2.5">
                        {motorista.cpf ? formatarCpf(motorista.cpf) : <Badge variant="outline">CPF pendente</Badge>}
                      </td>
                      <td className="p-2.5 text-right">
                        <Button type="button" size="sm" variant="outline" onClick={() => abrirCadastroMotorista(motorista)}>
                          <Pencil className="h-3.5 w-3.5" /> Editar
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {(motoristasQ.data ?? []).length === 0 && (
                    <tr><td colSpan={3} className="p-6 text-center text-muted-foreground">Nenhum motorista cadastrado.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogMotoristasAberto(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogEditarMotoristaAberto} onOpenChange={(aberto) => {
        if (!salvandoMotorista) {
          setDialogEditarMotoristaAberto(aberto);
          if (!aberto) {
            setMotoristaEditando(null);
            setNomeMotorista("");
            setCpfMotorista("");
            setDialogMotoristasAberto(true);
          }
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{motoristaEditando ? "Atualizar motorista" : "Cadastrar motorista"}</DialogTitle>
            <DialogDescription>O nome será utilizado nos relatórios. O CPF é destinado somente ao controle interno; pode ser preenchido agora ou posteriormente e nunca será exibido nos PDFs.</DialogDescription>
          </DialogHeader>
          <form id="form-motorista-adiantamento" onSubmit={(e) => void salvarMotorista(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="motorista-nome">Nome completo *</Label>
              <Input id="motorista-nome" value={nomeMotorista} onChange={(e) => setNomeMotorista(e.target.value)} maxLength={180} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="motorista-cpf">CPF</Label>
              <Input id="motorista-cpf" value={cpfMotorista} onChange={(e) => setCpfMotorista(e.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" placeholder="Pode ser informado posteriormente" />
              <p className="text-xs text-muted-foreground">O CPF é somente para controle interno e não será exibido nos PDFs.</p>
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={salvandoMotorista} onClick={() => {
              setDialogEditarMotoristaAberto(false);
              setMotoristaEditando(null);
              setNomeMotorista("");
              setCpfMotorista("");
              setDialogMotoristasAberto(true);
            }}>Cancelar</Button>
            <Button type="submit" form="form-motorista-adiantamento" disabled={salvandoMotorista}>
              {salvandoMotorista ? "Salvando..." : "Salvar motorista"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogAberto} onOpenChange={(aberto) => { if (!aberto) fecharDialogProcesso(); else setDialogAberto(true); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Wallet className="h-5 w-5" /> Novo processo de adiantamento</DialogTitle>
            <DialogDescription>Informe os dados do recebimento. A data de vencimento será calculada automaticamente a partir do período de aplicação.</DialogDescription>
          </DialogHeader>
          <form id="form-adiantamento" onSubmit={(e) => void salvarProcesso(e)} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Trata-se de um processo de diária de motorista?</Label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant={modalidadeProcesso === "convencional" ? "default" : "outline"} onClick={() => setModalidadeProcesso("convencional")}>Não — Convencional</Button>
                <Button type="button" size="sm" variant={modalidadeProcesso === "diaria_motoristas" ? "default" : "outline"} onClick={() => setModalidadeProcesso("diaria_motoristas")}>Sim — Diária de motorista</Button>
              </div>
              <p className="text-xs text-muted-foreground">A modalidade escolhida define os campos de lançamento e os relatórios da prestação de contas.</p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="adiantamento-processo">Nº do processo (1Doc) *</Label>
              <Input id="adiantamento-processo" value={processo1Doc} onChange={(e) => setProcesso1Doc(e.target.value)} placeholder="Informe o número do processo no 1Doc" maxLength={80} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adiantamento-recebimento">Data do recebimento *</Label>
              <Input id="adiantamento-recebimento" type="date" value={dataRecebimento} onChange={(e) => setDataRecebimento(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adiantamento-periodo">Período de aplicação (em dias) *</Label>
              <Input id="adiantamento-periodo" type="number" min={1} step={1} value={periodoAplicacao} onChange={(e) => setPeriodoAplicacao(e.target.value)} placeholder="Ex.: 30" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adiantamento-vencimento">Data do vencimento</Label>
              <Input id="adiantamento-vencimento" type="date" value={dataVencimento} readOnly aria-readonly="true" className="bg-muted" />
              <p className="text-xs text-muted-foreground">Calculada automaticamente: recebimento + período de aplicação.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adiantamento-empenho">Nº do empenho *</Label>
              <Input id="adiantamento-empenho" value={numeroEmpenho} onChange={(e) => setNumeroEmpenho(e.target.value)} placeholder="Informe o número do empenho" maxLength={80} required />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="adiantamento-valor-recebido">Valor do adiantamento recebido (R$) *</Label>
              <Input
                id="adiantamento-valor-recebido"
                type="text"
                inputMode="decimal"
                value={valorRecebidoProcesso}
                onChange={(e) => setValorRecebidoProcesso(e.target.value)}
                placeholder="Ex.: 3.500,00"
                required
              />
              <p className="text-xs text-muted-foreground">Informe o valor total creditado para este processo. Ele será utilizado no resumo da execução financeira.</p>
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={fecharDialogProcesso} disabled={salvando}>Cancelar</Button>
            <Button type="submit" form="form-adiantamento" disabled={salvando || !dataVencimento}>
              {salvando ? "Salvando..." : "Salvar processo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
