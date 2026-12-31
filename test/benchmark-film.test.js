'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { options, compareAnalyses, killTimedTool } = require('../scripts/benchmark-film');

test('benchmark defaults do not request decoder or filter overrides', () => {
  const o = options(['game.mp4', '--out', 'new-results']);
  assert.equal(o.mode, 'full');
  assert.equal(o.threads, 'auto');
  assert.equal(o.filterThreads, 'auto');
  assert.equal(o.scanFilterThreads, undefined);
  assert.equal(o.hardware, 'none');
  assert.equal(o.batch, undefined);
});

test('scan filter experiment is independent of decoder and extraction options', () => {
  const o = options(['game.mp4', '--out', 'new-results', '--scan-filter-threads', '2']);
  assert.equal(o.scanFilterThreads, '2');
  assert.equal(o.threads, 'auto');
  assert.equal(o.filterThreads, 'auto');
});

test('benchmark parses staged scans and independent batch experiments', () => {
  assert.equal(options(['game.mp4', '--out', 'x', '--mode', 'scan', '--seconds', '180', '--start', '2400']).start, '2400');
  const o = options(['game.mp4', '--out', 'x', '--mode', 'classify', '--analysis', 'baseline.json', '--batch', '--samples', '40']);
  assert.equal(o.batch, true);
  assert.equal(o.samples, '40');
});

test('benchmark rejects invalid or misleading configurations', () => {
  for (const args of [
    [], ['game.mp4'], ['game.mp4', '--out'], ['game.mp4', '--out', 'x', '--wat', '2'],
    ['game.mp4', '--out', 'x', '--threads', '0'],
    ['game.mp4', '--out', 'x', '--threads', '-1'],
    ['game.mp4', '--out', 'x', '--scan-filter-threads', 'NaN'],
    ['game.mp4', '--out', 'x', '--samples', '2.5'],
    ['game.mp4', '--out', 'x', '--hardware', 'cuda'],
    ['game.mp4', '--out', 'x', '--mode', 'classify'],
    ['game.mp4', '--out', 'x', '--seconds', '180'],
    ['game.mp4', '--out', 'x', '--mode', 'scan', '--batch'],
    ['game.mp4', '--out', 'x', '--mode', 'scan', '--compare', 'before'],
    ['game.mp4', '--out', 'x', '--batch', '--play-weights', 'weights.json'],
  ]) assert.throws(() => options(args));
});

// The analysis stops hardware decoders whose work others have finished. One that kept running would slow down the
// rest, and the benchmark would take it for another program's.
test('stopping a tool that macOS runs under time stops the tool too', { skip: process.platform === 'win32' }, async () => {
  const child = spawn('/usr/bin/time', ['-p', process.execPath, '-e', "console.log('started'); setTimeout(() => console.log('kept running'), 5000)"]);
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  await once(child.stdout, 'data');
  killTimedTool(child, 'SIGKILL');
  await once(child, 'close');
  assert.equal(output.trim(), 'started');
});

test('comparison separates what users see from the measurements behind it', () => {
  const analysis = (cut, { orient = 0.4, candidates = [{ time: cut, score: 0.3 }] } = {}) => ({
    candidates,
    clips: [{ start: 0, end: cut, orient: -0.1 }, { start: cut, end: 24, orient }],
    pairs: [{ sideline: { start: 0, end: cut }, endzone: { start: cut, end: 24 } }],
    tuning: { linked: 1 },
  });
  const before = analysis(12, { candidates: [{ time: 5, score: 0.031 }, { time: 12, score: 0.3 }] });
  const same = compareAnalyses(before, analysis(12, { orient: 0.45 }));
  assert.ok(same.sameClips && same.samePairs && same.sameLinkedPlays);
  assert.deepEqual(same.candidates, { before: 2, after: 1, identical: 1 });
  assert.ok(Math.abs(same.largestAngleDifference - 0.05) < 1e-9);
  const moved = compareAnalyses(before, analysis(12.02));
  assert.equal(moved.sameClips || moved.samePairs, false);
});