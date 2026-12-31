import type { jsPDF } from 'jspdf';

export interface PdfCourse {
  code: string;
  title: string;
  credits: string;
  /** What it counts for, such as 'Computer Science, Mathematics minor'. */
  counts: string;
}

/** Everything the printed plan says, already worked out. */
export interface PlanPage {
  programs: string[];
  made: string;
  credits: string;
  completed: { credits: string; courses: PdfCourse[] };
  semesters: { name: string; credits: string; courses: PdfCourse[] }[];
  /** Requirements nothing in the plan fills yet. */
  open: string[];
  warnings: string[];
}

const WIDTH = 612, HEIGHT = 792, EDGE = 48, BOTTOM = HEIGHT - 56;
const INK = '#18181b', SOFT = '#5b5b64', MAROON = '#881c1c', LINE = '#d9d9de';
const AT = { code: EDGE, title: EDGE + 92, counts: EDGE + 312, credits: WIDTH - EDGE };

/** Lay the plan out on letter paper, semester by semester, to read, print or give to an advisor. */
export function drawPlan(doc: jsPDF, page: PlanPage): jsPDF {
  let y = EDGE;
  const font = (size: number, style: 'normal' | 'bold' = 'normal', color = INK, family = 'helvetica') =>
    doc.setFont(family, style).setFontSize(size).setTextColor(color);
  const room = (height: number) => {
    if (y + height <= BOTTOM) return;
    doc.addPage();
    y = EDGE;
  };
  const paragraph = (text: string, size = 9.5, color = SOFT) => {
    font(size, 'normal', color);
    for (const line of doc.splitTextToSize(text, WIDTH - 2 * EDGE) as string[]) {
      room(size * 1.4);
      doc.text(line, EDGE, y + size);
      y += size * 1.4;
    }
  };
  const measure = (c: PdfCourse) => {
    font(9.5);
    const title = doc.splitTextToSize(c.title, AT.counts - AT.title - 12) as string[];
    font(8.5);
    const counts = doc.splitTextToSize(c.counts, AT.credits - AT.counts - 34) as string[];
    return { title, counts, height: Math.max(title.length * 12, counts.length * 11) + 6 };
  };
  const block = (name: string, credits: string, courses: PdfCourse[]) => {
    const rows = courses.map((c) => ({ c, ...measure(c) }));
    const total = 26 + rows.reduce((n, r) => n + r.height, 0);
    // Keep a semester on one page when it fits on one.
    room(Math.min(total, BOTTOM - EDGE));
    font(11.5, 'bold').text(name, EDGE, y + 12);
    font(9.5, 'normal', SOFT).text(credits, AT.credits, y + 12, { align: 'right' });
    doc.setDrawColor(LINE).setLineWidth(0.75).line(EDGE, y + 18, WIDTH - EDGE, y + 18);
    y += 23;
    for (const { c, title, counts, height } of rows) {
      room(height);
      font(9, 'bold', INK, 'courier').text(c.code, AT.code, y + 9);
      font(9.5).text(title, AT.title, y + 9, { lineHeightFactor: 12 / 9.5 });
      font(8.5, 'normal', SOFT).text(counts, AT.counts, y + 9, { lineHeightFactor: 11 / 8.5 });
      font(9, 'normal', INK, 'courier').text(c.credits, AT.credits, y + 9, { align: 'right' });
      y += height;
    }
    y += 13;
  };
  const list = (title: string, items: string[]) => {
    if (!items.length) return;
    room(44);
    font(11.5, 'bold').text(title, EDGE, y + 12);
    y += 20;
    for (const item of items) paragraph(`\u2022 ${item}`);
    y += 12;
  };

  font(20, 'bold', MAROON).text('My UMass course plan', EDGE, y + 16);
  y += 28;
  if (page.programs.length) paragraph(page.programs.join(', '), 11, INK);
  paragraph(`${page.credits} credits in total. Made on ${page.made}.`);
  y += 14;

  if (page.completed.courses.length) block('Completed', page.completed.credits, page.completed.courses);
  for (const s of page.semesters) if (s.courses.length) block(s.name, s.credits, s.courses);
  list('Still to choose', page.open);
  list('Check before you register', page.warnings);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    font(8, 'normal', SOFT).text('A draft to discuss with your advisor, not a degree audit. Check SPIRE before registering.', EDGE, HEIGHT - 30);
    doc.text(`${i} of ${pages}`, WIDTH - EDGE, HEIGHT - 30, { align: 'right' });
  }
  return doc;
}

/** Make the PDF on the student's device. The PDF writer is only downloaded when it's needed. */
export async function savePlanPdf(name: string, page: PlanPage) {
  const { jsPDF } = await import('jspdf');
  drawPlan(new jsPDF({ unit: 'pt', format: 'letter' }), page).setProperties({ title: 'My UMass course plan' }).save(name);
}
