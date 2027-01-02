'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const camera = require('../src/main/camera-motion');
const { fieldModel, fieldMask } = require('../src/main/field-model');
const { ClipFilm, WIDTH, HEIGHT, RATE } = require('../src/main/clip-film');
const { activity, findSnap } = require('../src/main/snap-finder');
const { ClipAnalyst, validateClip, validateAnchors } = require('../src/main/tracking');
const { position } = require('../src/shared/tracking');
const { run } = require('../src/main/media');
const { ffmpegPath, ffprobePath } = require('../src/main/ffpaths');

/* Drawn film: a striped field with yard lines, and people running on it, seen by a camera that pans and zooms. */

const GRASS = [101, 95, 102], PAINT = [205, 128, 128], PURPLE = [52, 152, 138], WHITE = [214, 129, 127], GOLD = [150, 92, 146], BLACK = [30, 128, 128];
const home = { shirt: PURPLE, pants: BLACK, helmet: BLACK }, away = { shirt: WHITE, pants: WHITE, helmet: GOLD };
const TALL = 42;

function shoot(count, people, { pan = () => 0, zoom = () => 1, shade } = {}) {
  const w = WIDTH / 2, uAt = WIDTH * HEIGHT, vAt = uAt + w * HEIGHT / 2, noise = new Int8Array(8191);
  for (let i = 0, seed = 7; i < noise.length; i++) { seed = seed * 16807 % 2147483647; noise[i] = seed % 7 - 3; }
  return Array.from({ length: count }, (_, index) => {
    const frame = new Uint8Array(WIDTH * HEIGHT * 3 / 2), left = pan(index), z = zoom(index), columns = [];
    const put = (x, y, color) => {
      if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
      const light = shade ? shade(x, y) : 1, at = y * WIDTH + x, c = (y >> 1) * w + (x >> 1);
      frame[at] = color[0] * light + noise[(at + index * 977) % 8191];
      frame[uAt + c] = 128 + (color[1] - 128) * light;
      frame[vAt + c] = 128 + (color[2] - 128) * light;
    };
    const mod = (value, by) => (value % by + by) % by;
    // Paint covers part of the pixels at its edges, as it does through a lens.
    const cover = (from, to, size) => Math.max(0, Math.min(1, Math.min(to, size) - Math.max(from, 0)) * z);
    const across = (at, every, wide) => Math.min(1, cover(mod(at, every), mod(at, every) + 1 / z, wide) + cover(mod(at, every) - every, mod(at, every) - every + 1 / z, wide));
    for (let x = 0; x < WIDTH; x++) {
      const at = x / z + left;
      columns.push({ line: across(at, 70, 2), hash: across(at, 14, 1.6), grass: [GRASS[0] + (Math.floor(at / 70) & 1 ? 4 : -4), GRASS[1], GRASS[2]] });
    }
    for (let y = 0; y < HEIGHT; y++) {
      const marked = Math.min(1, cover(y / z - 117, y / z - 117 + 1 / z, 6) + cover(y / z - 232, y / z - 232 + 1 / z, 6));
      for (let x = 0; x < WIDTH; x++) {
        const { line, hash, grass } = columns[x], part = Math.max(line, hash * marked);
        put(x, y, part ? grass.map((value, i) => value + (PAINT[i] - value) * part) : grass);
      }
    }
    const disc = (cx, cy, rx, ry, color) => {
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(x, y, color);
      }
    };
    for (const { at, shirt, pants, helmet, number } of people) {
      const body = at(index), h = TALL * z, x = (body.x - left) * z, y = body.y * z, stride = Math.sin(body.step || 0) * 0.13 * h;
      for (let k = 0; k <= 10; k++) for (const side of [-1, 1]) disc(x + side * (0.05 * h + stride * k / 10), y + (0.16 + 0.046 * k) * h, 0.05 * h, 0.04 * h, pants);
      disc(x, y, 0.15 * h, 0.2 * h, shirt);
      for (const side of [-1, 1]) disc(x + side * 0.15 * h, y + 0.02 * h + side * stride * 0.4, 0.04 * h, 0.12 * h, shirt);
      if (number) disc(x + number * h, y, 0.03 * h, 0.07 * h, shirt === WHITE ? BLACK : WHITE);
      disc(x, y - 0.27 * h, 0.085 * h, 0.085 * h, helmet);
    }
    return frame;
  });
}

