// Odrys — image analysis: board detection, perspective warp, background flattening,
// ink extraction, shape classification and chart reconstruction. Pure JS, no deps.

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const yieldUI = () => new Promise((r) => setTimeout(r, 0));

export function hex(c) {
  return '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}
const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function otsu(hist) {
  let total = 0, sum = 0;
  for (let i = 0; i < hist.length; i++) { total += hist[i]; sum += i * hist[i]; }
  let sumB = 0, wB = 0, best = 0, t = 0;
  for (let i = 0; i < hist.length; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; t = i; }
  }
  return t;
}

/* ------------------------------------------------------------------ */
/* Board detection                                                     */
/* ------------------------------------------------------------------ */

export function detectQuad(source) {
  const W0 = source.width, H0 = source.height;
  const s = 220 / Math.max(W0, H0);
  const w = Math.max(16, Math.round(W0 * s)), h = Math.max(16, Math.round(H0 * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.filter = 'blur(1.5px)';
  ctx.drawImage(source, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const full = [[0, 0], [W0, 0], [W0, H0], [0, H0]];

  // median colour of the central area
  const rs = [], gs = [], bs = [];
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y++)
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) {
      const i = (y * w + x) * 4; rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]);
    }
  const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const cc = [med(rs), med(gs), med(bs)];

  const dist = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < w * h; i++) {
    const v = Math.min(255, cdist([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], cc));
    dist[i] = v; hist[v | 0]++;
  }
  const otsuT = otsu(hist);
  const tries = [...new Set([12, 16, 20, 25, 30, 36, 44, 54, 66, 80, clamp(otsuT, 20, 95)])].sort((p, q) => p - q);
  const results = [];
  for (const T of tries) {
    const r = regionQuad(dist, w, h, T);
    if (!r) continue;
    const area = polyArea(r.quad) / (w * h);
    if (area < 0.06 || area > 0.97) continue;
    results.push({ ...r, area, T });
  }
  if (!results.length) return full;
  // the innermost clean quadrilateral: the slide rather than the screen around it
  const good = results.filter((r) => r.quadness > 0.92);
  const pick = good.length ? good.sort((p, q) => p.area - q.area)[0] : results.sort((p, q) => q.quadness - p.quadness)[0];
  // the coarse mask sits a little inside the real edge: grow 1% from the centre
  const cx = pick.quad.reduce((a, p) => a + p[0], 0) / 4, cy = pick.quad.reduce((a, p) => a + p[1], 0) / 4;
  const coarse = pick.quad.map(([x, y]) => [clamp((cx + (x - cx) * 1.012) / s, 0, W0), clamp((cy + (y - cy) * 1.012) / s, 0, H0)]);
  return refineEdges(source, coarse, cc);
}

// Search along normals to the coarse outline. Fit each side independently,
// so a lectern covering a corner doesn't move the intersection of two sides.
function refineEdges(source, quad, paper) {
  const { width: w, height: h } = source;
  const pixels = source.getContext('2d').getImageData(0, 0, w, h).data;
  const radius = Math.ceil(Math.max(w, h) * 0.036);
  const median = a => a.sort((a, b) => a - b)[a.length >> 1];
  const lines = quad.map(([x, y], side) => {
    const [ex, ey] = quad[(side + 1) % 4];
    const len = Math.hypot(ex - x, ey - y);
    const u = (ex - x) / len, v = (ey - y) / len;
    const points = [];
    for (let k = 5; k <= 95; k++) {
      const t = len * k / 100;
      const sample = d => {
        const X = Math.floor(x + u * t - v * d), Y = Math.floor(y + v * t + u * d);
        if (X < 0 || Y < 0 || X >= w || Y >= h) return NaN;
        const i = (Y * w + X) * 4;
        return Math.hypot(pixels[i] - paper[0], pixels[i+1] - paper[1], pixels[i+2] - paper[2]);
      };
      let best = 10, offset;
      for (let d = -radius; d <= radius; d++) {
        const inner = sample(d + 4);
        if (inner > 48 || sample(d - 10) < 42) continue;
        const score = sample(d - 2) - sample(d + 2) - 0.45 * inner;
        if (score > best) { best = score; offset = d; }
      }
      if (offset != null) points.push([t, offset]);
    }
    if (points.length < 36) return null;
    // Look for consensus even when letters near the margin create stronger peaks.
    let support = [];
    for (const [t,d] of points) for (const [s,e] of points) {
      if (s - t < len * 0.2) continue;
      const slope = (e-d)/(s-t);
      if (Math.abs(slope) > 0.14) continue;
      const group = points.filter(([x,y]) => Math.abs(y-d-slope*(x-t)) < 3.5);
      if (group.length > support.length) support = group;
    }
    if (support.length < 36) return null;
    const slopes = [];
    for (const [t,d] of support) for (const [s,e] of support)
      if (s - t > len * 0.2) slopes.push((e-d)/(s-t));
    const m = median(slopes), b = median(support.map(([t,d]) => d-m*t));
    const a = -v - m*u, c = u - m*v;
    return [a, c, a*x + c*y + b + Math.max(3, len * 0.005)];
  });
  if (lines.some(l => !l)) return quad;
  const refined = lines.map(([a,b,c], i) => {
    const [d,e,f] = lines[(i+3)%4], det = a*e - b*d;
    return [(c*e - b*f)/det, (a*f - c*d)/det];
  });
  return refined.every(([x,y],i) => x >= 0 && x <= w && y >= 0 && y <= h &&
    Math.hypot(x-quad[i][0], y-quad[i][1]) < radius*2) ? refined : quad;
}

function regionQuad(dist, w, h, T) {
  let m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = dist[i] < T ? 1 : 0;
  m = morph(m, w, h, 2, true); m = morph(m, w, h, 2, false);
  let seed = -1, bestD = 1e9;
  for (let y = Math.floor(h * 0.35); y < h * 0.65; y++)
    for (let x = Math.floor(w * 0.35); x < w * 0.65; x++) {
      const i = y * w + x;
      if (m[i]) { const dd = Math.hypot(x - w / 2, y - h / 2); if (dd < bestD) { bestD = dd; seed = i; } }
    }
  if (seed < 0) return null;
  const comp = new Uint8Array(w * h);
  const st = [seed]; comp[seed] = 1;
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx; if (m[j] && !comp[j]) { comp[j] = 1; st.push(j); }
    }
  }
  const out = new Uint8Array(w * h); const q = [];
  for (let x = 0; x < w; x++) q.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) q.push(y * w, y * w + w - 1);
  const st2 = [];
  for (const i of q) if (!comp[i] && !out[i]) { out[i] = 1; st2.push(i); }
  while (st2.length) {
    const i = st2.pop(), x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx; if (!comp[j] && !out[j]) { out[j] = 1; st2.push(j); }
    }
  }
  let tl, tr, br, bl, a = 0;
  let sTL = 1e9, sBR = -1e9, sTR = -1e9, sBL = 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (out[y * w + x]) continue; a++;
    if (x + y < sTL) { sTL = x + y; tl = [x, y]; }
    if (x + y > sBR) { sBR = x + y; br = [x + 1, y + 1]; }
    if (x - y > sTR) { sTR = x - y; tr = [x + 1, y]; }
    if (x - y < sBL) { sBL = x - y; bl = [x, y + 1]; }
  }
  const quad = [tl, tr, br, bl];
  const pa = polyArea(quad);
  if (!pa) return null;
  // quadness: how well the region fills its quad, and how little spills outside it
  let inside = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!out[y * w + x] && inQuad(quad, x + 0.5, y + 0.5)) inside++;
  return { quad, quadness: Math.min(inside / pa, (2 * inside - a) / pa) };
}

function inQuad(q, x, y) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
    const c = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    if (c !== 0) { const sg = c > 0 ? 1 : -1; if (sign && sg !== sign) return false; sign = sg; }
  }
  return true;
}

function morph(m, w, h, r, dilate) {
  // separable square dilation / erosion
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dilate ? 0 : 1;
    for (let k = -r; k <= r; k++) {
      const xx = clamp(x + k, 0, w - 1), p = m[y * w + xx];
      if (dilate ? p : !p) { v = dilate ? 1 : 0; break; }
    }
    t[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dilate ? 0 : 1;
    for (let k = -r; k <= r; k++) {
      const yy = clamp(y + k, 0, h - 1), p = t[yy * w + x];
      if (dilate ? p : !p) { v = dilate ? 1 : 0; break; }
    }
    o[y * w + x] = v;
  }
  return o;
}

export function polyArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

/* ------------------------------------------------------------------ */
/* Perspective                                                         */
/* ------------------------------------------------------------------ */

export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}

export function outputSize(quad, aspect) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = (L(quad[0], quad[1]) + L(quad[3], quad[2])) / 2;
  let H = (L(quad[0], quad[3]) + L(quad[1], quad[2])) / 2;
  if (aspect) { const area = W * H; W = Math.sqrt(area * aspect); H = W / aspect; }
  const long = Math.max(W, H);
  const target = clamp(long * 1.25, 1400, 1800);
  const s = target / long;
  return [Math.round(W * s), Math.round(H * s)];
}

export function warp(srcCanvas, quad, W, H) {
  const sw = srcCanvas.width, sh = srcCanvas.height;
  const src = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], quad);
  const out = new ImageData(W, H); const o = out.data;
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5;
    for (let x = 0; x < W; x++) {
      const xx = x + 0.5;
      const z = Hm[6] * xx + Hm[7] * yy + Hm[8];
      let u = (Hm[0] * xx + Hm[1] * yy + Hm[2]) / z - 0.5;
      let v = (Hm[3] * xx + Hm[4] * yy + Hm[5]) / z - 0.5;
      u = clamp(u, 0, sw - 1.001); v = clamp(v, 0, sh - 1.001);
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      const k = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        o[k + ch] = (src[i00 + ch] * (1 - fx) + src[i10 + ch] * fx) * (1 - fy) + (src[i01 + ch] * (1 - fx) + src[i11 + ch] * fx) * fy;
      }
      o[k + 3] = 255;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Background and ink                                                  */
/* ------------------------------------------------------------------ */

