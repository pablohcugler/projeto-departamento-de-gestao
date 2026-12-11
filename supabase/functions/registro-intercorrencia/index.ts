import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

type PublicAction =
  | { action: "buscar-servidor"; cpf: string; turnstileToken: string }
  | {
      action: "registrar-intercorrencia";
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

class PublicError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PublicError";
    this.status = status;
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

function getKeySet(name: string, legacyName: string): string {
  const raw = Deno.env.get(name);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const first = Object.values(parsed).find(Boolean);
      if (first) return first;
    } catch {
      // Aceita segredo simples em ambientes legados.
      return raw;
    }
  }
  return Deno.env.get(legacyName) ?? "";
}

function digits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

function cpfValido(value: string): boolean {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const calcular = (base: string, peso: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i += 1) {
      soma += Number(base[i]) * (peso - i);
    }
    const resultado = (soma * 10) % 11;
    return resultado === 10 ? 0 : resultado;
  };

  return calcular(cpf.slice(0, 9), 10) === Number(cpf[9])
    && calcular(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

function dataValida(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function horarioValido(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function minutosEntre(inicio: string, fim: string): number {
  const [hi, mi] = inicio.split(":").map(Number);
  const [hf, mf] = fim.split(":").map(Number);
  const total = hf * 60 + mf - (hi * 60 + mi);
  return Number.isInteger(total) && total > 0 && total <= 16 * 60 ? total : -1;
}

function obterIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (
    req.headers.get("cf-connecting-ip")?.trim()
    || forwarded
    || req.headers.get("x-real-ip")?.trim()
    || "unknown"
  ).slice(0, 64);
}

async function hashIdentificador(salt: string, value: string): Promise<string> {
  const bytes = new TextEncoder().encode(salt + "|" + value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function criarClienteAdmin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = getKeySet("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !secretKey) {
    console.error("[registro-intercorrencia] Credenciais administrativas Supabase ausentes no runtime da Edge Function.");
    throw new PublicError("Serviço de RH temporariamente indisponível. Contate o administrador do sistema.", 503);
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function verificarTurnstile(token: string, ip: string): Promise<string> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY")?.trim();
  if (!secret) {
    console.error("[registro-intercorrencia] O Secret TURNSTILE_SECRET_KEY não está configurado nas Edge Functions do Supabase.");
    throw new PublicError("O formulário público ainda não foi ativado pelo administrador. Entre em contato com o RH.", 503);
  }
  if (!token || token.length > 4096) {
    throw new PublicError("Conclua a verificação de segurança antes de continuar.", 400);
  }

  const form = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") form.set("remoteip", ip);

  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
  } catch {
    throw new PublicError("Não foi possível validar a verificação de segurança. Tente novamente.", 503);
  }

  if (!response.ok) {
    throw new PublicError("O serviço de verificação está temporariamente indisponível.", 503);
  }

  const result = await response.json() as {
    success?: boolean;
    hostname?: string;
    "error-codes"?: string[];
  };

  if (!result.success) {
    const codes = (result["error-codes"] ?? []).join(",");
    console.warn("[registro-intercorrencia] Turnstile recusou o token:", codes || "sem código");
    throw new PublicError("A verificação de segurança expirou ou não foi concluída. Atualize a verificação e tente novamente.", 403);
  }

  const hostname = String(result.hostname ?? "").toLowerCase();
  const hostnamesPermitidos = new Set([
    "sistemas.saudecajati.com.br",
    "projeto-departamento-de-gestao.pablohrogerio.workers.dev",
  ]);
  if (!hostnamesPermitidos.has(hostname)) {
    console.warn("[registro-intercorrencia] Hostname do token Turnstile não autorizado:", hostname || "ausente");
    throw new PublicError("A verificação foi concluída em um endereço não autorizado. Acesse o formulário oficial da Prefeitura.", 403);
  }

  return hostname;
}

async function protegerTentativas(
  admin: ReturnType<typeof criarClienteAdmin>,
  cpf: string,
  ip: string,
) {
  const rateSecret = Deno.env.get("RH_INTERCORRENCIA_PUBLIC_RATE_SECRET")?.trim()
    || Deno.env.get("TURNSTILE_SECRET_KEY")?.trim()
    || "";
  if (!rateSecret) {
    throw new PublicError("Serviço público temporariamente indisponível.", 503);
  }

  const keys = [
    await hashIdentificador(rateSecret, "ip:" + ip),
    await hashIdentificador(rateSecret, "cpf:" + cpf),
  ];
  const { data, error } = await admin.rpc("gestao_rh_publica_limitar_tentativas", {
    p_chaves: keys,
    p_limite: 10,
    p_janela_segundos: 900,
  });

  if (error) {
    console.error("[registro-intercorrencia] Falha no controle de tentativas:", error.message);
    throw new PublicError("Serviço público temporariamente indisponível.", 503);
  }
  if (data !== true) {
    throw new PublicError("Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.", 429);
  }
}

async function buscarServidor(
  admin: ReturnType<typeof criarClienteAdmin>,
  cpf: string,
) {
  const { data, error } = await admin
    .from("gestao_rh_servidores")
    .select("id,nome_completo,ativo")
    .eq("cpf", cpf)
    .eq("ativo", true)
    .maybeSingle();

  if (error) {
    console.error("[registro-intercorrencia] Falha na consulta do cadastro:", error.message);
    throw new PublicError("Não foi possível consultar o cadastro agora. Tente novamente mais tarde.", 503);
  }
  if (!data) {
    throw new PublicError("Não foi possível confirmar o cadastro. Confira o CPF ou procure o RH da sua unidade.", 404);
  }

  return data;
}

async function handleAction(req: Request, body: PublicAction) {
  const ip = obterIp(req);
  const cpf = digits(body.cpf);
  if (!cpfValido(cpf)) {
    throw new PublicError("Não foi possível confirmar o cadastro. Confira o CPF informado.", 400);
  }

  await verificarTurnstile(body.turnstileToken, ip);

  const admin = criarClienteAdmin();
  await protegerTentativas(admin, cpf, ip);

  if (body.action === "buscar-servidor") {
    const servidor = await buscarServidor(admin, cpf);
    return {
      servidor_id: servidor.id,
      nome_completo: servidor.nome_completo,
    };
  }

  if (body.action !== "registrar-intercorrencia") {
    throw new PublicError("Operação inválida.", 400);
  }

  const servidorId = String(body.servidor_id ?? "").trim();
  const tipo = body.tipo;
  const dataReferencia = String(body.data_referencia ?? "");
  const horario = String(body.horario ?? "");
  const horaEntrada = String(body.hora_entrada ?? "");
  const horaSaida = String(body.hora_saida ?? "");
  const justificativa = String(body.justificativa ?? "").trim();

  if (!servidorId) throw new PublicError("Refaça a consulta do CPF antes de registrar.", 400);
  if (!["Esquecimento", "Reposição", "Horas a compensar"].includes(tipo)) {
    throw new PublicError("Selecione uma ocorrência válida.", 400);
  }
  if (!dataValida(dataReferencia)) throw new PublicError("Informe uma data válida.", 400);
  if (justificativa.length < 10 || justificativa.length > 2000) {
    throw new PublicError("A justificativa deve ter entre 10 e 2.000 caracteres.", 400);
  }

  let minutos = 0;
  let natureza: "sem_movimento" | "reposicao" | "credito" = "sem_movimento";
  let horarioDb: string | null = null;
  let horaEntradaDb: string | null = null;
  let horaSaidaDb: string | null = null;

  if (tipo === "Esquecimento") {
    if (!horarioValido(horario)) throw new PublicError("Informe o horário exato do esquecimento.", 400);
    horarioDb = horario;
  } else {
    if (!horarioValido(horaEntrada) || !horarioValido(horaSaida)) {
      throw new PublicError("Informe os horários de entrada e saída.", 400);
    }
    minutos = minutosEntre(horaEntrada, horaSaida);
    if (minutos <= 0) {
      throw new PublicError("O horário de saída deve ser posterior ao de entrada, limitado a 16 horas.", 400);
    }
    horaEntradaDb = horaEntrada;
    horaSaidaDb = horaSaida;
    natureza = tipo === "Reposição" ? "reposicao" : "credito";
  }

  const { data: servidor, error: servidorError } = await admin
    .from("gestao_rh_servidores")
    .select("id,nome_completo,cpf,setor_id,ativo")
    .eq("id", servidorId)
    .eq("cpf", cpf)
    .eq("ativo", true)
    .maybeSingle();

  if (servidorError || !servidor) {
    throw new PublicError("Não foi possível confirmar seu cadastro. Refaça a consulta do CPF.", 404);
  }

  const competencia = dataReferencia.slice(0, 7) + "-01";
  const { data: fechamento, error: fechamentoError } = await admin
    .from("gestao_rh_competencias")
    .select("encerrada")
    .eq("setor_id", servidor.setor_id)
    .eq("competencia", competencia)
    .maybeSingle();

  if (fechamentoError) {
    console.error("[registro-intercorrencia] Falha ao verificar a competência:", fechamentoError.message);
    throw new PublicError("Não foi possível verificar a competência da unidade.", 503);
  }
  if (fechamento?.encerrada) {
    throw new PublicError("A competência desta data já foi encerrada pela unidade. Procure o RH para orientação.", 409);
  }

  const { data: registro, error: insertError } = await admin
    .from("gestao_rh_intercorrencias_externas")
    .insert({
      servidor_id: servidor.id,
      setor_id: servidor.setor_id,
      competencia,
      tipo,
      data_referencia: dataReferencia,
      horario: horarioDb,
      hora_entrada: horaEntradaDb,
      hora_saida: horaSaidaDb,
      justificativa,
      minutos_calculados: minutos,
      natureza_horas: natureza,
    })
    .select("id")
    .single();

  if (insertError || !registro) {
    console.error("[registro-intercorrencia] Falha ao registrar ocorrência:", insertError?.message ?? "registro vazio");
    throw new PublicError("Não foi possível registrar a intercorrência. Confira os dados e tente novamente.", 503);
  }

  return {
    protocolo: registro.id,
    nome_completo: servidor.nome_completo,
  };
}

export async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    let body: PublicAction;
    try {
      body = await req.json() as PublicAction;
    } catch {
      throw new PublicError("Solicitação inválida.", 400);
    }

    if (!body || typeof body !== "object") throw new PublicError("Solicitação inválida.", 400);
    if (body.action !== "buscar-servidor" && body.action !== "registrar-intercorrencia") {
      throw new PublicError("Operação inválida.", 400);
    }

    const result = await handleAction(req, body);
    return json(result);
  } catch (error) {
    if (error instanceof PublicError) return json({ error: error.message }, error.status);
    console.error("[registro-intercorrencia] Erro inesperado:", error instanceof Error ? error.message : "erro desconhecido");
    return json({ error: "Não foi possível concluir a operação. Tente novamente mais tarde." }, 500);
  }
}

Deno.serve(handleRequest);