/** How far the path strays from a person, in body heights, in each frame where it shows them. */
const errors = (track, person, { pan = () => 0, zoom = () => 1 } = {}) => track.map((point, i) => {
  const { x, y } = person.at(i), z = zoom(i);
  return point && Math.hypot(point.x - (x - pan(i)) * z, point.y - y * z) / (TALL * z);
});
const worst = values => Math.max(...values.filter(value => value !== null));
const anchor = (person, frame, { pan = () => 0, zoom = () => 1 } = {}) => {
  const { x, y } = person.at(frame);
  return { frame, x: (x - pan(frame)) * zoom(frame), y: y * zoom(frame) };
};

test('the field is recognised in sun and shade, and paint and uniforms never are', () => {
  const swatches = [[PURPLE, 40], [WHITE, 80], [BLACK, 120], [GOLD, 160], [PAINT, 200]];
  const [frame] = shoot(1, [], { shade: x => x < 320 ? 0.62 : 1 });
  for (const [[y, u, v], left] of swatches) for (let row = 40; row < 60; row++) for (let x = left + 320; x < left + 340; x++) {
    frame[row * WIDTH + x] = y;
    const c = (row >> 1) * WIDTH / 2 + (x >> 1);
    frame[WIDTH * HEIGHT + c] = u; frame[WIDTH * HEIGHT * 5 / 4 + c] = v;
  }
  const mask = fieldMask(fieldModel([frame], WIDTH, HEIGHT), frame, WIDTH, HEIGHT), at = (x, y) => mask[(y >> 1) * WIDTH / 2 + (x >> 1)];
  assert.deepEqual([at(40, 90), at(250, 300), at(400, 90), at(600, 300)], [1, 1, 1, 1]);
  assert.deepEqual(swatches.map(([, left]) => at(left + 330, 50)), [0, 0, 0, 0, 0]);
  assert.equal(at(350, 200), 0, 'a yard line');
});

test('camera movement is measured on the field even while everyone on it runs the other way', () => {
  const view = { pan: i => i * 3.5, zoom: i => 1.004 ** i };
  const runners = Array.from({ length: 9 }, (_, n) => ({ ...(n % 2 ? home : away), at: i => ({ x: 60 + n * 62 + i * 7, y: 60 + n * 28, step: i * 0.6 + n }) }));
  const film = new ClipFilm(shoot(6, runners, view));
  for (let i = 1; i < 6; i++) {
    const motion = film.motion(i), ratio = view.zoom(i) / view.zoom(i - 1);
    for (const [x, y] of [[320, 180], [80, 40], [560, 320]]) {
      const moved = camera.apply(motion, x, y), expected = ((x / view.zoom(i - 1) + view.pan(i - 1)) - view.pan(i)) * view.zoom(i);
      assert.ok(Math.hypot(moved.x - expected, moved.y - y * ratio) < 0.6, `frame ${i}: ${moved.x - expected}, ${moved.y - y * ratio}`);
    }
    const back = camera.apply(camera.invert(motion), ...Object.values(camera.apply(motion, 100, 50)));
    assert.ok(Math.hypot(back.x - 100, back.y - 50) < 1e-6);
  }
  const blank = new ClipFilm(Array.from({ length: 2 }, () => new Uint8Array(WIDTH * HEIGHT * 3 / 2).fill(128)));
  assert.deepEqual(blank.motion(1), camera.IDENTITY, 'nothing to go by is no movement, not a guess');
});

test('a player is followed both ways from one click, through cuts and a moving camera', async () => {
  const view = { pan: i => i * 2.5 - 20, zoom: i => 1.002 ** i };
  const player = { ...home, number: 0.04, at: i => ({ x: i < 50 ? 120 + i * 4 : 320 + (i - 50) * 1.5, y: i < 50 ? 170 : 170 + (i - 50) * 1.8, step: i * 0.55 }) };
  const film = new ClipFilm(shoot(80, [player, { ...away, at: i => ({ x: 420 - i * 0.5, y: 130, step: i * 0.4 }) }, { ...home, at: i => ({ x: 260 + i, y: 260, step: i * 0.5 }) }], view));
  const nodes = await film.track([anchor(player, 30, view)]), off = errors(film.smooth(nodes), player, view);
  assert.ok(nodes.every(node => node.state === 'seen'));
  assert.ok(worst(off) < 0.22, `strays ${worst(off).toFixed(2)} body heights`);
  assert.deepEqual(film.doubts(nodes, [{ frame: 30 }]), [], 'nothing to check when no one came near');
});

