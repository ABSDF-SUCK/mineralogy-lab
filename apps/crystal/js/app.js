/**
 * app.js
 * Main UI controller for Crystal Block Lab (抓積木實驗室).
 * Manages 4 interactive views:
 *   1. 3D Preview & Symmetry Lab
 *   2. Step-by-Step Guide + Live Dual-3D Trap Comparisons + Guided Walkthrough
 *   3. Exam Practice Quiz Simulator (with tabletop & goniometer tools)
 *   4. Table 6.3 Interactive Reference & Wooden Block Code Lookup ("俗投 Tips")
 */
(function () {
  'use strict';

  const {
    CRYSTAL_SYSTEMS,
    SYSTEM_MAP,
    POINT_GROUPS,
    POINT_GROUP_MAP,
    buildCrystalModel,
    lookupBlockNumber,
  } = window.Crystallography;

  const { formatMillerHTML } = window.Math3D;
  const SYM_COLORS = window.SYM_COLORS;

  // =========================================================================
  // 0. Navigation & Global Tab Management
  // =========================================================================
  let currentTab = 'lab';
  const navTabs = document.querySelectorAll('.nav-tab');
  const viewSections = document.querySelectorAll('.view-section');

  function switchTab(tabName) {
    currentTab = tabName;
    navTabs.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabName));
    viewSections.forEach((sec) => sec.classList.toggle('active', sec.id === `tab-${tabName}`));

    if (tabName === 'guide') {
      ensureGuideInitialized();
    } else if (tabName === 'quiz') {
      ensureQuizInitialized();
    }
    // Trigger resize so newly visible canvases size crisply
    window.dispatchEvent(new Event('resize'));
  }

  navTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btn-jump-quiz').addEventListener('click', () => switchTab('quiz'));

  // =========================================================================
  // 1. TAB 1: 3D PREVIEW & SYMMETRY LAB
  // =========================================================================
  const labState = {
    pointGroupId: '4/m-32/m',
    presetIndex: 0,
    customDistances: null,
    filter: 'all', // 'all' | 'bold19'
    search: '',
    model: null,
  };

  const labCanvas = document.getElementById('lab-canvas');
  const labFaceToast = document.getElementById('lab-face-toast');

  const labVP = new window.CrystalViewport(labCanvas, {
    material: 'wood',
    showAxes: true,
    showMirrors: false,
    showInversion: true,
    showCrystAxes: false,
    showMiller: false,
    showFormColors: false,
    onFaceSelect: (face, antipode) => {
      if (!face) {
        labFaceToast.classList.remove('visible');
        return;
      }
      const isHex = labState.model.system.isHex;
      const hklHtml = formatMillerHTML(face.hkl, isHex, false);
      const hasOpp = !!antipode;
      labFaceToast.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <div>
            <strong style="color:var(--wood-light);">已選晶面 ${hklHtml}</strong>
            <span style="color:var(--text-muted); margin-left:6px;">${face.label || ''}</span>
          </div>
          <button id="toast-lay-flat" class="btn-secondary" style="padding:3px 8px; font-size:0.74rem;">🪵 平放桌面</button>
        </div>
        <div style="margin-top:6px; font-size:0.78rem; color:${hasOpp ? '#86efac' : '#fda4af'};">
          ${
            hasOpp
              ? `✓ 正對面存在平行且全等的對面 ${formatMillerHTML(antipode.hkl, isHex, false)}（已標紅，支持對稱中心 i）`
              : '✗ 正對面沒有平行且全等的面 → 此晶體不具對稱中心 i！'
          }
        </div>
      `;
      labFaceToast.classList.add('visible');
      const layBtn = document.getElementById('toast-lay-flat');
      if (layBtn) {
        layBtn.addEventListener('click', () => {
          labVP.layFaceFlatOnTable(face);
          document.getElementById('btn-table-toggle').classList.add('active');
        });
      }
    },
    onAngleMeasured: ({ f1, f2, normalAngle, dihedral }) => {
      const isHex = labState.model.system.isHex;
      labFaceToast.innerHTML = `
        <strong style="color:#7dd3fc;">📐 測角儀量測結果</strong>
        <div style="margin-top:4px;">
          晶面 ${formatMillerHTML(f1.hkl, isHex)} ↔ ${formatMillerHTML(f2.hkl, isHex)}
        </div>
        <div style="margin-top:4px; font-size:0.82rem;">
          法線夾角（面角）：<strong style="color:var(--wood-light);">${normalAngle.toFixed(1)}°</strong>
          ｜ 晶面內夾角：<strong>${dihedral.toFixed(1)}°</strong>
        </div>
      `;
      labFaceToast.classList.add('visible');
    },
  });

  function renderCatalog() {
    const container = document.getElementById('catalog-list');
    const q = labState.search.trim().toLowerCase();
    const numQuery = /^\d+$/.test(q) ? lookupBlockNumber(q) : null;

    let html = '';
    if (numQuery && numQuery.system) {
      html += `
        <div style="background:rgba(234,179,102,0.14); border:1px solid var(--border-accent); border-radius:9px; padding:8px 10px; margin-bottom:10px; font-size:0.78rem;">
          🏷️ 編號 <strong>#${numQuery.number}</strong> 屬 <strong>${numQuery.system.nameZh}</strong>
          ${numQuery.exactPointGroup ? `（筆記特標：<strong class="hm-sym">${numQuery.exactPointGroup.hmHTML}</strong>）` : ''}
        </div>
      `;
    }

    for (const sys of CRYSTAL_SYSTEMS) {
      const items = POINT_GROUPS.filter((pg) => {
        if (pg.systemId !== sys.id) return false;
        if (labState.filter === 'bold19' && !pg.isBold19) return false;
        if (!q) return true;
        if (numQuery) {
          if (numQuery.exactPointGroup) return pg.id === numQuery.exactPointGroup.id;
          return numQuery.system && pg.systemId === numQuery.system.id;
        }
        const hay = `${pg.hm} ${pg.nameZh} ${pg.nameEn} ${pg.minerals} ${sys.nameZh} ${sys.nameEn} ${pg.noteNumbers.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });

      if (items.length === 0) continue;

      html += `
        <div class="sys-group">
          <div class="sys-group-header">
            <span><span class="sys-dot" style="background:${sys.color};"></span>${sys.nameZh} ${sys.nameEn}</span>
            <span class="sys-code-badge">${sys.codeRange}</span>
          </div>
      `;
      for (const pg of items) {
        const active = pg.id === labState.pointGroupId ? 'active' : '';
        const boldCls = pg.isBold19 ? 'bold19' : '';
        html += `
          <button class="pg-item ${active} ${boldCls}" data-pg="${pg.id}">
            <div class="pg-item-left">
              <span class="pg-hm hm-sym">${pg.hmHTML}</span>
              <span class="pg-name">${pg.nameZh}</span>
            </div>
            ${pg.isBold19 ? '<span class="badge-19">★19</span>' : ''}
          </button>
        `;
      }
      html += `</div>`;
    }

    container.innerHTML = html || '<div style="padding:18px; color:var(--text-dim); font-size:0.84rem;">找不到符合的點群或礦物。</div>';

    container.querySelectorAll('.pg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectLabPointGroup(btn.dataset.pg, 0, true);
      });
    });
  }

  function selectLabPointGroup(pgId, presetIdx = 0, resetCam = false) {
    labState.pointGroupId = pgId;
    labState.presetIndex = presetIdx;
    labState.customDistances = null;
    rebuildLabModel(resetCam);
    renderCatalog();
  }

  function rebuildLabModel(resetCam = false) {
    const model = buildCrystalModel(labState.pointGroupId, labState.presetIndex, labState.customDistances);
    labState.model = model;
    labVP.setModel(model, resetCam);
    labFaceToast.classList.remove('visible');
    renderLabInspector(model);
  }

  function renderLabInspector(model) {
    const { pointGroup: pg, system: sys, symmetry: sym } = model;

    document.getElementById('stage-hm').innerHTML = pg.hmHTML;
    document.getElementById('stage-name-zh').textContent = `${pg.nameZh} (${pg.nameEn})`;
    const sysBadge = document.getElementById('stage-sys-badge');
    sysBadge.innerHTML = `<span class="sys-dot" style="background:${sys.color}; margin-right:2px;"></span>${sys.nameZh} · ${sys.nameEn}`;
    document.getElementById('stage-bold-badge').style.display = pg.isBold19 ? 'inline-block' : 'none';

    // Preset pills
    const presetsEl = document.getElementById('stage-presets');
    presetsEl.innerHTML = pg.presets
      .map(
        (pr, idx) => `
        <button class="pill-btn ${idx === labState.presetIndex ? 'active' : ''}" data-preset="${idx}">
          ${pr.nameZh}
        </button>`
      )
      .join('');
    presetsEl.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        labState.presetIndex = parseInt(btn.dataset.preset, 10);
        labState.customDistances = null;
        rebuildLabModel(false);
      });
    });

    // Symmetry summary + interactive animation buttons
    document.getElementById('ins-sym-text').innerHTML = pg.tableSymmetryHTML;

    const btnContainer = document.getElementById('ins-sym-buttons');
    let symHtml = '';

    // Group axes by symbol (A6, -A6, A4, -A4, -A3, A3, A2)
    const symOrder = ['A6', '-A6', 'A4', '-A4', '-A3', 'A3', 'A2'];
    for (const symKey of symOrder) {
      const list = sym.axes.filter((a) => a.symbol === symKey);
      if (list.length === 0) continue;
      const col = SYM_COLORS[symKey];
      symHtml += `
        <button class="sym-action-btn" data-anim-axis="${symKey}">
          <span class="dot-mini" style="background:${col};"></span>
          <span>▶ ${list.length}${list[0].html} (${list[0].improper ? '轉+倒反' : `轉 ${list[0].angleDeg}°`})</span>
        </button>
      `;
    }

    if (sym.mirrors.length > 0) {
      symHtml += `
        <button class="sym-action-btn" data-anim-mirror="0">
          <span class="dot-mini" style="background:${SYM_COLORS.m};"></span>
          <span>▶ ${sym.mirrors.length}m 鏡面反映</span>
        </button>
      `;
    }

    if (sym.hasInversion) {
      symHtml += `
        <button class="sym-action-btn" data-anim-inv="1">
          <span class="dot-mini" style="background:${SYM_COLORS.i};"></span>
          <span>▶ 對稱中心 <i>i</i></span>
        </button>
      `;
    }

    if (!symHtml) {
      symHtml = '<span style="font-size:0.82rem; color:var(--text-muted);">此晶族無任何對稱要素（僅恆等操作 1）。</span>';
    }
    btnContainer.innerHTML = symHtml;

    // Track cycling index when user clicks an axis group repeatedly to inspect each axis!
    const axisCycle = {};
    btnContainer.querySelectorAll('[data-anim-axis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.animAxis;
        const list = sym.axes.filter((a) => a.symbol === key);
        const idx = (axisCycle[key] || 0) % list.length;
        axisCycle[key] = idx + 1;
        labVP.showAxes = true;
        document.getElementById('tog-axes').classList.add('active');
        labVP.animateAxis(list[idx]);
      });
    });

    let mirCycle = 0;
    btnContainer.querySelectorAll('[data-anim-mirror]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mir = sym.mirrors[mirCycle % sym.mirrors.length];
        mirCycle++;
        labVP.showMirrors = true;
        document.getElementById('tog-mirrors').classList.add('active');
        labVP.animateMirror(mir);
      });
    });

    btnContainer.querySelectorAll('[data-anim-inv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        labVP.showInversion = true;
        document.getElementById('tog-inv').classList.add('active');
        labVP.animateInversion();
      });
    });

    // Tips & metadata
    document.getElementById('ins-grab-tips').textContent = pg.grabTips;
    document.getElementById('ins-minerals').textContent = pg.minerals;
    document.getElementById('ins-axes-desc').textContent = sys.axesDesc;

    const noteEl = document.getElementById('ins-note-codes');
    if (pg.noteNumbers.length > 0) {
      noteEl.innerHTML =
        '<strong style="color:var(--text-main);">筆記對應積木號：</strong>' +
        pg.noteNumbers.map((n) => `<span class="note-code-tag">#${n}</span>`).join('') +
        `<span style="color:var(--text-dim);">（${sys.nameZh}範圍 ${sys.codeRange}）</span>`;
    } else {
      noteEl.innerHTML = `<strong style="color:var(--text-main);">晶系編碼區間：</strong><span class="sys-code-badge">${sys.codeRange}</span>`;
    }

    // Form distance sliders
    const slidersEl = document.getElementById('ins-form-sliders');
    slidersEl.innerHTML = model.formDefs
      .map(
        (f, idx) => `
        <div class="slider-row">
          <div class="slider-head">
            <span>${f.nameZh}</span>
            <span id="slider-val-${idx}">${f.d.toFixed(2)}</span>
          </div>
          <input type="range" min="0.58" max="1.35" step="0.02" value="${f.d.toFixed(2)}" data-fidx="${idx}" />
        </div>
      `
      )
      .join('');

    slidersEl.querySelectorAll('input[type="range"]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = parseInt(inp.dataset.fidx, 10);
        const val = parseFloat(inp.value);
        document.getElementById(`slider-val-${idx}`).textContent = val.toFixed(2);
        if (!labState.customDistances) {
          labState.customDistances = model.formDefs.map((x) => x.d);
        }
        labState.customDistances[idx] = val;
        const updated = buildCrystalModel(labState.pointGroupId, labState.presetIndex, labState.customDistances);
        labState.model = updated;
        labVP.setModel(updated, false);
      });
    });
  }

  // Catalog search & filter
  document.getElementById('catalog-search').addEventListener('input', (e) => {
    labState.search = e.target.value;
    renderCatalog();
  });

  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      labState.filter = btn.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCatalog();
    });
  });

  // Stage material & toggle controls
  document.querySelectorAll('[data-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      labVP.material = btn.dataset.mat;
      document.querySelectorAll('[data-mat]').forEach((b) => b.classList.toggle('wood-active', b === btn));
    });
  });

  function bindToggle(id, prop) {
    const el = document.getElementById(id);
    el.addEventListener('click', () => {
      labVP[prop] = !labVP[prop];
      el.classList.toggle('active', labVP[prop]);
    });
  }

  bindToggle('tog-axes', 'showAxes');
  bindToggle('tog-mirrors', 'showMirrors');
  bindToggle('tog-inv', 'showInversion');
  bindToggle('tog-cryst', 'showCrystAxes');
  bindToggle('tog-miller', 'showMiller');
  bindToggle('tog-formcol', 'showFormColors');

  document.getElementById('btn-reset-cam').addEventListener('click', () => {
    labVP.clearFocus();
    labVP.showTable = false;
    document.getElementById('btn-table-toggle').classList.remove('active');
    labVP.resetCamera(false);
  });

  document.getElementById('btn-autospin').addEventListener('click', (e) => {
    labVP.autoSpin = !labVP.autoSpin;
    e.currentTarget.classList.toggle('active', labVP.autoSpin);
  });

  document.getElementById('btn-table-toggle').addEventListener('click', (e) => {
    labVP.showTable = !labVP.showTable;
    e.currentTarget.classList.toggle('active', labVP.showTable);
    if (labVP.showTable && labVP.selectedFaceId !== null) {
      labVP.layFaceFlatOnTable(labState.model.poly.faces[labVP.selectedFaceId]);
    }
  });

  document.getElementById('btn-gonio-toggle').addEventListener('click', (e) => {
    labVP.goniometerMode = !labVP.goniometerMode;
    labVP.selectedFaceId = null;
    labVP.secondFaceId = null;
    e.currentTarget.classList.toggle('active', labVP.goniometerMode);
    if (labVP.goniometerMode) {
      labFaceToast.innerHTML = '📐 <strong>測角儀已開啟：</strong>請依序點擊兩個晶面，自動量測它們的法線面角！';
      labFaceToast.classList.add('visible');
    } else {
      labFaceToast.classList.remove('visible');
    }
  });

  document.getElementById('btn-clear-focus').addEventListener('click', () => {
    labVP.clearFocus();
  });

  document.getElementById('btn-reset-forms').addEventListener('click', () => {
    labState.customDistances = null;
    rebuildLabModel(false);
  });

  // =========================================================================
  // 2. TAB 2: STEP-BY-STEP GUIDE (DUELS + GUIDED WALKTHROUGH)
  // =========================================================================
  let guideInitialized = false;
  let duelLeftVP = null;
  let duelRightVP = null;
  let walkVP = null;
  let currentDuelKey = 'inv';

  const DUELS = {
    inv: {
      left: {
        pgId: '-32/m',
        presetIdx: 0,
        title: '✓ 有對稱中心 i：方解石菱面體 (-32/m)',
        desc: '把任何一面平放桌面，正上方一定有一片「完全平行、面積相等、但方向倒轉 180°」的面！這就是對稱中心 i 的鐵證。',
        demo: (vp, model) => {
          vp.layFaceFlatOnTable(model.poly.faces[0]);
          setTimeout(() => vp.animateInversion(), 450);
        },
      },
      right: {
        pgId: '-43m',
        presetIdx: 0,
        title: '✗ 無對稱中心 i：正四面體 (-43m)',
        desc: '把底面平放桌面，正上方是一個「尖頂點」，根本沒有平行對面！所以一眼就能判定無對稱中心 i。',
        demo: (vp, model) => {
          vp.layFaceFlatOnTable(model.poly.faces[0]);
        },
      },
    },
    a4: {
      left: {
        pgId: '4/m2/m2/m',
        presetIdx: 0,
        title: '純正 1A₄：鋯石 (4/m2/m2/m)',
        desc: '繞直立 c 軸旋轉 90° 直接完全重合！上方四面錐與下方四面錐上下對齊，還有水平鏡面 m。',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === 'A4');
          if (ax) vp.animateAxis(ax);
        },
      },
      right: {
        pgId: '-42m',
        presetIdx: 0,
        title: '四次倒反 1Ā₄：黃銅礦 (-42m)',
        desc: '點擊示範動畫看仔細！繞 c 軸轉 90° 不會重合（上下兩個大面錯開 90°），必須「轉 90° 再通過中心倒反」才重合！',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === '-A4');
          if (ax) vp.animateAxis(ax);
        },
      },
    },
    a36: {
      left: {
        pgId: '-32/m',
        presetIdx: 0,
        title: '1Ā₃ (= A₃ + i)：方解石 (-32/m)',
        desc: '上方 3 個面與下方 3 個面「交錯 60°」，因此有對稱中心 i、沒有水平鏡面 m！',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === '-A3');
          if (ax) vp.animateAxis(ax);
        },
      },
      right: {
        pgId: '-6m2',
        presetIdx: 0,
        title: '1Ā₆ (= A₃ + m)：藍錐礦 (-6m2)',
        desc: '上方 3 個面與下方 3 個面「上下直接對齊」（有水平鏡面 m，無對稱中心 i）！這就是 Ā₆ 與 Ā₃ 最直觀的肉眼差別。',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === '-A6');
          if (ax) vp.animateAxis(ax);
        },
      },
    },
    iso: {
      left: {
        pgId: '4/m-32/m',
        presetIdx: 0,
        title: '有 3A₄：螢石 / 方鉛礦 (4/m3̄2/m)',
        desc: '從正前方看下去是正方形，轉 90° 就重合（3A₄），共有 9 個鏡面，是等軸最高對稱。',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === 'A4');
          if (ax) vp.animateAxis(ax);
        },
      },
      right: {
        pgId: '2/m-3',
        presetIdx: 0,
        title: '只有 3A₂：黃鐵礦五角十二面體 (2/m3̄)',
        desc: '最常見考場陷阱！從正前方看有一條水平或垂直的「稜線」橫跨中央，轉 90° 會變垂直不重合，轉 180° 才重合 → 是 3A₂ 不是 3A₄！',
        demo: (vp, model) => {
          const ax = model.symmetry.axes.find((a) => a.symbol === 'A2');
          if (ax) vp.animateAxis(ax);
        },
      },
    },
  };

  let duelLeftModel = null;
  let duelRightModel = null;

  function loadDuel(key) {
    currentDuelKey = key;
    const cfg = DUELS[key];
    document.querySelectorAll('#duel-tabs .pill-btn').forEach((b) => b.classList.toggle('active', b.dataset.duel === key));

    duelLeftModel = buildCrystalModel(cfg.left.pgId, cfg.left.presetIdx);
    duelRightModel = buildCrystalModel(cfg.right.pgId, cfg.right.presetIdx);

    duelLeftVP.showTable = key === 'inv';
    duelRightVP.showTable = key === 'inv';
    duelLeftVP.showMirrors = key === 'a36';
    duelRightVP.showMirrors = key === 'a36';
    duelLeftVP.setModel(duelLeftModel, true);
    duelRightVP.setModel(duelRightModel, true);

    document.getElementById('duel-left-title').textContent = cfg.left.title;
    document.getElementById('duel-right-title').textContent = cfg.right.title;
    document.getElementById('duel-left-desc').innerHTML = `<span>${cfg.left.desc}</span>`;
    document.getElementById('duel-right-desc').innerHTML = `<span>${cfg.right.desc}</span>`;
  }

  // Guided Walkthrough state
  const walkState = {
    model: null,
    step: 0, // 0: high-order axes -> 1: confirm system -> 2: inversion i -> 3: final class reveal
    feedback: '',
  };

  function startWalkthrough(pgId) {
    const pg = POINT_GROUP_MAP[pgId] || POINT_GROUP_MAP['2/m-3'];
    walkState.model = buildCrystalModel(pg.id, 0);
    walkState.step = 0;
    walkState.feedback = '';
    walkVP.hideSymmetry = true;
    walkVP.showTable = false;
    walkVP.setModel(walkState.model, false);
    walkVP.resetCamera(true);
    document.getElementById('walk-select').value = pg.id;
    renderWalkStep();
  }

  function renderWalkStep() {
    const box = document.getElementById('walk-q-box');
    const model = walkState.model;
    const pg = model.pointGroup;
    const sys = model.system;
    const sym = model.symmetry;

    const a3Count = sym.axes.filter((a) => a.order === 3).length;
    const hasA6 = sym.axes.some((a) => a.order === 6);
    const hasA4 = sym.axes.some((a) => a.order === 4);

    if (walkState.step === 0) {
      // Step 1: High-order symmetry axis diagnostic
      let correctKey = 'none';
      if (a3Count >= 4) correctKey = 'iso';
      else if (hasA6) correctKey = 'hex6';
      else if (hasA4) correctKey = 'tet4';
      else if (a3Count === 1) correctKey = 'hex3';

      const opts = [
        { k: 'iso', label: 'A. 找到 4 支斜對角 A₃ / Ā₃（等軸晶系）' },
        { k: 'hex6', label: 'B. 只有 1 支主軸 A₆ 或 Ā₆（六方晶系）' },
        { k: 'tet4', label: 'C. 只有 1 支主軸 A₄ 或 Ā₄（正方晶系）' },
        { k: 'hex3', label: 'D. 只有 1 支主軸 A₃ 或 Ā₃（六方－三方亞系）' },
        { k: 'none', label: 'E. 完全沒有 3、4、6 次軸（斜方 / 單斜 / 三斜）' },
      ];

      box.innerHTML = `
        <div class="tag-chip" style="margin-bottom:8px;">帶抓步驟 1 / 3：高次對稱軸掃描</div>
        <h3 style="margin:0 0 6px;">轉動左邊的積木，你看到哪種高次旋轉軸？</h3>
        <p style="margin:0; font-size:0.82rem; color:var(--text-muted);">提示：試著從正上方、側邊、以及對角頂點看下去，判斷轉幾度會完全重疊。</p>
        <div class="walk-options">
          ${opts.map((o) => `<button class="walk-opt-btn" data-wk="${o.k}">${o.label}</button>`).join('')}
        </div>
        ${walkState.feedback ? `<div class="hint-box" style="margin-top:10px;">${walkState.feedback}</div>` : ''}
      `;

      box.querySelectorAll('[data-wk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.wk === correctKey) {
            walkState.step = correctKey === 'none' ? 1 : 2;
            walkState.feedback = `✓ 判斷正確！這塊積木屬於 <strong>${sys.nameZh} (${sys.nameEn})</strong>。${
              correctKey !== 'none' ? '現在已在 3D 上亮出它的旋轉軸供你驗證！' : ''
            }`;
            walkVP.hideSymmetry = false;
            walkVP.showAxes = true;
            walkVP.showMirrors = false;
            renderWalkStep();
          } else {
            walkState.feedback = `再仔細轉一轉！提示：${sys.keyFeature}。`;
            renderWalkStep();
          }
        });
      });
    } else if (walkState.step === 1) {
      // Step 1b: Distinguish Orthorhombic / Monoclinic / Triclinic
      const opts = [
        { k: 'orthorhombic', label: 'A. 有 3 支互垂 A₂，或 1A₂ + 2m → 斜方晶系 (Orthorhombic)' },
        { k: 'monoclinic', label: 'B. 只有 1 支 A₂ 或 1 個鏡面 m（外型帶一個斜角 β）→ 單斜晶系 (Monoclinic)' },
        { k: 'triclinic', label: 'C. 完全沒有 A₂ 也沒有鏡面 m（三軸都不正交）→ 三斜晶系 (Triclinic)' },
      ];
      box.innerHTML = `
        <div class="tag-chip" style="margin-bottom:8px;">帶抓步驟 2 / 3：低對稱晶系判定</div>
        <h3 style="margin:0 0 6px;">確認沒有 3/4/6 次軸後，看看它有幾支 A₂ 與鏡面 m？</h3>
        <div class="walk-options">
          ${opts.map((o) => `<button class="walk-opt-btn" data-ws="${o.k}">${o.label}</button>`).join('')}
        </div>
        ${walkState.feedback ? `<div class="hint-box" style="margin-top:10px;">${walkState.feedback}</div>` : ''}
      `;
      box.querySelectorAll('[data-ws]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.ws === sys.id) {
            walkState.step = 2;
            walkState.feedback = `✓ 太棒了！確認為 <strong>${sys.nameZh}</strong>，現在我們已顯示 A₂ 與對稱軸。`;
            walkVP.hideSymmetry = false;
            walkVP.showAxes = true;
            renderWalkStep();
          } else {
            walkState.feedback = `再檢查一下：${sys.keyFeature}。`;
            renderWalkStep();
          }
        });
      });
    } else if (walkState.step === 2) {
      // Step 2: Check Inversion Center i
      box.innerHTML = `
        <div class="tag-chip" style="margin-bottom:8px;">帶抓步驟 3 / 3：平放桌面抓「對稱中心 i」</div>
        <h3 style="margin:0 0 6px;">點選左邊積木任一面並按「🪵 平放桌面」，這塊積木有對稱中心 <i>i</i> 嗎？</h3>
        <p style="margin:0; font-size:0.82rem; color:var(--text-muted);">只要每個面正對面都有一片平行、面積相等、方向倒轉 180° 的面，就有對稱中心 i！</p>
        <div class="walk-options">
          <button class="walk-opt-btn" data-wi="yes">A. 有對稱中心 <i>i</i>（每個面都有平行全等對面）</button>
          <button class="walk-opt-btn" data-wi="no">B. 沒有對稱中心 <i>i</i>（找不到平行全等對面，或上下異極）</button>
        </div>
        ${walkState.feedback ? `<div class="hint-box" style="margin-top:10px;">${walkState.feedback}</div>` : ''}
      `;
      box.querySelectorAll('[data-wi]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.dataset.wi === 'yes';
          if (picked === sym.hasInversion) {
            walkState.step = 3;
            walkVP.hideSymmetry = false;
            walkVP.showAxes = true;
            walkVP.showMirrors = sym.mirrors.length > 0;
            walkVP.showInversion = sym.hasInversion;
            renderWalkStep();
          } else {
            walkState.feedback = sym.hasInversion
              ? '再看一次喔！試著把任一面平放桌面，你會發現正上方剛好有一片一模一樣平行的面 → 有 i！'
              : '仔細看上下兩端或對面！把面平放桌面時，正上方是尖角、稜線或不同形狀 → 無 i！';
            renderWalkStep();
          }
        });
      });
    } else {
      // Step 3: Final Reveal
      box.innerHTML = `
        <div class="feedback-banner ok" style="margin-top:0;">
          <strong>🎉 成功抓出這塊積木！</strong>
          <div style="font-size:1.25rem; margin:6px 0;" class="hm-sym">
            ${pg.hmHTML} · ${pg.nameZh}（${sys.nameZh}）
          </div>
          <div>對稱要素：<strong class="hm-sym">${pg.tableSymmetryHTML}</strong></div>
        </div>
        <div class="tip-card" style="margin-top:12px;">
          <strong>實戰口訣：</strong>${pg.grabTips}
        </div>
        <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
          <button id="walk-next-rand" class="btn-primary">🎲 再練下一塊積木</button>
          <button id="walk-open-lab" class="btn-secondary">🧊 在 3D 預覽細看這塊</button>
        </div>
      `;
      document.getElementById('walk-next-rand').addEventListener('click', () => {
        const bold = POINT_GROUPS.filter((p) => p.isBold19);
        const pick = bold[Math.floor(Math.random() * bold.length)];
        startWalkthrough(pick.id);
      });
      document.getElementById('walk-open-lab').addEventListener('click', () => {
        selectLabPointGroup(pg.id, 0, true);
        switchTab('lab');
      });
    }
  }

  function ensureGuideInitialized() {
    if (guideInitialized) return;
    guideInitialized = true;

    duelLeftVP = new window.CrystalViewport(document.getElementById('duel-canvas-left'), {
      material: 'wood',
      showAxes: true,
      showMirrors: false,
      showInversion: true,
    });
    duelRightVP = new window.CrystalViewport(document.getElementById('duel-canvas-right'), {
      material: 'wood',
      showAxes: true,
      showMirrors: false,
      showInversion: true,
    });

    document.querySelectorAll('#duel-tabs .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadDuel(btn.dataset.duel));
    });
    document.getElementById('duel-left-anim').addEventListener('click', () => {
      DUELS[currentDuelKey].left.demo(duelLeftVP, duelLeftModel);
    });
    document.getElementById('duel-right-anim').addEventListener('click', () => {
      DUELS[currentDuelKey].right.demo(duelRightVP, duelRightModel);
    });

    loadDuel('inv');

    // Walkthrough viewport
    walkVP = new window.CrystalViewport(document.getElementById('walk-canvas'), {
      material: 'wood',
      hideSymmetry: true,
    });

    const walkSel = document.getElementById('walk-select');
    walkSel.innerHTML = POINT_GROUPS.filter((p) => p.isBold19)
      .map((p) => `<option value="${p.id}">[${SYSTEM_MAP[p.systemId].nameZh}] ${p.hm} ${p.nameZh}</option>`)
      .join('');
    walkSel.addEventListener('change', () => startWalkthrough(walkSel.value));

    document.getElementById('walk-random').addEventListener('click', () => {
      const bold = POINT_GROUPS.filter((p) => p.isBold19);
      startWalkthrough(bold[Math.floor(Math.random() * bold.length)].id);
    });
    document.getElementById('walk-table-btn').addEventListener('click', () => {
      const face =
        walkVP.selectedFaceId !== null
          ? walkState.model.poly.faces[walkVP.selectedFaceId]
          : walkState.model.poly.faces[0];
      walkVP.layFaceFlatOnTable(face);
    });
    document.getElementById('walk-wire-btn').addEventListener('click', () => {
      walkVP.material = walkVP.material === 'wireframe' ? 'wood' : 'wireframe';
    });

    startWalkthrough('2/m-3');
  }

  // =========================================================================
  // 3. TAB 3: EXAM PRACTICE QUIZ SIMULATOR
  // =========================================================================
  let quizInitialized = false;
  let quizVP = null;
  const quizState = {
    mode: 'system', // 'system' | 'bold19' | 'all32'
    model: null,
    pickedSys: null,
    pickedPg: null,
    hintLevel: 0,
    answered: false,
    score: 0,
    total: 0,
    streak: 0,
  };

  function ensureQuizInitialized() {
    if (quizInitialized) return;
    quizInitialized = true;

    const qToast = document.getElementById('quiz-face-toast');
    quizVP = new window.CrystalViewport(document.getElementById('quiz-canvas'), {
      material: 'wood',
      hideSymmetry: true,
      showAxes: true,
      showMirrors: false,
      showInversion: true,
      onFaceSelect: (face, antipode) => {
        if (!face) {
          qToast.classList.remove('visible');
          return;
        }
        qToast.innerHTML = `
          <div>已選取一塊晶面（面積 ${face.area.toFixed(2)}）</div>
          <div style="margin-top:4px; font-size:0.76rem; color:var(--text-muted);">
            可按右上角「🪵 平放所選面」檢查對面是否平行全等！
          </div>
        `;
        qToast.classList.add('visible');
      },
      onAngleMeasured: ({ normalAngle, dihedral }) => {
        qToast.innerHTML = `📐 <strong>測角儀：</strong>法線面角 <strong style="color:var(--wood-light);">${normalAngle.toFixed(1)}°</strong> ｜ 晶面內夾角 <strong>${dihedral.toFixed(1)}°</strong>`;
        qToast.classList.add('visible');
      },
    });

    document.querySelectorAll('#quiz-mode-pills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        quizState.mode = btn.dataset.qmode;
        document.querySelectorAll('#quiz-mode-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        nextQuizQuestion();
      });
    });

    document.getElementById('q-next-btn').addEventListener('click', nextQuizQuestion);

    document.getElementById('q-btn-table').addEventListener('click', () => {
      if (!quizState.model) return;
      const f =
        quizVP.selectedFaceId !== null
          ? quizState.model.poly.faces[quizVP.selectedFaceId]
          : quizState.model.poly.faces[0];
      quizVP.layFaceFlatOnTable(f);
    });

    document.getElementById('q-btn-gonio').addEventListener('click', (e) => {
      quizVP.goniometerMode = !quizVP.goniometerMode;
      quizVP.selectedFaceId = null;
      quizVP.secondFaceId = null;
      e.currentTarget.classList.toggle('active', quizVP.goniometerMode);
    });

    document.getElementById('q-btn-wire').addEventListener('click', (e) => {
      quizVP.material = quizVP.material === 'wireframe' ? 'wood' : 'wireframe';
      e.currentTarget.classList.toggle('active', quizVP.material === 'wireframe');
    });

    document.getElementById('q-hint-btn').addEventListener('click', () => {
      if (!quizState.model || quizState.hintLevel >= 3) return;
      quizState.hintLevel++;
      renderQuizHints();
    });

    document.getElementById('q-submit-btn').addEventListener('click', () => submitQuizAnswer(false));
    document.getElementById('q-giveup-btn').addEventListener('click', () => submitQuizAnswer(true));

    nextQuizQuestion();
  }

  function nextQuizQuestion() {
    const pool =
      quizState.mode === 'all32'
        ? POINT_GROUPS
        : POINT_GROUPS.filter((p) => p.isBold19);
    const pg = pool[Math.floor(Math.random() * pool.length)];
    const presetIdx = Math.floor(Math.random() * pg.presets.length);

    quizState.model = buildCrystalModel(pg.id, presetIdx);
    quizState.pickedSys = null;
    quizState.pickedPg = null;
    quizState.hintLevel = 0;
    quizState.answered = false;

    quizVP.hideSymmetry = true;
    quizVP.showTable = false;
    quizVP.showMirrors = false;
    quizVP.goniometerMode = false;
    quizVP.material = 'wood';
    document.getElementById('q-btn-gonio').classList.remove('active');
    document.getElementById('q-btn-wire').classList.remove('active');
    document.getElementById('quiz-face-toast').classList.remove('visible');

    quizVP.setModel(quizState.model, false);
    quizVP.resetCamera(true);

    document.getElementById('q-feedback-area').innerHTML = '';
    renderQuizHints();
    renderQuizChoices();
  }

  function renderQuizHints() {
    document.getElementById('q-hint-level').textContent = quizState.hintLevel;
    const area = document.getElementById('q-hints-area');
    if (quizState.hintLevel === 0) {
      area.innerHTML = '';
      return;
    }
    const pg = quizState.model.pointGroup;
    const sys = quizState.model.system;
    let html = '';
    if (quizState.hintLevel >= 1) {
      html += `<div class="hint-box"><strong>💡 提示 1（晶系線索）：</strong>${sys.keyFeature}</div>`;
    }
    if (quizState.hintLevel >= 2) {
      html += `<div class="hint-box"><strong>💡 提示 2（對稱要素）：</strong><span class="hm-sym">${pg.tableSymmetryHTML}</span></div>`;
    }
    if (quizState.hintLevel >= 3) {
      quizVP.hideSymmetry = false;
      quizVP.showAxes = true;
      quizVP.showMirrors = quizState.model.symmetry.mirrors.length > 0;
      html += `<div class="hint-box"><strong>💡 提示 3：</strong>已在 3D 積木上直接標出所有對稱軸與鏡面！</div>`;
    }
    area.innerHTML = html;
  }

  function renderQuizChoices() {
    const sysWrap = document.getElementById('q-sys-choices');
    sysWrap.innerHTML = CRYSTAL_SYSTEMS.map(
      (s) => `
      <button class="choice-btn ${quizState.pickedSys === s.id ? 'selected' : ''}" data-qsys="${s.id}">
        <span class="sys-dot" style="background:${s.color};"></span>${s.nameZh}
        <div style="font-size:0.72rem; color:var(--text-dim); margin-top:2px;">${s.nameEn}</div>
      </button>
    `
    ).join('');

    sysWrap.querySelectorAll('[data-qsys]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (quizState.answered) return;
        quizState.pickedSys = btn.dataset.qsys;
        quizState.pickedPg = null;
        renderQuizChoices();
      });
    });

    const pgWrap = document.getElementById('q-pg-wrap');
    const pgChoices = document.getElementById('q-pg-choices');

    if (quizState.mode === 'system' || !quizState.pickedSys) {
      pgWrap.style.display = 'none';
      return;
    }

    pgWrap.style.display = 'block';
    const candidates = POINT_GROUPS.filter(
      (p) => p.systemId === quizState.pickedSys && (quizState.mode === 'all32' || p.isBold19)
    );

    pgChoices.innerHTML = candidates
      .map(
        (p) => `
        <button class="choice-btn ${quizState.pickedPg === p.id ? 'selected' : ''}" data-qpg="${p.id}">
          <span class="hm-sym" style="font-size:0.96rem;">${p.hmHTML}</span>
          <div style="font-size:0.72rem; color:var(--text-dim);">${p.nameZh}</div>
        </button>
      `
      )
      .join('');

    pgChoices.querySelectorAll('[data-qpg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (quizState.answered) return;
        quizState.pickedPg = btn.dataset.qpg;
        renderQuizChoices();
      });
    });
  }

  function submitQuizAnswer(giveUp) {
    if (quizState.answered) return;
    const pg = quizState.model.pointGroup;
    const sys = quizState.model.system;

    if (!giveUp) {
      if (!quizState.pickedSys) {
        document.getElementById('q-feedback-area').innerHTML =
          '<div class="feedback-banner err">請先選擇晶系！</div>';
        return;
      }
      if (quizState.mode !== 'system' && !quizState.pickedPg) {
        document.getElementById('q-feedback-area').innerHTML =
          '<div class="feedback-banner err">請繼續選擇該晶系的點群（晶族）！</div>';
        return;
      }
    }

    quizState.answered = true;
    quizState.total++;

    const isCorrect =
      !giveUp &&
      (quizState.mode === 'system'
        ? quizState.pickedSys === sys.id
        : quizState.pickedPg === pg.id);

    if (isCorrect) {
      quizState.score++;
      quizState.streak++;
    } else {
      quizState.streak = 0;
    }

    document.getElementById('q-score').textContent = quizState.score;
    document.getElementById('q-total').textContent = quizState.total;
    document.getElementById('q-streak').textContent = quizState.streak;

    // Reveal symmetry on 3D canvas!
    quizVP.hideSymmetry = false;
    quizVP.showAxes = true;
    quizVP.showMirrors = quizState.model.symmetry.mirrors.length > 0;
    quizVP.showInversion = quizState.model.symmetry.hasInversion;

    // Highlight choices
    document.querySelectorAll('#q-sys-choices [data-qsys]').forEach((b) => {
      if (b.dataset.qsys === sys.id) b.classList.add('correct');
      else if (b.dataset.qsys === quizState.pickedSys) b.classList.add('wrong');
    });
    document.querySelectorAll('#q-pg-choices [data-qpg]').forEach((b) => {
      if (b.dataset.qpg === pg.id) b.classList.add('correct');
      else if (b.dataset.qpg === quizState.pickedPg) b.classList.add('wrong');
    });

    const fb = document.getElementById('q-feedback-area');
    fb.innerHTML = `
      <div class="feedback-banner ${isCorrect ? 'ok' : 'err'}">
        <strong>${isCorrect ? '🎉 答對了！抓積木精準命中！' : '📌 公布標準答案'}</strong>
        <div style="margin-top:6px; font-size:0.96rem;">
          晶系：<strong>${sys.nameZh} (${sys.nameEn})</strong><br/>
          點群：<strong class="hm-sym">${pg.hmHTML}</strong> ${pg.nameZh}（${quizState.model.preset.nameZh}）
        </div>
        <div style="margin-top:6px;">
          對稱要素：<span class="hm-sym">${pg.tableSymmetryHTML}</span>
        </div>
        <div style="margin-top:6px; font-size:0.8rem; opacity:0.92;">
          <strong>口訣解析：</strong>${pg.grabTips}
        </div>
      </div>
      <div style="margin-top:10px; display:flex; gap:8px;">
        <button id="q-open-in-lab" class="btn-secondary" style="flex:1;">🧊 去 3D 預覽細看</button>
        <button id="q-next-inline" class="btn-primary" style="flex:1;">下一題 →</button>
      </div>
    `;
    document.getElementById('q-next-inline').addEventListener('click', nextQuizQuestion);
    document.getElementById('q-open-in-lab').addEventListener('click', () => {
      selectLabPointGroup(pg.id, quizState.model.presetIndex, true);
      switchTab('lab');
    });
  }

  // =========================================================================
  // 4. TAB 4: TABLE 6.3 & WOODEN BLOCK CODE LOOKUP ("俗投 Tips")
  // =========================================================================
  let tableFilter = 'all';

  function renderCodeSummaryCards() {
    const grid = document.getElementById('code-sys-grid');
    grid.innerHTML = CRYSTAL_SYSTEMS.map(
      (s) => `
      <div class="code-sys-card">
        <div style="font-size:0.8rem; color:var(--text-muted);">
          <span class="sys-dot" style="background:${s.color};"></span>${s.nameEn} ${s.nameZh}
        </div>
        <div class="code-sys-range">${s.codeRange}</div>
      </div>
    `
    ).join('');
  }

  function runCodeLookup() {
    const inp = document.getElementById('code-lookup-input');
    const resBox = document.getElementById('code-lookup-result');
    const res = lookupBlockNumber(inp.value);
    if (!res) {
      resBox.style.display = 'flex';
      resBox.innerHTML = '請輸入 1 ～ 192 之間的有效積木編號。';
      return;
    }
    resBox.style.display = 'flex';
    if (!res.system) {
      resBox.innerHTML = `編號 <strong>#${res.number}</strong> 未落在常見 6 大晶系區間（可能是雙晶或特殊教學積木）。`;
      return;
    }
    const targetPg = res.exactPointGroup
      ? res.exactPointGroup
      : POINT_GROUPS.find((p) => p.systemId === res.system.id && p.isBold19) || POINT_GROUPS.find((p) => p.systemId === res.system.id);

    resBox.innerHTML = `
      <span>
        🏷️ 積木 <strong>#${res.number}</strong> →
        <strong style="color:var(--wood-light);">${res.system.nameZh} (${res.system.nameEn})</strong>
        ${
          res.exactPointGroup
            ? `｜ 課本筆記直接標註點群：<strong class="hm-sym">${res.exactPointGroup.hmHTML}</strong> (${res.exactPointGroup.nameZh})`
            : `｜ 屬區間 ${res.system.codeRange}，建議進一步檢查對稱軸與 i`
        }
      </span>
      <button id="lookup-preview-btn" class="btn-secondary" style="padding:4px 10px; font-size:0.78rem;">🧊 3D 預覽</button>
    `;
    document.getElementById('lookup-preview-btn').addEventListener('click', () => {
      selectLabPointGroup(targetPg.id, 0, true);
      switchTab('lab');
    });
  }

  document.getElementById('code-lookup-btn').addEventListener('click', runCodeLookup);
  document.getElementById('code-lookup-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runCodeLookup();
  });

  function renderTable63() {
    const tbody = document.getElementById('t63-tbody');
    // Match exact Table 6.3 order: Triclinic -> Monoclinic -> Orthorhombic -> Tetragonal -> Hexagonal -> Isometric
    const rows = POINT_GROUPS.filter((pg) => tableFilter === 'all' || pg.isBold19);

    tbody.innerHTML = rows
      .map((pg) => {
        const sys = SYSTEM_MAP[pg.systemId];
        const noteTags =
          pg.noteNumbers.length > 0
            ? pg.noteNumbers.map((n) => `<span class="note-code-tag">#${n}</span>`).join('')
            : '<span style="color:var(--text-dim);">—</span>';
        return `
          <tr class="${pg.isBold19 ? 'row-bold19' : ''}">
            <td>
              <span class="sys-dot" style="background:${sys.color};"></span>
              <strong>${sys.nameZh}</strong>
              <div style="font-size:0.74rem; color:var(--text-dim);">${sys.nameEn} (${sys.codeRange})</div>
            </td>
            <td class="col-class hm-sym" style="font-size:1.05rem;">
              ${pg.hmHTML}
              ${pg.isBold19 ? '<span class="badge-19" style="margin-left:6px;">★19</span>' : ''}
            </td>
            <td>
              <div>${pg.nameZh}</div>
              <div style="font-size:0.74rem; color:var(--text-dim);">${pg.nameEn}</div>
            </td>
            <td class="hm-sym">${pg.tableSymmetryHTML}</td>
            <td>${noteTags}</td>
            <td style="font-size:0.8rem; color:var(--text-muted); max-width:230px;">${pg.minerals}</td>
            <td>
              <button class="btn-secondary table-preview-btn" data-tpg="${pg.id}" style="padding:5px 10px; font-size:0.78rem; white-space:nowrap;">
                🧊 3D 預覽
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.table-preview-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectLabPointGroup(btn.dataset.tpg, 0, true);
        switchTab('lab');
      });
    });
  }

  document.querySelectorAll('#table-filter-pills .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      tableFilter = btn.dataset.tfilter;
      document.querySelectorAll('#table-filter-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderTable63();
    });
  });

  // =========================================================================
  // 5. Initial Boot
  // =========================================================================
  renderCatalog();
  selectLabPointGroup('4/m-32/m', 0, true);
  renderCodeSummaryCards();
  renderTable63();

  // Optional mathematical self-audit (?selftest=1) to verify all 32 point groups & presets
  if (new URLSearchParams(window.location.search).get('selftest') === '1') {
    const issues = [];
    let totalPresets = 0;
    for (const pg of POINT_GROUPS) {
      if (pg.group.length !== pg.expectedOrder) {
        issues.push(`[ORDER] ${pg.id}: got ${pg.group.length}, expected ${pg.expectedOrder}`);
      }
      pg.presets.forEach((pr, idx) => {
        totalPresets++;
        const m = buildCrystalModel(pg.id, idx);
        const faces = m.poly.faces;
        if (faces.length < 4) {
          issues.push(`[FACES] ${pg.id}#${idx} (${pr.nameZh}): only ${faces.length} faces`);
        }
        const leaked = faces.filter((f) => f.formIndex === -1).length;
        if (leaked > 0) {
          issues.push(`[UNBOUNDED] ${pg.id}#${idx} (${pr.nameZh}): ${leaked} bounding-box leak faces`);
        }
        const hasNaN = m.poly.vertices.some((v) => v.some((x) => !Number.isFinite(x)));
        if (hasNaN) {
          issues.push(`[NAN] ${pg.id}#${idx} (${pr.nameZh}): NaN vertex`);
        }
      });
    }
    const pre = document.createElement('pre');
    pre.id = 'selftest-report';
    pre.style.cssText =
      'position:fixed;bottom:10px;right:10px;z-index:9999;background:#090d14;color:#86efac;border:1px solid #22c55e;padding:12px;border-radius:10px;max-width:520px;max-height:300px;overflow:auto;font-size:12px;';
    pre.textContent =
      `SELF-TEST: ${POINT_GROUPS.length} point groups, ${totalPresets} presets\n` +
      `ISSUES: ${issues.length}\n` +
      (issues.length ? issues.join('\n') : 'ALL PASSED!');
    document.body.appendChild(pre);
  }
})();