export function prepare(img, { geometryOnly = false } = {}) {
  const { width: W, height: H, data } = img;
  const N = W * H;
  // global background = most common quantised colour
  const bins = new Uint32Array(4096), sums = new Float64Array(4096 * 3);
  for (let i = 0; i < N; i += 2) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    bins[k]++; sums[k * 3] += r; sums[k * 3 + 1] += g; sums[k * 3 + 2] += b;
  }
  // smooth bins across neighbours in luminance (gradients spread over bins)
  let bk = 0, bv = 0;
  for (let k = 0; k < 4096; k++) if (bins[k] > bv) { bv = bins[k]; bk = k; }
  const gbg = [sums[bk * 3] / bv, sums[bk * 3 + 1] / bv, sums[bk * 3 + 2] / bv];
  const gL = lum(...gbg);
  const polarity = gL >= 105 ? 'light' : 'dark';
  const chroma = (c) => { const l = lum(...c); return [c[0] - l, c[1] - l, c[2] - l]; };
  const gch = chroma(gbg);

  // block background
  const bs = Math.max(24, Math.round(Math.max(W, H) / 22));
  const gx = Math.ceil(W / bs), gy = Math.ceil(H / bs);
  const grid = new Float32Array(gx * gy * 3), valid = new Uint8Array(gx * gy);
  const ls = [];
  for (let by = 0; by < gy; by++) for (let bx = 0; bx < gx; bx++) {
    ls.length = 0;
    const x0 = bx * bs, y0 = by * bs, x1 = Math.min(W, x0 + bs), y1 = Math.min(H, y0 + bs);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4; ls.push(lum(data[i], data[i + 1], data[i + 2]));
    }
    const sorted = Float32Array.from(ls).sort();
    const lo = sorted[Math.floor(sorted.length * (polarity === 'light' ? 0.6 : 0.05))];
    const hi = sorted[Math.floor(sorted.length * (polarity === 'light' ? 0.95 : 0.4))];
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * W + x) * 4; const l = lum(data[i], data[i + 1], data[i + 2]);
      if (l >= lo && l <= hi) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    }
    if (!n) continue;
    const c = [r / n, g / n, b / n], l = lum(...c), ch = chroma(c);
    const chd = Math.hypot(ch[0] - gch[0], ch[1] - gch[1], ch[2] - gch[2]);
    const ok = chd < 26 && (polarity === 'light' ? l > gL * 0.5 && l < gL * 1.35 + 20 : Math.abs(l - gL) < 45);
    const k = (by * gx + bx) * 3;
    grid[k] = c[0]; grid[k + 1] = c[1]; grid[k + 2] = c[2]; valid[by * gx + bx] = ok ? 1 : 0;
  }
  // fill invalid blocks from neighbours
  let any = valid.some((v) => v);
  if (!any) { for (let i = 0; i < gx * gy; i++) { grid.set(gbg, i * 3); valid[i] = 1; } }
  for (let pass = 0; pass < gx + gy; pass++) {
    let changed = false;
    const nv = valid.slice();
    for (let by = 0; by < gy; by++) for (let bx = 0; bx < gx; bx++) {
      const i = by * gx + bx; if (valid[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = bx + dx, yy = by + dy;
        if (xx < 0 || yy < 0 || xx >= gx || yy >= gy) continue;
        const j = yy * gx + xx; if (!valid[j]) continue;
        r += grid[j * 3]; g += grid[j * 3 + 1]; b += grid[j * 3 + 2]; n++;
      }
      if (n) { grid[i * 3] = r / n; grid[i * 3 + 1] = g / n; grid[i * 3 + 2] = b / n; nv[i] = 1; changed = true; }
    }
    valid.set(nv);
    if (!changed) break;
  }
  // per-pixel background (bilinear)
  const bg = new Uint8ClampedArray(N * 3);
  for (let y = 0; y < H; y++) {
    let fy = (y + 0.5) / bs - 0.5; const y0 = clamp(Math.floor(fy), 0, gy - 1), y1 = Math.min(gy - 1, y0 + 1); fy = clamp(fy - y0, 0, 1);
    for (let x = 0; x < W; x++) {
      let fx = (x + 0.5) / bs - 0.5; const x0 = clamp(Math.floor(fx), 0, gx - 1), x1 = Math.min(gx - 1, x0 + 1); fx = clamp(fx - x0, 0, 1);
      const a = (y0 * gx + x0) * 3, b = (y0 * gx + x1) * 3, c = (y1 * gx + x0) * 3, d = (y1 * gx + x1) * 3;
      for (let ch = 0; ch < 3; ch++)
        bg[(y * W + x) * 3 + ch] = (grid[a + ch] * (1 - fx) + grid[b + ch] * fx) * (1 - fy) + (grid[c + ch] * (1 - fx) + grid[d + ch] * fx) * fy;
    }
  }

  // ink strength
  const dmap = new Uint8Array(N); const hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const br = bg[i * 3], bgg = bg[i * 3 + 1], bb = bg[i * 3 + 2];
    const L = lum(r, g, b), BL = lum(br, bgg, bb);
    const dl = polarity === 'light' ? BL - L : L - BL;
    const dc = Math.hypot(r - L - (br - BL), g - L - (bgg - BL), b - L - (bb - BL));
    const v = clamp(Math.max(dl * 1.15, dc * 1.2, Math.abs(BL - L) * 0.6), 0, 255) | 0;
    dmap[i] = v; hist[v]++;
  }
  const T = clamp(otsu(hist), 26, 85);
  const weak = T * 0.55;
  const mask = new Uint8Array(N); const st = [];
  for (let i = 0; i < N; i++) if (dmap[i] >= T) { mask[i] = 1; st.push(i); }
  while (st.length) {
    const i = st.pop(), x = i % W, y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx; if (!mask[j] && dmap[j] >= weak) { mask[j] = 1; st.push(j); }
    }
  }

  // flattened image (for colours) and OCR image
  const flat = new Uint8ClampedArray(N * 4), ocr = new ImageData(W, H);
  const o = ocr.data;
  for (let i = 0; i < N; i++) {
    for (let ch = 0; ch < 3; ch++) {
      const c = data[i * 4 + ch], b = Math.max(1, bg[i * 3 + ch]);
      let v;
      if (polarity === 'light') v = (c / b) * 255;
      else v = c; // keep original on dark boards
      flat[i * 4 + ch] = v;
      let ov;
      if (polarity === 'light') ov = dmap[i] < T * 0.35 ? 255 : v;
      else ov = 255 - clamp(((c - b) * 255) / Math.max(40, 255 - b), 0, 255);
      o[i * 4 + ch] = ov;
    }
    flat[i * 4 + 3] = 255; o[i * 4 + 3] = 255;
  }
  // OCR image: darkness relative to the local maximum, so grey text on tinted boxes reads too
  {
    const Lm = new Float32Array(N);
    for (let i = 0; i < N; i++) Lm[i] = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const r = Math.max(6, Math.round(Math.min(W, H) / 70));
    const tmp = new Float32Array(N), mx = new Float32Array(N);
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) { let m = 0; for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k += 2) if (Lm[row + k] > m) m = Lm[row + k]; tmp[row + x] = m; }
    }
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      let m = 0; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k += 2) if (tmp[k * W + x] > m) m = tmp[k * W + x]; mx[y * W + x] = m;
    }
    if (polarity === 'light') for (let i = 0; i < N; i++) {
      const ratio = Lm[i] / Math.max(30, mx[i]);
      const v = clamp(((ratio - 0.5) / 0.4) * 255, 0, 255);
      o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v;
    }
  }
  let bgOut = gbg;
  const gc = Math.hypot(...gch);
  // white balance: a light background with a projector or camera tint is white paper/screen.
  // Every colour is then scaled per channel by the same factor (flat = c / bg, regions use gbg).
  const spread = Math.max(...gbg) - Math.min(...gbg);
  const whiteBalanced = polarity === 'light' && (gc < 18 || (spread < 100 && gL > 135));
  if (whiteBalanced) bgOut = [255, 255, 255];
  else if (polarity === 'light') bgOut = gbg.map((v) => clamp(v * Math.min(1.12, 250 / Math.max(...gbg)), 0, 255));
  const prep = { W, H, polarity, whiteBalanced, bgColor: bgOut, gbg, mask, dmap, T, flat, ocr, bg };
  if (!geometryOnly && whiteBalanced && spread > 25 && hist.slice(0, 15).reduce((a,b) => a+b, 0) > N*0.65) prep.projection = restoreProjection(prep, data);
  return prep;
}

/* ------------------------------------------------------------------ */
/* Connected components                                                */
/* ------------------------------------------------------------------ */

function labelComponents(mask, W, H) {
  const lab = new Int32Array(W * H);
  const parent = [0];
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  let next = 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!mask[i]) continue;
    let l = 0;
    const nb = [];
    if (x > 0 && mask[i - 1]) nb.push(lab[i - 1]);
    if (y > 0) {
      if (mask[i - W]) nb.push(lab[i - W]);
      if (x > 0 && mask[i - W - 1]) nb.push(lab[i - W - 1]);
      if (x < W - 1 && mask[i - W + 1]) nb.push(lab[i - W + 1]);
    }
    if (!nb.length) { l = next++; parent.push(l); }
    else { l = Math.min(...nb); for (const n of nb) unite(l, n); }
    lab[i] = l;
  }
  const remap = new Int32Array(next); let count = 0;
  for (let l = 1; l < next; l++) { const r = find(l); if (!remap[r]) remap[r] = ++count; remap[l] = remap[r]; }
  const comps = [];
  for (let k = 0; k <= count; k++) comps.push({ id: k, n: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 });
  for (let i = 0; i < W * H; i++) {
    if (!lab[i]) continue;
    const l = remap[lab[i]]; lab[i] = l;
    const c = comps[l], x = i % W, y = (i / W) | 0;
    c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
  }
  // pixel lists
  const off = new Int32Array(count + 2);
  for (let k = 1; k <= count; k++) off[k + 1] = off[k] + comps[k].n;
  const pix = new Int32Array(off[count + 1]); const fill = off.slice();
  for (let i = 0; i < W * H; i++) if (lab[i]) pix[fill[lab[i]]++] = i;
  for (let k = 1; k <= count; k++) comps[k].px = pix.subarray(off[k], off[k + 1]);
  comps.shift();
  return { lab, comps };
}

/* ------------------------------------------------------------------ */
/* Contour tracing (marching squares) → SVG path                       */
/* ------------------------------------------------------------------ */

function bitmapFromPixels(px, W, x0, y0, w, h) {
  const bm = new Uint8Array(w * h);
  for (const i of px) { const x = i % W - x0, y = ((i / W) | 0) - y0; if (x >= 0 && y >= 0 && x < w && y < h) bm[y * w + x] = 1; }
  return bm;
}

function traceContours(bm, w, h) {
  // cells over padded grid; corner values at pixel centres
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : bm[y * w + x]);
  const segs = new Map(); // key start -> [end]
  const key = (x, y) => x * 4096 + y; // half units *2
  const add = (a, b) => { const k = key(a[0], a[1]); if (!segs.has(k)) segs.set(k, []); segs.get(k).push(b); };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
    const c = (tl << 3) | (tr << 2) | (br << 1) | bl;
    if (c === 0 || c === 15) continue;
    // edge midpoints in doubled coordinates (+2 so negatives are avoided)
    const T = [2 * x + 1 + 2, 2 * y + 2], R = [2 * x + 2 + 2, 2 * y + 1 + 2], B = [2 * x + 1 + 2, 2 * y + 2 + 2], L = [2 * x + 2, 2 * y + 1 + 2];
    T[1] += 0; // keep
    const tt = [T[0], 2 * y + 2];
    switch (c) {
      case 1: add(L, B); break; case 2: add(B, R); break; case 3: add(L, R); break;
      case 4: add(R, tt); break; case 5: add(L, tt); add(R, B); break; case 6: add(B, tt); break;
      case 7: add(L, tt); break; case 8: add(tt, L); break; case 9: add(tt, B); break;
      case 10: add(tt, R); add(B, L); break; case 11: add(tt, R); break; case 12: add(R, L); break;
      case 13: add(R, B); break; case 14: add(B, L); break;
    }
  }
  const loops = [];
  for (const [k0, ends] of segs) {
    while (ends.length) {
      const start = [Math.floor(k0 / 4096), k0 % 4096];
      const loop = [start]; let cur = ends.pop(); let guard = 0;
      while (guard++ < 200000) {
        loop.push(cur);
        const k = key(cur[0], cur[1]);
        if (k === k0) break;
        const nx = segs.get(k); if (!nx || !nx.length) break;
        cur = nx.pop();
      }
      if (loop.length > 3) loops.push(loop.map(([a, b]) => [(a - 2) / 2, (b - 2) / 2]));
    }
  }
  return loops;
}

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const f1 = (v) => Math.round(v * 10) / 10;

function loopToPath(loop, ox, oy) {
  const p = rdp(loop, 0.9);
  if (p.length < 3) return '';
  // smooth with quadratic curves through midpoints
  const n = p.length - 1; // closed (last == first)
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m0 = mid(p[n - 1], p[0]);
  let d = `M${f1(m0[0] + ox)} ${f1(m0[1] + oy)}`;
  for (let i = 0; i < n; i++) {
    const c = p[i], m = mid(p[i], p[i + 1]);
    d += `Q${f1(c[0] + ox)} ${f1(c[1] + oy)} ${f1(m[0] + ox)} ${f1(m[1] + oy)}`;
  }
  return d + 'Z';
}

function pixelsToPath(px, W, x0, y0, x1, y1) {
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const bm = bitmapFromPixels(px, W, x0, y0, w, h);
  return traceContours(bm, w, h).map((l) => loopToPath(l, x0, y0)).join('');
}

/* ------------------------------------------------------------------ */
/* Component features and shape classification                       */
/* ------------------------------------------------------------------ */

function features(c, W, lab) {
  const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
  let sx = 0, sy = 0, per = 0;
  for (const i of c.px) {
    const x = i % W, y = (i / W) | 0; sx += x; sy += y;
    const l = lab[i];
    if (x === 0 || lab[i - 1] !== l || lab[i + 1] !== l || y === 0 || lab[i - W] !== l || lab[i + W] !== l) per++;
  }
  const cx = sx / c.n, cy = sy / c.n;
  let xx = 0, yy = 0, xy = 0;
  for (const i of c.px) { const dx = i % W - cx, dy = ((i / W) | 0) - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  xx /= c.n; yy /= c.n; xy /= c.n;
  const theta = 0.5 * Math.atan2(2 * xy, xx - yy);
  const sw = clamp((2 * c.n) / Math.max(1, per), 1, Math.min(w, h));
  return Object.assign(c, { w, h, cx, cy, theta, sw, fill: c.n / (w * h) });
}

function meanColor(px, flat, mask, dmap, T) {
  let r = 0, g = 0, b = 0, n = 0;
  for (const i of px) {
    if (dmap && dmap[i] < T) continue;
    r += flat[i * 4]; g += flat[i * 4 + 1]; b += flat[i * 4 + 2]; n++;
  }
  if (!n) for (const i of px) { r += flat[i * 4]; g += flat[i * 4 + 1]; b += flat[i * 4 + 2]; n++; }
  return [r / n, g / n, b / n];
}

function testRect(c, W) {
  const band = c.sw * 1.6 + 3;
  if (c.w < band * 3 || c.h < band * 3) return null;
  const top = new Uint8Array(c.w), bot = new Uint8Array(c.w), lef = new Uint8Array(c.h), rig = new Uint8Array(c.h);
  let near = 0;
  for (const i of c.px) {
    const x = i % W - c.x0, y = ((i / W) | 0) - c.y0;
    const nb = Math.min(x, c.w - 1 - x, y, c.h - 1 - y) < band;
    if (nb) near++;
    if (y < band) top[x] = 1; if (c.h - 1 - y < band) bot[x] = 1;
    if (x < band) lef[y] = 1; if (c.w - 1 - x < band) rig[y] = 1;
  }
  const cov = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  if (near / c.n > 0.9 && Math.min(cov(top), cov(bot), cov(lef), cov(rig)) > 0.86) return true;
  return null;
}

function testEllipse(c, W, filled) {
  if (c.w < 12 || c.h < 12) return null;
  const rx = c.w / 2, ry = c.h / 2, cx = c.x0 + rx - 0.5, cy = c.y0 + ry - 0.5;
  const tol = (c.sw / 2 + 3) / Math.min(rx, ry);
  const bins = new Uint8Array(32); let good = 0, inside = 0;
  for (const i of c.px) {
    const dx = (i % W - cx) / rx, dy = (((i / W) | 0) - cy) / ry, r = Math.hypot(dx, dy);
    if (Math.abs(r - 1) < tol) good++;
    if (r <= 1 + tol) inside++;
    bins[Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 31.999)] = 1;
  }
  const binCov = bins.reduce((s, v) => s + v, 0) / 32;
  if (filled) {
    const area = Math.PI * rx * ry;
    return inside / c.n > 0.95 && c.n / area > 0.88 && c.n / area < 1.08 ? { cx, cy, rx, ry } : null;
  }
  return good / c.n > 0.85 && binCov > 0.9 && c.fill < 0.6 ? { cx, cy, rx, ry } : null;
}

