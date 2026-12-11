import { createFileRoute } from "@tanstack/react-router";
import { IntercorrenciaPublica } from "@/components/atas/IntercorrenciaPublica";

export const Route = createFileRoute("/intercorrencia-publica")({
  head: () => ({
    meta: [
      { title: "Registro de Intercorrência | Prefeitura de Cajati" },
      { name: "description", content: "Formulário público para registro de intercorrências da Secretaria Municipal de Saúde." },
    ],
  }),
  component: IntercorrenciaPublica,
});
