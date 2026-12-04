import { supabase } from "@/integrations/supabase/client";
import { formatarTamanhoArquivo, otimizarPdfAnexo, type ResultadoOtimizacaoPdf } from "@/lib/pdf-compression";

const BUCKET = "anexos";
const PASTA_BACKUP = "__pdf_compaction_backups__";
const TAMANHO_PAGINA_LISTAGEM = 1000;

export type ProgressoCompactacaoAcervo = {
  fase: "listando" | "otimizando";
  total: number;
  processados: number;
  atual: string;
  comprimidos: number;
  semReducao: number;
  ignorados: number;
  erros: number;
  bytesOriginais: number;
  bytesFinais: number;
  avisos: string[];
};

export type RelatorioCompactacaoAcervo = Omit<ProgressoCompactacaoAcervo, "fase" | "atual">;

async function listarPdfsDoBucket(): Promise<string[]> {
  const bucket = supabase.storage.from(BUCKET);
  const encontrados: string[] = [];

  async function percorrer(prefixo: string): Promise<void> {
    let offset = 0;
    while (true) {
      const { data, error } = await bucket.list(prefixo, {
        limit: TAMANHO_PAGINA_LISTAGEM,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error("Não foi possível listar o armazenamento de anexos: " + error.message);

      for (const item of data ?? []) {
        const caminho = prefixo ? prefixo + "/" + item.name : item.name;
        const pasta = item.id === null && item.metadata === null;
        if (pasta) {
          if (caminho !== PASTA_BACKUP && !caminho.startsWith(PASTA_BACKUP + "/")) {
            await percorrer(caminho);
          }
        } else if (/\.pdf$/i.test(item.name)) {
          encontrados.push(caminho);
        }
      }

      if (!data || data.length < TAMANHO_PAGINA_LISTAGEM) break;
      offset += data.length;
    }
  }

  await percorrer("");
  return encontrados.sort((a, b) => a.localeCompare(b, "pt-BR"));
}

async function atualizarTamanhoNosRegistros(caminho: string, tamanho: number): Promise<string[]> {
  const atualizacoes = await Promise.all([
    supabase.from("adiantamento_notas").update({ arquivo_tamanho_bytes: tamanho }).eq("arquivo_caminho", caminho),
    supabase.from("adiantamento_nota_documentos").update({ arquivo_tamanho_bytes: tamanho }).eq("arquivo_caminho", caminho),
    supabase.from("adiantamento_prestacao_arquivos").update({ arquivo_tamanho_bytes: tamanho }).eq("arquivo_caminho", caminho),
  ]);

  return atualizacoes
    .map((item) => item.error?.message)
    .filter((mensagem): mensagem is string => !!mensagem);
}

export async function compactarPdfsDoAcervo(
  informarProgresso: (progresso: ProgressoCompactacaoAcervo) => void,
): Promise<RelatorioCompactacaoAcervo> {
  const estado: ProgressoCompactacaoAcervo = {
    fase: "listando",
    total: 0,
    processados: 0,
    atual: "",
    comprimidos: 0,
    semReducao: 0,
    ignorados: 0,
    erros: 0,
    bytesOriginais: 0,
    bytesFinais: 0,
    avisos: [],
  };

  informarProgresso({ ...estado });
  const arquivos = await listarPdfsDoBucket();
  estado.fase = "otimizando";
  estado.total = arquivos.length;
  informarProgresso({ ...estado });

  const bucket = supabase.storage.from(BUCKET);
  for (const caminho of arquivos) {
    estado.atual = caminho;
    try {
      const { data: originalBaixado, error: erroDownload } = await bucket.download(caminho);
      if (erroDownload || !originalBaixado) {
        throw new Error("Falha no download: " + (erroDownload?.message ?? "arquivo indisponível"));
      }

      const original = new Blob([await originalBaixado.arrayBuffer()], { type: "application/pdf" });
      estado.bytesOriginais += original.size;
      estado.bytesFinais += original.size;
      const preparado = await otimizarPdfAnexo(original);

      if (preparado.resultado?.status === "skipped") {
        estado.ignorados++;
      } else if (preparado.resultado?.status !== "optimized" || preparado.arquivo.size >= original.size) {
        estado.semReducao++;
      } else {
        const backup = PASTA_BACKUP + "/" + crypto.randomUUID() + ".pdf";
        const { error: erroBackup } = await bucket.upload(backup, original, {
          contentType: "application/pdf",
          upsert: false,
        });
        if (erroBackup) throw new Error("Não foi possível criar a cópia temporária de segurança: " + erroBackup.message);

        const { error: erroRemocao } = await bucket.remove([caminho]);
        if (erroRemocao) {
          await bucket.remove([backup]);
          throw new Error("Não foi possível substituir o arquivo original: " + erroRemocao.message);
        }

        const { error: erroEnvio } = await bucket.upload(caminho, preparado.arquivo, {
          contentType: "application/pdf",
          upsert: false,
        });

        if (erroEnvio) {
          const { error: erroRestauracao } = await bucket.upload(caminho, original, {
            contentType: "application/pdf",
            upsert: false,
          });
          if (!erroRestauracao) {
            await bucket.remove([backup]);
            throw new Error("A versão otimizada não pôde ser gravada; o original foi restaurado. " + erroEnvio.message);
          }
          estado.avisos.push("O original não pôde ser restaurado em " + caminho + ". Cópia de segurança preservada em " + backup + ".");
          throw new Error("Falha na substituição e na restauração. A cópia de segurança temporária foi preservada.");
        }

        const avisosMetadados = await atualizarTamanhoNosRegistros(caminho, preparado.arquivo.size);
        if (avisosMetadados.length) {
          estado.avisos.push("Arquivo " + caminho + " comprimido, mas houve falha ao atualizar o tamanho registrado: " + avisosMetadados.join("; "));
        }

        const { error: erroLimpezaBackup } = await bucket.remove([backup]);
        if (erroLimpezaBackup) {
          estado.avisos.push("PDF otimizado, mas a cópia temporária não pôde ser removida: " + backup);
        }

        estado.comprimidos++;
        estado.bytesFinais += preparado.arquivo.size - original.size;
      }
    } catch (erro) {
      estado.erros++;
      estado.avisos.push(caminho + ": " + (erro instanceof Error ? erro.message : "erro desconhecido"));
    } finally {
      estado.processados++;
      informarProgresso({ ...estado });
    }
  }

  return {
    total: estado.total,
    processados: estado.processados,
    comprimidos: estado.comprimidos,
    semReducao: estado.semReducao,
    ignorados: estado.ignorados,
    erros: estado.erros,
    bytesOriginais: estado.bytesOriginais,
    bytesFinais: estado.bytesFinais,
    avisos: estado.avisos,
  };
}

export function resumoEconomiaAcervo(relatorio: RelatorioCompactacaoAcervo): string {
  const economia = Math.max(0, relatorio.bytesOriginais - relatorio.bytesFinais);
  const percentual = relatorio.bytesOriginais > 0 ? (economia / relatorio.bytesOriginais) * 100 : 0;
  return formatarTamanhoArquivo(economia) + " economizados (" + percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%)";
}

export function economiaArquivoPdf(resultado: ResultadoOtimizacaoPdf): string {
  return formatarTamanhoArquivo(Math.max(0, resultado.before - resultado.after));
}
