import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { dataBR } from "@/lib/vencimento";
import { logoSaudeCajati } from "@/lib/logo-saude-cajati";
import { brasaoMunicipio } from "@/lib/brasao";

export type EscalaMotoristaPdf = {
  id: string;
  nome: string;
  veiculo: string;
  placa: string;
  ferias_inicio: string | null;
  ferias_fim: string | null;
  turnos: Record<string, {
    atendimentos?: Array<{ unidade_id: string; servico_id: string }>;
    unidades?: string[];
    servicos?: string[];
    descricao: string;
  }>;
};

export type EscalaCatalogoPdf = {
  id: string;
  nome: string;
  sigla?: string;
};

export type CelulaCoberturaPdf = {
  atendimentos?: Array<{ unidade_id: string; servico_id: string }>;
  unidades?: string[];
  servicos?: string[];
  descricao: string;
};
export type FolgaEscalaPdf = {
  id: string;
  motorista_nome: string;
  tipo: "solicitada" | "abonada";
  inicio: string;
  fim: string;
  substituto_nome: string;
  veiculo_motorista: string;
  veiculo_substituto: string;
  observacao: string;
  coberturas: Array<{
    data: string;
    turno: "M" | "T";
    tarefas_transferidas: CelulaCoberturaPdf;
    tarefas_do_substituto: CelulaCoberturaPdf;
  }>;
};
export type TransferenciaEscalaPdf = {
  id: string;
  origem_nome: string;
  destino_nome: string;
  veiculo_origem: string;
  veiculo_destino: string;
  tarefas_transferidas: number;
  alerta_veiculo: boolean;
  escopo?: "escala" | "dia" | "periodo";
  data_inicio?: string | null;
  data_fim?: string | null;
  detalhes?: Array<{
    data: string;
    turno: "M" | "T";
    tarefas_transferidas: CelulaCoberturaPdf;
    tarefas_do_substituto: CelulaCoberturaPdf;
  }>;
};
export type DadosEscalaMotoristasPdf = {
  competencia: string;
  motoristas: EscalaMotoristaPdf[];
  unidades: EscalaCatalogoPdf[];
  servicos: EscalaCatalogoPdf[];
  observacoes_gerais: string;
  lembretes_operacionais: Array<{ titulo: string; texto: string }>;
  folgas?: FolgaEscalaPdf[];
  transferencias?: TransferenciaEscalaPdf[];
  tema?: "institucional" | "executivo" | "experimental";
};

const PAGE_W = 1191;
const PAGE_H = 842;
const MARGIN = 34;
const CONTENT_W = PAGE_W - MARGIN * 2;
const NAVY = rgb(0.08, 0.18, 0.26);
const NAVY_2 = rgb(0.12, 0.26, 0.36);
const TEAL = rgb(0.05, 0.55, 0.58);
const TEAL_LIGHT = rgb(0.90, 0.96, 0.96);
const BLUE_LIGHT = rgb(0.94, 0.96, 0.98);
const GRID = rgb(0.78, 0.83, 0.87);
const TEXT = rgb(0.13, 0.20, 0.27);
const MUTED = rgb(0.38, 0.46, 0.53);
const RED = rgb(0.77, 0.16, 0.16);
const RED_LIGHT = rgb(1, 0.92, 0.91);
const WHITE = rgb(1, 1, 1);

const DIAS = [
  { numero: 1, nome: "SEGUNDA-FEIRA" },
  { numero: 2, nome: "TERÇA-FEIRA" },
  { numero: 3, nome: "QUARTA-FEIRA" },
  { numero: 4, nome: "QUINTA-FEIRA" },
  { numero: 5, nome: "SEXTA-FEIRA" },
] as const;

function competenciaLabel(value: string): string {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  const date = new Date(year, month - 1, 1, 12);
  return date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }).toLocaleUpperCase("pt-BR");
}

function dateBR(value: string | null): string {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return year && month && day ? day + "/" + month : value;
}

function daysInclusive(start: string | null, end: string | null): number {
  if (!start || !end) return 0;
  const a = new Date(start + "T12:00:00").getTime();
  const b = new Date(end + "T12:00:00").getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}
function lastDayOfCompetence(value: string) {
  const [year, month] = value.split("-").map(Number);
  return year && month ? value + "-" + String(new Date(year, month, 0).getDate()).padStart(2, "0") : value + "-31";
}
function vacationOverlapsCompetence(start: string | null, end: string | null, competence: string) {
  if (!start || !end || end < start) return false;
  return end >= competence + "-01" && start <= lastDayOfCompetence(competence);
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const paragraphs = String(text || "").split(/\r?\n/);
  const result: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) { result.push(""); continue; }
    let line = "";
    for (const word of words) {
      const next = line ? line + " " + word : word;
      if (!line || font.widthOfTextAtSize(next, size) <= width) line = next;
      else { result.push(line); line = word; }
    }
    if (line) result.push(line);
  }
  return result;
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = TEXT,
) {
  if (!text) return;
  page.drawText(text, { x, y, font, size, color });
}

function drawCentered(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  width: number,
  font: PDFFont,
  size: number,
  color = TEXT,
) {
  if (!text) return;
  const textW = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: x + (width - textW) / 2, y, font, size, color });
}

function drawParagraph(
  page: PDFPage,
  text: string,
  x: number,
  topY: number,
  width: number,
  font: PDFFont,
  size: number,
  color = TEXT,
  lineHeight = size + 2,
  maxLines = 4,
) {
  const lines = wrap(text, font, size, width).slice(0, maxLines);
  lines.forEach((line, index) => {
    drawText(page, line, x, topY - index * lineHeight, font, size, color);
  });
  return lines.length * lineHeight;
}

function drawCell(
  page: PDFPage,
  x: number,
  topY: number,
  width: number,
  height: number,
  fill: ReturnType<typeof rgb>,
  border = GRID,
) {
  page.drawRectangle({
    x,
    y: topY - height,
    width,
    height,
    color: fill,
    borderColor: border,
    borderWidth: 0.55,
  });
}

