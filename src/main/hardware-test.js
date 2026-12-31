'use strict';

const { spawn } = require('child_process');
const os = require('os');
const { ffmpegPath } = require('./ffpaths');
const { run, ffmpegFlags, decoderArgs, processorDecoders } = require('./media');

// Raise this when the methods change, or how they decode film (with a new FFmpeg, for example), so that every
// computer is tested once more.
const VERSION = 3;
// Neighboring counts can be too close to tell apart. On a Core i7-1185G7, 3 of 20 tests chose 3 Quick Sync decoders over
// 6, though a full game takes about 17% longer with 3. On an M1 Pro, 8 media engine decoders are only 3% slower than 12.
const METHODS = {
  win32: [
    { decoder: 'qsv', name: 'Intel Quick Sync', counts: [2, 6] },
    { decoder: 'cuvid', name: 'NVIDIA NVDEC', counts: [3, 6] },
    // Works with any graphics hardware, but is slower than the two above where they work.
    { decoder: 'd3d11va', name: 'Direct3D 11', counts: [3, 6], lastResort: true },
  ],
  darwin: [{ decoder: 'videotoolbox', name: 'Apple media engine', counts: [4, 12] }],
};
// Hardware has to be this much faster than the processor alone to be used, and more decoders this much faster than fewer.
const WORTHWHILE = 1.1;
const NOTICEABLE = 1.05;
const TIME_LIMIT = 90000;
// Its software renderer is listed as graphics hardware, too.
const MICROSOFT = 0x1414;

const FRAME_BYTES = 64 * 36 * 1.5;
const LUMA_BYTES = 64 * 36;
const SHRINK = ['-an', '-sn', '-dn', '-fps_mode', 'passthrough', '-filter_threads', '1', '-vf', 'scale=64:36,format=yuv420p', '-f', 'rawvideo', 'pipe:1'];

/**
 * Four seconds of H.264 that take about as long to decode as recorded All-22 film: a grainy texture seen by a
 * panning camera, 1080p at 59.94 fps, 8 Mbps, without B-frames. A lower bitrate is easier for the processor but not for
 * a Mac's media engine. With a small buffer it would depend on x264's threads, and so on the computer's cores.
 */
async function sampleFilm(signal) {
  const source = 'color=c=0x4a7a3a:s=2304x1296:r=60000/1001,noise=alls=40:allf=u,gblur=sigma=1.2,loop=loop=-1:size=1:start=0,'
    + "crop=1920:1080:x='190+180*sin(n/40)':y='100+90*sin(n/55)',noise=alls=6:allf=t";
  const { stdout } = await run(ffmpegPath(), ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', source, '-frames:v', '240',
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-bf', '0', '-refs', '1',
    '-g', '120', '-keyint_min', '120', '-sc_threshold', '0', '-b:v', '8M', '-maxrate', '8M', '-bufsize', '16M', '-threads', '4', '-f', 'h264', 'pipe:1'],
  { binary: true, signal });
  return stdout;
}

/** An FFmpeg process that decodes and shrinks the sample again and again, like an analysis, but only while it is fed. */
class Decoder {
  constructor(args, { flags, sample, expected, signal }) {
    Object.assign(this, { sample, expected, frames: 0, matches: true, ended: false, errors: '' });
    this.position = 0;
    this.fed = false;
    this.child = spawn(ffmpegPath(), ['-hide_banner', '-nostats', '-v', 'error', ...flags, ...args,
      '-probesize', '100000', '-framerate', '60000/1001', '-f', 'h264', '-i', 'pipe:0', ...SHRINK], { windowsHide: true, signal, killSignal: 'SIGKILL' });
    this.child.on('error', (e) => { this.errors += e.message; this.ended = true; });
    this.child.on('close', () => { this.ended = true; });
    this.child.stdin.on('error', () => { /* It has ended; 'close' says so. */ });
    this.child.stdin.on('drain', () => this.feed());
    this.child.stderr.on('data', (d) => { this.errors = (this.errors + d).slice(-2000); });
    const frame = Buffer.alloc(FRAME_BYTES);
    let filled = 0;
    this.child.stdout.on('data', (chunk) => {
      for (let at = 0; at < chunk.length;) {
        const copied = chunk.copy(frame, filled, at);
        at += copied;
        filled += copied;
        if (filled < FRAME_BYTES) continue;
        filled = 0;
        const same = (this.frames++ * FRAME_BYTES) % expected.length;
        // Cuts are found from brightness alone.
        if (frame.compare(expected, same, same + LUMA_BYTES, 0, LUMA_BYTES)) this.matches = false;
      }
    });
  }

