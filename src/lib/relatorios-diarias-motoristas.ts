import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { brasaoMunicipio } from "@/lib/brasao";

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
  linhas: LinhaDiariaMotorista[];
};

const BLACK = rgb(0.08, 0.08, 0.08);
const GRID = rgb(0.15, 0.15, 0.15);
const HEADER = rgb(0.57, 0.72, 0.88);
const WHITE = rgb(1, 1, 1);
const LIGHT = rgb(0.95, 0.97, 0.99);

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
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = String(text || "—").trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (!line || font.widthOfTextAtSize(next, size) <= width) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}
function center(page: PDFPage, text: string, y: number, font: PDFFont, size: number, width: number, x = 0) {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: x + (width - w) / 2, y, font, size, color: BLACK });
}
function addCell(page: PDFPage, text: string, x: number, y: number, width: number, height: number, font: PDFFont, size: number, align: "left" | "center" | "right" = "left") {
  const lines = wrap(text, font, size, width - 10);
  const lh = size + 2;
  const startY = y - (height - lines.length * lh) / 2 - size;
  lines.forEach((line, index) => {
    const w = font.widthOfTextAtSize(line, size);
    const tx = align === "center" ? x + (width - w) / 2 : align === "right" ? x + width - w - 5 : x + 5;
    page.drawText(line, { x: tx, y: startY - index * lh, font, size, color: BLACK });
  });
}
async function embBrasao(pdf: PDFDocument) {
  const dataUrl = brasaoMunicipio;
  const binary = atob(dataUrl.split(",")[1] ?? "");
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return pdf.embedPng(bytes);
}

