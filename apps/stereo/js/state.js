// Application State, Object Model, Undo/Redo History & Teaching Presets
(function (global) {
  'use strict';

  const M = global.StereoMath;

  const PALETTE = [
    '#3b5bdb', // cobalt blue
    '#c92a2a', // crimson red
    '#2b8a3e', // forest green
    '#7048e8', // violet
    '#d9480f', // burnt orange
    '#0b7285', // teal
    '#a61e4d', // magenta
    '#5c940d', // olive
    '#1864ab', // deep blue
    '#e67700'  // amber
  ];

  let nextId = 1;
  let colorCursor = 0;

  function genId(prefix) {
    return (prefix || 'obj') + '_' + (nextId++);
  }

  function nextColor() {
    const c = PALETTE[colorCursor % PALETTE.length];
    colorCursor++;
    return c;
  }

  function nextPointAutoName(objects) {
    const existing = new Set(objects.filter(function (o) { return o.type === 'point'; }).map(function (o) { return o.name; }));
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < letters.length; i++) {
      if (!existing.has(letters[i])) return letters[i];
    }
    let idx = 1;
    while (existing.has('P' + idx)) idx++;
    return 'P' + idx;
  }

  // Deep clone helper for undo/redo snapshots
  function cloneObjects(objs) {
    return JSON.parse(JSON.stringify(objs));
  }

  const state = {
    objects: [],
    selectedId: null,
    activeTool: 'point', // point | greatCircle | smallCircle | angle | zoneAxis | face | antipole | select
    viewMode: 'both',    // both | 2d | 3d
    paperAngle: 0,       // degrees clockwise
    showLowerHemisphere: true,
    showRays3D: true,
    showWulffLabels: true,
    showMillerLabels: true,
    snapIntersections: true,
    pointInputMode: 'step', // 'step' (phi -> rho) | 'direct'
    // Transient tool workflow state
    toolState: {
      step: 'phi',       // 'phi' | 'rho'
      pendingPhi: null,  // degrees
      pendingRho: 90,
      pendingUpper: true,
      pickedIds: [],     // for 2-point tools (greatCircle, angle, zoneAxis)
      smallCircleCenterId: null,
      smallCircleAngle: 30,
      zoneDrawGreatCircle: true
    },
    // Cached computed intersections of circles on the stereonet
    intersections: [],
    // Undo/Redo stacks
    history: [],
    future: []
  };

  const listeners = [];

  function subscribe(fn) {
    listeners.push(fn);
  }

  function emit(reason) {
    recomputeDerived();
    for (let i = 0; i < listeners.length; i++) {
      listeners[i](reason || 'change');
    }
  }

  function pushHistory() {
    state.history.push(cloneObjects(state.objects));
    if (state.history.length > 80) state.history.shift();
    state.future.length = 0;
  }

  function canUndo() {
    return state.history.length > 0;
  }

  function canRedo() {
    return state.future.length > 0;
  }

  function undo() {
    if (!canUndo()) return;
    state.future.push(cloneObjects(state.objects));
    state.objects = state.history.pop();
    if (state.selectedId && !getObjectById(state.selectedId)) {
      state.selectedId = null;
    }
    emit('history');
  }

  function redo() {
    if (!canRedo()) return;
    state.history.push(cloneObjects(state.objects));
    state.objects = state.future.pop();
    if (state.selectedId && !getObjectById(state.selectedId)) {
      state.selectedId = null;
    }
    emit('history');
  }

  function getObjectById(id) {
    for (let i = 0; i < state.objects.length; i++) {
      if (state.objects[i].id === id) return state.objects[i];
    }
    return null;
  }

  // Resolve unit vector of a point object (or derived pole)
  function getPointVec(obj) {
    if (!obj) return null;
    if (obj.type === 'point') {
      return M.phiRhoToVec(obj.phi, obj.rho);
    }
    return null;
  }

  // Resolve Miller index info for a point: uses explicit obj.miller, else auto-detects small-integer (hkl)
  function getPointMillerInfo(obj) {
    if (!obj || obj.type !== 'point') return null;
    const bracket = obj.isZone ? 'zone' : 'face';
    if (Array.isArray(obj.miller) && obj.miller.length === 3) {
      return {
        miller: obj.miller,
        formatted: M.formatMillerTriple(obj.miller, bracket),
        isAuto: false,
        isZone: !!obj.isZone
      };
    }
    if (obj.miller === false) {
      // User explicitly cleared Miller display for this point
      return null;
    }
    const v = getPointVec(obj);
    const approx = v ? M.vecToApproxMiller(v) : null;
    if (approx) {
      return {
        miller: approx,
        formatted: M.formatMillerTriple(approx, bracket),
        isAuto: true,
        isZone: !!obj.isZone
      };
    }
    return null;
  }

  // Clean display label for 2D/3D canvas (avoids duplicating e.g. "111 (111)" -> "(111)")
  function getPointCanvasLabel(obj) {
    if (!obj) return '';
    if (!state.showMillerLabels || obj.type !== 'point') return obj.name;
    const info = getPointMillerInfo(obj);
    if (!info) return obj.name;
    const nameTrim = String(obj.name || '').trim();
    if (!nameTrim) return info.formatted;
    // If name already matches the formatted Miller string or parses to the exact same triple, show clean (hkl)
    if (nameTrim === info.formatted) return info.formatted;
    const parsedName = M.parseMillerString(nameTrim);
    if (parsedName &&
        parsedName[0] === info.miller[0] &&
        parsedName[1] === info.miller[1] &&
        parsedName[2] === info.miller[2]) {
      return info.formatted;
    }
    return nameTrim + ' ' + info.formatted;
  }

  // Resolve normal vector for a great circle (supports dynamic linked 2-point circles or fixed pole)
  function getGreatCircleNormal(obj) {
    if (!obj || obj.type !== 'greatCircle') return null;
    if (obj.pointIds && obj.pointIds.length === 2) {
      const p1 = getObjectById(obj.pointIds[0]);
      const p2 = getObjectById(obj.pointIds[1]);
      if (p1 && p2) {
        const v1 = getPointVec(p1);
        const v2 = getPointVec(p2);
        const c = M.cross(v1, v2);
        if (M.norm(c) > 1e-7) {
          let n = M.normalize(c);
          if (n.w < 0) n = M.negate(n);
          return n;
        }
      }
    }
    return M.phiRhoToVec(obj.polePhi || 0, obj.poleRho || 0);
  }

  // Resolve center vector for a small circle (linked to a point or fixed phi/rho)
  function getSmallCircleCenter(obj) {
    if (!obj || obj.type !== 'smallCircle') return null;
    if (obj.centerPointId) {
      const p = getObjectById(obj.centerPointId);
      if (p) return getPointVec(p);
    }
    return M.phiRhoToVec(obj.centerPhi || 0, obj.centerRho || 0);
  }

  // Recompute linked objects (like antipoles or zone axes) and curve intersections
  function recomputeDerived() {
    // Update linked antipoles if their source moved
    state.objects.forEach(function (obj) {
      if (obj.type === 'point' && obj.antipoleOfId) {
        const src = getObjectById(obj.antipoleOfId);
        if (src) {
          const v = M.negate(getPointVec(src));
          const pr = M.vecToPhiRho(v);
          obj.phi = pr.phi;
          obj.rho = pr.rho;
        }
      }
      if (obj.type === 'point' && obj.zoneOfIds && obj.zoneOfIds.length === 2) {
        const p1 = getObjectById(obj.zoneOfIds[0]);
        const p2 = getObjectById(obj.zoneOfIds[1]);
        if (p1 && p2) {
          const c = M.cross(getPointVec(p1), getPointVec(p2));
          if (M.norm(c) > 1e-7) {
            let n = M.normalize(c);
            if (n.w < 0) n = M.negate(n);
            const pr = M.vecToPhiRho(n);
            obj.phi = pr.phi;
            obj.rho = pr.rho;
          }
        }
      }
      if (obj.type === 'greatCircle' && obj.pointIds && obj.pointIds.length === 2) {
        const n = getGreatCircleNormal(obj);
        if (n) {
          const pr = M.vecToPhiRho(n);
          obj.polePhi = pr.phi;
          obj.poleRho = pr.rho;
        }
      }
    });

    // Compute all pairwise intersections between visible great circles & small circles
    const circles = [];
    state.objects.forEach(function (obj) {
      if (obj.visible === false) return;
      if (obj.type === 'greatCircle') {
        const n = getGreatCircleNormal(obj);
        if (n) circles.push({ id: obj.id, name: obj.name, c: n, d: 0 });
      } else if (obj.type === 'smallCircle') {
        const c = getSmallCircleCenter(obj);
        if (c) circles.push({ id: obj.id, name: obj.name, c: c, d: Math.cos(obj.angle * M.DEG2RAD) });
      }
    });

    const pts = [];
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const hits = M.intersectSphericalCircles(circles[i].c, circles[i].d, circles[j].c, circles[j].d);
        for (let k = 0; k < hits.length; k++) {
          const v = hits[k];
          // Avoid duplicates within 0.01 rad
          let dup = false;
          for (let m = 0; m < pts.length; m++) {
            if (M.angleBetween(v, pts[m].vec) < 0.5) {
              dup = true;
              break;
            }
          }
          if (!dup) {
            const pr = M.vecToPhiRho(v);
            pts.push({
              vec: v,
              phi: pr.phi,
              rho: pr.rho,
              fromA: circles[i].name,
              fromB: circles[j].name
            });
          }
        }
      }
    }
    state.intersections = pts;
  }

  // CRUD operations
  function addPoint(opts, skipHistory) {
    if (!skipHistory) pushHistory();
    const obj = {
      id: genId('pt'),
      type: 'point',
      name: (opts.name && opts.name.trim()) ? opts.name.trim() : nextPointAutoName(state.objects),
      phi: M.wrapPhi(Number(opts.phi) || 0),
      rho: M.clamp(Number(opts.rho) || 0, 0, 180),
      color: opts.color || nextColor(),
      visible: opts.visible !== false,
      showFace: !!opts.showFace,
      antipoleOfId: opts.antipoleOfId || null,
      zoneOfIds: opts.zoneOfIds || null,
      isZone: !!opts.isZone,
      miller: opts.miller !== undefined ? opts.miller : null
    };
    state.objects.push(obj);
    state.selectedId = obj.id;
    emit('add');
    return obj;
  }

  function addGreatCircle(opts, skipHistory) {
    if (!skipHistory) pushHistory();
    const obj = {
      id: genId('gc'),
      type: 'greatCircle',
      name: opts.name || 'Great Circle',
      polePhi: M.wrapPhi(Number(opts.polePhi) || 0),
      poleRho: M.clamp(Number(opts.poleRho) || 0, 0, 180),
      pointIds: opts.pointIds || null,
      color: opts.color || nextColor(),
      visible: opts.visible !== false
    };
    state.objects.push(obj);
    state.selectedId = obj.id;
    emit('add');
    return obj;
  }

  function addSmallCircle(opts, skipHistory) {
    if (!skipHistory) pushHistory();
    const obj = {
      id: genId('sc'),
      type: 'smallCircle',
      name: opts.name || 'Small Circle',
      centerPointId: opts.centerPointId || null,
      centerPhi: M.wrapPhi(Number(opts.centerPhi) || 0),
      centerRho: M.clamp(Number(opts.centerRho) || 0, 0, 180),
      angle: M.clamp(Number(opts.angle) || 30, 0.5, 179.5),
      color: opts.color || nextColor(),
      visible: opts.visible !== false
    };
    state.objects.push(obj);
    state.selectedId = obj.id;
    emit('add');
    return obj;
  }

  function addAngleMeasurement(p1Id, p2Id, skipHistory) {
    const p1 = getObjectById(p1Id);
    const p2 = getObjectById(p2Id);
    if (!p1 || !p2) return null;
    if (!skipHistory) pushHistory();
    const ang = M.angleBetween(getPointVec(p1), getPointVec(p2));
    const obj = {
      id: genId('ang'),
      type: 'angle',
      name: p1.name + ' ∠ ' + p2.name,
      pointIds: [p1Id, p2Id],
      angle: ang,
      color: '#e67700',
      visible: true
    };
    state.objects.push(obj);
    state.selectedId = obj.id;
    emit('add');
    return obj;
  }

  function updateObject(id, patch, skipHistory) {
    const obj = getObjectById(id);
    if (!obj) return;
    if (!skipHistory) pushHistory();
    Object.keys(patch).forEach(function (k) {
      obj[k] = patch[k];
    });
    if (obj.type === 'point') {
      obj.phi = M.wrapPhi(Number(obj.phi) || 0);
      obj.rho = M.clamp(Number(obj.rho) || 0, 0, 180);
    }
    emit('update');
  }

  function deleteObject(id) {
    const idx = state.objects.findIndex(function (o) { return o.id === id; });
    if (idx === -1) return;
    pushHistory();
    const removed = state.objects[idx];
    state.objects.splice(idx, 1);
    // Detach links pointing to deleted point so remaining circles stay valid at their last coordinates
    if (removed.type === 'point') {
      state.objects.forEach(function (o) {
        if (o.type === 'smallCircle' && o.centerPointId === id) {
          o.centerPhi = removed.phi;
          o.centerRho = removed.rho;
          o.centerPointId = null;
        }
        if (o.type === 'greatCircle' && o.pointIds && o.pointIds.indexOf(id) !== -1) {
          o.pointIds = null;
        }
        if (o.type === 'point' && o.antipoleOfId === id) {
          o.antipoleOfId = null;
        }
        if (o.type === 'point' && o.zoneOfIds && o.zoneOfIds.indexOf(id) !== -1) {
          o.zoneOfIds = null;
        }
      });
      // Remove angle measurements referencing deleted point
      state.objects = state.objects.filter(function (o) {
        return !(o.type === 'angle' && o.pointIds && o.pointIds.indexOf(id) !== -1);
      });
    }
    if (state.selectedId === id) state.selectedId = null;
    if (state.toolState.smallCircleCenterId === id) state.toolState.smallCircleCenterId = null;
    state.toolState.pickedIds = state.toolState.pickedIds.filter(function (x) { return x !== id; });
    emit('delete');
  }

  function clearAll() {
    if (state.objects.length === 0) return;
    pushHistory();
    state.objects = [];
    state.selectedId = null;
    resetToolState();
    emit('clear');
  }

  function resetToolState() {
    state.toolState.step = 'phi';
    state.toolState.pendingPhi = null;
    state.toolState.pendingRho = 90;
    state.toolState.pickedIds = [];
  }

  function setTool(tool) {
    state.activeTool = tool;
    resetToolState();
    // Pre-select a sensible default center point for Small Circle tool
    if (tool === 'smallCircle') {
      const sel = getObjectById(state.selectedId);
      if (sel && sel.type === 'point') {
        state.toolState.smallCircleCenterId = sel.id;
      } else {
        const firstPt = state.objects.find(function (o) { return o.type === 'point'; });
        state.toolState.smallCircleCenterId = firstPt ? firstPt.id : null;
      }
    }
    emit('tool');
  }

  function setPaperAngle(deg) {
    state.paperAngle = M.wrapAngle180(deg);
    emit('paperAngle');
  }

  // Presets
  function loadPreset(presetKey, skipHistory) {
    if (!skipHistory) pushHistory();
    state.objects = [];
    state.selectedId = null;
    state.paperAngle = 0;
    colorCursor = 0;
    resetToolState();

    const t = global.StereoI18N.t;

    if (presetKey === 'default') {
      addPoint({ name: '010', phi: 0, rho: 90, color: '#3b5bdb', miller: [0, 1, 0] }, true);
      addPoint({ name: '100', phi: 90, rho: 90, color: '#c92a2a', miller: [1, 0, 0] }, true);
      addPoint({ name: '001', phi: 0, rho: 0, color: '#2b8a3e', miller: [0, 0, 1] }, true);
    } else if (presetKey === 'classroom') {
      // Matches the professor's classroom demo in the photo!
      addPoint({ name: '010', phi: 0, rho: 90, color: '#3b5bdb', miller: [0, 1, 0] }, true);
      addPoint({ name: '100', phi: 90, rho: 90, color: '#c92a2a', miller: [1, 0, 0] }, true);
      const p001 = addPoint({ name: '001', phi: 0, rho: 0, color: '#2b8a3e', miller: [0, 0, 1] }, true);
      addPoint({ name: 'A', phi: 45, rho: 90, color: '#7048e8', miller: [1, 1, 0] }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '001', angle: 28 }),
        centerPointId: p001.id,
        centerPhi: 0,
        centerRho: 0,
        angle: 28,
        color: '#862e3c'
      }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '001', angle: 37 }),
        centerPointId: p001.id,
        centerPhi: 0,
        centerRho: 0,
        angle: 37,
        color: '#8c4a55'
      }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '001', angle: 66 }),
        centerPointId: p001.id,
        centerPhi: 0,
        centerRho: 0,
        angle: 66,
        color: '#3b73a5'
      }, true);
    } else if (presetKey === 'cubic') {
      const p010 = addPoint({ name: '010', phi: 0, rho: 90, color: '#3b5bdb', showFace: true, miller: [0, 1, 0] }, true);
      const p100 = addPoint({ name: '100', phi: 90, rho: 90, color: '#c92a2a', showFace: true, miller: [1, 0, 0] }, true);
      const p001 = addPoint({ name: '001', phi: 0, rho: 0, color: '#2b8a3e', showFace: true, miller: [0, 0, 1] }, true);
      const p110 = addPoint({ name: '110', phi: 45, rho: 90, color: '#7048e8', miller: [1, 1, 0] }, true);
      const p101 = addPoint({ name: '101', phi: 90, rho: 45, color: '#d9480f', miller: [1, 0, 1] }, true);
      const p011 = addPoint({ name: '011', phi: 0, rho: 45, color: '#0b7285', miller: [0, 1, 1] }, true);
      const v111 = M.millerToVec(1, 1, 1);
      const pr111 = M.vecToPhiRho(v111);
      addPoint({ name: '111', phi: pr111.phi, rho: pr111.rho, color: '#a61e4d', showFace: true, miller: [1, 1, 1] }, true);
      addGreatCircle({
        name: t('greatCircleThrough', { a: '001', b: '110' }),
        pointIds: [p001.id, p110.id],
        color: '#7048e8'
      }, true);
      addGreatCircle({
        name: t('greatCircleThrough', { a: '100', b: '011' }),
        pointIds: [p100.id, p011.id],
        color: '#0b7285'
      }, true);
      addGreatCircle({
        name: t('greatCircleThrough', { a: '010', b: '101' }),
        pointIds: [p010.id, p101.id],
        color: '#d9480f'
      }, true);
    } else if (presetKey === 'intersection') {
      const p010 = addPoint({ name: '010', phi: 0, rho: 90, color: '#3b5bdb', miller: [0, 1, 0] }, true);
      const p100 = addPoint({ name: '100', phi: 90, rho: 90, color: '#c92a2a', miller: [1, 0, 0] }, true);
      const p001 = addPoint({ name: '001', phi: 0, rho: 0, color: '#2b8a3e', miller: [0, 0, 1] }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '001', angle: 54.7 }),
        centerPointId: p001.id,
        centerPhi: 0,
        centerRho: 0,
        angle: 54.74,
        color: '#2b8a3e'
      }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '100', angle: 54.7 }),
        centerPointId: p100.id,
        centerPhi: 90,
        centerRho: 90,
        angle: 54.74,
        color: '#c92a2a'
      }, true);
      addSmallCircle({
        name: t('fixedAngleName', { name: '010', angle: 54.7 }),
        centerPointId: p010.id,
        centerPhi: 0,
        centerRho: 90,
        angle: 54.74,
        color: '#3b5bdb'
      }, true);
    }

    state.selectedId = null;
    emit('preset');
  }

  function exportJSON() {
    return JSON.stringify({
      version: 1,
      paperAngle: state.paperAngle,
      objects: state.objects
    }, null, 2);
  }

  function importJSON(text) {
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.objects)) {
      throw new Error('Invalid format');
    }
    pushHistory();
    state.objects = parsed.objects;
    state.paperAngle = Number(parsed.paperAngle) || 0;
    state.selectedId = null;
    // Advance nextId past any loaded ids
    let maxNum = nextId;
    state.objects.forEach(function (o) {
      const m = String(o.id || '').match(/_(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10) + 1);
    });
    nextId = maxNum;
    emit('import');
  }

  global.StereoState = {
    PALETTE: PALETTE,
    state: state,
    subscribe: subscribe,
    emit: emit,
    pushHistory: pushHistory,
    canUndo: canUndo,
    canRedo: canRedo,
    undo: undo,
    redo: redo,
    getObjectById: getObjectById,
    getPointVec: getPointVec,
    getPointMillerInfo: getPointMillerInfo,
    getPointCanvasLabel: getPointCanvasLabel,
    getGreatCircleNormal: getGreatCircleNormal,
    getSmallCircleCenter: getSmallCircleCenter,
    addPoint: addPoint,
    addGreatCircle: addGreatCircle,
    addSmallCircle: addSmallCircle,
    addAngleMeasurement: addAngleMeasurement,
    updateObject: updateObject,
    deleteObject: deleteObject,
    clearAll: clearAll,
    resetToolState: resetToolState,
    setTool: setTool,
    setPaperAngle: setPaperAngle,
    loadPreset: loadPreset,
    exportJSON: exportJSON,
    importJSON: importJSON,
    nextPointAutoName: function () { return nextPointAutoName(state.objects); }
  };
})(window);
