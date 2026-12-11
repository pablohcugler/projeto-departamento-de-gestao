import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowLeft, ClipboardList, Plus, Search, Pencil, Download, History, ShieldAlert } from "lucide-react";

type Status = "Registrada" | "Em apuração" | "Encaminhada" | "Concluída" | "Arquivada";
type Tipo =
  | "Ausência/Falta"
  | "Atraso"
  | "Saída antecipada"
  | "Acidente/Incidente no trabalho"
  | "Conflito/Desentendimento"
  | "Descumprimento de procedimento"
  | "Dano/Perda de patrimônio"
  | "Outro";

type Intercorrencia = {
  id: string;
  servidor_nome: string;
  matricula: string | null;
  cargo: string | null;
  lotacao: string | null;
  data_ocorrencia: string;
  horario: string | null;
  tipo: Tipo;
  local: string | null;
  relato: string;
  providencias: string | null;
  status: Status;
  created_by: string | null;
  created_at: string;
  updated_by: string | null;
  updated_at: string;
};

type Historico = {
  id: string;
  intercorrencia_id: string;
  acao: string;
  ator: string | null;
  created_at: string;
};

const TIPOS: Tipo[] = [
  "Ausência/Falta",
  "Atraso",
  "Saída antecipada",
  "Acidente/Incidente no trabalho",
  "Conflito/Desentendimento",
  "Descumprimento de procedimento",
  "Dano/Perda de patrimônio",
  "Outro",
];
const STATUS: Status[] = ["Registrada", "Em apuração", "Encaminhada", "Concluída", "Arquivada"];
const hoje = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const dataBR = (v: string | null) => v ? new Date(v.slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR") : "—";
const dataHoraBR = (v: string) => new Date(v).toLocaleString("pt-BR");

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

export function RegistroIntercorrenciaRH({ userId, onVoltar }: { userId: string; onVoltar: () => void }) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("Todos");
  const [filtroTipo, setFiltroTipo] = useState("Todos");
  const [dialogAberto, setDialogAberto] = useState(false);
  const [registroEditando, setRegistroEditando] = useState<Intercorrencia | null>(null);
  const [historicoId, setHistoricoId] = useState<string | null>(null);
  const [historicoDialogAberto, setHistoricoDialogAberto] = useState(false);
  const [servidorNome, setServidorNome] = useState("");
  const [matricula, setMatricula] = useState("");
  const [cargo, setCargo] = useState("");
  const [lotacao, setLotacao] = useState("");
  const [dataOcorrencia, setDataOcorrencia] = useState(hoje());
  const [horario, setHorario] = useState("");
  const [tipo, setTipo] = useState<Tipo>("Outro");
  const [local, setLocal] = useState("");
  const [relato, setRelato] = useState("");
  const [providencias, setProvidencias] = useState("");
  const [status, setStatus] = useState<Status>("Registrada");
  const [salvando, setSalvando] = useState(false);

  const registrosQ = useQuery({
    queryKey: ["rh-intercorrencias"],
    queryFn: async () => {
      const { data, error } = await supabase.from("gestao_rh_intercorrencias").select("*").order("data_ocorrencia", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Intercorrencia[];
    },
  });

  const historicoQ = useQuery({
    queryKey: ["rh-intercorrencias-historico", historicoId],
    queryFn: async () => {
      if (!historicoId) return [];
      const { data, error } = await supabase.from("gestao_rh_intercorrencias_historico").select("id,intercorrencia_id,acao,ator,created_at").eq("intercorrencia_id", historicoId).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Historico[];
    },
    enabled: !!historicoId && historicoDialogAberto,
  });

  const registros = registrosQ.data ?? [];
  const filtrados = useMemo(() => registros.filter((r) => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    const buscaOk = !termo || [r.servidor_nome, r.matricula ?? "", r.cargo ?? "", r.lotacao ?? "", r.relato, r.tipo].some((v) => v.toLocaleLowerCase("pt-BR").includes(termo));
    const statusOk = filtroStatus === "Todos" || r.status === filtroStatus;
    const tipoOk = filtroTipo === "Todos" || r.tipo === filtroTipo;
    return buscaOk && statusOk && tipoOk;
  }), [registros, busca, filtroStatus, filtroTipo]);

  function abrirNovo() {
    setRegistroEditando(null);
    setServidorNome("");
    setMatricula("");
    setCargo("");
    setLotacao("");
    setDataOcorrencia(hoje());
    setHorario("");
    setTipo("Outro");
    setLocal("");
    setRelato("");
    setProvidencias("");
    setStatus("Registrada");
    setHistoricoId(null);
    setHistoricoDialogAberto(false);
    setDialogAberto(true);
  }

  function abrirEdicao(registro: Intercorrencia) {
    setRegistroEditando(registro);
    setServidorNome(registro.servidor_nome);
    setMatricula(registro.matricula ?? "");
    setCargo(registro.cargo ?? "");
    setLotacao(registro.lotacao ?? "");
    setDataOcorrencia(registro.data_ocorrencia);
    setHorario(registro.horario ?? "");
    setTipo(registro.tipo);
    setLocal(registro.local ?? "");
    setRelato(registro.relato);
    setProvidencias(registro.providencias ?? "");
    setStatus(registro.status);
    setHistoricoId(null);
    setHistoricoDialogAberto(false);
    setDialogAberto(true);
  }

  async function salvar() {
    if (!servidorNome.trim()) return toast.error("Informe o nome do servidor envolvido.");
    if (!dataOcorrencia || !relato.trim()) return toast.error("Informe a data e a descrição objetiva da intercorrência.");
    setSalvando(true);
    try {
      const payload = {
        servidor_nome: servidorNome.trim(),
        matricula: matricula.trim() || null,
        cargo: cargo.trim() || null,
        lotacao: lotacao.trim() || null,
        data_ocorrencia: dataOcorrencia,
        horario: horario || null,
        tipo,
        local: local.trim() || null,
        relato: relato.trim(),
        providencias: providencias.trim() || null,
        status,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      };
      const { error } = registroEditando
        ? await supabase.from("gestao_rh_intercorrencias").update(payload).eq("id", registroEditando.id)
        : await supabase.from("gestao_rh_intercorrencias").insert({ ...payload, created_by: userId });
      if (error) throw error;
      toast.success(registroEditando ? "Registro atualizado." : "Intercorrência registrada.");
      setDialogAberto(false);
      await qc.invalidateQueries({ queryKey: ["rh-intercorrencias"] });
      if (registroEditando) await qc.invalidateQueries({ queryKey: ["rh-intercorrencias-historico", registroEditando.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o registro.");
    } finally {
      setSalvando(false);
    }
  }

  function exportar() {
    const linhas = [
      ["Data", "Horário", "Servidor", "Matrícula", "Cargo", "Lotação", "Tipo", "Local", "Relato", "Providências", "Situação"],
      ...filtrados.map((r) => [dataBR(r.data_ocorrencia), r.horario ?? "", r.servidor_nome, r.matricula ?? "", r.cargo ?? "", r.lotacao ?? "", r.tipo, r.local ?? "", r.relato, r.providencias ?? "", r.status]),
    ];
    baixarCsv("Registro_Intercorrencias_RH_" + hoje() + ".csv", linhas);
    toast.success("Relatório exportado em CSV, compatível com Excel.");
  }

  const carregando = registrosQ.isLoading;
  if (carregando) return <div className="p-8 text-sm text-muted-foreground">Carregando registros de intercorrência...</div>;
  if (registrosQ.isError) return <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Não foi possível carregar os registros. {registrosQ.error instanceof Error ? registrosQ.error.message : ""}</div>;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Button variant="ghost" onClick={onVoltar} className="-ml-3 mb-2"><ArrowLeft className="h-4 w-4" /> Voltar ao painel</Button>
        <h1 className="text-2xl font-bold tracking-tight">Registro de Intercorrência</h1>
        <p className="text-sm text-muted-foreground">Recursos Humanos · registros internos e acompanhamento de providências</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={exportar} disabled={!filtrados.length}><Download className="h-4 w-4" /> Exportar relatório</Button>
        <Button onClick={abrirNovo}><Plus className="h-4 w-4" /> Nova intercorrência</Button>
      </div>
    </div>

    <div className="flex items-start gap-3 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/20 dark:text-amber-100">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
      <p>Registros restritos ao setor de Recursos Humanos e à administração autorizada. Descreva fatos de maneira objetiva e inclua somente informações necessárias ao tratamento da ocorrência. Evite dados pessoais sensíveis que não sejam indispensáveis.</p>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Registros exibidos</div><div className="mt-1 text-2xl font-bold">{registros.length}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Em apuração</div><div className="mt-1 text-2xl font-bold">{registros.filter((r) => r.status === "Em apuração").length}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Encaminhadas</div><div className="mt-1 text-2xl font-bold">{registros.filter((r) => r.status === "Encaminhada").length}</div></div>
    </div>

    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Histórico de intercorrências</h2>
        <div className="flex flex-wrap gap-2">
          <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar servidor, matrícula ou relato..." value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}><option>Todos</option>{STATUS.map((x) => <option key={x}>{x}</option>)}</select>
          <select className="h-10 max-w-[220px] rounded-md border bg-background px-3 text-sm" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}><option>Todos</option>{TIPOS.map((x) => <option key={x}>{x}</option>)}</select>
        </div>
      </div>

      {filtrados.length === 0 ? <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma intercorrência encontrada para os filtros selecionados.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-3">Data</th><th className="p-3">Servidor</th><th className="p-3">Tipo</th><th className="p-3">Relato</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th></tr></thead>
        <tbody>{filtrados.map((r) => <tr key={r.id} className="border-b last:border-0">
          <td className="p-3 whitespace-nowrap">{dataBR(r.data_ocorrencia)}{r.horario && <div className="text-xs text-muted-foreground">{r.horario}</div>}</td>
          <td className="p-3"><div className="font-medium">{r.servidor_nome}</div><div className="text-xs text-muted-foreground">{r.matricula ? "Matrícula " + r.matricula : ""}{r.lotacao ? (r.matricula ? " · " : "") + r.lotacao : ""}</div></td>
          <td className="p-3">{r.tipo}</td>
          <td className="max-w-[360px] p-3"><p className="line-clamp-2">{r.relato}</p></td>
          <td className="p-3"><Badge variant={r.status === "Concluída" ? "secondary" : r.status === "Arquivada" ? "outline" : r.status === "Em apuração" ? "destructive" : "default"}>{r.status}</Badge></td>
          <td className="p-3"><div className="flex justify-end gap-1"><Button size="icon" variant="ghost" onClick={() => { setHistoricoId(r.id); setHistoricoDialogAberto(true); }} title="Ver histórico"><History className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => abrirEdicao(r)} title="Editar registro"><Pencil className="h-4 w-4" /></Button></div></td>
        </tr>)}</tbody>
      </table></div>}
    </section>

    <Dialog open={dialogAberto} onOpenChange={setDialogAberto}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>{registroEditando ? "Editar intercorrência" : "Registrar intercorrência"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label>Nome do servidor envolvido *</Label><Input value={servidorNome} onChange={(e) => setServidorNome(e.target.value)} /></div>
          <div className="space-y-1"><Label>Matrícula</Label><Input value={matricula} onChange={(e) => setMatricula(e.target.value)} /></div>
          <div className="space-y-1"><Label>Cargo / função</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} /></div>
          <div className="space-y-1"><Label>Lotação / setor</Label><Input value={lotacao} onChange={(e) => setLotacao(e.target.value)} /></div>
          <div className="space-y-1"><Label>Tipo de intercorrência *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>{TIPOS.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="space-y-1"><Label>Data da ocorrência *</Label><Input type="date" value={dataOcorrencia} onChange={(e) => setDataOcorrencia(e.target.value)} /></div>
          <div className="space-y-1"><Label>Horário</Label><Input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Local da ocorrência</Label><Input value={local} onChange={(e) => setLocal(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Descrição objetiva dos fatos *</Label><Textarea rows={5} value={relato} onChange={(e) => setRelato(e.target.value)} placeholder="Registre o que ocorreu, com data, contexto e fatos observáveis." /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Providências / encaminhamentos</Label><Textarea rows={3} value={providencias} onChange={(e) => setProvidencias(e.target.value)} placeholder="Informe medidas adotadas ou encaminhamentos realizados." /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Situação</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUS.map((x) => <option key={x}>{x}</option>)}</select></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setDialogAberto(false)}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar registro"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={historicoDialogAberto} onOpenChange={(open) => { setHistoricoDialogAberto(open); if (!open) setHistoricoId(null); }}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Histórico de alterações</DialogTitle></DialogHeader>
        {historicoQ.isLoading ? <p className="text-sm text-muted-foreground">Carregando histórico...</p> : historicoQ.isError ? <p className="text-sm text-destructive">Não foi possível carregar o histórico.</p> : (historicoQ.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma alteração registrada.</p> : <div className="space-y-2">{historicoQ.data?.map((h) => <div key={h.id} className="rounded-lg border p-3"><div className="font-medium">{h.acao === "INSERT" ? "Registro criado" : "Registro atualizado"}</div><div className="text-xs text-muted-foreground">{dataHoraBR(h.created_at)} · Usuário: {h.ator ?? "Não identificado"}</div></div>)}</div>}
      </DialogContent>
    </Dialog>
  </div>;
}