export async function gerarAnexoIIDiariasMotoristas(data: DadosRelatoriosDiariasMotoristas): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const times = await pdf.embedFont(StandardFonts.TimesRoman);
  const timesBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const brasao = await embBrasao(pdf);
  const W = 595.28;
  const H = 841.89;
  const x = 34;
  const columns = [
    { label: "DATA DA\nEMISSÃO DOC.", width: 85, align: "center" as const },
    { label: "ESPECIFICAÇÃO DO\nDOCUMENTO", width: 100, align: "center" as const },
    { label: "CONDUTOR", width: 145, align: "left" as const },
    { label: "DISCRIMINAÇÃO", width: 112, align: "center" as const },
    { label: "VALOR R$", width: 85, align: "right" as const },
  ];
  const tableWidth = columns.reduce((sum, item) => sum + item.width, 0);
  const rowHeight = 22;
  const headerHeight = 42;
  const rowsPerPage = 24;
  const rows: LinhaDiariaMotorista[][] = [];
  for (let i = 0; i < data.linhas.length; i += rowsPerPage) rows.push(data.linhas.slice(i, i + rowsPerPage));
  if (!rows.length) rows.push([]);
  const totalPages = rows.length;
  const total = data.linhas.reduce((sum, row) => sum + row.valor_diaria, 0);

  for (let pageIndex = 0; pageIndex < rows.length; pageIndex++) {
    const page = pdf.addPage([W, H]);
    page.drawImage(brasao, { x: 34, y: 731, width: 54, height: 68 });
    center(page, "PREFEITURA MUNICIPAL DE CAJATI", 795, timesBold, 14, 435, 105);
    center(page, "Estado de São Paulo", 776, times, 12, 435, 105);
    center(page, "ANEXO II", 744, timesBold, 12, W, 0);
    center(page, "PRESTAÇÃO DE CONTAS DE ADIANTAMENTO", 724, timesBold, 12, W, 0);

    if (pageIndex === 0) {
      page.drawText("RECEBIDO: " + dataBR(data.data_recebimento), { x, y: 696, size: 9.5, font: bold, color: BLACK });
      page.drawText("EMPENHO Nº: " + data.numero_empenho, { x, y: 677, size: 9.5, font: bold, color: BLACK });
      page.drawText("PROCESSO Nº: " + data.processo_1doc, { x, y: 658, size: 9.5, font: bold, color: BLACK });
    } else {
      page.drawText("ANEXO II - CONTINUAÇÃO | PROCESSO Nº: " + data.processo_1doc + " | EMPENHO Nº: " + data.numero_empenho, {
        x, y: 696, size: 8.5, font: bold, color: BLACK,
      });
    }

    let y = pageIndex === 0 ? 634 : 670;
    const headerBottom = y - headerHeight;
    page.drawRectangle({ x, y: headerBottom, width: tableWidth, height: headerHeight, color: HEADER, borderColor: GRID, borderWidth: 0.8 });
    let cx = x;
    columns.forEach((col) => {
      const parts = col.label.split("\n");
      const block = parts.length * 9;
      let by = y - (headerHeight - block) / 2 - 7;
      parts.forEach((line) => {
        const tw = bold.widthOfTextAtSize(line, 7.5);
        page.drawText(line, { x: cx + (col.width - tw) / 2, y: by, size: 7.5, font: bold, color: BLACK });
        by -= 9;
      });
      cx += col.width;
    });
    let boundary = x;
    for (const col of columns.slice(0, -1)) {
      boundary += col.width;
      page.drawLine({ start: { x: boundary, y }, end: { x: boundary, y: headerBottom }, thickness: 0.6, color: GRID });
    }

    y = headerBottom;
    const pageRows = rows[pageIndex] ?? [];
    pageRows.forEach((row, index) => {
      const bottom = y - rowHeight;
      page.drawRectangle({
        x, y: bottom, width: tableWidth, height: rowHeight,
        color: index % 2 === 0 ? WHITE : LIGHT,
        borderColor: GRID, borderWidth: 0.55,
      });
      const values = [
        dataBR(row.data),
        String(row.numero),
        row.condutor,
        "DIÁRIA DE MOTORISTA",
        moedaBR(row.valor_diaria),
      ];
      let colX = x;
      values.forEach((value, colIndex) => {
        const col = columns[colIndex]!;
        addCell(page, value, colX, y, col.width, rowHeight, regular, 7.5, col.align);
        colX += col.width;
      });
      boundary = x;
      for (const col of columns.slice(0, -1)) {
        boundary += col.width;
        page.drawLine({ start: { x: boundary, y }, end: { x: boundary, y: bottom }, thickness: 0.45, color: GRID });
      }
      y = bottom;
    });
    if (pageIndex === rows.length - 1) {
      const bottom = y - 25;
      page.drawRectangle({ x, y: bottom, width: tableWidth, height: 25, color: rgb(0.91, 0.93, 0.95), borderColor: GRID, borderWidth: 0.65 });
      page.drawText("TOTAL DAS DIÁRIAS", { x: x + tableWidth - columns[4]!.width - 130, y: bottom + 8, size: 8, font: bold, color: BLACK });
      const value = moedaBR(total);
      page.drawText(value, { x: x + tableWidth - bold.widthOfTextAtSize(value, 8) - 5, y: bottom + 8, size: 8, font: bold, color: BLACK });
    }
    const pageLabel = `Página ${pageIndex + 1} de ${totalPages}`;
    page.drawText(pageLabel, { x: W - 70 - regular.widthOfTextAtSize(pageLabel, 7), y: 22, size: 7, font: regular, color: BLACK });
  }
  pdf.setTitle("ANEXO II - PRESTAÇÃO DE CONTAS DE DIÁRIAS DE MOTORISTAS");
  return pdf.save();
}

