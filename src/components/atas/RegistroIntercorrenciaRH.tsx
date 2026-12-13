import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import { peopleDatabase as supabase } from "@/lib/people-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { BancoHorasRH } from "./BancoHorasRH";
import { ArrowLeft, Plus, Search, Pencil, Download, CheckCircle2, XCircle, Clock3, Users, LockKeyhole, Link2, Building2, ShieldAlert, Wallet, RotateCcw } from "lucide-react";

type Setor = { id: string; nome: string; parent_id: string | null; acesso_global: boolean; ativo: boolean };
type Servidor = { id: string; nome_completo: string; cpf: string; matricula: string | null; data_admissao: string; funcao: string; setor_id: string; ativo: boolean };
type Registro = {
  id: string; servidor_id: string; setor_id: string; competencia: string;
  tipo: "Esquecimento" | "Reposição" | "Horas a compensar"; data_referencia: string;
  horario: string | null; hora_entrada: string | null; hora_saida: string | null;
  justificativa: string; minutos_calculados: number; natureza_horas: string;
  status_conferencia: "Pendente de conferência" | "Conferido" | "Não aceito";
  justificativa_nao_aceite: string | null; conferido_em: string | null;
  servidor_comunicado: boolean; servidor_comunicado_em: string | null; created_at: string;
};
type Fechamento = { setor_id: string; competencia: string; encerrada: boolean; encerrada_por: string | null; encerrada_em: string | null };

