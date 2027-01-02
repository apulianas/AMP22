'use strict';

// Follows one player through All-22 film. Three independent kinds of evidence have to agree: what this player
// looks like (a correlation filter), the colours of their uniform, and where someone moving at human speed
// could be once the camera's own movement is taken out.

const camera = require('./camera-motion');
const { createFFT } = require('./fft');

const COLUMNS = 32, ROWS = 64, CELLS = COLUMNS * ROWS;
const PER_HEIGHT = 32; // Window cells per body height: the window is one height wide and two tall.
const CHANNEL_PAIRS = 5;
const BODY_BELOW = 0.14; // The window is centred this far below the chest, in body heights.
const SHARPNESS = 1.7; // Width of the response the filter is trained to give, in cells.
const Y_BINS = 8, C_BINS = 32, COLOR_BINS = Y_BINS * C_BINS * C_BINS;

// Distances are in body heights and times in frames of 1/30 s. Players change speed by under 8 m/s each second,
// but the chest also moves against the body: crouching, leaning and driving off the line.
const TUNING = {
  paths: 8,
  color: 0.45, // Share of the evidence that comes from uniform colours.
  motion: 0.035, // Cost of straying from the predicted position.
  hidden: 0.27, // What a frame is worth when nothing there looks like the player.
  anchor: 0.35, // Share of the filter that always remembers the clicked frame.
  learn: 0.035, learnAlone: 0.06,
  alone: 0.95, // The least an isolated body in the right colours counts as looking like the player.
  lead: 1.2,
  gate: 20,
  most: 9, // The most one frame's surprise can count, since a player changing stance also moves their chest.
  taken: 0.6, // How much less a body counts when it is already known to be someone else.
  clearAfter: 12, // Frames in the open before that alone identifies someone.
  searchAfter: 4, // Frames out of sight before looking further away.
  measured: 0.052, drift: 0.006, push: 0.008,
  crowd: 0.35,
};

const fft = createFFT(COLUMNS, ROWS);
const taper = new Float64Array(CELLS);
const target = { re: new Float64Array(CELLS), im: new Float64Array(CELLS) };
for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) {
  const dx = x - COLUMNS / 2, dy = y - ROWS / 2;
  const edge = Math.cos(Math.PI * dx / COLUMNS) ** 2 * Math.cos(Math.PI * dy / ROWS) ** 2;
  taper[y * COLUMNS + x] = edge * Math.exp(-0.5 * ((dx / 8.5) ** 2 + (dy / 16) ** 2));
  const wx = x < COLUMNS / 2 ? x : x - COLUMNS, wy = y < ROWS / 2 ? y : y - ROWS;
  target.re[y * COLUMNS + x] = Math.exp(-0.5 * (wx * wx + wy * wy) / SHARPNESS ** 2);
}
fft.forward(target.re, target.im);
const TAPERED = taper.reduce((sum, value) => sum + value, 0);

const clamp = (value, low, high) => value < low ? low : value > high ? high : value;

function colorBin(y, u, v) {
  return ((y >> 5) * C_BINS + (u >> 3)) * C_BINS + (v >> 3);
}

/** Smooths a sparse colour histogram across neighbouring shades so a slightly different one still counts. */
function spreadColors(counts) {
  const out = new Float32Array(COLOR_BINS);
  for (let y = 0; y < Y_BINS; y++) for (let u = 0; u < C_BINS; u++) for (let v = 0; v < C_BINS; v++) {
    const value = counts[(y * C_BINS + u) * C_BINS + v];
    if (!value) continue;
    for (let dy = -1; dy <= 1; dy++) for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) {
      const ny = y + dy, nu = u + du, nv = v + dv;
      if (ny < 0 || nu < 0 || nv < 0 || ny >= Y_BINS || nu >= C_BINS || nv >= C_BINS) continue;
      out[(ny * C_BINS + nu) * C_BINS + nv] += value * (dy ? 0.3 : 1) * (du ? 0.5 : 1) * (dv ? 0.5 : 1);
    }
  }
  return out;
}

/**
 * Means over any box within `radius` of a half-resolution point, from a summed-area table. Anything outside
 * the frame or that radius counts as empty.
 */