test('crossing a teammate in the same uniform does not swap players, and is offered for checking', async () => {
  const player = { ...home, number: 0.04, at: i => ({ x: 130 + i * 4, y: 176, step: i * 0.55 }) };
  const teammate = { ...home, number: -0.04, at: i => ({ x: 450 - i * 3.6, y: 181, step: i * 0.5 + 2 }) };
  const film = new ClipFilm(shoot(84, [player, teammate], { pan: i => i }));
  for (const [who, other] of [[player, teammate], [teammate, player]]) {
    const nodes = await film.track([anchor(who, 4, { pan: i => i })]), track = film.smooth(nodes);
    const off = errors(track, who, { pan: i => i });
    assert.ok(off.at(-1) < 0.3, `ends ${off.at(-1)?.toFixed(2)} body heights away`);
    assert.ok(errors(track, other, { pan: i => i }).at(-1) > 2);
    const checks = film.doubts(nodes, [{ frame: 4 }]);
    assert.ok(checks.length <= 1 && checks.every(check => !check.lost && check.frame > 40 && check.frame < 65), JSON.stringify(checks));
  }
});

test('a player hidden in a pile is picked up again, and one who leaves the picture is not shown outside it', async () => {
  const player = { ...home, number: 0.04, at: i => ({ x: 110 + i * 4, y: 180, step: i * 0.55 }) };
  const pile = [-16, -5, 6, 17].flatMap(dx => [-10, 6].map(dy => ({ ...away, at: () => ({ x: 300 + dx, y: 184 + dy }) })));
  const film = new ClipFilm(shoot(150, [player, ...pile]));
  const nodes = await film.track([anchor(player, 10)]), track = film.smooth(nodes), off = errors(track, player);
  assert.ok(nodes.slice(44, 52).some(node => node.state === 'hidden'));
  assert.ok(worst(off.slice(0, 38)) < 0.25);
  assert.ok(worst(off.slice(62, 128)) < 0.3, `strays ${worst(off.slice(62, 128)).toFixed(2)} body heights afterwards`);
  assert.ok(track.slice(136).every(point => point === null));
  const checks = film.doubts(nodes, [{ frame: 10 }]);
  assert.ok(checks.some(check => check.frame > 52 && check.frame < 90), 'coming out of a pile is worth a look');
  assert.ok(!checks.some(check => check.lost), 'leaving the picture is not being lost');
});

test('a second pick is honoured exactly and only the film beside it is followed again', async () => {
  const people = [home, home].map((look, n) => ({ ...look, number: n ? -0.04 : 0.04, at: i => ({ x: 150 + i * 3 + n * 130, y: 150 + n * 60, step: i * 0.5 + n }) }));
  const film = new ClipFilm(shoot(60, people)), first = anchor(people[0], 10);
  let steps = 0;
  const count = { onFrame: () => { steps++; } };
  await film.track([first], count);
  assert.equal(steps, 59);
  steps = 0;
  const second = anchor(people[0], 50), progress = [];
  const nodes = await film.track([first, second], { ...count, onProgress: value => progress.push(value) });
  assert.equal(steps, 40 * 2 + 9, 'between the picks from both ends, and on from the new one');
  assert.ok(progress.every((value, i) => value > (progress[i - 1] ?? 0) && value <= 1));
  assert.ok(worst(errors(film.smooth(nodes), people[0])) < 0.25);
  steps = 0;
  await film.track([first], count);
  assert.equal(steps, 0, 'undoing it costs nothing');
  const other = await film.track([first, anchor(people[1], 50)]);
  assert.ok(errors(other, people[0])[12] < 0.25 && errors(other, people[1])[55] < 0.25, 'a pick wins over what the film suggests');
});

test('only people can be picked: grass, yard lines and hash marks are not', () => {
  const people = [{ ...home, at: () => ({ x: 250, y: 150 }) }, { ...away, at: () => ({ x: 420, y: 260 }) }];
  const film = new ClipFilm(shoot(1, people));
  for (const person of people) {
    const { x, y } = person.at(0);
    for (const [dx, dy] of [[0, 0], [5, 6], [-5, -6]]) {
      const found = film.locate(0, { x: x + dx, y: y + dy });
      assert.ok(found && Math.hypot(found.x - x, found.y - y) < TALL * 0.2 && found.height > TALL * 0.7 && found.height < TALL * 1.3, JSON.stringify(found));
    }
  }
  for (const [x, y] of [[180, 60], [500, 180], [71, 300], [351, 90], [155, 120], [323, 235], [2, 2], [638, 358]]) assert.equal(film.locate(0, { x, y }), null, `${x}, ${y}`);
});

