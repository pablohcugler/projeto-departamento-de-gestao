import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFString, PDFDict } from "pdf-lib";

type WorkerRequest = { id: number; bytes: ArrayBuffer };
type WorkerResult = {
  status: "optimized" | "unchanged" | "skipped";
  before: number;
  after: number;
  images: number;
  reason?: string;
};
type WorkerResponse = { id: number; result?: WorkerResult; bytes?: ArrayBuffer; error?: string };

const MARKER = "GSCompactV1";
const JPEG_QUALITY = 0.86;
const MIN_IMAGE_BYTES = 180_000;
const MIN_PIXELS = 1_000_000;
const MAX_PIXELS = 28_000_000;

function getNumber(dict: InstanceType<typeof PDFDict>, key: string): number | null {
  const value = dict.get(PDFName.of(key));
  return value instanceof PDFNumber ? value.asNumber() : null;
}

function detectarRestricao(bytes: Uint8Array): "assinado" | "pdfa" | null {
  // Uma regravação altera os bytes e invalida assinaturas digitais; PDF/A também
  // é preservado integralmente para não comprometer sua conformidade documental.
  const texto = new TextDecoder("latin1").decode(bytes);
  if (/\/ByteRange\s*\[|\/Type\s*\/Sig\b|\/FT\s*\/Sig\b|\/DocMDP\b|\/UR3\b/i.test(texto)) return "assinado";
  if (/pdfaid:part|GTS_PDFA/i.test(texto)) return "pdfa";
  return null;
}

function jaFoiOtimizado(documento: PDFDocument): boolean {
  const referencia = documento.context.trailerInfo.Info;
  if (!referencia) return false;
  const info = documento.context.lookupMaybe(referencia, PDFDict);
  return !!info?.has(PDFName.of(MARKER));
}

async function otimizar(bytes: Uint8Array): Promise<{ result: WorkerResult; bytes?: Uint8Array }> {
  const before = bytes.byteLength;
  if (before < 80_000) {
    return { result: { status: "skipped", before, after: before, images: 0, reason: "Arquivo pequeno; não há ganho esperado." } };
  }
  const restricao = detectarRestricao(bytes);
  if (restricao === "assinado") {
    return { result: { status: "skipped", before, after: before, images: 0, reason: "PDF com assinatura digital ou certificação; preservado sem alterações." } };
  }
  if (restricao === "pdfa") {
    return { result: { status: "skipped", before, after: before, images: 0, reason: "PDF/A identificado; preservado para evitar alterar sua conformidade." } };
  }

  let documento: PDFDocument;
  try {
    documento = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : "PDF não compatível";
    const protegido = /encrypt|password|senha/i.test(mensagem);
    return {
      result: {
        status: "skipped",
        before,
        after: before,
        images: 0,
        reason: protegido ? "PDF protegido por senha/criptografia." : "PDF danificado ou com estrutura não compatível; arquivo preservado.",
      },
    };
  }

  try {
    if (jaFoiOtimizado(documento)) {
      return { result: { status: "skipped", before, after: before, images: 0, reason: "Este PDF já passou pela otimização automática." } };
    }

    const candidatos = documento.context.enumerateIndirectObjects().filter(([, objeto]) => {
      if (!(objeto instanceof PDFRawStream)) return false;
      const dicionario = objeto.dict;
      const tipo = dicionario.get(PDFName.of("Subtype"));
      const filtro = dicionario.get(PDFName.of("Filter"));
      const cor = dicionario.get(PDFName.of("ColorSpace"));
      const bits = getNumber(dicionario, "BitsPerComponent");
      const largura = getNumber(dicionario, "Width");
      const altura = getNumber(dicionario, "Height");
      const nomeFiltro = filtro instanceof PDFName ? filtro.toString() : "";
      return tipo?.toString() === "/Image"
        && nomeFiltro === "/DCTDecode"
        && cor?.toString() === "/DeviceRGB"
        && bits === 8
        && largura !== null
        && altura !== null
        && largura * altura >= MIN_PIXELS
        && largura * altura <= MAX_PIXELS
        && !dicionario.has(PDFName.of("SMask"))
        && !dicionario.has(PDFName.of("Mask"))
        && !dicionario.has(PDFName.of("ImageMask"))
        && !dicionario.has(PDFName.of("SMaskInData"))
        && !dicionario.has(PDFName.of("Decode"))
        && !dicionario.has(PDFName.of("DecodeParms"))
        && objeto.contents.byteLength >= MIN_IMAGE_BYTES;
    });

    let imagensOtimizadas = 0;
    for (const [referencia, objeto] of candidatos) {
      if (!(objeto instanceof PDFRawStream)) continue;
      let bitmap: ImageBitmap | null = null;
      try {
        const jpegOriginal = objeto.contents.slice();
        bitmap = await createImageBitmap(new Blob([jpegOriginal.buffer as ArrayBuffer], { type: "image/jpeg" }));
        const largura = bitmap.width;
        const altura = bitmap.height;
        const canvas = new OffscreenCanvas(largura, altura);
        const contexto = canvas.getContext("2d", { alpha: false });
        if (!contexto) continue;
        contexto.drawImage(bitmap, 0, 0, largura, altura);
        const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY });
        const jpegNovo = new Uint8Array(await blob.arrayBuffer());

        // Só substitui quando a economia é material, evitando perda visual sem benefício.
        if (jpegNovo.byteLength >= jpegOriginal.byteLength * 0.92) continue;

        objeto.dict.set(PDFName.of("Length"), PDFNumber.of(jpegNovo.byteLength));
        documento.context.assign(referencia, PDFRawStream.of(objeto.dict, jpegNovo));
        imagensOtimizadas++;
      } catch {
        // Uma imagem incompatível não impede o processamento das demais nem altera o original.
      } finally {
        bitmap?.close();
      }
    }

    if (imagensOtimizadas === 0) {
      return { result: { status: "unchanged", before, after: before, images: 0, reason: "Nenhuma imagem JPEG compatível apresentou economia suficiente." } };
    }

    let infoRef = documento.context.trailerInfo.Info;
    let infoDict = infoRef ? documento.context.lookupMaybe(infoRef, PDFDict) : undefined;
    if (!infoDict) {
      infoDict = documento.context.obj({}) as PDFDict;
      infoRef = documento.context.register(infoDict);
      documento.context.trailerInfo.Info = infoRef;
    }
    // Marcador interno impede recompressões sucessivas e degradação cumulativa.
    infoDict.set(PDFName.of(MARKER), PDFString.of("1"));

    const salvo = await documento.save({ useObjectStreams: true, addDefaultPage: false });
    if (salvo.byteLength >= before * 0.98) {
      return { result: { status: "unchanged", before, after: before, images: 0, reason: "A regravação não gerou redução relevante; arquivo original mantido." } };
    }

    return {
      bytes: salvo,
      result: { status: "optimized", before, after: salvo.byteLength, images: imagensOtimizadas },
    };
  } catch {
    return { result: { status: "skipped", before, after: before, images: 0, reason: "Não foi possível otimizar este PDF; arquivo original preservado." } };
  }
}

const workerScope = self as unknown as {
  addEventListener: (type: "message", listener: (event: MessageEvent<WorkerRequest>) => void) => void;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
};

workerScope.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const { id, bytes } = event.data;
  void otimizar(new Uint8Array(bytes)).then(({ result, bytes: output }) => {
    const response: WorkerResponse = { id, result };
    if (output) {
      const transferable = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer;
      response.bytes = transferable;
      workerScope.postMessage(response, [transferable]);
    } else {
      workerScope.postMessage(response);
    }
  }).catch((error: unknown) => {
    const response: WorkerResponse = {
      id,
      error: error instanceof Error ? error.message : "Falha inesperada na compactação do PDF.",
    };
    workerScope.postMessage(response);
  });
});
