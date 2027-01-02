'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../src/shared/settings');

const ev = (key, mods = {}) => Object.assign({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false }, mods);

test('snap learning settings round-trip independently of duration learning and sanitize stored examples', () => {
  const saved = s.mergeSettings({ snapLearning: false, snapSamples: [
    { id: 'one', offset: 3, leadIn: 1, type: 'pass' }, { id: 'bad', offset: -1, leadIn: null },
  ] });
  const restored = s.mergeSettings(JSON.parse(JSON.stringify(saved)));
  assert.equal(restored.snapLearning, false);
  assert.equal(restored.exportLearnDuration, true);
  assert.deepEqual(restored.snapSamples, [{ id: 'one', offset: 3, leadIn: 1, type: 'pass' }]);
  assert.equal(s.mergeSettings({ snapLearning: 'false' }).snapLearning, true);
  assert.deepEqual(s.mergeSettings({ snapSamples: null }).snapSamples, []);
});

test('local duration learning persists its opt-out and bounded valid history', () => {
  const saved = s.mergeSettings({ exportLearnDuration: false, exportDurations: [7, null, -1, '8', NaN, Infinity, 0, 8, 7.5] });
  assert.deepEqual(saved.exportDurations, [7, 8, 7.5]);
  const restored = s.mergeSettings(JSON.parse(JSON.stringify(saved)));
  assert.equal(restored.exportLearnDuration, false);
  assert.deepEqual(restored.exportDurations, [7, 8, 7.5]);
  assert.deepEqual(s.mergeSettings({ exportDurations: {} }).exportDurations, []);
  assert.equal(s.mergeSettings({ exportLearnDuration: 'false' }).exportLearnDuration, true);
  assert.deepEqual(s.mergeSettings({ exportDurations: Array.from({ length: 40 }, (_, i) => i + 1) }).exportDurations,
    Array.from({ length: 30 }, (_, i) => i + 11));
});

test('player dropdown ordering defaults to alphabetical and persists only supported preferences', () => {
  assert.equal(s.mergeSettings({}).playerFilterSort, 'name');
  for (const playerFilterSort of ['name', 'plays', 'position']) {
    const settings = s.mergeSettings({ playerFilterSort, defaultTeam: 'JAX' });
    assert.equal(s.mergeSettings(JSON.parse(JSON.stringify(settings))).playerFilterSort, playerFilterSort);
    assert.equal(settings.defaultTeam, 'JAX');
  }
  for (const playerFilterSort of [null, '', 'invalid', 2, {}, ['plays']]) {
    assert.equal(s.mergeSettings({ playerFilterSort }).playerFilterSort, 'name');
  }
});

test('cut detection defaults to automatic and keeps a valid manual threshold', () => {
  assert.equal(s.mergeSettings({}).cutMode, 'auto');
  assert.equal(s.mergeSettings({ cutThreshold: 0.03 }).cutMode, 'auto', 'older manual workarounds upgrade to automatic');
  const manual = s.mergeSettings({ cutMode: 'manual', cutThreshold: 0.06 });
  assert.deepEqual([manual.cutMode, manual.cutThreshold], ['manual', 0.06]);
  assert.equal(s.mergeSettings({ cutMode: 'other' }).cutMode, 'auto');
  assert.equal(s.mergeSettings({ cutThreshold: 0.01 }).cutThreshold, 0.1);
});

test('film decoding follows the hardware test unless graphics hardware is turned off', () => {
  assert.equal(s.mergeSettings({}).filmDecoding, 'auto');
  assert.equal(s.mergeSettings({ filmDecoding: 'processor' }).filmDecoding, 'processor');
  assert.equal(s.mergeSettings({ filmDecoding: 'qsv' }).filmDecoding, 'auto');
});

test('appearance, text size, and sidebar width validate and round-trip', () => {
  const saved = s.mergeSettings({ uiTheme: 'light', textScale: 1.1, sidebarWidth: 480 });
  assert.deepEqual(
    (({ uiTheme, textScale, sidebarWidth }) => ({ uiTheme, textScale, sidebarWidth }))(s.mergeSettings(JSON.parse(JSON.stringify(saved)))),
    { uiTheme: 'light', textScale: 1.1, sidebarWidth: 480 },
  );
  assert.equal(s.mergeSettings({ uiTheme: 'invalid' }).uiTheme, 'dark');
  assert.equal(s.mergeSettings({ textScale: 2 }).textScale, 1);
  assert.equal(s.mergeSettings({ sidebarWidth: 200 }).sidebarWidth, 380);
});
test('overlay defaults and named locations round-trip without accepting malformed positions', () => {
  const position = { preset: 'custom', x: 0.125, y: 0.75 };
  const saved = s.mergeSettings({
    overlayPosition: position,
    overlayLocations: [{ name: ' My spot ', position }, { name: 'Top', position: { preset: 'top-right' } }],
  });
  assert.deepEqual(s.mergeSettings(JSON.parse(JSON.stringify(saved))).overlayPosition, position);
  assert.equal(saved.overlayLocations[0].name, 'My spot');
  saved.overlayLocations[0].position.x = 1;
  assert.equal(position.x, 0.125);
  for (const invalid of [null, {}, { preset: 'bad' }, { preset: 'custom', x: -0.1, y: 0 }, { preset: 'custom', x: 0, y: '0' }]) {
    const merged = s.mergeSettings({ overlayPosition: invalid, overlayLocations: [{ name: 'Bad', position: invalid }] });
    assert.deepEqual(merged.overlayPosition, { preset: 'original' });
    assert.deepEqual(merged.overlayLocations, []);
  }
  assert.deepEqual(s.mergeSettings({ overlayLocations: [
    { name: '', position }, { name: 'a'.repeat(61), position }, { name: 'Spot', position }, { name: 'Spot', position },
  ] }).overlayLocations, [{ name: 'Spot', position }]);
});

