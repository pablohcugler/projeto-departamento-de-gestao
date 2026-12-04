import { supabase } from "@/integrations/supabase/client";

export const CHAVE_LIMITE_ANEXOS = "limite_anexos_mb";
export const QUERY_KEY_LIMITE_ANEXOS = ["configuracao-sistema", CHAVE_LIMITE_ANEXOS] as const;

export const LIMITE_ANEXOS_PADRAO_MB = 15;
export const LIMITE_ANEXOS_MIN_MB = 1;
export const LIMITE_ANEXOS_MAX_MB = 50;

export async function obterLimiteAnexosMB(): Promise<number> {
  const { data, error } = await supabase
    .from("configuracoes_sistema")
    .select("valor")
    .eq("chave", CHAVE_LIMITE_ANEXOS)
    .maybeSingle();

  if (error) throw error;

  const configuracao = data?.valor as { limite_mb?: unknown } | null;
  const limite = Number(configuracao?.limite_mb);

  if (!Number.isInteger(limite) || limite < LIMITE_ANEXOS_MIN_MB || limite > LIMITE_ANEXOS_MAX_MB) {
    return LIMITE_ANEXOS_PADRAO_MB;
  }

  return limite;
}

export function validarTamanhoAnexo(
  arquivo: Pick<File, "name" | "size">,
  limiteMB: number = LIMITE_ANEXOS_PADRAO_MB,
): string | null {
  if (!Number.isFinite(arquivo.size) || arquivo.size <= 0) {
    return `O arquivo "${arquivo.name}" está vazio ou inválido.`;
  }

  const limiteBytes = limiteMB * 1024 * 1024;
  if (arquivo.size > limiteBytes) {
    return `O arquivo "${arquivo.name}" ultrapassa o limite de ${limiteMB} MB definido pelo administrador.`;
  }

  return null;
}