function testLine(c, W) {
  const co = Math.cos(c.theta), si = Math.sin(c.theta);
  let tmin = 1e9, tmax = -1e9, near = 0;
  const ts = new Float32Array(c.n), ps = new Float32Array(c.n);
  let k = 0;
  const lim = Math.min(c.sw, 14) * 0.9 + 2;
  for (const i of c.px) {
    const dx = i % W - c.cx, dy = ((i / W) | 0) - c.cy;
    const t = dx * co + dy * si, p = -dx * si + dy * co;
    ts[k] = t; ps[k++] = p;
    if (Math.abs(p) <= lim) { near++; if (t < tmin) tmin = t; if (t > tmax) tmax = t; }
  }
  const L = tmax - tmin;
  if (L < Math.max(24, c.sw * 5) || near / c.n < 0.62) return null;
  if (c.n > L * (Math.min(c.sw, 14) + 3) * 1.8) return null;
  // the middle of a line has no blobs
  for (let j = 0; j < c.n; j++) if (ts[j] > tmin + L * 0.2 && ts[j] < tmax - L * 0.2 && Math.abs(ps[j]) > lim * 2.2) return null;
  // arrowheads
  const seg = Math.max(c.sw * 4, L * 0.16);
  let sA = 0, sB = 0; const mid = [];
  for (let j = 0; j < c.n; j++) {
    const ap = Math.abs(ps[j]);
    if (ts[j] < tmin + seg) sA = Math.max(sA, ap);
    else if (ts[j] > tmax - seg) sB = Math.max(sB, ap);
    else mid.push(ap);
  }
  mid.sort((a, b) => a - b);
  const m90 = mid.length ? mid[Math.floor(mid.length * 0.9)] : c.sw / 2;
  const head = Math.max(m90 * 2.1 + 1.5, 6);
  return {
    x1: c.cx + tmin * co, y1: c.cy + tmin * si, x2: c.cx + tmax * co, y2: c.cy + tmax * si,
    arrowStart: sA > head, arrowEnd: sB > head, len: L, _dbg: [sA, sB, head, m90],
  };
}

/* Thin rule extraction from a large sparse component (axes, table lines, box sides). */
function extractRules(bm, w, h, Lmin, Tmax) {
  const runs = [];
  for (let y = 0; y < h; y++) {
    let start = -1, gap = 0;
    for (let x = 0; x <= w; x++) {
      const on = x < w && (bm[y * w + x] || (y > 0 && bm[(y - 1) * w + x]) || (y < h - 1 && bm[(y + 1) * w + x]));
      if (on) { if (start < 0) start = x; gap = 0; }
      else if (start >= 0) {
        gap++;
        if (gap > 3 || x === w) {
          const end = x - gap;
          if (end - start + 1 >= Lmin) runs.push({ y, x0: start, x1: end });
          start = -1; gap = 0;
        }
      }
    }
  }
  const thick = (x, y) => {
    if (!bm[y * w + x]) return 0;
    let a = y, b = y;
    while (a > 0 && bm[(a - 1) * w + x]) a--;
    while (b < h - 1 && bm[(b + 1) * w + x]) b++;
    return b - a + 1;
  };
  const cands = [];
  for (const r of runs) {
    const ts = [];
    for (let k = 1; k <= 9; k++) {
      const x = Math.round(r.x0 + ((r.x1 - r.x0) * k) / 10);
      let t = 0; for (let dy = -1; dy <= 1; dy++) { const yy = r.y + dy; if (yy >= 0 && yy < h) t = Math.max(t, thick(x, yy)); }
      if (t) ts.push(t);
    }
    if (ts.length < 5) continue;
    ts.sort((a, b) => a - b);
    // thin along a good part of its length (bars standing on an axis make it thick in places)
    const low = ts[Math.floor(ts.length * 0.3)];
    if (low <= Tmax) cands.push({ ...r, t: low });
  }
  // group runs into rules
  const groups = [];
  for (const r of cands) {
    let g = groups.find((g) => r.y - g.lastY <= 2 && Math.min(r.x1, g.x1) - Math.max(r.x0, g.x0) > 0.5 * Math.min(r.x1 - r.x0, g.x1 - g.x0));
    if (!g) { g = { runs: [], x0: r.x0, x1: r.x1, lastY: r.y }; groups.push(g); }
    g.runs.push(r); g.x0 = Math.min(g.x0, r.x0); g.x1 = Math.max(g.x1, r.x1); g.lastY = r.y;
  }
  const rules = [];
  for (const g of groups) {
    if (g.x1 - g.x0 + 1 < Lmin) continue;
    // least squares y = a + b x over run centres weighted by length
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const r of g.runs) for (const xc of [r.x0, r.x1]) { const wgt = r.x1 - r.x0 + 1; sw += wgt; sx += wgt * xc; sy += wgt * r.y; sxx += wgt * xc * xc; sxy += wgt * xc * r.y; }
    const den = sw * sxx - sx * sx;
    const b = Math.abs(den) < 1e-6 ? 0 : clamp((sw * sxy - sx * sy) / den, -0.2, 0.2);
    const a = (sy - b * sx) / sw;
    const ts = g.runs.map((r) => r.t).sort((p, q) => p - q);
    const t = ts[ts.length >> 1];
    rules.push({ x0: g.x0, x1: g.x1, y: (x) => a + b * x, t });
    // remove rule pixels where the local run is thin
    for (let x = g.x0; x <= g.x1; x++) {
      const yc = Math.round(a + b * x);
      for (let dy = -Math.ceil(t / 2 + 2); dy <= Math.ceil(t / 2 + 2); dy++) {
        const y = yc + dy; if (y < 0 || y >= h || !bm[y * w + x]) continue;
        if (thick(x, y) <= Tmax) {
          let yy = y; while (yy >= 0 && bm[yy * w + x]) { bm[yy * w + x] = 0; yy--; }
          yy = y + 1; while (yy < h && bm[yy * w + x]) { bm[yy * w + x] = 0; yy++; }
        }
      }
    }
  }
  return rules;
}

function transpose(bm, w, h) { const t = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = bm[y * w + x]; return t; }

/* ------------------------------------------------------------------ */
/* Main analysis                                                       */
/* ------------------------------------------------------------------ */

