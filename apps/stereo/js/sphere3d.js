// Interactive 3D Stereographic Projection Sphere Renderer (Zero-dependency Canvas 3D)
(function (global) {
  'use strict';

  const M = global.StereoMath;
  const S = global.StereoState;

  function Sphere3D(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Orbit camera state
    this.yaw = -28;   // degrees around +c (w)
    this.pitch = 26;  // degrees elevation above equatorial plane
    this.zoom = 1.0;
    this.camDist = 4.6;

    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;

    this._bindEvents();
    this.resize();
  }

  Sphere3D.prototype.resize = function () {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.baseR = Math.max(70, Math.min(w, h) * 0.365);
    this.render();
  };

  Sphere3D.prototype.setPresetView = function (preset) {
    if (preset === 'iso') {
      this.yaw = -28;
      this.pitch = 26;
      this.zoom = 1.0;
    } else if (preset === 'top') {
      this.yaw = 0;
      this.pitch = 89.5;
      this.zoom = 1.0;
    } else if (preset === 'front') {
      this.yaw = 0;
      this.pitch = 6;
      this.zoom = 1.0;
    } else if (preset === 'side') {
      this.yaw = -90;
      this.pitch = 6;
      this.zoom = 1.0;
    }
    this.render();
  };

  Sphere3D.prototype._computeBasis = function () {
    const th = this.pitch * M.DEG2RAD;
    const ps = this.yaw * M.DEG2RAD;
    const ct = Math.cos(th), st = Math.sin(th);
    const cp = Math.cos(ps), sp = Math.sin(ps);

    function rotZ(v) {
      return {
        u: v.u * cp - v.v * sp,
        v: v.u * sp + v.v * cp,
        w: v.w
      };
    }

    this.camR = rotZ({ u: 1, v: 0, w: 0 });
    this.camU = rotZ({ u: 0, v: st, w: ct });
    this.camF = rotZ({ u: 0, v: -ct, w: st });
  };

  Sphere3D.prototype.project3D = function (p) {
    const xc = M.dot(p, this.camR);
    const yc = M.dot(p, this.camU);
    const zc = M.dot(p, this.camF);
    const D = this.camDist;
    const scale = D / Math.max(0.5, D - zc);
    const R = this.baseR * this.zoom;
    return {
      x: this.width / 2 + xc * scale * R,
      y: this.height / 2 - yc * scale * R,
      z: zc,
      scale: scale
    };
  };

  Sphere3D.prototype._drawLabel = function (text, x, y, color, align, baseline, font) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = font || '600 11.5px "Inter", "Noto Sans TC", system-ui, sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || '#1e293b';
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  // Draw a 3D polyline with automatic depth split (front vs back of sphere)
  Sphere3D.prototype._drawCurve3D = function (pts, color, frontWidth, backAlpha, forceDashBack) {
    if (!pts || pts.length < 2) return;
    const ctx = this.ctx;
    const proj = pts.map(this.project3D.bind(this));
    const horizonZ = 1 / this.camDist;

    // Back segments first
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = backAlpha !== undefined ? backAlpha : 0.25;
    ctx.lineWidth = Math.max(0.9, frontWidth * 0.72);
    if (forceDashBack !== false) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < proj.length; i++) {
      if (proj[i].z < horizonZ) {
        if (!penDown) {
          ctx.moveTo(proj[i].x, proj[i].y);
          penDown = true;
        } else {
          ctx.lineTo(proj[i].x, proj[i].y);
        }
      } else {
        if (penDown) {
          ctx.lineTo(proj[i].x, proj[i].y);
          penDown = false;
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // Front segments
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = frontWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    penDown = false;
    for (let i = 0; i < proj.length; i++) {
      if (proj[i].z >= horizonZ) {
        if (!penDown) {
          ctx.moveTo(proj[i].x, proj[i].y);
          penDown = true;
        } else {
          ctx.lineTo(proj[i].x, proj[i].y);
        }
      } else {
        if (penDown) {
          ctx.lineTo(proj[i].x, proj[i].y);
          penDown = false;
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  // Draw a curve flat on the equatorial plane w = 0
  Sphere3D.prototype._drawEquatorialCurve = function (pts3d, isUpper, color, lineWidth, dashed) {
    if (!pts3d || pts3d.length < 2) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < pts3d.length; i++) {
      const p = pts3d[i];
      const denom = isUpper ? (1 + Math.max(0, p.w)) : (1 - Math.min(0, p.w));
      const eq = { u: p.u / denom, v: p.v / denom, w: 0 };
      const sc = this.project3D(eq);
      if (i === 0) ctx.moveTo(sc.x, sc.y);
      else ctx.lineTo(sc.x, sc.y);
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.restore();
  };

  Sphere3D.prototype.render = function () {
    const ctx = this.ctx;
    if (!ctx || !this.width || !this.height) return;

    this._computeBasis();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const cx = this.width / 2;
    const cy = this.height / 2;
    const R = this.baseR * this.zoom;
    const D = this.camDist;
    const silR = R * (D / Math.sqrt(D * D - 1));

    // 1. Subtle glass sphere backdrop gradient
    const grad = ctx.createRadialGradient(
      cx - silR * 0.28, cy - silR * 0.28, silR * 0.08,
      cx, cy, silR
    );
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.75, 'rgba(241, 245, 249, 0.72)');
    grad.addColorStop(1, 'rgba(203, 213, 225, 0.55)');
    ctx.beginPath();
    ctx.arc(cx, cy, silR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // 2. Faint wireframe parallels & meridians on sphere
    this._drawSphereWireframe();

    // 3. Equatorial projection plane (translucent disk at w = 0)
    this._drawEquatorialPlane();

    // 4. 3D Crystal Face Planes (central discs perpendicular to poles with showFace = true)
    this._drawCrystalFacePlanes();

    // 5. Crystallographic axes (+a, +b, +c) and South/North projection poles
    this._drawAxesAndPoles();

    // 6. Plotted Great Circles, Small Circles, Angles on both sphere & equatorial plane
    this._drawObjects3D();

    // 7. Outer crisp sphere silhouette border
    ctx.beginPath();
    ctx.arc(cx, cy, silR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };

  Sphere3D.prototype._drawSphereWireframe = function () {
    // Latitude circles at +-30°, +-60°
    const lats = [-60, -30, 30, 60];
    for (let li = 0; li < lats.length; li++) {
      const rad = lats[li] * M.DEG2RAD;
      const w = Math.sin(rad);
      const r = Math.cos(rad);
      const pts = [];
      for (let i = 0; i <= 72; i++) {
        const a = (2 * Math.PI * i) / 72;
        pts.push({ u: r * Math.cos(a), v: r * Math.sin(a), w: w });
      }
      this._drawCurve3D(pts, 'rgba(148, 163, 184, 0.42)', 0.85, 0.14, false);
    }

    // Longitude meridians every 45°
    for (let deg = 0; deg < 180; deg += 45) {
      const a = deg * M.DEG2RAD;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [];
      for (let i = 0; i <= 72; i++) {
        const t = (2 * Math.PI * i) / 72;
        pts.push({ u: ca * Math.cos(t), v: sa * Math.cos(t), w: Math.sin(t) });
      }
      this._drawCurve3D(pts, 'rgba(148, 163, 184, 0.42)', 0.85, 0.14, false);
    }
  };

  Sphere3D.prototype._drawEquatorialPlane = function () {
    const ctx = this.ctx;
    const eqPts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (2 * Math.PI * i) / 96;
      eqPts.push({ u: Math.cos(a), v: Math.sin(a), w: 0 });
    }
    const proj = eqPts.map(this.project3D.bind(this));

    // Translucent equatorial disk fill
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < proj.length; i++) {
      if (i === 0) ctx.moveTo(proj[i].x, proj[i].y);
      else ctx.lineTo(proj[i].x, proj[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(219, 234, 254, 0.34)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Subtle crosshairs on the equatorial disk (+b/-b and +a/-a)
    const pB1 = this.project3D({ u: -1, v: 0, w: 0 });
    const pB2 = this.project3D({ u: 1, v: 0, w: 0 });
    const pA1 = this.project3D({ u: 0, v: -1, w: 0 });
    const pA2 = this.project3D({ u: 0, v: 1, w: 0 });
    ctx.save();
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pB1.x, pB1.y); ctx.lineTo(pB2.x, pB2.y);
    ctx.moveTo(pA1.x, pA1.y); ctx.lineTo(pA2.x, pA2.y);
    ctx.stroke();
    ctx.restore();
  };

  Sphere3D.prototype._drawCrystalFacePlanes = function () {
    const ctx = this.ctx;
    const self = this;
    const faceObjs = S.state.objects.filter(function (o) {
      return o.visible !== false && o.type === 'point' && o.showFace;
    });
    if (faceObjs.length === 0) return;

    faceObjs.forEach(function (obj) {
      const n = S.getPointVec(obj);
      const basis = M.orthoBasis(n);
      const rad = 0.52;
      const poly = [];
      const sides = 36;
      for (let i = 0; i <= sides; i++) {
        const t = (2 * Math.PI * i) / sides;
        const p = M.add(
          M.scale(basis.e1, Math.cos(t) * rad),
          M.scale(basis.e2, Math.sin(t) * rad)
        );
        poly.push(self.project3D(p));
      }

      // Draw translucent crystal plane passing through origin
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < poly.length; i++) {
        if (i === 0) ctx.moveTo(poly[i].x, poly[i].y);
        else ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = obj.color + '33';
      ctx.fill();
      ctx.strokeStyle = obj.color + 'cc';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // Draw great circle where this face plane cuts the sphere
      const gc = M.sampleGreatCircle(n, 96);
      gc.upper.forEach(function (seg) { self._drawCurve3D(seg, obj.color + '88', 1.2, 0.22, true); });
      gc.lower.forEach(function (seg) { self._drawCurve3D(seg, obj.color + '66', 1.0, 0.16, true); });

      // Normal vector from center to pole on sphere
      const o2 = self.project3D({ u: 0, v: 0, w: 0 });
      const p2 = self.project3D(n);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(o2.x, o2.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = obj.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    });
  };

  Sphere3D.prototype._drawAxesAndPoles = function () {
    const ctx = this.ctx;
    const origin = this.project3D({ u: 0, v: 0, w: 0 });
    const axes = [
      { vec: { u: 0, v: -1.24, w: 0 }, label: '+a', color: '#c92a2a' },
      { vec: { u: 1.24, v: 0, w: 0 }, label: '+b', color: '#3b5bdb' },
      { vec: { u: 0, v: 0, w: 1.24 }, label: '+c', color: '#2b8a3e' }
    ];

    axes.forEach(function (ax) {
      const tip = this.project3D(ax.vec);
      const dx = tip.x - origin.x;
      const dy = tip.y - origin.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.strokeStyle = ax.color + 'aa';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Small arrowhead at tip
      ctx.fillStyle = ax.color + 'cc';
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - ux * 6 - uy * 3, tip.y - uy * 6 + ux * 3);
      ctx.lineTo(tip.x - ux * 6 + uy * 3, tip.y - uy * 6 - ux * 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      this._drawLabel(
        ax.label,
        tip.x + ux * 10,
        tip.y + uy * 10,
        ax.color,
        'center',
        'middle',
        '700 11px "Inter", sans-serif'
      );
    }, this);

    // North (N) and South (S) projection centers
    const north = this.project3D({ u: 0, v: 0, w: 1 });
    const south = this.project3D({ u: 0, v: 0, w: -1 });

    // South Pole (projection center for upper hemisphere)
    ctx.save();
    ctx.beginPath();
    ctx.arc(south.x, south.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
    this._drawLabel('S', south.x + 8, south.y + 4, '#475569', 'left', 'top', '700 11px "Inter", sans-serif');

    // North Pole
    ctx.save();
    ctx.beginPath();
    ctx.arc(north.x, north.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.restore();
    this._drawLabel('N', north.x - 9, north.y - 6, '#64748b', 'right', 'bottom', '600 10px "Inter", sans-serif');
  };

  Sphere3D.prototype._drawObjects3D = function () {
    const ctx = this.ctx;
    const objs = S.state.objects;
    const selectedId = S.state.selectedId;
    const showRays = S.state.showRays3D;
    const showLower = S.state.showLowerHemisphere;
    const self = this;

    // 1. Great Circles
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'greatCircle') return;
      const n = S.getGreatCircleNormal(obj);
      if (!n) return;
      const isSel = obj.id === selectedId;
      const gc = M.sampleGreatCircle(n, 120);
      gc.upper.forEach(function (seg) {
        self._drawCurve3D(seg, obj.color, isSel ? 2.6 : 1.9, 0.3, true);
        self._drawEquatorialCurve(seg, true, obj.color, isSel ? 1.8 : 1.2, false);
      });
      if (showLower) {
        gc.lower.forEach(function (seg) {
          self._drawCurve3D(seg, obj.color, isSel ? 1.8 : 1.3, 0.2, true);
          self._drawEquatorialCurve(seg, false, obj.color, 1.0, true);
        });
      }
    });

    // 2. Small Circles
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'smallCircle') return;
      const c = S.getSmallCircleCenter(obj);
      if (!c) return;
      const isSel = obj.id === selectedId;
      const scData = M.sampleSmallCircle(c, obj.angle, 120);
      scData.upper.forEach(function (seg) {
        self._drawCurve3D(seg, obj.color, isSel ? 2.4 : 1.7, 0.3, true);
        self._drawEquatorialCurve(seg, true, obj.color, isSel ? 1.6 : 1.1, false);
      });
      if (showLower) {
        scData.lower.forEach(function (seg) {
          self._drawCurve3D(seg, obj.color, isSel ? 1.7 : 1.2, 0.2, true);
          self._drawEquatorialCurve(seg, false, obj.color, 0.9, true);
        });
      }
    });

    // 3. Angle Measurements
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'angle') return;
      if (!obj.pointIds || obj.pointIds.length !== 2) return;
      const p1 = S.getObjectById(obj.pointIds[0]);
      const p2 = S.getObjectById(obj.pointIds[1]);
      if (!p1 || !p2) return;
      const v1 = S.getPointVec(p1);
      const v2 = S.getPointVec(p2);
      const arc = M.sampleShortestArc(v1, v2, 48);
      self._drawCurve3D(arc, obj.color, 2.5, 0.35, true);
      const mid = self.project3D(arc[Math.floor(arc.length / 2)]);
      self._drawLabel(M.angleBetween(v1, v2).toFixed(1) + '°', mid.x + 6, mid.y - 6, obj.color, 'left', 'bottom', '700 11px "Inter", sans-serif');
    });

    // 4. Points: draw projection rays, equatorial markers, and 3D sphere markers (depth-sorted!)
    const pointItems = [];
    objs.forEach(function (obj) {
      if (obj.visible === false || obj.type !== 'point') return;
      const v = S.getPointVec(obj);
      const pr = M.projectStereo(v);
      const eqVec = { u: pr.x, v: pr.y, w: 0 };
      const pSphere = self.project3D(v);
      const pEq = self.project3D(eqVec);
      pointItems.push({ obj: obj, v: v, upper: pr.upper, pSphere: pSphere, pEq: pEq });
    });

    // Sort back-to-front by sphere z
    pointItems.sort(function (a, b) { return a.pSphere.z - b.pSphere.z; });

    const southProj = this.project3D({ u: 0, v: 0, w: -1 });
    const northProj = this.project3D({ u: 0, v: 0, w: 1 });

    pointItems.forEach(function (item) {
      const obj = item.obj;
      const isSel = obj.id === selectedId;
      const poleAnchor = item.upper ? southProj : northProj;

      // Projection ray from S (upper) or N (lower) through equatorial point to sphere point
      if (showRays) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(poleAnchor.x, poleAnchor.y);
        ctx.lineTo(item.pSphere.x, item.pSphere.y);
        ctx.strokeStyle = obj.color;
        ctx.globalAlpha = isSel ? 0.65 : 0.28;
        ctx.lineWidth = isSel ? 1.5 : 1.0;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.restore();
      }

      // Projected point on the equatorial plane
      ctx.save();
      ctx.beginPath();
      ctx.arc(item.pEq.x, item.pEq.y, isSel ? 4.2 : 3.2, 0, Math.PI * 2);
      if (item.upper) {
        ctx.fillStyle = obj.color;
        ctx.globalAlpha = 0.78;
        ctx.fill();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = obj.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // 3D Point on the sphere surface
      const front = item.pSphere.z >= (1 / self.camDist);
      ctx.save();
      ctx.globalAlpha = front ? 1.0 : 0.45;
      ctx.beginPath();
      ctx.arc(item.pSphere.x, item.pSphere.y, isSel ? 6 : 4.8, 0, Math.PI * 2);
      if (item.upper) {
        ctx.fillStyle = obj.color;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = obj.color;
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
      ctx.restore();

      const nearRightRim = item.pSphere.x > (self.width / 2 + self.baseR * self.zoom * 0.72);
      self._drawLabel(
        S.getPointCanvasLabel(obj),
        nearRightRim ? item.pSphere.x - 8 : item.pSphere.x + 8,
        item.pSphere.y - 7,
        front ? obj.color : obj.color + 'aa',
        nearRightRim ? 'right' : 'left',
        'bottom'
      );
    });
  };

  Sphere3D.prototype._bindEvents = function () {
    const self = this;
    const canvas = this.canvas;

    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      self.isDragging = true;
      self.lastX = e.clientX;
      self.lastY = e.clientY;
      canvas.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', function (e) {
      if (!self.isDragging) return;
      const dx = e.clientX - self.lastX;
      const dy = e.clientY - self.lastY;
      self.lastX = e.clientX;
      self.lastY = e.clientY;
      self.yaw = M.wrapAngle180(self.yaw + dx * 0.55);
      self.pitch = M.clamp(self.pitch + dy * 0.55, -89.5, 89.5);
      self.render();
    });

    window.addEventListener('mouseup', function () {
      if (self.isDragging) {
        self.isDragging = false;
        canvas.style.cursor = 'grab';
      }
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
      self.zoom = M.clamp(self.zoom * factor, 0.65, 2.2);
      self.render();
    }, { passive: false });
  };

  global.Sphere3D = Sphere3D;
})(window);