function boxMeans(frame, cx, cy, radiusX, radiusY, value) {
  const { halfWidth: w, halfHeight: h } = frame;
  const left = clamp(Math.floor(cx - radiusX), 0, w), top = clamp(Math.floor(cy - radiusY), 0, h);
  const right = clamp(Math.ceil(cx + radiusX), left, w), bottom = clamp(Math.ceil(cy + radiusY), top, h);
  const width = right - left, height = bottom - top, stride = width + 1;
  const table = new Float32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0, i = (top + y) * w + left; x < width; x++, i++) {
      row += value(i, top + y, left + x);
      table[(y + 1) * stride + x + 1] = table[y * stride + x + 1] + row;
    }
  }
  return (x, y, boxWidth, boxHeight) => {
    const x0 = clamp(Math.round(x - boxWidth / 2) - left, 0, width), x1 = clamp(Math.round(x + boxWidth / 2) - left, 0, width);
    const y0 = clamp(Math.round(y - boxHeight / 2) - top, 0, height), y1 = clamp(Math.round(y + boxHeight / 2) - top, 0, height);
    if (x1 <= x0 || y1 <= y0) return 0;
    return (table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0]) / (boxWidth * boxHeight);
  };
}

function createWindow() {
  return Array.from({ length: CHANNEL_PAIRS }, () => ({ re: new Float64Array(CELLS), im: new Float64Array(CELLS) }));
}

const patch = new Float64Array(CELLS);

/**
 * Reads the window centred on a point into paired feature channels: brightness, body outline, chroma, edge
 * directions and uniform colours, all tapered towards the window's edge. Returns the share of it inside the frame.
 */
function readWindow(frame, x, y, cell, favour, out) {
  const level = cell < 1.6 ? 0 : cell < 3.2 ? 1 : 2, scale = 2 ** level;
  const { data, width, height } = level ? frame.levels[level - 1] : { data: frame.luma, width: frame.width, height: frame.height };
  const { halfWidth, halfHeight, field, uAt, vAt, data: chroma, base } = frame;
  const left = x - COLUMNS / 2 * cell, top = y - ROWS / 2 * cell;
  let sum = 0, squares = 0, weight = 0;
  for (let row = 0, i = 0; row < ROWS; row++) {
    const atY = top + row * cell, outsideY = atY < 0 || atY > frame.height - 1;
    const py = clamp((atY + 0.5) / scale - 0.5, 0, height - 1.001), iy = py | 0, fy = py - iy;
    const cy = clamp((atY / 2) | 0, 0, halfHeight - 1) * halfWidth;
    for (let column = 0; column < COLUMNS; column++, i++) {
      const atX = left + column * cell;
      if (outsideY || atX < 0 || atX > frame.width - 1) {
        patch[i] = NaN;
        out[0].im[i] = out[1].re[i] = out[1].im[i] = out[4].re[i] = out[4].im[i] = 0;
        continue;
      }
      const px = clamp((atX + 0.5) / scale - 0.5, 0, width - 1.001), ix = px | 0, fx = px - ix, k = iy * width + ix;
      const value = (data[k] * (1 - fx) + data[k + 1] * fx) * (1 - fy) + (data[k + width] * (1 - fx) + data[k + width + 1] * fx) * fy;
      patch[i] = value;
      const w = taper[i];
      sum += w * value; squares += w * value * value; weight += w;
      const c = cy + clamp((atX / 2) | 0, 0, halfWidth - 1), u = chroma[uAt + c], v = chroma[vAt + c], standing = field[c] ? 0 : 1;
      out[0].im[i] = standing * w;
      out[1].re[i] = (u - base.u) / 14 * w; out[1].im[i] = (v - base.v) / 14 * w;
      out[4].re[i] = standing ? favour[colorBin(value | 0, u, v)] * w : 0;
      out[4].im[i] = 0;
    }
  }
  const mean = weight ? sum / weight : 0, spread = Math.sqrt(Math.max(36, weight ? squares / weight - mean * mean : 0));
  let steep = 0;
  for (let row = 0, i = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++, i++) {
    let gx = column && column < COLUMNS - 1 ? patch[i + 1] - patch[i - 1] : 0, gy = row && row < ROWS - 1 ? patch[i + COLUMNS] - patch[i - COLUMNS] : 0;
    if (gx !== gx) gx = 0;
    if (gy !== gy) gy = 0;
    const size = Math.sqrt(gx * gx + gy * gy);
    steep += size * taper[i];
    out[2].re[i] = gx; out[2].im[i] = gy; out[3].re[i] = size;
  }
  steep = steep / TAPERED + 4;
  for (let i = 0; i < CELLS; i++) {
    const w = taper[i], value = patch[i], gx = out[2].re[i], gy = out[2].im[i], size = out[3].re[i];
    out[0].re[i] = value === value ? clamp((value - mean) / spread, -2.5, 2.5) * w : 0;
    // Edge direction, ignoring which side is brighter, in four overlapping bins.
    const strength = size ? w * 1.6 / (size + steep) / size : 0, along = (gx * gx - gy * gy) * strength, diagonal = 2 * gx * gy * strength;
    out[2].re[i] = along > 0 ? along : 0; out[2].im[i] = along < 0 ? -along : 0;
    out[3].re[i] = diagonal > 0 ? diagonal : 0; out[3].im[i] = diagonal < 0 ? -diagonal : 0;
  }
  for (const { re, im } of out) fft.forward(re, im);
  return weight / TAPERED;
}

