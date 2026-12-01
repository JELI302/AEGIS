/**
 * AEGIS Real-Life Video Analytics & Edge AI Engine
 * - Real-time Computer Vision on uploaded Video (MP4/WebM), Photo (JPG/PNG), Live Camera, or active Canvas
 * - Hybrid CV Pipeline: TensorFlow.js COCO-SSD + Real Pixel Floodwater Segmentation
 *   + Spatial Structural/Cluster & Temporal Motion Detector (works both online & offline)
 * - Optional Gemini 2.5 Flash Multimodal Vision scan
 * - True pixel Privacy Mode (canvas Gaussian blur on faces & license plates)
 */
(function (global) {
  let animHandle = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let cocoModel = null;
  let cocoLoading = false;
  let cocoFailed = false;
  let cvBusy = false;
  let lastCvTime = 0;
  let prevGrayBuffer = null;
  let activeImageEl = null;
  let activeStream = null;

  const PIPELINE_STAGES = [
    'Frame Extraction',
    'Preprocessing',
    'Detection',
    'Classification',
    'Georeferencing',
    'Damage Scoring',
    'Output'
  ];

  // Offscreen analysis canvas (640x360 for sharper aerial COCO-SSD + spatial CV)
  const procCanvas = document.createElement('canvas');
  procCanvas.width = 640;
  procCanvas.height = 360;
  const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

  // Offscreen water-mask overlay canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = 640;
  maskCanvas.height = 360;
  const maskCtx = maskCanvas.getContext('2d');
  let hasWaterMask = false;

  function preloadCocoBackground() {
    if (cocoModel || cocoLoading || cocoFailed || !global.cocoSsd) return;
    cocoLoading = true;
    const loadPromise = global.cocoSsd.load({ base: 'lite_mobilenet_v2' });
    const timeoutPromise = new Promise((_, rej) => setTimeout(() => rej(new Error('Model load timeout')), 12000));
    Promise.race([loadPromise, timeoutPromise])
      .then((m) => {
        cocoModel = m;
        global.AEGIS_STATE.state.cvEngineStatus = 'TF.js COCO-SSD + Pixel Flood-Mask CV Active';
        const badge = document.getElementById('cv-engine-status');
        if (badge) badge.textContent = global.AEGIS_STATE.state.cvEngineStatus;
        global.AEGIS_STATE.showToast('COCO-SSD neural model ready!', 'success');
      })
      .catch((err) => {
        cocoFailed = true;
        console.warn('COCO-SSD skipped, using fast Pixel/Spatial/Motion CV:', err.message);
      })
      .finally(() => {
        cocoLoading = false;
      });
  }

  async function ensureCocoModel() {
    if (cocoModel) return cocoModel;
    preloadCocoBackground();
    return null;
  }

  function boxIoU(a, b) {
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.w, b.x + b.w);
    const y2 = Math.min(a.y + a.h, b.y + b.h);
    if (x2 <= x1 || y2 <= y1) return 0;
    const inter = (x2 - x1) * (y2 - y1);
    return inter / (a.w * a.h + b.w * b.h - inter);
  }

  /**
   * Real pixel-level Floodwater Segmentation + Spatial Structural/Color-Cluster + Motion Grid
   */
  function analyzeFramePixels(sourceElOrCanvas) {
    const W = procCanvas.width;
    const H = procCanvas.height;
    procCtx.drawImage(sourceElOrCanvas, 0, 0, W, H);
    const imgData = procCtx.getImageData(0, 0, W, H);
    const data = imgData.data;

    const waterMask = new Uint8Array(W * H);
    const gray = new Uint8Array(W * H);
    const maskImg = maskCtx.createImageData(W, H);
    const mData = maskImg.data;
    let waterPixels = 0;

    // 20x12 spatial feature grid
    const cols = 20, rows = 12;
    const cw = W / cols, ch = H / rows;
    const motionGrid = new Float32Array(cols * rows);
    const brightObjGrid = new Float32Array(cols * rows);
    const alertColorGrid = new Float32Array(cols * rows);
    const edgeGrid = new Float32Array(cols * rows);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const p = idx * 4;
        const r = data[p], g = data[p + 1], b = data[p + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) | 0;
        gray[idx] = lum;

        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        // Water detection: cool cyan/blue water OR murky/silty floodwater
        const isBlueWater = b > r + 5 && b >= g - 10 && lum > 22 && lum < 200;
        const isMuddyFlood = r >= b && Math.abs(r - g) < 26 && sat < 0.36 && lum > 42 && lum < 142;

        const gx = Math.min(cols - 1, (x / cw) | 0);
        const gy = Math.min(rows - 1, (y / ch) | 0);
        const gIdx = gy * cols + gx;

        if (isBlueWater || isMuddyFlood) {
          waterMask[idx] = 1;
          waterPixels++;
          mData[p] = 6;
          mData[p + 1] = 182;
          mData[p + 2] = 212;
          mData[p + 3] = 82; // translucent cyan flood overlay
        } else {
          // Non-water pixel: check for high-contrast structure, vehicle, or high-vis person/clothing
          if (lum > 155 && sat < 0.25) brightObjGrid[gIdx] += 1;
          if ((r > 145 && g < 110 && b < 110) || (r > 170 && g > 140 && b < 90)) alertColorGrid[gIdx] += 1;
        }

        if (x > 0 && y > 0) {
          const edge = Math.abs(lum - gray[idx - 1]) + Math.abs(lum - gray[idx - W]);
          if (edge > 45) edgeGrid[gIdx] += 1;
        }

        if (prevGrayBuffer) {
          const diff = Math.abs(lum - prevGrayBuffer[idx]);
          if (diff > 22) motionGrid[gIdx] += 1;
        }
      }
    }

    maskCtx.putImageData(maskImg, 0, 0);
    hasWaterMask = true;
    prevGrayBuffer = gray;

    const waterPct = Number(((waterPixels / (W * H)) * 100).toFixed(1));
    return {
      waterMask, waterPct, motionGrid, brightObjGrid, alertColorGrid, edgeGrid,
      cols, rows, cw, ch, W, H
    };
  }

  function computeWaterOverlap(bbox960, analysis) {
    const sx = analysis.W / 960;
    const sy = analysis.H / 540;
    const x1 = Math.max(0, Math.floor(bbox960.x * sx));
    const x2 = Math.min(analysis.W - 1, Math.floor((bbox960.x + bbox960.w) * sx));
    const y1 = Math.max(0, Math.floor((bbox960.y + bbox960.h * 0.6) * sy));
    const y2 = Math.min(analysis.H - 1, Math.floor((bbox960.y + bbox960.h * 1.12) * sy));
    let total = 0, water = 0;
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        total++;
        if (analysis.waterMask[y * analysis.W + x]) water++;
      }
    }
    return total > 0 ? water / total : 0;
  }

  /** Run real CV (COCO-SSD + Floodwater Mask + Hybrid Spatial/Motion fallback) */
  async function runRealCvFrame(sourceEl, forceSwitchMode = false) {
    const { state } = global.AEGIS_STATE;
    if (cvBusy || !sourceEl) return;
    cvBusy = true;

    const statusEl = document.getElementById('cv-engine-status');
    if (statusEl) statusEl.textContent = '⏳ Analyzing pixels (COCO-SSD + Floodwater Mask)...';

    try {
      if (forceSwitchMode) state.cvOverlayMode = 'real';

      const analysis = analyzeFramePixels(sourceEl);
      state.realWaterPct = analysis.waterPct;
      const sx1920 = 1920 / analysis.W;
      const sy1080 = 1080 / analysis.H;
      const sx960 = 960 / analysis.W;
      const sy540 = 540 / analysis.H;

      const model = await ensureCocoModel();
      const detected = [];

      // 1. TensorFlow.js COCO-SSD Neural Object Detection
      if (model) {
        const preds = await model.detect(procCanvas, 20, 0.22);
        state.cvEngineStatus = `TF.js COCO-SSD + Pixel Flood-Mask (${preds.length} neural hits)`;
        preds.forEach((p, i) => {
          const clsLower = p.class.toLowerCase();
          let objClass = 'Object';
          if (clsLower === 'person') objClass = 'Person';
          else if (['car', 'truck', 'bus', 'motorcycle', 'bicycle', 'boat', 'train', 'airplane'].includes(clsLower)) objClass = 'Vehicle';
          else objClass = `Structure/${p.class}`;

          const [bx, by, bw, bh] = p.bbox;
          const bbox960 = { x: bx * sx960, y: by * sy540, w: bw * sx960, h: bh * sy540 };
          const overlap = computeWaterOverlap(bbox960, analysis);
          const rescueCritical = objClass === 'Person' && (overlap > 0.16 || analysis.waterPct > 25);

          detected.push({
            id: `CV-${String(detected.length + 1).padStart(3, '0')}`,
            object_class: objClass,
            rawLabel: p.class,
            rescueCritical,
            waterOverlapPct: Math.round(overlap * 100),
            reason: rescueCritical
              ? `COCO-SSD Person (${Math.round(p.score * 100)}%) in ${Math.round(overlap * 100)}% floodwater contact`
              : `COCO-SSD: ${p.class} (${Math.round(p.score * 100)}%)`,
            bbox: {
              x: Math.round(bx * sx1920),
              y: Math.round(by * sy1080),
              w: Math.max(24, Math.round(bw * sx1920)),
              h: Math.max(24, Math.round(bh * sy1080))
            },
            confidence: Number(p.score.toFixed(2)),
            frameNumber: state.videoFrame,
            source: 'TFJS-COCO-SSD'
          });
        });
      }

      // 2. Hybrid Spatial + Motion Aerial Detector (catches overhead buildings, boats/vehicles, & high-vis targets)
      const cellArea = analysis.cw * analysis.ch;
      for (let r = 1; r < analysis.rows - 1; r++) {
        for (let c = 1; c < analysis.cols - 1; c++) {
          if (detected.length >= 14) break;
          const gIdx = r * analysis.cols + c;
          const motionScore = analysis.motionGrid[gIdx] / cellArea;
          const alertScore = analysis.alertColorGrid[gIdx] / cellArea;
          const edgeScore = analysis.edgeGrid[gIdx] / cellArea;
          const brightScore = analysis.brightObjGrid[gIdx] / cellArea;

          let candClass = null;
          let candConf = 0;
          let candReason = '';

          if (alertScore > 0.06 && edgeScore > 0.08) {
            candClass = 'Person';
            candConf = Math.min(0.89, 0.62 + alertScore * 1.4);
            candReason = 'Spatial CV: High-vis survivor/object signature near water';
          } else if (motionScore > 0.15) {
            candClass = 'Vehicle';
            candConf = Math.min(0.86, 0.58 + motionScore);
            candReason = 'Motion CV: Moving vehicle/craft across frames';
          } else if (brightScore > 0.28 && edgeScore > 0.14 && !model) {
            candClass = 'Building';
            candConf = Math.min(0.84, 0.56 + edgeScore);
            candReason = 'Spatial Edge CV: Rooftop / urban structure footprint';
          }

          if (!candClass) continue;

          const bx = c * analysis.cw;
          const by = r * analysis.ch;
          const bw = analysis.cw * (candClass === 'Building' ? 1.8 : 1.15);
          const bh = analysis.ch * (candClass === 'Building' ? 1.6 : 1.25);

          const candBox1920 = {
            x: Math.round(bx * sx1920),
            y: Math.round(by * sy1080),
            w: Math.round(bw * sx1920),
            h: Math.round(bh * sy1080)
          };

          if (detected.some((d) => boxIoU(d.bbox, candBox1920) > 0.25)) continue;

          const overlap = computeWaterOverlap({ x: bx * sx960, y: by * sy540, w: bw * sx960, h: bh * sy540 }, analysis);
          const rescueCritical = candClass === 'Person' && (overlap > 0.14 || analysis.waterPct > 20);

          detected.push({
            id: `PX-${String(detected.length + 1).padStart(3, '0')}`,
            object_class: candClass,
            rescueCritical,
            waterOverlapPct: Math.round(overlap * 100),
            reason: rescueCritical ? `${candReason} (${Math.round(overlap * 100)}% water contact)` : candReason,
            bbox: candBox1920,
            confidence: Number(candConf.toFixed(2)),
            frameNumber: state.videoFrame,
            source: 'Pixel-Flood-CV'
          });
        }
      }

      if (!model) {
        state.cvEngineStatus = `Hybrid Pixel/Spatial/Motion CV (${detected.length} hits, ${analysis.waterPct}% water)`;
      } else {
        state.cvEngineStatus = `TF.js COCO-SSD + Pixel Flood CV (${detected.length} hits, ${analysis.waterPct}% water)`;
      }

      state.realCvDetections = detected;
      state.pipelineStage = 4;
      const stageEl = document.getElementById('pipeline-stage-strip');
      if (stageEl) updatePipelineHighlight(stageEl, state.pipelineStage);
      const listEl = document.getElementById('live-cv-list');
      if (listEl) updateLiveCvSidebar(listEl);
    } catch (err) {
      console.error('Real CV error:', err);
      state.cvEngineStatus = `CV Error: ${err.message}`;
    } finally {
      cvBusy = false;
    }
  }

  /** Optional Gemini 2.5 Flash Multimodal Vision analysis on the active frame */
  async function analyzeFrameWithGemini() {
    const { state, showToast, addAudit } = global.AEGIS_STATE;
    const canvas = document.getElementById('uav-video-canvas');
    if (!canvas) return;
    if (!state.geminiApiKey) {
      showToast('Set a Gemini API key (top bar "🔑 Gemini Key") to run Gemini 2.5 Flash Vision on this frame.', 'warning');
      return;
    }

    showToast('Sending frame pixels to Gemini 2.5 Flash Vision...', 'info');
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const b64 = dataUrl.split(',')[1];
    const res = await global.AEGIS_GEMINI.callGemini({
      systemInstruction: 'You are AEGIS disaster vision analyzer. Detect people, vehicles, damaged/flooded buildings, and rooftop survivors in the image. Return JSON: {"water_coverage_pct": number, "detections": [{"object_class": "Person"|"Vehicle"|"Building", "rescue_critical": boolean, "reason": string, "confidence": number, "box_2d": [ymin, xmin, ymax, xmax]}]} where box_2d uses 0..1000 normalized coordinates.',
      prompt: 'Analyze this disaster/aerial frame for flood extent, people (flag rooftop/in-water as rescue_critical), vehicles, and buildings.',
      imageBase64: b64,
      mimeType: 'image/jpeg',
      expectJson: true
    });

    if (!res.ok || !res.data?.detections) {
      showToast(`Gemini Vision failed: ${res.reason || 'no detections returned'}`, 'warning');
      return;
    }

    state.cvOverlayMode = 'real';
    state.realWaterPct = res.data.water_coverage_pct ?? state.realWaterPct;
    state.cvEngineStatus = `Gemini 2.5 Flash Multimodal Vision (${res.data.detections.length} hits)`;
    state.realCvDetections = res.data.detections.map((d, i) => {
      const [ymin, xmin, ymax, xmax] = d.box_2d || [200, 200, 400, 400];
      return {
        id: `GEM-${String(i + 1).padStart(3, '0')}`,
        object_class: d.object_class || 'Person',
        rescueCritical: !!d.rescue_critical,
        reason: d.reason || 'Gemini Multimodal Vision detection',
        bbox: {
          x: Math.round((xmin / 1000) * 1920),
          y: Math.round((ymin / 1000) * 1080),
          w: Math.max(24, Math.round(((xmax - xmin) / 1000) * 1920)),
          h: Math.max(24, Math.round(((ymax - ymin) / 1000) * 1080))
        },
        confidence: d.confidence || 0.9,
        frameNumber: state.videoFrame,
        source: 'Gemini-2.5-Vision'
      };
    });

    addAudit('Vision Detection Agent', `Gemini 2.5 Flash detected ${state.realCvDetections.length} objects on frame.`);
    showToast(`Gemini Vision detected ${state.realCvDetections.length} objects!`, 'success');
    const listEl = document.getElementById('live-cv-list');
    if (listEl) updateLiveCvSidebar(listEl);
  }

  /** Project real CV detections into WGS84 coordinates and sync into Georeferencing & Map */
  function pushRealDetectionsToGeo() {
    const { state, showToast, addAudit, notify } = global.AEGIS_STATE;
    if (state.realCvDetections.length === 0) {
      showToast('No Real CV detections yet — click "Analyze Frame (Real CV)" first.', 'warning');
      return;
    }
    const projected = state.realCvDetections.map((d) => {
      const px = d.bbox.x + d.bbox.w / 2;
      const py = d.bbox.y + d.bbox.h / 2;
      const geo = global.AEGIS_MATH.pixelToGeo(px, py, state.uavPose, state.intrinsics, {
        gnssDropout: state.gnssDropout,
        gcpCorrection: state.gcpCorrection
      });
      return {
        ...d,
        zoneId: 'Z-A',
        pose: { ...state.uavPose },
        latitude: geo.lat,
        longitude: geo.lon,
        rawLat: geo.lat,
        rawLon: geo.lon,
        timestamp: new Date().toISOString(),
        uncertainty_m: geo.uncertaintyM,
        semiMajorM: geo.semiMajorM,
        semiMinorM: geo.semiMinorM,
        azimuthDeg: geo.azimuthDeg,
        offNadirDeg: geo.offNadirDeg,
        geoMode: geo.mode
      };
    });

    const nonLive = state.detections.filter((d) => !d.id.startsWith('CV-') && !d.id.startsWith('GEM-') && !d.id.startsWith('PX-'));
    state.detections = [...projected, ...nonLive];
    addAudit('Georeferencing Agent', `Georeferenced ${projected.length} Real CV detections into WGS84.`);
    showToast(`Synced ${projected.length} Real CV detections to Georeferencing & Map!`, 'success');
    notify('georef');
  }

  function isRealMediaActive() {
    const { state } = global.AEGIS_STATE;
    return !!(state.uploadedVideoUrl || state.uploadedImageUrl || state.webcamActive);
  }

  function renderFrameToCanvas(canvas, frameNum, options = {}) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const scaleX = W / 1920;
    const scaleY = H / 1080;
    const {
      privacyMode = true,
      showAffectedHighlight = true,
      videoElement = null,
      imageElement = null,
      focusDetectionId = null
    } = options;
    const { state } = global.AEGIS_STATE;
    const realMedia = !!(videoElement || imageElement);
    const useRealBoxes = realMedia || state.cvOverlayMode === 'real';

    ctx.clearRect(0, 0, W, H);

    // 1. Base imagery
    if (videoElement && videoElement.readyState >= 2) {
      ctx.drawImage(videoElement, 0, 0, W, H);
    } else if (imageElement && imageElement.complete && imageElement.naturalWidth > 0) {
      ctx.drawImage(imageElement, 0, 0, W, H);
    } else {
      const panX = Math.sin(frameNum * 0.02) * 18;
      const panY = ((frameNum * 1.4) % 120) - 60;
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#1e293b');
      bgGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 10;
      for (let gx = -100; gx < W + 120; gx += 180) {
        ctx.beginPath(); ctx.moveTo(gx + panX, 0); ctx.lineTo(gx + panX + 45, H); ctx.stroke();
      }
      for (let gy = -100; gy < H + 120; gy += 150) {
        ctx.beginPath(); ctx.moveTo(0, gy + panY * 0.5); ctx.lineTo(W, gy + panY * 0.5 + 20); ctx.stroke();
      }

      ctx.fillStyle = 'rgba(14, 116, 144, 0.58)';
      ctx.beginPath();
      ctx.moveTo(0, H * 0.42);
      ctx.bezierCurveTo(W * 0.3, H * 0.30, W * 0.65, H * 0.62, W, H * 0.45);
      ctx.lineTo(W, H * 0.92);
      ctx.bezierCurveTo(W * 0.6, H * 0.85, W * 0.3, H * 0.72, 0, H * 0.80);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)';
      ctx.lineWidth = 1.5;
      for (let r = 0; r < 14; r++) {
        const rx = ((r * 83 + frameNum * 2.5) % (W - 60)) + 20;
        const ry = H * 0.46 + (r % 5) * 32;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + 26, ry + 3); ctx.stroke();
      }

      const rooftops = [
        { x: 130, y: 120, w: 96, h: 74, submerged: true },
        { x: 295, y: 130, w: 88, h: 72, submerged: true },
        { x: 540, y: 155, w: 102, h: 80, submerged: true },
        { x: 680, y: 170, w: 90, h: 72, submerged: false },
        { x: 380, y: 250, w: 92, h: 76, submerged: true }
      ];
      rooftops.forEach((b) => {
        ctx.fillStyle = b.submerged ? '#475569' : '#64748b';
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = b.submerged ? '#38bdf8' : '#94a3b8';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      });
    }

    // 2. Real Pixel Floodwater Segmentation Overlay (when active)
    if (useRealBoxes && state.showWaterMask && hasWaterMask) {
      ctx.save();
      ctx.drawImage(maskCanvas, 0, 0, W, H);
      ctx.restore();
    } else if (showAffectedHighlight && !realMedia) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(W * 0.08, H * 0.24);
      ctx.lineTo(W * 0.88, H * 0.28);
      ctx.lineTo(W * 0.92, H * 0.84);
      ctx.lineTo(W * 0.06, H * 0.79);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('AFFECTED FLOOD EXTENT (SAR + UAV FUSED)', W * 0.09, H * 0.225);
      ctx.restore();
    }

    // 3. Draw detections
    let visibleDets = [];
    if (useRealBoxes) {
      visibleDets = state.realCvDetections;
    } else {
      visibleDets = state.detections.filter((d) => Math.abs(d.frameNumber - frameNum) <= 42);
      if (focusDetectionId) {
        const target = state.detections.find((d) => d.id === focusDetectionId);
        if (target && !visibleDets.some((d) => d.id === target.id)) {
          visibleDets = [target, ...visibleDets.slice(0, 6)];
        }
      }
    }

    const pulseAlpha = 0.55 + 0.45 * Math.sin(Date.now() * 0.01);

    visibleDets.forEach((det) => {
      const drift = useRealBoxes ? 0 : (frameNum - det.frameNumber) * 0.8;
      const x = Math.max(4, Math.min(W - 30, det.bbox.x * scaleX + drift * 0.4));
      const y = Math.max(16, Math.min(H - 20, det.bbox.y * scaleY));
      const bw = Math.max(20, det.bbox.w * scaleX);
      const bh = Math.max(22, det.bbox.h * scaleY);

      if (!realMedia && !useRealBoxes) {
        if (det.object_class === 'Person') {
          ctx.fillStyle = det.rescueCritical ? '#fca5a5' : '#fde047';
          ctx.beginPath();
          ctx.arc(x + bw / 2, y + bh * 0.25, Math.max(4, bw * 0.25), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(x + bw * 0.3, y + bh * 0.4, bw * 0.4, bh * 0.5);
        } else if (det.object_class === 'Vehicle') {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(x + 2, y + 3, bw - 4, bh - 6);
        }
      }

      if (privacyMode && (det.object_class === 'Person' || det.object_class === 'Vehicle')) {
        const rx = Math.floor(x + 2);
        const rw = Math.max(10, Math.floor(bw - 4));
        const ry = det.object_class === 'Person' ? Math.floor(y + 1) : Math.floor(y + bh * 0.65);
        const rh = det.object_class === 'Person' ? Math.max(8, Math.floor(bh * 0.28)) : Math.max(8, Math.floor(bh * 0.28));
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        if (realMedia && 'filter' in ctx) {
          ctx.filter = 'blur(11px)';
          if (videoElement && videoElement.readyState >= 2) ctx.drawImage(videoElement, 0, 0, W, H);
          else if (imageElement) ctx.drawImage(imageElement, 0, 0, W, H);
          ctx.filter = 'none';
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(rx, ry, rw, rh);
        }
        ctx.restore();
      }

      const colorMap = { Person: '#facc15', Vehicle: '#38bdf8', Building: '#a78bfa' };
      const strokeColor = det.rescueCritical ? `rgba(239, 68, 68, ${pulseAlpha})` : (colorMap[det.object_class] || '#22d3ee');

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = det.rescueCritical || det.id === focusDetectionId ? 3 : 2;
      ctx.strokeRect(x, y, bw, bh);

      const labelText = det.rescueCritical
        ? `RESCUE-CRITICAL • ${det.id} (${Math.round(det.confidence * 100)}%)`
        : `${det.object_class} ${det.id} (${Math.round(det.confidence * 100)}%)`;

      ctx.font = 'bold 10px monospace';
      const textW = ctx.measureText(labelText).width + 8;
      ctx.fillStyle = det.rescueCritical ? '#dc2626' : 'rgba(7, 14, 27, 0.88)';
      ctx.fillRect(x, Math.max(0, y - 16), textW, 15);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, x + 4, Math.max(11, y - 5));
    });

    // 4. HUD Telemetry Stamp
    ctx.fillStyle = 'rgba(6, 11, 20, 0.82)';
    ctx.fillRect(8, 8, 560, 22);
    ctx.fillStyle = useRealBoxes ? '#10b981' : '#22d3ee';
    ctx.font = '11px monospace';
    ctx.fillText(
      useRealBoxes
        ? `REAL CV | OBJS:${visibleDets.length} | WATER:${state.realWaterPct}% | MASK:${state.showWaterMask ? 'ON' : 'OFF'} | PRIVACY:${privacyMode ? 'BLUR' : 'OFF'}`
        : `DEMO UAV-01 | FR:${String(frameNum).padStart(3, '0')}/300 | PRIVACY:${privacyMode ? 'ON' : 'OFF'} | EDGE:${state.edgeMode ? 'INT8' : 'FP32'}`,
      14,
      23
    );
  }

  function updateLiveCvSidebar(listEl) {
    const { state } = global.AEGIS_STATE;
    const useReal = isRealMediaActive() || state.cvOverlayMode === 'real';
    const list = useReal ? state.realCvDetections : state.detections.filter((d) => d.rescueCritical);
    const engineBadge = document.getElementById('cv-engine-status');
    if (engineBadge) engineBadge.textContent = state.cvEngineStatus;
    const headingEl = document.getElementById('cv-list-heading');
    if (headingEl) {
      headingEl.textContent = useReal ? `Real CV Detections (${state.realCvDetections.length})` : 'RESCUE-CRITICAL Flags';
    }
    const backBtn = document.getElementById('btn-back-demo-vid');
    if (backBtn) backBtn.classList.toggle('hidden', !useReal);

    if (useReal && list.length === 0) {
      listEl.innerHTML = `<div class="p-3 rounded bg-slate-900/80 border border-slate-800 text-xs text-slate-300 space-y-1">
        <div>Water/Flood Signature: <strong class="text-cyan-300">${state.realWaterPct}%</strong> of frame</div>
        <div class="text-slate-400">No objects met threshold yet — click <b>⚡ Analyze Frame (Real CV)</b> or <b>✨ Gemini Vision Scan</b>.</div>
      </div>`;
      return;
    }

    listEl.innerHTML = list.map((d) => `
      <div class="p-2.5 rounded ${d.rescueCritical ? 'bg-red-950/35 border-red-500/40' : 'bg-slate-900/85 border-slate-700'} border text-xs space-y-1">
        <div class="flex justify-between font-bold ${d.rescueCritical ? 'text-red-300' : 'text-cyan-300'}">
          <span>${d.id} • ${d.object_class}${d.rescueCritical ? ' (RESCUE-CRITICAL)' : ''}</span>
          <span>${Math.round(d.confidence * 100)}%</span>
        </div>
        <p class="text-slate-300">${d.reason || `BBox (${d.bbox.x}, ${d.bbox.y}, ${d.bbox.w}×${d.bbox.h})`}</p>
      </div>
    `).join('');
  }

  function startVideoLoop() {
    stopVideoLoop();
    const tick = () => {
      const { state } = global.AEGIS_STATE;
      const canvas = document.getElementById('uav-video-canvas');
      if (canvas && state.activeTab === 'video') {
        const vidEl = document.getElementById('uploaded-video-el');
        const hasLiveVid = (state.uploadedVideoUrl || state.webcamActive) && vidEl && vidEl.readyState >= 2;
        const hasLiveImg = state.uploadedImageUrl && activeImageEl;

        if (hasLiveVid) {
          if (vidEl.duration && isFinite(vidEl.duration)) {
            state.videoFrame = Math.floor((vidEl.currentTime / vidEl.duration) * 299);
            const slider = document.getElementById('video-frame-slider');
            if (slider) slider.value = state.videoFrame;
          }
          if (state.realCvEnabled && performance.now() - lastCvTime > 450) {
            lastCvTime = performance.now();
            runRealCvFrame(vidEl);
          }
        } else if (!hasLiveImg && state.videoPlaying) {
          state.videoFrame = (state.videoFrame + 1) % state.totalFrames;
          state.pipelineStage = Math.floor((state.videoFrame / 18) % PIPELINE_STAGES.length);
          const slider = document.getElementById('video-frame-slider');
          if (slider) slider.value = state.videoFrame;
          const stageEl = document.getElementById('pipeline-stage-strip');
          if (stageEl) updatePipelineHighlight(stageEl, state.pipelineStage);
        }

        renderFrameToCanvas(canvas, state.videoFrame, {
          privacyMode: state.privacyMode,
          showAffectedHighlight: true,
          videoElement: hasLiveVid ? vidEl : null,
          imageElement: hasLiveImg ? activeImageEl : null
        });
      }
      animHandle = requestAnimationFrame(tick);
    };
    animHandle = requestAnimationFrame(tick);
  }

  function stopVideoLoop() {
    if (animHandle) {
      cancelAnimationFrame(animHandle);
      animHandle = null;
    }
  }

  function stopWebcam() {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
    global.AEGIS_STATE.state.webcamActive = false;
  }

  function updatePipelineHighlight(container, activeIdx) {
    const chips = container.querySelectorAll('[data-stage-idx]');
    chips.forEach((chip) => {
      const idx = Number(chip.getAttribute('data-stage-idx'));
      if (idx === activeIdx) {
        chip.className = 'px-2.5 py-1.5 rounded text-xs font-semibold bg-cyan-500/25 border border-cyan-400 text-cyan-200 transition';
      } else if (idx < activeIdx) {
        chip.className = 'px-2.5 py-1.5 rounded text-xs bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 transition';
      } else {
        chip.className = 'px-2.5 py-1.5 rounded text-xs bg-slate-800/80 border border-slate-700 text-slate-400 transition';
      }
    });
  }

  function exportAnnotatedVideo() {
    const canvas = document.getElementById('uav-video-canvas');
    const { showToast, addAudit } = global.AEGIS_STATE;
    if (!canvas || !canvas.captureStream || typeof MediaRecorder === 'undefined') {
      showToast('MediaRecorder unsupported; downloading PNG frame.', 'warning');
      if (canvas) {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `aegis-annotated-frame-${Date.now()}.png`;
        a.click();
      }
      return;
    }

    try {
      const stream = canvas.captureStream(20);
      recordedChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `aegis-annotated-uav-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        addAudit('Video Analytics', 'Exported annotated UAV WebM clip with privacy blurring.');
        showToast('Annotated video exported (.webm)!', 'success');
      };

      mediaRecorder.start();
      showToast('Recording 3.5s annotated clip...', 'info');
      setTimeout(() => {
        if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
      }, 3500);
    } catch (err) {
      showToast(`Export error: ${err.message}`, 'error');
    }
  }

  function renderVideoTab(container) {
    const { state, showToast } = global.AEGIS_STATE;
    const { EDGE_MODELS, EDGE_HARDWARE, EDGE_PYTHON_SCRIPT } = global.AEGIS_DEMO;
    const activeEdge = state.edgeMode ? EDGE_MODELS[2] : EDGE_MODELS[0];
    const realMode = isRealMediaActive() || state.cvOverlayMode === 'real';

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">03. Real-Life Onboard Video Analytics &amp; Edge Deployment</h2>
            <p class="text-xs text-slate-400">Real-time TF.js COCO-SSD + Pixel Floodwater Segmentation + Gemini 2.5 Flash Vision on uploaded video, photos, or live camera</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <label class="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer">
              📁 Upload Real Video/Photo
              <input id="video-upload-input" type="file" accept="video/*,image/*" class="hidden" />
            </label>
            <button id="btn-live-camera" class="px-3 py-1.5 rounded ${state.webcamActive ? 'bg-red-600 hover:bg-red-500' : 'bg-slate-800 hover:bg-slate-700 border border-slate-600'} text-white text-xs font-semibold">
              ${state.webcamActive ? '⏹ Stop Camera' : '📷 Live Camera / Drone Feed'}
            </button>
            <button id="btn-back-demo-vid" class="${realMode ? '' : 'hidden'} px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs">↩ Demo Sortie</button>
            <button id="btn-export-video" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">
              ⬇ Export Annotated Video
            </button>
          </div>
        </div>

        <!-- Inference Pipeline Strip -->
        <div class="cmd-card p-3">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span class="text-xs font-semibold uppercase tracking-wider text-cyan-300">Inference Pipeline Execution</span>
            <span id="cv-engine-status" class="text-[11px] font-mono text-emerald-300">${state.cvEngineStatus}</span>
          </div>
          <div id="pipeline-stage-strip" class="flex flex-wrap items-center gap-2">
            ${PIPELINE_STAGES.map((st, idx) => `
              <div data-stage-idx="${idx}" class="px-2.5 py-1.5 rounded text-xs bg-slate-800/80 border border-slate-700 text-slate-300">${idx + 1}. ${st}</div>
              ${idx < PIPELINE_STAGES.length - 1 ? '<span class="text-slate-500 text-xs">→</span>' : ''}
            `).join('')}
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <!-- Video Player & Controls -->
          <div class="xl:col-span-2 cmd-card p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="text-slate-300 font-medium">Feed: <span class="text-cyan-300">${state.uploadedVideoName}</span></span>
              <div class="flex flex-wrap items-center gap-3">
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input id="toggle-real-cv" type="checkbox" ${state.realCvEnabled ? 'checked' : ''} class="accent-emerald-400" />
                  <span>Live CV Loop</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input id="toggle-water-mask" type="checkbox" ${state.showWaterMask ? 'checked' : ''} class="accent-cyan-400" />
                  <span>Water Mask</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input id="toggle-privacy-mode" type="checkbox" ${state.privacyMode ? 'checked' : ''} class="accent-cyan-400" />
                  <span>Privacy Blur</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input id="toggle-edge-mode" type="checkbox" ${state.edgeMode ? 'checked' : ''} class="accent-amber-400" />
                  <span>Edge Mode</span>
                </label>
              </div>
            </div>

            <div class="relative rounded-lg overflow-hidden border border-slate-700 bg-black">
              <!-- Positioned off-screen (not display:none) so Chrome/Edge always decode video frames -->
              <video id="uploaded-video-el" style="position:fixed;left:-9999px;top:0;width:320px;height:180px;opacity:0.01;pointer-events:none;" loop muted playsinline crossorigin="anonymous"></video>
              <canvas id="uav-video-canvas" width="960" height="540" class="w-full h-auto block"></canvas>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button id="btn-play-pause" class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold">
                ${state.videoPlaying ? '⏸ Pause' : '▶ Play'}
              </button>
              <input id="video-frame-slider" type="range" min="0" max="299" value="${state.videoFrame}" class="flex-1 min-w-[120px] accent-cyan-400" />
              <button id="btn-offline-detect" class="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">
                ⚡ Analyze Frame (Real CV)
              </button>
              <button id="btn-gemini-vision" class="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold">
                ✨ Gemini Vision Scan
              </button>
            </div>
          </div>

          <!-- Telemetry & Live Detections -->
          <div class="space-y-4">
            <div class="cmd-card p-4 space-y-3">
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-bold text-amber-300">Edge Compute Telemetry</h3>
                <span class="px-2 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">Simulated Benchmark</span>
              </div>
              <div class="grid grid-cols-2 gap-2.5 text-xs">
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400">Runtime Mode</div>
                  <div class="text-sm font-bold text-cyan-300">${activeEdge.format}</div>
                </div>
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400">Throughput</div>
                  <div class="text-sm font-bold text-emerald-400">${activeEdge.fpsJetson} FPS</div>
                </div>
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400">Inference Latency</div>
                  <div class="text-sm font-bold text-white">${activeEdge.latencyMs} ms</div>
                </div>
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                  <div class="text-slate-400">Memory Footprint</div>
                  <div class="text-sm font-bold text-amber-300">${activeEdge.ramMb} MB</div>
                </div>
              </div>
            </div>

            <div class="cmd-card p-4 space-y-2.5 border-cyan-500/30">
              <div class="flex items-center justify-between gap-2">
                <h3 id="cv-list-heading" class="text-sm font-bold text-white">${realMode ? `Real CV Detections (${state.realCvDetections.length})` : 'RESCUE-CRITICAL Flags'}</h3>
                <button id="btn-push-geo" class="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold">📍 Georeference</button>
              </div>
              <div id="live-cv-list" class="space-y-2 max-h-60 overflow-y-auto"></div>
            </div>
          </div>
        </div>

        <!-- Edge Deployment Section -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="cmd-card p-4 space-y-3">
            <h3 class="text-sm font-bold text-cyan-300">Edge Model Quantization &amp; Target Hardware</h3>
            <div class="overflow-x-auto">
              <table class="w-full text-xs text-left">
                <thead class="text-slate-400 border-b border-slate-800">
                  <tr><th class="py-1.5">Model Variant</th><th>Size</th><th>FPS</th><th>Latency</th><th>mAP@50</th></tr>
                </thead>
                <tbody class="divide-y divide-slate-800/70">
                  ${EDGE_MODELS.map((m) => `
                    <tr class="${m.name === activeEdge.name ? 'bg-cyan-950/35 text-cyan-200' : 'text-slate-300'}">
                      <td class="py-1.5 font-medium">${m.name}</td>
                      <td>${m.sizeMb} MB</td>
                      <td class="text-emerald-400 font-mono">${m.fpsJetson}</td>
                      <td>${m.latencyMs} ms</td>
                      <td>${(m.map50 * 100).toFixed(0)}%</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              ${EDGE_HARDWARE.map((hw) => `
                <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">${hw.name}</div>
                  <div class="text-[11px] text-cyan-300">${hw.accelerator} • ${hw.fps}</div>
                  <div class="text-[11px] text-slate-400">${hw.notes}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="cmd-card p-4 space-y-2.5">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-cyan-300">Exportable Python Edge Script (YOLOv8-nano + ONNX)</h3>
              <div class="flex gap-2">
                <button id="btn-copy-py" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">📋 Copy</button>
                <button id="btn-dl-py" class="px-2.5 py-1 rounded bg-cyan-700 hover:bg-cyan-600 text-xs text-white">⬇ .py</button>
              </div>
            </div>
            <pre class="p-3 rounded bg-[#050912] border border-slate-800 text-[11px] text-emerald-300 overflow-x-auto max-h-64 font-mono">${EDGE_PYTHON_SCRIPT.replace(/</g, '&lt;')}</pre>
          </div>
        </div>
      </div>
    `;

    updateLiveCvSidebar(document.getElementById('live-cv-list'));
    if (state.uploadedVideoUrl) {
      const vid = document.getElementById('uploaded-video-el');
      vid.src = state.uploadedVideoUrl;
      if (state.videoPlaying) vid.play().catch(() => {});
    }

    document.getElementById('toggle-real-cv').onchange = (e) => { state.realCvEnabled = e.target.checked; };
    document.getElementById('toggle-water-mask').onchange = (e) => { state.showWaterMask = e.target.checked; };
    document.getElementById('toggle-privacy-mode').onchange = (e) => {
      state.privacyMode = e.target.checked;
      showToast(`Privacy Blur ${state.privacyMode ? 'enabled' : 'disabled'}`, 'info');
    };
    document.getElementById('toggle-edge-mode').onchange = (e) => {
      state.edgeMode = e.target.checked;
      renderVideoTab(container);
    };
    document.getElementById('btn-play-pause').onclick = () => {
      state.videoPlaying = !state.videoPlaying;
      const vid = document.getElementById('uploaded-video-el');
      if (state.uploadedVideoUrl && vid) {
        state.videoPlaying ? vid.play().catch(() => {}) : vid.pause();
      }
      document.getElementById('btn-play-pause').textContent = state.videoPlaying ? '⏸ Pause' : '▶ Play';
    };
    document.getElementById('video-frame-slider').oninput = (e) => {
      state.videoFrame = Number(e.target.value);
      const vid = document.getElementById('uploaded-video-el');
      if (state.uploadedVideoUrl && vid && vid.duration && isFinite(vid.duration)) {
        vid.currentTime = (state.videoFrame / 299) * vid.duration;
        vid.pause();
        state.videoPlaying = false;
        setTimeout(() => runRealCvFrame(vid, true), 120);
      } else {
        state.videoPlaying = false;
      }
      document.getElementById('btn-play-pause').textContent = '▶ Play';
    };
    document.getElementById('btn-export-video').onclick = exportAnnotatedVideo;
    document.getElementById('btn-gemini-vision').onclick = analyzeFrameWithGemini;

    document.getElementById('btn-offline-detect').onclick = async () => {
      const btn = document.getElementById('btn-offline-detect');
      btn.disabled = true;
      btn.textContent = '⏳ Analyzing...';
      try {
        const vid = document.getElementById('uploaded-video-el');
        const canvas = document.getElementById('uav-video-canvas');
        const source = (state.uploadedVideoUrl || state.webcamActive) && vid?.readyState >= 2
          ? vid
          : (state.uploadedImageUrl && activeImageEl ? activeImageEl : canvas);
        await runRealCvFrame(source, true);
        showToast(`Real CV complete: ${state.realCvDetections.length} object(s), ${state.realWaterPct}% water`, 'success');
      } finally {
        const b2 = document.getElementById('btn-offline-detect');
        if (b2) {
          b2.disabled = false;
          b2.textContent = '⚡ Analyze Frame (Real CV)';
        }
      }
    };

    document.getElementById('btn-push-geo').onclick = pushRealDetectionsToGeo;

    const backDemo = document.getElementById('btn-back-demo-vid');
    if (backDemo) {
      backDemo.onclick = () => {
        stopWebcam();
        state.uploadedVideoUrl = null;
        state.uploadedImageUrl = null;
        activeImageEl = null;
        state.cvOverlayMode = 'demo';
        hasWaterMask = false;
        state.realCvDetections = [];
        state.uploadedVideoName = 'Demo UAV-01 Adyar Flood Sortie (Synthetic)';
        state.cvEngineStatus = 'Demo Sortie (Click "Analyze Frame (Real CV)" or upload video)';
        renderVideoTab(container);
      };
    }

    document.getElementById('btn-live-camera').onclick = async () => {
      if (state.webcamActive) {
        stopWebcam();
        state.cvOverlayMode = 'demo';
        renderVideoTab(container);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Live camera API unavailable in this browser context.', 'error');
        return;
      }
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        state.webcamActive = true;
        state.cvOverlayMode = 'real';
        state.uploadedVideoUrl = null;
        state.uploadedImageUrl = null;
        activeImageEl = null;
        state.uploadedVideoName = 'Live Camera / Drone Stream';
        renderVideoTab(container);
        const vid = document.getElementById('uploaded-video-el');
        vid.srcObject = activeStream;
        await vid.play();
        ensureCocoModel();
        showToast('Live camera stream active! Running real-time CV...', 'success');
      } catch (err) {
        showToast(`Camera access denied/unavailable: ${err.message}`, 'error');
      }
    };

    document.getElementById('video-upload-input').onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('video/') && !file.type.startsWith('image/')) {
        showToast('Invalid upload: please select a video (MP4/WebM) or image (JPG/PNG).', 'error');
        return;
      }
      stopWebcam();
      state.cvOverlayMode = 'real';
      if (file.type.startsWith('video/')) {
        state.uploadedVideoUrl = URL.createObjectURL(file);
        state.uploadedImageUrl = null;
        activeImageEl = null;
        state.uploadedVideoName = `${file.name} (Real Video)`;
        state.videoPlaying = true;
        renderVideoTab(container);
        const vid = document.getElementById('uploaded-video-el');
        vid.onloadeddata = () => runRealCvFrame(vid, true);
        vid.src = state.uploadedVideoUrl;
        vid.load();
        vid.play().catch(() => {});
        ensureCocoModel();
        showToast(`Running real-life CV analysis on "${file.name}"`, 'success');
      } else {
        state.uploadedImageUrl = URL.createObjectURL(file);
        state.uploadedVideoUrl = null;
        state.uploadedVideoName = `${file.name} (Real Photo)`;
        const img = new Image();
        img.onload = async () => {
          activeImageEl = img;
          await runRealCvFrame(img, true);
          renderVideoTab(container);
        };
        img.src = state.uploadedImageUrl;
        showToast(`Analyzing real disaster photo "${file.name}"...`, 'success');
      }
    };

    document.getElementById('btn-copy-py').onclick = () => {
      navigator.clipboard?.writeText(EDGE_PYTHON_SCRIPT);
      showToast('Python edge script copied to clipboard', 'success');
    };
    document.getElementById('btn-dl-py').onclick = () => {
      const blob = new Blob([EDGE_PYTHON_SCRIPT], { type: 'text/x-python' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'aegis_edge_yolov8n_onnx.py';
      a.click();
    };

    startVideoLoop();
  }

  global.AEGIS_VIDEO = {
    PIPELINE_STAGES,
    renderFrameToCanvas,
    renderVideoTab,
    startVideoLoop,
    stopVideoLoop
  };
})(window);
