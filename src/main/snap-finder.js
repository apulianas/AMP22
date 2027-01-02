'use strict';

// Finds the snap in the film itself: the moment both lines fire at once. Shifts and motion before it move only a
// few players, and the camera's own movement is taken out first.

const camera = require('./camera-motion');
const { bodies } = require('./field-model');

const RATE = 30;
const APART = 3; // Frames between the two images compared.
const CHANGED = 10; // Brightness difference that counts as movement rather than noise.
const BEFORE = 24, AFTER = 21; // Frames averaged on either side of a possible snap.
const NEAR = 3; // Frames skipped around it, since players take a moment to fire.

/** For each frame, the share of everyone on the field who is somewhere else, or posed differently, than 0.1 s ago. */
async function activity(film, onFrame) {
  const w = film.width >> 1, h = film.height >> 1, out = new Float32Array(film.frames.length), recent = [];
  for (let i = 0; i < film.frames.length; i++) {
    const frame = film.frame(i), image = frame.levels[0].data;
    recent.push(image);
    if (i >= APART) {
      let motion = camera.IDENTITY;
      for (let k = i - APART + 1; k <= i; k++) motion = camera.compose(film.motion(k), motion);
      const back = camera.invert(motion), before = recent.shift(), body = bodies(frame.field, w, h);
      let moved = 0, total = 0;
      for (let y = 8; y < h - 8; y += 2) for (let x = 8; x < w - 8; x += 2) {
        const at = y * w + x;
        if (!body[at]) continue;
        const was = camera.apply(back, x * 2 + 0.5, y * 2 + 0.5), px = Math.round(was.x / 2 - 0.25), py = Math.round(was.y / 2 - 0.25);
        if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
        const from = py * w + px, value = image[at];
        // The best match among neighbours forgives a pixel of error in the camera's movement.
        const difference = Math.min(Math.abs(value - before[from]), Math.abs(value - before[from - 1]), Math.abs(value - before[from + 1]),
          Math.abs(value - before[from - w]), Math.abs(value - before[from + w]));
        if (difference > CHANGED) moved++;
        total++;
      }
      out[i] = total > 50 ? moved / total : 0;
    }
    await onFrame?.();
  }
  return out;
}

/** The snap in seconds from the start of the clip, from each camera's `activity`, or null when no moment stands out. */
function findSnap(cameras) {
  const count = Math.min(...cameras.map(values => values.length)), level = new Float64Array(count), sums = new Float64Array(count + 1);
  for (const values of cameras) for (let i = 0; i < count; i++) {
    let sum = 0, used = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(count - 1, i + 2); k++) { sum += values[k]; used++; }
    level[i] += sum / used / cameras.length;
  }
  for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + level[i];
  const mean = (from, to) => {
    const a = Math.max(0, from), b = Math.min(count, to);
    return b > a ? (sums[b] - sums[a]) / (b - a) : 0;
  };
  const rise = new Float64Array(count), first = BEFORE - 6, last = count - AFTER;
  let strongest = 0;
  for (let i = first; i < last; i++) {
    const before = mean(i - BEFORE - NEAR, i - NEAR), after = mean(i + NEAR, i + NEAR + AFTER);
    rise[i] = after - before * 1.35;
    strongest = Math.max(strongest, rise[i]);
  }
  if (strongest < 0.07) return null;
  // Tackles and pile-ups can be just as sudden, but the snap comes first.
  let at = first;
  while (!(rise[at] >= strongest * 0.72 && rise[at] >= rise[at + 1] && rise[at] >= rise[at - 1])) at++;
  const before = mean(at - BEFORE - NEAR, at - NEAR - 2), after = mean(at + NEAR, at + NEAR + AFTER);
  // Walk back from the surge to where movement first rose above the stillness before it.
  let start = Math.min(count - 1, at + 6);
  while (start > Math.max(1, at - 20) && level[start] > before + 0.22 * (after - before)) start--;
  return (start - 1) / RATE;
}

module.exports = { activity, findSnap };
