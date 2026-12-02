// Small dependency-free SVG charts with tap/hover tooltips.
// Colors come from CSS custom properties so light and dark mode both work.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

const tip = () => document.getElementById('tooltip');
export function showTip(html, x, y) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  const left = Math.min(Math.max(8, x - r.width / 2), window.innerWidth - r.width - 8);
  const top = y - r.height - 12 < 8 ? y + 16 : y - r.height - 12;
  t.style.left = `${left}px`;
  t.style.top = `${top}px`;
}
export function hideTip() { tip().hidden = true; }
document.addEventListener('scroll', hideTip, { passive: true, capture: true });
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.chart')) hideTip();
});

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}
function ticks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || 10 * p;
  const start = Math.floor(min / step) * step;
  const out = [];
  for (let v = start; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
const fmtNum = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}k` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v * 10) / 10}`);

/**
 * Line chart. points: [{x: label, y: number, tip: html}]
 */
export function lineChart(points, { height = 200, unit = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  if (!points.length) {
    wrap.innerHTML = '<p class="empty">No data yet.</p>';
    return wrap;
  }
  const W = 340, H = height, L = 40, R = 12, T = 14, B = 26;
  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  const tk = ticks(Math.max(0, lo - pad), hi + pad);
  const yMin = tk[0], yMax = tk[tk.length - 1];
  const x = (i) => (points.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (points.length - 1));
  const y = (v) => T + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - T - B);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'svg', role: 'img' });
  for (const t of tk) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }));
    const lab = el('text', { x: L - 6, y: y(t) + 4, class: 'axis', 'text-anchor': 'end' });
    lab.textContent = fmtNum(t);
    svg.append(lab);
  }
  // x labels: first, middle, last
  const idx = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  for (const i of idx) {
    const lab = el('text', { x: x(i), y: H - 6, class: 'axis', 'text-anchor': points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle' });
    lab.textContent = points[i].x;
    svg.append(lab);
  }
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  svg.append(el('path', { d, class: 'line' }));
  points.forEach((p, i) => svg.append(el('circle', { cx: x(i), cy: y(p.y), r: 4, class: 'dot' + (p.highlight ? ' hl' : '') })));

  // crosshair + hit area
  const cross = el('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const ring = el('circle', { r: 6, class: 'ring', visibility: 'hidden' });
  svg.append(cross, ring);
  const hit = el('rect', { x: L, y: 0, width: W - L - R, height: H, fill: 'transparent' });
  svg.append(hit);
  const onMove = (ev) => {
    const box = svg.getBoundingClientRect();
    const sx = ((ev.clientX - box.left) / box.width) * W;
    let best = 0, bd = Infinity;
    points.forEach((_, i) => { const dd = Math.abs(x(i) - sx); if (dd < bd) { bd = dd; best = i; } });
    const px = x(best), py = y(points[best].y);
    cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
    ring.setAttribute('cx', px); ring.setAttribute('cy', py); ring.setAttribute('visibility', 'visible');
    showTip(points[best].tip || `${points[best].x}: <b>${points[best].y}${unit}</b>`, box.left + (px / W) * box.width, box.top + (py / H) * box.height);
  };
  hit.addEventListener('pointermove', onMove);
  hit.addEventListener('pointerdown', onMove);
  hit.addEventListener('pointerleave', (ev) => {
    if (ev.pointerType === 'mouse') { cross.setAttribute('visibility', 'hidden'); ring.setAttribute('visibility', 'hidden'); hideTip(); }
  });
  wrap.append(svg);
  return wrap;
}

/**
 * Horizontal bars. rows: [{label, value, ref?: number (marker), tip}]
 */
export function hBarChart(rows, { valueFmt = fmtNum, refLabel = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  if (!rows.length) {
    wrap.innerHTML = '<p class="empty">No data yet.</p>';
    return wrap;
  }
  const W = 340, rowH = 30, L = 88, R = 44, T = 4;
  const H = T + rows.length * rowH + 4;
  const max = niceMax(Math.max(...rows.map((r) => Math.max(r.value, r.ref || 0)), 1));
  const sx = (v) => (v / max) * (W - L - R);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'svg', role: 'img' });
  rows.forEach((r, i) => {
    const y0 = T + i * rowH;
    const lab = el('text', { x: L - 8, y: y0 + rowH / 2 + 4, class: 'label', 'text-anchor': 'end' });
    lab.textContent = r.label;
    svg.append(lab);
    svg.append(el('rect', { x: L, y: y0 + 7, width: W - L - R, height: rowH - 14, class: 'track', rx: 4 }));
    const w = Math.max(r.value > 0 ? 3 : 0, sx(r.value));
    if (w > 0) svg.append(el('rect', { x: L, y: y0 + 7, width: w, height: rowH - 14, class: 'bar', rx: 4 }));
    if (r.ref > 0) {
      const rx = L + sx(r.ref);
      svg.append(el('line', { x1: rx, x2: rx, y1: y0 + 3, y2: y0 + rowH - 3, class: 'ref' }));
    }
    const val = el('text', { x: W - R + 6, y: y0 + rowH / 2 + 4, class: 'value' });
    val.textContent = valueFmt(r.value);
    svg.append(val);
    const hit = el('rect', { x: 0, y: y0, width: W, height: rowH, fill: 'transparent' });
    const show = (ev) => {
      const box = svg.getBoundingClientRect();
      showTip(r.tip || `${r.label}: <b>${valueFmt(r.value)}</b>${r.ref ? `<br>${refLabel}: ${valueFmt(r.ref)}` : ''}`,
        box.left + ((L + w) / W) * box.width, box.top + ((y0 + 6) / H) * box.height);
      ev.stopPropagation();
    };
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && show(ev));
    hit.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && hideTip());
    svg.append(hit);
  });
  wrap.append(svg);
  return wrap;
}

