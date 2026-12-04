import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type EscalaMotoristaPdf = {
  id: string;
  nome: string;
  veiculo: string;
  placa: string;
  ferias_inicio: string | null;
  ferias_fim: string | null;
  turnos: Record<string, {
    unidades: string[];
    servicos: string[];
    descricao: string;
  }>;
};

export type EscalaCatalogoPdf = {
  id: string;
  nome: string;
  sigla?: string;
};

export type DadosEscalaMotoristasPdf = {
  competencia: string;
  motoristas: EscalaMotoristaPdf[];
  unidades: EscalaCatalogoPdf[];
  servicos: EscalaCatalogoPdf[];
  observacoes_gerais: string;
  lembretes_operacionais: Array<{ titulo: string; texto: string }>;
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

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (!line || font.widthOfTextAtSize(next, size) <= width) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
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
  const parts: string[] = [];
  const codes = slot.servicos.map((id) => services.get(id)).filter(Boolean);
  if (codes.length) parts.push(codes.join(" / "));
  const unitNames = slot.unidades.map((id) => units.get(id)).filter(Boolean);
  if (unitNames.length) parts.push(unitNames.join(" / "));
  if (slot.descricao.trim()) parts.push(slot.descricao.trim());
  return parts.join(" - ").toLocaleUpperCase("pt-BR");
}

