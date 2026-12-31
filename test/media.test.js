'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, probe, analyzeFilm, detectScenes, sampleKeyframes, scanSpan, scanGroup, createSelectiveScan, hardwarePlan } = require('../src/main/media');
const { ffmpegPath } = require('../src/main/ffpaths');
const scenes = require('../src/shared/scenes');
const continuity = require('../src/shared/continuity');

test('film analysis honors a cut threshold below the usual candidate floor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp22-weak-cuts-'));
  try {
    const file = path.join(dir, 'weak-cuts.mp4');
    await run(ffmpegPath(), [
      '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x202020:s=64x36:r=10:d=2',
      '-f', 'lavfi', '-i', 'color=c=0x252525:s=64x36:r=10:d=2',
      '-f', 'lavfi', '-i', 'color=c=0x202020:s=64x36:r=10:d=2',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0', '-c:v', 'libx264', '-crf', '0', file,
    ]);
    const sensitive = await analyzeFilm(file, { cutThreshold: 0.03 });
    assert.equal(sensitive.clips.length, 3);
    assert.equal(sensitive.candidates.length, 2);
    for (const [i, cut] of sensitive.candidates.entries()) {
      assert.ok(cut.score >= 0.03 && cut.score < 0.06);
      assert.ok(Math.abs(cut.time - (i + 1) * 2) < 0.15);
    }
    const normal = await analyzeFilm(file, { cutThreshold: 0.1 });
    assert.equal(normal.clips.length, 1);
    assert.equal(normal.candidates.length, 0);
    assert.equal(normal.cutMode, 'manual');

    const automatic = await analyzeFilm(file, { cutThreshold: 0.1, filmWeights: [1] });
    assert.equal(automatic.cutMode, 'auto');
    assert.equal(automatic.candidates.length, 2, 'automatic detection scans at the most sensitive level');
    assert.equal(automatic.tuning.levels.length, 9);
    assert.ok(automatic.clips.every((clip) => !('estimated' in clip) && clip.orient != null));

    const vf = "scale=64:36,select='gt(scene\\,0.03)',metadata=print:key=lavfi.scene_score";
    const { stderr } = await run(ffmpegPath(), [
      '-hide_banner', '-nostats', '-v', 'info', '-skip_frame', 'noref', '-i', file,
      '-an', '-sn', '-dn', '-vf', vf, '-f', 'null', '-',
    ]);
    assert.deepEqual(await detectScenes(file, 6, { candidateThreshold: 0.03 }), scenes.parseMetadataLog(stderr));

    const controller = new AbortController();
    controller.abort();
    await assert.rejects(detectScenes(file, 6, { signal: controller.signal }), { cancelled: true });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/** A film of plays shown from a panning sideline camera, then a tilting end zone camera. Returns the cut times. */
async function twoCameraFilm(file, lengths, encoding, rate = 30) {
  const camera = (turf, grid, scroll) => `color=c=${turf}:s=640x360:r=${rate},drawgrid=${grid}:t=4:c=white,scroll=${scroll}`;
  const parts = [];
  for (const length of lengths) {
    parts.push(`${camera('0x3f6233', 'w=80:h=2*ih', 'h=0.002')},trim=duration=${length}`);
    parts.push(`${camera('0x6f9a5c', 'w=2*iw:h=60', 'v=0.002')},trim=duration=${length}`);
  }
  await run(ffmpegPath(), ['-v', 'error', '-filter_complex',
    `${parts.map((part, i) => `${part},setpts=PTS-STARTPTS[p${i}]`).join(';')};${parts.map((_, i) => `[p${i}]`).join('')}concat=n=${parts.length}:v=1:a=0[film]`,
    '-map', '[film]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...encoding, file]);
  let end = 0;
  return lengths.flatMap((length) => [end += length, end += length]).slice(0, -1);
}

test('skipping stretches without a camera cut finds the same plays as scanning every frame', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp22-two-cameras-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'film.mp4');
  // B-frames store the film out of display order, and most are skipped, so a cut can be seen a few frames late.
  const near = (times, expected) => {
    assert.equal(times.length, expected.length, `${times} vs ${expected}`);
    times.forEach((time, i) => assert.ok(time > expected[i] - 0.01 && time < expected[i] + 0.11, `${time} vs ${expected[i]}`));
  };
  // With a keyframe every second, the cuts fall on keyframes, between them, and on the frame after one.
  const lengths = [6, 4.5, 7, 5 + 1 / 30];
  const cuts = await twoCameraFilm(file, lengths, ['-g', '30', '-keyint_min', '30', '-sc_threshold', '0', '-bf', '3', '-b-pyramid', 'normal']);
  const info = await probe(file);
  const everyFrame = await detectScenes(file, info.duration, { candidateThreshold: 0.03 });
  near(scenes.cutsFromScores(everyFrame).map((cut) => cut.time), cuts);

  const keyframes = await sampleKeyframes(file, info);
  assert.equal(keyframes.length, 46);
  assert.deepEqual(keyframes.map((k) => Math.round(k.time * 1e4) / 1e4), Array.from({ length: 46 }, (_, i) => i), 'exact times despite reordered frames');
  const scan = createSelectiveScan(file, keyframes, info, { candidateThreshold: 0.03 });
  const suspects = scan.suspects();
  assert.ok(suspects.length <= cuts.length + 1, `${suspects.length} of 46 stretches need decoding`);
  await scan.decode(suspects);
  const found = scan.candidates();
  const known = new Map(everyFrame.map(({ time, score }) => [time, score]));
  assert.ok(found.every(({ time, score }) => known.get(time) === score), 'every candidate has the time and score of a full scan');
  assert.deepEqual(everyFrame.filter(({ time }) => suspects.some((part) => time > part.start && time <= part.end))
    .filter(({ time }) => !found.some((candidate) => candidate.time === time)), [], 'decoded stretches miss nothing');

  const allPlays = (analysis) => near(analysis.pairs.flatMap(({ sideline, endzone }) => [sideline.start, sideline.end, endzone.start, endzone.end]),
    [[0, 6, 12], [12, 16.5, 21], [21, 28, 35], [35, 35 + lengths[3], info.duration]].flatMap(([start, cut, end]) => [start, cut, cut, end]));
  allPlays(await analyzeFilm(file, { filmWeights: [1, 1, 1, 1] }));
  allPlays(await analyzeFilm(file, { cutThreshold: 0.1 }));

  // Cutting without re-encoding hides the keyframe before the new start; the first cut is now 0.6 s in.
  const trimmed = path.join(dir, 'trimmed.mp4');
  await run(ffmpegPath(), ['-v', 'error', '-ss', '5.4', '-i', file, '-c', 'copy', trimmed]);
  const trimmedCuts = scenes.cutsFromScores(await detectScenes(trimmed, (await probe(trimmed)).duration)).map((cut) => cut.time);
  near(trimmedCuts, cuts.map((cut) => cut - 5.4));
  assert.deepEqual((await analyzeFilm(trimmed, { cutThreshold: 0.1 })).clips.slice(1).map((clip) => clip.start), trimmedCuts);

  const { viewChange } = continuity;
  try {
    continuity.viewChange = () => 0;
    const progress = [];
    // Clips that do not pair up are scanned in full even if no keyframe looked suspicious.
    allPlays(await analyzeFilm(file, { filmWeights: [1, 1, 1, 1], onProgress: (p) => progress.push(p) }));
    assert.ok(progress.some((p) => /Double-checking/.test(p.message)));
    for (const phase of ['scan', 'classify']) {
      const fractions = progress.filter((p) => p.phase === phase).map((p) => p.fraction);
      assert.deepEqual(fractions, [...fractions].sort((a, b) => a - b), `${phase} progress never moves backward`);
    }
  } finally { continuity.viewChange = viewChange; }

  const controller = new AbortController();
  await assert.rejects(analyzeFilm(file, {
    signal: controller.signal, onProgress: (p) => { if (p.phase === 'scan' && p.fraction > 0.08) controller.abort(); },
  }), { cancelled: true });
});

test('films whose keyframes cannot rule anything out are scanned in full', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp22-keyframes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, encoding] of [['every-frame', ['-g', '1']], ['single', ['-g', '9999', '-sc_threshold', '0']]]) {
    const file = path.join(dir, `${name}.mp4`);
    await twoCameraFilm(file, [6, 4.5], encoding);
    assert.equal(await sampleKeyframes(file, { duration: 21 }), null, name);
    assert.equal((await analyzeFilm(file, { cutThreshold: 0.1 })).pairs.length, 2, name);
  }
});

