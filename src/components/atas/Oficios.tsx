import { useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive, ArrowLeft, CalendarClock, CheckCircle2, Clock3, Download, FilePlus2,
  FileText, Flag, Inbox, Mail, Paperclip, Plus, Search, ShieldAlert, X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

type Orgao = "ministerio_publico" | "tribunal_justica" | "outro";
type Status = "pendente_resposta" | "respondido";
type TipoAnexo = "original" | "resposta" | "complementar";
type Processo = {
  id: string;
  setor_id: string;
  orgao: Orgao;
  numero_oficio: string | null;
  numero_processo: string | null;
  remetente_nome: string | null;
  remetente_email: string | null;
  assunto: string | null;
  resumo: string;
  data_recebimento: string;
  data_vencimento: string | null;
  status: Status;
  respondido_em: string | null;
  reiterado: boolean;
  prioridade: boolean;
  processo_origem_id: string | null;
  created_at: string;
};
type Anexo = {
  id: string;
  processo_id: string;
  tipo: TipoAnexo;
  arquivo_nome: string;
  arquivo_caminho: string;
  arquivo_mime_type: string;
  arquivo_tamanho_bytes: number;
  created_at: string;
};
type Filtro = "todos" | "pendentes" | "respondidos" | "arquivados" | "prioridade";

const ORGAOS: Record<Orgao, string> = {
  ministerio_publico: "Ministério Público",
  tribunal_justica: "Tribunal de Justiça",
  outro: "Outro órgão",
};

function hojeLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + dia;
}

function dataBR(valor?: string | null) {
  if (!valor) return "Não informado";
  const parte = valor.slice(0, 10).split("-");
  if (parte.length !== 3) return valor;
  return parte[2] + "/" + parte[1] + "/" + parte[0];
}

function diasAte(data?: string | null) {
  if (!data) return null;
  const [ano, mes, dia] = data.slice(0, 10).split("-").map(Number);
  const prazo = new Date(ano, mes - 1, dia);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((prazo.getTime() - hoje.getTime()) / 86400000);
}

function prazoLabel(data?: string | null) {
  const dias = diasAte(data);
  if (dias === null) return "Prazo não informado";
  if (dias < 0) return "Vencido há " + Math.abs(dias) + (Math.abs(dias) === 1 ? " dia" : " dias");
  if (dias === 0) return "Vence hoje";
  return "Faltam " + dias + (dias === 1 ? " dia" : " dias");
}

function prazoCor(data?: string | null) {
  const dias = diasAte(data);
  if (dias === null) return "text-muted-foreground";
  if (dias <= 3) return "text-destructive";
  if (dias <= 7) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-700 dark:text-emerald-400";
}

function estaArquivado(p: Processo) {
  if (p.status !== "respondido" || !p.respondido_em) return false;
  return Date.now() - new Date(p.respondido_em).getTime() >= 15 * 86400000;
}

function nomeSeguro(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 120) || "arquivo";
}

function tamanhoArquivo(bytes: number) {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
}