export async function gerarPdfEscalaMotoristas(data: DadosEscalaMotoristasPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const units = new Map(data.unidades.map((unit) => [unit.id, unit.nome]));
  const services = new Map(data.servicos.map((service) => [service.id, service.sigla ?? service.nome]));
  const title = "ESCALA DE MOTORISTAS";
  const month = competenciaLabel(data.competencia);
  const drivers = data.motoristas;
  const vacationDrivers = drivers.filter((driver) => !!driver.ferias_inicio && !!driver.ferias_fim);
  const normalRows = drivers.length * 2 - vacationDrivers.length;
  const rowH = Math.min(25, 442 / Math.max(normalRows + vacationDrivers.length * 1.5, 1));
  const vacationH = Math.max(31, rowH * 1.45);
  const headerH = 29;
  const driverW = 142;
  const shiftW = 58;
  const dayW = (CONTENT_W - driverW - shiftW) / 5;
  const xDriver = MARGIN;
  const xShift = xDriver + driverW;
  const xDays = xShift + shiftW;

  // Faixa principal e cabeçalho da competência.
  page.drawRectangle({ x: MARGIN, y: 780, width: CONTENT_W, height: 45, color: NAVY });
  page.drawRectangle({ x: MARGIN, y: 780, width: 7, height: 45, color: TEAL });
  drawText(page, title, MARGIN + 22, 805, bold, 19, WHITE);
  drawText(page, "ATENÇÃO BÁSICA  |  " + month, MARGIN + 22, 789, regular, 8.5, rgb(0.83, 0.90, 0.94));
  drawText(page, "PROGRAMAÇÃO SEMANAL", PAGE_W - MARGIN - 190, 805, bold, 8, rgb(0.85, 0.92, 0.95));
  drawText(page, "SEGUNDA A SEXTA-FEIRA  -  MANHÃ E TARDE", PAGE_W - MARGIN - 190, 789, regular, 7.4, rgb(0.85, 0.92, 0.95));

  // Cabeçalho da grade semanal.
  let y = 770;
  const headerLabels = [
    { x: xDriver, w: driverW, label: "MOTORISTA / VEÍCULO" },
    { x: xShift, w: shiftW, label: "TURNO" },
    ...DIAS.map((day, index) => ({ x: xDays + index * dayW, w: dayW, label: day.nome })),
  ];
  for (const item of headerLabels) {
    page.drawRectangle({
      x: item.x,
      y: y - headerH,
      width: item.w,
      height: headerH,
      color: item.label === "TURNO" ? TEAL : NAVY_2,
      borderColor: WHITE,
      borderWidth: 0.65,
    });
    drawCentered(page, item.label, item.x, y - 18, item.w, bold, 7.4, WHITE);
  }
  y -= headerH;

  const drawDriverCell = (driver: EscalaMotoristaPdf, topY: number, height: number) => {
    drawCell(page, xDriver, topY, driverW, height, BLUE_LIGHT);
    const name = driver.nome.toLocaleUpperCase("pt-BR");
    drawCentered(page, name, xDriver + 4, topY - height / 2 + 7, driverW - 8, bold, 9.2, NAVY);
    const vehicle = [driver.veiculo, driver.placa].filter(Boolean).join("  |  ") || "VEÍCULO NÃO INFORMADO";
    drawCentered(page, vehicle.toLocaleUpperCase("pt-BR"), xDriver + 4, topY - height / 2 - 7, driverW - 8, regular, 6.5, MUTED);
  };

  for (const driver of drivers) {
    if (driver.ferias_inicio && driver.ferias_fim) {
      const height = vacationH;
      drawDriverCell(driver, y, height);
      drawCell(page, xShift, y, shiftW, height, TEAL_LIGHT);
      drawCentered(page, "M / T", xShift, y - height / 2 + 3, shiftW, bold, 8, TEAL);
      drawCentered(page, "TURNOS", xShift, y - height / 2 - 8, shiftW, regular, 5.4, MUTED);
      const days = daysInclusive(driver.ferias_inicio, driver.ferias_fim);
      drawCell(page, xDays, y, dayW * 5, height, RED_LIGHT, rgb(0.91, 0.65, 0.63));
      const ferieText = "FÉRIAS  -  " + dateBR(driver.ferias_inicio) + " A " + dateBR(driver.ferias_fim) + "  -  " + days + " DIAS";
      drawCentered(page, ferieText, xDays + 6, y - height / 2 - 3, dayW * 5 - 12, bold, 11, RED);
      y -= height;
      continue;
    }

    drawDriverCell(driver, y, rowH * 2);
    for (const [shiftIndex, turno] of (["M", "T"] as const).entries()) {
      const topY = y - shiftIndex * rowH;
      drawCell(page, xShift, topY, shiftW, rowH, turno === "M" ? TEAL_LIGHT : rgb(0.87, 0.91, 0.94));
      drawCentered(page, turno, xShift, topY - rowH / 2 - 2.5, shiftW, bold, 7.2, TEAL);

      DIAS.forEach((day, dayIndex) => {
        const cellX = xDays + dayIndex * dayW;
        const slot = driver.turnos[day.numero + "-" + turno];
        const fill = shiftIndex % 2 === 0 ? WHITE : rgb(0.985, 0.99, 0.995);
        drawCell(page, cellX, topY, dayW, rowH, fill);
        const text = slotText(slot, units, services);
        drawParagraph(page, text, cellX + 5, topY - 9, dayW - 10, regular, 6.4, TEXT, 7.4, 3);
      });
    }
    y -= rowH * 2;
  }

  // Observações gerais e horários especiais.
  const obsTop = y - 27;
  const obsH = 44;
  page.drawRectangle({ x: MARGIN, y: obsTop - obsH, width: CONTENT_W, height: obsH, color: BLUE_LIGHT, borderColor: GRID, borderWidth: 0.6 });
  page.drawRectangle({ x: MARGIN, y: obsTop - obsH, width: 106, height: obsH, color: TEAL });
  drawCentered(page, "OBSERVAÇÃO", MARGIN, obsTop - 17, 106, bold, 8.2, WHITE);
  drawCentered(page, "ROTINA / HORÁRIOS", MARGIN, obsTop - 30, 106, regular, 5.8, rgb(0.91, 0.97, 0.97));
  drawParagraph(page, data.observacoes_gerais, MARGIN + 126, obsTop - 16, CONTENT_W - 142, bold, 8.2, NAVY, 10, 3);

  // Legenda das siglas de turno e dos serviços cadastrados.
  const legendTop = obsTop - obsH - 9;
  const legendH = 56;
  page.drawRectangle({ x: MARGIN, y: legendTop - legendH, width: CONTENT_W, height: legendH, color: WHITE, borderColor: GRID, borderWidth: 0.6 });
  drawText(page, "LEGENDA", MARGIN + 12, legendTop - 13, bold, 7.5, NAVY);
  const legendItems = [
    { sigla: "M", label: "Manhã" },
    { sigla: "T", label: "Tarde" },
    ...data.servicos.map((service) => ({ sigla: service.sigla, label: service.nome })),
  ];
  const legendColumns = 5;
  const legendColW = (CONTENT_W - 24) / legendColumns;
  legendItems.forEach((item, index) => {
    const row = Math.floor(index / legendColumns);
    const col = index % legendColumns;
    const itemX = MARGIN + 12 + col * legendColW;
    const itemY = legendTop - 29 - row * 16;
    const badgeW = Math.max(28, bold.widthOfTextAtSize(item.sigla, 6.2) + 12);
    page.drawRectangle({ x: itemX, y: itemY - 7, width: badgeW, height: 12, color: TEAL_LIGHT });
    drawCentered(page, item.sigla, itemX, itemY - 4.5, badgeW, bold, 6.2, TEAL);
    drawText(page, item.label, itemX + badgeW + 6, itemY - 4.5, regular, 6.4, MUTED);
  });

  // Lembretes operacionais em cartões horizontais editáveis por competência.
  const remindersTop = legendTop - legendH - 9;
  const remindersH = 72;
  page.drawRectangle({ x: MARGIN, y: remindersTop - remindersH, width: CONTENT_W, height: remindersH, color: BLUE_LIGHT, borderColor: GRID, borderWidth: 0.6 });
  drawText(page, "LEMBRETES OPERACIONAIS", MARGIN + 12, remindersTop - 14, bold, 7.5, NAVY);
  const reminders = data.lembretes_operacionais.filter((item) => item.titulo.trim() || item.texto.trim());
  const reminderGap = 10;
  const reminderW = (CONTENT_W - 24 - reminderGap * Math.max(reminders.length - 1, 0)) / Math.max(reminders.length, 1);
  reminders.forEach((reminder, index) => {
    const rx = MARGIN + 12 + index * (reminderW + reminderGap);
    const ry = remindersTop - 24;
    page.drawRectangle({
      x: rx,
      y: remindersTop - remindersH + 8,
      width: reminderW,
      height: 39,
      color: WHITE,
      borderColor: GRID,
      borderWidth: 0.45,
    });
    drawText(page, reminder.titulo.toLocaleUpperCase("pt-BR"), rx + 7, ry, bold, 6.4, TEAL);
    drawParagraph(page, reminder.texto, rx + 7, ry - 10, reminderW - 14, regular, 6.3, TEXT, 7.2, 3);
  });

  drawText(page, "ESCALA SEMANAL  -  " + month, PAGE_W - MARGIN - 170, 21, regular, 6.5, MUTED);
  pdf.setTitle("Escala de Motoristas - Atenção Básica - " + month);
  pdf.setAuthor("Secretaria Municipal de Saúde");
  pdf.setSubject("Programação semanal de motoristas");
  return pdf.save();
}