test('the snap is where both lines fire at once, not earlier motion, a later tackle, or the camera', async () => {
  const quiet = Array.from({ length: 300 }, (_, i) => 0.06 + 0.01 * Math.sin(i));
  const shape = (...bursts) => Float32Array.from(quiet, (value, i) => value + bursts.reduce((sum, [from, to, by]) => sum + (i >= from && i < to ? by : 0), 0));
  assert.equal(findSnap([shape()]), null);
  assert.equal(findSnap([shape([60, 90, 0.04])]), null, 'one man in motion');
  for (const cameras of [[shape([60, 90, 0.05], [150, 240, 0.4])], [shape([150, 240, 0.35]), shape([150, 240, 0.45], [200, 230, 0.1])], [shape([150, 190, 0.3], [230, 250, 0.38])]]) {
    assert.ok(Math.abs(findSnap(cameras) - 150 / RATE) < 0.15, `${findSnap(cameras)}`);
  }
  assert.equal(findSnap([new Float32Array(20)]), null, 'too short to tell');
  const lines = Array.from({ length: 12 }, (_, n) => ({ ...(n % 2 ? home : away), at: i => ({
    x: 300 + (n % 2 ? 26 : 0) + Math.max(0, i - 45) * (n % 2 ? 3 : -3), y: 60 + (n >> 1) * 46, step: Math.max(0, i - 45) * 0.6 }) }));
  const film = new ClipFilm(shoot(80, lines, { pan: i => i * 2 }));
  const moving = await activity(film);
  assert.ok(Math.max(...moving.slice(5, 42)) < 0.15, `a panning camera is not movement: ${Math.max(...moving.slice(5, 42))}`);
  assert.ok(Math.abs(findSnap([moving]) - 45 / RATE) < 0.15, `${findSnap([moving])}`);
});

test('requests are limited to one camera of one play and picks inside it', () => {
  const clip = { file: '/film.mp4', start: 10, len: 8, angle: 'sideline' };
  assert.deepEqual(validateClip({ ...clip, extra: 'dropped' }), clip);
  for (const patch of [{ len: 61 }, { start: -1 }, { len: 0 }, { len: NaN }, { file: '' }, { angle: 'blimp' }]) assert.throws(() => validateClip({ ...clip, ...patch }), /at most 60 seconds/);
  assert.deepEqual(validateAnchors([{ t: 12, x: 0.5, y: 1, extra: 1 }], clip), [{ t: 12, x: 0.5, y: 1 }]);
  for (const anchors of [undefined, [], Array(25).fill({ t: 12, x: 0.5, y: 0.5 })]) assert.throws(() => validateAnchors(anchors, clip), /Choose the player/);
  for (const bad of [{ t: 9, x: 0.5, y: 0.5 }, { t: 19, x: 0.5, y: 0.5 }, { t: 12, x: 1.2, y: 0.5 }, { t: 12, x: NaN, y: 0.5 }, null]) assert.throws(() => validateAnchors([bad], clip), /inside the picture/);
});

test('copies left behind by a crash are removed, but not those of a running AMP22', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'amp22-sweep-test-'));
  try {
    const { pid } = spawnSync(process.execPath, ['-e', '0']);
    const names = [`amp22-previews-${pid}-gone`, `amp22-previews-${process.pid}-here`, 'amp22-previews-old', 'something-else'];
    for (const name of names) fs.mkdirSync(path.join(temp, name));
    fs.writeFileSync(path.join(temp, names[0], 'copy.mp4'), 'film');
    fs.utimesSync(path.join(temp, 'amp22-previews-old'), 1e9, 1e9);
    await ClipAnalyst.sweep(temp);
    assert.deepEqual(fs.readdirSync(temp).sort(), [names[1], names[3]].sort());
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  await ClipAnalyst.sweep(temp); // A folder that cannot be read must not keep AMP22 from opening.
});

