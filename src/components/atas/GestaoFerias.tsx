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
import { ArrowLeft, CalendarDays, Plus, Search, Users, Clock3, CheckCircle2, AlertTriangle, Pencil, Trash2 } from "lucide-react";

type Servidor = {
  id: string; nome: string; matricula: string | null; cargo: string | null;
  setor_id: string; motorista: boolean; ativo: boolean; observacoes: string | null;
};
type Ferias = {
  id: string; servidor_id: string; periodo_aquisitivo_inicio: string | null;
  periodo_aquisitivo_fim: string | null; dias_direito: number; inicio: string;
  fim: string; dias_gozo: number; status: string; observacoes: string | null;
};
type Setor = { id: string; nome: string };
const STATUS = ["Planejada", "Aprovada", "Em andamento", "Concluída", "Cancelada"] as const;
const dataBR = (v: string | null) => v ? new Date(v + "T12:00:00").toLocaleDateString("pt-BR") : "—";
const hojeISO = () => new Date().toLocaleDateString("en-CA");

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
  const [setorId, setSetorId] = useState("");
  const [motorista, setMotorista] = useState(false);
  const [observacoesServidor, setObservacoesServidor] = useState("");
  const [servidorId, setServidorId] = useState("");
  const [aquisitivoInicio, setAquisitivoInicio] = useState("");
  const [aquisitivoFim, setAquisitivoFim] = useState("");
  const [diasDireito, setDiasDireito] = useState("30");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [status, setStatus] = useState("Planejada");
  const [observacoes, setObservacoes] = useState("");
  const [salvando, setSalvando] = useState(false);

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
      const { data, error } = await supabase.from("servidores_ferias").select("*").eq("ativo", true).order("nome");
      if (error) throw error;
      return data as Servidor[];
    },
  });
  const feriasQ = useQuery({
    queryKey: ["ferias-registros"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ferias_servidores").select("*").order("inicio", { ascending: false });
      if (error) throw error;
      return data as Ferias[];
    },
  });
  const setorAtual = setoresQ.data?.find((s) => s.id === perfilQ.data?.setor_id);
  const transporteSanitario = setorAtual?.nome.trim().toLocaleLowerCase("pt-BR") === "transporte sanitário";
  const servidores = servidoresQ.data ?? [];
  const ferias = feriasQ.data ?? [];
  const setores = setoresQ.data ?? [];
  const filtrados = useMemo(() => servidores.filter((s) => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return !termo || [s.nome, s.matricula ?? "", s.cargo ?? ""].some((v) => v.toLocaleLowerCase("pt-BR").includes(termo));
  }), [servidores, busca]);
  const feriasVisiveis = useMemo(() => ferias.filter((f) => {
    const correspondeStatus = statusFiltro === "Todas" || f.status === statusFiltro;
    const servidor = servidores.find((s) => s.id === f.servidor_id);
    return correspondeStatus && !!servidor;
  }), [ferias, servidores, statusFiltro]);
  const hoje = hojeISO();
  const emFerias = ferias.filter((f) => f.status !== "Cancelada" && f.inicio <= hoje && f.fim >= hoje).length;
  const proximas = ferias.filter((f) => f.status !== "Cancelada" && f.inicio > hoje).length;
  const diasProgramados = ferias.filter((f) => f.status !== "Cancelada").reduce((total, f) => total + Number(f.dias_gozo || 0), 0);

  function abrirServidor(item?: Servidor) {
    setServidorEditando(item ?? null);
    setNome(item?.nome ?? "");
    setMatricula(item?.matricula ?? "");
    setCargo(item?.cargo ?? "");
    setSetorId(item?.setor_id ?? (transporteSanitario ? perfilQ.data?.setor_id ?? "" : setores[0]?.id ?? ""));
    setMotorista(item?.motorista ?? transporteSanitario);
    setObservacoesServidor(item?.observacoes ?? "");
    setServidorDialog(true);
  }
  function abrirFerias(item?: Ferias, servidorPadrao?: string) {
    setFeriasEditando(item ?? null);
    setServidorId(item?.servidor_id ?? servidorPadrao ?? servidores[0]?.id ?? "");
    setAquisitivoInicio(item?.periodo_aquisitivo_inicio ?? "");
    setAquisitivoFim(item?.periodo_aquisitivo_fim ?? "");
    setDiasDireito(String(item?.dias_direito ?? 30));
    setInicio(item?.inicio ?? "");
    setFim(item?.fim ?? "");
    setStatus(item?.status ?? "Planejada");
    setObservacoes(item?.observacoes ?? "");
    setFeriasDialog(true);
  }
  async function salvarServidor() {
    if (!nome.trim() || !setorId) return toast.error("Informe o nome e a lotação do servidor.");
    if (transporteSanitario && !motorista) return toast.error("A lotação Transporte Sanitário permite cadastrar somente motoristas.");
    setSalvando(true);
    try {
      const payload = { nome: nome.trim(), matricula: matricula.trim() || null, cargo: cargo.trim() || null, setor_id: setorId, motorista, observacoes: observacoesServidor.trim() || null };
      const { error } = servidorEditando
        ? await supabase.from("servidores_ferias").update(payload).eq("id", servidorEditando.id)
        : await supabase.from("servidores_ferias").insert(payload);
      if (error) throw error;
      toast.success(servidorEditando ? "Cadastro atualizado." : "Servidor cadastrado.");
      setServidorDialog(false);
      await qc.invalidateQueries({ queryKey: ["ferias-servidores"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar o servidor."); }
    finally { setSalvando(false); }
  }
  async function salvarFerias() {
    if (!servidorId || !inicio || !fim || fim < inicio) return toast.error("Informe o servidor e um período válido.");
    if (Number(diasDireito) < 1 || Number(diasDireito) > 60) return toast.error("Informe a quantidade de dias de direito.");
    const conflito = ferias.some((f) => f.id !== feriasEditando?.id && f.servidor_id === servidorId && f.status !== "Cancelada" && status !== "Cancelada" && inicio <= f.fim && fim >= f.inicio);
    if (conflito) return toast.error("Já existe férias ou programação sobreposta para este servidor.");
    setSalvando(true);
    try {
      const payload = {
        servidor_id: servidorId,
        periodo_aquisitivo_inicio: aquisitivoInicio || null,
        periodo_aquisitivo_fim: aquisitivoFim || null,
        dias_direito: Number(diasDireito),
        inicio, fim, status,
        observacoes: observacoes.trim() || null,
      };
      const { error } = feriasEditando
        ? await supabase.from("ferias_servidores").update(payload).eq("id", feriasEditando.id)
        : await supabase.from("ferias_servidores").insert(payload);
      if (error) throw error;
      toast.success(feriasEditando ? "Programação atualizada." : "Férias programadas.");
      setFeriasDialog(false);
      await qc.invalidateQueries({ queryKey: ["ferias-registros"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar as férias."); }
    finally { setSalvando(false); }
  }
  async function excluirFerias(item: Ferias) {
    if (!window.confirm("Excluir esta programação de férias?")) return;
    const { error } = await supabase.from("ferias_servidores").delete().eq("id", item.id);
    if (error) return toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["ferias-registros"] });
    toast.success("Programação excluída.");
  }

  const carregando = perfilQ.isLoading || setoresQ.isLoading || servidoresQ.isLoading || feriasQ.isLoading;
  if (carregando) return <div className="p-8 text-sm text-muted-foreground">Carregando Gestão de Férias...</div>;
  if (servidoresQ.isError || feriasQ.isError || setoresQ.isError) return <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Não foi possível carregar a Gestão de Férias. {String(servidoresQ.error?.message ?? feriasQ.error?.message ?? setoresQ.error?.message ?? "")}</div>;

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><Button variant="ghost" onClick={onVoltar} className="-ml-3 mb-2"><ArrowLeft className="h-4 w-4" /> Voltar ao painel</Button><h1 className="text-2xl font-bold tracking-tight">Gestão de Férias</h1><p className="text-sm text-muted-foreground">{transporteSanitario ? "Transporte Sanitário · visualização restrita aos motoristas" : "Cadastro e programação de férias dos servidores da Secretaria Municipal de Saúde"}</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={() => abrirServidor()}><Users className="h-4 w-4" /> Novo servidor</Button><Button onClick={() => abrirFerias()} disabled={!servidores.length}><Plus className="h-4 w-4" /> Programar férias</Button></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Servidores cadastrados</div><div className="mt-1 text-2xl font-bold">{servidores.length}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Em férias hoje</div><div className="mt-1 text-2xl font-bold">{emFerias}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Próximas programações</div><div className="mt-1 text-2xl font-bold">{proximas}</div></div>
      <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Dias programados</div><div className="mt-1 text-2xl font-bold">{diasProgramados}</div></div>
    </div>
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Servidores e períodos de férias</h2><div className="flex flex-wrap gap-2"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar servidor..." value={busca} onChange={(e) => setBusca(e.target.value)} /></div><select className="h-10 rounded-md border bg-background px-3 text-sm" value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)}>{["Todas", ...STATUS].map((v) => <option key={v}>{v}</option>)}</select></div></div>
      {filtrados.length === 0 ? <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum servidor cadastrado. Use “Novo servidor” para iniciar o cadastro.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="p-3">Servidor</th><th className="p-3">Lotação</th><th className="p-3">Períodos</th><th className="p-3">Próximo início</th><th className="p-3 text-right">Ações</th></tr></thead><tbody>{filtrados.map((s) => {
        const registros = feriasVisiveis.filter((f) => f.servidor_id === s.id).sort((a,b) => a.inicio.localeCompare(b.inicio));
        const proxima = registros.find((f) => f.status !== "Cancelada" && f.fim >= hoje);
        const setor = setores.find((x) => x.id === s.setor_id)?.nome ?? "—";
        return <tr key={s.id} className="border-b last:border-0"><td className="p-3"><div className="font-semibold">{s.nome}</div><div className="text-xs text-muted-foreground">{s.cargo ?? (s.motorista ? "Motorista" : "Cargo não informado")} {s.matricula ? "· Matrícula " + s.matricula : ""}</div></td><td className="p-3">{setor}{s.motorista && <Badge className="ml-2" variant="secondary">Motorista</Badge>}</td><td className="p-3">{registros.length} registro(s)</td><td className="p-3">{proxima ? <div>{dataBR(proxima.inicio)} <span className="text-xs text-muted-foreground">até {dataBR(proxima.fim)}</span><div className="text-xs text-muted-foreground">{proxima.status}</div></div> : "—"}</td><td className="p-3"><div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => abrirFerias(undefined, s.id)}><CalendarDays className="h-4 w-4" /> Férias</Button><Button size="icon" variant="ghost" onClick={() => abrirServidor(s)} aria-label="Editar servidor"><Pencil className="h-4 w-4" /></Button></div></td></tr>;
      })}</tbody></table></div>}
    </section>
    <section className="space-y-3 rounded-xl border bg-card p-4"><h2 className="font-semibold">Programações registradas</h2>{feriasVisiveis.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma programação para os filtros selecionados.</p> : <div className="space-y-2">{feriasVisiveis.map((f) => { const s = servidores.find((x) => x.id === f.servidor_id); return <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><div className="font-medium">{s?.nome ?? "Servidor"}</div><div className="text-sm text-muted-foreground">{dataBR(f.inicio)} a {dataBR(f.fim)} · {f.dias_gozo} dia(s) · Direito: {f.dias_direito} dias</div>{f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim && <div className="text-xs text-muted-foreground">Aquisitivo: {dataBR(f.periodo_aquisitivo_inicio)} a {dataBR(f.periodo_aquisitivo_fim)}</div>}{f.observacoes && <div className="mt-1 text-xs text-muted-foreground">{f.observacoes}</div>}</div><div className="flex items-center gap-2"><Badge variant={f.status === "Cancelada" ? "destructive" : f.status === "Concluída" ? "secondary" : f.status === "Aprovada" ? "default" : "outline"}>{f.status}</Badge><Button size="icon" variant="ghost" onClick={() => abrirFerias(f)} aria-label="Editar férias"><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => void excluirFerias(f)} aria-label="Excluir férias"><Trash2 className="h-4 w-4" /></Button></div></div>; })}</div>}</section>
    <Dialog open={servidorDialog} onOpenChange={setServidorDialog}><DialogContent><DialogHeader><DialogTitle>{servidorEditando ? "Editar servidor" : "Cadastrar servidor"}</DialogTitle></DialogHeader><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1 sm:col-span-2"><Label>Nome completo</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} /></div><div className="space-y-1"><Label>Matrícula</Label><Input value={matricula} onChange={(e) => setMatricula(e.target.value)} /></div><div className="space-y-1"><Label>Cargo</Label><Input value={cargo} onChange={(e) => setCargo(e.target.value)} /></div><div className="space-y-1 sm:col-span-2"><Label>Lotação</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={setorId} onChange={(e) => setSetorId(e.target.value)} disabled={transporteSanitario}>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div><label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={motorista} onChange={(e) => setMotorista(e.target.checked)} disabled={transporteSanitario} /> Motorista</label><div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea value={observacoesServidor} onChange={(e) => setObservacoesServidor(e.target.value)} /></div></div><DialogFooter><Button variant="outline" onClick={() => setServidorDialog(false)}>Cancelar</Button><Button onClick={() => void salvarServidor()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar servidor"}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={feriasDialog} onOpenChange={setFeriasDialog}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{feriasEditando ? "Editar programação" : "Programar férias"}</DialogTitle></DialogHeader><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1 sm:col-span-2"><Label>Servidor</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={servidorId} onChange={(e) => setServidorId(e.target.value)}>{servidores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div><div className="space-y-1"><Label>Início do período aquisitivo</Label><Input type="date" value={aquisitivoInicio} onChange={(e) => setAquisitivoInicio(e.target.value)} /></div><div className="space-y-1"><Label>Fim do período aquisitivo</Label><Input type="date" value={aquisitivoFim} onChange={(e) => setAquisitivoFim(e.target.value)} /></div><div className="space-y-1"><Label>Dias de direito</Label><Input type="number" min="1" max="60" value={diasDireito} onChange={(e) => setDiasDireito(e.target.value)} /></div><div className="space-y-1"><Label>Situação</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUS.map((v) => <option key={v}>{v}</option>)}</select></div><div className="space-y-1"><Label>Início das férias</Label><Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></div><div className="space-y-1"><Label>Fim das férias</Label><Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></div><div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} /></div></div><DialogFooter><Button variant="outline" onClick={() => setFeriasDialog(false)}>Cancelar</Button><Button onClick={() => void salvarFerias()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar férias"}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
