/**
 * Quotes and receipts as A4 pages: downloaded as a PDF, or printed straight away.
 *
 * The page is rasterised (html2canvas-pro understands Tailwind v4's oklch colours) so Thai
 * text keeps its exact shaping; tall content is split across as many A4 pages as needed.
 * Printing uses the very same pages, so a print looks exactly like the PDF.
 */

/** A4 in mm, as jsPDF has it */
const A4_W = 210.0015555555555;
const A4_H = 297.0000833333333;

/** The element cut into A4 pages: each a JPEG and its height in mm (the last one can be shorter). */
async function renderPages(element: HTMLElement): Promise<{ url: string; heightMm: number }[]> {
  const { default: html2canvas } = await import('html2canvas-pro');

  await document.fonts.ready;
  await Promise.all(
    [...element.querySelectorAll('img')].map((img) =>
      img.complete ? null : new Promise((resolve) => img.addEventListener('load', resolve, { once: true })),
    ),
  );

  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });

  const pxPerMm = canvas.width / A4_W;
  const pagePx = Math.floor(A4_H * pxPerMm);
  const pages: { url: string; heightMm: number }[] = [];

  // ignore a few px of rounding overflow so an exactly-A4 sheet doesn't spill a blank page
  for (let y = 0; y < canvas.height - 8; y += pagePx) {
    const sliceH = Math.min(pagePx, canvas.height - y);
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = sliceH;
    slice.getContext('2d')!.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    pages.push({ url: slice.toDataURL('image/jpeg', 0.92), heightMm: sliceH / pxPerMm });
  }
  return pages;
}

/** Turns a rendered element into an A4 PDF download. */
export async function downloadPdf(element: HTMLElement, filename: string) {
  const [pages, { jsPDF }] = await Promise.all([renderPages(element), import('jspdf')]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = pdf.internal.pageSize.getWidth();
  pages.forEach((page, i) => {
    if (i > 0) pdf.addPage();
    pdf.addImage(page.url, 'JPEG', 0, 0, pageW, page.heightMm);
  });
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

/** the frame of the last print, kept until its print dialog is closed */
let lastFrame: HTMLIFrameElement | null = null;

/**
 * Prints a rendered element as the same A4 pages as its PDF, straight to the browser's print dialog: nothing is
 * downloaded. The pages go into a hidden frame of their own, so nothing of the app around them is printed.
 */
export async function printPages(element: HTMLElement, title: string) {
  const pages = await renderPages(element);
  lastFrame?.remove();
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  lastFrame = frame;

  const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title><style>
    @page { size: A4; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    /* a page a sheet; a hair under A4 so rounding never spills a blank sheet */
    .page { width: 210mm; height: 296mm; overflow: hidden; break-after: page; page-break-after: always; }
    .page:last-child { break-after: auto; page-break-after: auto; }
    .page img { display: block; width: 210mm; }
  </style></head><body>${pages.map((p) => `<div class="page"><img src="${p.url}" alt=""></div>`).join('')}</body></html>`);
  doc.close();
  await Promise.all(
    [...doc.images].map((img) => (img.complete ? null : new Promise((resolve) => ((img.onload = resolve), (img.onerror = resolve))))),
  );

  const win = frame.contentWindow!;
  win.addEventListener('afterprint', () => setTimeout(() => {
    frame.remove();
    if (lastFrame === frame) lastFrame = null;
  }), { once: true });
  win.focus();
  win.print();
}