export async function analyse(prep, ocr, progress = () => {}, reread = null) {
  const { W, H, mask, flat, dmap, T } = prep;
  const diag = Math.hypot(W, H);
  const elements = [];
  let uid = 0;
  const id = (p) => `${p}${++uid}`;

  // ---- text lines from OCR -------------------------------------------------
  const words = [];
  const lines = [];
  for (const ln of ocr.lines) {
    const ws = ln.words.filter((w) => {
      const t = w.text.trim(); if (!t) return false;
      if (/^[|_\[\]{}]+$/.test(t)) return false;
      // solid blocks (bars, pie slices) are not letters
      const b = w.bbox; let ink = 0, n = 0;
      for (let y = b.y0; y < b.y1; y += 2) for (let x = b.x0; x < b.x1; x += 2) { n++; ink += prep.ocr.data[(y * W + x) * 4] < 128 ? 1 : 0; }
      if (n > 20 && ((ink / n > 0.62 && b.y1 - b.y0 > 70) || ink / n > 0.88)) return false;
      const alnum = (t.match(/[\p{L}\p{N}]/gu) || []).length;
      if (w.confidence < 40) return false;
      if (alnum === 0 && w.confidence < 80) return false;
      if (t.length <= 2 && alnum < t.length && w.confidence < 75) return false;
      if (t.length === 1 && !/[\p{N}A-ZĄĆĘŁŃÓŚŹŻaiouwz%]/u.test(t) && w.confidence < 85) return false;
      return true;
    });
    if (!ws.length) continue;
    ws.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const hs = ws.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b), hMed = hs[hs.length >> 1];
    const parts = [[ws[0]]];
    for (let k = 1; k < ws.length; k++) {
      if (ws[k].bbox.x0 - ws[k - 1].bbox.x1 > hMed * 2.6) parts.push([]);
      parts.at(-1).push(ws[k]);
    }
    parts.forEach((pw, k) => addLine(pw, k ? `${ln.para}.${k}` : ln.para));
  }
  function addLine(ws, para) {
    const conf = ws.reduce((s, w) => s + w.confidence, 0) / ws.length;
    if (conf < 50 && ws.length < 2) return;
    words.push(...ws);
    const x0 = Math.min(...ws.map((w) => w.bbox.x0)), y0 = Math.min(...ws.map((w) => w.bbox.y0));
    const x1 = Math.max(...ws.map((w) => w.bbox.x1)), y1 = Math.max(...ws.map((w) => w.bbox.y1));
    const text = ws.map((w) => w.text).join(' ').replace(/^[|_\s]+|[|_\s]+$/g, '');
    if (!text) return;
    lines.push({ text, x0, y0, x1, y1, conf, para, words: ws });
  }

  // text raster
  const tmask = new Uint8Array(W * H);
  for (const w of words) {
    const p = 2;
    for (let y = Math.max(0, w.bbox.y0 - p); y < Math.min(H, w.bbox.y1 + p); y++)
      for (let x = Math.max(0, w.bbox.x0 - p); x < Math.min(W, w.bbox.x1 + p); x++) tmask[y * W + x] = 1;
  }
  progress('shapes', 0.1);
  await yieldUI();

  // ---- uniform colour regions (slide boxes) ----------------------------------
  const regions = [];
  if (prep.polarity === 'light') {
    const uni = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, k = i * 4;
      const dw = 765 - flat[k] - flat[k + 1] - flat[k + 2];
      const ch = Math.max(flat[k], flat[k + 1], flat[k + 2]) - Math.min(flat[k], flat[k + 1], flat[k + 2]);
      if (dw < 30 && ch < 22) continue;
      let g = 0;
      for (const j of [k + 4, k - 4, k + W * 4, k - W * 4]) g += Math.abs(flat[k] - flat[j]) + Math.abs(flat[k + 1] - flat[j + 1]) + Math.abs(flat[k + 2] - flat[j + 2]);
      if (g < 40) uni[i] = 1;
    }
    const { lab: rl, comps: rc } = labelComponents(uni, W, H);
    for (const c of rc) {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (c.n < W * H * 0.0025 || w < 30 || h < 18 || w > W * 0.96 || h > H * 0.96) continue;
      // rectangular core: rows and columns that are mostly filled (an arrow tip touching the box is ignored)
      const rowN = new Int32Array(h), colN = new Int32Array(w);
      let sr = 0, sg = 0, sb = 0;
      for (const i of c.px) {
        const x = i % W - c.x0, y = ((i / W) | 0) - c.y0; rowN[y]++; colN[x]++;
        sr += flat[i * 4]; sg += flat[i * 4 + 1]; sb += flat[i * 4 + 2];
      }
      const mr = Math.max(...rowN), mc = Math.max(...colN);
      let ry0 = -1, ry1 = -1, cx0 = -1, cx1 = -1;
      for (let y = 0; y < h; y++) if (rowN[y] > mr * 0.45) { if (ry0 < 0) ry0 = y; ry1 = y; }
      for (let x = 0; x < w; x++) if (colN[x] > mc * 0.45) { if (cx0 < 0) cx0 = x; cx1 = x; }
      const cw = cx1 - cx0 + 1, chh = ry1 - ry0 + 1;
      if (cw < 30 || chh < 18) continue;
      let inCore = 0;
      for (const i of c.px) { const x = i % W - c.x0, y = ((i / W) | 0) - c.y0; if (x >= cx0 && x <= cx1 && y >= ry0 && y <= ry1) inCore++; }
      if (inCore / (cw * chh) < 0.5 || inCore / c.n < 0.85) continue;
      c.x0 += cx0; c.y0 += ry0; c.x1 = c.x0 + cw - 1; c.y1 = c.y0 + chh - 1;
      // a box holds something (text): plain bars and pie slices are left to the shape pass
      let inkIn = 0;
      const m4 = Math.max(4, Math.round(Math.min(cw, chh) * 0.08));
      let own = 0, other = 0;
      for (let y = c.y0 + m4; y <= c.y1 - m4; y++) for (let x = c.x0 + m4; x <= c.x1 - m4; x++) {
        const i = y * W + x;
        if (rl[i] === c.id) own++; else if (uni[i]) other++; else if (mask[i]) inkIn++;
      }
      // the colour and what sits on it fill the whole box (a pie slice does not)
      // other colour fields inside mean a pie or a chart, not a box
      if (other > (own + inkIn) * 0.15) continue;
      const inner = Math.max(1, (cw - 2 * m4) * (chh - 2 * m4));
      if (inkIn / inner < 0.08) continue; // a box carries a label; bars and pie slices carry only noise
      const w2 = cw, h2 = chh;
      // real colour of the box, graded like the output background
      let o0 = 0, o1 = 0, o2 = 0;
      for (const i of c.px) { o0 += flat[i * 4] * prep.bg[i * 3] / 255; o1 += flat[i * 4 + 1] * prep.bg[i * 3 + 1] / 255; o2 += flat[i * 4 + 2] * prep.bg[i * 3 + 2] / 255; }
      const gr = prep.bgColor.map((v, j) => v / Math.max(1, prep.gbg[j]));
      const real = [o0 / c.n * gr[0], o1 / c.n * gr[1], o2 / c.n * gr[2]].map((v) => clamp(v, 0, 255));
      const col = [sr / c.n, sg / c.n, sb / c.n];
      regions.push({ x: c.x0, y: c.y0, w: w2, h: h2, color: real });
      // the box body is not ink any more; its text and border stay
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) {
        const i = y * W + x, k = i * 4;
        if (Math.abs(flat[k] - col[0]) + Math.abs(flat[k + 1] - col[1]) + Math.abs(flat[k + 2] - col[2]) < 60) mask[i] = 0;
      }
    }
  }

  const { lab, comps } = labelComponents(mask, W, H);
  const minArea = Math.max(12, W * H * 0.000012);

  // drop words that sit on large drawings (OCR noise on graphics)
  const bigComp = new Set();
  for (const c of comps) if (c.x1 - c.x0 > W * 0.25 || c.y1 - c.y0 > H * 0.25) bigComp.add(c.id + 1);
  const keepLine = (ln) => {
    if (ln.conf >= 78) return true;
    let onBig = 0, ink = 0;
    for (let y = ln.y0; y < ln.y1; y++) for (let x = ln.x0; x < ln.x1; x++) {
      const l = lab[y * W + x]; if (!l) continue; ink++;
      if (bigComp.has(l)) onBig++;
    }
    return !(ink && onBig / ink > 0.5);
  };
  const lhs = lines.map((l) => l.y1 - l.y0).sort((a, b) => a - b), lineMed = lhs[lhs.length >> 1] || 0;
  const goodLines = lines.filter(keepLine).filter((l) => {
    const alnum = (l.text.match(/[\p{L}\p{N}]/gu) || []).length;
    if (alnum < 3 && l.conf < 90) return false;
    if (alnum < 4 && l.y1 - l.y0 < lineMed * 0.45) return false;
    return true;
  });

  // ---- classify graphics ---------------------------------------------------
  const graphics = [];
  const solids = [];
  let done = 0;
  for (const c of comps) {
    if (++done % 400 === 0) { progress('shapes', 0.1 + 0.6 * (done / comps.length)); await yieldUI(); }
    if (c.n < minArea) continue;
    let inText = 0;
    for (const i of c.px) if (tmask[i]) inText++;
    if (inText / c.n > 0.6) continue;
    features(c, W, lab);
    const edge = c.x0 <= 2 || c.y0 <= 2 || c.x1 >= W - 3 || c.y1 >= H - 3;
    if (edge && (Math.min(c.w, c.h) < Math.min(W, H) * 0.035 || c.fill < 0.06)) continue;
    classify(c, 0);
  }

  function classify(c, depth) {
    const color = meanColor(c.px, flat, mask, dmap, T);
    const solid = c.fill > 0.72 || c.sw >= 0.3 * Math.min(c.w, c.h);
    if (solid && Math.min(c.w, c.h) > 10) {
      if (c.fill > 0.9) { push({ type: 'rect', x: c.x0, y: c.y0, w: c.w, h: c.h, fill: color, filled: true, comp: c }); solids.push(graphics.at(-1)); return; }
      const e = testEllipse(c, W, true);
      if (e) { push({ type: 'ellipse', ...e, fill: color, filled: true, comp: c }); solids.push(graphics.at(-1)); return; }
      push({ type: 'path', d: pixelsToPath(c.px, W, c.x0, c.y0, c.x1, c.y1), fill: color, solid: true, comp: c, x: c.x0, y: c.y0, w: c.w, h: c.h });
      solids.push(graphics.at(-1)); return;
    }
    if (testRect(c, W)) { push({ type: 'rect', x: c.x0 + c.sw / 2, y: c.y0 + c.sw / 2, w: c.w - c.sw, h: c.h - c.sw, stroke: color, sw: c.sw, comp: c }); return; }
    const e = testEllipse(c, W, false);
    if (e) { push({ type: 'ellipse', cx: e.cx, cy: e.cy, rx: e.rx - c.sw / 2, ry: e.ry - c.sw / 2, stroke: color, sw: c.sw, comp: c }); return; }
    if (depth === 0 && (c.w > W * 0.1 || c.h > H * 0.1) && c.fill < 0.45) {
      if (decompose(c, color)) return;
    }
    const ln = testLine(c, W);
    if (ln) { push({ type: 'line', ...ln, stroke: color, sw: Math.min(c.sw, 14), comp: c }); return; }
    push({ type: 'path', d: pixelsToPath(c.px, W, c.x0, c.y0, c.x1, c.y1), fill: color, comp: c, x: c.x0, y: c.y0, w: c.w, h: c.h });
  }

  function decompose(c, color) {
    const bm = bitmapFromPixels(c.px, W, c.x0, c.y0, c.w, c.h);
    const Tmax = Math.max(6, Math.min(18, c.sw * 2.5 + 3));
    const Lh = Math.max(40, W * 0.06), Lv = Math.max(40, H * 0.08);
    const hr = extractRules(bm, c.w, c.h, Lh, Tmax);
    const tb = transpose(bm, c.w, c.h);
    const vr = extractRules(tb, c.h, c.w, Lv, Tmax);
    if (!hr.length && !vr.length) return false;
    const back = transpose(tb, c.h, c.w); // after vertical removal (contains horizontal removal too)
    const rules = [];
    const ruleColor = (x1, y1, x2, y2) => {
      let s = [0, 0, 0], n = 0;
      for (let k = 1; k < 40; k++) {
        const x = Math.round(x1 + ((x2 - x1) * k) / 40), y = Math.round(y1 + ((y2 - y1) * k) / 40);
        for (let d = -2; d <= 2; d++) for (const [xx, yy] of [[x, y + d], [x + d, y]]) {
          const i = yy * W + xx; if (xx < 0 || yy < 0 || xx >= W || yy >= H || !mask[i] || dmap[i] < T) continue;
          s[0] += flat[i * 4]; s[1] += flat[i * 4 + 1]; s[2] += flat[i * 4 + 2]; n++;
        }
      }
      return n ? s.map((v) => v / n) : color;
    };
    for (const r of hr) rules.push({ type: 'line', x1: c.x0 + r.x0, y1: c.y0 + r.y(r.x0), x2: c.x0 + r.x1, y2: c.y0 + r.y(r.x1), sw: r.t, stroke: color, orient: 'h' });
    for (const r of vr) rules.push({ type: 'line', x1: c.x0 + r.y(r.x0), y1: c.y0 + r.x0, x2: c.x0 + r.y(r.x1), y2: c.y0 + r.x1, sw: r.t, stroke: color, orient: 'v' });
    for (const r of rules) r.stroke = ruleColor(r.x1, r.y1, r.x2, r.y2);
    // remainder components
    // local labelling within bbox
    const local = new Uint8Array(c.w * c.h); for (let i = 0; i < back.length; i++) local[i] = back[i];
    const { comps: lcs } = labelComponents(local, c.w, c.h);
    for (const lc of lcs) {
      if (lc.n < minArea) continue;
      const px = Int32Array.from(lc.px, (i) => (c.y0 + ((i / c.w) | 0)) * W + c.x0 + (i % c.w));
      const g = { id: -1, n: lc.n, x0: lc.x0 + c.x0, y0: lc.y0 + c.y0, x1: lc.x1 + c.x0, y1: lc.y1 + c.y0, px };
      // arrowhead near a rule end?
      const dim = Math.max(g.x1 - g.x0, g.y1 - g.y0);
      let arrow = false;
      if (dim < Math.max(26, Math.min(9 * c.sw, 60))) {
        const gx = (g.x0 + g.x1) / 2, gy = (g.y0 + g.y1) / 2;
        for (const r of rules) {
          if (Math.hypot(r.x1 - gx, r.y1 - gy) < dim * 1.2 + 6) { r.arrowStart = true; arrow = true; break; }
          if (Math.hypot(r.x2 - gx, r.y2 - gy) < dim * 1.2 + 6) { r.arrowEnd = true; arrow = true; break; }
        }
      }
      if (arrow) continue;
      featuresLocal(g);
      classify(g, 1);
    }
    // rectangles from rules
    const H_ = rules.filter((r) => r.orient === 'h'), V_ = rules.filter((r) => r.orient === 'v');
    const tol = Math.max(10, diag * 0.012);
    const take = new Set();
    for (let a = 0; a < H_.length; a++) for (let b = a + 1; b < H_.length; b++) {
      const t = H_[a].y1 < H_[b].y1 ? H_[a] : H_[b], bo = t === H_[a] ? H_[b] : H_[a];
      if (take.has(t) || take.has(bo)) continue;
      if (Math.abs(t.x1 - bo.x1) > tol || Math.abs(t.x2 - bo.x2) > tol || bo.y1 - t.y1 < tol) continue;
      const l = V_.find((v) => !take.has(v) && Math.abs(v.x1 - t.x1) < tol && Math.abs(v.y1 - t.y1) < tol && Math.abs(v.y2 - bo.y1) < tol);
      const r = V_.find((v) => !take.has(v) && v !== l && Math.abs(v.x1 - t.x2) < tol && Math.abs(v.y1 - t.y2) < tol && Math.abs(v.y2 - bo.y2) < tol);
      if (l && r) {
        [t, bo, l, r].forEach((x) => take.add(x));
        push({ type: 'rect', x: l.x1, y: t.y1, w: r.x1 - l.x1, h: bo.y1 - t.y1, stroke: color, sw: (t.sw + bo.sw + l.sw + r.sw) / 4 });
      }
    }
    for (const r of rules) if (!take.has(r)) push(r);
    return true;
  }

  function featuresLocal(g) {
    // features without a global label map: use a set lookup through a local bitmap
    const w = g.x1 - g.x0 + 1, h = g.y1 - g.y0 + 1;
    const bm = bitmapFromPixels(g.px, W, g.x0, g.y0, w, h);
    let sx = 0, sy = 0, per = 0;
    for (const i of g.px) {
      const x = i % W - g.x0, y = ((i / W) | 0) - g.y0; sx += x + g.x0; sy += y + g.y0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !bm[y * w + x - 1] || !bm[y * w + x + 1] || !bm[(y - 1) * w + x] || !bm[(y + 1) * w + x]) per++;
    }
    const cx = sx / g.n, cy = sy / g.n;
    let xx = 0, yy = 0, xy = 0;
    for (const i of g.px) { const dx = i % W - cx, dy = ((i / W) | 0) - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
    xx /= g.n; yy /= g.n; xy /= g.n;
    Object.assign(g, { w, h, cx, cy, theta: 0.5 * Math.atan2(2 * xy, xx - yy), sw: clamp((2 * g.n) / Math.max(1, per), 1, Math.min(w, h)), fill: g.n / (w * h) });
  }

  function push(el) { el.id = id(el.type[0]); graphics.push(el); }

  for (const r of regions) {
    // drop thin outline pieces that only traced the edge of a region
    for (let i = graphics.length - 1; i >= 0; i--) {
      const g = graphics[i]; if (!g.comp || g.type === 'path' && g.solid) continue;
      const b = { x0: g.comp.x0, y0: g.comp.y0, x1: g.comp.x1, y1: g.comp.y1 };
      const onEdge = b.x0 >= r.x - 8 && b.x1 <= r.x + r.w + 8 && b.y0 >= r.y - 8 && b.y1 <= r.y + r.h + 8 &&
        (Math.min(b.x1 - b.x0, b.y1 - b.y0) <= 8) && (b.x1 - b.x0 > r.w * 0.6 || b.y1 - b.y0 > r.h * 0.6);
      const sameBox = g.type === 'rect' && !g.region && Math.abs(g.x - r.x) < 12 && Math.abs(g.y - r.y) < 12 && Math.abs(g.x + g.w - r.x - r.w) < 12 && Math.abs(g.y + g.h - r.y - r.h) < 12;
      if (onEdge) graphics.splice(i, 1);
      else if (sameBox) { g.fill = undefined; g.filled = false; graphics.splice(i, 1); r.stroke = g.stroke; r.sw = g.sw; }
    }
    graphics.unshift({ type: 'rect', id: id('r'), x: r.x, y: r.y, w: r.w, h: r.h, fill: r.color, filled: true, region: true, stroke: r.stroke, sw: r.sw });
  }

  // ---- second OCR pass: clusters of small marks that look like words ----------
  if (reread) {
    progress('reread', 0);
    const small = graphics.filter((g) => g.comp && g.type !== 'rect' && !(g.type === 'line' && g.len > 44)).map((g) => ({ g, b: { x0: g.comp.x0, y0: g.comp.y0, x1: g.comp.x1, y1: g.comp.y1 } }))
      .filter(({ b }) => b.y1 - b.y0 >= 8 && b.y1 - b.y0 <= Math.min(160, H * 0.14) && b.x1 - b.x0 < W * 0.3)
      .sort((a, b) => a.b.x0 - b.b.x0);
    const clusters = [];
    for (const it of small) {
      const h = it.b.y1 - it.b.y0;
      let cl = clusters.find((c) => {
        const ov = Math.min(c.y1, it.b.y1) - Math.max(c.y0, it.b.y0);
        const hh = Math.min(c.y1 - c.y0, h);
        return ov > 0.45 * hh && it.b.x0 - c.x1 < 1.1 * Math.max(c.y1 - c.y0, h) && it.b.x0 - c.x1 > -hh;
      });
      if (!cl) { cl = { x0: it.b.x0, y0: it.b.y0, x1: it.b.x1, y1: it.b.y1, items: [] }; clusters.push(cl); }
      cl.items.push(it.g); cl.x0 = Math.min(cl.x0, it.b.x0); cl.y0 = Math.min(cl.y0, it.b.y0); cl.x1 = Math.max(cl.x1, it.b.x1); cl.y1 = Math.max(cl.y1, it.b.y1);
    }
    for (const c of clusters) {
      if (c.items.length < 3) continue;
      const hs = c.items.map((g) => g.comp.y1 - g.comp.y0).sort((a, b) => a - b), med = hs[hs.length >> 1];
      c.items = c.items.filter((g) => g.comp.y1 - g.comp.y0 <= med * 1.8);
      c.x0 = Math.min(...c.items.map((g) => g.comp.x0)); c.x1 = Math.max(...c.items.map((g) => g.comp.x1));
      c.y0 = Math.min(...c.items.map((g) => g.comp.y0)); c.y1 = Math.max(...c.items.map((g) => g.comp.y1));
    }
    const overlapsText = (c) => goodLines.some((l) => {
      const ox = Math.min(c.x1, l.x1) - Math.max(c.x0, l.x0), oy = Math.min(c.y1, l.y1) - Math.max(c.y0, l.y0);
      return ox > 0 && oy > 0 && (ox * oy) / ((c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1)) > 0.2;
    });
    const cand = clusters.filter((c) => (c.items.length >= 2 || c.x1 - c.x0 > 1.4 * (c.y1 - c.y0)) && c.x1 - c.x0 > 14 && c.y1 - c.y0 >= 12 && !overlapsText(c)).slice(0, 30);
    const drop = new Set();
    let k = 0;
    // read uncertain lines again on their own
    for (const l of goodLines.filter((l) => l.conf < 86).slice(0, 20)) {
      const res = await reread({ x0: l.x0, y0: l.y0, x1: l.x1 - 1, y1: l.y1 - 1 });
      const t = res && res.text.replace(/^[|_\s]+|[|_\s]+$/g, '').trim();
      if (t && res.conf > l.conf + 4 && t.length >= l.text.length * 0.6) { l.text = t; l.conf = res.conf; }
    }
    for (const c of cand) {
      progress('reread', ++k / cand.length);
      const res = await reread({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 });
      if (!res) continue;
      const t = res.text.replace(/^[|_\s]+|[|_\s]+$/g, '').trim(); const alnum = (t.match(/[\p{L}\p{N}]/gu) || []).length;
      if (res.conf < 62 || alnum < 2 || alnum < t.replace(/\s/g, '').length * 0.6) continue;
      const wds = [{ text: t, confidence: res.conf, bbox: { x0: c.x0, y0: c.y0, x1: c.x1 + 1, y1: c.y1 + 1 } }];
      words.push(...wds);
      goodLines.push({ text: t, x0: c.x0, y0: c.y0, x1: c.x1 + 1, y1: c.y1 + 1, conf: res.conf, para: `r${k}`, words: wds });
      c.items.forEach((g) => drop.add(g));
    }
    for (const g of graphics) {
      if (!g.comp || drop.has(g)) continue;
      const b = g.comp, hh = b.y1 - b.y0;
      if (goodLines.some((l) => { const p = (l.y1 - l.y0) * 0.3; return hh < (l.y1 - l.y0) * 1.4 && b.x0 >= l.x0 - p && b.x1 <= l.x1 + p && b.y0 >= l.y0 - p && b.y1 <= l.y1 + p; })) drop.add(g);
    }
    for (let i = graphics.length - 1; i >= 0; i--) if (drop.has(graphics[i])) { const s = solids.indexOf(graphics[i]); if (s >= 0) solids.splice(s, 1); graphics.splice(i, 1); }
  }

  progress('charts', 0.75);
  await yieldUI();

  // ---- charts ---------------------------------------------------------------
  const charts = [];
  const consumed = new Set();
  const numWords = words.map((w) => {
    const t = w.text.replace(/[%$€zł]/gi, '').replace(/\s/g, '').replace(',', '.');
    const v = /^-?\d+(\.\d+)?k?$/i.test(t) ? parseFloat(t) * (/k$/i.test(t) ? 1000 : 1) : NaN;
    return { w, v, cx: (w.bbox.x0 + w.bbox.x1) / 2, cy: (w.bbox.y0 + w.bbox.y1) / 2 };
  });
  const isLine = (g) => g.type === 'line';
  const horiz = (g) => isLine(g) && Math.abs(g.y2 - g.y1) < Math.abs(g.x2 - g.x1) * 0.14 && Math.abs(g.x2 - g.x1) > W * 0.1;
  const vert = (g) => isLine(g) && Math.abs(g.x2 - g.x1) < Math.abs(g.y2 - g.y1) * 0.14 && Math.abs(g.y2 - g.y1) > H * 0.1;
  const Hs = graphics.filter(horiz), Vs = graphics.filter(vert);
  const tolA = diag * 0.045;
  const axesPairs = [];
  for (const h of Hs) for (const v of Vs) {
    const hl = Math.min(h.x1, h.x2), hr = Math.max(h.x1, h.x2), hy = (h.y1 + h.y2) / 2;
    const vt = Math.min(v.y1, v.y2), vb = Math.max(v.y1, v.y2), vx = (v.x1 + v.x2) / 2;
    if (Math.abs(vx - hl) < tolA && Math.abs(vb - hy) < tolA) axesPairs.push({ h, v, x0: vx, x1: hr, y0: vt, y1: hy, area: (hr - vx) * (hy - vt) });
  }
  axesPairs.sort((a, b) => b.area - a.area);
  const usedAxes = new Set();
  for (const ax of axesPairs) {
    if (usedAxes.has(ax.h) || usedAxes.has(ax.v)) continue;
    const inside = (g) => {
      const b = bboxOf(g); const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      return cx > ax.x0 + 2 && cx < ax.x1 + tolA * 0.3 && cy > ax.y0 - tolA * 0.3 && cy < ax.y1 - 1;
    };
    const members = graphics.filter((g) => g !== ax.h && g !== ax.v && !consumed.has(g) && inside(g));
    const yScale = scaleFrom(numWords.filter((n) => !isNaN(n.v) && n.cx < ax.x0 && n.cx > ax.x0 - W * 0.14 && n.cy > ax.y0 - tolA && n.cy < ax.y1 + tolA), 'cy');
    const toVal = (y) => yScale ? yScale(y) : ((ax.y1 - y) / (ax.y1 - ax.y0)) * 100;
    const bars = members.filter((g) => g.type === 'rect' && Math.abs(g.y + g.h - ax.y1) < Math.max(8, (ax.y1 - ax.y0) * 0.06));
    const below = goodLines.filter((l) => l.y0 > ax.y1 - 4 && l.y0 < ax.y1 + H * 0.1 && l.x1 > ax.x0 - 20 && l.x0 < ax.x1 + 20);
    const belowWords = below.flatMap((l) => l.words);
    if (bars.length) {
      bars.sort((a, b) => a.x - b.x);
      const labels = bars.map((b, i) => labelNear(belowWords, b.x, b.x + b.w) || `Category ${i + 1}`);
      const ch = {
        type: 'chart', kind: 'bar', id: id('c'), x: ax.x0, y: ax.y0, w: ax.x1 - ax.x0, h: ax.y1 - ax.y0,
        axes: { x0: ax.x0, x1: ax.x1, y0: ax.y0, y1: ax.y1, stroke: ax.h.stroke, sw: Math.max(ax.h.sw, ax.v.sw), arrowX: ax.h.arrowEnd || ax.h.arrowStart, arrowY: ax.v.arrowStart || ax.v.arrowEnd },
        bars: bars.map((b) => ({ x: b.x, w: b.w, top: b.y, color: b.fill || b.stroke, filled: !!b.filled, sw: b.sw })),
        labels, scaled: !!yScale,
        series: [{ name: yScale ? 'Value' : 'Value (% of axis height)', values: bars.map((b) => round2(toVal(b.y))) }],
      };
      charts.push(ch); bars.forEach((b) => consumed.add(b));
      consumed.add(ax.h); consumed.add(ax.v); usedAxes.add(ax.h); usedAxes.add(ax.v);
      continue;
    }
    const strokes = members.filter((g) => g.comp && (g.type === 'path' || g.type === 'line') && !g.solid && Math.max(bboxOf(g).x1 - bboxOf(g).x0, 1) > (ax.x1 - ax.x0) * 0.2);
    if (strokes.length) {
      const xScale = scaleFrom(numWords.filter((n) => !isNaN(n.v) && n.cy > ax.y1 && n.cy < ax.y1 + H * 0.08 && n.cx > ax.x0 - tolA && n.cx < ax.x1 + tolA), 'cx');
      // group strokes by colour
      const groups = [];
      for (const s of strokes) {
        const col = s.fill || s.stroke;
        let g = groups.find((g) => cdist(g.color, col) < 50);
        if (!g) { g = { color: col, px: [] }; groups.push(g); }
        for (const i of s.comp.px) g.px.push(i);
        consumed.add(s);
      }
      const series = groups.map((g, gi) => {
        const cols = new Map();
        for (const i of g.px) { const x = i % W, y = (i / W) | 0; if (!cols.has(x)) cols.set(x, [0, 0]); const a = cols.get(x); a[0] += y; a[1]++; }
        const pts = [...cols.entries()].sort((a, b) => a[0] - b[0]).map(([x, [s, n]]) => [x, s / n]);
        const simp = rdp(pts, Math.max(2, (ax.y1 - ax.y0) * 0.012));
        return { name: `Series ${gi + 1}`, color: g.color, pts: simp, sw: strokes[0].sw || 3 };
      });
      const xs = [...new Set(series.flatMap((s) => s.pts.map((p) => Math.round(p[0]))))].sort((a, b) => a - b);
      const ch = {
        type: 'chart', kind: 'line', id: id('c'), x: ax.x0, y: ax.y0, w: ax.x1 - ax.x0, h: ax.y1 - ax.y0,
        axes: { x0: ax.x0, x1: ax.x1, y0: ax.y0, y1: ax.y1, stroke: ax.h.stroke, sw: Math.max(ax.h.sw, ax.v.sw), arrowX: ax.h.arrowEnd || ax.h.arrowStart, arrowY: ax.v.arrowStart || ax.v.arrowEnd },
        lineSeries: series, scaled: !!yScale,
        table: series.map((s) => ({
          name: s.name,
          rows: s.pts.map(([x, y]) => [round2(xScale ? xScale(x) : ((x - ax.x0) / (ax.x1 - ax.x0)) * 100), round2(toVal(y))]),
        })),
        xLabel: xScale ? 'x' : 'x (% of axis width)', yLabel: yScale ? 'y' : 'y (% of axis height)',
      };
      charts.push(ch); consumed.add(ax.h); consumed.add(ax.v); usedAxes.add(ax.h); usedAxes.add(ax.v);
      continue;
    }
    const dots = members.filter((g) => (g.type === 'ellipse' || (g.type === 'path' && g.solid)) && Math.max(bboxOf(g).x1 - bboxOf(g).x0, bboxOf(g).y1 - bboxOf(g).y0) < (ax.x1 - ax.x0) * 0.05);
    if (dots.length >= 3) {
      const ch = {
        type: 'chart', kind: 'scatter', id: id('c'), x: ax.x0, y: ax.y0, w: ax.x1 - ax.x0, h: ax.y1 - ax.y0,
        axes: { x0: ax.x0, x1: ax.x1, y0: ax.y0, y1: ax.y1, stroke: ax.h.stroke, sw: Math.max(ax.h.sw, ax.v.sw) },
        points: dots.map((d) => { const b = bboxOf(d); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, r: Math.max(3, (b.x1 - b.x0) / 2), color: d.fill || d.stroke }; }),
      };
      ch.table = [{ name: 'Points', rows: ch.points.map((p) => [round2(((p.x - ax.x0) / (ax.x1 - ax.x0)) * 100), round2(toVal(p.y))]) }];
      ch.xLabel = 'x (% of axis width)'; ch.yLabel = yScale ? 'y' : 'y (% of axis height)';
      charts.push(ch); dots.forEach((d) => consumed.add(d)); consumed.add(ax.h); consumed.add(ax.v);
    }
  }

  // bar charts without axes (slides): filled rects sharing a baseline
  const fr = graphics.filter((g) => g.type === 'rect' && g.filled && !consumed.has(g) && g.w < W * 0.3);
  for (const dir of ['v', 'h']) {
    const pool = fr.filter((g) => !consumed.has(g));
    const key = (g) => (dir === 'v' ? g.y + g.h : g.x);
    pool.sort((a, b) => key(a) - key(b));
    const tolB = dir === 'v' ? H * 0.012 + 3 : W * 0.012 + 3;
    for (let i = 0; i < pool.length; i++) {
      if (consumed.has(pool[i])) continue;
      const grp = pool.filter((g) => !consumed.has(g) && Math.abs(key(g) - key(pool[i])) < tolB);
      if (grp.length < 3) continue;
      const th = (g) => (dir === 'v' ? g.w : g.h);
      const ths = grp.map(th).sort((a, b) => a - b), med = ths[ths.length >> 1];
      const sel = grp.filter((g) => th(g) > med * 0.6 && th(g) < med * 1.5);
      if (sel.length < 3) continue;
      sel.sort((a, b) => (dir === 'v' ? a.x - b.x : a.y - b.y));
      const base = sel.reduce((s, g) => s + key(g), 0) / sel.length;
      const lengths = sel.map((g) => (dir === 'v' ? g.h : g.w));
      const maxL = Math.max(...lengths);
      // values printed near bar ends?
      const vals = sel.map((g) => {
        const near = numWords.filter((n) => !isNaN(n.v) && (dir === 'v'
          ? n.cx > g.x - 4 && n.cx < g.x + g.w + 4 && n.cy > g.y - H * 0.08 && n.cy < g.y + g.h
          : n.cy > g.y - 4 && n.cy < g.y + g.h + 4 && n.cx > g.x && n.cx < g.x + g.w + W * 0.1));
        return near.length ? near[0].v : NaN;
      });
      const printed = vals.filter((v) => !isNaN(v)).length >= sel.length - 1;
      const values = sel.map((g, k) => (printed && !isNaN(vals[k]) ? vals[k] : round2(((dir === 'v' ? g.h : g.w) / maxL) * 100)));
      const labelWords = goodLines.flatMap((l) => l.words).filter((w) => (dir === 'v' ? w.bbox.y0 > base - 4 && w.bbox.y0 < base + H * 0.09 : w.bbox.x1 < base + 4 && w.bbox.x1 > base - W * 0.25));
      const labels = sel.map((g, k) => (dir === 'v' ? labelNear(labelWords, g.x, g.x + g.w) : labelNearY(labelWords, g.y, g.y + g.h)) || `Category ${k + 1}`);
      const x0 = Math.min(...sel.map((g) => g.x)), x1 = Math.max(...sel.map((g) => g.x + g.w));
      const y0 = Math.min(...sel.map((g) => g.y)), y1 = Math.max(...sel.map((g) => g.y + g.h));
      charts.push({
        type: 'chart', kind: dir === 'v' ? 'bar' : 'hbar', id: id('c'), x: x0, y: y0, w: x1 - x0, h: y1 - y0, base,
        bars: sel.map((g) => ({ x: g.x, y: g.y, w: g.w, h: g.h, top: g.y, color: g.fill, filled: true })),
        labels, scaled: printed,
        series: [{ name: printed ? 'Value' : 'Value (% of longest bar)', values }],
      });
      sel.forEach((g) => consumed.add(g));
    }
  }

  // pie / donut charts: groups of solid components forming a disc
  const sol = solids.filter((s) => !consumed.has(s) && s.comp);
  const parent = sol.map((_, i) => i);
  const fnd = (a) => (parent[a] === a ? a : (parent[a] = fnd(parent[a])));
  const gap = Math.max(6, diag * 0.006);
  for (let a = 0; a < sol.length; a++) for (let b = a + 1; b < sol.length; b++) {
    const A = sol[a].comp, B = sol[b].comp;
    if (A.x0 - gap <= B.x1 && B.x0 - gap <= A.x1 && A.y0 - gap <= B.y1 && B.y0 - gap <= A.y1) parent[fnd(a)] = fnd(b);
  }
  const pgroups = new Map();
  sol.forEach((s, i) => { const r = fnd(i); if (!pgroups.has(r)) pgroups.set(r, []); pgroups.get(r).push(s); });
  for (const grp of pgroups.values()) {
    const x0 = Math.min(...grp.map((s) => s.comp.x0)), x1 = Math.max(...grp.map((s) => s.comp.x1));
    const y0 = Math.min(...grp.map((s) => s.comp.y0)), y1 = Math.max(...grp.map((s) => s.comp.y1));
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 40 || h < 40 || w / h < 0.8 || w / h > 1.25) continue;
    const n = grp.reduce((s, g) => s + g.comp.n, 0);
    const area = (Math.PI * w * h) / 4, ratio = n / area;
    const cx = x0 + w / 2, cy = y0 + h / 2, r = (w + h) / 4;
    const centreInk = mask[Math.round(cy) * W + Math.round(cx)];
    const donut = !centreInk && ratio > 0.35 && ratio < 0.8;
    if (!(ratio > 0.8 && ratio < 1.08) && !donut) continue;
    // inside test
    let ins = 0;
    for (const g of grp) for (const i of g.comp.px) { const dx = i % W - cx, dy = ((i / W) | 0) - cy; if (dx * dx + dy * dy <= (r * 1.06) ** 2) ins++; }
    if (ins / n < 0.94) continue;
    const sr = donut ? r * 0.86 : r * 0.62;
    const samples = [];
    for (let k = 0; k < 360; k++) {
      const a = (k / 360) * Math.PI * 2 - Math.PI / 2;
      const x = Math.round(cx + Math.cos(a) * sr), y = Math.round(cy + Math.sin(a) * sr);
      const i = y * W + x;
      samples.push(mask[i] ? [flat[i * 4], flat[i * 4 + 1], flat[i * 4 + 2]] : null);
    }
    const slices = [];
    for (let k = 0; k < 360; k++) {
      const s = samples[k]; if (!s) continue;
      const last = slices.at(-1);
      if (last && cdist(last.c, s) < 45 && (last.end === k - 1 || last.end >= k - 4)) { last.end = k; last.sum = last.sum.map((v, j) => v + s[j]); last.n++; last.c = last.sum.map((v) => v / last.n); }
      else slices.push({ start: k, end: k, c: s, sum: [...s], n: 1 });
    }
    if (slices.length > 1 && cdist(slices[0].c, slices.at(-1).c) < 45 && slices[0].start <= 4 && slices.at(-1).end >= 355) {
      const f = slices.shift(); const l = slices.at(-1); l.end = f.end + 360; l.n += f.n;
    }
    const big = slices.filter((s) => s.end - s.start >= 4);
    if (big.length < 2) continue;
    // normalise boundaries: each slice ends where the next starts
    big.sort((a, b) => a.start - b.start);
    const total = 360;
    const segs = big.map((s, i) => {
      const nx = big[(i + 1) % big.length];
      const end = i === big.length - 1 ? nx.start + 360 : nx.start;
      return { start: s.start, end, color: s.c };
    });
    const labels = segs.map((s, i) => `Slice ${i + 1}`);
    charts.push({
      type: 'chart', kind: donut ? 'donut' : 'pie', id: id('c'), x: x0, y: y0, w, h, cx, cy, r, inner: donut ? r * 0.62 : 0,
      slices: segs, labels,
      series: [{ name: 'Share (%)', values: segs.map((s) => round2(((s.end - s.start) / total) * 100)) }],
    });
    grp.forEach((g) => consumed.add(g));
  }

  progress('charts', 0.95);

  // ---- text elements ------------------------------------------------------
  // tighten a line's box when OCR swallowed a box border around it
  for (const l of goodLines) {
    const w = l.x1 - l.x0, h = l.y1 - l.y0; if (w < 6 || h < 10) continue;
    const M = (x, y) => prep.mask[(l.y0 + y) * W + l.x0 + x];
    const colN = new Int32Array(w);
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) colN[x] += M(x, y);
    const border = (x) => colN[x] > h * 0.95;
    let bl = false, br = false;
    for (let x = 0; x < w; x++) if (border(x)) { if (x < w * 0.15) bl = true; if (x > w * 0.85) br = true; }
    if (!bl || !br) continue;
    const rowN = new Int32Array(h);
    for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) if (!border(x)) n += M(x, y); rowN[y] = n > w * 0.7 ? 0 : n; }
    // largest run of rows holding ink
    let best = [0, -1, 0], cur = null;
    for (let y = 0; y <= h; y++) {
      if (y < h && rowN[y] > 0) { if (!cur) cur = [y, y, 0]; cur[1] = y; cur[2] += rowN[y]; }
      else if (cur) { if (cur[2] > best[2]) best = cur; cur = null; }
    }
    const bh = best[1] - best[0] + 1;
    if (bh <= 0 || bh > h * 0.7) continue;
    let x0 = 1e9, x1 = -1;
    for (let y = best[0]; y <= best[1]; y++) for (let x = 0; x < w; x++) if (!border(x) && M(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    if (x1 < 0) continue;
    l.y1 = l.y0 + best[1] + 1; l.y0 += best[0];
    l.x1 = l.x0 + x1 + 1; l.x0 += x0;
  }

  const texts = goodLines.map((l) => {
    const color = textColor(l, prep);
    let h = l.y1 - l.y0;
    if (l.words && l.words.length >= 3) {
      // one underlined or merged word must not inflate the whole line
      const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
      const hs = l.words.map((w) => w.bbox.y1 - w.bbox.y0).sort((p, q) => p - q);
      const mh = hs[Math.floor(hs.length * 0.75)], my0 = med(l.words.map((w) => w.bbox.y0));
      if (mh < h * 0.85) { h = mh; l.y0 = my0; l.y1 = my0 + mh; }
    }
    const asc = /[A-ZĄĆĘŁŃÓŚŹŻbdfhklt0-9ąćęłńóśźżĄ!?()\[\]{}\/|"'#%&]/.test(l.text);
    const desc = /[gjpqyQ,;()\[\]{}|ąę]/.test(l.text);
    const top = asc ? 0.74 : 0.54, bottom = desc ? 0.22 : 0.02;
    const fs = h / (top + bottom);
    return {
      type: 'text', id: id('t'), text: l.text, x: l.x0, y: l.y0, w: l.x1 - l.x0, h,
      baseline: l.y0 + top * fs, fontSize: fs, color, conf: l.conf, para: l.para, bold: isBold(l, prep, fs),
    };
  });

  // underlines sit just under the baseline of the text they mark
  for (const g of graphics) {
    if (g.type !== 'line' || consumed.has(g) || Math.abs(g.y2 - g.y1) > 6) continue;
    const gx0 = Math.min(g.x1, g.x2), gx1 = Math.max(g.x1, g.x2), gy = (g.y1 + g.y2) / 2;
    const t = texts.find((t) => gx0 >= t.x - 10 && gx1 <= t.x + t.w + 10 && gy > t.y && gy < t.y + t.h * 1.5);
    if (t) { g.y1 = g.y2 = t.baseline + t.fontSize * 0.13; g.sw = Math.max(1.5, Math.min(g.sw, t.fontSize * 0.07)); g.underline = true; }
  }

  // palette snapping for strokes and fills
  const all = graphics.filter((g) => !consumed.has(g));
  snapPalette([...all.filter((g) => !g.region), ...texts], prep.bgColor);

  for (const ch of charts) snapChart(ch);
  return {
    width: W, height: H, background: prep.bgColor, polarity: prep.polarity, whiteBalanced: prep.whiteBalanced,
    shapes: all.map(stripComp), charts, texts,
  };
}

function stripComp(g) { const { comp, ...rest } = g; return rest; }

function bboxOf(g) {
  if (g.type === 'line') return { x0: Math.min(g.x1, g.x2), x1: Math.max(g.x1, g.x2), y0: Math.min(g.y1, g.y2), y1: Math.max(g.y1, g.y2) };
  if (g.type === 'ellipse') return { x0: g.cx - g.rx, x1: g.cx + g.rx, y0: g.cy - g.ry, y1: g.cy + g.ry };
  return { x0: g.x, x1: g.x + g.w, y0: g.y, y1: g.y + g.h };
}

function scaleFrom(nums, axis) {
  const pts = nums.map((n) => [n[axis], n.v]);
  const uniq = new Map(); for (const [p, v] of pts) if (!uniq.has(v)) uniq.set(v, p);
  if (uniq.size < 2) return null;
  const arr = [...uniq.entries()].map(([v, p]) => [p, v]);
  const n = arr.length; let sp = 0, sv = 0, spp = 0, spv = 0;
  for (const [p, v] of arr) { sp += p; sv += v; spp += p * p; spv += p * v; }
  const den = n * spp - sp * sp; if (Math.abs(den) < 1e-6) return null;
  const b = (n * spv - sp * sv) / den, a = (sv - b * sp) / n;
  if (axis === 'cy' && b >= 0) return null;
  if (axis === 'cx' && b <= 0) return null;
  return (p) => a + b * p;
}

function labelNear(words, x0, x1) {
  const cx = (x0 + x1) / 2, span = Math.max(x1 - x0, 20);
  const c = words.filter((w) => { const m = (w.bbox.x0 + w.bbox.x1) / 2; return Math.abs(m - cx) < span * 0.9; })
    .sort((a, b) => a.bbox.y0 - b.bbox.y0);
  return c.length ? c.map((w) => w.text).slice(0, 3).join(' ') : '';
}
function labelNearY(words, y0, y1) {
  const cy = (y0 + y1) / 2, span = Math.max(y1 - y0, 14);
  const c = words.filter((w) => Math.abs((w.bbox.y0 + w.bbox.y1) / 2 - cy) < span * 0.8).sort((a, b) => a.bbox.x0 - b.bbox.x0);
  return c.map((w) => w.text).join(' ');
}
const round2 = (v) => Math.round(v * 100) / 100;

function textColor(l, prep) {
  const { W, flat } = prep;
  const ls = [], cs = [];
  for (let y = Math.max(0, l.y0); y < Math.min(prep.H, l.y1); y++)
    for (let x = Math.max(0, l.x0); x < Math.min(W, l.x1); x++) {
      const i = y * W + x; const c = [flat[i * 4], flat[i * 4 + 1], flat[i * 4 + 2]];
      cs.push(c); ls.push(lum(...c) | 0);
    }
  if (!cs.length) return [20, 20, 20];
  const hist = new Uint32Array(256); ls.forEach((v) => hist[v]++);
  const t = otsu(hist);
  let a = [0, 0, 0], na = 0, b = [0, 0, 0], nb = 0;
  cs.forEach((c, k) => { if (ls[k] <= t) { a = a.map((v, j) => v + c[j]); na++; } else { b = b.map((v, j) => v + c[j]); nb++; } });
  const minor = na <= nb ? a.map((v) => v / Math.max(1, na)) : b.map((v) => v / Math.max(1, nb));
  return minor;
}

function isBold(l, prep, h) {
  // stroke thickness relative to height
  const { W, mask } = prep; let ink = 0, edge = 0;
  for (let y = l.y0 + 1; y < l.y1 - 1; y++) for (let x = l.x0 + 1; x < l.x1 - 1; x++) {
    const i = y * W + x; if (!mask[i]) continue; ink++;
    if (!mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) edge++;
  }
  const sw = (2 * ink) / Math.max(1, edge);
  return sw / h > 0.12;
}

function snapPalette(items, bg) {
  const cols = [];
  const get = (it) => it.color || it.fill || it.stroke;
  for (const it of items) {
    const c = get(it); if (!c || !Array.isArray(c)) continue;
    const wgt = it.type === 'text' ? it.w * 2 : (it.w || 50);
    let cl = cols.find((k) => cdist(k.c, c) < 42);
    if (!cl) { cl = { c: [...c], s: c.map((v) => v * wgt), n: wgt }; cols.push(cl); }
    else { cl.s = cl.s.map((v, j) => v + c[j] * wgt); cl.n += wgt; cl.c = cl.s.map((v) => v / cl.n); }
  }
  const pretty = (c) => {
    // markers photograph washed out: deepen colours a little, keep near-blacks dark
    const L = lum(...c);
    if (bg && lum(...bg) > 128) {
      const ch = Math.max(...c) - Math.min(...c);
      if (ch < 40 && L > 60) { const t = clamp(60 + (L - 60) * 0.35, 0, 255) / L; return c.map((v) => v * t); }
      const k = L > 170 ? 0.92 : L > 110 ? 0.85 : 0.8;
      return c.map((v) => v * k);
    }
    return c;
  };
  for (const it of items) {
    for (const key of ['color', 'fill', 'stroke']) {
      const c = it[key]; if (!c || !Array.isArray(c)) continue;
      const cl = cols.find((k) => cdist(k.c, c) < 42);
      it[key] = pretty(cl ? cl.c : c);
    }
  }
}

function snapChart(ch) {
  const deepen = (c) => (Array.isArray(c) ? c.map((v) => v * 0.95) : c);
  if (ch.bars) ch.bars.forEach((b) => (b.color = deepen(b.color)));
  if (ch.lineSeries) ch.lineSeries.forEach((s) => (s.color = deepen(s.color)));
  if (ch.slices) ch.slices.forEach((s) => (s.color = deepen(s.color)));
}

/* ------------------------------------------------------------------ */
/* Clean raster: the main result                                       */
/* ------------------------------------------------------------------ */

// mode: 'clean' (white paper, crisp ink, kept colours), 'photo' (white balance only), 'mono' (black on white)
// Colour model for the clean image, computed once per photo:
//  - fills: large tinted areas (slide boxes, bands) get one flat colour each,
//    taken from the globally balanced photo so the box's own colour is not divided away;
//  - ink: every connected stroke (letter, arrow, line) gets one colour from a small shared palette.
// A projector adds ambient light even to black pixels. Estimate the available
// contrast from the darkest strokes, then preserve fractional edge coverage.
function restoreProjection(prep, data) {
  const { W, H, bg, dmap, ocr, mask } = prep;
  const N = W * H, levels = new Uint32Array(256);
  const delta = new Float32Array(N), regions = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const k = i*4, j = i*3;
    delta[i] = lum(bg[j]-data[k], bg[j+1]-data[k+1], bg[j+2]-data[k+2]);
    levels[clamp(Math.round(delta[i]), 0, 255)]++;
    regions[i] = dmap[i] >= 15 ? 1 : 0;
  }
  let range = 255, n = 0;
  while (range > 40 && (n += levels[range]) < N * 0.004) range--;
  const out = new ImageData(W,H), pixels = out.data;
  pixels.fill(255);
  const paint = (i, contrast, span, color, ink = [24,26,30]) => {
    const a = clamp((contrast / span - 0.16) / 0.64, 0, 1);
    const k = i*4;
    for (let ch = 0; ch < 3; ch++) pixels[k+ch] = color[ch]*(1-a) + ink[ch]*a;
    ocr.data[k] = ocr.data[k+1] = ocr.data[k+2] = 255*(1-a);
  };
  const white = [255,255,255];
  const colors = [];
  const { comps } = labelComponents(regions, W, H);
  for (const c of comps) {
    const { x0, x1, y0, y1 } = c;
    const w = x1-x0+1, h = y1-y0+1, density = c.n/(w*h);
    // Ignore a small solid obstruction only if it meets both frame edges.
    if ((x0 === 0 || x1 === W-1) && (y0 === 0 || y1 === H-1) &&
        w < W*0.2 && h < H*0.12 && density > 0.72 && c.n > N*0.0003) {
      for (const i of c.px) { mask[i] = dmap[i] = 0; delta[i] = 0; }
      continue;
    }
    if (w < W*0.075 || h < H*0.025 || density < 0.52 || c.n > N*0.22) continue;
    // Verify all four corners before replacing a region with a rectangle.
    const corners = [0,0,0,0];
    for (const i of c.px) {
      const x = (i%W-x0)/w, y = (Math.floor(i/W)-y0)/h;
      if ((x<0.12 || x>0.88) && (y<0.18 || y>0.82)) corners[+(x>0.5)+2*(y>0.5)]++;
    }
    if (corners.filter(n => n >= w*h*0.003).length < 3) continue;
    const samples = [[],[],[]], depths = [];
    const intensity = i => lum(data[i*4],data[i*4+1],data[i*4+2]);
    for (let y = y0+5; y <= y1-5; y+=2) for (let x = x0+5; x <= x1-5; x+=2) {
      const i = y*W+x;
      depths.push(intensity(i));
      for (let ch=0; ch<3; ch++) samples[ch].push(prep.gbg[ch]-data[i*4+ch]);
    }
    if (!depths.length) continue;
    const median = a => a.sort((a,b)=>a-b)[a.length>>1];
    const depth = median(depths), tint = samples.map(median);
    if (depth < lum(...prep.gbg) - range*0.8 || Math.max(...tint)-Math.min(...tint) < 9 ||
        depths.filter(d => Math.abs(d-depth)<9).length < depths.length*0.55) continue;
    const candidate = tint.map(d => clamp(255-d*1.65, 70, 255));
    const fill = colors.find(c => cdist(c, candidate) < 20) || candidate;
    if (fill === candidate) colors.push(fill);
    const span = Math.max(22, depth - depths[Math.floor(depths.length*0.055)]);
    const inset = Math.min(12, Math.floor(h*0.16));
    const border = fill.map(v => v*0.56);
    for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
      const i = y*W+x, edge = Math.min(x-x0,x1-x,y-y0,y1-y);
      paint(i, edge < inset ? 0 : depth-intensity(i), span, edge<2 ? border : fill);
      delta[i] = NaN;
    }
  }
  // Estimate stroke strength in overlapping neighbourhoods. Light falloff
  // near the lower edge otherwise makes small print fade into the paper.
  const size = 64, cols = Math.ceil(W/size), rows = Math.ceil(H/size);
  const local = new Float32Array(cols*rows);
  for (let by=0; by<rows; by++) for (let bx=0; bx<cols; bx++) {
    levels.fill(0);
    for (let y=Math.max(0,by*size-32); y<Math.min(H,by*size+96); y+=2)
      for (let x=Math.max(0,bx*size-32); x<Math.min(W,bx*size+96); x+=2) {
        const d = delta[y*W+x];
        if (d>0) levels[Math.round(d)]++;
      }
    let peak = range, count = 0;
    while (peak>range*0.62 && (count+=levels[peak])<40) peak--;
    local[by*cols+bx] = peak;
  }
  for (let i=0; i<N; i++) {
    if (Number.isNaN(delta[i])) continue;
    const k = i*4, j = i*3;
    // Retain coloured strokes when the original ink is distinctly chromatic.
    const spread = Math.max(data[k],data[k+1],data[k+2])-Math.min(data[k],data[k+1],data[k+2]);
    if (spread > 45 && dmap[i] > 28 && delta[i] < dmap[i]*0.75) {
      const ink = white.map((v,ch) => clamp(v-(bg[j+ch]-data[k+ch])*255/range,0,255));
      paint(i, dmap[i], range, white, ink);
    } else {
      const fx = Math.max(0,(i%W)/size-0.5), fy = Math.max(0,Math.floor(i/W)/size-0.5);
      const x = Math.floor(fx), y = Math.floor(fy);
      const row = r => local[r*cols+x]*(1-fx+x)+local[r*cols+Math.min(cols-1,x+1)]*(fx-x);
      const strength = row(y)*(1-fy+y)+row(Math.min(rows-1,y+1))*(fy-y);
      paint(i, delta[i], strength, white);
    }
  }
  return out;
}

