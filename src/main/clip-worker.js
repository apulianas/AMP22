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
const jobs = new Map(); // Request id -> { controller, background, clips }
let waiting = 0; // Requests someone is waiting for, which background work steps aside for.

function clipFor({ file, start, len, angle }) {
  const key = JSON.stringify([file, start, len, angle]);
  const clip = clips.get(key) || { request: { file, start, len }, angle, film: null, origin: start, loading: null, holds: 0, activity: null };
  clips.delete(key);
  clips.set(key, clip);
  return clip;
}

/** Frees the frames of plays not in use. What was measured on them is small, and stays. */
function trim(keep) {
  let total = 0;
  for (const clip of [...clips.values()].reverse()) {
    if (!clip.film?.frames) continue;
    total += clip.film.frames.length * clip.film.frames[0].length;
    if (total > FRAME_BUDGET && clip !== keep && !clip.holds) {
      total -= clip.film.frames.length * clip.film.frames[0].length;
      clip.film.frames = null;
      clip.film.ready.clear();
    }
  }
}

async function load(clip, { preview, lowPriority } = {}) {
  if (clip.film?.frames && !preview) return clip.film;
  if (!clip.loading) {
    const controller = new AbortController();
    clip.stopLoading = () => controller.abort();
    clip.loading = decodeClip(clip.request, { preview, lowPriority, signal: controller.signal }).then(({ frames, width, height, origin }) => {
      clip.origin = origin;
      if (clip.film) clip.film.frames = frames;
      else clip.film = new ClipFilm(frames, clip.angle, { width, height });
      trim(clip);
      return clip.film;
    }).finally(() => { clip.loading = null; });
  } else if (preview) {
    // Someone needed the frames before the preview copy was asked for.
    await clip.loading;
    return load(clip, { preview, lowPriority });
  }
  return clip.loading;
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

const handlers = {
  async prepare({ clip: request, preview }, job) {
    const clip = job.use(request);
    await load(clip, { preview, lowPriority: true });
    job.controller.signal.throwIfAborted();
    return { origin: clip.origin };
  },

  async snap({ cameras }, job) {
    const measured = [], pace = pacing(job);
    for (const request of cameras) {
      const clip = job.use(request);
      if (!clip.activity) {
        const film = await load(clip, { lowPriority: true });
        await film.settle(pace);
        clip.activity = await activity(film, pace);
      }
      measured.push(clip.activity);
    }
    return findSnap(measured);
  },

  async locate({ clip: request, time, point }, job) {
    const clip = job.use(request), film = await load(clip), { width, height } = film;
    const found = film.locate(frameAt(clip, time), { x: point.x * width, y: point.y * height });
    return found && { x: found.x / width, y: found.y / height, height: found.height / height };
  },

  async track({ clip: request, anchors }, job) {
    const clip = job.use(request), film = await load(clip), { width, height } = film, pace = pacing(job);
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
    for (const clip of clips.values()) if (clip.loading && !clip.holds) clip.stopLoading();
    return;
  }
  const controller = new AbortController(), held = [];
  const job = {
    controller, background,
    use(target) {
      const clip = clipFor(target);
      // Only what someone is waiting for survives a change of play.
      if (!background) { clip.holds++; held.push(clip); }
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
    for (const clip of held) clip.holds--;
    jobs.delete(id);
  }
});
