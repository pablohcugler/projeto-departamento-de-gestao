import { createClient } from "@supabase/supabase-js";

type WorkerEnv = {
  TURNSTILE_SECRET_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_URL?: string;
  RH_INTERCORRENCIA_PUBLIC_RATE_SECRET?: string;
};

type ActionBody = {
  action?: string;
  cpf?: string;
  turnstileToken?: string;
  servidor_id?: string;
  tipo?: "Esquecimento" | "Reposição" | "Horas a compensar";
  data_referencia?: string;
  horario?: string;
  hora_entrada?: string;
  hora_saida?: string;
  justificativa?: string;
};

const SUPABASE_URL_FALLBACK =
  "https://c--ca9b2d97-1730-4895-b752-26e211eaee62-prod.lovable.cloud";

const ALLOWED_ORIGINS = new Set([
  "https://sistemas.saudecajati.com.br:8443",
  "https://projeto-departamento-de-gestao.pablohrogerio.workers.dev",
]);

class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function headersFor(origin: string | null): Headers {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  });
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function jsonResponse(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: headersFor(origin),
  });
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
  const data = new Date(value + "T12:00:00Z");
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === value;
}

function horarioValido(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function minutosEntre(inicio: string, fim: string): number {
  const [hi = NaN, mi = NaN] = inicio.split(":").map(Number);
  const [hf = NaN, mf = NaN] = fim.split(":").map(Number);
  const total = hf * 60 + mf - (hi * 60 + mi);
  return Number.isInteger(total) && total > 0 && total <= 16 * 60 ? total : -1;
}

function getEnvValue(env: WorkerEnv, name: keyof WorkerEnv): string {
  const bindingValue = env[name];
  if (typeof bindingValue === "string" && bindingValue.trim()) {
    return bindingValue.trim();
  }

  // Workers Builds may expose runtime Secrets through Node.js process.env.
  // The nodejs_compat_populate_process_env compatibility flag is enabled in wrangler.jsonc.
  if (typeof process !== "undefined" && process.env) {
    const processValue = process.env[name];
    if (typeof processValue === "string" && processValue.trim()) {
      return processValue.trim();
    }
  }

  return "";
}

function getEnvSource(env: WorkerEnv, name: keyof WorkerEnv): "binding" | "process.env" | "missing" {
  const bindingValue = env[name];
  if (typeof bindingValue === "string" && bindingValue.trim()) return "binding";
  if (typeof process !== "undefined" && process.env) {
    const processValue = process.env[name];
    if (typeof processValue === "string" && processValue.trim()) return "process.env";
  }
  return "missing";
}

export function getRhPublicWorkerHealth(rawEnv: unknown) {
  const env = rawEnv && typeof rawEnv === "object" ? rawEnv as WorkerEnv : {};
  const turnstileSource = getEnvSource(env, "TURNSTILE_SECRET_KEY");
  const supabaseSecretSource = getEnvSource(env, "SUPABASE_SECRET_KEY") === "missing"
    ? getEnvSource(env, "SUPABASE_SERVICE_ROLE_KEY")
    : getEnvSource(env, "SUPABASE_SECRET_KEY");
  const supabaseUrlSource = getEnvSource(env, "SUPABASE_URL");

  return {
    runtimeBindingsAvailable: turnstileSource !== "missing"
      || supabaseSecretSource !== "missing"
      || supabaseUrlSource !== "missing",
    turnstileSecretConfigured: turnstileSource !== "missing",
    turnstileSecretSource: turnstileSource,
    supabaseSecretConfigured: supabaseSecretSource !== "missing",
    supabaseSecretSource,
    supabaseUrlConfigured: supabaseUrlSource !== "missing" || Boolean(SUPABASE_URL_FALLBACK),
    supabaseUrlSource: supabaseUrlSource === "missing" ? "project-fallback" : supabaseUrlSource,
  };
}

function createAdminClient(env: WorkerEnv) {
  const url = getEnvValue(env, "SUPABASE_URL") || SUPABASE_URL_FALLBACK;
  const key = getEnvValue(env, "SUPABASE_SECRET_KEY")
    || getEnvValue(env, "SUPABASE_SERVICE_ROLE_KEY");

  if (!key) {
    console.error("[rh-public-api] SUPABASE_SECRET_KEY ausente no Cloudflare Worker.");
    throw new ApiError("Serviço de RH temporariamente indisponível. Contate o administrador.", 503);
  }

  // A chave sb_secret_ é uma API key opaca: usamos apikey e não a tratamos como JWT.
  const fetchComChave: typeof fetch = (input, init) => {
    const requestHeaders = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, header) => requestHeaders.set(header, value));
    }
    requestHeaders.set("apikey", key);
    if (requestHeaders.get("Authorization") === "Bearer " + key) {
      requestHeaders.delete("Authorization");
    }
    return fetch(input, { ...init, headers: requestHeaders });
  };

  return createClient(url, key, {
    global: { fetch: fetchComChave },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function getIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown"
  ).slice(0, 64);
}

