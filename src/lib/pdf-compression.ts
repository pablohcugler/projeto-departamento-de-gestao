export type ResultadoOtimizacaoPdf = {
  status: "optimized" | "unchanged" | "skipped";
  before: number;
  after: number;
  images: number;
  reason?: string;
};

export type PdfPreparado = {
  arquivo: Blob;
  resultado: ResultadoOtimizacaoPdf | null;
};

type WorkerResponse = {
  id: number;
  result?: ResultadoOtimizacaoPdf;
  bytes?: ArrayBuffer;
  error?: string;
};

type Pendencia = {
  resolve: (value: WorkerResponse) => void;
  reject: (reason: Error) => void;
};

let worker: Worker | null = null;
let sequencia = 0;
const pendencias = new Map<number, Pendencia>();

function obterWorker(): Worker {
  if (worker) return worker;

  const instancia = new Worker(new URL("./pdf-compression.worker.ts", import.meta.url), {
    type: "module",
  });

  instancia.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const resposta = event.data;
    const pendente = pendencias.get(resposta.id);
    if (!pendente) return;
    pendencias.delete(resposta.id);
    if (resposta.error) pendente.reject(new Error(resposta.error));
    else pendente.resolve(resposta);
  };

  instancia.onerror = (event) => {
    const erro = new Error(event.message || "Falha no processamento do PDF.");
    for (const pendente of pendencias.values()) pendente.reject(erro);
    pendencias.clear();
    instancia.terminate();
    if (worker === instancia) worker = null;
  };

  worker = instancia;
  return instancia;
}

async function executarWorker(bytes: ArrayBuffer): Promise<WorkerResponse> {
  const instancia = obterWorker();
  const id = ++sequencia;

  return new Promise<WorkerResponse>((resolve, reject) => {
    pendencias.set(id, { resolve, reject });
    try {
      instancia.postMessage({ id, bytes }, [bytes]);
    } catch (erro) {
      pendencias.delete(id);
      reject(erro instanceof Error ? erro : new Error("Não foi possível iniciar a otimização do PDF."));
    }
  });
}

export function ehPdf(arquivo: Blob & { name?: string }): boolean {
  return arquivo.type.toLowerCase() === "application/pdf" || (arquivo.name ?? "").toLowerCase().endsWith(".pdf");
}

/**
 * Otimiza imagens JPEG RGB internas sem rasterizar páginas, texto ou elementos vetoriais.
 * PDFs assinados, protegidos ou incompatíveis são retornados intactos.
 */
export async function otimizarPdfAnexo(arquivo: Blob & { name?: string }): Promise<PdfPreparado> {
  if (!ehPdf(arquivo)) return { arquivo, resultado: null };

  try {
    const original = await arquivo.arrayBuffer();
    const resposta = await executarWorker(original);
    const resultado = resposta.result;
    if (!resultado || resultado.status !== "optimized" || !resposta.bytes) {
      return { arquivo, resultado: resultado ?? null };
    }

    return {
      arquivo: new Blob([resposta.bytes], { type: "application/pdf" }),
      resultado,
    };
  } catch (erro) {
    console.warn("O PDF será anexado sem otimização porque o processamento não pôde ser concluído:", erro);
    return {
      arquivo,
      resultado: {
        status: "skipped",
        before: arquivo.size,
        after: arquivo.size,
        images: 0,
        reason: "O mecanismo de otimização não ficou disponível; o original foi preservado.",
      },
    };
  }
}

export function formatarTamanhoArquivo(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const unidades = ["B", "KB", "MB", "GB"];
  const indice = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), unidades.length - 1);
  const valor = bytes / Math.pow(1024, indice);
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: indice === 0 ? 0 : 2 }) + " " + unidades[indice];
}