export async function gerarRelatorioKmMotoristas(data: DadosRelatoriosDiariasMotoristas): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 841.89;
  const H = 595.28;
  const x = 40;
  const columns = [
    { label: "DATA", width: 75, align: "center" as const },
    { label: "DESTINO", width: 140, align: "left" as const },
    { label: "MOTORISTA", width: 220, align: "left" as const },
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

  for (let pageIndex = 0; pageIndex < rows.length; pageIndex++) {
    const page = pdf.addPage([W, H]);
    center(page, "KMS RODADOS NO PERÍODO", 548, bold, 14, W, 0);
    if (pageIndex === 0) {
      page.drawText("PROCESSO Nº: " + data.processo_1doc, { x, y: 518, size: 8.5, font: bold, color: BLACK });
      page.drawText("EMPENHO Nº: " + data.numero_empenho, { x: 270, y: 518, size: 8.5, font: bold, color: BLACK });
      page.drawText("RECEBIDO: " + dataBR(data.data_recebimento), { x: 570, y: 518, size: 8.5, font: bold, color: BLACK });
    } else {
      page.drawText("KMS RODADOS NO PERÍODO - CONTINUAÇÃO | PROCESSO Nº: " + data.processo_1doc, { x, y: 518, size: 8.5, font: bold, color: BLACK });
    }
    let y = pageIndex === 0 ? 492 : 492;
    const headerBottom = y - headerHeight;
    page.drawRectangle({ x, y: headerBottom, width: tableWidth, height: headerHeight, color: rgb(0.90, 0.92, 0.94), borderColor: GRID, borderWidth: 0.8 });
    let cx = x;
    columns.forEach((col) => {
      const tw = bold.widthOfTextAtSize(col.label, 8);
      page.drawText(col.label, { x: cx + (col.width - tw) / 2, y: y - 20, size: 8, font: bold, color: BLACK });
      cx += col.width;
    });
    let boundary = x;
    for (const col of columns.slice(0, -1)) {
      boundary += col.width;
      page.drawLine({ start: { x: boundary, y }, end: { x: boundary, y: headerBottom }, thickness: 0.6, color: GRID });
    }
    y = headerBottom;
    (rows[pageIndex] ?? []).forEach((row, index) => {
      const bottom = y - rowHeight;
      page.drawRectangle({ x, y: bottom, width: tableWidth, height: rowHeight, color: index % 2 === 0 ? WHITE : LIGHT, borderColor: GRID, borderWidth: 0.55 });
      const values = [
        dataBR(row.data),
        row.destino.toLocaleUpperCase("pt-BR"),
        row.condutor.toLocaleUpperCase("pt-BR"),
        kmBR(row.km_saida),
        kmBR(row.km_retorno),
        kmBR(row.km_retorno - row.km_saida),
      ];
      let colX = x;
      values.forEach((value, colIndex) => {
        const col = columns[colIndex]!;
        addCell(page, value, colX, y, col.width, rowHeight, regular, 8.2, col.align);
        colX += col.width;
      });
      boundary = x;
      for (const col of columns.slice(0, -1)) {
        boundary += col.width;
        page.drawLine({ start: { x: boundary, y }, end: { x: boundary, y: bottom }, thickness: 0.45, color: GRID });
      }
      y = bottom;
    });
    if (pageIndex === rows.length - 1) {
      const bottom = y - 26;
      page.drawRectangle({ x, y: bottom, width: tableWidth, height: 26, color: rgb(0.91, 0.93, 0.95), borderColor: GRID, borderWidth: 0.65 });
      page.drawText("TOTAL DE KM RODADOS", { x: x + tableWidth - columns[5]!.width - 145, y: bottom + 8, size: 8.5, font: bold, color: BLACK });
      const value = kmBR(totalKm);
      page.drawText(value, { x: x + tableWidth - bold.widthOfTextAtSize(value, 8.5) - 5, y: bottom + 8, size: 8.5, font: bold, color: BLACK });
    }
    const pageLabel = `Página ${pageIndex + 1} de ${rows.length}`;
    page.drawText(pageLabel, { x: W - 70 - regular.widthOfTextAtSize(pageLabel, 7), y: 17, size: 7, font: regular, color: BLACK });
  }
  pdf.setTitle("KMS RODADOS NO PERÍODO - DIÁRIAS DE MOTORISTAS");
  return pdf.save();
}
