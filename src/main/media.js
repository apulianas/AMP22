'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const { ffmpegPath, ffprobePath } = require('./ffpaths');
const scenes = require('../shared/scenes');
const orientation = require('../shared/orientation');
const { pairClips } = require('../shared/pairing');
const detection = require('../shared/detection');
const continuity = require('../shared/continuity');

const ANALYSIS_VERSION = 1;
const GRAB_W = 320;
const GRAB_H = 180;
// Keyframes closer together than this cost too much to sample; farther apart, they rule out too little.
const KEYFRAME_SPACING = [0.25, 12];
// FFmpeg prints frame times with six digits, so they can be off by up to 0.05 s late in a very long film.
const TIME_SLACK = 0.06;
// FFmpeg seeks 0.13 s early when frames are stored out of display order, which would add a whole keyframe group.
const SEEK_NUDGE = 0.15;

function run(cmd, args, { onStdout, onStderr, signal, binary = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    const out = [];
    let errTail = '';
    const abort = () => child.kill('SIGKILL');
    if (signal) {
      if (signal.aborted) abort();
      signal.addEventListener('abort', abort, { once: true });
    }
    child.stdout.on('data', (d) => {
      if (onStdout) onStdout(d);
      else out.push(d);
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      if (onStderr) onStderr(s);
      errTail = (errTail + s).slice(-8000);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', abort);
      if (signal && signal.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      const stdout = Buffer.concat(out);
      if (code !== 0) return reject(new Error(`${cmd} exited with ${code}: ${errTail.trim().split('\n').slice(-5).join('\n')}`));
      resolve({ stdout: binary ? stdout : stdout.toString(), stderr: errTail });
    });
  });
}

let cpuFlags = null;

/**
 * FFmpeg's AVX2 scaler uses gather instructions, which Intel's 2023 security microcode made several times
 * slower on 6th- to 11th-generation processors. This flag selects its other scaler, whose output is identical.
 */
function ffmpegFlags() {
  if (process.arch !== 'x64') return [];
  const flags = ['-cpuflags', '+slowgather'];
  // A22_FFMPEG can point to a build that does not know the flag.
  cpuFlags ??= run(ffmpegPath(), ['-hide_banner', ...flags, '-version']).then(() => flags, () => []);
  return cpuFlags;
}

async function runFfmpeg(args, options) {
  return run(ffmpegPath(), [...await ffmpegFlags(), ...args], options);
}

