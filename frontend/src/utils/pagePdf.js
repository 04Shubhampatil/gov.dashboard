/**
 * Saves printed-page HTML as a one-page A4 landscape PDF, without the browser's print window.
 *
 * The browser itself draws the page (an SVG with the HTML inside), so Devanagari joins and vertical text come out
 * exactly as on screen; the drawing then goes into the PDF as a lossless 300 dpi greyscale picture.
 */
const MM = 96 / 25.4; // CSS px per mm
const PAGE = { w: 297 * MM, h: 210 * MM, top: 11 * MM, side: 7 * MM, bottom: 8 * MM };
const DOTS = 300 / 96;
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;700&display=swap';

const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
const grab = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
};

let fontCss;
/** The site's Marathi font with its files inside the CSS: a picture may not load anything from outside. */
function loadFontCss() {
  fontCss ||= (async () => {
    const css = await (await grab(FONT_CSS)).text();
    const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]))];
    const files = await Promise.all(urls.map(async (u) => [u, await dataUrl(await (await grab(u)).blob())]));
    return files.reduce((s, [u, d]) => s.replaceAll(u, d), css);
  })().catch(() => {
    fontCss = null; // offline: use the computer's own Marathi font now, try again next time
    return '';
  });
  return fontCss;
}

/** Lays the page out in a hidden frame; content taller than one page is shrunk to fit it. */
async function layout(css, bodyHtml, corner) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-9999px;top:0;width:${Math.ceil(PAGE.w)}px;height:${Math.ceil(PAGE.h)}px;border:0;visibility:hidden`;
  document.body.appendChild(frame);
  try {
    const d = frame.contentDocument;
    d.open();
    d.write(`<!doctype html><html lang="mr"><head><meta charset="utf-8"><style>${css}
      .pg{position:relative;width:${PAGE.w}px;height:${PAGE.h}px;background:#fff;overflow:hidden}
      .pg-in{position:absolute;left:${PAGE.side}px;top:${PAGE.top}px;width:${PAGE.w - 2 * PAGE.side}px;transform-origin:top center}
      .pg-no{position:absolute;right:${PAGE.side}px;top:${4 * MM}px;font-size:11px;color:#000}</style></head>
      <body><div class="pg"><div class="pg-no">${corner}</div><div class="pg-in">${bodyHtml}</div></div></body></html>`);
    d.close();
    await Promise.all(['400', '700'].map((w) => d.fonts.load(`${w} 12px "Noto Sans Devanagari"`, 'अ1').catch(() => null)));
    await d.fonts.ready;
    const inner = d.querySelector('.pg-in');
    const room = PAGE.h - PAGE.top - PAGE.bottom;
    if (inner.scrollHeight > room) inner.style.transform = `scale(${room / inner.scrollHeight})`;
    return new XMLSerializer().serializeToString(d.documentElement);
  } finally {
    frame.remove();
  }
}

/** The page as greyscale dots, one byte each. */
async function draw(xhtml) {
  const w = Math.round(PAGE.w * DOTS);
  const h = Math.round(PAGE.h * DOTS);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${PAGE.w} ${PAGE.h}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`,
  )}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const grey = new Uint8Array(w * h);
  for (let i = 0; i < grey.length; i += 1) grey[i] = rgba[i * 4 + 1];
  return { w, h, grey };
}

const deflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const pdfText = (s) => `<FEFF${[...Array(s.length).keys()].map((i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;

/** A PDF file with the one picture filling an A4 landscape page. */
async function toPdf({ w, h, grey }, title) {
  const pic = await deflate(grey);
  const [pw, ph] = [841.89, 595.28];
  const paint = `q ${pw} 0 0 ${ph} 0 0 cm /Im Do Q`;
  const objects = [
    ['<</Type/Catalog/Pages 2 0 R>>'],
    ['<</Type/Pages/Kids[3 0 R]/Count 1>>'],
    [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</Im 4 0 R>>>>/Contents 5 0 R>>`],
    [`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length ${pic.length}>>\nstream\n`, pic, '\nendstream'],
    [`<</Length ${paint.length}>>\nstream\n${paint}\nendstream`],
    [`<</Title ${pdfText(title)}>>`],
  ];
  const parts = ['%PDF-1.4\n'];
  let size = parts[0].length;
  const add = (x) => { parts.push(x); size += x.length; };
  const at = objects.map((o, i) => {
    const start = size;
    [`${i + 1} 0 obj\n`, ...o, '\nendobj\n'].forEach(add);
    return start;
  });
  const xref = size;
  add(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<</Size ${at.length + 1}/Root 1 0 R/Info 6 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Downloads `bodyHtml` as "<title>.pdf". `css` = the page's styles, `corner` = text at the top right. */
export async function downloadPagePdf(title, { css, bodyHtml, corner = '' }) {
  const fonts = await loadFontCss();
  const blob = await toPdf(await draw(await layout(fonts + css, bodyHtml, corner)), title);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]+/g, '-').trim()}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