/** A correlation filter: what the player looks like, learned from windows centred on them. */
class Appearance {
  constructor() { this.pairs = createWindow(); this.energy = new Float64Array(CELLS); this.seen = 0; }

  learn(samples, rate) {
    const { pairs, energy } = this, keep = this.seen ? 1 - rate : 0, take = this.seen ? rate : 1;
    this.seen++;
    for (let p = 0; p < CHANNEL_PAIRS; p++) {
      const { re, im } = samples[p], out = pairs[p];
      for (let i = 0; i < CELLS; i++) {
        // conj(target) * sample
        out.re[i] = out.re[i] * keep + take * (target.re[i] * re[i] + target.im[i] * im[i]);
        out.im[i] = out.im[i] * keep + take * (target.re[i] * im[i] - target.im[i] * re[i]);
      }
    }
    let mean = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) {
      // Each pair holds two real channels; averaging opposite frequencies gives their combined energy exactly.
      const i = y * COLUMNS + x, mirror = (y ? ROWS - y : 0) * COLUMNS + (x ? COLUMNS - x : 0);
      let sum = 0;
      for (let p = 0; p < CHANNEL_PAIRS; p++) {
        const { re, im } = samples[p];
        sum += re[i] * re[i] + im[i] * im[i] + re[mirror] * re[mirror] + im[mirror] * im[mirror];
      }
      energy[i] = energy[i] * keep + take * sum / 2;
      mean += energy[i];
    }
    this.floor = mean / CELLS * 0.05;
  }

  /** Adds this filter's opinion of a window to a frequency-domain response. */
  respond(samples, outRe, outIm, weight) {
    const { pairs, energy, floor } = this;
    for (let p = 0; p < CHANNEL_PAIRS; p++) {
      const a = pairs[p], b = samples[p];
      for (let i = 0; i < CELLS; i++) {
        const scale = weight / (energy[i] + floor);
        outRe[i] += (a.re[i] * b.re[i] + a.im[i] * b.im[i]) * scale;
        outIm[i] += (a.re[i] * b.im[i] - a.im[i] * b.re[i]) * scale;
      }
    }
  }
}

/** Which colours belong to one player rather than to everyone and everything else in view: +1 to -1. */
function learnColors(frame, { x, y, height }) {
  const { field, halfWidth: w, halfHeight: h, data, luma, width, uAt, vAt } = frame;
  const own = new Float64Array(COLOR_BINS), others = new Float64Array(COLOR_BINS);
  const cx = x / 2, cy = y / 2 + 0.17 * height / 2, rx = 0.2 * height / 2, ry = 0.5 * height / 2;
  let mine = 0, rest = 0;
  for (let row = 0, i = 0; row < h; row++) for (let column = 0; column < w; column++, i++) {
    if (field[i]) continue;
    const bin = colorBin(luma[row * 2 * width + column * 2], data[uAt + i], data[vAt + i]);
    const distance = ((column - cx) / rx) ** 2 + ((row - cy) / ry) ** 2;
    if (distance <= 1) { const weight = 1.2 - distance; own[bin] += weight; mine += weight; }
    else if (distance > 2.2) { others[bin]++; rest++; }
  }
  const a = spreadColors(own), b = spreadColors(others), favour = new Float32Array(COLOR_BINS);
  for (let i = 0; i < COLOR_BINS; i++) {
    const p = a[i] / Math.max(1, mine), q = b[i] / Math.max(1, rest);
    favour[i] = (p - q * 0.9 - 0.0004) / (p + q * 0.9 + 0.0012);
  }
  return favour;
}

