import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/lib/admin-api";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Search, ShieldCheck, UserRound, Users, KeyRound, Ban, CheckCircle2, RefreshCw,
  Database, Download, FileArchive, FileText, Trash2, AlertTriangle, Cable, Settings2, ChevronDown, Building2,
} from "lucide-react";
import { ImportacaoLoteAtas } from "@/components/atas/ImportacaoLoteAtas";
import { VERSAO_SISTEMA } from "@/lib/release-notes";
import { RegrasFeriasAdmin } from "./RegrasFeriasAdmin";
import { GestaoSetores } from "./GestaoSetores";
import { compactarPdfsDoAcervo, resumoEconomiaAcervo, type ProgressoCompactacaoAcervo, type RelatorioCompactacaoAcervo } from "@/lib/pdf-acervo";
import { formatarTamanhoArquivo } from "@/lib/pdf-compression";
import { CHAVE_LIMITE_ANEXOS, QUERY_KEY_LIMITE_ANEXOS, LIMITE_ANEXOS_PADRAO_MB, LIMITE_ANEXOS_MIN_MB, LIMITE_ANEXOS_MAX_MB, obterLimiteAnexosMB } from "@/lib/limite-anexos";

type Usuario = {
  id: string;
  email: string;
  nome: string;
  cpf: string | null;
  setor_id: string;
  setor_nome: string;
  suspenso: boolean;
  admin: boolean;
  chefe_setor: boolean;
  criado_em: string;
  ultimo_acesso: string | null;
};
type EdicaoUsuario = {
  id: string;
  email: string;
  nome: string;
  setor_id: string;
  admin: boolean;
  chefe_setor: boolean;
  suspenso: boolean;
  nova_senha: string;
};
type AtaAdmin = {
  id: string;
  numero: string | null;
  objeto: string;
  data_vencimento: string;
  situacao_cadastro: string;
  setor_id: string;
  created_at: string;
  pedidos_vinculados: number;
};
type AbaAdmin = "usuarios" | "setores" | "backup" | "atas" | "sistema" | "arquivos";
type ModuloSetor = "pca" | "atas" | "contratos" | "oficios" | "adiantamentos" | "escala_motoristas" | "gestao_ferias" | "rh_intercorrencias";
type PermissaoModuloSetor = {
  id: string;
  setor_id: string;
  modulo: ModuloSetor;
  permitido: boolean;
  updated_at: string;
  updated_by: string | null;
};
const MODULOS_SETOR: Array<{ id: ModuloSetor; nome: string; descricao: string }> = [
  { id: "pca", nome: "Plano de Contratações Anual", descricao: "Planejamento anual de contratações" },
  { id: "atas", nome: "Atas de Registro de Preços", descricao: "Atas, itens, saldos e pedidos" },
  { id: "contratos", nome: "Contratos", descricao: "Gestão e acompanhamento contratual" },
  { id: "oficios", nome: "Ofícios", descricao: "Gestão de documentos e ofícios" },
  { id: "adiantamentos", nome: "Adiantamentos", descricao: "Cadastro e prestação de contas por setor" },
  { id: "escala_motoristas", nome: "Escala dos Motoristas", descricao: "Programação semanal e mensal de transporte da Atenção Básica" },
  { id: "gestao_ferias", nome: "Gestão de Férias", descricao: "Cadastro, períodos aquisitivos e programação de férias dos servidores" },
  { id: "rh_intercorrencias", nome: "Registro de Intercorrência (RH)", descricao: "Registros internos de Recursos Humanos, providências e histórico de alterações" },
];


