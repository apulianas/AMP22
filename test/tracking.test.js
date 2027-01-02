'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const T = require('../src/shared/tracking');
const { ClipAnalyst } = require('../src/main/tracking');
const H = require('../src/main/highlight-export');
const { mergeSettings } = require('../src/shared/settings');
const { segmentArgs, exportClips } = require('../src/main/export');
const { run, probe } = require('../src/main/media');
const { ffmpegPath } = require('../src/main/ffpaths');

const track = patch => ({
  ...T.DEFAULTS, name: 'Selected player', id: null, snap: null,
  points: [{ t: 10, x: 0.3, y: 0.5 }, { t: 10.1, x: 0.4, y: 0.6 }], ...patch,
});

test('local snap timing uses confirmed examples, bounded deduplication and robust play-type medians', () => {
  const sample = (id, offset, type = 'pass', leadIn = null) => ({ id, offset, type, leadIn });
  let samples = [];
  for (const [i, offset] of [3, 3.2, 20].entries()) samples = T.recordSnap(samples, sample(String(i), offset));
  assert.equal(T.expectedSnap(samples.slice(0, 2), { len: 30 }), null, 'no invented cold-start snap');
  assert.equal(T.expectedSnap(samples, { len: 30, type: 'pass' }).time, 3.2);
  samples = T.recordSnap(samples, sample('2', 3.4));
  assert.equal(samples.length, 3, 'correcting one play replaces its example');
  const estimate = T.expectedSnap([...samples, sample('run1', 6, 'run'), sample('run2', 6.5, 'run'), sample('run3', 7, 'run')], { len: 12, type: 'run' });
  assert.equal(estimate.time, 6.5);
  assert.equal(estimate.count, 3);
  assert.equal(estimate.confirmed, false);
  assert.equal(estimate.spread, 0.5);
  assert.equal(T.snapSamples(Array.from({ length: 80 }, (_, i) => sample(String(i), i))).length, 60);
  assert.deepEqual(T.snapSamples([{}, sample('x', -1), sample('x', NaN), sample('x', 2, 'pass', 3)]), []);
  assert.throws(() => T.recordSnap([], sample('bad', -1)), /Invalid confirmed/);
});

test('confirmed trim context estimates pre-snap lead-in without extending or guessing outside retained film', () => {
  const samples = [4, 6, 8].map((offset, i) => ({ id: String(i), offset, leadIn: 1.5, type: 'pass' }));
  assert.equal(T.expectedSnap(samples, { len: 12 }).time, 6, 'Film Room uses source-cut offsets');
  const trimmed = T.expectedSnap(samples, { len: 12, trim: 2, trimEnd: 1 });
  assert.equal(trimmed.time, 3.5);
  assert.equal(trimmed.basis, 'trim');
  assert.equal(T.expectedSnap(samples, { len: 12, trim: 2, trimEnd: 9 }), null);
  assert.equal(T.expectedSnap(samples, { len: 3 }), null);
  assert.equal(T.expectedSnap(samples, { len: 12, trim: NaN }), null);
  assert.equal(T.expectedSnap(samples, { len: 12, trim: 12 }), null);
  assert.equal(T.expectedSnap(samples.map(sample => ({ ...sample, leadIn: null })), { len: 12, trim: 2 }).time, 6,
    'trim-only edits do not invent snap labels');
});

test('highlight defaults are opt-in, validated, and persisted without importing or analyzing film', () => {
  const settings = mergeSettings({ highlightDefaults: { mode: 'presnap', radius: 0.05, showName: false, showPhoto: false } });
  assert.deepEqual(settings.highlightDefaults, { mode: 'presnap', radius: 0.05, showName: false, showPhoto: false });
  assert.deepEqual(mergeSettings({ highlightDefaults: { mode: 'bad', radius: 5, showPhoto: 'yes' } }).highlightDefaults, T.DEFAULTS);
  assert.equal(Object.hasOwn(settings.highlightDefaults, 'enabled'), false);
  assert.equal(T.validateTrack(track()).name, 'Selected player');
  for (const patch of [
    { radius: 0 }, { radius: Infinity }, { name: null }, { id: '../../photo' },
    { showPhoto: 'true' }, { snap: -1 }, { points: [{ t: -1, x: 0.4, y: 0.5 }] },
    { points: [{ t: 0, x: 1.1, y: 0.5 }] },
    { points: [{ t: 0, x: 0.1, y: 0.2 }, { t: 0, x: 0.3, y: 0.4 }] },
  ]) assert.throws(() => T.validateTrack(track(patch)), /Invalid/);
});

