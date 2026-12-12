import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { otimizarPdfAnexo } from "@/lib/pdf-compression";
import { QUERY_KEY_LIMITE_ANEXOS, LIMITE_ANEXOS_PADRAO_MB, obterLimiteAnexosMB, validarTamanhoAnexo } from "@/lib/limite-anexos";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Anexos } from "./Anexos";
import { brasaoMunicipio } from "@/lib/brasao";
import { AlertTriangle, ArrowLeft, FileText, LogOut, UserPlus, FileUp, Pencil, Plus, Tags, Trash2, X, CircleUserRound, MessageSquareText, ClipboardList, ChartNoAxesCombined, Home, ArrowUpRight, FileCheck2, Construction, Wallet, History, Mail, LockKeyhole, KeyRound, Landmark, CalendarDays, CalendarRange } from "lucide-react";
import { Contratos } from "./Contratos";
import { NovoUsuario } from "./NovoUsuario";
import { ImportarItens } from "./ImportarItens";
import { CriarPedido } from "./CriarPedido";
import { Pedidos } from "./Pedidos";
import { Administracao } from "./Administracao";
import { Adiantamentos } from "./Adiantamentos";
import { EscalaMotoristas } from "./EscalaMotoristas";
import { GestaoFerias } from "./GestaoFerias";
import { RegistroIntercorrenciaRH } from "./RegistroIntercorrenciaRH";
import { TemaToggle } from "./TemaToggle";
import { ConfigTv } from "@/components/tv/ConfigTv";
import { ChangelogDialog } from "./Changelog";
import { VERSAO_SISTEMA } from "@/lib/release-notes";
import { brl, dataBR, diasParaVencer, statusAta, type StatusAta } from "@/lib/vencimento";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EnviarFeedback, RelatorioFeedbacks } from "./Feedbacks";
import { extrairDadosAtaPdf } from "@/lib/importar.functions";
import type { ItemImportado } from "@/lib/importacao-ata";

type Ata = Tables<"atas">;
type Item = Tables<"ata_itens">;
type Classe = Tables<"classificacoes">;

function nomeIndicaFeminino(nome?: string | null): boolean {
  const primeiro = nome?.trim().split(/\s+/)[0]?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  if (!primeiro) return false;
  const femininosSemA = new Set([
    "aline", "ariadne", "beatriz", "carmen", "cibele", "cristiane", "ester", "esther",
    "heloise", "ines", "irene", "isabel", "mabel", "mariele", "michele", "miriam",
    "nicole", "noemi", "ruth", "solange", "suzane", "yasmin",
  ]);
  const masculinosComA = new Set(["luca", "luka", "juca", "borja"]);
  if (femininosSemA.has(primeiro)) return true;
  if (masculinosComA.has(primeiro)) return false;
  return primeiro.endsWith("a");
}

const FASES = ["Não iniciado", "Cotação", "Estudo Técnico Preliminar", "Termo de Referência", "Edital / Licitação", "Publicado", "Concluído"];

const statusInfo: Record<StatusAta, { rotulo: string; cls: string }> = {
  vencida: { rotulo: "Vencida", cls: "bg-destructive text-destructive-foreground" },
  alerta: { rotulo: "Vence em breve", cls: "bg-warning text-warning-foreground" },
  vigente: { rotulo: "Vigente", cls: "bg-success text-success-foreground" },
};

