import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsvReport(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | undefined>>,
): void {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadPdfReport(params: {
  filename: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFillColor(7, 13, 26);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');
  doc.setTextColor(241, 245, 249);
  doc.setFontSize(16);
  doc.text(params.title, 32, 32);
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(params.subtitle, 32, 50);

  autoTable(doc, {
    startY: 84,
    head: [params.headers],
    body: params.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: {
      fontSize: 9,
      cellPadding: 6,
    },
    headStyles: {
      fillColor: [13, 22, 40],
      textColor: [56, 189, 248],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(params.filename);
}
