import readExcelFile from 'read-excel-file/browser';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (value.text != null) return String(value.text);
    if (value.richText) return value.richText.map(part => part.text).join('');
    if (value.result != null) return String(value.result);
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return '';
  }
  return String(value);
}

export async function readSpreadsheet(file) {
  const parsed = await readExcelFile(file);
  const sheets = parsed.map(sheet => ({
    name: sheet.sheet,
    rows: sheet.data.map((row, i) => ({ cells: row.map(value => cellText(value).trim()), number: i + 1 })).filter(row => row.cells.some(Boolean))
  })).filter(sheet => sheet.rows.length);
  if (!sheets.length) throw new Error('No readable rows were found in this workbook.');
  return sheets;
}

export async function readPdf(file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true }).promise;
  const pages = [];
  try {
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const lines = [];
      let line = '';
      let previousY;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5];
        if (previousY !== undefined && Math.abs(y - previousY) > 3 && line.trim()) {
          lines.push(line.trim());
          line = '';
        }
        line += `${item.str} `;
        previousY = y;
        if (item.hasEOL && line.trim()) {
          lines.push(line.trim());
          line = '';
          previousY = undefined;
        }
      }
      if (line.trim()) lines.push(line.trim());
      pages.push({ number, lines });
    }
  } finally {
    await pdf.destroy();
  }
  if (!pages.some(page => page.lines.length)) throw new Error('No selectable text was found. Scanned PDFs need OCR before import.');
  return pages;
}