  feed() {
    while (this.fed && !this.ended && !this.child.stdin.writableNeedDrain) {
      // Small pieces, so that little is left to decode when it is no longer this decoder's turn.
      const piece = this.sample.subarray(this.position, this.position + 16384);
      this.position = (this.position + piece.length) % this.sample.length;
      this.child.stdin.write(piece);
    }
  }

  setFed(fed) {
    this.fed = fed;
    this.feed();
  }

  setLowPriority(low) {
    const { PRIORITY_BELOW_NORMAL, PRIORITY_NORMAL } = os.constants.priority;
    try { os.setPriority(this.child.pid, low ? PRIORITY_BELOW_NORMAL : PRIORITY_NORMAL); } catch { /* It has ended. */ }
  }
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const timer = setTimeout(done, ms);
  function done() {
    signal?.removeEventListener('abort', stop);
    resolve();
  }
  function stop() {
    clearTimeout(timer);
    reject(signal.reason);
  }
  signal?.addEventListener('abort', stop, { once: true });
});

/** Waits until all of these decoders deliver frames. Returns why they cannot be used, if so. */
async function start(decoders, signal) {
  for (const d of decoders) d.setFed(true);
  for (let waited = 0; waited < 8000 && decoders.some((d) => !d.ended && d.frames < 20); waited += 20) await sleep(20, signal);
  for (const d of decoders) d.setFed(false);
  return trouble(decoders);
}

function trouble(decoders) {
  const failed = decoders.find((d) => d.ended);
  if (failed) return { problem: 'unavailable', detail: failed.errors.trim().split(/\r?\n/)[0].replace(/^\[.*?\]\s*/, '') };
  if (decoders.some((d) => d.frames < 20)) return { problem: 'unavailable', detail: 'It did not start in time' };
  if (!decoders.every((d) => d.matches)) return { problem: 'different', detail: 'Its frames differ from the processor\'s' };
  return null;
}

/** Waits until decoders whose turn is over have finished what they were given, which can take slow ones a while. */
async function finish(decoders, signal) {
  const frames = () => decoders.reduce((sum, d) => sum + d.frames, 0);
  let before;
  let waited = 0;
  do {
    before = frames();
    await sleep(30, signal);
    waited += 30;
  } while (frames() !== before && waited < 1000);
}

/**
 * Frames per second of each set of decoders. All stay open while the sets take short turns, forward and then
 * backward, so that a computer that speeds up and slows down with its temperature treats every set alike.
 */
async function takeTurns(sets, everyone, processors, { rounds, signal }) {
  const totals = sets.map(() => ({ frames: 0, ms: 0 }));
  const order = [...sets.keys()];
  for (let r = 0; r < rounds; r++) {
    for (const i of [...order, ...[...order].reverse()]) {
      const count = () => sets[i].reduce((sum, d) => sum + d.frames, 0);
      for (const d of everyone) d.setFed(sets[i].includes(d));
      // As in an analysis; see createSelectiveScan.
      if (process.platform === 'win32') for (const d of processors) d.setLowPriority(sets[i].length > processors.length);
      await sleep(100, signal);
      await finish(everyone.filter((d) => !sets[i].includes(d)), signal);
      const before = count();
      const began = performance.now();
      await sleep(150, signal);
      totals[i].frames += count() - before;
      totals[i].ms += performance.now() - began;
    }
  }
  for (const d of everyone) d.setFed(false);
  return totals.map(({ frames, ms }) => frames / ms * 1000);
}

/** The fastest result, or fewer decoders if they are about as fast. The processor alone unless hardware is clearly faster. */
function choose(results) {
  const best = Math.max(0, ...results.map(({ speed }) => speed ?? 0));
  if (best < WORTHWHILE) return { decoder: null, count: 0 };
  const { decoder, count } = results.filter(({ speed }) => speed * NOTICEABLE >= best).sort((a, b) => a.count - b.count)[0];
  return { decoder, count };
}

/**
 * Finds the fastest way to decode film on this computer in 10 to 20 seconds, using a made-up sample.
 * Returns the choice for analyzeFilm and every result; `speed` is relative to the processor alone.
 * With a single method to try, there is time for more rounds, which make the result steadier.
 */
