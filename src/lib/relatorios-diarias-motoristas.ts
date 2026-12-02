import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { brasaoMunicipio } from "@/lib/brasao";
import { logoSaudeCajati } from "@/lib/logo-saude-cajati";

export type LinhaDiariaMotorista = {
  data: string;
  numero: number;
  condutor: string;
  destino: string;
  km_saida: number;
  km_retorno: number;
  valor_diaria: number;
};

export type DadosRelatoriosDiariasMotoristas = {
  processo_1doc: string;
  numero_empenho: string;
  data_recebimento: string;
  data_vencimento: string;
  valor_recebido: number;
  linhas: LinhaDiariaMotorista[];
};

const W = 595.28;
const H = 841.89;
const BLUE = rgb(0.13, 0.31, 0.55);
const GREEN = rgb(0.20, 0.36, 0.18);
const DARK = rgb(0.10, 0.12, 0.15);
const MUTED = rgb(0.35, 0.40, 0.45);
const ADDRESS = "Rua Teodoro Ferreira Machado, s/n – Centro – CEP 11.950-000 – Cajati, SP";
const CONTACT = "E-mail: saude@cajati.sp.gov.br – Telefone: (13) 3854-8500";
const HEADER_COLOR = rgb(0.12, 0.27, 0.43);
const GRID_COLOR = rgb(0.75, 0.80, 0.85);
const ALTERNATE_FILL = rgb(0.96, 0.975, 0.985);

function bytesFromDataUrl(value: string): Uint8Array {
  const binary = atob(value.split(",")[1] ?? "");
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function dataBR(value: string): string {
  if (!value) return "—";
  const parts = value.split("-");
  return parts.length === 3 ? parts.reverse().join("/") : value;
}

function moedaBR(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function kmBR(value: number): string {
  return Math.round(value).toLocaleString("pt-BR");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = String(text || "—").trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (!line || font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, x = 170, width = 255) {
  const measured = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: x + (width - measured) / 2, y, font, size, color: DARK });
}

async function drawHeader(page: PDFPage, pageNo: number, total: number, regular: PDFFont, bold: PDFFont) {
  const logo = await page.doc.embedPng(bytesFromDataUrl(logoSaudeCajati));
  const crest = await page.doc.embedPng(bytesFromDataUrl(brasaoMunicipio));
  page.drawImage(logo, { x: 10, y: 756, width: 164, height: 55 });
  centered(page, "PREFEITURA DO MUNICÍPIO DE CAJATI", 806, bold, 10.5, 176, 242);
  centered(page, "- ESTADO DE SÃO PAULO -", 787, bold, 9.5, 176, 242);
  centered(page, "SECRETARIA MUNICIPAL DE SAÚDE", 768, bold, 10, 176, 242);
  page.drawImage(crest, { x: 450, y: 754, width: 90, height: 66 });
  page.drawRectangle({ x: 18, y: 0, width: 7, height: 710, color: BLUE });
  page.drawRectangle({ x: 35, y: 0, width: 4, height: 580, color: GREEN });
  page.drawText(ADDRESS, { x: 70, y: 35, size: 7.2, font: regular, color: DARK });
  page.drawText(CONTACT, { x: 70, y: 23, size: 7.2, font: regular, color: DARK });
  const label = "Página " + pageNo + " de " + total;
  page.drawText(label, {
    x: W - 72 - regular.widthOfTextAtSize(label, 7.5),
    y: 23,
    size: 7.5,
    font: regular,
    color: DARK,
  });
}

function addCellText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  font: PDFFont,
  size: number,
  align: "left" | "center" | "right",
  lineHeight: number,
) {
  const lines = wrap(text, font, size, width - 12);
  const blockHeight = lines.length * lineHeight;
  let baseline = y - (height - blockHeight) / 2 - size;
  lines.forEach((line) => {
    const textWidth = font.widthOfTextAtSize(line, size);
    let textX = x + 6;
    if (align === "center") textX = x + (width - textWidth) / 2;
    if (align === "right") textX = x + width - 7 - textWidth;
    page.drawText(line, { x: textX, y: baseline, size, font, color: DARK });
    baseline -= lineHeight;
  });
}

