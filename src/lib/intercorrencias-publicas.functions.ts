import { supabase } from "@/integrations/supabase/client";

type BuscarServidorInput = {
  cpf: string;
  turnstileToken: string;
};

type RegistrarIntercorrenciaInput = {
  cpf: string;
  servidor_id: string;
  turnstileToken: string;
  tipo: "Esquecimento" | "Reposição" | "Horas a compensar";
  data_referencia: string;
  horario?: string;
  hora_entrada?: string;
  hora_saida?: string;
  justificativa: string;
};

type FunctionErrorBody = { error?: string };

async function invocarRegistroIntercorrencia<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>("registro-intercorrencia", { body });

  if (error) {
    let message = error.message || "Não foi possível concluir a operação.";
    const context = (error as unknown as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        const payload = await context.clone().json() as FunctionErrorBody;
        if (payload.error) message = payload.error;
      } catch {
        // Mantém a mensagem original do SDK quando a resposta não for JSON.
      }
    }
    throw new Error(message);
  }

  if (!data) throw new Error("O servidor não retornou os dados esperados.");
  return data;
}

export async function buscarServidorIntercorrenciaPublica({ data }: { data: BuscarServidorInput }) {
  return invocarRegistroIntercorrencia<{ servidor_id: string; nome_completo: string }>({
    action: "buscar-servidor",
    cpf: data.cpf,
    turnstileToken: data.turnstileToken,
  });
}

export async function registrarIntercorrenciaPublica({ data }: { data: RegistrarIntercorrenciaInput }) {
  return invocarRegistroIntercorrencia<{ protocolo: string; nome_completo: string }>({
    action: "registrar-intercorrencia",
    ...data,
  });
}
