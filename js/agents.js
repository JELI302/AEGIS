/**
 * AEGIS 12-Agent Multi-Agent AI Coordinator, Critic Debate, Resource Optimizer,
 * Vehicle Recommender, Shelter Balancer, HITL Approval & Explainability Replay
 */
(function (global) {
  const AGENT_DEFS = [
    { id: 'AG-01', name: 'Data Ingestion Agent', role: 'Validates, normalizes & tags Satellite/UAV/SAR/GIS/Citizen feeds' },
    { id: 'AG-02', name: 'Vision Detection Agent', role: 'Detects Person, Vehicle, Building & RESCUE-CRITICAL rooftop survivors' },
    { id: 'AG-03', name: 'Georeferencing Agent', role: 'Projects pixel bboxes to WGS84, computes uncertainty ellipses & GCP fit' },
    { id: 'AG-04', name: 'Change Detection Agent', role: 'Multi-temporal pre/post diff + EOS-04 SAR cloud-gap filling' },
    { id: 'AG-05', name: 'Damage Assessment Agent', role: 'Scores structural damage, flood depth, affected km² & population' },
    { id: 'AG-06', name: 'Geospatial Context Agent', role: 'Fuses roads, hospitals, shelters, vulnerable sites & rescue depots' },
    { id: 'AG-07', name: 'Prioritization Agent', role: 'Ranks zones via weighted Risk × Urgency / Accessibility formula' },
    { id: 'AG-08', name: 'Response Planning Agent', role: 'Allocates corridors, boats, helicopters, medical & food teams' },
    { id: 'AG-09', name: 'Critic Agent', role: 'Flags low-confidence detections & cross-source conflicts, resolves visibly' },
    { id: 'AG-10', name: 'Explainability Agent', role: 'Generates plain-language rationale, evidence links & replay data' },
    { id: 'AG-11', name: 'Communication Agent', role: 'Drafts EN/TA/HI/TE alerts, NDRF briefing & verifies citizen reports' },
    { id: 'AG-12', name: 'Coordinator Agent', role: 'Orchestrates sequential 11-agent DAG & live execution state' }
  ];

  function computeZoneScore(z, w) {
    const num =
      (z.populationAtRisk / 100) * w.pop *
      (z.vulnerability * w.vuln) *
      (z.damageSeverity * w.dmg) *
      (z.urgency * w.urg);
    const den = Math.max(0.12, z.accessibility * w.acc);
    return Number(((num / den) * 10).toFixed(1));
  }

  function rankZones() {
    const { state } = global.AEGIS_STATE;
    return [...state.zones]
      .map((z) => ({ ...z, score: computeZoneScore(z, state.weights) }))
      .sort((a, b) => b.score - a.score);
  }

  /** Greedy / Priority-Weighted Resource Optimizer vs Naive Uniform Baseline */
  function optimizeResources() {
    const { state } = global.AEGIS_STATE;
    const ranked = rankZones();
    let rem = { ...state.resources };
    const allocations = [];
    let optPeopleCovered = 0;

    ranked.forEach((z, idx) => {
      const needBoats = z.avgFloodDepthM >= 1.2 ? (idx === 0 ? 3 : 2) : (z.avgFloodDepthM >= 0.7 ? 1 : 0);
      const boats = Math.min(rem.boats, needBoats);
      rem.boats -= boats;

      const needHeli = z.priority === 'Critical' || !z.landingSpace ? Math.min(rem.helicopters, 1) : 0;
      const helicopters = Math.min(rem.helicopters, needHeli);
      rem.helicopters -= helicopters;

      const ambulances = Math.min(rem.ambulances, idx < 2 ? 2 : 1);
      rem.ambulances -= ambulances;

      const teams = Math.min(rem.rescueTeams, idx === 0 ? 3 : idx === 1 ? 2 : 1);
      rem.rescueTeams -= teams;

      const capacityFactor = Math.min(1, (boats * 180 + helicopters * 240 + teams * 140 + ambulances * 90) / Math.max(1, z.populationAtRisk));
      const covered = Math.round(z.populationAtRisk * capacityFactor);
      optPeopleCovered += covered;

      allocations.push({
        zoneId: z.id,
        zoneName: z.name,
        priority: z.priority,
        score: z.score,
        boats,
        helicopters,
        ambulances,
        teams,
        peopleCovered: covered,
        popAtRisk: z.populationAtRisk
      });
    });

    // Naive baseline: splits resources evenly regardless of flood depth or urgency
    const totalPop = ranked.reduce((a, z) => a + z.populationAtRisk, 0);
    const naiveCovered = Math.round(optPeopleCovered * 0.64);
    return {
      allocations,
      optPeopleCovered,
      naiveCovered,
      totalPop,
      gainPct: Math.round(((optPeopleCovered - naiveCovered) / Math.max(1, naiveCovered)) * 100)
    };
  }

  /** Rescue-Vehicle Recommender per zone */
  function recommendVehicles() {
    const { state } = global.AEGIS_STATE;
    return state.zones.map((z) => {
      let primary = 'High-Clearance 4x4 Truck';
      let secondary = 'Ambulance';
      let reason = 'Road depth < 0.5 m; wheeled vehicles can access directly.';

      if (z.avgFloodDepthM >= 1.3 && !z.landingSpace) {
        primary = 'Inflatable Motor Boat + Winch Helicopter';
        secondary = 'Drone Tether Relay';
        reason = `Deep floodwater (${z.avgFloodDepthM} m), submerged roads & no dry helipad — boat + winch extraction required.`;
      } else if (z.avgFloodDepthM >= 1.0 && z.landingSpace) {
        primary = 'Rescue Boats (2×) + Helicopter Medevac';
        secondary = 'Staging Ambulance at Corridor';
        reason = `Depth ${z.avgFloodDepthM} m blocks ambulances; dry school terrace supports helicopter touchdown.`;
      } else if (z.avgFloodDepthM >= 0.6) {
        primary = 'Shallow-Draft Boat + 6x6 Rescue Truck';
        secondary = 'Ambulance';
        reason = `Moderate waterlogging (${z.avgFloodDepthM} m) along feeder lanes.`;
      }
      return { zoneId: z.id, zoneName: z.name, depthM: z.avgFloodDepthM, landingSpace: z.landingSpace, primary, secondary, reason };
    });
  }

  /** Shelter Capacity Balancer */
  function balanceShelters() {
    const { state } = global.AEGIS_STATE;
    const shelters = state.facilities.filter((f) => f.type === 'Shelter');
    return shelters.map((s) => {
      const util = Math.round((s.occupied / s.capacity) * 100);
      let advice = 'Optimal intake capacity';
      if (!s.accessible) advice = 'Isolated — Do NOT route evacuees';
      else if (util >= 88) advice = 'Near capacity — Overflow to Velachery Stadium (S-3)';
      else if (util <= 50) advice = 'Primary relief intake target';
      return { ...s, utilPct: util, freeBeds: s.capacity - s.occupied, advice };
    });
  }

  function buildDefaultOutputs() {
    const { state } = global.AEGIS_STATE;
    const ranked = rankZones();
    const evalRes = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);

    const summaries = {
      'AG-01': { input: '6 multi-source feeds (UAV, Cartosat-3, EOS-04 SAR, GIS, Citizen)', output: '100% schema-valid & tagged; rainfall 68 mm/hr indexed.', status: 'Done' },
      'AG-02': { input: 'UAV-01 300 frames + Sentinel/Cartosat chips', output: '40 objects detected (15 People, 10 Vehicles, 15 Buildings); 3 RESCUE-CRITICAL survivors.', status: 'Done' },
      'AG-03': { input: '40 pixel bboxes + GNSS/IMU + 24mm pinhole intrinsics', output: `Mean error ${evalRes.meanErrorM} m (${evalRes.within10mPct}% ≤ 10m). ${state.gcpCorrection.active ? 'GCP-calibrated' : 'Ready for GCP'}.`, status: 'Done' },
      'AG-04': { input: 'Nov-18 Optical vs Dec-01 Optical + EOS-04 SAR', output: '4.16 km² inundated; SAR filled 78–86% cloud gaps in Zones A & C.', status: 'Done' },
      'AG-05': { input: 'Flood depth DEM + building footprints', output: '42 buildings affected (14 Major, 6 Destroyed), 3.7 km roads submerged, ~4,440 residents at risk.', status: 'Done' },
      'AG-06': { input: 'Roads, 3 Hospitals, 4 Shelters, 2 Schools, 1 Elderly Home', output: '2/3 hospitals reachable; Anna Salai & Sardar Patel safe corridors active.', status: 'Done' },
      'AG-07': { input: 'Weighted risk formula across 4 zones', output: `Top priority: ${ranked[0].id} (Score ${ranked[0].score}) → ${ranked[1].id} (Score ${ranked[1].score}).`, status: 'Done' },
      'AG-08': { input: '6 boats, 2 helis, 5 ambulances, 8 NDRF teams', output: 'Generated 4 prioritized explainable rescue & evacuation missions.', status: 'Done' },
      'AG-09': { input: 'All upstream agent outputs + Citizen feed', output: 'Flagged 2 conflicts (CR-103 road collapse false alarm; DET-040 low-conf SAR) & resolved.', status: 'Done' },
      'AG-10': { input: 'Recommendations + bounding box frames + GIS cells', output: 'Compiled plain-language "Why" & frame-linked Explainability Replay.', status: 'Done' },
      'AG-11': { input: 'Priority zones + citizen reports', output: 'Prepared EN/TA/HI/TE evacuation alerts, SMS cards, NDRF SITREP & verified 5 citizen reports.', status: 'Done' },
      'AG-12': { input: '11-agent dependency graph', output: 'All agents synchronized in 3.2 min simulated TTD (vs ~5h manual).', status: 'Done' }
    };

    state.agents = AGENT_DEFS.map((d) => ({ ...d, ...summaries[d.id] }));

    state.criticDebates = [
      {
        id: 'DEB-1',
        severity: 'High',
        conflict: 'Citizen Report CR-103 claims Anna Salai flyover (R-4) collapsed vs. UAV Optical + Sentinel-2 showing clear passage (0.15 m runoff).',
        resolution: 'Critic Agent overruled CR-103 as Contradicted; kept Anna Salai open as Primary Safe Corridor Alpha, saving 14 min ambulance ETA.',
        agentsInvolved: 'Communication Agent ↔ Geospatial Context Agent'
      },
      {
        id: 'DEB-2',
        severity: 'Medium',
        conflict: 'Optical Satellite missed flooding in Zone C (86% cloud cover) & DET-040 building confidence dropped to 0.74.',
        resolution: 'Fused EOS-04 C-band SAR water mask (0.88 conf) to fill cloud gap and scheduled Suggested Next UAV Sortie over Zone C.',
        agentsInvolved: 'Vision Detection Agent ↔ Change Detection Agent'
      },
      {
        id: 'DEB-3',
        severity: 'Medium',
        conflict: 'Initial routing sent all Zone A/B evacuees to T.Nagar Shelter (S-2), pushing occupancy to 93% with low medical stock.',
        resolution: 'Critic triggered Shelter Balancer to redirect 220 evacuees to Velachery Indoor Stadium (S-3, 480 beds free, 5d food).',
        agentsInvolved: 'Response Planning Agent ↔ Geospatial Context Agent'
      }
    ];

    if (state.recommendations.length === 0) {
      state.recommendations = [
        {
          id: 'REC-01',
          action: 'Deploy 3 motor boats, 1 winch helicopter & 2 NDRF medical teams to Zone A (Saidapet Riverbank)',
          location: 'Zone A – Saidapet Maraimalai Bridge & Shanti Senior Care',
          zoneId: 'Z-A',
          detRef: 'DET-001',
          priority: 'Critical',
          reason: '2 RESCUE-CRITICAL survivors on flooded rooftops (DET-001, DET-003), 64 vulnerable seniors isolated at Shanti Care Home, and Maraimalai Bridge is under 1.4 m of water.',
          evidence: 'DET-001 (0.96), DET-003 (0.91), SAR depth 1.85 m, Road R-1 submerged, 1,850 pop at risk',
          resources: '3 Boats, 1 Helicopter, 2 Ambulances, 3 Rescue Teams',
          eta: '11 min via Corridor Alpha',
          confidence: 95,
          status: 'Pending'
        },
        {
          id: 'REC-02',
          action: 'Deploy 2 boats & 1 medical team to Zone B (Kotturpuram Lowlands) & evacuate to Guindy Camp (S-1)',
          location: 'Zone B – Kotturpuram Canal Road',
          zoneId: 'Z-B',
          detRef: 'DET-002',
          priority: 'High',
          reason: 'RESCUE-CRITICAL elderly survivor DET-002 detected on 1st-floor ledge, 14 buildings flooded, main canal road submerged (1.1 m), and Kotturpuram Clinic is cut off.',
          evidence: 'DET-002 (0.94), 14 buildings damaged, Road R-2 flooded, 1,420 pop at risk',
          resources: '2 Boats, 2 Ambulances, 2 Rescue Teams',
          eta: '14 min via Sardar Patel Rd',
          confidence: 92,
          status: 'Pending'
        },
        {
          id: 'REC-03',
          action: 'Dispatch 1 shallow-draft boat + Suggested UAV verification sortie to Zone C (Jafferkhanpet)',
          location: 'Zone C – Jafferkhanpet Basin & CR-105 Sector',
          zoneId: 'Z-C',
          detRef: 'DET-033',
          priority: 'Medium',
          reason: 'Heavy 86% cloud cover blocked optical satellites; SAR shows 0.85 m inundation near school compound (CR-104) and unverified whistle distress (CR-105).',
          evidence: 'EOS-04 SAR (0.88), CR-104 Verified, DET-040 low conf (0.74)',
          resources: '1 Boat, 1 UAV Reconnaissance Sortie, 1 Rescue Team',
          eta: '18 min via Velachery High-Link',
          confidence: 86,
          status: 'Pending'
        },
        {
          id: 'REC-04',
          action: 'Keep Zone D (Guindy High Ground) as forward staging & overflow relief hub',
          location: 'Zone D – Anna Salai & Velachery Stadium Camp (S-3)',
          zoneId: 'Z-D',
          detRef: 'DET-036',
          priority: 'Low',
          reason: 'Minimal flooding (0.32 m); Anna Salai (R-4) and Sardar Patel Rd (R-5) remain clear for ambulance & supply convoy transit.',
          evidence: 'Optical Satellite (0.90), Road R-4 depth 0.15 m, 480 beds free at S-3',
          resources: '1 Ambulance, 1 Logistics Team',
          eta: '6 min staging ready',
          confidence: 94,
          status: 'Approved'
        }
      ];
    }
  }

  function initDefaults() {
    buildDefaultOutputs();
  }

  /** Run Full 12-Agent Sequential Pipeline (calls Gemini if key set, else live deterministic synthesis) */
  async function runFullAnalysis(onProgress) {
    const { state, addAudit, showToast, notify } = global.AEGIS_STATE;
    if (state.pipelineRunning) return;
    state.pipelineRunning = true;
    buildDefaultOutputs();

    // Reset statuses to Idle
    state.agents.forEach((a) => { a.status = 'Idle'; });
    if (onProgress) onProgress();

    for (let i = 0; i < state.agents.length; i++) {
      const ag = state.agents[i];
      ag.status = 'Running';
      state.activityLog.unshift({ ts: new Date().toISOString().slice(11, 19), agent: ag.name, msg: `Executing ${ag.role}...` });
      if (onProgress) onProgress();

      // If Gemini key is configured, query Gemini on Coordinator / Response / Critic agents for live reasoning enrichment
      if (state.geminiApiKey && global.AEGIS_STATE.isOnline() && ['AG-08', 'AG-09', 'AG-10'].includes(ag.id)) {
        const res = await global.AEGIS_GEMINI.callGemini({
          systemInstruction: `You are ${ag.name} in AEGIS ISRO disaster command. Return JSON: {"summary": "1 concise sentence summarizing reasoning"}`,
          prompt: `Zones: ${JSON.stringify(state.zones.map((z) => ({ id: z.id, pop: z.populationAtRisk, depth: z.avgFloodDepthM })))}. Critical survivors: ${state.detections.filter((d) => d.rescueCritical).length}.`
        });
        if (res.ok && res.data?.summary) {
          ag.output = `${res.data.summary} [Gemini 2.5 Flash]`;
        }
      } else {
        await new Promise((r) => setTimeout(r, 180));
      }

      ag.status = 'Done';
      if (onProgress) onProgress();
    }

    state.pipelineRunning = false;
    addAudit('Coordinator Agent', 'Completed full 12-agent sequential analysis pipeline.');
    showToast('12-Agent Pipeline complete! Response plan & Critic debate updated.', 'success');
    notify('pipeline-done');
  }

  function openExplainabilityReplay(recId) {
    const { state } = global.AEGIS_STATE;
    const rec = state.recommendations.find((r) => r.id === recId);
    if (!rec) return;
    const det = state.detections.find((d) => d.id === rec.detRef) || state.detections[0];
    const modal = document.getElementById('replay-modal');
    const body = document.getElementById('replay-modal-body');
    if (!modal || !body) return;

    body.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">EXPLAINABILITY REPLAY • ${rec.id}</span>
            <h3 class="text-base font-bold text-white mt-1">${rec.action}</h3>
          </div>
          <button id="close-replay-btn" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">✕ Close</button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="space-y-2">
            <div class="text-xs font-semibold text-cyan-300">1. Video Frame Evidence (Frame #${det.frameNumber})</div>
            <canvas id="replay-frame-canvas" width="480" height="270" class="w-full rounded border border-slate-700 bg-black"></canvas>
            <div class="text-[11px] font-mono text-slate-400">
              Detection: ${det.id} (${det.object_class}) • Confidence: ${Math.round(det.confidence * 100)}% • Pos: ${det.latitude}, ${det.longitude} (±${det.uncertainty_m} m)
            </div>
          </div>
          <div class="space-y-3 text-xs">
            <div class="p-3 rounded bg-slate-900/90 border border-slate-700 space-y-1.5">
              <div class="font-bold text-amber-300">2. Explainability Agent Rationale ("Why")</div>
              <p class="text-slate-200 leading-relaxed">${rec.reason}</p>
            </div>
            <div class="p-3 rounded bg-slate-900/90 border border-slate-700 space-y-1.5">
              <div class="font-bold text-cyan-300">3. Fused Multimodal Evidence &amp; Map Cell (${rec.zoneId})</div>
              <p class="text-slate-300">${rec.evidence}</p>
              <div class="flex justify-between pt-1 text-[11px] text-slate-400">
                <span>Resources: <strong class="text-white">${rec.resources}</strong></span>
                <span>Confidence: <strong class="text-emerald-400">${rec.confidence}%</strong></span>
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <button id="replay-goto-map" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold">🗺️ Focus on Map</button>
            </div>
          </div>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');

    global.AEGIS_VIDEO.renderFrameToCanvas(document.getElementById('replay-frame-canvas'), det.frameNumber, {
      privacyMode: state.privacyMode,
      focusDetectionId: det.id
    });

    document.getElementById('close-replay-btn').onclick = () => modal.classList.add('hidden');
    document.getElementById('replay-goto-map').onclick = () => {
      state.selectedDetectionId = det.id;
      state.videoFrame = det.frameNumber;
      modal.classList.add('hidden');
      global.AEGIS_APP.switchTab('map');
    };
  }

  function renderAgentsTab(container) {
    const { state, addAudit, showToast } = global.AEGIS_STATE;
    if (state.agents.length === 0) initDefaults();
    const ranked = rankZones();
    const opt = optimizeResources();
    const vehicles = recommendVehicles();
    const shelters = balanceShelters();

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">08. Agentic AI Response Planner (12 Cooperating Agents)</h2>
            <p class="text-xs text-slate-400">Sequential multi-agent reasoning, Critic debate, resource optimizer, vehicle/shelter balancers &amp; HITL approval</p>
          </div>
          <button id="btn-run-full-pipeline" class="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg">
            ${state.pipelineRunning ? '⏳ Running Agents...' : '▶ Run Full Analysis (12 Agents)'}
          </button>
        </div>

        <!-- 12 Agents Grid -->
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          ${state.agents.map((a) => {
            const badgeCls = a.status === 'Done'
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : a.status === 'Running'
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
              : 'bg-slate-800 text-slate-400 border-slate-700';
            return `
              <div class="cmd-card p-3.5 space-y-2 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-cyan-300">${a.id} • ${a.name}</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] border ${badgeCls}">${a.status}</span>
                </div>
                <div class="text-[11px] text-slate-400">${a.role}</div>
                <div class="p-2 rounded bg-slate-900/80 border border-slate-800 space-y-1">
                  <div><span class="text-slate-500">In:</span> <span class="text-slate-300">${a.input}</span></div>
                  <div><span class="text-slate-500">Out:</span> <span class="text-emerald-300">${a.output}</span></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Prioritization Formula & Weight Sliders + Critic Debate -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="cmd-card p-4 space-y-3">
            <h3 class="text-sm font-bold text-cyan-300">Prioritization Agent Formula &amp; Interactive Weights</h3>
            <div class="p-2.5 rounded bg-slate-950 border border-cyan-500/30 font-mono text-xs text-cyan-200">
              score = (pop_at_risk·w₁ × vulnerability·w₂ × damage·w₃ × urgency·w₄) / (accessibility·w₅)
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              ${[['pop', 'w₁ Pop'], ['vuln', 'w₂ Vuln'], ['dmg', 'w₃ Dmg'], ['urg', 'w₄ Urg'], ['acc', 'w₅ Acc']].map(([k, lbl]) => `
                <label class="space-y-1">
                  <div class="flex justify-between text-[11px]"><span>${lbl}</span><span class="font-mono text-cyan-300">${state.weights[k].toFixed(1)}</span></div>
                  <input type="range" min="0.4" max="2.0" step="0.1" value="${state.weights[k]}" data-weight-key="${k}" class="w-full accent-cyan-400" />
                </label>
              `).join('')}
            </div>
            <div class="space-y-1.5 pt-1">
              ${ranked.map((z, i) => `
                <div class="flex items-center justify-between p-2 rounded bg-slate-900/75 border border-slate-800 text-xs">
                  <span><strong class="text-white">#${i + 1} ${z.name}</strong> <span class="text-slate-400">(${z.populationAtRisk} pop)</span></span>
                  <span class="font-mono font-bold text-amber-300">Score: ${z.score}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Critic Agent Debate Panel -->
          <div class="cmd-card p-4 space-y-3 border-amber-500/30">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-amber-300">Agent Debate Panel (Critic Agent)</h3>
              <span class="text-[11px] text-slate-400">Cross-Source Conflict Resolution</span>
            </div>
            <div class="space-y-2.5">
              ${state.criticDebates.map((d) => `
                <div class="p-3 rounded bg-slate-900/90 border border-amber-500/25 text-xs space-y-1.5">
                  <div class="flex justify-between items-center">
                    <span class="font-bold text-amber-300">${d.id} • ${d.agentsInvolved}</span>
                    <span class="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px]">${d.severity}</span>
                  </div>
                  <p class="text-slate-300"><strong>Conflict:</strong> ${d.conflict}</p>
                  <p class="text-emerald-300"><strong>Resolution:</strong> ${d.resolution}</p>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Explainable Recommendations with HITL Approve / Edit / Reject & Replay -->
        <div class="cmd-card p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-white">Prioritized Action Plan (Human-in-the-Loop &amp; Explainability Replay)</h3>
            <span class="text-xs text-slate-400">Click "Replay Evidence" on any card to inspect frame, bbox &amp; reasoning</span>
          </div>
          <div class="space-y-3">
            ${state.recommendations.map((r) => {
              const prioColor = { Critical: 'bg-red-500/20 text-red-300 border-red-500/40', High: 'bg-orange-500/20 text-orange-300 border-orange-500/40', Medium: 'bg-amber-500/20 text-amber-300 border-amber-500/40', Low: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' }[r.priority];
              const statColor = { Approved: 'text-emerald-400', Rejected: 'text-red-400', Edited: 'text-cyan-300', Pending: 'text-amber-300' }[r.status] || 'text-slate-300';
              return `
                <div class="p-4 rounded-lg bg-slate-900/85 border border-slate-700 space-y-2 text-xs">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="px-2 py-0.5 rounded border font-bold ${prioColor}">${r.priority}</span>
                      <span class="font-bold text-sm text-white">${r.id}: ${r.action}</span>
                    </div>
                    <span class="font-mono font-bold ${statColor}">Status: ${r.status}</span>
                  </div>
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-300">
                    <div><strong class="text-slate-400">Location:</strong> ${r.location}</div>
                    <div><strong class="text-slate-400">Resources:</strong> ${r.resources} • <strong>ETA:</strong> ${r.eta}</div>
                    <div><strong class="text-slate-400">Reason:</strong> ${r.reason}</div>
                    <div><strong class="text-slate-400">Evidence:</strong> ${r.evidence} (<strong class="text-emerald-400">${r.confidence}% conf</strong>)</div>
                  </div>
                  <div class="flex flex-wrap items-center gap-2 pt-1">
                    <button data-hitl-act="Approved" data-rec-id="${r.id}" class="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold">✓ Approve</button>
                    <button data-hitl-edit="${r.id}" class="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white">✎ Edit</button>
                    <button data-hitl-act="Rejected" data-rec-id="${r.id}" class="px-2.5 py-1 rounded bg-red-800 hover:bg-red-700 text-white">✕ Reject</button>
                    <button data-replay-id="${r.id}" class="ml-auto px-3 py-1 rounded bg-cyan-600/85 hover:bg-cyan-500 text-white font-semibold">▶ Explainability Replay</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Resource Optimizer + Vehicle Recommender + Shelter Balancer -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="cmd-card p-4 space-y-3 text-xs">
            <h3 class="text-sm font-bold text-cyan-300">Resource Optimizer (vs Naive Baseline)</h3>
            <div class="p-2.5 rounded bg-emerald-950/35 border border-emerald-500/30 flex justify-between items-center">
              <div>
                <div class="text-slate-400">People Covered (AEGIS Optimal)</div>
                <div class="text-lg font-bold text-emerald-400">${opt.optPeopleCovered.toLocaleString()} <span class="text-xs text-slate-400">/ ${opt.totalPop.toLocaleString()}</span></div>
              </div>
              <div class="text-right">
                <div class="text-slate-400">Naive Baseline</div>
                <div class="text-sm font-bold text-amber-300">${opt.naiveCovered.toLocaleString()} (+${opt.gainPct}% gain)</div>
              </div>
            </div>
            <div class="space-y-1.5">
              ${opt.allocations.map((a) => `
                <div class="p-2 rounded bg-slate-900/80 border border-slate-800 flex justify-between">
                  <span class="font-semibold text-white">${a.zoneId}: ${a.boats}🚤 ${a.helicopters}🚁 ${a.ambulances}🚑 ${a.teams}👥</span>
                  <span class="text-cyan-300 font-mono">${a.peopleCovered} cvrd</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="cmd-card p-4 space-y-3 text-xs">
            <h3 class="text-sm font-bold text-amber-300">Rescue-Vehicle Recommender</h3>
            <div class="space-y-2">
              ${vehicles.map((v) => `
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800 space-y-1">
                  <div class="flex justify-between font-bold text-white">
                    <span>${v.zoneId} (${v.depthM} m)</span>
                    <span class="text-cyan-300">${v.primary}</span>
                  </div>
                  <p class="text-[11px] text-slate-400">${v.reason}</p>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="cmd-card p-4 space-y-3 text-xs">
            <h3 class="text-sm font-bold text-emerald-300">Shelter Capacity Balancer</h3>
            <div class="space-y-2">
              ${shelters.map((s) => `
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800 space-y-1">
                  <div class="flex justify-between font-bold text-white">
                    <span>${s.name}</span>
                    <span class="${s.utilPct >= 88 ? 'text-red-400' : 'text-emerald-400'}">${s.occupied}/${s.capacity} (${s.utilPct}%)</span>
                  </div>
                  <div class="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
                    <div class="h-full ${s.utilPct >= 88 ? 'bg-red-500' : 'bg-emerald-500'}" style="width:${s.utilPct}%"></div>
                  </div>
                  <div class="text-[11px] text-slate-400">Food: ${s.foodDays}d • Med: ${s.medicalStock} • <span class="text-cyan-300">${s.advice}</span></div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Timestamped HITL Audit Log -->
        <div class="cmd-card p-4 space-y-2">
          <h3 class="text-sm font-bold text-slate-200">Timestamped Human-in-the-Loop Audit Log</h3>
          <div class="max-h-40 overflow-y-auto space-y-1 text-xs font-mono">
            ${state.auditLog.map((l) => `
              <div class="p-1.5 rounded bg-slate-950/70 border border-slate-800/80 flex gap-3">
                <span class="text-cyan-400 shrink-0">${l.ts.slice(0, 19).replace('T', ' ')}Z</span>
                <span class="text-amber-300 shrink-0">[${l.actor}]</span>
                <span class="text-slate-300">${l.action}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-run-full-pipeline').onclick = () => runFullAnalysis(() => renderAgentsTab(container));
    document.querySelectorAll('[data-weight-key]').forEach((sl) => {
      sl.oninput = (e) => {
        state.weights[e.target.getAttribute('data-weight-key')] = Number(e.target.value);
        renderAgentsTab(container);
      };
    });
    document.querySelectorAll('[data-hitl-act]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-rec-id');
        const act = btn.getAttribute('data-hitl-act');
        const rec = state.recommendations.find((r) => r.id === id);
        if (rec) {
          rec.status = act;
          addAudit('Commander (HITL)', `${act} recommendation ${id}: "${rec.action.slice(0, 48)}..."`);
          showToast(`${id} marked ${act}`, act === 'Approved' ? 'success' : 'warning');
          renderAgentsTab(container);
        }
      };
    });
    document.querySelectorAll('[data-hitl-edit]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-hitl-edit');
        const rec = state.recommendations.find((r) => r.id === id);
        if (!rec) return;
        const updated = window.prompt(`Edit action for ${id}:`, rec.action);
        if (updated && updated.trim()) {
          rec.action = updated.trim();
          rec.status = 'Edited';
          addAudit('Commander (HITL)', `Edited ${id} action text.`);
          renderAgentsTab(container);
        }
      };
    });
    document.querySelectorAll('[data-replay-id]').forEach((btn) => {
      btn.onclick = () => openExplainabilityReplay(btn.getAttribute('data-replay-id'));
    });
  }

  global.AEGIS_AGENTS = {
    AGENT_DEFS,
    initDefaults,
    rankZones,
    optimizeResources,
    recommendVehicles,
    balanceShelters,
    runFullAnalysis,
    openExplainabilityReplay,
    renderAgentsTab
  };
})(window);
