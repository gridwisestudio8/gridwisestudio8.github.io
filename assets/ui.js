/* Small DOM helpers shared by calculator pages. */
(function () {
  const $ = (id) => document.getElementById(id);
  const num = (id) => { const v = parseFloat(String($(id).value).replace(",", ".")); return isFinite(v) ? v : NaN; };
  const fmt = (x, d = 2) => (x == null || !isFinite(x)) ? "–" : x.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  const stat = (k, v, u = "") => `<div class="stat"><div class="k">${k}</div><div class="v">${v} <span class="u">${u}</span></div></div>`;
  const status = (cls, text) => `<div class="status ${cls}">${text}</div>`;
  /* Re-run fn whenever any input/select inside the form changes. */
  function live(formId, fn) {
    const f = $(formId);
    const run = () => { try { fn(); } catch (e) { console.error(e); } };
    f.addEventListener("input", run); f.addEventListener("change", run);
    f.addEventListener("submit", (e) => { e.preventDefault(); run(); });
    run();
  }
  /* Simple SVG line chart: series = [{name, color, pts:[[x,y],...]}] */
  function lineChart(series, opts) {
    const W = 560, H = 300, L = 46, R = 12, T = 12, B = 36;
    const xs = series.flatMap(s => s.pts.map(p => p[0])), ys = series.flatMap(s => s.pts.map(p => p[1]));
    const x0 = 0, x1 = Math.max(...xs), y0 = 0, y1 = Math.max(...ys) * 1.08 || 1;
    const sx = x => L + (x - x0) / (x1 - x0) * (W - L - R), sy = y => H - B - (y - y0) / (y1 - y0) * (H - T - B);
    let g = "";
    for (let i = 0; i <= 5; i++) {
      const yv = y0 + (y1 - y0) * i / 5, xv = x0 + (x1 - x0) * i / 5;
      g += `<line x1="${L}" x2="${W - R}" y1="${sy(yv)}" y2="${sy(yv)}" stroke="currentColor" stroke-opacity=".12"/>`;
      g += `<text x="${L - 6}" y="${sy(yv) + 4}" text-anchor="end">${yv.toFixed(yv < 10 ? 1 : 0)}</text>`;
      g += `<text x="${sx(xv)}" y="${H - B + 16}" text-anchor="middle">${xv.toFixed(xv < 10 ? 1 : 0)}</text>`;
    }
    g += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">${opts.xLabel}</text>`;
    g += `<text x="12" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(T + H - B) / 2})">${opts.yLabel}</text>`;
    for (const s of series) {
      const d = s.pts.filter(p => isFinite(p[1]) && p[1] >= 0).map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join("");
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5"/>`;
    }
    if (opts.point) g += `<circle cx="${sx(opts.point[0])}" cy="${sy(opts.point[1])}" r="5" fill="${opts.pointColor || "#f08a4b"}"/>`;
    let lx = L + 8;
    for (const s of series) { g += `<rect x="${lx}" y="${T + 4}" width="14" height="4" fill="${s.color}"/><text x="${lx + 18}" y="${T + 10}">${s.name}</text>`; lx += 120; }
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.aria || "chart"}" style="color:var(--text)">${g}</svg>`;
  }
  window.UI = { $, num, fmt, stat, status, live, lineChart };
})();
