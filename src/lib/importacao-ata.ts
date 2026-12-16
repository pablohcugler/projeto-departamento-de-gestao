export type ItemImportado = {
  codigo_item: string;
  codigo_produto: string;
  descricao: string;
  fornecedor: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  valor_total: number;
};

/** Campos posicionais retornados pelo unpdf.extractTextItems. */
export type TextoPdfPosicionado = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
};

/**
 * Reconstrói as linhas visuais do PDF a partir das coordenadas dos fragmentos.
 * O JL Soft posiciona cada coluna separadamente; juntar apenas item.str elimina
 * os espaços entre código, descrição, unidade e valores. O agrupamento por Y
 * e a ordenação por X recuperam a estrutura tabular sem OCR ou IA.
 */
export function reconstruirLinhasPdf(paginas: TextoPdfPosicionado[][]): string[] {
  const resultado: string[] = [];

  for (const pagina of paginas) {
    const itens = pagina
      .filter((item) => typeof item.str === "string" && item.str.trim() && Number.isFinite(item.x) && Number.isFinite(item.y))
      .slice()
      .sort((a, b) => b.y - a.y || a.x - b.x);

    const linhas: Array<{ y: number; itens: TextoPdfPosicionado[] }> = [];

    for (const item of itens) {
      const tamanhoFonte = item.fontSize > 0 ? item.fontSize : item.height > 0 ? item.height : 8;
      const tolerancia = Math.max(1.1, Math.min(tamanhoFonte * 0.22, 2.2));
      let linhaMaisProxima: (typeof linhas)[number] | undefined;
      let menorDistancia = Number.POSITIVE_INFINITY;

      for (const linha of linhas) {
        const distancia = Math.abs(linha.y - item.y);
        if (distancia <= tolerancia && distancia < menorDistancia) {
          linhaMaisProxima = linha;
          menorDistancia = distancia;
        }
      }

      if (!linhaMaisProxima) {
        linhas.push({ y: item.y, itens: [item] });
      } else {
        linhaMaisProxima.itens.push(item);
        linhaMaisProxima.y =
          linhaMaisProxima.itens.reduce((soma, atual) => soma + atual.y, 0) /
          linhaMaisProxima.itens.length;
      }
    }

    linhas.sort((a, b) => b.y - a.y);

    for (const linha of linhas) {
      const ordenados = linha.itens.slice().sort((a, b) => a.x - b.x);
      let texto = "";
      let anterior: TextoPdfPosicionado | undefined;

      for (const item of ordenados) {
        const trecho = item.str.replace(/[\r\n]+/g, " ");
        if (!trecho) continue;

        if (anterior && texto) {
          const espacoHorizontal = item.x - (anterior.x + anterior.width);
          const fonte = Math.min(
            anterior.fontSize > 0 ? anterior.fontSize : 8,
            item.fontSize > 0 ? item.fontSize : 8,
          );
          const limiteEspaco = Math.max(0.6, fonte * 0.1);
          if (
            espacoHorizontal > limiteEspaco &&
            !/\s$/.test(texto) &&
            !/^\s/.test(trecho)
          ) {
            texto += " ";
          }
        }

        texto += trecho;
        anterior = item;
      }

      const limpa = texto.replace(/[\t ]+/g, " ").trim();
      if (limpa) resultado.push(limpa);
    }

    // Mantém uma quebra entre páginas sem perder o fornecedor corrente.
    resultado.push("");
  }

  return resultado;
}

