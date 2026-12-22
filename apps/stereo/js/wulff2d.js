// 2D High-DPI Wulff Net + Rotatable Tracing Paper Interactive Renderer
(function (global) {
  'use strict';

  const M = global.StereoMath;
  const S = global.StereoState;

  function Wulff2D(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks || {};

    // Viewport state (zoom & pan)
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.cx = 0;
    this.cy = 0;
    this.R = 200;

    // Pointer / interaction state
    this.hoverInfo = null; // { kind, id, paperX, paperY, phi, rho, snapIntersection }
    this.isRotatingPaper = false;
    this.rotateStartMouseAngle = 0;
    this.rotateStartPaperAngle = 0;
    this.isPanning = false;
    this.panStartX = 0;
    this.panStartY = 0;
    this.panOriginX = 0;
    this.panOriginY = 0;
    this.draggingPointId = null;
    this.dragPushedHistory = false;

    // Offscreen Wulff net cache for crisp 60fps rotation
    this.netCache = document.createElement('canvas');
    this.netCacheR = 0;
    this.netCacheDpr = 0;

    this._bindEvents();
    this.resize();
  }

  Wulff2D.prototype.resize = function () {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.baseR = Math.max(80, Math.min(w, h) * 0.415);
    this.render();
  };

  Wulff2D.prototype.resetView = function () {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.render();
  };

  // Screen CSS pixel <-> Wulff net unit coords <-> Tracing paper unit coords
  Wulff2D.prototype.updateMetrics = function () {
    this.R = this.baseR * this.zoom;
    this.cx = this.width / 2 + this.panX;
    this.cy = this.height / 2 + this.panY;
  };

  Wulff2D.prototype.screenToNet = function (sx, sy) {
    return {
      x: (sx - this.cx) / this.R,
      y: -(sy - this.cy) / this.R
    };
  };

  Wulff2D.prototype.netToScreen = function (nx, ny) {
    return {
      x: this.cx + nx * this.R,
      y: this.cy - ny * this.R
    };
  };

  Wulff2D.prototype.paperToScreen = function (px, py) {
    const net = M.paperToNet(px, py, S.state.paperAngle);
    return this.netToScreen(net.x, net.y);
  };

  Wulff2D.prototype.screenToPaper = function (sx, sy) {
    const net = this.screenToNet(sx, sy);
    return M.netToPaper(net.x, net.y, S.state.paperAngle);
  };

  // Pre-render the Wulff Net grid to an offscreen canvas for crisp, fast redraws
  Wulff2D.prototype._ensureNetCache = function () {
    const targetR = Math.round(this.R);
    const dpr = this.dpr || 1;
    if (this.netCacheR === targetR && this.netCacheDpr === dpr) return;
    this.netCacheR = targetR;
    this.netCacheDpr = dpr;

    const pad = 12;
    const size = (targetR + pad) * 2;
    this.netCache.width = Math.round(size * dpr);
    this.netCache.height = Math.round(size * dpr);

    const ctx = this.netCache.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const R = targetR;

    // Soft paper background disk
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#fcfcfd';
    ctx.fill();
    ctx.clip();

    // Polar cap exclusion radius (10 deg from N/S poles) so 2° lines don't muddy the poles
    // For beta = 10°: circle centered at (0, +-sec(10°)) with radius tan(10°)
    const capBeta = 10 * M.DEG2RAD;
    const capCy = R / Math.cos(capBeta);
    const capRad = R * Math.tan(capBeta);

    // Draw 2° meridians (clipped outside polar caps)
    ctx.save();
    // Create clip path = primitive circle MINUS north & south 10° caps (using evenodd)
    ctx.beginPath();
    ctx.arc(cx, cy, R + 1, 0, Math.PI * 2, false);
    ctx.moveTo(cx + capRad, cy - capCy);
    ctx.arc(cx, cy - capCy, capRad, 0, Math.PI * 2, true);
    ctx.moveTo(cx + capRad, cy + capCy);
    ctx.arc(cx, cy + capCy, capRad, 0, Math.PI * 2, true);
    ctx.clip('evenodd');

    ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
    ctx.lineWidth = 0.7;
    for (let deg = 2; deg < 90; deg += 2) {
      if (deg % 10 === 0) continue;
      const rad = deg * M.DEG2RAD;
      const centerOffset = R / Math.tan(rad);
      const radius = R / Math.sin(rad);
      // Right meridian
      ctx.beginPath();
      ctx.arc(cx - centerOffset, cy, radius, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      // Left meridian
      ctx.beginPath();
      ctx.arc(cx + centerOffset, cy, radius, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.stroke();
    }
    ctx.restore();

    // Draw 2° small-circle parallels (latitude lines around N and S poles)
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
    ctx.lineWidth = 0.7;
    for (let beta = 2; beta < 90; beta += 2) {
      if (beta % 10 === 0) continue;
      const rad = beta * M.DEG2RAD;
      const offset = R / Math.cos(rad);
      const radius = R * Math.tan(rad);
      // North cap
      ctx.beginPath();
      ctx.arc(cx, cy - offset, radius, 0, Math.PI * 2);
      ctx.stroke();
      // South cap
      ctx.beginPath();
      ctx.arc(cx, cy + offset, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw 10° major meridians (all the way to poles)
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 1.05;
    for (let deg = 10; deg < 90; deg += 10) {
      const rad = deg * M.DEG2RAD;
      const centerOffset = R / Math.tan(rad);
      const radius = R / Math.sin(rad);
      ctx.beginPath();
      ctx.arc(cx - centerOffset, cy, radius, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + centerOffset, cy, radius, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.stroke();
    }

    // Draw 10° major small circles
    for (let beta = 10; beta < 90; beta += 10) {
      const rad = beta * M.DEG2RAD;
      const offset = R / Math.cos(rad);
      const radius = R * Math.tan(rad);
      ctx.beginPath();
      ctx.arc(cx, cy - offset, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + offset, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Central N-S and E-W principal axes of the Wulff net
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx, cy + R);
    ctx.stroke();

    ctx.restore();

    // Primitive circle outer border
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Small fixed Wulff-net cardinal index triangles outside the border (N, S, E, W)
    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 }
    ];
    ctx.fillStyle = 'rgba(100, 116, 139, 0.5)';
    dirs.forEach(function (d) {
      const x = cx + d.dx * (R + 3);
      const y = cy + d.dy * (R + 3);
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    });
  };

  // Draw a polyline of 3D unit vectors on the tracing paper
  Wulff2D.prototype._strokeUnitCurve = function (pts, isUpper, color, lineWidth, dashed) {
    if (!pts || pts.length < 2) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.R + 1, 0, Math.PI * 2);
    ctx.clip();

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const denom = isUpper ? (1 + Math.max(0, p.w)) : (1 - Math.min(0, p.w));
      const px = p.u / denom;
      const py = p.v / denom;
      const sc = this.paperToScreen(px, py);
      if (i === 0) ctx.moveTo(sc.x, sc.y);
      else ctx.lineTo(sc.x, sc.y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) {
      ctx.setLineDash([5, 4]);
    }
    ctx.stroke();
    ctx.restore();
  };

  // Draw text with crisp light halo and optional collision tracking
  Wulff2D.prototype._drawLabel = function (text, x, y, color, align, baseline, font, recordBox) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = font || '600 12px "Inter", "Noto Sans TC", system-ui, sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'middle';
    if (recordBox && this._labelBoxes) {
      const box = this._measureLabelBox(ctx, text, x, y, align || 'left', baseline || 'middle', 13);
      this._labelBoxes.push(box);
    }
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || '#1e293b';
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  Wulff2D.prototype._measureLabelBox = function (ctx, text, x, y, align, baseline, h) {
    const w = ctx.measureText(text).width + 6;
    let left = x;
    if (align === 'center') left = x - w / 2;
    else if (align === 'right') left = x - w;
    let top = y - h / 2;
    if (baseline === 'top') top = y;
    else if (baseline === 'bottom') top = y - h;
    return { x1: left - 2, y1: top - 2, x2: left + w + 2, y2: top + h + 2 };
  };

  Wulff2D.prototype._boxOverlaps = function (box) {
    if (!this._labelBoxes) return false;
    for (let i = 0; i < this._labelBoxes.length; i++) {
      const b = this._labelBoxes[i];
      if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
        return true;
      }
    }
    return false;
  };

  // Pick a clean non-overlapping label spot along a polyline of unit vectors
  Wulff2D.prototype._placeCurveLabel = function (seg, text, color, fractions) {
    if (!seg || seg.length < 4) return;
    const ctx = this.ctx;
    const font = '500 10.5px "Inter", "Noto Sans TC", sans-serif';
    ctx.save();
    ctx.font = font;
    let chosen = null;
    const fracs = fractions || [0.62, 0.35, 0.18, 0.82, 0.5];
    for (let i = 0; i < fracs.length; i++) {
      const idx = Math.max(1, Math.min(seg.length - 2, Math.floor(seg.length * fracs[i])));
      const pr = M.projectStereo(seg[idx]);
      const sc = this.paperToScreen(pr.x, pr.y);
      const box = this._measureLabelBox(ctx, text, sc.x, sc.y - 6, 'center', 'bottom', 13);
      if (!this._boxOverlaps(box)) {
        chosen = { x: sc.x, y: sc.y - 6, box: box };
        break;
      }
    }
    if (!chosen) {
      const idx = Math.floor(seg.length * fracs[0]);
      const pr = M.projectStereo(seg[idx]);
      const sc = this.paperToScreen(pr.x, pr.y);
      chosen = { x: sc.x, y: sc.y - 6, box: this._measureLabelBox(ctx, text, sc.x, sc.y - 6, 'center', 'bottom', 13) };
    }
    ctx.restore();
    this._labelBoxes.push(chosen.box);
    this._drawLabel(text, chosen.x, chosen.y, color, 'center', 'bottom', font, false);
  };

  Wulff2D.prototype.render = function () {
    const ctx = this.ctx;
    if (!ctx || !this.width || !this.height) return;
    this.updateMetrics();
    this._ensureNetCache();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Draw cached Wulff net
    const pad = 12;
    ctx.drawImage(
      this.netCache,
      this.cx - this.netCacheR - pad,
      this.cy - this.netCacheR - pad,
      (this.netCacheR + pad) * 2,
      (this.netCacheR + pad) * 2
    );

    // 2. Draw rotating tracing-paper perimeter ticks & phi labels
    this._drawTracingPaperPerimeter();

    // 3. Draw all plotted objects (curves first, then intersections, then points & labels)
    this._drawObjects();

    // 4. Draw interactive tool overlays (step-by-step phi/rho guide, hover snaps)
    this._drawToolOverlay();
  };

  Wulff2D.prototype._drawTracingPaperPerimeter = function () {
    const ctx = this.ctx;
    const R = this.R;
    const cx = this.cx;
    const cy = this.cy;
    const paperAngle = S.state.paperAngle;

    // Subtle tracing paper rim highlight when rotated away from 0°
    if (Math.abs(paperAngle) > 0.05) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(59, 91, 219, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Perimeter ticks every 2° / 10° / 30° rotating with the tracing paper
    for (let deg = -180; deg < 180; deg += 2) {
      const isMajor30 = deg % 30 === 0;
      const isMed10 = deg % 10 === 0;
      const tickLen = isMajor30 ? 8 : (isMed10 ? 5 : 2.5);
      // Native tracing paper unit point at phi = deg, rho = 90°
      const rad = deg * M.DEG2RAD;
      const px = Math.cos(rad);
      const py = -Math.sin(rad);
      const net = M.paperToNet(px, py, paperAngle);

      const x0 = cx + net.x * R;
      const y0 = cy - net.y * R;
      const x1 = cx + net.x * (R + tickLen);
      const y1 = cy - net.y * (R + tickLen);

      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = isMajor30 ? '#334155' : (isMed10 ? '#64748b' : '#94a3b8');
      ctx.lineWidth = isMajor30 ? 1.4 : (isMed10 ? 1.0 : 0.7);
      ctx.stroke();

      if (isMajor30 && S.state.showWulffLabels) {
        const labelR = R + 21;
        const lx = cx + net.x * labelR;
        const ly = cy - net.y * labelR;
        const text = (deg === -180 ? '-180°' : (deg + '°'));
        ctx.save();
        ctx.font = '500 11px "Inter", system-ui, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, lx, ly);
        ctx.restore();
      }
    }

    // Reference triangle notch at phi = 0° (010) on the tracing paper rim
    const notchNet = M.paperToNet(1, 0, paperAngle);
    const nx = cx + notchNet.x * (R + 2);
    const ny = cy - notchNet.y * (R + 2);
    const tx = -notchNet.y;
    const ty = -notchNet.x;
    ctx.save();
    ctx.fillStyle = '#3b5bdb';
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + notchNet.x * 7 + tx * 4, ny - notchNet.y * 7 + ty * 4);
    ctx.lineTo(nx + notchNet.x * 7 - tx * 4, ny - notchNet.y * 7 - ty * 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  Wulff2D.prototype._drawObjects = function () {
    const ctx = this.ctx;
    const objs = S.state.objects;
    const selectedId = S.state.selectedId;
    const hoverId = this.hoverInfo && this.hoverInfo.id;
    const showLower = S.state.showLowerHemisphere;
    const self = this;

    // Reset per-frame label collision boxes (reserve space for points & angle badges first)
    this._labelBoxes = [];
    const deferredCurveLabels = [];

    // 1. Face equatorial traces (for points with showFace = true)
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'point' || !obj.showFace) return;
      const v = S.getPointVec(obj);
      const gc = M.sampleGreatCircle(v, 160);
      gc.upper.forEach(function (seg) {
        self._strokeUnitCurve(seg, true, obj.color + '88', 1.5, true);
      });
    });

    // 2. Great Circles
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'greatCircle') return;
      const n = S.getGreatCircleNormal(obj);
      if (!n) return;
      const isSel = obj.id === selectedId || obj.id === hoverId;
      const gc = M.sampleGreatCircle(n, 180);

      if (isSel) {
        gc.upper.forEach(function (seg) {
          self._strokeUnitCurve(seg, true, obj.color + '33', 7, false);
        });
      }
      gc.upper.forEach(function (seg) {
        self._strokeUnitCurve(seg, true, obj.color, isSel ? 2.6 : 1.9, false);
      });
      if (showLower) {
        gc.lower.forEach(function (seg) {
          self._strokeUnitCurve(seg, false, obj.color + '99', isSel ? 1.8 : 1.3, true);
        });
      }

      if (gc.upper.length > 0 && gc.upper[0].length > 4) {
        deferredCurveLabels.push({
          seg: gc.upper[0],
          name: obj.name,
          color: obj.color,
          fracs: [0.32, 0.68, 0.2, 0.8, 0.5]
        });
      }
    });

    // 3. Small Circles
    objs.forEach(function (obj, scIdx) {
      if (obj.visible === false || obj.type !== 'smallCircle') return;
      const c = S.getSmallCircleCenter(obj);
      if (!c) return;
      const isSel = obj.id === selectedId || obj.id === hoverId;
      const scData = M.sampleSmallCircle(c, obj.angle, 180);

      if (isSel) {
        scData.upper.forEach(function (seg) {
          self._strokeUnitCurve(seg, true, obj.color + '33', 7, false);
        });
      }
      scData.upper.forEach(function (seg) {
        self._strokeUnitCurve(seg, true, obj.color, isSel ? 2.5 : 1.7, false);
      });
      if (showLower) {
        scData.lower.forEach(function (seg) {
          self._strokeUnitCurve(seg, false, obj.color + '88', isSel ? 1.7 : 1.2, true);
        });
      }

      if (scData.upper.length > 0 && scData.upper[0].length > 4) {
        const startFrac = (0.62 + (scIdx % 4) * 0.17) % 0.92;
        deferredCurveLabels.push({
          seg: scData.upper[0],
          name: obj.name,
          color: obj.color,
          fracs: [startFrac, (startFrac + 0.25) % 0.92, (startFrac + 0.5) % 0.92, (startFrac + 0.72) % 0.92, 0.15, 0.85]
        });
      }
    });

    // 4. Angle Measurements
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'angle') return;
      if (!obj.pointIds || obj.pointIds.length !== 2) return;
      const p1 = S.getObjectById(obj.pointIds[0]);
      const p2 = S.getObjectById(obj.pointIds[1]);
      if (!p1 || !p2) return;
      const v1 = S.getPointVec(p1);
      const v2 = S.getPointVec(p2);
      const ang = M.angleBetween(v1, v2);
      obj.angle = ang;
      const arcPts = M.sampleShortestArc(v1, v2, 64);

      // Split arc by hemisphere
      const upperSeg = [];
      const lowerSeg = [];
      arcPts.forEach(function (pt) {
        if (pt.w >= -1e-6) upperSeg.push(pt);
        else lowerSeg.push(pt);
      });
      const isSel = obj.id === selectedId || obj.id === hoverId;
      if (upperSeg.length >= 2) {
        self._strokeUnitCurve(upperSeg, true, obj.color, isSel ? 3.2 : 2.4, false);
      }
      if (lowerSeg.length >= 2) {
        self._strokeUnitCurve(lowerSeg, false, obj.color, isSel ? 2.4 : 1.8, true);
      }

      // Badge at midpoint (register bounding box so curve labels dodge it)
      const mid = arcPts[Math.floor(arcPts.length / 2)];
      const pr = M.projectStereo(mid);
      const sc = self.paperToScreen(pr.x, pr.y);
      const label = ang.toFixed(1) + '°';
      ctx.save();
      ctx.font = '700 11.5px "Inter", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = tw + 10;
      const bh = 18;
      self._labelBoxes.push({
        x1: sc.x - bw / 2 - 4,
        y1: sc.y - bh / 2 - 4,
        x2: sc.x + bw / 2 + 4,
        y2: sc.y + bh / 2 + 4
      });
      ctx.fillStyle = isSel ? obj.color : '#ffffff';
      ctx.strokeStyle = obj.color;
      ctx.lineWidth = 1.5;
      self._roundRect(ctx, sc.x - bw / 2, sc.y - bh / 2, bw, bh, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isSel ? '#ffffff' : obj.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, sc.x, sc.y + 0.5);
      ctx.restore();
    });

    // 5. Curve Intersection Markers (subtle diamonds when plotting points)
    if (S.state.snapIntersections && S.state.intersections.length > 0 &&
        (S.state.activeTool === 'point' || S.state.activeTool === 'select')) {
      S.state.intersections.forEach(function (inter) {
        const pr = M.projectStereo(inter.vec);
        if (!pr.upper && !showLower) return;
        const sc = self.paperToScreen(pr.x, pr.y);
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = pr.upper ? 'rgba(217, 72, 15, 0.25)' : 'rgba(100, 116, 139, 0.2)';
        ctx.strokeStyle = pr.upper ? '#d9480f' : '#64748b';
        ctx.lineWidth = 1;
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
        ctx.restore();
      });
    }

    // 6. Points (Poles)
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'point') return;
      const v = S.getPointVec(obj);
      const pr = M.projectStereo(v);
      const sc = self.paperToScreen(pr.x, pr.y);
      const isSel = obj.id === selectedId;
      const isHover = obj.id === hoverId;
      const isPicked = S.state.toolState.pickedIds.indexOf(obj.id) !== -1 ||
                       (S.state.activeTool === 'smallCircle' && S.state.toolState.smallCircleCenterId === obj.id);

      // Reserve small box around the marker dot itself
      self._labelBoxes.push({ x1: sc.x - 10, y1: sc.y - 10, x2: sc.x + 10, y2: sc.y + 10 });

      // Selection / picked halo
      if (isSel || isHover || isPicked) {
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, isSel || isPicked ? 11 : 9, 0, Math.PI * 2);
        ctx.fillStyle = obj.color + '26';
        ctx.fill();
        if (isPicked) {
          ctx.strokeStyle = obj.color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 2]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Face ring accent if showFace
      if (obj.showFace) {
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 8.5, 0, Math.PI * 2);
        ctx.strokeStyle = obj.color;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Point marker: filled dot for upper hemisphere (rho <= 90°), hollow circle for lower hemisphere (rho > 90°)
      const r = isSel ? 5.6 : 4.8;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, r, 0, Math.PI * 2);
      if (pr.upper) {
        ctx.fillStyle = obj.color;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = obj.color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Label placement: rim points tuck cleanly just inside the rim so outer degree ticks (0°, 90°) stay unobstructed!
      const dist = Math.hypot(pr.x, pr.y);
      let lx = sc.x + 9;
      let ly = sc.y - 9;
      let align = 'left';
      let baseline = 'bottom';
      if (dist > 0.9) {
        const net = M.paperToNet(pr.x, pr.y, S.state.paperAngle);
        const len = Math.hypot(net.x, net.y) || 1;
        lx = sc.x - (net.x / len) * 13;
        ly = sc.y + (net.y / len) * 13;
        align = Math.abs(net.x) < 0.25 ? 'center' : (net.x > 0 ? 'right' : 'left');
        baseline = Math.abs(net.y) < 0.25 ? 'middle' : (net.y > 0 ? 'top' : 'bottom');
      }
      self._drawLabel(S.getPointCanvasLabel(obj), lx, ly, obj.color, align, baseline, null, true);
    });

    // 7. Place curve labels last so they dodge all points, point labels, and angle badges!
    deferredCurveLabels.forEach(function (item) {
      self._placeCurveLabel(item.seg, item.name, item.color, item.fracs);
    });
  };

  Wulff2D.prototype._drawToolOverlay = function () {
    const ctx = this.ctx;
    const tool = S.state.activeTool;
    const ts = S.state.toolState;
    const hover = this.hoverInfo;

    // Step-by-step Point Plotting Overlay (matches the photo's phi -> rho tracing-paper workflow!)
    if (tool === 'point' && S.state.pointInputMode === 'step') {
      if (ts.step === 'phi') {
        const previewPhi = (hover && hover.phi !== undefined) ? hover.phi : ts.pendingPhi;
        if (previewPhi !== null && previewPhi !== undefined) {
          const rad = previewPhi * M.DEG2RAD;
          const px = Math.cos(rad);
          const py = -Math.sin(rad);
          const scRim = this.paperToScreen(px, py);

          // Radial dashed guide line
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(this.cx, this.cy);
          ctx.lineTo(scRim.x, scRim.y);
          ctx.strokeStyle = 'rgba(59, 91, 219, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();

          // Rim marker
          ctx.beginPath();
          ctx.arc(scRim.x, scRim.y, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = '#3b5bdb';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();

          this._drawLabel('φ = ' + previewPhi.toFixed(1) + '°', scRim.x + 10, scRim.y - 10, '#3b5bdb', 'left', 'bottom');
        }
      } else if (ts.step === 'rho' && ts.pendingPhi !== null) {
        const rad = ts.pendingPhi * M.DEG2RAD;
        const pxRim = Math.cos(rad);
        const pyRim = -Math.sin(rad);
        const scRim = this.paperToScreen(pxRim, pyRim);

        // Locked azimuth line
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(this.cx, this.cy);
        ctx.lineTo(scRim.x, scRim.y);
        ctx.strokeStyle = '#3b5bdb';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.restore();

        // Rim anchor dot
        ctx.beginPath();
        ctx.arc(scRim.x, scRim.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#3b5bdb';
        ctx.fill();

        // Pending rho marker along radial line
        const rho = ts.pendingRho;
        const v = M.phiRhoToVec(ts.pendingPhi, rho);
        const pr = M.projectStereo(v);
        const scPt = this.paperToScreen(pr.x, pr.y);

        ctx.beginPath();
        ctx.arc(scPt.x, scPt.y, 6, 0, Math.PI * 2);
        if (pr.upper) {
          ctx.fillStyle = '#3b5bdb';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#3b5bdb';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        this._drawLabel(
          'φ ' + ts.pendingPhi.toFixed(1) + '° · ρ ' + rho.toFixed(1) + '°',
          scPt.x + 10, scPt.y - 10, '#3b5bdb', 'left', 'bottom'
        );
      }
    }

    // Direct Point Plotting / Intersection Snap preview
    if (tool === 'point' && S.state.pointInputMode === 'direct' && hover && hover.inCircle) {
      const v = hover.snapIntersection
        ? hover.snapIntersection.vec
        : M.phiRhoToVec(hover.phi, hover.rho);
      const pr = M.projectStereo(v);
      const sc = this.paperToScreen(pr.x, pr.y);

      ctx.beginPath();
      ctx.arc(sc.x, sc.y, hover.snapIntersection ? 8 : 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = hover.snapIntersection ? '#d9480f' : '#3b5bdb';
      ctx.lineWidth = 2;
      ctx.stroke();

      const label = (hover.snapIntersection ? '✦ ' : '') +
        'φ ' + hover.phi.toFixed(1) + '° · ρ ' + hover.rho.toFixed(1) + '°';
      this._drawLabel(label, sc.x + 10, sc.y - 10, hover.snapIntersection ? '#d9480f' : '#3b5bdb', 'left', 'bottom');
    }
  };

  Wulff2D.prototype._roundRect = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Hit-testing points and great circles in screen pixels
  Wulff2D.prototype.hitTestPoint = function (sx, sy, threshold) {
    const thresh = threshold || 14;
    let best = null;
    let bestD = thresh;
    const self = this;
    S.state.objects.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'point') return;
      const v = S.getPointVec(obj);
      const pr = M.projectStereo(v);
      const sc = self.paperToScreen(pr.x, pr.y);
      const d = Math.hypot(sc.x - sx, sc.y - sy);
      if (d < bestD) {
        bestD = d;
        best = obj;
      }
    });
    return best;
  };

  Wulff2D.prototype.hitTestCurve = function (sx, sy, threshold) {
    const thresh = threshold || 10;
    let best = null;
    let bestD = thresh;
    const self = this;
    S.state.objects.forEach(function (obj) {
      if (obj.visible === false) return;
      let segs = [];
      if (obj.type === 'greatCircle') {
        const n = S.getGreatCircleNormal(obj);
        if (n) {
          const gc = M.sampleGreatCircle(n, 100);
          segs = gc.upper.map(function (s) { return { pts: s, upper: true }; });
          if (S.state.showLowerHemisphere) {
            segs = segs.concat(gc.lower.map(function (s) { return { pts: s, upper: false }; }));
          }
        }
      } else if (obj.type === 'smallCircle') {
        const c = S.getSmallCircleCenter(obj);
        if (c) {
          const scData = M.sampleSmallCircle(c, obj.angle, 100);
          segs = scData.upper.map(function (s) { return { pts: s, upper: true }; });
          if (S.state.showLowerHemisphere) {
            segs = segs.concat(scData.lower.map(function (s) { return { pts: s, upper: false }; }));
          }
        }
      }
      segs.forEach(function (seg) {
        for (let i = 0; i < seg.pts.length; i++) {
          const p = seg.pts[i];
          const denom = seg.upper ? (1 + Math.max(0, p.w)) : (1 - Math.min(0, p.w));
          const sc = self.paperToScreen(p.u / denom, p.v / denom);
          const d = Math.hypot(sc.x - sx, sc.y - sy);
          if (d < bestD) {
            bestD = d;
            best = obj;
          }
        }
      });
    });
    return best;
  };

  Wulff2D.prototype.hitTestIntersection = function (sx, sy, threshold) {
    if (!S.state.snapIntersections) return null;
    const thresh = threshold || 13;
    let best = null;
    let bestD = thresh;
    const self = this;
    S.state.intersections.forEach(function (inter) {
      const pr = M.projectStereo(inter.vec);
      if (!pr.upper && !S.state.showLowerHemisphere) return;
      const sc = self.paperToScreen(pr.x, pr.y);
      const d = Math.hypot(sc.x - sx, sc.y - sy);
      if (d < bestD) {
        bestD = d;
        best = inter;
      }
    });
    return best;
  };

  Wulff2D.prototype._getLocalPos = function (e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  Wulff2D.prototype._bindEvents = function () {
    const self = this;
    const canvas = this.canvas;

    canvas.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    canvas.addEventListener('mousedown', function (e) {
      const pos = self._getLocalPos(e);

      // Right mouse button -> rotate tracing paper!
      if (e.button === 2) {
        self.isRotatingPaper = true;
        self.rotateStartMouseAngle = Math.atan2(pos.y - self.cy, pos.x - self.cx) * M.RAD2DEG;
        self.rotateStartPaperAngle = S.state.paperAngle;
        canvas.style.cursor = 'grabbing';
        e.preventDefault();
        return;
      }

      // Middle button or Shift+left -> pan
      if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
        self.isPanning = true;
        self.panStartX = pos.x;
        self.panStartY = pos.y;
        self.panOriginX = self.panX;
        self.panOriginY = self.panY;
        canvas.style.cursor = 'move';
        e.preventDefault();
        return;
      }

      if (e.button !== 0) return;

      const tool = S.state.activeTool;

      if (tool === 'select') {
        const pt = self.hitTestPoint(pos.x, pos.y);
        if (pt) {
          S.state.selectedId = pt.id;
          self.draggingPointId = pt.id;
          self.dragPushedHistory = false;
          S.emit('select');
          return;
        }
        const curve = self.hitTestCurve(pos.x, pos.y);
        if (curve) {
          S.state.selectedId = curve.id;
          S.emit('select');
          return;
        }
        S.state.selectedId = null;
        S.emit('select');
        return;
      }

      if (tool === 'point') {
        self._handlePointClick(pos.x, pos.y);
        return;
      }

      if (tool === 'greatCircle' || tool === 'angle' || tool === 'zoneAxis' ||
          tool === 'smallCircle' || tool === 'face' || tool === 'antipole') {
        const pt = self.hitTestPoint(pos.x, pos.y);
        const curve = !pt ? self.hitTestCurve(pos.x, pos.y) : null;
        if (self.cb.onObjectPick) {
          self.cb.onObjectPick(pt || curve);
        }
      }
    });

    window.addEventListener('mousemove', function (e) {
      const pos = self._getLocalPos(e);

      if (self.isRotatingPaper) {
        const curAng = Math.atan2(pos.y - self.cy, pos.x - self.cx) * M.RAD2DEG;
        const delta = curAng - self.rotateStartMouseAngle;
        S.setPaperAngle(self.rotateStartPaperAngle + delta);
        return;
      }

      if (self.isPanning) {
        self.panX = self.panOriginX + (pos.x - self.panStartX);
        self.panY = self.panOriginY + (pos.y - self.panStartY);
        self.render();
        return;
      }

      if (self.draggingPointId) {
        const pt = S.getObjectById(self.draggingPointId);
        if (pt) {
          if (!self.dragPushedHistory) {
            S.pushHistory();
            self.dragPushedHistory = true;
          }
          const upper = pt.rho <= 90;
          const paper = self.screenToPaper(pos.x, pos.y);
          const v = M.unprojectStereo(paper.x, paper.y, upper);
          const pr = M.vecToPhiRho(v);
          S.updateObject(pt.id, { phi: pr.phi, rho: pr.rho }, true);
        }
        return;
      }

      // Hover feedback only when pointer is inside canvas
      if (pos.x < 0 || pos.y < 0 || pos.x > self.width || pos.y > self.height) {
        if (self.hoverInfo) {
          self.hoverInfo = null;
          self.render();
          if (self.cb.onCursorReadout) self.cb.onCursorReadout(null);
        }
        return;
      }

      self._updateHover(pos.x, pos.y);
    });

    window.addEventListener('mouseup', function () {
      if (self.isRotatingPaper) {
        self.isRotatingPaper = false;
        canvas.style.cursor = 'crosshair';
      }
      if (self.isPanning) {
        self.isPanning = false;
        canvas.style.cursor = 'crosshair';
      }
      if (self.draggingPointId) {
        self.draggingPointId = null;
        self.dragPushedHistory = false;
      }
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      self.zoom = M.clamp(self.zoom * factor, 0.7, 3.2);
      self.render();
    }, { passive: false });

    canvas.addEventListener('dblclick', function () {
      if (self.zoom !== 1.0 || self.panX !== 0 || self.panY !== 0) {
        self.resetView();
      }
    });
  };

  Wulff2D.prototype._updateHover = function (sx, sy) {
    const paper = this.screenToPaper(sx, sy);
    const r = Math.hypot(paper.x, paper.y);
    const inCircle = r <= 1.15;
    const upper = S.state.toolState.pendingUpper;
    const v = M.unprojectStereo(paper.x, paper.y, upper);
    const pr = M.vecToPhiRho(v);

    const tool = S.state.activeTool;
    let hitObj = this.hitTestPoint(sx, sy);
    if (!hitObj && (tool === 'select' || tool === 'zoneAxis')) {
      hitObj = this.hitTestCurve(sx, sy);
    }

    let snapInter = null;
    if (tool === 'point' && S.state.pointInputMode === 'direct') {
      snapInter = this.hitTestIntersection(sx, sy);
    }

    // In step mode -> rho step, project cursor onto the locked phi ray!
    if (tool === 'point' && S.state.pointInputMode === 'step' && S.state.toolState.step === 'rho' && S.state.toolState.pendingPhi !== null) {
      const rad = S.state.toolState.pendingPhi * M.DEG2RAD;
      const dirX = Math.cos(rad);
      const dirY = -Math.sin(rad);
      const proj = M.clamp(paper.x * dirX + paper.y * dirY, 0, 1);
      const rhoHalf = Math.atan(proj) * M.RAD2DEG;
      S.state.toolState.pendingRho = upper ? (2 * rhoHalf) : (180 - 2 * rhoHalf);
    }

    this.hoverInfo = {
      id: hitObj ? hitObj.id : null,
      inCircle: inCircle,
      paperX: paper.x,
      paperY: paper.y,
      phi: snapInter ? snapInter.phi : pr.phi,
      rho: snapInter ? snapInter.rho : pr.rho,
      snapIntersection: snapInter
    };

    if (hitObj) {
      this.canvas.style.cursor = tool === 'select' ? 'grab' : 'pointer';
    } else if (tool === 'point') {
      this.canvas.style.cursor = 'crosshair';
    } else {
      this.canvas.style.cursor = 'default';
    }

    if (this.cb.onCursorReadout) {
      this.cb.onCursorReadout(inCircle ? { phi: this.hoverInfo.phi, rho: this.hoverInfo.rho, snap: !!snapInter } : null);
    }
    this.render();
  };

  Wulff2D.prototype._handlePointClick = function (sx, sy) {
    const ts = S.state.toolState;
    const paper = this.screenToPaper(sx, sy);
    const r = Math.hypot(paper.x, paper.y);
    if (r > 1.2) return;

    if (S.state.pointInputMode === 'direct') {
      const snapInter = this.hitTestIntersection(sx, sy);
      if (snapInter) {
        S.addPoint({ phi: snapInter.phi, rho: snapInter.rho });
      } else {
        const v = M.unprojectStereo(paper.x, paper.y, ts.pendingUpper);
        const pr = M.vecToPhiRho(v);
        S.addPoint({ phi: pr.phi, rho: pr.rho });
      }
      return;
    }

    // Step-by-step tracing paper workflow: Step 1 (phi) -> Step 2 (rho)
    if (ts.step === 'phi') {
      let phi = 0;
      if (r > 0.02) {
        phi = M.wrapPhi(Math.atan2(-paper.y, paper.x) * M.RAD2DEG);
      }
      ts.pendingPhi = Math.round(phi * 2) / 2; // Snap neatly to 0.5°
      ts.step = 'rho';
      ts.pendingRho = ts.pendingUpper ? 45 : 135;
      S.emit('toolStep');
    } else if (ts.step === 'rho' && ts.pendingPhi !== null) {
      const rad = ts.pendingPhi * M.DEG2RAD;
      const dirX = Math.cos(rad);
      const dirY = -Math.sin(rad);
      const proj = M.clamp(paper.x * dirX + paper.y * dirY, 0, 1);
      const rhoHalf = Math.atan(proj) * M.RAD2DEG;
      const rho = ts.pendingUpper ? (2 * rhoHalf) : (180 - 2 * rhoHalf);
      const finalPhi = ts.pendingPhi;
      const finalRho = Math.round(rho * 2) / 2;
      ts.step = 'phi';
      ts.pendingPhi = null;
      S.addPoint({ phi: finalPhi, rho: finalRho });
    }
  };

  Wulff2D.prototype.exportPNG = function () {
    // Render on a clean white background so exported PNG looks sharp everywhere
    const out = document.createElement('canvas');
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(this.canvas, 0, 0);
    return out.toDataURL('image/png');
  };

  global.Wulff2D = Wulff2D;
})(window);