test('hardware is only planned for films that it decodes like the processor', () => {
  const plan = (film, chosen) => hardwarePlan({ codec: 'h264', pixFmt: 'yuv420p', bFrames: 0, ...film }, chosen);
  const quickSync = { decoder: 'qsv', count: 6 };
  const direct3d = { decoder: 'd3d11va', count: 3 };
  assert.deepEqual(plan({}, quickSync), { count: 6, grouped: true, decoder: ['-c:v', 'h264_qsv'] });
  assert.deepEqual(plan({ codec: 'hevc' }, { decoder: 'cuvid', count: 3 }).decoder, ['-c:v', 'hevc_cuvid']);
  assert.deepEqual(plan({}, direct3d), { count: 3, grouped: true, decoder: ['-hwaccel', 'd3d11va'] });
  assert.equal(plan({ bFrames: 2 }, quickSync), null, 'it would also score the B-frames that the processor skips');
  assert.equal(plan({ bFrames: 2 }, direct3d).grouped, false, 'stretches of films with B-frames are not joined');
  assert.deepEqual(plan({}, { decoder: 'videotoolbox', count: 12 }), { count: 12, grouped: true, decoder: ['-hwaccel', 'videotoolbox'] });
  assert.equal(plan({ pixFmt: 'yuv420p10le' }, quickSync), null);
  assert.equal(plan({ codec: 'av1' }, quickSync), null);
  assert.equal(plan({}, { decoder: null, count: 0 }), null, 'the processor alone was fastest');
});