function slotText(
  slot: EscalaMotoristaPdf["turnos"][string] | undefined,
  units: Map<string, string>,
  services: Map<string, string>,
) {
  if (!slot) return "";
  const atendimentos = Array.isArray(slot.atendimentos) ? slot.atendimentos : (() => {
    const unidades = slot.unidades ?? [];
    const servicos = slot.servicos ?? [];
    if (unidades.length === 1) return servicos.map((servico_id) => ({ unidade_id: unidades[0] ?? "", servico_id }));
    if (servicos.length === 1) return unidades.map((unidade_id) => ({ unidade_id, servico_id: servicos[0] ?? "" }));
    return Array.from({ length: Math.max(unidades.length, servicos.length) }, (_, index) => ({
      unidade_id: unidades[index] ?? "",
      servico_id: servicos[index] ?? "",
    }));
  })();
  const lines = atendimentos.map((item) => {
    const rawUnit = units.get(item.unidade_id) ?? "";
    const normalized = rawUnit.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const unitName = normalized === "secretaria de saude" ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : rawUnit;
    const serviceName = services.get(item.servico_id) ?? "";
    return [unitName, serviceName].filter(Boolean).join("\n");
  }).filter(Boolean);
  if (slot.descricao.trim()) lines.push(slot.descricao.trim());
  return lines.join("\n\n").toLocaleUpperCase("pt-BR");
}
export async function gerarPdfEscalaMotoristas(data: DadosEscalaMotoristasPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const logoInstitucional = await pdf.embedPng(logoSaudeCajati);
  const brasao = await pdf.embedPng(brasaoMunicipio);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const temaExecutivo = data.tema === "executivo";
  const temaExperimental = data.tema === "experimental";
  const NAVY = temaExecutivo ? rgb(0.025, 0.055, 0.09) : temaExperimental ? rgb(0.07, 0.17, 0.34) : rgb(0.08, 0.18, 0.26);
  const NAVY_2 = temaExecutivo ? rgb(0.07, 0.13, 0.20) : temaExperimental ? rgb(0.10, 0.20, 0.38) : rgb(0.12, 0.26, 0.36);
  const TEAL = temaExecutivo ? rgb(0.24, 0.88, 0.82) : temaExperimental ? rgb(0.05, 0.62, 0.54) : rgb(0.05, 0.55, 0.58);
  const TEAL_LIGHT = temaExecutivo ? rgb(0.10, 0.22, 0.25) : temaExperimental ? rgb(0.89, 0.98, 0.96) : rgb(0.90, 0.96, 0.96);
  const BLUE_LIGHT = temaExecutivo ? rgb(0.12, 0.18, 0.25) : temaExperimental ? rgb(0.95, 0.97, 0.99) : rgb(0.94, 0.96, 0.98);
  const GRID = temaExecutivo ? rgb(0.30, 0.39, 0.48) : temaExperimental ? rgb(0.78, 0.82, 0.87) : rgb(0.78, 0.83, 0.87);
  const TEXT = temaExecutivo ? rgb(0.94, 0.97, 1) : temaExperimental ? rgb(0.08, 0.12, 0.20) : rgb(0.13, 0.20, 0.27);
  const MUTED = temaExecutivo ? rgb(0.72, 0.80, 0.88) : temaExperimental ? rgb(0.34, 0.39, 0.47) : rgb(0.38, 0.46, 0.53);
  const RED = temaExecutivo ? rgb(1, 0.48, 0.46) : rgb(0.77, 0.16, 0.16);
  const RED_LIGHT = temaExecutivo ? rgb(0.27, 0.11, 0.14) : rgb(1, 0.92, 0.93);
  const WHITE = rgb(1, 1, 1);
  const CARD = temaExecutivo ? rgb(0.15, 0.22, 0.30) : WHITE;
  const units = new Map((data.unidades ?? []).map((unit) => [unit.id, unit.nome]));
  const services = new Map((data.servicos ?? []).map((service) => [service.id, service.nome]));
  const title = "ESCALA DE MOTORISTAS";
  const month = competenciaLabel(data.competencia);
  const drivers = data.motoristas ?? [];
  const reminders = (data.lembretes_operacionais ?? []).filter((item) => item.titulo?.trim() || item.texto?.trim());

  const monthTitle = month.charAt(0) + month.slice(1).toLocaleLowerCase("pt-BR");
  const [yearPart, monthPart] = data.competencia.split("-");
  const validFrom = "01/" + monthPart + "/" + yearPart;
  const validTo = String(new Date(Number(yearPart), Number(monthPart), 0).getDate()).padStart(2, "0") + "/" + monthPart + "/" + yearPart;
  const lastScheduledDay = Number(monthPart) === 12
    ? 18
    : new Date(Date.UTC(Number(yearPart), Number(monthPart), 0)).getUTCDate();
  const dateRange = "01 a 05 de " + monthTitle;
  const monthlyDateRange = "01 a " + String(lastScheduledDay).padStart(2, "0") + " de " + monthTitle;

  const drawCalendarIcon = (page: PDFPage, x: number, y: number, color: ReturnType<typeof rgb>, scale = 1) => {
    page.drawRectangle({ x, y, width: 17 * scale, height: 15 * scale, borderColor: color, borderWidth: 1.35 * scale, color: temaExecutivo ? NAVY : WHITE });
    page.drawLine({ start: { x, y: y + 10 * scale }, end: { x: x + 17 * scale, y: y + 10 * scale }, color, thickness: 1.2 * scale });
    page.drawLine({ start: { x: x + 4 * scale, y: y + 17 * scale }, end: { x: x + 4 * scale, y: y + 12 * scale }, color, thickness: 1.5 * scale });
    page.drawLine({ start: { x: x + 13 * scale, y: y + 17 * scale }, end: { x: x + 13 * scale, y: y + 12 * scale }, color, thickness: 1.5 * scale });
    page.drawCircle({ x: x + 5 * scale, y: y + 5 * scale, size: 1 * scale, color });
    page.drawCircle({ x: x + 11 * scale, y: y + 5 * scale, size: 1 * scale, color });
  };

  const drawCarIcon = (page: PDFPage, x: number, y: number, color: ReturnType<typeof rgb>, scale = 1) => {
    const t = 1.7 * scale;
    page.drawLine({ start: { x: x + 2 * scale, y: y + 5 * scale }, end: { x: x + 4 * scale, y: y + 12 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 4 * scale, y: y + 12 * scale }, end: { x: x + 17 * scale, y: y + 12 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 17 * scale, y: y + 12 * scale }, end: { x: x + 20 * scale, y: y + 5 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 2 * scale, y: y + 5 * scale }, end: { x: x + 20 * scale, y: y + 5 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 6 * scale, y: y + 12 * scale }, end: { x: x + 8 * scale, y: y + 16 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 8 * scale, y: y + 16 * scale }, end: { x: x + 14 * scale, y: y + 16 * scale }, color, thickness: t });
    page.drawLine({ start: { x: x + 14 * scale, y: y + 16 * scale }, end: { x: x + 17 * scale, y: y + 12 * scale }, color, thickness: t });
    page.drawCircle({ x: x + 6 * scale, y: y + 4 * scale, size: 2.1 * scale, color: temaExecutivo ? NAVY_2 : NAVY_2, borderColor: color, borderWidth: t });
    page.drawCircle({ x: x + 16 * scale, y: y + 4 * scale, size: 2.1 * scale, color: temaExecutivo ? NAVY_2 : NAVY_2, borderColor: color, borderWidth: t });
  };

  const drawPersonIcon = (page: PDFPage, x: number, y: number, color: ReturnType<typeof rgb>, bg: ReturnType<typeof rgb>) => {
    page.drawCircle({ x, y, size: 14, borderColor: color, borderWidth: 1.6, color: bg });
    page.drawCircle({ x, y: y + 4.1, size: 3.2, borderColor: color, borderWidth: 1.4, color: bg });
    page.drawEllipse({ x, y: y - 4.2, xScale: 6.5, yScale: 4.1, borderColor: color, borderWidth: 1.4, color: bg });
  };

  const drawClipboardIcon = (page: PDFPage, x: number, y: number, color: ReturnType<typeof rgb>, bg: ReturnType<typeof rgb>) => {
    page.drawRectangle({ x, y, width: 15, height: 19, borderColor: color, borderWidth: 1.25, color: bg });
    page.drawRectangle({ x: x + 4, y: y + 16, width: 7, height: 4, borderColor: color, borderWidth: 1, color: bg });
    [12, 8, 4].forEach((offset) => page.drawLine({ start: { x: x + 3, y: y + offset }, end: { x: x + 12, y: y + offset }, color, thickness: 0.9 }));
  };

  const drawPageHeader = (page: PDFPage, rightLabel: string) => {
    if (temaExecutivo) {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: NAVY });
      // Faixas e marca institucional do modelo escuro.
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: 5, color: TEAL });
      page.drawImage(brasao, { x: MARGIN + 10, y: 771, width: 57, height: 53 });
      drawText(page, "PREFEITURA DE", MARGIN + 76, 813, bold, 8.5, rgb(0.78, 0.90, 0.94));
      drawText(page, "CAJATI", MARGIN + 76, 794, bold, 21, WHITE);
      drawText(page, "Secretaria Municipal de Saúde", MARGIN + 76, 782, bold, 7.8, WHITE);
      drawText(page, "Departamento de Gestão em Saúde", MARGIN + 76, 772, regular, 6.2, rgb(0.82, 0.90, 0.94));
      page.drawLine({ start: { x: MARGIN + 270, y: 766 }, end: { x: MARGIN + 270, y: 825 }, color: WHITE, thickness: 1.1 });
      drawCentered(page, title, MARGIN + 282, 800, 490, bold, 25, WHITE);
      page.drawRectangle({ x: MARGIN + 430, y: 762, width: 230, height: 26, color: TEAL });
      drawCentered(page, "ATENÇÃO BÁSICA", MARGIN + 432, 770, 226, bold, 12, NAVY);
      page.drawLine({ start: { x: PAGE_W - MARGIN - 205, y: 766 }, end: { x: PAGE_W - MARGIN - 205, y: 825 }, color: WHITE, thickness: 1.1 });
      drawCalendarIcon(page, PAGE_W - MARGIN - 185, 789, TEAL, 1.4);
      drawText(page, rightLabel, PAGE_W - MARGIN - 158, 810, bold, 8.4, WHITE);
      drawText(page, dateRange, PAGE_W - MARGIN - 158, 791, bold, 9.1, TEAL);
    } else if (temaExperimental) {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: WHITE });
      page.drawRectangle({ x: MARGIN, y: 774, width: CONTENT_W, height: 57, color: NAVY_2, borderColor: rgb(0.76, 0.84, 0.92), borderWidth: 0.6 });
      page.drawRectangle({ x: MARGIN, y: 771, width: CONTENT_W, height: 3, color: TEAL });
      page.drawImage(brasao, { x: MARGIN + 14, y: 780, width: 47, height: 44 });
      drawText(page, "PREFEITURA DE CAJATI", MARGIN + 73, 812, bold, 10, WHITE);
      drawText(page, "Secretaria Municipal de Saúde", MARGIN + 73, 796, bold, 7.5, rgb(0.62, 0.91, 0.86));
      drawText(page, "Departamento de Gestão em Saúde", MARGIN + 73, 783, regular, 7, rgb(0.87, 0.91, 0.96));
      page.drawLine({ start: { x: MARGIN + 300, y: 782 }, end: { x: MARGIN + 300, y: 823 }, color: rgb(0.76, 0.84, 0.92), thickness: 1 });
      drawCentered(page, title, MARGIN + 310, 806, 460, bold, 21, WHITE);
      page.drawRectangle({ x: MARGIN + 492, y: 780, width: 180, height: 16, color: TEAL });
      drawCentered(page, "ATENÇÃO BÁSICA", MARGIN + 494, 785, 176, bold, 8.5, WHITE);
      page.drawRectangle({ x: PAGE_W - MARGIN - 218, y: 786, width: 204, height: 34, color: rgb(0.16, 0.30, 0.49), borderColor: rgb(0.45, 0.61, 0.79), borderWidth: 0.7 });
      drawText(page, rightLabel, PAGE_W - MARGIN - 207, 807, bold, 7.1, rgb(0.62, 0.91, 0.86));
      drawText(page, monthlyDateRange, PAGE_W - MARGIN - 207, 793, bold, 8.6, WHITE);
    } else {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: WHITE });
      // Recorte curvo turquesa à esquerda, como no modelo institucional claro.
      page.drawRectangle({ x: 0, y: 770, width: 78, height: 60, color: TEAL });
      page.drawEllipse({ x: 65, y: 799, xScale: 52, yScale: 52, color: WHITE });
      page.drawImage(brasao, { x: MARGIN + 56, y: 780, width: 46, height: 44 });
      drawText(page, "PREFEITURA DE", MARGIN + 108, 812, bold, 8.2, NAVY);
      drawText(page, "CAJATI", MARGIN + 108, 792, bold, 19, NAVY);
      page.drawLine({ start: { x: MARGIN + 272, y: 778 }, end: { x: MARGIN + 272, y: 824 }, color: NAVY_2, thickness: 1 });
      drawText(page, "SECRETARIA MUNICIPAL", MARGIN + 286, 810, bold, 8, NAVY);
      drawText(page, "DE SAÚDE", MARGIN + 286, 795, bold, 10.5, NAVY);
      drawText(page, "Departamento de Gestão em Saúde", MARGIN + 286, 781, regular, 7.2, NAVY);
      page.drawRectangle({ x: MARGIN + 548, y: 770, width: CONTENT_W - 548, height: 60, color: NAVY });
      drawCarIcon(page, MARGIN + 578, 791, WHITE, 1.65);
      page.drawLine({ start: { x: MARGIN + 620, y: 778 }, end: { x: MARGIN + 620, y: 822 }, color: WHITE, thickness: 1 });
      drawText(page, title, MARGIN + 648, 805, bold, 21, WHITE);
      drawText(page, "ATENÇÃO BÁSICA", MARGIN + 650, 785, regular, 11, rgb(0.88, 0.95, 0.97));

      // Faixa de competência e vigência do mês.
      page.drawRectangle({ x: MARGIN, y: 728, width: CONTENT_W, height: 32, color: BLUE_LIGHT });
      drawCalendarIcon(page, MARGIN + 62, 737, NAVY_2, 0.9);
      drawText(page, "PERÍODO: " + month, MARGIN + 91, 740, bold, 10, NAVY);
      page.drawLine({ start: { x: MARGIN + 535, y: 733 }, end: { x: MARGIN + 535, y: 755 }, color: NAVY_2, thickness: 0.8 });
      drawCalendarIcon(page, MARGIN + 562, 737, NAVY_2, 0.9);
      drawText(page, "VIGÊNCIA: " + validFrom + " A " + validTo, MARGIN + 591, 740, bold, 10, NAVY);
      page.drawLine({ start: { x: MARGIN + 15, y: 728 }, end: { x: MARGIN + 15, y: 760 }, color: TEAL, thickness: 3 });
    }
  };

  const driverW = 190;
  const shiftW = 58;
  const dayW = (CONTENT_W - driverW - shiftW) / 5;
  const xDriver = MARGIN;
  const xShift = xDriver + driverW;
  const xDays = xShift + shiftW;
  const headerH = 31;
  const driversPerPage = 9;
  const driverPageCount = Math.max(1, Math.ceil(drivers.length / driversPerPage));
  const firstMonthWeekdayOffset = (new Date(Date.UTC(Number(yearPart), Number(monthPart) - 1, 1)).getUTCDay() + 6) % 7;
  const allMonthlyWeekdays = Array.from({ length: lastScheduledDay }, (_, index) => {
    const dayNumber = index + 1;
    const weekday = new Date(Date.UTC(Number(yearPart), Number(monthPart) - 1, dayNumber)).getUTCDay();
    const iso = yearPart + "-" + monthPart + "-" + String(dayNumber).padStart(2, "0");
    return {
      dayNumber,
      iso,
      weekday,
      label: ["DOMINGO", "SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA", "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO"][weekday],
      routineDay: weekday >= 1 && weekday <= 5 ? weekday : null,
    };
  }).filter((day) => day.weekday >= 1 && day.weekday <= 5);
  const monthlyWeekGroups = new Map<number, typeof allMonthlyWeekdays>();
  allMonthlyWeekdays.forEach((day) => {
    const weekIndex = Math.floor((day.dayNumber + firstMonthWeekdayOffset - 1) / 7);
    const group = monthlyWeekGroups.get(weekIndex) ?? [];
    group.push(day);
    monthlyWeekGroups.set(weekIndex, group);
  });
  const monthlyDayGroups = Array.from(monthlyWeekGroups.values());
  const monthlyPageCount = Math.max(1, monthlyDayGroups.length);
  const totalSchedulePages = temaExperimental
    ? monthlyPageCount * driverPageCount
    : driverPageCount;

  const normalizeSlotEntries = (slot: EscalaMotoristaPdf["turnos"][string] | undefined) => {
    if (!slot) return [];
    if (Array.isArray(slot.atendimentos)) {
      return slot.atendimentos
        .filter((item) => item && typeof item.unidade_id === "string")
        .map((item) => ({ unidade_id: item.unidade_id, servico_id: item.servico_id ?? "" }));
    }
    const unidades = Array.isArray(slot.unidades) ? slot.unidades : [];
    const servicos = Array.isArray(slot.servicos) ? slot.servicos : [];
    if (unidades.length === 1) return servicos.length
      ? servicos.map((servico_id) => ({ unidade_id: unidades[0] ?? "", servico_id }))
      : [{ unidade_id: unidades[0] ?? "", servico_id: "" }];
    if (servicos.length === 1) return unidades.map((unidade_id) => ({ unidade_id, servico_id: servicos[0] ?? "" }));
    return unidades.map((unidade_id, index) => ({ unidade_id, servico_id: servicos[index] ?? "" }));
  };

  const isSupportUnit = (slot: EscalaMotoristaPdf["turnos"][string] | undefined) =>
    normalizeSlotEntries(slot).some((entry) => {
      const name = units.get(entry.unidade_id) ?? "";
      return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() === "secretaria de saude";
    });

  const drawDriverCell = (page: PDFPage, driver: EscalaMotoristaPdf, topY: number, height: number, cellWidth = driverW) => {
    const name = driver.nome.toLocaleUpperCase("pt-BR");
    const vehicle = [driver.veiculo, driver.placa].filter(Boolean).join("  |  ") || "VEÍCULO NÃO INFORMADO";
    if (temaExperimental) {
      const panel = rgb(0.96, 0.975, 0.99);
      page.drawRectangle({ x: xDriver, y: topY - height, width: cellWidth, height, color: panel, borderColor: GRID, borderWidth: 0.7 });
      const initials = driver.nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0] ?? "").join("").toLocaleUpperCase("pt-BR");
      const cy = topY - height / 2;
      page.drawCircle({ x: xDriver + 19, y: cy, size: 11.5, color: NAVY_2 });
      drawCentered(page, initials, xDriver + 8, cy - 3.5, 22, bold, 8.1, WHITE);
      drawText(page, name, xDriver + 35, cy + 4, bold, 9.2, NAVY_2);
      const vehicleText = [driver.veiculo, driver.placa].filter(Boolean).join("  ·  ") || "VEÍCULO NÃO INFORMADO";
      const vehicleWidth = Math.min(cellWidth - 43, Math.max(52, bold.widthOfTextAtSize(vehicleText, 6.2) + 10));
      page.drawRectangle({ x: xDriver + 35, y: cy - 11, width: vehicleWidth, height: 11, color: rgb(0.87, 0.92, 0.98) });
      drawText(page, vehicleText, xDriver + 39, cy - 8.5, bold, 6.2, rgb(0.12, 0.27, 0.57));
      return;
    }
    if (temaExecutivo) {
      const panel = rgb(0.06, 0.24, 0.33);
      page.drawRectangle({ x: xDriver, y: topY - height, width: driverW, height, color: panel, borderColor: rgb(0.76, 0.91, 0.94), borderWidth: 0.7 });
      drawPersonIcon(page, xDriver + 27, topY - height / 2, TEAL, panel);
      drawText(page, name, xDriver + 51, topY - height / 2 + 5, bold, 11.3, WHITE);
      drawText(page, vehicle, xDriver + 51, topY - height / 2 - 10, regular, 7.8, rgb(0.88, 0.94, 0.97));
      return;
    }

    const panel = NAVY_2;
    page.drawRectangle({ x: xDriver, y: topY - height, width: cellWidth, height, color: panel, borderColor: WHITE, borderWidth: 0.55 });
    page.drawRectangle({ x: xDriver + cellWidth - 8, y: topY - height, width: 8, height, color: TEAL });
    const cy = topY - height / 2;
    drawCarIcon(page, xDriver + 18, cy - 8, WHITE, 1.22);
    drawText(page, name, xDriver + 50, cy + 5, bold, 11.5, WHITE);
    drawText(page, vehicle, xDriver + 50, cy - 10, regular, 7.3, rgb(0.88, 0.94, 0.97));
  };

  const drawSlotActivities = (
    page: PDFPage,
    slot: EscalaMotoristaPdf["turnos"][string] | undefined,
    x: number,
    topY: number,
    width: number,
    height: number,
  ) => {
    const entries = normalizeSlotEntries(slot);
    const description = slot?.descricao?.trim() ?? "";
    if (!entries.length && !description) return;

    if (temaExperimental) {
      const support = isSupportUnit(slot);
      const color = support ? rgb(0.55, 0.27, 0.06) : TEXT;
      const visibleEntries = entries.slice(0, 3);
      const compact = visibleEntries.length > 2;
      const lineStep = compact ? 5.4 : (visibleEntries.length > 1 ? 8.1 : 9.2);
      const lineCount = visibleEntries.reduce((total, entry) => total + 1 + (services.get(entry.servico_id) ? 1 : 0), 0);
      let cursor = topY - Math.max(7, (height - lineCount * lineStep) / 2 + 4);
      visibleEntries.forEach((entry) => {
        const unitName = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
        const serviceName = services.get(entry.servico_id) ?? "";
        const unitSize = compact ? 4.9 : (unitName.length > 24 ? 6.0 : 7.0);
        drawCentered(page, unitName.toLocaleUpperCase("pt-BR"), x + 3, cursor, width - 6, bold, unitSize, color);
        cursor -= lineStep;
        if (serviceName) {
          drawCentered(page, serviceName.toLocaleUpperCase("pt-BR"), x + 3, cursor, width - 6, regular, compact ? 4.6 : 6.0, color);
          cursor -= lineStep;
        }
      });
      if (entries.length > visibleEntries.length) {
        drawCentered(page, "+ " + (entries.length - visibleEntries.length) + " OUTRA(S)", x + 3, topY - height + 2, width - 6, bold, 5.0, MUTED);
      } else if (!entries.length && description) {
        drawCentered(page, description.toLocaleUpperCase("pt-BR"), x + 3, topY - height / 2 - 2, width - 6, regular, 6.0, TEXT);
      }
      return;
    }

    if (temaExecutivo) {
      const visibleEntries = entries.slice(0, 2);
      let cursor = topY - 7;
      visibleEntries.forEach((entry, index) => {
        const rawName = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
        const normalized = rawName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const unitName = normalized === "secretaria de saude" ? "SECRETARIA DE SAÚDE" : rawName;
        const serviceName = services.get(entry.servico_id) ?? "";
        drawCentered(page, unitName.toLocaleUpperCase("pt-BR"), x + 3, cursor, width - 6, bold, 6.6, WHITE);
        if (serviceName) drawCentered(page, serviceName.toLocaleUpperCase("pt-BR"), x + 3, cursor - 7.4, width - 6, regular, 6.1, WHITE);
        cursor -= index === 0 ? 14.8 : 14.8;
      });
      if (entries.length > visibleEntries.length) {
        drawText(page, "+ " + (entries.length - visibleEntries.length) + " OUTRA(S)", x + 5, topY - height + 3, bold, 5.2, TEAL);
      } else if (description && visibleEntries.length < 2) {
        drawCentered(page, description.toLocaleUpperCase("pt-BR"), x + 3, topY - height + 4, width - 6, regular, 5.8, rgb(0.82, 0.89, 0.94));
      }
      return;
    }

    const visibleEntries = entries.slice(0, 2);
    const extraCount = Math.max(0, entries.length - visibleEntries.length);
    const centerX = x + width / 2;
    if (visibleEntries.length === 0) {
      drawCentered(page, description.toLocaleUpperCase("pt-BR"), x + 3, topY - height / 2 - 2, width - 6, regular, 6.5, TEXT);
      return;
    }
    if (visibleEntries.length === 1) {
      const entry = visibleEntries[0]!;
      const unitName = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
      const serviceName = services.get(entry.servico_id) ?? "";
      const unitSize = unitName.length > 23 ? 5.8 : 6.7;
      drawCentered(page, unitName.toLocaleUpperCase("pt-BR"), x + 2, topY - 24, width - 4, bold, unitSize, TEXT);
      if (serviceName) drawCentered(page, serviceName.toLocaleUpperCase("pt-BR"), x + 2, topY - 37, width - 4, regular, 6.1, TEXT);
      if (description) drawCentered(page, description.toLocaleUpperCase("pt-BR"), x + 2, topY - height + 5, width - 4, regular, 5.4, MUTED);
    } else {
      visibleEntries.forEach((entry, index) => {
        const unitName = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
        const serviceName = services.get(entry.servico_id) ?? "";
        const baseY = topY - 14 - index * 25;
        const unitSize = unitName.length > 23 ? 5.4 : 6.0;
        drawCentered(page, unitName.toLocaleUpperCase("pt-BR"), x + 2, baseY, width - 4, bold, unitSize, TEXT);
        if (serviceName) drawCentered(page, serviceName.toLocaleUpperCase("pt-BR"), x + 2, baseY - 8.3, width - 4, regular, 5.6, TEXT);
      });
    }
    if (extraCount) drawCentered(page, "+ " + extraCount + " OUTRA(S) TAREFA(S)", centerX - width / 2 + 2, topY - height + 3, width - 4, bold, 4.8, MUTED);
  };

  // Ambos os temas seguem a geometria e a hierarquia visual dos modelos anexados.
  for (let pageIndex = 0; pageIndex < totalSchedulePages; pageIndex++) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    const monthlyWeekIndex = temaExperimental ? Math.floor(pageIndex / driverPageCount) : 0;
    const driverPageIndex = temaExperimental ? pageIndex % driverPageCount : pageIndex;
    const pageDrivers = drivers.slice(driverPageIndex * driversPerPage, (driverPageIndex + 1) * driversPerPage);
    drawPageHeader(page, temaExperimental ? "PROGRAMAÇÃO MENSAL" : "PROGRAMAÇÃO SEMANAL");

    const isLastPage = pageIndex === totalSchedulePages - 1;
    if (temaExperimental) {
      const tableTop = 756;
      const driverWExp = 164;
      const shiftWExp = 58;
      const xDriverExp = MARGIN;
      const xShiftExp = xDriverExp + driverWExp;
      const xDaysExp = xShiftExp + shiftWExp;
      const calendarDays = monthlyDayGroups[monthlyWeekIndex] ?? [];
      const visibleDays = calendarDays.length;
      const dayWExp = (CONTENT_W - driverWExp - shiftWExp) / Math.max(visibleDays, 1);
      const headerH = 36;
      const footerReserve = isLastPage ? 72 : 30;
      const rowH = Math.min(34, (tableTop - headerH - footerReserve - 22) / Math.max(pageDrivers.length * 2, 1));
      let y = tableTop;

      // Cabeçalho mensal: somente dias úteis, sem colunas de sábado e domingo.
      const headers = [
        { x: xDriverExp, width: driverWExp, label: "MOTORISTA / VEÍCULO" },
        { x: xShiftExp, width: shiftWExp, label: "TURNO" },
      ];
      headers.forEach((item) => {
        page.drawRectangle({ x: item.x, y: y - headerH, width: item.width, height: headerH, color: NAVY_2, borderColor: rgb(0.66, 0.75, 0.86), borderWidth: 0.65 });
        drawCentered(page, item.label, item.x + 3, y - 21, item.width - 6, bold, 7.5, WHITE);
      });
      calendarDays.forEach((calendarDay, dayIndex) => {
        const x = xDaysExp + dayIndex * dayWExp;
        page.drawRectangle({
          x, y: y - headerH, width: dayWExp, height: headerH,
          color: NAVY_2,
          borderColor: rgb(0.38, 0.47, 0.60), borderWidth: 0.65,
        });
        drawCentered(page, calendarDay.label, x + 2, y - 22, dayWExp - 4, bold, 8.1, WHITE);
      });
      y -= headerH;

      for (const [driverIndex, driver] of pageDrivers.entries()) {
        drawDriverCell(page, driver, y, rowH * 2, driverWExp);
        for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
          const topY = y - shiftIndex * rowH;
          const isMorning = turno === "M";
          const shiftFill = isMorning ? rgb(0.90, 0.98, 0.96) : rgb(1, 0.97, 0.88);
          const shiftText = isMorning ? rgb(0.02, 0.43, 0.37) : rgb(0.66, 0.31, 0.03);
          page.drawRectangle({ x: xShiftExp, y: topY - rowH, width: shiftWExp, height: rowH, color: shiftFill, borderColor: GRID, borderWidth: 0.6 });
          drawCentered(page, isMorning ? "MANHÃ" : "TARDE", xShiftExp + 2, topY - rowH / 2 - 2.5, shiftWExp - 4, bold, 7.8, shiftText);

          calendarDays.forEach((calendarDay, dayIndex) => {
            const x = xDaysExp + dayIndex * dayWExp;
            const isVacationDay = !!driver.ferias_inicio && !!driver.ferias_fim
              && calendarDay.iso >= driver.ferias_inicio
              && calendarDay.iso <= driver.ferias_fim;
            if (isVacationDay) {
              // A faixa única de férias será desenhada depois das duas linhas de turno.
              page.drawRectangle({ x, y: topY - rowH, width: dayWExp, height: rowH, color: rgb(1, 0.94, 0.95), borderColor: rgb(0.92, 0.67, 0.73), borderWidth: 0.45 });
              return;
            }

            const slot = driver.turnos?.[calendarDay.routineDay + "-" + turno];
            const support = isSupportUnit(slot);
            const alternate = (driverIndex + shiftIndex) % 2 === 0;
            const fill = support ? rgb(1, 0.98, 0.88) : alternate ? WHITE : rgb(0.985, 0.99, 0.995);
            page.drawRectangle({ x, y: topY - rowH, width: dayWExp, height: rowH, color: fill, borderColor: GRID, borderWidth: 0.55 });
            drawSlotActivities(page, slot, x, topY, dayWExp, rowH);
          });
        }

        // Faixa contínua para os dias úteis abrangidos pelas férias, unificando manhã e tarde.
        if (driver.ferias_inicio && driver.ferias_fim) {
          const vacationIndexes = calendarDays
            .map((calendarDay, index) => ({ calendarDay, index }))
            .filter(({ calendarDay }) => calendarDay.iso >= driver.ferias_inicio! && calendarDay.iso <= driver.ferias_fim!)
            .map(({ index }) => index);
          if (vacationIndexes.length) {
            const firstVacationIndex = Math.min(...vacationIndexes);
            const lastVacationIndex = Math.max(...vacationIndexes);
            const barX = xDaysExp + firstVacationIndex * dayWExp + 2;
            const barWidth = (lastVacationIndex - firstVacationIndex + 1) * dayWExp - 4;
            const barY = y - rowH * 2 + rowH - 8;
            page.drawRectangle({
              x: barX, y: barY, width: barWidth, height: 16,
              color: rgb(0.99, 0.86, 0.89),
              borderColor: rgb(0.92, 0.67, 0.73),
              borderWidth: 0.7,
            });
            const vacationDays = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
            const vacationLabel = "FÉRIAS  |  PERÍODO: " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + "  -  " + vacationDays + " DIAS";
            const labelSize = barWidth < 150 ? 6.1 : 8.0;
            drawCentered(page, vacationLabel, barX + 3, barY + 5.2, barWidth - 6, bold, labelSize, rgb(0.58, 0.08, 0.22));
          }
        }

        y -= rowH * 2;
        if (driverIndex < pageDrivers.length - 1) y -= 2;
      }

      if (isLastPage && (data.observacoes_gerais ?? "").trim()) {
        const footerTop = y - 6;
        const footerH = 30;
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: CONTENT_W, height: footerH, color: BLUE_LIGHT, borderColor: GRID, borderWidth: 0.6 });
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: 150, height: footerH, color: NAVY_2 });
        drawClipboardIcon(page, MARGIN + 13, footerTop - 24, WHITE, NAVY_2);
        drawText(page, "OBSERVAÇÕES", MARGIN + 39, footerTop - 17, bold, 8, WHITE);
        drawParagraph(page, data.observacoes_gerais, MARGIN + 163, footerTop - 11, CONTENT_W - 174, regular, 7.4, TEXT, 8.2, 2);
      }
    } else if (temaExecutivo) {
      const tableTop = 744;
      const headerH = 42;
      const footerReserve = 66;
      const rowH = Math.min(35, (tableTop - headerH - footerReserve - 28) / Math.max(pageDrivers.length * 2, 1));
      const driverH = rowH * 2;
      const firstColumnW = driverW + shiftW;
      let y = tableTop;

      page.drawRectangle({ x: xDriver, y: y - headerH, width: firstColumnW, height: headerH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.7 });
      drawCentered(page, "MOTORISTA / VEÍCULO", xDriver + 4, y - 25, firstColumnW - 8, bold, 9, WHITE);
      DIAS.forEach((day, dayIndex) => {
        const cellX = xDays + dayIndex * dayW;
        page.drawRectangle({ x: cellX, y: y - headerH, width: dayW, height: headerH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.7 });
        drawCentered(page, day.nome, cellX + 2, y - 16, dayW - 4, bold, 8.5, WHITE);
        drawCentered(page, String(day.numero).padStart(2, "0") + "/" + monthPart, cellX + 2, y - 31, dayW - 4, regular, 7.8, WHITE);
      });
      y -= headerH;

      for (const [driverIndex, driver] of pageDrivers.entries()) {
        const onVacation = vacationOverlapsCompetence(driver.ferias_inicio, driver.ferias_fim, data.competencia);
        if (onVacation && driver.ferias_inicio && driver.ferias_fim) {
          const vacationH = 45;
          drawDriverCell(page, driver, y, vacationH);
          page.drawRectangle({ x: xShift, y: y - vacationH, width: CONTENT_W - driverW, height: vacationH, color: RED_LIGHT, borderColor: rgb(0.88, 0.42, 0.42), borderWidth: 0.8 });
          drawCalendarIcon(page, xShift + 285, y - 30, RED, 0.9);
          const days = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
          const ferieText = "FÉRIAS  |  PERÍODO: " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + "  -  " + days + " DIAS";
          drawCentered(page, ferieText, xShift + 305, y - 27, CONTENT_W - driverW - 320, bold, 10.2, RED);
          y -= vacationH;
        } else {
          drawDriverCell(page, driver, y, driverH);
          for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
            const topY = y - shiftIndex * rowH;
            const shiftX = xShift;
            const shiftFill = turno === "M" ? TEAL : rgb(0.96, 0.72, 0.18);
            page.drawRectangle({ x: shiftX + 3, y: topY - rowH + 2, width: shiftW - 6, height: rowH - 4, color: shiftFill, borderColor: shiftFill, borderWidth: 0.4 });
            drawCentered(page, turno === "M" ? "MANHÃ" : "TARDE", shiftX + 3, topY - rowH / 2 - 2.5, shiftW - 6, bold, 7.4, NAVY);
            DIAS.forEach((day, dayIndex) => {
              const cellX = xDays + dayIndex * dayW;
              const slot = driver.turnos?.[day.numero + "-" + turno];
              const support = isSupportUnit(slot);
              const fill = support ? rgb(0.32, 0.23, 0.10) : turno === "M" ? rgb(0.07, 0.19, 0.27) : rgb(0.05, 0.16, 0.23);
              page.drawRectangle({ x: cellX, y: topY - rowH, width: dayW, height: rowH, color: fill, borderColor: support ? rgb(0.88, 0.68, 0.28) : rgb(0.72, 0.87, 0.91), borderWidth: 0.55 });
              drawSlotActivities(page, slot, cellX, topY, dayW, rowH);
            });
          }
          y -= driverH;
        }
        if (driverIndex < pageDrivers.length - 1) y -= 2.5;
      }

      if (isLastPage && (data.observacoes_gerais ?? "").trim()) {
        const footerTop = y - 7;
        const footerH = 34;
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: CONTENT_W, height: footerH, color: rgb(0.035, 0.14, 0.21), borderColor: rgb(0.53, 0.80, 0.84), borderWidth: 0.7 });
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: 118, height: footerH, color: rgb(0.03, 0.27, 0.33), borderColor: TEAL, borderWidth: 0.6 });
        drawClipboardIcon(page, MARGIN + 15, footerTop - 26, TEAL, rgb(0.03, 0.27, 0.33));
        drawText(page, "OBSERVAÇÃO", MARGIN + 38, footerTop - 20, bold, 9.2, TEAL);
        page.drawLine({ start: { x: MARGIN + 128, y: footerTop - footerH + 4 }, end: { x: MARGIN + 128, y: footerTop - 4 }, color: TEAL, thickness: 0.85 });
        drawParagraph(page, data.observacoes_gerais, MARGIN + 142, footerTop - 13, CONTENT_W - 156, bold, 7.2, WHITE, 8.3, 2);
        for (let i = 0; i < 3; i++) {
          page.drawLine({ start: { x: PAGE_W - MARGIN - 28 + i * 8, y: footerTop - footerH + 1 }, end: { x: PAGE_W - MARGIN - 2, y: footerTop - 4 - i * 7 }, color: TEAL, thickness: 1.6 });
        }
      }
    } else {
      const tableTop = 716;
      const driverWLight = 196;
      const xDriverLight = MARGIN;
      const xSlots = xDriverLight + driverWLight;
      const slotW = (CONTENT_W - driverWLight) / 10;
      const dayWLight = slotW * 2;
      const dayHeaderH = 30;
      const shiftHeaderH = 24;
      const gridTop = tableTop - dayHeaderH - shiftHeaderH;
      const footerReserve = 58;
      const rowH = Math.min(62, (gridTop - footerReserve - 18) / Math.max(pageDrivers.length, 1));
      let y = tableTop;

      page.drawRectangle({ x: xDriverLight, y: y - dayHeaderH - shiftHeaderH, width: driverWLight, height: dayHeaderH + shiftHeaderH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.65 });
      drawCentered(page, "MOTORISTA / VEÍCULO", xDriverLight + 4, y - 32, driverWLight - 8, bold, 9, WHITE);
      DIAS.forEach((day, dayIndex) => {
        const x = xSlots + dayIndex * dayWLight;
        page.drawRectangle({ x, y: y - dayHeaderH, width: dayWLight, height: dayHeaderH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.6 });
        drawCentered(page, day.nome, x + 2, y - 19, dayWLight - 4, bold, 8.2, WHITE);
        for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
          const sx = x + shiftIndex * slotW;
          page.drawRectangle({ x: sx, y: y - dayHeaderH - shiftHeaderH, width: slotW, height: shiftHeaderH, color: TEAL_LIGHT, borderColor: WHITE, borderWidth: 0.5 });
          drawCentered(page, turno === "M" ? "MANHÃ" : "TARDE", sx, y - dayHeaderH - 16, slotW, bold, 7.5, NAVY);
        }
      });
      y -= dayHeaderH + shiftHeaderH;

      for (const [driverIndex, driver] of pageDrivers.entries()) {
        const onVacation = vacationOverlapsCompetence(driver.ferias_inicio, driver.ferias_fim, data.competencia);
        drawDriverCell(page, driver, y, rowH, driverWLight);
        if (onVacation && driver.ferias_inicio && driver.ferias_fim) {
          const spanW = slotW * 10;
          page.drawRectangle({ x: xSlots, y: y - rowH, width: spanW, height: rowH, color: RED_LIGHT, borderColor: rgb(0.83, 0.48, 0.48), borderWidth: 0.75 });
          drawCalendarIcon(page, xSlots + 310, y - rowH / 2 - 7, RED, 0.9);
          const days = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
          drawCentered(page, "FÉRIAS: " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + " (" + days + " DIAS)", xSlots + 330, y - rowH / 2 - 3, spanW - 350, bold, 10, RED);
        } else {
          DIAS.forEach((day, dayIndex) => {
            (["M", "T"] as const).forEach((turno, shiftIndex) => {
              const x = xSlots + (dayIndex * 2 + shiftIndex) * slotW;
              const slot = driver.turnos?.[day.numero + "-" + turno];
              const support = isSupportUnit(slot);
              const fill = support ? rgb(0.91, 0.96, 0.90) : (driverIndex % 2 === 0 ? WHITE : rgb(0.975, 0.982, 0.989));
              page.drawRectangle({ x, y: y - rowH, width: slotW, height: rowH, color: fill, borderColor: GRID, borderWidth: 0.45 });
              drawSlotActivities(page, slot, x, y, slotW, rowH);
            });
          });
        }
        y -= rowH;
      }

      if (isLastPage && (data.observacoes_gerais ?? "").trim()) {
        const footerTop = y - 10;
        const footerH = 42;
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: CONTENT_W, height: footerH, color: BLUE_LIGHT, borderColor: GRID, borderWidth: 0.5 });
        page.drawRectangle({ x: MARGIN, y: footerTop - footerH, width: 220, height: footerH, color: NAVY_2 });
        drawClipboardIcon(page, MARGIN + 22, footerTop - 31, WHITE, NAVY_2);
        drawText(page, "OBSERVAÇÕES", MARGIN + 48, footerTop - 24, bold, 10, WHITE);
        page.drawLine({ start: { x: MARGIN + 230, y: footerTop - footerH + 5 }, end: { x: MARGIN + 230, y: footerTop - 5 }, color: TEAL, thickness: 1.2 });
        drawText(page, "•", MARGIN + 248, footerTop - 25, bold, 13, NAVY);
        drawParagraph(page, data.observacoes_gerais, MARGIN + 262, footerTop - 16, CONTENT_W - 276, regular, 8, TEXT, 9.5, 2);
      }
    }
    const pageLabel = "PÁGINA " + (pageIndex + 1) + " DE " + totalSchedulePages;
    drawText(page, pageLabel, PAGE_W - MARGIN - regular.widthOfTextAtSize(pageLabel, 7), 18, regular, 6.5, MUTED);
  }

  // Lembretes operacionais ficam em página própria para manter a primeira página
  // fiel às matrizes de referência, sem perder informações cadastradas.
  if (reminders.length) {
    const remindersPage = pdf.addPage([PAGE_W, PAGE_H]);
    drawPageHeader(remindersPage, "");
    const columns = temaExecutivo ? 2 : 3;
    const gap = 12;
    const cardW = (CONTENT_W - gap * (columns - 1)) / columns;
    const cardH = 66;
    reminders.forEach((reminder, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const x = MARGIN + col * (cardW + gap);
      const top = 735 - row * (cardH + 12);
      const bg = temaExecutivo ? rgb(0.11, 0.19, 0.27) : BLUE_LIGHT;
      const fg = temaExecutivo ? WHITE : TEXT;
      remindersPage.drawRectangle({ x, y: top - cardH, width: cardW, height: cardH, color: bg, borderColor: temaExecutivo ? GRID : GRID, borderWidth: 0.7 });
      remindersPage.drawRectangle({ x, y: top - 5, width: cardW, height: 5, color: TEAL });
      drawText(remindersPage, reminder.titulo.toLocaleUpperCase("pt-BR"), x + 12, top - 23, bold, 9, temaExecutivo ? TEAL : NAVY);
      drawParagraph(remindersPage, reminder.texto, x + 12, top - 39, cardW - 24, regular, 8, fg, 10, 3);
    });
  }

  // As folgas são exceções por data. São apresentadas em páginas complementares
  // para não alterar a matriz de rotina semanal nem comprimir a primeira página.
  const folgas = data.folgas ?? [];
  const textoCobertura = (celula: CelulaCoberturaPdf | undefined) => {
    if (!celula) return "";
    const linhas = Array.isArray(celula.atendimentos)
      ? celula.atendimentos.map((atendimento) => {
          const nome = units.get(atendimento.unidade_id) ?? "";
          const normalizado = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
          const unidade = normalizado === "secretaria de saude" ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : nome;
          const servico = services.get(atendimento.servico_id) ?? "";
          return [unidade, servico].filter(Boolean).join("\\n");
        }).filter(Boolean)
      : (celula.unidades ?? []).map((id, index) => {
          const nome = units.get(id) ?? "";
          const normalizado = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
          const unidade = normalizado === "secretaria de saude" ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : nome;
          const servico = services.get((celula.servicos ?? [])[index] ?? "") ?? "";
          return [unidade, servico].filter(Boolean).join("\\n");
        }).filter(Boolean);
    if (celula.descricao?.trim()) linhas.push(celula.descricao.trim());
    return linhas.join("\\n\\n").toLocaleUpperCase("pt-BR");
  };
  const linhasCobertura = folgas.flatMap((folga) => {
    if (!folga.coberturas.length) {
      return [{
        data: dataBR(folga.inicio) + " a " + dataBR(folga.fim),
        turno: "—",
        tipo: folga.tipo === "solicitada" ? "SOLICITADA" : "ABONADA",
        motorista: folga.motorista_nome,
        substituto: folga.substituto_nome,
        veiculos: [folga.veiculo_motorista, folga.veiculo_substituto].filter(Boolean).join(" → "),
        atividades: folga.observacao || "Não havia tarefas semanais cadastradas no intervalo.",
      }];
    }
    return folga.coberturas.map((cobertura) => {
      const transferidas = textoCobertura(cobertura.tarefas_transferidas);
      const existentes = textoCobertura(cobertura.tarefas_do_substituto);
      const atividades = [
        transferidas ? "TRANSFERIDAS: " + transferidas : "",
        existentes ? "JÁ PROGRAMADAS PARA O SUBSTITUTO: " + existentes : "",
        folga.observacao,
      ].filter(Boolean).join(" | ");
      return {
        data: dataBR(cobertura.data),
        turno: cobertura.turno === "M" ? "MANHÃ" : "TARDE",
        tipo: folga.tipo === "solicitada" ? "SOLICITADA" : "ABONADA",
        motorista: folga.motorista_nome,
        substituto: folga.substituto_nome,
        veiculos: [folga.veiculo_motorista, folga.veiculo_substituto].filter(Boolean).join(" → "),
        atividades: atividades || "Sem detalhamento de tarefa.",
      };
    });
  });

  const transferencias = data.transferencias ?? [];
  const linhasTransferencia = transferencias.flatMap((transferencia) => {
    const tipo = transferencia.escopo === "dia"
      ? "TRANSFERÊNCIA - DIA"
      : transferencia.escopo === "periodo"
        ? "TRANSFERÊNCIA - PERÍODO"
        : "TRANSFERÊNCIA - ESCALA";
    if (transferencia.detalhes?.length) {
      return transferencia.detalhes.map((detalhe) => {
        const transferidas = textoCobertura(detalhe.tarefas_transferidas);
        const existentes = textoCobertura(detalhe.tarefas_do_substituto);
        return {
          data: dataBR(detalhe.data),
          turno: detalhe.turno === "M" ? "MANHÃ" : "TARDE",
          tipo,
          motorista: transferencia.origem_nome,
          substituto: transferencia.destino_nome,
          veiculos: [transferencia.veiculo_origem, transferencia.veiculo_destino].filter(Boolean).join(" → "),
          atividades: [
            transferidas ? "TRANSFERIDAS: " + transferidas : "",
            existentes ? "JÁ PROGRAMADAS PARA O DESTINO: " + existentes : "",
          ].filter(Boolean).join(" | ") || "Sem detalhamento de tarefa.",
        };
      });
    }
    return [{
      data: transferencia.escopo === "escala"
        ? "ESCALA INTEIRA"
        : dataBR(transferencia.data_inicio ?? null) + " a " + dataBR(transferencia.data_fim ?? null),
      turno: "M / T",
      tipo,
      motorista: transferencia.origem_nome,
      substituto: transferencia.destino_nome,
      veiculos: [transferencia.veiculo_origem, transferencia.veiculo_destino].filter(Boolean).join(" → "),
      atividades: transferencia.tarefas_transferidas + " célula(s) recorrentes transferidas na programação semanal.",
    }];
  });

  const linhasComplementares = [...linhasCobertura, ...linhasTransferencia];
  const rowsPerCoveragePage = 17;
  for (let start = 0; start < linhasComplementares.length; start += rowsPerCoveragePage) {
    const rows = linhasComplementares.slice(start, start + rowsPerCoveragePage);
    const coveragePage = pdf.addPage([PAGE_W, PAGE_H]);
    drawPageHeader(coveragePage, "CONTINUAÇÃO");
    drawText(coveragePage, "FOLGAS, COBERTURAS E TRANSFERÊNCIAS", MARGIN + 2, 757, bold, 9, temaExecutivo ? TEAL : NAVY);

    const columns = [
      { label: "DATA / PERÍODO", width: 90 },
      { label: "TURNO", width: 58 },
      { label: "TIPO", width: 82 },
      { label: "MOTORISTA", width: 145 },
      { label: "COBERTURA", width: 145 },
      { label: "ATIVIDADES / VEÍCULOS", width: CONTENT_W - 520 },
    ];
    const tableX = MARGIN;
    const tableTop = 735;
    const headerHeight = 29;
    let x = tableX;
    for (const column of columns) {
      coveragePage.drawRectangle({
        x,
        y: tableTop - headerHeight,
        width: column.width,
        height: headerHeight,
        color: NAVY_2,
        borderColor: WHITE,
        borderWidth: 0.55,
      });
      drawCentered(coveragePage, column.label, x + 2, tableTop - 18, column.width - 4, bold, 6.8, WHITE);
      x += column.width;
    }

    let rowTop = tableTop - headerHeight;
    rows.forEach((row, index) => {
      const rowHeight = 35;
      const values = [
        row.data,
        row.turno,
        row.tipo,
        row.motorista,
        row.substituto,
        [row.atividades, row.veiculos ? "VEÍCULOS: " + row.veiculos : ""].filter(Boolean).join(" | "),
      ];
      let cellX = tableX;
      values.forEach((value, columnIndex) => {
        const column = columns[columnIndex]!;
        drawCell(coveragePage, cellX, rowTop, column.width, rowHeight, index % 2 === 0 ? CARD : BLUE_LIGHT);
        drawParagraph(
          coveragePage,
          value,
          cellX + 5,
          rowTop - 9,
          column.width - 10,
          columnIndex === 0 || columnIndex === 2 ? bold : regular,
          6.5,
          TEXT,
          7.6,
          3,
        );
        cellX += column.width;
      });
      rowTop -= rowHeight;
    });

    drawText(
      coveragePage,
      "Folgas: " + folgas.length + "  |  Transferências: " + transferencias.length,
      MARGIN,
      24,
      regular,
      7,
      MUTED,
    );
    const pageLabel = "Página complementar " + (Math.floor(start / rowsPerCoveragePage) + 1);
    drawText(coveragePage, pageLabel, PAGE_W - MARGIN - regular.widthOfTextAtSize(pageLabel, 7), 24, regular, 7, MUTED);
  }

  pdf.setTitle("Escala de Motoristas - Atenção Básica - " + month);
  pdf.setAuthor("Secretaria Municipal de Saúde");
  pdf.setSubject("Programação semanal de motoristas");
  return pdf.save();
}
