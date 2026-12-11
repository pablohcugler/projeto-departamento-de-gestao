import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Clock3, FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buscarServidorIntercorrenciaPublica, obterConfiguracaoTurnstilePublica, registrarIntercorrenciaPublica } from "@/lib/intercorrencias-publicas.functions";

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: {
        sitekey: string;
        callback: (token: string) => void;
        "expired-callback"?: () => void;
        "error-callback"?: () => void;
        theme?: "light" | "dark" | "auto";
      }) => string;
      reset: (widgetId?: string) => void;
      remove?: (widgetId: string) => void;
    };
  }
}

type Tipo = "Esquecimento" | "Reposição" | "Horas a compensar";


function formatarCpf(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2");
}
function minutosEntre(inicio: string, fim: string) {
  if (!inicio || !fim) return 0;
  const [hi, mi] = inicio.split(":").map(Number);
  const [hf, mf] = fim.split(":").map(Number);
  const value = hf * 60 + mf - (hi * 60 + mi);
  return value > 0 ? value : 0;
}
function dataHoje() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function erroTexto(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export function IntercorrenciaPublica() {
  const buscarServidorFn = useServerFn(buscarServidorIntercorrenciaPublica);
  const obterTurnstileConfigFn = useServerFn(obterConfiguracaoTurnstilePublica);
  const registrarIntercorrenciaFn = useServerFn(registrarIntercorrenciaPublica);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [configCarregando, setConfigCarregando] = useState(true);
  const [secretConfigurado, setSecretConfigurado] = useState(false);
  const [configErro, setConfigErro] = useState("");
  const [cpf, setCpf] = useState("");
  const [servidorId, setServidorId] = useState("");
  const [nomeServidor, setNomeServidor] = useState("");
  const [tipo, setTipo] = useState<Tipo | "">("");
  const [dataReferencia, setDataReferencia] = useState(dataHoje());
  const [horario, setHorario] = useState("");
  const [horaEntrada, setHoraEntrada] = useState("");
  const [horaSaida, setHoraSaida] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [consultando, setConsultando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  useEffect(() => {
    let ativo = true;
    void obterTurnstileConfigFn()
      .then((config) => {
        if (!ativo) return;
        setSiteKey(config.siteKey);
        setSecretConfigurado(config.secretConfigurado);
        setConfigErro(!config.siteKey
          ? "Cadastre TURNSTILE_SITE_KEY como variável de texto no Worker."
          : !config.secretConfigurado
            ? "Cadastre TURNSTILE_SECRET_KEY como Secret no ambiente do servidor."
            : "");
      })
      .catch((e: unknown) => {
        if (ativo) setConfigErro(e instanceof Error ? e.message : "Não foi possível carregar a configuração de segurança.");
      })
      .finally(() => {
        if (ativo) setConfigCarregando(false);
      });
    return () => { ativo = false; };
  }, [obterTurnstileConfigFn]);

  useEffect(() => {
    if (!siteKey || !turnstileRef.current) return;
    let cancelled = false;
    let script = document.querySelector<HTMLScriptElement>('script[data-rh-turnstile="true"]');

    const renderWidget = () => {
      if (cancelled || !turnstileRef.current || !window.turnstile || widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: siteKey,
        theme: "auto",
        callback: (token) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };

    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.rhTurnstile = "true";
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderWidget);
    if (window.turnstile) renderWidget();

    return () => {
      cancelled = true;
      script?.removeEventListener("load", renderWidget);
      if (widgetIdRef.current && window.turnstile?.remove) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  function renovarVerificacao() {
    setTurnstileToken("");
    if (widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current);
  }

  async function consultarCpf() {
    setErro("");
    setSucesso("");
    if (cpf.replace(/\D/g, "").length !== 11) return setErro("Informe um CPF válido.");
    if (!turnstileToken) return setErro("Conclua a verificação de segurança.");
    setConsultando(true);
    try {
      const resposta = await buscarServidorFn({ data: { cpf, turnstileToken } });
      setServidorId(resposta.servidor_id);
      setNomeServidor(resposta.nome_completo);
      renovarVerificacao();
    } catch (e) {
      setErro(erroTexto(e));
      renovarVerificacao();
    } finally {
      setConsultando(false);
    }
  }

  function limparFormulario() {
    setCpf("");
    setServidorId("");
    setNomeServidor("");
    setTipo("");
    setDataReferencia(dataHoje());
    setHorario("");
    setHoraEntrada("");
    setHoraSaida("");
    setJustificativa("");
    setErro("");
    setSucesso("");
    renovarVerificacao();
  }

  async function enviar() {
    setErro("");
    if (!servidorId || !nomeServidor) return setErro("Consulte seu CPF antes de registrar.");
    if (!tipo) return setErro("Selecione a ocorrência que deseja informar.");
    if (!dataReferencia) return setErro("Informe a data de referência.");
    if (tipo === "Esquecimento" && !horario) return setErro("Informe o horário exato do esquecimento.");
    if (tipo !== "Esquecimento" && (!horaEntrada || !horaSaida || minutosEntre(horaEntrada, horaSaida) <= 0)) {
      return setErro("Informe um intervalo válido, com saída posterior à entrada.");
    }
    if (justificativa.trim().length < 10) return setErro("Descreva a justificativa com pelo menos 10 caracteres.");
    if (!turnstileToken) return setErro("Conclua novamente a verificação de segurança antes de enviar.");

    setEnviando(true);
    try {
      const resposta = await registrarIntercorrenciaFn({
        data: {
          cpf,
          servidor_id: servidorId,
          turnstileToken,
          tipo,
          data_referencia: dataReferencia,
          ...(tipo === "Esquecimento" ? { horario } : { hora_entrada: horaEntrada, hora_saida: horaSaida }),
          justificativa: justificativa.trim(),
        },
      });
      setSucesso("Registro enviado com sucesso. Protocolo: " + resposta.protocolo.toUpperCase());
      setServidorId("");
      setNomeServidor("");
      setCpf("");
      setTipo("");
      setHorario("");
      setHoraEntrada("");
      setHoraSaida("");
      setJustificativa("");
      renovarVerificacao();
    } catch (e) {
      setErro(erroTexto(e));
      renovarVerificacao();
    } finally {
      setEnviando(false);
    }
  }

  const minutos = tipo === "Esquecimento" ? 0 : minutosEntre(horaEntrada, horaSaida);
  const horaCalculada = Math.floor(minutos / 60) + "h " + String(minutos % 60).padStart(2, "0") + "min";

  return <main className="min-h-screen bg-[#f3f6f9] px-4 py-8 text-slate-900">
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="rounded-2xl bg-[#17345f] p-6 text-white shadow-lg sm:p-8">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">Prefeitura Municipal de Cajati · Secretaria Municipal de Saúde</div>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Registro de Intercorrência</h1>
        <p className="mt-2 text-sm text-blue-100">Recursos Humanos</p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800"><FileText className="h-5 w-5"/></div>
          <div>
            <h2 className="text-lg font-semibold">{nomeServidor ? `Olá, ${nomeServidor}!` : "Olá!"}</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">No intuito de simplificar o sistema para registro de intercorrência, criamos esta ferramenta para melhor gestão e agilidade para todos.</p>
          </div>
        </div>

        <div ref={turnstileRef} className="mt-5 min-h-[66px]" />

        <div ref={turnstileRef} className="mt-5 min-h-[66px]" />

        {sucesso && <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5"/> Registro recebido</div><p className="mt-1">{sucesso}</p><p className="mt-2 text-xs">Guarde o protocolo para eventual consulta junto ao RH.</p><button className="mt-3 font-semibold underline" onClick={limparFormulario}>Registrar outra ocorrência</button></div>}

        {!sucesso && <>
          {!servidorId ? <div className="mt-3 space-y-3">
            <div className="space-y-1.5"><Label>Informe seu CPF</Label><Input className="h-11 border-slate-300 bg-white text-slate-900" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={formatarCpf(cpf)} onChange={(e) => { setCpf(e.target.value.replace(/\D/g, "").slice(0, 11)); setErro(""); }}/></div>
            {(!siteKey || !secretConfigurado) && <p className="text-xs text-amber-800">{configCarregando ? "Carregando configuração de segurança..." : (configErro || "O formulário público aguarda a configuração do Turnstile no servidor.")}</p>}
            <Button className="h-11 w-full" onClick={() => void consultarCpf()} disabled={configCarregando || !siteKey || !secretConfigurado || consultando || !turnstileToken || cpf.replace(/\D/g, "").length !== 11}>{consultando ? "Consultando cadastro..." : "Consultar CPF"}</Button>
          </div> : <div className="mt-6 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="font-semibold text-emerald-950">Olá, {nomeServidor}!</div>
              <p className="mt-1 text-sm text-emerald-900">Seu cadastro foi localizado. Selecione abaixo a ocorrência que deseja informar.</p>
            </div>

            <div className="space-y-1.5">
              <Label>Qual ocorrência deseja informar?</Label>
              <select className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900" value={tipo} onChange={(e) => { setTipo(e.target.value as Tipo | ""); setErro(""); }}>
                <option value="">Selecione</option>
                <option value="Esquecimento">Esquecimento</option>
                <option value="Reposição">Reposição</option>
                <option value="Horas a compensar">Horas a compensar</option>
              </select>
            </div>

            {tipo && <>
              <div className="space-y-1.5">
                <Label>{tipo === "Esquecimento" ? "Dia do esquecimento" : tipo === "Reposição" ? "Dia referente ao qual está sendo feita a reposição" : "Dia em que trabalhou além do horário"}</Label>
                <Input type="date" className="h-11 border-slate-300 bg-white text-slate-900" value={dataReferencia} onChange={(e) => setDataReferencia(e.target.value)}/>
              </div>

              {tipo === "Esquecimento" ? <div className="space-y-1.5">
                <Label>Horário exato do esquecimento</Label>
                <Input type="time" className="h-11 border-slate-300 bg-white text-slate-900" value={horario} onChange={(e) => setHorario(e.target.value)}/>
              </div> : <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>Horário de entrada</Label><Input type="time" className="h-11 border-slate-300 bg-white text-slate-900" value={horaEntrada} onChange={(e) => setHoraEntrada(e.target.value)}/></div>
                <div className="space-y-1.5"><Label>Horário de saída</Label><Input type="time" className="h-11 border-slate-300 bg-white text-slate-900" value={horaSaida} onChange={(e) => setHoraSaida(e.target.value)}/></div>
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950 sm:col-span-2"><div className="flex items-center gap-2 font-medium"><Clock3 className="h-4 w-4"/> Total calculado</div><div className="mt-1 text-xl font-bold tabular-nums">{minutos > 0 ? horaCalculada : "Aguardando intervalo"}</div><p className="mt-1 text-xs">O total será armazenado para futura gestão do banco de horas.</p></div>
              </div>}

              <div className="space-y-1.5"><Label>Justificativa *</Label><Textarea rows={5} maxLength={2000} className="border-slate-300 bg-white text-slate-900" placeholder="Descreva o motivo da ocorrência..." value={justificativa} onChange={(e) => setJustificativa(e.target.value)}/><p className="text-right text-xs text-slate-500">{justificativa.length}/2.000 caracteres</p></div>

              <div className="flex flex-wrap gap-2"><Button className="h-11 flex-1" onClick={() => void enviar()} disabled={enviando || !turnstileToken}>{enviando ? "Enviando..." : "Enviar registro"}</Button><Button className="h-11" variant="outline" onClick={limparFormulario}>Cancelar</Button></div>
            </>}
          </div>}
        </>}

        {erro && <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><span>{erro}</span></div>}
      </section>

      <footer className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0"/> Seus dados são utilizados para registrar a solicitação e encaminhá-la à unidade de lotação para conferência. Não informe dados pessoais de terceiros na justificativa.</footer>
    </div>
  </main>;
}
