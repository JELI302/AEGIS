/**
 * AEGIS Interactive Geospatial Map Engine
 * - Leaflet.js with custom Offline Procedural Adyar/Chennai Canvas TileLayer + Online OSM toggle
 * - All 13 toggleable layers (Detections, Error Ellipses, Flood Polygons, Heat, Roads, Facilities,
 *   Vulnerability, Pop Density, Priority Zones + Golden Hour timers, Safe Corridors, Suggested UAV Path, Drone Swarm)
 * - Before/After Satellite Swipe Compare, 3D Rising-Water Terrain View, and Synchronized Mission Playback
 */
(function (global) {
  let map = null;
  let layerGroups = {};
  let offlineTileLayer = null;
  let onlineTileLayer = null;
  let swarmTimer = null;
  let goldenTimer = null;

  /** Build custom offline Leaflet GridLayer depicting Chennai/Adyar river & streets */
  function createOfflineTileLayer() {
    if (!global.L) return null;
    const OfflineGrid = global.L.GridLayer.extend({
      createTile: function (coords) {
        const tile = document.createElement('canvas');
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const ctx = tile.getContext('2d');

        ctx.fillStyle = '#081220';
        ctx.fillRect(0, 0, size.x, size.y);

        // Tactical grid lines
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
        ctx.lineWidth = 1;
        for (let i = 0; i < size.x; i += 64) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size.y); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size.x, i); ctx.stroke();
        }

        // Secondary street blocks
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
        ctx.lineWidth = 2;
        const seed = Math.abs((coords.x * 31 + coords.y * 17) % 5);
        for (let s = 32; s < size.x; s += 64) {
          ctx.beginPath();
          ctx.moveTo(s + seed * 4, 0);
          ctx.lineTo(s + seed * 4, size.y);
          ctx.stroke();
        }

        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.font = '10px monospace';
        ctx.fillText(`EO-CACHE Z${coords.z} (${coords.x},${coords.y})`, 8, 16);
        return tile;
      }
    });
    return new OfflineGrid({ maxZoom: 19 });
  }

  /** Generate rotated WGS84 ellipse polygon points from semiMajorM, semiMinorM, azimuthDeg */
  function createEllipseCoords(lat, lon, semiMajorM, semiMinorM, azimuthDeg, steps = 24) {
    const coords = [];
    const azRad = (azimuthDeg * Math.PI) / 180;
    for (let i = 0; i < steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const lx = semiMinorM * Math.cos(theta);
      const ly = semiMajorM * Math.sin(theta);
      const eastM = lx * Math.cos(azRad) + ly * Math.sin(azRad);
      const northM = -lx * Math.sin(azRad) + ly * Math.cos(azRad);
      const pt = global.AEGIS_MATH.offsetLatLon(lat, lon, eastM, northM);
      coords.push([pt.lat, pt.lon]);
    }
    return coords;
  }

  function formatCountdown(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  function renderMapLayers() {
    if (!map || !global.L) return;
    const { state } = global.AEGIS_STATE;
    const L = global.L;

    Object.values(layerGroups).forEach((lg) => lg.clearLayers());

    // 1. Flood Extent & Heat
    if (state.mapLayers.flood || state.mapLayers.heat) {
      const expand = state.simWaterRiseM * 0.00055;
      state.floodPolygons.forEach((fp) => {
        const polyCoords = fp.coords.map(([la, lo]) => [
          la + (la > 13.014 ? expand : -expand),
          lo + (lo > 80.224 ? expand : -expand)
        ]);
        if (state.mapLayers.flood) {
          L.polygon(polyCoords, {
            color: '#06b6d4',
            weight: 1.5,
            fillColor: '#0891b2',
            fillOpacity: Math.min(0.65, 0.25 + state.simWaterRiseM * 0.12)
          }).bindPopup(`<b>${fp.name}</b><br/>Depth: ${(fp.depthM + state.simWaterRiseM).toFixed(2)} m`).addTo(layerGroups.flood);
        }
        if (state.mapLayers.heat) {
          const centerLat = polyCoords.reduce((a, c) => a + c[0], 0) / polyCoords.length;
          const centerLon = polyCoords.reduce((a, c) => a + c[1], 0) / polyCoords.length;
          L.circle([centerLat, centerLon], {
            radius: 260 + state.simWaterRiseM * 90,
            color: 'transparent',
            fillColor: fp.depthM + state.simWaterRiseM > 1.8 ? '#ef4444' : '#f59e0b',
            fillOpacity: 0.35
          }).addTo(layerGroups.heat);
        }
      });
    }

    // 2. Priority Zones with Golden-Hour Countdown
    if (state.mapLayers.zones) {
      state.zones.forEach((z) => {
        L.polygon(z.polygon, {
          color: z.color,
          weight: 2,
          dashArray: '5 4',
          fillColor: z.color,
          fillOpacity: 0.12
        }).bindPopup(`<b>${z.name}</b><br/>Priority: ${z.priority}<br/>Pop at risk: ${z.populationAtRisk}<br/>Golden Hour Left: ${formatCountdown(z.goldenHourSec)}`).addTo(layerGroups.zones);

        const badge = L.divIcon({
          className: '',
          html: `<div class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#070e1b]/90 border whitespace-nowrap" style="border-color:${z.color};color:${z.color}">${z.id}: ${z.priority} • ⏱ ${formatCountdown(z.goldenHourSec)}</div>`
        });
        L.marker(z.center, { icon: badge }).addTo(layerGroups.zones);
      });
    }

    // 3. Road Networks (Flooded vs Accessible + dynamic rise)
    if (state.mapLayers.roads) {
      state.roads.forEach((r) => {
        const dynDepth = r.depthM + state.simWaterRiseM * 0.65;
        const isFlooded = dynDepth > r.thresholdM;
        L.polyline(r.coords, {
          color: isFlooded ? '#ef4444' : '#10b981',
          weight: isFlooded ? 4 : 5,
          dashArray: isFlooded ? '8 6' : null,
          opacity: 0.9
        }).bindPopup(`<b>${r.name}</b><br/>Status: <b style="color:${isFlooded ? '#f87171' : '#34d399'}">${isFlooded ? 'FLOODED / REROUTE' : 'ACCESSIBLE'}</b><br/>Water Depth: ${dynDepth.toFixed(2)} m`).addTo(layerGroups.roads);
      });
    }

    // 4. Safe Corridors
    if (state.mapLayers.corridors) {
      state.safeCorridors.forEach((sc) => {
        L.polyline(sc.coords, { color: '#22d3ee', weight: 4, dashArray: '10 6' })
          .bindPopup(`<b>Safe Corridor: ${sc.name}</b><br/>${sc.from} → ${sc.to}<br/>Avoids high-depth roads &amp; downed lines.`)
          .addTo(layerGroups.corridors);
      });
    }

    // 5. Facilities & Vulnerability Layer
    state.facilities.forEach((f) => {
      const isVuln = ['School', 'ElderlyCare', 'Hospital'].includes(f.type);
      const showMain = state.mapLayers.facilities && ['Hospital', 'Shelter', 'FireStation'].includes(f.type);
      const showVuln = state.mapLayers.vulnerability && isVuln;
      if (!showMain && !showVuln) return;

      const iconMap = { Hospital: '🏥', Shelter: '⛺', FireStation: '🚒', School: '🏫', ElderlyCare: '👵' };
      const highlight = state.highlightedMapTarget?.highlightIds?.includes(f.id);
      const marker = L.marker([f.lat, f.lon], {
        icon: L.divIcon({
          className: '',
          html: `<div class="px-1.5 py-0.5 rounded-full text-xs shadow-lg border ${highlight ? 'bg-amber-500 text-black border-white scale-125' : 'bg-[#0b1424]/95 border-cyan-400/50 text-white'}">${iconMap[f.type] || '📍'}</div>`
        })
      });
      marker.bindPopup(`<b>${f.name}</b> (${f.type})<br/>${f.bedsAvailable ? `Beds Free: ${f.bedsAvailable} | ETA: ${f.etaMin ?? 'Cut Off'} min` : f.capacity ? `Capacity: ${f.occupied}/${f.capacity} | Food: ${f.foodDays}d` : `Vulnerable: ${f.vulnerableCount || f.units} (${f.status || 'Ready'})`}`);
      marker.addTo(showMain ? layerGroups.facilities : layerGroups.vulnerability);
    });

    // 6. Population Density Heatmap
    if (state.mapLayers.popHeat) {
      state.zones.forEach((z) => {
        L.circle(z.center, {
          radius: 180 + z.populationAtRisk * 0.1,
          color: 'transparent',
          fillColor: '#a855f7',
          fillOpacity: 0.28
        }).bindPopup(`<b>Pop Density Cluster: ${z.name}</b><br/>Est. ${z.populationAtRisk} residents`).addTo(layerGroups.popHeat);
      });
    }

    // 7. Detections + Uncertainty Ellipses
    if (state.mapLayers.detections || state.mapLayers.ellipses) {
      const classColor = { Person: '#facc15', Vehicle: '#38bdf8', Building: '#a78bfa' };
      state.detections.forEach((d) => {
        const isPlayActive = Math.abs(d.frameNumber - state.videoFrame) <= 25;
        const fill = d.rescueCritical ? '#ef4444' : (classColor[d.object_class] || '#22d3ee');
        const isHighlighted = d.id === state.selectedDetectionId || state.highlightedMapTarget?.highlightIds?.includes(d.id);

        if (state.mapLayers.ellipses) {
          const ellCoords = createEllipseCoords(d.latitude, d.longitude, d.semiMajorM, d.semiMinorM, d.azimuthDeg);
          L.polygon(ellCoords, {
            color: d.uncertainty_m <= 10 ? '#10b981' : '#f59e0b',
            weight: 1,
            fillColor: d.uncertainty_m <= 10 ? '#10b981' : '#f59e0b',
            fillOpacity: 0.18
          }).addTo(layerGroups.ellipses);
        }

        if (state.mapLayers.detections) {
          const marker = L.circleMarker([d.latitude, d.longitude], {
            radius: d.rescueCritical || isHighlighted ? 8 : (isPlayActive ? 6 : 4.5),
            color: isHighlighted ? '#ffffff' : fill,
            weight: d.rescueCritical || isHighlighted ? 2.5 : 1.2,
            fillColor: fill,
            fillOpacity: isPlayActive ? 0.95 : 0.65
          });
          marker.bindPopup(`
            <div class="text-xs space-y-1">
              <div class="font-bold ${d.rescueCritical ? 'text-red-400' : 'text-cyan-300'}">${d.id} • ${d.object_class} ${d.rescueCritical ? '(RESCUE-CRITICAL)' : ''}</div>
              <div>Coord: ${d.latitude}, ${d.longitude}</div>
              <div>Error ±${d.uncertainty_m} m (${d.geoMode})</div>
              <div>Frame #${d.frameNumber} • Source: ${d.source}</div>
            </div>
          `);
          marker.on('click', () => {
            state.selectedDetectionId = d.id;
            state.videoFrame = d.frameNumber;
            syncPlaybackWidget();
          });
          marker.addTo(layerGroups.detections);
        }
      });
    }

    // 8. Suggested Next UAV Flight Path (for cloud-gap / low-conf DET-040 & CR-105)
    if (state.mapLayers.suggestedFlight) {
      const flightCoords = [
        [13.0190, 80.2175],
        [13.0112, 80.2339], // CR-105 unverified citizen whistle
        [13.0088, 80.2215], // DET-040 low confidence
        [13.0128, 80.2185]
      ];
      L.polyline(flightCoords, { color: '#f59e0b', weight: 3, dashArray: '4 8' })
        .bindPopup('<b>Suggested Next UAV Sortie</b><br/>Targets cloud-masked Zone C &amp; Unverified Citizen Report CR-105.')
        .addTo(layerGroups.suggestedFlight);
    }

    // 9. Drone Swarm Planner (N UAVs)
    if (state.mapLayers.swarm) {
      const n = state.swarmCount;
      const colors = ['#22d3ee', '#f59e0b', '#a855f7', '#10b981', '#fb7185', '#60a5fa'];
      const lonMin = 80.216, lonMax = 80.235;
      const sliceW = (lonMax - lonMin) / n;
      for (let i = 0; i < n; i++) {
        const l0 = lonMin + i * sliceW;
        const l1 = l0 + sliceW * 0.9;
        const path = [
          [13.020, l0], [13.008, l0], [13.008, (l0 + l1) / 2], [13.020, (l0 + l1) / 2], [13.020, l1], [13.008, l1]
        ];
        L.polyline(path, { color: colors[i % colors.length], weight: 2.5, opacity: 0.85 })
          .bindPopup(`<b>Swarm UAV-${i + 1}</b><br/>Assigned Sector ${i + 1}/${n}`)
          .addTo(layerGroups.swarm);
      }
    }
  }

  function syncPlaybackWidget() {
    const { state } = global.AEGIS_STATE;
    const slider = document.getElementById('map-playback-slider');
    const lbl = document.getElementById('map-playback-label');
    const canvas = document.getElementById('map-playback-canvas');
    if (slider) slider.value = state.videoFrame;
    if (lbl) lbl.textContent = `Frame ${state.videoFrame}/300 • Selected: ${state.selectedDetectionId}`;
    if (canvas) {
      global.AEGIS_VIDEO.renderFrameToCanvas(canvas, state.videoFrame, {
        privacyMode: state.privacyMode,
        focusDetectionId: state.selectedDetectionId
      });
    }
  }

  function renderCanvasFallbackMap(containerEl) {
    if (!containerEl) return;
    const { state } = global.AEGIS_STATE;
    containerEl.innerHTML = '<canvas id="offline-vector-map" width="760" height="460" class="w-full h-[460px] bg-[#060d19]"></canvas>';
    const c = document.getElementById('offline-vector-map');
    const ctx = c.getContext('2d');
    const project = (lat, lon) => [
      ((lon - 80.214) / 0.024) * c.width,
      c.height - ((lat - 13.004) / 0.022) * c.height
    ];
    ctx.fillStyle = '#071120';
    ctx.fillRect(0, 0, c.width, c.height);
    state.floodPolygons.forEach((fp) => {
      ctx.fillStyle = 'rgba(8, 145, 178, 0.35)';
      ctx.beginPath();
      fp.coords.forEach(([la, lo], i) => {
        const [x, y] = project(la, lo);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.closePath(); ctx.fill();
    });
    state.roads.forEach((r) => {
      ctx.strokeStyle = r.depthM + state.simWaterRiseM * 0.65 > r.thresholdM ? '#ef4444' : '#10b981';
      ctx.lineWidth = 3;
      ctx.beginPath();
      r.coords.forEach(([la, lo], i) => {
        const [x, y] = project(la, lo);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
    state.detections.forEach((d) => {
      const [x, y] = project(d.latitude, d.longitude);
      ctx.fillStyle = d.rescueCritical ? '#ef4444' : '#22d3ee';
      ctx.beginPath(); ctx.arc(x, y, d.rescueCritical ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText('Offline Vector Canvas Map (Leaflet CDN unavailable)', 12, 20);
  }

  function render3DTerrain(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { state } = global.AEGIS_STATE;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#060c18';
    ctx.fillRect(0, 0, w, h);

    // Isometric elevation mesh + rising water plane
    const cols = 16, rows = 12;
    const waterLevel = 1.1 + state.simWaterRiseM;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // River valley trough in middle rows
        const valley = Math.abs(r - 5.5) * 0.55;
        const elev = valley + Math.sin(c * 0.6) * 0.4 + Math.cos(r * 0.7) * 0.25;
        const sx = w * 0.12 + (c - r * 0.45) * 26 + 130;
        const sy = h * 0.22 + (c * 0.25 + r * 0.75) * 24 - elev * 14;
        const flooded = elev < waterLevel;

        ctx.fillStyle = flooded ? 'rgba(14, 165, 233, 0.65)' : 'rgba(51, 65, 85, 0.85)';
        ctx.strokeStyle = flooded ? 'rgba(103, 232, 249, 0.5)' : 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.rect(sx, flooded ? h * 0.22 + (c * 0.25 + r * 0.75) * 24 - waterLevel * 14 : sy, 20, 14);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`3D Adyar Basin Terrain • Water Level: +${waterLevel.toFixed(2)} m`, 14, 22);
  }

  function renderSwipeCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { state } = global.AEGIS_STATE;
    const w = canvas.width, h = canvas.height;
    const splitX = (w * state.swipeRatio) / 100;

    // Left: Before (dry green/urban)
    ctx.fillStyle = '#143326';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, h * 0.45, w, h * 0.14); // normal river width
    ctx.fillStyle = '#64748b';
    for (let i = 0; i < 12; i++) ctx.fillRect(30 + (i % 6) * 65, i < 6 ? 40 : 140, 42, 26);

    // Right: After (flooded wide river)
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, w - splitX, h);
    ctx.clip();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(14, 116, 144, 0.85)';
    ctx.fillRect(0, h * 0.22, w, h * 0.58);
    ctx.fillStyle = '#94a3b8';
    for (let i = 0; i < 12; i++) ctx.fillRect(30 + (i % 6) * 65, i < 6 ? 40 : 140, 42, 26);
    ctx.restore();

    // Divider
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('BEFORE (Nov 18)', 10, 18);
    ctx.fillText('AFTER FLOOD (Dec 01)', w - 145, 18);
  }

  function renderMapTab(container) {
    const { state } = global.AEGIS_STATE;
    const layerMeta = [
      ['detections', 'Detections'],
      ['ellipses', 'Error Ellipses'],
      ['flood', 'Flood Extent'],
      ['heat', 'Depth Heat'],
      ['roads', 'Road Network'],
      ['facilities', 'Hospitals/Shelters'],
      ['vulnerability', 'Vulnerable Sites'],
      ['popHeat', 'Pop Density'],
      ['zones', 'Priority Zones'],
      ['corridors', 'Safe Corridors'],
      ['suggestedFlight', 'Next UAV Path'],
      ['swarm', 'Drone Swarm']
    ];

    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">05. Post-Mission Geospatial Map &amp; Playback</h2>
            <p class="text-xs text-slate-400">Multi-layer Adyar Flood GIS • Uncertainty Ellipses • Drone Swarm Planner • Synchronized Mission Playback</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <label class="px-2.5 py-1 rounded bg-slate-800 border border-slate-700 cursor-pointer flex items-center gap-1.5">
              <input id="toggle-offline-tiles" type="checkbox" ${state.useOfflineTiles ? 'checked' : ''} class="accent-cyan-400" />
              <span>Cached Offline Tiles</span>
            </label>
            <button id="btn-toggle-3d" class="px-2.5 py-1 rounded ${state.view3D ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-200 border border-slate-700'}">
              🧊 ${state.view3D ? '2D Leaflet Map' : '3D Terrain View'}
            </button>
          </div>
        </div>

        <!-- Layer Toggles -->
        <div class="cmd-card p-3 flex flex-wrap items-center gap-2 text-xs">
          ${layerMeta.map(([k, lbl]) => `
            <label class="px-2.5 py-1 rounded bg-slate-900/90 border border-slate-700 hover:border-cyan-500/50 cursor-pointer flex items-center gap-1.5">
              <input type="checkbox" data-map-layer="${k}" ${state.mapLayers[k] ? 'checked' : ''} class="accent-cyan-400" />
              <span>${lbl}</span>
            </label>
          `).join('')}
          <div class="ml-auto flex items-center gap-2">
            <span class="text-slate-400">Swarm UAVs:</span>
            <input id="swarm-count-slider" type="range" min="2" max="6" value="${state.swarmCount}" class="w-20 accent-amber-400" />
            <span id="swarm-count-val" class="font-mono text-amber-300 font-bold">${state.swarmCount}</span>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <!-- Main Map / 3D Canvas -->
          <div class="xl:col-span-2 cmd-card overflow-hidden">
            ${state.view3D
              ? `<div class="p-3"><canvas id="terrain-3d-canvas" width="760" height="440" class="w-full rounded border border-slate-800"></canvas></div>`
              : `<div id="aegis-leaflet-map" class="w-full h-[460px]"></div>`
            }
          </div>

          <!-- Right Column: Mission Playback + Satellite Swipe -->
          <div class="space-y-4">
            <div class="cmd-card p-3 space-y-2.5">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-bold uppercase tracking-wider text-cyan-300">Mission Playback (Map ↔ Video Sync)</h3>
              </div>
              <canvas id="map-playback-canvas" width="480" height="270" class="w-full rounded border border-slate-700 bg-black"></canvas>
              <input id="map-playback-slider" type="range" min="0" max="299" value="${state.videoFrame}" class="w-full accent-cyan-400" />
              <div id="map-playback-label" class="text-[11px] font-mono text-slate-300">Frame ${state.videoFrame}/300 • Selected: ${state.selectedDetectionId}</div>
            </div>

            <div class="cmd-card p-3 space-y-2">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-bold uppercase tracking-wider text-amber-300">Before / After Satellite Swipe</h3>
                <span class="text-[11px] font-mono text-slate-400">${state.swipeRatio}%</span>
              </div>
              <canvas id="sat-swipe-canvas" width="420" height="190" class="w-full rounded border border-slate-700"></canvas>
              <input id="sat-swipe-slider" type="range" min="5" max="95" value="${state.swipeRatio}" class="w-full accent-amber-400" />
            </div>
          </div>
        </div>
      </div>
    `;

    // Initialize Leaflet map if not in 3D mode
    if (!state.view3D && global.L) {
      const mapEl = document.getElementById('aegis-leaflet-map');
      if (map) { try { map.remove(); } catch (_) {} map = null; }
      map = global.L.map(mapEl).setView([13.0142, 80.2255], 15);
      offlineTileLayer = createOfflineTileLayer();
      onlineTileLayer = global.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OSM' });
      (state.useOfflineTiles ? offlineTileLayer : onlineTileLayer).addTo(map);

      layerGroups = {};
      layerMeta.forEach(([k]) => { layerGroups[k] = global.L.layerGroup().addTo(map); });
      renderMapLayers();
    } else if (!state.view3D && !global.L) {
      renderCanvasFallbackMap(document.getElementById('aegis-leaflet-map'));
    } else if (state.view3D) {
      render3DTerrain(document.getElementById('terrain-3d-canvas'));
    }

    syncPlaybackWidget();
    renderSwipeCanvas(document.getElementById('sat-swipe-canvas'));

    // Wire events
    document.querySelectorAll('[data-map-layer]').forEach((cb) => {
      cb.onchange = (e) => {
        state.mapLayers[e.target.getAttribute('data-map-layer')] = e.target.checked;
        renderMapLayers();
      };
    });
    document.getElementById('swarm-count-slider').oninput = (e) => {
      state.swarmCount = Number(e.target.value);
      state.mapLayers.swarm = true;
      document.getElementById('swarm-count-val').textContent = state.swarmCount;
      renderMapLayers();
    };
    document.getElementById('toggle-offline-tiles').onchange = (e) => {
      state.useOfflineTiles = e.target.checked;
      if (map && offlineTileLayer && onlineTileLayer) {
        map.removeLayer(state.useOfflineTiles ? onlineTileLayer : offlineTileLayer);
        (state.useOfflineTiles ? offlineTileLayer : onlineTileLayer).addTo(map);
      }
    };
    document.getElementById('btn-toggle-3d').onclick = () => {
      state.view3D = !state.view3D;
      renderMapTab(container);
    };
    document.getElementById('map-playback-slider').oninput = (e) => {
      state.videoFrame = Number(e.target.value);
      syncPlaybackWidget();
      renderMapLayers();
    };
    document.getElementById('sat-swipe-slider').oninput = (e) => {
      state.swipeRatio = Number(e.target.value);
      renderSwipeCanvas(document.getElementById('sat-swipe-canvas'));
    };

    if (goldenTimer) clearInterval(goldenTimer);
    goldenTimer = setInterval(() => {
      state.zones.forEach((z) => { if (z.goldenHourSec > 2) z.goldenHourSec -= 3; });
      if (state.activeTab === 'map' && !state.view3D && state.mapLayers.zones) {
        renderMapLayers();
      }
    }, 3000);
  }

  global.AEGIS_MAP = {
    renderMapTab,
    renderMapLayers,
    renderSwipeCanvas
  };
})(window);