/** How much of a body-sized box is this player's colours, less what is any other colour. */
function colorMap(frame, favour, x, y, height, reach) {
  const { field, data, luma, width, uAt, vAt } = frame;
  const mean = boxMeans(frame, x / 2, (y + 0.1 * height) / 2, reach / 2 + height * 0.2, reach / 2 + height * 0.4, (i, row, column) =>
    field[i] ? 0 : favour[colorBin(luma[row * 2 * width + column * 2], data[uAt + i], data[vAt + i])]);
  const boxWidth = 0.3 * height / 2, boxHeight = 0.62 * height / 2;
  return (px, py) => mean(px / 2, (py + 0.08 * height) / 2, boxWidth, boxHeight);
}

/** What the player looks like, shared by tracking away from a click in both directions. */
function describe(frame, seed, favour = learnColors(frame, seed)) {
  const window = createWindow(), appearance = new Appearance();
  readWindow(frame, seed.x, seed.y + BODY_BELOW * seed.height, seed.height / PER_HEIGHT, favour, window);
  appearance.learn(window, 1);
  return { favour, appearance, window, color: Math.max(0.12, colorMap(frame, favour, seed.x, seed.y, seed.height, 4)(seed.x, seed.y)) };
}

/**
 * Follows one player away from a clicked frame. Where players cross it keeps several possible paths, and lets
 * the frames after the crossing decide between them instead of committing to whoever is nearest at the time.
 */
class PlayerTracker {
  constructor(seed, description, options = {}) {
    this.options = { ...TUNING, ...options };
    this.favour = description.favour;
    this.original = description.appearance;
    this.recent = new Appearance();
    this.recent.learn(description.window, 1);
    this.window = createWindow();
    this.usualColor = description.color;
    this.usualMatch = 0.6;
    this.frames = 0;
    this.paths = [{ x: seed.x, y: seed.y, height: seed.height, vx: 0, vy: 0, p: 0.01 ** 2, c: 0, v: 0.05 ** 2, score: 0, missing: 0, clear: 99,
      node: { x: seed.x, y: seed.y, height: seed.height, state: 'seen', looks: 1, crowd: 0, lead: 9, parent: null } }];
  }

  /** Response and colour around a point, shared by the paths that are near it. */
  look(frame, x, y, height) {
    const inside = readWindow(frame, x, y + BODY_BELOW * height, height / PER_HEIGHT, this.favour, this.window);
    const re = new Float64Array(CELLS), im = new Float64Array(CELLS), { anchor } = this.options;
    this.original.respond(this.window, re, im, anchor);
    this.recent.respond(this.window, re, im, 1 - anchor);
    fft.inverse(re, im);
    const standing = boxMeans(frame, x / 2, y / 2, height * 0.7, height * 0.8, i => frame.field[i] ? 0 : 1);
    return { x, y, height, inside, response: re, colors: colorMap(frame, this.favour, x, y, height, height * 0.9), standing };
  }

  /** How much of the space either side of a body is taken by something else: 0 standing alone, 1 in a pile. */
  crowding(view, x, y) {
    const h = view.height / 2, middle = y / 2 + 0.12 * h, { standing } = view;
    const beside = Math.max(standing(x / 2 - 0.34 * h, middle, 0.22 * h, 0.7 * h), standing(x / 2 + 0.34 * h, middle, 0.22 * h, 0.7 * h));
    return clamp((beside - 0.12) / this.options.crowd, 0, 1);
  }

