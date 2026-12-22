// Main Application Controller: Tools, Inspector, Sidebar, Presets & Keyboard Shortcuts
(function (global) {
  'use strict';

  const I = global.StereoI18N;
  const M = global.StereoMath;
  const S = global.StereoState;

  let wulff2d = null;
  let sphere3d = null;
  let lastAngleObjId = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyStaticI18N() {
    document.title = I.t('pageTitle');
    $('app-title').textContent = I.t('appTitle');
    $('btn-undo').title = I.t('undo');
    $('btn-redo').title = I.t('redo');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = I.t(el.getAttribute('data-i18n'));
    });
  }

  // Handle clicking an object on the 2D canvas for interactive tools
  function handleObjectPick(obj) {
    const tool = S.state.activeTool;
    const ts = S.state.toolState;

    if (!obj) return;

    if (tool === 'greatCircle') {
      if (obj.type !== 'point') return;
      if (ts.pickedIds.length === 0) {
        ts.pickedIds = [obj.id];
        S.emit('toolPick');
      } else if (ts.pickedIds[0] !== obj.id) {
        const p1 = S.getObjectById(ts.pickedIds[0]);
        const p2 = obj;
        ts.pickedIds = [];
        if (p1 && p2) {
          const n = M.cross(S.getPointVec(p1), S.getPointVec(p2));
          if (M.norm(n) < 1e-6) {
            S.emit('toolPick');
            return;
          }
          let nn = M.normalize(n);
          if (nn.w < 0) nn = M.negate(nn);
          const pr = M.vecToPhiRho(nn);
          S.addGreatCircle({
            name: I.t('greatCircleThrough', { a: p1.name, b: p2.name }),
            pointIds: [p1.id, p2.id],
            polePhi: pr.phi,
            poleRho: pr.rho
          });
        }
      }
      return;
    }

    if (tool === 'smallCircle') {
      if (obj.type !== 'point') return;
      ts.smallCircleCenterId = obj.id;
      S.state.selectedId = obj.id;
      S.emit('toolPick');
      return;
    }

    if (tool === 'angle') {
      if (obj.type !== 'point') return;
      if (ts.pickedIds.length === 0) {
        ts.pickedIds = [obj.id];
        S.emit('toolPick');
      } else if (ts.pickedIds[0] !== obj.id) {
        const id1 = ts.pickedIds[0];
        ts.pickedIds = [];
        const angObj = S.addAngleMeasurement(id1, obj.id);
        if (angObj) lastAngleObjId = angObj.id;
      }
      return;
    }

    if (tool === 'zoneAxis') {
      if (obj.type === 'greatCircle') {
        const n = S.getGreatCircleNormal(obj);
        if (!n) return;
        const pr = M.vecToPhiRho(n);
        const miller = M.vecToApproxMiller(n);
        const label = miller ? M.formatMillerTriple(miller, 'zone') : (obj.name + ' 軸');
        S.addPoint({
          name: label,
          phi: pr.phi,
          rho: pr.rho,
          color: obj.color,
          isZone: true,
          miller: miller || null
        });
        return;
      }
      if (obj.type === 'point') {
        if (ts.pickedIds.length === 0) {
          ts.pickedIds = [obj.id];
          S.emit('toolPick');
        } else if (ts.pickedIds[0] !== obj.id) {
          const p1 = S.getObjectById(ts.pickedIds[0]);
          const p2 = obj;
          ts.pickedIds = [];
          if (p1 && p2) {
            const c = M.cross(S.getPointVec(p1), S.getPointVec(p2));
            if (M.norm(c) < 1e-6) {
              S.emit('toolPick');
              return;
            }
            let n = M.normalize(c);
            if (n.w < 0) n = M.negate(n);
            const pr = M.vecToPhiRho(n);
            const miller = M.vecToApproxMiller(n);
            const zName = miller ? M.formatMillerTriple(miller, 'zone') : I.t('zoneAxisOf', { a: p1.name, b: p2.name });
            S.pushHistory();
            if (ts.zoneDrawGreatCircle) {
              S.addGreatCircle({
                name: I.t('greatCircleThrough', { a: p1.name, b: p2.name }),
                pointIds: [p1.id, p2.id],
                polePhi: pr.phi,
                poleRho: pr.rho
              }, true);
            }
            S.addPoint({
              name: zName,
              phi: pr.phi,
              rho: pr.rho,
              zoneOfIds: [p1.id, p2.id],
              isZone: true,
              miller: miller || null
            }, true);
          }
        }
      }
      return;
    }

    if (tool === 'face') {
      if (obj.type !== 'point') return;
      S.updateObject(obj.id, { showFace: !obj.showFace });
      S.state.selectedId = obj.id;
      return;
    }

    if (tool === 'antipole') {
      if (obj.type !== 'point') return;
      const v = M.negate(S.getPointVec(obj));
      const pr = M.vecToPhiRho(v);
      const name = obj.name.startsWith('-') ? obj.name.slice(1) : ('-' + obj.name);
      const srcInfo = S.getPointMillerInfo(obj);
      const negMiller = (srcInfo && srcInfo.miller)
        ? [-srcInfo.miller[0], -srcInfo.miller[1], -srcInfo.miller[2]]
        : null;
      S.addPoint({
        name: name,
        phi: pr.phi,
        rho: pr.rho,
        color: obj.color,
        antipoleOfId: obj.id,
        miller: negMiller
      });
    }
  }

  // Render the dynamic right-hand tool panel based on activeTool
  function renderToolPanel() {
    const panel = $('tool-panel');
    const tool = S.state.activeTool;
    const ts = S.state.toolState;
    const t = I.t;
    let html = '';

    if (tool === 'point') {
      const isStep = S.state.pointInputMode === 'step';
      let guideText = '';
      if (!isStep) {
        guideText = t('guidePointDirect');
      } else if (ts.step === 'phi') {
        guideText = t('guidePointStep1');
      } else {
        guideText = t('guidePointStep2', { phi: (ts.pendingPhi || 0).toFixed(1) });
      }

      html = '' +
        '<h3>' + escapeHtml(t('toolPoint')) + '</h3>' +
        '<div class="segmented">' +
          '<button class="seg-btn ' + (isStep ? 'active' : '') + '" data-ptmode="step">' + escapeHtml(t('pointModeStep')) + '</button>' +
          '<button class="seg-btn ' + (!isStep ? 'active' : '') + '" data-ptmode="direct">' + escapeHtml(t('pointModeDirect')) + '</button>' +
        '</div>' +
        '<div class="segmented">' +
          '<button class="seg-btn ' + (ts.pendingUpper ? 'active' : '') + '" data-hemi="upper">' + escapeHtml(t('hemisphereUpper')) + '</button>' +
          '<button class="seg-btn ' + (!ts.pendingUpper ? 'active' : '') + '" data-hemi="lower">' + escapeHtml(t('hemisphereLower')) + '</button>' +
        '</div>' +
        '<p class="tool-guide">' + escapeHtml(guideText) + '</p>' +
        (S.state.intersections.length > 0
          ? '<div class="hint-text">✦ ' + escapeHtml(t('intersectionsCount', { n: S.state.intersections.length })) + '</div>'
          : '') +
        '<details class="exact-details" id="exact-point-details">' +
          '<summary>' + escapeHtml(t('exactCoords')) + '</summary>' +
          '<div class="form-grid">' +
            '<div class="field"><label>' + escapeHtml(t('nameLabel')) + '</label>' +
              '<input id="in-pt-name" type="text" placeholder="' + escapeHtml(t('labelPlaceholder')) + '" /></div>' +
            '<div class="field"><label>' + escapeHtml(t('millerTagLabel')) + '</label>' +
              '<input id="in-pt-miller" type="text" placeholder="' + escapeHtml(t('millerTagPlaceholder')) + '" /></div>' +
            '<div class="field"><label>φ (°)</label><input id="in-pt-phi" type="number" step="0.5" value="45" /></div>' +
            '<div class="field"><label>ρ (°)</label><input id="in-pt-rho" type="number" step="0.5" min="0" max="180" value="60" /></div>' +
          '</div>' +
          '<div class="row-inline">' +
            '<button id="btn-add-exact-pt" class="ctrl-btn small primary" style="flex:1">' + escapeHtml(t('addPoint')) + '</button>' +
          '</div>' +
          '<div style="border-top:1px solid #e2e8f0; margin-top:8px; padding-top:8px;">' +
            '<label style="font-size:11.5px;font-weight:600;color:#64748b;display:block;margin-bottom:4px;">' + escapeHtml(t('millerInput')) + '</label>' +
            '<div class="form-grid three" style="margin-top:0;">' +
              '<div class="field"><input id="in-h" type="number" step="1" value="1" placeholder="h" /></div>' +
              '<div class="field"><input id="in-k" type="number" step="1" value="1" placeholder="k" /></div>' +
              '<div class="field"><input id="in-l" type="number" step="1" value="1" placeholder="l" /></div>' +
            '</div>' +
            '<div class="row-inline">' +
              '<button id="btn-add-miller-pt" class="ctrl-btn small" style="flex:1">' + escapeHtml(t('createFaceFromMiller')) + '</button>' +
            '</div>' +
          '</div>' +
        '</details>';
    } else if (tool === 'greatCircle') {
      const p1 = ts.pickedIds.length === 1 ? S.getObjectById(ts.pickedIds[0]) : null;
      const guide = p1 ? t('guideGreatCircleSecond', { name: p1.name }) : t('guideGreatCircle');
      html = '' +
        '<h3>' + escapeHtml(t('toolGreatCircle')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(guide) + '</p>' +
        '<details class="exact-details" open>' +
          '<summary>' + escapeHtml(t('exactCoords')) + '</summary>' +
          '<div class="form-grid">' +
            '<div class="field"><label>' + escapeHtml(t('polePhiLabel')) + '</label><input id="in-gc-phi" type="number" step="1" value="0" /></div>' +
            '<div class="field"><label>' + escapeHtml(t('poleRhoLabel')) + '</label><input id="in-gc-rho" type="number" step="1" min="0" max="180" value="45" /></div>' +
          '</div>' +
          '<div class="row-inline">' +
            '<button id="btn-add-gc" class="ctrl-btn small primary" style="flex:1">' + escapeHtml(t('addGreatCircle')) + '</button>' +
          '</div>' +
        '</details>';
    } else if (tool === 'smallCircle') {
      const pts = S.state.objects.filter(function (o) { return o.type === 'point'; });
      const centerPt = ts.smallCircleCenterId ? S.getObjectById(ts.smallCircleCenterId) : null;
      const guide = centerPt ? t('guideSmallCirclePicked', { name: centerPt.name }) : t('guideSmallCircle');
      let optsHtml = '<option value="">--</option>';
      pts.forEach(function (p) {
        const sel = p.id === ts.smallCircleCenterId ? ' selected' : '';
        optsHtml += '<option value="' + p.id + '"' + sel + '>' + escapeHtml(p.name) + ' (φ ' + p.phi.toFixed(0) + '°, ρ ' + p.rho.toFixed(0) + '°)</option>';
      });

      html = '' +
        '<h3>' + escapeHtml(t('toolSmallCircle')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(guide) + '</p>' +
        '<div class="form-grid">' +
          '<div class="field full"><label>' + escapeHtml(t('centerPointLabel')) + '</label>' +
            '<select id="in-sc-center">' + optsHtml + '</select></div>' +
          '<div class="field full"><label>' + escapeHtml(t('radiusAngleLabel')) + '</label>' +
            '<input id="in-sc-angle" type="number" step="0.5" min="1" max="179" value="' + ts.smallCircleAngle + '" /></div>' +
        '</div>' +
        '<div class="row-inline">' +
          '<button id="btn-add-sc" class="ctrl-btn small primary" style="flex:1"' + (centerPt ? '' : ' disabled') + '>' + escapeHtml(t('addSmallCircle')) + '</button>' +
        '</div>';
    } else if (tool === 'angle') {
      const p1 = ts.pickedIds.length === 1 ? S.getObjectById(ts.pickedIds[0]) : null;
      const guide = p1 ? t('guideAngleSecond', { name: p1.name }) : t('guideAngle');
      const angObj = lastAngleObjId ? S.getObjectById(lastAngleObjId) : null;
      let resultHtml = '';
      if (angObj && angObj.type === 'angle' && angObj.pointIds && angObj.pointIds.length === 2) {
        const a1 = S.getObjectById(angObj.pointIds[0]);
        const a2 = S.getObjectById(angObj.pointIds[1]);
        if (a1 && a2) {
          const deg = M.angleBetween(S.getPointVec(a1), S.getPointVec(a2));
          resultHtml = '' +
            '<div class="result-box">' +
              '<div><strong>' + escapeHtml(a1.name) + ' ∠ ' + escapeHtml(a2.name) + '</strong></div>' +
              '<div class="result-big">' + deg.toFixed(2) + '°</div>' +
              '<div class="hint-text">' + escapeHtml(t('supplementaryAngle')) + ': ' + (180 - deg).toFixed(2) + '°</div>' +
              '<button id="btn-align-meridian" class="ctrl-btn small" style="margin-top:4px;">' + escapeHtml(t('alignToMeridian')) + '</button>' +
            '</div>';
        }
      }
      html = '' +
        '<h3>' + escapeHtml(t('toolAngle')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(guide) + '</p>' +
        resultHtml;
    } else if (tool === 'zoneAxis') {
      const p1 = ts.pickedIds.length === 1 ? S.getObjectById(ts.pickedIds[0]) : null;
      const guide = p1 ? t('guideZoneAxisSecond', { name: p1.name }) : t('guideZoneAxis');
      html = '' +
        '<h3>' + escapeHtml(t('toolZoneAxis')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(guide) + '</p>' +
        '<label class="mini-check" style="margin-top:4px;">' +
          '<input type="checkbox" id="chk-zone-gc"' + (ts.zoneDrawGreatCircle ? ' checked' : '') + ' />' +
          '<span>' + escapeHtml(t('alsoDrawGreatCircle')) + '</span>' +
        '</label>';
    } else if (tool === 'face') {
      html = '' +
        '<h3>' + escapeHtml(t('toolFace')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(t('guideFace')) + '</p>' +
        '<details class="exact-details" open>' +
          '<summary>' + escapeHtml(t('millerInput')) + '</summary>' +
          '<div class="form-grid three">' +
            '<div class="field"><label>h</label><input id="in-face-h" type="number" step="1" value="1" /></div>' +
            '<div class="field"><label>k</label><input id="in-face-k" type="number" step="1" value="1" /></div>' +
            '<div class="field"><label>l</label><input id="in-face-l" type="number" step="1" value="1" /></div>' +
          '</div>' +
          '<div class="row-inline">' +
            '<button id="btn-add-face-miller" class="ctrl-btn small primary" style="flex:1">' + escapeHtml(t('createFaceFromMiller')) + '</button>' +
          '</div>' +
        '</details>';
    } else if (tool === 'antipole') {
      html = '' +
        '<h3>' + escapeHtml(t('toolAntipole')) + '</h3>' +
        '<p class="tool-guide">' + escapeHtml(t('guideAntipole')) + '</p>';
    } else if (tool === 'select') {
      const sel = S.state.selectedId ? S.getObjectById(S.state.selectedId) : null;
      if (!sel) {
        html = '' +
          '<h3>' + escapeHtml(t('toolSelect')) + '</h3>' +
          '<p class="tool-guide">' + escapeHtml(t('guideSelect')) + '</p>';
      } else {
        let fields = '' +
          '<div class="form-grid">' +
            '<div class="field"><label>' + escapeHtml(t('nameLabel')) + '</label><input id="ed-name" type="text" value="' + escapeHtml(sel.name) + '" /></div>' +
            '<div class="field"><label>' + escapeHtml(t('colorLabel')) + '</label><input id="ed-color" type="color" value="' + sel.color + '" /></div>';
        if (sel.type === 'point') {
          const curMillerVal = Array.isArray(sel.miller) ? sel.miller.join(' ') : '';
          fields += '' +
            '<div class="field"><label>φ (°)</label><input id="ed-phi" type="number" step="0.5" value="' + sel.phi.toFixed(2) + '" /></div>' +
            '<div class="field"><label>ρ (°)</label><input id="ed-rho" type="number" step="0.5" min="0" max="180" value="' + sel.rho.toFixed(2) + '" /></div>' +
            '<div class="field full"><label>' + escapeHtml(t('millerTagLabel')) + '</label>' +
              '<input id="ed-miller" type="text" value="' + escapeHtml(curMillerVal) + '" placeholder="' + escapeHtml(t('millerTagPlaceholder')) + '" /></div>' +
            '<div class="field full"><button id="ed-apply-miller-pos" class="ctrl-btn small" type="button">' + escapeHtml(t('applyMillerCoords')) + '</button></div>' +
            '<div class="field full"><label class="mini-check"><input type="checkbox" id="ed-face"' + (sel.showFace ? ' checked' : '') + ' /><span>' + escapeHtml(t('facePlaneLabel')) + '</span></label></div>';
        } else if (sel.type === 'smallCircle') {
          fields += '' +
            '<div class="field full"><label>' + escapeHtml(t('radiusAngleLabel')) + '</label><input id="ed-sc-angle" type="number" step="0.5" min="1" max="179" value="' + sel.angle.toFixed(2) + '" /></div>';
        } else if (sel.type === 'greatCircle' && !sel.pointIds) {
          fields += '' +
            '<div class="field"><label>' + escapeHtml(t('polePhiLabel')) + '</label><input id="ed-gc-phi" type="number" step="0.5" value="' + sel.polePhi.toFixed(2) + '" /></div>' +
            '<div class="field"><label>' + escapeHtml(t('poleRhoLabel')) + '</label><input id="ed-gc-rho" type="number" step="0.5" min="0" max="180" value="' + sel.poleRho.toFixed(2) + '" /></div>';
        }
        fields += '</div>';

        const alignBtn = (sel.type === 'angle' && sel.pointIds)
          ? '<button id="ed-align-meridian" class="ctrl-btn small" style="margin-top:6px;">' + escapeHtml(t('alignToMeridian')) + '</button>'
          : '';

        html = '' +
          '<h3>' + escapeHtml(t('editSelected')) + '</h3>' +
          fields +
          alignBtn +
          '<div class="row-inline">' +
            '<button id="ed-delete" class="ctrl-btn small danger-outline" style="flex:1">' + escapeHtml(t('deleteObj')) + '</button>' +
          '</div>';
      }
    }

    panel.innerHTML = html;
    bindToolPanelEvents();
  }

  function bindToolPanelEvents() {
    // Point mode segmented buttons
    document.querySelectorAll('[data-ptmode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.state.pointInputMode = btn.getAttribute('data-ptmode');
        S.resetToolState();
        S.emit('toolMode');
      });
    });

    // Hemisphere toggle
    document.querySelectorAll('[data-hemi]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.state.toolState.pendingUpper = btn.getAttribute('data-hemi') === 'upper';
        if (S.state.toolState.step === 'rho') {
          S.state.toolState.pendingRho = S.state.toolState.pendingUpper ? 45 : 135;
        }
        S.emit('toolMode');
      });
    });

    // Exact point add
    const btnExactPt = $('btn-add-exact-pt');
    if (btnExactPt) {
      btnExactPt.addEventListener('click', function () {
        const name = $('in-pt-name').value;
        const phi = parseFloat($('in-pt-phi').value);
        const rho = parseFloat($('in-pt-rho').value);
        const millerRaw = $('in-pt-miller') ? $('in-pt-miller').value : '';
        const parsedMiller = M.parseMillerString(millerRaw);
        if (isNaN(phi) || isNaN(rho)) return;
        S.addPoint({ name: name, phi: phi, rho: rho, miller: parsedMiller });
      });
    }

    // Miller point add
    const btnMillerPt = $('btn-add-miller-pt');
    if (btnMillerPt) {
      btnMillerPt.addEventListener('click', function () {
        const h = parseInt($('in-h').value, 10) || 0;
        const k = parseInt($('in-k').value, 10) || 0;
        const l = parseInt($('in-l').value, 10) || 0;
        if (h === 0 && k === 0 && l === 0) return;
        const v = M.millerToVec(h, k, l);
        const pr = M.vecToPhiRho(v);
        const label = String(h) + String(k) + String(l);
        S.addPoint({ name: label, phi: pr.phi, rho: pr.rho, showFace: false, miller: [h, k, l] });
      });
    }

    // Great circle from pole
    const btnGc = $('btn-add-gc');
    if (btnGc) {
      btnGc.addEventListener('click', function () {
        const phi = parseFloat($('in-gc-phi').value) || 0;
        const rho = parseFloat($('in-gc-rho').value) || 0;
        S.addGreatCircle({
          name: I.t('greatCirclePole', { phi: phi.toFixed(0), rho: rho.toFixed(0) }),
          polePhi: phi,
          poleRho: rho
        });
      });
    }

    // Small circle controls
    const scCenter = $('in-sc-center');
    if (scCenter) {
      scCenter.addEventListener('change', function () {
        S.state.toolState.smallCircleCenterId = scCenter.value || null;
        S.emit('toolPick');
      });
    }
    const scAngle = $('in-sc-angle');
    if (scAngle) {
      scAngle.addEventListener('input', function () {
        S.state.toolState.smallCircleAngle = parseFloat(scAngle.value) || 30;
      });
    }
    const btnSc = $('btn-add-sc');
    if (btnSc) {
      btnSc.addEventListener('click', function () {
        const centerId = S.state.toolState.smallCircleCenterId;
        const centerPt = centerId ? S.getObjectById(centerId) : null;
        if (!centerPt) return;
        const ang = M.clamp(parseFloat($('in-sc-angle').value) || 30, 0.5, 179.5);
        S.state.toolState.smallCircleAngle = ang;
        S.addSmallCircle({
          name: I.t('fixedAngleName', { name: centerPt.name, angle: Number(ang.toFixed(1)) }),
          centerPointId: centerPt.id,
          centerPhi: centerPt.phi,
          centerRho: centerPt.rho,
          angle: ang
        });
      });
    }

    // Angle align to same meridian button
    const btnAlignMer = $('btn-align-meridian');
    if (btnAlignMer) {
      btnAlignMer.addEventListener('click', function () {
        const angObj = lastAngleObjId ? S.getObjectById(lastAngleObjId) : null;
        alignAngleObjToMeridian(angObj);
      });
    }

    // Zone axis draw great circle checkbox
    const chkZoneGc = $('chk-zone-gc');
    if (chkZoneGc) {
      chkZoneGc.addEventListener('change', function () {
        S.state.toolState.zoneDrawGreatCircle = chkZoneGc.checked;
      });
    }

    // Face from Miller (hkl)
    const btnFaceMiller = $('btn-add-face-miller');
    if (btnFaceMiller) {
      btnFaceMiller.addEventListener('click', function () {
        const h = parseInt($('in-face-h').value, 10) || 0;
        const k = parseInt($('in-face-k').value, 10) || 0;
        const l = parseInt($('in-face-l').value, 10) || 0;
        if (h === 0 && k === 0 && l === 0) return;
        const v = M.millerToVec(h, k, l);
        const pr = M.vecToPhiRho(v);
        S.addPoint({
          name: String(h) + String(k) + String(l),
          phi: pr.phi,
          rho: pr.rho,
          showFace: true,
          miller: [h, k, l]
        });
      });
    }

    // Select mode editor bindings
    const sel = S.state.selectedId ? S.getObjectById(S.state.selectedId) : null;
    if (sel && S.state.activeTool === 'select') {
      const edName = $('ed-name');
      if (edName) edName.addEventListener('change', function () { S.updateObject(sel.id, { name: edName.value.trim() || sel.name }); });
      const edColor = $('ed-color');
      if (edColor) edColor.addEventListener('input', function () { S.updateObject(sel.id, { color: edColor.value }, true); });
      const edPhi = $('ed-phi');
      if (edPhi) edPhi.addEventListener('change', function () { S.updateObject(sel.id, { phi: parseFloat(edPhi.value) || 0 }); });
      const edRho = $('ed-rho');
      if (edRho) edRho.addEventListener('change', function () { S.updateObject(sel.id, { rho: parseFloat(edRho.value) || 0 }); });
      const edMiller = $('ed-miller');
      if (edMiller) {
        edMiller.addEventListener('change', function () {
          const val = edMiller.value.trim();
          if (!val) {
            S.updateObject(sel.id, { miller: false });
          } else {
            const parsed = M.parseMillerString(val);
            if (parsed) {
              S.updateObject(sel.id, { miller: parsed });
            }
          }
        });
      }
      const edApplyMillerPos = $('ed-apply-miller-pos');
      if (edApplyMillerPos) {
        edApplyMillerPos.addEventListener('click', function () {
          const raw = $('ed-miller') ? $('ed-miller').value : '';
          const parsed = M.parseMillerString(raw) || (S.getPointMillerInfo(sel) && S.getPointMillerInfo(sel).miller);
          if (!parsed) return;
          const v = M.millerToVec(parsed[0], parsed[1], parsed[2]);
          const pr = M.vecToPhiRho(v);
          S.updateObject(sel.id, { phi: pr.phi, rho: pr.rho, miller: parsed });
        });
      }
      const edFace = $('ed-face');
      if (edFace) edFace.addEventListener('change', function () { S.updateObject(sel.id, { showFace: edFace.checked }); });
      const edScAng = $('ed-sc-angle');
      if (edScAng) edScAng.addEventListener('change', function () { S.updateObject(sel.id, { angle: M.clamp(parseFloat(edScAng.value) || 30, 0.5, 179.5) }); });
      const edGcPhi = $('ed-gc-phi');
      if (edGcPhi) edGcPhi.addEventListener('change', function () { S.updateObject(sel.id, { polePhi: parseFloat(edGcPhi.value) || 0 }); });
      const edGcRho = $('ed-gc-rho');
      if (edGcRho) edGcRho.addEventListener('change', function () { S.updateObject(sel.id, { poleRho: parseFloat(edGcRho.value) || 0 }); });
      const edAlign = $('ed-align-meridian');
      if (edAlign) edAlign.addEventListener('click', function () { alignAngleObjToMeridian(sel); });
      const edDel = $('ed-delete');
      if (edDel) edDel.addEventListener('click', function () { S.deleteObject(sel.id); });
    }
  }

  function alignAngleObjToMeridian(angObj) {
    if (!angObj || !angObj.pointIds || angObj.pointIds.length !== 2) return;
    const p1 = S.getObjectById(angObj.pointIds[0]);
    const p2 = S.getObjectById(angObj.pointIds[1]);
    if (!p1 || !p2) return;
    const deg = M.paperRotationForSameMeridian(S.getPointVec(p1), S.getPointVec(p2));
    if (deg !== null) {
      S.setPaperAngle(deg);
    }
  }

  // Render the right-hand "圖上物件" card list
  function renderObjectsList() {
    const list = $('objects-list');
    const objs = S.state.objects;
    $('objects-count').textContent = String(objs.length);

    if (objs.length === 0) {
      list.innerHTML = '<div class="empty-state">' + escapeHtml(I.t('noObjects')) + '</div>';
      return;
    }

    let html = '';
    objs.forEach(function (obj) {
      const isSel = obj.id === S.state.selectedId;
      const hidden = obj.visible === false;
      let sub = '';
      let hollow = false;
      let badge = '';
      let millerPill = '';

      if (obj.type === 'point') {
        const hemiTag = obj.rho > 90.001 ? I.t('lowerShort') : I.t('upperShort');
        hollow = obj.rho > 90.001;
        sub = 'φ ' + obj.phi.toFixed(2) + '° · ρ ' + obj.rho.toFixed(2) + '° (' + hemiTag + ')';
        if (obj.showFace) badge = 'Face';
        const mInfo = S.getPointMillerInfo(obj);
        if (mInfo) {
          millerPill = '<button class="miller-pill' + (mInfo.isAuto ? ' auto' : '') + '" data-action="edit-miller" title="' + escapeHtml(I.t('editMillerTitle')) + '">' + escapeHtml(mInfo.formatted) + '</button>';
        } else {
          millerPill = '<button class="miller-pill empty" data-action="edit-miller" title="' + escapeHtml(I.t('editMillerTitle')) + '">' + escapeHtml(I.t('addMillerTag')) + '</button>';
        }
      } else if (obj.type === 'smallCircle') {
        const centerPt = obj.centerPointId ? S.getObjectById(obj.centerPointId) : null;
        const cname = centerPt ? centerPt.name : ('φ ' + obj.centerPhi.toFixed(0) + '°');
        sub = I.t('angleWith', { name: cname, angle: Number(obj.angle.toFixed(1)) });
        badge = I.t('typeSmallCircle');
      } else if (obj.type === 'greatCircle') {
        sub = 'Pole φ ' + obj.polePhi.toFixed(1) + '° · ρ ' + obj.poleRho.toFixed(1) + '°';
        badge = I.t('typeGreatCircle');
      } else if (obj.type === 'angle') {
        sub = (obj.angle || 0).toFixed(2) + '°';
        badge = I.t('typeAngle');
      }

      html += '' +
        '<div class="obj-card' + (isSel ? ' selected' : '') + (hidden ? ' hidden-obj' : '') + '" data-objid="' + obj.id + '">' +
          '<div class="obj-info">' +
            '<div class="obj-title-row">' +
              '<span class="obj-swatch' + (hollow ? ' hollow' : '') + '" style="background:' + obj.color + ';color:' + obj.color + ';"></span>' +
              '<span class="obj-name" style="color:' + obj.color + ';">' + escapeHtml(obj.name) + '</span>' +
              millerPill +
              (badge ? '<span class="obj-badge">' + escapeHtml(badge) + '</span>' : '') +
            '</div>' +
            '<div class="obj-sub">' + escapeHtml(sub) + '</div>' +
          '</div>' +
          '<div class="obj-actions">' +
            '<button class="obj-icon-btn vis" data-action="vis" title="' + escapeHtml(I.t('visibleLabel')) + '">' + (hidden ? '◌' : '◉') + '</button>' +
            '<button class="obj-icon-btn del" data-action="del" title="' + escapeHtml(I.t('deleteObj')) + '">×</button>' +
          '</div>' +
        '</div>';
    });

    list.innerHTML = html;

    list.querySelectorAll('.obj-card').forEach(function (card) {
      const id = card.getAttribute('data-objid');
      card.addEventListener('click', function (e) {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
          e.stopPropagation();
          const act = actionBtn.getAttribute('data-action');
          if (act === 'del') {
            S.deleteObject(id);
          } else if (act === 'vis') {
            const o = S.getObjectById(id);
            if (o) S.updateObject(id, { visible: o.visible === false });
          } else if (act === 'edit-miller') {
            const o = S.getObjectById(id);
            if (!o) return;
            const info = S.getPointMillerInfo(o);
            const initVal = Array.isArray(o.miller) ? o.miller.join('') : (info ? info.miller.join('') : '');
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'miller-inline-input';
            input.value = initVal;
            input.placeholder = '111';
            actionBtn.replaceWith(input);
            input.focus();
            input.select();

            let committed = false;
            function commit() {
              if (committed) return;
              committed = true;
              const raw = input.value.trim();
              if (!raw) {
                S.updateObject(id, { miller: false });
              } else {
                const parsed = M.parseMillerString(raw);
                if (parsed) {
                  S.updateObject(id, { miller: parsed });
                } else {
                  S.emit('cancelMiller');
                }
              }
            }
            input.addEventListener('click', function (ev) { ev.stopPropagation(); });
            input.addEventListener('keydown', function (ev) {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                commit();
              } else if (ev.key === 'Escape') {
                committed = true;
                S.emit('cancelMiller');
              }
            });
            input.addEventListener('blur', commit);
          }
          return;
        }
        // Selecting an object from the list highlights it (and opens editor if in select mode, or picks it for current tool!)
        const o = S.getObjectById(id);
        if (!o) return;
        S.state.selectedId = id;
        if (S.state.activeTool === 'smallCircle' && o.type === 'point') {
          S.state.toolState.smallCircleCenterId = id;
        }
        S.emit('select');
      });
    });
  }

  function updateControlsUI() {
    // Undo / Redo button states
    $('btn-undo').disabled = !S.canUndo();
    $('btn-redo').disabled = !S.canRedo();

    // Active tool button highlight
    document.querySelectorAll('#tool-bar .tool-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tool') === S.state.activeTool);
    });

    // Paper rotation slider & value
    const angle = S.state.paperAngle;
    $('slider-paper-angle').value = String(angle);
    $('paper-angle-val').textContent = angle.toFixed(1) + '°';

    // Step-by-step buttons (bottom of 2D canvas, matching the photo!)
    const showSteps = S.state.activeTool === 'point' && S.state.pointInputMode === 'step';
    $('step-controls').style.display = showSteps ? 'flex' : 'none';
    if (showSteps) {
      const ts = S.state.toolState;
      $('btn-confirm-phi').disabled = ts.step !== 'phi';
      $('btn-align-phi').disabled = ts.step !== 'rho' || ts.pendingPhi === null;
      $('btn-confirm-rho').disabled = ts.step !== 'rho';
      $('btn-reselect-phi').disabled = ts.step !== 'rho';
    }
  }

  function setViewMode(mode) {
    S.state.viewMode = mode;
    const ws = $('workspace');
    ws.classList.remove('view-both', 'view-2d', 'view-3d');
    ws.classList.add('view-' + mode);
    requestAnimationFrame(function () {
      if (wulff2d) wulff2d.resize();
      if (sphere3d) sphere3d.resize();
    });
  }

  function init() {
    applyStaticI18N();

    // Instantiate 2D and 3D renderers
    wulff2d = new global.Wulff2D($('canvas-2d'), {
      onObjectPick: handleObjectPick,
      onCursorReadout: function (info) {
        const el = $('cursor-readout');
        if (!info) {
          el.textContent = 'φ — · ρ —';
        } else {
          el.textContent = (info.snap ? '✦ ' : '') + 'φ ' + info.phi.toFixed(1) + '° · ρ ' + info.rho.toFixed(1) + '°';
        }
      }
    });
    sphere3d = new global.Sphere3D($('canvas-3d'));

    // Subscribe UI & renderers to state updates
    S.subscribe(function (reason) {
      updateControlsUI();
      if (reason !== 'paperAngle') {
        renderToolPanel();
        renderObjectsList();
      }
      if (wulff2d) wulff2d.render();
      if (sphere3d) sphere3d.render();
    });

    // Header events
    $('lang-select').addEventListener('change', function (e) {
      I.setLang(e.target.value);
      applyStaticI18N();
      renderToolPanel();
      renderObjectsList();
    });

    $('preset-select').addEventListener('change', function (e) {
      const val = e.target.value;
      if (!val) return;
      S.loadPreset(val);
      e.target.selectedIndex = 0;
    });

    $('view-select').addEventListener('change', function (e) {
      setViewMode(e.target.value);
    });

    $('btn-undo').addEventListener('click', function () { S.undo(); });
    $('btn-redo').addEventListener('click', function () { S.redo(); });

    $('btn-clear').addEventListener('click', function () {
      if (S.state.objects.length === 0) return;
      if (confirm(I.t('confirmClear'))) {
        S.clearAll();
      }
    });

    $('btn-export-png').addEventListener('click', function () {
      const url = wulff2d.exportPNG();
      const a = document.createElement('a');
      a.href = url;
      a.download = 'stereographic-projection.png';
      a.click();
    });

    $('btn-save-json').addEventListener('click', function () {
      const blob = new Blob([S.exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'stereonet-project.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    $('btn-load-json').addEventListener('click', function () {
      $('file-load-json').click();
    });

    $('file-load-json').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          S.importJSON(reader.result);
        } catch (err) {
          alert(I.t('invalidJson'));
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Mode toolbar
    document.querySelectorAll('#tool-bar .tool-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.setTool(btn.getAttribute('data-tool'));
      });
    });

    // 2D stage controls
    $('btn-reset-paper').addEventListener('click', function () {
      S.setPaperAngle(0);
      wulff2d.resetView();
    });

    $('slider-paper-angle').addEventListener('input', function (e) {
      S.setPaperAngle(parseFloat(e.target.value) || 0);
    });

    $('chk-miller-labels').addEventListener('change', function (e) {
      S.state.showMillerLabels = e.target.checked;
      S.emit('opt');
    });

    $('chk-lower-hemi').addEventListener('change', function (e) {
      S.state.showLowerHemisphere = e.target.checked;
      S.emit('opt');
    });

    $('chk-snap-inter').addEventListener('change', function (e) {
      S.state.snapIntersections = e.target.checked;
      S.emit('opt');
    });

    // Step-by-step buttons (確認 φ, 對齊水平軸, 確認 ρ, 重選 φ)
    $('btn-confirm-phi').addEventListener('click', function () {
      const ts = S.state.toolState;
      if (ts.step !== 'phi') return;
      ts.pendingPhi = ts.pendingPhi !== null ? ts.pendingPhi : 45;
      ts.step = 'rho';
      ts.pendingRho = ts.pendingUpper ? 45 : 135;
      S.emit('toolStep');
    });

    $('btn-align-phi').addEventListener('click', function () {
      const ts = S.state.toolState;
      if (ts.pendingPhi === null) return;
      S.setPaperAngle(M.paperRotationForPhiOnEW(ts.pendingPhi));
    });

    $('btn-confirm-rho').addEventListener('click', function () {
      const ts = S.state.toolState;
      if (ts.step !== 'rho' || ts.pendingPhi === null) return;
      const phi = ts.pendingPhi;
      const rho = ts.pendingRho;
      ts.step = 'phi';
      ts.pendingPhi = null;
      S.addPoint({ phi: phi, rho: rho });
    });

    $('btn-reselect-phi').addEventListener('click', function () {
      S.resetToolState();
      S.emit('toolStep');
    });

    // 3D stage controls
    $('chk-rays-3d').addEventListener('change', function (e) {
      S.state.showRays3D = e.target.checked;
      S.emit('opt');
    });

    document.querySelectorAll('[data-3dview]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sphere3d.setPresetView(btn.getAttribute('data-3dview'));
      });
    });

    // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Delete, Escape)
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        S.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        S.redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (S.state.selectedId) {
          e.preventDefault();
          S.deleteObject(S.state.selectedId);
        }
      } else if (e.key === 'Escape') {
        S.resetToolState();
        S.emit('toolStep');
      }
    });

    // Resize observer
    window.addEventListener('resize', function () {
      if (wulff2d) wulff2d.resize();
      if (sphere3d) sphere3d.resize();
    });

    // Load the classroom demo preset on startup so the user immediately sees the rich interactive setup matching their screenshot!
    S.loadPreset('classroom', true);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