test('export defaults retain decimal seconds, preserve zero, and reject invalid saved values', () => {
  assert.equal(s.mergeSettings({}).exportTrim, 0);
  assert.equal(s.mergeSettings({}).overlaySeconds, 3);
  const saved = s.mergeSettings({ exportTrim: 1.25, overlaySeconds: 4.75 });
  assert.equal(s.mergeSettings(JSON.parse(JSON.stringify(saved))).exportTrim, 1.25);
  assert.equal(saved.overlaySeconds, 4.75);
  assert.equal(s.mergeSettings({ overlaySeconds: 0 }).overlaySeconds, 0);
  for (const value of [-1, NaN, Infinity, null, '', '2']) {
    assert.equal(s.mergeSettings({ exportTrim: value }).exportTrim, 0);
    assert.equal(s.mergeSettings({ overlaySeconds: value }).overlaySeconds, 3);
  }
});

test('comboFromEvent normalizes keys', () => {
  assert.equal(s.comboFromEvent(ev(' ')), 'Space');
  assert.equal(s.comboFromEvent(ev('k')), 'K');
  assert.equal(s.comboFromEvent(ev('L', { shiftKey: true })), 'Shift+L');
  assert.equal(s.comboFromEvent(ev('ArrowRight', { shiftKey: true })), 'Shift+ArrowRight');
  assert.equal(s.comboFromEvent(ev('?', { shiftKey: true })), '?');
  assert.equal(s.comboFromEvent(ev('Shift', { shiftKey: true })), null);
});

test('default keymap covers the required actions', () => {
  const km = s.buildKeymap(s.DEFAULT_SETTINGS.shortcuts);
  assert.equal(km.get('ArrowRight'), 'frameForward');
  assert.equal(km.get('ArrowLeft'), 'frameBack');
  assert.equal(km.get('Shift+ArrowRight'), 'jumpForward');
  assert.equal(km.get('Shift+ArrowLeft'), 'jumpBack');
  assert.equal(km.get('ArrowDown'), 'nextPlay');
  assert.equal(km.get('ArrowUp'), 'prevPlay');
  assert.equal(km.get('Space'), 'playPause');
  assert.equal(s.DEFAULT_SETTINGS.jumpFrames, 10);
});

test('shortcuts added in an update never take a key that is already in use', () => {
  const saved = { playPause: ['Space', 'T'], search: ['/'], cutCheck: [] };
  const { shortcuts } = s.mergeSettings({ shortcuts: saved });
  assert.deepEqual(shortcuts.playPause, ['Space', 'T']);
  assert.deepEqual(shortcuts.cutPick, [], 'T already plays and pauses');
  assert.deepEqual(shortcuts.cutStart, ['I'], 'free keys are given out');
  assert.deepEqual(shortcuts.cutCheck, [], 'a shortcut that was removed stays removed');
  assert.equal(s.buildKeymap(shortcuts).get('T'), 'playPause');
  const all = s.ACTIONS.flatMap(action => action.keys);
  assert.equal(new Set(all).size, all.length, 'no two actions share a default key');
});

test('mergeSettings validates and fills defaults', () => {
  const m = s.mergeSettings({ jumpFrames: '5', endOfPlay: 'bogus', speeds: [], keyPlays: { runYards: 15 }, shortcuts: { nextPlay: ['J'] } });
  assert.equal(m.jumpFrames, 5);
  assert.equal(m.endOfPlay, 'stop');
  assert.deepEqual(m.speeds, [1, 0.5, 0.25]);
  assert.equal(m.keyPlays.runYards, 15);
  assert.equal(m.keyPlays.passYards, 20);
  assert.deepEqual(m.shortcuts.nextPlay, ['J']);
  assert.deepEqual(m.shortcuts.prevPlay, ['ArrowUp', 'P']);
  assert.equal(s.mergeSettings({ jumpFrames: 0 }).jumpFrames, 10);
});

test('play breakdown defaults are CSV without advanced statistics and preserve chosen fields', () => {
  const defaults = s.mergeSettings({});
  assert.equal(defaults.playReport.format, 'csv');
  assert.equal(defaults.playReport.includeAdvanced, false);
  assert.ok(defaults.playReport.fields.includes('coverage'));
  const custom = s.mergeSettings({ playReport: { format: 'pdf', includeAdvanced: true, fields: ['coverage', 'motion', 'motion', 'unknown'] } });
  assert.equal(custom.playReport.format, 'pdf');
  assert.equal(custom.playReport.includeAdvanced, true);
  assert.deepEqual(custom.playReport.fields, ['motion', 'coverage']);
  custom.playReport.fields.push('rpo');
  assert.ok(!s.mergeSettings({}).playReport.fields.includes('unknown'));
  assert.deepEqual(s.mergeSettings({ playReport: { fields: [] } }).playReport.fields, []);
  assert.equal(s.mergeSettings({ playReport: { format: 'invalid' } }).playReport.format, 'csv');
});
