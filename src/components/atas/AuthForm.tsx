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
  HeartPulse,
  LockKeyhole,
  ShieldCheck,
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

          <div className="relative mt-3 flex min-h-[240px] flex-1 items-center justify-center sm:min-h-[300px] lg:mt-8 lg:min-h-[350px]">
            <div aria-hidden="true" className="pointer-events-none absolute h-[min(78vw,490px)] w-[min(78vw,490px)] rounded-full bg-teal-300/[0.07] blur-3xl"/>
            <div aria-hidden="true" className="relative h-[260px] w-[min(100%,480px)] [perspective:1000px] sm:h-[330px]">
              <div className="absolute left-1/2 top-1/2 h-[210px] w-[210px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-teal-100/20 bg-gradient-to-br from-teal-200/15 via-cyan-300/[0.04] to-transparent shadow-[inset_-18px_-20px_55px_rgba(7,25,35,.75),inset_12px_12px_30px_rgba(190,255,240,.16),0_0_80px_rgba(25,205,183,.12)] [transform:translate(-50%,-50%)_rotateX(62deg)_rotateZ(-26deg)] sm:h-[260px] sm:w-[260px]"/>
              <div className="absolute left-1/2 top-1/2 h-[188px] w-[188px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-100/25 [transform:translate(-50%,-50%)_rotateX(68deg)_rotateZ(35deg)] sm:h-[238px] sm:w-[238px]"/>
              <div className="absolute left-1/2 top-1/2 grid h-32 w-32 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[2rem] border border-white/20 bg-gradient-to-br from-white/20 to-white/[0.04] shadow-[inset_1px_1px_0_rgba(255,255,255,.32),0_28px_70px_rgba(0,0,0,.38)] backdrop-blur-xl [transform:translate(-50%,-50%)_rotateX(10deg)_rotateY(-12deg)] sm:h-40 sm:w-40">
                <img src={brasaoMunicipio} alt="" className="h-20 w-20 object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,.3)] sm:h-24 sm:w-24"/>
                <span className="absolute -bottom-3 rounded-full border border-teal-100/20 bg-[#0c333b]/90 px-3 py-1 text-[9px] font-semibold uppercase tracking-[.16em] text-teal-100 shadow-lg">Gestão integrada</span>
              </div>
              <div className="absolute left-[2%] top-[15%] flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.09] px-3 py-2.5 shadow-xl backdrop-blur-xl sm:left-0">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-teal-300/15 text-teal-200"><HeartPulse className="h-4 w-4"/></span>
                <span><span className="block text-[10px] font-semibold text-white">Saúde pública</span><span className="text-[9px] text-white/55">Cajati · SP</span></span>
              </div>
              <div className="absolute bottom-[13%] right-[1%] flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.09] px-3 py-2.5 shadow-xl backdrop-blur-xl sm:right-0">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-cyan-300/15 text-cyan-200"><ShieldCheck className="h-4 w-4"/></span>
                <span><span className="block text-[10px] font-semibold text-white">Processos seguros</span><span className="text-[9px] text-white/55">Tudo em um só lugar</span></span>
              </div>
              <span className="absolute right-[17%] top-[8%] h-2 w-2 rounded-full bg-teal-200 shadow-[0_0_18px_rgba(153,246,228,.85)]"/>
              <span className="absolute bottom-[12%] left-[18%] h-1.5 w-1.5 rounded-full bg-cyan-200 shadow-[0_0_16px_rgba(165,243,252,.8)]"/>
            </div>
          </div>
          <div className="mb-4 max-w-xl">
            <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-teal-200/75">Uma gestão que conecta</p>
            <h1 className="mt-3 max-w-lg text-3xl font-semibold leading-[1.08] tracking-[-.045em] text-white sm:text-4xl lg:text-[2.8rem]">Mais clareza para cuidar do que importa.</h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-slate-300/75 sm:text-base">Atas, contratos, equipes e rotinas administrativas reunidos em um espaço de trabalho simples e seguro.</p>
          </div>
          <div className="mb-2 grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3"><p className="text-xs font-semibold text-white">Atas e contratos</p><p className="mt-1 text-[10px] text-white/50">Prazos sob controle</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3"><p className="text-xs font-semibold text-white">Equipes</p><p className="mt-1 text-[10px] text-white/50">Rotinas organizadas</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-3"><p className="text-xs font-semibold text-white">Documentos</p><p className="mt-1 text-[10px] text-white/50">Acesso centralizado</p></div>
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
