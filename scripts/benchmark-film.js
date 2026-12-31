#!/usr/bin/env node
'use strict';

// Benchmark-only instrumentation: production media commands remain unchanged. Runs on macOS and Windows.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { isDeepStrictEqual } = require('node:util');

const windows = process.platform === 'win32';

function options(argv) {
  const [file, ...rest] = argv;
  const o = { file, mode: 'full', threads: 'auto', filterThreads: 'auto', hardware: 'none', samples: 40 };
  const names = new Map([
    ['--out', 'out'], ['--mode', 'mode'], ['--threads', 'threads'],
    ['--filter-threads', 'filterThreads'], ['--hardware', 'hardware'],
    ['--scan-filter-threads', 'scanFilterThreads'],
    ['--seconds', 'seconds'], ['--start', 'start'], ['--analysis', 'analysis'], ['--samples', 'samples'],
    ['--source', 'source'], ['--play-weights', 'playWeights'], ['--compare', 'compare'],
  ]);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--batch') o.batch = true;
    else {
      const key = names.get(rest[i]);
      if (!key || !rest[i + 1] || rest[i + 1].startsWith('--')) throw new Error(`Invalid option: ${rest[i]}`);
      o[key] = rest[++i];
    }
  }
  if (!file || file.startsWith('--') || !o.out) throw new Error('Film and --out (new directory) are required.');
  if (!['full', 'scan', 'classify'].includes(o.mode)) throw new Error('Invalid mode');
  if (!['none', 'videotoolbox', 'download'].includes(o.hardware)) throw new Error('Invalid hardware mode');
  for (const key of ['threads', 'filterThreads', 'scanFilterThreads']) {
    if (o[key] === undefined) continue;
    if (o[key] !== 'auto' && !/^[1-9]\d*$/.test(o[key])) throw new Error(`Invalid ${key}`);
  }
  for (const key of ['seconds', 'start', 'samples']) {
    if (o[key] !== undefined && (!Number.isFinite(Number(o[key])) || Number(o[key]) < (key === 'start' ? 0 : 1))) {
      throw new Error(`Invalid ${key}`);
    }
  }
  if (!Number.isInteger(Number(o.samples))) throw new Error('Sample count must be an integer');
  if (o.mode === 'classify' && !o.analysis) throw new Error('--analysis is required for classification.');
  if (o.mode !== 'scan' && (o.seconds || o.start)) throw new Error('Window options require --mode scan.');
  if (o.mode === 'scan' && o.batch) throw new Error('Batch sampling requires classification.');
  if ((o.playWeights || o.compare) && (o.mode !== 'full' || o.batch)) throw new Error('Play weights and comparison require a full run.');
  return o;
}

/** What two analyses of one film disagree on. Users see clips and pairs; candidates and angles only feed them. */
function compareAnalyses(before, after) {
  const span = ({ start, end }) => [start, end];
  const clips = (a) => a.clips.map(span);
  const pairs = (a) => a.pairs.map((p) => [span(p.sideline), span(p.endzone)]);
  const known = new Map(before.candidates.map((c) => [c.time, c.score]));
  const sameClips = isDeepStrictEqual(clips(before), clips(after));
  return {
    sameClips,
    samePairs: isDeepStrictEqual(pairs(before), pairs(after)),
    sameLinkedPlays: isDeepStrictEqual(before.tuning?.linked, after.tuning?.linked),
    candidates: {
      before: before.candidates.length,
      after: after.candidates.length,
      identical: after.candidates.filter((c) => known.get(c.time) === c.score).length,
    },
    largestAngleDifference: sameClips
      ? Math.max(0, ...before.clips.map((c, i) => Math.abs((c.orient ?? 0) - (after.clips[i].orient ?? 0)))) : null,
  };
}

/** Everything that is running. Windows does not list a process's parent here. */
function processes() {
  const result = windows
    ? cp.spawnSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
    : cp.spawnSync('/bin/ps', ['-axo', 'pid,ppid,comm'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Could not check for competing jobs');
  return result.stdout.split('\n').flatMap((line) => {
    const m = windows ? /^"([^"]+)","(\d+)"/.exec(line) : /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!m) return [];
    return [windows ? { name: m[1], pid: Number(m[2]) } : { name: path.basename(m[3].trim()), pid: Number(m[1]), parent: Number(m[2]) }];
  });
}