export async function gerarAnexoIIDiariasMotoristas(data: DadosRelatoriosDiariasMotoristas): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // O timbrado, os títulos e a organização seguem o ANEXO II convencional.
  // Somente as cinco colunas e o conteúdo das linhas são específicos das diárias.
  const columns = [
    { label: "EMISSÃO DO\nDOC. (DATA)", width: 76, align: "center" as const },
    { label: "ESPECIFICAÇÃO DO\nDOCUMENTO", width: 92, align: "center" as const },
    { label: "CONDUTOR", width: 130, align: "left" as const },
    { label: "DESCRIÇÃO DA\nDESPESA", width: 108, align: "left" as const },
    { label: "VALOR DA DIÁRIA\n(R$)", width: 70, align: "right" as const },
  ];
  const tableX = 72;
  const tableW = columns.reduce((sum, column) => sum + column.width, 0);
  const headerH = 42;
  const rowFontSize = 8;
  const rowLineHeight = 10.5;
  const rowPadding = 14;
  const totalRowH = 28;
  const summaryRowH = 20;
  const summaryReserve = totalRowH + 14 + summaryRowH * 4;
  const bottomReserve = 95;

  const valoresLinha = (item: LinhaDiariaMotorista) => [
    dataBR(item.data),
    String(item.numero),
    item.condutor,
    "DIÁRIA DE MOTORISTA",
    moedaBR(item.valor_diaria),
  ];

  const alturaLinha = (item: LinhaDiariaMotorista) => {
    const values = valoresLinha(item);
    const maxLines = Math.max(...values.map((value, index) =>
      wrap(value, regular, rowFontSize, (columns[index]?.width ?? 0) - 12).length
    ));
    return Math.max(34, maxLines * rowLineHeight + rowPadding);
  };

  // Paginação pela altura efetiva das linhas. A última página reserva espaço
  // para os totais e o quadro financeiro, como no relatório convencional.
  const chunks: LinhaDiariaMotorista[][] = [];
  const pendentes = [...data.linhas];
  let pageIndex = 0;
  while (pendentes.length > 0) {
    const tableTop = pageIndex === 0 ? 574 : 680;
    const capacidadeFinal = tableTop - headerH - bottomReserve - summaryReserve;
    const capacidadeContinua = tableTop - headerH - bottomReserve;
    const alturaPendente = pendentes.reduce((sum, item) => sum + alturaLinha(item), 0);

    if (alturaPendente <= capacidadeFinal) {
      chunks.push(pendentes.splice(0));
      break;
    }

    const chunk: LinhaDiariaMotorista[] = [];
    let alturaChunk = 0;
    while (pendentes.length > 0) {
      const proxima = pendentes[0]!;
      const alturaProxima = alturaLinha(proxima);
      if (alturaChunk + alturaProxima > capacidadeContinua) break;
      chunk.push(pendentes.shift()!);
      alturaChunk += alturaProxima;
    }

    // Se todas as linhas couberem sem a reserva, mas não com o resumo,
    // deixa pelo menos uma linha para a página seguinte.
    if (pendentes.length === 0 && alturaChunk > capacidadeFinal && chunk.length > 1) {
      const ultima = chunk.pop()!;
      alturaChunk -= alturaLinha(ultima);
      pendentes.unshift(ultima);
    }
    if (chunk.length === 0) {
      throw new Error("Não foi possível paginar o ANEXO II de diárias. Verifique o tamanho dos dados lançados.");
    }
    chunks.push(chunk);
    pageIndex += 1;
  }
  if (chunks.length === 0) chunks.push([]);

  const totalPages = chunks.length;
  const totalDiarias = data.linhas.reduce((sum, row) => sum + (Number(row.valor_diaria) || 0), 0);
  const valorRecebido = Number(data.valor_recebido) || 0;
  const saldoDevolver = Math.max(0, Math.round((valorRecebido - totalDiarias) * 100) / 100);
  const complementacao = Math.max(0, Math.round((totalDiarias - valorRecebido) * 100) / 100);

  for (let pageIndex = 0; pageIndex < chunks.length; pageIndex++) {
    const page = pdf.addPage([W, H]);
    await drawHeader(page, pageIndex + 1, totalPages, regular, bold);

    if (pageIndex === 0) {
      centered(page, "ANEXO II", 724, bold, 13);
      centered(page, "RELATÓRIO DE DIÁRIAS DE MOTORISTAS", 705, bold, 11);
      centered(page, "PRESTAÇÃO DE CONTAS DE ADIANTAMENTO", 688, bold, 10);
      centered(page, "SECRETARIA MUNICIPAL DE SAÚDE", 672, bold, 9);
      page.drawText("EMPENHO Nº: " + data.numero_empenho, { x: 72, y: 635, size: 9, font: bold, color: DARK });
      page.drawText("PROCESSO Nº: " + data.processo_1doc, { x: 72, y: 618, size: 9, font: bold, color: DARK });
      page.drawText("RECEBIDO EM: " + dataBR(data.data_recebimento), { x: 72, y: 601, size: 9, font: bold, color: DARK });
      const vencimento = "VENCIMENTO: " + dataBR(data.data_vencimento);
      page.drawText(vencimento, {
        x: tableX + tableW - bold.widthOfTextAtSize(vencimento, 9),
        y: 601,
        size: 9,
        font: bold,
        color: DARK,
      });
    } else {
      page.drawText("ANEXO II - DIÁRIAS DE MOTORISTAS (continuação)", {
        x: 72, y: 724, size: 10, font: bold, color: DARK,
      });
      page.drawText("PROCESSO Nº: " + data.processo_1doc + "  |  EMPENHO Nº: " + data.numero_empenho, {
        x: 72, y: 706, size: 8.5, font: regular, color: DARK,
      });
    }

    let y = pageIndex === 0 ? 574 : 680;
    const headerBottom = y - headerH;
    page.drawRectangle({
      x: tableX,
      y: headerBottom,
      width: tableW,
      height: headerH,
      color: HEADER_COLOR,
      borderColor: HEADER_COLOR,
      borderWidth: 0.8,
    });

    let headerX = tableX;
    columns.forEach((column) => {
      const lines = column.label.split("\n");
      const lineHeight = 10;
      const blockHeight = lines.length * lineHeight;
      let baseline = y - (headerH - blockHeight) / 2 - 7.2;
      lines.forEach((line) => {
        const textWidth = bold.widthOfTextAtSize(line, 7.2);
        page.drawText(line, {
          x: headerX + (column.width - textWidth) / 2,
          y: baseline,
          size: 7.2,
          font: bold,
          color: rgb(1, 1, 1),
        });
        baseline -= lineHeight;
      });
      headerX += column.width;
    });

    let boundaryX = tableX;
    for (const column of columns.slice(0, -1)) {
      boundaryX += column.width;
      page.drawLine({
        start: { x: boundaryX, y },
        end: { x: boundaryX, y: headerBottom },
        thickness: 0.65,
        color: rgb(0.72, 0.79, 0.86),
      });
    }

    y = headerBottom;
    const linhasPagina = chunks[pageIndex] ?? [];
    for (let rowIndex = 0; rowIndex < linhasPagina.length; rowIndex++) {
      const item = linhasPagina[rowIndex]!;
      const values = valoresLinha(item);
      const rowH = alturaLinha(item);
      const rowBottom = y - rowH;
      if (rowBottom < bottomReserve) {
        throw new Error("O ANEXO II de diárias excedeu a área útil da página.");
      }

      page.drawRectangle({
        x: tableX,
        y: rowBottom,
        width: tableW,
        height: rowH,
        color: rowIndex % 2 === 0 ? rgb(1, 1, 1) : ALTERNATE_FILL,
        borderColor: GRID_COLOR,
        borderWidth: 0.55,
      });

      let cellX = tableX;
      values.forEach((value, columnIndex) => {
        const column = columns[columnIndex]!;
        addCellText(page, value, cellX, y, column.width, rowH, regular, rowFontSize, column.align, rowLineHeight);
        cellX += column.width;
      });

      boundaryX = tableX;
      for (const column of columns.slice(0, -1)) {
        boundaryX += column.width;
        page.drawLine({
          start: { x: boundaryX, y },
          end: { x: boundaryX, y: rowBottom },
          thickness: 0.4,
          color: GRID_COLOR,
        });
      }
      y = rowBottom;
    }

    if (pageIndex === chunks.length - 1) {
      const totalBottom = y - totalRowH;
      page.drawRectangle({
        x: tableX,
        y: totalBottom,
        width: tableW,
        height: totalRowH,
        color: rgb(0.91, 0.94, 0.97),
        borderColor: GRID_COLOR,
        borderWidth: 0.65,
      });
      const totalLabel = "TOTAL DAS DIÁRIAS";
      const totalLabelWidth = bold.widthOfTextAtSize(totalLabel, 8.5);
      page.drawText(totalLabel, {
        x: tableX + tableW - columns[4]!.width - 12 - totalLabelWidth,
        y: totalBottom + 9,
        size: 8.5,
        font: bold,
        color: DARK,
      });
      const totalText = moedaBR(totalDiarias);
      page.drawText(totalText, {
        x: tableX + tableW - 7 - bold.widthOfTextAtSize(totalText, 8.5),
        y: totalBottom + 9,
        size: 8.5,
        font: bold,
        color: DARK,
      });

      let summaryY = totalBottom - 14;
      const summaryRows = [
        { label: "VALOR TOTAL DAS DIÁRIAS", value: moedaBR(totalDiarias), fill: rgb(0.98, 0.93, 0.90) },
        { label: "VALOR DO ADIANTAMENTO RECEBIDO", value: moedaBR(valorRecebido), fill: rgb(0.91, 0.96, 0.89) },
        { label: "SALDO A DEVOLVER", value: saldoDevolver > 0 ? moedaBR(saldoDevolver) : "-", fill: rgb(0.90, 0.94, 0.98) },
        { label: "COMPLEMENTAÇÃO", value: complementacao > 0 ? moedaBR(complementacao) : "-", fill: rgb(0.99, 0.97, 0.89) },
      ];
      summaryRows.forEach((row) => {
        page.drawRectangle({
          x: tableX,
          y: summaryY - summaryRowH,
          width: tableW,
          height: summaryRowH,
          color: row.fill,
          borderColor: GRID_COLOR,
          borderWidth: 0.45,
        });
        page.drawText(row.label, {
          x: tableX + 8,
          y: summaryY - 13.2,
          size: 7.8,
          font: bold,
          color: DARK,
        });
        const valueWidth = bold.widthOfTextAtSize(row.value, 8.2);
        page.drawText(row.value, {
          x: tableX + tableW - 9 - valueWidth,
          y: summaryY - 13.2,
          size: 8.2,
          font: bold,
          color: DARK,
        });
        summaryY -= summaryRowH;
      });
    }
  }

  pdf.setTitle("ANEXO II - RELATÓRIO DE DIÁRIAS DE MOTORISTAS");
  return pdf.save();
}

