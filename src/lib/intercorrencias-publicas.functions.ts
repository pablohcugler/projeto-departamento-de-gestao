const API_URL = "/api/public/rh-intercorrencia";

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

type ApiErrorBody = { error?: string };

async function invocarRegistroIntercorrencia<T>(body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Não foi possível conectar ao serviço de RH. Tente novamente.");
  }

  let payload: T | ApiErrorBody;
  try {
    payload = await response.json() as T | ApiErrorBody;
  } catch {
    throw new Error("O serviço de RH retornou uma resposta inválida.");
  }

  if (!response.ok) {
    const message = (payload as ApiErrorBody)?.error;
    throw new Error(message || "Não foi possível concluir a operação.");
  }
  return payload as T;
}

export async function buscarServidorIntercorrenciaPublica({ data }: { data: BuscarServidorInput }) {
  return invocarRegistroIntercorrencia<{ servidor_id: string; nome_completo: string; saldo_devedor_minutos: number; saldo_positivo_minutos: number; saldo_quitado: boolean; movimentos: MovimentoBancoPublico[] }>({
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
export type MovimentoBancoPublico = {
  id: string;
  categoria: "devedoras" | "compensacao";
  tipo_movimento: string;
  minutos: number;
  observacao: string;
  created_at: string;
};

export async function consultarBancoHorasPublico({ data }: { data: BuscarServidorInput }) {
  return invocarRegistroIntercorrencia<{
    servidor_id: string;
    nome_completo: string;
    saldo_devedor_minutos: number;
    saldo_positivo_minutos: number;
    saldo_quitado: boolean;
    movimentos: MovimentoBancoPublico[];
  }>({
    action: "consultar-banco-horas",
    cpf: data.cpf,
    turnstileToken: data.turnstileToken,
  });
}
