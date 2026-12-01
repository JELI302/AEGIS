/**
 * AEGIS Gemini 2.5 Flash Multimodal & Agent Reasoning Client
 * Reads key from environment/state; falls back seamlessly to realistic Chennai mock responses.
 */
(function (global) {
  const MODEL = 'gemini-2.5-flash';
  const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

  async function callGemini({ prompt, systemInstruction = '', imageBase64 = null, mimeType = 'image/jpeg', expectJson = true }) {
    const { state, isOnline } = global.AEGIS_STATE;
    const key = state.geminiApiKey;

    if (!key || !isOnline()) {
      return { ok: false, mode: 'mock', data: null, reason: !key ? 'No API key configured' : 'Offline mode' };
    }

    const parts = [{ text: prompt }];
    if (imageBase64) {
      parts.push({ inlineData: { mimeType, data: imageBase64 } });
    }

    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.25,
        ...(expectJson ? { responseMimeType: 'application/json' } : {})
      }
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    try {
      const res = await fetch(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 120)}`);
      }
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (expectJson) {
        const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return { ok: true, mode: 'gemini', data: JSON.parse(cleaned), raw: text };
      }
      return { ok: true, mode: 'gemini', data: text, raw: text };
    } catch (err) {
      console.warn('Gemini fallback triggered:', err.message);
      return { ok: false, mode: 'mock', data: null, reason: err.message };
    }
  }

  /** Answer Command Center Assistant natural-language query */
  async function answerQuery(query) {
    const { state } = global.AEGIS_STATE;
    const accessibleHospitals = state.facilities.filter((f) => f.type === 'Hospital' && f.accessible);
    const blockedHospitals = state.facilities.filter((f) => f.type === 'Hospital' && !f.accessible);
    const criticalSurvivors = state.detections.filter((d) => d.rescueCritical);
    const evalRes = global.AEGIS_MATH.evaluateAccuracy(state.detections, state.groundTruths);

    // Attempt live Gemini if key is set
    const contextSummary = {
      zones: state.zones.map((z) => ({ id: z.id, name: z.name, priority: z.priority, depthM: z.avgFloodDepthM, pop: z.populationAtRisk })),
      hospitals: state.facilities.filter((f) => f.type === 'Hospital'),
      shelters: state.facilities.filter((f) => f.type === 'Shelter'),
      criticalSurvivors: criticalSurvivors.map((d) => ({ id: d.id, zone: d.zoneId, lat: d.latitude, lon: d.longitude, reason: d.reason })),
      meanGeoErrorM: evalRes.meanErrorM
    };

    const live = await callGemini({
      systemInstruction: 'You are AEGIS Command Center AI for ISRO DMSP flood response. Answer concisely in 2-4 sentences using only the provided JSON telemetry. Also return highlightType ("hospital"|"critical"|"zone"|"shelter"|"none") and highlightIds array.',
      prompt: `Telemetry: ${JSON.stringify(contextSummary)}\nUser Question: ${query}\nReturn JSON: {"answer": "...", "highlightType": "...", "highlightIds": []}`,
      expectJson: true
    });

    if (live.ok && live.data && live.data.answer) {
      return { ...live.data, source: 'Gemini 2.5 Flash' };
    }

    // Deterministic intelligent local query engine
    const q = query.toLowerCase();
    if (q.includes('hospital') || q.includes('reach') || q.includes('medical')) {
      return {
        answer: `${accessibleHospitals.length} of ${accessibleHospitals.length + blockedHospitals.length} hospitals remain reachable by road: ${accessibleHospitals.map((h) => `${h.name} (ETA ${h.etaMin} min, ${h.bedsAvailable} beds)`).join('; ')}. ${blockedHospitals.map((h) => h.name).join(', ')} is cut off by >1.1m floodwater.`,
        highlightType: 'hospital',
        highlightIds: accessibleHospitals.map((h) => h.id),
        source: 'AEGIS Local Telemetry Engine'
      };
    }
    if (q.includes('critical') || q.includes('rooftop') || q.includes('survivor') || q.includes('people')) {
      return {
        answer: `${criticalSurvivors.length} RESCUE-CRITICAL survivors detected: ${criticalSurvivors.map((c) => `${c.id} in ${c.zoneId} (${c.latitude.toFixed(4)}°N, ${c.longitude.toFixed(4)}°E — ${c.reason})`).join(' | ')}. Total people detected across all zones: ${state.detections.filter((d) => d.object_class === 'Person').length}.`,
        highlightType: 'critical',
        highlightIds: criticalSurvivors.map((c) => c.id),
        source: 'AEGIS Local Telemetry Engine'
      };
    }
    if (q.includes('shelter') || q.includes('camp') || q.includes('capacity')) {
      const openShelters = state.facilities.filter((f) => f.type === 'Shelter' && f.accessible);
      return {
        answer: `${openShelters.length} accessible relief shelters active. Recommended capacity targets: ${openShelters.map((s) => `${s.name} (${s.capacity - s.occupied} beds free)`).join(', ')}. Jafferkhanpet Hall (S-4) is road-isolated.`,
        highlightType: 'shelter',
        highlightIds: openShelters.map((s) => s.id),
        source: 'AEGIS Local Telemetry Engine'
      };
    }
    if (q.includes('error') || q.includes('accuracy') || q.includes('gcp') || q.includes('georef')) {
      return {
        answer: `Current mean georeferencing error is ${evalRes.meanErrorM} m (RMSE ${evalRes.rmseM} m, ${evalRes.within10mPct}% ≤ 10 m) — target status: ${evalRes.pass ? 'PASS' : 'NEEDS GCP CORRECTION'}. ${state.gcpCorrection.active ? 'GCP calibration is active.' : 'Apply GCP Auto-Correction in Tab 04 to drop error below 10 m.'}`,
        highlightType: 'none',
        highlightIds: [],
        source: 'AEGIS Local Telemetry Engine'
      };
    }
    if (q.includes('boat') || q.includes('zone') || q.includes('priority') || q.includes('flood')) {
      const top = state.zones[0];
      return {
        answer: `${top.name} is Priority #1 (depth ${top.avgFloodDepthM} m, ${top.populationAtRisk} at risk, ${top.buildingsFlooded} buildings flooded). Deploy 2 rescue boats via Anna Salai safe corridor and prioritize rooftop extractions.`,
        highlightType: 'zone',
        highlightIds: ['Z-A', 'Z-B'],
        source: 'AEGIS Local Telemetry Engine'
      };
    }

    return {
      answer: `Active Chennai/Adyar mission: ${state.detections.length} georeferenced detections, ${criticalSurvivors.length} rescue-critical survivors, ${accessibleHospitals.length} reachable hospitals, and ${evalRes.meanErrorM} m mean positional error. Ask about "hospitals", "rescue-critical survivors", "shelters", "zones", or "accuracy".`,
      highlightType: 'zone',
      highlightIds: ['Z-A'],
      source: 'AEGIS Local Telemetry Engine'
    };
  }

  global.AEGIS_GEMINI = {
    MODEL,
    callGemini,
    answerQuery
  };
})(window);