function formatarCpf(cpf: string | null) {
  if (!cpf) return "Pendente";
  const numeros = cpf.replace(/\D/g, "");
  if (numeros.length !== 11) return cpf;
  return numeros.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

function dataBR(valor: string) {
  return valor ? new Date(valor + "T12:00:00").toLocaleDateString("pt-BR") : "—";
}

export function Administracao() {
  const qc = useQueryClient();
  const [aba, setAba] = useState<AbaAdmin>("usuarios");
  const [mostrarPermissoesModulos, setMostrarPermissoesModulos] = useState(false);
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<EdicaoUsuario | null>(null);
  const [setoresAcessoIds, setSetoresAcessoIds] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [exportandoBackup, setExportandoBackup] = useState(false);
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [dialogExclusaoAtas, setDialogExclusaoAtas] = useState(false);
  const [senhaExclusaoAtas, setSenhaExclusaoAtas] = useState("");
  const [excluindoAtas, setExcluindoAtas] = useState(false);
  const [compactandoPdfs, setCompactandoPdfs] = useState(false);
  const [progressoPdfs, setProgressoPdfs] = useState<ProgressoCompactacaoAcervo | null>(null);
  const [relatorioPdfs, setRelatorioPdfs] = useState<RelatorioCompactacaoAcervo | null>(null);
  const [limiteAnexosMbForm, setLimiteAnexosMbForm] = useState(String(LIMITE_ANEXOS_PADRAO_MB));
  const [salvandoLimiteAnexos, setSalvandoLimiteAnexos] = useState(false);
  const [opcaoBannerRascunho, setOpcaoBannerRascunho] = useState(2);
  const [salvandoBannerBoasVindas, setSalvandoBannerBoasVindas] = useState(false);

  const consulta = useQuery({
    queryKey: ["administracao-usuarios"],
    queryFn: () => adminApi<{ usuarios: Usuario[]; setores: Array<{ id: string; nome: string; ativo: boolean }> }>({ action: "list-users" }),
  });
  const usuarios = (consulta.data?.usuarios ?? []) as Usuario[];
  const setoresQ = useQuery({
    queryKey: ["setores-administracao"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("setores")
        .select("*")
        .eq("ativo", true)
        .order("acesso_global", { ascending: false })
        .order("nome");
      if (error) throw error;
      return data;
    },
  });
  const setores = setoresQ.data ?? [];
  const permissoesModulosQ = useQuery({
    queryKey: ["permissoes-modulos-setores"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("setor_permissoes_modulos")
        .select("id, setor_id, modulo, permitido, updated_at, updated_by");
      if (error) throw error;
      return data as PermissaoModuloSetor[];
    },
    enabled: aba === "sistema" && mostrarPermissoesModulos,
  });
  const permissoesModulos = permissoesModulosQ.data ?? [];
  const [salvandoPermissaoModulo, setSalvandoPermissaoModulo] = useState<string | null>(null);

  async function atualizarPermissaoModulo(setorId: string, modulo: ModuloSetor, permitido: boolean) {
    const chave = setorId + ":" + modulo;
    if (salvandoPermissaoModulo) return;
    setSalvandoPermissaoModulo(chave);
    try {
      const { error } = await supabase
        .from("setor_permissoes_modulos")
        .upsert({
          setor_id: setorId,
          modulo,
          permitido,
          updated_at: new Date().toISOString(),
        }, { onConflict: "setor_id,modulo" });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["permissoes-modulos-setores"] });
      toast.success("Permissão do setor atualizada.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível atualizar a permissão do módulo.");
    } finally {
      setSalvandoPermissaoModulo(null);
    }
  }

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
    enabled: aba === "sistema",
  });
  const bannerBoasVindasQ = useQuery({
    queryKey: ["configuracao-sistema", "banner_boas_vindas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("configuracoes_sistema")
        .select("valor")
        .eq("chave", "banner_boas_vindas")
        .maybeSingle();
      if (error) throw error;
      const valor = data?.valor as { opcao?: unknown } | null;
      const opcao = Number(valor?.opcao);
      return Number.isInteger(opcao) && opcao >= 1 && opcao <= 5 ? opcao : 2;
    },
    enabled: aba === "sistema",
  });
  const opcaoBannerAtual = bannerBoasVindasQ.data ?? 2;
  useEffect(() => {
    if (bannerBoasVindasQ.data !== undefined) setOpcaoBannerRascunho(bannerBoasVindasQ.data);
  }, [bannerBoasVindasQ.data]);

  const [atualizandoIntegracaoBll, setAtualizandoIntegracaoBll] = useState(false);
  const integracaoBllAtiva = integracaoBllQ.data ?? true;

  const limiteAnexosQ = useQuery({
    queryKey: QUERY_KEY_LIMITE_ANEXOS,
    queryFn: obterLimiteAnexosMB,
    enabled: aba === "arquivos",
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (limiteAnexosQ.data !== undefined) setLimiteAnexosMbForm(String(limiteAnexosQ.data));
  }, [limiteAnexosQ.data]);

  const atasQ = useQuery({
    queryKey: ["administracao-atas"],
    queryFn: () => adminApi<{ atas: AtaAdmin[] }>({ action: "list-atas-admin" }),
    enabled: aba === "atas",
  });
  const atas = atasQ.data?.atas ?? [];

  const termo = busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const filtrados = useMemo(() => {
    if (!termo) return usuarios;
    return usuarios.filter((usuario) =>
      (usuario.nome + " " + usuario.email + " " + (usuario.cpf ?? "") + " " + usuario.setor_nome)
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(termo),
    );
  }, [usuarios, termo]);

  const atasFiltradas = useMemo(() => {
    if (!termo) return atas;
    return atas.filter((ata) =>
      `${ata.numero ?? ""} ${ata.objeto} ${ata.situacao_cadastro}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .includes(termo),
    );
  }, [atas, termo]);

  const pedidosSelecionados = atas
    .filter((ata) => selecionadas.includes(ata.id))
    .reduce((total, ata) => total + Number(ata.pedidos_vinculados ?? 0), 0);
  const todasVisiveisSelecionadas = atasFiltradas.length > 0 && atasFiltradas.every((ata) => selecionadas.includes(ata.id));

  function abrirEdicao(usuario: Usuario) {
    setEditando({
      id: usuario.id,
      email: usuario.email,
      nome: usuario.nome,
      setor_id: usuario.setor_id,
      admin: usuario.admin,
      chefe_setor: usuario.chefe_setor,
      suspenso: usuario.suspenso,
      nova_senha: "",
    });
  }

  async function aplicarAlteracoes() {
    if (!editando) return;
    setSalvando(true);
    try {
      await adminApi({
        action: "update-user",
        user_id: editando.id,
        email: editando.email,
        nome: editando.nome,
        setor_id: editando.setor_id,
        admin: editando.admin,
        chefe_setor: editando.chefe_setor,
        suspenso: editando.suspenso,
        ...(editando.nova_senha ? { nova_senha: editando.nova_senha } : {}),
      });
      const grantsNovos = [...new Set([...setoresAcessoIds, editando.setor_id])];
      const { error: erroLimparGrants } = await (supabase as any).from("user_setores_acessos").delete().eq("user_id", editando.id);
      if (erroLimparGrants) throw erroLimparGrants;
      const { error: erroGravarGrants } = await (supabase as any).from("user_setores_acessos").insert(grantsNovos.map(setor_id => ({ user_id: editando.id, setor_id })));
      if (erroGravarGrants) throw erroGravarGrants;
      toast.success("Usuário atualizado.");
      setEditando(null);
      await qc.invalidateQueries({ queryKey: ["administracao-usuarios"] });
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível atualizar o usuário.");
    } finally {
      setSalvando(false);
    }
  }

  async function exportarBackup() {
    if (exportandoBackup) return;
    setExportandoBackup(true);
    try {
      const [{ data: sessao, error: erroSessao }] = await Promise.all([supabase.auth.getSession()]);
      if (erroSessao || !sessao.session?.access_token) {
        throw new Error("Sua sessão expirou. Entre novamente no sistema.");
      }
      const url = import.meta.env["VITE_SUPABASE_URL"]?.replace(/\/+$/, "");
      const chavePublica = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
      if (!url || !chavePublica) throw new Error("Não foi possível localizar a configuração pública do Supabase.");

      const response = await fetch(url + "/functions/v1/admin-users", {
        method: "POST",
        headers: {
          apikey: chavePublica,
          Authorization: "Bearer " + sessao.session.access_token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "export-backup" }),
      });
      if (!response.ok) {
        const detalhe = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(detalhe?.error ?? "O backend não conseguiu gerar o arquivo de backup.");
      }
      const arquivo = await response.blob();
      if (!arquivo.size) throw new Error("O arquivo de backup retornou vazio.");
      const nome = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]
        ?? `backup-gestao-saude-${new Date().toISOString().slice(0, 10)}.zip`;
      const objetoUrl = URL.createObjectURL(arquivo);
      const link = document.createElement("a");
      link.href = objetoUrl;
      link.download = nome;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objetoUrl);
      toast.success("Backup gerado e baixado com sucesso.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível gerar o backup.");
    } finally {
      setExportandoBackup(false);
    }
  }

  async function salvarBannerBoasVindas() {
    if (salvandoBannerBoasVindas) return;
    setSalvandoBannerBoasVindas(true);
    try {
      await adminApi({
        action: "update-system-setting",
        key: "banner_boas_vindas",
        opcao: opcaoBannerRascunho,
      });
      qc.setQueryData(["configuracao-sistema", "banner_boas_vindas"], opcaoBannerRascunho);
      await qc.invalidateQueries({ queryKey: ["configuracao-sistema", "banner_boas_vindas"] });
      toast.success(`Modelo ${String(opcaoBannerRascunho).padStart(2, "0")} aplicado ao painel inicial.`);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar o modelo do painel inicial.");
    } finally {
      setSalvandoBannerBoasVindas(false);
    }
  }

  async function atualizarIntegracaoBll(ativa: boolean) {
    if (atualizandoIntegracaoBll) return;
    setAtualizandoIntegracaoBll(true);
    try {
      await adminApi({
        action: "update-system-setting",
        key: "integracao_bll",
        enabled: ativa,
      });
      toast.success(ativa ? "Integração com a BLL ativada." : "Integração com a BLL desativada.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["configuracao-sistema", "integracao_bll"] }),
        qc.invalidateQueries({ queryKey: ["atas"] }),
      ]);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível alterar a integração BLL.");
    } finally {
      setAtualizandoIntegracaoBll(false);
    }
  }


  async function salvarLimiteAnexos() {
    const limite = Number(limiteAnexosMbForm);
    if (!Number.isInteger(limite) || limite < LIMITE_ANEXOS_MIN_MB || limite > LIMITE_ANEXOS_MAX_MB) {
      toast.error(`Informe um limite inteiro entre ${LIMITE_ANEXOS_MIN_MB} e ${LIMITE_ANEXOS_MAX_MB} MB.`);
      return;
    }
    if (salvandoLimiteAnexos) return;

    setSalvandoLimiteAnexos(true);
    try {
      await adminApi({
        action: "update-system-setting",
        key: CHAVE_LIMITE_ANEXOS,
        limite_mb: limite,
      });
      qc.setQueryData(QUERY_KEY_LIMITE_ANEXOS, limite);
      await qc.invalidateQueries({ queryKey: QUERY_KEY_LIMITE_ANEXOS });
      toast.success(`Limite máximo por anexo atualizado para ${limite} MB.`);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar o limite de anexos.");
    } finally {
      setSalvandoLimiteAnexos(false);
    }
  }

  function alternarAta(id: string) {
    setSelecionadas((atuais) => atuais.includes(id) ? atuais.filter((item) => item !== id) : [...atuais, id]);
  }

  function abrirExclusao(ids: string[]) {
    if (!ids.length) {
      toast.error("Selecione pelo menos uma ata.");
      return;
    }
    if (ids.length > 100) {
      toast.error("A exclusão em lote permite até 100 atas por operação.");
      return;
    }
    setSelecionadas(ids);
    setSenhaExclusaoAtas("");
    setDialogExclusaoAtas(true);
  }

  async function confirmarExclusaoAtas() {
    if (!selecionadas.length || excluindoAtas) return;
    if (!senhaExclusaoAtas) {
      toast.error("Informe sua senha para confirmar a exclusão.");
      return;
    }
    setExcluindoAtas(true);
    try {
      const { data: usuarioAtual, error: erroUsuario } = await supabase.auth.getUser();
      if (erroUsuario || !usuarioAtual.user?.email) {
        throw new Error("Não foi possível validar sua sessão. Entre novamente no sistema.");
      }
      const { error: erroSenha } = await supabase.auth.signInWithPassword({
        email: usuarioAtual.user.email,
        password: senhaExclusaoAtas,
      });
      if (erroSenha) throw new Error("Senha incorreta. Nenhuma ata foi excluída.");

      const resultado = await adminApi<{
        atas_excluidas: number;
        pedidos_excluidos: number;
        anexos_excluidos: number;
        arquivos_removidos: number;
        avisos?: string[];
      }>({ action: "delete-atas-admin", ata_ids: selecionadas });

      toast.success(
        `${resultado.atas_excluidas} ata(s) e ${resultado.pedidos_excluidos} pedido(s) vinculado(s) excluídos.`,
      );
      for (const aviso of resultado.avisos ?? []) toast.warning(aviso);
      setDialogExclusaoAtas(false);
      setSelecionadas([]);
      setSenhaExclusaoAtas("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["administracao-atas"] }),
        qc.invalidateQueries({ queryKey: ["atas"] }),
        qc.invalidateQueries({ queryKey: ["pedidos"] }),
        qc.invalidateQueries({ queryKey: ["totais"] }),
      ]);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível excluir as atas.");
    } finally {
      setExcluindoAtas(false);
    }
  }

  async function iniciarCompactacaoPdfs() {
    if (compactandoPdfs) return;
    const confirmar = window.confirm(
      "O sistema vai verificar todos os PDFs do armazenamento de anexos. Arquivos assinados digitalmente, protegidos por senha, PDF/A ou incompatíveis serão preservados sem alterações. Deseja iniciar?"
    );
    if (!confirmar) return;

    setCompactandoPdfs(true);
    setRelatorioPdfs(null);
    setProgressoPdfs({
      fase: "listando",
      total: 0,
      processados: 0,
      atual: "",
      comprimidos: 0,
      semReducao: 0,
      ignorados: 0,
      erros: 0,
      bytesOriginais: 0,
      bytesFinais: 0,
      avisos: [],
    });
    try {
      const relatorio = await compactarPdfsDoAcervo(setProgressoPdfs);
      setRelatorioPdfs(relatorio);
      const economia = Math.max(0, relatorio.bytesOriginais - relatorio.bytesFinais);
      toast.success(
        `Verificação concluída: ${relatorio.comprimidos} PDF(s) otimizado(s), ${formatarTamanhoArquivo(economia)} economizados.`
      );
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível processar o acervo de PDFs.");
    } finally {
      setCompactandoPdfs(false);
    }
  }

  const percentualCompactacao = progressoPdfs && progressoPdfs.total > 0
    ? Math.round((progressoPdfs.processados / progressoPdfs.total) * 100)
    : 0;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="app-eyebrow">ACESSO RESTRITO</div>
          <h2 className="app-page-title flex items-center gap-2"><ShieldCheck className="h-6 w-6" /> Painel do administrador</h2>
          <p className="text-sm text-muted-foreground">Gestão de usuários, cópias de segurança, documentos e permissões por setor.</p>
        </div>
        <Badge variant="outline" className="px-3 py-1.5 text-sm">Versão {VERSAO_SISTEMA}</Badge>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
        <Button variant={aba === "usuarios" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("usuarios")}>
          <Users className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Gestão de usuários</span><span className="block text-xs font-normal opacity-75">Contas, CPF, setor e permissões</span></span>
        </Button>
        <Button variant={aba === "setores" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("setores")}>
          <Building2 className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Gestão de Setores</span><span className="block text-xs font-normal opacity-75">Setores principais e subsetores</span></span>
        </Button>
        <Button variant={aba === "backup" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("backup")}>
          <Database className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Backup do sistema</span><span className="block text-xs font-normal opacity-75">Exportar dados e documentos</span></span>
        </Button>
        <Button variant={aba === "atas" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("atas")}>
          <FileArchive className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Gestão de atas</span><span className="block text-xs font-normal opacity-75">Importação em massa e exclusão</span></span>
        </Button>
        <Button variant={aba === "sistema" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("sistema")}>
          <Settings2 className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Gestão do sistema</span><span className="block text-xs font-normal opacity-75">Integrações e acesso por setor/lotação</span></span>
        </Button>
        <Button variant={aba === "arquivos" ? "default" : "outline"} className="h-auto justify-start gap-3 p-4" onClick={() => setAba("arquivos")}>
          <FileText className="h-5 w-5" /><span className="text-left"><span className="block font-semibold">Otimização de PDFs</span><span className="block text-xs font-normal opacity-75">Compactar acervo e novos anexos</span></span>
        </Button>
      </div>

      {aba === "usuarios" && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">Gestão de usuários</h3>
              <p className="text-sm text-muted-foreground">Gerencie contas, CPFs, setores, permissões, suspensão e senhas.</p>
            </div>
            <Button variant="outline" onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>
              <RefreshCw className="h-4 w-4" /> Atualizar lista
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Users className="h-4 w-4" /> Total de usuários</div><div className="mt-2 text-2xl font-semibold">{usuarios.length}</div></div>
            <div className="rounded-xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4" /> Ativos</div><div className="mt-2 text-2xl font-semibold">{usuarios.filter((u) => !u.suspenso).length}</div></div>
            <div className="rounded-xl border bg-card p-4"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Ban className="h-4 w-4" /> Suspensos</div><div className="mt-2 text-2xl font-semibold">{usuarios.filter((u) => u.suspenso).length}</div></div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por nome, e-mail, CPF ou setor..." className="pl-9" />
            </div>
            <span className="text-xs text-muted-foreground">{filtrados.length} de {usuarios.length} usuário(s)</span>
          </div>

          <p className="text-xs text-muted-foreground">Os CPFs completos são exibidos exclusivamente neste painel, acessível a administradores.</p>
          {consulta.isLoading ? (
            <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando usuários...</div>
          ) : consulta.isError ? (
            <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">Não foi possível carregar os usuários. {consulta.error instanceof Error ? consulta.error.message : ""}</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted text-left">
                  <tr><th className="p-3">Usuário</th><th className="p-3">CPF</th><th className="p-3">Setor</th><th className="p-3">Perfil</th><th className="p-3">Acesso</th><th className="p-3 text-right">Ação</th></tr>
                </thead>
                <tbody>
                  {filtrados.map((usuario) => (
                    <tr key={usuario.id} className="border-t">
                      <td className="p-3">
                        <div className="flex items-center gap-2"><UserRound className="h-4 w-4 shrink-0 text-muted-foreground" /><div className="min-w-0"><div className="font-medium">{usuario.nome || "Nome não informado"}</div><div className="max-w-[260px] truncate text-xs text-muted-foreground">{usuario.email}</div></div></div>
                      </td>
                      <td className="p-3 tabular-nums whitespace-nowrap">{formatarCpf(usuario.cpf)}</td>
                      <td className="p-3">{usuario.setor_nome}</td>
                      <td className="p-3">{usuario.admin ? <Badge>Administrador</Badge> : <Badge variant="secondary">Usuário</Badge>}</td>
                      <td className="p-3">{usuario.suspenso ? <Badge variant="destructive">Suspenso</Badge> : <Badge variant="outline">Ativo</Badge>}</td>
                      <td className="p-3 text-right"><Button size="sm" variant="outline" onClick={() => abrirEdicao(usuario)}>Editar</Button></td>
                    </tr>
                  ))}
                  {filtrados.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Nenhum usuário encontrado.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {aba === "setores" && <GestaoSetores />}

      {aba === "backup" && (
        <div className="rounded-2xl border bg-card p-5 sm:p-7">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><Database className="h-6 w-6" /></div>
            <div><h3 className="text-lg font-semibold">Cópia de segurança do sistema</h3><p className="text-sm text-muted-foreground">Exportação dos registros e documentos em um único arquivo ZIP.</p></div>
          </div>
          <div className="mt-5 space-y-3 text-sm">
            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="font-medium">O arquivo incluirá</div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Atas, itens, contratos e classificações.</li>
                <li>Pedidos e respectivos dados registrados.</li>
                <li>Usuários, CPFs, setores, perfis e permissões.</li>
                <li>Feedbacks e documentos anexados ao bucket do sistema.</li>
              </ul>
            </div>
            <p className="text-muted-foreground">Por segurança, o backup não inclui senhas, hashes de senha, tokens de sessão, fatores de autenticação nem chaves secretas do projeto.</p>
            <Button onClick={() => void exportarBackup()} disabled={exportandoBackup}>
              {exportandoBackup ? <><RefreshCw className="h-4 w-4 animate-spin" /> Preparando backup...</> : <><Download className="h-4 w-4" /> Criar backup e baixar arquivo ZIP</>}
            </Button>
          </div>
        </div>
      )}

      {aba === "arquivos" && (
        <div className="space-y-5">
          <div>
            <h3 className="text-lg font-semibold">Otimização dos PDFs anexados</h3>
            <p className="text-sm text-muted-foreground">
              Verifica os documentos PDF já armazenados no bucket privado de anexos e apresenta a economia obtida. Os novos PDFs também passam pela mesma otimização antes do envio.
            </p>
          </div>

          <section className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:p-5">
            <div className="space-y-2">
              <div>
                <h4 className="font-semibold">Tamanho máximo de cada anexo</h4>
                <p className="text-sm text-muted-foreground">
                  Define o tamanho permitido por arquivo enviado nos módulos do sistema. A regra vale para novos anexos e não altera documentos já armazenados.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="limite-anexos-mb" className="shrink-0">Limite por arquivo</Label>
                <Input
                  id="limite-anexos-mb"
                  type="number"
                  min={LIMITE_ANEXOS_MIN_MB}
                  max={LIMITE_ANEXOS_MAX_MB}
                  step={1}
                  className="w-28"
                  value={limiteAnexosMbForm}
                  onChange={(event) => setLimiteAnexosMbForm(event.target.value)}
                  disabled={salvandoLimiteAnexos}
                />
                <span className="text-sm text-muted-foreground">MB</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Informe um número inteiro entre {LIMITE_ANEXOS_MIN_MB} e {LIMITE_ANEXOS_MAX_MB} MB. Padrão inicial: {LIMITE_ANEXOS_PADRAO_MB} MB.
                {limiteAnexosQ.isError ? " Não foi possível carregar a configuração salva; o padrão está sendo exibido." : ""}
              </p>
            </div>
            <Button type="button" onClick={() => void salvarLimiteAnexos()} disabled={salvandoLimiteAnexos || limiteAnexosQ.isLoading}>
              {salvandoLimiteAnexos ? <><RefreshCw className="h-4 w-4 animate-spin" /> Salvando...</> : "Salvar limite"}
            </Button>
          </section>

          <div className="rounded-xl border bg-muted/30 p-4 sm:p-5">
            <div className="font-medium">Critérios de preservação</div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Recompacta imagens JPEG coloridas compatíveis dentro do PDF, sem transformar páginas em imagens.</li>
              <li>Preserva texto selecionável, vetores, dimensões das páginas e os demais elementos do documento.</li>
              <li>Não altera PDFs com assinatura digital, senha/criptografia, identificação PDF/A ou estrutura incompatível.</li>
              <li>Cria uma cópia temporária de segurança durante a substituição dos arquivos existentes.</li>
              <li>Registra a nova dimensão do arquivo nos cadastros de adiantamentos quando a tabela correspondente permite a atualização.</li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void iniciarCompactacaoPdfs()} disabled={compactandoPdfs}>
              {compactandoPdfs
                ? <><RefreshCw className="h-4 w-4 animate-spin" /> Processando PDFs...</>
                : <><FileText className="h-4 w-4" /> Otimizar PDFs já anexados</>}
            </Button>
            <span className="text-xs text-muted-foreground">O processamento é executado em sequência para limitar o uso de memória.</span>
          </div>

          {progressoPdfs && (
            <div className="rounded-xl border bg-card p-4 sm:p-5">
              {progressoPdfs.fase === "listando" ? (
                <p className="text-sm font-medium">Localizando PDFs no armazenamento...</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium">Verificando {progressoPdfs.processados} de {progressoPdfs.total} PDF(s)</span>
                    <span className="tabular-nums text-muted-foreground">{percentualCompactacao}%</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentualCompactacao}>
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: percentualCompactacao + "%" }} />
                  </div>
                  {progressoPdfs.atual && <p className="mt-3 break-all text-xs text-muted-foreground">Arquivo atual: {progressoPdfs.atual}</p>}
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">Compactados</div><div className="text-xl font-semibold tabular-nums">{progressoPdfs.comprimidos}</div></div>
                    <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">Sem redução / preservados</div><div className="text-xl font-semibold tabular-nums">{progressoPdfs.semReducao + progressoPdfs.ignorados}</div></div>
                    <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">Falhas</div><div className="text-xl font-semibold tabular-nums">{progressoPdfs.erros}</div></div>
                  </div>
                </>
              )}
            </div>
          )}

          {relatorioPdfs && (
            <div className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">Resultado da otimização</h4>
                <Badge variant={relatorioPdfs.erros > 0 ? "destructive" : "secondary"}>{relatorioPdfs.erros > 0 ? "Concluído com avisos" : "Concluído"}</Badge>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">PDFs localizados</div><div className="text-xl font-semibold tabular-nums">{relatorioPdfs.total}</div></div>
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">PDFs compactados</div><div className="text-xl font-semibold tabular-nums">{relatorioPdfs.comprimidos}</div></div>
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">Sem redução / preservados</div><div className="text-xl font-semibold tabular-nums">{relatorioPdfs.semReducao + relatorioPdfs.ignorados}</div></div>
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">Falhas</div><div className="text-xl font-semibold tabular-nums">{relatorioPdfs.erros}</div></div>
              </div>
              <p className="text-sm"><span className="font-medium">Economia estimada:</span> {resumoEconomiaAcervo(relatorioPdfs)}.</p>
              {relatorioPdfs.avisos.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium"><AlertTriangle className="h-4 w-4" /> Avisos do processamento ({relatorioPdfs.avisos.length})</div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                    {relatorioPdfs.avisos.slice(0, 8).map((aviso, index) => <li key={index} className="break-words">{aviso}</li>)}
                  </ul>
                  {relatorioPdfs.avisos.length > 8 && <p className="mt-2 text-xs text-muted-foreground">Mais {relatorioPdfs.avisos.length - 8} aviso(s) não exibido(s).</p>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {aba === "sistema" && (
        <div className="space-y-6">
          <div>
            <h3 className="text-lg font-semibold">Gestão do sistema</h3>
            <p className="text-sm text-muted-foreground">Configure integrações e os módulos disponíveis para cada setor/lotação.</p>
          </div>

          {integracaoBllQ.isLoading ? (
            <div className="rounded-xl border p-6 text-sm text-muted-foreground">Carregando configurações do sistema...</div>
          ) : integracaoBllQ.isError ? (
            <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">
              Não foi possível carregar as configurações do sistema. Confirme se a migração de configurações foi aplicada no Lovable Cloud.
              <div className="mt-2 text-xs">{integracaoBllQ.error instanceof Error ? integracaoBllQ.error.message : ""}</div>
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Cable className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold">Integração com o sistema BLL</h4>
                      <Badge variant={integracaoBllAtiva ? "default" : "secondary"}>{integracaoBllAtiva ? "Ativada" : "Desativada"}</Badge>
                    </div>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                      Controla a exibição dos campos, avisos e informações de conferência da BLL na gestão de Atas de Registro de Preços.
                    </p>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3">
                  <span className="text-sm font-medium">{integracaoBllAtiva ? "Desativar" : "Ativar"}</span>
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-primary"
                    checked={integracaoBllAtiva}
                    disabled={atualizandoIntegracaoBll}
                    onChange={(e) => void atualizarIntegracaoBll(e.target.checked)}
                    aria-label="Ativar integração com o sistema BLL"
                  />
                </label>
              </div>
              <div className="mt-4 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
                {integracaoBllAtiva
                  ? "Quando ativada, os campos relacionados à BLL ficam disponíveis nas telas de atas."
                  : "Quando desativada, os campos de edital, avisos e a coluna de status BLL deixam de aparecer. Os números já cadastrados são preservados."}
              </div>
            </div>
          )}
          
          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-semibold">Banner de boas-vindas</h4>
                <p className="text-sm text-muted-foreground">Escolha o visual do painel inicial. A opção 02 · Aurora é o padrão.</p>
              </div>
              <Badge variant="secondary">Atual: {String(opcaoBannerAtual).padStart(2, "0")}</Badge>
            </div>
            {bannerBoasVindasQ.isError && (
              <p className="text-sm text-destructive">Não foi possível ler o modelo salvo. A opção 02 será usada até uma escolha ser salva.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Modelo do banner de boas-vindas">
              {[
                { id: 1, nome: "Vidro editorial", descricao: "Verde profundo, brasão suave e contornos translúcidos.", amostra: "bg-gradient-to-r from-[#073b45] via-[#0a5960] to-[#0c6869]", texto: "text-white" },
                { id: 2, nome: "Aurora", descricao: "Degradê luminoso em verde-petróleo e ciano.", amostra: "bg-gradient-to-r from-[#07535a] via-[#13a6a4] to-[#25c7d0]", texto: "text-white" },
                { id: 3, nome: "Cartão flutuante", descricao: "Cartão verde sobre uma base clara e arejada.", amostra: "bg-gradient-to-r from-slate-100 via-white to-teal-50", texto: "text-teal-900" },
                { id: 4, nome: "Painel modular", descricao: "Azul-marinho, grade sutil e acento menta.", amostra: "bg-gradient-to-r from-[#092b3d] via-[#103b55] to-[#14546a]", texto: "text-white" },
                { id: 5, nome: "Institucional claro", descricao: "Superfície clara com tipografia verde e faixa lateral.", amostra: "bg-gradient-to-r from-white via-slate-50 to-teal-50", texto: "text-teal-900" },
              ].map((opcao) => (
                <label key={opcao.id} className={`cursor-pointer rounded-xl border p-3 transition-colors ${opcaoBannerRascunho === opcao.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted/40"}`}>
                  <input
                    type="radio"
                    name="modelo-banner-boas-vindas"
                    className="sr-only"
                    checked={opcaoBannerRascunho === opcao.id}
                    onChange={() => setOpcaoBannerRascunho(opcao.id)}
                    aria-label={String(opcao.id).padStart(2, "0") + " · " + opcao.nome}
                  />
                  <div className={`flex h-16 items-center overflow-hidden rounded-lg border px-3 ${opcao.amostra} ${opcao.texto}`}>
                    <span className={`mr-2 h-8 w-1 rounded-full ${opcao.id === 5 ? "bg-teal-500" : "bg-teal-200"}`} />
                    <span className="min-w-0">
                      <span className="block text-[9px] font-semibold uppercase tracking-[0.12em] opacity-75">Prefeitura Municipal de Cajati</span>
                      <span className="block truncate text-sm font-bold">Bem-vindo, Pablo.</span>
                    </span>
                    <span className="ml-auto hidden h-9 w-9 rounded-full border border-current/20 bg-white/10 sm:block" />
                  </div>
                  <span className="mt-3 block font-medium">{String(opcao.id).padStart(2, "0")} · {opcao.nome}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{opcao.descricao}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">A escolha é compartilhada por todos os usuários do sistema.</p>
              <Button type="button" onClick={() => void salvarBannerBoasVindas()} disabled={salvandoBannerBoasVindas || (!bannerBoasVindasQ.isError && opcaoBannerRascunho === opcaoBannerAtual)}>
                {salvandoBannerBoasVindas ? "Aplicando..." : "Aplicar modelo"}
              </Button>
            </div>
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <div>
              <h4 className="text-base font-semibold">Estrutura de setores e subsetores</h4>
              <p className="text-sm text-muted-foreground">Visualização hierárquica das lotações cadastradas no sistema.</p>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {setores.filter((setor) => !setor.parent_id).map((pai) => {
                const filhos = setores.filter((setor) => setor.parent_id === pai.id);
                return (
                  <div key={pai.id} className="rounded-xl border p-3">
                    <div className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 text-primary" />{pai.nome}</div>
                    {filhos.length > 0 ? (
                      <div className="mt-3 space-y-2 border-l-2 border-muted pl-4">
                        {filhos.map((filho) => {
                          const netos = setores.filter((setor) => setor.parent_id === filho.id);
                          return (
                            <div key={filho.id}>
                              <div className="flex items-center gap-2 text-sm font-medium"><span className="text-muted-foreground">↳</span>{filho.nome}</div>
                              {netos.length > 0 && (
                                <div className="ml-4 mt-1 space-y-1 border-l border-muted pl-3">
                                  {netos.map((neto) => <div key={neto.id} className="text-sm text-muted-foreground">↳ {neto.nome}</div>)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : <p className="mt-2 text-xs text-muted-foreground">Nenhum subsetor vinculado.</p>}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-base font-semibold">Permissões de módulos por setor/lotação</h4>
                <p className="text-sm text-muted-foreground">Configure quais módulos cada lotação pode acessar.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMostrarPermissoesModulos((atual) => !atual)}
                aria-expanded={mostrarPermissoesModulos}
                className="shrink-0"
              >
                {mostrarPermissoesModulos ? "Recolher" : "Gerenciar permissões"}
                <ChevronDown className={`h-4 w-4 transition-transform ${mostrarPermissoesModulos ? "rotate-180" : ""}`} />
              </Button>
            </div>

            {mostrarPermissoesModulos && (
              <div className="space-y-4 border-t pt-4">
                <div className="flex justify-end">
                  <Button type="button" variant="outline" size="sm" onClick={() => void Promise.all([setoresQ.refetch(), permissoesModulosQ.refetch()])} disabled={setoresQ.isFetching || permissoesModulosQ.isFetching}>
                    <RefreshCw className="h-4 w-4" /> Atualizar permissões
                  </Button>
                </div>

                {setoresQ.isLoading || permissoesModulosQ.isLoading ? (
              <div className="rounded-xl border p-6 text-sm text-muted-foreground">Carregando setores e permissões...</div>
            ) : setoresQ.isError || permissoesModulosQ.isError ? (
              <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">
                Não foi possível carregar a matriz de permissões. Verifique se a migração de permissões por setor foi aplicada.
                <div className="mt-2 text-xs">
                  {setoresQ.error instanceof Error ? setoresQ.error.message : permissoesModulosQ.error instanceof Error ? permissoesModulosQ.error.message : ""}
                </div>
              </div>
            ) : setores.length === 0 ? (
              <div className="rounded-xl border p-6 text-sm text-muted-foreground">Nenhum setor ativo foi encontrado.</div>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {setores.map((setor) => {
                  const permissoesDoSetor = permissoesModulos.filter((item) => item.setor_id === setor.id);
                  const ativos = permissoesDoSetor.filter((item) => item.permitido).length;
                  return (
                    <div key={setor.id} className="rounded-xl border bg-card p-4 sm:p-5">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h5 className="font-semibold">{setor.nome}</h5>
                          <p className="text-xs text-muted-foreground">{setor.parent_id ? "Lotação vinculada a " + (setores.find((pai) => pai.id === setor.parent_id)?.nome ?? "setor superior") + " · " : ""}{ativos} de {MODULOS_SETOR.length} módulos liberados</p>
                        </div>
                        {setor.acesso_global && <Badge variant="secondary">Setor de gestão</Badge>}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {MODULOS_SETOR.map((modulo) => {
                          const permissao = permissoesDoSetor.find((item) => item.modulo === modulo.id);
                          const permitido = permissao?.permitido ?? false;
                          const chave = setor.id + ":" + modulo.id;
                          return (
                            <label key={modulo.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/40">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                                checked={permitido}
                                disabled={!permissao || salvandoPermissaoModulo !== null}
                                onChange={(event) => void atualizarPermissaoModulo(setor.id, modulo.id, event.target.checked)}
                                aria-label={modulo.nome + " para " + setor.nome}
                              />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">{modulo.nome}</span>
                                <span className="block text-xs text-muted-foreground">{modulo.descricao}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      {permissoesDoSetor.length < MODULOS_SETOR.length && (
                        <p className="mt-3 text-xs text-destructive">Há permissões ausentes para este setor. Atualize a migração no Supabase antes de configurar.</p>
                      )}
                    </div>
                  );
                })}
              </div>
                )}
              </div>
            )}
          </section>

          <RegrasFeriasAdmin />
        </div>
      )}

      {aba === "atas" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h3 className="text-lg font-semibold">Gestão de Atas de Registro de Preços</h3><p className="text-sm text-muted-foreground">Consulte, importe em lote e exclua atas e seus registros vinculados.</p></div>
            <div className="flex flex-wrap gap-2">
              <ImportacaoLoteAtas />
              <Button variant="outline" onClick={() => void atasQ.refetch()} disabled={atasQ.isFetching}><RefreshCw className="h-4 w-4" /> Atualizar lista</Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar por número, objeto ou situação..." className="pl-9" />
            </div>
            <span className="text-xs text-muted-foreground">{atasFiltradas.length} de {atas.length} ata(s)</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={todasVisiveisSelecionadas} onChange={(e) => setSelecionadas(e.target.checked ? [...new Set([...selecionadas, ...atasFiltradas.map((ata) => ata.id)])] : selecionadas.filter((id) => !atasFiltradas.some((ata) => ata.id === id)))} />
              Selecionar todas as atas exibidas
            </label>
            <Button variant="destructive" size="sm" disabled={!selecionadas.length || selecionadas.length > 100} onClick={() => abrirExclusao(selecionadas)}>
              <Trash2 className="h-4 w-4" /> Excluir selecionadas ({selecionadas.length})
            </Button>
          </div>
          {selecionadas.length > 100 && <p className="text-xs text-destructive">Selecione no máximo 100 atas por operação.</p>}
          {atasQ.isLoading ? (
            <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Carregando atas...</div>
          ) : atasQ.isError ? (
            <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">Não foi possível carregar as atas. {atasQ.error instanceof Error ? atasQ.error.message : ""}</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted text-left">
                  <tr><th className="w-10 p-3"> </th><th className="p-3">Nº da ata</th><th className="p-3">Objeto</th><th className="p-3">Cadastro</th><th className="p-3">Vencimento</th><th className="p-3 text-center">Pedidos vinculados</th><th className="p-3 text-right">Ação</th></tr>
                </thead>
                <tbody>
                  {atasFiltradas.map((ata) => (
                    <tr key={ata.id} className="border-t">
                      <td className="p-3"><input type="checkbox" checked={selecionadas.includes(ata.id)} onChange={() => alternarAta(ata.id)} aria-label={`Selecionar ata ${ata.numero ?? "sem número"}`} /></td>
                      <td className="p-3 font-medium whitespace-nowrap">{ata.numero ?? "Em andamento"}</td>
                      <td className="p-3"><div className="max-w-[440px] truncate" title={ata.objeto}>{ata.objeto}</div></td>
                      <td className="p-3"><Badge variant="secondary">{ata.situacao_cadastro}</Badge></td>
                      <td className="p-3 whitespace-nowrap">{dataBR(ata.data_vencimento)}</td>
                      <td className="p-3 text-center tabular-nums">{ata.pedidos_vinculados}</td>
                      <td className="p-3 text-right"><Button size="sm" variant="destructive" onClick={() => abrirExclusao([ata.id])}><Trash2 className="h-4 w-4" /> Excluir</Button></td>
                    </tr>
                  ))}
                  {atasFiltradas.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Nenhuma ata encontrada.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Dialog open={!!editando} onOpenChange={(open) => !open && setEditando(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Editar usuário</DialogTitle></DialogHeader>
          {editando && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2"><Label>Nome</Label><Input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>E-mail de acesso</Label><Input type="email" value={editando.email} onChange={(e) => setEditando({ ...editando, email: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Setor de lotação *</Label>
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={editando.setor_id} onChange={(e) => setEditando({ ...editando, setor_id: e.target.value })}>
                  <option value="">Selecione...</option>
                  {setores.map((setor) => <option key={setor.id} value={setor.id}>{setor.acesso_global ? setor.nome + " — Acesso geral" : "↳ " + setor.nome}</option>)}
                </select>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">Usuários lotados em Gestão podem consultar dados de todos os setores. Isso não concede, por si só, privilégios de administrador.</p>
              <div className="space-y-2 sm:col-span-2 rounded-xl border p-3">
                <Label>Setores permitidos</Label>
                <p className="text-xs text-muted-foreground">Marque os setores aos quais o usuário poderá alternar. Ao autorizar um setor principal, todos os subsetores ficam liberados automaticamente.</p>
                <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                  {setores.map(setor => <label key={setor.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={setoresAcessoIds.includes(setor.id) || editando.setor_id === setor.id} onChange={e => setSetoresAcessoIds(ids => e.target.checked ? [...new Set([...ids,setor.id])] : ids.filter(id=>id!==setor.id))} />
                    {setor.acesso_global ? setor.nome : (setor.parent_id ? "↳ " : "") + setor.nome}
                  </label>)}
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Nova senha (opcional, mínimo 8 caracteres)</Label><Input type="password" autoComplete="new-password" value={editando.nova_senha} onChange={(e) => setEditando({ ...editando, nova_senha: e.target.value })} placeholder="Deixe em branco para manter a senha atual" /><p className="text-xs text-muted-foreground"><KeyRound className="mr-1 inline h-3 w-3" /> A senha será alterada imediatamente.</p></div>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={editando.chefe_setor} onChange={(e) => setEditando({ ...editando, chefe_setor: e.target.checked })} /> Chefe responsável pelo setor</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editando.admin} onChange={(e) => setEditando({ ...editando, admin: e.target.checked })} /> Administrador do sistema</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editando.suspenso} onChange={(e) => setEditando({ ...editando, suspenso: e.target.checked })} /> Suspender acesso</label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button onClick={() => void aplicarAlteracoes()} disabled={!editando?.setor_id || salvando}>{salvando ? "Salvando..." : "Salvar alterações"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogExclusaoAtas} onOpenChange={(open) => {
        if (!open && !excluindoAtas) {
          setDialogExclusaoAtas(false);
          setSenhaExclusaoAtas("");
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-destructive"><AlertTriangle className="h-5 w-5" /> Confirmar exclusão de atas</DialogTitle></DialogHeader>
          <div className="space-y-4 text-sm">
            <p>Você está prestes a excluir permanentemente <strong>{selecionadas.length} ata(s)</strong>.</p>
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <p className="font-medium text-destructive">Esta operação também apagará {pedidosSelecionados} pedido(s) vinculados, os itens das atas e os registros de anexos. A ação não poderá ser desfeita.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senha-exclusao-atas-admin">Digite sua senha para confirmar</Label>
              <Input id="senha-exclusao-atas-admin" type="password" autoComplete="current-password" value={senhaExclusaoAtas} onChange={(e) => setSenhaExclusaoAtas(e.target.value)} placeholder="Sua senha de acesso" disabled={excluindoAtas} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={excluindoAtas} onClick={() => { setDialogExclusaoAtas(false); setSenhaExclusaoAtas(""); }}>Cancelar</Button>
            <Button variant="destructive" disabled={excluindoAtas || !senhaExclusaoAtas} onClick={() => void confirmarExclusaoAtas()}>
              <Trash2 className="h-4 w-4" /> {excluindoAtas ? "Validando e excluindo..." : "Confirmar exclusão"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
