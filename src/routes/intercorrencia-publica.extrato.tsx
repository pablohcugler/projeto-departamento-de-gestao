import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute } from "@tanstack/react-router";

type TelaExtrato = ComponentType;

function CarregadorExtratoIntercorrenciaPublica() {
  const [Tela, setTela] = useState<TelaExtrato | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let ativo = true;
    void import("@/components/atas/ExtratoIntercorrenciaPublica")
      .then((modulo) => { if (ativo) setTela(() => modulo.ExtratoIntercorrenciaPublica); })
      .catch((falha: unknown) => { console.error("Falha ao carregar extrato público:", falha); if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, []);
  if (erro) return <main className="flex min-h-screen items-center justify-center bg-[#f3f6f9] p-4"><div className="rounded-xl bg-white p-6 text-center">Não foi possível carregar o extrato. <a className="underline" href="/intercorrencia-publica">Voltar</a></div></main>;
  if (!Tela) return <main className="flex min-h-screen items-center justify-center bg-[#f3f6f9]">Carregando extrato...</main>;
  return <Tela />;
}

export const Route = createFileRoute("/intercorrencia-publica/extrato")({
  head: () => ({ meta: [{ title: "Extrato do Banco de Horas | Prefeitura de Cajati" }, { name: "description", content: "Consulta pública individual do banco de horas." }] }),
  component: CarregadorExtratoIntercorrenciaPublica,
});
