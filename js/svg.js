// Scene → SVG markup.
import { hex } from './vision.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = (v) => Math.round(v * 10) / 10;
const col = (c) => (Array.isArray(c) ? hex(c) : c || '#141414');

export const FONTS = {
  sans: "'Funnel Sans', 'Helvetica Neue', Arial, sans-serif",
  serif: "'Times New Roman', Times, 'Liberation Serif', serif",
};

export function buildSVG(scene, opts = {}) {
  const { width: W, height: H } = scene;
  const hidden = opts.hidden || new Set();
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${esc(FONTS[opts.font] || FONTS.sans)}">`);
  out.push('<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>');
  out.push(`<rect id="background" width="${W}" height="${H}" fill="${col(scene.background)}"/>`);
  if (opts.photo) out.push(`<image id="photo" href="${opts.photo}" width="${W}" height="${H}" opacity="${opts.photoOpacity ?? 0.5}" preserveAspectRatio="none"/>`);

  const shapes = scene.shapes.filter((s) => !hidden.has(s.id));
  // big fills first, then outlines and strokes
  const area = (s) => (s.w || 2 * (s.rx || 1)) * (s.h || 2 * (s.ry || 1));
  const fills = shapes.filter((s) => s.filled || s.solid).sort((a, b) => area(b) - area(a));
  const strokes = shapes.filter((s) => !(s.filled || s.solid));

  out.push('<g id="shapes">');
  for (const s of [...fills, ...strokes]) out.push(shapeSVG(s));
  out.push('</g>');

  out.push('<g id="charts">');
  for (const c of scene.charts) if (!hidden.has(c.id)) out.push(chartSVG(c));
  out.push('</g>');

  out.push('<g id="text">');
  for (const t of scene.texts) {
    if (hidden.has(t.id) || !t.text.trim()) continue;
    out.push(`<text id="${t.id}" x="${r1(t.x)}" y="${r1(t.baseline)}" font-size="${r1(t.fontSize)}"${t.bold ? ' font-weight="600"' : ''} fill="${col(t.color)}" textLength="${r1(t.w)}" lengthAdjust="spacingAndGlyphs">${esc(t.text)}</text>`);
  }
  out.push('</g></svg>');
  return out.join('\n');
}