function cleanModel(prep) {
  if (prep._clean) return prep._clean;
  const { W, H, flat, dmap, T, mask, bg, gbg, bgColor } = prep;
  const N = W * H, lo = T * 0.3, hi = T * 0.75;
  // globally graded colour: raw camera colour scaled by the white balance factor
  const G = new Uint8ClampedArray(N * 3);
  const gain = [0, 1, 2].map((ch) => (bgColor[ch] || 255) / Math.max(1, gbg[ch]));
  for (let i = 0; i < N; i++) for (let ch = 0; ch < 3; ch++) G[i * 3 + ch] = (flat[i * 4 + ch] * bg[i * 3 + ch] / 255) * gain[ch];
  const LG = (i) => lum(G[i * 3], G[i * 3 + 1], G[i * 3 + 2]);

  // ---- fills: light, uniform, tinted 6px blocks, joined across the text inside them
  const q = 6, gw = Math.ceil(W / q), gh = Math.ceil(H / q), GN = gw * gh;
  const fillB = new Uint8Array(GN), bmean = new Float32Array(GN * 3);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let n = 0; const s = [0, 0, 0], s2 = [0, 0, 0];
    for (let y = by * q; y < Math.min(H, by * q + q); y++) for (let x = bx * q; x < Math.min(W, bx * q + q); x++) {
      const i = y * W + x; n++;
      for (let ch = 0; ch < 3; ch++) { const v = G[i * 3 + ch]; s[ch] += v; s2[ch] += v * v; }
    }
    const m = s.map((v) => v / n), sd = Math.sqrt(s2.reduce((acc, v, ch) => acc + v / n - m[ch] * m[ch], 0) / 3);
    const L = lum(...m), ch = Math.max(...m) - Math.min(...m);
    const bi = by * gw + bx; bmean.set(m, bi * 3);
    fillB[bi] = ch > 32 && L > 120 && sd < 16 ? 1 : 0;
  }
  const closed = morph(morph(fillB, gw, gh, 2, true), gw, gh, 2, false);
  const { lab: flab, comps: fcomps } = labelComponents(closed, gw, gh);
  const minBlocks = Math.max(40, (GN * 0.0012) | 0);
  const fills = [null];
  for (const c of fcomps) {
    let u = 0; const rs = [], gs = [], bs = [];
    for (const bi of c.px) if (fillB[bi]) { u++; rs.push(bmean[bi * 3]); gs.push(bmean[bi * 3 + 1]); bs.push(bmean[bi * 3 + 2]); }
    if (c.n < minBlocks || u < c.n * 0.4) { fills.push(null); continue; }
    const med = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
    fills.push([med(rs), med(gs), med(bs)]);
  }
  // per pixel background, with pixel-accurate edges against the paper
  const bgIdx = new Int32Array(N); // 0 = paper
  const near = (i, f, t) => Math.hypot(G[i * 3] - f[0], G[i * 3 + 1] - f[1], G[i * 3 + 2] - f[2]) < t;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, bx = (x / q) | 0, by = (y / q) | 0, R = flab[by * gw + bx];
    let rim = !fills[R];
    if (!rim) for (let dy = -1; dy <= 1 && !rim; dy++) for (let dx = -1; dx <= 1 && !rim; dx++) {
      const nx = bx + dx, ny = by + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || flab[ny * gw + nx] !== R) rim = true;
    }
    if (!rim) { bgIdx[i] = R; continue; }
    // rim: decide by the pixel itself
    let best = 0;
    for (let dy = -1; dy <= 1 && !best; dy++) for (let dx = -1; dx <= 1 && !best; dx++) {
      const nx = bx + dx, ny = by + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      const r = flab[ny * gw + nx]; if (fills[r] && near(i, fills[r], 48)) best = r;
    }
    bgIdx[i] = best;
  }

  // ---- ink: on paper by the ink map, on a fill by how much darker than the fill it is
  const alpha = new Float32Array(N), inkM = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let a;
    if (bgIdx[i]) { const d = lum(...fills[bgIdx[i]]) - LG(i); a = clamp((d - 8) / 30, 0, 1); }
    else { const d = dmap[i]; a = d <= lo ? 0 : d >= hi ? 1 : (d - lo) / (hi - lo); }
    alpha[i] = a; inkM[i] = a >= 0.6 ? 1 : 0;
  }
  const { lab, comps } = labelComponents(inkM, W, H);
  // ink colour per pixel: flattened colour on paper (3x3 mean over ink, to calm sensor noise)
  const C = new Float32Array(N * 3), core = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!inkM[i] || bgIdx[i]) continue;
    core[i] = alpha[i] >= 0.95 ? 1 : 0;
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx; if (!inkM[j] || bgIdx[j]) continue;
      r += flat[j * 4]; g += flat[j * 4 + 1]; b += flat[j * 4 + 2]; n++;
    }
    C[i * 3] = r / n; C[i * 3 + 1] = g / n; C[i * 3 + 2] = b / n;
  }
  // Hue decides the colour; lightness counts less (thin strokes photograph lighter).
  const hd = (a, b) => {
    const La = lum(...a), Lb = lum(...b);
    const ca = [a[0] - La, a[1] - La, a[2] - La], cb = [b[0] - Lb, b[1] - Lb, b[2] - Lb];
    // two washed-out, nearly grey inks are the same ink: their hue is mostly noise
    const k = Math.hypot(...ca) < 28 && Math.hypot(...cb) < 28 ? 0.35 : 1;
    return Math.hypot((ca[0] - cb[0]) * k, (ca[1] - cb[1]) * k, (ca[2] - cb[2]) * k, (La - Lb) * 0.35);
  };
  // palette from ink on paper: a weighted colour histogram, merged heaviest first
  const hb = new Float64Array(4096 * 4);
  for (let i = 0; i < N; i++) {
    if (!core[i]) continue;
    const r = C[i * 3], g = C[i * 3 + 1], b = C[i * 3 + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    hb[k * 4] += r; hb[k * 4 + 1] += g; hb[k * 4 + 2] += b; hb[k * 4 + 3]++;
  }
  const bins = [];
  for (let k = 0; k < 4096; k++) if (hb[k * 4 + 3]) { const n = hb[k * 4 + 3]; bins.push({ c: [hb[k * 4] / n, hb[k * 4 + 1] / n, hb[k * 4 + 2] / n], w: n }); }
  bins.sort((a, b) => b.w - a.w);
  let pal = [];
  for (const it of bins) {
    let best = null, bd = 1e9;
    for (const p of pal) { const d = hd(p.c, it.c); if (d < bd) { bd = d; best = p; } }
    if (best && bd < 30) { best.s = best.s.map((v, j) => v + it.c[j] * it.w); best.n += it.w; best.c = best.s.map((v) => v / best.n); }
    else pal.push({ c: [...it.c], s: it.c.map((v) => v * it.w), n: it.w });
  }
  const total = pal.reduce((t, p) => t + p.n, 0);
  if (pal.some((p) => p.n > total * 0.01)) pal = pal.filter((p) => p.n > total * 0.01);
  if (!pal.length) pal = [{ c: [60, 60, 60], n: 1 }];
  // projectors and cameras wash ink out: deepen it and restore some saturation
  for (const p of pal) {
    const c = p.c, L = lum(...c), ch = Math.max(...c) - Math.min(...c);
    // a gamma of 3 on lightness: washed-out ink becomes solid, dark ink stays dark
    const Lt = clamp(255 * Math.pow(L / 255, 3), 24, 200);
    const sat = ch < 8 ? 0 : 1.6;
    p.out = c.map((v) => clamp(Lt + (v - L) * sat, 0, 255));
  }
  const nearest = (c) => { let bi = 0, bd = 1e9; pal.forEach((p, j) => { const d = hd(p.c, c); if (d < bd) { bd = d; bi = j; } }); return bi; };
  const main = pal.reduce((m, p, j) => (p.n > pal[m].n ? j : m), 0);
  // one colour per stroke when one colour clearly owns it (letters, arrows); per pixel otherwise (touching pie slices)
  const pix = new Int16Array(N).fill(-1);
  const cnt = new Uint32Array(pal.length);
  for (const c of comps) {
    let onFill = 0; for (const i of c.px) if (bgIdx[i]) onFill++;
    if (onFill > c.n * 0.5) { for (const i of c.px) pix[i] = main; continue; } // text on a box: the slide's main ink
    cnt.fill(0); let n = 0;
    for (const i of c.px) if (!bgIdx[i]) { const j = nearest([C[i * 3], C[i * 3 + 1], C[i * 3 + 2]]); pix[i] = j; if (core[i] || c.n <= 12) { cnt[j]++; n++; } }
    let top = 0; for (let j = 1; j < pal.length; j++) if (cnt[j] > cnt[top]) top = j;
    if (!n || cnt[top] >= n * 0.8) for (const i of c.px) pix[i] = top;
    else for (const i of c.px) if (pix[i] < 0) pix[i] = top;
  }
  prep._clean = { bgIdx, fills, pix, pal, alpha };
  return prep._clean;
}

