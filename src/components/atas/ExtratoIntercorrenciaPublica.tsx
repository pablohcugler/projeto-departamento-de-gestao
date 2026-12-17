import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock3, FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { consultarBancoHorasPublico, type MovimentoBancoPublico } from "@/lib/intercorrencias-publicas.functions";

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void; "error-callback"?: () => void; theme?: "light" | "dark" | "auto"; appearance?: "always" | "execute" | "interaction-only" }) => string;
      reset: (widgetId?: string) => void;
      remove?: (widgetId?: string) => void;
    };
  }
}

const SITE_KEY = "0x4AAAAAAGqLXt97amTHnw1c";
const formatarCpf = (value: string) => {
  const d = value.replace(/\\D/g, "").slice(0, 11);
  return d.replace(/^(\\d{3})(\\d)/, "$1.$2").replace(/^(\\d{3})\\.(\\d{3})(\\d)/, "$1.$2.$3").replace(/\\.(\\d{3})(\\d)/, ".$1-$2");
};
const tempo = (minutos: number) => {
  const n = Math.abs(minutos);
  return String(Math.floor(n / 60)).padStart(2, "0") + "h " + String(n % 60).padStart(2, "0") + "min";
};
const titulo = (tipo: string) => ({
  lancamento_manual_divida: "Lançamento manual de horas devedoras",
  lancamento_manual_compensacao: "Lançamento manual de saldo positivo",
  reposicao: "Reposição aceita",
  horas_a_compensar: "Horas a compensar aceitas",
}[tipo] ?? "Movimentação");

export function ExtratoIntercorrenciaPublica() {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [cpf, setCpf] = useState("");
  const [token, setToken] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<null | { nome_completo: string; saldo_devedor_minutos: number; saldo_positivo_minutos: number; movimentos: MovimentoBancoPublico[] }>(null);

  useEffect(() => {
    let cancelled = false;
    let script = document.querySelector<HTMLScriptElement>('script[data-rh-turnstile="true"]');
    const render = () => {
      if (cancelled || !container.current || !window.turnstile || widget.current) return;
      widget.current = window.turnstile.render(container.current, {
        sitekey: SITE_KEY, theme: "auto", appearance: "interaction-only",
        callback: setToken, "expired-callback": () => setToken(""), "error-callback": () => setToken(""),
      });
    };
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true; script.defer = true; script.dataset["rhTurnstile"] = "true";
      document.head.appendChild(script);
    }
    script.addEventListener("load", render);
    if (window.turnstile) render();
    return () => {
      cancelled = true;
      script?.removeEventListener("load", render);
      if (widget.current && window.turnstile?.remove) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, []);

  async function consultar() {
    setErro(""); setResultado(null);
    if (cpf.replace(/\\D/g, "").length !== 11) { setErro("Informe um CPF válido."); return; }
    if (!token) { setErro("Conclua a verificação de segurança."); return; }
    setCarregando(true);
    try {
      const data = await consultarBancoHorasPublico({ data: { cpf, turnstileToken: token } });
      setResultado(data);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível consultar o extrato.");
    } finally {
      setCarregando(false); setToken("");
      if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
    }
  }

  return <main className="min-h-screen bg-[#f3f6f9] px-4 py-8 text-slate-900">
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="rounded-2xl bg-[#17345f] p-6 text-white shadow-lg sm:p-8">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">Prefeitura Municipal de Cajati · Secretaria Municipal de Saúde</div>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Extrato do banco de horas</h1>
        <p className="mt-2 text-sm text-blue-100">Consulta individual do saldo e das movimentações registradas.</p>
      </header>
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <a href="/intercorrencia-publica" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="h-4 w-4"/> Voltar ao registro de intercorrência</a>
        <div className="space-y-1.5"><Label>Informe seu CPF</Label><Input className="h-11 border-slate-300 bg-white text-slate-900" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={formatarCpf(cpf)} onChange={(e) => setCpf(e.target.value.replace(/\\D/g, "").slice(0, 11))}/></div>
        <div ref={container}/>
        <Button className="h-11 w-full" onClick={() => void consultar()} disabled={carregando || !token || cpf.replace(/\\D/g, "").length !== 11}>{carregando ? "Consultando extrato..." : "Consultar extrato"}</Button>
        {erro && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
        {resultado && <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm text-slate-600">Servidor</p><p className="font-semibold">{resultado.nome_completo}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3"><p className="text-xs font-medium text-rose-800">Horas devedoras</p><p className="mt-1 text-xl font-bold text-rose-900">{tempo(resultado.saldo_devedor_minutos)}</p></div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs font-medium text-emerald-800">Saldo positivo</p><p className="mt-1 text-xl font-bold text-emerald-900">{tempo(resultado.saldo_positivo_minutos)}</p></div>
            </div>
          </div>
          <div className="flex items-center gap-2"><FileText className="h-5 w-5"/><h2 className="font-semibold">Movimentações</h2></div>
          {resultado.movimentos.length === 0 ? <p className="rounded-lg border p-5 text-center text-sm text-slate-500">Não há movimentações registradas no banco de horas.</p> : <div className="divide-y rounded-xl border">
            {resultado.movimentos.map((m) => <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div><p className="text-sm font-medium">{titulo(m.tipo_movimento)}</p><p className="mt-1 text-xs text-slate-500">{new Date(m.created_at).toLocaleString("pt-BR")} · {m.observacao}</p></div>
              <span className={m.minutos < 0 ? "text-sm font-bold text-rose-700" : "text-sm font-bold text-emerald-700"}>{m.minutos < 0 ? "−" : "+"}{tempo(m.minutos)}</span>
            </div>)}
          </div>}
        </>}
      </section>
      <footer className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0"/> A consulta é protegida por verificação de segurança e limite de tentativas. O extrato exibe somente os registros vinculados ao CPF consultado.</footer>
    </div>
  </main>;
}
