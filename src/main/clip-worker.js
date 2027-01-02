'use strict';

// Off the main thread: keeps the plays being edited decoded, so finding and following a player starts at once.

const { parentPort } = require('worker_threads');
const os = require('os');
const { decodeClip } = require('./clip-decode');
const { ClipFilm, RATE } = require('./clip-film');
const { activity, findSnap } = require('./snap-finder');
const { RATE: SAVED_RATE } = require('../shared/tracking');

// Both cameras of a 25-second play take about 520 MB.
const FRAME_BUDGET = Math.min(600e6, os.totalmem() * 0.07);
const SLICE = 8; // Milliseconds of work between checks for cancellation and newer requests.

const clips = new Map(); // One camera of one play each, least recently used first.
const jobs = new Map(); // Request id -> { controller, background }
let waiting = 0; // Requests someone is waiting for, which background work steps aside for.

function clipFor({ file, start, len, angle }) {
  const key = JSON.stringify([file, start, len, angle]);
  // `users` are the jobs reading its frames, and `wanted` those of them that someone is waiting for. `ahead` marks a
  // play that is only being prepared in case it is opened next.
  const clip = clips.get(key) || { request: { file, start, len }, angle, film: null, origin: start, loading: null, users: 0, wanted: 0, ahead: false, activity: null };
  clips.delete(key);
  clips.set(key, clip);
  return clip;
}

/** Frees the frames of plays not in use, oldest first but the play on screen last. What was measured on them stays. */
function trim() {
  let total = 0;
  for (const clip of [...clips.values()].reverse().sort((a, b) => a.ahead - b.ahead)) {
    if (!clip.film?.frames) continue;
    const size = clip.film.frames.length * clip.film.frames[0].length;
    if (total && total + size > FRAME_BUDGET && !clip.users) {
      clip.film.frames = null;
      clip.film.ready.clear();
    } else total += size;
  }
}

/** Reads the frames of a play, and makes its quick copy if `preview` says where. */
function read(clip, { preview, lowPriority }) {
  const controller = new AbortController();
  clip.stopLoading = () => controller.abort();
  return decodeClip(clip.request, { preview, lowPriority, signal: controller.signal }).then(({ frames, width, height, origin }) => {
    clip.origin = origin;
    if (clip.film) clip.film.frames = frames;
    else clip.film = new ClipFilm(frames, clip.angle, { width, height });
  }).finally(() => { clip.loading = null; });
}

/** The film of a play a job is using, read first if need be. */
async function load(clip, { controller }, { preview, lowPriority } = {}) {
  while (!clip.film?.frames || preview) {
    controller.signal.throwIfAborted();
    const joined = !!clip.loading;
    try {
      await (clip.loading ||= read(clip, { preview, lowPriority }));
    } catch (error) {
      if (joined && error.cancelled) continue; // It was stopped for the job that started it, not for this one.
      throw error;
    }
    if (!joined) break;
  }
  return clip.film;
}

/** Lets newer requests in every few milliseconds, and stops when this one is no longer wanted. */
function pacing({ controller, background }) {
  let since = performance.now();
  return async () => {
    controller.signal.throwIfAborted();
    if (performance.now() - since < SLICE) return;
    await new Promise(setImmediate);
    while (background && waiting && !controller.signal.aborted) await new Promise(resolve => setTimeout(resolve, 15));
    controller.signal.throwIfAborted();
    since = performance.now();
  };
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const frameAt = (clip, time) => clamp(Math.round((time - clip.origin) * RATE), 0, clip.film.frames.length - 1);

/** How much everyone moves through a play, which is all that finding its snap needs. */
async function measure(request, job, pace = pacing(job)) {
  const clip = job.use(request);
  if (!clip.activity) {
    const film = await load(clip, job, { lowPriority: true });
    await film.settle(pace);
    clip.activity = await activity(film, pace);
  }
  return clip.activity;
}

const handlers = {
  /** Without `preview`, only reads the frames again if they have been freed. */
  async prepare({ clip: request, preview, ahead = false }, job) {
    const clip = job.use(request);
    clip.ahead = ahead;
    await load(clip, job, { preview, lowPriority: true });
    job.controller.signal.throwIfAborted();
    return { origin: clip.origin };
  },

  /** Measures one camera while its frames are there, so that they can be freed before the next one is read. */
  async study({ clip: request }, job) {
    await measure(request, job);
  },

  async snap({ cameras }, job) {
    const measured = [], pace = pacing(job);
    for (const request of cameras) measured.push(await measure(request, job, pace));
    return findSnap(measured);
  },

  async locate({ clip: request, time, point }, job) {
    const clip = job.use(request);
    clip.ahead = false;
    const film = await load(clip, job), { width, height } = film;
    const found = film.locate(frameAt(clip, time), { x: point.x * width, y: point.y * height });
    return found && { x: found.x / width, y: found.y / height, height: found.height / height };
  },

  async track({ clip: request, anchors }, job) {
    const clip = job.use(request);
    clip.ahead = false;
    const film = await load(clip, job), { width, height } = film, pace = pacing(job);
    const marks = new Map(anchors.map(({ t, x, y }) => [frameAt(clip, t), { x: x * width, y: y * height }]));
    const order = [...marks].map(([frame, point]) => ({ frame, ...point })).sort((a, b) => a.frame - b.frame);
    await film.settle(pace);
    const nodes = await film.track(order, { onFrame: pace, onProgress: job.progress }), path = film.smooth(nodes), last = path.length - 1;
    const time = frame => clip.origin + frame / RATE, every = RATE / SAVED_RATE;
    return {
      points: path.flatMap((point, frame) => point && (frame % every === 0 || frame === last)
        ? [{ t: time(frame), x: clamp(point.x / width, 0, 1), y: clamp(point.y / height, 0, 1) }] : []),
      checks: film.doubts(nodes, order).map(({ frame, lost }) => ({ t: time(frame), lost })),
    };
  },
};

parentPort.on('message', async ({ id, type, background = false, ...request }) => {
  if (type === 'cancel') { jobs.get(request.target)?.controller.abort(); return; }
  if (type === 'stop') {
    for (const job of jobs.values()) if (job.background) job.controller.abort();
    // A play that someone is waiting for keeps loading, whoever asked for it first.
    for (const clip of clips.values()) if (clip.loading && !clip.wanted) clip.stopLoading();
    return;
  }
  const controller = new AbortController(), used = [];
  const job = {
    controller, background,
    use(target) {
      const clip = clipFor(target);
      clip.users++;
      if (!background) clip.wanted++;
      used.push(clip);
      return clip;
    },
    progress: fraction => parentPort.postMessage({ id, progress: fraction }),
  };
  jobs.set(id, job);
  if (!background) waiting++;
  try {
    parentPort.postMessage({ id, result: await handlers[type](request, job) });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message, cancelled: controller.signal.aborted || !!error.cancelled });
  } finally {
    if (!background) waiting--;
    for (const clip of used) { clip.users--; if (!background) clip.wanted--; }
    jobs.delete(id);
    trim();
  }
});
