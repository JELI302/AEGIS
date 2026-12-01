/**
 * AEGIS Charts Helper (Uses Chart.js when available, with built-in Canvas fallback for strict offline use)
 */
(function (global) {
  const activeCharts = {};

  function destroyChart(id) {
    if (activeCharts[id]) {
      try { activeCharts[id].destroy(); } catch (_) {}
      delete activeCharts[id];
    }
  }

  function renderBarChart(canvasId, labels, datasets, title = '') {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    destroyChart(canvasId);

    if (global.Chart) {
      activeCharts[canvasId] = new global.Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: '#cbd5e1', font: { size: 11 } } },
            title: title ? { display: true, text: title, color: '#e2e8f0', font: { size: 12 } } : { display: false }
          },
          scales: {
            x: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.1)' } },
            y: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(148,163,184,0.1)' } }
          }
        }
      });
      return;
    }

    // Pure Canvas fallback
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = canvas.clientWidth || 420);
    const h = (canvas.height = canvas.clientHeight || 220);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a1324';
    ctx.fillRect(0, 0, w, h);

    const pad = 34;
    const allVals = datasets.flatMap((d) => d.data);
    const maxVal = Math.max(1, ...allVals);
    const groupW = (w - pad * 2) / Math.max(1, labels.length);
    const barW = Math.max(8, (groupW - 10) / Math.max(1, datasets.length));

    labels.forEach((lbl, i) => {
      datasets.forEach((ds, j) => {
        const val = ds.data[i] || 0;
        const barH = ((h - pad * 2) * val) / maxVal;
        const x = pad + i * groupW + j * barW + 4;
        const y = h - pad - barH;
        ctx.fillStyle = Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : (ds.backgroundColor || '#22d3ee');
        ctx.fillRect(x, y, barW - 2, barH);
      });
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      ctx.fillText(String(lbl).slice(0, 10), pad + i * groupW + 4, h - 12);
    });
  }

  function renderScatterChart(canvasId, points, targetRadiusM = 10) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    destroyChart(canvasId);

    if (global.Chart) {
      activeCharts[canvasId] = new global.Chart(canvas.getContext('2d'), {
        type: 'scatter',
        data: {
          datasets: [
            {
              label: 'Predicted Offset (ΔE, ΔN meters)',
              data: points.map((p) => ({ x: p.dEastM, y: p.dNorthM, label: p.id })),
              backgroundColor: points.map((p) => (p.errorM <= targetRadiusM ? '#10b981' : '#ef4444')),
              pointRadius: 5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: '#cbd5e1', font: { size: 11 } } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.raw.label}: (${ctx.raw.x}m E, ${ctx.raw.y}m N)`
              }
            }
          },
          scales: {
            x: { min: -20, max: 20, title: { display: true, text: 'East Error (m)', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.12)' } },
            y: { min: -20, max: 20, title: { display: true, text: 'North Error (m)', color: '#94a3b8' }, ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.12)' } }
          }
        }
      });
      return;
    }

    // Canvas fallback scatter
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = canvas.clientWidth || 360);
    const h = (canvas.height = canvas.clientHeight || 220);
    ctx.fillStyle = '#0a1324';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, scale = Math.min(w, h) / 42;
    ctx.strokeStyle = 'rgba(34,211,238,0.4)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, targetRadiusM * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    points.forEach((p) => {
      ctx.fillStyle = p.errorM <= targetRadiusM ? '#10b981' : '#ef4444';
      ctx.beginPath();
      ctx.arc(cx + p.dEastM * scale, cy - p.dNorthM * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  global.AEGIS_CHARTS = {
    renderBarChart,
    renderScatterChart,
    destroyChart
  };
})(window);
