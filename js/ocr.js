// Tesseract.js wrapper. The engine and the Polish/English models load once from jsDelivr
// and are cached by the browser; the photo itself never leaves the device.

const SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let scriptP = null, workerP = null, listener = () => {}, used = false;

function loadScript() {
  if (window.Tesseract) return Promise.resolve();
  if (!scriptP) scriptP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = SRC; s.async = true; s.crossOrigin = 'anonymous';
    s.onload = res; s.onerror = () => { scriptP = null; rej(new Error('Could not load text recognition. Check your internet connection.')); };
    document.head.appendChild(s);
  });
  return scriptP;
}

export function warmUp() {
  if (!workerP) {
    workerP = loadScript().then(() => window.Tesseract.createWorker(['pol', 'eng'], 1, {
      logger: (m) => listener(m),
    })).then(async (w) => {
      await w.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '150' });
      return w;
    }).catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

export async function recognise(canvas, onProgress = () => {}) {
  listener = (m) => {
    if (m.status === 'recognizing text') onProgress('read', m.progress);
    else if (/load|initializ/i.test(m.status)) onProgress('load', m.progress || 0);
  };
  const worker = await warmUp();
  // Tesseract adapts to what it read before; start every photo from the same state
  if (used) {
    await worker.reinitialize(['pol', 'eng'], 1);
    await worker.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '150' });
  }
  used = true;
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  listener = () => {};
  const lines = [];
  let para = 0;
  for (const b of data.blocks || []) {
    for (const p of b.paragraphs || []) {
      para++;
      for (const l of p.lines || []) {
        lines.push({
          para,
          words: (l.words || []).map((w) => ({ text: w.text, confidence: w.confidence, bbox: w.bbox })),
        });
      }
    }
  }
  return { lines, text: data.text || '' };
}

/* Second pass: one cropped region read as a single line of text. */
export async function recogniseRegion(source, r) {
  const worker = await warmUp();
  const h = r.y1 - r.y0 + 1, pad = Math.round(h * 0.35) + 4;
  const x0 = Math.max(0, r.x0 - pad), y0 = Math.max(0, r.y0 - pad);
  const x1 = Math.min(source.width, r.x1 + pad), y1 = Math.min(source.height, r.y1 + pad);
  const scale = h < 40 ? 2 : 1;
  const c = document.createElement('canvas');
  c.width = (x1 - x0) * scale; c.height = (y1 - y0) * scale;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(source, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  await worker.setParameters({ tessedit_pageseg_mode: '7' });
  try {
    const { data } = await worker.recognize(c);
    return { text: (data.text || '').replace(/\s+/g, ' ').trim(), conf: data.confidence || 0 };
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: '3' });
  }
}
