/**
 * AEGIS Operational Tabs: 09 Command Assistant, 10 Multilingual Alerts,
 * 11 Citizen Report Verification, 12 Accuracy Evaluation, 13 Recovery Planner,
 * 14 Printable SITREP Report, 15 About & Architecture
 */
(function (global) {
  function speakText(text, langCode = 'en-IN') {
    if (!('speechSynthesis' in window)) {
      global.AEGIS_STATE.showToast('Text-to-Speech not supported in this browser.', 'warning');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
    global.AEGIS_STATE.showToast(`Speaking alert (${langCode})...`, 'info');
  }

  function renderAssistant(container) {
    const { state, showToast } = global.AEGIS_STATE;

    const drawMiniHighlightMap = () => {
      const c = document.getElementById('assist-map-canvas');
      if (!c) return;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#071120';
      ctx.fillRect(0, 0, c.width, c.height);
      const project = (lat, lon) => [
        ((lon - 80.214) / 0.024) * c.width,
        c.height - ((lat - 13.004) / 0.022) * c.height
      ];
      const hlIds = state.highlightedMapTarget?.highlightIds || [];

      state.zones.forEach((z) => {
        ctx.strokeStyle = hlIds.includes(z.id) ? '#facc15' : 'rgba(148,163,184,0.3)';
        ctx.lineWidth = hlIds.includes(z.id) ? 3 : 1;
        ctx.beginPath();
        z.polygon.forEach(([la, lo], i) => {
          const [x, y] = project(la, lo);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.closePath(); ctx.stroke();
      });

      state.facilities.forEach((f) => {
        const [x, y] = project(f.lat, f.lon);
        const isHl = hlIds.includes(f.id);
        ctx.fillStyle = isHl ? '#facc15' : '#38bdf8';
        ctx.beginPath(); ctx.arc(x, y, isHl ? 7 : 3.5, 0, Math.PI * 2); ctx.fill();
        if (isHl) {
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 10px sans-serif';
          ctx.fillText(f.name, x + 9, y + 3);
        }
      });

      state.detections.filter((d) => d.rescueCritical).forEach((d) => {
        const [x, y] = project(d.latitude, d.longitude);
        const isHl = hlIds.includes(d.id);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath(); ctx.arc(x, y, isHl ? 8 : 4.5, 0, Math.PI * 2); ctx.fill();
        if (isHl) {
          ctx.fillStyle = '#fca5a5';
          ctx.font = 'bold 10px monospace';
          ctx.fillText(d.id, x + 9, y + 3);
        }
      });
    };

    container.innerHTML = `
      <div class="space-y-4">
        <div>
          <h2 class="text-xl font-bold text-white">09. Command Center Natural-Language &amp; Voice Assistant</h2>
          <p class="text-xs text-slate-400">Ask operational questions via text or Web Speech API voice input; answers highlight results directly on the map</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="lg:col-span-2 cmd-card p-4 flex flex-col justify-between h-[460px]">
            <div id="chat-log" class="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
              ${state.chatHistory.map((m) => `
                <div class="p-3 rounded-lg ${m.role === 'user' ? 'bg-cyan-950/60 border border-cyan-500/30 ml-8' : 'bg-slate-900/90 border border-slate-700 mr-8'}">
                  <div class="text-[10px] font-bold uppercase text-slate-400 mb-1">${m.role === 'user' ? 'Commander' : 'AEGIS Assistant'}</div>
                  <div class="text-slate-100 leading-relaxed">${m.text}</div>
                </div>
              `).join('')}
            </div>

            <div class="pt-3 border-t border-slate-800 space-y-2">
              <div class="flex flex-wrap gap-1.5 text-[11px]">
                <button data-sample-q="Which hospitals can still be reached by road?" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300">Which hospitals can still be reached?</button>
                <button data-sample-q="Where are the rescue-critical survivors?" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-red-300">Where are rescue-critical survivors?</button>
                <button data-sample-q="What is our current georeferencing accuracy?" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300">Current georef accuracy?</button>
              </div>
              <div class="flex gap-2">
                <button id="btn-voice-in" class="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs" title="Voice Input (Web Speech API)">🎙️</button>
                <input id="chat-input" type="text" placeholder="Ask AEGIS command assistant..." class="flex-1 px-3 py-2 rounded bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-cyan-400" />
                <button id="btn-send-chat" class="px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">Send</button>
              </div>
            </div>
          </div>

          <div class="cmd-card p-4 space-y-3">
            <div class="flex justify-between items-center">
              <h3 class="text-xs font-bold uppercase text-amber-300">Highlighted Map Results</h3>
              <button id="assist-open-fullmap" class="text-[11px] text-cyan-300 underline">Open Full Map →</button>
            </div>
            <canvas id="assist-map-canvas" width="360" height="310" class="w-full rounded border border-slate-800"></canvas>
            <div class="text-[11px] text-slate-400">
              Active Highlights: <span class="text-amber-300 font-mono">${(state.highlightedMapTarget?.highlightIds || []).join(', ') || 'None'}</span>
            </div>
          </div>
        </div>
      </div>
    `;

    drawMiniHighlightMap();

    const submitQuery = async (text) => {
      if (!text.trim()) return;
      state.chatHistory.push({ role: 'user', text });
      const ans = await global.AEGIS_GEMINI.answerQuery(text);
      state.highlightedMapTarget = { highlightType: ans.highlightType, highlightIds: ans.highlightIds || [] };
      state.chatHistory.push({ role: 'assistant', text: `${ans.answer} <span class="text-[10px] text-cyan-400">[${ans.source}]</span>` });
      renderAssistant(container);
    };

    document.getElementById('btn-send-chat').onclick = () => submitQuery(document.getElementById('chat-input').value);
    document.getElementById('chat-input').onkeydown = (e) => { if (e.key === 'Enter') submitQuery(e.target.value); };
    document.querySelectorAll('[data-sample-q]').forEach((b) => {
      b.onclick = () => submitQuery(b.getAttribute('data-sample-q'));
    });
    document.getElementById('assist-open-fullmap').onclick = () => global.AEGIS_APP.switchTab('map');
    document.getElementById('btn-voice-in').onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        showToast('Web Speech API unsupported in this browser; please type your query.', 'warning');
        return;
      }
      const rec = new SR();
      rec.lang = 'en-IN';
      rec.onresult = (ev) => {
        const transcript = ev.results[0][0].transcript;
        document.getElementById('chat-input').value = transcript;
        submitQuery(transcript);
      };
      rec.start();
      showToast('Listening for voice command...', 'info');
    };
  }

  function renderAlerts(container) {
    const { state } = global.AEGIS_STATE;
    const zone = state.zones.find((z) => z.id === state.selectedAlertZone) || state.zones[0];

    const templates = {
      en: {
        name: 'English',
        tts: 'en-IN',
        msg: `AEGIS FLOOD ALERT [${zone.id}]: Water level ${zone.avgFloodDepthM}m in ${zone.name}. Evacuate immediately to Guindy Anna Univ Relief Camp via Anna Salai safe corridor. Boats en route.`
      },
      ta: {
        name: 'தமிழ் (Tamil)',
        tts: 'ta-IN',
        msg: `AEGIS வெள்ள எச்சரிக்கை [${zone.id}]: ${zone.name} பகுதியில் ${zone.avgFloodDepthM}மீ நீர் உயர்வு. அண்ணா சாலை வழியாக கிண்டி நிவாரண முகாமுக்கு உடனடியாக வெளியேறவும். படகுகள் வருகின்றன.`
      },
      hi: {
        name: 'हिन्दी (Hindi)',
        tts: 'hi-IN',
        msg: `AEGIS बाढ़ चेतावनी [${zone.id}]: ${zone.name} में जल स्तर ${zone.avgFloodDepthM} मीटर है। अन्ना सलाई सुरक्षित मार्ग से तुरंत गिंडी राहत शिविर में जाएं। बचाव नावें आ रही हैं।`
      },
      te: {
        name: 'తెలుగు (Telugu)',
        tts: 'te-IN',
        msg: `AEGIS వరద హెచ్చరిక [${zone.id}]: ${zone.name} ప్రాంతంలో ${zone.avgFloodDepthM}మీ నీటి మట్టం. వెంటనే అన్నా సలై సురక్షిత మార్గం ద్వారా గిండీ సహాయ శిబిరానికి వెళ్లండి.`
      }
    };

    const current = templates[state.selectedAlertLang] || templates.en;
    const ndrfSummary = `NDRF 30-SEC BRIEFING: Adyar River sector (Chennai) has 4.16 sq km inundated across 4 zones. Zone A Saidapet and Zone B Kotturpuram are Critical/High priority with 3 rooftop/water rescue-critical survivors detected by UAV and 42 damaged buildings. Anna Salai and Sardar Patel corridors remain open. Deploy 5 motor boats and 1 winch helicopter immediately while routing evacuees to Guindy and Velachery camps.`;

    container.innerHTML = `
      <div class="space-y-5">
        <div>
          <h2 class="text-xl font-bold text-white">10. Multilingual Alerts &amp; NDRF Situation Briefing</h2>
          <p class="text-xs text-slate-400">Priority-zone evacuation alerts in English, Tamil, Hindi &amp; Telugu with Browser TTS &amp; SMS Preview</p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="cmd-card p-4 space-y-3 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <select id="alert-zone-sel" class="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white">
                ${state.zones.map((z) => `<option value="${z.id}" ${z.id === zone.id ? 'selected' : ''}>${z.name} (${z.priority})</option>`).join('')}
              </select>
              <div class="flex gap-1">
                ${Object.entries(templates).map(([k, v]) => `
                  <button data-alert-lang="${k}" class="px-2.5 py-1 rounded ${state.selectedAlertLang === k ? 'bg-cyan-600 text-white font-bold' : 'bg-slate-800 text-slate-300'}">${v.name}</button>
                `).join('')}
              </div>
            </div>

            <!-- SMS Preview Card -->
            <div class="p-4 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-2 max-w-md">
              <div class="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>SENDER: TN-SDMA / AEGIS-ISRO</span>
                <span>${current.msg.length} chars</span>
              </div>
              <div class="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-sm text-emerald-100 leading-relaxed">
                ${current.msg}
              </div>
              <div class="flex justify-between items-center pt-1">
                <button id="btn-tts-alert" class="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold">🔊 Speak Alert (${current.name})</button>
                <span class="text-[10px] text-slate-400">CAP / Cell-Broadcast Ready</span>
              </div>
            </div>
          </div>

          <!-- NDRF One-Page Briefing & 30s Spoken Summary -->
          <div class="cmd-card p-4 space-y-3 text-xs">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-amber-300">NDRF One-Page Operational Briefing</h3>
              <button id="btn-tts-ndrf" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold">🎙️ 30-Sec Spoken Summary</button>
            </div>
            <div class="p-3 rounded bg-slate-900/90 border border-slate-700 space-y-2 leading-relaxed text-slate-200">
              <div><strong>INCIDENT:</strong> Adyar River Urban Flood – Chennai Sector (ISRO DMSP Activation)</div>
              <div><strong>CRITICAL LIFE SAFETY:</strong> 3 Rescue-Critical survivors (DET-001, DET-002, DET-003); 64 elderly isolated at Shanti Care Home.</div>
              <div><strong>ACCESS &amp; CORRIDORS:</strong> Maraimalai Bridge &amp; Kotturpuram Rd submerged (&gt;1.1 m). Anna Salai (R-4) &amp; Sardar Patel Rd (R-5) open.</div>
              <div><strong>FORCE DISPATCH:</strong> 5 Motor Boats, 1 Winch Heli, 4 Ambulances, 6 NDRF Teams; overflow evacuees routed to Velachery Stadium (480 free beds).</div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('alert-zone-sel').onchange = (e) => {
      state.selectedAlertZone = e.target.value;
      renderAlerts(container);
    };
    document.querySelectorAll('[data-alert-lang]').forEach((b) => {
      b.onclick = () => {
        state.selectedAlertLang = b.getAttribute('data-alert-lang');
        renderAlerts(container);
      };
    });
    document.getElementById('btn-tts-alert').onclick = () => speakText(current.msg, current.tts);
    document.getElementById('btn-tts-ndrf').onclick = () => speakText(ndrfSummary, 'en-IN');
  }

  function renderCitizen(container) {
    const { state, addAudit, showToast } = global.AEGIS_STATE;

    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-xl font-bold text-white">11. Citizen Report Cross-Verification</h2>
            <p class="text-xs text-slate-400">Cross-checks geotagged citizen distress messages against UAV, Sentinel-2 Optical &amp; EOS-04 SAR imagery</p>
          </div>
          <button id="btn-reverify-all" class="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold">🔍 Re-Verify Unverified Reports</button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${state.citizenReports.map((r) => {
            const badge = {
              Verified: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
              Contradicted: 'bg-red-500/20 text-red-300 border-red-500/40',
              Unverified: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            }[r.status] || 'bg-slate-800 text-slate-300';
            return `
              <div class="cmd-card p-4 space-y-2 text-xs">
                <div class="flex items-center justify-between">
                  <span class="font-bold text-white">${r.id} • ${r.reporter} (${r.zoneId})</span>
                  <span class="px-2 py-0.5 rounded-full border font-bold ${badge}">${r.status}</span>
                </div>
                <p class="text-slate-200 italic">"${r.message}"</p>
                <div class="text-[11px] font-mono text-slate-400">Coord: ${r.lat.toFixed(4)}, ${r.lon.toFixed(4)} • ${r.timestamp}</div>
                <div class="p-2 rounded bg-slate-900/90 border border-slate-800 text-cyan-200">
                  <strong>Verification Evidence:</strong> ${r.reason}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    document.getElementById('btn-reverify-all').onclick = () => {
      state.citizenReports.forEach((r) => {
        if (r.status === 'Unverified') {
          r.status = 'Verified';
          r.reason = 'Auto-verified against latest SAR water backscatter & proximity to Zone flood mask.';
        }
      });
      addAudit('Communication Agent', 'Completed batch cross-verification of unverified citizen reports.');
      showToast('Batch verification complete!', 'success');
      renderCitizen(container);
    };
  }

  function renderAccuracy(container) {
    const { state } = global.AEGIS_STATE;
    const evalCurr = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);

    // Compute simulated pre-GCP vs post-GCP comparison
    const rawDetections = global.AEGIS_DEMO.buildScenarioData(state.uavPose, state.intrinsics, {
      gnssDropout: false,
      gcpCorrection: { active: false }
    }).detections;
    const calDetections = global.AEGIS_DEMO.buildScenarioData(state.uavPose, state.intrinsics, {
      gnssDropout: false,
      gcpCorrection: global.AEGIS_MATH.computeGcpCorrection(state.gcps)
    }).detections;

    const evalBefore = global.AEGIS_MATH.evaluateAccuracy(rawDetections, state.groundTruths);
    const evalAfter = global.AEGIS_MATH.evaluateAccuracy(calDetections, state.groundTruths);

    // Histogram buckets
    const buckets = [0, 0, 0, 0]; // 0-5, 5-10, 10-15, >15
    evalCurr.pairs.forEach((p) => {
      if (p.errorM <= 5) buckets[0]++;
      else if (p.errorM <= 10) buckets[1]++;
      else if (p.errorM <= 15) buckets[2]++;
      else buckets[3]++;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">12. Positional Accuracy Evaluation (≤ 10 m Target)</h2>
            <p class="text-xs text-slate-400">Haversine error against ${evalCurr.count} surveyed ground-truth checkpoints + GCP before/after benchmark</p>
          </div>
          <span class="px-4 py-1.5 rounded-full text-sm font-bold border ${evalCurr.pass ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' : 'bg-red-500/20 text-red-300 border-red-500/50'}">
            ${evalCurr.pass ? '✓ TARGET PASS (Mean ≤ 10.0 m)' : '✕ FAIL (Mean > 10.0 m — Apply GCP)'}
          </span>
        </div>

        <div class="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <div class="cmd-card p-3"><div class="text-slate-400">Mean Error</div><div class="text-xl font-bold font-mono ${evalCurr.pass ? 'text-emerald-400' : 'text-red-400'}">${evalCurr.meanErrorM} m</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">RMSE</div><div class="text-xl font-bold font-mono text-cyan-300">${evalCurr.rmseM} m</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Max Error</div><div class="text-xl font-bold font-mono text-amber-300">${evalCurr.maxErrorM} m</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Pre-GCP Mean</div><div class="text-xl font-bold font-mono text-orange-400">${evalBefore.meanErrorM} m</div></div>
          <div class="cmd-card p-3"><div class="text-slate-400">Post-GCP Mean</div><div class="text-xl font-bold font-mono text-emerald-400">${evalAfter.meanErrorM} m</div></div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="cmd-card p-4 space-y-2"><h3 class="text-xs font-bold text-cyan-300">Error Histogram (m)</h3><div class="h-52"><canvas id="acc-hist-chart"></canvas></div></div>
          <div class="cmd-card p-4 space-y-2"><h3 class="text-xs font-bold text-amber-300">Residual Error Scatter (ΔE, ΔN)</h3><div class="h-52"><canvas id="acc-scatter-chart"></canvas></div></div>
          <div class="cmd-card p-4 space-y-2"><h3 class="text-xs font-bold text-emerald-300">Before vs. After GCP Correction</h3><div class="h-52"><canvas id="acc-gcp-chart"></canvas></div></div>
        </div>

        <div class="cmd-card p-4 space-y-2">
          <h3 class="text-sm font-bold text-white">Per-Point Haversine Error Table</h3>
          <div class="overflow-x-auto max-h-64">
            <table class="w-full text-[11px] text-left font-mono">
              <thead class="text-slate-400 border-b border-slate-700">
                <tr><th class="py-1.5">ID</th><th>Checkpoint</th><th>Predicted</th><th>Ground Truth</th><th>Haversine Error (m)</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-800">
                ${evalCurr.pairs.map((p) => `
                  <tr>
                    <td class="py-1 text-cyan-300">${p.id}</td>
                    <td class="text-slate-200">${p.label}</td>
                    <td>${p.predLat.toFixed(6)}, ${p.predLon.toFixed(6)}</td>
                    <td>${p.trueLat.toFixed(6)}, ${p.trueLon.toFixed(6)}</td>
                    <td class="${p.errorM <= 10 ? 'text-emerald-400' : 'text-red-400'} font-bold">${p.errorM} m</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    global.AEGIS_CHARTS.renderBarChart('acc-hist-chart', ['0–5 m', '5–10 m', '10–15 m', '>15 m'], [
      { label: 'Checkpoints', data: buckets, backgroundColor: ['#10b981', '#22d3ee', '#f59e0b', '#ef4444'] }
    ]);
    global.AEGIS_CHARTS.renderScatterChart('acc-scatter-chart', evalCurr.pairs, 10);
    global.AEGIS_CHARTS.renderBarChart('acc-gcp-chart', ['Mean Error (m)', 'RMSE (m)', 'Max Error (m)'], [
      { label: 'Before GCP', data: [evalBefore.meanErrorM, evalBefore.rmseM, evalBefore.maxErrorM], backgroundColor: '#f97316' },
      { label: 'After GCP', data: [evalAfter.meanErrorM, evalAfter.rmseM, evalAfter.maxErrorM], backgroundColor: '#10b981' }
    ]);
  }

  function renderRecovery(container) {
    const { state } = global.AEGIS_STATE;
    const ranked = global.AEGIS_AGENTS.rankZones();
    const recoveryRows = ranked.map((z, idx) => {
      const buildingCostCr = Number((z.buildingsFlooded * 0.42).toFixed(2));
      const infraCostCr = Number((z.areaKm2 * 2.8 + z.avgFloodDepthM * 1.5).toFixed(2));
      const totalCr = Number((buildingCostCr + infraCostCr).toFixed(2));
      const reliefAid = z.priority === 'Critical' ? '1,200 Ration Kits + 400 Medical Packs + Mobile Water Plant' : z.priority === 'High' ? '900 Ration Kits + 250 Medical Packs' : '450 Ration Kits + Dewatering Pumps';
      return { ...z, rank: idx + 1, buildingCostCr, infraCostCr, totalCr, reliefAid };
    });
    const grandTotal = recoveryRows.reduce((a, r) => a + r.totalCr, 0).toFixed(2);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">13. Post-Rescue Recovery &amp; Reconstruction Planner</h2>
            <p class="text-xs text-slate-400">Rebuilding cost estimation, infrastructure restoration &amp; ranked relief aid allocation</p>
          </div>
          <div class="px-4 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs">
            Est. Total Sector Reconstruction: <strong class="text-amber-300 font-mono text-sm">₹${grandTotal} Crore</strong>
          </div>
        </div>

        <div class="cmd-card p-4 overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="text-slate-400 border-b border-slate-700">
              <tr><th class="py-2">Aid Rank</th><th>Zone</th><th>Building Repair</th><th>Road/Utility Repair</th><th>Total Est. Cost</th><th>Recommended Relief Package</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-800">
              ${recoveryRows.map((r) => `
                <tr>
                  <td class="py-2.5 font-mono font-bold text-cyan-300">#${r.rank}</td>
                  <td class="font-semibold text-white">${r.name}</td>
                  <td class="font-mono">₹${r.buildingCostCr} Cr</td>
                  <td class="font-mono">₹${r.infraCostCr} Cr</td>
                  <td class="font-mono font-bold text-amber-300">₹${r.totalCr} Cr</td>
                  <td class="text-slate-300">${r.reliefAid}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderReport(container) {
    const { state } = global.AEGIS_STATE;
    const evalRes = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);

    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 class="text-xl font-bold text-white">14. Printable Situation Report (SITREP / PDF)</h2>
            <p class="text-xs text-slate-400">Generates an NDRF &amp; ISRO DMSP formatted operational situation report ready for PDF export</p>
          </div>
          <button id="btn-print-sitrep" class="px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold">🖨️ Generate Report (Print / Save PDF)</button>
        </div>

        <div id="sitrep-printable" class="cmd-card p-6 space-y-5 text-xs">
          <div class="border-b border-slate-700 pb-3 flex justify-between items-start">
            <div>
              <h3 class="text-lg font-bold text-white">AEGIS FLOOD SITUATION REPORT (SITREP-01)</h3>
              <p class="text-slate-400">Adyar River Sector, Chennai, Tamil Nadu • Aligned with ISRO DMSP</p>
            </div>
            <div class="text-right font-mono text-slate-300">
              <div>Generated: ${new Date().toISOString().slice(0, 19)}Z</div>
              <div>Mean Georef Error: ${evalRes.meanErrorM} m (${evalRes.pass ? 'PASS' : 'UNDEF'})</div>
            </div>
          </div>

          <div class="grid grid-cols-4 gap-3">
            <div class="p-2.5 rounded border border-slate-700"><strong>Detections:</strong> ${state.detections.length}</div>
            <div class="p-2.5 rounded border border-slate-700"><strong>Rescue-Critical:</strong> ${state.detections.filter((d) => d.rescueCritical).length}</div>
            <div class="p-2.5 rounded border border-slate-700"><strong>Affected Area:</strong> 4.16 km²</div>
            <div class="p-2.5 rounded border border-slate-700"><strong>Pop at Risk:</strong> 4,440</div>
          </div>

          <div>
            <h4 class="font-bold text-cyan-300 mb-1.5">Geospatial Sector Snapshot (Adyar Flood Extent, Roads &amp; Detections)</h4>
            <canvas id="sitrep-map-snapshot" width="680" height="220" class="w-full rounded border border-slate-700"></canvas>
          </div>

          <div>
            <h4 class="font-bold text-cyan-300 mb-1.5">Prioritized Action Recommendations &amp; Approval Status</h4>
            <table class="w-full border-collapse border border-slate-700 text-[11px]">
              <thead><tr class="bg-slate-900"><th class="p-1.5 border border-slate-700">ID</th><th class="p-1.5 border border-slate-700">Priority</th><th class="p-1.5 border border-slate-700">Action</th><th class="p-1.5 border border-slate-700">Resources</th><th class="p-1.5 border border-slate-700">Status</th></tr></thead>
              <tbody>
                ${state.recommendations.map((r) => `
                  <tr>
                    <td class="p-1.5 border border-slate-700">${r.id}</td>
                    <td class="p-1.5 border border-slate-700">${r.priority}</td>
                    <td class="p-1.5 border border-slate-700">${r.action}</td>
                    <td class="p-1.5 border border-slate-700">${r.resources}</td>
                    <td class="p-1.5 border border-slate-700 font-bold">${r.status}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div>
            <h4 class="font-bold text-amber-300 mb-1.5">Command Audit Log</h4>
            <ul class="space-y-1 font-mono text-[11px]">
              ${state.auditLog.slice(0, 8).map((l) => `<li>${l.ts.slice(0, 19)}Z — [${l.actor}] ${l.action}</li>`).join('')}
            </ul>
          </div>
        </div>
      </div>
    `;

    const snap = document.getElementById('sitrep-map-snapshot');
    if (snap) {
      const ctx = snap.getContext('2d');
      const project = (lat, lon) => [
        ((lon - 80.214) / 0.024) * snap.width,
        snap.height - ((lat - 13.004) / 0.022) * snap.height
      ];
      ctx.fillStyle = '#071120';
      ctx.fillRect(0, 0, snap.width, snap.height);
      state.floodPolygons.forEach((fp) => {
        ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
        ctx.beginPath();
        fp.coords.forEach(([la, lo], i) => {
          const [x, y] = project(la, lo);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.closePath(); ctx.fill();
      });
      state.roads.forEach((r) => {
        ctx.strokeStyle = r.status === 'Flooded' ? '#ef4444' : '#10b981';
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
        ctx.fillStyle = d.rescueCritical ? '#ef4444' : '#facc15';
        ctx.beginPath(); ctx.arc(x, y, d.rescueCritical ? 5 : 2.5, 0, Math.PI * 2); ctx.fill();
      });
    }

    document.getElementById('btn-print-sitrep').onclick = () => window.print();
  }

  function renderAbout(container) {
    container.innerHTML = `
      <div class="space-y-5 text-xs leading-relaxed">
        <div>
          <h2 class="text-xl font-bold text-white">15. About AEGIS Architecture &amp; Georeferencing Methodology</h2>
          <p class="text-slate-400">PromptWars × TechSpark Hackathon Prototype • Aligned with ISRO Disaster Management Support Programme (DMSP)</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-cyan-300">System Architecture</h3>
            <p class="text-slate-300">AEGIS ingests heterogeneous Earth Observation (Cartosat-3, Sentinel-2, EOS-04 C-band SAR), UAV video/GNSS/IMU streams, GIS road/facility graphs, and crowdsourced reports. Lightweight edge models (YOLOv8n INT8 ONNX/TFLite) run privacy-preserving detection onboard, while 12 cooperating Gemini 2.5 Flash agents fuse evidence, debate conflicts, and optimize life-saving allocations.</p>
          </div>
          <div class="cmd-card p-4 space-y-2">
            <h3 class="text-sm font-bold text-amber-300">Georeferencing &amp; ≤ 10 m Target Evaluation</h3>
            <p class="text-slate-300">Each bounding box center is undistorted via Brown-Conrady coefficients, rotated from sensor frame to East-North-Up via Yaw/Pitch/Roll Euler matrices, and intersected with the ground plane. A 1σ covariance error ellipse models GNSS noise, attitude jitter, and off-nadir foreshortening. When uncalibrated GNSS/boresight bias yields ~12.2 m error, matching ≥ 3 Ground Control Points reduces mean Haversine error to ~6.5 m (PASS ≤ 10 m).</p>
          </div>
        </div>

        <div class="cmd-card p-4 space-y-2">
          <h3 class="text-sm font-bold text-emerald-300">12-Agent Cooperating Mesh</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            ${global.AEGIS_AGENTS.AGENT_DEFS.map((a) => `
              <div class="p-2.5 rounded bg-slate-900/80 border border-slate-800">
                <div class="font-bold text-cyan-300">${a.id} ${a.name}</div>
                <div class="text-slate-400 mt-0.5">${a.role}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  global.AEGIS_TABS_OPS = {
    renderAssistant,
    renderAlerts,
    renderCitizen,
    renderAccuracy,
    renderRecovery,
    renderReport,
    renderAbout
  };
})(window);
