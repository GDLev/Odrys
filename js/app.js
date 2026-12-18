import { translate, initLanguage } from './language.js';
import { detectQuad, outputSize, warp, prepare, analyse, renderClean, estimateSkew, straightenQuad } from './vision.js';
import { recognise, recogniseRegion, warmUp } from './ocr.js';
import { buildSVG } from './svg.js';

export function mountOdrys(container) {
  const $ = (s, r = container) => r.querySelector(s);
  const $$ = (s, r = container) => [...r.querySelectorAll(s)];
  const controller = new AbortController();
  const { signal } = controller;
  const observers = [];

  function on(target, event, listener, options) {
    target.addEventListener(event, listener, { ...options, signal });
  }

  function observe(target, listener) {
    const observer = new ResizeObserver(listener);
    observer.observe(target);
    observers.push(observer);
  }
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  const state = { mode: 'image', filter: 'clean', font: 'sans', src: null, quad: null, aspect: 'auto', scene: null, hidden: new Set(), photo: null, busy: false, ocrReady: false };

  /* ------------------------------------------------------------ helpers */
  let toastT;
  function toast(msg, err = false) {
    if (signal.aborted) return;
    const t = $('#toast'); t.textContent = translate(msg); t.classList.toggle('is-error', err); t.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), err ? 5000 : 2200);
  }
  async function copy(text, msg = 'Copied') {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(msg); } catch { toast('Could not copy to the clipboard.', true); }
      ta.remove();
    }
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const stamp = () => { const d = new Date(), p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

  const shortcut = $('.drop__hint kbd');
  if (/Mac|iPhone|iPad/.test(navigator.platform)) shortcut.textContent = '⌘';

  function setView(v) {
    if (signal.aborted) return;
    const update = () => {
      if (signal.aborted) return;
      root.dataset.view = v;
      window.scrollTo({ top: 0 });
      if (v === 'crop') { layoutCrop(); placeAspect(); }
      if (v === 'result') { placeFilter(); fitTextLayer(); }
      const h = $(`.view--${v} h2, .view--${v} h1`);
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      else if (v === 'camera') $('[data-action="shoot"]').focus();
    };
    if (reduced.matches || !document.startViewTransition || v === root.dataset.view) return update();
    return document.startViewTransition(update).updateCallbackDone;
  }

  const menu = $('#moreMenu'), more = $('[popovertarget="moreMenu"]');
  function positionMenu() {
    const { top, right } = more.getBoundingClientRect();
    const gap = 8;
    menu.style.bottom = (innerHeight - top + gap) + 'px';
    menu.style.right = Math.max(12, Math.min(innerWidth - right, innerWidth - 294)) + 'px';
    menu.style.maxHeight = Math.max(0, top - gap - 12) + 'px';
  }
  on(menu, 'beforetoggle', e => {
    if (e.newState === 'open') positionMenu();
  });
  for (const event of ['scroll', 'resize']) on(window, event, () => {
    if (menu.matches(':popover-open')) positionMenu();
  }, { passive: true });

  /* ------------------------------------------------------------ segmented controls */
  function initSeg(seg, onPick) {
    const btns = $$('button', seg), ind = $('.seg__ind', seg);
    const place = () => {
      const b = btns.find((x) => x.getAttribute('aria-checked') === 'true'); if (!b || !b.offsetWidth) return;
      const jump = !parseFloat(ind.style.width);
      if (jump) ind.style.transition = 'none';
      ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`;
      if (jump) { ind.offsetWidth; ind.style.transition = ''; }
    };
    btns.forEach((b, i) => {
      b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1;
      on(b, 'click', () => {
        btns.forEach((x) => { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
        place(); onPick(b);
      });
      on(b, 'keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
        e.preventDefault(); const n = btns[(i + d + btns.length) % btns.length]; n.focus(); n.click();
      });
    });
    observe(seg, place);
    return place;
  }
  const placeAspect = initSeg($('#aspect'), (b) => { state.aspect = b.dataset.aspect; });

  /* ------------------------------------------------------------ input */
  async function loadBlob(blob) {
    const heic = /heic|heif/i.test(blob?.type) || /\.hei[cf]$/i.test(blob?.name);
    if (!blob || (!heic && !/^image\//.test(blob.type || 'image/'))) { toast('Please choose an image file.', true); return; }
    let bmp;
    try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
    catch {
      try {
        if (heic) {
          toast('Opening HEIC photo…');
          const { heicTo } = await import('heic-to');
          bmp = await heicTo({ blob, type: 'bitmap' });
        } else {
          const url = URL.createObjectURL(blob);
          try { bmp = new Image(); bmp.src = url; await bmp.decode(); }
          finally { URL.revokeObjectURL(url); }
        }
      } catch (e) {
        console.error(e);
        toast('Could not open this photo. Try a JPG or PNG file.', true);
        return;
      }
    }
    if (signal.aborted) { bmp.close?.(); return; }
    const iw = bmp.width, ih = bmp.height, s = Math.min(1, 3200 / Math.max(iw, ih));
    const c = document.createElement('canvas'); c.width = Math.round(iw * s); c.height = Math.round(ih * s);
    c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    state.src = c;
    state.quad = detectQuad(c);
    await setView('crop');
    warmUp().then(() => (state.ocrReady = true)).catch(() => {});
  }

  const fileInput = $('#fileInput'), camInput = $('#cameraInput');
  on(fileInput, 'change', () => { if (fileInput.files[0]) loadBlob(fileInput.files[0]); fileInput.value = ''; });
  on(camInput, 'change', () => { if (camInput.files[0]) loadBlob(camInput.files[0]); camInput.value = ''; });

  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach((t) => on(document, t, (e) => { if (root.dataset.view !== 'start') return; e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => on(document, t, (e) => { if (t === 'dragleave' && e.relatedTarget) return; drop.classList.remove('is-over'); }));
  on(document, 'drop', (e) => { if (root.dataset.view !== 'start') return; e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadBlob(f); });
  on(document, 'paste', (e) => {
    if (root.dataset.view !== 'start') return;
    const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (it) { e.preventDefault(); loadBlob(it.getAsFile()); }
  });

  /* ------------------------------------------------------------ camera */
  let stream = null;
  const video = $('#video');
  async function openCamera() {
    const coarse = matchMedia('(pointer: coarse)').matches;
    if (coarse || !navigator.mediaDevices?.getUserMedia) { camInput.click(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
      if (signal.aborted) { closeCamera(); return; }
      video.srcObject = stream; setView('camera');
    } catch (e) {
      toast(e.name === 'NotAllowedError' ? 'Camera access denied. Choose a photo instead.' : 'Camera unavailable. Choose a photo instead.', true);
    }
  }
  function closeCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
  function shoot() {
    if (!video.videoWidth) return;
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    closeCamera();
    c.toBlob((b) => loadBlob(b), 'image/jpeg', 0.92);
  }

  /* ------------------------------------------------------------ crop editor */
  const stage = $('#stage'), cropCanvas = $('#cropCanvas'), overlay = $('#cropOverlay'), handlesEl = $('#handles'), loupe = $('#loupe');
  const crop = { scale: 1, dw: 0, dh: 0 };
  const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner'];

  function layoutCrop() {
    if (!state.src || root.dataset.view !== 'crop') return;
    const { width: iw, height: ih } = state.src;
    const wrap = $('.crop');
    const maxW = wrap.clientWidth - parseFloat(getComputedStyle(wrap).paddingLeft) - parseFloat(getComputedStyle(wrap).paddingRight);
    const used = $('.bar').offsetHeight + $('.crop__head').offsetHeight + $('.crop__tools').offsetHeight + (innerWidth < 768 ? 156 : 140);
    const maxH = Math.max(240, innerHeight - used);
    const s = Math.min(maxW / iw, maxH / ih);
    crop.scale = s; crop.dw = Math.round(iw * s); crop.dh = Math.round(ih * s);
    const dpr = Math.min(2, devicePixelRatio || 1);
    cropCanvas.width = crop.dw * dpr; cropCanvas.height = crop.dh * dpr;
    cropCanvas.style.width = crop.dw + 'px'; cropCanvas.style.height = crop.dh + 'px';
    stage.style.width = crop.dw + 'px'; stage.style.height = crop.dh + 'px';
    const g = cropCanvas.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(state.src, 0, 0, cropCanvas.width, cropCanvas.height);
    overlay.setAttribute('viewBox', `0 0 ${crop.dw} ${crop.dh}`);
    if (!handlesEl.children.length) {
      NAMES.forEach((n, i) => {
        const b = document.createElement('button');
        b.className = 'handle'; b.type = 'button'; b.setAttribute('aria-label', translate(n)); b.dataset.i = i;
        handlesEl.appendChild(b); bindHandle(b, i);
      });
    }
    drawOverlay();
  }
  on(window, 'resize', () => { layoutCrop(); });

  let cornerFrame;
  function moveCorners(target) {
    cancelAnimationFrame(cornerFrame);
    const from = state.quad, start = performance.now();
    state.quad = target;
    function tick(now) {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, now - start) / 280);
      drawOverlay(target.map((point,i) => point.map((v,j) => v + (from[i][j]-v)*(1-t)**3)));
      if (t < 1) cornerFrame = requestAnimationFrame(tick);
    }
    tick(start);
  }

  function drawOverlay(points = state.quad) {
    const s = crop.scale, q = points.map(([x, y]) => [x * s, y * s]);
    const poly = q.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    let grid = '';
    for (const t of [1 / 3, 2 / 3]) {
      const a = lerp(q[0], q[1], t), b = lerp(q[3], q[2], t), c = lerp(q[0], q[3], t), d = lerp(q[1], q[2], t);
      grid += `<line class="crop-grid" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><line class="crop-grid" x1="${c[0]}" y1="${c[1]}" x2="${d[0]}" y2="${d[1]}"/>`;
    }
    overlay.innerHTML = `<path class="shade" d="M0 0H${crop.dw}V${crop.dh}H0Z M${q.map((p) => p.join(' ')).join(' L')}Z"/>${grid}<polygon class="edge" points="${poly}"/>`;
    $$('.handle', handlesEl).forEach((h, i) => { h.style.left = q[i][0] + 'px'; h.style.top = q[i][1] + 'px'; });
  }

  function setPoint(i, dx, dy) {
    const { width: iw, height: ih } = state.src;
    state.quad[i] = [Math.min(iw, Math.max(0, dx / crop.scale)), Math.min(ih, Math.max(0, dy / crop.scale))];
    drawOverlay();
  }

  function showLoupe(i) {
    const [x, y] = state.quad[i];
    const L = 240, zoom = 3, r = L / 2 / (zoom * crop.scale) / (Math.min(2, devicePixelRatio || 1) / 2);
    const g = loupe.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, L, L);
    g.drawImage(state.src, x - r, y - r, 2 * r, 2 * r, 0, 0, L, L);
    g.strokeStyle = '#d0106f'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(L / 2, L / 2 - 22); g.lineTo(L / 2, L / 2 + 22); g.moveTo(L / 2 - 22, L / 2); g.lineTo(L / 2 + 22, L / 2); g.stroke();
    const left = x * crop.scale < crop.dw / 2;
    loupe.style.left = left ? `${crop.dw - 132}px` : '12px';
    loupe.style.top = '12px';
    loupe.classList.add('is-on');
  }

  function bindHandle(b, i) {
    let off = [0, 0];
    on(b, 'pointerdown', (e) => {
      cancelAnimationFrame(cornerFrame);
      e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('is-drag');
      const r = stage.getBoundingClientRect();
      off = [e.clientX - r.left - state.quad[i][0] * crop.scale, e.clientY - r.top - state.quad[i][1] * crop.scale];
      showLoupe(i);
    });
    on(b, 'pointermove', (e) => {
      if (!b.hasPointerCapture(e.pointerId)) return;
      const r = stage.getBoundingClientRect();
      setPoint(i, e.clientX - r.left - off[0], e.clientY - r.top - off[1]); showLoupe(i);
    });
    const end = () => { b.classList.remove('is-drag'); loupe.classList.remove('is-on'); };
    on(b, 'pointerup', end); on(b, 'pointercancel', end);
    on(b, 'keydown', (e) => {
      const st = e.shiftKey ? 10 : 2;
      const m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (!m) return; e.preventDefault(); cancelAnimationFrame(cornerFrame);
      setPoint(i, state.quad[i][0] * crop.scale + m[0], state.quad[i][1] * crop.scale + m[1]);
    });
  }

  /* ------------------------------------------------------------ analysis */
  observe($('.work__img'), ([entry]) => {
    entry.target.style.setProperty('--w', entry.contentRect.width + 'px');
  });
  const STEPS = ['warp', 'clean', 'load', 'read', 'shapes', 'reread', 'charts'];
  const WEIGHT = { warp: 0.05, clean: 0.07, load: 0.14, read: 0.4, shapes: 0.14, reread: 0.14, charts: 0.06 };
  function step(name, p = 0) {
    if (signal.aborted) return;
    const idx = STEPS.indexOf(name);
    $$('#steps li').forEach((li) => {
      const k = STEPS.indexOf(li.dataset.step);
      const finished = name === 'charts' && p >= 1;
      li.classList.toggle('is-done', k < idx || finished);
      li.classList.toggle('is-active', k === idx && !finished);
    });
    let total = 0;
    for (const s of STEPS) { if (s === name) { total += WEIGHT[s] * Math.min(1, p); break; } total += WEIGHT[s]; }
    $('#meter').style.transform = `scaleX(${total.toFixed(3)})`;
  }
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  async function run() {
    if (signal.aborted || state.busy) return; state.busy = true;
    $$('#steps li').forEach((li) => li.classList.remove('is-done', 'is-active', 'is-skip'));
    if (state.ocrReady) $('#steps [data-step="load"]').classList.add('is-skip');
    try {
      step('warp');
      const aspect = state.aspect === 'auto' ? null : parseFloat(state.aspect);
      const [W, H] = outputSize(state.quad, aspect);
      // Show the selected region immediately, before the full deskew pass.
      const wc = $('#workCanvas');
      wc.width = W; wc.height = H;
      let img = warp(state.src, state.quad, W, H);
      wc.getContext('2d').putImageData(img, 0, 0);
      await setView('work');
      await frame();
      if (signal.aborted) return;
      // deskew: text lines run parallel to the top and bottom edges
      // and stay parallel down the whole slide (residual perspective is corrected too)
      for (let pass = 0; pass < 3; pass++) {
        const q = straightenQuad(prepare(img, { geometryOnly: true }), state.quad);
        if (!q) break;
        state.quad = q;
        img = warp(state.src, state.quad, W, H);
      }
      wc.getContext('2d').putImageData(img, 0, 0);
      state.photo = wc.toDataURL('image/jpeg', 0.82);
      step('clean'); await frame();
      const prep = prepare(img); state.prep = prep; state.skew = estimateSkew(prep);
      if (prep.whiteBalanced) {
        // the comparison photo gets the same white balance as the vectors
        const wb = new ImageData(new Uint8ClampedArray(prep.flat), W, H);
        wc.getContext('2d').putImageData(wb, 0, 0);
        state.photo = wc.toDataURL('image/jpeg', 0.82);
      }
      const oc = document.createElement('canvas'); oc.width = W; oc.height = H; oc.getContext('2d').putImageData(prep.ocr, 0, 0);
      step(state.ocrReady ? 'read' : 'load'); await frame();
      let ocr;
      try {
        ocr = await recognise(oc, (kind, p) => step(kind === 'read' ? 'read' : 'load', p));
        state.ocrReady = true;
      } catch (error) {
        console.warn(error);
        state.ocrReady = false;
        ocr = { lines: [], text: '' };
        toast('Text recognition unavailable. You can still copy or download the image.', true);
      }
      if (signal.aborted) return;
      state.lastOcr = ocr;
      step('shapes'); await frame();
      const scene = await analyse(prep, ocr, (k, p) => step(k, p), state.ocrReady ? (r) => recogniseRegion(oc, r) : null);
      if (signal.aborted) return;
      step('charts', 1); await frame();
      // OCR may return the right-hand box first when a baseline differs by a pixel.
      if (prep.projection) {
        scene.texts.sort((a,b) => a.baseline - b.baseline);
        for (let i=0; i<scene.texts.length;) {
          const first = scene.texts[i];
          let end = i+1;
          while (end < scene.texts.length && scene.texts[end].baseline-first.baseline < first.fontSize*0.4) end++;
          const row = scene.texts.slice(i,end).sort((a,b) => a.x-b.x);
          scene.texts.splice(i, row.length, ...row);
          i = end;
        }
      }
      state.scene = scene; state.hidden = new Set();
      if (root.dataset.view === 'work') await showResult();
    } catch (e) {
      console.error(e);
      toast('Could not process the photo. Check the corners and try again.', true);
      await setView('crop');
    } finally { state.busy = false; }
  }

  /* ------------------------------------------------------------ result */
  const exportSVG = () => buildSVG(state.scene, { font: state.font, hidden: state.hidden });

  function allText() {
    const paras = new Map();
    for (const t of state.scene.texts) { if (!paras.has(t.para)) paras.set(t.para, []); paras.get(t.para).push(t); }
    return [...paras.values()].map((ls) => ls.map((l) => l.text).join('\n')).join('\n\n');
  }

  /* clean raster + selectable text layer */
  const sheet = $('#sheet'), cleanCanvas = $('#cleanCanvas'), textLayer = $('#textLayer');
  function drawClean() {
    const img = renderClean(state.prep, state.filter);
    cleanCanvas.width = img.width; cleanCanvas.height = img.height;
    cleanCanvas.getContext('2d').putImageData(img, 0, 0);
  }
  function renderTextLayer() {
    const { width: W, height: H } = state.scene;
    textLayer.innerHTML = '';
    for (const t of state.scene.texts) {
      if (!t.text.trim()) continue;
      const sp = document.createElement('span');
      sp.textContent = t.text;
      sp.dataset.w = t.w / W;
      sp.style.left = (t.x / W) * 100 + '%';
      sp.style.top = ((t.baseline - t.fontSize * 0.86) / H) * 100 + '%';
      sp.style.fontSize = (t.fontSize / W) * 100 + 'cqw';
      textLayer.append(sp);
      textLayer.append(document.createTextNode('\n'));
    }
    fitTextLayer();
  }
  function fitTextLayer() {
    const cw = sheet.clientWidth; if (!cw) return;
    for (const sp of textLayer.children) {
      sp.style.transform = 'none';
      const w = sp.getBoundingClientRect().width;
      if (w) sp.style.transform = `scaleX(${(parseFloat(sp.dataset.w) * cw) / w})`;
    }
  }
  observe(sheet, fitTextLayer);
  on(document, 'copy', (e) => {
    const sel = getSelection(); if (!sel.rangeCount || !textLayer.contains(sel.anchorNode)) return;
    const lines = [...textLayer.children].filter((sp) => sel.containsNode(sp, true)).map((sp, i, all) => {
      let t = sp.textContent;
      if (i === 0 && sp.contains(sel.anchorNode) && all.length > 1) t = t.slice(sel.anchorOffset);
      return t;
    });
    if (lines.length < 2) return;
    e.preventDefault(); e.clipboardData.setData('text/plain', lines.join('\n'));
  });
  on($('#showText'), 'change', (e) => textLayer.classList.toggle('is-shown', e.target.checked));
  const placeFilter = initSeg($('#filterSeg'), b => {
    if (state.filter === b.dataset.filter) return;
    state.filter = b.dataset.filter;
    if (!reduced.matches) {
      const previous = document.createElement('canvas');
      previous.width = cleanCanvas.width; previous.height = cleanCanvas.height;
      previous.getContext('2d').drawImage(cleanCanvas, 0, 0);
      previous.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      cleanCanvas.after(previous);
      previous.animate([{ opacity: 1 }, { opacity: 0 }], 200).onfinish = () => previous.remove();
    }
    drawClean();
  });

  function svgWithText() {
    // the clean image with an invisible, selectable text layer on top
    const { width: W, height: H } = state.scene;
    const url = cleanCanvas.toDataURL('image/png');
    const esc = (x) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const texts = state.scene.texts.filter((t) => t.text.trim()).map((t) =>
      `<text x="${t.x.toFixed(1)}" y="${t.baseline.toFixed(1)}" font-size="${t.fontSize.toFixed(1)}" textLength="${t.w.toFixed(1)}" lengthAdjust="spacingAndGlyphs">${esc(t.text)}</text>`).join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n<image href="${url}" width="${W}" height="${H}"/>\n<g fill="#000" fill-opacity="0" font-family="Arial, sans-serif">\n${texts}\n</g>\n</svg>`;
  }
  async function copyPNG() {
    try {
      const png = new Promise((resolve, reject) => {
        cleanCanvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG')), 'image/png');
      });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      toast('Image copied.');
    } catch {
      toast('Could not copy the image. Try Download PNG.', true);
    }
  }

  function downloadPNG() {
    cleanCanvas.toBlob((b) => {
      const url = URL.createObjectURL(b);
      const a = Object.assign(document.createElement('a'), { href: url, download: `odrys-${stamp()}.png` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('PNG downloaded');
    }, 'image/png');
  }

  function showResult() {
    if (signal.aborted) return;
    const sc = state.scene;
    $('.result').style.setProperty('--ar', sc.width / sc.height);
    drawClean(); renderTextLayer();
    return setView('result');
  }

  const resetLanguage = initLanguage(container, signal, () => {
    $$('.handle').forEach((b, i) => b.setAttribute('aria-label', translate(NAMES[i])));
    $('#toast').classList.remove('is-on');
    layoutCrop();
    placeAspect();
    placeFilter();
    fitTextLayer();
  });

  /* ------------------------------------------------------------ actions */
  on(container, 'click', async (e) => {
    const a = e.target.closest('[data-action]'); if (!a) return;
    const act = a.dataset.action;
    if (menu.contains(a)) menu.hidePopover();
    if (act === 'home' || act === 'new') {
      e.preventDefault(); closeCamera(); state.scene = null; setView('start'); return;
    }
    switch (act) {
      case 'camera': openCamera(); break;
      case 'pick': if (root.dataset.view === 'camera') { closeCamera(); setView('start'); } fileInput.click(); break;
      case 'camera-close': closeCamera(); setView('start'); break;
      case 'shoot': shoot(); break;
      case 'redetect': moveCorners(detectQuad(state.src)); break;
      case 'fullframe': { const { width: w, height: h } = state.src; moveCorners([[0, 0], [w, 0], [w, h], [0, h]]); break; }
      case 'analyse': run(); break;
      case 'download': downloadPNG(); break;
      case 'copy-png': await copyPNG(); break;
      case 'download-svg': download(`odrys-${stamp()}-vector.svg`, exportSVG(), 'image/svg+xml'); toast('SVG downloaded'); break;
      case 'download-svgtext': download(`odrys-${stamp()}.svg`, svgWithText(), 'image/svg+xml'); toast('SVG with selectable text downloaded'); break;
      case 'copy-text': { const t = allText(); t ? copy(t, 'Text copied') : toast('No text to copy', true); break; }
      case 'copy-svg': copy(exportSVG(), 'SVG code copied'); break;
    }
  });
  on(window, 'keydown', (e) => { if (e.key === 'Escape' && root.dataset.view === 'camera') { closeCamera(); setView('start'); } });

  // debug hook for automated checks
  window.__odrys = { state, loadBlob, run };

  return () => {
    controller.abort();
    observers.forEach((observer) => observer.disconnect());
    clearTimeout(toastT);
    cancelAnimationFrame(cornerFrame);
    closeCamera();
    handlesEl.replaceChildren();
    shortcut.textContent = 'Ctrl';
    root.dataset.view = 'start';
    resetLanguage();
    delete window.__odrys;
  };
}