  /** Bodies in this player's colours around a point, most convincing first. */
  search(frame, px, py, height, spread) {
    const reach = Math.min(2.6, Math.sqrt(spread * 9)) * height, colors = colorMap(frame, this.favour, px, py, height, reach * 2);
    const step = height * 0.1, steps = Math.floor(reach / step), size = steps * 2 + 3, values = new Float32Array(size * size);
    const found = [];
    for (let j = -steps; j <= steps; j++) for (let i = -steps; i <= steps; i++) {
      if (i * i + j * j <= steps * steps) values[(j + steps + 1) * size + i + steps + 1] = colors(px + i * step, py + j * step) / this.usualColor - 0.25 * (i * i + j * j) * 0.01 / spread;
    }
    for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
      const at = j * size + i, value = values[at];
      if (value < 0.5 || Math.hypot(i - steps - 1, j - steps - 1) < 4) continue;
      if (value >= values[at - 1] && value > values[at + 1] && value >= values[at - size] && value > values[at + size]) {
        found.push({ value, x: px + (i - steps - 1) * step, y: py + (j - steps - 1) * step });
      }
    }
    return found.sort((a, b) => b.value - a.value).slice(0, 4);
  }

  candidates(view, px, py, spread, others, clear, around = { x: px, y: py }) {
    const { options } = this, { response, colors, inside } = view, cell = view.height / PER_HEIGHT;
    const ox = (px - view.x) / cell, oy = (py - view.y) / cell;
    const reach = around.value ? 6 : Math.min(12, Math.ceil(Math.sqrt(spread * options.gate) * PER_HEIGHT));
    const size = reach * 2 + 3, scores = new Float32Array(size * size).fill(-1e9), list = [];
    const centreX = Math.round((around.x - view.x) / cell), centreY = Math.round((around.y - view.y) / cell), unit = 1 / (PER_HEIGHT * PER_HEIGHT * spread);
    const usualMatch = this.usualMatch * Math.max(0.35, inside), usualColor = this.usualColor * Math.max(0.35, inside);
    for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
      const dx = centreX + i - 1 - reach, dy = centreY + j - 1 - reach;
      if (dx < -14 || dx > 14 || dy < -28 || dy > 28) continue;
      const match = response[((dy + ROWS) % ROWS) * COLUMNS + (dx + COLUMNS) % COLUMNS] / usualMatch;
      const color = colors(view.x + dx * cell, view.y + dy * cell) / usualColor;
      const away = ((dx - ox) ** 2 + (dy - oy) ** 2) * unit;
      scores[j * size + i] = clamp(match, -0.3, 1.25) * (1 - options.color) + clamp(color, -0.6, 1.25) * options.color - away * options.motion;
      list.push({ dx, dy, i, j, match, color, away });
    }
    const peaks = list.filter(({ i, j }) => {
      const at = j * size + i, value = scores[at];
      return value >= scores[at - 1] && value > scores[at + 1] && value >= scores[at - size] && value > scores[at + size] &&
        value >= scores[at - size - 1] && value > scores[at + size + 1] && value >= scores[at - size + 1] && value > scores[at + size - 1];
    }).sort((a, b) => scores[b.j * size + b.i] - scores[a.j * size + a.i]).slice(0, 3);
    for (const c of peaks) {
      const at = c.j * size + c.i;
      const vertex = (before, now, after) => { const curve = before - 2 * now + after; return before > -1e8 && after > -1e8 && curve < -1e-6 ? clamp((before - after) / (2 * curve), -0.5, 0.5) : 0; };
      c.x = view.x + (c.dx + vertex(scores[at - 1], scores[at], scores[at + 1])) * cell;
      c.y = view.y + (c.dy + vertex(scores[at - size], scores[at], scores[at + size])) * cell;
      c.crowd = this.crowding(view, c.x, c.y);
      // Someone who stays in the open where this player should be, in the right colours, is them however they move.
      const sure = (1 - c.crowd) * clamp((c.color - 0.45) / 0.3, 0, 1) * clear;
      const match = clamp(c.match, -0.3, 1.25);
      c.looks = (match + Math.max(0, options.alone - match) * sure) * (1 - options.color) + clamp(c.color, -0.6, 1.25) * options.color;
      // Someone already being followed is not evidence of this player, even when they look the same.
      for (const other of others) {
        const apart = Math.hypot((c.x - other.x) / 0.3, (c.y - other.y) / 0.42) / view.height;
        if (apart < 1) c.looks -= options.taken * Math.sqrt(1 - apart) * other.certainty;
      }
      c.score = c.looks - Math.min(c.away, options.most) * options.motion;
    }
    return peaks;
  }

  /** How sure this tracker is of its player: 0 when they are hidden or could be someone else. */
  get certainty() {
    const [best] = this.paths;
    return best.missing ? 0 : clamp(this.frames / 10, 0, 1) * clamp((best.node.lead ?? 9) / 2, 0, 1) * clamp((best.node.looks - 0.35) / 0.3, 0, 1);
  }

  /** Where this player is, or will be once the camera has moved by `motion`, for others to keep clear of. */
  place(motion) {
    const [{ x, y, vx, vy }] = this.paths, { certainty } = this;
    if (!motion) return { x, y, certainty };
    const moved = camera.apply(motion, x, y);
    return { x: moved.x + vx, y: moved.y + vy, certainty };
  }

  /** Advances to the next frame, `motion` being the camera's. `others` are the places of players that are not this one. */
  step(frame, motion, others = []) {
    const { options } = this, zoom = camera.zoom(motion), views = [], next = [];
    let searches = 0;
    const MEASURED = options.measured ** 2, DRIFT = options.drift ** 2, PUSH = options.push ** 2;
    this.frames++;
    for (const path of this.paths) {
      const moved = camera.apply(motion, path.x, path.y), height = clamp(path.height * zoom, frame.height * 0.03, frame.height * 0.42);
      const vx = path.vx * zoom, vy = path.vy * zoom, px = moved.x + vx, py = moved.y + vy;
      // Uncertainty of position and speed, in body heights.
      const p = path.p + 2 * path.c + path.v + DRIFT + PUSH / 4, c = path.c + path.v + PUSH / 2, v = path.v + PUSH;
      const outside = px < 0 || py < -0.1 * height || px >= frame.width || py >= frame.height;
      const fade = outside ? 0.9 : 0.97;
      const coast = worth => next.push({ x: px, y: py, height, vx: vx * fade, vy: vy * fade, p: Math.min(p, 1.2), c, v: Math.min(v, 0.07 ** 2),
        score: path.score + worth, missing: path.missing + 1, clear: 0,
        node: { x: px, y: py, height, state: outside ? 'outside' : 'hidden', looks: 0, crowd: 1, parent: path.node } });
      if (outside) { coast(options.hidden + 0.1); continue; }
      const spread = p + MEASURED;
      let view = views.find(other => Math.hypot(other.x - px, other.y - py) < height * 0.12);
      if (!view) views.push(view = this.look(frame, px, py, height));
      const clear = clamp(path.clear / options.clearAfter, 0, 1), places = this.candidates(view, px, py, spread, others, clear);
      if (path.missing >= options.searchAfter && searches < 3) {
        searches++;
        for (const place of this.search(frame, px, py, height, spread)) {
          let there = views.find(other => Math.hypot(other.x - place.x, other.y - place.y) < height * 0.12);
          if (!there) views.push(there = this.look(frame, place.x, place.y, height));
          places.push(...this.candidates(there, px, py, spread, others, 0, place));
        }
      }
      for (const found of places) {
        if (found.looks < 0.3) continue;
        const gain = p / spread, push = c / spread, dx = found.x - px, dy = found.y - py;
        next.push({
          x: px + dx * gain, y: py + dy * gain, height, vx: vx + dx * push, vy: vy + dy * push,
          p: p * (1 - gain), c: c * (1 - gain), v: v - push * c, score: path.score + found.score, missing: 0, found,
          clear: found.crowd < 0.5 ? path.clear + 1 : Math.max(0, path.clear - 4),
          node: { x: found.x, y: found.y, height, state: 'seen', looks: found.looks, crowd: found.crowd, match: found.match, color: found.color, parent: path.node },
        });
      }
      coast(options.hidden);
    }
    next.sort((a, b) => b.score - a.score);
    const kept = [];
    for (const path of next) {
      if (kept.length >= options.paths || path.score < next[0].score - 6) break;
      if (kept.every(other => Math.hypot(other.x - path.x, other.y - path.y) > path.height * 0.07 ||
        Math.hypot(other.vx - path.vx, other.vy - path.vy) > path.height * 0.035)) kept.push(path);
    }
    this.paths = kept;
    const [best] = kept, rival = kept.find(other => Math.hypot(other.x - best.x, other.y - best.y) > best.height * 0.16);
    best.node.lead = rival ? best.score - rival.score : 9;
    const { found } = best;
    if (found && best.node.lead > options.lead) {
      const alone = 1 - found.crowd;
      this.usualMatch = clamp(this.usualMatch * (1 + (clamp(found.match, 0.4, 1.4) - 1) * 0.03 * alone), 0.3, 1);
      this.usualColor = Math.max(0.1, this.usualColor * (1 + (clamp(found.color, 0.5, 1.5) - 1) * 0.01 * alone));
      // Learning while others overlap would teach it to follow them.
      if (alone > 0.15) {
        readWindow(frame, best.x, best.y + BODY_BELOW * best.height, best.height / PER_HEIGHT, this.favour, this.window);
        this.recent.learn(this.window, found.match > 0.6 ? options.learn * alone : options.learnAlone * alone);
      }
    }
    return best;
  }

  /** One of the remaining paths from the start, one entry per frame. */
  trace(path = this.paths[0]) {
    const out = [];
    for (let { node } = path; node; node = node.parent) out.push(node);
    return out.reverse();
  }
}

module.exports = { PlayerTracker, describe, boxMeans, TUNING };