test('player appearance inherits legacy play themes and supports independent colors and transparent backgrounds', () => {
  const overlay = require('../src/shared/overlay');
  const inherited = overlay.appearance(null, 0.65, 'BAL');
  assert.deepEqual(T.appearance(track(), inherited), inherited);
  const themed = track({ theme: { background: '#ffffff', accent: '#ff8800' }, opacity: 0 });
  assert.deepEqual(T.appearance(themed, inherited), overlay.appearance(themed.theme, 0));
  assert.equal(T.appearance(themed, inherited).text, '#000000');
  assert.deepEqual(mergeSettings({ highlightDefaults: themed }).highlightDefaults.theme, themed.theme);
  assert.equal(mergeSettings({ highlightDefaults: themed }).highlightDefaults.opacity, 0);
  for (const patch of [{ theme: { background: 'red', accent: '#ffffff' } }, { opacity: -0.1 }, { opacity: 2 }]) {
    assert.throws(() => T.validateTrack(track(patch)));
  }
});

test('positions interpolate only within tracked spans and do not invent a track across gaps', () => {
  const points = track().points;
  assert.equal(T.position(points, 9.9), null);
  assert.ok(Math.abs(T.position(points, 10.05).x - 0.35) < 1e-8);
  assert.equal(T.position(points, 10.2), null);
  assert.equal(T.position([...points, { t: 12, x: 0.7, y: 0.2 }], 11), null);
  assert.equal(T.visible(track({ mode: 'presnap' }), 10), false);
  assert.equal(T.visible(track({ mode: 'presnap', snap: 10.5 }), 10.4), true);
  assert.equal(T.visible(track({ mode: 'presnap', snap: 10.5 }), 10.5), false);
});

test('export geometry respects source letterboxing and both portrait layouts', () => {
  const info = { width: 1920, height: 1080 };
  assert.deepEqual(T.geometry('sideline', 'sideline', info, false), { x: 0, y: 0, w: 1920, h: 1080 });
  assert.equal(T.geometry('both', 'sideline', info, false).y, 0);
  assert.equal(T.geometry('both', 'endzone', info, false).y, 608);
  assert.equal(T.geometry('both', 'sideline', info, true).y, 352);
  assert.equal(T.geometry('both', 'endzone', info, true).y, 960);
  assert.equal(T.geometry('sideline', 'sideline', { width: 1440, height: 1080 }, false).x, 240);
});

test('highlight export uses absolute angle times, clips trims, and stops pre-snap graphics at the snap', () => {
  const value = track({ mode: 'presnap', snap: 10.075 });
  const intervals = T.intervals(value, 10.025, 2);
  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].from, 0);
  assert.ok(Math.abs(intervals[0].to - 0.05) < 1e-8);
  assert.deepEqual(T.intervals(track({ mode: 'presnap' }), 10, 1), []);
  const clip = { aStart: 10, bStart: 20, len: 1, highlights: { sideline: value, endzone: track({ points: [{ t: 20, x: 0.5, y: 0.5 }] }) } };
  const info = { width: 1920, height: 1080 };
  assert.equal(H.descriptors(clip, 'sideline', info, false).length, 1);
  assert.equal(H.descriptors(clip, 'endzone', info, false)[0].start, 20);
  assert.equal(H.descriptors(clip, 'both', info, false).length, 2);
  assert.equal(H.descriptors({ ...clip, aStart: 11 }, 'sideline', info, false).length, 0);
});

test('clean exports skip highlight inputs and filters even when annotations are present', () => {
  const clip = { aStart: 10, bStart: 20, len: 1 };
  const marker = { track: track({ graphic: { anchorX: 20, anchorY: 20 } }), start: 10, geometry: { x: 0, y: 0, w: 1920, h: 1080 } };
  marker.intervals = T.intervals(marker.track, 10, 1);
  const args = segmentArgs('/film.mp4', clip, 'sideline', false, 30, true, 0, undefined, [marker]);
  assert.equal(args.includes('highlight-0.png'), false);
  assert.equal(args[args.indexOf('-filter_complex') + 1].includes('overlay='), false);
});

test('picks and places to check are saved with a player, and older saves without them still open', () => {
  const picked = track({ anchors: [{ t: 10, x: 0.3, y: 0.5 }], checks: [{ t: 10.1, lost: true }] });
  assert.equal(T.validateTrack(picked), picked);
  assert.deepEqual(T.anchorsOf(picked), picked.anchors);
  assert.deepEqual(T.anchorsOf(track()), [track().points[0]], 'an older track began where the player was clicked');
  assert.deepEqual([T.anchorsOf(track({ points: [] })), T.anchorsOf(undefined)], [[], []]);
  for (const patch of [{ anchors: {} }, { anchors: [{ t: 10, x: 2, y: 0.5 }] }, { anchors: [{ t: -1, x: 0.5, y: 0.5 }] }, { anchors: Array(T.MAX_ANCHORS + 1).fill({ t: 1, x: 0.5, y: 0.5 }) }]) {
    assert.throws(() => T.validateTrack(track(patch)), /Invalid picked/);
  }
  for (const checks of [{}, [{ lost: true }], [{ t: NaN }]]) assert.throws(() => T.validateTrack(track({ checks })), /Invalid places/);
  const points = [1, 1.1, 1.2, 2, 2.1].map(t => ({ t, x: 0.5, y: 0.5 }));
  assert.deepEqual(T.stretches(points), [{ from: 1, to: 1.2 }, { from: 2, to: 2.1 }]);
  assert.deepEqual(T.stretches(points, 1.1, 2), [{ from: 1.1, to: 1.2 }, { from: 2, to: 2 }]);
});

