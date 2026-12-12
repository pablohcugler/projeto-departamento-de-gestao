import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { adminApi } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { brasaoMunicipio } from "@/lib/brasao";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  HeartPulse,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";

export function AuthForm() {
  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCarregando(true);
    try {
      if (identificador.includes("@")) {
        const { error } = await supabase.auth.signInWithPassword({
          email: identificador.trim().toLowerCase(),
          password: senha,
        });
        if (error) throw error;
      } else {
        const cpf = identificador.replace(/\\D/g, "");
        if (cpf.length !== 11) throw new Error("Informe um e-mail válido ou CPF com 11 dígitos.");
        const resposta = await adminApi<{ session: { access_token: string; refresh_token: string } }>({
          action: "login-cpf",
          cpf,
          senha,
        });
        const { error } = await supabase.auth.setSession({
          access_token: resposta.session.access_token,
          refresh_token: resposta.session.refresh_token,
        });
        if (error) throw error;
      }
    } catch {
      toast.error("E-mail/CPF ou senha inválidos.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#071923] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-[#0b7773]/25 blur-[110px]"/>
        <div className="absolute -bottom-64 right-[-8rem] h-[42rem] w-[42rem] rounded-full bg-[#1d5270]/25 blur-[130px]"/>
        <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px)", backgroundSize: "72px 72px", maskImage: "linear-gradient(to bottom, black, transparent 88%)" }}/>
      </div>

      <div className="mx-auto grid min-h-screen w-full max-w-[1480px] grid-cols-1 items-center gap-8 px-5 py-7 sm:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,.85fr)] lg:gap-14 lg:px-12 lg:py-10 xl:px-16">
        <section className="flex min-w-0 flex-col justify-center">
          <div className="flex items-center gap-3">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/[0.08] p-2 shadow-[0_12px_40px_rgba(0,0,0,.18)] backdrop-blur">
              <img src={brasaoMunicipio} alt="Brasão da Prefeitura Municipal de Cajati" className="h-full w-full object-contain"/>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-teal-200/80">Prefeitura Municipal de Cajati</p>
              <p className="mt-1 text-sm font-medium text-white/75">Secretaria Municipal de Saúde</p>
            </div>
          </div>

          <div className="mt-12 max-w-3xl sm:mt-16 lg:mt-20">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/20 bg-teal-300/[0.08] px-3 py-1.5 text-xs font-medium text-teal-100 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-300 shadow-[0_0_12px_rgba(94,234,212,.9)]"/>
              Ambiente institucional de gestão
            </div>
            <h1 className="mt-6 max-w-3xl text-[clamp(2.7rem,5.3vw,5.2rem)] font-semibold leading-[1.02] tracking-[-.055em] text-white">
              Gestão em Saúde<span className="text-teal-300">.</span>
              <span className="mt-2 block text-white/55">Tudo conectado.<br className="hidden sm:block"/> Gestão mais clara.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-300/80 sm:text-lg sm:leading-8">
              Um ambiente digital para organizar processos, acompanhar equipes e dar mais fluidez à gestão da Secretaria Municipal de Saúde.
            </p>
          </div>

          <div className="mt-10 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="group rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-teal-200/25 hover:bg-white/[0.075]">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-teal-300/10 text-teal-200"><ClipboardList className="h-[18px] w-[18px]"/></div>
              <p className="mt-4 text-sm font-semibold text-white">Planejamento</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">Processos e registros organizados.</p>
            </div>
            <div className="group rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-sky-200/25 hover:bg-white/[0.075]">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-300/10 text-sky-200"><FileCheck2 className="h-[18px] w-[18px]"/></div>
              <p className="mt-4 text-sm font-semibold text-white">Gestão administrativa</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">Atas, contratos e documentos.</p>
            </div>
            <div className="group rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-violet-200/25 hover:bg-white/[0.075]">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-violet-300/10 text-violet-200"><Users className="h-[18px] w-[18px]"/></div>
              <p className="mt-4 text-sm font-semibold text-white">Gestão de pessoas</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">Equipes, férias e intercorrências.</p>
            </div>
          </div>

          <div className="mt-8 hidden max-w-2xl items-center gap-3 text-xs text-slate-400 sm:flex">
            <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-teal-300/80"/> Informação organizada</span>
            <span className="h-1 w-1 rounded-full bg-slate-600"/>
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-300/80"/> Acesso por perfil e setor</span>
          </div>
        </section>

        <section className="relative mx-auto w-full max-w-[480px] lg:ml-auto">
          <div aria-hidden="true" className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-teal-300/15 via-sky-300/5 to-transparent blur-2xl"/>
          <div className="relative overflow-hidden rounded-[1.8rem] border border-white/70 bg-[#f8fafb] text-slate-900 shadow-[0_32px_100px_rgba(0,0,0,.34)]">
            <div className="h-1 w-full bg-gradient-to-r from-teal-500 via-cyan-400 to-sky-500"/>
            <div className="p-6 sm:p-9">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em] text-slate-500">
                  <HeartPulse className="h-4 w-4 text-teal-700"/> Gestão em Saúde
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800">Acesso restrito</span>
              </div>

              <div className="mt-8">
                <h2 className="text-2xl font-semibold tracking-[-.04em] text-slate-950 sm:text-[1.85rem]">Bem-vindo de volta.</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">Entre com suas credenciais institucionais para acessar o ambiente de trabalho.</p>
              </div>

              <form onSubmit={enviar} className="mt-8 space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="login" className="text-xs font-semibold text-slate-700">E-mail ou CPF</Label>
                  <Input
                    id="login"
                    type="text"
                    autoComplete="username"
                    inputMode="text"
                    required
                    value={identificador}
                    onChange={(e) => setIdentificador(e.target.value)}
                    placeholder="Digite seu e-mail ou CPF"
                    className="h-12 rounded-xl border-slate-200 bg-white px-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus-visible:border-teal-600 focus-visible:ring-teal-600/15"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="senha" className="text-xs font-semibold text-slate-700">Senha</Label>
                    <span className="text-[11px] text-slate-400">Mínimo de 6 caracteres</span>
                  </div>
                  <Input
                    id="senha"
                    type="password"
                    autoComplete="current-password"
                    required
                    minLength={6}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Digite sua senha"
                    className="h-12 rounded-xl border-slate-200 bg-white px-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus-visible:border-teal-600 focus-visible:ring-teal-600/15"
                  />
                </div>
                <Button type="submit" className="group h-12 w-full rounded-xl bg-[#087b76] text-sm font-semibold text-white shadow-[0_8px_20px_rgba(8,123,118,.2)] transition hover:-translate-y-0.5 hover:bg-[#066a66] hover:shadow-[0_12px_24px_rgba(8,123,118,.26)]" disabled={carregando}>
                  {carregando ? "Entrando no sistema..." : "Acessar plataforma"}
                  {!carregando && <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1"/>}
                </Button>
              </form>

              <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-800"><LockKeyhole className="h-4 w-4"/></div>
                <div>
                  <p className="text-xs font-semibold text-slate-800">Acesso protegido</p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">Utilize o e-mail ou CPF cadastrado. Novos acessos são liberados pelo administrador do sistema.</p>
                </div>
              </div>

              <div className="mt-7 flex items-center justify-center gap-2 text-[10px] font-medium uppercase tracking-[.13em] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5"/> Ambiente institucional · Cajati, SP
              </div>
            </div>
          </div>
          <p className="mt-5 text-center text-[11px] leading-5 text-slate-400">© Prefeitura Municipal de Cajati · Secretaria Municipal de Saúde</p>
        </section>
      </div>
    </main>
  );
}