export function Oficios({ onVoltar, userId }: { onVoltar: () => void; userId: string }) {
  const qc = useQueryClient();
  const inputAnexoRef = useRef<HTMLInputElement>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [filtroOrgao, setFiltroOrgao] = useState("todos");
  const [busca, setBusca] = useState("");
  const [novoAberto, setNovoAberto] = useState(false);
  const [selecionado, setSelecionado] = useState<Processo | null>(null);
  const [tipoAnexo, setTipoAnexo] = useState<TipoAnexo>("original");
  const [salvando, setSalvando] = useState(false);
  const [resumoEdicao, setResumoEdicao] = useState("");
  const [resumoEmEdicao, setResumoEmEdicao] = useState(false);
  const [form, setForm] = useState({
    orgao: "ministerio_publico" as Orgao,
    numero_oficio: "",
    numero_processo: "",
    remetente_nome: "",
    remetente_email: "",
    assunto: "",
    resumo: "",
    data_recebimento: hojeLocal(),
    data_vencimento: "",
    reiterado: false,
  });

  const processosQ = useQuery({
    queryKey: ["oficios-processos"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("oficios_processos")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Processo[];
    },
    refetchInterval: 60_000,
  });
  const processos = processosQ.data ?? [];

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return processos
      .filter((p) => {
        const arquivado = estaArquivado(p);
        if (filtro === "pendentes" && (p.status !== "pendente_resposta" || arquivado)) return false;
        if (filtro === "respondidos" && (p.status !== "respondido" || arquivado)) return false;
        if (filtro === "arquivados" && !arquivado) return false;
        if (filtro === "prioridade" && (!p.reiterado && !p.prioridade || arquivado || p.status !== "pendente_resposta")) return false;
        if (filtro !== "arquivados" && arquivado) return false;
        if (filtroOrgao !== "todos" && p.orgao !== filtroOrgao) return false;
        if (termo) {
          const alvo = [
            p.numero_oficio, p.numero_processo, p.resumo, p.assunto,
            p.remetente_nome, p.remetente_email, ORGAOS[p.orgao],
          ].join(" ").toLocaleLowerCase("pt-BR");
          if (!alvo.includes(termo)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPriority = a.status === "pendente_resposta" && (a.reiterado || a.prioridade) ? 1 : 0;
        const bPriority = b.status === "pendente_resposta" && (b.reiterado || b.prioridade) ? 1 : 0;
        if (aPriority !== bPriority) return bPriority - aPriority;
        if (a.status !== b.status) return a.status === "pendente_resposta" ? -1 : 1;
        const da = a.data_vencimento ?? "9999-12-31";
        const db = b.data_vencimento ?? "9999-12-31";
        if (da !== db && a.status === "pendente_resposta") return da.localeCompare(db);
        return b.data_recebimento.localeCompare(a.data_recebimento);
      });
  }, [processos, filtro, filtroOrgao, busca]);

  const anexosQ = useQuery({
    queryKey: ["oficios-anexos", selecionado?.id],
    enabled: !!selecionado?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("oficios_anexos")
        .select("*")
        .eq("processo_id", selecionado!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Anexo[];
    },
  });

  const pendentes = processos.filter((p) => p.status === "pendente_resposta");
  const respondidos = processos.filter((p) => p.status === "respondido" && !estaArquivado(p));
  const arquivados = processos.filter(estaArquivado);
  const prioritarios = pendentes.filter((p) => p.reiterado || p.prioridade);

  function limparForm() {
    setForm({
      orgao: "ministerio_publico", numero_oficio: "", numero_processo: "",
      remetente_nome: "", remetente_email: "", assunto: "", resumo: "",
      data_recebimento: hojeLocal(), data_vencimento: "", reiterado: false,
    });
  }

  async function registrarEvento(processoId: string, tipo: string, descricao: string) {
    const { error } = await (supabase as any).from("oficios_eventos").insert({
      processo_id: processoId, tipo, descricao, user_id: userId,
    });
    if (error) throw error;
  }

  async function enviarAnexo(processoId: string, tipo: TipoAnexo, arquivo: File) {
    if (arquivo.size <= 0) throw new Error("O arquivo selecionado está vazio.");
    if (arquivo.size > 30 * 1024 * 1024) throw new Error("O limite por arquivo é de 30 MB.");
    const caminho = "oficios/" + processoId + "/" + tipo + "/" + crypto.randomUUID() + "-" + nomeSeguro(arquivo.name);
    const { error: erroUpload } = await supabase.storage.from("anexos").upload(caminho, arquivo, {
      cacheControl: "3600",
      upsert: false,
      contentType: arquivo.type || "application/octet-stream",
    });
    if (erroUpload) throw erroUpload;
    const { error: erroRegistro } = await (supabase as any).from("oficios_anexos").insert({
      processo_id: processoId,
      tipo,
      arquivo_nome: arquivo.name,
      arquivo_caminho: caminho,
      arquivo_mime_type: arquivo.type || "application/octet-stream",
      arquivo_tamanho_bytes: arquivo.size,
      user_id: userId,
    });
    if (erroRegistro) {
      await supabase.storage.from("anexos").remove([caminho]);
      throw erroRegistro;
    }
    await registrarEvento(processoId, "anexo", (tipo === "resposta" ? "Resposta anexada: " : tipo === "original" ? "Ofício original anexado: " : "Documento complementar anexado: ") + arquivo.name);
  }

  async function criarProcesso(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (salvando) return;
    if (!form.resumo.trim()) {
      toast.error("Informe um breve resumo do que trata o ofício.");
      return;
    }
    setSalvando(true);
    try {
      const { data, error } = await (supabase as any).from("oficios_processos").insert({
        orgao: form.orgao,
        numero_oficio: form.numero_oficio.trim() || null,
        numero_processo: form.numero_processo.trim() || null,
        remetente_nome: form.remetente_nome.trim() || null,
        remetente_email: form.remetente_email.trim().toLowerCase() || null,
        assunto: form.assunto.trim() || null,
        resumo: form.resumo.trim(),
        data_recebimento: form.data_recebimento,
        data_vencimento: form.data_vencimento || null,
        reiterado: form.reiterado,
        prioridade: form.reiterado,
        status: "pendente_resposta",
        created_by: userId,
      }).select("*").single();
      if (error) throw error;
      const id = data.id as string;
      await registrarEvento(id, "cadastro", "Processo cadastrado manualmente.");
      toast.success("Processo cadastrado.");
      setNovoAberto(false);
      limparForm();
      await qc.invalidateQueries({ queryKey: ["oficios-processos"] });
      setSelecionado(data as Processo);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível cadastrar o processo.");
    } finally {
      setSalvando(false);
    }
  }

  async function alterarStatus(novoStatus: Status) {
    if (!selecionado || salvando || selecionado.status === novoStatus) return;
    setSalvando(true);
    try {
      const { error } = await (supabase as any).from("oficios_processos")
        .update({ status: novoStatus, updated_by: userId })
        .eq("id", selecionado.id);
      if (error) throw error;
      await registrarEvento(selecionado.id, "status", novoStatus === "respondido" ? "Ofício marcado como respondido." : "Processo reaberto para resposta.");
      toast.success(novoStatus === "respondido" ? "Ofício marcado como respondido." : "Processo reaberto.");
      await qc.invalidateQueries({ queryKey: ["oficios-processos"] });
      const { data } = await (supabase as any).from("oficios_processos").select("*").eq("id", selecionado.id).single();
      if (data) setSelecionado(data as Processo);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível alterar o status.");
    } finally {
      setSalvando(false);
    }
  }

  async function alterarReiteracao(reiterado: boolean) {
    if (!selecionado || salvando) return;
    setSalvando(true);
    try {
      const { error } = await (supabase as any).from("oficios_processos")
        .update({ reiterado, prioridade: reiterado || selecionado.prioridade, updated_by: userId })
        .eq("id", selecionado.id);
      if (error) throw error;
      await registrarEvento(selecionado.id, "reiteracao", reiterado ? "Processo marcado como reiterado e priorizado." : "Identificação de reiteração removida.");
      await qc.invalidateQueries({ queryKey: ["oficios-processos"] });
      const { data } = await (supabase as any).from("oficios_processos").select("*").eq("id", selecionado.id).single();
      if (data) setSelecionado(data as Processo);
      toast.success(reiterado ? "Processo priorizado." : "Reiteração removida.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível atualizar a prioridade.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarResumo() {
    if (!selecionado || salvando || !resumoEdicao.trim()) return;
    setSalvando(true);
    try {
      const { error } = await (supabase as any).from("oficios_processos")
        .update({ resumo: resumoEdicao.trim(), updated_by: userId })
        .eq("id", selecionado.id);
      if (error) throw error;
      await registrarEvento(selecionado.id, "resumo", "Resumo do processo atualizado.");
      toast.success("Resumo atualizado.");
      setResumoEmEdicao(false);
      await qc.invalidateQueries({ queryKey: ["oficios-processos"] });
      const { data } = await (supabase as any).from("oficios_processos").select("*").eq("id", selecionado.id).single();
      if (data) setSelecionado(data as Processo);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar o resumo.");
    } finally {
      setSalvando(false);
    }
  }

  async function anexarArquivo(arquivo?: File) {
    if (!arquivo || !selecionado || salvando) return;
    setSalvando(true);
    try {
      await enviarAnexo(selecionado.id, tipoAnexo, arquivo);
      toast.success("Anexo salvo no processo.");
      await qc.invalidateQueries({ queryKey: ["oficios-anexos", selecionado.id] });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível anexar o arquivo.");
    } finally {
      setSalvando(false);
      if (inputAnexoRef.current) inputAnexoRef.current.value = "";
    }
  }

  async function abrirAnexo(anexo: Anexo) {
    try {
      const { data, error } = await supabase.storage.from("anexos").createSignedUrl(anexo.arquivo_caminho, 60);
      if (error || !data?.signedUrl) throw error ?? new Error("Não foi possível gerar o link do documento.");
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível abrir o documento.");
    }
  }

  function abrirDetalhes(processo: Processo) {
    setSelecionado(processo);
    setResumoEdicao(processo.resumo);
    setResumoEmEdicao(false);
    setTipoAnexo("original");
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onVoltar} aria-label="Voltar ao painel"><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <div className="app-eyebrow">GESTÃO DE DOCUMENTOS</div>
            <h2 className="app-page-title flex items-center gap-2"><Mail className="h-5 w-5 text-violet-600" /> Ofícios e processos recebidos</h2>
            <p className="text-xs text-muted-foreground">Controle de prazos, respostas, anexos e reiterações.</p>
          </div>
        </div>
        <Button onClick={() => setNovoAberto(true)} className="gap-2"><Plus className="h-4 w-4" /> Novo processo</Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Inbox className="h-4 w-4" />
          <span>Caixa institucional: <strong className="text-foreground">saude@cajati.sp.gov.br</strong></span>
        </div>
        <Badge variant="outline" className="gap-1"><Clock3 className="h-3 w-3" /> Importação automática aguardando configuração IMAP</Badge>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Remetentes previamente identificados: Ministério Público (MPSP) e Tribunal de Justiça (TJSP). A leitura automática será ativada após a configuração segura do servidor de e-mail.
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button type="button" onClick={() => setFiltro("pendentes")} className="rounded-xl border bg-card p-3 text-left transition hover:border-primary/50">
          <div className="text-xs text-muted-foreground">Pendentes</div><div className="mt-1 text-2xl font-semibold tabular-nums">{pendentes.length}</div>
        </button>
        <button type="button" onClick={() => setFiltro("respondidos")} className="rounded-xl border bg-card p-3 text-left transition hover:border-primary/50">
          <div className="text-xs text-muted-foreground">Respondidos</div><div className="mt-1 text-2xl font-semibold tabular-nums">{respondidos.length}</div>
        </button>
        <button type="button" onClick={() => setFiltro("prioridade")} className="rounded-xl border bg-card p-3 text-left transition hover:border-destructive/50">
          <div className="text-xs text-muted-foreground">Prioridade</div><div className="mt-1 text-2xl font-semibold tabular-nums text-destructive">{prioritarios.length}</div>
        </button>
        <button type="button" onClick={() => setFiltro("arquivados")} className="rounded-xl border bg-card p-3 text-left transition hover:border-primary/50">
          <div className="text-xs text-muted-foreground">Arquivados</div><div className="mt-1 text-2xl font-semibold tabular-nums">{arquivados.length}</div>
        </button>
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por ofício, processo, resumo ou remetente..." className="pl-9" />
          </div>
          <Select value={filtroOrgao} onValueChange={setFiltroOrgao}>
            <SelectTrigger className="w-full sm:w-[220px]"><SelectValue placeholder="Todos os órgãos" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os órgãos</SelectItem>
              <SelectItem value="ministerio_publico">Ministério Público</SelectItem>
              <SelectItem value="tribunal_justica">Tribunal de Justiça</SelectItem>
              <SelectItem value="outro">Outros órgãos</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ["todos", "Todos"],
            ["pendentes", "Pendentes"],
            ["respondidos", "Respondidos"],
            ["prioridade", "Prioridade"],
            ["arquivados", "Arquivados"],
          ] as Array<[Filtro, string]>).map(([id, label]) => (
            <Button key={id} size="sm" variant={filtro === id ? "default" : "outline"} onClick={() => setFiltro(id)}>{label}</Button>
          ))}
        </div>

        <div className="overflow-hidden rounded-lg border">
          <div className="hidden grid-cols-[minmax(0,1fr)_180px_150px] items-center gap-3 bg-muted/50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid">
            <span>Ofício e resumo</span><span>Recebimento</span><span className="text-right">Prazo / situação</span>
          </div>
          {processosQ.isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Carregando processos...</div>
          ) : processosQ.isError ? (
            <div className="p-8 text-center text-sm text-destructive">Não foi possível carregar os processos. Verifique se a migração do módulo foi aplicada.</div>
          ) : filtrados.length === 0 ? (
            <div className="p-8 text-center">
              <FileText className="mx-auto h-8 w-8 text-muted-foreground/50" />
              <p className="mt-2 text-sm font-medium">Nenhum processo encontrado</p>
              <p className="mt-1 text-xs text-muted-foreground">Ajuste os filtros ou cadastre um novo processo.</p>
            </div>
          ) : filtrados.map((p) => {
            const arquivado = estaArquivado(p);
            const prioritario = p.reiterado || p.prioridade;
            return (
              <button key={p.id} type="button" onClick={() => abrirDetalhes(p)} className={"grid w-full grid-cols-1 items-center gap-1.5 border-t px-3 py-2.5 text-left transition hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_180px_150px] sm:gap-3 " + (prioritario && !arquivado ? "border-l-4 border-l-destructive bg-destructive/[0.035]" : "border-l-4 border-l-transparent")}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold">{p.numero_oficio ? "Ofício nº " + p.numero_oficio : "Ofício sem numeração"}</span>
                    {p.reiterado && <Badge variant="destructive" className="px-1.5 py-0 text-[9px]">REITERADO</Badge>}
                    {prioritario && !p.reiterado && <Badge variant="destructive" className="px-1.5 py-0 text-[9px]">PRIORIDADE</Badge>}
                    {arquivado && <Badge variant="secondary" className="px-1.5 py-0 text-[9px]">ARQUIVADO</Badge>}
                    {p.status === "respondido" && !arquivado && <Badge className="bg-emerald-600 px-1.5 py-0 text-[9px] hover:bg-emerald-600">RESPONDIDO</Badge>}
                    {p.status === "pendente_resposta" && <Badge variant="outline" className="border-amber-500/50 px-1.5 py-0 text-[9px] text-amber-700 dark:text-amber-400">PENDENTE DE RESPOSTA</Badge>}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-medium text-foreground">{p.resumo}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-muted-foreground">
                    <span>{ORGAOS[p.orgao]}</span>
                    {p.remetente_email && <span>· {p.remetente_email}</span>}
                    {p.numero_processo && <span>· Processo {p.numero_processo}</span>}
                  </div>
                </div>
                <div className="text-[11px] text-muted-foreground sm:block">
                  <span className="sm:hidden">Recebido: </span>{dataBR(p.data_recebimento)}
                </div>
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  {p.status === "pendente_resposta" ? (
                    <span className={"text-xs font-semibold " + prazoCor(p.data_vencimento)}>{prazoLabel(p.data_vencimento)}</span>
                  ) : (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Respondido em {dataBR(p.respondido_em)}</span>
                  )}
                  <span className="text-muted-foreground">›</span>
                </div>
              </button>
            );
          })}
        </div>
        <div className="text-[10px] text-muted-foreground">Os processos respondidos são arquivados automaticamente após 15 dias do registro da resposta. O histórico e os anexos são preservados.</div>
      </div>

      <Dialog open={novoAberto} onOpenChange={setNovoAberto}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo processo recebido</DialogTitle>
            <DialogDescription>Cadastre os dados principais do ofício. O arquivo original poderá ser anexado depois, nos detalhes do processo.</DialogDescription>
          </DialogHeader>
          <form onSubmit={criarProcesso} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Órgão remetente</Label>
                <Select value={form.orgao} onValueChange={(v) => setForm((f) => ({ ...f, orgao: v as Orgao }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ministerio_publico">Ministério Público</SelectItem>
                    <SelectItem value="tribunal_justica">Tribunal de Justiça</SelectItem>
                    <SelectItem value="outro">Outro órgão</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5"><Label>Número do ofício</Label><Input value={form.numero_oficio} onChange={(e) => setForm((f) => ({ ...f, numero_oficio: e.target.value }))} placeholder="Ex.: 125/2026" /></div>
              <div className="space-y-1.5"><Label>Número do processo judicial</Label><Input value={form.numero_processo} onChange={(e) => setForm((f) => ({ ...f, numero_processo: e.target.value }))} placeholder="Opcional" /></div>
              <div className="space-y-1.5"><Label>Nome do remetente / unidade</Label><Input value={form.remetente_nome} onChange={(e) => setForm((f) => ({ ...f, remetente_nome: e.target.value }))} placeholder="Promotoria, Vara, gabinete..." /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>E-mail do remetente</Label><Input type="email" value={form.remetente_email} onChange={(e) => setForm((f) => ({ ...f, remetente_email: e.target.value }))} placeholder="remetente@orgao.gov.br" /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Assunto do e-mail ou documento</Label><Input value={form.assunto} onChange={(e) => setForm((f) => ({ ...f, assunto: e.target.value }))} placeholder="Assunto original" /></div>
              <div className="space-y-1.5"><Label>Data de recebimento</Label><Input type="date" required value={form.data_recebimento} onChange={(e) => setForm((f) => ({ ...f, data_recebimento: e.target.value }))} /></div>
              <div className="space-y-1.5"><Label>Data de vencimento</Label><Input type="date" value={form.data_vencimento} onChange={(e) => setForm((f) => ({ ...f, data_vencimento: e.target.value }))} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Resumo breve <span className="text-destructive">*</span></Label><Textarea required rows={2} value={form.resumo} onChange={(e) => setForm((f) => ({ ...f, resumo: e.target.value }))} placeholder="Ex.: Sobre paciente Mariana; fornecimento de medicamento; solicitação de prontuário..." /></div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm">
              <input type="checkbox" checked={form.reiterado} onChange={(e) => setForm((f) => ({ ...f, reiterado: e.target.checked }))} className="h-4 w-4 accent-destructive" />
              <span><strong>Processo reiterado</strong><span className="block text-xs text-muted-foreground">Será marcado como prioridade e aparecerá no início da lista.</span></span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setNovoAberto(false); limparForm(); }}>Cancelar</Button>
              <Button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Cadastrar processo"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selecionado} onOpenChange={(open) => { if (!open) { setSelecionado(null); setResumoEmEdicao(false); } }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          {selecionado && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle>{selecionado.numero_oficio ? "Ofício nº " + selecionado.numero_oficio : "Processo recebido"}</DialogTitle>
                  {selecionado.reiterado && <Badge variant="destructive">REITERADO · PRIORIDADE</Badge>}
                  {estaArquivado(selecionado) && <Badge variant="secondary">ARQUIVADO</Badge>}
                </div>
                <DialogDescription>{ORGAOS[selecionado.orgao]} · Recebido em {dataBR(selecionado.data_recebimento)}</DialogDescription>
              </DialogHeader>

              <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                <div><div className="text-[10px] uppercase text-muted-foreground">Vencimento</div><div className={"mt-1 text-lg font-semibold " + prazoCor(selecionado.data_vencimento)}>{selecionado.data_vencimento ? dataBR(selecionado.data_vencimento) : "Não informado"}</div>{selecionado.status === "pendente_resposta" && <div className={"text-xs font-semibold " + prazoCor(selecionado.data_vencimento)}>{prazoLabel(selecionado.data_vencimento)}</div>}</div>
                <div><div className="text-[10px] uppercase text-muted-foreground">Status</div><div className="mt-1">{selecionado.status === "respondido" ? <Badge className="bg-emerald-600 hover:bg-emerald-600">Respondido</Badge> : <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400">Pendente de resposta</Badge>}</div>{selecionado.respondido_em && <div className="mt-1 text-xs text-muted-foreground">Respondido em {new Date(selecionado.respondido_em).toLocaleString("pt-BR")}</div>}</div>
                {selecionado.numero_processo && <div className="sm:col-span-2"><div className="text-[10px] uppercase text-muted-foreground">Processo judicial</div><div className="text-sm">{selecionado.numero_processo}</div></div>}
                {selecionado.remetente_nome && <div><div className="text-[10px] uppercase text-muted-foreground">Remetente</div><div className="text-sm">{selecionado.remetente_nome}</div></div>}
                {selecionado.remetente_email && <div><div className="text-[10px] uppercase text-muted-foreground">E-mail</div><div className="break-all text-sm">{selecionado.remetente_email}</div></div>}
                {selecionado.assunto && <div className="sm:col-span-2"><div className="text-[10px] uppercase text-muted-foreground">Assunto</div><div className="text-sm">{selecionado.assunto}</div></div>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2"><Label>Resumo do processo</Label>{!resumoEmEdicao && <Button size="sm" variant="ghost" onClick={() => { setResumoEdicao(selecionado.resumo); setResumoEmEdicao(true); }}>Editar</Button>}</div>
                {resumoEmEdicao ? <div className="space-y-2"><Textarea rows={3} value={resumoEdicao} onChange={(e) => setResumoEdicao(e.target.value)} /><div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => setResumoEmEdicao(false)}>Cancelar</Button><Button size="sm" onClick={salvarResumo} disabled={salvando}>Salvar resumo</Button></div></div> : <p className="rounded-lg bg-muted/50 p-3 text-sm">{selecionado.resumo}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selecionado.reiterado} onChange={(e) => alterarReiteracao(e.target.checked)} disabled={salvando} className="h-4 w-4 accent-destructive" />
                  <span className="font-medium">Marcar como reiterado</span>
                </label>
                {selecionado.reiterado && <Badge variant="destructive">Prioridade automática</Badge>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between"><Label className="flex items-center gap-2"><Paperclip className="h-4 w-4" /> Documentos anexados</Label><span className="text-xs text-muted-foreground">{anexosQ.data?.length ?? 0} arquivo(s)</span></div>
                {anexosQ.isLoading ? <p className="text-xs text-muted-foreground">Carregando anexos...</p> : (anexosQ.data ?? []).length === 0 ? <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">Nenhum documento anexado até o momento.</p> : (
                  <div className="divide-y rounded-lg border">
                    {(anexosQ.data ?? []).map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-muted-foreground" /><div className="min-w-0"><div className="truncate text-sm font-medium">{a.arquivo_nome}</div><div className="text-[10px] text-muted-foreground">{a.tipo === "original" ? "Ofício original" : a.tipo === "resposta" ? "Resposta" : "Complementar"} · {tamanhoArquivo(a.arquivo_tamanho_bytes)}</div></div></div>
                        <Button size="sm" variant="ghost" onClick={() => abrirAnexo(a)}><Download className="h-4 w-4" /><span className="sr-only">Abrir anexo</span></Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select value={tipoAnexo} onValueChange={(v) => setTipoAnexo(v as TipoAnexo)}>
                    <SelectTrigger className="sm:w-[190px]"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="original">Ofício original</SelectItem><SelectItem value="resposta">Resposta</SelectItem><SelectItem value="complementar">Complementar</SelectItem></SelectContent>
                  </Select>
                  <input ref={inputAnexoRef} type="file" className="hidden" onChange={(e) => anexarArquivo(e.target.files?.[0])} />
                  <Button variant="outline" className="gap-2" onClick={() => inputAnexoRef.current?.click()} disabled={salvando}><FilePlus2 className="h-4 w-4" /> Anexar documento</Button>
                </div>
              </div>

              <div className="rounded-lg border p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4" /> Controle de resposta</div>
                <p className="mb-3 text-xs text-muted-foreground">Ao marcar como respondido, o sistema registra data e hora e mantém o processo na lista por mais 15 dias. O arquivo da resposta é opcional.</p>
                <div className="flex flex-wrap gap-2">
                  {selecionado.status === "pendente_resposta" ? (
                    <Button onClick={() => alterarStatus("respondido")} disabled={salvando} className="gap-2"><CheckCircle2 className="h-4 w-4" /> Marcar como respondido</Button>
                  ) : (
                    <Button variant="outline" onClick={() => alterarStatus("pendente_resposta")} disabled={salvando} className="gap-2"><Clock3 className="h-4 w-4" /> Reabrir como pendente</Button>
                  )}
                  {selecionado.status === "respondido" && <Badge variant="outline" className="self-center">{estaArquivado(selecionado) ? "Arquivado automaticamente" : "Arquivamento em 15 dias"}</Badge>}
                </div>
              </div>
              <DialogFooter><Button variant="outline" onClick={() => setSelecionado(null)}>Fechar</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
