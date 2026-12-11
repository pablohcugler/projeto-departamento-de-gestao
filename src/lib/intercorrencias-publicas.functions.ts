import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

type TipoIntercorrencia = "Esquecimento" | "Reposição" | "Horas a compensar";

type CloudflareRequest = Request & {
  runtime?: {
    cloudflare?: {
      env?: Record<string, unknown>;
    };
  };
};

// No adapter Nitro/Cloudflare, os bindings estão associados à Request ativa.
// Lê-os por requisição e mantém process.env como fallback para outros ambientes.
function variavelServidor(nome: string): string {
  let binding: unknown;
  try {
    const request = getRequest() as CloudflareRequest;
    binding = request.runtime?.cloudflare?.env?.[nome];
  } catch {
    binding = undefined;
  }

  if (typeof binding === "string" && binding.trim()) return binding.trim();
  if (typeof process !== "undefined") return process.env?.[nome]?.trim() ?? "";
  return "";
}

// O cliente Supabase administrativo gerado pelo projeto lê as credenciais em
// process.env. Sincroniza somente dentro do handler, nunca no módulo/navegador.
function sincronizarBindingsServidor() {
  if (typeof process === "undefined") return;
  const nomes = [
    "TURNSTILE_SITE_KEY",
    "TURNSTILE_SECRET_KEY",
    "RH_INTERCORRENCIA_PUBLIC_RATE_SECRET",
    "SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ];
  for (const nome of nomes) {
    const valor = variavelServidor(nome);
    if (valor) process.env[nome] = valor;
  }
}

export const obterConfiguracaoTurnstilePublica = createServerFn({ method: "GET" })
  .handler(async () => {
    sincronizarBindingsServidor();
    const siteKey = variavelServidor("TURNSTILE_SITE_KEY")
      || variavelServidor("VITE_TURNSTILE_SITE_KEY");
    return {
      siteKey,
      secretConfigurado: Boolean(variavelServidor("TURNSTILE_SECRET_KEY")),
    };
  });

function digits(value: string) {
  return String(value ?? "").replace(/\D/g, "");
}

function cpfValido(value: string) {
  const cpf = digits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (base: string, weight: number) => {
    let sum = 0;
    for (let i = 0; i < base.length; i += 1) sum += Number(base[i]) * (weight - i);
    const result = (sum * 10) % 11;
    return result === 10 ? 0 : result;
  };
  return calc(cpf.slice(0, 9), 10) === Number(cpf[9]) &&
    calc(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

function dataValida(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function minutosEntre(inicio: string, fim: string) {
  const [hi, mi] = inicio.split(":").map(Number);
  const [hf, mf] = fim.split(":").map(Number);
  if ([hi, mi, hf, mf].some((n) => !Number.isInteger(n))) return -1;
  const totalInicio = hi * 60 + mi;
  const totalFim = hf * 60 + mf;
  const total = totalFim - totalInicio;
  return total > 0 && total <= 16 * 60 ? total : -1;
}

async function hashIdentificador(salt: string, value: string) {
  const bytes = new TextEncoder().encode(salt + "|" + value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function verificarTurnstile(token: string, ip: string) {
  const secret = variavelServidor("TURNSTILE_SECRET_KEY");
  if (!secret) {
    throw new Error("O formulário público ainda não foi ativado pelo administrador. Entre em contato com o RH.");
  }
  if (!token || token.length > 4096) {
    throw new Error("Conclua a verificação de segurança antes de continuar.");
  }
  const form = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") form.set("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (!response.ok) throw new Error("Não foi possível validar a verificação de segurança. Tente novamente.");
  const result = await response.json() as { success?: boolean };
  if (!result.success) throw new Error("A verificação de segurança expirou ou não foi concluída. Tente novamente.");
}

async function protegerTentativas(cpf: string, ip: string) {
  const secret = variavelServidor("RH_INTERCORRENCIA_PUBLIC_RATE_SECRET")
    || variavelServidor("TURNSTILE_SECRET_KEY");
  if (!secret) throw new Error("Serviço público temporariamente indisponível.");
  const keys = [
    await hashIdentificador(secret, "ip:" + ip),
    await hashIdentificador(secret, "cpf:" + cpf),
  ];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("gestao_rh_publica_limitar_tentativas", {
    p_chaves: keys,
    p_limite: 10,
    p_janela_segundos: 900,
  });
  if (error) {
    console.error("Falha no controle de tentativas do formulário público:", error.message);
    throw new Error("Serviço público temporariamente indisponível.");
  }
  if (data !== true) throw new Error("Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
}

function contextoPublico() {
  const request = getRequest();
  const ip = request.headers.get("cf-connecting-ip")?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
  return { ip: ip.slice(0, 64) };
}

export const buscarServidorIntercorrenciaPublica = createServerFn({ method: "POST" })
  .inputValidator((input: { cpf: string; turnstileToken: string }) => {
    const cpf = digits(String(input?.cpf ?? ""));
    const turnstileToken = String(input?.turnstileToken ?? "");
    if (!cpfValido(cpf)) throw new Error("Não foi possível confirmar o cadastro. Confira o CPF informado.");
    if (!turnstileToken) throw new Error("Conclua a verificação de segurança.");
    return { cpf, turnstileToken };
  })
  .handler(async ({ data }) => {
    sincronizarBindingsServidor();
    const { ip } = contextoPublico();
    await verificarTurnstile(data.turnstileToken, ip);
    await protegerTentativas(data.cpf, ip);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: servidor, error } = await supabaseAdmin
      .from("gestao_rh_servidores")
      .select("id,nome_completo,ativo")
      .eq("cpf", data.cpf)
      .eq("ativo", true)
      .maybeSingle();

    if (error) {
      console.error("Falha na consulta pública do cadastro do servidor:", error.message);
      throw new Error("Não foi possível consultar o cadastro agora. Tente novamente mais tarde.");
    }
    if (!servidor) {
      throw new Error("Não foi possível confirmar o cadastro. Confira o CPF ou procure o RH da sua unidade.");
    }

    return {
      servidor_id: servidor.id,
      nome_completo: servidor.nome_completo,
    };
  });

type NovoRegistroPublico = {
  cpf: string;
  servidor_id: string;
  turnstileToken: string;
  tipo: TipoIntercorrencia;
  data_referencia: string;
  horario?: string;
  hora_entrada?: string;
  hora_saida?: string;
  justificativa: string;
};

export const registrarIntercorrenciaPublica = createServerFn({ method: "POST" })
  .inputValidator((input: NovoRegistroPublico) => {
    const cpf = digits(String(input?.cpf ?? ""));
    const servidor_id = String(input?.servidor_id ?? "").trim();
    const turnstileToken = String(input?.turnstileToken ?? "");
    const tipo = input?.tipo;
    const data_referencia = String(input?.data_referencia ?? "");
    const horario = String(input?.horario ?? "");
    const hora_entrada = String(input?.hora_entrada ?? "");
    const hora_saida = String(input?.hora_saida ?? "");
    const justificativa = String(input?.justificativa ?? "").trim();

    if (!cpfValido(cpf) || !servidor_id || !turnstileToken) throw new Error("Confira seus dados e conclua a verificação de segurança.");
    if (!["Esquecimento", "Reposição", "Horas a compensar"].includes(tipo)) throw new Error("Selecione uma ocorrência válida.");
    if (!dataValida(data_referencia)) throw new Error("Informe uma data válida.");
    if (justificativa.length < 10 || justificativa.length > 2000) throw new Error("A justificativa deve ter entre 10 e 2.000 caracteres.");

    if (tipo === "Esquecimento") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horario)) throw new Error("Informe o horário exato do esquecimento.");
    } else {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora_entrada) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora_saida)) {
        throw new Error("Informe os horários de entrada e saída.");
      }
      if (minutosEntre(hora_entrada, hora_saida) <= 0) {
        throw new Error("O horário de saída deve ser posterior ao de entrada, limitado a 16 horas.");
      }
    }
    return {
      cpf, servidor_id, turnstileToken, tipo, data_referencia,
      horario: horario || null,
      hora_entrada: hora_entrada || null,
      hora_saida: hora_saida || null,
      justificativa,
    };
  })
  .handler(async ({ data }) => {
    sincronizarBindingsServidor();
    const { ip } = contextoPublico();
    await verificarTurnstile(data.turnstileToken, ip);
    await protegerTentativas(data.cpf, ip);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: servidor, error: servidorError } = await supabaseAdmin
      .from("gestao_rh_servidores")
      .select("id,nome_completo,cpf,setor_id,ativo")
      .eq("id", data.servidor_id)
      .eq("cpf", data.cpf)
      .eq("ativo", true)
      .maybeSingle();

    if (servidorError || !servidor) {
      throw new Error("Não foi possível confirmar seu cadastro. Refaça a consulta do CPF.");
    }

    const competencia = data.data_referencia.slice(0, 7) + "-01";
    const { data: fechamento, error: fechamentoError } = await supabaseAdmin
      .from("gestao_rh_competencias")
      .select("encerrada")
      .eq("setor_id", servidor.setor_id)
      .eq("competencia", competencia)
      .maybeSingle();
    if (fechamentoError) throw new Error("Não foi possível verificar a competência da unidade.");
    if (fechamento?.encerrada) {
      throw new Error("A competência desta data já foi encerrada pela unidade. Procure o RH para orientação.");
    }

    const minutos = data.tipo === "Esquecimento"
      ? 0
      : minutosEntre(data.hora_entrada ?? "", data.hora_saida ?? "");
    const natureza = data.tipo === "Reposição"
      ? "reposicao"
      : data.tipo === "Horas a compensar"
        ? "credito"
        : "sem_movimento";

    const { data: registro, error } = await supabaseAdmin
      .from("gestao_rh_intercorrencias_externas")
      .insert({
        servidor_id: servidor.id,
        setor_id: servidor.setor_id,
        competencia,
        tipo: data.tipo,
        data_referencia: data.data_referencia,
        horario: data.horario,
        hora_entrada: data.hora_entrada,
        hora_saida: data.hora_saida,
        justificativa: data.justificativa,
        minutos_calculados: minutos,
        natureza_horas: natureza,
      })
      .select("id")
      .single();

    if (error || !registro) {
      console.error("Falha ao registrar intercorrência pública:", error?.message);
      throw new Error("Não foi possível registrar a intercorrência. Confira os dados e tente novamente.");
    }

    return { protocolo: registro.id, nome_completo: servidor.nome_completo };
  });