// Not behind A22_TEST_EXPORT like the other tests that encode video: CI sets that only on macOS, and this has to work on Windows.
test('the worker finds and follows people in a video file at the right times, can be stopped, and cleans up', { timeout: 180000 }, async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'amp22-clip-test-'));
  const analyst = new ClipAnalyst({ folder: temp });
  const encode = async (name, people, count) => {
    const raw = path.join(temp, `${name}.yuv`), file = path.join(temp, `${name}.mp4`);
    fs.writeFileSync(raw, Buffer.concat(shoot(count, people)));
    await run(ffmpegPath(), ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(RATE), '-i', raw, '-c:v', 'libx264', '-crf', '16', '-g', '60', file]);
    return file;
  };
  try {
    const player = { ...home, number: 0.04, at: i => ({ x: 90 + i * 5, y: 170, step: i * 0.5 }) };
    const clip = { file: await encode('film', [player], 100), start: 0.51, len: 2.5, angle: 'sideline' };
    const where = time => { const { x, y } = player.at(Math.floor(time * RATE + 0.01)); return { x: x / WIDTH, y: y / HEIGHT }; };
    const apart = (a, b) => Math.hypot((a.x - b.x) * WIDTH, (a.y - b.y) * HEIGHT);

    const quick = await analyst.prepare(clip);
    assert.equal((await analyst.prepare(clip)).path, quick.path, 'a play is only copied once');
    const packets = (await run(ffprobePath(), ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=flags', '-of', 'csv=p=0', quick.path])).stdout.trim().split(/\s+/);
    assert.ok(packets.length >= 75 && packets.every(flags => flags.startsWith('K')), 'every frame of the quick copy can be jumped to');
    const { stdout } = await run(ffmpegPath(), ['-v', 'error', '-i', quick.path, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', 'pipe:1'], { binary: true });
    const size = WIDTH * HEIGHT * 3 / 2, copy = new ClipFilm([0, 30, 60].map(k => stdout.subarray(k * size, (k + 1) * size)));
    for (const [i, k] of [0, 30, 60].entries()) {
      const shown = where(clip.start - quick.offset + k / RATE), found = copy.locate(i, { x: shown.x * WIDTH, y: shown.y * HEIGHT });
      assert.ok(Math.abs(found.x - shown.x * WIDTH) < 2.5, 'the copy shows the same moment as the film at the same time');
    }

    assert.ok(apart(await analyst.locate(clip, 1.5, where(1.5)), where(1.5)) < 5);
    assert.equal(await analyst.locate(clip, 1.5, { x: 0.9, y: 0.2 }), null);
    const progress = [], { points, checks } = await analyst.track({ ...clip, anchors: [{ t: 1.5, ...where(1.5) }] }, { onProgress: value => progress.push(value) });
    assert.ok(Math.abs(points[0].t - clip.start) < 0.05 && Math.abs(points.at(-1).t - clip.start - clip.len) < 0.05);
    for (const time of [0.6, 1.1, 2, 2.9]) assert.ok(apart(position(points, time), where(time)) < 8, `at ${time}`);
    assert.deepEqual(checks, []);
    assert.ok(progress.length > 1);
    assert.equal(await analyst.snap([clip], { wanted: true }), null);
    await assert.rejects(analyst.track({ ...clip, start: 2, anchors: [{ t: 2.5, x: 0.5, y: 0.5 }] }), /past the end of the film/);

    const long = { file: await encode('long', [player, { ...away, at: () => ({ x: 400, y: 260 }) }], 300), start: 0, len: 9.9, angle: 'sideline' };
    const controller = new AbortController(), stopped = analyst.track({ ...long, anchors: [{ t: 1, ...where(1) }] }, { signal: controller.signal });
    setTimeout(() => controller.abort(), 30);
    await assert.rejects(stopped, error => error.cancelled === true);
    await assert.rejects(analyst.track({ ...long, anchors: [{ t: 1, ...where(1) }] }, { signal: controller.signal }), /abort/i);
    assert.ok((await analyst.track({ ...long, anchors: [{ t: 1, ...where(1) }] })).points.length > 20, 'and the next request works as usual');

    const copies = () => fs.readdirSync(analyst.folder).length, before = copies(), unfinished = analyst.prepare(long);
    setTimeout(() => analyst.stop(), 60);
    await assert.rejects(unfinished, error => error.cancelled === true);
    for (let waited = 0; copies() !== before && waited < 3000; waited += 50) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(copies(), before, 'a copy that was stopped is not left half made');

    await analyst.release();
    assert.deepEqual(fs.readdirSync(temp).filter(name => name.startsWith('amp22-previews')), []);
    assert.ok(await analyst.locate(clip, 1.5, where(1.5)), 'opening the editor again starts afresh');
  } finally {
    await analyst.release();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
