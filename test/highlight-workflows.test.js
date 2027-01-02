'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tracking = require('../src/shared/tracking');
const overlay = require('../src/shared/overlay');
const rewind = require('../src/shared/rewind');

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message || 'value'}: expected ${expected}, got ${actual}`);
const plain = value => JSON.parse(JSON.stringify(value));

function element(extra = {}) {
  const listeners = {}, classes = new Set();
  const made = {
    value: '', checked: false, disabled: false, hidden: false, textContent: '', dataset: {}, children: [], src: '', width: 960, height: 540,
    classList: { toggle(name, on = !classes.has(name)) { classes[on ? 'add' : 'delete'](name); }, contains: name => classes.has(name) },
    style: { setProperty(name, value) { this[name] = value; } },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { this[name] = ''; },
    get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); },
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    fire(name, event = {}) { return Promise.all((listeners[name] || []).map(fn => fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event }))); },
    replaceChildren(...children) { this.children = children; }, add(child) { this.children.push(child); },
    focus() {}, blur() { this.fire('change'); }, contains: () => false, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: made.width, height: made.height }),
    getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
    toDataURL: () => 'data:image/png;base64,AAAA',
  };
  return Object.assign(made, extra);
}

/** A video element that, like a real one, reaches the frame it was sent to some time later. */
function film() {
  let at = 0;
  const video = element({ readyState: 4, seeking: false, paused: true, ended: false, playbackRate: 1, videoWidth: 1920, videoHeight: 1080, sought: [], load() {} });
  Object.defineProperty(video, 'currentTime', { get: () => at, set(value) { at = value; video.seeking = true; video.sought.push(value); } });
  video.play = async () => { video.paused = false; };
  video.pause = () => { video.paused = true; };
  video.arrive = () => { if (video.seeking) { video.seeking = false; video.fire('seeked'); } };
  video.run = (seconds) => { if (!video.paused && !video.seeking) at += seconds * video.playbackRate; };
  return video;
}

function editor({ mode = 'sideline', deferred = false, quick = false, someone = true, snap = null } = {}) {
  const elements = new Map(), frames = new Map(), timers = new Map(), clock = { now: 0 };
  const log = { requests: [], writes: [], defaults: [], cancelled: 0, pending: [], trims: [], rewinds: [], snaps: [], shown: [], ended: 0, located: [], searched: 0, released: 0, prepared: [] };
  const state = { mode, next: null, preparing: null, repeat: false, clean: false, exporting: false, failWrites: false, failSnaps: false, closed: false, someone, snap };
  let ids = 0, progress;
  const cameras = ['sideline', 'endzone'].map(angle => element({ dataset: { angle } }));
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, /-(film|quick)-/.test(id) ? film() : element(id === 'highlight-angles' ? { querySelectorAll: () => cameras } : {}));
    return elements.get(id);
  };
  const context = vm.createContext({
    A22: { tracking, overlay, rewind }, structuredClone, performance: { now: () => clock.now }, Path2D: class { moveTo() {} lineTo() {} arc() {} },
    document: { getElementById: get, createElement: () => element(), createTextNode: textContent => ({ textContent }), addEventListener() {}, activeElement: null },
    requestAnimationFrame(callback) { frames.set(++ids, callback); return ids; }, cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(callback, ms) { timers.set(++ids, { callback, at: clock.now + ms }); return ids; }, clearTimeout(id) { timers.delete(id); },
    Option: function (textContent, value) { this.textContent = textContent; this.value = value; },
    window: { devicePixelRatio: 1, api: {
      onTrackingProgress: (callback) => { progress = callback; },
      cancelTracking: async () => { log.cancelled++; },
      stopPreparingClips() {}, releaseClips() { log.released++; }, getHeadshots: async () => [],
      prepareClip: async (request, ahead) => {
        log.prepared.push([request.angle, request.start, ahead]);
        await state.preparing;
        return quick ? { url: `quick:${request.angle}:${request.start}`, offset: 0.01 } : undefined;
      },
      findSnap: async () => { log.searched++; if (state.snap instanceof Error) throw state.snap; return state.snap; },
      locatePlayer: async (request, time, point) => { log.located.push({ request, time, point }); return state.someone ? { x: point.x, y: point.y - 0.01, height: 0.11 } : null; },
      trackPlayer: async (request) => {
        log.requests.push(plain(request));
        if (deferred) return new Promise((resolve, reject) => log.pending.push({ resolve, reject }));
        return followed(request);
      },
    } },
  });
  context.window.window = context.window;
  for (const file of ['clip-player.js', 'player-picker.js', 'player-rewinds.js', 'player-highlights.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/renderer', file), 'utf8'), context);
  }
  const instance = context.A22.createHighlightEditor({
    defaults: () => tracking.DEFAULTS, appearance: () => ({ accent: '#aabbcc', background: '#112233', text: '#ffffff', outline: '#000000', opacity: 0.9 }),
    mode: () => state.mode, jump: () => 10, keyFor: id => id, isClean: () => state.clean || state.exporting, isExporting: () => state.exporting, isClosed: () => state.closed,
    players: () => [{ id: '00-1', name: 'Marlon Humphrey', number: 44, team: 'BAL' }], onBusy() {}, next: () => state.next,
    onEnd: () => { log.ended++; if (state.repeat) { instance.restart(); instance.play(); } },
    save: async (clip, value) => { if (state.failWrites) throw new Error('disk full'); log.writes.push({ clip, value }); },
    saveDefaults: async value => log.defaults.push(value), preparePhoto: value => value,
    renderPreview({ canvas, clip, camera, pictures, time }) {
      const both = state.mode === 'both';
      canvas.width = 960;
      canvas.height = both ? 1080 : 540;
      log.shown.push({ time, ...Object.fromEntries(Object.entries(pictures).map(([name, video]) => [name, [video, video.currentTime]])), clip });
      return both ? { sideline: { x: 0, y: 0, w: 960, h: 540 }, endzone: { x: 0, y: 540, w: 960, h: 540 } } : { [camera]: { x: 0, y: 0, w: 960, h: 540 } };
    },
    getSnap: clip => clip.snapMark ? { ...clip.snapMark, confirmed: true } : Number.isFinite(clip.snapFound) ? { time: clip.snapFound, confirmed: false, found: true } : null,
    saveSnap: async (clip, time) => {
      if (state.failSnaps) throw new Error('disk full');
      log.snaps.push(time);
      clip.snapMark = time === null ? null : { time };
    },
    onTrim: clip => log.trims.push([clip.trim, clip.trimEnd]), onRewind: clip => log.rewinds.push(structuredClone(clip.rewinds)),
    themes: () => [{ value: 'team-BAL', label: 'Baltimore Ravens', theme: overlay.teamTheme('BAL') }],
  });
  const el = id => get('highlight-' + id), videos = ['film-sideline', 'quick-sideline', 'film-endzone', 'quick-endzone'].map(el);
  const r = {
    instance, log, state, el, cameras,
    clip: { file: '/film.mp4', url: 'file:///film.mp4', aStart: 10, bStart: 30, len: 5, trim: 0, trimEnd: 0, fps: 30, info: { width: 1920, height: 1080 }, highlights: {}, highlightKey: 'play-1' },
    film: el('film-sideline'), other: el('film-endzone'),
    progress: value => progress(value),
    settle: () => new Promise(resolve => setImmediate(resolve)),
    context, waitingFrames: () => frames.size,
    /** Lets every seek finish, including those that start when an earlier one does. */
    arrive() { while (videos.some(video => video.seeking)) videos.forEach(video => video.arrive()); },
    paint() { const due = [...frames.values()]; frames.clear(); due.forEach(callback => callback()); },
    /** Time passes: timers fire, film that is playing moves on, and the screen is drawn. */
    async pass(ms, step = 10) {
      for (let t = 0; t < ms; t += step) {
        clock.now += step;
        videos.forEach(video => video.run(step / 1000));
        for (const [id, timer] of [...timers]) if (timer.at <= clock.now) { timers.delete(id); timer.callback(); }
        r.paint();
        await r.settle();
      }
    },
    select(clip = r.clip, keep) { instance.select(clip, keep); r.arrive(); },
    seek(time) { el('time').value = time; el('time').fire('input'); },
    go(time) { r.seek(time); r.arrive(); },
    /** Turns on the crosshair and clicks with it. */
    pick(x, y) { instance.pick(); return el('canvas').fire('click', { clientX: x, clientY: y }); },
    lane: kind => el('lane').children.filter(child => child.className?.split(' ')[0] === kind),
    hint: () => el('hint').children.map(child => child.textContent).join(''),
  };
  return r;
}

/** What following gives back for a request: someone seen from the start of the play to its end. */
function followed({ start, len, anchors }, { x = anchors.at(-1).x, checks = [] } = {}) {
  return { points: Array.from({ length: Math.round(len * 10) }, (_, i) => ({ t: start + i / 10, x, y: 0.5 })), checks };
}

/* Playing and scrubbing */

test('a drag shows each finished frame, never restarts a seek in progress, and ends on the latest request', () => {
  const r = editor({ mode: 'both' });
  r.select();
  r.log.shown.length = r.film.sought.length = r.other.sought.length = 0;
  for (const time of [1, 2, 3]) r.seek(time);
  assert.deepEqual([r.film.sought, r.other.sought], [[11], [31]]);
  assert.equal(Number(r.el('time').value), 3, 'the playhead stays with the pointer');
  assert.equal(r.instance.ready(), false);
  r.film.arrive();
  assert.equal(r.log.shown.length, 0, 'two cameras are only drawn together');
  r.other.arrive();
  assert.deepEqual([r.log.shown[0].sideline[1], r.log.shown[0].endzone[1]], [11, 31]);
  assert.deepEqual([r.film.sought, r.other.sought], [[11, 13], [31, 33]], 'then straight to the newest request');
  r.arrive();
  assert.equal(r.instance.ready(), true);
  assert.deepEqual([r.log.shown.at(-1).sideline[1], r.log.shown.at(-1).endzone[1]], [13, 33]);
});

test('once the quick copy is ready it answers a drag alone, and the sharp film catches up when the drag stops', async () => {
  const r = editor({ quick: true }), quick = r.el('quick-sideline');
  r.select();
  await r.pass(300);
  assert.equal(quick.src, 'quick:sideline:10');
  r.arrive();
  r.film.sought.length = quick.sought.length = 0;
  for (const time of [1, 2]) { r.seek(time); quick.arrive(); }
  assert.deepEqual(quick.sought.map(time => Number(time.toFixed(3))), [1.01, 2.01], 'its own times start at its offset');
  assert.deepEqual(r.film.sought, []);
  assert.equal(r.log.shown.at(-1).sideline[0], quick);
  assert.equal(r.instance.ready(), true);
  await r.pass(100);
  assert.deepEqual(r.film.sought, [12]);
  assert.equal(r.log.shown.at(-1).sideline[0], quick, 'shown until the film is on the same frame');
  r.arrive();
  assert.equal(r.log.shown.at(-1).sideline[0], r.film);
  quick.fire('error');
  r.seek(3);
  assert.equal(r.film.sought.at(-1), 13, 'without the copy the film is used directly again');
});

test('playing right after a scrub starts there and is never pulled back by the seek that ends as it begins', async () => {
  const r = editor();
  r.select();
  r.seek(1);
  r.instance.play();
  await r.settle();
  r.film.arrive();
  r.film.sought.length = 0;
  await r.pass(500);
  near(r.instance.relativeTime(), 1.5);
  assert.deepEqual(r.film.sought, [], 'the film is left alone while it plays');
  assert.equal(r.el('play')['aria-label'], 'Pause');
  r.el('play').fire('click');
  r.arrive();
  assert.equal(r.film.paused, true);
  near(r.instance.relativeTime(), 1.5);
});

test('two cameras start together and stay level', async () => {
  const r = editor({ mode: 'both' });
  r.select();
  r.seek(1);
  r.instance.play();
  await r.settle();
  r.film.arrive();
  await r.pass(50);
  assert.deepEqual([r.film.paused, r.other.paused], [true, true], 'the first camera waits for the second');
  r.other.arrive();
  await r.settle();
  assert.deepEqual([r.film.paused, r.other.paused], [false, false]);
  await r.pass(100);
  r.other.run(-0.06); // The second camera stalls for a moment.
  const before = r.other.sought.length;
  await r.pass(100);
  assert.ok(r.other.playbackRate > 1);
  await r.pass(1500);
  assert.ok(Math.abs(r.other.currentTime - 30 - (r.film.currentTime - 10)) < 0.01, 'it runs slightly fast until level');
  assert.equal(r.other.sought.length, before, 'without a visible jump');
});

test('play covers only what is kept: from the trimmed start, to the trimmed end, and again from the start after that', async () => {
  const r = editor();
  Object.assign(r.clip, { trim: 1, trimEnd: 1 });
  r.select();
  r.go(0.5);
  assert.equal(r.el('notice').textContent, 'Trimmed away');
  r.instance.play();
  await r.settle();
  assert.equal(r.film.currentTime, 11);
  r.arrive();
  await r.pass(3100);
  assert.equal(r.film.paused, true);
  assert.equal(r.log.ended, 1);
  near(r.instance.relativeTime(), 3.999, 'it stops on the last frame kept');
  r.arrive();
  for (const parked of [3.999, 3.96, 4.5]) {
    r.go(parked);
    r.instance.play();
    await r.settle();
    assert.equal(r.film.currentTime, 11, `parked at ${parked}`);
    r.instance.pause();
  }
  r.go(3.9);
  r.instance.play();
  await r.settle();
  assert.equal(r.film.currentTime, 13.9, 'two frames before the end is still inside the play');
});

test('film that ends before the play does still counts as the end of it', async () => {
  const r = editor();
  r.select();
  r.instance.play();
  await r.settle();
  r.arrive();
  await r.pass(100);
  r.film.ended = true;
  await r.pass(10);
  assert.equal(r.log.ended, 1);
});

for (const quick of [false, true]) test(`rewinds play backward at their speed, replay once, and stop when paused, ${quick ? 'on the quick copy' : 'on the film'}`, async () => {
  const r = editor({ quick }), shown = quick ? r.el('quick-sideline') : r.film, offset = quick ? 0.01 : 10;
  r.clip.rewinds = [{ id: 'a', at: 2, seconds: 1, speed: 2, color: 0 }];
  r.select();
  await r.pass(300);
  r.arrive();
  r.go(1.5);
  await r.pass(100);
  r.arrive();
  r.instance.play();
  await r.settle();
  await r.pass(470);
  assert.equal(r.film.paused, true, 'playing stops at the rewind');
  r.arrive();
  near(shown.currentTime - offset, 59 / 30, 'which starts on the last frame shown');
  assert.match(r.el('notice').textContent, /Rewind 1 at 2×/);
  await r.pass(250);
  r.arrive();
  assert.ok(Math.abs(r.instance.relativeTime() - 44 / 30) < 0.05, 'a quarter of a second at 2x is half a second of film');
  if (quick) near(r.film.currentTime, 11, 'meanwhile the film waits where playing will go on');
  await r.pass(260);
  r.arrive();
  await r.pass(200);
  assert.equal(r.film.paused, false);
  assert.ok(r.instance.relativeTime() > 1.1 && r.instance.relativeTime() < 1.35, 'then plays on from the frame after the earliest rewound one');
  await r.pass(1000);
  assert.ok(r.instance.relativeTime() > 2.1, 'each rewind happens once');
  r.instance.pause();
  r.go(59 / 30);
  r.instance.play();
  await r.settle();
  await r.pass(110);
  const reversed = r.instance.relativeTime();
  assert.ok(reversed < 1.9);
  r.instance.pause();
  await r.pass(300);
  near(r.instance.relativeTime(), reversed, 'pausing during a rewind stops it');
});

test('rewinds follow the trims: ones before the start are ignored and long ones are shortened', async () => {
  const r = editor();
  r.clip.trim = 1.5;
  r.clip.rewinds = [{ id: 'a', at: 1.4, seconds: 1, speed: 2, color: 0 }, { id: 'b', at: 2.5, seconds: 2.5, speed: 1, color: 1 }];
  r.select();
  r.instance.play();
  await r.settle();
  await r.pass(900);
  assert.equal(r.film.paused, false);
  await r.pass(100);
  assert.equal(r.film.paused, true);
  let earliest = Infinity;
  for (let i = 0; i < 110; i++) { r.arrive(); await r.pass(10); earliest = Math.min(earliest, r.instance.relativeTime()); }
  near(earliest, 1.5, 'it stops at the trimmed start, not in film that was trimmed away');
});

/* Trims and the snap */

test('the ends of the timeline snap to frames, show the frame they cut at, never cross, and freeze during export', () => {
  const r = editor({ mode: 'both' });
  r.select();
  const drag = (boundary, value) => { r.el('trim-' + boundary).value = value; r.el('trim-' + boundary).fire('input'); r.arrive(); };
  drag('start', 1.01);
  assert.equal(r.clip.trim, 1);
  assert.equal(r.clip.trimEdited, true);
  assert.deepEqual([r.film.currentTime, r.other.currentTime], [11, 31]);
  drag('end', 4);
  assert.equal(r.clip.trimEnd, 1);
  near(r.film.currentTime, 13.999, 'the last frame kept is shown');
  assert.deepEqual([r.el('rewind-timeline').style['--trim-start'], r.el('rewind-timeline').style['--trim-end']], ['0.2', '0.8']);
  drag('start', 5);
  near(r.clip.len - r.clip.trim - r.clip.trimEnd, 1 / 30, 'at least one frame is kept');
  drag('end', 0);
  assert.ok(r.clip.len - r.clip.trim - r.clip.trimEnd > 0);
  drag('start', 0);
  drag('end', 5);
  assert.deepEqual([r.clip.trim, r.clip.trimEnd], [0, 0], 'the whole play can be restored');
  r.state.exporting = true;
  r.instance.refresh();
  assert.equal(r.el('trim-start').disabled, true);
  drag('start', 2);
  assert.equal(r.clip.trim, 0);
  assert.equal(r.log.trims.length, 6);
});

test('starting and ending at the playhead both keep the frame on screen, and removed film can be brought back', () => {
  const r = editor();
  r.select();
  r.go(1.03);
  r.instance.trimHere('start');
  r.go(4.02);
  r.instance.trimHere('end');
  assert.equal(r.clip.trim, 1, 'even partway through a frame');
  near(r.clip.trimEnd, 1 - 1 / 30);
  r.go(0.5);
  assert.match(r.hint(), /trimmed away/);
  r.instance.trimHere('start');
  assert.equal(r.clip.trim, 0.5);
});

test('a snap is marked for both cameras, updates followed players, and needs the frame to be on screen', async () => {
  const r = editor({ mode: 'both' });
  r.select();
  await r.pick(480, 270);
  r.cameras[1].fire('click');
  r.arrive();
  await r.pick(480, 810);
  r.seek(2.5);
  await r.instance.markSnap();
  assert.deepEqual(r.log.snaps, []);
  assert.match(r.el('status').textContent, /still loading/);
  r.arrive();
  await r.instance.markSnap();
  assert.deepEqual(r.log.snaps, [2.5], 'kept relative to the play, whichever camera is being edited');
  assert.deepEqual([r.clip.highlights.sideline.snap, r.clip.highlights.endzone.snap], [12.5, 32.5]);
  assert.equal(r.el('snap-marker').style['--snap-position'], 0.5);
  assert.match(r.el('play-snap-status').textContent, /confirmed/);
  await r.el('clear-play-snap').fire('click');
  assert.equal(r.clip.highlights.endzone.snap, null);
  r.state.failSnaps = true;
  await r.instance.markSnap();
  assert.match(r.el('status').textContent, /disk full/);
  assert.equal(r.clip.snapMark, null);
});

test('the snap is looked for once per play in the background, and only says none was seen after looking', async () => {
  const r = editor({ snap: 1.25 });
  r.select();
  assert.match(r.el('play-snap-status').textContent, /Looking for the snap/);
  await r.pass(300);
  assert.equal(r.clip.snapFound, 1.25);
  assert.match(r.el('play-snap-status').textContent, /seen in the film at 1\.25s/);
  await r.instance.findSnap(r.clip, true);
  assert.equal(r.log.searched, 1);
  const other = { ...r.clip, highlightKey: 'play-2', snapFound: undefined };
  r.state.snap = null;
  r.select(other);
  await r.pass(300);
  assert.match(r.el('play-snap-status').textContent, /No clear snap/);
  for (const [answer, says] of [[undefined, /Looking for the snap/], [new Error('unreadable'), /could not be searched/]]) {
    const third = { ...r.clip, highlightKey: String(says), snapFound: undefined };
    r.state.snap = answer;
    r.select(third);
    await r.pass(300);
    assert.match(r.el('play-snap-status').textContent, says);
    assert.equal(third.snapFound, undefined, 'a search that was stopped or failed is not remembered as no snap');
    r.state.snap = 2;
    assert.equal(await r.instance.findSnap(third, true), 2);
  }
});

/* Picking and following */

test('only a click with the crosshair follows someone, through the whole play in both directions', async () => {
  const r = editor();
  r.select();
  r.go(2);
  await r.el('canvas').fire('click', { clientX: 480, clientY: 270 });
  assert.equal(r.log.requests.length, 0, 'an ordinary click does nothing');
  await r.pick(480, 270);
  assert.deepEqual(r.log.requests, [{ file: '/film.mp4', start: 10, len: 5, angle: 'sideline', anchors: [{ t: 12, x: 0.5, y: 0.5 }] }]);
  assert.equal(r.instance.picking(), false, 'one click is enough');
  const saved = r.log.writes.at(-1).value.sideline;
  assert.deepEqual([saved.points[0].t, saved.points.at(-1).t, saved.anchors.length], [10, 14.9, 1]);
  assert.match(r.el('coverage').textContent, /Followed for 4\.9 of 5\.0 seconds\.$/);
  assert.equal(r.lane('run').length, 1);
  assert.equal(r.lane('pick').length, 1);
});

test('the crosshair refuses empty grass, other cameras\' space and plain film, and says why', async () => {
  const r = editor({ mode: 'both' });
  r.select();
  r.state.someone = false;
  await r.pick(480, 270);
  assert.match(r.el('status').textContent, /No one is there/);
  assert.equal(r.instance.picking(), true, 'it stays on for another try');
  r.el('canvas').height = 1200;
  await r.el('canvas').fire('click', { clientX: 480, clientY: 1190 });
  assert.match(r.el('status').textContent, /inside the picture/);
  r.state.someone = true;
  await r.el('canvas').fire('click', { clientX: 480, clientY: 675 });
  assert.equal(r.log.requests[0].angle, 'endzone', 'the picture that was clicked decides the camera');
  assert.deepEqual(r.log.requests[0].anchors, [{ t: 30, x: 0.5, y: 0.25 }]);
  r.state.clean = true;
  r.instance.pick();
  assert.equal(r.instance.picking(), false);
  assert.match(r.el('status').textContent, /Plain film is on/);
  r.instance.refresh();
  assert.equal(r.el('off').hidden, false);
});

test('the crosshair can be aimed and fired from the keyboard', async () => {
  const r = editor();
  r.select();
  r.instance.pick();
  const press = (key, shiftKey = false) => r.el('canvas').fire('keydown', { key, shiftKey });
  await press('ArrowRight', true);
  await press('ArrowUp');
  await press('Enter');
  await r.settle();
  const [{ x, y }] = r.log.requests[0].anchors;
  near(x, 520 / 960);
  near(y, 262 / 540);
});

test('a correction keeps the earlier pick, and undoing or cancelling brings back exactly what was there', async () => {
  const r = editor({ deferred: true });
  r.select();
  const first = r.pick(480, 270);
  await r.settle();
  r.log.pending[0].resolve(followed(r.log.requests[0], { checks: [{ t: 12, lost: false }] }));
  await first;
  const before = plain(r.clip.highlights.sideline);
  r.go(3);
  const second = r.pick(600, 270);
  await r.settle();
  assert.deepEqual(r.log.requests[1].anchors.map(anchor => anchor.t), [10, 13]);
  assert.deepEqual(r.lane('check'), [], 'old doubts go as soon as they are being dealt with');
  r.el('cancel').fire('click');
  assert.deepEqual(plain(r.clip.highlights.sideline), before);
  assert.equal(r.log.cancelled, 1);
  r.log.pending[1].resolve(followed(r.log.requests[1], { x: 0.9 }));
  await second;
  assert.deepEqual(plain(r.clip.highlights.sideline), before, 'a late answer is ignored');
  const third = r.pick(600, 270);
  await r.settle();
  r.log.pending[2].resolve(followed(r.log.requests[2]));
  await third;
  assert.equal(r.clip.highlights.sideline.anchors.length, 2);
  r.el('undo-pick').fire('click');
  assert.deepEqual(plain(r.clip.highlights.sideline), before);
  r.el('undo-pick').fire('click');
  assert.equal(r.clip.highlights.sideline, undefined, 'undoing the only pick leaves no one followed');
});

test('picking again before the last one has finished follows only the newest, from all the picks so far', async () => {
  const r = editor({ deferred: true });
  r.select();
  r.pick(100, 270);
  await r.settle();
  r.go(2);
  r.pick(300, 270);
  await r.settle();
  r.go(4);
  const latest = r.pick(700, 270);
  await r.settle();
  assert.equal(r.log.requests.length, 1, 'the running one has to stop first');
  r.log.pending[0].resolve(followed(r.log.requests[0], { x: 0.1 }));
  await r.settle();
  assert.equal(r.log.requests.length, 2, 'and the one in between is never started');
  assert.deepEqual(r.log.requests[1].anchors.map(anchor => anchor.t), [10, 12, 14]);
  assert.notEqual(r.clip.highlights.sideline.points[0].x, 0.1);
  r.log.pending[1].resolve(followed(r.log.requests[1]));
  await latest;
  assert.equal(r.instance.busy(), false);
});

test('playing, scrubbing and editing go on while a player is being followed', async () => {
  const r = editor({ deferred: true });
  r.select();
  const task = r.pick(480, 270);
  await r.settle();
  assert.equal(r.el('progress-panel').hidden, false);
  r.progress(0.45);
  assert.match(r.el('progress-label').textContent, /45%/);
  r.go(1);
  r.el('play').fire('click');
  await r.settle();
  r.el('name').value = 'Edited meanwhile';
  r.el('name').fire('change');
  await assert.rejects(r.instance.export([r.clip], 'sideline', {}, false), /Wait for the player/);
  r.log.pending[0].resolve(followed(r.log.requests[0]));
  await task;
  assert.equal(r.clip.highlights.sideline.name, 'Edited meanwhile');
  assert.equal(r.clip.highlights.sideline.points.length, 50);
  assert.equal(r.film.paused, false, 'finishing does not interrupt playing');
  assert.equal(r.el('progress-panel').hidden, true);
});

test('a followed player is saved to the play they belong to after moving on or closing the editor', async () => {
  const r = editor({ deferred: true });
  r.select();
  const task = r.pick(480, 270);
  await r.settle();
  const other = { ...r.clip, highlightKey: 'play-2', highlights: {} };
  r.select(other);
  assert.equal(r.el('progress-panel').hidden, true, 'the other play shows no one being followed');
  r.state.closed = true;
  const closing = r.instance.close();
  assert.equal(r.log.released, 0);
  const reopened = { ...r.clip, highlights: {} };
  r.state.closed = false;
  r.select(reopened);
  r.log.pending[0].resolve(followed(r.log.requests[0]));
  await task;
  await closing;
  assert.equal(reopened.highlights.sideline.points.length, 50, 'it also appears if the play has been opened again');
  assert.deepEqual(other.highlights, {});
  assert.equal(r.log.writes.at(-1).clip, r.clip);
  assert.equal(r.log.released, 0, 'the film is kept while the editor is open');
  r.state.closed = true;
  await r.instance.close();
  assert.equal(r.log.released, 1);
});

test('players picked in both cameras and in the next play are all followed, one after another', async () => {
  const r = editor({ mode: 'both', deferred: true });
  r.select();
  r.pick(480, 270);
  await r.settle();
  r.instance.pick();
  const second = r.el('canvas').fire('click', { clientX: 480, clientY: 810 });
  await r.settle();
  assert.match(r.el('progress-label').textContent, /Waiting for the other player/);
  const other = { ...r.clip, highlightKey: 'play-2', highlights: {} };
  r.select(other);
  const third = r.pick(480, 270);
  await r.settle();
  assert.deepEqual([r.log.requests.length, r.log.cancelled], [1, 0], 'a pick for someone else does not stop the one before');
  for (let i = 0; i < 3; i++) { r.log.pending[i].resolve(followed(r.log.requests[i])); await r.settle(); await r.settle(); }
  await Promise.all([second, third]);
  assert.deepEqual([r.clip.highlights.sideline, r.clip.highlights.endzone, other.highlights.endzone || other.highlights.sideline].map(value => value.points.length), [50, 50, 50]);
  assert.equal(r.instance.busy(), false);
});

test('following that is interrupted puts back what was there and says so', async () => {
  const r = editor({ deferred: true });
  r.select();
  const first = r.pick(480, 270);
  await r.settle();
  r.log.pending[0].resolve(followed(r.log.requests[0], { checks: [{ t: 12, lost: false }] }));
  await first;
  const before = plain(r.clip.highlights.sideline);
  r.go(3);
  const second = r.pick(600, 270);
  await r.settle();
  r.log.pending[1].resolve(undefined);
  await second;
  assert.deepEqual(plain(r.clip.highlights.sideline), before);
  assert.match(r.el('status').textContent, /not followed: it was interrupted/);
});

test('a play opened again continues with newer work than what was last saved', async () => {
  const r = editor({ deferred: true });
  r.select();
  const task = r.pick(480, 270);
  await r.settle();
  const stale = plain(r.clip.highlights);
  r.state.closed = true;
  const closing = r.instance.close();
  assert.equal(r.instance.edited('play-1'), r.clip.highlights, 'which Quick export uses too');
  r.log.pending[0].resolve(followed(r.log.requests[0]));
  await task;
  await closing;
  r.state.closed = false;
  const reopened = { ...r.clip, highlights: stale };
  r.select(reopened);
  r.el('radius').value = 5;
  r.el('radius').fire('change');
  await r.settle();
  assert.equal(r.log.writes.at(-1).value.sideline.points.length, 50, 'a later change does not bring the old track back');
});

test('closing the editor stops preparing plays and lets go of the quick copies', async () => {
  const r = editor({ quick: true });
  let finish;
  r.state.next = { ...r.clip, aStart: 100, bStart: 200, highlightKey: 'play-2' };
  r.select();
  await r.pass(300);
  assert.deepEqual(r.log.prepared, [['sideline', 10, false], ['endzone', 30, false], ['sideline', 100, true], ['endzone', 200, true]], 'the play on screen comes first');
  assert.equal(r.el('quick-sideline').src, 'quick:sideline:10');
  r.state.preparing = new Promise((resolve) => { finish = resolve; });
  r.log.prepared.length = 0;
  r.select({ ...r.clip, aStart: 300, bStart: 400, highlightKey: 'play-3' });
  await r.pass(300);
  r.state.closed = true;
  await r.instance.close();
  assert.equal(r.log.released, 1);
  finish();
  await r.settle();
  await r.settle();
  assert.deepEqual(r.log.prepared, [['sideline', 300, false]], 'which would start the work all over again');
  assert.deepEqual([r.el('quick-sideline').src, r.el('quick-endzone').src], ['', '']);
});

test('repeating a play keeps one redraw going, not one more each time', async () => {
  const r = editor();
  r.clip.len = 0.5;
  r.state.repeat = true;
  r.select();
  r.instance.play();
  await r.settle();
  for (let i = 0; i < 40; i++) { r.arrive(); await r.pass(100); }
  assert.ok(r.log.ended > 4);
  assert.equal(r.waitingFrames(), 1);
});

test('a name being typed when the next play comes up is saved with its own play', async () => {
  const r = editor();
  r.select();
  await r.pick(480, 270);
  r.el('controls').contains = target => target === r.el('name');
  r.context.document.activeElement = r.el('name');
  r.el('name').value = 'Derrick Henry';
  const next = { ...r.clip, highlightKey: 'play-2', highlights: {} };
  r.select(next);
  await r.settle();
  assert.equal(r.clip.highlights.sideline.name, 'Derrick Henry');
  assert.deepEqual(next.highlights, {});
});

test('failures say what went wrong, put things back, and block exporting what was not saved', async () => {
  const r = editor({ deferred: true });
  r.select();
  const task = r.pick(480, 270);
  await r.settle();
  r.log.pending[0].reject(new Error('decoder failed'));
  await task;
  assert.match(r.el('status').textContent, /not followed: decoder failed/);
  assert.equal(r.clip.highlights.sideline, undefined);
  r.state.failWrites = true;
  const again = r.pick(480, 270);
  await r.settle();
  r.log.pending[1].resolve(followed(r.log.requests[1]));
  await again;
  assert.match(r.el('status').textContent, /disk full/);
  await assert.rejects(r.instance.export([r.clip], 'sideline', {}, false), /must be saved before exporting: disk full/);
});

test('plays longer than a minute are followed for the minute around where the player was picked', async () => {
  const r = editor();
  Object.assign(r.clip, { len: 100, bStart: 200 });
  r.select();
  r.go(50);
  await r.pick(480, 270);
  assert.deepEqual([r.log.requests[0].start, r.log.requests[0].len], [50, 60]);
  r.go(95);
  await r.pick(480, 270);
  assert.deepEqual([r.log.requests[1].start, r.log.requests[1].len], [50, 60], 'never past the end of the play');
  await r.pass(300);
  assert.match(r.el('play-snap-status').textContent, /No clear snap/, 'a play this long is not searched');
});

/* Checking */

test('places to check are stepped through, confirmed or fixed, and count only in film that is kept', async () => {
  const r = editor({ deferred: true });
  r.clip.trim = 1;
  r.select();
  const task = r.pick(480, 270);
  await r.settle();
  const checks = [{ t: 10.5, lost: false }, { t: 12, lost: false }, { t: 13, lost: true }];
  r.log.pending[0].resolve(followed(r.log.requests[0], { checks }));
  await task;
  assert.equal(r.el('next-check').textContent, 'Check 2 places');
  assert.equal(r.lane('check').length, 2);
  assert.deepEqual(plain(r.instance.followed(r.clip)), { names: [], checks: 2 });
  r.instance.nextCheck();
  r.arrive();
  assert.equal(r.film.currentTime, 12);
  assert.match(r.el('review-title').textContent, /still on your player/);
  r.instance.confirmCheck();
  r.arrive();
  assert.equal(r.film.currentTime, 13, 'confirming goes straight to the next one');
  assert.match(r.el('review-title').textContent, /Lost from here/);
  await r.settle();
  assert.deepEqual(plain(r.log.writes.at(-1).value.sideline.checks), [checks[0], checks[2]]);
  assert.equal(r.instance.dismiss(), true);
  assert.equal(r.el('review').hidden, true);
  assert.equal(r.instance.dismiss(), false, 'a second Escape is left for the editor itself');
  r.instance.nextCheck();
  r.instance.confirmCheck();
  assert.equal(r.el('next-check').hidden, true);
});

/* How players look */

test('labels, colours and defaults are saved without following anyone', async () => {
  const r = editor();
  r.select();
  assert.equal(r.el('theme').value, 'match');
  r.el('theme').value = 'team-BAL';
  r.el('theme').fire('change');
  r.el('opacity').value = 0;
  r.el('opacity').fire('input');
  r.el('opacity').fire('change');
  r.el('player').value = '00-1';
  r.el('player').fire('change');
  await r.el('defaults').fire('click');
  assert.deepEqual(plain(r.log.defaults[0]), { ...tracking.DEFAULTS, theme: overlay.teamTheme('BAL'), opacity: 0 }, 'a look has no one\'s name in it');
  await r.settle();
  const saved = r.log.writes.at(-1).value.sideline;
  assert.deepEqual([saved.name, saved.id, saved.opacity], ['Marlon Humphrey', '00-1', 0]);
  r.el('theme').value = 'match';
  r.el('theme').fire('change');
  r.el('opacity-match').checked = true;
  r.el('opacity-match').fire('change');
  await r.settle();
  assert.deepEqual([r.log.writes.at(-1).value.sideline.theme, r.log.writes.at(-1).value.sideline.opacity], [null, null]);
  assert.equal(r.log.requests.length, 0);
  await assert.rejects(r.instance.export([r.clip], 'sideline', {}, false), /has no player yet/);
});

test('a player shown until the snap needs one before exporting, and takes it from the play', async () => {
  const r = editor();
  r.select();
  await r.pick(480, 270);
  r.el('mode').value = 'presnap';
  r.el('mode').fire('change');
  assert.match(r.el('mode-note').textContent, /Mark the snap/);
  await assert.rejects(r.instance.export([r.clip], 'sideline', overlay.appearance(null, 1, 'BAL'), false), /Mark the snap/);
  r.go(2);
  await r.instance.markSnap();
  const { clips } = await r.instance.export([r.clip], 'sideline', overlay.appearance(null, 1, 'BAL'), false);
  assert.equal(clips[0].highlights.sideline.snap, 12);
  assert.match(clips[0].highlights.sideline.graphic.dataUrl, /^data:image\/png/);
});

/* Rewinds */

test('adding rewinds uses the frame on screen, defaults to 2.5s or the play start, and reports why it cannot', () => {
  const r = editor({ mode: 'both' }), add = r.instance.addRewind;
  r.clip.trim = 0.5;
  r.select();
  add();
  assert.equal(r.clip.rewinds.length, 0, 'no footage before the first frame kept');
  assert.match(r.el('status').textContent, /needs footage before/i);
  r.go(0.2);
  add();
  assert.match(r.el('status').textContent, /inside the part you are keeping/i);
  r.go(1);
  add();
  const [first] = r.clip.rewinds;
  assert.deepEqual([first.at, first.seconds, first.speed, first.color], [1.033333, 0.5, 2, 0], 'limited to the footage left after the trim');
  assert.equal(r.log.rewinds.length, 1);
  r.go(3);
  add();
  assert.deepEqual([r.clip.rewinds[1].seconds, r.clip.rewinds[1].color], [2.5, 1]);
  assert.equal(r.el('rewind-seconds').value, 2.5, 'the editor opens on the new rewind');
  r.seek(3.5);
  add();
  assert.equal(r.clip.rewinds.length, 2);
  assert.match(r.el('status').textContent, /still loading/i);
  r.arrive();
  r.state.exporting = true;
  add();
  assert.equal(r.clip.rewinds.length, 2, 'rewinds are frozen during export');
  r.state.exporting = false;
  for (let i = 0; i < 6; i++) { r.go(2 + i / 10); add(); }
  assert.deepEqual([...r.clip.rewinds].map(value => value.color), [0, 1, 2, 3, 4, 5]);
  assert.match(r.el('status').textContent, /at most 6/);
});

test('the rewind editor changes length and speed within limits, deletes only its own, and closes before anything else', () => {
  const r = editor();
  r.select();
  for (const time of [2, 3]) { r.go(time); r.instance.addRewind(); }
  const [first, second] = r.clip.rewinds;
  const type = (field, value, event = 'input') => { r.el('rewind-' + field).value = value; r.el('rewind-' + field).fire(event); };
  type('seconds', '1.25');
  assert.equal(second.seconds, 1.25);
  type('seconds', '99', 'change');
  assert.equal(second.seconds, 3, 'length is limited to the footage before the rewind');
  type('speed', '0.1');
  assert.equal(second.speed, 2, 'out-of-range speeds are not applied while typing');
  r.el('rewind-speed').fire('change');
  assert.equal(second.speed, 0.5);
  type('speed', '8', 'change');
  assert.equal(second.speed, 4);
  assert.equal(first.seconds, 2, 'the other rewind is untouched');
  r.state.exporting = true;
  type('speed', '1');
  assert.equal(second.speed, 4, 'frozen during export');
  r.state.exporting = false;
  assert.equal(r.el('rewind-popover').hidden, false);
  assert.equal(r.instance.dismiss(), true);
  assert.equal(r.el('rewind-popover').hidden, true);
  assert.equal(r.instance.dismiss(), false);
  r.el('rewind-markers').children[1].fire('click');
  const changes = r.log.rewinds.length;
  r.el('rewind-delete').fire('click');
  assert.deepEqual([...r.clip.rewinds], [first]);
  assert.equal(r.log.rewinds.length, changes + 1);
  r.el('rewind-delete').fire('click');
  assert.deepEqual([...r.clip.rewinds], [first], 'with the editor closed there is nothing to delete');
});

/* Around the film: the list of plays, the guide, and trimming to the snap */

function workspace({ snaps = [], seen = true } = {}) {
  const elements = new Map(), stored = new Map(seen ? [['amp22.cutup.guide', 'seen']] : []);
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, element({ querySelector: () => null }));
    return elements.get(id);
  };
  const clips = snaps.map((snap, i) => ({ number: i + 1, snap, len: 10, trim: 0, trimEnd: 0, highlights: {}, rewinds: [] }));
  const r = { el: id => el('cutup-' + id), clips, current: 0, changes: [], findSnap: async clip => clip.snap };
  const context = vm.createContext({
    A22: {}, performance, document: { getElementById: el },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/renderer/cutup-workspace.js'), 'utf8'), context);
  r.instance = context.A22.createCutupWorkspace({
    escape: text => String(text).replaceAll('<', '&lt;'), clips: () => clips, current: () => r.current, select: (index) => { r.current = index; r.instance.render(); },
    label: clip => ({ when: `Q1 0${clip.number}:00`, down: '1st & 10', title: '<b>Run</b>' }), length: clip => clip.len - clip.trim - clip.trimEnd,
    total: () => clips.reduce((sum, clip) => sum + clip.len - clip.trim - clip.trimEnd, 0), onTrimming: () => r.changes.push(r.instance.trimming()),
    followed: clip => clip.followed || { names: null, checks: 0 }, keyFor: id => id, locked: () => false, untrim() {},
    findSnap: clip => r.findSnap(clip),
    trimStart: (clip, time) => { if (time > clip.len - 1) return false; clip.trim = Math.max(0, time); return true; },
  });
  return r;
}

test('the play list shows where each play stands and moves one play at a time', () => {
  const r = workspace({ snaps: [1, 2, 3] });
  r.clips[1].followed = { names: ['Humphrey'], checks: 2 };
  r.instance.render();
  const html = r.el('list').innerHTML;
  assert.match(html, /aria-selected="true"><b>1<\/b>/);
  assert.match(html, /Humphrey.*2 to check/);
  assert.ok(!html.includes('<b>Run</b>'), 'text from the play-by-play is escaped');
  assert.equal(r.el('total').textContent, '3 · 0:30');
  assert.equal(r.el('prev').disabled, true);
  assert.deepEqual([r.instance.move(1), r.instance.move(1), r.instance.move(1), r.current], [true, true, false, 2]);
  assert.equal(r.el('next').disabled, true);
});

test('trimming every play to the snap reports the ones without a clear snap, and can be stopped', async () => {
  const r = workspace({ snaps: [4, null, 1, 9.5] });
  r.instance.render();
  r.el('lead').value = '2';
  r.el('snap-all').fire('click');
  assert.equal(r.el('snap-all').textContent, 'Stop');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(r.clips.map(clip => clip.trim), [2, 0, 0, 7.5]);
  assert.match(r.el('snap-progress').textContent, /Trimmed 3 of 4 plays\. No clear snap in play 2\./);
  assert.equal(r.el('snap-all').textContent, 'Trim every play');
  assert.deepEqual(r.changes, [true, false], 'exporting waits meanwhile');
  const waiting = [];
  for (const clip of r.clips) clip.trim = 0;
  r.findSnap = () => new Promise(resolve => waiting.push(resolve));
  r.el('snap-all').fire('click');
  waiting[0](5);
  await new Promise(resolve => setImmediate(resolve));
  r.el('snap-all').fire('click');
  waiting[1](5);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(r.clips.map(clip => clip.trim), [3, 0, 0, 0]);
  assert.match(r.el('snap-progress').textContent, /Stopped/);
});

test('the guide explains the editor the first time it is opened, and only then', () => {
  const r = workspace({ snaps: [1], seen: false });
  r.instance.open();
  assert.equal(r.instance.guideOpen(), true);
  assert.match(r.el('guide-keys').innerHTML, /Previous or next play<\/td><td><kbd>prevPlay<\/kbd> <kbd>nextPlay<\/kbd>/, 'with the shortcuts as they are set');
  r.el('guide-close').fire('click');
  r.instance.close();
  r.instance.open();
  assert.equal(r.instance.guideOpen(), false);
  r.el('guide-open').fire('click');
  assert.equal(r.instance.guideOpen(), true);
});