async function hashIdentificador(secret: string, value: string): Promise<string> {
  const bytes = new TextEncoder().encode(secret + "|" + value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function validarTurnstile(env: WorkerEnv, token: string, ip: string): Promise<void> {
  const secret = getEnvValue(env, "TURNSTILE_SECRET_KEY");
  if (!secret) {
    console.error("[rh-public-api] TURNSTILE_SECRET_KEY ausente no Cloudflare Worker.");
    throw new ApiError("Serviço de segurança temporariamente indisponível. Contate o administrador.", 503);
  }
  if (!token || token.length > 4096) {
    throw new ApiError("Conclua a verificação de segurança antes de continuar.", 400);
  }

  const body = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") body.set("remoteip", ip);

  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch {
    throw new ApiError("Não foi possível validar a verificação de segurança. Tente novamente.", 503);
  }

  if (!response.ok) {
    throw new ApiError("O serviço de verificação está temporariamente indisponível.", 503);
  }

  const result = await response.json() as {
    success?: boolean;
    hostname?: string;
    "error-codes"?: string[];
  };

  if (!result.success) {
    console.warn(
      "[rh-public-api] Turnstile recusou o token:",
      (result["error-codes"] ?? []).join(",") || "sem código",
    );
    throw new ApiError("A verificação de segurança expirou ou não foi concluída. Atualize o desafio e tente novamente.", 403);
  }

  const hostname = String(result.hostname ?? "").toLowerCase();
  if (!new Set([
    "sistemas.saudecajati.com.br",
    "projeto-departamento-de-gestao.pablohrogerio.workers.dev",
  ]).has(hostname)) {
    console.warn("[rh-public-api] Hostname Turnstile não autorizado:", hostname || "ausente");
    throw new ApiError("A verificação foi concluída em um endereço não autorizado.", 403);
  }
}

async function aplicarLimiteDeTentativas(
  env: WorkerEnv,
  admin: ReturnType<typeof createAdminClient>,
  cpf: string,
  ip: string,
): Promise<void> {
  const salt = getEnvValue(env, "RH_INTERCORRENCIA_PUBLIC_RATE_SECRET")
    || getEnvValue(env, "TURNSTILE_SECRET_KEY");
  if (!salt) {
    throw new ApiError("Serviço público temporariamente indisponível.", 503);
  }

  const hashes = [
    await hashIdentificador(salt, "ip:" + ip),
    await hashIdentificador(salt, "cpf:" + cpf),
  ];
  const { data, error } = await admin.rpc("gestao_rh_publica_limitar_tentativas", {
    p_chaves: hashes,
    p_limite: 10,
    p_janela_segundos: 900,
  });

  if (error) {
    console.error("[rh-public-api] Falha no controle de tentativas:", error.message);
    throw new ApiError("Serviço público temporariamente indisponível.", 503);
  }
  if (data !== true) {
    throw new ApiError("Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.", 429);
  }
}

async function buscarServidor(admin: ReturnType<typeof createAdminClient>, cpf: string) {
  const { data, error } = await admin
    .from("gestao_rh_servidores")
    .select("id,nome_completo,ativo")
    .eq("cpf", cpf)
    .eq("ativo", true)
    .maybeSingle();

  if (error) {
    console.error("[rh-public-api] Erro na consulta de servidor:", error.message);
    throw new ApiError("Não foi possível consultar o cadastro agora. Tente novamente mais tarde.", 503);
  }
  if (!data) {
    throw new ApiError("Não foi possível confirmar o cadastro. Confira o CPF ou procure o RH da sua unidade.", 404);
  }
  return data;
}

async function processarAcao(request: Request, env: WorkerEnv, body: ActionBody) {
  const cpf = digits(body.cpf);
  if (!cpfValido(cpf)) {
    throw new ApiError("Não foi possível confirmar o cadastro. Confira o CPF informado.", 400);
  }

  const ip = getIp(request);
  await validarTurnstile(env, String(body.turnstileToken ?? ""), ip);

  const admin = createAdminClient(env);
  await aplicarLimiteDeTentativas(env, admin, cpf, ip);

  if (body.action === "buscar-servidor" || body.action === "consultar-banco-horas") {
    const servidor = await buscarServidor(admin, cpf);
    const { data: movimentos, error } = await admin
      .from("gestao_rh_banco_horas_movimentos")
      .select("id,categoria,tipo_movimento,minutos,observacao,created_at")
      .eq("servidor_id", servidor.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[rh-public-api] Erro ao consultar banco de horas:", error.message);
      throw new ApiError("Não foi possível consultar o banco de horas agora. Tente novamente.", 503);
    }
    const itens = movimentos ?? [];
    const devedoras = itens.filter((m) => m.categoria === "devedoras").reduce((s, m) => s + Number(m.minutos), 0);
    const compensacao = itens.filter((m) => m.categoria === "compensacao").reduce((s, m) => s + Number(m.minutos), 0);
    const saldoLiquido = devedoras - compensacao;
    return {
      servidor_id: servidor.id,
      nome_completo: servidor.nome_completo,
      saldo_devedor_minutos: Math.max(0, saldoLiquido),
      saldo_positivo_minutos: Math.max(0, -saldoLiquido),
      saldo_quitado: saldoLiquido === 0,
      movimentos: itens,
    };
  }

  if (body.action === "consultar-banco-horas") {
    const servidor = await buscarServidor(admin, cpf);
    const { data: movimentos, error } = await admin
      .from("gestao_rh_banco_horas_movimentos")
      .select("id,categoria,tipo_movimento,minutos,observacao,created_at")
      .eq("servidor_id", servidor.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[rh-public-api] Erro ao consultar extrato:", error.message);
      throw new ApiError("Não foi possível consultar o banco de horas agora. Tente novamente.", 503);
    }
    const itens = movimentos ?? [];
    const devedoras = itens.filter((m) => m.categoria === "devedoras").reduce((s, m) => s + Number(m.minutos), 0);
    const compensacao = itens.filter((m) => m.categoria === "compensacao").reduce((s, m) => s + Number(m.minutos), 0);
    const saldoLiquido = devedoras - compensacao;
    return {
      servidor_id: servidor.id,
      nome_completo: servidor.nome_completo,
      saldo_devedor_minutos: Math.max(0, saldoLiquido),
      saldo_positivo_minutos: Math.max(0, -saldoLiquido),
      saldo_quitado: saldoLiquido === 0,
      movimentos: itens,
    };
  }

  if (body.action !== "registrar-intercorrencia") {
    throw new ApiError("Operação inválida.", 400);
  }

  const servidorId = String(body.servidor_id ?? "").trim();
  const tipo = body.tipo;
  const dataReferencia = String(body.data_referencia ?? "");
  const horario = String(body.horario ?? "");
  const horaEntrada = String(body.hora_entrada ?? "");
  const horaSaida = String(body.hora_saida ?? "");
  const justificativa = String(body.justificativa ?? "").trim();

  if (!servidorId) throw new ApiError("Refaça a consulta do CPF antes de registrar.", 400);
  if (!["Esquecimento", "Reposição", "Horas a compensar"].includes(String(tipo))) {
    throw new ApiError("Selecione uma ocorrência válida.", 400);
  }
  if (!dataValida(dataReferencia)) throw new ApiError("Informe uma data válida.", 400);
  if (justificativa.length < 10 || justificativa.length > 2000) {
    throw new ApiError("A justificativa deve ter entre 10 e 2.000 caracteres.", 400);
  }

  let minutos = 0;
  let natureza: "sem_movimento" | "reposicao" | "credito" = "sem_movimento";
  let horarioDb: string | null = null;
  let horaEntradaDb: string | null = null;
  let horaSaidaDb: string | null = null;

  if (tipo === "Esquecimento") {
    if (!horarioValido(horario)) {
      throw new ApiError("Informe o horário exato do esquecimento.", 400);
    }
    horarioDb = horario;
  } else {
    if (!horarioValido(horaEntrada) || !horarioValido(horaSaida)) {
      throw new ApiError("Informe os horários de entrada e saída.", 400);
    }
    minutos = minutosEntre(horaEntrada, horaSaida);
    if (minutos <= 0) {
      throw new ApiError("O horário de saída deve ser posterior ao de entrada, limitado a 16 horas.", 400);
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
    throw new ApiError("Não foi possível confirmar seu cadastro. Refaça a consulta do CPF.", 404);
  }

  const competencia = dataReferencia.slice(0, 7) + "-01";
  const { data: fechamento, error: fechamentoError } = await admin
    .from("gestao_rh_competencias")
    .select("encerrada")
    .eq("setor_id", servidor.setor_id)
    .eq("competencia", competencia)
    .maybeSingle();

  if (fechamentoError) {
    console.error("[rh-public-api] Falha ao conferir competência:", fechamentoError.message);
    throw new ApiError("Não foi possível verificar a competência da unidade.", 503);
  }
  if (fechamento?.encerrada) {
    throw new ApiError("A competência desta data já foi encerrada pela unidade. Procure o RH para orientação.", 409);
  }

  const { data: registro, error: registroError } = await admin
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

  if (registroError || !registro) {
    console.error("[rh-public-api] Falha ao registrar intercorrência:", registroError?.message ?? "registro vazio");
    throw new ApiError("Não foi possível registrar a intercorrência. Confira os dados e tente novamente.", 503);
  }

  return {
    protocolo: registro.id,
    nome_completo: servidor.nome_completo,
  };
}

export async function handleRhPublicWorkerRequest(request: Request, rawEnv: unknown): Promise<Response> {
  const origin = request.headers.get("Origin");
  const headers = headersFor(origin);

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse({ error: "Origem não autorizada." }, 403, origin);
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Método não permitido." }, 405, origin);
  }

  try {
    const contentLength = Number(request.headers.get("Content-Length") ?? "0");
    if (contentLength > 12000) throw new ApiError("Solicitação muito grande.", 413);

    const text = await request.text();
    if (text.length > 12000) throw new ApiError("Solicitação muito grande.", 413);

    let body: ActionBody;
    try {
      body = JSON.parse(text) as ActionBody;
    } catch {
      throw new ApiError("Solicitação inválida.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError("Solicitação inválida.", 400);
    }

    const env = rawEnv && typeof rawEnv === "object" ? rawEnv as WorkerEnv : {};
    const result = await processarAcao(request, env, body);
    return jsonResponse(result, 200, origin);
  } catch (error) {
    if (error instanceof ApiError) {
      return jsonResponse({ error: error.message }, error.status, origin);
    }
    console.error(
      "[rh-public-api] Erro inesperado:",
      error instanceof Error ? error.message : "erro desconhecido",
    );
    return jsonResponse({ error: "Não foi possível concluir a operação. Tente novamente mais tarde." }, 500, origin);
  }
}