test('real Jaguars play: #44 is followed from his stance through the whole 52-yard route, from either end of it', {
  skip: !process.env.A22_TEST_TRACKING_FILM, timeout: 120000,
}, async () => {
  const analyst = new ClipAnalyst(), start = 74.089999;
  // Checked by hand on the Q1 14:17 sideline film, in pixels of 960x540.
  const truth = { 0: [254.5, 120.5], 14: [176, 175] }, apart = ({ x, y }, [px, py]) => Math.hypot(x * 960 - px, y * 540 - py);
  try {
    for (const second of [0, 14]) {
      const [x, y] = truth[second];
      const { points } = await analyst.track({ file: process.env.A22_TEST_TRACKING_FILM, start, len: 24.9, angle: 'sideline', anchors: [{ t: start + second, x: x / 960, y: y / 540 }] });
      assert.ok(points.length >= 150, `${points.length} positions`);
      for (const [time, place] of Object.entries(truth)) {
        const found = T.position(points, start + Number(time) + 0.03);
        assert.ok(found && apart(found, place) < 18, `picked at ${second} s, ${found && apart(found, place).toFixed(0)} px away at ${time} s`);
      }
    }
  } finally { await analyst.release(); }
});

test('native highlight export follows motion, hides after the snap, and honors trims in every layout', {
  skip: process.env.A22_TEST_EXPORT !== '1', timeout: 180000,
}, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'amp22-tracking-'));
  try {
    const film = path.join(temp, 'source.mp4');
    await run(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=10:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', film]);
    const image = async (name, width, height, color) => {
      const file = path.join(temp, name + '.png');
      await run(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=${width}x${height},format=rgba`, '-frames:v', '1', '-update', '1', file]);
      return `data:image/png;base64,${(await fs.readFile(file)).toString('base64')}`;
    };
    const marker = await image('marker', 40, 40, 'lime');
    const value = track({
      mode: 'presnap', snap: 1.8,
      points: Array.from({ length: 11 }, (_, i) => ({ t: 1 + i / 10, x: 0.2 + i * 0.04, y: 0.5 })),
      graphic: { dataUrl: marker, width: 40, height: 40, anchorX: 20, anchorY: 20 },
    });
    H.validateHighlights({ sideline: value });
    assert.throws(() => H.validateHighlights({ sideline: { ...value, snap: null } }), /confirm the snap/);
    const endzoneTrack = { ...value, snap: value.snap + 0.5, points: value.points.map(p => ({ ...p, t: p.t + 0.5 })) };
    for (const mode of ['sideline', 'endzone', 'both', 'sideline-first', 'endzone-first']) {
      const dimensions = require('../src/shared/export').dimensions(mode);
      const card = await image('card-' + mode, dimensions.width, dimensions.height, 'black@0');
      for (const centered of [false, true]) {
        const destination = path.join(temp, `${mode}-${centered}.mp4`);
        await exportClips({
          file: film, mode, overlaySeconds: 0, overlayPosition: { preset: centered ? 'top-left' : 'original' },
          clips: [{ ...require('../src/shared/export').trimRange({ aStart: 1, bStart: 1.5, len: 1.5 }, 0.2, 0.3), card, highlights: { sideline: value, endzone: endzoneTrack } }],
        }, destination);
        const info = await probe(destination);
        assert.equal(info.width, dimensions.width);
        assert.equal(info.height, dimensions.height);
        assert.ok(Math.abs(info.duration - (mode.endsWith('-first') ? 2 : 1)) < 0.15, `${mode}: end trim sets exported duration`);
        const frame = async t => (await run(ffmpegPath(), ['-v', 'error', '-ss', String(t), '-i', destination, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { binary: true })).stdout;
        const early = await frame(0.1), late = await frame(0.8);
        const pixel = (buffer, x, y) => [...buffer.subarray((Math.round(y) * info.width + Math.round(x)) * 3, (Math.round(y) * info.width + Math.round(x)) * 3 + 3)];
        for (const camera of mode === 'both' ? ['sideline', 'endzone'] : [mode.startsWith('endzone') ? 'endzone' : 'sideline']) {
          const g = T.geometry(mode === 'both' ? 'both' : camera, camera, { width: 320, height: 180 }, centered);
          const earlyPixel = pixel(early, g.x + 0.32 * g.w, g.y + 0.5 * g.h);
          assert.ok(earlyPixel[1] > 170 && earlyPixel[0] < 60, `${mode}/${camera}/${centered}: moving highlight appears at trimmed absolute position: ${earlyPixel}`);
          assert.ok(pixel(late, g.x + 0.6 * g.w, g.y + 0.5 * g.h).every(v => v < 30), `${mode}/${camera}: highlight hides after snap`);
        }
      }
    }
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