async function probe(file) {
  const { stdout } = await run(ffprobePath(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(stdout);
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  if (!v) throw new Error('No video stream found');
  const rf = scenes.parseRate(v.r_frame_rate);
  const fps = (rf && rf <= 120 ? rf : null) || scenes.parseRate(v.avg_frame_rate) || 30;
  return {
    duration: Number(j.format.duration) || Number(v.duration) || 0,
    startTime: Number(j.format.start_time) || 0,
    fps,
    fpsRational: v.r_frame_rate,
    width: v.width,
    height: v.height,
    codec: v.codec_name,
    pixFmt: v.pix_fmt,
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
  };
}

/** Start time of the video frame displayed at `time` (the last frame starting at or before it). */
async function frameStart(file, time, { startTime = 0, signal } = {}) {
  const at = startTime + time;
  const { stdout } = await run(ffprobePath(), ['-v', 'error', '-select_streams', 'v:0',
    '-read_intervals', `${Math.max(0, at - 2).toFixed(6)}%${(at + 0.5).toFixed(6)}`,
    '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { signal });
  let best = null;
  for (const line of stdout.split('\n')) {
    const pts = line.trim() ? Number(line.trim().split(',')[0]) - startTime : NaN;
    if (Number.isFinite(pts) && pts <= time + 1e-6 && (best === null || pts > best)) best = pts;
  }
  return best;
}

/** Scene-cut scan of the whole film. Returns [{time, score}] for frames with score > candidateThreshold. */
function detectScenes(file, duration, { candidateThreshold = 0.06, onProgress, signal } = {}) {
  const scores = [];
  const parse = scenes.createMetadataParser((s) => scores.push(s));
  const errLines = scenes.createLineSplitter(parse);
  const progLines = scenes.createLineSplitter((line) => {
    const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
    if (m && onProgress && duration > 0) onProgress(Math.min(1, Number(m[1]) / 1e6 / duration));
  });
  const vf = `scale=64:36,select='gt(scene\\,${candidateThreshold})',metadata=print:key=lavfi.scene_score`;
  // Limit only the tiny scan filter graph; H.264 decoding still chooses its own thread count.
  const args = ['-hide_banner', '-nostats', '-v', 'info', '-progress', 'pipe:1',
    '-skip_frame', 'noref', '-i', file, '-an', '-sn', '-dn', '-filter_threads', '2', '-vf', vf, '-f', 'null', '-'];
  return runFfmpeg(args, {
    signal,
    onStdout: (d) => progLines.push(d.toString()),
    onStderr: (s) => errLines.push(s),
  }).then(() => {
    errLines.end();
    return scores;
  });
}

/** Splits a raw video stream into frames of `size` bytes. The buffer passed to onFrame is reused. */
function createFrameSplitter(size, onFrame) {
  const frame = Buffer.allocUnsafe(size);
  let filled = 0;
  return (chunk) => {
    for (let at = 0; at < chunk.length;) {
      const copied = chunk.copy(frame, filled, at);
      at += copied;
      filled += copied;
      if (filled === size) {
        onFrame(frame);
        filled = 0;
      }
    }
  };
}

/**
 * Exact times of the keyframes FFmpeg reported at about `times`. When it skips packets it loses track of
 * how later ones are reordered for display, so keyframes of films with B-frames are reported frames off.
 */
async function keyframeTimes(file, times, { startTime, signal }) {
  const exact = [];
  // FFprobe finds the last keyframe up to a given time. Halfway to the next one allows for errors both ways.
  const aims = times.map((time, i) => (time + (times[i + 1] ?? 2 * time - (times[i - 1] ?? time - 1))) / 2);
  // Windows limits the length of a command.
  for (let i = 0; i < aims.length; i += 1000) {
    const intervals = aims.slice(i, i + 1000).map((aim) => `${(startTime + aim).toFixed(3)}%+#1`).join(',');
    const { stdout } = await run(ffprobePath(), ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', intervals,
      '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { signal });
    for (const line of stdout.split('\n')) if (line.trim()) exact.push(Number(line.trim().split(',')[0]) - startTime);
  }
  if (exact.length !== times.length || !exact.every((time, i) => i === 0 ? Number.isFinite(time) : time > exact[i - 1])) {
    throw new Error('Keyframe times could not be confirmed');
  }
  return exact;
}

/**
 * Decodes only the keyframes, as small grayscale samples, and measures how much the view changes from each
 * to the next. Returns null when their spacing means sampling them would not save any decoding.
 */
async function sampleKeyframes(file, { duration, startTime = 0 }, { onProgress, signal } = {}) {
  const [closest, farthest] = KEYFRAME_SPACING;
  const times = [];
  const samples = [];
  const tooClose = new AbortController();
  const lines = scenes.createLineSplitter(scenes.createMetadataParser(({ time }) => {
    times.push(time);
    if (onProgress && duration > 0 && times.length % 25 === 0) onProgress(Math.min(1, time / duration));
    if (times.length === 200 && time - times[0] < 199 * closest) tooClose.abort();
  }));
  let previous = null;
  const onStdout = createFrameSplitter(GRAB_W * GRAB_H, (gray) => {
    const view = continuity.view(gray, GRAB_W, GRAB_H);
    samples.push({ orient: view.orient, change: previous ? continuity.viewChange(previous, view) : 0 });
    previous = view;
  });
  try {
    await runFfmpeg(['-hide_banner', '-nostats', '-v', 'info', '-skip_frame', 'nokey', '-discard:v', 'nokey', '-i', file,
      '-an', '-sn', '-dn', '-fps_mode', 'passthrough', '-filter_threads', '1',
      '-vf', `scale=${GRAB_W}:${GRAB_H},format=gray,select='gte(scene\\,0)',metadata=print:key=lavfi.scene_score`,
      '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], {
      signal: AbortSignal.any([signal, tooClose.signal].filter(Boolean)), onStdout, onStderr: (s) => lines.push(s),
    });
  } catch (e) {
    if (tooClose.signal.aborted && !signal?.aborted) return null;
    throw e;
  }
  lines.end();
  if (times.length !== samples.length) throw new Error(`Read ${samples.length} keyframes but ${times.length} times`);
  const spacing = duration / times.length;
  if (!(spacing >= closest && spacing <= farthest)) return null;
  return (await keyframeTimes(file, times, { startTime, signal })).map((time, i) => ({ time, ...samples[i] }));
}

/**
 * Scene scores of the first two frames decoded from the keyframe at `start`, then of every later frame
 * before `before` that scores above the threshold. All but the first two match a scan of the whole film.
 */
async function scanSpan(file, { start, before }, { candidateThreshold, threads, hwaccel = null, signal }) {
  const vf = `trim=end=${before.toFixed(6)},scale=64:36,` +
    `select='gt(scene\\,${candidateThreshold})+lt(n\\,2)',metadata=print:key=lavfi.scene_score`;
  // The nudge can overshoot a keyframe that is directly followed by another one. The film's own start needs
  // no seek, and may not be a keyframe.
  for (const nudge of start > 0 ? [SEEK_NUDGE, 0] : [null]) {
    const scores = [];
    const lines = scenes.createLineSplitter(scenes.createMetadataParser((s) => scores.push(s)));
    await runFfmpeg(['-hide_banner', '-nostats', '-v', 'info', '-copyts', '-start_at_zero', '-skip_frame', 'noref',
      '-threads', String(threads), ...(hwaccel ? ['-hwaccel', hwaccel] : []),
      ...(nudge === null ? [] : ['-noaccurate_seek', '-ss', (start + nudge).toFixed(6)]), '-i', file,
      '-an', '-sn', '-dn', '-filter_threads', '1', '-vf', vf, '-f', 'null', '-'],
    { signal, onStderr: (s) => lines.push(s) });
    lines.end();
    if (nudge === null || (scores.length && scores[0].time <= start + TIME_SLACK)) return scores;
  }
  throw new Error(`No frames could be read from ${start.toFixed(2)}s`);
}

/**
 * Extra decoders to run on the Apple silicon media engine alongside the processor's. It decodes exactly the
 * same frames, but one film at a time is slower than the processor, so it only adds to it.
 * A22_HW_DECODERS=<count>[:<FFmpeg hwaccel>] overrides this to measure other machines; 0 turns it off.
 */
function hardwareDecoders({ codec, pixFmt }) {
  const override = /^(\d+)(?::(\w+))?$/.exec(process.env.A22_HW_DECODERS || '');
  if (override) return { count: Number(override[1]), hwaccel: override[2] || 'videotoolbox' };
  const supported = process.platform === 'darwin' && process.arch === 'arm64'
    && ['h264', 'hevc'].includes(codec) && ['yuv420p', 'yuvj420p'].includes(pixFmt);
  return { count: supported ? 6 : 0, hwaccel: 'videotoolbox' };
}

/**
 * Finds cut candidates by decoding only stretches between keyframes that could hide a camera cut.
 * Stretches skipped at first can be decoded later; decoded ones give the same candidates as a full scan.
 */
function createSelectiveScan(file, keyframes, { duration, fps, codec, pixFmt }, { candidateThreshold, signal }) {
  const parts = continuity.stretches(keyframes, duration);
  const decoded = new Set();
  const scores = new Map();
  // Many short single-threaded decodes use the processor better than a few heavily threaded ones.
  const workers = Math.min(8, os.availableParallelism());
  const threads = Math.ceil(os.availableParallelism() / workers);
  const hardware = hardwareDecoders({ codec, pixFmt });
  const failed = new AbortController();
  const options = { candidateThreshold, threads, signal: AbortSignal.any([signal, failed.signal].filter(Boolean)) };
  const add = ({ time, score }) => scores.set(time, Math.max(score, scores.get(time) ?? 0));

  async function scan(span, worker) {
    if (worker >= workers && hardware.count) {
      try {
        return await scanSpan(file, span, { ...options, threads: 1, hwaccel: hardware.hwaccel });
      } catch (e) {
        if (e.cancelled) throw e;
        console.warn(`Decoding without hardware from now on: ${e.message}`);
        hardware.count = 0;
      }
    }
    return scanSpan(file, span, options);
  }

  async function decode(list, onProgress = () => {}) {
    let seconds = 0;
    let total = 0;
    let progress = 0;
    for (let spans = continuity.joinStretches(list).map(({ start, end }) => ({ start, before: end + 0.5 / fps })); spans.length;) {
      total += spans.reduce((sum, span) => sum + span.before - span.start, 0);
      const unsure = [];
      await mapLimit(spans, workers + hardware.count, async (span, k, worker) => {
        const [first, second, ...rest] = await scan(span, worker).catch((e) => {
          failed.abort();
          throw e;
        });
        rest.forEach(add);
        if (second?.score > candidateThreshold) {
          // A score needs the two frames before it, so unless this is the start of the film, decode the
          // stretch leading up to it as well.
          if (span.start === 0) add(second);
          else if (first.time >= span.start - TIME_SLACK) unsure.push({ part: parts.find((p) => p.end === span.start), before: second.time + TIME_SLACK });
        }
        seconds += span.before - span.start;
        progress = Math.max(progress, seconds / total);
        onProgress(progress);
      });
      for (const { part } of unsure) decoded.add(part);
      spans = unsure.map(({ part, before }) => ({ start: part.start, before }));
    }
    for (const part of list) decoded.add(part);
  }

  return {
    decode,
    suspects: () => parts.filter((part) => part.suspect),
    skippedWithin: (clips) => parts.filter((part) => !decoded.has(part) && clips.some((clip) => part.start < clip.end && part.end > clip.start)),
    candidates: () => [...scores].map(([time, score]) => ({ time, score })).sort((a, b) => a.time - b.time),
  };
}

async function grabGray(file, t, { w = GRAB_W, h = GRAB_H, signal } = {}) {
  const args = ['-hide_banner', '-v', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-an', '-vf', `scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'];
  const { stdout } = await runFfmpeg(args, { binary: true, signal });
  if (stdout.length < w * h) throw new Error(`Frame grab at ${t}s returned ${stdout.length} bytes`);
  return stdout.subarray(0, w * h);
}

async function previewFrame(file, time) {
  if (typeof file !== 'string' || !Number.isFinite(time) || time < 0) throw new Error('Invalid preview timing or film.');
  const { stdout } = await run(ffmpegPath(), ['-hide_banner', '-v', 'error', '-ss', time.toFixed(6),
    '-i', file, '-frames:v', '1', '-an', '-vf', 'scale=480:-2', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'],
  { binary: true, signal: AbortSignal.timeout(15000) });
  if (!stdout.length) throw new Error('No preview frame at the trimmed start. Reduce the trim.');
  return `data:image/jpeg;base64,${stdout.toString('base64')}`;
}

/** Runs fn on up to `limit` items at once. A failure starts nothing new and is thrown once running items finish. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  const failures = [];
  let next = 0;
  async function worker(w) {
    while (next < items.length && !failures.length) {
      const k = next++;
      try {
        results[k] = await fn(items[k], k, w);
      } catch (e) {
        failures.push(e);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, (_, w) => worker(w)));
  if (failures.length) throw failures[0];
  return results;
}

function nearestKeyframe(keyframes, time, tolerance) {
  let best = null;
  for (const k of keyframes) if (Math.abs(k.time - time) <= (best ? Math.abs(best.time - time) : tolerance)) best = k;
  return best;
}

/**
 * Measures sideline vs end zone orientation for each clip from frames about 35% and 65% through it,
 * using already sampled keyframes that are close enough instead of decoding the exact frames.
 */
async function classifyClips(file, clips, { onProgress, signal, concurrency = 4, keyframes = [] } = {}) {
  let done = 0;
  await mapLimit(clips, concurrency, async (clip) => {
    if (clip.duration >= 1) {
      const orients = [];
      for (const f of [0.35, 0.65]) {
        const time = clip.start + clip.duration * f;
        const sampled = nearestKeyframe(keyframes, time, clip.duration * 0.15);
        if (sampled) {
          orients.push(sampled.orient);
          continue;
        }
        try {
          orients.push(orientation.features(await grabGray(file, time, { signal }), GRAB_W, GRAB_H).score);
        } catch (e) {
          if (e.cancelled) throw e;
        }
      }
      clip.orient = orients.length ? Math.round((orients.reduce((a, b) => a + b, 0) / orients.length) * 1000) / 1000 : null;
    } else {
      clip.orient = null;
    }
    done++;
    if (onProgress) onProgress(done / clips.length);
  });
  return clips;
}

function buildPairs(candidates, clipsWithOrient, duration, cutThreshold) {
  const cuts = scenes.cutsFromScores(candidates, { threshold: cutThreshold, minGap: 0.4 });
  const clips = clipsWithOrient || scenes.clipsFromCuts(cuts.map((c) => c.time), duration);
  return { cuts, clips, pairs: pairClips(clips) };
}

/**
 * Full analysis: probe, scene scan, per-clip orientation, pairing.
 * With filmWeights (one 0–1 weight per play expected on this film), the cut threshold is
 * chosen automatically by matching film pairs to the play-by-play.
 * Stretches whose keyframes rule out a camera cut are skipped, unless the clips around them do not pair up.
 * onProgress({phase, fraction, message})
 */
async function analyzeFilm(file, { onProgress = () => {}, signal, cutThreshold = 0.1, filmWeights = null } = {}) {
  const auto = detection.validWeights(filmWeights);
  const candidateThreshold = auto ? detection.MIN_CUT_THRESHOLD : Math.min(0.06, cutThreshold);
  const st = fs.statSync(file);
  onProgress({ phase: 'probe', fraction: 0, message: 'Reading film info' });
  const info = await probe(file);
  const onScan = (fraction) => onProgress({ phase: 'scan', fraction, message: 'Detecting camera cuts' });
  onScan(0);

  const measured = new Map();
  async function measure(clips, keyframes, onClassify) {
    const key = (clip) => `${clip.start}|${clip.end}`;
    const unmeasured = clips.filter((clip) => !measured.has(key(clip)));
    await classifyClips(file, unmeasured, { signal, keyframes, onProgress: onClassify });
    for (const clip of unmeasured) measured.set(key(clip), clip.orient);
    for (const clip of clips) clip.orient = measured.get(key(clip));
  }

  async function match(candidates, { keyframes, threshold = cutThreshold, onClassify }) {
    const clips = detection.clipsAtThreshold(candidates, info.duration, auto ? candidateThreshold : threshold);
    await measure(clips, keyframes, onClassify && ((fraction) => onClassify(fraction, clips.length)));
    if (!auto) return { candidates, clips, pairs: pairClips(clips), threshold };
    const chosen = detection.chooseCutThreshold({ candidates, fineClips: clips, duration: info.duration, filmWeights, minThreshold: candidateThreshold });
    await measure(chosen.clips.filter((c) => c.estimated), keyframes);
    const best = chosen.clips.map(({ estimated, ...clip }) => clip);
    return { candidates, clips: best, pairs: pairClips(best), threshold: chosen.threshold, tuning: chosen.tuning };
  }

  async function scanSuspects() {
    const keyframes = await sampleKeyframes(file, info, { signal, onProgress: (f) => onScan(f * 0.08) });
    if (!keyframes) return null;
    const scan = createSelectiveScan(file, keyframes, info, { candidateThreshold, signal });
    await scan.decode(scan.suspects(), (f) => onScan(0.08 + f * 0.92));
    for (let unchecked = 1; ; unchecked /= 2) {
      const result = await match(scan.candidates(), { keyframes });
      // A fixed threshold can hide cuts that were found, so look for missed ones at the most sensitive level.
      const finest = auto || cutThreshold === candidateThreshold ? result : await match(result.candidates, { keyframes, threshold: candidateThreshold });
      const doubtful = detection.doubtfulClips(finest.clips, finest.pairs);
      const skipped = scan.skippedWithin(doubtful);
      if (!skipped.length) return result;
      // Another round is rarely needed; each one fills half of the progress that is left.
      await scan.decode(skipped, (f) => onProgress({ phase: 'classify', fraction: 1 - unchecked * (1 - f / 2), message: `Double-checking ${doubtful.length} clips` }));
    }
  }

  async function scanEverything() {
    const candidates = await detectScenes(file, info.duration, { candidateThreshold, signal, onProgress: onScan });
    return match(candidates, {
      keyframes: [],
      onClassify: (fraction, count) => onProgress({ phase: 'classify', fraction, message: `Classifying ${count} clips` }),
    });
  }

  let found = null;
  try {
    found = await scanSuspects();
  } catch (e) {
    if (e.cancelled) throw e;
    console.warn(`Scanning the whole film because part of it could not be read separately: ${e.message}`);
  }
  const { candidates, clips, pairs, threshold, tuning } = found || await scanEverything();
  onProgress({ phase: 'done', fraction: 1, message: `Found ${pairs.length} plays` });
  return {
    version: ANALYSIS_VERSION,
    file,
    size: st.size,
    mtimeMs: st.mtimeMs,
    createdAt: new Date().toISOString(),
    cutMode: auto ? 'auto' : 'manual',
    cutThreshold: threshold,
    candidateThreshold,
    ...(tuning ? { tuning } : {}),
    info,
    candidates: candidates.map((c) => ({ time: Math.round(c.time * 1e5) / 1e5, score: Math.round(c.score * 1e4) / 1e4 })),
    clips,
    pairs,
  };
}

module.exports = { ANALYSIS_VERSION, run, probe, frameStart, previewFrame, detectScenes, sampleKeyframes, createSelectiveScan, grabGray, classifyClips, analyzeFilm, buildPairs, mapLimit };
