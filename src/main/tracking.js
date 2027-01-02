'use strict';

const { Worker } = require('worker_threads');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const tracking = require('../shared/tracking');

const PREVIEWS = 16; // Copies kept: both cameras of eight plays, about 30 MB each.
const PREFIX = 'amp22-previews-';

function validateClip(clip) {
  if (!clip || typeof clip.file !== 'string' || !clip.file || ![clip.start, clip.len].every(Number.isFinite) ||
      clip.start < 0 || clip.len <= 0 || clip.len > tracking.MAX_SECONDS || !['sideline', 'endzone'].includes(clip.angle)) {
    throw new Error(`Choose at most ${tracking.MAX_SECONDS} seconds of one camera's film.`);
  }
  return { file: clip.file, start: clip.start, len: clip.len, angle: clip.angle };
}

function validatePoint(point) {
  if (!point || ![point.x, point.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new Error('Choose a player inside the picture.');
  }
  return { x: point.x, y: point.y };
}

function validateAnchors(anchors, clip) {
  if (!Array.isArray(anchors) || !anchors.length || anchors.length > tracking.MAX_ANCHORS) throw new Error('Choose the player to follow first.');
  return anchors.map((anchor) => {
    if (!Number.isFinite(anchor?.t) || anchor.t < clip.start - 0.1 || anchor.t > clip.start + clip.len + 0.1) {
      throw new Error('Choose a player inside the picture.');
    }
    return { t: anchor.t, ...validatePoint(anchor) };
  });
}

/** Finds and follows players in the plays being edited, and prepares quick previews of them, in the background. */
class ClipAnalyst {
  constructor({ folder = os.tmpdir() } = {}) {
    this.root = folder;
    this.folder = null;
    this.worker = null;
    this.pending = new Map();
    this.previews = new Map();
    this.next = 0;
  }

  #start() {
    if (this.worker) return this.worker;
    const worker = this.worker = new Worker(path.join(__dirname, 'clip-worker.js'));
    const fail = (error) => {
      if (this.worker === worker) this.worker = null;
      for (const [id, job] of this.pending) if (job.worker === worker) { this.pending.delete(id); job.reject(error); }
    };
    worker.on('message', ({ id, progress, result, error, cancelled }) => {
      const job = this.pending.get(id);
      if (!job) return;
      if (progress !== undefined) { job.onProgress?.(progress); return; }
      this.pending.delete(id);
      if (error) job.reject(Object.assign(new Error(cancelled ? 'Cancelled' : error), { cancelled }));
      else job.resolve(result);
    });
    worker.on('error', fail);
    worker.on('exit', () => fail(Object.assign(new Error('Player tracking stopped.'), { cancelled: this.released === worker })));
    worker.unref();
    return worker;
  }

  #call(type, request, { signal, onProgress } = {}) {
    signal?.throwIfAborted();
    const worker = this.#start(), id = ++this.next;
    return new Promise((resolve, reject) => {
      const cancel = () => worker.postMessage({ type: 'cancel', target: id });
      const settle = finish => (value) => {
        signal?.removeEventListener('abort', cancel);
        if (![...this.pending.values()].some(job => job.worker === worker)) worker.unref();
        finish(value);
      };
      signal?.addEventListener('abort', cancel, { once: true });
      this.pending.set(id, { worker, resolve: settle(resolve), reject: settle(reject), onProgress });
      worker.ref();
      worker.postMessage({ id, type, ...request });
    });
  }

  /** Decodes a play ahead of time and makes a copy that can jump to any frame at once: { path, offset }. */
  async prepare(request) {
    const clip = validateClip(request), key = crypto.createHash('sha1').update(JSON.stringify(Object.values(clip))).digest('hex');
    let preview = this.previews.get(key);
    if (preview) this.previews.delete(key);
    else {
      this.folder ??= fs.mkdtempSync(path.join(this.root, PREFIX));
      const file = path.join(this.folder, `${key}.mp4`);
      preview = { file, made: this.#call('prepare', { clip, preview: file, background: true }) };
      preview.made.catch(() => { if (this.previews.get(key) === preview) this.previews.delete(key); });
    }
    this.previews.set(key, preview);
    for (const [old, { file }] of this.previews) {
      if (this.previews.size <= PREVIEWS) break;
      this.previews.delete(old);
      fs.rm(file, { force: true }, () => { /* Windows keeps files that are still open; `release` removes them later. */ });
    }
    const { origin } = await preview.made;
    return { path: preview.file, offset: clip.start - origin };
  }

  /**
   * The snap in seconds from the start of the play, seen in the film of both cameras, or null. Unless it is `wanted`
   * right now, looking for it gives way to other work.
   */
  async snap(cameras, { wanted = false } = {}) {
    if (!Array.isArray(cameras) || cameras.length < 1 || cameras.length > 2) throw new Error('Choose one play.');
    return this.#call('snap', { cameras: cameras.map(validateClip), background: !wanted });
  }

  /** Who is at a point of the picture, as chest position and height from 0 to 1, or null. */
  async locate(request, time, point) {
    const clip = validateClip(request);
    if (!Number.isFinite(time)) throw new Error('Choose a player inside the picture.');
    return this.#call('locate', { clip, time, point: validatePoint(point) });
  }

  /** Follows a player through a whole play from the places they were picked: { points, checks }. */
  async track(request, options) {
    const clip = validateClip(request);
    return this.#call('track', { clip, anchors: validateAnchors(request.anchors, clip) }, options);
  }

  /** Abandons preparation of plays that are no longer on screen. */
  stop() {
    this.worker?.postMessage({ type: 'stop' });
  }

  /** Frees the film held in memory and removes the preview copies. */
  async release() {
    const { worker, folder } = this;
    this.released = worker;
    this.worker = this.folder = null;
    this.previews.clear();
    // A decoder that is still running would keep writing, so let it stop first.
    worker?.postMessage({ type: 'stop' });
    if (worker) await new Promise(resolve => setTimeout(resolve, 50)).then(() => worker.terminate());
    if (folder) await fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => { /* `sweep` gets it next time. */ });
  }

  /** Removes previews left behind by a crash. */
  static sweep(folder = os.tmpdir()) {
    for (const name of fs.readdirSync(folder)) {
      if (!name.startsWith(PREFIX)) continue;
      const old = path.join(folder, name);
      fs.stat(old, (error, stat) => {
        if (!error && Date.now() - stat.mtimeMs > 864e5) fs.rm(old, { recursive: true, force: true }, () => {});
      });
    }
  }
}

module.exports = { ClipAnalyst, validateClip, validateAnchors };
