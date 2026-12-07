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
  tema?: "institucional" | "executivo";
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
  const NAVY = temaExecutivo ? rgb(0.025, 0.055, 0.09) : rgb(0.08, 0.18, 0.26);
  const NAVY_2 = temaExecutivo ? rgb(0.07, 0.13, 0.20) : rgb(0.12, 0.26, 0.36);
  const TEAL = temaExecutivo ? rgb(0.24, 0.88, 0.82) : rgb(0.05, 0.55, 0.58);
  const TEAL_LIGHT = temaExecutivo ? rgb(0.10, 0.22, 0.25) : rgb(0.90, 0.96, 0.96);
  const BLUE_LIGHT = temaExecutivo ? rgb(0.12, 0.18, 0.25) : rgb(0.94, 0.96, 0.98);
  const GRID = temaExecutivo ? rgb(0.30, 0.39, 0.48) : rgb(0.78, 0.83, 0.87);
  const TEXT = temaExecutivo ? rgb(0.94, 0.97, 1) : rgb(0.13, 0.20, 0.27);
  const MUTED = temaExecutivo ? rgb(0.72, 0.80, 0.88) : rgb(0.38, 0.46, 0.53);
  const RED = temaExecutivo ? rgb(1, 0.48, 0.46) : rgb(0.77, 0.16, 0.16);
  const RED_LIGHT = temaExecutivo ? rgb(0.27, 0.11, 0.14) : rgb(1, 0.92, 0.91);
  const WHITE = rgb(1, 1, 1);
  const CARD = temaExecutivo ? rgb(0.15, 0.22, 0.30) : WHITE;
  const units = new Map((data.unidades ?? []).map((unit) => [unit.id, unit.nome]));
  const services = new Map((data.servicos ?? []).map((service) => [service.id, service.nome]));
  const title = "ESCALA DE MOTORISTAS";
  const month = competenciaLabel(data.competencia);
  const drivers = data.motoristas ?? [];
  const reminders = (data.lembretes_operacionais ?? []).filter((item) => item.titulo?.trim() || item.texto?.trim());

  const drawPageHeader = (page: PDFPage, rightLabel: string) => {
    if (temaExecutivo) {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: rgb(0.025, 0.055, 0.09) });
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: 4, color: TEAL });
      page.drawRectangle({ x: MARGIN, y: 776, width: CONTENT_W, height: 52, color: NAVY });
      page.drawImage(brasao, { x: MARGIN + 12, y: 782, width: 43, height: 40 });
      drawText(page, "PREFEITURA DE", MARGIN + 62, 811, bold, 7.2, rgb(0.78, 0.90, 0.94));
      drawText(page, "CAJATI", MARGIN + 62, 797, bold, 15, WHITE);
      drawText(page, "Secretaria Municipal de Saúde", MARGIN + 62, 787, regular, 6.1, rgb(0.83, 0.92, 0.95));
      drawText(page, "Departamento de Gestão em Saúde", MARGIN + 62, 779, regular, 5.5, rgb(0.72, 0.84, 0.90));
      page.drawLine({ start: { x: MARGIN + 236, y: 782 }, end: { x: MARGIN + 236, y: 822 }, color: TEAL, thickness: 1.2 });
      drawCentered(page, title, MARGIN + 246, 805, 475, bold, 20, WHITE);
      page.drawRectangle({ x: MARGIN + 386, y: 780, width: 190, height: 18, color: TEAL });
      drawCentered(page, "ATENÇÃO BÁSICA", MARGIN + 388, 786, 186, bold, 9, NAVY);
      page.drawLine({ start: { x: PAGE_W - MARGIN - 198, y: 782 }, end: { x: PAGE_W - MARGIN - 198, y: 822 }, color: TEAL, thickness: 1.2 });
      drawText(page, rightLabel, PAGE_W - MARGIN - 185, 808, bold, 7.3, WHITE);
      drawText(page, month, PAGE_W - MARGIN - 185, 792, bold, 8.5, TEAL);
    } else {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: WHITE });
      page.drawRectangle({ x: MARGIN, y: 778, width: 8, height: 48, color: TEAL });
      page.drawImage(logoInstitucional, { x: MARGIN + 14, y: 779, width: 132, height: 48 });
      page.drawRectangle({ x: MARGIN + 240, y: 778, width: CONTENT_W - 240, height: 48, color: NAVY });
      drawText(page, title, MARGIN + 258, 804, bold, 18, WHITE);
      drawText(page, "ATENÇÃO BÁSICA", MARGIN + 260, 787, regular, 9, rgb(0.85, 0.93, 0.96));
      drawText(page, rightLabel, PAGE_W - MARGIN - 185, 806, bold, 7.3, WHITE);
    }
  };

  const driverW = 142;
  const shiftW = 48;
  const dayW = (CONTENT_W - driverW - shiftW) / 5;
  const xDriver = MARGIN;
  const xShift = xDriver + driverW;
  const xDays = xShift + shiftW;
  const headerH = 31;
  const driversPerPage = 9;
  const totalSchedulePages = Math.max(1, Math.ceil(drivers.length / driversPerPage));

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
    if (!temaExecutivo) {
      page.drawRectangle({ x: xDriver, y: topY - height, width: cellWidth, height, color: NAVY_2, borderColor: WHITE, borderWidth: 0.5 });
      page.drawRectangle({ x: xDriver + driverW - 7, y: topY - height, width: 7, height, color: TEAL });
      const iconX = xDriver + 22;
      const iconY = topY - height / 2;
      page.drawCircle({ x: iconX, y: iconY, size: 12, borderColor: TEAL, borderWidth: 1.5, color: NAVY_2 });
      page.drawCircle({ x: iconX, y: iconY + 3.5, size: 3.1, borderColor: TEAL, borderWidth: 1.2 });
      page.drawEllipse({ x: iconX, y: iconY - 4.5, xScale: 6.2, yScale: 3.8, borderColor: TEAL, borderWidth: 1.2 });
      const name = driver.nome.toLocaleUpperCase("pt-BR");
      drawText(page, name, xDriver + 42, topY - height / 2 + 5, bold, 10, WHITE);
      const vehicle = [driver.veiculo, driver.placa].filter(Boolean).join("  |  ") || "VEÍCULO NÃO INFORMADO";
      drawText(page, vehicle.toLocaleUpperCase("pt-BR"), xDriver + 42, topY - height / 2 - 9, regular, 6.2, rgb(0.88, 0.94, 0.97));
      return;
    }
    drawCell(page, xDriver, topY, driverW, height, NAVY_2);
    page.drawRectangle({ x: xDriver, y: topY - height, width: 5, height, color: TEAL });
    const name = driver.nome.toLocaleUpperCase("pt-BR");
    drawCentered(page, name, xDriver + 9, topY - height / 2 + 9, cellWidth - 18, bold, 11, WHITE);
    const vehicle = [driver.veiculo, driver.placa].filter(Boolean).join("  |  ") || "VEÍCULO NÃO INFORMADO";
    drawCentered(page, vehicle.toLocaleUpperCase("pt-BR"), xDriver + 9, topY - height / 2 - 7, cellWidth - 18, regular, 7.2, rgb(0.78, 0.86, 0.91));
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

    if (temaExecutivo) {
      const visibleEntries = entries.slice(0, 2);
      let cursor = topY - 7;
      visibleEntries.forEach((entry) => {
        const rawName = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
        const normalized = rawName.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().trim();
        const unitName = normalized === "secretaria de saude" ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : rawName;
        const serviceName = services.get(entry.servico_id) ?? "";
        drawText(page, unitName.toLocaleUpperCase("pt-BR"), x + 6, cursor, bold, 5.8, WHITE);
        if (serviceName) drawText(page, serviceName.toLocaleUpperCase("pt-BR"), x + 6, cursor - 7, regular, 5.4, TEAL);
        cursor -= 14;
      });
      if (entries.length > visibleEntries.length) {
        drawText(page, "+ " + (entries.length - visibleEntries.length) + " OUTRA(S) EQUIPE(S)", x + 6, topY - height + 4, bold, 5.1, rgb(0.80, 0.87, 0.92));
      } else if (description && visibleEntries.length < 2) {
        drawParagraph(page, description.toLocaleUpperCase("pt-BR"), x + 6, topY - height + 6, width - 12, regular, 5.1, rgb(0.80, 0.87, 0.92), 5.6, 1);
      }
      return;
    }

    const maxVisible = 3;
    const visibleEntries = entries.slice(0, maxVisible);
    const extraCount = Math.max(0, entries.length - visibleEntries.length);
    const bottomReserve = extraCount ? 10 : description ? 10 : 4;
    const gap = 2;
    const available = Math.max(12, height - 8 - bottomReserve);
    const cardH = visibleEntries.length
      ? Math.min(21, (available - gap * Math.max(visibleEntries.length - 1, 0)) / visibleEntries.length)
      : 0;
    let cursor = topY - 4;

    visibleEntries.forEach((entry) => {
      const cardY = cursor - cardH;
      const unitNameRaw = units.get(entry.unidade_id) ?? "UNIDADE NÃO CADASTRADA";
      const normalized = unitNameRaw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const unitName = normalized === "secretaria de saude" ? "SECRETARIA DE SAÚDE • APOIO/CORINGA" : unitNameRaw;
      const serviceName = services.get(entry.servico_id) ?? "";
      page.drawRectangle({
        x: x + 3,
        y: cardY,
        width: width - 6,
        height: cardH,
        color: CARD,
        borderColor: GRID,
        borderWidth: 0.35,
      });
      if (serviceName && cardH >= 15) {
        drawText(page, unitName.toLocaleUpperCase("pt-BR"), x + 7, cursor - 7.5, bold, 6.6, TEXT);
        drawText(page, serviceName.toLocaleUpperCase("pt-BR"), x + 7, cursor - 15, regular, 5.9, TEAL);
      } else {
        drawText(page, unitName.toLocaleUpperCase("pt-BR"), x + 7, cardY + Math.max(3, (cardH - 6.2) / 2), bold, 6.4, TEXT);
      }
      cursor = cardY - gap;
    });

    if (extraCount) {
      drawText(page, "+ " + extraCount + " OUTRA(S) EQUIPE(S)", x + 7, topY - height + 5, bold, 5.8, MUTED);
    } else if (description) {
      drawParagraph(page, description.toLocaleUpperCase("pt-BR"), x + 6, topY - height + 7, width - 12, regular, 5.6, MUTED, 6.2, 2);
    }
  };

  // Os dois modelos usam a mesma programação, com matrizes visuais diferentes.
  for (let pageIndex = 0; pageIndex < totalSchedulePages; pageIndex++) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    const pageDrivers = drivers.slice(pageIndex * driversPerPage, (pageIndex + 1) * driversPerPage);
    drawPageHeader(page, "PROGRAMAÇÃO SEMANAL");

    const isLastPage = pageIndex === totalSchedulePages - 1;
    const footerReserve = isLastPage ? 92 : 30;
    const tableTop = temaExecutivo ? 770 : 754;

    if (temaExecutivo) {
      const rowH = Math.min(72, (tableTop - 31 - footerReserve - 35) / Math.max(pageDrivers.length * 2, 1));
      const driverH = rowH * 2;
      let y = tableTop;
      const headerH = 31;
      const headerLabels = [
        { x: xDriver, w: driverW, label: "MOTORISTA / VEÍCULO" },
        { x: xShift, w: shiftW, label: "TURNO" },
        ...DIAS.map((day, index) => ({ x: xDays + index * dayW, w: dayW, label: day.nome })),
      ];
      for (const item of headerLabels) {
        page.drawRectangle({ x: item.x, y: y - headerH, width: item.w, height: headerH, color: item.label === "TURNO" ? TEAL : NAVY_2, borderColor: WHITE, borderWidth: 0.65 });
        drawCentered(page, item.label, item.x, y - 19, item.w, bold, 7.4, WHITE);
      }
      y -= headerH;
      for (const driver of pageDrivers) {
        const onVacation = vacationOverlapsCompetence(driver.ferias_inicio, driver.ferias_fim, data.competencia);
        if (onVacation && driver.ferias_inicio && driver.ferias_fim) {
          drawDriverCell(page, driver, y, 44);
          drawCell(page, xShift, y, shiftW, 44, TEAL_LIGHT);
          drawCentered(page, "M / T", xShift, y - 24, shiftW, bold, 8, TEAL);
          drawCell(page, xDays, y, dayW * 5, 44, RED_LIGHT, rgb(0.91, 0.65, 0.63));
          const days = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
          const ferieText = "FÉRIAS  -  " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + "  -  " + days + " DIAS";
          drawCentered(page, ferieText, xDays + 6, y - 26, dayW * 5 - 12, bold, 11, RED);
          y -= 54;
          continue;
        }
        drawDriverCell(page, driver, y, driverH);
        for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
          const topY = y - shiftIndex * rowH;
          const shiftFill = turno === "M" ? TEAL_LIGHT : rgb(0.10, 0.16, 0.22);
          drawCell(page, xShift, topY, shiftW, rowH, shiftFill, GRID);
          drawCentered(page, turno === "M" ? "MANHÃ" : "TARDE", xShift, topY - rowH / 2 - 2.5, shiftW, bold, 7, turno === "M" ? NAVY : TEAL);
          DIAS.forEach((day, dayIndex) => {
            const cellX = xDays + dayIndex * dayW;
            const slot = driver.turnos?.[day.numero + "-" + turno];
            const support = isSupportUnit(slot);
            const fill = support ? rgb(0.30, 0.22, 0.10) : turno === "M" ? CARD : rgb(0.10, 0.16, 0.22);
            drawCell(page, cellX, topY, dayW, rowH, fill, support ? rgb(0.86, 0.68, 0.30) : GRID);
            drawSlotActivities(page, slot, cellX, topY, dayW, rowH);
          });
        }
        y -= driverH;
      }
      if (isLastPage) {
        const footerTop = y - 6;
        if ((data.observacoes_gerais ?? "").trim()) {
          page.drawRectangle({ x: MARGIN, y: footerTop - 25, width: CONTENT_W, height: 25, color: rgb(0.08, 0.18, 0.25), borderColor: GRID, borderWidth: 0.55 });
          page.drawRectangle({ x: MARGIN, y: footerTop - 25, width: 92, height: 25, color: TEAL });
          drawCentered(page, "OBSERVAÇÃO", MARGIN + 2, footerTop - 15, 88, bold, 7, NAVY);
          drawParagraph(page, data.observacoes_gerais, MARGIN + 104, footerTop - 9, CONTENT_W - 116, bold, 7.1, WHITE, 8.2, 2);
        }
        const visibleReminders = reminders.slice(0, 8);
        if (visibleReminders.length) {
          const reminderTop = footerTop - (data.observacoes_gerais?.trim() ? 30 : 0);
          const columns = Math.min(4, visibleReminders.length);
          const cardW = (CONTENT_W - 6 * (columns - 1)) / columns;
          visibleReminders.forEach((reminder, index) => {
            const x = MARGIN + index % columns * (cardW + 6);
            const top = reminderTop - Math.floor(index / columns) * 25;
            page.drawRectangle({ x, y: top - 22, width: cardW, height: 22, color: rgb(0.12, 0.18, 0.25), borderColor: GRID, borderWidth: 0.4 });
            drawText(page, reminder.titulo.toLocaleUpperCase("pt-BR"), x + 5, top - 8, bold, 5.7, TEAL);
            drawParagraph(page, reminder.texto, x + 5, top - 15, cardW - 10, regular, 5.2, WHITE, 5.8, 1);
          });
        }
      }
    } else {
      const driverWLight = 194;
      const xDriverLight = MARGIN;
      const xSlots = xDriverLight + driverWLight;
      const slotW = (CONTENT_W - driverWLight) / 10;
      const dayWLight = slotW * 2;
      const dayHeaderH = 24;
      const shiftHeaderH = 20;
      const gridTop = tableTop - dayHeaderH - shiftHeaderH;
      const rowH = Math.min(62, (gridTop - footerReserve - 22) / Math.max(pageDrivers.length, 1));
      let y = tableTop;
      page.drawRectangle({ x: xDriverLight, y: y - dayHeaderH - shiftHeaderH, width: driverWLight, height: dayHeaderH + shiftHeaderH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.6 });
      drawCentered(page, "MOTORISTA / VEÍCULO", xDriverLight + 4, y - 28, driverWLight - 8, bold, 8, WHITE);
      DIAS.forEach((day, dayIndex) => {
        const x = xSlots + dayIndex * dayWLight;
        page.drawRectangle({ x, y: y - dayHeaderH, width: dayWLight, height: dayHeaderH, color: NAVY_2, borderColor: WHITE, borderWidth: 0.6 });
        drawCentered(page, day.nome, x + 2, y - 16, dayWLight - 4, bold, 7.2, WHITE);
        for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
          const sx = x + shiftIndex * slotW;
          page.drawRectangle({ x: sx, y: y - dayHeaderH - shiftHeaderH, width: slotW, height: shiftHeaderH, color: TEAL_LIGHT, borderColor: WHITE, borderWidth: 0.5 });
          drawCentered(page, turno === "M" ? "MANHÃ" : "TARDE", sx, y - dayHeaderH - 14, slotW, bold, 6.5, NAVY);
        }
      });
      y -= dayHeaderH + shiftHeaderH;
      for (const driver of pageDrivers) {
        const onVacation = vacationOverlapsCompetence(driver.ferias_inicio, driver.ferias_fim, data.competencia);
        drawDriverCell(page, driver, y, onVacation ? Math.max(38, rowH) : rowH, driverWLight);
        if (onVacation && driver.ferias_inicio && driver.ferias_fim) {
          const spanW = slotW * 10;
          page.drawRectangle({ x: xSlots, y: y - rowH, width: spanW, height: rowH, color: RED_LIGHT, borderColor: rgb(0.83, 0.48, 0.48), borderWidth: 0.65 });
          const days = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
          drawCentered(page, "FÉRIAS  |  " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + "  |  " + days + " DIAS", xSlots, y - rowH / 2 - 3, spanW, bold, 9, RED);
          y -= rowH;
          continue;
        }
        DIAS.forEach((day, dayIndex) => {
          (["M", "T"] as const).forEach((turno, shiftIndex) => {
            const x = xSlots + (dayIndex * 2 + shiftIndex) * slotW;
            const slot = driver.turnos?.[day.numero + "-" + turno];
            const support = isSupportUnit(slot);
            const fill = support ? rgb(0.91, 0.96, 0.90) : (pageDrivers.indexOf(driver) % 2 === 0 ? WHITE : rgb(0.96, 0.98, 0.99));
            drawCell(page, x, y, slotW, rowH, fill, GRID);
            drawSlotActivities(page, slot, x, y, slotW, rowH);
          });
        });
        y -= rowH;
      }
      if (isLastPage) {
        const footerTop = y - 5;
        if ((data.observacoes_gerais ?? "").trim()) {
          page.drawRectangle({ x: MARGIN, y: footerTop - 27, width: CONTENT_W, height: 27, color: BLUE_LIGHT, borderColor: GRID, borderWidth: 0.5 });
          page.drawRectangle({ x: MARGIN, y: footerTop - 27, width: 115, height: 27, color: NAVY_2 });
          drawCentered(page, "OBSERVAÇÕES", MARGIN + 3, footerTop - 17, 109, bold, 7.2, WHITE);
          drawParagraph(page, data.observacoes_gerais, MARGIN + 125, footerTop - 10, CONTENT_W - 137, bold, 7, TEXT, 8, 2);
        }
      }
    }
    const pageLabel = "PÁGINA " + (pageIndex + 1) + " DE " + totalSchedulePages;
    drawText(page, pageLabel, PAGE_W - MARGIN - regular.widthOfTextAtSize(pageLabel, 7), 18, regular, 6.5, MUTED);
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
