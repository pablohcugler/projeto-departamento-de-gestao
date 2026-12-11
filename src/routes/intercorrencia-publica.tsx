import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute } from "@tanstack/react-router";

type FormularioPublico = ComponentType;

function CarregadorIntercorrenciaPublica() {
  const [Formulario, setFormulario] = useState<FormularioPublico | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setErro(false);
    void import("@/components/atas/IntercorrenciaPublica")
      .then((modulo) => {
        if (ativo) setFormulario(() => modulo.IntercorrenciaPublica);
      })
      .catch((falha: unknown) => {
        console.error("Falha ao carregar formulário público de intercorrência:", falha);
        if (ativo) setErro(true);
      });
    return () => { ativo = false; };
  }, [tentativa]);

  if (erro) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f3f6f9] px-4 text-slate-900">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Não foi possível carregar o formulário</h1>
          <p className="mt-2 text-sm text-slate-600">Ocorreu uma falha ao abrir o registro de intercorrência. Tente novamente.</p>
          <button type="button" className="mt-4 rounded-lg bg-[#087b78] px-4 py-2 text-sm font-semibold text-white" onClick={() => setTentativa((atual) => atual + 1)}>Tentar novamente</button>
        </section>
      </main>
    );
  }

  if (!Formulario) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f3f6f9] px-4 text-slate-700">
        <div className="text-sm">Carregando formulário de intercorrência...</div>
      </main>
    );
  }

  return <Formulario />;
}

export const Route = createFileRoute("/intercorrencia-publica")({
  head: () => ({
    meta: [
      { title: "Registro de Intercorrência | Prefeitura de Cajati" },
      { name: "description", content: "Formulário público para registro de intercorrências da Secretaria Municipal de Saúde." },
      { property: "og:title", content: "Registro de Intercorrência | Prefeitura de Cajati" },
      { property: "og:description", content: "Formulário público para registro de intercorrências da Secretaria Municipal de Saúde." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CarregadorIntercorrenciaPublica,
});