async function testHardware({ signal, methods = METHODS[process.platform] ?? [], rounds = methods.length > 1 ? 4 : 8 } = {}) {
  const stop = new AbortController();
  const ended = AbortSignal.any([signal, stop.signal].filter(Boolean));
  try {
    const flags = await ffmpegFlags();
    const sample = await sampleFilm(ended);
    const { stdout: expected } = await run(ffmpegPath(), ['-hide_banner', '-v', 'error', ...flags, '-f', 'h264', '-i', 'pipe:0', ...SHRINK],
      { binary: true, input: sample, signal: ended });
    const { workers, threads } = processorDecoders();
    const open = (args, count, signal) => Array.from({ length: count }, () => new Decoder(args, { flags, sample, expected, signal }));
    const processors = open(['-threads', String(threads)], workers, ended);
    const failure = await start(processors, ended);
    if (failure) throw new Error(failure.detail || 'The processor could not decode the sample');

    const results = [];
    for (const { decoder, name, counts, lastResort } of methods) {
      if (lastResort && choose(results).count) continue;
      const close = new AbortController();
      const hardware = open(['-threads', '1', ...decoderArgs(decoder, 'h264')], Math.max(...counts), AbortSignal.any([ended, close.signal]));
      let problem = await start(hardware, ended);
      // Too many at once can be the problem.
      const working = hardware.filter((d) => !trouble([d]));
      const possible = counts.filter((count) => count <= working.length);
      if (possible.length && hardware.every((d) => d.matches)) {
        const sets = [processors, ...possible.map((count) => [...working.slice(0, count), ...processors])];
        const [alone, ...speeds] = await takeTurns(sets, [...processors, ...working], processors, { rounds, signal: ended });
        if (trouble(processors)) throw new Error('The processor stopped decoding the sample');
        problem = trouble(working);
        if (!problem) possible.forEach((count, i) => results.push({ decoder, name, count, speed: Math.round(speeds[i] / alone * 100) / 100 }));
      }
      if (problem) results.push({ decoder, name, ...problem });
      close.abort();
    }
    return { choice: choose(results), results };
  } finally {
    stop.abort();
  }
}

/** Runs the test once on each computer and remembers what it found. */
class HardwareTest {
  constructor({ store, onChange = () => {}, test = testHardware, machine = thisMachine() }) {
    Object.assign(this, { store, onChange, test, machine, job: null, controller: null, previous: undefined });
  }

  get saved() {
    return this.store.get()[this.machine];
  }

  save(result) {
    this.store.set({ ...this.store.get(), [this.machine]: result });
  }

  status() {
    return { running: !!this.job, ...this.saved };
  }

  /** {decoder, count} for analyzeFilm, or undefined to use its own default. */
  choice() {
    return this.saved?.choice;
  }

  /** Runs the test if this computer has not been tested. A test that never finished is not repeated by itself. */
  async ensure() {
    if (this.job || !this.saved) await this.run();
  }

  run() {
    if (this.job) return this.job;
    const controller = new AbortController();
    this.controller = controller;
    this.previous = this.saved;
    // Stays behind if a faulty driver takes AMP22 or the computer down, so that opening AMP22 cannot do it again.
    this.save({ startedAt: new Date().toISOString() });
    this.job = this.test({ signal: AbortSignal.any([controller.signal, AbortSignal.timeout(TIME_LIMIT)]) })
      .then((outcome) => this.save({ testedAt: new Date().toISOString(), ...outcome }))
      .catch((e) => {
        if (!controller.signal.aborted) this.save({ testedAt: new Date().toISOString(), error: e.message });
      })
      .finally(() => {
        this.job = null;
        this.onChange(this.status());
      });
    this.onChange(this.status());
    return this.job;
  }

  /** Stops a running test as if it had never been started. */
  stop() {
    if (!this.job) return;
    this.save(this.previous);
    this.controller.abort();
  }
}

/**
 * Identifies a computer by its processor and graphics hardware (`gpuDevice` from Electron), so that a new graphics card
 * is tested too. Results for the cards before it are kept.
 */
function thisMachine(gpus = []) {
  const cards = gpus
    .filter(({ vendorId }) => vendorId !== MICROSOFT)
    .map(({ vendorId, deviceId }) => `${vendorId.toString(16)}:${deviceId.toString(16)}`);
  return [VERSION, process.platform, process.arch, os.cpus()[0]?.model.trim(), os.cpus().length, ...new Set(cards.sort())].join('|');
}

module.exports = { HardwareTest, testHardware, sampleFilm, takeTurns, choose, thisMachine };
