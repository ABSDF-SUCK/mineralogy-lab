/**
 * math3d.js
 * Pure 3D linear algebra, quaternion trackball, crystallographic lattice basis,
 * and exact 3D half-space intersection polyhedron builder.
 */
(function (global) {
  'use strict';

  const EPS = 1e-7;

  // --- Vector3 ---
  const Vec3 = {
    create: (x = 0, y = 0, z = 0) => [x, y, z],
    clone: (a) => [a[0], a[1], a[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    neg: (a) => [-a[0], -a[1], -a[2]],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    lenSq: (a) => a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]);
      return l > EPS ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
    },
    lerp: (a, b, t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ],
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  };

  // --- 3x3 Matrix (row-major array of 9 numbers) ---
  const Mat3 = {
    identity: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
    negIdentity: () => [-1, 0, 0, 0, -1, 0, 0, 0, -1],
    mul: (A, B) => [
      A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
      A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
      A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
      A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
      A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
      A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
      A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
      A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
      A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
    ],
    mulVec: (M, v) => [
      M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
      M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
      M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
    ],
    scale: (M, s) => M.map((v) => v * s),
    transpose: (M) => [
      M[0], M[3], M[6],
      M[1], M[4], M[7],
      M[2], M[5], M[8],
    ],
    det: (M) =>
      M[0] * (M[4] * M[8] - M[5] * M[7]) -
      M[1] * (M[3] * M[8] - M[5] * M[6]) +
      M[2] * (M[3] * M[7] - M[4] * M[6]),
    trace: (M) => M[0] + M[4] + M[8],
    inv: (M) => {
      const d = Mat3.det(M);
      if (Math.abs(d) < 1e-12) return Mat3.identity();
      const id = 1 / d;
      return [
        (M[4] * M[8] - M[5] * M[7]) * id,
        (M[2] * M[7] - M[1] * M[8]) * id,
        (M[1] * M[5] - M[2] * M[4]) * id,
        (M[5] * M[6] - M[3] * M[8]) * id,
        (M[0] * M[8] - M[2] * M[6]) * id,
        (M[2] * M[3] - M[0] * M[5]) * id,
        (M[3] * M[7] - M[4] * M[6]) * id,
        (M[1] * M[6] - M[0] * M[7]) * id,
        (M[0] * M[4] - M[1] * M[3]) * id,
      ];
    },
    equals: (A, B, tol = 1e-4) => {
      for (let i = 0; i < 9; i++) {
        if (Math.abs(A[i] - B[i]) > tol) return false;
      }
      return true;
    },
    fromColumns: (c0, c1, c2) => [
      c0[0], c1[0], c2[0],
      c0[1], c1[1], c2[1],
      c0[2], c1[2], c2[2],
    ],
    rotAxis: (axis, rad) => {
      const u = Vec3.norm(axis);
      const [x, y, z] = u;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      const t = 1 - c;
      return [
        t * x * x + c, t * x * y - s * z, t * x * z + s * y,
        t * x * y + s * z, t * y * y + c, t * y * z - s * x,
        t * x * z - s * y, t * y * z + s * x, t * z * z + c,
      ];
    },
    reflection: (normal) => {
      const n = Vec3.norm(normal);
      const [x, y, z] = n;
      return [
        1 - 2 * x * x, -2 * x * y, -2 * x * z,
        -2 * x * y, 1 - 2 * y * y, -2 * y * z,
        -2 * x * z, -2 * y * z, 1 - 2 * z * z,
      ];
    },
    fromQuat: (q) => {
      const [w, x, y, z] = q;
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2;
      const yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      return [
        1 - (yy + zz), xy - wz, xz + wy,
        xy + wz, 1 - (xx + zz), yz - wx,
        xz - wy, yz + wx, 1 - (xx + yy),
      ];
    },
  };

  // --- Quaternion [w, x, y, z] ---
  const Quat = {
    identity: () => [1, 0, 0, 0],
    norm: (q) => {
      const l = Math.hypot(q[0], q[1], q[2], q[3]);
      return l > EPS ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [1, 0, 0, 0];
    },
    mul: (a, b) => [
      a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
    ],
    conj: (q) => [q[0], -q[1], -q[2], -q[3]],
    fromAxisAngle: (axis, rad) => {
      const u = Vec3.norm(axis);
      const half = rad * 0.5;
      const s = Math.sin(half);
      return [Math.cos(half), u[0] * s, u[1] * s, u[2] * s];
    },
    fromToVectors: (from, to) => {
      const u = Vec3.norm(from);
      const v = Vec3.norm(to);
      const d = Vec3.dot(u, v);
      if (d > 1 - 1e-6) return [1, 0, 0, 0];
      if (d < -1 + 1e-6) {
        let ortho = Vec3.cross([1, 0, 0], u);
        if (Vec3.lenSq(ortho) < 1e-4) ortho = Vec3.cross([0, 1, 0], u);
        return Quat.fromAxisAngle(ortho, Math.PI);
      }
      const c = Vec3.cross(u, v);
      return Quat.norm([1 + d, c[0], c[1], c[2]]);
    },
    slerp: (a, b, t) => {
      let qa = Quat.norm(a);
      let qb = Quat.norm(b);
      let dot = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];
      if (dot < 0) {
        dot = -dot;
        qb = [-qb[0], -qb[1], -qb[2], -qb[3]];
      }
      if (dot > 0.9995) {
        return Quat.norm([
          qa[0] + t * (qb[0] - qa[0]),
          qa[1] + t * (qb[1] - qa[1]),
          qa[2] + t * (qb[2] - qa[2]),
          qa[3] + t * (qb[3] - qa[3]),
        ]);
      }
      const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
      const sin0 = Math.sin(theta0);
      const s0 = Math.sin((1 - t) * theta0) / sin0;
      const s1 = Math.sin(t * theta0) / sin0;
      return [
        s0 * qa[0] + s1 * qb[0],
        s0 * qa[1] + s1 * qb[1],
        s0 * qa[2] + s1 * qb[2],
        s0 * qa[3] + s1 * qb[3],
      ];
    },
    rotateVec: (q, v) => {
      const m = Mat3.fromQuat(q);
      return Mat3.mulVec(m, v);
    },
    random: () => {
      const u1 = Math.random();
      const u2 = Math.random() * Math.PI * 2;
      const u3 = Math.random() * Math.PI * 2;
      const s1 = Math.sqrt(1 - u1);
      const s2 = Math.sqrt(u1);
      return [s1 * Math.sin(u2), s1 * Math.cos(u2), s2 * Math.sin(u3), s2 * Math.cos(u3)];
    },
  };

  /**
   * Build direct lattice matrix M = [a, b, c] and reciprocal matrix B = (M^-1)^T
   * Standard mineralogy orientation: c along +z (vertical), b roughly +y (right), a forward (+x).
   */
  function buildLatticeBasis(params) {
    const { a = 1, b = 1, c = 1, alpha = 90, beta = 90, gamma = 90 } = params;
    const deg = Math.PI / 180;
    const al = alpha * deg;
    const be = beta * deg;
    const ga = gamma * deg;

    const cVec = [0, 0, c];
    const bVec = [0, b * Math.sin(al), b * Math.cos(al)];
    const az = a * Math.cos(be);
    const ay = a * (Math.cos(ga) - Math.cos(al) * Math.cos(be)) / Math.sin(al);
    const ax = Math.sqrt(Math.max(1e-8, a * a - ay * ay - az * az));
    const aVec = [ax, ay, az];

    const M = Mat3.fromColumns(aVec, bVec, cVec);
    const B = Mat3.transpose(Mat3.inv(M));
    return { aVec, bVec, cVec, M, B };
  }

  /**
   * Generate a closed finite point group from generator matrices (Cartesian 3x3).
   */
  function generatePointGroup(generators) {
    const group = [Mat3.identity()];
    const queue = [Mat3.identity()];
    const addIfNew = (M) => {
      for (let i = 0; i < group.length; i++) {
        if (Mat3.equals(group[i], M, 1e-4)) return false;
      }
      group.push(M);
      queue.push(M);
      return true;
    };
    while (queue.length > 0 && group.length < 64) {
      const cur = queue.shift();
      for (let g = 0; g < generators.length; g++) {
        addIfNew(Mat3.mul(cur, generators[g]));
        addIfNew(Mat3.mul(generators[g], cur));
      }
    }
    return group;
  }

  /**
   * Find the unit eigenvector with eigenvalue +1 of a proper 3x3 rotation matrix R.
   */
  function rotationAxisOf(R) {
    const tr = Mat3.trace(R);
    if (tr > 2.999) return null; // Identity
    if (tr < -0.999) {
      // 180-degree rotation: columns of (R + I) are parallel to the axis
      const RpI = [
        [R[0] + 1, R[3], R[6]],
        [R[1], R[4] + 1, R[7]],
        [R[2], R[5], R[8] + 1],
      ];
      let best = RpI[0];
      let bestL = Vec3.lenSq(best);
      for (let i = 1; i < 3; i++) {
        const l = Vec3.lenSq(RpI[i]);
        if (l > bestL) {
          best = RpI[i];
          bestL = l;
        }
      }
      return canonicalAxis(Vec3.norm(best));
    }
    // General rotation: R - R^T encodes 2 sin(theta) * axis
    const ax = [R[7] - R[5], R[2] - R[6], R[3] - R[1]];
    return canonicalAxis(Vec3.norm(ax));
  }

  function canonicalAxis(v) {
    const n = Vec3.norm(v);
    // Pick consistent sign (prefer +z, then +y, then +x)
    if (Math.abs(n[2]) > 1e-4) return n[2] < 0 ? Vec3.neg(n) : n;
    if (Math.abs(n[1]) > 1e-4) return n[1] < 0 ? Vec3.neg(n) : n;
    return n[0] < 0 ? Vec3.neg(n) : n;
  }

  function sameLine(a, b, tol = 1e-3) {
    return Math.abs(Vec3.dot(a, b)) > 1 - tol;
  }

  /**
   * Extract all unique crystallographic symmetry elements from a group of 3x3 matrices.
   * Returns { hasInversion, mirrors: [normal...], axes: [{ dir, order, improper, symbol, priority }...] }
   */
  function extractSymmetryElements(group) {
    let hasInversion = false;
    const mirrors = [];
    const rawAxes = [];

    for (const M of group) {
      const det = Mat3.det(M);
      const tr = Mat3.trace(M);
      if (det > 0) {
        // Proper rotation
        if (tr > 2.99) continue; // Identity
        const axis = rotationAxisOf(M);
        if (!axis) continue;
        let order = 0;
        if (Math.abs(tr - 2) < 0.05) order = 6;
        else if (Math.abs(tr - 1) < 0.05) order = 4;
        else if (Math.abs(tr - 0) < 0.05) order = 3;
        else if (Math.abs(tr + 1) < 0.05) order = 2;
        if (order > 0) {
          rawAxes.push({ dir: axis, order, improper: false });
        }
      } else {
        // Improper rotation: M = -R where R is proper
        if (tr < -2.99) {
          hasInversion = true;
          continue;
        }
        const R = Mat3.scale(M, -1);
        const rTr = Mat3.trace(R);
        const axis = rotationAxisOf(R);
        if (!axis) continue;
        if (Math.abs(rTr + 1) < 0.05) {
          // -A2 = mirror plane!
          if (!mirrors.some((n) => sameLine(n, axis))) {
            mirrors.push(axis);
          }
        } else if (Math.abs(rTr - 2) < 0.05) {
          rawAxes.push({ dir: axis, order: 6, improper: true });
        } else if (Math.abs(rTr - 1) < 0.05) {
          rawAxes.push({ dir: axis, order: 4, improper: true });
        } else if (Math.abs(rTr - 0) < 0.05) {
          rawAxes.push({ dir: axis, order: 3, improper: true });
        }
      }
    }

    // Group axes by unique line and keep the highest-order / primary crystallographic axis symbol.
    // Priority: A6 (60) > -A6 (55) > A4 (40) > -A4 (35) > -A3 (32) > A3 (30) > A2 (20)
    const priorityOf = (a) => {
      if (a.order === 6) return a.improper ? 55 : 60;
      if (a.order === 4) return a.improper ? 35 : 40;
      if (a.order === 3) return a.improper ? 32 : 30;
      return 20;
    };

    const uniqueAxes = [];
    for (const ax of rawAxes) {
      const p = priorityOf(ax);
      const existing = uniqueAxes.find((u) => sameLine(u.dir, ax.dir));
      if (!existing) {
        uniqueAxes.push({ ...ax, priority: p });
      } else if (p > existing.priority) {
        existing.order = ax.order;
        existing.improper = ax.improper;
        existing.priority = p;
      }
    }

    // Sort highest order first, then z-axis first
    uniqueAxes.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return Math.abs(b.dir[2]) - Math.abs(a.dir[2]);
    });

    // Attach human-readable symbols and metadata
    const axes = uniqueAxes.map((ax, idx) => ({
      id: `axis-${idx}`,
      dir: ax.dir,
      order: ax.order,
      improper: ax.improper,
      angleDeg: 360 / ax.order,
      symbol: ax.improper ? `-A${ax.order}` : `A${ax.order}`,
      html: ax.improper
        ? `<span class="bar">A</span><sub>${ax.order}</sub>`
        : `A<sub>${ax.order}</sub>`,
    }));

    const mirrorObjs = mirrors.map((n, idx) => ({
      id: `mirror-${idx}`,
      normal: n,
      isHorizontal: Math.abs(Math.abs(n[2]) - 1) < 1e-3,
    }));

    return {
      order: group.length,
      hasInversion,
      axes,
      mirrors: mirrorObjs,
    };
  }

  /**
   * Exact 3D Convex Half-Space Intersection Polyhedron Builder.
   * Input: planes = [{ normal: [nx,ny,nz], d: number, formIndex, hkl: [h,k,l], label }]
   * Every plane satisfies dot(normal, x) <= d.
   * Returns { vertices, faces: [{ indices, points, normal, d, center, area, formIndex, hkl, label }], edges, radius }
   */
  function buildPolyhedronFromPlanes(rawPlanes) {
    // Deduplicate nearly identical planes (keep smallest d)
    const planes = [];
    for (const p of rawPlanes) {
      const n = Vec3.norm(p.normal);
      if (Vec3.lenSq(n) < 1e-8) continue;
      const existing = planes.find((q) => Vec3.dot(q.normal, n) > 1 - 1e-5);
      if (existing) {
        if (p.d < existing.d - 1e-6) {
          existing.d = p.d;
          existing.formIndex = p.formIndex;
          existing.hkl = p.hkl;
          existing.label = p.label;
        }
      } else {
        planes.push({
          normal: n,
          d: p.d,
          formIndex: p.formIndex ?? 0,
          hkl: p.hkl || null,
          label: p.label || '',
        });
      }
    }

    // Start with a large bounding box (radius R = 10)
    const R = 10;
    const cubeFaces = [
      { normal: [1, 0, 0], pts: [[R, -R, -R], [R, R, -R], [R, R, R], [R, -R, R]] },
      { normal: [-1, 0, 0], pts: [[-R, -R, R], [-R, R, R], [-R, R, -R], [-R, -R, -R]] },
      { normal: [0, 1, 0], pts: [[-R, R, -R], [-R, R, R], [R, R, R], [R, R, -R]] },
      { normal: [0, -1, 0], pts: [[-R, -R, R], [-R, -R, -R], [R, -R, -R], [R, -R, R]] },
      { normal: [0, 0, 1], pts: [[-R, -R, R], [R, -R, R], [R, R, R], [-R, R, R]] },
      { normal: [0, 0, -1], pts: [[-R, R, -R], [R, R, -R], [R, -R, -R], [-R, -R, -R]] },
    ];

    let polyFaces = cubeFaces.map((f) => ({
      pts: f.pts,
      normal: f.normal,
      d: R,
      formIndex: -1,
      hkl: null,
      label: '',
    }));

    const clipTol = 1e-6;

    // Iteratively clip polyhedron by each half-space dot(n, x) <= d
    for (const plane of planes) {
      const { normal: n, d } = plane;
      const nextFaces = [];
      const capSegments = [];

      for (const face of polyFaces) {
        const pts = face.pts;
        const dists = pts.map((p) => Vec3.dot(n, p) - d);
        let allIn = true;
        let allOut = true;
        for (const dist of dists) {
          if (dist > clipTol) allIn = false;
          if (dist < -clipTol) allOut = false;
        }
        if (allOut) continue;
        if (allIn) {
          nextFaces.push(face);
          continue;
        }

        // Sutherland-Hodgman clip against half-space dist <= 0
        const clipped = [];
        const crossPts = [];
        const len = pts.length;
        for (let i = 0; i < len; i++) {
          const j = (i + 1) % len;
          const pA = pts[i], pB = pts[j];
          const dA = dists[i], dB = dists[j];
          const inA = dA <= clipTol;
          const inB = dB <= clipTol;

          if (inA && inB) {
            clipped.push(pB);
          } else if (inA && !inB) {
            const t = dA / (dA - dB);
            const inter = Vec3.lerp(pA, pB, t);
            clipped.push(inter);
            crossPts.push(inter);
          } else if (!inA && inB) {
            const t = dA / (dA - dB);
            const inter = Vec3.lerp(pA, pB, t);
            clipped.push(inter);
            crossPts.push(inter);
            clipped.push(pB);
          }
        }

        const cleaned = cleanPolygon(clipped);
        if (cleaned.length >= 3) {
          nextFaces.push({ ...face, pts: cleaned });
        }
        if (crossPts.length >= 2) {
          capSegments.push([crossPts[0], crossPts[1]]);
        }
      }

      // Build the new cap polygon on plane `n . x = d` from all intersection points
      if (capSegments.length >= 3) {
        const capPts = [];
        for (const [a, b] of capSegments) {
          if (!capPts.some((q) => Vec3.dist(q, a) < 1e-4)) capPts.push(a);
          if (!capPts.some((q) => Vec3.dist(q, b) < 1e-4)) capPts.push(b);
        }
        if (capPts.length >= 3) {
          const ordered = orderConvexPolygon(capPts, n);
          if (ordered.length >= 3) {
            nextFaces.push({
              pts: ordered,
              normal: n,
              d,
              formIndex: plane.formIndex,
              hkl: plane.hkl,
              label: plane.label,
            });
          }
        }
      }

      polyFaces = nextFaces;
    }

    // Filter out tiny degenerate faces and normalize scale + centroid
    const validFaces = [];
    for (const f of polyFaces) {
      const area = polygonArea(f.pts, f.normal);
      if (area > 1e-4 && f.pts.length >= 3) {
        validFaces.push({ ...f, area });
      }
    }

    if (validFaces.length === 0) {
      return { vertices: [], faces: [], edges: [], radius: 1 };
    }

    // Compute bounding radius (keep symmetry origin at [0,0,0] for true crystallographic center,
    // except normalize overall scale so max vertex radius ~ 1.0)
    let maxR = 0;
    for (const f of validFaces) {
      for (const p of f.pts) {
        const r = Vec3.len(p);
        if (r > maxR) maxR = r;
      }
    }
    const scale = maxR > 1e-5 ? 1.0 / maxR : 1.0;

    // Weld vertices and build edge list
    const vertices = [];
    const findOrAddVert = (p) => {
      const sp = [p[0] * scale, p[1] * scale, p[2] * scale];
      for (let i = 0; i < vertices.length; i++) {
        if (Vec3.dist(vertices[i], sp) < 1e-4) return i;
      }
      vertices.push(sp);
      return vertices.length - 1;
    };

    const edgeSet = new Map();
    const faces = validFaces.map((f, faceIdx) => {
      const indices = [];
      const points = [];
      for (const p of f.pts) {
        const vi = findOrAddVert(p);
        if (indices.length === 0 || indices[indices.length - 1] !== vi) {
          indices.push(vi);
          points.push(vertices[vi]);
        }
      }
      if (indices.length > 1 && indices[0] === indices[indices.length - 1]) {
        indices.pop();
        points.pop();
      }

      let cx = 0, cy = 0, cz = 0;
      for (const p of points) {
        cx += p[0]; cy += p[1]; cz += p[2];
      }
      const nPts = points.length || 1;
      const center = [cx / nPts, cy / nPts, cz / nPts];

      for (let i = 0; i < indices.length; i++) {
        const a = indices[i];
        const b = indices[(i + 1) % indices.length];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (!edgeSet.has(key)) edgeSet.set(key, [a, b]);
      }

      return {
        id: faceIdx,
        indices,
        points,
        normal: f.normal,
        d: f.d * scale,
        center,
        area: f.area * scale * scale,
        formIndex: f.formIndex,
        hkl: f.hkl,
        label: f.label,
      };
    });

    return {
      vertices,
      faces,
      edges: Array.from(edgeSet.values()),
      radius: 1.0,
    };
  }

  function cleanPolygon(pts) {
    const out = [];
    for (const p of pts) {
      if (out.length === 0 || Vec3.dist(out[out.length - 1], p) > 1e-5) {
        out.push(p);
      }
    }
    while (out.length > 1 && Vec3.dist(out[0], out[out.length - 1]) < 1e-5) {
      out.pop();
    }
    return out;
  }

  function orderConvexPolygon(pts, normal) {
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) {
      cx += p[0]; cy += p[1]; cz += p[2];
    }
    const center = [cx / pts.length, cy / pts.length, cz / pts.length];

    // Build orthonormal basis (u, v) on the plane with u x v = normal
    const ref = Math.abs(normal[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    const u = Vec3.norm(Vec3.cross(ref, normal));
    const v = Vec3.cross(normal, u);

    const withAngles = pts.map((p) => {
      const rel = Vec3.sub(p, center);
      return { p, ang: Math.atan2(Vec3.dot(rel, v), Vec3.dot(rel, u)) };
    });
    withAngles.sort((a, b) => a.ang - b.ang);
    return cleanPolygon(withAngles.map((x) => x.p));
  }

  function polygonArea(pts, normal) {
    if (pts.length < 3) return 0;
    let sum = [0, 0, 0];
    const p0 = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const e1 = Vec3.sub(pts[i], p0);
      const e2 = Vec3.sub(pts[i + 1], p0);
      sum = Vec3.add(sum, Vec3.cross(e1, e2));
    }
    return Math.abs(Vec3.dot(sum, normal)) * 0.5;
  }

  /**
   * Clip a 3D convex polygon against a half-space dot(n, x) <= d (or >= d when keepPositive=true)
   */
  function clipPolygonByPlane(pts, n, d, keepPositive = false) {
    if (!pts || pts.length < 3) return [];
    const out = [];
    const sign = keepPositive ? -1 : 1;
    const dists = pts.map((p) => sign * (Vec3.dot(n, p) - d));
    const tol = 1e-6;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const pA = pts[i], pB = pts[j];
      const dA = dists[i], dB = dists[j];
      const inA = dA <= tol;
      const inB = dB <= tol;
      if (inA && inB) {
        out.push(pB);
      } else if (inA && !inB) {
        const t = dA / (dA - dB);
        out.push(Vec3.lerp(pA, pB, t));
      } else if (!inA && inB) {
        const t = dA / (dA - dB);
        out.push(Vec3.lerp(pA, pB, t));
        out.push(pB);
      }
    }
    return cleanPolygon(out);
  }

  /**
   * Format Miller index [h,k,l] (or 4-index hexagonal) to HTML with overbars
   */
  function formatMillerHTML(hkl, isHex = false, braces = false) {
    if (!hkl) return '';
    const vals = isHex ? [hkl[0], hkl[1], -(hkl[0] + hkl[1]), hkl[2]] : [hkl[0], hkl[1], hkl[2]];
    const parts = vals.map((v) => {
      const r = Math.round(v * 10) / 10;
      if (r < 0) return `<span class="bar">${Math.abs(r)}</span>`;
      return `${r}`;
    });
    const open = braces ? '{' : '(';
    const close = braces ? '}' : ')';
    return `${open}${parts.join('')}${close}`;
  }

  global.Math3D = {
    EPS,
    Vec3,
    Mat3,
    Quat,
    buildLatticeBasis,
    generatePointGroup,
    extractSymmetryElements,
    buildPolyhedronFromPlanes,
    clipPolygonByPlane,
    formatMillerHTML,
  };
})(window);
