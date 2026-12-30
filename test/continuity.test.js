'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const continuity = require('../src/shared/continuity');

const W = 320;
const H = 180;

/** Turf with a 2-pixel yard line every 40 pixels at `angle` degrees, shifted by `offset` pixels and brightened by `light`. */
function field({ angle, offset = 0, light = 0 }) {
  const gray = new Uint8Array(W * H);
  const [nx, ny] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = (((x * nx + y * ny + offset) % 40) + 40) % 40 < 2 ? 180 : 100 + light;
  return continuity.view(gray, W, H);
}

test('panning across the same field is not mistaken for another camera', () => {
  const sideline = field({ angle: 20 });
  assert.equal(continuity.viewChange(sideline, sideline), 0);
  for (const offset of [5, 12, 20]) {
    assert.ok(continuity.viewChange(sideline, field({ angle: 20, offset })) < continuity.SUSPECT_CHANGE, `pan of ${offset}px`);
  }
});

test('a different line direction or a sharply different picture could be another camera', () => {
  const sideline = field({ angle: 20 });
  assert.ok(continuity.viewChange(sideline, field({ angle: 90 })) >= continuity.SUSPECT_CHANGE, 'end zone view');
  assert.ok(continuity.viewChange(sideline, field({ angle: 160 })) >= continuity.SUSPECT_CHANGE, 'mirrored diagonal lines');
  assert.ok(continuity.viewChange(sideline, field({ angle: 20, light: 40 })) >= continuity.SUSPECT_CHANGE, 'same lines, different exposure');
});

test('stretches run from keyframe to keyframe and always include the end of the film', () => {
  const limit = continuity.SUSPECT_CHANGE;
  const parts = continuity.stretches([
    { time: 0, change: 0 }, { time: 2, change: limit - 0.01 }, { time: 4, change: limit }, { time: 6, change: 0.1 },
  ], 7.5);
  assert.deepEqual(parts, [
    { start: 0, end: 2, suspect: false },
    { start: 2, end: 4, suspect: true },
    { start: 4, end: 6, suspect: false },
    { start: 6, end: 7.5, suspect: true },
  ]);
});

test('a film that starts between keyframes is suspect up to its first one', () => {
  assert.deepEqual(continuity.stretches([{ time: 0.6, change: 0 }, { time: 2.6, change: 0 }], 3), [
    { start: 0, end: 0.6, suspect: true },
    { start: 0.6, end: 2.6, suspect: false },
    { start: 2.6, end: 3, suspect: true },
  ]);
});

test('neighboring stretches are decoded together, up to a length that workers can share', () => {
  const part = (start) => ({ start, end: start + 2 });
  assert.deepEqual(continuity.joinStretches([part(10), part(0), part(2), part(4)]), [{ start: 0, end: 6 }, { start: 10, end: 12 }]);
  const long = continuity.joinStretches(Array.from({ length: 30 }, (_, i) => part(i * 2)), 20);
  assert.deepEqual(long, [{ start: 0, end: 20 }, { start: 20, end: 40 }, { start: 40, end: 60 }]);
});