/** Running media tools and AMP22 apps. */
function mediaJobs() {
  return processes().filter(({ name }) => /^(?:ffmpeg|ffprobe|AMP22|Electron)(?:\.exe)?$/i.test(name));
}

/** Kills the tool that /usr/bin/time is running. Killing time alone would leave the tool decoding. */
function killTimedTool(time, signal) {
  if (time.exitCode !== null || time.signalCode !== null) return;
  for (const { pid } of processes().filter(({ parent }) => parent === time.pid)) {
    try { process.kill(pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; }
  }
}

function processorTimes() {
  const times = os.cpus().map((c) => c.times);
  const total = times.reduce((sum, c) => sum + Object.values(c).reduce((a, b) => a + b, 0), 0);
  return { total, busy: total - times.reduce((sum, c) => sum + c.idle, 0) };
}

async function main() {
  const o = options(process.argv.slice(2));
  const source = path.resolve(o.source || path.join(__dirname, '../src'));
  const playWeights = o.playWeights ? JSON.parse(fs.readFileSync(o.playWeights, 'utf8')) : null;
  const reference = o.compare ? JSON.parse(fs.readFileSync(path.join(o.compare, 'analysis.json'), 'utf8')) : null;
  const { ffmpegPath, ffprobePath } = require('../src/main/ffpaths');
  // Another checkout may not have its dependencies installed, and both must use the same media tools.
  process.env.A22_FFMPEG = ffmpegPath();
  process.env.A22_FFPROBE = ffprobePath();
  const ffmpeg = ffmpegPath();
  const originalSpawn = cp.spawn;
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  if (mediaJobs().length) throw new Error('Another media/app job is running. Stop it before benchmarking.');
  const statBefore = fs.statSync(o.file);
  if (!statBefore.isFile()) throw new Error('Film must be a regular file');
  fs.mkdirSync(o.out, { recursive: false });
  const report = {
    options: Object.fromEntries(Object.entries({ ...o, out: undefined })
      .map(([key, value]) => [key, ['file', 'analysis', 'playWeights', 'compare'].includes(key) && value ? path.basename(value) : value])),
    startedAt: new Date().toISOString(),
    revision: cp.spawnSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8' }).stdout.trim(),
    mediaHash: crypto.createHash('sha256').update(fs.readFileSync(path.join(source, 'main/media.js'))).digest('hex'),
    host: { model: os.cpus()[0].model, cpus: os.cpus().length, memory: os.totalmem(), platform: os.release(), node: process.version },
    hardwareDecoders: process.env.A22_HW_DECODERS ?? 'default',
    ffmpeg: cp.execFileSync(ffmpeg, ['-version'], { encoding: 'utf8' }).split('\n').slice(0, 3),
    film: { bytes: statBefore.size, mtimeMs: statBefore.mtimeMs },
    cache: 'Fresh Node process and uncached analysis; OS page cache not purged or controlled. No pre-read of film.',
    phases: [], commands: [], samples: [], interference: [],
  };
  let phase;
  let phaseStart;
  let phaseTimes;
  function transition(name) {
    const times = processorTimes();
    if (phase) {
      const systemCpuPercent = 100 * (times.busy - phaseTimes.busy) / Math.max(1, times.total - phaseTimes.total);
      report.phases.push({ phase, seconds: (performance.now() - phaseStart) / 1000, systemCpuPercent });
    }
    phase = name;
    phaseStart = performance.now();
    phaseTimes = times;
    console.log(`${new Date().toISOString()} ${name}`);
  }
  const active = new Set();
  const timer = setInterval(() => {
    report.samples.push({ phase, seconds: (performance.now() - started) / 1000, load: os.loadavg(), freeMemory: os.freemem() });
    let jobs;
    try { jobs = mediaJobs(); } catch (e) {
      report.interference.push({ phase, error: e.message });
      controller.abort();
      return;
    }
    // On macOS each tool runs under /usr/bin/time, so the child this script started is its parent.
    for (const job of jobs.filter(({ pid, parent }) => !active.has(windows ? pid : parent))) {
      report.interference.push({ phase, seconds: (performance.now() - started) / 1000, pid: job.pid, command: job.name });
      controller.abort();
    }
  }, windows ? 15000 : 2000); // Listing processes takes longer on Windows.
  const started = performance.now();
  cp.spawn = (cmd, inputArgs, spawnOptions) => {
    const args = [...inputArgs];
    const isScan = cmd === ffmpeg && args.includes('-skip_frame');
    const isGrab = cmd === ffmpeg && args.includes('rawvideo') && args.includes('-frames:v');
    if (isScan || isGrab) {
      for (let i = args.length - 1; i >= 0; i--) {
        if (args[i] !== '-i') continue;
        const extra = [];
        if (o.threads !== 'auto') extra.push('-threads', o.threads);
        if (o.hardware !== 'none') extra.push('-hwaccel', 'videotoolbox');
        if (o.hardware === 'download') extra.push('-hwaccel_output_format', 'videotoolbox_vld');
        if (isScan && o.start) extra.push('-ss', o.start);
        args.splice(i, 0, ...extra);
      }
      if (isScan && o.seconds) args.splice(args.indexOf('-an'), 0, '-t', o.seconds);
      const filterThreads = isScan && o.scanFilterThreads !== undefined ? o.scanFilterThreads : o.filterThreads;
      if (isScan && (o.scanFilterThreads !== undefined || o.filterThreads !== 'auto')) {
        const index = args.indexOf('-filter_threads');
        if (index >= 0) args.splice(index, 2);
      }
      if (filterThreads !== 'auto') args.unshift('-filter_threads', filterThreads, '-filter_complex_threads', filterThreads);
      if (o.hardware === 'download') {
        const i = args.indexOf('-vf');
        if (i >= 0) args[i + 1] = `hwdownload,format=nv12,${args[i + 1]}`;
        const j = args.indexOf('-filter_complex');
        if (j >= 0) args[j + 1] = args[j + 1].replace(/(\[\d+:v:0\])/g, '$1hwdownload,format=nv12,');
      }
    }
    const record = {
      phase, command: cmd === ffmpeg ? 'ffmpeg' : cmd === ffprobePath() ? 'ffprobe' : cmd,
      args: args.map((s) => s === o.file ? '<film>' : s), frames: [],
    };
    report.commands.push(record);
    if (windows && cmd === ffmpeg) {
      // Windows has no `time`; FFmpeg reports its own processor time, but only at the info log level.
      args.unshift('-benchmark');
      const level = args.indexOf('-v') + 1;
      if (level && args[level] === 'error') args[level] = 'info';
    }
    const t = performance.now();
    const child = windows ? originalSpawn(cmd, args, spawnOptions) : originalSpawn('/usr/bin/time', ['-p', cmd, ...args], spawnOptions);
    active.add(child.pid);
    const kill = child.kill.bind(child);
    if (!windows) child.kill = (signal) => {
      killTimedTool(child, signal);
      return kill(signal);
    };
    let stderr = '';
    const buffers = [];
    child.stderr.on('data', (b) => { stderr = (stderr + b).slice(-16000); });
    if (isGrab) child.stdout.on('data', (b) => buffers.push(b));
    child.on('close', (code) => {
      active.delete(child.pid);
      record.seconds = (performance.now() - t) / 1000;
      record.code = code;
      // AMP22 stops FFmpeg itself when a film turns out to suit a full scan better.
      record.stopped = child.killed && !controller.signal.aborted;
      const m = windows ? /bench: utime=([\d.]+)s stime=([\d.]+)s/.exec(stderr) : /real\s+[\d.]+\s+user\s+([\d.]+)\s+sys\s+([\d.]+)/.exec(stderr);
      if (m) {
        record.userSeconds = Number(m[1]);
        record.systemSeconds = Number(m[2]);
      }
      if (isGrab) {
        const bytes = Buffer.concat(buffers);
        record.bytes = bytes.length;
        for (let i = 0; i < bytes.length; i += 320 * 180) {
          record.frames.push(crypto.createHash('sha256').update(bytes.subarray(i, i + 320 * 180)).digest('hex'));
        }
      }
      if (code !== 0) record.error = stderr;
    });
    return child;
  };
  // media captures spawn at load time; patching is confined to this CLI process.
  const media = require(path.join(source, 'main/media'));
  const scenes = require(path.join(source, 'shared/scenes'));
  const orientation = require(path.join(source, 'shared/orientation'));
  const { pairClips } = require(path.join(source, 'shared/pairing'));
  const signal = controller.signal;
  let analysis;
  try {
    if (o.mode === 'full' && !o.batch) {
      analysis = await media.analyzeFilm(o.file, {
        signal, cutThreshold: 0.1, filmWeights: playWeights,
        onProgress: (p) => { if (p.phase !== phase) transition(p.phase); },
      });
    } else if (o.mode === 'scan') {
      transition('probe');
      const info = await media.probe(o.file);
      transition('scan');
      const candidates = await media.detectScenes(o.file, Number(o.seconds) || info.duration, { signal });
      analysis = { info, candidates, cuts: scenes.cutsFromScores(candidates, { threshold: 0.1, minGap: 0.4 }) };
    } else {
      if (o.mode === 'full') {
        transition('probe');
        const info = await media.probe(o.file);
        transition('scan');
        const candidates = await media.detectScenes(o.file, info.duration, { signal });
        const cuts = scenes.cutsFromScores(candidates, { threshold: 0.1, minGap: 0.4 });
        analysis = { info, candidates, clips: scenes.clipsFromCuts(cuts.map((c) => c.time), info.duration) };
      } else {
        analysis = JSON.parse(fs.readFileSync(o.analysis, 'utf8'));
        if (Number(o.samples) < analysis.clips.length) {
          const clips = analysis.clips;
          analysis.clips = Array.from({ length: Number(o.samples) }, (_, i) =>
            clips[Math.floor(i * clips.length / Number(o.samples))]);
        }
      }
      transition('classify');
      if (!o.batch) await media.classifyClips(o.file, analysis.clips, { signal });
      else {
        await media.mapLimit(analysis.clips, 4, async (clip) => {
          if (clip.duration < 1) { clip.orient = null; return; }
          const times = [0.35, 0.65].map((f) => clip.start + clip.duration * f);
          const args = ['-hide_banner', '-v', 'error'];
          for (const t of times) args.push('-ss', t.toFixed(3), '-i', o.file);
          const filters = times.map((_, i) =>
            `[${i}:v:0]trim=end_frame=1,scale=320:180,format=gray,setpts=PTS-STARTPTS[s${i}]`);
          filters.push('[s0][s1]concat=n=2:v=1:a=0[out]');
          args.push('-filter_complex', filters.join(';'), '-map', '[out]', '-frames:v', '2',
            '-fps_mode', 'passthrough', '-an', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1');
          const { stdout } = await media.run(ffmpeg, args, { binary: true, signal });
          if (stdout.length !== 2 * 320 * 180) throw new Error(`Expected two complete frames, received ${stdout.length} bytes`);
          const scores = [0, 1].map((i) => orientation.features(stdout.subarray(i * 320 * 180, (i + 1) * 320 * 180), 320, 180).score);
          clip.orient = Math.round((scores[0] + scores[1]) / 2 * 1000) / 1000;
        });
      }
      analysis.pairs = pairClips(analysis.clips);
    }
    if (phase !== 'done') transition('done');
    if (report.commands.some((c) => c.code !== 0 && !c.stopped && !c.args.includes('-version'))) throw new Error('A media subprocess failed; see metrics.json');
    if (report.commands.some((c) => c.bytes !== undefined && c.bytes !== Number(c.args[c.args.indexOf('-frames:v') + 1]) * 320 * 180)) {
      throw new Error('Incomplete orientation frame output; see metrics.json');
    }
    report.result = { candidates: analysis.candidates.length, clips: analysis.clips?.length, pairs: analysis.pairs?.length, linkedPlays: analysis.tuning?.linked };
    if (reference) report.comparison = compareAnalyses(reference, analysis);
    const after = fs.statSync(o.file);
    if (after.size !== statBefore.size || after.mtimeMs !== statBefore.mtimeMs) throw new Error('Source film changed during benchmark');
    fs.writeFileSync(path.join(o.out, 'analysis.json'), JSON.stringify(analysis));
  } catch (error) {
    controller.abort();
    report.error = error.stack;
    throw error;
  } finally {
    clearInterval(timer);
    cp.spawn = originalSpawn;
    report.seconds = (performance.now() - started) / 1000;
    for (const p of report.phases) {
      const commands = report.commands.filter((c) => c.phase === p.phase);
      p.cpuSeconds = commands.reduce((sum, c) => sum + (c.userSeconds || 0) + (c.systemSeconds || 0), 0);
      p.cpuPercent = p.cpuSeconds / p.seconds * 100;
    }
    fs.writeFileSync(path.join(o.out, 'metrics.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ seconds: report.seconds, phases: report.phases, result: report.result, comparison: report.comparison, error: report.error }, null, 2));
  }
  if (report.comparison && !(report.comparison.sameClips && report.comparison.samePairs && report.comparison.sameLinkedPlays)) {
    throw new Error('This run found different clips or pairs than the one it was compared with.');
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { options, compareAnalyses, killTimedTool };