export async function gerarRelatorioKmMotoristas(data: DadosRelatoriosDiariasMotoristas): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageW = 841.89;
  const pageH = 595.28;
  const x = 56;
  const columns = [
    { label: "DATA", width: 75, align: "center" as const },
    { label: "DESTINO", width: 140, align: "left" as const },
    { label: "CONDUTOR", width: 220, align: "left" as const },
    { label: "SAÍDA (IDA)", width: 105, align: "center" as const },
    { label: "CHEGADA (VOLTA)", width: 120, align: "center" as const },
    { label: "TOTAL (KM)", width: 100, align: "right" as const },
  ];
  const tableWidth = columns.reduce((sum, item) => sum + item.width, 0);
  const rowHeight = 25;
  const headerHeight = 34;
  const rowsPerPage = 12;
  const rows: LinhaDiariaMotorista[][] = [];
  for (let i = 0; i < data.linhas.length; i += rowsPerPage) rows.push(data.linhas.slice(i, i + rowsPerPage));
  if (!rows.length) rows.push([]);
  const totalKm = data.linhas.reduce((sum, row) => sum + (row.km_retorno - row.km_saida), 0);

  // O relatório permanece em A4 paisagem, mas recebe o mesmo papel timbrado
  // dos demais documentos da Secretaria Municipal de Saúde.
  const logo = await pdf.embedPng(bytesFromDataUrl(logoSaudeCajati));
  const brasao = await pdf.embedPng(bytesFromDataUrl(brasaoMunicipio));

  for (let pageIndex = 0; pageIndex < rows.length; pageIndex++) {
    const page = pdf.addPage([pageW, pageH]);

    // Cabeçalho institucional adaptado ao formato horizontal.
    page.drawImage(logo, { x: 38, y: 525, width: 132, height: 44 });
    centered(page, "PREFEITURA DO MUNICÍPIO DE CAJATI", 565, bold, 12, 184, 474);
    centered(page, "- ESTADO DE SÃO PAULO -", 547, bold, 10, 184, 474);
    centered(page, "SECRETARIA MUNICIPAL DE SAÚDE", 529, bold, 11, 184, 474);
    page.drawImage(brasao, { x: 748, y: 520, width: 62, height: 50 });

    // Faixas laterais azul e verde reproduzem o timbrado dos PDFs convencionais.
    page.drawRectangle({ x: 18, y: 0, width: 7, height: 500, color: BLUE });
    page.drawRectangle({ x: 35, y: 0, width: 4, height: 410, color: GREEN });

    page.drawText(ADDRESS, { x: 60, y: 34, size: 7.2, font: regular, color: DARK });
    page.drawText(CONTACT, { x: 60, y: 22, size: 7.2, font: regular, color: DARK });
    const pageLabel = "Página " + (pageIndex + 1) + " de " + rows.length;
    page.drawText(pageLabel, {
      x: pageW - 72 - regular.widthOfTextAtSize(pageLabel, 7.5),
      y: 22,
      size: 7.5,
      font: regular,
      color: DARK,
    });

    centered(
      page,
      pageIndex === 0 ? "KMS RODADOS NO PERÍODO" : "KMS RODADOS NO PERÍODO (CONTINUAÇÃO)",
      492,
      bold,
      pageIndex === 0 ? 13.5 : 11.5,
      56,
      tableWidth,
    );

    page.drawText("PROCESSO Nº: " + data.processo_1doc, {
      x, y: 466, size: 8.5, font: bold, color: DARK,
    });
    page.drawText("EMPENHO Nº: " + data.numero_empenho, {
      x: 330, y: 466, size: 8.5, font: bold, color: DARK,
    });
    page.drawText("RECEBIDO EM: " + dataBR(data.data_recebimento), {
      x: 590, y: 466, size: 8.5, font: bold, color: DARK,
    });

    const tableTop = 446;
    const headerBottom = tableTop - headerHeight;
    page.drawRectangle({
      x,
      y: headerBottom,
      width: tableWidth,
      height: headerHeight,
      color: rgb(0.90, 0.92, 0.94),
      borderColor: rgb(0.15, 0.15, 0.15),
      borderWidth: 0.8,
    });

    let cx = x;
    columns.forEach((column) => {
      const textWidth = bold.widthOfTextAtSize(column.label, 8);
      page.drawText(column.label, {
        x: cx + (column.width - textWidth) / 2,
        y: tableTop - 20,
        size: 8,
        font: bold,
        color: DARK,
      });
      cx += column.width;
    });

    let boundary = x;
    for (const column of columns.slice(0, -1)) {
      boundary += column.width;
      page.drawLine({
        start: { x: boundary, y: tableTop },
        end: { x: boundary, y: headerBottom },
        thickness: 0.6,
        color: rgb(0.15, 0.15, 0.15),
      });
    }

    let rowY = headerBottom;
    (rows[pageIndex] ?? []).forEach((row, index) => {
      const bottom = rowY - rowHeight;
      page.drawRectangle({
        x,
        y: bottom,
        width: tableWidth,
        height: rowHeight,
        color: index % 2 === 0 ? rgb(1, 1, 1) : rgb(0.95, 0.97, 0.99),
        borderColor: rgb(0.15, 0.15, 0.15),
        borderWidth: 0.55,
      });
      const values = [
        dataBR(row.data),
        row.destino.toLocaleUpperCase("pt-BR"),
        row.condutor.toLocaleUpperCase("pt-BR"),
        kmBR(row.km_saida),
        kmBR(row.km_retorno),
        kmBR(row.km_retorno - row.km_saida),
      ];
      let colX = x;
      values.forEach((value, columnIndex) => {
        const column = columns[columnIndex]!;
        addCellText(page, value, colX, rowY, column.width, rowHeight, regular, 8.2, column.align, 10.2);
        colX += column.width;
      });
      boundary = x;
      for (const column of columns.slice(0, -1)) {
        boundary += column.width;
        page.drawLine({
          start: { x: boundary, y: rowY },
          end: { x: boundary, y: bottom },
          thickness: 0.45,
          color: rgb(0.15, 0.15, 0.15),
        });
      }
      rowY = bottom;
    });

    if (pageIndex === rows.length - 1) {
      const bottom = rowY - 26;
      page.drawRectangle({
        x,
        y: bottom,
        width: tableWidth,
        height: 26,
        color: rgb(0.91, 0.93, 0.95),
        borderColor: rgb(0.15, 0.15, 0.15),
        borderWidth: 0.65,
      });
      page.drawText("TOTAL DE KM RODADOS", {
        x: x + tableWidth - columns[5]!.width - 145,
        y: bottom + 8,
        size: 8.5,
        font: bold,
        color: DARK,
      });
      const value = kmBR(totalKm);
      page.drawText(value, {
        x: x + tableWidth - bold.widthOfTextAtSize(value, 8.5) - 5,
        y: bottom + 8,
        size: 8.5,
        font: bold,
        color: DARK,
      });
    }
  }

  pdf.setTitle("KMS RODADOS NO PERÍODO - DIÁRIAS DE MOTORISTAS");
  return pdf.save();
}
