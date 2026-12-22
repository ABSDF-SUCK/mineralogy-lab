/**
 * assets/diagnostic-bridge.js
 * Lightweight bridge loaded inside both sub-apps (Crystal Block Lab & Stereographic Projection).
 * Responsibilities:
 *   1. Compact embedded UI styling when loaded inside the unified GeoLab portal (?embedded=1).
 *   2. Automatically capture uncaught JS errors, unhandled promise rejections, and console.error
 *      and forward them to the parent portal for one-click bug reporting.
 *   3. Respond to parent portal commands:
 *        - GEOLAB_ACTIVATE: trigger resize so High-DPI canvases re-measure cleanly
 *        - GEOLAB_GET_CONTEXT: snapshot live module state + active canvas thumbnail screenshot
 *        - GEOLAB_NAV_ACTION: jump directly to a specific Crystal sub-tab or Stereo preset
 */
(function () {
  'use strict';

  const isEmbedded = window.self !== window.top || new URLSearchParams(window.location.search).get('embedded') === '1';
  const moduleId = document.documentElement.getAttribute('data-geolab-module')
    || (window.location.pathname.indexOf('/crystal/') !== -1 ? 'crystal' : 'stereo');

  // 1. Apply subtle embedded layout refinements when inside the unified portal
  if (isEmbedded) {
    document.documentElement.classList.add('in-geolab-portal');
    const style = document.createElement('style');
    style.textContent =
      'html.in-geolab-portal .app-header { padding: 8px 18px; }' +
      'html.in-geolab-portal .app-header .brand-sub { display: none; }' +
      'html.in-geolab-portal .app-header .brand-icon { width: 32px; height: 32px; font-size: 16px; border-radius: 9px; }' +
      'html.in-geolab-portal .app-header .brand-title { font-size: 0.98rem; }' +
      'html.in-geolab-portal .app-shell { padding-top: 8px; }';
    document.head.appendChild(style);
  }

  // 2. Capture runtime errors and forward to parent portal
  const localErrors = [];
  const MAX_ERRORS = 30;

  function pushError(kind, message, detail) {
    const entry = {
      time: new Date().toISOString(),
      module: moduleId,
      kind: kind,
      message: String(message || 'Unknown error').slice(0, 600),
      detail: detail ? String(detail).slice(0, 1200) : ''
    };
    localErrors.push(entry);
    if (localErrors.length > MAX_ERRORS) localErrors.shift();
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'GEOLAB_RUNTIME_ERROR', payload: entry }, '*');
      } catch (_) {}
    }
  }

  window.addEventListener('error', function (ev) {
    const loc = ev.filename ? (ev.filename + ':' + ev.lineno + ':' + ev.colno) : '';
    pushError('window.error', ev.message || 'Uncaught script error', (ev.error && ev.error.stack) || loc);
  });

  window.addEventListener('unhandledrejection', function (ev) {
    const reason = ev.reason;
    const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
    const stack = reason && reason.stack ? reason.stack : '';
    pushError('unhandledrejection', msg, stack);
  });

  const origConsoleError = console.error;
  console.error = function () {
    try {
      const parts = Array.prototype.slice.call(arguments).map(function (arg) {
        if (arg instanceof Error) return arg.message + (arg.stack ? '\n' + arg.stack : '');
        if (typeof arg === 'object') {
          try { return JSON.stringify(arg); } catch (_) { return String(arg); }
        }
        return String(arg);
      });
      pushError('console.error', parts.join(' '), '');
    } catch (_) {}
    return origConsoleError.apply(console, arguments);
  };

  // 3. Snapshot live domain context for diagnostics
  function collectModuleContext() {
    const ctx = {
      module: moduleId,
      moduleTitle: document.title,
      viewport: window.innerWidth + 'x' + window.innerHeight,
      recentErrors: localErrors.slice(-10)
    };

    try {
      if (moduleId === 'crystal') {
        const activeTab = document.querySelector('.nav-tab.active');
        const hm = document.getElementById('stage-hm');
        const nameZh = document.getElementById('stage-name-zh');
        const sysBadge = document.getElementById('stage-sys-badge');
        const activePreset = document.querySelector('#stage-presets .pill-btn.active');
        const activeMat = document.querySelector('[data-mat].active, [data-mat].wood-active');
        const activeToggles = Array.prototype.slice
          .call(document.querySelectorAll('.stage-bottom-bar .toggle-chip.active'))
          .map(function (b) { return b.textContent.trim(); });

        ctx.state = {
          activeSubTab: activeTab ? activeTab.textContent.trim() : 'unknown',
          pointGroup: hm ? hm.textContent.trim() : '',
          crystalClassZh: nameZh ? nameZh.textContent.trim() : '',
          crystalSystem: sysBadge ? sysBadge.textContent.trim() : '',
          activePreset: activePreset ? activePreset.textContent.trim() : '',
          materialMode: activeMat ? activeMat.textContent.trim() : '',
          activeLayers: activeToggles
        };
      } else if (moduleId === 'stereo') {
        const S = window.StereoState && window.StereoState.state;
        const activeToolBtn = document.querySelector('.tool-btn.active');
        const langSel = document.getElementById('lang-select');
        const viewSel = document.getElementById('view-select');
        ctx.state = {
          activeTool: S ? S.activeTool : (activeToolBtn ? activeToolBtn.textContent.trim() : 'unknown'),
          viewMode: S ? S.viewMode : (viewSel ? viewSel.value : ''),
          language: langSel ? langSel.value : 'zh-TW',
          paperAngleDeg: S ? Number((S.paperAngle || 0).toFixed(2)) : 0,
          showMillerLabels: S ? !!S.showMillerLabels : true,
          showLowerHemisphere: S ? !!S.showLowerHemisphere : true,
          objectCount: S && Array.isArray(S.objects) ? S.objects.length : 0,
          objectsSummary: S && Array.isArray(S.objects)
            ? S.objects.slice(0, 15).map(function (o) {
                if (o.type === 'point') {
                  return o.name + ' (φ=' + Number(o.phi).toFixed(1) + '°, ρ=' + Number(o.rho).toFixed(1) + '°)';
                }
                return o.type + ':' + (o.name || o.id);
              })
            : []
        };
      }
    } catch (err) {
      ctx.stateError = String(err);
    }

    return ctx;
  }

  // Capture a lightweight PNG thumbnail of the largest visible canvas for bug reports
  function capturePrimaryCanvas() {
    try {
      const canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
      let best = null;
      let bestArea = 0;
      canvases.forEach(function (c) {
        const rect = c.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (rect.width > 50 && rect.height > 50 && area > bestArea) {
          bestArea = area;
          best = c;
        }
      });
      if (!best) return null;
      // Scale down to max width 720px for fast preview & lightweight download
      const maxW = 720;
      const scale = Math.min(1, maxW / best.width);
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(best.width * scale));
      off.height = Math.max(1, Math.round(best.height * scale));
      const octx = off.getContext('2d');
      octx.fillStyle = moduleId === 'crystal' ? '#0c1118' : '#ffffff';
      octx.fillRect(0, 0, off.width, off.height);
      octx.drawImage(best, 0, 0, off.width, off.height);
      return off.toDataURL('image/png');
    } catch (_) {
      return null;
    }
  }

  // 4. Listen for messages from the parent portal
  window.addEventListener('message', function (ev) {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'GEOLAB_ACTIVATE') {
      requestAnimationFrame(function () {
        window.dispatchEvent(new Event('resize'));
      });
      return;
    }

    if (msg.type === 'GEOLAB_GET_CONTEXT') {
      const context = collectModuleContext();
      const screenshot = msg.includeScreenshot ? capturePrimaryCanvas() : null;
      try {
        window.parent.postMessage({
          type: 'GEOLAB_CONTEXT_RESPONSE',
          requestId: msg.requestId,
          payload: { context: context, screenshot: screenshot }
        }, '*');
      } catch (_) {}
      return;
    }

    if (msg.type === 'GEOLAB_NAV_ACTION') {
      try {
        if (moduleId === 'crystal' && msg.subTab) {
          const btn = document.querySelector('.nav-tab[data-tab="' + msg.subTab + '"]');
          if (btn) btn.click();
        } else if (moduleId === 'stereo' && msg.preset) {
          const sel = document.getElementById('preset-select');
          if (sel) {
            sel.value = msg.preset;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        requestAnimationFrame(function () {
          window.dispatchEvent(new Event('resize'));
        });
      } catch (_) {}
    }
  });

  // Notify parent that module is ready
  if (window.parent && window.parent !== window) {
    window.addEventListener('load', function () {
      try {
        window.parent.postMessage({ type: 'GEOLAB_MODULE_READY', module: moduleId }, '*');
      } catch (_) {}
    });
  }
})();
