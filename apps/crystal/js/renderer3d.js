/**
 * renderer3d.js
 * High-DPI interactive 3D Canvas renderer for crystallographic wooden blocks & mineral crystals.
 * Supports quaternion trackball, wooden/mineral/wireframe materials, mirror-plane surface slicing,
 * 3D symmetry axis rods with standard crystallographic badges, tabletop flat-lay mode,
 * face picking, interfacial angle goniometer, and live rotation/rotoinversion/mirror/inversion animations.
 */
(function (global) {
  'use strict';

  const { Vec3, Mat3, Quat, formatMillerHTML } = global.Math3D;

  // Symmetry visual palette
  const SYM_COLORS = {
    A6: '#e63946',
    '-A6': '#d63384',
    A4: '#2563eb',
    '-A4': '#7c3aed',
    A3: '#059669',
    '-A3': '#0d9488',
    A2: '#d97706',
    m: '#06b6d4',
    i: '#f43f5e',
  };

  // Distinct subtle tints for multi-form identification when enabled
  const FORM_TINTS = [
    [224, 192, 146], // warm beech
    [206, 170, 124], // deeper oak
    [235, 208, 168], // pale birch
    [194, 155, 112], // walnut light
    [216, 184, 142], // maple
    [186, 150, 115], // cedar
  ];

  // Camera coordinate convention:
  // World coordinates: x right-forward, y right, z up.
  // We map world -> screen via a view quaternion qView:
  // In view space: +vx is right on screen, +vy is up on screen, +vz is toward viewer!
  // Default camera looks from front-right-top so +c (z) points UP on screen, +a (x) points front-left, +b (y) points right.
  function defaultCameraQuat() {
    // Base transform maps crystal (+x,+y,+z) to view space where +z is up (+vy), +y is right (+vx), +x is toward camera (+vz)
    // Wait: matrix M0: vx = y, vy = z, vz = x  => det = +1!
    // Let's compose with a gentle elevation tilt and azimuth rotation.
    const qBase = [0.5, -0.5, -0.5, -0.5]; // maps (1,0,0)->(0,0,1), (0,1,0)->(1,0,0), (0,0,1)->(0,1,0)
    const qYaw = Quat.fromAxisAngle([0, 1, 0], -0.46);
    const qPitch = Quat.fromAxisAngle([1, 0, 0], 0.34);
    return Quat.norm(Quat.mul(qPitch, Quat.mul(qYaw, qBase)));
  }

  class CrystalViewport {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.options = options;

      this.model = null;
      this.qView = defaultCameraQuat();
      this.zoom = options.zoom || 1.0;

      // Display toggles
      this.material = options.material || 'wood'; // 'wood' | 'mineral' | 'wireframe'
      this.showAxes = options.showAxes ?? true;
      this.showMirrors = options.showMirrors ?? false;
      this.showInversion = options.showInversion ?? true;
      this.showCrystAxes = options.showCrystAxes ?? false;
      this.showMiller = options.showMiller ?? false;
      this.showFormColors = options.showFormColors ?? false;
      this.showTable = options.showTable ?? false;
      this.autoSpin = options.autoSpin ?? false;
      this.hideSymmetry = options.hideSymmetry ?? false; // For Quiz mode

      // Focus filters (when highlighting a specific symmetry element)
      this.focusedAxisId = null;
      this.focusedMirrorId = null;
      this.highlightInversionPairs = false;

      // Selection & goniometer
      this.selectedFaceId = null;
      this.secondFaceId = null;
      this.hoveredFaceId = null;
      this.goniometerMode = false;

      // Camera transition animation
      this.camAnim = null;

      // Symmetry operation animation (rotates/inverts crystal relative to ghost outline)
      this.symAnim = null;

      // Pointer drag state
      this.dragging = false;
      this.dragMoved = false;
      this.lastPtr = null;
      this.velX = 0;
      this.velY = 0;

      // Cached screen polygons for hit-testing
      this._hitFaces = [];

      // Callbacks
      this.onFaceSelect = options.onFaceSelect || null;
      this.onAngleMeasured = options.onAngleMeasured || null;
      this.onSymAnimEnd = options.onSymAnimEnd || null;

      this._bindEvents();
      this._rafId = null;
      this._lastTime = performance.now();
      this._resizeObserver = null;
      this._setupResize();
      this._startLoop();
    }

    _setupResize() {
      const resize = () => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
          this.canvas.width = Math.floor(w * dpr);
          this.canvas.height = Math.floor(h * dpr);
        }
        this.width = w;
        this.height = h;
        this.dpr = dpr;
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => {
          requestAnimationFrame(resize);
        });
        this._resizeObserver.observe(this.canvas);
      } else {
        window.addEventListener('resize', resize);
      }
    }

    _bindEvents() {
      const c = this.canvas;
      c.style.touchAction = 'none';

      c.addEventListener('pointerdown', (e) => {
        c.setPointerCapture(e.pointerId);
        this.dragging = true;
        this.dragMoved = false;
        this.camAnim = null;
        this.lastPtr = { x: e.clientX, y: e.clientY };
        this.velX = 0;
        this.velY = 0;
      });

      c.addEventListener('pointermove', (e) => {
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (this.dragging && this.lastPtr) {
          const dx = e.clientX - this.lastPtr.x;
          const dy = e.clientY - this.lastPtr.y;
          if (Math.hypot(dx, dy) > 2) this.dragMoved = true;
          this.lastPtr = { x: e.clientX, y: e.clientY };

          const sens = 0.0085;
          const qY = Quat.fromAxisAngle([0, 1, 0], dx * sens);
          const qX = Quat.fromAxisAngle([1, 0, 0], dy * sens);
          this.qView = Quat.norm(Quat.mul(qX, Quat.mul(qY, this.qView)));
          this.velX = dx * sens;
          this.velY = dy * sens;
        } else {
          // Hover hit-test
          const hit = this._pickFace(mx, my);
          this.hoveredFaceId = hit ? hit.id : null;
          c.style.cursor = hit ? 'pointer' : 'grab';
        }
      });

      c.addEventListener('pointerup', (e) => {
        if (!this.dragMoved) {
          const rect = c.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const hit = this._pickFace(mx, my);
          this._handleFaceClick(hit);
        }
        this.dragging = false;
        this.lastPtr = null;
      });

      c.addEventListener('pointercancel', () => {
        this.dragging = false;
        this.lastPtr = null;
      });

      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.92 : 1.08;
        this.zoom = Math.max(0.55, Math.min(2.1, this.zoom * factor));
      }, { passive: false });
    }

    _handleFaceClick(face) {
      if (!face) {
        this.selectedFaceId = null;
        this.secondFaceId = null;
        if (this.onFaceSelect) this.onFaceSelect(null, null);
        return;
      }
      if (this.goniometerMode) {
        if (this.selectedFaceId === null || this.secondFaceId !== null) {
          this.selectedFaceId = face.id;
          this.secondFaceId = null;
        } else if (this.selectedFaceId !== face.id) {
          this.secondFaceId = face.id;
          const f1 = this.model.poly.faces[this.selectedFaceId];
          const f2 = this.model.poly.faces[this.secondFaceId];
          if (f1 && f2 && this.onAngleMeasured) {
            const dot = Math.max(-1, Math.min(1, Vec3.dot(f1.normal, f2.normal)));
            const normalAngle = (Math.acos(dot) * 180) / Math.PI;
            const dihedral = 180 - normalAngle;
            this.onAngleMeasured({ f1, f2, normalAngle, dihedral });
          }
        }
      } else {
        this.selectedFaceId = this.selectedFaceId === face.id ? null : face.id;
        this.secondFaceId = null;
      }

      const sel = this.selectedFaceId !== null ? this.model.poly.faces[this.selectedFaceId] : null;
      const antipode = sel ? this.findAntipodalFace(sel) : null;
      if (this.onFaceSelect) this.onFaceSelect(sel, antipode);
    }

    findAntipodalFace(face) {
      if (!this.model || !face) return null;
      const negN = Vec3.neg(face.normal);
      for (const f of this.model.poly.faces) {
        if (f.id === face.id) continue;
        if (Vec3.dot(f.normal, negN) > 0.998 && Math.abs(f.area - face.area) < Math.max(0.03, face.area * 0.08)) {
          return f;
        }
      }
      return null;
    }

    _pickFace(mx, my) {
      // _hitFaces is sorted front-to-back
      for (let i = this._hitFaces.length - 1; i >= 0; i--) {
        const item = this._hitFaces[i];
        if (pointInPolygon(mx, my, item.pts2d)) {
          return item.face;
        }
      }
      return null;
    }

    setModel(model, resetCamera = false) {
      this.model = model;
      this.selectedFaceId = null;
      this.secondFaceId = null;
      this.hoveredFaceId = null;
      this.focusedAxisId = null;
      this.focusedMirrorId = null;
      this.highlightInversionPairs = false;
      this.symAnim = null;
      if (resetCamera) {
        this.resetCamera();
      }
    }

    resetCamera(random = false) {
      const target = random ? Quat.random() : defaultCameraQuat();
      this.camAnim = {
        from: Quat.norm(this.qView),
        to: target,
        start: performance.now(),
        duration: 420,
      };
      this.zoom = 1.0;
    }

    /**
     * Smoothly align view to look slightly tilted down a given world direction vector (e.g. a symmetry axis)
     */
    lookDownVector(dir, tilt = 0.22) {
      const u = Vec3.norm(dir);
      // Desired: u points almost straight toward viewer (+vz in view space, slight tilt)
      const targetViewDir = Vec3.norm([Math.sin(tilt) * 0.45, Math.sin(tilt), Math.cos(tilt)]);
      const curViewDir = Quat.rotateVec(this.qView, u);
      const qDelta = Quat.fromToVectors(curViewDir, targetViewDir);
      const targetQ = Quat.norm(Quat.mul(qDelta, this.qView));
      this.camAnim = {
        from: Quat.norm(this.qView),
        to: targetQ,
        start: performance.now(),
        duration: 520,
      };
    }

    /**
     * Place a selected face flat onto the virtual desk (face normal points straight down: view -vy)
     */
    layFaceFlatOnTable(face) {
      if (!face) return;
      this.showTable = true;
      const curN = Quat.rotateVec(this.qView, face.normal);
      // Point face normal straight downward (-y in view space, slightly tilted toward viewer so we see the top!)
      const downTarget = Vec3.norm([0, -0.92, -0.39]);
      const qDelta = Quat.fromToVectors(curN, downTarget);
      const targetQ = Quat.norm(Quat.mul(qDelta, this.qView));
      this.camAnim = {
        from: Quat.norm(this.qView),
        to: targetQ,
        start: performance.now(),
        duration: 560,
      };
    }

    /**
     * Animate a symmetry rotation or rotoinversion around an axis!
     */
    animateAxis(axis) {
      if (!axis || !this.model) return;
      this.focusedAxisId = axis.id;
      this.focusedMirrorId = null;
      this.highlightInversionPairs = false;
      this.lookDownVector(axis.dir, 0.26);

      const angleRad = (Math.PI * 2) / axis.order;
      this.symAnim = {
        type: axis.improper ? 'rotoinversion' : 'rotation',
        axis: Vec3.norm(axis.dir),
        angleRad,
        order: axis.order,
        symbol: axis.symbol,
        start: performance.now() + 360, // wait briefly for camera alignment
        duration: axis.improper ? 2100 : 1250,
      };
    }

    animateMirror(mirror) {
      if (!mirror || !this.model) return;
      this.focusedMirrorId = mirror.id;
      this.focusedAxisId = null;
      this.highlightInversionPairs = false;
      this.showMirrors = true;

      // Orient camera so mirror plane is seen edge-on at a slight 20-deg oblique angle
      const n = Vec3.norm(mirror.normal);
      const targetViewN = Vec3.norm([0.92, 0.14, 0.36]);
      const curN = Quat.rotateVec(this.qView, n);
      const qDelta = Quat.fromToVectors(curN, targetViewN);
      this.camAnim = {
        from: Quat.norm(this.qView),
        to: Quat.norm(Quat.mul(qDelta, this.qView)),
        start: performance.now(),
        duration: 500,
      };

      this.symAnim = {
        type: 'mirror',
        normal: n,
        start: performance.now() + 260,
        duration: 1600,
      };
    }

    animateInversion() {
      if (!this.model) return;
      this.focusedAxisId = null;
      this.focusedMirrorId = null;
      this.highlightInversionPairs = true;
      this.showInversion = true;

      this.symAnim = {
        type: 'inversion',
        start: performance.now(),
        duration: 1800,
      };
    }

    clearFocus() {
      this.focusedAxisId = null;
      this.focusedMirrorId = null;
      this.highlightInversionPairs = false;
      this.symAnim = null;
    }

    _startLoop() {
      const tick = (now) => {
        const dt = Math.min(0.05, (now - this._lastTime) / 1000);
        this._lastTime = now;
        this._update(now, dt);
        this._render(now);
        this._rafId = requestAnimationFrame(tick);
      };
      this._rafId = requestAnimationFrame(tick);
    }

    destroy() {
      if (this._rafId) cancelAnimationFrame(this._rafId);
      if (this._resizeObserver) this._resizeObserver.disconnect();
    }

    _update(now, dt) {
      if (this.camAnim) {
        const t = Math.min(1, (now - this.camAnim.start) / this.camAnim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        this.qView = Quat.slerp(this.camAnim.from, this.camAnim.to, ease);
        if (t >= 1) this.camAnim = null;
      } else if (!this.dragging) {
        if (Math.abs(this.velX) > 1e-4 || Math.abs(this.velY) > 1e-4) {
          const qY = Quat.fromAxisAngle([0, 1, 0], this.velX);
          const qX = Quat.fromAxisAngle([1, 0, 0], this.velY);
          this.qView = Quat.norm(Quat.mul(qX, Quat.mul(qY, this.qView)));
          this.velX *= 0.88;
          this.velY *= 0.88;
        } else if (this.autoSpin && !this.symAnim) {
          const qSpin = Quat.fromAxisAngle([0, 1, 0], dt * 0.42);
          this.qView = Quat.norm(Quat.mul(qSpin, this.qView));
        }
      }

      if (this.symAnim && now > this.symAnim.start + this.symAnim.duration + 350) {
        const doneAnim = this.symAnim;
        this.symAnim = null;
        if (this.onSymAnimEnd) this.onSymAnimEnd(doneAnim);
      }
    }

    _computeAnimTransform(now) {
      if (!this.symAnim) return { mat: Mat3.identity(), showGhost: false, phaseLabel: '', progress: 0 };
      const a = this.symAnim;
      if (now < a.start) {
        return { mat: Mat3.identity(), showGhost: true, phaseLabel: '準備對稱操作…', progress: 0 };
      }
      const rawT = Math.min(1, (now - a.start) / a.duration);

      if (a.type === 'rotation') {
        const ease = easeInOutCubic(rawT);
        const deg = Math.round((a.angleRad * 180) / Math.PI);
        return {
          mat: Mat3.rotAxis(a.axis, a.angleRad * ease),
          showGhost: true,
          phaseLabel: `繞 ${a.symbol} 軸旋轉 ${Math.round(deg * ease)}° / ${deg}°`,
          progress: rawT,
        };
      }

      if (a.type === 'rotoinversion') {
        const deg = Math.round((a.angleRad * 180) / Math.PI);
        if (rawT < 0.5) {
          const t1 = easeInOutCubic(rawT / 0.5);
          return {
            mat: Mat3.rotAxis(a.axis, a.angleRad * t1),
            showGhost: true,
            phaseLabel: `步驟 ① 旋轉 ${Math.round(deg * t1)}° / ${deg}°`,
            progress: rawT,
          };
        } else {
          const t2 = easeInOutCubic((rawT - 0.5) / 0.5);
          const rotFull = Mat3.rotAxis(a.axis, a.angleRad);
          // Smoothly scale through origin from +1 to -1 (visual inversion through center!)
          const s = 1 - 2 * t2;
          const safeS = Math.abs(s) < 0.04 ? (s < 0 ? -0.04 : 0.04) : s;
          return {
            mat: Mat3.scale(rotFull, safeS),
            showGhost: true,
            phaseLabel: `步驟 ② 通過對稱中心倒反 (x → -x)`,
            progress: rawT,
            isInverting: true,
          };
        }
      }

      if (a.type === 'mirror') {
        const t = easeInOutCubic(rawT);
        // Squish along mirror normal from +1 to -1
        const s = 1 - 2 * t;
        const safeS = Math.abs(s) < 0.04 ? (s < 0 ? -0.04 : 0.04) : s;
        const [nx, ny, nz] = a.normal;
        const k = safeS - 1;
        const mat = [
          1 + k * nx * nx, k * nx * ny, k * nx * nz,
          k * ny * nx, 1 + k * ny * ny, k * ny * nz,
          k * nz * nx, k * nz * ny, 1 + k * nz * nz,
        ];
        return {
          mat,
          showGhost: true,
          phaseLabel: '鏡面反映 m（左右兩側完全重疊）',
          progress: rawT,
        };
      }

      if (a.type === 'inversion') {
        const t = easeInOutCubic(rawT);
        const s = 1 - 2 * t;
        const safeS = Math.abs(s) < 0.04 ? (s < 0 ? -0.04 : 0.04) : s;
        return {
          mat: Mat3.scale(Mat3.identity(), safeS),
          showGhost: true,
          phaseLabel: '對稱中心倒反 i（每個面與正對面重疊）',
          progress: rawT,
          isInverting: true,
        };
      }

      return { mat: Mat3.identity(), showGhost: false, phaseLabel: '', progress: 0 };
    }

    _render(now) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const dpr = this.dpr || 1;
      if (!w || !h) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      if (!this.model || !this.model.poly || this.model.poly.faces.length === 0) {
        ctx.restore();
        return;
      }

      const cx = w * 0.5;
      const cy = h * 0.51;
      const scalePx = Math.min(w, h) * 0.31 * this.zoom;
      const fov = 4.6;

      const viewMat = Mat3.fromQuat(this.qView);
      const project = (worldPt) => {
        const v = Mat3.mulVec(viewMat, worldPt);
        const zDist = fov - v[2];
        const persp = fov / Math.max(0.8, zDist);
        return {
          x: cx + v[0] * scalePx * persp,
          y: cy - v[1] * scalePx * persp,
          vz: v[2],
          v,
          persp,
        };
      };

      const anim = this._computeAnimTransform(now);
      const poly = this.model.poly;
      const sym = this.model.symmetry;
      const isHex = this.model.system.isHex;

      // 1. Virtual wooden desk plane when Tabletop mode is active
      if (this.showTable) {
        this._drawTabletop(ctx, w, h, cx, cy, scalePx);
      } else {
        // Subtle soft ground shadow ellipse
        const grad = ctx.createRadialGradient(cx, cy + scalePx * 1.18, 4, cx, cy + scalePx * 1.18, scalePx * 1.05);
        grad.addColorStop(0, 'rgba(12, 16, 24, 0.34)');
        grad.addColorStop(0.6, 'rgba(12, 16, 24, 0.12)');
        grad.addColorStop(1, 'rgba(12, 16, 24, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + scalePx * 1.18, scalePx * 1.05, scalePx * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Back halves of symmetry axes & crystallographic axes (behind crystal)
      const activeAxes = !this.hideSymmetry && this.showAxes
        ? sym.axes.filter((a) => !this.focusedAxisId || a.id === this.focusedAxisId)
        : [];
      const activeMirrors = !this.hideSymmetry && this.showMirrors
        ? sym.mirrors.filter((m) => !this.focusedMirrorId || m.id === this.focusedMirrorId)
        : [];

      // Draw back segments of symmetry axes
      this._drawSymmetryAxesHalf(ctx, activeAxes, project, viewMat, 'back');

      // 3. Draw Mirror planes (back translucent disks)
      if (activeMirrors.length > 0) {
        this._drawMirrorPlanes(ctx, activeMirrors, poly, project, viewMat, 'back');
      }

      // 4. Ghost wireframe outline during symmetry animations
      if (anim.showGhost) {
        this._drawGhostWireframe(ctx, poly, project);
      }

      // 5. Transform & depth-sort crystal faces
      const matDet = Mat3.det(anim.mat);
      const normalMat = Mat3.transpose(Mat3.inv(anim.mat));
      const lightKey = Vec3.norm([0.45, 0.65, 0.78]);
      const lightFill = Vec3.norm([-0.68, -0.25, 0.45]);
      const lightRim = Vec3.norm([0.1, -0.75, -0.5]);

      const selFace = this.selectedFaceId !== null ? poly.faces[this.selectedFaceId] : null;
      const antipodeFace = selFace ? this.findAntipodalFace(selFace) : null;

      // Determine mirror paired face highlight if a mirror is focused
      let mirrorReflectedId = null;
      if (selFace && this.focusedMirrorId) {
        const mir = sym.mirrors.find((m) => m.id === this.focusedMirrorId);
        if (mir) {
          const refMat = Mat3.reflection(mir.normal);
          const refN = Vec3.norm(Mat3.mulVec(refMat, selFace.normal));
          const match = poly.faces.find((f) => Vec3.dot(f.normal, refN) > 0.995);
          if (match) mirrorReflectedId = match.id;
        }
      }

      const renderedFaces = [];
      for (const f of poly.faces) {
        const ptsWorld = f.points.map((p) => Mat3.mulVec(anim.mat, p));
        // If matrix has negative determinant (mid-reflection/inversion), flip normal orientation
        let nWorld = Vec3.norm(Mat3.mulVec(normalMat, f.normal));
        if (matDet < 0) nWorld = Vec3.neg(nWorld);

        const nView = Vec3.norm(Mat3.mulVec(viewMat, nWorld));
        const projPts = ptsWorld.map(project);
        let avgZ = 0;
        let cx2 = 0, cy2 = 0;
        for (const pp of projPts) {
          avgZ += pp.vz;
          cx2 += pp.x;
          cy2 += pp.y;
        }
        avgZ /= projPts.length;
        cx2 /= projPts.length;
        cy2 /= projPts.length;

        // Perspective-accurate backface test via 2D signed area (accounts for det < 0)
        const p0 = projPts[0], p1 = projPts[1], p2 = projPts[2];
        const cross2d = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
        const frontFacing = matDet >= 0 ? cross2d < 0 : cross2d > 0;

        renderedFaces.push({
          face: f,
          pts2d: projPts,
          avgZ,
          cx2,
          cy2,
          nView,
          frontFacing,
        });
      }

      // Painter's sort back-to-front
      renderedFaces.sort((a, b) => a.avgZ - b.avgZ);

      // In wireframe/mineral mode, draw back faces faintly first; in wood mode, draw only front faces
      const hitList = [];
      for (const rf of renderedFaces) {
        if (this.material === 'wood' && !rf.frontFacing) continue;

        const isSel = rf.face.id === this.selectedFaceId;
        const isSecond = rf.face.id === this.secondFaceId;
        const isHover = rf.face.id === this.hoveredFaceId;
        const isAntipode = antipodeFace && rf.face.id === antipodeFace.id;
        const isMirPair = mirrorReflectedId !== null && rf.face.id === mirrorReflectedId;

        if (rf.frontFacing) hitList.push(rf);

        const ndKey = Math.max(0, Vec3.dot(rf.nView, lightKey));
        const ndFill = Math.max(0, Vec3.dot(rf.nView, lightFill));
        const ndRim = Math.max(0, Vec3.dot(rf.nView, lightRim));

        // Specular highlight for mineral mode
        const halfVec = Vec3.norm(Vec3.add(lightKey, [0, 0, 1]));
        const spec = Math.pow(Math.max(0, Vec3.dot(rf.nView, halfVec)), 28);

        ctx.beginPath();
        rf.pts2d.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();

        if (this.material === 'wireframe') {
          let fillAlpha = rf.frontFacing ? 0.14 : 0.05;
          let rgb = [180, 210, 240];
          if (isSel) { rgb = [250, 204, 21]; fillAlpha = 0.42; }
          else if (isSecond) { rgb = [56, 189, 248]; fillAlpha = 0.42; }
          else if (isAntipode) { rgb = [244, 63, 94]; fillAlpha = 0.36; }
          else if (isMirPair) { rgb = [6, 182, 212]; fillAlpha = 0.36; }
          ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${fillAlpha})`;
          ctx.fill();
          ctx.strokeStyle = rf.frontFacing ? 'rgba(226, 232, 240, 0.72)' : 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = rf.frontFacing ? 1.4 : 0.85;
          ctx.stroke();
        } else if (this.material === 'mineral') {
          const baseRGB = hexToRgb(this.model.preset.color || '#78b0c4');
          const shade = 0.44 + 0.50 * ndKey + 0.16 * ndFill + 0.08 * ndRim;
          let r = Math.min(255, baseRGB[0] * shade + spec * 145);
          let g = Math.min(255, baseRGB[1] * shade + spec * 145);
          let b = Math.min(255, baseRGB[2] * shade + spec * 155);
          const alpha = rf.frontFacing ? 0.86 : 0.22;

          if (isSel) { r = 250; g = 204; b = 60; }
          else if (isSecond) { r = 56; g = 189; b = 248; }
          else if (isAntipode) { r = 244; g = 90; b = 115; }
          else if (isMirPair) { r = 34; g = 211; b = 238; }
          else if (isHover && rf.frontFacing) { r = Math.min(255, r + 24); g = Math.min(255, g + 24); b = Math.min(255, b + 24); }

          ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
          ctx.fill();
          ctx.strokeStyle = rf.frontFacing ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = rf.frontFacing ? 1.25 : 0.7;
          ctx.stroke();
        } else {
          // WOODEN BLOCK MODE ("木頭積木" - warm beechwood studio look!)
          const tint = this.showFormColors
            ? FORM_TINTS[rf.face.formIndex % FORM_TINTS.length]
            : [228, 196, 152];
          // Subtle directional warmth
          const shade = 0.48 + 0.46 * ndKey + 0.16 * ndFill + 0.06 * ndRim;
          let r = Math.min(255, tint[0] * shade);
          let g = Math.min(255, tint[1] * shade);
          let b = Math.min(255, tint[2] * shade * 0.96);

          if (isSel) {
            r = Math.min(255, r * 0.6 + 250 * 0.45);
            g = Math.min(255, g * 0.6 + 195 * 0.45);
            b = Math.min(255, b * 0.6 + 45 * 0.45);
          } else if (isSecond) {
            r = Math.min(255, r * 0.55 + 56 * 0.45);
            g = Math.min(255, g * 0.55 + 189 * 0.45);
            b = Math.min(255, b * 0.55 + 248 * 0.45);
          } else if (isAntipode) {
            r = Math.min(255, r * 0.5 + 244 * 0.5);
            g = Math.min(255, g * 0.5 + 75 * 0.5);
            b = Math.min(255, b * 0.5 + 100 * 0.5);
          } else if (isMirPair) {
            r = Math.min(255, r * 0.5 + 34 * 0.5);
            g = Math.min(255, g * 0.5 + 211 * 0.5);
            b = Math.min(255, b * 0.5 + 238 * 0.5);
          } else if (isHover) {
            r = Math.min(255, r + 16);
            g = Math.min(255, g + 14);
            b = Math.min(255, b + 10);
          }

          ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
          ctx.fill();

          // Subtle procedural beech wood grain lines clipped inside the face
          this._drawWoodGrain(ctx, rf.pts2d, rf.face.id, shade);

          // Crisp wood-block carved edge stroke
          ctx.strokeStyle = isSel
            ? '#fbbf24'
            : isAntipode
            ? '#fb7185'
            : 'rgba(66, 44, 24, 0.68)';
          ctx.lineWidth = isSel || isAntipode ? 2.2 : 1.25;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }

        // Miller index label on sufficiently large front faces
        if (this.showMiller && rf.frontFacing && rf.face.hkl && rf.face.area > 0.04 && rf.nView[2] > 0.25) {
          this._drawMillerText(ctx, rf.cx2, rf.cy2, rf.face.hkl, isHex);
        }
      }

      this._hitFaces = hitList;

      // 6. Surface slice lines & front translucent disks for Mirror planes
      if (activeMirrors.length > 0) {
        this._drawMirrorPlanes(ctx, activeMirrors, poly, project, viewMat, 'front');
      }

      // 7. Center of inversion (i) orb + antipodal ray connector
      if (!this.hideSymmetry && this.showInversion && sym.hasInversion) {
        this._drawInversionCenter(ctx, project, selFace, antipodeFace, now);
      }

      // 8. Front halves of symmetry axes + crystallographic symbol badges
      this._drawSymmetryAxesHalf(ctx, activeAxes, project, viewMat, 'front');

      // 9. Crystallographic axes (a, b, c or a1, a2, a3, c)
      if (!this.hideSymmetry && this.showCrystAxes) {
        this._drawCrystallographicAxes(ctx, project);
      }

      // 10. Symmetry animation status pill on canvas
      if (anim.showGhost && anim.phaseLabel) {
        this._drawAnimBanner(ctx, w, anim.phaseLabel);
      }

      ctx.restore();
    }

    _drawWoodGrain(ctx, pts2d, seed, shade) {
      if (pts2d.length < 3) return;
      ctx.save();
      ctx.beginPath();
      pts2d.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.clip();

      // Compute 2D bounding box and grain direction from edge 0-1
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of pts2d) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const span = Math.hypot(maxX - minX, maxY - minY);
      if (span < 22) {
        ctx.restore();
        return;
      }
      const dx = pts2d[1].x - pts2d[0].x;
      const dy = pts2d[1].y - pts2d[0].y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const vx = -uy, vy = ux;
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;

      ctx.strokeStyle = `rgba(92, 58, 28, ${0.065 * shade + 0.02})`;
      ctx.lineWidth = 1;
      const step = 7;
      const count = Math.min(18, Math.floor(span / step));
      for (let i = -count; i <= count; i++) {
        const off = i * step + ((seed * 3) % 5) - 2.5;
        const x1 = cx + vx * off - ux * span;
        const y1 = cy + vy * off - uy * span;
        const x2 = cx + vx * off + ux * span;
        const y2 = cy + vy * off + uy * span;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawTabletop(ctx, w, h, cx, cy, scalePx) {
      const tableY = cy + scalePx * 0.88;
      const grad = ctx.createLinearGradient(0, tableY - 26, 0, h);
      grad.addColorStop(0, 'rgba(138, 102, 66, 0.28)');
      grad.addColorStop(0.22, 'rgba(92, 66, 42, 0.45)');
      grad.addColorStop(1, 'rgba(34, 24, 16, 0.72)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, tableY);
      ctx.lineTo(w, tableY);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(226, 186, 134, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, tableY);
      ctx.lineTo(w, tableY);
      ctx.stroke();

      ctx.fillStyle = 'rgba(241, 219, 186, 0.72)';
      ctx.font = '500 12px "Noto Sans TC", sans-serif';
      ctx.fillText('🪵 虛擬桌面（檢查正上方是否有平行且全等的倒轉面 → 判別對稱中心 i）', 18, h - 16);
    }

    _drawGhostWireframe(ctx, poly, project) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      for (const [a, b] of poly.edges) {
        const pa = project(poly.vertices[a]);
        const pb = project(poly.vertices[b]);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawMirrorPlanes(ctx, mirrors, poly, project, viewMat, pass) {
      const radius = 1.32;
      for (const m of mirrors) {
        const n = m.normal;
        const nView = Mat3.mulVec(viewMat, n);
        // Build orthonormal basis (u, v) on mirror plane
        const ref = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
        const u = Vec3.norm(Vec3.cross(ref, n));
        const v = Vec3.cross(n, u);

        // Octagonal glass disk representing the mirror plane
        const segs = 32;
        const diskPts = [];
        for (let i = 0; i < segs; i++) {
          const ang = (i / segs) * Math.PI * 2;
          const pt = Vec3.add(Vec3.scale(u, Math.cos(ang) * radius), Vec3.scale(v, Math.sin(ang) * radius));
          diskPts.push(project(pt));
        }

        if (pass === 'back') {
          ctx.save();
          ctx.beginPath();
          diskPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
          const focused = this.focusedMirrorId === m.id;
          ctx.fillStyle = focused ? 'rgba(6, 182, 212, 0.19)' : 'rgba(6, 182, 212, 0.08)';
          ctx.fill();
          ctx.strokeStyle = focused ? 'rgba(34, 211, 238, 0.72)' : 'rgba(34, 211, 238, 0.30)';
          ctx.lineWidth = focused ? 1.8 : 1.0;
          ctx.stroke();
          ctx.restore();
        } else {
          // Front pass: compute & draw exact slice curve on the surface of the crystal!
          ctx.save();
          const focused = this.focusedMirrorId === m.id;
          ctx.strokeStyle = focused ? '#22d3ee' : 'rgba(34, 211, 238, 0.82)';
          ctx.lineWidth = focused ? 2.6 : 1.7;

          for (const f of poly.faces) {
            // Only draw slice lines on front-facing crystal faces (or all in wireframe)
            const fnView = Mat3.mulVec(viewMat, f.normal);
            if (this.material === 'wood' && fnView[2] < -0.05) continue;

            // Find intersection of face polygon with plane dot(n, x) = 0
            const pts = f.points;
            const crosses = [];
            for (let i = 0; i < pts.length; i++) {
              const pA = pts[i];
              const pB = pts[(i + 1) % pts.length];
              const dA = Vec3.dot(n, pA);
              const dB = Vec3.dot(n, pB);
              if (Math.abs(dA) < 1e-4) {
                crosses.push(pA);
              } else if ((dA > 0 && dB < 0) || (dA < 0 && dB > 0)) {
                const t = dA / (dA - dB);
                crosses.push(Vec3.lerp(pA, pB, t));
              }
            }
            if (crosses.length >= 2) {
              const pa = project(crosses[0]);
              const pb = project(crosses[crosses.length - 1]);
              ctx.beginPath();
              ctx.moveTo(pa.x, pa.y);
              ctx.lineTo(pb.x, pb.y);
              ctx.stroke();
            }
          }

          // Label "m" on disk rim
          if (focused || mirrors.length <= 3) {
            const rimPt = project(Vec3.scale(u, radius * 1.04));
            ctx.fillStyle = '#67e8f9';
            ctx.font = '700 12px "Inter", sans-serif';
            ctx.fillText('m', rimPt.x + 4, rimPt.y + 4);
          }
          ctx.restore();
        }
      }
    }

    _drawSymmetryAxesHalf(ctx, axes, project, viewMat, pass) {
      const rodLen = 1.48;
      for (const ax of axes) {
        const col = SYM_COLORS[ax.symbol] || '#f59e0b';
        const pPos = Vec3.scale(ax.dir, rodLen);
        const pNeg = Vec3.scale(ax.dir, -rodLen);
        const vPos = Mat3.mulVec(viewMat, pPos);
        const vNeg = Mat3.mulVec(viewMat, pNeg);

        const endpoints = [
          { world: pPos, vz: vPos[2], isPos: true },
          { world: pNeg, vz: vNeg[2], isPos: false },
        ];

        for (const ep of endpoints) {
          const isFront = ep.vz >= 0;
          if ((pass === 'front' && !isFront) || (pass === 'back' && isFront)) continue;

          // Surface pierce point (approx 0.72 * dir) to rod tip
          const inner = Vec3.scale(ep.world, this.material === 'wireframe' ? 0.0 : 0.45);
          const p0 = project(inner);
          const p1 = project(ep.world);

          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = this.focusedAxisId === ax.id ? 3.4 : ax.order >= 3 ? 2.4 : 1.7;
          ctx.globalAlpha = isFront ? 0.96 : 0.45;
          if (ax.improper) {
            ctx.setLineDash([6, 4]);
          }
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Draw standard crystallographic axis symbol badge at the tip!
          if (ep.isPos || this.focusedAxisId === ax.id || ax.order >= 3) {
            this._drawAxisSymbolBadge(ctx, p1.x, p1.y, ax, col, isFront ? 1 : 0.6);
          }
          ctx.restore();
        }
      }
    }

    _drawAxisSymbolBadge(ctx, x, y, ax, color, alpha) {
      const r = ax.order >= 4 ? 9 : ax.order === 3 ? 8.5 : 7.5;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);

      // Subtle dark halo for legibility
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;

      if (ax.order === 2) {
        // Lens / almond symbol
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.52, -Math.PI / 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ax.order === 3) {
        // Equilateral triangle
        drawRegularPoly(ctx, 3, r, -Math.PI / 2);
        ctx.fill();
        ctx.stroke();
        if (ax.improper) {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ax.order === 4) {
        // Square
        drawRegularPoly(ctx, 4, r, Math.PI / 4);
        ctx.fill();
        ctx.stroke();
        if (ax.improper) {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.55, r * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ax.order === 6) {
        // Hexagon
        drawRegularPoly(ctx, 6, r, 0);
        ctx.fill();
        ctx.stroke();
        if (ax.improper) {
          ctx.fillStyle = '#0f172a';
          drawRegularPoly(ctx, 3, r * 0.55, -Math.PI / 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawInversionCenter(ctx, project, selFace, antipodeFace, now) {
      const origin = project([0, 0, 0]);
      const pulse = 1 + 0.14 * Math.sin(now * 0.005);

      ctx.save();
      // If a face is selected and has an antipode, draw glowing dashed ray through i!
      if (selFace && antipodeFace) {
        const pA = project(selFace.center);
        const pB = project(antipodeFace.center);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Glowing core dot at origin
      const showDot = this.material === 'wireframe' || this.highlightInversionPairs || (selFace && antipodeFace);
      if (showDot) {
        const g = ctx.createRadialGradient(origin.x, origin.y, 1, origin.x, origin.y, 15 * pulse);
        g.addColorStop(0, 'rgba(255, 228, 230, 0.98)');
        g.addColorStop(0.4, 'rgba(244, 63, 94, 0.85)');
        g.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, 15 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'italic 700 12px Georgia, serif';
        ctx.fillText('i', origin.x + 11, origin.y - 8);
      }
      ctx.restore();
    }

    _drawCrystallographicAxes(ctx, project) {
      const basis = this.model.basis;
      const isHex = this.model.system.isHex;
      const axesList = isHex
        ? [
            { vec: Vec3.norm(basis.aVec), label: '+a₁', color: '#f87171' },
            { vec: Vec3.norm(basis.bVec), label: '+a₂', color: '#4ade80' },
            { vec: Vec3.norm(Vec3.neg(Vec3.add(basis.aVec, basis.bVec))), label: '+a₃', color: '#fbbf24' },
            { vec: Vec3.norm(basis.cVec), label: '+c', color: '#60a5fa' },
          ]
        : [
            { vec: Vec3.norm(basis.aVec), label: '+a', color: '#f87171' },
            { vec: Vec3.norm(basis.bVec), label: '+b', color: '#4ade80' },
            { vec: Vec3.norm(basis.cVec), label: '+c', color: '#60a5fa' },
          ];

      const L = 1.62;
      ctx.save();
      for (const item of axesList) {
        const pNeg = project(Vec3.scale(item.vec, -L * 0.82));
        const pPos = project(Vec3.scale(item.vec, L));
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pNeg.x, pNeg.y);
        ctx.lineTo(pPos.x, pPos.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Arrowhead
        const ang = Math.atan2(pPos.y - pNeg.y, pPos.x - pNeg.x);
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.moveTo(pPos.x, pPos.y);
        ctx.lineTo(pPos.x - 9 * Math.cos(ang - 0.35), pPos.y - 9 * Math.sin(ang - 0.35));
        ctx.lineTo(pPos.x - 9 * Math.cos(ang + 0.35), pPos.y - 9 * Math.sin(ang + 0.35));
        ctx.closePath();
        ctx.fill();

        ctx.font = '700 13px "Inter", sans-serif';
        ctx.fillText(item.label, pPos.x + 6, pPos.y + 4);
      }
      ctx.restore();
    }

    _drawMillerText(ctx, x, y, hkl, isHex) {
      const vals = isHex ? [hkl[0], hkl[1], -(hkl[0] + hkl[1]), hkl[2]] : hkl;
      const text = '(' + vals.map((v) => {
        const r = Math.round(v);
        return r < 0 ? `${Math.abs(r)}\u0305` : `${r}`;
      }).join('') + ')';

      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", "Consolas", monospace';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      roundRect(ctx, x - tw * 0.5 - 5, y - 9, tw + 10, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    _drawAnimBanner(ctx, w, label) {
      ctx.save();
      ctx.font = '600 13px "Noto Sans TC", sans-serif';
      const tw = ctx.measureText(label).width;
      const bx = (w - tw) * 0.5 - 16;
      const by = 16;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.2;
      roundRect(ctx, bx, by, tw + 32, 32, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w * 0.5, by + 16);
      ctx.restore();
    }
  }

  // --- Helpers ---
  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function drawRegularPoly(ctx, sides, radius, startAngle) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const ang = startAngle + (i / sides) * Math.PI * 2;
      const x = Math.cos(ang) * radius;
      const y = Math.sin(ang) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function pointInPolygon(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y;
      const xj = pts[j].x, yj = pts[j].y;
      const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  global.CrystalViewport = CrystalViewport;
  global.SYM_COLORS = SYM_COLORS;
})(window);
