'use strict';

// Which colours are the playing surface. All-22 film is mostly field, so its colour is simply the most common
// one, measured per clip: that covers grass, turf, night games, and a field half in afternoon shadow.

const BINS = 64; // Per chroma axis.
const RANGE = 0.8;
const DARK = 18; // Chroma relative to brightness is mostly noise below this.
const TINTED = 0.55; // Paint and white uniforms have none of the field's tint, so they never count as field.
const SHADE = 0.42; // Shaded field keeps over half its tint; black uniforms show under a quarter of it.

// Chroma relative to brightness, which stays put when lighting changes across the same grass.
function bin(y, u, v) {
  const scale = BINS / (2 * RANGE) / (y > DARK ? y : DARK);
  const a = (u - 128) * scale + BINS / 2, b = (v - 128) * scale + BINS / 2;
  return (a < 0 ? 0 : a >= BINS ? BINS - 1 : a | 0) * BINS + (b < 0 ? 0 : b >= BINS ? BINS - 1 : b | 0);
}

/**
 * Learns the field's colours from planar yuv420p frames of one clip. Returns its average colour and a table of
 * which colours are field, indexed by the top 5 bits of y and the top 7 of u and v.
 */
function fieldModel(frames, width, height) {
  const w = width >> 1, h = height >> 1, uAt = width * height, vAt = uAt + w * h;
  const counts = new Float64Array(BINS * BINS);
  const each = visit => {
    for (const frame of frames) for (let y = 0; y < h; y += 2) for (let x = 0, i = y * w, row = y * 2 * width; x < w; x += 2, i += 2) {
      visit(frame[row + x * 2], frame[uAt + i], frame[vAt + i]);
    }
  };
  each((y, u, v) => { counts[bin(y, u, v)]++; });
  let peak = 0;
  for (let i = 1; i < counts.length; i++) if (counts[i] > counts[peak]) peak = i;
  const centre = BINS / 2 - 0.5, peakU = ((peak / BINS) | 0) - centre, peakV = peak % BINS - centre;
  const tinted = (a, b) => (a - centre) * peakU + (b - centre) * peakV > TINTED * (peakU * peakU + peakV * peakV);
  // Everything common that touches the main colour is the same surface: mowing stripes, wear and shade.
  const surface = new Uint8Array(counts.length), queue = [peak], enough = counts[peak] * 0.03;
  surface[peak] = 1;
  while (queue.length) {
    const at = queue.pop(), a = (at / BINS) | 0, b = at % BINS;
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
      const na = a + da, nb = b + db, next = na * BINS + nb;
      if (na < 0 || nb < 0 || na >= BINS || nb >= BINS || surface[next] || counts[next] < enough || !tinted(na, nb)) continue;
      surface[next] = 1;
      queue.push(next);
    }
  }
  const base = { y: 0, u: 0, v: 0 };
  let total = 0;
  each((y, u, v) => {
    if (!surface[bin(y, u, v)]) return;
    base.y += y; base.u += u; base.v += v; total++;
  });
  base.y /= total; base.u /= total; base.v /= total;
  // One step of tolerance absorbs sensor noise and rounding; paint and uniforms are several steps away.
  const near = surface.slice();
  for (let a = 1; a < BINS - 1; a++) for (let b = 1; b < BINS - 1; b++) {
    if (!surface[a * BINS + b]) continue;
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) if (tinted(a + da, b + db)) near[(a + da) * BINS + b + db] = 1;
  }
  const tintU = base.u - 128, tintV = base.v - 128, tint = tintU * tintU + tintV * tintV;
  const table = new Uint8Array(1 << 19);
  for (let y = 0; y < 32; y++) for (let u = 0; u < 128; u++) for (let v = 0; v < 128; v++) {
    const light = y * 8 + 3.5, cu = u * 2 + 0.5, cv = v * 2 + 0.5;
    const shaded = light < base.y * 0.72 && tint > 60 && ((cu - 128) * tintU + (cv - 128) * tintV) / tint > SHADE;
    if (shaded || near[bin(light, cu, cv)]) table[y << 14 | u << 7 | v] = 1;
  }
  return { table, base };
}

/** 1 where a half-resolution pixel is field. */
function fieldMask({ table }, frame, width, height, out) {
  const w = width >> 1, h = height >> 1, uAt = width * height, vAt = uAt + w * h;
  const mask = out || new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w, row = y * 2 * width; x < w; x++, i++) {
    mask[i] = table[(frame[row + x * 2] >> 3) << 14 | (frame[uAt + i] >> 1) << 7 | frame[vAt + i] >> 1];
  }
  return mask;
}

/** Keeps what could be part of a body: yard lines, hash marks and other thin strokes are dropped. */
function bodies(field, w, h) {
  const across = new Uint8Array(w * h), solid = new Uint8Array(w * h), out = new Uint8Array(w * h);
  // Erode, then dilate, by a 3x3 square, one axis at a time.
  for (let i = 1; i < w * h - 1; i++) across[i] = field[i - 1] | field[i] | field[i + 1] ? 0 : 1;
  for (let i = w; i < w * h - w; i++) solid[i] = across[i - w] & across[i] & across[i + w];
  for (let i = 1; i < w * h - 1; i++) across[i] = solid[i - 1] | solid[i] | solid[i + 1];
  for (let i = w; i < w * h - w; i++) out[i] = across[i - w] | across[i] | across[i + w];
  return out;
}

module.exports = { fieldModel, fieldMask, bodies };
