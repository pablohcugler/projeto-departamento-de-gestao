import { Home } from "lucide-react";
import { brasaoMunicipio } from "@/lib/brasao";

const OPCOES_BANNER = {
  1: {
    nome: "Vidro editorial",
    base: "bg-gradient-to-br from-[#062b36] via-[#07535a] to-[#0e766e] text-white",
  },
  2: {
    nome: "Aurora",
    base: "bg-gradient-to-br from-[#07535a] via-[#088f98] to-[#21c4ca] text-white",
  },
  3: {
    nome: "Cartão flutuante",
    base: "bg-gradient-to-br from-slate-50 via-white to-teal-50 text-teal-950",
  },
  4: {
    nome: "Painel modular",
    base: "bg-gradient-to-br from-[#092b3d] via-[#103b55] to-[#14546a] text-white",
  },
  5: {
    nome: "Institucional claro",
    base: "border-l-4 border-l-teal-500 bg-gradient-to-r from-white via-slate-50 to-teal-50 text-teal-950",
  },
} as const;

export function BannerBoasVindas({ titulo, opcao = 2 }: { titulo: string; opcao?: number }) {
  const selecionada = Number.isInteger(opcao) && opcao >= 1 && opcao <= 5 ? opcao as keyof typeof OPCOES_BANNER : 2;
  const claro = selecionada === 3 || selecionada === 5;

  return (
    <section className={`relative isolate flex min-h-[220px] items-center overflow-hidden rounded-3xl border px-5 py-6 shadow-xl sm:min-h-[250px] sm:px-8 sm:py-7 ${OPCOES_BANNER[selecionada].base} ${claro ? "border-teal-900/10" : "border-white/15"}`}>
      {selecionada === 1 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full border border-white/10 bg-white/[0.025]" />
          <img src={brasaoMunicipio} alt="" aria-hidden="true" className="pointer-events-none absolute right-6 top-1/2 h-36 w-36 -translate-y-1/2 object-contain opacity-[0.09] sm:right-12 sm:h-48 sm:w-48" />
        </>
      )}
      {selecionada === 2 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full bg-cyan-200/20 blur-3xl sm:h-80 sm:w-80" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-[16%] h-52 w-52 rounded-full border border-white/15 bg-white/[0.04]" />
          <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-full w-[38%] bg-gradient-to-l from-cyan-200/10 to-transparent" />
        </>
      )}
      {selecionada === 3 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_100%,rgba(13,148,136,0.12),transparent_48%)]" />
          <div className="relative z-10 w-full max-w-3xl rounded-2xl border border-white/20 bg-gradient-to-br from-[#07535a] to-[#0e766e] p-5 text-white shadow-xl sm:p-7">
            <ConteudoBoasVindas titulo={titulo} clara={false} />
          </div>
        </>
      )}
      {selecionada === 4 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute right-[8%] top-[-55%] h-72 w-72 rotate-12 rounded-[2rem] border border-teal-100/10 bg-white/[0.025]" />
          <div aria-hidden="true" className="pointer-events-none absolute bottom-[-70%] right-[24%] h-72 w-72 rotate-12 rounded-[2rem] border border-teal-100/10" />
          <div aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 h-16 w-1 -translate-y-1/2 rounded-full bg-teal-300 sm:left-8" />
        </>
      )}
      {selecionada === 5 && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute right-[-6%] top-[-65%] h-72 w-72 rounded-full border border-teal-900/[0.06] bg-teal-500/[0.025]" />
          <div aria-hidden="true" className="pointer-events-none absolute bottom-[-88%] right-[18%] h-72 w-72 rounded-full border border-teal-900/[0.06]" />
        </>
      )}
      {selecionada !== 3 && (
        <div className={`relative z-10 max-w-3xl ${selecionada === 4 ? "ml-4 sm:ml-6" : ""} ${selecionada === 5 ? "pl-2 sm:pl-4" : ""}`}>
          <ConteudoBoasVindas titulo={titulo} clara={clara} />
        </div>
      )}
    </section>
  );
}

function ConteudoBoasVindas({ titulo, clara }: { titulo: string; clara: boolean }) {
  return (
    <>
      <div className={`mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] ${clara ? "text-teal-700/80" : "text-teal-100/80"}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${clara ? "bg-teal-500" : "bg-teal-200"}`} />
        Prefeitura Municipal de Cajati
      </div>
      <h1 className={`font-display text-2xl font-semibold tracking-tight sm:text-3xl ${clara ? "text-teal-950" : "text-white"}`}>
        {titulo}
      </h1>
      <p className={`mt-2 max-w-xl text-sm leading-relaxed sm:text-[15px] ${clara ? "text-slate-600" : "text-teal-50/90"}`}>
        Gestão integrada de contratações, atas de registro de preços e contratos da Secretaria Municipal de Saúde.
      </p>
      <div className={`mt-4 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${clara ? "border-teal-900/15 bg-teal-900/[0.04] text-teal-800" : "border-white/20 bg-white/[0.08] text-teal-50/95"}`}>
        <Home className="h-3.5 w-3.5" /> Painel de módulos
      </div>
    </>
  );
}
