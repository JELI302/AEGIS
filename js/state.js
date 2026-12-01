/**
 * AEGIS Central State Store, Offline Sync Queue, Toasts & Audit Log
 */
(function (global) {
  const STORAGE_KEY_API = 'aegis_gemini_api_key';
  const STORAGE_KEY_QUEUE = 'aegis_offline_sync_queue';

  const TABS = [
    { id: 'dashboard', num: '01', label: 'Dashboard', icon: '📊' },
    { id: 'ingestion', num: '02', label: 'Data Ingestion', icon: '🛰️' },
    { id: 'video', num: '03', label: 'Video Analytics', icon: '🎥' },
    { id: 'georef', num: '04', label: 'Georeferencing', icon: '📐' },
    { id: 'map', num: '05', label: 'Map Visualization', icon: '🗺️' },
    { id: 'damage', num: '06', label: 'Damage & Change', icon: '🏚️' },
    { id: 'simulator', num: '07', label: 'What-If Simulator', icon: '🌊' },
    { id: 'agents', num: '08', label: 'Agentic Planner', icon: '🤖' },
    { id: 'assistant', num: '09', label: 'Command Assistant', icon: '🎙️' },
    { id: 'alerts', num: '10', label: 'Multilingual Alerts', icon: '📢' },
    { id: 'citizen', num: '11', label: 'Citizen Verification', icon: '📱' },
    { id: 'accuracy', num: '12', label: 'Accuracy Eval', icon: '🎯' },
    { id: 'recovery', num: '13', label: 'Recovery Planner', icon: '🏗️' },
    { id: 'report', num: '14', label: 'SITREP Report', icon: '📄' },
    { id: 'about', num: '15', label: 'About & Docs', icon: 'ℹ️' }
  ];

  const state = {
    activeTab: 'dashboard',
    online: navigator.onLine !== false,
    simulatedOffline: false,
    syncQueue: JSON.parse(localStorage.getItem(STORAGE_KEY_QUEUE) || '[]'),
    geminiApiKey: (window.AEGIS_ENV && window.AEGIS_ENV.GEMINI_API_KEY) || localStorage.getItem(STORAGE_KEY_API) || '',
    demoLoaded: true,

    // Sensors & Ingestion
    uavPose: { ...global.AEGIS_DEMO.DEFAULT_UAV_POSE },
    intrinsics: { ...global.AEGIS_DEMO.DEFAULT_INTRINSICS },
    rainfallMmHr: 68,
    rainfall24hMm: 215,
    uploadedSources: [
      { id: 'SRC-1', name: 'Sentinel-2 Pre-Flood (2026-11-18)', tag: 'Satellite', type: 'Optical Pre', status: 'Normalized', size: '18.4 MB' },
      { id: 'SRC-2', name: 'Cartosat-3 Post-Flood (2026-12-01)', tag: 'Satellite', type: 'Optical Post (64% Cloud)', status: 'Cloud-Masked', size: '24.1 MB' },
      { id: 'SRC-3', name: 'EOS-04 / RISAT C-Band SAR Pass', tag: 'SAR', type: 'All-Weather Radar', status: 'Fused (Cloud-Gap Fill)', size: '31.7 MB' },
      { id: 'SRC-4', name: 'UAV-01 Adyar Corridor Sortie (1080p)', tag: 'UAV', type: 'Video + GNSS/IMU', status: 'Active Stream', size: '42.6 MB' },
      { id: 'SRC-5', name: 'Chennai OSM + NDMA Facility GIS', tag: 'GIS', type: 'Vector Network', status: 'Indexed', size: '4.2 MB' },
      { id: 'SRC-6', name: 'TN-SDMA Citizen Helpline Feed (5)', tag: 'Citizen', type: 'Geotagged Reports', status: 'Cross-Checked', size: '1.1 MB' }
    ],

    // Video Analytics
    videoPlaying: true,
    videoFrame: 24,
    totalFrames: 300,
    privacyMode: true,
    edgeMode: true,
    pipelineStage: 3,
    uploadedVideoUrl: null,
    uploadedImageUrl: null,
    webcamActive: false,
    realCvEnabled: true,
    cvOverlayMode: 'demo',
    showWaterMask: true,
    realCvDetections: [],
    realWaterPct: 0,
    cvEngineStatus: 'Demo Sortie (Click "Analyze Frame (Real CV)" or upload video)',
    uploadedVideoName: 'Demo UAV-01 Adyar Flood Sortie (Synthetic)',

    // Georeferencing
    gnssDropout: false,
    gcpCorrection: { active: false, dEastM: 0, dNorthM: 0, scale: 1, count: 0 },
    detections: [],
    gcps: [],
    groundTruths: [],
    preGcpMeanErrorM: null,

    // Map & Simulator
    mapLayers: {
      detections: true,
      ellipses: true,
      flood: true,
      heat: false,
      roads: true,
      facilities: true,
      vulnerability: true,
      popHeat: false,
      zones: true,
      corridors: true,
      suggestedFlight: true,
      swarm: false
    },
    useOfflineTiles: true,
    swarmCount: 3,
    view3D: false,
    swipeRatio: 50,
    simWaterRiseM: 0.0,
    simTimeHours: 0,
    simRainfallMmHr: 68,
    selectedDetectionId: 'DET-001',
    highlightedMapTarget: null,

    // GIS & Citizen
    zones: JSON.parse(JSON.stringify(global.AEGIS_DEMO.ZONES)),
    facilities: JSON.parse(JSON.stringify(global.AEGIS_DEMO.FACILITIES)),
    roads: JSON.parse(JSON.stringify(global.AEGIS_DEMO.ROADS)),
    safeCorridors: JSON.parse(JSON.stringify(global.AEGIS_DEMO.SAFE_CORRIDORS)),
    floodPolygons: JSON.parse(JSON.stringify(global.AEGIS_DEMO.FLOOD_POLYGONS)),
    citizenReports: JSON.parse(JSON.stringify(global.AEGIS_DEMO.CITIZEN_REPORTS)),

    // Prioritization formula weights
    weights: { pop: 1.0, vuln: 1.0, dmg: 1.0, urg: 1.0, acc: 1.0 },

    // Agents & Recommendations
    agents: [],
    pipelineRunning: false,
    recommendations: [],
    criticDebates: [],
    resources: { boats: 6, ambulances: 5, helicopters: 2, rescueTeams: 8 },
    auditLog: [
      { ts: '2026-12-01T04:15:12Z', actor: 'System', action: 'Loaded Chennai / Adyar River Flood Demo Scenario (40 detections, 4 zones).' },
      { ts: '2026-12-01T04:16:05Z', actor: 'Coordinator', action: 'Initial 12-agent pipeline ready. Awaiting human verification or re-run.' }
    ],
    activityLog: [
      { ts: '04:15:12', agent: 'Data Ingestion', msg: 'Normalized 6 multi-source feeds (UAV, Cartosat-3, EOS-04 SAR, GIS, Citizen).' },
      { ts: '04:15:24', agent: 'Vision Detection', msg: 'Detected 40 objects: 15 people (3 rescue-critical), 10 vehicles, 15 buildings.' },
      { ts: '04:15:31', agent: 'Georeferencing', msg: 'Computed WGS84 coordinates & 1σ error ellipses via pinhole + ray-ground model.' },
      { ts: '04:15:42', agent: 'Change Detection', msg: 'Applied EOS-04 SAR cloud-gap fallback over Zones A (78% cloud) & C (86% cloud).' },
      { ts: '04:15:56', agent: 'Critic Agent', msg: 'Flagged CR-103 contradiction & DET-040 low confidence (0.74); routed UAV sweep.' }
    ],

    // Assistant & Alerts
    chatHistory: [
      { role: 'assistant', text: 'AEGIS Command Assistant online. Ask me about reachable hospitals, rescue-critical survivors, flood depths, or georeferencing error.' }
    ],
    selectedAlertLang: 'en',
    selectedAlertZone: 'Z-A'
  };

  const listeners = new Set();

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function notify(reason = 'update') {
    listeners.forEach((fn) => {
      try { fn(state, reason); } catch (e) { console.error(e); }
    });
  }

  function isOnline() {
    return state.online && !state.simulatedOffline;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      info: 'border-cyan-500/50 bg-[#0d1b31] text-cyan-100',
      success: 'border-emerald-500/50 bg-[#09211b] text-emerald-100',
      warning: 'border-amber-500/50 bg-[#261a08] text-amber-100',
      error: 'border-red-500/50 bg-[#2a0c10] text-red-100'
    };
    const toast = document.createElement('div');
    toast.className = `px-3.5 py-2.5 rounded-lg border text-xs shadow-xl backdrop-blur transition-all duration-300 ${colors[type] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 3400);
  }

  function addAudit(actor, action) {
    const entry = { ts: new Date().toISOString(), actor, action };
    state.auditLog.unshift(entry);
    if (!isOnline()) {
      state.syncQueue.push({ id: `Q-${Date.now()}`, ...entry });
      localStorage.setItem(STORAGE_KEY_QUEUE, JSON.stringify(state.syncQueue));
      showToast(`Offline: queued "${action.slice(0, 42)}..." for sync`, 'warning');
    }
    notify('audit');
  }

  function flushSyncQueue() {
    if (!isOnline() || state.syncQueue.length === 0) return;
    const count = state.syncQueue.length;
    state.syncQueue = [];
    localStorage.setItem(STORAGE_KEY_QUEUE, '[]');
    showToast(`Synced ${count} queued offline action(s) to command log`, 'success');
    notify('sync');
  }

  function recomputeGeoreferencing() {
    const scenario = global.AEGIS_DEMO.buildScenarioData(state.uavPose, state.intrinsics, {
      gnssDropout: state.gnssDropout,
      gcpCorrection: state.gcpCorrection
    });
    state.detections = scenario.detections;
    // Preserve any user-edited GCP true coords if already initialized
    if (state.gcps.length === 0) {
      state.gcps = scenario.gcps;
    } else {
      state.gcps = state.gcps.map((g) => {
        const refDet = state.detections.find((d) => d.id === g.detRef);
        return refDet ? { ...g, predictedLat: refDet.rawLat, predictedLon: refDet.rawLon } : g;
      });
    }
    state.groundTruths = scenario.groundTruths;

    // Also store baseline pre-GCP accuracy once
    if (state.preGcpMeanErrorM === null && !state.gcpCorrection.active) {
      const preEval = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);
      state.preGcpMeanErrorM = preEval.meanErrorM;
    }
    notify('georef');
  }

  function loadDemoScenario() {
    state.uavPose = { ...global.AEGIS_DEMO.DEFAULT_UAV_POSE };
    state.intrinsics = { ...global.AEGIS_DEMO.DEFAULT_INTRINSICS };
    state.gnssDropout = false;
    state.gcpCorrection = { active: false, dEastM: 0, dNorthM: 0, scale: 1, count: 0 };
    state.gcps = [];
    state.preGcpMeanErrorM = null;
    state.zones = JSON.parse(JSON.stringify(global.AEGIS_DEMO.ZONES));
    state.facilities = JSON.parse(JSON.stringify(global.AEGIS_DEMO.FACILITIES));
    state.roads = JSON.parse(JSON.stringify(global.AEGIS_DEMO.ROADS));
    state.citizenReports = JSON.parse(JSON.stringify(global.AEGIS_DEMO.CITIZEN_REPORTS));
    state.simWaterRiseM = 0;
    state.simTimeHours = 0;
    state.simRainfallMmHr = 68;
    state.rainfallMmHr = 68;
    recomputeGeoreferencing();
    if (global.AEGIS_AGENTS && global.AEGIS_AGENTS.initDefaults) {
      global.AEGIS_AGENTS.initDefaults();
    }
    addAudit('Operator', 'Loaded/reset Chennai Adyar Flood Demo Scenario.');
    showToast('Demo Flood Scenario loaded (40 detections, 4 zones, Chennai)', 'success');
    notify('demo-load');
  }

  function setApiKey(key) {
    state.geminiApiKey = (key || '').trim();
    if (state.geminiApiKey) {
      localStorage.setItem(STORAGE_KEY_API, state.geminiApiKey);
      showToast('Gemini API key saved (gemini-2.5-flash active)', 'success');
    } else {
      localStorage.removeItem(STORAGE_KEY_API);
      showToast('Switched to Offline Demo Mock AI Mode', 'info');
    }
    notify('apikey');
  }

  window.addEventListener('online', () => {
    state.online = true;
    flushSyncQueue();
    notify('network');
  });
  window.addEventListener('offline', () => {
    state.online = false;
    showToast('Network offline — PWA cached mode & sync queue active', 'warning');
    notify('network');
  });

  global.AEGIS_STATE = {
    TABS,
    state,
    subscribe,
    notify,
    isOnline,
    showToast,
    addAudit,
    flushSyncQueue,
    recomputeGeoreferencing,
    loadDemoScenario,
    setApiKey
  };
})(window);
