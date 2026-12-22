// Crystallographic Stereographic Projection Math Library (Goldschmidt phi, rho convention)
// Coordinate basis (u, v, w):
//   u = +b (010) -> screen Right  (phi = 0°,   rho = 90°)
//   v = -a (-100)-> screen Up     (phi = -90°, rho = 90°); so +a (100) is Down (phi = 90°, rho = 90°)
//   w = +c (001) -> out of screen (rho = 0°)
// Check right-handedness: a x b = (0,-1,0) x (1,0,0) = (0,0,1) = +c.
(function (global) {
  'use strict';

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const EPS = 1e-9;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function wrapPhi(deg) {
    let a = ((deg + 180) % 360 + 360) % 360 - 180;
    if (Math.abs(a + 180) < 1e-7) a = 180;
    if (Math.abs(a) < 1e-7) a = 0;
    return a;
  }

  function wrapAngle180(deg) {
    let a = ((deg + 180) % 360 + 360) % 360 - 180;
    if (Math.abs(a) < 1e-7) a = 0;
    return a;
  }

  // Vector helpers
  function vec(u, v, w) {
    return { u: u, v: v, w: w };
  }

  function dot(a, b) {
    return a.u * b.u + a.v * b.v + a.w * b.w;
  }

  function cross(a, b) {
    return {
      u: a.v * b.w - a.w * b.v,
      v: a.w * b.u - a.u * b.w,
      w: a.u * b.v - a.v * b.u
    };
  }

  function norm(a) {
    return Math.sqrt(a.u * a.u + a.v * a.v + a.w * a.w);
  }

  function normalize(a) {
    const n = norm(a);
    if (n < EPS) return { u: 0, v: 0, w: 1 };
    return { u: a.u / n, v: a.v / n, w: a.w / n };
  }

  function negate(a) {
    return { u: -a.u, v: -a.v, w: -a.w };
  }

  function add(a, b) {
    return { u: a.u + b.u, v: a.v + b.v, w: a.w + b.w };
  }

  function scale(a, s) {
    return { u: a.u * s, v: a.v * s, w: a.w * s };
  }

  // Convert Goldschmidt (phiDeg, rhoDeg) -> unit vector (u, v, w)
  function phiRhoToVec(phiDeg, rhoDeg) {
    const phi = phiDeg * DEG2RAD;
    const rho = clamp(rhoDeg, 0, 180) * DEG2RAD;
    const sinR = Math.sin(rho);
    return {
      u: sinR * Math.cos(phi),
      v: -sinR * Math.sin(phi),
      w: Math.cos(rho)
    };
  }

  // Convert unit vector (u, v, w) -> { phi, rho } in degrees
  function vecToPhiRho(p) {
    const n = normalize(p);
    const rho = Math.acos(clamp(n.w, -1, 1)) * RAD2DEG;
    let phi = 0;
    if (Math.hypot(n.u, n.v) > 1e-8) {
      phi = Math.atan2(-n.v, n.u) * RAD2DEG;
    }
    phi = wrapPhi(phi);
    return { phi: phi, rho: rho };
  }

  // Convert Miller indices (h, k, l) (cubic/orthogonal) -> unit vector
  // a = (0, -1, 0), b = (1, 0, 0), c = (0, 0, 1) => h*a + k*b + l*c = (k, -h, l)
  function millerToVec(h, k, l) {
    return normalize({ u: k, v: -h, w: l });
  }

  // Convert unit vector to approximate small-integer Miller [u v w] / (h k l)
  function vecToApproxMiller(p) {
    const n = normalize(p);
    // crystallographic (a, b, c) = (-v, u, w)
    const vals = [-n.v, n.u, n.w];
    const maxAbs = Math.max(Math.abs(vals[0]), Math.abs(vals[1]), Math.abs(vals[2]));
    if (maxAbs < EPS) return [0, 0, 1];
    let best = null;
    let bestAng = Infinity;
    for (let mult = 1; mult <= 6; mult++) {
      const scaled = vals.map(function (x) { return (x / maxAbs) * mult; });
      const rounded = scaled.map(function (x) { return Math.round(x); });
      if (rounded[0] === 0 && rounded[1] === 0 && rounded[2] === 0) continue;
      const candVec = millerToVec(rounded[0], rounded[1], rounded[2]);
      const ang = angleBetween(n, candVec);
      if (ang < bestAng) {
        bestAng = ang;
        best = rounded;
      }
      if (ang < 0.25) break;
    }
    if (!best || bestAng > 1.5) return null;
    const g = gcd3(Math.abs(best[0]), Math.abs(best[1]), Math.abs(best[2]));
    return [best[0] / g, best[1] / g, best[2] / g];
  }

  // Parse user input like "111", "(111)", "-1 1 0", "-110", "1,-1,1", "1̄10" into [h, k, l]
  function parseMillerString(raw) {
    if (raw === null || raw === undefined) return null;
    let s = String(raw).trim();
    if (!s) return null;
    // Strip enclosing parentheses/brackets/braces
    s = s.replace(/^[\(\[\{]\s*/, '').replace(/\s*[\)\]\}]$/, '').trim();
    // Convert overbar digit (e.g. 1\u0304) to -1
    s = s.replace(/(\d)\u0304/g, '-$1');
    // Normalize unicode minus
    s = s.replace(/[−–—]/g, '-');

    // Case 1: Space or comma separated integers
    if (/[\s,]/.test(s)) {
      const parts = s.split(/[\s,]+/).filter(Boolean);
      if (parts.length !== 3) return null;
      const nums = parts.map(function (x) { return parseInt(x, 10); });
      if (nums.some(isNaN)) return null;
      if (nums[0] === 0 && nums[1] === 0 && nums[2] === 0) return null;
      return nums;
    }

    // Case 2: Compact digits with optional '-' signs, e.g. "111", "-110", "1-11"
    const tokens = s.match(/-?\d/g);
    if (tokens && tokens.length === 3 && tokens.join('') === s) {
      const nums = tokens.map(function (x) { return parseInt(x, 10); });
      if (nums[0] === 0 && nums[1] === 0 && nums[2] === 0) return null;
      return nums;
    }
    return null;
  }

  function gcd(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) {
      const t = b;
      b = a % b;
      a = t;
    }
    return a || 1;
  }

  function gcd3(a, b, c) {
    return gcd(gcd(a, b), c);
  }

  function formatMillerNumber(n) {
    if (n < 0) return String(Math.abs(n)) + '\u0304'; // combining overbar e.g. 1̄
    return String(n);
  }

  function formatMillerTriple(arr, brackets) {
    if (!arr) return '';
    const open = brackets === 'zone' ? '[' : '(';
    const close = brackets === 'zone' ? ']' : ')';
    const big = Math.max(Math.abs(arr[0]), Math.abs(arr[1]), Math.abs(arr[2])) >= 10;
    const sep = big ? ' ' : '';
    return open + arr.map(formatMillerNumber).join(sep) + close;
  }

  // Stereographic projection of unit vector onto equatorial plane (xs, ys)
  // Upper hemisphere (w >= 0): projected from South Pole (0, 0, -1)
  // Lower hemisphere (w < 0):  projected from North Pole (0, 0, +1)
  function projectStereo(p) {
    const n = normalize(p);
    const upper = n.w >= -1e-9;
    const denom = upper ? (1 + Math.max(0, n.w)) : (1 - n.w);
    return {
      x: n.u / denom,
      y: n.v / denom,
      upper: upper
    };
  }

  // Inverse stereographic projection from equatorial plane (x, y) to unit vector
  function unprojectStereo(x, y, upper) {
    const r2 = x * x + y * y;
    const r2Clamped = Math.min(r2, 1);
    let sx = x;
    let sy = y;
    if (r2 > 1) {
      const s = 1 / Math.sqrt(r2);
      sx *= s;
      sy *= s;
    }
    const denom = 1 + r2Clamped;
    const u = (2 * sx) / denom;
    const v = (2 * sy) / denom;
    const wMag = (1 - r2Clamped) / denom;
    return {
      u: u,
      v: v,
      w: upper === false ? -wMag : wMag
    };
  }

  // Rotate 2D tracing-paper point by paperAngleDeg (clockwise on screen)
  // Screen math coordinates: +x right, +y up.
  // Clockwise by theta: (x', y') = (x cos t + y sin t, -x sin t + y cos t)
  function paperToNet(x, y, paperAngleDeg) {
    const t = paperAngleDeg * DEG2RAD;
    const c = Math.cos(t);
    const s = Math.sin(t);
    return {
      x: x * c + y * s,
      y: -x * s + y * c
    };
  }

  // Inverse: Wulff-net coordinates -> tracing-paper native coordinates
  function netToPaper(x, y, paperAngleDeg) {
    const t = paperAngleDeg * DEG2RAD;
    const c = Math.cos(t);
    const s = Math.sin(t);
    return {
      x: x * c - y * s,
      y: x * s + y * c
    };
  }

  // Orthonormal basis (e1, e2) perpendicular to unit vector n
  function orthoBasis(n) {
    const u = normalize(n);
    const ref = Math.abs(u.w) < 0.9 ? { u: 0, v: 0, w: 1 } : { u: 1, v: 0, w: 0 };
    const e1 = normalize(cross(ref, u));
    const e2 = normalize(cross(u, e1));
    return { e1: e1, e2: e2 };
  }

  // Angle in degrees between two unit vectors [0, 180]
  function angleBetween(a, b) {
    const na = normalize(a);
    const nb = normalize(b);
    return Math.acos(clamp(dot(na, nb), -1, 1)) * RAD2DEG;
  }

  // Sample a great circle with normal vector n into upper and lower hemisphere polylines
  // Each polyline is an array of 3D unit vectors { u, v, w }
  function sampleGreatCircle(normal, steps) {
    const N = steps || 180;
    const n = normalize(normal);
    const basis = orthoBasis(n);
    // Start at an equatorial crossing if not horizontal so polylines don't wrap mid-arc
    const horiz = Math.hypot(n.u, n.v);
    let e1, e2;
    if (horiz > 1e-7) {
      // e1 lies on the equator (w = 0)
      e1 = normalize({ u: -n.v, v: n.u, w: 0 });
      e2 = normalize(cross(n, e1));
      if (e2.w < 0) e2 = negate(e2);
      // Now t in [0, pi] has w >= 0 (upper hemisphere) and t in [pi, 2pi] has w <= 0 (lower)
      const upperPts = [];
      const lowerPts = [];
      const half = Math.max(36, Math.round(N / 2));
      for (let i = 0; i <= half; i++) {
        const t = (Math.PI * i) / half;
        const p = add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t)));
        upperPts.push(p);
      }
      for (let i = 0; i <= half; i++) {
        const t = Math.PI + (Math.PI * i) / half;
        const p = add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t)));
        lowerPts.push(p);
      }
      return { upper: [upperPts], lower: [lowerPts] };
    } else {
      // Horizontal great circle (the equator itself!)
      const ring = [];
      for (let i = 0; i <= N; i++) {
        const t = (2 * Math.PI * i) / N;
        ring.push(add(scale(basis.e1, Math.cos(t)), scale(basis.e2, Math.sin(t))));
      }
      return { upper: [ring], lower: [] };
    }
  }

  // Sample a small circle with center unit vector c and angular radius alphaDeg (0 < alpha < 180)
  // Splits cleanly into upper-hemisphere (w >= 0) and lower-hemisphere (w <= 0) arcs
  function sampleSmallCircle(centerVec, alphaDeg, steps) {
    const N = steps || 180;
    const c = normalize(centerVec);
    const alpha = clamp(alphaDeg, 0.05, 179.95) * DEG2RAD;
    const cosA = Math.cos(alpha);
    const sinA = Math.sin(alpha);

    const basis = orthoBasis(c);
    // Align e1/e2 so e2 points maximally toward +w if possible
    const horiz = Math.hypot(c.u, c.v);
    let e1 = basis.e1;
    let e2 = basis.e2;
    if (horiz > 1e-7) {
      e1 = normalize({ u: -c.v, v: c.u, w: 0 });
      e2 = normalize(cross(c, e1));
      if (e2.w < 0) e2 = negate(e2);
    }

    // w(t) = c.w * cosA + e2.w * sinA * sin(t)
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (2 * Math.PI * i) / N;
      const p = add(
        scale(c, cosA),
        scale(add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t))), sinA)
      );
      pts.push(p);
    }

    const upper = [];
    const lower = [];
    let curUpper = [];
    let curLower = [];

    function flush(arr, list) {
      if (arr.length >= 2) list.push(arr.slice());
      arr.length = 0;
    }

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) {
        const prev = pts[i - 1];
        if ((prev.w >= 0 && p.w < 0) || (prev.w < 0 && p.w >= 0)) {
          // Exact equatorial crossing interpolation
          const frac = prev.w / (prev.w - p.w);
          const mid = normalize({
            u: prev.u + (p.u - prev.u) * frac,
            v: prev.v + (p.v - prev.v) * frac,
            w: 0
          });
          if (prev.w >= 0) {
            curUpper.push(mid);
            flush(curUpper, upper);
            curLower.push(mid);
          } else {
            curLower.push(mid);
            flush(curLower, lower);
            curUpper.push(mid);
          }
        }
      }
      if (p.w >= 0) {
        curUpper.push(p);
      } else {
        curLower.push(p);
      }
    }
    flush(curUpper, upper);
    flush(curLower, lower);

    // Stitch wrap-around segment if start and end belong to same hemisphere and circle was split
    function stitch(segments) {
      if (segments.length >= 2) {
        const first = segments[0];
        const last = segments[segments.length - 1];
        const a = first[0];
        const b = last[last.length - 1];
        if (Math.hypot(a.u - b.u, a.v - b.v, a.w - b.w) < 1e-4) {
          const merged = last.slice(0, -1).concat(first);
          segments.pop();
          segments[0] = merged;
        }
      }
    }
    stitch(upper);
    stitch(lower);

    return { upper: upper, lower: lower };
  }

  // Shortest great-circle arc between two unit vectors a and b
  function sampleShortestArc(a, b, steps) {
    const N = steps || 64;
    const na = normalize(a);
    const nb = normalize(b);
    const d = clamp(dot(na, nb), -1, 1);
    const omega = Math.acos(d);
    if (omega < 1e-6) return [na];
    let axis;
    if (Math.abs(Math.PI - omega) < 1e-5) {
      axis = orthoBasis(na).e1;
    } else {
      axis = normalize(cross(na, nb));
    }
    const e2 = normalize(cross(axis, na));
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = (omega * i) / N;
      pts.push(add(scale(na, Math.cos(t)), scale(e2, Math.sin(t))));
    }
    return pts;
  }

  // Exact spherical circle-circle intersection!
  // Every great circle (c = normal, cosA = 0) and small circle (c = center, cosA = cos(alpha))
  // is a plane intersection with the unit sphere: p . c1 = d1 AND p . c2 = d2, |p| = 1.
  function intersectSphericalCircles(c1, d1, c2, d2) {
    const n1 = normalize(c1);
    const n2 = normalize(c2);
    const dot12 = dot(n1, n2);
    const det = 1 - dot12 * dot12;
    if (det < 1e-9) return []; // Parallel or identical circles
    const a = (d1 - d2 * dot12) / det;
    const b = (d2 - d1 * dot12) / det;
    const p0 = add(scale(n1, a), scale(n2, b));
    const p0sq = dot(p0, p0);
    if (p0sq > 1 + 1e-7) return []; // No intersection
    const t = Math.sqrt(Math.max(0, 1 - p0sq));
    const dir = normalize(cross(n1, n2));
    if (t < 1e-6) {
      return [normalize(p0)];
    }
    return [
      normalize(add(p0, scale(dir, t))),
      normalize(add(p0, scale(dir, -t)))
    ];
  }

  // Compute the tracing paper rotation angle (deg) needed to put two points on the SAME
  // Wulff-net meridian (great circle whose poles lie at Wulff N-S axis (0, ±1, 0))
  // A great circle lies on a Wulff meridian iff its normal n has y_net = 0 (i.e. lies along Wulff E-W axis)!
  function paperRotationForSameMeridian(p1, p2) {
    const n = cross(normalize(p1), normalize(p2));
    if (norm(n) < 1e-7) return null;
    const nn = normalize(n);
    // We want paperToNet(nn.u, nn.v, theta).y === 0
    // -nn.u * sin(t) + nn.v * cos(t) = 0  => tan(t) = nn.v / nn.u
    const theta = Math.atan2(nn.v, nn.u) * RAD2DEG;
    return wrapAngle180(theta);
  }

  // Compute the tracing paper rotation angle (deg) to align a given phiDeg with the E-W axis (right = 0°)
  function paperRotationForPhiOnEW(phiDeg) {
    // Point at (cos phi, -sin phi). paperToNet yields y_net = -cos(phi)sin(t) - sin(phi)cos(t) = -sin(phi + t) = 0
    // => t = -phiDeg (puts phi at 3 o'clock / right E-W axis)
    return wrapAngle180(-phiDeg);
  }

  global.StereoMath = {
    DEG2RAD: DEG2RAD,
    RAD2DEG: RAD2DEG,
    clamp: clamp,
    wrapPhi: wrapPhi,
    wrapAngle180: wrapAngle180,
    vec: vec,
    dot: dot,
    cross: cross,
    norm: norm,
    normalize: normalize,
    negate: negate,
    add: add,
    scale: scale,
    phiRhoToVec: phiRhoToVec,
    vecToPhiRho: vecToPhiRho,
    millerToVec: millerToVec,
    vecToApproxMiller: vecToApproxMiller,
    parseMillerString: parseMillerString,
    formatMillerTriple: formatMillerTriple,
    projectStereo: projectStereo,
    unprojectStereo: unprojectStereo,
    paperToNet: paperToNet,
    netToPaper: netToPaper,
    orthoBasis: orthoBasis,
    angleBetween: angleBetween,
    sampleGreatCircle: sampleGreatCircle,
    sampleSmallCircle: sampleSmallCircle,
    sampleShortestArc: sampleShortestArc,
    intersectSphericalCircles: intersectSphericalCircles,
    paperRotationForSameMeridian: paperRotationForSameMeridian,
    paperRotationForPhiOnEW: paperRotationForPhiOnEW
  };
})(window);