/**
 * Vertical columns. cols: [{label, value, tip}]
 */
export function columnChart(cols, { height = 180, valueFmt = fmtNum } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  if (!cols.some((c) => c.value > 0)) {
    wrap.innerHTML = '<p class="empty">No data yet.</p>';
    return wrap;
  }
  const W = 340, H = height, L = 40, R = 8, T = 10, B = 24;
  const tk = ticks(0, niceMax(Math.max(...cols.map((c) => c.value))));
  const yMax = tk[tk.length - 1];
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const slot = (W - L - R) / cols.length;
  const bw = Math.max(4, slot - 4);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'svg', role: 'img' });
  for (const t of tk) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }));
    const lab = el('text', { x: L - 6, y: y(t) + 4, class: 'axis', 'text-anchor': 'end' });
    lab.textContent = valueFmt(t);
    svg.append(lab);
  }
  cols.forEach((c, i) => {
    const x0 = L + i * slot + 2;
    const top = y(c.value);
    const h = H - B - top;
    if (h > 0) {
      // rounded top, square base
      const r = Math.min(4, bw / 2, h);
      const d = `M${x0},${H - B}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${H - B}Z`;
      svg.append(el('path', { d, class: 'bar' + (c.current ? ' current' : '') }));
    }
    const every = Math.ceil(cols.length / 5);
    if ((i % every === 0 && cols.length - 1 - i >= every) || i === cols.length - 1) {
      const lab = el('text', { x: x0 + bw / 2, y: H - 6, class: 'axis', 'text-anchor': 'middle' });
      lab.textContent = c.label;
      svg.append(lab);
    }
    const hit = el('rect', { x: L + i * slot, y: 0, width: slot, height: H, fill: 'transparent' });
    const show = (ev) => {
      const box = svg.getBoundingClientRect();
      showTip(c.tip || `${c.label}: <b>${valueFmt(c.value)}</b>`, box.left + ((x0 + bw / 2) / W) * box.width, box.top + (Math.min(top, H - B) / H) * box.height);
      ev.stopPropagation();
    };
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && show(ev));
    hit.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && hideTip());
    svg.append(hit);
  });
  wrap.append(svg);
  return wrap;
}

/**
 * Consistency calendar: weeks as columns (Mon..Sun rows).
 * days: Map<iso, {level: 0-3, tip}>, start: Date (a Monday), weeks: number
 */
export function heatmap(days, start, weeks, isoOf) {
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  const cell = 16, gap = 3, L = 22, T = 16;
  const W = L + weeks * (cell + gap), H = T + 7 * (cell + gap);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'svg heat', role: 'img' });
  ['M', '', 'W', '', 'F', '', 'S'].forEach((d, i) => {
    if (!d) return;
    const t = el('text', { x: 0, y: T + i * (cell + gap) + cell - 4, class: 'axis' });
    t.textContent = d;
    svg.append(t);
  });
  const today = isoOf(new Date());
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const iso = isoOf(date);
      if (d === 0 && date.getMonth() !== lastMonth) {
        lastMonth = date.getMonth();
        const t = el('text', { x: L + w * (cell + gap), y: 11, class: 'axis' });
        t.textContent = date.toLocaleDateString(undefined, { month: 'short' });
        svg.append(t);
      }
      if (iso > today) continue;
      const info = days.get(iso);
      const x = L + w * (cell + gap), y = T + d * (cell + gap);
      const r = el('rect', { x, y, width: cell, height: cell, rx: 3, class: `hc l${info?.level || 0}${iso === today ? ' today' : ''}` });
      const label = date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      const show = (ev) => {
        const box = svg.getBoundingClientRect();
        showTip(info ? `${label}<br>${info.tip}` : `${label}<br>No workout`, box.left + ((x + cell / 2) / W) * box.width, box.top + (y / H) * box.height);
        ev.stopPropagation();
      };
      r.addEventListener('pointerdown', show);
      r.addEventListener('pointerenter', (ev) => ev.pointerType === 'mouse' && show(ev));
      r.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && hideTip());
      svg.append(r);
    }
  }
  wrap.append(svg);
  return wrap;
}
