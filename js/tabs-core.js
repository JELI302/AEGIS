/**
 * AEGIS Core Tabs: 01 Dashboard, 02 Data Ingestion, 04 Georeferencing,
 * 06 Damage & Change Analysis, 07 What-If Flood Simulator
 */
(function (global) {
  function renderDashboard(container) {
    const { state } = global.AEGIS_STATE;
    const evalRes = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);
    const people = state.detections.filter((d) => d.object_class === 'Person').length;
    const vehicles = state.detections.filter((d) => d.object_class === 'Vehicle').length;
    const critical = state.detections.filter((d) => d.rescueCritical).length;
    const damagedBldgs = state.zones.reduce((a, z) => a + z.buildingsFlooded, 0);
    const areaKm2 = state.zones.reduce((a, z) => a + z.areaKm2, 0).toFixed(2);
    const highZones = state.zones.filter((z) => z.priority === 'Critical' || z.priority === 'High').length;
    const within10Pct = Math.round(
      (state.detections.filter((d) => d.uncertainty_m <= 10).length / Math.max(1, state.detections.length)) * 100
    );
    const online = global.AEGIS_STATE.isOnline();

    const kpis = [
      { label: 'Buildings Damaged', val: damagedBldgs, sub: '14 Major • 6 Destroyed', color: 'text-orange-400' },
      { label: 'People Detected', val: people, sub: 'Across 4 Flood Zones', color: 'text-yellow-300' },
      { label: 'Vehicles Detected', val: vehicles, sub: 'Stranded / Submerged', color: 'text-sky-400' },
      { label: 'Affected Area', val: `${areaKm2} km²`, sub: 'SAR + Optical Fused', color: 'text-cyan-300' },
      { label: 'High-Priority Zones', val: `${highZones} / ${state.zones.length}`, sub: 'Zone A Critical • Zone B High', color: 'text-amber-400' },
      { label: 'Rescue-Critical Survivors', val: critical, sub: 'Rooftop / Deep Water', color: 'text-red-400' },
      { label: 'Mean Georef Error', val: `${evalRes.meanErrorM} m`, sub: evalRes.pass ? 'PASS ≤ 10m Target' : 'Needs GCP Calibration', color: evalRes.pass ? 'text-emerald-400' : 'text-amber-400' },
      { label: 'Confidence ≤10 m Error', val: `${within10Pct}%`, sub: `${state.gnssDropout ? 'Degraded GNSS Fallback' : '1σ Error Ellipse'}`, color: 'text-emerald-300' }
    ];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">01. Mission Command Dashboard</h2>
            <p class="text-xs text-slate-400">ISRO Earth Observation + UAV Swarm Situational Overview • Adyar River Sector, Chennai</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button id="dash-load-demo" class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs">🔄 Load Demo Scenario</button>
            <button id="dash-run-agents" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">▶ Run 12-Agent Analysis</button>
          </div>
        </div>

        <!-- 8 KPI Cards -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          ${kpis.map((k) => `
            <div class="cmd-card p-3.5 space-y-1">
              <div class="text-[11px] uppercase tracking-wider text-slate-400">${k.label}</div>
              <div class="text-2xl font-bold font-mono ${k.color}">${k.val}</div>
              <div class="text-[11px] text-slate-400">${k.sub}</div>
            </div>
          `).join('')}
        </div>

        <!-- Time-to-Decision + Online Status + Quick Jump -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 cmd-card p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-cyan-300">Time-to-Decision Acceleration</h3>
              <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-xs font-mono">~90× Faster</span>
            </div>
            <div class="space-y-2.5 text-xs">
              <div>
                <div class="flex justify-between mb-1">
                  <span class="text-slate-400">Manual GIS &amp; Visual Assessment</span>
                  <span class="font-mono text-amber-300">4 hrs 45 min (285 min)</span>
                </div>
                <div class="w-full h-3 rounded bg-slate-800 overflow-hidden">
                  <div class="h-full bg-amber-500/75" style="width: 100%"></div>
                </div>
              </div>
              <div>
                <div class="flex justify-between mb-1">
                  <span class="text-white font-semibold">AEGIS Agentic AI End-to-End Pipeline</span>
                  <span class="font-mono text-emerald-400 font-bold">3 min 12 sec (3.2 min)</span>
                </div>
                <div class="w-full h-3 rounded bg-slate-800 overflow-hidden">
                  <div class="h-full bg-emerald-400" style="width: 4%"></div>
                </div>
              </div>
            </div>
            <div class="grid grid-cols-3 gap-2 pt-2 text-xs">
              <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                <div class="text-slate-400">Link Status</div>
                <div class="font-bold ${online ? 'text-emerald-400' : 'text-amber-400'}">${online ? '● ONLINE (Cloud+Edge)' : '● OFFLINE (PWA Cache)'}</div>
              </div>
              <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                <div class="text-slate-400">Georef Calibration</div>
                <div class="font-bold ${state.gcpCorrection.active ? 'text-emerald-400' : 'text-amber-300'}">${state.gcpCorrection.active ? 'GCP Calibrated' : 'Uncalibrated'}</div>
              </div>
              <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                <div class="text-slate-400">Pending HITL</div>
                <div class="font-bold text-cyan-300">${state.recommendations.filter((r) => r.status === 'Pending').length} Actions</div>
              </div>
            </div>
          </div>

          <div class="cmd-card p-4 space-y-2.5">
            <h3 class="text-sm font-bold text-amber-300">Live Agent Activity Log</h3>
            <div class="space-y-1.5 max-h-48 overflow-y-auto text-xs">
              ${state.activityLog.slice(0, 8).map((a) => `
                <div class="p-2 rounded bg-slate-900/80 border border-slate-800">
                  <div class="flex justify-between text-[10px] font-mono text-cyan-400">
                    <span>${a.agent}</span>
                    <span>${a.ts} UTC</span>
                  </div>
                  <div class="text-slate-300 mt-0.5">${a.msg}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('dash-load-demo').onclick = () => {
      global.AEGIS_STATE.loadDemoScenario();
      renderDashboard(container);
    };
    document.getElementById('dash-run-agents').onclick = () => {
      global.AEGIS_APP.switchTab('agents');
      setTimeout(() => global.AEGIS_AGENTS.runFullAnalysis(() => global.AEGIS_APP.renderActiveTab()), 80);
    };
  }

  function renderIngestion(container) {
    const { state, showToast, addAudit } = global.AEGIS_STATE;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">02. Multi-Source Data Ingestion &amp; Sensor Metadata</h2>
            <p class="text-xs text-slate-400">Upload Satellite (Pre/Post), UAV Video/Frames, SAR Radar, Citizen Reports, Intrinsics &amp; Rainfall</p>
          </div>
          <button id="ing-load-demo" class="px-3.5 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">
            ⚡ Load Demo Flood Scenario
          </button>
        </div>

        <!-- Uploaders & Tagging -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="cmd-card p-4 space-y-3 text-xs">
            <h3 class="text-sm font-bold text-cyan-300">Ingest Imagery &amp; Feeds</h3>
            <div class="space-y-2">
              <label class="block">
                <span class="text-slate-400">Satellite Pre/Post (GeoTIFF/PNG/JPG)</span>
                <input id="up-sat" type="file" accept="image/*,.tif,.tiff" class="mt-1 block w-full text-xs text-slate-300" />
              </label>
              <label class="block">
                <span class="text-slate-400">UAV Drone Image / Video (MP4/WebM/JPG)</span>
                <input id="up-uav" type="file" accept="video/*,image/*" class="mt-1 block w-full text-xs text-slate-300" />
              </label>
              <label class="block">
                <span class="text-slate-400">SAR All-Weather Radar Chip</span>
                <input id="up-sar" type="file" accept="image/*,.tif,.tiff" class="mt-1 block w-full text-xs text-slate-300" />
              </label>
              <label class="block pt-1">
                <span class="text-slate-400">Rainfall Forecast Input (mm/hr): <strong id="rain-val" class="text-cyan-300">${state.rainfallMmHr} mm/hr</strong></span>
                <input id="ing-rainfall" type="range" min="0" max="150" value="${state.rainfallMmHr}" class="w-full accent-cyan-400 mt-1" />
              </label>
            </div>
          </div>

          <!-- UAV Metadata & Camera Intrinsics -->
          <div class="cmd-card p-4 space-y-3 text-xs">
            <h3 class="text-sm font-bold text-amber-300">UAV Pose &amp; Camera Intrinsics</h3>
            <div class="grid grid-cols-3 gap-2">
              <label>Lat <input id="pose-lat" type="number" step="0.0001" value="${state.uavPose.lat}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Lon <input id="pose-lon" type="number" step="0.0001" value="${state.uavPose.lon}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Alt (m) <input id="pose-alt" type="number" value="${state.uavPose.altM}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Yaw° <input id="pose-yaw" type="number" value="${state.uavPose.yawDeg}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Pitch° <input id="pose-pitch" type="number" value="${state.uavPose.pitchDeg}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Roll° <input id="pose-roll" type="number" step="0.1" value="${state.uavPose.rollDeg}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
            </div>
            <div class="grid grid-cols-3 gap-2 border-t border-slate-800 pt-2">
              <label>Focal (mm) <input id="cam-f" type="number" value="${state.intrinsics.focalLengthMm}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Sensor W <input id="cam-sw" type="number" step="0.1" value="${state.intrinsics.sensorWidthMm}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Width px <input id="cam-w" type="number" value="${state.intrinsics.imgWidth}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Height px <input id="cam-h" type="number" value="${state.intrinsics.imgHeight}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <label>Dist k1 <input id="cam-k1" type="number" step="0.005" value="${state.intrinsics.k1}" class="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700" /></label>
              <button id="btn-apply-meta" class="self-end px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Apply</button>
            </div>
          </div>

          <!-- Citizen Report Submission (with bad-input validation) -->
          <div class="cmd-card p-4 space-y-2.5 text-xs">
            <h3 class="text-sm font-bold text-emerald-300">Submit Geotagged Citizen Report</h3>
            <input id="cit-name" type="text" placeholder="Reporter Name" class="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700" />
            <div class="grid grid-cols-2 gap-2">
              <input id="cit-lat" type="number" step="0.0001" placeholder="Lat (e.g. 13.015)" class="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700" />
              <input id="cit-lon" type="number" step="0.0001" placeholder="Lon (e.g. 80.223)" class="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700" />
            </div>
            <textarea id="cit-msg" rows="2" placeholder="Describe flood depth or stranded survivors..." class="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700"></textarea>
            <input id="cit-photo" type="file" accept="image/*" class="block w-full text-slate-400" />
            <button id="btn-add-citizen" class="w-full py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">+ Add Citizen Report</button>
          </div>
        </div>

        <!-- Tagged Sources + Per-Zone Optical vs SAR Fallback Table -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-white">Normalized Data Catalog</h3>
            <div class="space-y-1.5 text-xs">
              ${state.uploadedSources.map((s) => `
                <div class="p-2 rounded bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[10px] mr-1.5">${s.tag}</span>
                    <span class="text-slate-200 font-medium">${s.name}</span>
                  </div>
                  <span class="text-emerald-400 text-[11px] font-mono">${s.status} (${s.size})</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-amber-300">Per-Zone Sensor Coverage (Optical vs. SAR Cloud-Gap Fallback)</h3>
            <table class="w-full text-xs text-left">
              <thead class="text-slate-400 border-b border-slate-800">
                <tr><th class="py-1.5">Zone</th><th>Cloud %</th><th>Primary Source Used</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-800">
                ${state.zones.map((z) => `
                  <tr>
                    <td class="py-2 font-semibold text-white">${z.name}</td>
                    <td class="${z.cloudCoverPct > 60 ? 'text-red-400' : 'text-emerald-400'} font-mono">${z.cloudCoverPct}%</td>
                    <td>
                      <span class="px-2 py-0.5 rounded text-[11px] ${z.primarySource.includes('SAR') ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'}">${z.primarySource}</span>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('ing-load-demo').onclick = () => {
      global.AEGIS_STATE.loadDemoScenario();
      renderIngestion(container);
    };

    const handleFileUpload = (inputId, tag, type) => {
      document.getElementById(inputId).onchange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const okExt = /\.(png|jpg|jpeg|webp|tif|tiff|mp4|webm|mov)$/i.test(f.name);
        if (!okExt || f.size > 250 * 1024 * 1024) {
          showToast(`Bad upload rejected "${f.name}": unsupported format or exceeds 250 MB.`, 'error');
          return;
        }
        state.uploadedSources.unshift({
          id: `SRC-${Date.now().toString().slice(-3)}`,
          name: f.name,
          tag,
          type,
          status: 'Ingested & Normalized',
          size: `${(f.size / (1024 * 1024)).toFixed(2)} MB`
        });
        addAudit('Data Ingestion', `Ingested ${tag} file: ${f.name}`);
        showToast(`Ingested ${tag} source "${f.name}"`, 'success');
        renderIngestion(container);
      };
    };
    handleFileUpload('up-sat', 'Satellite', 'Optical Upload');
    handleFileUpload('up-uav', 'UAV', 'Drone Media');
    handleFileUpload('up-sar', 'SAR', 'Radar Chip');

    document.getElementById('ing-rainfall').oninput = (e) => {
      state.rainfallMmHr = Number(e.target.value);
      state.simRainfallMmHr = state.rainfallMmHr;
      document.getElementById('rain-val').textContent = `${state.rainfallMmHr} mm/hr`;
    };

    document.getElementById('btn-apply-meta').onclick = () => {
      state.uavPose.lat = Number(document.getElementById('pose-lat').value);
      state.uavPose.lon = Number(document.getElementById('pose-lon').value);
      state.uavPose.altM = Number(document.getElementById('pose-alt').value);
      state.uavPose.yawDeg = Number(document.getElementById('pose-yaw').value);
      state.uavPose.pitchDeg = Number(document.getElementById('pose-pitch').value);
      state.uavPose.rollDeg = Number(document.getElementById('pose-roll').value);
      state.intrinsics.focalLengthMm = Number(document.getElementById('cam-f').value);
      state.intrinsics.sensorWidthMm = Number(document.getElementById('cam-sw').value);
      state.intrinsics.imgWidth = Number(document.getElementById('cam-w').value);
      state.intrinsics.imgHeight = Number(document.getElementById('cam-h').value);
      state.intrinsics.k1 = Number(document.getElementById('cam-k1').value);
      global.AEGIS_STATE.recomputeGeoreferencing();
      showToast('Recomputed all 40 detections with updated UAV pose & intrinsics!', 'success');
    };

    document.getElementById('btn-add-citizen').onclick = () => {
      const reporter = document.getElementById('cit-name').value.trim() || 'Citizen Reporter';
      const lat = Number(document.getElementById('cit-lat').value);
      const lon = Number(document.getElementById('cit-lon').value);
      const msg = document.getElementById('cit-msg').value.trim();
      const photo = document.getElementById('cit-photo').files?.[0];
      if (!msg || Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        showToast('Invalid citizen report: valid lat, lon, and description required.', 'error');
        return;
      }
      if (photo && !photo.type.startsWith('image/')) {
        showToast('Bad photo upload: only image files allowed.', 'error');
        return;
      }
      state.citizenReports.unshift({
        id: `CR-${Math.floor(200 + Math.random() * 799)}`,
        reporter,
        message: msg,
        lat,
        lon,
        timestamp: new Date().toISOString(),
        zoneId: 'Z-A',
        tag: 'Citizen',
        status: 'Unverified',
        reason: 'Newly ingested; pending Communication + Critic cross-verification.'
      });
      addAudit('Data Ingestion', `Added citizen report from ${reporter} (${lat}, ${lon}).`);
      showToast('Citizen report added and queued for verification!', 'success');
    };
  }

  function renderGeoref(container) {
    const { state, showToast, addAudit } = global.AEGIS_STATE;
    const evalRes = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);
    const within10Count = state.detections.filter((d) => d.uncertainty_m <= 10).length;
    const within10Share = ((within10Count / Math.max(1, state.detections.length)) * 100).toFixed(1);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">04. Direct Georeferencing, Error Ellipses &amp; GCP Calibration</h2>
            <p class="text-xs text-slate-400">Pinhole Camera Model + 3D Attitude Matrices + Ray-Ground Intersection + Sensor-Fusion Fallback</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <label class="px-3 py-1.5 rounded border text-xs cursor-pointer flex items-center gap-2 ${state.gnssDropout ? 'bg-red-950/60 border-red-500 text-red-200' : 'bg-slate-800 border-slate-600 text-slate-200'}">
              <input id="toggle-gnss-dropout" type="checkbox" ${state.gnssDropout ? 'checked' : ''} class="accent-red-500" />
              <span>GNSS Dropout Fallback</span>
            </label>
            <button id="btn-dl-geojson" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">⬇ Download GeoJSON</button>
            <button id="btn-dl-csv" class="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">⬇ Download CSV</button>
          </div>
        </div>

        ${state.gnssDropout ? `
          <div class="p-3 rounded-lg bg-red-950/50 border border-red-500/60 text-xs text-red-200 flex items-center justify-between">
            <span><strong>⚠ DEGRADED MODE ACTIVE:</strong> Estimating UAV pose from visual landmarks + last-known IMU pose. Uncertainty ellipses expanded (±15–22 m).</span>
            <span class="px-2 py-0.5 rounded bg-red-600 text-white font-bold">Degraded Mode</span>
          </div>
        ` : ''}

        <!-- Math Formulas + GCP Auto-Correction -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="cmd-card p-4 space-y-2.5 text-xs">
            <h3 class="text-sm font-bold text-cyan-300">Mathematical Formulation (Live Computed)</h3>
            <div class="p-3 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-cyan-200 space-y-1">
              <div>1. Pinhole + Distortion: xₙ = (u - cₓ)/fₓ · (1 + k₁r² + k₂r⁴)⁻¹</div>
              <div>2. Attitude Rotation: d_world = R_z(-ψ) · R_x(90° + θ) · R_y(φ) · [xₙ, -yₙ, -1]ᵀ</div>
              <div>3. Ray-Ground Intersect: t = -(Z_uav - Z_g) / d_up  ⇒  (ΔE, ΔN) = t · (d_E, d_N)</div>
              <div>4. Error Ellipse: σ_⊥ = √(σ_GNSS² + (R·σ_att)²),  σ_∥ = σ_⊥ / cos(θ_off)</div>
            </div>
            <div class="grid grid-cols-3 gap-2 pt-1">
              <div class="p-2 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Share ≤ 10 m</div>
                <div class="text-base font-bold text-emerald-400 font-mono">${within10Share}%</div>
              </div>
              <div class="p-2 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Mean Err (Pre-GCP)</div>
                <div class="text-base font-bold text-amber-300 font-mono">${state.preGcpMeanErrorM ?? evalRes.meanErrorM} m</div>
              </div>
              <div class="p-2 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Mean Err (Current)</div>
                <div class="text-base font-bold ${evalRes.pass ? 'text-emerald-400' : 'text-red-400'} font-mono">${evalRes.meanErrorM} m</div>
              </div>
            </div>
          </div>

          <!-- GCP Auto-Correction -->
          <div class="cmd-card p-4 space-y-2.5 text-xs">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-amber-300">Ground Control Point (GCP) Auto-Correction</h3>
              <span class="text-[11px] ${state.gcpCorrection.active ? 'text-emerald-400' : 'text-slate-400'}">
                ${state.gcpCorrection.active ? `Shift: ΔE=${state.gcpCorrection.dEastM}m, ΔN=${state.gcpCorrection.dNorthM}m` : 'Not Applied'}
              </span>
            </div>
            <div class="space-y-1.5">
              ${state.gcps.map((g, idx) => `
                <div class="p-2 rounded bg-slate-900/80 border border-slate-800 grid grid-cols-12 gap-2 items-center">
                  <label class="col-span-5 flex items-center gap-1.5 font-medium text-white cursor-pointer">
                    <input type="checkbox" data-gcp-sel="${idx}" ${g.selected ? 'checked' : ''} class="accent-cyan-400" />
                    <span>${g.name}</span>
                  </label>
                  <div class="col-span-3 font-mono text-[10px] text-slate-400">Pred: ${g.predictedLat.toFixed(5)}, ${g.predictedLon.toFixed(5)}</div>
                  <input data-gcp-lat="${idx}" type="number" step="0.00001" value="${g.trueLat}" class="col-span-2 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10px]" />
                  <input data-gcp-lon="${idx}" type="number" step="0.00001" value="${g.trueLon}" class="col-span-2 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10px]" />
                </div>
              `).join('')}
            </div>
            <div class="flex gap-2 pt-1">
              <button id="btn-apply-gcp" class="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">✓ Apply GCP Batch Recalibration</button>
              <button id="btn-reset-gcp" class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">Reset Raw GNSS</button>
            </div>
          </div>
        </div>

        <!-- Detection Records Table -->
        <div class="cmd-card p-4 space-y-2">
          <h3 class="text-sm font-bold text-white">Georeferenced Detection Records (${state.detections.length} objects)</h3>
          <div class="overflow-x-auto max-h-96">
            <table class="w-full text-[11px] text-left font-mono">
              <thead class="text-slate-400 border-b border-slate-700 sticky top-0 bg-[#0b1424]">
                <tr>
                  <th class="py-2 pr-2">id</th>
                  <th class="pr-2">object_class</th>
                  <th class="pr-2">bbox (x, y, w, h)</th>
                  <th class="pr-2">latitude</th>
                  <th class="pr-2">longitude</th>
                  <th class="pr-2">timestamp (UTC)</th>
                  <th class="pr-2">frame</th>
                  <th class="pr-2">conf</th>
                  <th class="pr-2">uncertainty_m</th>
                  <th>source</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                ${state.detections.map((d) => `
                  <tr class="hover:bg-slate-800/40 ${d.rescueCritical ? 'bg-red-950/20' : ''}">
                    <td class="py-1.5 pr-2 font-bold ${d.rescueCritical ? 'text-red-400' : 'text-cyan-300'}">${d.id}</td>
                    <td class="pr-2">${d.object_class}${d.rescueCritical ? ' ⚠' : ''}</td>
                    <td class="pr-2 text-slate-400">(${d.bbox.x}, ${d.bbox.y}, ${d.bbox.w}, ${d.bbox.h})</td>
                    <td class="pr-2">${d.latitude.toFixed(6)}</td>
                    <td class="pr-2">${d.longitude.toFixed(6)}</td>
                    <td class="pr-2 text-slate-400">${d.timestamp}</td>
                    <td class="pr-2">${d.frameNumber}</td>
                    <td class="pr-2">${(d.confidence * 100).toFixed(0)}%</td>
                    <td class="pr-2 ${d.uncertainty_m <= 10 ? 'text-emerald-400' : 'text-amber-400'}">±${d.uncertainty_m} m</td>
                    <td>${d.source}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('toggle-gnss-dropout').onchange = (e) => {
      state.gnssDropout = e.target.checked;
      global.AEGIS_STATE.recomputeGeoreferencing();
      addAudit('Georeferencing', `Toggled GNSS Dropout Fallback: ${state.gnssDropout ? 'ON (Degraded)' : 'OFF'}`);
      renderGeoref(container);
    };

    document.getElementById('btn-apply-gcp').onclick = () => {
      state.gcps.forEach((g, idx) => {
        g.selected = document.querySelector(`[data-gcp-sel="${idx}"]`).checked;
        g.trueLat = Number(document.querySelector(`[data-gcp-lat="${idx}"]`).value);
        g.trueLon = Number(document.querySelector(`[data-gcp-lon="${idx}"]`).value);
      });
      state.gcpCorrection = global.AEGIS_MATH.computeGcpCorrection(state.gcps);
      global.AEGIS_STATE.recomputeGeoreferencing();
      const postEval = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);
      addAudit('Georeferencing', `Applied GCP calibration (${state.gcpCorrection.count} landmarks): mean error ${state.preGcpMeanErrorM}m → ${postEval.meanErrorM}m.`);
      showToast(`GCP calibrated! Mean error dropped to ${postEval.meanErrorM} m`, 'success');
      renderGeoref(container);
    };

    document.getElementById('btn-reset-gcp').onclick = () => {
      state.gcpCorrection = { active: false, dEastM: 0, dNorthM: 0, scale: 1, count: 0 };
      global.AEGIS_STATE.recomputeGeoreferencing();
      renderGeoref(container);
    };

    document.getElementById('btn-dl-geojson').onclick = () => {
      const geojson = JSON.stringify(global.AEGIS_MATH.detectionsToGeoJSON(state.detections), null, 2);
      const blob = new Blob([geojson], { type: 'application/geo+json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `aegis-detections-${Date.now()}.geojson`;
      a.click();
      showToast('Downloaded GeoJSON detections!', 'success');
    };

    document.getElementById('btn-dl-csv').onclick = () => {
      const csv = global.AEGIS_MATH.detectionsToCSV(state.detections);
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `aegis-detections-${Date.now()}.csv`;
      a.click();
      showToast('Downloaded CSV detections!', 'success');
    };
  }

  function renderDamage(container) {
    const { state } = global.AEGIS_STATE;
    const totalArea = state.zones.reduce((a, z) => a + z.areaKm2, 0).toFixed(2);
    const totalPop = state.zones.reduce((a, z) => a + z.populationAtRisk, 0);
    const floodedRoadKm = state.roads.filter((r) => r.status === 'Flooded').reduce((a, r) => a + r.lengthKm, 0).toFixed(1);

    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h2 class="text-xl font-bold text-white">06. Multi-Temporal Damage &amp; Change Analysis</h2>
          <p class="text-xs text-slate-400">Pre/Post Imagery Comparison, SAR Cloud-Gap Evidence Fusion &amp; Structural Impact Metrics</p>
        </div>

        <div class="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <div class="cmd-card p-3"><div class="text-slate-400">Affected Area</div><div class="text-xl font-bold text-cyan-300 font-mono">${totalArea} km²</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Est. Flood Depth</div><div class="text-xl font-bold text-sky-400 font-mono">0.3–2.1 m</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Buildings Affected</div><div class="text-xl font-bold text-orange-400 font-mono">42 (6 Destroyed)</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Flooded Road Length</div><div class="text-xl font-bold text-red-400 font-mono">${floodedRoadKm} km</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Population Affected</div><div class="text-xl font-bold text-amber-300 font-mono">${totalPop.toLocaleString()}</div></div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-cyan-300">Buildings by Damage Level (Before vs. Post-Flood)</h3>
            <div class="h-56"><canvas id="dmg-bar-chart"></canvas></div>
          </div>
          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-amber-300">Multi-Temporal Visual Swipe (Pre Nov-18 ↔ Post Dec-01)</h3>
            <canvas id="dmg-swipe-canvas" width="520" height="210" class="w-full rounded border border-slate-700"></canvas>
            <input id="dmg-swipe-slider" type="range" min="5" max="95" value="${state.swipeRatio}" class="w-full accent-amber-400" />
          </div>
        </div>

        <!-- Fused UAV + Satellite + SAR Confidence per Flooded Zone -->
        <div class="cmd-card p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Multi-Source Evidence Fusion Score per Flooded Area</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            ${state.zones.map((z) => {
              const fused = Math.round(((z.uavConfidence * 0.45 + z.sarConfidence * 0.35 + z.satConfidence * 0.20) * 100));
              return `
                <div class="p-3 rounded bg-slate-900/85 border border-slate-800 space-y-1.5">
                  <div class="flex justify-between font-bold">
                    <span class="text-white">${z.name}</span>
                    <span class="text-emerald-400 font-mono">Fused Confidence: ${fused}%</span>
                  </div>
                  <div class="flex gap-3 text-[11px] text-slate-300 font-mono">
                    <span>UAV: ${Math.round(z.uavConfidence * 100)}%</span>
                    <span>SAR: ${Math.round(z.sarConfidence * 100)}%</span>
                    <span>Optical Sat: ${Math.round(z.satConfidence * 100)}%</span>
                  </div>
                  <div class="text-[11px] text-slate-400">Source Policy: ${z.primarySource}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    global.AEGIS_CHARTS.renderBarChart(
      'dmg-bar-chart',
      ['None', 'Minor', 'Major', 'Destroyed'],
      [
        { label: 'Pre-Flood Baseline', data: [58, 0, 0, 0], backgroundColor: 'rgba(100, 116, 139, 0.7)' },
        { label: 'Post-Flood Assessment', data: [16, 22, 14, 6], backgroundColor: ['#10b981', '#f59e0b', '#f97316', '#ef4444'] }
      ]
    );
    global.AEGIS_MAP.renderSwipeCanvas(document.getElementById('dmg-swipe-canvas'));
    document.getElementById('dmg-swipe-slider').oninput = (e) => {
      state.swipeRatio = Number(e.target.value);
      global.AEGIS_MAP.renderSwipeCanvas(document.getElementById('dmg-swipe-canvas'));
    };
  }

  function renderSimulator(container) {
    const { state } = global.AEGIS_STATE;

    const computeSim = () => {
      const extraFromRain = (state.simRainfallMmHr / 100) * (state.simTimeHours * 0.18);
      const totalRise = state.simWaterRiseM + extraFromRain;
      const floodedBldgs = Math.round(42 + totalRise * 34);
      const cutoffRoads = state.roads.filter((r) => r.depthM + totalRise * 0.65 > r.thresholdM);
      const isolatedShelters = state.facilities.filter((f) => f.type === 'Shelter' && (!f.accessible || totalRise > 1.7));
      const popAtRisk = Math.round(4440 * (1 + totalRise * 0.42));
      return { totalRise, floodedBldgs, cutoffRoads, isolatedShelters, popAtRisk };
    };

    const drawSimMap = () => {
      const c = document.getElementById('sim-map-canvas');
      if (!c) return;
      const ctx = c.getContext('2d');
      const sim = computeSim();
      ctx.fillStyle = '#071120';
      ctx.fillRect(0, 0, c.width, c.height);
      const project = (lat, lon) => [
        ((lon - 80.214) / 0.024) * c.width,
        c.height - ((lat - 13.004) / 0.022) * c.height
      ];

      // Expanding flood polygons
      const exp = sim.totalRise * 0.0007;
      state.floodPolygons.forEach((fp) => {
        ctx.fillStyle = 'rgba(14, 165, 233, 0.45)';
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath();
        fp.coords.forEach(([la, lo], i) => {
          const [x, y] = project(la + (la > 13.014 ? exp : -exp), lo + (lo > 80.224 ? exp : -exp));
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.closePath(); ctx.fill(); ctx.stroke();
      });

      // Roads
      state.roads.forEach((r) => {
        const isCut = r.depthM + sim.totalRise * 0.65 > r.thresholdM;
        ctx.strokeStyle = isCut ? '#ef4444' : '#10b981';
        ctx.lineWidth = 4;
        ctx.beginPath();
        r.coords.forEach(([la, lo], i) => {
          const [x, y] = project(la, lo);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.stroke();
      });

      // Facilities
      state.facilities.forEach((f) => {
        const [x, y] = project(f.lat, f.lon);
        ctx.fillStyle = f.type === 'Shelter' && (!f.accessible || sim.totalRise > 1.7) ? '#ef4444' : '#facc15';
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '10px sans-serif';
        ctx.fillText(f.id, x + 7, y + 3);
      });
    };

    const sim = computeSim();
    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h2 class="text-xl font-bold text-white">07. What-If Flood Surge &amp; Rainfall Simulator</h2>
          <p class="text-xs text-slate-400">Adjust surge height, forecast horizon &amp; rainfall intensity to recompute infrastructure impact in real time</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="cmd-card p-4 space-y-4 text-xs">
            <h3 class="text-sm font-bold text-cyan-300">Hydrological Scenario Controls</h3>
            <label class="block space-y-1">
              <div class="flex justify-between"><span>Water-Level Rise (0–3.0 m)</span><strong id="sim-rise-lbl" class="text-cyan-300 font-mono">+${state.simWaterRiseM.toFixed(1)} m</strong></div>
              <input id="sim-rise" type="range" min="0" max="3" step="0.1" value="${state.simWaterRiseM}" class="w-full accent-cyan-400" />
            </label>
            <label class="block space-y-1">
              <div class="flex justify-between"><span>Time Horizon (0–6 h)</span><strong id="sim-time-lbl" class="text-amber-300 font-mono">+${state.simTimeHours} h</strong></div>
              <input id="sim-time" type="range" min="0" max="6" step="0.5" value="${state.simTimeHours}" class="w-full accent-amber-400" />
            </label>
            <label class="block space-y-1">
              <div class="flex justify-between"><span>Rainfall Continuation (mm/hr)</span><strong id="sim-rain-lbl" class="text-sky-300 font-mono">${state.simRainfallMmHr} mm/hr</strong></div>
              <input id="sim-rain" type="range" min="0" max="150" step="5" value="${state.simRainfallMmHr}" class="w-full accent-sky-400" />
            </label>

            <div class="grid grid-cols-2 gap-2 pt-2">
              <div class="p-2.5 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Effective Surge</div>
                <div id="out-surge" class="text-lg font-bold text-cyan-300 font-mono">+${sim.totalRise.toFixed(2)} m</div>
              </div>
              <div class="p-2.5 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Flooded Buildings</div>
                <div id="out-bldgs" class="text-lg font-bold text-orange-400 font-mono">${sim.floodedBldgs}</div>
              </div>
              <div class="p-2.5 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Cut-Off Roads</div>
                <div id="out-roads" class="text-lg font-bold text-red-400 font-mono">${sim.cutoffRoads.length} / ${state.roads.length}</div>
              </div>
              <div class="p-2.5 rounded bg-slate-900 border border-slate-800">
                <div class="text-slate-400">Isolated Shelters</div>
                <div id="out-shelters" class="text-lg font-bold text-amber-300 font-mono">${sim.isolatedShelters.length} / 4</div>
              </div>
            </div>
            <div class="p-3 rounded bg-red-950/35 border border-red-500/30 flex justify-between items-center">
              <span>Population at Risk</span>
              <strong id="out-pop" class="text-base text-red-300 font-mono">${sim.popAtRisk.toLocaleString()}</strong>
            </div>
          </div>

          <div class="lg:col-span-2 cmd-card p-4 space-y-2">
            <div class="flex justify-between text-xs">
              <span class="font-bold text-white">Real-Time Flood Extent &amp; Road Isolation Map</span>
              <span class="text-slate-400">Green = Accessible • Red = Cut Off • Cyan = Expanding Flood</span>
            </div>
            <canvas id="sim-map-canvas" width="680" height="360" class="w-full rounded border border-slate-800"></canvas>
          </div>
        </div>
      </div>
    `;

    drawSimMap();

    const updateSimUI = () => {
      const s = computeSim();
      document.getElementById('sim-rise-lbl').textContent = `+${state.simWaterRiseM.toFixed(1)} m`;
      document.getElementById('sim-time-lbl').textContent = `+${state.simTimeHours} h`;
      document.getElementById('sim-rain-lbl').textContent = `${state.simRainfallMmHr} mm/hr`;
      document.getElementById('out-surge').textContent = `+${s.totalRise.toFixed(2)} m`;
      document.getElementById('out-bldgs').textContent = s.floodedBldgs;
      document.getElementById('out-roads').textContent = `${s.cutoffRoads.length} / ${state.roads.length}`;
      document.getElementById('out-shelters').textContent = `${s.isolatedShelters.length} / 4`;
      document.getElementById('out-pop').textContent = s.popAtRisk.toLocaleString();
      drawSimMap();
    };

    document.getElementById('sim-rise').oninput = (e) => { state.simWaterRiseM = Number(e.target.value); updateSimUI(); };
    document.getElementById('sim-time').oninput = (e) => { state.simTimeHours = Number(e.target.value); updateSimUI(); };
    document.getElementById('sim-rain').oninput = (e) => { state.simRainfallMmHr = Number(e.target.value); updateSimUI(); };
  }

  global.AEGIS_TABS_CORE = {
    renderDashboard,
    renderIngestion,
    renderGeoref,
    renderDamage,
    renderSimulator
  };
})(window);
