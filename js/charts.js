// Small dependency-free SVG charts with hover tooltips.
const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= count) || raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

const shortDate = d => new Date(d + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function tooltip(host) {
  let t = host.querySelector('.chart-tip');
  if (!t) { t = document.createElement('div'); t.className = 'chart-tip'; host.appendChild(t); }
  return {
    show(x, y, value, label) {
      t.replaceChildren();
      const v = document.createElement('strong'); v.textContent = value;
      const l = document.createElement('span'); l.textContent = label;
      t.append(v, l);
      t.style.display = 'block';
      const w = host.clientWidth;
      const left = Math.min(Math.max(x - t.offsetWidth / 2, 0), w - t.offsetWidth);
      t.style.left = left + 'px';
      t.style.top = Math.max(y - t.offsetHeight - 10, 0) + 'px';
    },
    hide() { t.style.display = 'none'; },
  };
}

function frame(host, height) {
  host.querySelector('svg')?.remove();
  const width = Math.max(host.clientWidth, 260);
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'chart-svg', role: 'img' });
  host.prepend(svg);
  return { svg, width };
}

function axisY(svg, ticks, y, left, right, fmt) {
  for (const v of ticks) {
    el('line', { x1: left, x2: right, y1: y(v), y2: y(v), class: 'grid' }, svg);
    const t = el('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, svg);
    t.textContent = fmt(v);
  }
}

// points: [{ x: 'YYYY-MM-DD', y: number }]
export function lineChart(host, points, { height = 220, unit = '', fmt = v => v, label = '' } = {}) {
  if (!points.length) { host.innerHTML = '<p class="empty">No entries yet.</p>'; return; }
  host.querySelector('.empty')?.remove();
  const { svg, width } = frame(host, height);
  svg.setAttribute('aria-label', label);
  const pad = { l: 44, r: 12, t: 14, b: 26 };
  const xs = points.map(p => new Date(p.x + 'T00:00').getTime());
  const ys = points.map(p => p.y);
  const { lo, hi, ticks } = niceTicks(Math.min(...ys), Math.max(...ys));
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const x = t => pad.l + (x1 === x0 ? (width - pad.l - pad.r) / 2 : (t - x0) / (x1 - x0) * (width - pad.l - pad.r));
  const y = v => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  axisY(svg, ticks, y, pad.l, width - pad.r, fmt);
  el('line', { x1: pad.l, x2: width - pad.r, y1: height - pad.b, y2: height - pad.b, class: 'axis' }, svg);
  // x labels: first, middle, last
  const idxs = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  for (const i of idxs) {
    const t = el('text', { x: x(xs[i]), y: height - 8, 'text-anchor': i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle', class: 'tick' }, svg);
    t.textContent = shortDate(points[i].x);
  }
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
  el('path', { d, class: 'series-line' }, svg);
  if (points.length <= 31) points.forEach((p, i) => el('circle', { cx: x(xs[i]), cy: y(p.y), r: 3, class: 'series-dot' }, svg));
  // crosshair + tooltip
  const cross = el('line', { y1: pad.t, y2: height - pad.b, class: 'crosshair', visibility: 'hidden' }, svg);
  const focus = el('circle', { r: 5, class: 'series-focus', visibility: 'hidden' }, svg);
  const tip = tooltip(host);
  const hit = el('rect', { x: pad.l, y: pad.t, width: width - pad.l - pad.r, height: height - pad.t - pad.b, fill: 'transparent' }, svg);
  const move = ev => {
    const rect = svg.getBoundingClientRect();
    const px = (ev.clientX - rect.left) * (width / rect.width);
    let best = 0;
    xs.forEach((t, i) => { if (Math.abs(x(t) - px) < Math.abs(x(xs[best]) - px)) best = i; });
    const cx = x(xs[best]), cy = y(points[best].y);
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    focus.setAttribute('cx', cx); focus.setAttribute('cy', cy); focus.setAttribute('visibility', 'visible');
    tip.show(cx * rect.width / width, cy * rect.height / height, `${fmt(points[best].y)} ${unit}`.trim(), shortDate(points[best].x));
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); focus.setAttribute('visibility', 'hidden'); tip.hide(); });
}

// data: [{ label, value, sub }]; target draws a dashed reference line, band shades a range
export function barChart(host, data, { height = 200, unit = '', target, targetLabel = 'Target', band, fmt = v => Math.round(v), label = '' } = {}) {
  if (!data.some(d => d.value > 0)) { host.innerHTML = '<p class="empty">No entries yet.</p>'; return; }
  host.querySelector('.empty')?.remove();
  const { svg, width } = frame(host, height);
  svg.setAttribute('aria-label', label);
  const pad = { l: 44, r: 12, t: 16, b: 26 };
  const max = Math.max(...data.map(d => d.value), target || 0, band ? band[1] : 0);
  const { hi, ticks } = niceTicks(0, max * 1.05);
  const y = v => pad.t + (1 - v / hi) * (height - pad.t - pad.b);
  const plotW = width - pad.l - pad.r;
  const slot = plotW / data.length;
  const bw = Math.max(Math.min(slot - 2, 28), 3);
  if (band) el('rect', { x: pad.l, y: y(band[1]), width: plotW, height: y(band[0]) - y(band[1]), class: 'band' }, svg);
  axisY(svg, ticks, y, pad.l, width - pad.r, fmt);
  const tip = tooltip(host);
  data.forEach((d, i) => {
    const cx = pad.l + slot * i + slot / 2;
    const top = y(d.value), base = height - pad.b;
    const h = Math.max(base - top, d.value > 0 ? 1 : 0);
    const r = Math.min(4, bw / 2, h);
    // rounded top, square at the baseline
    const xL = cx - bw / 2, xR = cx + bw / 2;
    const path = h > 0
      ? `M${xL},${base}V${top + r}Q${xL},${top} ${xL + r},${top}H${xR - r}Q${xR},${top} ${xR},${top + r}V${base}Z`
      : '';
    if (path) el('path', { d: path, class: 'bar' + (d.muted ? ' bar-muted' : '') }, svg);
    const hit = el('rect', { x: cx - slot / 2, y: pad.t, width: slot, height: base - pad.t, fill: 'transparent', tabindex: 0 }, svg);
    const show = () => {
      const rect = svg.getBoundingClientRect();
      tip.show(cx * rect.width / width, top * rect.height / height, `${fmt(d.value)} ${unit}`.trim(), d.sub || d.label);
    };
    hit.addEventListener('pointerenter', show);
    hit.addEventListener('focus', show);
    hit.addEventListener('pointerleave', () => tip.hide());
    hit.addEventListener('blur', () => tip.hide());
  });
  el('line', { x1: pad.l, x2: width - pad.r, y1: height - pad.b, y2: height - pad.b, class: 'axis' }, svg);
  if (target) {
    el('line', { x1: pad.l, x2: width - pad.r, y1: y(target), y2: y(target), class: 'target' }, svg);
    const t = el('text', { x: width - pad.r, y: y(target) - 5, 'text-anchor': 'end', class: 'target-label' }, svg);
    t.textContent = `${targetLabel} ${fmt(target)}`;
  }
  const idxs = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];
  for (const i of idxs) {
    const t = el('text', { x: pad.l + slot * i + slot / 2, y: height - 8, 'text-anchor': 'middle', class: 'tick' }, svg);
    t.textContent = data[i].label;
  }
}
