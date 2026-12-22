/**
 * assets/portal.js
 * Unified Portal Controller & Hybrid Multi-Channel Bug Reporting System
 * for Earth Science Mineralogy Interactive Lab (地科礦物學互動實驗室).
 */
(function () {
  'use strict';

  const CONFIG = window.GEOLAB_CONFIG || {
    siteName: '地科礦物學互動實驗室',
    siteSubtitle: 'Earth Science Mineralogy Lab',
    version: 'v1.0.0',
    bugReport: {}
  };
  const BUG_CFG = CONFIG.bugReport || {};
  const HISTORY_KEY = 'geolab_bug_report_history_v1';

  const $ = (id) => document.getElementById(id);

  // =========================================================================
  // 1. Portal State & View Routing (#home, #crystal[/subtab], #stereo[/preset])
  // =========================================================================
  const state = {
    currentView: 'home', // 'home' | 'crystal' | 'stereo'
    loadedFrames: { crystal: false, stereo: false },
    readyFrames: { crystal: false, stereo: false },
    pendingNavAction: { crystal: null, stereo: null },
    runtimeErrors: [],
    latestContext: null,
    latestScreenshot: null,
    contextRequestSeq: 0,
    pendingContextResolvers: {},
    lastFocusedBeforeModal: null
  };

  function applyConfigBranding() {
    if (CONFIG.siteName) {
      const el = $('portal-site-name');
      if (el) el.textContent = CONFIG.siteName;
    }
    if (CONFIG.siteSubtitle) {
      const el = $('portal-site-sub');
      if (el) el.textContent = CONFIG.siteSubtitle;
    }
    if (CONFIG.version) {
      const el = $('hero-version');
      if (el) el.textContent = CONFIG.version;
    }
  }

  function ensureFrameLoaded(viewName) {
    if (viewName !== 'crystal' && viewName !== 'stereo') return;
    if (state.loadedFrames[viewName]) return;

    const iframe = $('frame-' + viewName);
    const loader = $('loader-' + viewName);
    if (!iframe) return;

    state.loadedFrames[viewName] = true;
    iframe.addEventListener('load', function () {
      if (loader) loader.classList.add('hidden');
      state.readyFrames[viewName] = true;
      flushPendingNavAction(viewName);
      sendToFrame(viewName, { type: 'GEOLAB_ACTIVATE' });
    }, { once: true });

    iframe.src = iframe.getAttribute('data-src');
  }

  function sendToFrame(viewName, message) {
    const iframe = $('frame-' + viewName);
    if (!iframe || !iframe.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(message, '*');
    } catch (_) {}
  }

  function flushPendingNavAction(viewName) {
    const pending = state.pendingNavAction[viewName];
    if (!pending) return;
    state.pendingNavAction[viewName] = null;
    sendToFrame(viewName, {
      type: 'GEOLAB_NAV_ACTION',
      subTab: pending.subTab || null,
      preset: pending.preset || null
    });
  }

  function switchView(viewName, options) {
    const opts = options || {};
    if (viewName !== 'home' && viewName !== 'crystal' && viewName !== 'stereo') {
      viewName = 'home';
    }
    state.currentView = viewName;

    // Update active top nav tab & aria-current
    document.querySelectorAll('.portal-tab').forEach(function (btn) {
      const isActive = btn.getAttribute('data-view') === viewName;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    // Update visible view section
    document.querySelectorAll('.portal-view').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });

    // Load or reactivate sub-app iframe
    if (viewName === 'crystal' || viewName === 'stereo') {
      if (opts.subTab || opts.preset) {
        state.pendingNavAction[viewName] = {
          subTab: opts.subTab || null,
          preset: opts.preset || null
        };
      }
      if (!state.loadedFrames[viewName]) {
        ensureFrameLoaded(viewName);
      } else {
        if (state.readyFrames[viewName]) {
          flushPendingNavAction(viewName);
        }
        sendToFrame(viewName, { type: 'GEOLAB_ACTIVATE' });
      }
    }

    // Update URL hash cleanly
    if (!opts.fromHash) {
      let hash = '#' + viewName;
      if (viewName === 'crystal' && opts.subTab && opts.subTab !== 'lab') {
        hash += '/' + opts.subTab;
      } else if (viewName === 'stereo' && opts.preset) {
        hash += '/' + opts.preset;
      }
      if (window.location.hash !== hash) {
        try {
          history.replaceState(null, '', hash);
        } catch (_) {
          window.location.hash = hash;
        }
      }
    }
  }

  function applyHashRoute() {
    const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (!raw) {
      switchView('home', { fromHash: true });
      return;
    }
    const parts = raw.split('/');
    const view = parts[0];
    const arg = parts[1] || '';
    if (view === 'crystal') {
      switchView('crystal', { fromHash: true, subTab: arg || null });
    } else if (view === 'stereo') {
      switchView('stereo', { fromHash: true, preset: arg || null });
    } else {
      switchView('home', { fromHash: true });
    }
  }

  // =========================================================================
  // 2. Global Runtime Error Monitoring (Portal + Both Sub-App Iframes)
  // =========================================================================
  function recordRuntimeError(entry) {
    state.runtimeErrors.push(entry);
    if (state.runtimeErrors.length > 40) state.runtimeErrors.shift();

    const badge = $('error-count-badge');
    if (badge) {
      badge.textContent = String(state.runtimeErrors.length);
      badge.classList.remove('hidden');
    }

    const toast = $('error-toast');
    const toastMsg = $('error-toast-msg');
    if (toast && toastMsg) {
      const modLabel = entry.module === 'crystal'
        ? '抓積木實驗室'
        : entry.module === 'stereo'
          ? '赤平投影作圖'
          : '入口平台';
      toastMsg.textContent = '[' + modLabel + '] ' + String(entry.message || '發生未預期的錯誤').slice(0, 110);
      toast.classList.remove('hidden');
    }
  }

  window.addEventListener('error', function (ev) {
    recordRuntimeError({
      time: new Date().toISOString(),
      module: 'portal',
      kind: 'window.error',
      message: ev.message || 'Uncaught portal error',
      detail: (ev.error && ev.error.stack) || (ev.filename ? ev.filename + ':' + ev.lineno : '')
    });
  });

  window.addEventListener('unhandledrejection', function (ev) {
    const reason = ev.reason;
    recordRuntimeError({
      time: new Date().toISOString(),
      module: 'portal',
      kind: 'unhandledrejection',
      message: (reason && reason.message) ? reason.message : String(reason || 'Promise rejection'),
      detail: (reason && reason.stack) ? reason.stack : ''
    });
  });

  // Listen to messages from sub-app iframes
  window.addEventListener('message', function (ev) {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'GEOLAB_MODULE_READY') {
      const mod = msg.module;
      if (mod === 'crystal' || mod === 'stereo') {
        state.readyFrames[mod] = true;
        const loader = $('loader-' + mod);
        if (loader) loader.classList.add('hidden');
        flushPendingNavAction(mod);
      }
      return;
    }

    if (msg.type === 'GEOLAB_RUNTIME_ERROR' && msg.payload) {
      recordRuntimeError(msg.payload);
      return;
    }

    if (msg.type === 'GEOLAB_CONTEXT_RESPONSE' && msg.requestId) {
      const resolver = state.pendingContextResolvers[msg.requestId];
      if (resolver) {
        delete state.pendingContextResolvers[msg.requestId];
        resolver(msg.payload || {});
      }
    }
  });

  // =========================================================================
  // 3. Cross-Frame Live Context & Canvas Screenshot Capture
  // =========================================================================
  function requestActiveModuleSnapshot(includeScreenshot) {
    return new Promise(function (resolve) {
      const view = state.currentView;
      if ((view !== 'crystal' && view !== 'stereo') || !state.readyFrames[view]) {
        resolve({
          context: {
            module: view,
            moduleTitle: document.title,
            viewport: window.innerWidth + 'x' + window.innerHeight,
            state: { note: view === 'home' ? '位於首頁總覽' : '模組尚在載入中' },
            recentErrors: []
          },
          screenshot: null
        });
        return;
      }

      const reqId = 'ctx_' + (++state.contextRequestSeq);
      const timer = setTimeout(function () {
        if (state.pendingContextResolvers[reqId]) {
          delete state.pendingContextResolvers[reqId];
          resolve({
            context: {
              module: view,
              viewport: window.innerWidth + 'x' + window.innerHeight,
              state: { note: '無法即時取得子模組狀態（可能尚未完成載入）' },
              recentErrors: []
            },
            screenshot: null
          });
        }
      }, 900);

      state.pendingContextResolvers[reqId] = function (payload) {
        clearTimeout(timer);
        resolve(payload);
      };

      sendToFrame(view, {
        type: 'GEOLAB_GET_CONTEXT',
        requestId: reqId,
        includeScreenshot: !!includeScreenshot
      });
    });
  }

  function buildDiagnosticsObject() {
    const modCtx = state.latestContext || {};
    const allErrors = state.runtimeErrors.slice(-12);
    return {
      site: CONFIG.siteName + ' ' + (CONFIG.version || ''),
      timestamp: new Date().toISOString(),
      url: window.location.href,
      activeView: state.currentView,
      viewport: window.innerWidth + 'x' + window.innerHeight,
      pixelRatio: window.devicePixelRatio || 1,
      language: navigator.language || '',
      platform: navigator.platform || '',
      userAgent: navigator.userAgent || '',
      moduleState: modCtx.state || null,
      capturedErrorsCount: allErrors.length,
      capturedErrors: allErrors
    };
  }

  function renderDiagnosticsPreview() {
    const includeDiag = $('bug-include-diag').checked;
    const includeShot = $('bug-include-shot').checked;
    const diag = buildDiagnosticsObject();

    const pillsEl = $('diag-pills');
    const pills = [];
    const viewLabel = state.currentView === 'crystal'
      ? '抓積木實驗室'
      : state.currentView === 'stereo'
        ? '赤平投影作圖'
        : '首頁總覽';
    pills.push('<span class="diag-pill">目前視窗：' + escapeHtml(viewLabel) + '</span>');
    pills.push('<span class="diag-pill">解析度：' + escapeHtml(diag.viewport) + '</span>');

    if (diag.moduleState) {
      if (diag.moduleState.pointGroup) {
        pills.push('<span class="diag-pill">點群：' + escapeHtml(diag.moduleState.pointGroup) + '</span>');
      }
      if (diag.moduleState.activePreset) {
        pills.push('<span class="diag-pill">晶形：' + escapeHtml(diag.moduleState.activePreset) + '</span>');
      }
      if (diag.moduleState.activeTool) {
        pills.push('<span class="diag-pill">工具：' + escapeHtml(diag.moduleState.activeTool) + '</span>');
      }
      if (typeof diag.moduleState.objectCount === 'number') {
        pills.push('<span class="diag-pill">圖上物件：' + diag.moduleState.objectCount + ' 個</span>');
      }
    }

    if (diag.capturedErrorsCount > 0) {
      pills.push('<span class="diag-pill err">已攔截 JS 錯誤：' + diag.capturedErrorsCount + ' 筆</span>');
    } else {
      pills.push('<span class="diag-pill">JS 錯誤：0 筆</span>');
    }
    pillsEl.innerHTML = pills.join('');

    const shotWrap = $('diag-screenshot-wrap');
    const shotSlot = $('diag-screenshot-slot');
    if (includeShot && state.latestScreenshot) {
      let img = shotSlot.querySelector('img');
      if (!img) {
        img = document.createElement('img');
        img.id = 'diag-screenshot-img';
        img.alt = '目前畫布自動截圖預覽';
        img.width = 112;
        img.height = 70;
        shotSlot.appendChild(img);
      }
      img.src = state.latestScreenshot;
      shotWrap.classList.remove('hidden');
    } else {
      shotSlot.innerHTML = '';
      shotWrap.classList.add('hidden');
    }

    $('diag-preview-pre').textContent = includeDiag
      ? JSON.stringify(diag, null, 2)
      : '（已取消勾選附加自動診斷資訊）';
  }

  async function refreshDiagnostics() {
    const includeShot = $('bug-include-shot').checked;
    const snap = await requestActiveModuleSnapshot(includeShot);
    state.latestContext = snap.context || null;
    state.latestScreenshot = snap.screenshot || null;
    renderDiagnosticsPreview();
  }

  // =========================================================================
  // 4. Hybrid Multi-Channel Bug Reporting Engine
  // =========================================================================
  function getConfiguredChannels() {
    const hasFormspree = Boolean(BUG_CFG.formspreeEndpoint && BUG_CFG.formspreeEndpoint.trim());
    const gf = BUG_CFG.googleForm || {};
    const hasGoogleForm = Boolean(gf.actionUrl && gf.actionUrl.trim());
    const hasWebhook = Boolean(BUG_CFG.webhookUrl && BUG_CFG.webhookUrl.trim());
    const hasGithub = Boolean(BUG_CFG.githubRepo && BUG_CFG.githubRepo.trim());
    const hasEmail = Boolean(BUG_CFG.contactEmail && BUG_CFG.contactEmail.trim());
    return {
      hasFormspree: hasFormspree,
      hasGoogleForm: hasGoogleForm,
      hasWebhook: hasWebhook,
      hasCloudDirect: hasFormspree || hasGoogleForm || hasWebhook,
      hasGithub: hasGithub,
      hasEmail: hasEmail
    };
  }

  function updateChannelUI() {
    const ch = getConfiguredChannels();
    const banner = $('channel-banner');
    const homeStatus = $('home-channel-status');
    const cloudBtn = $('btn-submit-cloud');
    const ghBtn = $('btn-submit-github');

    const activeNames = [];
    if (ch.hasFormspree) activeNames.push('Formspree 站內直傳');
    if (ch.hasGoogleForm) activeNames.push('Google 表單直傳');
    if (ch.hasWebhook) activeNames.push('Webhook 直傳');
    if (ch.hasGithub) activeNames.push('GitHub Issues');
    if (ch.hasEmail) activeNames.push('Email 信箱');

    if (ch.hasCloudDirect) {
      cloudBtn.classList.remove('hidden');
      banner.className = 'channel-banner connected';
      banner.innerHTML =
        '<strong>已啟用免登入站內直傳：</strong>' +
        escapeHtml(activeNames.join(' ＋ ')) +
        '。填寫後點擊「直接免登入送出回報」即可立刻傳送給維護者。';
    } else if (ch.hasGithub || ch.hasEmail) {
      cloudBtn.classList.add('hidden');
      banner.className = 'channel-banner connected';
      banner.innerHTML =
        '<strong>已啟用回報管道：</strong>' +
        escapeHtml(activeNames.join(' ＋ ')) +
        '（並支援一鍵複製完整回報單與下載診斷 JSON）。';
    } else {
      cloudBtn.classList.add('hidden');
      banner.className = 'channel-banner local-only';
      banner.innerHTML =
        '<strong>目前使用本機／免帳號回報模式：</strong>填寫後可點擊「複製完整回報單」、「用 Email 寄出」或「下載診斷 JSON」傳給助教或維護者。<br />' +
        '<span style="opacity:0.9;">維護者提醒：在 <code>config.js</code> 填入 Formspree、Google 表單或 GitHub Repo，即可開啟免登入雲端直傳。</span>';
    }

    ghBtn.classList.toggle('hidden', !ch.hasGithub);

    if (homeStatus) {
      homeStatus.textContent = activeNames.length > 0
        ? '已啟用回報管道：' + activeNames.join(' · ')
        : '支援一鍵複製診斷單・Email・JSON 匯出（可於 config.js 啟用雲端直傳）';
    }
  }

  function generateReportId() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'GEOLAB-' + y + m + d + '-' + rand;
  }

  function setFieldError(inputEl, errEl, message) {
    if (!inputEl || !errEl) return;
    if (message) {
      inputEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = message;
      errEl.classList.remove('hidden');
    } else {
      inputEl.removeAttribute('aria-invalid');
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  }

  function clearAllFieldErrors() {
    setFieldError($('bug-title'), $('bug-title-error'), '');
    setFieldError($('bug-desc'), $('bug-desc-error'), '');
  }

  function collectFormReport() {
    clearAllFieldErrors();
    const titleEl = $('bug-title');
    const descEl = $('bug-desc');
    const title = titleEl.value.trim();
    const description = descEl.value.trim();

    let firstInvalid = null;
    if (!title) {
      setFieldError(titleEl, $('bug-title-error'), '請填寫一句話的問題摘要。');
      firstInvalid = firstInvalid || titleEl;
    }
    if (!description) {
      setFieldError(descEl, $('bug-desc-error'), '請說明操作步驟與實際發生的異常狀況。');
      firstInvalid = firstInvalid || descEl;
    }
    if (firstInvalid) {
      showSubmitResult('warn', '請補齊上方標示的必填欄位後再送出。');
      firstInvalid.focus();
      return null;
    }

    const includeDiag = $('bug-include-diag').checked;
    return {
      reportId: generateReportId(),
      createdAt: new Date().toISOString(),
      module: $('bug-module').value,
      category: $('bug-category').value,
      severity: $('bug-severity').value,
      contact: $('bug-contact').value.trim() || '匿名回報',
      title: title,
      description: description,
      diagnostics: includeDiag ? buildDiagnosticsObject() : null
    };
  }

  function formatReportMarkdown(report) {
    const lines = [
      '## [' + report.category + '] ' + report.title,
      '',
      '- **回報編號**：`' + report.reportId + '`',
      '- **回報時間**：' + report.createdAt,
      '- **所在模組**：' + report.module,
      '- **影響程度**：' + report.severity,
      '- **回報者／聯絡方式**：' + report.contact,
      '',
      '### 詳細說明與重現步驟',
      report.description
    ];

    if (report.diagnostics) {
      lines.push('', '### 自動擷取診斷資訊', '```json', JSON.stringify(report.diagnostics, null, 2), '```');
    }
    return lines.join('\n');
  }

  function showSubmitResult(type, htmlMsg) {
    const box = $('bug-submit-result');
    box.className = 'submit-result ' + type;
    box.innerHTML = htmlMsg;
    box.classList.remove('hidden');
  }

  function hideSubmitResult() {
    $('bug-submit-result').classList.add('hidden');
  }

  // LocalStorage History Management
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveToHistory(report, channelLabel) {
    try {
      const list = loadHistory();
      list.unshift({
        reportId: report.reportId,
        createdAt: report.createdAt,
        module: report.module,
        category: report.category,
        severity: report.severity,
        title: report.title,
        description: report.description,
        channel: channelLabel,
        markdown: formatReportMarkdown(report),
        raw: report
      });
      if (list.length > 30) list.length = 30;
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
      renderHistoryList();
    } catch (_) {}
  }

  function renderHistoryList() {
    const list = loadHistory();
    $('history-count-pill').textContent = String(list.length);
    const container = $('bug-history-list');
    if (!list.length) {
      container.innerHTML =
        '<div class="history-empty">' +
          '目前尚無本機回報紀錄。<br />在「填寫回報單」送出、複製或匯出後，系統會自動在此保存副本以便隨時補傳。' +
        '</div>';
      return;
    }

    container.innerHTML = list.map(function (item, idx) {
      const timeStr = new Date(item.createdAt).toLocaleString('zh-TW');
      return (
        '<div class="history-item">' +
          '<div class="history-item-head">' +
            '<span class="history-item-title">' + escapeHtml(item.title) + '</span>' +
            '<span class="history-meta">' + escapeHtml(item.reportId) + ' · ' + escapeHtml(item.channel) + '</span>' +
          '</div>' +
          '<div class="history-meta">' + escapeHtml(timeStr) + ' ｜ ' + escapeHtml(item.module) + ' ｜ ' + escapeHtml(item.category) + '</div>' +
          '<p class="history-desc">' + escapeHtml(item.description.slice(0, 220)) + (item.description.length > 220 ? '…' : '') + '</p>' +
          '<div class="history-item-actions">' +
            '<button type="button" class="mini-action-btn" data-copy-hist="' + idx + '">' +
              '<svg class="ico ico-sm" aria-hidden="true"><use href="#ico-copy" /></svg>' +
              '<span>複製完整內容</span>' +
            '</button>' +
            '<button type="button" class="mini-action-btn" data-dl-hist="' + idx + '">' +
              '<svg class="ico ico-sm" aria-hidden="true"><use href="#ico-code" /></svg>' +
              '<span>下載 JSON</span>' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  // Channel 1: Direct Cloud Submission (Formspree / Google Forms / Webhook)
  async function submitViaCloud(report) {
    const ch = getConfiguredChannels();
    const btn = $('btn-submit-cloud');
    btn.disabled = true;
    const origHtml = btn.innerHTML;
    btn.textContent = '傳送中…';

    const md = formatReportMarkdown(report);
    const successes = [];
    const failures = [];

    if (ch.hasFormspree) {
      try {
        const resp = await fetch(BUG_CFG.formspreeEndpoint.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            _subject: '[地科礦物學報錯] ' + report.title,
            reportId: report.reportId,
            module: report.module,
            category: report.category,
            severity: report.severity,
            contact: report.contact,
            title: report.title,
            description: report.description,
            diagnostics: report.diagnostics ? JSON.stringify(report.diagnostics, null, 2) : ''
          })
        });
        if (resp.ok) successes.push('Formspree');
        else failures.push('Formspree (HTTP ' + resp.status + ')');
      } catch (e) {
        failures.push('Formspree (' + e.message + ')');
      }
    }

    if (ch.hasGoogleForm) {
      try {
        const gf = BUG_CFG.googleForm;
        const fields = gf.fields || {};
        const params = new URLSearchParams();
        if (fields.category) params.append(fields.category, report.category);
        if (fields.module) params.append(fields.module, report.module);
        if (fields.severity) params.append(fields.severity, report.severity);
        if (fields.title) params.append(fields.title, '[' + report.reportId + '] ' + report.title);
        if (fields.description) params.append(fields.description, report.description);
        if (fields.contact) params.append(fields.contact, report.contact);
        if (fields.diagnostics) {
          params.append(fields.diagnostics, report.diagnostics ? JSON.stringify(report.diagnostics) : '未附加');
        }
        await fetch(gf.actionUrl.trim(), {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: params.toString()
        });
        successes.push('Google 表單');
      } catch (e) {
        failures.push('Google 表單 (' + e.message + ')');
      }
    }

    if (ch.hasWebhook) {
      try {
        const url = BUG_CFG.webhookUrl.trim();
        const isDiscord = /discord\.com\/api\/webhooks\//i.test(url);
        const payload = isDiscord ? { content: md.slice(0, 1950) } : report;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (resp.ok || resp.type === 'opaque') successes.push('Webhook');
        else failures.push('Webhook (HTTP ' + resp.status + ')');
      } catch (e) {
        failures.push('Webhook (' + e.message + ')');
      }
    }

    btn.disabled = false;
    btn.innerHTML = origHtml;

    if (successes.length > 0) {
      saveToHistory(report, successes.join(' + '));
      showSubmitResult(
        'ok',
        '<strong>回報已成功送出</strong>（編號 <code>' + escapeHtml(report.reportId) + '</code>，經由 ' +
        escapeHtml(successes.join('、')) + '）。感謝你協助改善地科教學工具。' +
        (failures.length ? '<br /><small>部分備援管道未回應：' + escapeHtml(failures.join(', ')) + '</small>' : '')
      );
      showPortalToast('問題回報已送出（' + report.reportId + '）');
      $('bug-title').value = '';
      $('bug-desc').value = '';
    } else {
      showSubmitResult(
        'warn',
        '<strong>雲端送出失敗：</strong>' + escapeHtml(failures.join('；')) +
        '<br />請改點「複製完整回報單」或「下載診斷 JSON」改以手動傳送。'
      );
    }
  }

  // Channel 2: GitHub Issue pre-filled link
  function submitViaGithub(report) {
    const repo = (BUG_CFG.githubRepo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');
    if (!repo) {
      showSubmitResult('warn', '尚未在 config.js 設定 githubRepo。');
      return;
    }
    const issueTitle = '[' + report.category + '] ' + report.title;
    let body = formatReportMarkdown(report);
    if (body.length > 5200) {
      body = body.slice(0, 5150) + '\n\n...(內容過長已截斷，建議使用 JSON 下載附加)';
    }
    const url = 'https://github.com/' + repo + '/issues/new?title=' +
      encodeURIComponent(issueTitle) +
      '&body=' + encodeURIComponent(body);
    saveToHistory(report, 'GitHub Issue');
    window.open(url, '_blank', 'noopener,noreferrer');
    showSubmitResult(
      'ok',
      '<strong>已開啟預填好的 GitHub Issue 頁面</strong>（編號 <code>' + escapeHtml(report.reportId) + '</code>），確認內容後按下 Submit new issue 即可。'
    );
  }

  // Channel 3: Clipboard Copy
  async function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function submitViaCopy(report) {
    const md = formatReportMarkdown(report);
    const ok = await copyTextSafe(md);
    saveToHistory(report, '剪貼簿複製');
    if (ok) {
      showSubmitResult(
        'ok',
        '<strong>已複製完整回報單與診斷資訊</strong>（編號 <code>' + escapeHtml(report.reportId) + '</code>），可直接貼到課程群組、LINE、Discord 或 Email 給助教／維護者。'
      );
      showPortalToast('已複製完整回報單到剪貼簿');
    } else {
      showSubmitResult('warn', '無法自動寫入剪貼簿，請改點「下載診斷 JSON」。');
    }
  }

  // Channel 4: Email (mailto:)
  function submitViaEmail(report) {
    const to = (BUG_CFG.contactEmail || '').trim();
    const subject = '[地科礦物學互動實驗室報錯] ' + report.title + ' (' + report.reportId + ')';
    let body = formatReportMarkdown(report);
    if (body.length > 1800) {
      body = body.slice(0, 1750) + '\n\n...(若診斷資訊較長，建議同時下載 JSON 作為附件)';
    }
    saveToHistory(report, 'Email');
    const mailto = 'mailto:' + encodeURIComponent(to) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);
    window.location.href = mailto;
    showSubmitResult(
      'ok',
      '<strong>已呼叫系統郵件軟體</strong>（編號 <code>' + escapeHtml(report.reportId) + '</code>）。若未自動開啟，可改點「複製完整回報單」。'
    );
  }

  // Channel 5: Download JSON Diagnostic Package
  function downloadJsonReport(report) {
    const filename = report.reportId.toLowerCase() + '.json';
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function downloadScreenshotPng() {
    if (!state.latestScreenshot) return;
    const a = document.createElement('a');
    a.href = state.latestScreenshot;
    a.download = 'geolab-screenshot-' + Date.now() + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showPortalToast('已下載目前畫布截圖 PNG');
  }

  // =========================================================================
  // 5. Modal Focus Trap, Controls & Utilities
  // =========================================================================
  let toastTimer = null;
  function showPortalToast(text) {
    const el = $('portal-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add('hidden');
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getOpenModal() {
    if (!$('bug-modal').classList.contains('hidden')) return $('bug-modal');
    if (!$('help-modal').classList.contains('hidden')) return $('help-modal');
    return null;
  }

  function getFocusableElements(container) {
    return Array.prototype.slice
      .call(container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'))
      .filter(function (el) {
        return el.offsetParent !== null && !el.closest('.hidden');
      });
  }

  function restoreModalFocus() {
    const prev = state.lastFocusedBeforeModal;
    state.lastFocusedBeforeModal = null;
    if (prev && typeof prev.focus === 'function') {
      try { prev.focus(); } catch (_) {}
    }
  }

  async function openBugModal(prefillError) {
    state.lastFocusedBeforeModal = document.activeElement;
    hideSubmitResult();
    clearAllFieldErrors();
    switchBugModalTab('form');

    const modSel = $('bug-module');
    if (state.currentView === 'crystal') {
      modSel.value = '抓積木實驗室 (Crystal Block Lab)';
    } else if (state.currentView === 'stereo') {
      modSel.value = '赤平投影作圖 (Stereographic Projection)';
    } else {
      modSel.value = '入口首頁與平台切換';
    }

    if (prefillError && state.runtimeErrors.length > 0) {
      const lastErr = state.runtimeErrors[state.runtimeErrors.length - 1];
      if (!$('bug-title').value.trim()) {
        $('bug-title').value = '程式執行異常：' + String(lastErr.message || '').slice(0, 60);
      }
      if (!$('bug-desc').value.trim()) {
        $('bug-desc').value =
          '操作時系統自動偵測到異常：\n' +
          lastErr.message +
          '\n\n我剛剛進行的操作步驟：\n1. ';
      }
      $('bug-category').value = '功能異常 / 程式錯誤';
      $('bug-severity').value = '高（無法正常操作或當機）';
    }

    updateChannelUI();
    renderHistoryList();
    $('bug-modal').classList.remove('hidden');
    $('error-toast').classList.add('hidden');

    requestAnimationFrame(function () {
      const titleInput = $('bug-title');
      if (titleInput) titleInput.focus();
    });

    await refreshDiagnostics();
  }

  function closeBugModal() {
    if ($('bug-modal').classList.contains('hidden')) return;
    $('bug-modal').classList.add('hidden');
    restoreModalFocus();
  }

  function switchBugModalTab(tabName) {
    document.querySelectorAll('.modal-tab').forEach(function (t) {
      const isActive = t.getAttribute('data-bugtab') === tabName;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    $('bug-tab-form').classList.toggle('hidden', tabName !== 'form');
    $('bug-tab-history').classList.toggle('hidden', tabName !== 'history');
  }

  function openHelpModal() {
    state.lastFocusedBeforeModal = document.activeElement;
    $('help-modal').classList.remove('hidden');
    requestAnimationFrame(function () {
      const closeBtn = $('btn-close-help-modal');
      if (closeBtn) closeBtn.focus();
    });
  }

  function closeHelpModal() {
    if ($('help-modal').classList.contains('hidden')) return;
    $('help-modal').classList.add('hidden');
    restoreModalFocus();
  }

  // =========================================================================
  // 6. Event Binding & Boot
  // =========================================================================
  function bindEvents() {
    $('brand-home-btn').addEventListener('click', function () {
      switchView('home');
    });

    document.querySelectorAll('.portal-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-view'));
      });
    });

    document.querySelectorAll('[data-launch]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.getAttribute('data-launch');
        const subTab = btn.getAttribute('data-subtab');
        const preset = btn.getAttribute('data-preset');
        switchView(target, { subTab: subTab, preset: preset });
      });
    });

    $('btn-open-bug-modal').addEventListener('click', function () { openBugModal(false); });
    $('home-open-bug-btn').addEventListener('click', function () { openBugModal(false); });
    $('footer-open-bug-btn').addEventListener('click', function () { openBugModal(false); });
    $('btn-close-bug-modal').addEventListener('click', closeBugModal);
    $('bug-modal').addEventListener('click', function (ev) {
      if (ev.target === $('bug-modal')) closeBugModal();
    });

    $('error-toast-report').addEventListener('click', function () { openBugModal(true); });
    $('error-toast-close').addEventListener('click', function () {
      $('error-toast').classList.add('hidden');
    });

    document.querySelectorAll('.modal-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchBugModalTab(btn.getAttribute('data-bugtab'));
      });
    });

    // Clear inline field validation as user types
    $('bug-title').addEventListener('input', function () {
      if ($('bug-title').value.trim()) setFieldError($('bug-title'), $('bug-title-error'), '');
    });
    $('bug-desc').addEventListener('input', function () {
      if ($('bug-desc').value.trim()) setFieldError($('bug-desc'), $('bug-desc-error'), '');
    });

    $('bug-include-diag').addEventListener('change', renderDiagnosticsPreview);
    $('bug-include-shot').addEventListener('change', refreshDiagnostics);
    $('btn-refresh-diag').addEventListener('click', refreshDiagnostics);
    $('btn-download-shot').addEventListener('click', downloadScreenshotPng);

    $('bug-report-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const ch = getConfiguredChannels();
      const report = collectFormReport();
      if (!report) return;
      if (ch.hasCloudDirect) {
        submitViaCloud(report);
      } else {
        submitViaCopy(report);
      }
    });

    $('btn-submit-github').addEventListener('click', function () {
      const report = collectFormReport();
      if (report) submitViaGithub(report);
    });

    $('btn-submit-copy').addEventListener('click', function () {
      const report = collectFormReport();
      if (report) submitViaCopy(report);
    });

    $('btn-submit-email').addEventListener('click', function () {
      const report = collectFormReport();
      if (report) submitViaEmail(report);
    });

    $('btn-submit-json').addEventListener('click', function () {
      const report = collectFormReport();
      if (!report) return;
      saveToHistory(report, 'JSON 匯出');
      downloadJsonReport(report);
      showSubmitResult(
        'ok',
        '<strong>已下載診斷回報檔</strong>（<code>' + escapeHtml(report.reportId.toLowerCase()) + '.json</code>），可直接附件傳給維護者。'
      );
      showPortalToast('已下載回報診斷檔 (.json)');
    });

    $('bug-history-list').addEventListener('click', async function (ev) {
      const copyBtn = ev.target.closest('[data-copy-hist]');
      if (copyBtn) {
        const idx = parseInt(copyBtn.getAttribute('data-copy-hist'), 10);
        const list = loadHistory();
        if (list[idx]) {
          await copyTextSafe(list[idx].markdown);
          showPortalToast('已複製歷史回報單');
        }
        return;
      }
      const dlBtn = ev.target.closest('[data-dl-hist]');
      if (dlBtn) {
        const idx = parseInt(dlBtn.getAttribute('data-dl-hist'), 10);
        const list = loadHistory();
        if (list[idx] && list[idx].raw) {
          downloadJsonReport(list[idx].raw);
          showPortalToast('已下載歷史診斷 JSON');
        }
      }
    });

    $('btn-clear-history').addEventListener('click', function () {
      try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
      renderHistoryList();
      showPortalToast('已清空本機回報紀錄');
    });

    $('btn-open-help-modal').addEventListener('click', openHelpModal);
    $('btn-close-help-modal').addEventListener('click', closeHelpModal);
    $('help-modal').addEventListener('click', function (ev) {
      if (ev.target === $('help-modal')) closeHelpModal();
    });

    // Global Escape close & modal keyboard focus trap
    window.addEventListener('keydown', function (ev) {
      const openModal = getOpenModal();
      if (!openModal) return;

      if (ev.key === 'Escape') {
        closeBugModal();
        closeHelpModal();
        return;
      }

      if (ev.key === 'Tab') {
        const focusables = getFocusableElements(openModal);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    });

    window.addEventListener('hashchange', applyHashRoute);
  }

  applyConfigBranding();
  updateChannelUI();
  renderHistoryList();
  bindEvents();
  applyHashRoute();
})();
