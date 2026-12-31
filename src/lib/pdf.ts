interface Piece {
  str: string;
  width: number;
  height: number;
  transform: number[];
}

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

/** The text of a PDF with one line per printed row. */
export async function pdfText(pdfjs: Pdfjs, bytes: Uint8Array): Promise<string> {
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    const lines: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const pieces = items.filter((i) => 'str' in i && i.str.trim()) as Piece[];
      pieces.sort((a, b) => b.transform[5] - a.transform[5]);
      const rows: Piece[][] = [];
      for (const piece of pieces) {
        const row = rows.at(-1);
        if (row && Math.abs(row[0].transform[5] - piece.transform[5]) < Math.max(2, piece.height * 0.4)) row.push(piece);
        else rows.push([piece]);
      }
      for (const row of rows) {
        row.sort((a, b) => a.transform[4] - b.transform[4]);
        lines.push(row.reduce((text, p, i) => {
          const last = row[i - 1];
          // Some PDFs split a word into pieces that touch each other.
          const touching = last && p.transform[4] - (last.transform[4] + last.width) < p.height * 0.15;
          return text + (i && !touching ? ' ' : '') + p.str;
        }, ''));
      }
    }
    return lines.join('\n');
  } finally {
    await task.destroy();
  }
}

/** Read a chosen file on this device. The PDF reader is only downloaded when it's needed. */
export async function fileText(file: File): Promise<string> {
  if (!/pdf/i.test(file.type) && !/\.pdf$/i.test(file.name)) return file.text();
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfText(pdfjs, new Uint8Array(await file.arrayBuffer()));
}