export function numeroBR(v: unknown): number {
  if (typeof v === "number") return v;
  let s = String(v ?? "").replace(/[R$\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const ignorarLinha = (linha: string) =>
  /^(?:valor total|cd\. item|cd\. produto|prefeitura municipal|departamento de administração|divisão de compras|jl soft|relação de saldo|relacao de saldo|modalidade:|processo\/ano:|data da licitação:|data início:|data fim:|sequência:|ata:|exercício:|exercicio:|página:|pagina:|id:|cajati,|jailton pereira|diretor do departamento|rg:)/i.test(linha.trim());

/**
 * Lê o relatório "Relação de Saldo Disponível para Ata de Registro de Preço"
 * exportado pelo sistema JL Soft. Os códigos são preservados como texto.
 */
export function extrairItensAtaTexto(texto: string): ItemImportado[] {
  const linhas = texto.replace(/\r/g, "").replace(/\f/g, "\n").split("\n");
  const itens: ItemImportado[] = [];
  let fornecedor = "";

  const fornecedorRe = /Fornecedor:\s*\d+\s*-\s*(.+)$/i;
  const itemRe = /^\s*(\d{4})\s+(\d{2}\.\d{5}(?:-\d{1,2})?)\s+(.*?)\s+([\p{L}\d²³]{1,8})\s+([\d.]+,\d{2,4})\s+([\d.]+,\d{2,4})\s+([\d.]+,\d{2})\s*$/u;

  for (const linha of linhas) {
    const nomeFornecedor = linha.match(fornecedorRe);
    if (nomeFornecedor) {
      fornecedor = (nomeFornecedor[1] ?? "").trim();
      continue;
    }

    const m = linha.match(itemRe);
    if (m) {
      itens.push({
        codigo_item: m[1] ?? "",
        codigo_produto: m[2] ?? "",
        descricao: (m[3] ?? "").trim(),
        fornecedor,
        unidade: m[4] ?? "",
        preco_unitario: numeroBR(m[5]),
        quantidade: numeroBR(m[6]),
        valor_total: numeroBR(m[7]),
      });
      continue;
    }

    const complemento = linha.trim();
    if (!complemento || ignorarLinha(complemento) || /^\d+\s+[-–]/.test(complemento)) continue;
    const ultimo = itens[itens.length - 1];
    if (ultimo && fornecedor) ultimo.descricao = (ultimo.descricao + " " + complemento).trim();
  }

  return itens.filter((item) => item.descricao && item.fornecedor && Number.isFinite(item.quantidade) && Number.isFinite(item.preco_unitario));
}


const MESES_PT: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function dataIso(ano: number, mes: number, dia: number): string | null {
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Extrai a data de emissão do rodapé da última página do relatório. */
export function extrairDataRelatorioTexto(texto: string): string | null {
  const datas: Array<{ indice: number; valor: string }> = [];
  const extenso = /\b(\d{1,2})\s+de\s+([\p{L}çãõáéíóúâêô]+)\s+de\s+(\d{4})\b/giu;
  for (const m of texto.matchAll(extenso)) {
    const dia = Number(m[1]);
    const mesNome = (m[2] ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const mes = MESES_PT[mesNome];
    const ano = Number(m[3]);
    const valor = mes ? dataIso(ano, mes, dia) : null;
    if (valor) datas.push({ indice: m.index ?? 0, valor });
  }

  const numerica = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/g;
  for (const m of texto.matchAll(numerica)) {
    const valor = dataIso(Number(m[3]), Number(m[2]), Number(m[1]));
    if (valor) datas.push({ indice: m.index ?? 0, valor });
  }

  return datas.sort((a, b) => a.indice - b.indice).at(-1)?.valor ?? null;
}

/** Data corrente no fuso oficial do Município (America/Sao_Paulo). */
export function dataAtualSaoPaulo(agora = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(agora);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

/** Lê a data exclusivamente da última página, como solicitado para o pedido. */
export function extrairDataRelatorioUltimaPagina(paginas: TextoPdfPosicionado[][]): string | null {
  const ultimaPagina = paginas[paginas.length - 1] ?? [];
  return extrairDataRelatorioTexto(reconstruirLinhasPdf([ultimaPagina]).join("\n"));
}


/**
 * Localiza o cabeçalho PDF no início do arquivo.
 * Alguns geradores incluem bytes antes de %PDF-, desde que o cabeçalho
 * esteja nos primeiros 1.024 bytes.
 */
export function localizarCabecalhoPdf(bytes: Uint8Array): number {
  const assinatura = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  const limite = Math.min(bytes.length - assinatura.length, 1024);
  for (let inicio = 0; inicio <= limite; inicio += 1) {
    let corresponde = true;
    for (let indice = 0; indice < assinatura.length; indice += 1) {
      if (bytes[inicio + indice] !== assinatura[indice]) {
        corresponde = false;
        break;
      }
    }
    if (corresponde) return inicio;
  }
  return -1;
}


export type DadosAtaExtraidos = {
  numero?: string;
  processo?: string;
  objeto?: string;
  data_homologacao?: string;
  data_vencimento?: string;
  pregao?: string;
  /** Identifica relatórios de saldo JL Soft, que não trazem a quantidade originalmente contratada nem os campos do 1Doc. */
  formato_relatorio_saldo?: boolean;
  /** Data de emissão impressa no rodapé da última página do relatório. */
  data_relatorio?: string;
  /** Data de início da vigência informada no cabeçalho do relatório. */
  data_inicio_vigencia?: string;
};

function dataDocumentoParaIso(valor: string | undefined): string | undefined {
  if (!valor) return undefined;
  const numerica = valor.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (numerica) {
    return dataIso(Number(numerica[3]), Number(numerica[2]), Number(numerica[1])) ?? undefined;
  }
  const extensa = valor.match(/(\d{1,2})\s+de\s+([\p{L}]+)\s+de\s+(\d{4})/iu);
  if (extensa) {
    const mesNome = (extensa[2] ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const mes = MESES_PT[mesNome];
    return mes ? dataIso(Number(extensa[3]), mes, Number(extensa[1])) ?? undefined : undefined;
  }
  return undefined;
}

/**
 * Extrai os campos cadastrais de uma Ata de Registro de Preços.
 * Mapeamentos: Data da Licitação -> homologação; Data Fim -> vencimento;
 * Sequência -> número do Pregão Eletrônico.
 */
export function extrairDadosAtaTexto(texto: string): DadosAtaExtraidos {
  const linhas = texto
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .split(/\n/)
    .map((linha) => linha.trim())
    .filter(Boolean);

  // O relatório JL Soft usa colunas independentes; após reconstrução visual,
  // os rótulos e valores podem aparecer nas linhas seguintes. Leia o bloco
  // entre rótulos para evitar confundir processo, sequência e data.
  const valorDoCampo = (rotulo: RegExp, seguinte: RegExp[]): string | undefined => {
    const indice = linhas.findIndex((linha) => rotulo.test(linha));
    if (indice < 0) return undefined;
    const naLinha = linhas[indice] ?? "";
    const correspondencia = naLinha.match(rotulo);
    const apos = correspondencia?.index === undefined
      ? ""
      : naLinha.slice(correspondencia.index + correspondencia[0].length).trim();
    if (apos) return apos.replace(/^[:\-\s]+/, "").trim() || undefined;
    for (let i = indice + 1; i < Math.min(linhas.length, indice + 5); i += 1) {
      const candidata = linhas[i] ?? "";
      if (seguinte.some((padrao) => padrao.test(candidata))) break;
      if (candidata) return candidata;
    }
    return undefined;
  };
  const proximoCampo = [
    /Data\s+da\s+Licita[cç][aã]o\s*:?/i, /Data\s+In[ií]cio\s*:?/i,
    /Data\s+Fim\s*:?/i, /Ata\s*:/i, /Fornecedor\s*:/i,
  ];

  const linhaAta = linhas.find((linha) => /\bAta\s*:/i.test(linha));
  const numero = linhaAta?.match(/\bAta\s*:\s*(\d{1,8}\s*[/.-]\s*\d{4})/i)?.[1]?.replace(/\s+/g, "")
    ?? linhas.map((linha) => linha.match(/\bATA\s+DE\s+REGISTRO\s+DE\s+PRE[CÇ]OS\s+N[º°o.]?\s*(\d{1,8}\s*[/.-]\s*\d{4})/i)?.[1]?.replace(/\s+/g, "")).find(Boolean);

  // No cabeçalho JL Soft, diversos rótulos podem estar na mesma linha visual
  // (Modalidade, Sequência, Data Início e Ata). Por isso, os rótulos não podem
  // exigir início de linha.
  const processoTexto = valorDoCampo(/Processo\s*\/\s*Ano\s*:?/i, proximoCampo);
  const sequenciaTexto = valorDoCampo(/Sequ[eê]ncia\s*:?/i, proximoCampo);
  const dataLicitacaoTexto = valorDoCampo(/Data\s+da\s+Licita[cç][aã]o\s*:?/i, proximoCampo);
  const dataInicioTexto = valorDoCampo(/Data\s+In[ií]cio\s*:?/i, proximoCampo);
  const dataFimTexto = valorDoCampo(/Data\s+Fim\s*:?/i, proximoCampo);

  const numeroCampo = (valor: string | undefined) => valor?.match(/\b\d{1,8}\s*[/.-]\s*\d{4}\b/)?.[0]?.replace(/\s+/g, "");
  const processo = numeroCampo(processoTexto);
  const pregao = numeroCampo(sequenciaTexto);
  const dataLicitacao = dataDocumentoParaIso(dataLicitacaoTexto) ?? dataDocumentoParaIso(dataInicioTexto);
  // O relatório lista Data Fim e, em alguns layouts, imprime seu valor
  // deslocado para a linha que contém Data Início. Nesse caso, a data final
  // é a última data válida do bloco de vigência, nunca a data de emissão.
  const datasInicioFim = [dataInicioTexto, dataFimTexto]
    .flatMap((valor) => valor?.match(/\d{1,2}[-/.]\d{1,2}[-/.]\d{4}/g) ?? [])
    .map((valor) => dataDocumentoParaIso(valor))
    .filter((valor): valor is string => Boolean(valor));
  const data_vencimento = dataDocumentoParaIso(dataFimTexto) ?? datasInicioFim.at(-1);
  const data_inicio_vigencia = dataDocumentoParaIso(dataInicioTexto) ?? (datasInicioFim.length > 1 ? datasInicioFim[0] : undefined);

  const inicioObjeto = linhas.findIndex((linha) =>
    /^\s*(?:Objeto(?:\s+da\s+Ata)?|Objeto\s+do\s+Registro)\s*[:\-]/i.test(linha),
  );
  let objeto: string | undefined;
  if (inicioObjeto >= 0) {
    const primeiraLinha = (linhas[inicioObjeto] ?? "")
      .replace(/^\s*(?:Objeto(?:\s+da\s+Ata)?|Objeto\s+do\s+Registro)\s*[:\-]\s*/i, "")
      .trim();
    const partes = primeiraLinha ? [primeiraLinha] : [];
    const limiteCampos = /^(?:Ata\b|Processo(?:\s*\/\s*Ano|\s+Administrativo)?\b|Sequ[eê]ncia\b|Data\s+(?:In[ií]cio|Fim|da\s+Licita[cç][aã]o)\b|Vig[eê]ncia\b|Fornecedor\s*:|CNPJ\s*:|Assinatura\s*:)/i;
    for (let i = inicioObjeto + 1; i < linhas.length && i <= inicioObjeto + 12; i += 1) {
      const linha = linhas[i];
      if (linha === undefined || limiteCampos.test(linha)) break;
      if (/^(?:PREFEITURA MUNICIPAL|DEPARTAMENTO|DIVIS[AÃ]O|PREG[AÃ]O|ATA DE REGISTRO|PROCESSO ADMINISTRATIVO)/i.test(linha)) continue;
      partes.push(linha);
      if (partes.join(" ").length >= 1600) break;
    }
    objeto = partes.join(" ").replace(/\s+/g, " ").trim().slice(0, 1600) || undefined;
  }
  if (!objeto) {
    const textoCompleto = linhas.join(" ");
    const declaracao = textoCompleto.match(/(?:tem\s+por\s+objeto|cujo\s+objeto\s+[ée]|objetiva\s+a\s+contrata[cç][aã]o\s+de)\s+(.{20,1200}?)(?=\s+(?:CL[AÁ]USULA|VIG[EÊ]NCIA|DO\s+PRAZO|DAS\s+OBRIGA[CÇ][ÕO]ES|DOS\s+PRE[CÇ]OS)\b|$)/i);
    if (declaracao?.[1]) objeto = declaracao[1].replace(/[.;]+$/, "").trim().slice(0, 1600);
  }

  const relatorioSaldo = /rela[cç][aã]o de saldo dispon[ií]vel para ata de registro de pre[cç]o/i.test(texto);
  return {
    ...(numero ? { numero } : {}),
    ...(processo ? { processo } : {}),
    ...(objeto ? { objeto } : {}),
    ...(dataLicitacao ? { data_homologacao: dataLicitacao } : {}),
    ...(data_vencimento ? { data_vencimento } : {}),
    ...(pregao ? { pregao } : {}),
    ...(relatorioSaldo ? { formato_relatorio_saldo: true } : {}),
    ...(data_inicio_vigencia ? { data_inicio_vigencia } : {}),
  };
}

const UNIDADE_ATA_RE =
  "UNIDADES|UNIDADE|UND|UNID|UN|CAIXA|CX|PACOTE|PCT|KG|GR|G|FRASCO|FRA|FR|ML|LT|L|M2|M²|M3|M³|MT|M|COMPRIMIDOS|COMPRIMIDO|CP|AMPOLA|AMP|PAR|ROLO|RL|BOLSA|BD|SACO|SC|KIT|JOGO|LATA|TUBO|BOBINA|RESMA|FOLHA|HR|H";

function extrairFornecedorAta(linha: string): string | undefined {
  const m = linha.match(/^(?:Fornecedor|Empresa|Contratada|Detentora(?:\s+da\s+Ata)?|Raz[aã]o\s+Social)\s*[:\-]\s*(?:\d+\s*[-–]\s*)?(.+)$/i);
  return m?.[1]?.trim() || undefined;
}

function linhaEhCabecalhoOuRodapeAta(linha: string): boolean {
  return /^(?:item|lote|c[oó]digo|descri[cç][aã]o|especifica[cç][aã]o|unidade|unid\.?|quantidade|qtd\.?|marca|modelo|valor|pre[cç]o|total|subtotal|valor total|total geral|p[aá]gina|assinatura|testemunha|ata de registro|processo administrativo|preg[aã]o|fornecedor|empresa|cnpj|cpf)\b/i.test(linha);
}

function numeroItemAta(valor: string): boolean {
  return /^\d{1,5}(?:[./-]\d{1,4})?$/.test(valor);
}

/**
 * Extrai itens de tabelas comuns de Atas de Registro de Preços.
 * Mantém o parser legado JL Soft como primeira opção. Só aceita linhas nas
 * quais seja possível identificar unidade, quantidade e preço unitário.
 */
export function extrairItensDocumentoAtaTexto(texto: string, fornecedorPadrao = ""): ItemImportado[] {
  // Preserva itens já reconhecidos no formato do relatório JL Soft e complementa
  // com formatos tabulares comuns usados no instrumento da Ata de Registro.
  const legado = extrairItensAtaTexto(texto);
  const itens: ItemImportado[] = [...legado];
  const chaves = new Set(
    itens.map((item) =>
      (item.codigo_item + "|" + item.descricao).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
    ),
  );

  const linhas = texto
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\f/g, "\n")
    .split(/\n/)
    .map((linha) => linha.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let fornecedorAtual = fornecedorPadrao;

  const padraoComCodigoProduto = new RegExp(
    "^\\s*(\\d{1,5}(?:[./-]\\d{1,4})?)\\s+(\\d{2}\\.\\d{5}(?:-\\d{1,2})?)\\s+(.+?)\\s+(" +
      UNIDADE_ATA_RE +
      ")\\s+([\\d.]+,\\d{1,4}|\\d+(?:[.,]\\d+)?)\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2,4}|\\d+(?:[.,]\\d{2,4})?)(?:\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2}|\\d+(?:[.,]\\d{2})?))?\\s*$",
    "i",
  );
  const padraoGenerico = new RegExp(
    "^\\s*(\\d{1,5}(?:[./-]\\d{1,4})?)\\s+(.+?)\\s+(" +
      UNIDADE_ATA_RE +
      ")\\s+([\\d.]+,\\d{1,4}|\\d+(?:[.,]\\d+)?)\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2,4}|\\d+(?:[.,]\\d{2,4})?)(?:\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2}|\\d+(?:[.,]\\d{2})?))?\\s*$",
    "i",
  );
  const padraoQuantidadeAntesUnidade = new RegExp(
    "^\\s*(\\d{1,5}(?:[./-]\\d{1,4})?)\\s+(.+?)\\s+([\\d.]+,\\d{1,4}|\\d+(?:[.,]\\d+)?)\\s+(" +
      UNIDADE_ATA_RE +
      ")\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2,4}|\\d+(?:[.,]\\d{2,4}))(?:\\s+(?:R\\$\\s*)?([\\d.]+,\\d{2}|\\d+(?:[.,]\\d{2})?))?\\s*$",
    "i",
  );

  const numeroAta = (valor: string) => {
    if (valor.includes(",")) return numeroBR(valor);
    if (/^\d{1,3}(?:\.\d{3})+$/.test(valor)) return Number(valor.replace(/\./g, ""));
    return Number(valor.replace(",", "."));
  };

  for (const linha of linhas) {
    const fornecedor = extrairFornecedorAta(linha);
    if (fornecedor) {
      fornecedorAtual = fornecedor;
      continue;
    }
    if (linhaEhCabecalhoOuRodapeAta(linha) && !/^item\s+\d/i.test(linha)) continue;

    // Alguns editais imprimem "Item 01" antes do número; elimina só esse rótulo.
    const linhaItem = linha.replace(/^item\s+(?=\d)/i, "");
    let item: ItemImportado | undefined;
    const comCodigoProduto = linhaItem.match(padraoComCodigoProduto);
    const generico = !comCodigoProduto ? linhaItem.match(padraoGenerico) : null;
    const quantidadeAntes = !comCodigoProduto && !generico ? linhaItem.match(padraoQuantidadeAntesUnidade) : null;

    if (comCodigoProduto && numeroItemAta(comCodigoProduto[1]!)) {
      const quantidade = numeroAta(comCodigoProduto[5]!);
      const preco_unitario = numeroAta(comCodigoProduto[6]!);
      item = {
        codigo_item: comCodigoProduto[1]!,
        codigo_produto: comCodigoProduto[2]!,
        descricao: comCodigoProduto[3]!.trim(),
        fornecedor: fornecedorAtual,
        unidade: comCodigoProduto[4]!.toUpperCase(),
        quantidade,
        preco_unitario,
        valor_total: comCodigoProduto[7] ? numeroAta(comCodigoProduto[7]) : quantidade * preco_unitario,
      };
    } else if (generico && numeroItemAta(generico[1]!)) {
      const quantidade = numeroAta(generico[4]!);
      const preco_unitario = numeroAta(generico[5]!);
      item = {
        codigo_item: generico[1]!,
        codigo_produto: "",
        descricao: generico[2]!.trim(),
        fornecedor: fornecedorAtual,
        unidade: generico[3]!.toUpperCase(),
        quantidade,
        preco_unitario,
        valor_total: generico[6] ? numeroAta(generico[6]) : quantidade * preco_unitario,
      };
    } else if (quantidadeAntes && numeroItemAta(quantidadeAntes[1]!)) {
      const quantidade = numeroAta(quantidadeAntes[3]!);
      const preco_unitario = numeroAta(quantidadeAntes[5]!);
      item = {
        codigo_item: quantidadeAntes[1]!,
        codigo_produto: "",
        descricao: quantidadeAntes[2]!.trim(),
        fornecedor: fornecedorAtual,
        unidade: quantidadeAntes[4]!.toUpperCase(),
        quantidade,
        preco_unitario,
        valor_total: quantidadeAntes[6] ? numeroAta(quantidadeAntes[6]) : quantidade * preco_unitario,
      };
    }

    if (item && item.descricao && Number.isFinite(item.quantidade) && Number.isFinite(item.preco_unitario)) {
      const chave = (item.codigo_item + "|" + item.descricao)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      if (!chaves.has(chave)) {
        itens.push(item);
        chaves.add(chave);
      }
      continue;
    }

    const ultimo = itens[itens.length - 1];
    if (
      ultimo &&
      linha.length > 5 &&
      !linhaEhCabecalhoOuRodapeAta(linha) &&
      !/^(?:data|processo|sequ[eê]ncia|assinatura|vig[eê]ncia)\b/i.test(linha)
    ) {
      ultimo.descricao = (ultimo.descricao + " " + linha).replace(/\s+/g, " ").trim();
    }
  }

  return itens.filter((item) =>
    item.descricao &&
    Number.isFinite(item.quantidade) &&
    Number.isFinite(item.preco_unitario),
  );
}