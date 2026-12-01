/**
 * AEGIS Main Application Bootstrap, Navigation Router, Clock, Glossary Drawer & PWA SW
 */
(function (global) {
  function renderSidebar() {
    const nav = document.getElementById('sidebar-nav');
    const { TABS, state } = global.AEGIS_STATE;
    if (!nav) return;

    nav.innerHTML = TABS.map((t) => {
      const active = t.id === state.activeTab;
      return `
        <button data-nav-tab="${t.id}" class="w-full text-left px-3 py-2 rounded-lg text-xs flex items-center gap-2.5 transition ${active ? 'nav-item-active' : 'text-slate-300 hover:bg-slate-800/70'}">
          <span class="font-mono text-[10px] text-slate-500">${t.num}</span>
          <span>${t.icon}</span>
          <span class="truncate">${t.label}</span>
        </button>
      `;
    }).join('');

    nav.querySelectorAll('[data-nav-tab]').forEach((btn) => {
      btn.onclick = () => {
        switchTab(btn.getAttribute('data-nav-tab'));
        const sidebar = document.getElementById('sidebar');
        if (window.innerWidth < 1024 && sidebar) sidebar.classList.add('-translate-x-full');
      };
    });
  }

  function renderActiveTab() {
    const main = document.getElementById('main-content');
    if (!main) return;
    const { state } = global.AEGIS_STATE;
    global.AEGIS_VIDEO.stopVideoLoop();

    const routes = {
      dashboard: () => global.AEGIS_TABS_CORE.renderDashboard(main),
      ingestion: () => global.AEGIS_TABS_CORE.renderIngestion(main),
      video: () => global.AEGIS_VIDEO.renderVideoTab(main),
      georef: () => global.AEGIS_TABS_CORE.renderGeoref(main),
      map: () => global.AEGIS_MAP.renderMapTab(main),
      damage: () => global.AEGIS_TABS_CORE.renderDamage(main),
      simulator: () => global.AEGIS_TABS_CORE.renderSimulator(main),
      agents: () => global.AEGIS_AGENTS.renderAgentsTab(main),
      assistant: () => global.AEGIS_TABS_OPS.renderAssistant(main),
      alerts: () => global.AEGIS_TABS_OPS.renderAlerts(main),
      citizen: () => global.AEGIS_TABS_OPS.renderCitizen(main),
      accuracy: () => global.AEGIS_TABS_OPS.renderAccuracy(main),
      recovery: () => global.AEGIS_TABS_OPS.renderRecovery(main),
      report: () => global.AEGIS_TABS_OPS.renderReport(main),
      about: () => global.AEGIS_TABS_OPS.renderAbout(main)
    };

    (routes[state.activeTab] || routes.dashboard)();
  }

  function switchTab(tabId) {
    global.AEGIS_STATE.state.activeTab = tabId;
    renderSidebar();
    renderActiveTab();
    const main = document.getElementById('main-content');
    if (main) main.scrollTo({ top: 0, behavior: 'smooth' });
    const activeBtn = document.querySelector(`[data-nav-tab="${tabId}"]`);
    if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest' });
  }

  function updateHeaderBadges() {
    const { state, isOnline } = global.AEGIS_STATE;
    const online = isOnline();

    const dot = document.getElementById('online-dot');
    const lbl = document.getElementById('online-label');
    const btn = document.getElementById('online-status-btn');
    const qBadge = document.getElementById('sync-queue-badge');
    const demoBadge = document.getElementById('demo-mode-badge');
    const gnssBadge = document.getElementById('gnss-status-badge');

    if (dot && lbl && btn) {
      dot.className = `w-2 h-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`;
      lbl.textContent = online ? 'Online' : 'Offline';
      btn.className = `px-2.5 py-1 rounded-full text-xs font-medium border flex items-center gap-1.5 ${
        online ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      }`;
    }
    if (qBadge) {
      if (state.syncQueue.length > 0) {
        qBadge.textContent = `${state.syncQueue.length} queued`;
        qBadge.classList.remove('hidden');
      } else {
        qBadge.classList.add('hidden');
      }
    }
    if (demoBadge) {
      demoBadge.textContent = state.geminiApiKey ? '● Live Gemini 2.5 Flash + Demo Data' : '● Demo Mode (Mock AI + Live Math)';
    }
    if (gnssBadge) {
      gnssBadge.classList.toggle('hidden', !state.gnssDropout);
    }
  }

  function initGlossary() {
    const content = document.getElementById('glossary-content');
    if (content) {
      content.innerHTML = global.AEGIS_DEMO.GLOSSARY_TERMS.map((g) => `
        <div class="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
          <div class="font-bold text-cyan-300">${g.term} <span class="text-xs font-normal text-slate-400">(${g.full})</span></div>
          <p class="text-xs text-slate-300 leading-relaxed">${g.desc}</p>
        </div>
      `).join('');
    }
    const drawer = document.getElementById('glossary-drawer');
    document.getElementById('btn-glossary').onclick = () => drawer.classList.remove('hidden');
    document.getElementById('close-glossary').onclick = () => drawer.classList.add('hidden');
    document.getElementById('glossary-backdrop').onclick = () => drawer.classList.add('hidden');
  }

  function initModalsAndHeader() {
    const { state, setApiKey, flushSyncQueue, showToast, loadDemoScenario } = global.AEGIS_STATE;

    const apiModal = document.getElementById('api-key-modal');
    const apiInput = document.getElementById('gemini-key-input');
    document.getElementById('btn-api-key').onclick = () => {
      apiInput.value = state.geminiApiKey || '';
      apiModal.classList.remove('hidden');
    };
    document.getElementById('close-api-modal').onclick = () => apiModal.classList.add('hidden');
    document.getElementById('api-modal-backdrop').onclick = () => apiModal.classList.add('hidden');
    document.getElementById('save-api-key').onclick = () => {
      setApiKey(apiInput.value);
      apiModal.classList.add('hidden');
    };
    document.getElementById('clear-api-key').onclick = () => {
      apiInput.value = '';
      setApiKey('');
      apiModal.classList.add('hidden');
    };

    document.getElementById('replay-backdrop').onclick = () => document.getElementById('replay-modal').classList.add('hidden');

    document.getElementById('online-status-btn').onclick = () => {
      state.simulatedOffline = !state.simulatedOffline;
      if (!state.simulatedOffline) {
        flushSyncQueue();
        showToast('Online telemetry restored', 'success');
      } else {
        showToast('Offline simulation active — actions queue locally', 'warning');
      }
      updateHeaderBadges();
    };

    document.getElementById('mobile-menu-btn').onclick = () => {
      document.getElementById('sidebar').classList.toggle('-translate-x-full');
    };

    const btnSidebarTop = document.getElementById('btn-sidebar-top');
    if (btnSidebarTop) {
      btnSidebarTop.onclick = () => {
        const nav = document.getElementById('sidebar-nav');
        if (nav) nav.scrollTo({ top: 0, behavior: 'smooth' });
        switchTab('dashboard');
      };
    }

    document.getElementById('quick-load-demo').onclick = () => {
      loadDemoScenario();
      renderActiveTab();
    };
    document.getElementById('quick-run-agents').onclick = () => {
      switchTab('agents');
      setTimeout(() => global.AEGIS_AGENTS.runFullAnalysis(() => renderActiveTab()), 80);
    };
  }

  function initClock() {
    const el = document.getElementById('mission-clock');
    const tick = () => {
      if (el) el.textContent = new Date().toISOString().slice(11, 19) + ' UTC';
    };
    tick();
    setInterval(tick, 1000);
  }

  function registerSW() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => {});
    }
  }

  function bootstrap() {
    global.AEGIS_STATE.recomputeGeoreferencing();
    global.AEGIS_AGENTS.initDefaults();
    global.AEGIS_STATE.subscribe(updateHeaderBadges);

    initGlossary();
    initModalsAndHeader();
    initClock();
    updateHeaderBadges();
    renderSidebar();
    renderActiveTab();
    registerSW();
  }

  global.AEGIS_APP = { switchTab, renderActiveTab };
  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);
