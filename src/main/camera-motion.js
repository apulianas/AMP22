'use strict';

// How the camera pans, tilts, rolls and zooms from one frame to the next, measured on the field itself.
// Removing it leaves only the players' own movement, which is smooth enough to predict from frame to frame.

const LEVELS = 3; // Halvings below the luma plane; the finest one aligned is half resolution.
const MIN_GRADIENT = 3;
const MIN_POINTS = 24;
const MIN_STROKE = 10; // How much brighter than the field paint must be.
const MIN_MARKINGS = 70;
const MAX_CHANGE = 0.008; // Of the frame's width: real pans change speed by under 0.003 of it per 1/30 s frame.
const IDENTITY = Object.freeze({ a: 1, b: 0, c: 0, f: 0 });

function halve(source, width, height) {
  const w = width >> 1, h = height >> 1, data = new Uint8Array(w * h);
  for (let y = 0, o = 0; y < h; y++) {
    let i = y * 2 * width;
    for (let x = 0; x < w; x++, i += 2, o++) {
      data[o] = (source[i] + source[i + 1] + source[i + width] + source[i + width + 1] + 2) >> 2;
    }
  }
  return { data, width: w, height: h };
}

/** A slightly blurred copy. Crisp lines are a pixel wide here, and their edges too steep to measure by. */
function soften({ data, width, height }) {
  const across = new Uint16Array(width * height), out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = y * width, end = row + width - 1;
    across[row] = 3 * data[row] + data[row + 1];
    for (let i = row + 1; i < end; i++) across[i] = data[i - 1] + 2 * data[i] + data[i + 1];
    across[end] = data[end - 1] + 3 * data[end];
  }
  for (let y = 0; y < height; y++) {
    const above = y ? -width : 0, below = y < height - 1 ? width : 0;
    for (let i = y * width, end = i + width; i < end; i++) out[i] = (across[i + above] + 2 * across[i] + across[i + below] + 8) >> 4;
  }
  return out;
}

/** Half, quarter and eighth resolution copies of a luma plane, each with a `soft` one to align by. */
function pyramid(luma, width, height) {
  const levels = [];
  let previous = { data: luma, width, height };
  for (let level = 0; level < LEVELS; level++) {
    previous = halve(previous.data, previous.width, previous.height);
    previous.soft = soften(previous);
    levels.push(previous);
  }
  return levels;
}

/**
 * Painted field markings: strokes brighter than the field on both sides of them. Unlike a player's outline they
 * never move, so a few hash marks are better evidence of a pan than a field full of sprinting players.
 */
function markings({ data, width, height }, field) {
  const marked = new Uint8Array(width * height), d = Math.round(width / 96);
  for (let y = d; y < height - d; y++) for (let x = d, i = y * width + d; x < width - d; x++, i++) {
    const value = data[i] - MIN_STROKE;
    if (field[i - d] && field[i + d] && value > data[i - d] && value > data[i + d] ||
        field[i - d * width] && field[i + d * width] && value > data[i - d * width] && value > data[i + d * width]) marked[i] = 1;
  }
  return marked;
}

/**
 * The strongest sideways and up-and-down edge in each block of the half-resolution frame, limited to markings
 * when there are enough. The tip of a hash mark is the only sign of movement along it, so both are kept.
 */
function edgePoints(level, field) {
  const { soft: data, width, height } = level, block = Math.max(5, Math.round(width / 60));
  const marked = field && markings(level, field);
  const columns = Math.floor((width - 4) / block), rows = Math.floor((height - 4) / block);
  const collect = only => {
    const xs = [], ys = [];
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const top = 2 + row * block, left = 2 + column * block;
      let bestX = MIN_GRADIENT * 2, bestY = MIN_GRADIENT * 2, atX = -1, atY = -1;
      for (let y = top; y < top + block; y++) for (let i = y * width + left, end = i + block; i < end; i++) {
        if (only && !(only[i] || only[i - 1] || only[i + 1] || only[i - width] || only[i + width])) continue;
        const gx = Math.abs(data[i + 1] - data[i - 1]), gy = Math.abs(data[i + width] - data[i - width]);
        if (gx > bestX) { bestX = gx; atX = i; }
        if (gy > bestY) { bestY = gy; atY = i; }
      }
      if (atX >= 0) { xs.push(atX % width); ys.push((atX / width) | 0); }
      if (atY >= 0 && atY !== atX) { xs.push(atY % width); ys.push((atY / width) | 0); }
    }
    return { xs, ys };
  };
  let found = marked ? collect(marked) : null;
  const painted = !!found && found.xs.length >= MIN_MARKINGS;
  if (!painted) found = collect(null);
  return { count: found.xs.length, x: Float32Array.from(found.xs), y: Float32Array.from(found.ys), painted, cx: width, cy: height };
}