export function renderClean(prep, mode = 'clean') {
  const { W, H, flat, dmap, T, polarity } = prep;
  const N = W * H, out = new ImageData(W, H), o = out.data;
  if (mode === 'mono') { o.set(prep.ocr.data); return out; }
  if (mode === 'photo' || polarity === 'dark') {
    for (let i = 0; i < N; i++) {
      const k = i * 4;
      o[k] = flat[k]; o[k + 1] = flat[k + 1]; o[k + 2] = flat[k + 2]; o[k + 3] = 255;
      if (polarity === 'dark' && mode === 'clean') {
        // chalkboard: flatten the board, stretch the chalk
        const b = prep.bg; for (let ch = 0; ch < 3; ch++) o[k + ch] = clamp((flat[k + ch] - b[i * 3 + ch]) * 1.6 + 30, 0, 255);
      }
    }
    return out;
  }
  if (prep.projection) return prep.projection;
  const { bgIdx, fills, pix, pal, alpha } = cleanModel(prep);
  const paper = [255, 255, 255];
  for (let i = 0; i < N; i++) {
    const k = i * 4, base = bgIdx[i] ? fills[bgIdx[i]] : paper;
    const a = alpha[i];
    let ink = null;
    if (a > 0) {
      if (pix[i] >= 0) ink = pal[pix[i]].out;
      else {
        // anti-aliased edge outside the stroke mask: borrow a neighbouring stroke's colour
        const x = i % W, y = (i / W) | 0;
        for (let r = 1; r <= 2 && !ink; r++) for (let dy = -r; dy <= r && !ink; dy++) for (let dx = -r; dx <= r && !ink; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = pix[ny * W + nx]; if (j >= 0) ink = pal[j].out;
        }
        if (!ink) ink = pal[0].out;
      }
    }
    for (let ch = 0; ch < 3; ch++) o[k + ch] = ink ? base[ch] * (1 - a) + ink[ch] * a : base[ch];
    o[k + 3] = 255;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Deskew: angle of the text lines after the perspective warp          */
/* ------------------------------------------------------------------ */

// Returns the slope angle (radians) of the text lines: positive when lines fall to the right.
// Projection-profile skew of the ink points (xs, ys centred), searched in [-lim, lim] degrees.
function skewOf(xs, ys, H, lim = 6) {
  const n = xs.length; if (n < 200) return null;
  const size = Math.ceil(H * 1.6) + 4, off = size / 2;
  const bins = new Float64Array(size);
  const score = (a) => {
    bins.fill(0);
    const s = Math.sin(a), c = Math.cos(a);
    for (let i = 0; i < n; i++) bins[Math.round(ys[i] * c - xs[i] * s + off)]++;
    let v = 0; for (let i = 0; i < size; i++) v += bins[i] * bins[i];
    return v;
  };
  const deg = Math.PI / 180;
  let best = 0, bs = score(0);
  for (let a = -lim; a <= lim; a += 0.25) { const v = score(a * deg); if (v > bs) { bs = v; best = a; } }
  let fine = best;
  for (let a = best - 0.3; a <= best + 0.3; a += 0.05) { const v = score(a * deg); if (v > bs) { bs = v; fine = a; } }
  return fine * deg;
}

// Mask of letter-sized ink only: bars, pies, arrows and frames would tilt the line estimate.
function textMask(prep) {
  if (prep._tmask) return prep._tmask;
  const { W, H, mask } = prep;
  const { comps } = labelComponents(mask, W, H);
  const hs = comps.filter((c) => c.n > 15).map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
  const med = hs.length ? hs[hs.length >> 1] : 20;
  const tm = new Uint8Array(W * H);
  for (const c of comps) {
    const h = c.y1 - c.y0 + 1, w = c.x1 - c.x0 + 1;
    if (c.n < 8 || h > med * 2.6 || w > med * 6) continue;
    const fill = c.n / (w * h);
    if (fill > 0.85 && w > med * 1.5) continue; // solid blocks
    for (const i of c.px) tm[i] = 1;
  }
  prep._tmask = tm;
  return tm;
}

function inkPoints(prep, y0 = 0, y1 = prep.H) {
  const { W, H } = prep;
  const mask = textMask(prep);
  const xs = [], ys = [];
  // every row, every few columns: sampling rows on a grid would alias with the 1px profile bins
  // and make 0° win every time
  const step = Math.max(1, Math.round((W * H) / 400000));
  for (let y = y0; y < y1; y++) for (let x = (y * 7) % step; x < W; x += step) if (mask[y * W + x]) { xs.push(x - W / 2); ys.push(y - H / 2); }
  return { xs, ys };
}

export function estimateSkew(prep) {
  const { xs, ys } = inkPoints(prep);
  return skewOf(xs, ys, prep.H) ?? 0;
}

// Skew per horizontal band: [{ y (centre of its ink, from the image centre), angle, n }]
export function bandSkews(prep, nb = 5) {
  const { H } = prep, out = [];
  for (let k = 0; k < nb; k++) {
    const y0 = Math.round((k * H) / nb), y1 = Math.round(((k + 1) * H) / nb);
    const { xs, ys } = inkPoints(prep, y0, y1);
    const a = skewOf(xs, ys, H, 8);
    if (a == null) continue;
    out.push({ y: ys.reduce((t, v) => t + v, 0) / ys.length, angle: a, n: xs.length });
  }
  return out;
}

// Residual perspective from the text lines: the line angle changes with height when the
// corners were a little off (keystone). Fits angle(y) = a + b*y over horizontal bands and returns
// the source quad whose warp makes every text line horizontal. null when there is too little text.
export function straightenQuad(prep, quad) {
  const { W, H } = prep;
  const bands = bandSkews(prep, 6);
  if (bands.length < 2 || bands.reduce((t, z) => t + z.n, 0) < 2000) {
    const a = estimateSkew(prep); return Math.abs(a) < 0.05 * Math.PI / 180 ? null : rotateQuad(quad, W, H, a);
  }
  // weighted least squares of tan(angle) on y, twice: the second time without bands that disagree
  const fit = (bs) => {
    let sw = 0, sy = 0, sm = 0, syy = 0, sym = 0;
    for (const z of bs) { const w = z.n, m = Math.tan(z.angle); sw += w; sy += w * z.y; sm += w * m; syy += w * z.y * z.y; sym += w * z.y * m; }
    const den = sw * syy - sy * sy;
    let b = bs.length >= 3 && Math.abs(den) > 1e-9 ? (sw * sym - sy * sm) / den : 0;
    b = clamp(b, -0.1 / H, 0.1 / H); // keep it physical: at most ~6° of change from top to bottom
    return { a: (sm - b * sy) / sw, b };
  };
  let f = fit(bands);
  const kept = bands.filter((z) => Math.abs(Math.atan(f.a + f.b * z.y) - z.angle) < 0.6 * Math.PI / 180);
  if (kept.length >= 2 && kept.length < bands.length) f = fit(kept);
  if (kept.length < 2) f = { a: Math.tan(estimateSkew(prep)), b: 0 };
  const { a, b } = f;
  const slope = (y) => a + b * y; // tan(angle) of the text line through height y (centred)
  if (Math.abs(slope(-H / 2)) < 0.0009 && Math.abs(slope(H / 2)) < 0.0009) return null; // under 0.05°
  // the top and bottom edges follow the lines; left and right stay vertical
  const yt = -H / 2, yb = H / 2, mt = slope(yt), mb = slope(yb);
  const pts = [[-W / 2, yt - mt * W / 2], [W / 2, yt + mt * W / 2], [W / 2, yb + mb * W / 2], [-W / 2, yb - mb * W / 2]]
    .map(([x, y]) => [x + W / 2, y + H / 2]);
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], quad);
  return pts.map(([px, py]) => {
    const z = Hm[6] * px + Hm[7] * py + Hm[8];
    return [(Hm[0] * px + Hm[1] * py + Hm[2]) / z, (Hm[3] * px + Hm[4] * py + Hm[5]) / z];
  });
}

// New source quad whose warp shows the same slide turned by `angle` (lines become horizontal).
export function rotateQuad(quad, W, H, angle) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], quad);
  const c = Math.cos(angle), s = Math.sin(angle), cx = W / 2, cy = H / 2;
  return [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => {
    const dx = x - cx, dy = y - cy;
    const px = cx + dx * c - dy * s, py = cy + dx * s + dy * c;
    const z = Hm[6] * px + Hm[7] * py + Hm[8];
    return [(Hm[0] * px + Hm[1] * py + Hm[2]) / z, (Hm[3] * px + Hm[4] * py + Hm[5]) / z];
  });
}