const mesAtual = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; };
const dataBR = (v: string | null) => v ? new Date(v.slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR") : "—";
const dataHoraBR = (v: string | null) => v ? new Date(v).toLocaleString("pt-BR") : "—";
const digitos = (v: string) => v.replace(/\D/g, "");
const cpfBR = (v: string) => digitos(v).length === 11 ? digitos(v).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : v;
const tempo = (m: number) => Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "min";
const statusCss = (status: Registro["status_conferencia"]) => status === "Conferido"
  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
  : status === "Não aceito"
    ? "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
    : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200";

function cpfValido(value: string) {
  const cpf = digitos(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (base: string, peso: number) => {
    let total = 0;
    for (let i = 0; i < base.length; i++) total += Number(base[i]) * (peso - i);
    const digito = (total * 10) % 11;
    return digito === 10 ? 0 : digito;
  };
  return calc(cpf.slice(0, 9), 10) === Number(cpf[9]) && calc(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

function pdfLinha(page: PDFPage, texto: string, x: number, y: number, maxWidth: number, font: PDFFont, size = 8) {
  const words = String(texto ?? "—").replace(/\s+/g, " ").split(" ");
  let line = "";
  let cy = y;
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
      page.drawText(line, { x, y: cy, font, size, color: rgb(0.12, 0.16, 0.22) });
      cy -= 12;
      line = word;
    } else line = candidate;
  }
  if (line) page.drawText(line, { x, y: cy, font, size, color: rgb(0.12, 0.16, 0.22) });
  return cy - 14;
}

export function RegistroIntercorrenciaRH({ userId, onVoltar }: { userId: string; onVoltar: () => void }) {
  const qc = useQueryClient();
  const [competencia, setCompetencia] = useState(mesAtual());
  const [abaRh, setAbaRh] = useState<"unidades" | "servidores">("unidades");
  const [busca, setBusca] = useState("");
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [recusa, setRecusa] = useState("");
  const [mostrarRecusa, setMostrarRecusa] = useState(false);
  const [unidadeAbertaRh, setUnidadeAbertaRh] = useState<string | null>(null);
  const [reaberturaAlvo, setReaberturaAlvo] = useState<{ setorId: string; nome: string; competencia: string; labelCompetencia: string } | null>(null);
  const [justificativaReabertura, setJustificativaReabertura] = useState("");
  const [reabrindoCompetencia, setReabrindoCompetencia] = useState(false);
  const [servidorHistoricoId, setServidorHistoricoId] = useState<string | null>(null);
  const [abaBancoHoras, setAbaBancoHoras] = useState(false);
  const [dialogServidor, setDialogServidor] = useState(false);
  const [servidorEditando, setServidorEditando] = useState<Servidor | null>(null);
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [matricula, setMatricula] = useState("");
  const [admissao, setAdmissao] = useState("");
  const [funcao, setFuncao] = useState("");
  const [lotacao, setLotacao] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  const perfilQ = useQuery({
    queryKey: ["rh-intercorrencias-perfil", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_profiles").select("setor_id").eq("user_id", userId).single();
      if (error) throw error; return data;
    },
  });
  const setoresQ = useQuery({
    queryKey: ["rh-intercorrencias-setores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("setores").select("id,nome,parent_id,acesso_global,ativo").eq("ativo", true).order("nome");
      if (error) throw error; return data as Setor[];
    },
  });
  const setores = setoresQ.data ?? [];
  const setorAtual = setores.find((s) => s.id === perfilQ.data?.setor_id);
  const isRh = setorAtual?.nome === "RH - Recursos Humanos";
  const raizGestao = setores.find((s) => s.nome === "Gestão");
  const raizAtencao = setores.find((s) => s.nome === "Atenção Primária");
  // Todas as lotações ativas podem usar o módulo. Gestão e Atenção Primária são
  // apenas nós organizadores; RH e as unidades operacionais entram na lista.
  const unidades = setores
    .filter((s) => s.id !== raizGestao?.id && s.id !== raizAtencao?.id)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const servidoresQ = useQuery({
    queryKey: ["rh-intercorrencias-servidores", isRh, setorAtual?.id],
    queryFn: async () => {
      let q = supabase.from("gestao_rh_servidores").select("*").order("nome_completo");
      if (!isRh && setorAtual?.id) q = q.eq("setor_id", setorAtual.id);
      const { data, error } = await q; if (error) throw error; return data as Servidor[];
    },
    enabled: !!setorAtual,
  });
  const registrosQ = useQuery({
    queryKey: ["rh-intercorrencias-registros", competencia, isRh, setorAtual?.id],
    queryFn: async () => {
      let q = supabase.from("gestao_rh_intercorrencias_externas").select("*").eq("competencia", competencia);
      if (!isRh && setorAtual?.id) q = q.eq("setor_id", setorAtual.id);
      const { data, error } = await q.order("data_referencia").order("created_at");
      if (error) throw error; return data as Registro[];
    },
    enabled: !!setorAtual,
  });
  const fechamentosQ = useQuery({
    queryKey: ["rh-intercorrencias-fechamentos", competencia, isRh, setorAtual?.id],
    queryFn: async () => {
      let q = supabase.from("gestao_rh_competencias").select("*").eq("competencia", competencia);
      if (!isRh && setorAtual?.id) q = q.eq("setor_id", setorAtual.id);
      const { data, error } = await q;
      if (error) throw error; return data as Fechamento[];
    },
    enabled: !!setorAtual,
  });

  const servidores = servidoresQ.data ?? [];
  const registros = registrosQ.data ?? [];
  const fechamentos = fechamentosQ.data ?? [];
  const daUnidade = registros.filter((r) => r.setor_id === setorAtual?.id);
  const servidorHistorico = servidores.find((s) => s.id === servidorHistoricoId) ?? null;
  const registrosDoServidor = servidorHistoricoId
    ? daUnidade.filter((r) => r.servidor_id === servidorHistoricoId)
    : [];
  const fechamentoAtual = fechamentos.some((f) => f.setor_id === setorAtual?.id && f.encerrada);
  const pendentes = daUnidade.filter((r) => r.status_conferencia === "Pendente de conferência").length;
  const comunicar = daUnidade.filter((r) => r.status_conferencia === "Não aceito" && !r.servidor_comunicado).length;
  const podeEncerrar = pendentes === 0 && comunicar === 0;
  const porUnidade = useMemo(() => {
    const map = new Map<string, Registro[]>();
    registros.forEach((r) => map.set(r.setor_id, [...(map.get(r.setor_id) ?? []), r]));
    return map;
  }, [registros]);
  const servidoresFiltrados = useMemo(() => {
    const termoBusca = busca.trim().toLocaleLowerCase("pt-BR");
    return servidores.filter((s) => !termoBusca || [s.nome_completo, s.cpf, s.matricula ?? "", s.funcao].some((v) => v.toLocaleLowerCase("pt-BR").includes(termoBusca)));
  }, [servidores, busca]);

  function abrirServidor(item?: Servidor) {
    setServidorEditando(item ?? null);
    setNome(item?.nome_completo ?? "");
    setCpf(item?.cpf ?? "");
    setMatricula(item?.matricula ?? "");
    setAdmissao(item?.data_admissao ?? "");
    setFuncao(item?.funcao ?? "");
    setLotacao(item?.setor_id ?? unidades[0]?.id ?? "");
    setAtivo(item?.ativo ?? true);
    setDialogServidor(true);
  }

  async function salvarServidor() {
    const cpfLimpo = digitos(cpf);
    if (!nome.trim() || !cpfValido(cpfLimpo) || !admissao || !funcao.trim() || !lotacao) {
      return void toast.error("Informe nome, CPF válido, data de admissão, função e lotação.");
    }
    if (!unidades.some((u) => u.id === lotacao)) return void toast.error("Selecione uma unidade da Atenção Primária.");
    setSalvando(true);
    try {
      const dados = {
        nome_completo: nome.trim().toLocaleUpperCase("pt-BR"),
        cpf: cpfLimpo,
        matricula: matricula.trim() || null,
        data_admissao: admissao,
        funcao: funcao.trim(),
        setor_id: lotacao,
        ativo,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      };
      const { error } = servidorEditando
        ? await supabase.from("gestao_rh_servidores").update(dados).eq("id", servidorEditando.id)
        : await supabase.from("gestao_rh_servidores").insert({ ...dados, created_by: userId });
      if (error) throw error;
      toast.success(servidorEditando ? "Cadastro atualizado." : "Servidor cadastrado.");
      setDialogServidor(false);
      await qc.invalidateQueries({ queryKey: ["rh-intercorrencias-servidores"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o servidor.");
    } finally { setSalvando(false); }
  }

  async function conferir(aceita: boolean) {
    if (!registro) return;
    if (!window.confirm(aceita
      ? "Confirma que as informações deste registro estão corretas?"
      : "Confirma o não aceite? Você deverá informar o servidor sobre esta decisão.")) return;
    if (!aceita && recusa.trim().length < 10) return void toast.error("Informe uma justificativa de pelo menos 10 caracteres.");
    const { error } = await supabase.rpc("gestao_rh_conferir_intercorrencia", {
      p_registro_id: registro.id, p_aceita: aceita, p_justificativa: aceita ? null : recusa.trim(),
    });
    if (error) return void toast.error(error.message);
    toast.success(aceita ? "Registro conferido." : "Não aceite registrado. Comunique o servidor.");
    setRegistro(null); setRecusa(""); setMostrarRecusa(false);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["rh-intercorrencias-registros"] }),
      qc.invalidateQueries({ queryKey: ["rh-intercorrencias-fechamentos"] }),
    ]);
  }

  async function marcarComunicado(item: Registro) {
    const { error } = await supabase.rpc("gestao_rh_marcar_servidor_comunicado", { p_registro_id: item.id });
    if (error) return void toast.error(error.message);
    toast.success("Comunicação ao servidor registrada.");
    setRegistro(null);
    await qc.invalidateQueries({ queryKey: ["rh-intercorrencias-registros"] });
  }

  async function confirmarReaberturaCompetencia() {
    if (!reaberturaAlvo || !isRh) return;
    const justificativa = justificativaReabertura.trim();
    if (justificativa.length < 10) return void toast.error("Informe uma justificativa com pelo menos 10 caracteres.");

    setReabrindoCompetencia(true);
    try {
      const { error } = await supabase.rpc("gestao_rh_reabrir_competencia", {
        p_setor_id: reaberturaAlvo.setorId,
        p_competencia: reaberturaAlvo.competencia,
        p_justificativa: justificativa,
      });
      if (error) throw error;
      toast.success(`Competência de ${reaberturaAlvo.labelCompetencia} reaberta para ${reaberturaAlvo.nome}.`);
      setReaberturaAlvo(null);
      setJustificativaReabertura("");
      await qc.invalidateQueries({ queryKey: ["rh-intercorrencias-fechamentos"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível reabrir a competência.");
    } finally {
      setReabrindoCompetencia(false);
    }
  }

  async function encerrarCompetencia() {
    if (!setorAtual) return;
    if (!window.confirm("Confirma o encerramento da competência " + new Date(competencia + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) + " da unidade " + setorAtual.nome + "? Novos registros dessa competência serão bloqueados.")) return;
    const { error } = await supabase.rpc("gestao_rh_encerrar_competencia", { p_competencia: competencia });
    if (error) return void toast.error(error.message);
    toast.success("Competência encerrada.");
    await qc.invalidateQueries({ queryKey: ["rh-intercorrencias-fechamentos"] });
  }

  async function gerarPdf(setorId?: string) {
    const registrosPdf = setorId ? registros.filter((r) => r.setor_id === setorId) : registros;
    if (!registrosPdf.length) return void toast.error("Não existem registros nesta competência.");
    const ids = [...new Set(registrosPdf.map((r) => r.setor_id))];
    if (!ids.every((id) => fechamentos.some((f) => f.setor_id === id && f.encerrada))) {
      return void toast.error("Aguarde o encerramento das conferências das unidades selecionadas.");
    }
    setGerandoPdf(true);
    try {
      const pdf = await PDFDocument.create();
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      let page = pdf.addPage([595, 842]);
      let y = 800;
      const cabecalho = () => {
        page.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: rgb(0.09, 0.20, 0.37) });
        page.drawText("PREFEITURA MUNICIPAL DE CAJATI · SECRETARIA MUNICIPAL DE SAÚDE", { x: 32, y: 817, size: 8.5, font: bold, color: rgb(1, 1, 1) });
        page.drawText("RELATÓRIO DE INTERCORRÊNCIAS · " + new Date(competencia + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }).toUpperCase(), { x: 32, y: 798, size: 10, font: bold, color: rgb(0.86, 0.92, 1) });
        y = 755;
      };
      cabecalho();
      const nomeServidor = (id: string) => servidores.find((s) => s.id === id)?.nome_completo ?? "Servidor não identificado";
      const nomeUnidade = (id: string) => unidades.find((u) => u.id === id)?.nome ?? "Unidade";
      const ordenados = registrosPdf.slice().sort((a, b) =>
        nomeUnidade(a.setor_id).localeCompare(nomeUnidade(b.setor_id), "pt-BR") ||
        nomeServidor(a.servidor_id).localeCompare(nomeServidor(b.servidor_id), "pt-BR") ||
        a.tipo.localeCompare(b.tipo, "pt-BR") ||
        a.data_referencia.localeCompare(b.data_referencia),
      );
      let grupoAtual = "";
      let eventoAtual = "";
      for (const r of ordenados) {
        if (y < 170) {
          page = pdf.addPage([595, 842]);
          cabecalho();
          grupoAtual = "";
          eventoAtual = "";
        }
        const grupo = r.setor_id + ":" + r.servidor_id;
        if (grupo !== grupoAtual) {
          const tituloGrupo = nomeUnidade(r.setor_id).toLocaleUpperCase("pt-BR") + " · " + nomeServidor(r.servidor_id);
          page.drawRectangle({ x: 28, y: y - 17, width: 539, height: 21, color: rgb(0.92, 0.95, 0.98) });
          page.drawText(tituloGrupo.slice(0, 100), { x: 36, y: y - 10, size: 8, font: bold, color: rgb(0.1, 0.18, 0.29) });
          y -= 32;
          grupoAtual = grupo;
          eventoAtual = "";
        }
        if (r.tipo !== eventoAtual) {
          page.drawText("EVENTO · " + r.tipo.toLocaleUpperCase("pt-BR"), { x: 36, y, size: 8, font: bold, color: rgb(0.05, 0.42, 0.45) });
          y -= 16;
          eventoAtual = r.tipo;
        }
        const horarios = r.tipo === "Esquecimento" ? "Horário: " + (r.horario ?? "—") : "Intervalo: " + (r.hora_entrada ?? "—") + " às " + (r.hora_saida ?? "—") + " · Total: " + tempo(r.minutos_calculados);
        y = pdfLinha(page, "Data: " + dataBR(r.data_referencia) + " · " + horarios, 42, y, 510, regular) - 1;
        y = pdfLinha(page, "Justificativa: " + r.justificativa, 42, y, 510, regular) - 1;
        y = pdfLinha(page, "Conferência: " + r.status_conferencia + (r.justificativa_nao_aceite ? " · Motivo: " + r.justificativa_nao_aceite : ""), 42, y, 510, regular) - 3;
      }
      const bytes = await pdf.save();
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const a = document.createElement("a");
      const unidadeSelecionada = setorId ? nomeUnidade(setorId).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "_") : null;
      a.href = url;
      a.download = unidadeSelecionada ? "Intercorrencias_" + unidadeSelecionada + "_" + competencia + ".pdf" : "Intercorrencias_RH_" + competencia + ".pdf";
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      toast.success(setorId ? "PDF da unidade gerado." : "PDF único da competência gerado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
    } finally { setGerandoPdf(false); }
  }

  async function copiarLinkPublico() {
    const url = window.location.origin + "/intercorrencia-publica";
    try { await navigator.clipboard.writeText(url); toast.success("Link público copiado."); }
    catch { toast.info(url); }
  }

  const labelCompetencia = new Date(competencia + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const carregando = perfilQ.isLoading || setoresQ.isLoading || servidoresQ.isLoading || registrosQ.isLoading || fechamentosQ.isLoading;
  if (carregando) return <div className="p-8 text-sm text-muted-foreground">Carregando Registro de Intercorrência...</div>;
  if (perfilQ.isError || setoresQ.isError || servidoresQ.isError || registrosQ.isError || fechamentosQ.isError) {
    return <div className="rounded-xl border border-destructive/30 p-5 text-sm text-destructive">Não foi possível carregar o módulo. {String(perfilQ.error?.message ?? setoresQ.error?.message ?? servidoresQ.error?.message ?? registrosQ.error?.message ?? fechamentosQ.error?.message ?? "")}</div>;
  }
  if (!setorAtual) return <div className="rounded-xl border p-6 text-sm">Não foi possível identificar a lotação do usuário.</div>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <Button variant="ghost" onClick={onVoltar} className="-ml-3 mb-2"><ArrowLeft className="h-4 w-4"/> Voltar ao painel</Button>
        <div className="app-eyebrow">RECURSOS HUMANOS · CONFERÊNCIA DE INTERCORRÊNCIAS</div>
        <h1 className="text-2xl font-bold tracking-tight">{isRh ? "RH - Recursos Humanos" : setorAtual.nome}</h1>
        <p className="text-sm text-muted-foreground">{isRh ? "Conferência mensal das unidades e cadastro mestre de servidores." : "Conferência dos registros externos enviados pelos servidores desta unidade."}</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1"><Label>Competência</Label><Input type="month" value={competencia.slice(0, 7)} onChange={(e) => e.target.value && setCompetencia(e.target.value + "-01")} className="w-48"/></div>
        <Button variant="outline" onClick={copiarLinkPublico}><Link2 className="h-4 w-4"/> Link público</Button>
      </div>
    </div>

    {isRh ? <>
      <div className="flex flex-wrap gap-2">
        <Button variant={abaRh === "unidades" ? "default" : "outline"} onClick={() => setAbaRh("unidades")}><Building2 className="h-4 w-4"/> Conferência por unidade</Button>
        <Button variant={abaRh === "servidores" ? "default" : "outline"} onClick={() => setAbaRh("servidores")}><Users className="h-4 w-4"/> Cadastro de servidores</Button>
      </div>
      {abaRh === "unidades" ? <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Unidades com acesso ao módulo</div><div className="mt-1 text-2xl font-bold">{unidades.length}</div></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Registros na competência</div><div className="mt-1 text-2xl font-bold">{registros.length}</div></div>
          <div className="rounded-xl border bg-card p-4"><div className="text-sm text-muted-foreground">Pendentes</div><div className="mt-1 text-2xl font-bold">{registros.filter((r) => r.status_conferencia === "Pendente de conferência").length}</div></div>
        </div>
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Conferência das unidades</h2><p className="text-sm text-muted-foreground">Competência: {labelCompetencia}</p></div>
            <Button onClick={() => void gerarPdf()} disabled={gerandoPdf || !registros.length || ![...new Set(registros.map((r) => r.setor_id))].every((id) => fechamentos.some((f) => f.setor_id === id && f.encerrada))}><Download className="h-4 w-4"/>{gerandoPdf ? "Gerando PDF..." : "Gerar PDF da competência"}</Button>
          </div>
          <div className="space-y-2">
            {unidades.map((u) => {
              const lista = porUnidade.get(u.id) ?? [];
              const fechada = fechamentos.some((f) => f.setor_id === u.id && f.encerrada);
              const pend = lista.filter((r) => r.status_conferencia === "Pendente de conferência").length;
              const rejeitados = lista.filter((r) => r.status_conferencia === "Não aceito").length;
              return <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div><div className="font-semibold">{u.nome}</div><div className="text-xs text-muted-foreground">{lista.length} registro(s) · {pend} pendente(s) · {rejeitados} não aceito(s)</div></div>
                <div className="flex flex-wrap items-center gap-2">
                  {fechada ? <Badge className="border-emerald-300 bg-emerald-50 text-emerald-800"><CheckCircle2 className="mr-1 h-3 w-3"/> Conferido</Badge> : <Badge className="border-amber-300 bg-amber-50 text-amber-900"><Clock3 className="mr-1 h-3 w-3"/> Pendente de conferência</Badge>}
                  {rejeitados > 0 && <Badge variant="destructive">{rejeitados} não aceito(s)</Badge>}
                  <Button size="sm" variant="outline" disabled={!fechada} onClick={() => setUnidadeAbertaRh(u.id)}>Abrir registros</Button>
                  {isRh && fechada && <Button size="sm" variant="outline" onClick={() => {
                    setJustificativaReabertura("");
                    setReaberturaAlvo({ setorId: u.id, nome: u.nome, competencia, labelCompetencia });
                  }}><RotateCcw className="h-3.5 w-3.5"/> Reabrir competência</Button>}
                </div>
              </div>;
            })}
          </div>
        </section>
        <Dialog open={!!reaberturaAlvo} onOpenChange={(open) => {
          if (!open && !reabrindoCompetencia) {
            setReaberturaAlvo(null);
            setJustificativaReabertura("");
          }
        }}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader><DialogTitle>Reabrir competência</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Reabrir {reaberturaAlvo?.labelCompetencia} para {reaberturaAlvo?.nome} permitirá novos registros e conferências dessa unidade.
              </p>
              <div className="space-y-1.5">
                <Label>Justificativa da reabertura *</Label>
                <Textarea rows={3} maxLength={1000} value={justificativaReabertura} onChange={(event) => setJustificativaReabertura(event.target.value)} placeholder="Explique por que esta competência precisa ser reaberta..."/>
                <p className="text-right text-xs text-muted-foreground">{justificativaReabertura.length}/1.000 caracteres (mínimo 10)</p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setReaberturaAlvo(null);
                setJustificativaReabertura("");
              }} disabled={reabrindoCompetencia}>Cancelar</Button>
              <Button onClick={() => void confirmarReaberturaCompetencia()} disabled={reabrindoCompetencia || justificativaReabertura.trim().length < 10}>
                <RotateCcw className="h-4 w-4"/>{reabrindoCompetencia ? "Reabrindo..." : "Confirmar reabertura"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!unidadeAbertaRh} onOpenChange={(open) => !open && setUnidadeAbertaRh(null)}>
          <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{unidades.find((u) => u.id === unidadeAbertaRh)?.nome} · {labelCompetencia}</DialogTitle>
            </DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">{registros.filter((r) => r.setor_id === unidadeAbertaRh).length} intercorrência(s), agrupadas por servidor e evento</p>
              <Button size="sm" variant="outline" onClick={() => unidadeAbertaRh && void gerarPdf(unidadeAbertaRh)} disabled={gerandoPdf || !registros.some((r) => r.setor_id === unidadeAbertaRh)}>
                <Download className="h-4 w-4"/>{gerandoPdf ? "Gerando PDF..." : "Gerar PDF da unidade"}
              </Button>
            </div>
            <div className="space-y-4">
              {[...new Set(registros.filter((r) => r.setor_id === unidadeAbertaRh).map((r) => r.servidor_id))]
                .map((servidorId) => {
                  const nomeServidor = servidores.find((s) => s.id === servidorId)?.nome_completo ?? "Servidor não identificado";
                  const itensServidor = registros.filter((r) => r.setor_id === unidadeAbertaRh && r.servidor_id === servidorId);
                  const tipos: Registro["tipo"][] = ["Esquecimento", "Reposição", "Horas a compensar"];
                  const gruposEvento = tipos.map((tipo) => ({ tipo, itens: itensServidor.filter((r) => r.tipo === tipo) })).filter((g) => g.itens.length > 0);
                  return <section key={servidorId} className="overflow-hidden rounded-xl border">
                    <div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
                      <h3 className="text-sm font-semibold">{nomeServidor}</h3>
                      <span className="text-xs text-muted-foreground">{itensServidor.length} evento(s)</span>
                    </div>
                    <div className="divide-y">
                      {gruposEvento.map((evento) => <div key={evento.tipo}>
                        <h4 className="bg-muted/20 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{evento.tipo}</h4>
                        <ul className="divide-y">
                          {evento.itens.sort((a, b) => a.data_referencia.localeCompare(b.data_referencia)).map((r) => {
                            const horario = r.tipo === "Esquecimento" ? "Horário " + (r.horario ?? "—") : (r.hora_entrada ?? "—") + " às " + (r.hora_saida ?? "—") + " · " + tempo(r.minutos_calculados);
                            return <li key={r.id} className="space-y-1.5 px-4 py-3 text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{dataBR(r.data_referencia)} · {horario}</span><Badge className={statusCss(r.status_conferencia)}>{r.status_conferencia}</Badge></div>
                              <p className="whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{r.justificativa}</p>
                              {r.justificativa_nao_aceite && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900">Não aceito: {r.justificativa_nao_aceite}</p>}
                              {r.status_conferencia === "Não aceito" && <p className="text-[11px] text-muted-foreground">Servidor comunicado: {r.servidor_comunicado ? "Sim" : "Pendente"}</p>}
                            </li>;
                          })}
                        </ul>
                      </div>)}
                    </div>
                  </section>;
                })}
              {!registros.some((r) => r.setor_id === unidadeAbertaRh) && <p className="text-sm text-muted-foreground">A unidade encerrou a competência sem registros externos.</p>}
            </div>
          </DialogContent>
        </Dialog>
      </> : <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Cadastro mestre de servidores</h2><p className="text-sm text-muted-foreground">Nome em caixa alta, CPF, matrícula, admissão, função e lotação.</p></div><Button onClick={() => abrirServidor()}><Plus className="h-4 w-4"/> Novo servidor</Button></div>
        <div className="relative max-w-md"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/><Input className="pl-9" placeholder="Buscar nome, CPF ou matrícula..." value={busca} onChange={(e) => setBusca(e.target.value)}/></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="p-3">Nome completo</th><th className="p-3">CPF</th><th className="p-3">Matrícula</th><th className="p-3">Admissão</th><th className="p-3">Função</th><th className="p-3">Lotação</th><th className="p-3">Situação</th><th></th></tr></thead><tbody>{servidoresFiltrados.map((s) => <tr key={s.id} className="border-b last:border-0"><td className="p-3 font-medium">{s.nome_completo}</td><td className="p-3">{cpfBR(s.cpf)}</td><td className="p-3">{s.matricula ?? "—"}</td><td className="p-3">{dataBR(s.data_admissao)}</td><td className="p-3">{s.funcao}</td><td className="p-3">{setores.find((x) => x.id === s.setor_id)?.nome ?? "—"}</td><td className="p-3"><Badge variant={s.ativo ? "default" : "outline"}>{s.ativo ? "Ativo" : "Inativo"}</Badge></td><td className="p-3"><Button size="sm" variant="outline" onClick={() => abrirServidor(s)}><Pencil className="h-4 w-4"/> Editar</Button></td></tr>)}</tbody></table></div>
        {servidoresFiltrados.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum servidor cadastrado.</p>}
      </section>}
    </> : abaBancoHoras ? <BancoHorasRH setorId={setorAtual.id} setorNome={setorAtual.nome} onVoltar={() => setAbaBancoHoras(false)} /> : <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border/60 bg-card px-4 py-3"><div className="text-xs font-medium text-muted-foreground">Registros na competência</div><div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{daUnidade.length}</div></div>
        <div className="rounded-xl border border-border/60 bg-card px-4 py-3"><div className="text-xs font-medium text-muted-foreground">Pendentes</div><div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{pendentes}</div></div>
        <div className="rounded-xl border border-border/60 bg-card px-4 py-3"><div className="text-xs font-medium text-muted-foreground">Conferidos</div><div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{daUnidade.filter((r) => r.status_conferencia === "Conferido").length}</div></div>
      </div>
      <section className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Intercorrências da unidade</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Selecione o nome do servidor para consultar todos os registros dele nesta competência.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="h-9 rounded-lg px-3" onClick={() => setAbaBancoHoras(true)}><Wallet className="h-3.5 w-3.5"/> Banco de horas</Button>
            {fechamentoAtual && <Badge className="border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"><LockKeyhole className="mr-1 h-3 w-3"/> Competência encerrada</Badge>}
            <Button size="sm" className="h-9 rounded-lg px-3" onClick={() => void encerrarCompetencia()} disabled={fechamentoAtual || !podeEncerrar}><LockKeyhole className="h-3.5 w-3.5"/> Encerrar competência</Button>
          </div>
        </div>

        {daUnidade.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium">Nenhuma intercorrência registrada</p>
            <p className="mt-1 text-xs text-muted-foreground">Não há lançamentos para esta unidade nesta competência.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {daUnidade.map((r) => {
              const servidor = servidores.find((s) => s.id === r.servidor_id);
              const horarioResumo = r.tipo === "Esquecimento"
                ? "Horário " + (r.horario ?? "—")
                : (r.hora_entrada ?? "") + " às " + (r.hora_saida ?? "") + " · " + tempo(r.minutos_calculados);
              return (
                <div
                  key={r.id}
                  className={[
                    "grid grid-cols-1 items-center gap-2 border-l-2 px-4 py-2 transition-colors sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5",
                    r.status_conferencia === "Conferido"
                      ? "border-l-emerald-400 bg-emerald-50/70 hover:bg-emerald-50 dark:border-l-emerald-700 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/30"
                      : r.status_conferencia === "Pendente de conferência"
                        ? "border-l-amber-400 bg-amber-50/70 hover:bg-amber-50 dark:border-l-amber-700 dark:bg-amber-950/20 dark:hover:bg-amber-950/30"
                        : "border-l-rose-400 bg-rose-50/60 hover:bg-rose-50/90 dark:border-l-rose-800 dark:bg-rose-950/15 dark:hover:bg-rose-950/25",
                  ].join(" ")}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <button
                        type="button"
                        onClick={() => setServidorHistoricoId(r.servidor_id)}
                        className="max-w-full truncate text-left text-[13px] font-semibold tracking-tight text-foreground decoration-primary/50 underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        title="Ver todas as intercorrências deste servidor na competência"
                      >
                        {servidor?.nome_completo ?? "Servidor não identificado"}
                      </button>
                      <span className="text-[11px] text-muted-foreground">· Registrado em {dataHoraBR(r.created_at)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/80">{r.tipo}</span>
                      <span className="mx-1.5 text-border">·</span>
                      {dataBR(r.data_referencia)}
                      <span className="mx-1.5 text-border">·</span>
                      {horarioResumo}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    {r.status_conferencia === "Pendente de conferência" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 rounded-md px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 hover:text-amber-900 dark:text-amber-300 dark:hover:bg-amber-950/50"
                        onClick={() => { setRegistro(r); setRecusa(""); setMostrarRecusa(false); }}
                      >
                        Conferir
                      </Button>
                    ) : (
                      <Badge className={statusCss(r.status_conferencia)}>{r.status_conferencia}</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={!!servidorHistoricoId} onOpenChange={(open) => !open && setServidorHistoricoId(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base tracking-tight">Histórico de intercorrências</DialogTitle>
          </DialogHeader>
          <div className="space-y-1">
            <p className="text-sm font-semibold">{servidorHistorico?.nome_completo ?? "Servidor"}</p>
            <p className="text-xs text-muted-foreground">
              {registrosDoServidor.length} registro(s) na competência de {labelCompetencia}.
            </p>
          </div>
          <div className="mt-2 divide-y divide-border/60 rounded-xl border border-border/60">
            {registrosDoServidor.map((item) => (
              <button
                key={item.id}
                type="button"
                className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                onClick={() => {
                  setServidorHistoricoId(null);
                  setRegistro(item);
                  setRecusa("");
                  setMostrarRecusa(false);
                }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{item.tipo} <span className="font-normal text-muted-foreground">· {dataBR(item.data_referencia)}</span></p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.tipo === "Esquecimento" ? "Horário " + (item.horario ?? "—") : (item.hora_entrada ?? "") + " às " + (item.hora_saida ?? "") + " · " + tempo(item.minutos_calculados)}
                    <span className="mx-1.5 text-border">·</span>
                    Registrado em {dataHoraBR(item.created_at)}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.justificativa}</p>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <Badge className={statusCss(item.status_conferencia)}>{item.status_conferencia}</Badge>
                  <span className="text-xs font-medium text-primary">Ver detalhes →</span>
                </div>
              </button>
            ))}
            {registrosDoServidor.length === 0 && <p className="px-4 py-8 text-center text-xs text-muted-foreground">Nenhum registro encontrado nesta competência.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>}

    <div className="space-y-2">
      {!isRh && ((!podeEncerrar || daUnidade.length === 0) && !fechamentoAtual) && <div className="flex items-start gap-2 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 text-xs text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/20 dark:text-amber-100"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0"/> {daUnidade.length === 0 ? "Não há registros nesta competência. A unidade poderá encerrar quando confirmar que não existem lançamentos pendentes." : "Confira todos os registros e comunique os eventuais não aceites antes de encerrar a competência."}</div>}
      <div className="flex items-start gap-2 rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0"/> Os registros externos chegam como pendentes. Registros não aceitos exigem justificativa e comunicação ao servidor antes do encerramento mensal.</div>
    </div>

    <Dialog open={!!registro} onOpenChange={(open) => { if (!open) { setRegistro(null); setMostrarRecusa(false); setRecusa(""); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Conferência do registro</DialogTitle></DialogHeader>
        {registro && (() => {
          const servidor = servidores.find((s) => s.id === registro.servidor_id);
          return <div className="space-y-3 text-sm">
            <div className="rounded-lg border bg-muted/30 p-3"><div className="text-xs text-muted-foreground">Servidor</div><div className="font-semibold">{servidor?.nome_completo ?? "Servidor não identificado"}</div><div className="text-xs text-muted-foreground">{servidor?.funcao ?? ""} · {servidor?.matricula ?? "Sem matrícula"}</div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div><div className="text-xs text-muted-foreground">Tipo</div><div className="font-medium">{registro.tipo}</div></div><div><div className="text-xs text-muted-foreground">Data</div><div className="font-medium">{dataBR(registro.data_referencia)}</div></div><div><div className="text-xs text-muted-foreground">{registro.tipo === "Esquecimento" ? "Horário exato" : "Entrada"}</div><div className="font-medium">{registro.tipo === "Esquecimento" ? registro.horario : registro.hora_entrada}</div></div>{registro.tipo !== "Esquecimento" && <div><div className="text-xs text-muted-foreground">Saída / total</div><div className="font-medium">{registro.hora_saida} · {tempo(registro.minutos_calculados)}</div></div>}</div>
            <div><div className="text-xs text-muted-foreground">Justificativa informada</div><p className="mt-1 whitespace-pre-wrap rounded-lg border p-3">{registro.justificativa}</p></div>
            <div className="flex items-center justify-between"><Badge className={statusCss(registro.status_conferencia)}>{registro.status_conferencia}</Badge><span className="text-xs text-muted-foreground">Recebido em {dataHoraBR(registro.created_at)}</span></div>
            {registro.status_conferencia === "Não aceito" && <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-950"><div className="font-semibold">Justificativa do não aceite</div><p className="whitespace-pre-wrap">{registro.justificativa_nao_aceite}</p>{registro.servidor_comunicado ? <Badge className="border-emerald-300 bg-emerald-50 text-emerald-800">Servidor comunicado</Badge> : <><p className="font-medium">Informe o servidor sobre o não aceite.</p><Button size="sm" variant="outline" onClick={() => void marcarComunicado(registro)}>Marcar servidor como comunicado</Button></>}</div>}
            {registro.status_conferencia === "Pendente de conferência" && !fechamentoAtual && <>
              {!mostrarRecusa ? <div className="flex flex-wrap gap-2 pt-2"><Button className="flex-1" onClick={() => void conferir(true)}><CheckCircle2 className="h-4 w-4"/> Validar informação</Button><Button className="flex-1" variant="destructive" onClick={() => setMostrarRecusa(true)}><XCircle className="h-4 w-4"/> Não aceitar</Button></div> : <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"><Label>Justificativa do não aceite *</Label><Textarea rows={4} value={recusa} onChange={(e) => setRecusa(e.target.value)} placeholder="Explique por que o registro não será aceito..."/><p className="text-xs text-red-900">Após registrar, a unidade deverá comunicar o servidor.</p><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setMostrarRecusa(false)}>Voltar</Button><Button variant="destructive" onClick={() => void conferir(false)}>Confirmar não aceite</Button></div></div>}
            </>}
          </div>;
        })()}
      </DialogContent>
    </Dialog>

    <Dialog open={dialogServidor} onOpenChange={setDialogServidor}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{servidorEditando ? "Editar servidor" : "Cadastrar servidor"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label>Nome completo *</Label><Input value={nome} onChange={(e) => setNome(e.target.value.toLocaleUpperCase("pt-BR"))}/><p className="text-xs text-muted-foreground">Salvo automaticamente em CAIXA ALTA.</p></div>
          <div className="space-y-1"><Label>CPF *</Label><Input inputMode="numeric" value={cpfBR(cpf)} onChange={(e) => setCpf(digitos(e.target.value).slice(0, 11))}/></div>
          <div className="space-y-1"><Label>Matrícula</Label><Input value={matricula} onChange={(e) => setMatricula(e.target.value)}/></div>
          <div className="space-y-1"><Label>Data de admissão *</Label><Input type="date" value={admissao} onChange={(e) => setAdmissao(e.target.value)}/></div>
          <div className="space-y-1"><Label>Função *</Label><Input value={funcao} onChange={(e) => setFuncao(e.target.value)}/></div>
          <div className="space-y-1 sm:col-span-2"><Label>Lotação / unidade *</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={lotacao} onChange={(e) => setLotacao(e.target.value)}>{unidades.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)}/> Servidor ativo e habilitado para registro</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setDialogServidor(false)}>Cancelar</Button><Button onClick={() => void salvarServidor()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar servidor"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