/** Brightness and gradient of half-resolution points in a coarser copy of the same frame. */
function sampleAt(points, { soft: data, width, height }, scale) {
  const out = { count: 0, x: new Float32Array(points.count), y: new Float32Array(points.count),
    value: new Float32Array(points.count), gx: new Float32Array(points.count), gy: new Float32Array(points.count) };
  for (let k = 0; k < points.count; k++) {
    const x = Math.round((points.x[k] + 0.5) / scale - 0.5), y = Math.round((points.y[k] + 0.5) / scale - 0.5);
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
    const i = y * width + x, n = out.count++;
    out.x[n] = x; out.y[n] = y; out.value[n] = data[i];
    out.gx[n] = (data[i + 1] - data[i - 1]) / 2; out.gy[n] = (data[i + width] - data[i - width]) / 2;
  }
  return out;
}

/** Solves a symmetric positive 4x4 system in place; false when the points cannot determine it. */
function solve(matrix, vector) {
  const n = 4;
  for (let k = 0; k < n; k++) {
    for (let i = k; i < n; i++) {
      let sum = matrix[i * n + k];
      for (let j = 0; j < k; j++) sum -= matrix[i * n + j] * matrix[k * n + j];
      if (i === k) {
        if (!(sum > 1e-6)) return false;
        matrix[k * n + k] = Math.sqrt(sum);
      } else matrix[i * n + k] = sum / matrix[k * n + k];
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) vector[i] -= matrix[i * n + j] * vector[j];
    vector[i] /= matrix[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) vector[i] -= matrix[j * n + i] * vector[j];
    vector[i] /= matrix[i * n + i];
  }
  return true;
}

// A transform {a, b, c, f} takes (x, y) to (a x - b y + c, b x + a y + f): pan, tilt, roll and zoom, but no
// shear. Allowing shear lets sprinting players and evenly spaced hash marks explain each other.
function apply(t, x, y) {
  return { x: t.a * x - t.b * y + t.c, y: t.b * x + t.a * y + t.f };
}

/** `after` applied to the result of `before`. */
function compose(after, before) {
  return {
    a: after.a * before.a - after.b * before.b, b: after.a * before.b + after.b * before.a,
    c: after.a * before.c - after.b * before.f + after.c, f: after.b * before.c + after.a * before.f + after.f,
  };
}

function invert(t) {
  const det = t.a * t.a + t.b * t.b, a = t.a / det, b = -t.b / det;
  return { a, b, c: -(a * t.c - b * t.f), f: -(b * t.c + a * t.f) };
}

/** How much larger things get, for example 1.01 while zooming in. */
function zoom(t) {
  return Math.hypot(t.a, t.b);
}

// Pixel centres of a halved image sit between those of the finer one, so changing levels shifts the origin.
function toLevel(t, scale) {
  const o = (scale - 1) / 2;
  return { a: t.a, b: t.b, c: (t.a * o - t.b * o + t.c - o) / scale, f: (t.b * o + t.a * o + t.f - o) / scale };
}
function fromLevel(t, scale) {
  const o = (scale - 1) / 2;
  return { a: t.a, b: t.b, c: t.c * scale + o - t.a * o + t.b * o, f: t.f * scale + o - t.b * o - t.a * o };
}

/** Mean capped brightness difference of the points under `t`; the cap stops moving players from deciding. */
function cost(points, to, t, cap) {
  const { soft: data, width, height } = to;
  let total = 0, used = 0;
  for (let k = 0; k < points.count; k++) {
    const x = Math.round(t.a * points.x[k] - t.b * points.y[k] + t.c), y = Math.round(t.b * points.x[k] + t.a * points.y[k] + t.f);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const difference = Math.abs(data[y * width + x] - points.value[k]);
    total += difference < cap ? difference : cap;
    used++;
  }
  // Transforms that push most of the field out of view must not win by having little left to compare.
  return used < points.count / 2 || used < MIN_POINTS ? Infinity : total / used;
}