function shapeSVG(s) {
  const id = `id="${s.id}"`;
  const sw = r1(Math.max(1, s.sw || 2));
  switch (s.type) {
    case 'rect':
      return s.filled
        ? `<rect ${id} x="${r1(s.x)}" y="${r1(s.y)}" width="${r1(s.w)}" height="${r1(s.h)}" fill="${col(s.fill)}"${s.stroke ? ` stroke="${col(s.stroke)}" stroke-width="${r1(Math.max(1, Math.min(4, s.sw || 2)))}"` : ''}/>`
        : `<rect ${id} x="${r1(s.x)}" y="${r1(s.y)}" width="${r1(s.w)}" height="${r1(s.h)}" rx="${r1(Math.min(s.w, s.h) * 0.04)}" fill="none" stroke="${col(s.stroke)}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    case 'ellipse':
      return s.filled
        ? `<ellipse ${id} cx="${r1(s.cx)}" cy="${r1(s.cy)}" rx="${r1(s.rx)}" ry="${r1(s.ry)}" fill="${col(s.fill)}"/>`
        : `<ellipse ${id} cx="${r1(s.cx)}" cy="${r1(s.cy)}" rx="${r1(s.rx)}" ry="${r1(s.ry)}" fill="none" stroke="${col(s.stroke)}" stroke-width="${sw}"/>`;
    case 'line':
      return `<line ${id} x1="${r1(s.x1)}" y1="${r1(s.y1)}" x2="${r1(s.x2)}" y2="${r1(s.y2)}" stroke="${col(s.stroke)}" stroke-width="${sw}" stroke-linecap="round"${s.arrowStart ? ' marker-start="url(#ah)"' : ''}${s.arrowEnd ? ' marker-end="url(#ah)"' : ''}/>`;
    case 'path':
      return `<path ${id} d="${s.d}" fill="${col(s.fill)}" fill-rule="evenodd"/>`;
  }
  return '';
}

function axesSVG(a) {
  if (!a) return '';
  const sw = r1(Math.max(1.5, a.sw || 2));
  const c = col(a.stroke);
  return `<path d="M${r1(a.x0)} ${r1(a.y0)}V${r1(a.y1)}H${r1(a.x1)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${a.arrowX || a.arrowY ? ' marker-end="url(#ah)" marker-start="url(#ah)"' : ''}/>`;
}

function arc(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return { x0, y0, x1, y1, large: a1 - a0 > Math.PI ? 1 : 0 };
}

export function chartSVG(c) {
  const g = [`<g id="${c.id}" data-chart="${c.kind}">`];
  if (c.kind === 'bar' || c.kind === 'hbar') {
    g.push(axesSVG(c.axes));
    const fromVals = c.editedValues;
    const max = fromVals ? Math.max(...c.series[0].values, 1e-9) : 0;
    c.bars.forEach((b, i) => {
      let x = b.x, y = b.top, w = b.w, h;
      if (c.kind === 'bar') {
        const base = c.axes ? c.axes.y1 : c.base;
        h = base - b.top;
        if (fromVals) { const full = Math.max(...c.bars.map((bb) => base - bb.top)); h = (c.series[0].values[i] / max) * full; y = base - h; }
      } else {
        y = b.y; h = b.h;
        if (fromVals) { const full = Math.max(...c.bars.map((bb) => bb.w)); w = (c.series[0].values[i] / max) * full; }
      }
      g.push(b.filled
        ? `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(Math.max(0, h))}" fill="${col(b.color)}"/>`
        : `<rect x="${r1(x + b.sw / 2)}" y="${r1(y + b.sw / 2)}" width="${r1(w - b.sw)}" height="${r1(Math.max(0, h - b.sw / 2))}" fill="none" stroke="${col(b.color)}" stroke-width="${r1(b.sw || 2)}"/>`);
    });
  } else if (c.kind === 'line') {
    g.push(axesSVG(c.axes));
    for (const s of c.lineSeries) {
      const pts = s.pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
      g.push(`<polyline points="${pts}" fill="none" stroke="${col(s.color)}" stroke-width="${r1(Math.max(2, s.sw))}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
  } else if (c.kind === 'scatter') {
    g.push(axesSVG(c.axes));
    for (const p of c.points) g.push(`<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="${r1(p.r)}" fill="${col(p.color)}"/>`);
  } else if (c.kind === 'pie' || c.kind === 'donut') {
    const vals = c.series[0].values, tot = vals.reduce((s, v) => s + v, 0) || 1;
    let a = (c.slices[0].start / 360) * Math.PI * 2 - Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a + (v / tot) * Math.PI * 2;
      const o = arc(c.cx, c.cy, c.r, a, a1);
      let d;
      if (c.inner) {
        const n = arc(c.cx, c.cy, c.inner, a, a1);
        d = `M${r1(o.x0)} ${r1(o.y0)}A${r1(c.r)} ${r1(c.r)} 0 ${o.large} 1 ${r1(o.x1)} ${r1(o.y1)}L${r1(n.x1)} ${r1(n.y1)}A${r1(c.inner)} ${r1(c.inner)} 0 ${n.large} 0 ${r1(n.x0)} ${r1(n.y0)}Z`;
      } else {
        d = `M${r1(c.cx)} ${r1(c.cy)}L${r1(o.x0)} ${r1(o.y0)}A${r1(c.r)} ${r1(c.r)} 0 ${o.large} 1 ${r1(o.x1)} ${r1(o.y1)}Z`;
      }
      g.push(`<path d="${d}" fill="${col(c.slices[i].color)}" stroke="#ffffff" stroke-width="${r1(Math.max(1.5, c.r * 0.015))}" stroke-linejoin="round"/>`);
      a = a1;
    });
  }
  g.push('</g>');
  return g.join('');
}

/* Data as CSV / TSV for a chart */
export function chartTable(c) {
  if (c.table) {
    const rows = [];
    for (const s of c.table) {
      rows.push([s.name, c.xLabel || 'x', c.yLabel || 'y']);
      for (const r of s.rows) rows.push(['', ...r]);
    }
    return rows;
  }
  const rows = [['Category', c.series[0].name]];
  c.labels.forEach((l, i) => rows.push([l, c.series[0].values[i]]));
  return rows;
}

export const toCSV = (rows) => rows.map((r) => r.map((v) => (/[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(';')).join('\n');
export const toTSV = (rows) => rows.map((r) => r.join('\t')).join('\n');