export function StatusBadge({ ata }: { ata: { data_vencimento: string; dias_alerta: number } }) {
  const s = statusAta(ata.data_vencimento, ata.dias_alerta);
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusInfo[s].cls}`}>{statusInfo[s].rotulo}</span>;
}

function fornecedoresDe(a: { fornecedor: string | null }, dosItens: string[] = []) {
  const todos = [...(a.fornecedor ? a.fornecedor.split(",").map((x) => x.trim()).filter(Boolean) : []), ...dosItens];
  return [...new Set(todos)].join(", ");
}

export function textoDias(d: number) {
  if (d < 0) return `venceu há ${-d} dia(s)`;
  if (d === 0) return "vence hoje";
  return `faltam ${d} dia(s)`;
}

export function Painel({ nome, userId }: { nome?: string | null; userId: string }) {
  const qc = useQueryClient();
  const [novoUsuario, setNovoUsuario] = useState(false);
  const [feedbackAberto, setFeedbackAberto] = useState(false);
  const [relatoriosAberto, setRelatoriosAberto] = useState(false);
  const [changelogAberto, setChangelogAberto] = useState(false);
  const [trocarSenhaAberto, setTrocarSenhaAberto] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState("");
  const [salvandoTrocaSenha, setSalvandoTrocaSenha] = useState(false);
  const adminQ = useQuery({
    queryKey: ["admin", userId],
    queryFn: async () => {
      const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      return !!data;
    },
  });
  const setorUsuarioQ = useQuery({
    queryKey: ["setor-usuario-painel", userId],
    queryFn: async () => {
      const { data: perfil, error: erroPerfil } = await supabase
        .from("user_profiles")
        .select("setor_id")
        .eq("user_id", userId)
        .single();
      if (erroPerfil) throw erroPerfil;
      const { data: setor, error: erroSetor } = await supabase
        .from("setores")
        .select("nome")
        .eq("id", perfil.setor_id)
        .single();
      if (erroSetor) throw erroSetor;
      return { id: perfil.setor_id, nome: setor.nome };
    },
    staleTime: 60_000,
  });
  const permissoesModulosUsuarioQ = useQuery({
    queryKey: ["permissoes-modulos-usuario", userId, setorUsuarioQ.data?.id],
    queryFn: async () => {
      if (!setorUsuarioQ.data?.id) return {};
      const { data, error } = await supabase
        .from("setor_permissoes_modulos")
        .select("modulo, permitido")
        .eq("setor_id", setorUsuarioQ.data.id);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((item) => [item.modulo, item.permitido])) as Record<string, boolean>;
    },
    enabled: !!setorUsuarioQ.data?.id,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
  const permissoesCarregadas = adminQ.isSuccess && (adminQ.data === true || (setorUsuarioQ.isSuccess && permissoesModulosUsuarioQ.isSuccess));
  function moduloPermitido(modulo: string) {
    if (adminQ.data) return true;
    return permissoesModulosUsuarioQ.data?.[modulo] === true;
  }
  const [aba, setAba] = useState<"inicio" | "pca" | "adiantamentos" | "oficios" | "atas" | "contratos" | "pedidos" | "feedbacks" | "administracao" | "escala_motoristas" | "gestao_ferias" | "rh_intercorrencias">("inicio");
  const [navegacaoRestaurada, setNavegacaoRestaurada] = useState(false);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [editando, setEditando] = useState<Partial<Ata> | null>(null);
  const [ataParaExcluir, setAtaParaExcluir] = useState<Ata | null>(null);
  const [pedidosVinculados, setPedidosVinculados] = useState(0);
  const [senhaExclusaoAta, setSenhaExclusaoAta] = useState("");
  const [consultandoPedidosAta, setConsultandoPedidosAta] = useState(false);
  const [excluindoAta, setExcluindoAta] = useState(false);
  const extrairDadosAta = useServerFn(extrairDadosAtaPdf);
  const inputPdfAta = useRef<HTMLInputElement>(null);
  const [arquivoPdfAta, setArquivoPdfAta] = useState<File | null>(null);
  const [itensPdfAta, setItensPdfAta] = useState<ItemImportado[]>([]);
  const [lendoPdfAta, setLendoPdfAta] = useState(false);
  const [pedidoAberto, setPedidoAberto] = useState(false);
  const [gerirClasses, setGerirClasses] = useState(false);
  const [filtroClasse, setFiltroClasse] = useState<string>("todas");
  const [filtroSituacao, setFiltroSituacao] = useState<"todas" | "Em andamento" | "Vigentes">("todas");
  const [filtroSituacaoContratos, setFiltroSituacaoContratos] = useState<"todas" | "Em andamento" | "Vigentes">("todas");
  const [busca, setBusca] = useState("");

  async function confirmarTrocaSenha() {
    if (salvandoTrocaSenha) return;
    if (!senhaAtual) {
      toast.error("Informe sua senha atual.");
      return;
    }
    if (novaSenha.length < 8) {
      toast.error("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }
    if (novaSenha !== confirmarNovaSenha) {
      toast.error("A confirmação não corresponde à nova senha.");
      return;
    }
    setSalvandoTrocaSenha(true);
    try {
      const { data: usuarioAtual, error: erroUsuario } = await supabase.auth.getUser();
      if (erroUsuario || !usuarioAtual.user?.email) {
        throw new Error("Não foi possível identificar sua conta. Entre novamente no sistema.");
      }

      const { error: erroValidacao } = await supabase.auth.signInWithPassword({
        email: usuarioAtual.user.email,
        password: senhaAtual,
      });
      if (erroValidacao) throw new Error("A senha atual está incorreta.");

      const { error: erroAtualizacao } = await supabase.auth.updateUser({ password: novaSenha });
      if (erroAtualizacao) throw erroAtualizacao;

      toast.success("Senha alterada com sucesso.");
      setSenhaAtual("");
      setNovaSenha("");
      setConfirmarNovaSenha("");
      setTrocarSenhaAberto(false);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível alterar a senha.");
    } finally {
      setSalvandoTrocaSenha(false);
    }
  }
  function moduloDaAba(atual: typeof aba): string | null {
    if (atual === "pedidos") return "atas";
    if (["pca", "atas", "contratos", "oficios", "adiantamentos", "escala_motoristas", "gestao_ferias", "rh_intercorrencias"].includes(atual)) return atual;
    return null;
  }

  function acessarModulo(destino: typeof aba, nomeModulo: string): boolean {
    const modulo = moduloDaAba(destino);
    if (!modulo) {
      setAba(destino);
      return true;
    }
    if (!permissoesCarregadas && !adminQ.data) {
      toast.error(permissoesModulosUsuarioQ.isError
        ? "Não foi possível consultar as permissões do seu setor. Tente atualizar a página ou procure o administrador."
        : "Aguarde a verificação das permissões do seu setor.");
      return false;
    }
    if (!moduloPermitido(modulo)) {
      toast.error("Seu setor não possui permissão para acessar o módulo " + nomeModulo + ".");
      return false;
    }
    setAba(destino);
    return true;
  }

  // Restaura a última tela e os filtros deste usuário após F5/recarregamento.
  useEffect(() => {
    try {
      const salvo = localStorage.getItem("gestao-saude-painel-v2:" + userId);
      if (salvo) {
        const estado = JSON.parse(salvo) as {
          aba?: string;
          selecionada?: string | null;
          filtroClasse?: string;
          filtroSituacao?: string;
          filtroSituacaoContratos?: string;
          busca?: string;
        };
        if (["inicio", "pca", "adiantamentos", "oficios", "atas", "contratos", "pedidos", "feedbacks", "administracao", "escala_motoristas", "gestao_ferias", "rh_intercorrencias"].includes(estado.aba ?? "")) {
          setAba(estado.aba as typeof aba);
        }
        if (typeof estado.selecionada === "string") setSelecionada(estado.selecionada);
        if (typeof estado.filtroClasse === "string") setFiltroClasse(estado.filtroClasse);
        if (["todas", "Em andamento", "Vigentes"].includes(estado.filtroSituacao ?? "")) {
          setFiltroSituacao(estado.filtroSituacao as typeof filtroSituacao);
        }
        if (["todas", "Em andamento", "Vigentes"].includes(estado.filtroSituacaoContratos ?? "")) {
          setFiltroSituacaoContratos(estado.filtroSituacaoContratos as typeof filtroSituacaoContratos);
        }
        if (typeof estado.busca === "string") setBusca(estado.busca);
      }
    } catch {
      localStorage.removeItem("gestao-saude-painel-v2:" + userId);
    } finally {
      setNavegacaoRestaurada(true);
    }
  }, [userId]);

  useEffect(() => {
    if (!navegacaoRestaurada) return;
    try {
      localStorage.setItem("gestao-saude-painel-v2:" + userId, JSON.stringify({
        aba, selecionada, filtroClasse, filtroSituacao, filtroSituacaoContratos, busca,
      }));
    } catch {
      // A navegação continua funcionando mesmo quando o navegador bloqueia armazenamento local.
    }
  }, [navegacaoRestaurada, userId, aba, selecionada, filtroClasse, filtroSituacao, filtroSituacaoContratos, busca]);

  useEffect(() => {
    if (adminQ.isSuccess && !adminQ.data && (aba === "administracao" || aba === "feedbacks")) {
      setAba("inicio");
    }
  }, [adminQ.isSuccess, adminQ.data, aba]);

  const moduloAtual = moduloDaAba(aba);
  const abaAtualSemPermissao = !!moduloAtual && permissoesCarregadas && !adminQ.data && !moduloPermitido(moduloAtual);

  // Impede que uma tela sem permissão seja restaurada do armazenamento local
  // ou aberta por navegação interna. Os módulos continuam visíveis no painel inicial.
  useEffect(() => {
    if (!abaAtualSemPermissao) return;
    setAba("inicio");
    setSelecionada(null);
    toast.error("Seu setor não possui permissão para acessar este módulo.");
  }, [abaAtualSemPermissao]);

  const integracaoBllQ = useQuery({
    queryKey: ["configuracao-sistema", "integracao_bll"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("configuracoes_sistema")
        .select("valor")
        .eq("chave", "integracao_bll")
        .maybeSingle();
      if (error) throw error;
      const valor = data?.valor as { ativa?: unknown } | null;
      return typeof valor?.ativa === "boolean" ? valor.ativa : true;
    },
    staleTime: 30_000,
  });
  const limiteAnexosQ = useQuery({
    queryKey: QUERY_KEY_LIMITE_ANEXOS,
    queryFn: obterLimiteAnexosMB,
    enabled: aba === "atas",
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const limiteAnexosMB = limiteAnexosQ.data ?? LIMITE_ANEXOS_PADRAO_MB;

  // Mantém a interface atual caso a migração ainda não tenha sido aplicada.
  const integracaoBllAtiva = integracaoBllQ.data ?? true;

  const atasQ = useQuery({
    queryKey: ["atas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("atas").select("*").order("data_vencimento");
      if (error) throw error;
      return data;
    },
  });

  // A consulta automatizada da listagem pública da BLL foi desativada:
  // o portal está retornando CAPTCHA/anti-bot às requisições do servidor.
  // O status deve ser confirmado manualmente até a BLL fornecer acesso oficial
  // por Web Service/API para o órgão.
  const editaisParaConsultaBll = useMemo(
    () =>
      (atasQ.data ?? [])
        .filter(
          (ata) =>
            ata.situacao_cadastro === "Em andamento" &&
            ata.fase_processo === "Publicado" &&
            !!ata.numero_edital_bll?.trim(),
        )
        .map((ata) => ({ ataId: ata.id, numeroEdital: ata.numero_edital_bll!.trim() })),
    [atasQ.data],
  );
  const classesQ = useQuery({
    queryKey: ["classificacoes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("classificacoes").select("*").order("nome");
      if (error) throw error;
      return data;
    },
  });
  const totaisQ = useQuery({
    queryKey: ["totais"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ata_itens").select("ata_id, preco_total, fornecedor");
      if (error) throw error;
      const m: Record<string, number> = {};
      const f: Record<string, string[]> = {};
      data.forEach((i) => {
        m[i.ata_id] = (m[i.ata_id] ?? 0) + Number(i.preco_total ?? 0);
        if (i.fornecedor && !(f[i.ata_id] ??= []).includes(i.fornecedor)) f[i.ata_id]!.push(i.fornecedor);
      });
      return { m, f };
    },
  });

  const atas = atasQ.data ?? [];
  const classes = classesQ.data ?? [];
  const nomeClasse = (id: string | null) => classes.find((c) => c.id === id)?.nome;

  const filtradas = useMemo(
    () =>
      atas.filter(
        (a) =>
          (filtroClasse === "todas" || (filtroClasse === "sem" ? !a.classificacao_id : a.classificacao_id === filtroClasse)) &&
          (filtroSituacao === "todas" || a.situacao_cadastro === filtroSituacao) &&
          `${a.numero ?? ""} ${a.numero_edital_bll ?? ""} ${a.objeto} ${fornecedoresDe(a, totaisQ.data?.f?.[a.id])} ${a.processo ?? ""}`.toLowerCase().includes(busca.toLowerCase()),
      ),
    [atas, filtroClasse, filtroSituacao, busca, totaisQ.data],
  );
  const alertas = atas.filter((a) =>
    (filtroSituacao === "todas" || a.situacao_cadastro === filtroSituacao) &&
    a.situacao_cadastro === "Vigentes" &&
    statusAta(a.data_vencimento, a.dias_alerta) !== "vigente",
  );

  // O formulário muda conforme o módulo selecionado no menu superior.
  // Atas em andamento ainda não possuem número de Ata, processo licitatório ou alerta de vencimento.
  const ataVigente = !!editando && editando.situacao_cadastro === "Vigentes";
  const ataEmAndamento = !!editando && editando.situacao_cadastro !== "Vigentes";
  const ataSel = atas.find((a) => a.id === selecionada);

  async function importarPdfDaAta(arquivo?: File) {
    if (!arquivo) return;
    if (arquivo.type !== "application/pdf" && !arquivo.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Selecione um arquivo PDF da Ata de Registro de Preços.");
      return;
    }
    if (limiteAnexosQ.isLoading) {
      toast.info("Aguarde o carregamento do limite de anexos configurado.");
      return;
    }
    const erroTamanho = validarTamanhoAnexo(arquivo, limiteAnexosMB);
    if (erroTamanho) {
      toast.error(erroTamanho);
      return;
    }

    setLendoPdfAta(true);
    setArquivoPdfAta(arquivo);
    setItensPdfAta([]);
    try {
      const bytes = await new Promise<Uint8Array>((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => {
          if (!(leitor.result instanceof ArrayBuffer)) {
            reject(new Error("O navegador não retornou os dados binários do PDF."));
            return;
          }
          resolve(new Uint8Array(leitor.result));
        };
        leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
        leitor.onabort = () => reject(new Error("A leitura do PDF foi cancelada."));
        leitor.readAsArrayBuffer(arquivo);
      });
      if (bytes.length === 0 || bytes.length !== arquivo.size) {
        throw new Error("A leitura do PDF ficou incompleta. Salve uma cópia do arquivo no computador e tente novamente.");
      }

      let binario = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const resposta = await extrairDadosAta({ data: { base64: btoa(binario) } });
      if (resposta.erro) {
        toast.warning(resposta.erro + " O arquivo será mantido para anexação após o cadastro; preencha os campos manualmente.");
        return;
      }

      const dados = resposta.dados;
      setItensPdfAta(resposta.itens ?? []);
      setEditando((atual) => atual ? ({
        ...atual,
        ...(dados.numero ? { numero: dados.numero } : {}),
        ...(dados.processo ? { processo: dados.processo } : {}),
        ...(dados.objeto ? { objeto: dados.objeto } : {}),
        ...(dados.data_homologacao ? { data_homologacao: dados.data_homologacao } : {}),
        ...(dados.data_vencimento ? { data_vencimento: dados.data_vencimento } : {}),
        ...(dados.pregao ? { pregao: dados.pregao } : {}),
      }) : atual);

      const nomes: Record<string, string> = {
        numero: "número da ata",
        processo: "número do processo",
        objeto: "objeto",
        data_homologacao: "data de homologação (Data Início)",
        data_vencimento: "data de vencimento (Data Fim)",
        pregao: "pregão eletrônico (Sequência)",
      };
      const encontrados = resposta.camposEncontrados.map((campo) => nomes[campo] ?? campo);
      const faltantes = Object.keys(nomes).filter((campo) => !resposta.camposEncontrados.includes(campo)).map((campo) => nomes[campo]);
      toast.success(
        "PDF lido. Campos preenchidos: " + (encontrados.length ? encontrados.join(", ") : "nenhum campo cadastral") +
        ". Itens identificados: " + (resposta.itensEncontrados ?? 0) + ".",
      );
      if (faltantes.length) {
        toast.warning("Não localizei no PDF: " + faltantes.join(", ") + ". Confira e preencha manualmente.");
      }
      if (resposta.avisoItens) {
        toast.warning(resposta.avisoItens);
      }
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : "Erro inesperado ao ler o PDF.";
      toast.error(mensagem);
    } finally {
      setLendoPdfAta(false);
      if (inputPdfAta.current) inputPdfAta.current.value = "";
    }
  }

  function fecharFormularioAta() {
    setEditando(null);
    setArquivoPdfAta(null);
    setItensPdfAta([]);
    setLendoPdfAta(false);
    if (inputPdfAta.current) inputPdfAta.current.value = "";
  }

  async function salvarAta() {
    if (!editando?.memorando_1doc?.trim() || !editando?.processo_1doc?.trim()) {
      toast.error("Informe o número do Memorando e do Processo Administrativo no 1Doc.");
      return;
    }
    if (!editando.id && !editando.classificacao_id) {
      toast.error("Selecione uma classificação para a nova ata.");
      return;
    }
    if (arquivoPdfAta && itensPdfAta.length === 0) {
      toast.error("O PDF foi anexado, mas nenhum item foi reconhecido. Não é possível concluir uma importação como completa. Envie o PDF com a tabela de itens legível ou faça a inclusão dos itens manualmente.");
      return;
    }
    const itemInvalido = itensPdfAta.find((item) =>
      !item.descricao.trim() ||
      !item.unidade.trim() ||
      !Number.isFinite(item.quantidade) ||
      item.quantidade <= 0 ||
      !Number.isFinite(item.preco_unitario) ||
      item.preco_unitario < 0
    );
    if (itemInvalido) {
      toast.error("Há itens com descrição, unidade, quantidade ou preço inválido. Corrija o documento ou importe os itens manualmente antes de salvar.");
      return;
    }
    if ((!ataEmAndamento && !editando?.numero?.trim()) || !editando?.objeto?.trim() || !editando.data_vencimento) {
      toast.error(ataEmAndamento
        ? "Preencha o objeto e a data de vencimento."
        : "Preencha o número da Ata, o objeto e a data de vencimento.");
      return;
    }
    if (integracaoBllAtiva && ataEmAndamento && editando.fase_processo === "Publicado" && !editando.numero_edital_bll?.trim()) {
      toast.error("Informe o número do edital publicado na BLL.");
      return;
    }
    const payload = {
      numero: editando.numero?.trim() || null,
      processo: editando.processo || null,
      numero_edital_bll: editando.numero_edital_bll?.trim() || null,
      objeto: editando.objeto,
      data_homologacao: editando.data_homologacao || null,
      data_vencimento: editando.data_vencimento,
      dias_alerta: Number(editando.dias_alerta ?? 90),
      observacoes: editando.observacoes || null,
      pregao: editando.pregao || null,
      memorando_1doc: editando.memorando_1doc || null,
      processo_1doc: editando.processo_1doc || null,
      fase_processo: editando.fase_processo || null,
      classificacao_id: editando.classificacao_id || null,
      situacao_cadastro: editando.situacao_cadastro ?? "Em andamento",
    };
    let ataIdSalva = editando.id;
    if (editando.id) {
      const { error } = await supabase.from("atas").update(payload).eq("id", editando.id);
      if (error) { toast.error(error.message); return; }
    } else {
      const { data, error } = await supabase.from("atas").insert(payload).select("id").single();
      if (error || !data) { toast.error(error?.message ?? "Não foi possível salvar a ata."); return; }
      ataIdSalva = data.id;
      setEditando({ ...editando, id: data.id });
    }

    if (itensPdfAta.length > 0 && ataIdSalva) {
      const { error: erroItens } = await supabase.from("ata_itens").insert(
        itensPdfAta.map((item) => ({
          ata_id: ataIdSalva!,
          codigo_item: item.codigo_item || null,
          codigo_produto: item.codigo_produto || null,
          descricao: item.descricao.trim(),
          fornecedor: item.fornecedor.trim() || null,
          unidade: item.unidade.trim(),
          quantidade: item.quantidade,
          preco_unitario: item.preco_unitario,
        })),
      );
      if (erroItens) {
        toast.error("A ata foi salva, mas os " + itensPdfAta.length + " itens não foram gravados: " + erroItens.message + ". O cadastro ficou aberto para você tentar novamente; não crie outra ata.");
        return;
      }
    }

    if (arquivoPdfAta && ataIdSalva) {
      const seguro = arquivoPdfAta.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
      const caminho = "ata/" + ataIdSalva + "/" + Date.now() + "_" + seguro;
      const preparado = await otimizarPdfAnexo(arquivoPdfAta);
      const erroTamanhoFinal = validarTamanhoAnexo({ name: arquivoPdfAta.name, size: preparado.arquivo.size }, limiteAnexosMB);
      if (erroTamanhoFinal) throw new Error(erroTamanhoFinal);
      const upload = await supabase.storage.from("anexos").upload(caminho, preparado.arquivo, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (upload.error) {
        toast.warning("Ata salva, mas não foi possível anexar o PDF: " + upload.error.message);
      } else {
        const { error: erroAnexo } = await supabase.from("anexos").insert({
          ref_tipo: "ata",
          ref_id: ataIdSalva,
          tipo_doc: "Ata de Registro de Preços",
          nome: arquivoPdfAta.name,
          caminho,
        });
        if (erroAnexo) {
          await supabase.storage.from("anexos").remove([caminho]);
          toast.warning("Ata salva, mas houve falha ao registrar o PDF como anexo: " + erroAnexo.message);
        }
      }
    }

    toast.success("Ata salva.");
    setEditando(null);
    setArquivoPdfAta(null);
    setItensPdfAta([]);
    if (inputPdfAta.current) inputPdfAta.current.value = "";
    qc.invalidateQueries({ queryKey: ["atas"] });
  }

  async function solicitarExclusaoAta(id: string) {
    setConsultandoPedidosAta(true);
    const ata = atas.find((registro) => registro.id === id);
    if (!ata) {
      setConsultandoPedidosAta(false);
      toast.error("Não foi possível localizar a ata selecionada.");
      return;
    }
    const { count, error } = await supabase
      .from("pedidos")
      .select("id", { count: "exact", head: true })
      .eq("ata_id", id);
    setConsultandoPedidosAta(false);
    if (error) {
      toast.error("Não foi possível verificar os pedidos vinculados: " + error.message);
      return;
    }
    setAtaParaExcluir(ata);
    setPedidosVinculados(count ?? 0);
    setSenhaExclusaoAta("");
  }

  async function confirmarExclusaoAta() {
    if (!ataParaExcluir || excluindoAta) return;
    if (!senhaExclusaoAta) {
      toast.error("Informe sua senha para confirmar a exclusão.");
      return;
    }
    setExcluindoAta(true);
    const { data: usuarioAtual, error: erroUsuario } = await supabase.auth.getUser();
    if (erroUsuario || !usuarioAtual.user?.email) {
      setExcluindoAta(false);
      toast.error("Não foi possível validar sua sessão. Entre novamente no sistema.");
      return;
    }
    const { error: erroSenha } = await supabase.auth.signInWithPassword({
      email: usuarioAtual.user.email,
      password: senhaExclusaoAta,
    });
    if (erroSenha) {
      setExcluindoAta(false);
      toast.error("Senha incorreta. A ata não foi excluída.");
      return;
    }

    // A exclusão dos pedidos vinculados é feita pelo vínculo ON DELETE CASCADE no banco.
    // Assim, a ata e seus pedidos são removidos juntos, sem exclusões parciais.
    const { error } = await supabase.from("atas").delete().eq("id", ataParaExcluir.id);
    setExcluindoAta(false);
    if (error) {
      toast.error(
        error.message.includes("foreign key") || error.message.includes("violates")
          ? "Não foi possível excluir: a relação de pedidos vinculados ainda não está configurada para exclusão em cascata no banco de dados."
          : "Não foi possível excluir a ata: " + error.message,
      );
      return;
    }

    setSelecionada(null);
    setAtaParaExcluir(null);
    setSenhaExclusaoAta("");
    setPedidosVinculados(0);
    toast.success(
      pedidosVinculados > 0
        ? `Ata e ${pedidosVinculados} pedido(s) vinculado(s) excluídos.`
        : "Ata excluída com sucesso.",
    );
    void qc.invalidateQueries({ queryKey: ["atas"] });
    void qc.invalidateQueries({ queryKey: ["pedidos"] });
    void qc.invalidateQueries({ queryKey: ["totais"] });
  }

  return (
    <div className="min-h-screen bg-background app-shell">
      <header className="app-header sticky top-0 z-30">
        <div className="app-header-inner mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3 sm:px-6 sm:py-4">
          <button
            type="button"
            className="app-brand flex min-w-0 items-center gap-3 text-left"
            onClick={() => { setAba("inicio"); setSelecionada(null); }}
            aria-label="Voltar ao painel inicial"
            title="Painel inicial"
          >
            <div className="app-crest"><img src={brasaoMunicipio} alt="Brasão do município" className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10" /></div>
            <div className="leading-tight"><span className="block font-semibold tracking-tight text-base sm:text-lg">Gestão em Saúde</span><span className="block text-[10px] uppercase tracking-[0.17em] opacity-70">Prefeitura de Cajati</span></div>
          </button>
          {aba === "inicio" || aba === "pca" || aba === "adiantamentos" || aba === "oficios" || aba === "escala_motoristas" ? <div className="flex-1" /> : (
          <nav className="app-nav flex gap-1" aria-label="Navegação dos módulos">
            {(aba === "atas" || aba === "pedidos") && (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant={aba === "atas" ? "secondary" : "ghost"} className={aba === "atas" ? "app-nav-active" : "app-nav-item"}>
                      Atas de Registro <span className="ml-1 text-xs opacity-70">⌄</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-52">
                    <DropdownMenuLabel>Exibir Atas de Registro</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => { if (!acessarModulo("atas", "Atas de Registro de Preços")) return; setSelecionada(null); setFiltroSituacao("Vigentes"); setBusca(""); }}>
                      {filtroSituacao === "Vigentes" ? "✓ " : ""}Vigentes
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => { if (!acessarModulo("atas", "Atas de Registro de Preços")) return; setSelecionada(null); setFiltroSituacao("Em andamento"); setBusca(""); }}>
                      {filtroSituacao === "Em andamento" ? "✓ " : ""}Em andamento
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button size="sm" variant={aba === "pedidos" ? "secondary" : "ghost"} className={aba === "pedidos" ? "app-nav-active" : "app-nav-item"} onClick={() => { acessarModulo("pedidos", "Pedidos"); setSelecionada(null); }}>
                  Pedidos
                </Button>
              </>
            )}
            {aba === "contratos" && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="secondary" className="app-nav-active">
                    Contratos <span className="ml-1 text-xs opacity-70">⌄</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuLabel>Exibir Contratos</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => { acessarModulo("contratos", "Contratos"); setSelecionada(null); setFiltroSituacaoContratos("Vigentes"); setBusca(""); }}>
                    {filtroSituacaoContratos === "Vigentes" ? "✓ " : ""}Vigentes
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { acessarModulo("contratos", "Contratos"); setSelecionada(null); setFiltroSituacaoContratos("Em andamento"); setBusca(""); }}>
                    {filtroSituacaoContratos === "Em andamento" ? "✓ " : ""}Em andamento
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </nav>
          )}
          <div className="app-header-actions flex items-center gap-2 text-sm">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-10 gap-2 rounded-full border border-white/15 px-2.5 text-white hover:bg-white/10" aria-label="Abrir menu do usuário">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15"><CircleUserRound className="h-5 w-5" /></span>
                  <span className="hidden max-w-[150px] truncate sm:inline">{nome?.trim().split(/\s+/)[0] || "Minha conta"}</span>
                  <span className="text-xs opacity-70">⌄</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="max-w-[220px] truncate">{nome || "Conta do usuário"}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <ConfigTv menuTrigger />
                <DropdownMenuItem onSelect={() => setChangelogAberto(true)}><History className="h-4 w-4" /> Novidades da versão · v{VERSAO_SISTEMA}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setFeedbackAberto(true)}><MessageSquareText className="h-4 w-4" /> Enviar feedback</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setRelatoriosAberto(true)}><ChartNoAxesCombined className="h-4 w-4" /> Relatórios</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => {
                  setSenhaAtual("");
                  setNovaSenha("");
                  setConfirmarNovaSenha("");
                  setTrocarSenhaAberto(true);
                }}>
                  <KeyRound className="h-4 w-4" /> Trocar senha
                </DropdownMenuItem>
                {adminQ.data && <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setNovoUsuario(true)}><UserPlus className="h-4 w-4" /> Novo usuário</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { setAba("administracao"); setSelecionada(null); }}><CircleUserRound className="h-4 w-4" /> Painel do administrador</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setAba("feedbacks")}><ClipboardList className="h-4 w-4" /> Relatório de feedbacks</DropdownMenuItem>
                </>}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => supabase.auth.signOut()} className="text-destructive focus:text-destructive"><LogOut className="h-4 w-4" /> Sair do sistema</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <TemaToggle />
          </div>
        </div>
      </header>

      <main className="app-main mx-auto w-full max-w-none py-6 sm:py-9">
        {abaAtualSemPermissao ? (
          <section className="mx-auto flex min-h-[55vh] max-w-2xl flex-col items-center justify-center text-center">
            <div className="w-full rounded-3xl border border-destructive/20 bg-card p-8 shadow-sm sm:p-12">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-destructive/10 text-destructive">
                <LockKeyhole className="h-8 w-8" />
              </div>
              <h2 className="mt-5 text-2xl font-semibold">Acesso restrito ao setor</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                A lotação atual não possui permissão para acessar este módulo. Os módulos disponíveis são configurados pelo administrador em Gestão do sistema.
              </p>
              <Button className="mt-6" onClick={() => setAba("inicio")}>Voltar ao painel inicial</Button>
            </div>
          </section>
        ) : aba === "inicio" ? (
          <section className="space-y-8">
            <div className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#062b36] via-[#07535a] to-[#0e766e] px-6 py-9 text-white shadow-xl sm:px-10 sm:py-12">
              <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-white/10 bg-white/[0.035]" />
              <div className="pointer-events-none absolute -bottom-32 right-36 h-64 w-64 rounded-full border border-white/10" />
              <div className="relative max-w-3xl">
                <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-teal-100/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-200" />
                  Prefeitura Municipal de Cajati
                </div>
                <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
                  {nomeIndicaFeminino(nome) ? "Bem-vinda" : "Bem-vindo"}{nome?.trim() ? ", " + nome.trim().split(/\s+/)[0] : ""}.
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-teal-50/85 sm:text-base">
                  Gestão integrada de contratações, atas de registro de preços e contratos da Secretaria Municipal de Saúde.
                </p>
                <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-xs text-teal-50/90">
                  <Home className="h-3.5 w-3.5" /> Painel de módulos
                </div>
              </div>
              <FileCheck2 className="pointer-events-none absolute -bottom-9 -right-2 hidden h-64 w-64 rotate-[-12deg] text-white/[0.06] sm:block" strokeWidth={1} />
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="app-eyebrow">ÁREAS DO SISTEMA</div>
                <h2 className="app-page-title">Selecione um módulo</h2>
                <p className="text-sm text-muted-foreground">
                  Os módulos ainda estão em desenvolvimento, todo{" "}
                  <button
                    type="button"
                    onClick={() => setFeedbackAberto(true)}
                    className="font-medium text-primary underline decoration-primary/50 underline-offset-2 transition-colors hover:text-primary/80"
                  >
                    feedback
                  </button>{" "}
                  é bem-vindo.
                </p>
              </div>
              <span className="text-xs text-muted-foreground">Acesso conforme o setor de lotação</span>
            </div>

            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
              <button
                type="button"
                onClick={() => acessarModulo("pca", "Plano de Contratações Anual")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-indigo-200/15 bg-gradient-to-br from-[#232c50] via-[#343e6d] to-[#535a91] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
                aria-label="Abrir painel do Plano de Contratações Anual"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.04] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-16 right-16 h-40 w-40 rounded-full border border-white/10" />
                <ClipboardList className="pointer-events-none absolute -bottom-5 -right-2 h-36 w-36 text-white/[0.07]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <ClipboardList className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-amber-200/30 bg-amber-300/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-100">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("pca") ? "Em construção" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-indigo-100/70">PCA</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Plano de Contratações Anual</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-indigo-50/75">Planejamento e organização das futuras contratações do Departamento.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("pca") ? "Conhecer painel" : "Sem permissão de acesso"} <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => { if (!acessarModulo("atas", "Atas de Registro de Preços")) return; setSelecionada(null); setFiltroSituacao("todas"); setBusca(""); }}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-teal-200/20 bg-gradient-to-br from-[#063b46] via-[#075c63] to-[#0b897e] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2"
                aria-label="Abrir painel de Atas de Registro de Preços e pedidos"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-20 right-20 h-44 w-44 rounded-full border border-white/10" />
                <FileText className="pointer-events-none absolute -bottom-6 -right-1 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <FileText className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-emerald-100/25 bg-emerald-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("atas") ? "Módulo disponível" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-100/70">ARP</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Ata de Registro de Preços</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-teal-50/80">Gerencie atas, fornecedores, itens, saldos, documentos e pedidos de fornecimento.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("atas") ? "Acessar módulo" : "Sem permissão de acesso"} <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => { acessarModulo("contratos", "Contratos"); setSelecionada(null); setBusca(""); }}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-sky-200/20 bg-gradient-to-br from-[#153653] via-[#1e5579] to-[#287fa0] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
                aria-label="Abrir painel de contratos"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-16 right-14 h-40 w-40 rounded-full border border-white/10" />
                <FileCheck2 className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <FileCheck2 className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-sky-100/25 bg-sky-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-sky-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("contratos") ? "Módulo disponível" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-100/70">GESTÃO CONTRATUAL</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Contratos</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-sky-50/80">Acompanhe contratos, contratados, prazos de vigência, valores e documentos.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("contratos") ? "Acessar módulo" : "Sem permissão de acesso"} <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => acessarModulo("adiantamentos", "Adiantamentos")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-amber-200/20 bg-gradient-to-br from-[#514022] via-[#80602d] to-[#ae8744] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
                aria-label="Abrir painel de Adiantamentos"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-16 right-14 h-40 w-40 rounded-full border border-white/10" />
                <Wallet className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <Wallet className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-emerald-100/25 bg-emerald-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("adiantamentos") ? "Módulo disponível" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-100/70">ADIANTAMENTOS</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Adiantamentos</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-rose-50/85">Painel para gestão e acompanhamento de adiantamentos.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("adiantamentos") ? "Acessar módulo" : "Sem permissão de acesso"} <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => acessarModulo("oficios", "Ofícios")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-violet-200/20 bg-gradient-to-br from-[#30294e] via-[#514178] to-[#7565a6] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
                aria-label="Abrir módulo Ofícios, em manutenção"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-16 right-14 h-40 w-40 rounded-full border border-white/10" />
                <Mail className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <Mail className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-rose-100/25 bg-rose-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-rose-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("oficios") ? "Em manutenção" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-100/70">GESTÃO DE DOCUMENTOS</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Ofícios</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-violet-50/80">Acompanhamento de ofícios externos, Tribunal de Justiça, Ministério Público, Câmara.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("oficios") ? "Em manutenção" : "Sem permissão de acesso"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled
                aria-disabled="true"
                aria-label="Emendas Parlamentares — em manutenção"
                title="Módulo em manutenção"
                className="group relative isolate min-h-[265px] cursor-not-allowed overflow-hidden rounded-2xl border border-rose-200/20 bg-gradient-to-br from-[#4b292e] via-[#793b43] to-[#a65355] p-6 text-left text-white opacity-90 shadow-lg"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05]" />
                <div className="pointer-events-none absolute -bottom-16 right-14 h-40 w-40 rounded-full border border-white/10" />
                <Landmark className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <Landmark className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-amber-100/25 bg-amber-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-50">
                      EM MANUTENÇÃO
                    </span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-100/75">EMENDAS</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Emendas Parlamentares</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-amber-50/80">
                      Módulo temporariamente indisponível durante a manutenção.
                    </p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/75">
                    <Construction className="h-4 w-4" /> EM MANUTENÇÃO
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => acessarModulo("escala_motoristas", "Escala dos Motoristas")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-cyan-200/20 bg-gradient-to-br from-[#123c4a] via-[#176477] to-[#258b91] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2"
                aria-label="Abrir módulo Escala dos Motoristas"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <div className="pointer-events-none absolute -bottom-16 right-14 h-40 w-40 rounded-full border border-white/10" />
                <CalendarDays className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner">
                      <CalendarDays className="h-6 w-6" />
                    </span>
                    <span className="rounded-full border border-emerald-100/25 bg-emerald-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-50">
                      {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("escala_motoristas") ? "Módulo disponível" : "Acesso restrito"}
                    </span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-100/70">TRANSPORTE SANITÁRIO</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Escala dos Motoristas</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-cyan-50/80">
                      Planejamento mensal da programação semanal, turnos, férias, veículos e unidades atendidas.
                    </p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("escala_motoristas") ? "Gerar escala" : "Sem permissão de acesso"}
                    <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => acessarModulo("gestao_ferias", "Gestão de Férias")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-emerald-200/20 bg-gradient-to-br from-[#174c3d] via-[#23745b] to-[#3b9872] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2"
                aria-label="Abrir módulo Gestão de Férias"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <CalendarRange className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner"><CalendarRange className="h-6 w-6" /></span>
                    <span className="rounded-full border border-emerald-100/25 bg-emerald-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("gestao_ferias") ? "Módulo disponível" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-100/70">GESTÃO DE PESSOAS</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Gestão de Férias</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-emerald-50/80">Controle de servidores, períodos aquisitivos, programação e histórico de férias.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("gestao_ferias") ? "Acessar módulo" : "Sem permissão de acesso"}
                    <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => acessarModulo("rh_intercorrencias", "Registro de Intercorrência (RH)")}
                className="group relative isolate min-h-[265px] overflow-hidden rounded-2xl border border-fuchsia-200/20 bg-gradient-to-br from-[#57234e] via-[#87336f] to-[#b34b91] p-6 text-left text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400 focus-visible:ring-offset-2"
                aria-label="Abrir módulo Registro de Intercorrência (RH)"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/10 bg-white/[0.05] transition-transform duration-500 group-hover:scale-110" />
                <ClipboardList className="pointer-events-none absolute -bottom-6 -right-2 h-40 w-40 text-white/[0.075]" strokeWidth={1} />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl border border-white/15 bg-white/10 shadow-inner"><ClipboardList className="h-6 w-6" /></span>
                    <span className="rounded-full border border-fuchsia-100/25 bg-fuchsia-200/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-fuchsia-50">{!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("rh_intercorrencias") ? "Acesso RH" : "Acesso restrito"}</span>
                  </div>
                  <div className="mt-8">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-fuchsia-100/70">RECURSOS HUMANOS</div>
                    <h3 className="mt-1 text-2xl font-semibold tracking-tight">Registro de Intercorrência</h3>
                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-fuchsia-50/80">Registro objetivo de ocorrências funcionais, providências, acompanhamento e histórico de alterações.</p>
                  </div>
                  <div className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold text-white/90">
                    {!permissoesCarregadas ? "Verificando acesso" : moduloPermitido("rh_intercorrencias") ? "Acessar módulo" : "Sem permissão de acesso"}
                    <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:-translate-y-1" />
                  </div>
                </div>
              </button>
            </div>

            <div className="rounded-xl border bg-card px-4 py-3 text-xs text-muted-foreground">
              <div className="text-left">
                <span className="font-semibold text-foreground">Gestão em Saúde · Prefeitura de Cajati</span> — os dados exibidos em cada módulo respeitam as permissões do setor do usuário.
              </div>
              <em className="mt-2 block w-full text-center">Desenvolvido por Pablo R. Cugler de Lima.</em>
            </div>
          </section>
        ) : aba === "oficios" ? (
          <section className="mx-auto flex min-h-[55vh] max-w-3xl flex-col items-center justify-center text-center">
            <Button variant="ghost" className="mb-8 self-start" onClick={() => setAba("inicio")}>
              <ArrowLeft className="h-4 w-4" /> Voltar ao painel inicial
            </Button>
            <div className="w-full rounded-3xl border bg-gradient-to-br from-card via-card to-violet-50/50 p-8 shadow-sm dark:to-violet-950/20 sm:p-12">
              <div className="mx-auto grid h-20 w-20 place-items-center rounded-2xl bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200">
                <Mail className="h-10 w-10" />
              </div>
              <div className="mt-6 text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">GESTÃO DE DOCUMENTOS</div>
              <span className="mt-3 inline-flex rounded-full border border-warning/40 bg-warning/10 px-3 py-1 text-xs font-semibold text-warning-foreground">Em manutenção</span>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight">Ofícios</h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Acompanhamento de ofícios externos, Tribunal de Justiça, Ministério Público, Câmara.
              </p>
              <Button className="mt-7" onClick={() => setAba("inicio")}>Voltar ao painel inicial</Button>
            </div>
          </section>
        ) : aba === "adiantamentos" ? (
          <Adiantamentos onVoltar={() => setAba("inicio")} />
        ) : aba === "escala_motoristas" ? (
          <EscalaMotoristas onVoltar={() => setAba("inicio")} />
        ) : aba === "gestao_ferias" ? (
          <GestaoFerias userId={userId} onVoltar={() => setAba("inicio")} />
        ) : aba === "rh_intercorrencias" ? (
          <RegistroIntercorrenciaRH userId={userId} onVoltar={() => setAba("inicio")} />
        ) : aba === "pca" ? (
          <section className="mx-auto flex min-h-[55vh] max-w-3xl flex-col items-center justify-center text-center">
            <Button variant="ghost" className="mb-8 self-start" onClick={() => setAba("inicio")}>
              <ArrowLeft className="h-4 w-4" /> Voltar ao painel inicial
            </Button>
            <div className="w-full rounded-3xl border bg-gradient-to-br from-card via-card to-indigo-50/40 p-8 shadow-sm dark:to-indigo-950/20 sm:p-12">
              <div className="mx-auto grid h-20 w-20 place-items-center rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">
                <Construction className="h-10 w-10" />
              </div>
              <div className="mt-6 text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">PCA · Plano de Contratações Anual</div>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight">Painel em construção</h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Este painel ainda está em construção. Em breve teremos novidades.
              </p>
              <Button className="mt-7" onClick={() => setAba("inicio")}>Voltar ao painel inicial</Button>
            </div>
          </section>
        ) : aba === "administracao" ? (
          <Administracao />
        ) : aba === "pedidos" ? (
          <Pedidos atas={atas} userId={userId} isAdmin={!!adminQ.data} onCriarPedido={() => setPedidoAberto(true)} />
        ) : aba === "feedbacks" ? (
          <div className="space-y-4">
            <Button variant="outline" onClick={() => setAba("inicio")}>
              <ArrowLeft className="h-4 w-4" /> Voltar ao painel inicial
            </Button>
            <RelatorioFeedbacks />
          </div>
        ) : aba === "contratos" ? (
          <Contratos classes={classes} onGerirClasses={() => setGerirClasses(true)} filtroSituacao={filtroSituacaoContratos} />
        ) : ataSel ? (
          <DetalheAta
            ata={ataSel}
            classe={nomeClasse(ataSel.classificacao_id)}
            onVoltar={() => setSelecionada(null)}
            onEditar={() => setEditando(ataSel)}
            onExcluir={() => { void solicitarExclusaoAta(ataSel.id); }}
          />
        ) : (
          <>
            {alertas.length > 0 && (
              <section className="mb-8 rounded-xl border border-warning bg-warning/15 p-5">
                <div className="mb-3 flex items-center gap-2 font-medium text-warning-foreground">
                  <AlertTriangle className="h-5 w-5" />
                  {alertas.length} ata(s) exigem abertura de novo processo licitatório
                </div>
                <ul className="space-y-1.5 text-sm">
                  {alertas.map((a) => (
                    <li key={a.id}>
                      <button className="text-left hover:underline" onClick={() => setSelecionada(a.id)}>
                        <strong>Ata {a.numero}</strong> — {a.objeto} · vence em {dataBR(a.data_vencimento)} ({textoDias(diasParaVencer(a.data_vencimento))})
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="app-eyebrow">CONTROLE DE REGISTROS</div>
                <h2 className="app-page-title">Atas de Registro de Preços</h2>
                <p className="text-sm text-muted-foreground">{filtradas.length} ata(s) exibida(s) nesta situação · {atas.length} cadastrada(s) no sistema</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {filtroSituacao === "Vigentes" && (
                  <Button variant="outline" onClick={() => setPedidoAberto(true)} disabled={atas.every((ata) => ata.situacao_cadastro !== "Vigentes")}>
                    <FileText className="h-4 w-4" /> Criar Pedido
                  </Button>
                )}
                <Button variant="outline" onClick={() => setGerirClasses(true)}>
                  <Tags className="h-4 w-4" /> Classificações
                </Button>
                <Button onClick={() => { setArquivoPdfAta(null); if (inputPdfAta.current) inputPdfAta.current.value = ""; setEditando({ dias_alerta: 90, situacao_cadastro: filtroSituacao === "todas" ? "Em andamento" : filtroSituacao }); }}>
                  <Plus className="h-4 w-4" /> Nova ata
                </Button>
              </div>
            </div>

            <div className="app-toolbar mb-4 flex flex-wrap gap-2">
              <Input placeholder="Buscar por número, objeto, fornecedor..." className="w-full sm:max-w-xs" value={busca} onChange={(e) => setBusca(e.target.value)} />
              {integracaoBllAtiva && filtroSituacao !== "Vigentes" && editaisParaConsultaBll.length > 0 && (
                <span className="inline-flex items-center rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-foreground">
                  Consulta automática da BLL temporariamente indisponível
                </span>
              )}
              <select
                className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                value={filtroClasse}
                onChange={(e) => setFiltroClasse(e.target.value)}
              >
                <option value="todas">Todas as classificações</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
                <option value="sem">Sem classificação</option>
              </select>
            </div>

            <div className="app-table-wrap app-responsive-table overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Nº Ata</th>
                    <th className="px-4 py-3 font-medium">Objeto</th>
                    <th className="px-4 py-3 font-medium">Classificação</th>
                    <th className="px-4 py-3 font-medium">Vencimento</th>
                    <th className="px-4 py-3 font-medium">Cadastro</th>
                    <th className="px-4 py-3 text-right font-medium">Valor total</th>
                    <th className="px-4 py-3 font-medium">Situação do vencimento</th>
                    <th className="px-4 py-3 font-medium">Fase do processo</th>
                    {integracaoBllAtiva && filtroSituacao !== "Vigentes" && <th className="px-4 py-3 font-medium">Status BLL</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((a) => (
                    <tr key={a.id} className="cursor-pointer border-t hover:bg-accent/50" onClick={() => setSelecionada(a.id)}>
                      <td data-label="Nº Ata" className="px-4 py-3 font-medium">{a.numero ?? "Em andamento"}</td>
                      <td data-label="Objeto" className="px-4 py-3">{a.objeto}</td>
                      <td data-label="Classificação" className="px-4 py-3 text-muted-foreground">{nomeClasse(a.classificacao_id) ?? "—"}</td>
                      <td data-label="Vencimento" className="px-4 py-3">
                        {dataBR(a.data_vencimento)}
                        <div className="text-xs text-muted-foreground">{a.situacao_cadastro === "Vigentes" ? textoDias(diasParaVencer(a.data_vencimento)) : "Sem cálculo enquanto em andamento"}</div>
                      </td>
                      <td data-label="Cadastro" className="px-4 py-3">
                        <span className={a.situacao_cadastro === "Vigentes" ? "rounded-full bg-success/15 px-2.5 py-1 text-xs text-success" : "rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"}>
                          {a.situacao_cadastro}
                        </span>
                      </td>
                      <td data-label="Valor total" className="px-4 py-3 text-right tabular-nums">{brl(totaisQ.data?.m?.[a.id] ?? 0)}</td>
                      <td data-label="Situação do vencimento" className="px-4 py-3">{a.situacao_cadastro === "Vigentes" ? <StatusBadge ata={a} /> : "—"}</td>
                      <td data-label="Fase do processo" className="px-4 py-3">{a.fase_processo ?? "—"}{a.observacoes && <div className="max-w-56 truncate text-xs text-muted-foreground" title={a.observacoes}>{a.observacoes}</div>}</td>
                      {integracaoBllAtiva && filtroSituacao !== "Vigentes" && (
                        <td data-label="Status BLL" className="px-4 py-3">
                          {a.situacao_cadastro !== "Em andamento" || a.fase_processo !== "Publicado" ? "—" : !a.numero_edital_bll ? "Edital não informado" : (
                            <div className="min-w-40 whitespace-normal text-xs">
                              <span className="font-medium text-warning-foreground">Conferência manual necessária</span>
                              <div className="mt-1 text-muted-foreground">
                                Nº {a.numero_edital_bll}. A BLL bloqueou a consulta automática; nenhum status foi confirmado.
                              </div>
                            </div>
                          )}
                          {a.situacao_cadastro === "Em andamento" && a.fase_processo === "Publicado" && (
                            <a className="mt-1 inline-block text-[10px] text-primary underline" href={`https://bllcompras.com/Process/ProcessSearchPublic?param1=0`} target="_blank" rel="noreferrer">Abrir BLL para conferir</a>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {filtradas.length === 0 && (
                    <tr>
                      <td colSpan={integracaoBllAtiva && filtroSituacao !== "Vigentes" ? 9 : 8} className="px-4 py-12 text-center text-muted-foreground">
                        {atasQ.isLoading ? "Carregando..." : "Nenhuma ata encontrada. Clique em “Nova ata” para começar."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      <Dialog open={!!editando} onOpenChange={(o) => !o && fecharFormularioAta()}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editando?.id ? "Editar ata" : "Nova ata"}</DialogTitle>
          </DialogHeader>
          {editando && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!editando.id && ataVigente && (
                <Campo label="Importar dados da Ata (PDF)" full>
                  <input
                    ref={inputPdfAta}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    disabled={lendoPdfAta}
                    onChange={(e) => { void importarPdfDaAta(e.target.files?.[0]); }}
                  />
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
                    <Button type="button" variant="outline" disabled={lendoPdfAta} onClick={() => inputPdfAta.current?.click()}>
                      <FileUp className="h-4 w-4" /> {lendoPdfAta ? "Lendo PDF..." : "Selecionar PDF da ata"}
                    </Button>
                    {arquivoPdfAta && <span className="max-w-full truncate text-xs text-muted-foreground">{arquivoPdfAta.name}</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    O sistema preencherá número da ata, processo, objeto, Data da Licitação (homologação), Data Fim (vencimento) e Sequência (pregão eletrônico), além de tentar importar todos os itens da tabela. A classificação e os números do 1Doc serão informados pelo usuário.
                  </p>
                  {arquivoPdfAta && (
                    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
                      <div className="font-medium">
                        {itensPdfAta.length} item(ns) identificados no PDF
                      </div>
                      {itensPdfAta.length > 0 ? (
                        <>
                          <p className="text-xs text-muted-foreground">Confira a lista antes de salvar. Todos os itens abaixo serão vinculados à ata.</p>
                          <div className="max-h-56 overflow-auto rounded border bg-background">
                            <table className="w-full text-xs">
                              <thead className="sticky top-0 bg-muted text-left">
                                <tr>
                                  <th className="p-2">Item</th>
                                  <th className="p-2">Descrição</th>
                                  <th className="p-2">Unid.</th>
                                  <th className="p-2 text-right">Quantidade</th>
                                  <th className="p-2 text-right">Valor unitário</th>
                                  <th className="p-2">Fornecedor</th>
                                </tr>
                              </thead>
                              <tbody>
                                {itensPdfAta.map((item, indice) => (
                                  <tr key={item.codigo_item + "-" + indice} className="border-t">
                                    <td className="p-2">{item.codigo_item || "—"}</td>
                                    <td className="p-2 whitespace-normal">{item.descricao}</td>
                                    <td className="p-2">{item.unidade}</td>
                                    <td className="p-2 text-right">{item.quantidade.toLocaleString("pt-BR")}</td>
                                    <td className="p-2 text-right">{brl(item.preco_unitario)}</td>
                                    <td className="p-2">{item.fornecedor || "Não identificado"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="text-right text-xs font-semibold">Total dos itens: {brl(itensPdfAta.reduce((total, item) => total + item.quantidade * item.preco_unitario, 0))}</div>
                        </>
                      ) : (
                        <p className="text-xs text-warning-foreground">
                          Nenhum item foi reconhecido. O cadastro não poderá ser salvo como importação completa; envie o PDF que contém a tabela de itens ou importe os itens manualmente.
                        </p>
                      )}
                    </div>
                  )}
                </Campo>
              )}
              {!ataEmAndamento && <Campo label="Nº da ata *"><Input value={editando.numero ?? ""} onChange={(e) => setEditando({ ...editando, numero: e.target.value })} /></Campo>}
              {!ataEmAndamento && <Campo label="Nº do processo"><Input value={editando.processo ?? ""} onChange={(e) => setEditando({ ...editando, processo: e.target.value })} /></Campo>}
              <Campo label="Objeto *" full><Input value={editando.objeto ?? ""} onChange={(e) => setEditando({ ...editando, objeto: e.target.value })} /></Campo>
              <Campo label="Classificação *">
                <select
                  className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                  value={editando.classificacao_id ?? ""}
                  onChange={(e) => setEditando({ ...editando, classificacao_id: e.target.value || null })}
                >
                  <option value="">Selecione uma classificação...</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </Campo>
              <Campo label="Data de homologação"><Input type="date" value={editando.data_homologacao ?? ""} onChange={(e) => setEditando({ ...editando, data_homologacao: e.target.value })} /></Campo>
              <Campo label="Data de vencimento *"><Input type="date" value={editando.data_vencimento ?? ""} onChange={(e) => setEditando({ ...editando, data_vencimento: e.target.value })} /></Campo>
              {!ataEmAndamento && (
                <Campo label="Alertar com quantos dias de antecedência?" full>
                  <Input type="number" min={1} value={editando.dias_alerta ?? 90} onChange={(e) => setEditando({ ...editando, dias_alerta: Number(e.target.value) })} />
                </Campo>
              )}
              {!ataVigente && (
              <Campo label="Fase do novo processo" full>
                <select className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm" value={editando.fase_processo ?? ""} onChange={(e) => setEditando({ ...editando, fase_processo: e.target.value || null })}>
                  <option value="">—</option>
                  {FASES.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </Campo>
              )}
              {integracaoBllAtiva && ataEmAndamento && editando.fase_processo === "Publicado" && (
                <Campo label="Nº do edital na BLL *" full>
                  <Input
                    placeholder="Ex.: PE096/2026CJ"
                    value={editando.numero_edital_bll ?? ""}
                    onChange={(e) => setEditando({ ...editando, numero_edital_bll: e.target.value })}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Promotor fixo: MUNICIPIO DE CAJATI. O número será utilizado para consultar a situação pública na BLL.</p>
                </Campo>
              )}
              {!ataVigente && (
              <Campo label="Observações sobre o andamento" full><Textarea placeholder="Ex.: cotação enviada a 3 fornecedores em 10/11..." value={editando.observacoes ?? ""} onChange={(e) => setEditando({ ...editando, observacoes: e.target.value })} /></Campo>
              )}
              <Campo label="Nº do Pregão Eletrônico" full><Input placeholder="Opcional" value={editando.pregao ?? ""} onChange={(e) => setEditando({ ...editando, pregao: e.target.value })} /></Campo>
              <Campo label="Nº do Memorando (1Doc) *"><Input required placeholder="Número do memorando no 1Doc" value={editando.memorando_1doc ?? ""} onChange={(e) => setEditando({ ...editando, memorando_1doc: e.target.value })} /></Campo>
              <Campo label="Processo Administrativo (1Doc) *"><Input required placeholder="Número do processo no 1Doc" value={editando.processo_1doc ?? ""} onChange={(e) => setEditando({ ...editando, processo_1doc: e.target.value })} /></Campo>
              <Campo label="Documentos anexos (opcional)" full><Anexos refTipo="ata" refId={editando.id} /></Campo>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={fecharFormularioAta}>Cancelar</Button>
            <Button onClick={salvarAta}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ataParaExcluir} onOpenChange={(aberto) => {
        if (!aberto && !excluindoAta) {
          setAtaParaExcluir(null);
          setSenhaExclusaoAta("");
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Confirmar exclusão da ata
            </DialogTitle>
          </DialogHeader>
          {ataParaExcluir && (
            <div className="space-y-4 text-sm">
              <p>
                Você está prestes a excluir permanentemente a ata
                <strong> {ataParaExcluir.numero || "sem número"} </strong>
                — {ataParaExcluir.objeto}.
              </p>
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                {pedidosVinculados > 0 ? (
                  <p className="font-medium text-destructive">
                    Atenção: {pedidosVinculados} pedido(s) estão vinculados a esta ata.
                    Todos serão apagados junto com a ata. Esta ação não poderá ser desfeita.
                  </p>
                ) : (
                  <p className="font-medium">
                    Esta ata não possui pedidos vinculados. Seus itens também serão excluídos.
                    Esta ação não poderá ser desfeita.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="senha-exclusao-ata">Digite sua senha para confirmar</Label>
                <Input
                  id="senha-exclusao-ata"
                  type="password"
                  autoComplete="current-password"
                  value={senhaExclusaoAta}
                  onChange={(e) => setSenhaExclusaoAta(e.target.value)}
                  placeholder="Sua senha de acesso"
                  disabled={excluindoAta}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={excluindoAta} onClick={() => {
              setAtaParaExcluir(null);
              setSenhaExclusaoAta("");
            }}>Cancelar</Button>
            <Button variant="destructive" disabled={excluindoAta || !senhaExclusaoAta} onClick={() => void confirmarExclusaoAta()}>
              <Trash2 className="h-4 w-4" /> {excluindoAta ? "Validando e excluindo..." : "Confirmar exclusão"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChangelogDialog aberto={changelogAberto} onFechar={() => setChangelogAberto(false)} />
      <Dialog
        open={trocarSenhaAberto}
        onOpenChange={(aberto) => {
          setTrocarSenhaAberto(aberto);
          if (!aberto) {
            setSenhaAtual("");
            setNovaSenha("");
            setConfirmarNovaSenha("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" /> Trocar senha
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="senha-atual">Senha atual</Label>
              <Input
                id="senha-atual"
                type="password"
                autoComplete="current-password"
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
                disabled={salvandoTrocaSenha}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nova-senha">Nova senha (mín. 8 caracteres)</Label>
              <Input
                id="nova-senha"
                type="password"
                autoComplete="new-password"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                disabled={salvandoTrocaSenha}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmar-nova-senha">Confirmar nova senha</Label>
              <Input
                id="confirmar-nova-senha"
                type="password"
                autoComplete="new-password"
                value={confirmarNovaSenha}
                onChange={(e) => setConfirmarNovaSenha(e.target.value)}
                disabled={salvandoTrocaSenha}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Para sua segurança, confirme sua senha atual antes de cadastrar a nova.
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={salvandoTrocaSenha}
              onClick={() => setTrocarSenhaAberto(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={salvandoTrocaSenha || !senhaAtual || !novaSenha || !confirmarNovaSenha}
              onClick={() => void confirmarTrocaSenha()}
            >
              {salvandoTrocaSenha ? "Alterando..." : "Salvar nova senha"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={relatoriosAberto} onOpenChange={setRelatoriosAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Relatórios</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Estamos trabalhando nesta funcionalidade ainda</p>
          <DialogFooter>
            <Button onClick={() => setRelatoriosAberto(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <EnviarFeedback aberto={feedbackAberto} onFechar={() => setFeedbackAberto(false)} userId={userId} nome={nome ?? null} />
      <NovoUsuario aberto={novoUsuario} onFechar={() => setNovoUsuario(false)} />
      <GerirClasses aberto={gerirClasses} onFechar={() => setGerirClasses(false)} classes={classes} />
      <CriarPedido aberto={pedidoAberto} onFechar={() => setPedidoAberto(false)} atas={atas.filter((ata) => ata.situacao_cadastro === "Vigentes")} onPedidoSalvo={() => { void qc.invalidateQueries({ queryKey: ["pedidos"] }); }} />
    </div>
  );
}

export function Campo({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${full ? "sm:col-span-2" : ""}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function GerirClasses({ aberto, onFechar, classes }: { aberto: boolean; onFechar: () => void; classes: Classe[] }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    const { error } = await supabase.from("classificacoes").insert({ nome: nome.trim() });
    if (error) { toast.error(error.code === "23505" ? "Essa classificação já existe." : error.message); return; }
    setNome("");
    qc.invalidateQueries({ queryKey: ["classificacoes"] });
  }
  async function remover(id: string) {
    if (!confirm("Remover esta classificação? As atas ficarão sem classificação.")) return;
    await supabase.from("classificacoes").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["classificacoes"] });
    qc.invalidateQueries({ queryKey: ["atas"] });
  }
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Classificações</DialogTitle></DialogHeader>
        <form onSubmit={adicionar} className="flex gap-2">
          <Input placeholder="Ex.: Medicamentos, Enfermagem..." value={nome} onChange={(e) => setNome(e.target.value)} />
          <Button type="submit"><Plus className="h-4 w-4" /> Adicionar</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {classes.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-sm text-accent-foreground">
              {c.nome}
              <button aria-label={`Remover ${c.nome}`} onClick={() => remover(c.id)} className="opacity-60 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
          {classes.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma classificação criada ainda.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DetalheAta({ ata, classe, onVoltar, onEditar, onExcluir }: { ata: Ata; classe?: string | undefined; onVoltar: () => void; onEditar: () => void; onExcluir: () => void }) {
  const qc = useQueryClient();
  const itensQ = useQuery({
    queryKey: ["itens", ata.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("ata_itens").select("*").eq("ata_id", ata.id).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const itens = itensQ.data ?? [];
  const total = itens.reduce((s, i) => s + Number(i.preco_total ?? 0), 0);
  // A contagem considera somente fornecedores dos itens vinculados a esta Ata.
  // O campo legado ata.fornecedor não é mais utilizado no cálculo.
  const fornecedoresContados = new Set(
    itens
      .map((item) => (item.fornecedor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR"))
      .filter(Boolean),
  ).size;
  const [importar, setImportar] = useState(false);
  const [descricaoCompleta, setDescricaoCompleta] = useState<string | null>(null);
  const [novo, setNovo] = useState({ codigo_item: "", codigo_produto: "", descricao: "", fornecedor: "", unidade: "UN", quantidade: "1", preco_unitario: "" });

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["itens", ata.id] });
    qc.invalidateQueries({ queryKey: ["totais"] });
  };

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!novo.descricao || !novo.preco_unitario) { toast.error("Informe descrição e preço unitário."); return; }
    const { error } = await supabase.from("ata_itens").insert({
      ata_id: ata.id,
      codigo_item: novo.codigo_item || null,
      codigo_produto: novo.codigo_produto || null,
      descricao: novo.descricao,
      fornecedor: novo.fornecedor || null,
      unidade: novo.unidade || "UN",
      quantidade: Number(novo.quantidade.replace(",", ".")),
      preco_unitario: Number(novo.preco_unitario.replace(",", ".")),
    });
    if (error) { toast.error(error.message); return; }
    setNovo({ codigo_item: "", codigo_produto: "", descricao: "", fornecedor: novo.fornecedor, unidade: "UN", quantidade: "1", preco_unitario: "" });
    recarregar();
  }
  async function removerItem(i: Item) {
    await supabase.from("ata_itens").delete().eq("id", i.id);
    recarregar();
  }

  const dias = ata.situacao_cadastro === "Vigentes" ? diasParaVencer(ata.data_vencimento) : null;
  return (
    <div>
      <Button variant="ghost" size="sm" onClick={onVoltar} className="mb-4"><ArrowLeft className="h-4 w-4" /> Voltar</Button>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2">
            {ata.situacao_cadastro === "Vigentes" ? <StatusBadge ata={ata} /> : <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Em andamento</span>}
            {classe && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs text-accent-foreground">{classe}</span>}
          </div>
          <h2 className="font-display text-3xl">{ata.numero ? `Ata ${ata.numero}` : "Ata em andamento"}</h2>
          <p className="text-muted-foreground">{ata.objeto}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onEditar}><Pencil className="h-4 w-4" /> Editar</Button>
          <Button variant="outline" onClick={onExcluir}><Trash2 className="h-4 w-4" /> Excluir</Button>
        </div>
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <Info
          rotulo="Fornecedores"
          valor={`${fornecedoresContados} ${fornecedoresContados === 1 ? "fornecedor" : "fornecedores"}`}
        />
        <Info rotulo="Homologação" valor={dataBR(ata.data_homologacao)} />
        <Info rotulo="Vencimento" valor={`${dataBR(ata.data_vencimento)} · ${dias === null ? "não computado enquanto em andamento" : textoDias(dias)}`} />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Itens da ata</h3>
        {ata.situacao_cadastro === "Vigentes" && <Button variant="outline" onClick={() => setImportar(true)}><FileUp className="h-4 w-4" /> Importar itens (PDF ou planilha)</Button>}
      </div>
      <ImportarItens ataId={ata.id} aberto={importar} onFechar={() => setImportar(false)} onImportado={recarregar} />
      <div className="app-responsive-table overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">#</th>
              <th className="px-4 py-3 font-medium">Cód. item</th>
              <th className="px-4 py-3 font-medium">Cód. produto</th>
              <th className="px-4 py-3 font-medium">Descrição</th>
              <th className="px-4 py-3 font-medium">Fornecedor</th>
              <th className="px-4 py-3 font-medium">Unid.</th>
              <th className="px-4 py-3 text-right font-medium">Qtd. contratada</th>
              <th className="px-4 py-3 text-right font-medium">Saldo disponível</th>
              <th className="px-4 py-3 text-right font-medium">Preço unitário</th>
              <th className="px-4 py-3 text-right font-medium">Preço total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {itens.map((i, idx) => (
              <tr key={i.id} className="border-t">
                <td data-label="#" className="px-4 py-2.5 text-muted-foreground">{idx + 1}</td>
                <td data-label="Cód. item" className="px-4 py-2.5">{i.codigo_item ?? "—"}</td>
                <td data-label="Cód. produto" className="px-4 py-2.5">{i.codigo_produto ?? "—"}</td>
                <td data-label="Descrição" className="px-4 py-2.5">
                  <button
                    type="button"
                    className="app-item-description"
                    title="Clique para visualizar a descrição completa"
                    aria-label={`Visualizar descrição completa do item ${i.codigo_item ?? idx + 1}`}
                    onClick={() => setDescricaoCompleta(i.descricao)}
                  >
                    {i.descricao}
                  </button>
                </td>
                <td data-label="Fornecedor" className="px-4 py-2.5 text-muted-foreground">{i.fornecedor ?? "—"}</td>
                <td data-label="Unidade" className="px-4 py-2.5">{i.unidade}</td>
                <td data-label="Qtd. contratada" className="px-4 py-2.5 text-right tabular-nums">{Number(i.quantidade).toLocaleString("pt-BR")}</td>
                <td data-label="Saldo disponível" className="px-4 py-2.5 text-right tabular-nums">
                  {i.saldo_disponivel === null ? "Não atualizado" : (
                    <>
                      {Number(i.saldo_disponivel).toLocaleString("pt-BR")}
                      <div className="text-[10px] text-muted-foreground">{i.saldo_atualizado_em ? dataBR(i.saldo_atualizado_em) : ""}</div>
                    </>
                  )}
                </td>
                <td data-label="Preço unitário" className="px-4 py-2.5 text-right tabular-nums">{brl(Number(i.preco_unitario))}</td>
                <td data-label="Preço total" className="px-4 py-2.5 text-right font-medium tabular-nums">{brl(Number(i.preco_total))}</td>
                <td data-label="Ações" className="px-2"><Button variant="ghost" size="icon" aria-label="Remover item" onClick={() => removerItem(i)}><Trash2 className="h-4 w-4" /></Button></td>
              </tr>
            ))}
            <tr className="app-table-total border-t bg-muted/50">
              <td colSpan={9} className="px-4 py-3 text-right font-semibold">Valor total da ata</td>
              <td className="px-4 py-3 text-right font-semibold tabular-nums">{brl(total)}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <form onSubmit={addItem} className="app-item-form grid gap-2 border-t p-4 sm:grid-cols-[90px_110px_1fr_180px_70px_100px_140px_auto]">
          <Input placeholder="Cód. item" value={novo.codigo_item} onChange={(e) => setNovo({ ...novo, codigo_item: e.target.value })} />
          <Input placeholder="Cód. produto" value={novo.codigo_produto} onChange={(e) => setNovo({ ...novo, codigo_produto: e.target.value })} />
          <Input placeholder="Descrição do item" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
          <Input placeholder="Fornecedor" value={novo.fornecedor} onChange={(e) => setNovo({ ...novo, fornecedor: e.target.value })} />
          <Input placeholder="Unid." value={novo.unidade} onChange={(e) => setNovo({ ...novo, unidade: e.target.value })} />
          <Input placeholder="Qtd." inputMode="decimal" value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} />
          <Input placeholder="Preço unit. (R$)" inputMode="decimal" value={novo.preco_unitario} onChange={(e) => setNovo({ ...novo, preco_unitario: e.target.value })} />
          <Button type="submit"><Plus className="h-4 w-4" /> Item</Button>
        </form>
      </div>
      <Dialog open={descricaoCompleta !== null} onOpenChange={(aberto) => !aberto && setDescricaoCompleta(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Descrição completa do item</DialogTitle>
          </DialogHeader>
          <p className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">
            {descricaoCompleta}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDescricaoCompleta(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {ata.observacoes && <p className="mt-6 whitespace-pre-wrap text-sm text-muted-foreground">{ata.observacoes}</p>}
    </div>
  );
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{rotulo}</div>
      <div className="mt-1 font-medium">{valor}</div>
    </div>
  );
}