/** Gauss-Newton alignment at one level. Returns the refined transform with how well the field agrees. */
function refine(points, from, to, start, iterations, tightest) {
  const unit = from.width / 2, cx = (from.width - 1) / 2, cy = (from.height - 1) / 2;
  const { soft: data, width, height } = to;
  const hessian = new Float64Array(16), gradient = new Float64Array(4), moved = [0, 0, 0, 0];
  let t = start, spread = 28, result = null;
  for (let iteration = 0; iteration < iterations; iteration++) {
    hessian.fill(0); gradient.fill(0);
    let used = 0, weights = 0, error = 0;
    for (let k = 0; k < points.count; k++) {
      const px = points.x[k], py = points.y[k];
      const x = t.a * px - t.b * py + t.c, y = t.b * px + t.a * py + t.f;
      const ix = Math.floor(x), iy = Math.floor(y);
      if (ix < 0 || iy < 0 || ix >= width - 1 || iy >= height - 1) continue;
      const fx = x - ix, fy = y - iy, i = iy * width + ix;
      const residual = (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) +
        (data[i + width] * (1 - fx) + data[i + width + 1] * fx) * fy - points.value[k];
      used++;
      const ratio = residual / spread;
      if (ratio > 1 || ratio < -1) continue;
      const root = 1 - ratio * ratio, weight = root * root;
      weights += weight;
      error += weight * Math.abs(residual);
      const gx = points.gx[k], gy = points.gy[k], u = (px - cx) / unit, v = (py - cy) / unit;
      const j2 = gx * u + gy * v, j3 = gy * u - gx * v;
      const w0 = weight * gx, w1 = weight * gy, w2 = weight * j2, w3 = weight * j3;
      gradient[0] += w0 * residual; gradient[1] += w1 * residual; gradient[2] += w2 * residual; gradient[3] += w3 * residual;
      hessian[0] += w0 * gx; hessian[4] += w1 * gx; hessian[5] += w1 * gy;
      hessian[8] += w2 * gx; hessian[9] += w2 * gy; hessian[10] += w2 * j2;
      hessian[12] += w3 * gx; hessian[13] += w3 * gy; hessian[14] += w3 * j2; hessian[15] += w3 * j3;
    }
    if (used < MIN_POINTS || weights < MIN_POINTS / 2) return null;
    // Parallel yard lines do not reveal movement along them, so hold that to the camera's inertia.
    for (let j = 0; j < 4; j++) {
      const prior = weights * (j < 2 ? 0.5 : 1);
      hessian[j * 5] += prior;
      gradient[j] += prior * moved[j];
    }
    if (!solve(hessian, gradient)) return null;
    for (let j = 0; j < 4; j++) moved[j] -= gradient[j];
    result = { used, inliers: weights / used, error: error / weights };
    // Inverse compositional step: undo the small motion the previous frame would need to match.
    const [dx, dy, s, r] = gradient;
    const a = 1 + s / unit, b = r / unit;
    t = compose(t, invert({ a, b, c: dx - (a - 1) * cx + b * cy, f: dy - b * cx - (a - 1) * cy }));
    spread = Math.max(tightest, spread * 0.75);
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(s) + Math.abs(r) < 0.01) break;
  }
  return { t, ...result };
}

/**
 * The transform carrying each field position in `previous` to where it is in `next`, in luma pixels. Each is a
 * pyramid with an optional half-resolution `field` mask. `guess` is the last frame's motion. Returns null when
 * too little of the field shows to tell.
 */
function estimate(previous, next, guess = IDENTITY) {
  const points = previous.points ||= edgePoints(previous.levels[0], previous.field);
  const at = [0, 1, 2].map(level => sampleAt(points, previous.levels[level], 2 ** level));
  const align = (start, from) => {
    let t = start, result = null;
    for (let level = from; level >= 0; level--) {
      result = refine(at[level], previous.levels[level], next.levels[level], toLevel(t, 2 ** (level + 1)), level ? 8 : 6, level ? 14 : 12);
      if (!result) return null;
      t = fromLevel(result.t, 2 ** (level + 1));
    }
    const centre = apply(t, points.cx, points.cy), expected = apply(guess, points.cx, points.cy);
    const change = Math.hypot(centre.x - expected.x, centre.y - expected.y);
    return { ...result, t, change, score: cost(at[1], next.levels[1], toLevel(t, 4), 24) + change * 0.1 };
  };
  let best = align(guess, 1);
  if (!best || best.change > MAX_CHANGE * points.cx * 2 || best.inliers < 0.45) {
    for (const start of [guess, IDENTITY]) {
      const other = align(start, 2);
      if (other && (!best || other.score < best.score)) best = other;
    }
  }
  if (!best) return null;
  const { t, inliers, error } = best, z = zoom(t);
  if (![t.a, t.b, t.c, t.f].every(Number.isFinite) || z < 0.85 || z > 1.18) return null;
  return { ...t, inliers, error, painted: points.painted };
}

module.exports = { IDENTITY, pyramid, estimate, apply, compose, invert, zoom };