test('decoders alongside the processor change nothing but the time, even if they fail', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amp22 coach's hardware "));
  const saved = process.env.A22_HW_DECODERS;
  const { warn } = console;
  const { availableParallelism } = os;
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    os.availableParallelism = availableParallelism;
    if (saved === undefined) delete process.env.A22_HW_DECODERS;
    else process.env.A22_HW_DECODERS = saved;
    console.warn = warn;
  });
  const warnings = [];
  console.warn = (message) => warnings.push(message);
  // At 16 frames per second, half of the frames after 100 s fall exactly between two of the times that FFmpeg can print.
  const plays = Array(13).fill(5.0625);
  const film = path.join(dir, 'film.mp4');
  const cuts = await twoCameraFilm(film, plays, ['-g', '32', '-keyint_min', '32', '-sc_threshold', '0', '-bf', '0'], 16);
  const shifted = path.join(dir, 'shifted.mp4');
  await run(ffmpegPath(), ['-v', 'error', '-i', film, '-c', 'copy', '-output_ts_offset', '7.3', '-video_track_timescale', '90000', shifted]);

  // The processor stands in for graphics hardware, which these tests cannot count on. With only two decoders of
  // its own, it cannot do most of the work itself.
  os.availableParallelism = () => 2;
  const same = ['-hwaccel', 'none'];
  const cases = [
    ['one process for each stretch', { grouped: false, decoder: same }],
    ['one process for many stretches', { grouped: true, decoder: same }],
    ['ends early', { grouped: true, decoder: ['-t', '5'] }, /ended after/],
    ['decodes differently', { grouped: true, decoder: ['-skip_frame', 'nokey'] }, /differently/],
    ['does not start', { grouped: false, decoder: ['-hwaccel', 'no_such_decoder'] }, /no_such_decoder/],
  ];
  for (const file of [film, shifted]) {
    const info = await probe(file);
    assert.equal(info.startTime, file === film ? 0 : 7.3);
    const keyframes = await sampleKeyframes(file, info);
    const candidates = async (hardware) => {
      const scan = createSelectiveScan(file, keyframes, info, { candidateThreshold: 0.03, hardware });
      await scan.decode(scan.suspects());
      return scan.candidates();
    };
    // Every frame of stretches that do not follow each other. One has a cut on its second frame, after a stretch
    // that ends on the other camera.
    assert.ok(cuts.includes(86 + 1 / 16));
    const spans = [104, 80, 106, 86, 126, 10, 116].map((start) => ({ start, before: start + 2.03 }));
    const joined = [];
    await scanGroup(file, spans, { ...info, candidateThreshold: -1, decoder: same, onScores: (span, scores) => joined.push({ span, scores }) });
    assert.deepEqual(joined.map(({ span }) => span), spans);
    for (const { span, scores } of joined) {
      const alone = await scanSpan(file, span, { candidateThreshold: -1, threads: 1 });
      assert.deepEqual(scores.map(({ time }) => time), alone.map(({ time }) => time));
      scores.forEach(({ time, score }, i) => assert.ok(Math.abs(score - alone[i].score) < 2e-5, `${score} vs ${alone[i].score} at ${time}`));
    }

    const processor = await candidates(null);
    assert.equal(processor.length, plays.length * 2 - 1);
    for (const [name, hardware, warning] of file === film ? cases : cases.slice(0, 2)) {
      warnings.length = 0;
      assert.deepEqual(await candidates({ count: 2, ...hardware }), processor, `${name}: ${path.basename(file)}`);
      if (warning) assert.match(warnings.join('\n'), warning, name);
      else assert.deepEqual(warnings, [], `${name} was not given up on`);
    }
  }

  const analyze = async (setting) => {
    process.env.A22_HW_DECODERS = setting;
    warnings.length = 0;
    const { candidates, clips, pairs } = await analyzeFilm(film, { filmWeights: plays.map(() => 1) });
    return { candidates, clips, pairs };
  };
  const processor = await analyze('0');
  assert.equal(processor.pairs.length, plays.length);
  assert.deepEqual(await analyze('4:no_such_decoder'), processor);
  assert.equal(warnings.length, 1, 'given up on once');
});
