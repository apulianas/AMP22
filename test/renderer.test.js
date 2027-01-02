'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const plays = require('../src/shared/plays');
const settings = require('../src/shared/settings');
const clipExport = require('../src/shared/export');
const advanced = require('../src/shared/advanced');
const reports = require('../src/shared/reports');
const filterPresets = require('../src/shared/filter-presets');

function renderer() {
  const elements = new Map();
  const context = vm.createContext({
    structuredClone,
    setTimeout: () => 1,
    clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    A22: { plays, settings, clipExport, advanced, reports, filterPresets, tracking: require('../src/shared/tracking'), analysis: require('../src/shared/analysis'), teams: require('../src/shared/teams'), align: require('../src/shared/align'), overlay: require('../src/shared/overlay'), rewind: require('../src/shared/rewind') },
    window: { addEventListener() {}, open: () => null },
    document: {
      querySelectorAll: () => [],
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          innerHTML: '', textContent: '', querySelector: () => null,
          style: { setProperty(name, value) { this[name] = value; } },
          setAttribute(name, value) { this[name] = value; },
          focus() {},
          classList: { toggle() {}, add() {}, remove() {} },
        });
        return elements.get(id);
      },
    },
  });
  const source = fs.readFileSync(path.join(__dirname, '../src/renderer/renderer.js'), 'utf8');
  // Exercise renderer functions without starting Electron or the asynchronous app boot.
  vm.runInContext(source.slice(0, source.indexOf('/* ---------------- boot')), context);
  vm.runInContext(`
    updateSelection = () => {};
    selectPlay = (i) => { S.curPlay = i; };
    globalThis.renderer = { S, teamsList, derivePlays, renderList, navPlay, renderAdvancedFilters, setAdvancedChoice, removePlayerFilter, renderInfo, popAngle, updateAngleButtons, renderUpdate, checkUpdates, closeUpdate, handleKeydown, renderFilmSetup, refreshParticipation, chooseFilterPreset, saveFilterPreset, filterChoiceCount, renderFilterCounts, clearAllFilters, renderOffenseOptions, selectFirstLinked, filmWeightsFor, filmCoverage, checkFilmCoverage, syncFilterControls, setResultFilter, prepareAnalysisEntry, renderDurationSuggestion, applyDurationSuggestion, saveDurationPreference, exportSelection, trimmedExportClips, currentSnapClip, clipSnap, saveClipSnap, renderFilmSnap, learnExportPreferences, describeHardwareTest, renderHardwareTest, ADV_CHOICES, choiceOptions };
  `, context);
  const api = context.renderer;
  api.S.settings = { keyPlays: {}, skipNoFilm: false };
  api.S.plays = [
    { air_yards: '5', play_type: 'pass', posteam: 'BAL', fixed_drive: '1' },
    { air_yards: '', play_type: 'run', posteam: 'BAL', fixed_drive: '1' },
    { air_yards: '39', play_type: 'pass', posteam: 'BUF', fixed_drive: '2' },
    { air_yards: '-3', play_type: 'pass', posteam: 'BAL', fixed_drive: '3' },
    { air_yards: '0', play_type: 'pass', posteam: 'BAL', fixed_drive: '3' },
  ].map((row, i) => plays.normalizePlay({ play_id: String(i + 1), desc: 'A pass or run', yrdln: 'BAL 25', ...row }));
  api.S.mapping = [4, 3, 2, 1, 0];
  api.derivePlays();
  return { ...api, elements, context, visible: () => Array.from(api.S.visible) };
}

test('college picker includes FBS and FCS schools without exposing lower-division opponents as fully covered teams', () => {
  const r = renderer();
  r.S.league = 'college';
  r.S.collegeTeams = [
    { id: 'cfb-333', division: 'fbs' }, { id: 'cfb-2449', division: 'fcs' }, { id: 'cfb-999', division: 'd2' },
  ];
  assert.deepEqual(Array.from(r.teamsList(2026)), ['cfb-333', 'cfb-2449']);
});

test('confirmed snaps persist per film/play, replace training examples, survive opt-out, and clear cleanly', async () => {
  const r = renderer();
  const el = id => r.context.document.getElementById(id);
  r.S.settings = settings.mergeSettings({});
  r.S.sel = { gameId: 'game', team: 'BAL' };
  r.S.curPlay = r.S.curPair = 0;
  r.S.mapping[0] = 0;
  const film = { path: '/split-offense.mp4', size: 100, mtimeMs: 200 };
  r.S.pairs = [{ film, sideline: { start: 10, end: 22 }, endzone: { start: 40, end: 52 } }];
  r.S.range = { aStart: 10.008, bStart: 40.108, len: 11 };
  let stored = {};
  r.context.window.api = {
    getGame: async () => structuredClone(stored),
    saveGame: async (id, patch) => { assert.equal(id, 'game'); stored = { ...stored, ...patch }; return structuredClone(stored); },
    saveSettings: async value => value,
  };
  const clip = r.currentSnapClip();
  assert.ok(clip.highlightKey.includes('/split-offense.mp4'));
  stored.playerHighlights = { [clip.highlightKey]: {
    sideline: { snap: null }, endzone: { snap: null },
  } };
  await r.saveClipSnap(clip, 3.2);
  assert.equal(stored.snapMarks[clip.highlightKey].time, 3.2);
  assert.equal(stored.playerHighlights[clip.highlightKey].sideline.snap, null,
    'saving a Film Room marker cannot overwrite unrelated or background tracking data');
  assert.equal(r.S.settings.snapSamples.length, 1);
  assert.equal(r.S.settings.snapSamples[0].leadIn, null);
  assert.equal(r.S.filmSnap.confirmed, true);
  assert.equal(el('film-snap-marker').style['--snap-position'], 3.2 / 11);
  await r.saveClipSnap(clip, 3.5);
  assert.equal(r.S.settings.snapSamples.length, 1);
  assert.equal(r.S.settings.snapSamples[0].offset, 3.5);
  r.S.settings.snapLearning = false;
  r.renderFilmSnap();
  assert.equal(r.S.filmSnap.time, 3.5, 'opting out does not hide confirmed snaps');
  await r.saveClipSnap(clip, null);
  assert.equal(Object.keys(stored.snapMarks).length, 0);
  assert.equal(r.S.settings.snapSamples.length, 0);
  assert.equal(r.S.filmSnap, null);
  assert.equal(el('film-snap-marker').hidden, true);
  await assert.rejects(() => r.saveClipSnap(clip, 11), /inside this original clip/);
  r.S.mapping[0] = 1;
  r.renderFilmSnap();
  assert.equal(el('film-snap-tools').hidden, true, 'browsing an unlinked film cannot mark the selected play');
});

test('learned Film Room markers are selection-only estimates, not writes, and disappear for a different source or no film', () => {
  const r = renderer();
  const el = id => r.context.document.getElementById(id);
  r.S.settings = settings.mergeSettings({ snapSamples: [3, 3.2, 3.4].map((offset, i) => ({
    id: String(i), offset, leadIn: 1, type: 'pass',
  })) });
  r.S.sel = { gameId: 'game', team: 'BAL' };
  r.S.curPlay = r.S.curPair = 0;
  r.S.mapping[0] = 0;
  r.S.range = { aStart: 10, bStart: 40, len: 10 };
  r.S.film = { path: '/film.mp4', size: 1, mtimeMs: 2 };
  r.S.pairs = [{ sideline: { start: 10, end: 20 }, endzone: { start: 40, end: 50 } }];
  r.renderFilmSnap();
  assert.equal(r.S.filmSnap.time, 3.2);
  assert.equal(r.S.filmSnap.confirmed, false);
  assert.match(el('film-snap-status').textContent, /Not video detection/);
  const key = r.currentSnapClip().highlightKey;
  r.S.gameData.snapMarks = { [key]: { time: 4 } };
  r.renderFilmSnap();
  assert.equal(r.S.filmSnap.time, 4);
  r.S.film.size = 999;
  r.renderFilmSnap();
  assert.equal(r.S.filmSnap.confirmed, false, 'a replacement film never inherits an old confirmed mark');
  r.S.range = null;
  r.renderFilmSnap();
  assert.equal(r.S.filmSnap, null);
  assert.equal(el('film-snap-marker').hidden, true);
});

test('snap persistence preserves game context across navigation and surfaces game or learning save failures', async () => {
  const r = renderer();
  r.S.settings = settings.mergeSettings({});
  r.S.sel.gameId = 'original';
  const clip = { gameId: 'original', highlightKey: 'key', aStart: 10, bStart: 20, len: 10, trim: 1, play: { playId: 1, playType: 'run' } };
  let resolveSave;
  r.context.window.api = {
    getGame: async () => ({}),
    saveGame: async () => new Promise(resolve => { resolveSave = resolve; }),
    saveSettings: async () => { throw new Error('settings disk full'); },
  };
  const saving = r.saveClipSnap(clip, 3);
  await new Promise(resolve => setImmediate(resolve));
  r.S.sel.gameId = 'new-game';
  r.S.gameData = { untouched: true };
  resolveSave({ snapMarks: { key: { time: 3 } } });
  const result = await saving;
  assert.equal(r.S.gameData.untouched, true);
  assert.equal(clip.snapMark.time, 3, 'a failed model save does not lose a successfully persisted marker');
  assert.match(result.warning, /settings disk full/);
  r.context.window.api.saveGame = async () => { throw new Error('game disk full'); };
  await assert.rejects(() => r.saveClipSnap(clip, 4), /game disk full/);
  assert.equal(clip.snapMark.time, 3, 'failed marker writes do not appear confirmed');
});

test('successful manually trimmed exports teach snap lead-in only when a snap was confirmed', async () => {
  const r = renderer();
  r.S.settings = settings.mergeSettings({ exportLearnDuration: false });
  r.S.exportDraft = { clips: [
    { gameId: 'game', highlightKey: 'confirmed', play: { playId: 1 }, len: 12, trim: 2, trimEnd: 1, snapMark: { time: 3.5 }, trimEdited: true },
    { gameId: 'game', highlightKey: 'unmarked', play: { playId: 2 }, len: 12, trim: 2, trimEnd: 1, trimEdited: true },
  ] };
  let writes = 0;
  r.context.window.api = { saveSettings: async value => { writes++; return value; } };
  await r.learnExportPreferences();
  assert.equal(r.S.settings.snapSamples.length, 1);
  assert.equal(r.S.settings.snapSamples[0].leadIn, 1.5);
  await r.learnExportPreferences();
  assert.equal(writes, 1);
  assert.equal(r.S.settings.exportDurations.length, 0, 'snap and duration learning opt-outs are independent');
  r.S.exportDraft.clips = [{ ...r.S.exportDraft.clips[0], highlightKey: 'replacement-film',
    snapMark: { time: 4 }, snapTrimRecorded: false }];
  await r.learnExportPreferences();
  assert.equal(r.S.settings.snapSamples.length, 1, 'replacing or re-analyzing film does not add another vote for the same game/play');
  assert.equal(r.S.settings.snapSamples[0].leadIn, 2);
});

test('learned duration is explicit, preserves the start, caps at available film, and can be disabled or forgotten', async () => {
  const r = renderer();
  vm.runInContext('queueTrimPreview = updateExportOptions = () => {};', r.context);
  const el = id => r.context.document.getElementById(id);
  const clip = { aStart: 10, bStart: 30, len: 12, fps: 30, trim: 2, trimEnd: 0, trimEdited: true };
  r.S.settings = settings.mergeSettings({ exportDurations: [7, 7.5, 8] });
  r.S.exportDraft = { clips: [clip], current: 0 };
  r.renderDurationSuggestion();
  assert.equal(clip.trimEnd, 0, 'suggestions never automatically trim');
  assert.match(el('share-duration-status').textContent, /7.50s per camera/);
  r.applyDurationSuggestion();
  assert.equal(clip.trim, 2);
  assert.equal(clip.trimEnd, 2.5);
  assert.equal(clip.trimEdited, false, 'accepted suggestions alone do not reinforce the learned duration');
  r.S.settings.exportDurations = [7, 7.51, 8];
  r.applyDurationSuggestion();
  assert.ok(Math.abs(clip.trimEnd - 2.5) < 1e-9, 'the applied end lands on a whole frame');
  clip.len = 6;
  r.applyDurationSuggestion();
  assert.equal(clip.trimEnd, 0, 'a suggestion never extends a source clip');
  const writes = [];
  r.context.window.api = { saveSettings: async value => { writes.push(value); return value; } };
  el('share-learn-duration').checked = false;
  await r.saveDurationPreference();
  assert.equal(r.S.settings.exportLearnDuration, false);
  assert.equal(el('share-duration-apply').disabled, true);
  await r.saveDurationPreference(true);
  assert.deepEqual(Array.from(r.S.settings.exportDurations), []);
  assert.equal(writes.length, 2);
  r.context.window.api.saveSettings = async () => { throw new Error('disk full'); };
  el('share-learn-duration').checked = true;
  await r.saveDurationPreference();
  assert.equal(el('share-learn-duration').checked, false);
  assert.equal(el('share-learn-duration').disabled, false);
  assert.match(el('share-duration-status').textContent, /disk full/);
});

test('editing learning records manual trims only after successful exports, once per draft play', async () => {
  const r = renderer();
  vm.runInContext('updateThemeControls = updatePositionControls = updateReportOptions = () => {}; currentOverlayAppearance = () => ({});', r.context);
  const el = id => r.context.document.getElementById(id);
  r.S.settings = settings.mergeSettings({});
  r.S.exportDraft = {
    file: '/film.mp4', team: 'BAL', matchup: 'Game',
    clips: [
      { aStart: 1, bStart: 30, len: 10, trim: 1, trimEnd: 1.5, trimEdited: true,
        gameId: 'game', highlightKey: 'manual', snapMark: { time: 2 }, play: r.S.plays[0] },
      { aStart: 50, bStart: 80, len: 10, trim: 0, trimEnd: 0, play: r.S.plays[1] },
    ],
  };
  el('share-angle').value = 'sideline';
  el('share-clean').checked = true;
  el('share-report-format').value = 'none';
  let cancelled = true, failExport = false, failSave = false;
  const writes = [];
  r.context.window.api = {
    exportClips: async request => {
      assert.equal('trimEdited' in request.clips[0], false);
      assert.equal('snapMark' in request.clips[0], false);
      if (failExport) throw new Error('encoder failed');
      return { cancelled, path: '/clip.mp4' };
    },
    saveSettings: async value => {
      if (failSave) throw new Error('disk full');
      writes.push(value);
      return value;
    },
  };
  await r.exportSelection();
  assert.equal(writes.length, 0, 'cancelled exports do not train');
  assert.equal(r.S.settings.snapSamples.length, 0);
  cancelled = false;
  failExport = true;
  await r.exportSelection();
  assert.equal(writes.length, 0, 'failed exports do not train');
  assert.equal(r.S.settings.snapSamples.length, 0);
  failExport = false;
  await r.exportSelection();
  assert.deepEqual(Array.from(r.S.settings.exportDurations), [7.5]);
  assert.equal(r.S.settings.snapSamples[0].leadIn, 1);
  await r.exportSelection();
  assert.equal(writes.length, 1, 'repeat exports do not duplicate samples');
  const clip = r.S.exportDraft.clips[0];
  clip.durationRecorded = false;
  r.S.settings.exportLearnDuration = false;
  await r.exportSelection();
  assert.equal(writes.length, 1, 'opt-out disables collection');
  r.S.settings.exportLearnDuration = true;
  failSave = true;
  await r.exportSelection();
  assert.match(el('share-status').textContent, /Video saved, but local editing learning could not be saved: disk full/);
  assert.equal(clip.durationRecorded, false);
});

test('workspace film selection restores play IDs, including unlinked or filtered-out plays', () => {
  const r = renderer();
  vm.runInContext(`realign = () => {}; renderList = () => {}; renderInfo = () => {};`, r.context);
  r.S.visible = [0, 1];
  r.S.mapping[3] = null;
  r.selectFirstLinked({ playId: r.S.plays[3].playId });
  assert.equal(r.S.curPlay, 3, 'an unlinked play outside the filters is not replaced with the first clip');
  r.selectFirstLinked({ playId: r.S.plays[1].playId });
  assert.equal(r.S.curPlay, 1);
  r.selectFirstLinked({ playId: 999 });
  assert.equal(r.S.curPlay, 0, 'a play absent from refreshed data falls back to the first linked play');
  r.selectFirstLinked();
  assert.equal(r.S.curPlay, 0, 'ordinary game loads keep their first-linked default');
});

test('film coverage alerts once per analysis when more than 5% of expected plays are unmatched', () => {
  const r = renderer();
  const store = new Map();
  r.context.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const el = (id) => r.context.document.getElementById(id);
  r.S.plays = Array.from({ length: 20 }, (_, i) => plays.normalizePlay({ play_id: String(i + 1), desc: 'A run', play_type: 'run', posteam: 'BAL', yrdln: 'BAL 25' }));
  r.derivePlays();
  Object.assign(r.S, {
    mode: 'film', sel: { gameId: 'g1', team: 'BAL' }, gameData: {}, settings: { ...r.S.settings, autoAnalyze: true },
    film: { path: '/film.mp4', analysis: { createdAt: 'a1', cutMode: 'manual' } }, pairs: Array(20).fill({}),
  });
  r.S.mapping = r.S.plays.map((_, i) => i);
  r.S.mapping[3] = null;
  r.checkFilmCoverage();
  assert.notEqual(el('film-coverage-dialog').hidden, false, 'exactly 5% unmatched is tolerated');

  r.S.mapping[4] = null;
  r.checkFilmCoverage();
  assert.equal(el('film-coverage-dialog').hidden, false);
  assert.equal(el('film-coverage-summary').textContent, "2 of 20 plays (10%) didn't match a film clip.");
  assert.equal(el('film-coverage-reanalyze').hidden, false, 'fixed-sensitivity film offers automatic re-analysis');

  el('film-coverage-dialog').hidden = true;
  r.checkFilmCoverage();
  assert.equal(el('film-coverage-dialog').hidden, true, 'each analysis alerts only once');

  r.S.film.analysis = { createdAt: 'a2', cutMode: 'auto' };
  r.checkFilmCoverage();
  assert.equal(el('film-coverage-dialog').hidden, false);
  assert.equal(el('film-coverage-reanalyze').hidden, true, 'auto-tuned film offers review instead');

  el('film-coverage-dialog').hidden = true;
  r.S.film.analysis = { createdAt: 'a3', cutMode: 'auto' };
  r.S.gameData.anchors = { [r.S.plays[3].playId]: null, [r.S.plays[4].playId]: null };
  assert.deepEqual([r.filmCoverage().expected, r.filmCoverage().unmatched.length], [18, 0], 'plays marked No film are not expected');
  r.checkFilmCoverage();
  assert.equal(el('film-coverage-dialog').hidden, true);
});

test('automatic cut detection receives play-by-play weights for each split film', () => {
  const r = renderer();
  const offense = { path: '/offense.mp4' };
  const defense = { path: '/defense.mp4' };
  r.S.plays[2].defteam = 'BAL';
  Object.assign(r.S, {
    sel: { team: 'BAL' }, splitFilms: { offense, defense },
    gameData: { filmFormat: 'split', splitCorrections: { BAL: { anchors: { [r.S.plays[0].playId]: null } } } },
  });
  assert.deepEqual(Array.from(r.filmWeightsFor(offense)), [1, 1, 1], 'offense film excludes defense and No film plays');
  assert.deepEqual(Array.from(r.filmWeightsFor(defense)), [1]);
  r.S.gameData = {};
  assert.equal(r.filmWeightsFor({ path: '/game.mp4' }).length, 5);
});

test('offensive-personnel filters distinguish Wildcat, Tush push and extra-OL packages', () => {
  const r = renderer();
  for (const p of r.S.plays) p.personnel = { offense: '12 (6)' };
  r.S.plays[1].desc = 'Direct snap to 22-D.Henry. 4-Z.Flowers runs.';
  r.S.plays[1].onField = { offense: [{ position: 'RB', number: '22' }] };
  r.S.plays[2].desc = 'Direct snap to 89-M.Andrews. 89-M.Andrews runs.';
  r.S.plays[2].onField = { offense: [{ position: 'TE', number: '89' }] };
  r.setAdvancedChoice('offPersonnel', '12 (6) Wildcat');
  assert.deepEqual(r.visible(), [1]);
  r.setAdvancedChoice('offPersonnel', '12 (6) Tush push');
  assert.deepEqual(r.visible(), [2]);
  r.setAdvancedChoice('offPersonnel', '12 (6)');
  assert.deepEqual(r.visible(), [0, 3, 4]);
});

test('incompletions filter uses recorded outcomes, excludes no-plays, and combines with other filters', () => {
  const r = renderer();
  r.S.plays = [
    { incomplete_pass: '1', air_yards: '8' },
    { complete_pass: '1', yards_gained: '0' },
    { sack: '1' },
    { interception: '1' },
    {},
    { incomplete_pass: '1', play_type: 'no_play', penalty: '1', pass: '1' },
    { incomplete_pass: '1', posteam: 'BUF', qtr: '2', air_yards: '20' },
    { incomplete_pass: '1', play_type: 'qb_spike', qb_spike: '1' },
  ].map((row, i) => plays.normalizePlay({
    play_id: String(i + 1), desc: 'A passing play', play_type: 'pass', posteam: 'BAL', qtr: '1', ...row,
  }));
  r.derivePlays();
  r.S.filter.result = 'incomplete';
  r.renderList();
  assert.deepEqual(r.visible(), [0, 6, 7], 'only recorded incompletions, including recorded spikes, match');
  assert.equal(r.filterChoiceCount('result', 'incomplete'), 3);

  Object.assign(r.S.filter, { offense: 'BAL', qtr: '1', airMin: 0 });
  r.renderList();
  assert.deepEqual(r.visible(), [0]);
  assert.equal(r.filterChoiceCount('result', 'incomplete'), 1);
  r.S.filter.type = 'run';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  assert.equal(r.filterChoiceCount('result', 'incomplete'), 0);
});

test('both result dropdowns stay synchronized and show counts using the same filter choices', () => {
  const r = renderer();
  r.S.plays = [
    { incomplete_pass: '1' },
    { complete_pass: '1' },
    { incomplete_pass: '1' },
  ].map((row, i) => plays.normalizePlay({
    play_id: String(i + 1), desc: 'A pass', play_type: 'pass', posteam: 'BAL', ...row,
  }));
  r.derivePlays();
  const options = [
    ['', 'All results'],
    ['incomplete', 'Incompletions'],
    ['sack', 'Sacks'],
  ].map(([value, textContent]) => ({ value, textContent, dataset: {} }));
  for (const id of ['sel-result', 'adv-result-filter']) {
    r.context.document.getElementById(id).options = structuredClone(options);
  }

  r.S.filter.result = 'incomplete';
  r.syncFilterControls();
  r.renderFilterCounts();
  for (const id of ['sel-result', 'adv-result-filter']) {
    const select = r.context.document.getElementById(id);
    assert.equal(select.value, 'incomplete');
    assert.deepEqual(select.options.map(option => option.textContent), [
      'All results (3)', 'Incompletions (2)', 'Sacks (0)',
    ]);
  }

  r.setResultFilter('');
  assert.equal(r.context.document.getElementById('sel-result').value, '');
  assert.equal(r.context.document.getElementById('adv-result-filter').value, '');
  assert.equal(r.S.filter.result, '');
  assert.deepEqual(r.visible(), [0, 1, 2]);
});

test('Analysis Lab entry clears quick filters unless advanced filtering or a preset is active', () => {
  const r = renderer();
  Object.assign(r.S.filter, { type: 'pass', offense: 'BUF', qtr: '2', result: 'incomplete', text: 'pass' });
  let entry = r.prepareAnalysisEntry();
  assert.equal(entry.playIds.length, 0);
  assert.equal(entry.preserveFilters, false);
  assert.equal(JSON.stringify(r.S.filter), JSON.stringify(filterPresets.emptyFilter()));

  Object.assign(r.S.filter, {
    type: 'pass', offense: 'BUF', qtr: '2', result: 'incomplete', yardsMin: 5,
    choices: { down: '3' },
  });
  entry = r.prepareAnalysisEntry();
  assert.equal(entry.preserveFilters, true);
  assert.equal(r.S.filter.result, 'incomplete');
  assert.equal(r.S.filter.yardsMin, 5);
  assert.equal(r.S.filter.choices.down, '3');

  r.S.filter = { ...filterPresets.emptyFilter(), result: 'incomplete' };
  r.S.appliedPreset = { name: 'Incomplete passes' };
  entry = r.prepareAnalysisEntry();
  assert.equal(entry.preserveFilters, true, 'an explicitly applied preset keeps its filters');
  assert.equal(r.S.filter.result, 'incomplete');
});

test('Analysis Lab entry carries active Film Room multi-selection and clears quick filters', () => {
  const r = renderer();
  r.S.filter.result = 'incomplete';
  r.S.multiSelect = true;
  r.S.selected = new Set([1, 3]);
  const entry = r.prepareAnalysisEntry();
  assert.deepEqual(Array.from(entry.playIds), [r.S.plays[1].playId, r.S.plays[3].playId]);
  assert.equal(entry.preserveFilters, false);
  assert.equal(JSON.stringify(r.S.filter), JSON.stringify(filterPresets.emptyFilter()));
});

test('choice counts replace only their own filter and predict the displayed plays', () => {
  const r = contextualPlayers();
  Object.assign(r.S.plays[2], {
    down: 3, personnel: { offense: '11', defense: 'Nickel' },
    charting: {
      qbLocation: 'Shotgun', formation: 'Spread', backfield: 3, box: 5, rushers: 6, blitzers: 2,
      blitz: true, pressure: false, boxCategory: 'Light', defPersonnelGroup: 'Nickel',
      motion: true, playAction: false, rpo: true, screen: false, noHuddle: false,
      coverage: 'Cover 3', manZone: 'Zone',
    },
  });
  Object.assign(r.S.plays[3], { down: 2, personnel: { offense: '12', defense: 'Dime' } });
  r.S.plays[2].flags.sack = true;
  r.derivePlays();
  Object.assign(r.S.filter, { offense: 'JAX', qtr: '1', type: 'pass', result: 'sack', airMin: 0 });
  r.S.filter.choices = { player: ['smith'], motion: 'true' };
  const base = JSON.stringify(r.S.filter);
  const options = [
    ['type', ['all', 'run', 'pass', 'special']],
    ['offense', ['', 'BAL', 'JAX']], ['qtr', ['', '1', '2']],
    ['result', ['', 'key', 'negative', 'sack', 'incomplete', 'turnover', 'score', 'big', 'firstdown', 'penalty']],
    ...r.ADV_CHOICES.filter(spec => spec.key !== 'player').map(spec =>
      [spec.key, ['', ...r.choiceOptions(spec).map(([value]) => value)]]),
  ];
  for (const [key, values] of options) {
    for (const value of values) {
      const predicted = r.filterChoiceCount(key, value);
      assert.equal(JSON.stringify(r.S.filter), base, 'counting never changes selections');
      if (r.ADV_CHOICES.some(spec => spec.key === key)) r.S.filter.choices[key] = value;
      else r.S.filter[key] = value;
      r.renderList();
      assert.equal(predicted, r.visible().length, `${key}: ${value}`);
      r.S.filter = JSON.parse(base);
    }
  }
  assert.equal(r.filterChoiceCount('motion', 'false'), 0, 'other filters still apply');
  assert.equal(r.filterChoiceCount('rushers', '5+'), 1);
  assert.equal(r.filterChoiceCount('rushers', '6+'), 1, 'overlapping thresholds each count the play');
  assert.equal(r.filterChoiceCount('box', '<=5'), 1);
  assert.equal(r.filterChoiceCount('pressure', 'false'), 1, 'false is data, not missing');
  assert.equal(r.filterChoiceCount('pressure', 'true'), 0);
  r.S.filter = filterPresets.emptyFilter();
  assert.equal(r.filterChoiceCount('motion', ''), 5, 'Any includes missing-data plays');
  assert.equal(r.filterChoiceCount('motion', 'false'), 1, 'No excludes missing data');
});

test('count labels refresh without accumulating suffixes or changing selection', () => {
  const r = renderer();
  const select = r.context.document.getElementById('sel-offense');
  select.value = 'BAL';
  select.options = [
    { value: '', textContent: 'Both offenses', dataset: {} },
    { value: 'BAL', textContent: 'BAL offense', dataset: {} },
    { value: 'BUF', textContent: 'BUF offense', dataset: {} },
  ];
  r.renderList();
  assert.deepEqual(select.options.map(option => option.textContent), ['Both offenses (5)', 'BAL offense (4)', 'BUF offense (1)']);
  r.S.filter.type = 'run';
  r.renderList();
  r.renderList();
  assert.deepEqual(select.options.map(option => option.textContent), ['Both offenses (1)', 'BAL offense (1)', 'BUF offense (0)']);
  assert.equal(select.value, 'BAL');
  assert.match(select.options[1].title, /1 matching play with other filters applied/);
});

test('offense choices show team names while saved presets retain portable relative roles', () => {
  const r = renderer();
  r.S.game = { homeTeam: 'BAL', awayTeam: 'BUF' };
  r.S.sel.team = 'BAL';
  r.S.filter.offense = 'BUF';
  r.renderOffenseOptions();
  const html = r.elements.get('sel-offense').innerHTML;
  assert.match(html, /Baltimore Ravens offense/);
  assert.match(html, /Buffalo Bills offense/);
  assert.doesNotMatch(html, /Analyzed team|Opponent/);
  assert.equal(r.elements.get('sel-offense').value, 'BUF');
  const preset = filterPresets.capture('Other offense', r.S.filter, 'BAL', 'BUF');
  assert.equal(preset.filter.offense, 'opponent');
  assert.equal(filterPresets.restore(preset, 'BAL', 'CIN').offense, 'CIN');
  r.renderOffenseOptions(['BUF', 'CIN']);
  assert.match(r.elements.get('sel-offense').innerHTML, /Cincinnati Bengals offense/);
});

test('choice counts use the full Analysis Lab scope rather than just the current game', () => {
  const r = contextualPlayers();
  r.S.mode = 'analysis';
  vm.runInContext('analysisFilterSource = [S.plays[2], S.plays[3], {...S.plays[2]}]', r.context);
  assert.equal(r.filterChoiceCount('offense', 'JAX'), 3);
  assert.equal(r.filterChoiceCount('offense', 'BAL'), 0);
  assert.equal(r.filterChoiceCount('motion', 'true'), 2);
  r.S.filter.qtr = '2';
  assert.equal(r.filterChoiceCount('motion', 'true'), 0);
  assert.equal(r.filterChoiceCount('qtr', '1'), 2);
});

test('Analysis Lab sidebar follows cohort identities, filters and game order without changing film selection', () => {
  const r = contextualPlayers();
  r.S.mode = 'analysis';
  r.S.selected.add(2);
  const mapping = r.S.mapping;
  vm.runInContext('analysisFilterSource = [S.plays[3], S.plays[2]].map(play => ({...play}))', r.context);
  r.renderList();
  assert.deepEqual(r.visible(), [2, 3], 'only scoped side plays appear, in selected-game order');
  r.S.filter.qtr = '1';
  r.renderList();
  assert.deepEqual(r.visible(), [2], 'ordinary filters still narrow the chosen side');
  r.S.filter.qtr = '';
  vm.runInContext('analysisFilterSource = [S.plays[0], S.plays[1], S.plays[4]]', r.context);
  r.renderList();
  assert.deepEqual(r.visible(), [0, 1, 4], 'switching side replaces the sidebar cohort');
  assert.deepEqual(Array.from(r.S.selected), [2], 'hidden selections are retained');
  assert.equal(r.S.mapping, mapping);
  vm.runInContext('analysisFilterSource = []', r.context);
  r.renderList();
  assert.deepEqual(r.visible(), [], 'a game outside the analysis scope does not show unrelated plays');
  r.S.mode = 'film';
  r.renderList();
  assert.deepEqual(r.visible(), [0, 1, 2, 3, 4], 'Film Room does not apply the analysis cohort');
});

test('clear all is visible for every active filter and resets controls without deleting presets or other state', () => {
  const r = contextualPlayers();
  r.renderList();
  assert.equal(r.elements.get('clear-filters').hidden, true);
  const active = [
    { text: 'smith' }, { type: 'run' }, { offense: 'JAX' }, { qtr: '1' }, { result: 'sack' },
    ...['airMin', 'airMax', 'yardsMin', 'yardsMax', 'distMin', 'distMax'].map(key => ({ [key]: 0 })),
    { choices: { player: ['smith'] } }, { choices: { motion: 'false' } },
  ];
  for (const filter of active) {
    r.S.filter = { ...filterPresets.emptyFilter(), ...filter };
    r.renderList();
    assert.equal(r.elements.get('clear-filters').hidden, false, JSON.stringify(filter));
  }
  const preset = filterPresets.capture('My filters', r.S.filter, 'BAL', 'JAX');
  r.S.settings.filterPresets = [preset];
  r.S.appliedPreset = preset;
  r.S.pendingPreset = preset.name;
  r.S.selected.add(2);
  const mapping = r.S.mapping;
  const selection = r.S.sel;
  r.context.document.getElementById('filter-preset-status').textContent = 'Applied preset';
  r.clearAllFilters();
  assert.equal(JSON.stringify(r.S.filter), JSON.stringify(filterPresets.emptyFilter()));
  assert.equal(r.S.appliedPreset, null);
  assert.equal(r.S.pendingPreset, null);
  assert.equal(r.S.settings.filterPresets[0], preset);
  assert.equal(r.S.mapping, mapping);
  assert.equal(r.S.sel, selection);
  assert.deepEqual(Array.from(r.S.selected), [2]);
  assert.equal(r.elements.get('search').value, '');
  assert.equal(r.elements.get('sel-result').value, '');
  assert.equal(r.elements.get('adv-result-filter').value, '');
  assert.equal(r.elements.get('air-yards-min').value, '');
  assert.equal(r.elements.get('filter-preset-team').hidden, true);
  assert.equal(r.elements.get('filter-preset-status').textContent, '');
  assert.equal(r.elements.get('clear-filters').hidden, true);
  assert.deepEqual(r.visible(), [0, 1, 2, 3, 4]);
});

test('on-field filter matches stable IDs instead of description mentions and composes with other filters', () => {
  const r = renderer();
  r.S.plays[0].onField = { offense: [{ id: '00-1', name: 'Blocking Receiver', position: 'WR', number: '11' }], defense: [] };
  r.S.plays[2].onField = { offense: [], defense: [{ id: '00-1', name: 'Blocking Receiver', position: 'WR', number: '11' }] };
  r.derivePlays();
  r.renderAdvancedFilters();
  assert.match(r.elements.get('player-choice').innerHTML, /On-field player/);
  assert.match(r.elements.get('player-choice').innerHTML, /Blocking Receiver/);
  r.S.filter.choices.player = ['00-1'];
  r.renderList();
  assert.deepEqual(r.visible(), [0, 2]);
  r.S.filter.offense = 'BAL';
  r.renderList();
  assert.deepEqual(r.visible(), [0]);
  r.S.filter.text = 'blocking';
  r.renderList();
  assert.deepEqual(r.visible(), [0]);
});

function contextualPlayers() {
  const r = renderer();
  const player = (id, name, position) => ({ id, name, position });
  const henry = player('henry', 'Derrick Henry', 'RB');
  const jaguarDefender = player('jax-def', 'Jaguars Defender', 'CB');
  const quarterback = player('lawrence', 'Trevor Lawrence', 'QB');
  const ravenDefender = player('smith', 'Roquan Smith', 'ILB');
  r.S.plays[0].onField = { offense: [henry], defense: [jaguarDefender] };
  r.S.plays[1].onField = { offense: [henry], defense: [jaguarDefender] };
  Object.assign(r.S.plays[2], {
    posteam: 'JAX', defteam: 'BAL', qtr: 1, charting: { motion: true },
    onField: { offense: [quarterback, player('hunter', 'Travis Hunter', 'WR')],
      defense: [ravenDefender, { sourceId: '202', name: 'Actual Defending RB', position: 'RB' }] },
  });
  Object.assign(r.S.plays[3], {
    posteam: 'JAX', defteam: 'BAL', qtr: 2, charting: { motion: false },
    onField: { offense: [quarterback], defense: [ravenDefender, player('q2-only', 'Second Quarter Corner', 'CB')] },
  });
  r.derivePlays();
  r.renderAdvancedFilters();
  return r;
}

test('preset application replaces all controls and keeps unavailable choices explicit until data arrives', async () => {
  const r = renderer();
  r.S.game = { homeTeam: 'BAL', awayTeam: 'BUF' };
  r.S.sel = { team: 'BAL', gameId: 'game' };
  const saved = filterPresets.capture('Missing participation', {
    ...filterPresets.emptyFilter(), offense: 'BAL', type: 'pass', airMin: 0, airMax: 0, qtr: '5',
    choices: { player: ['missing'], offPersonnel: '11', motion: 'true' },
  }, 'BAL', 'BUF', { missing: 'Saved Player' });
  r.S.settings.filterPresets = [saved];
  r.S.filter.text = 'old search';
  r.chooseFilterPreset(saved.name);
  assert.equal(r.elements.get('search').value, '');
  assert.equal(r.elements.get('sel-offense').value, 'BAL');
  assert.equal(r.elements.get('air-yards-min').value, 0);
  assert.equal(r.elements.get('air-yards-max').value, 0);
  assert.equal(r.elements.get('sel-qtr').value, '5');
  assert.match(r.elements.get('sel-qtr').innerHTML, /unavailable/);
  assert.deepEqual(r.visible(), []);
  assert.equal(r.S.filter.choices.offPersonnel, '11');
  assert.match(r.elements.get('adv-presnap').innerHTML, /11 \(unavailable this game\)/);
  assert.match(r.elements.get('player-choice').innerHTML, /Saved Player/);
  assert.match(r.elements.get('filter-data-warning').textContent, /NFL Pro extension \(subscription required\)/);
  assert.match(r.elements.get('filter-data-warning').textContent, /filters remain applied/);
  Object.assign(r.S.plays[4], {
    qtr: 5, charting: { motion: true }, personnel: { offense: '11' },
    onField: { offense: [{ id: 'missing', name: 'Saved Player' }], defense: [] },
  });
  r.derivePlays();
  r.renderAdvancedFilters();
  r.renderList();
  assert.deepEqual(r.visible(), [4]);
  assert.doesNotMatch(r.elements.get('filter-data-warning').textContent, /No matching data/);
  r.removePlayerFilter('missing');
  assert.equal(r.S.filter.choices.player, undefined);
  assert.equal(saved.filter.choices.player[0], 'missing', 'saved snapshots never change when current tags are removed');
});

test('cross-team presets do not alter current filters until the user applies without players', () => {
  const r = contextualPlayers();
  r.S.game = { homeTeam: 'KC', awayTeam: 'JAX' };
  r.S.sel.team = 'KC';
  const preset = filterPresets.capture('Team players', {
    ...filterPresets.emptyFilter(), offense: 'JAX', choices: { player: ['smith', 'hunter'], down: '2' },
  }, 'BAL', 'JAX');
  r.S.settings.filterPresets = [preset];
  r.S.filter.text = 'keep this';
  const before = JSON.stringify(r.S.filter);
  r.chooseFilterPreset(preset.name);
  assert.equal(JSON.stringify(r.S.filter), before);
  assert.equal(r.S.pendingPreset, preset.name);
  assert.equal(r.elements.get('filter-preset-team').hidden, false);
  assert.match(r.elements.get('filter-preset-team-message').textContent, /Baltimore Ravens, not Kansas City Chiefs/);
  r.chooseFilterPreset(r.S.pendingPreset, true);
  assert.equal(r.S.filter.offense, 'JAX');
  assert.equal(r.S.filter.choices.player, undefined);
  assert.equal(r.S.filter.choices.down, '2');
  assert.equal(r.elements.get('filter-preset-team').hidden, true);
  assert.equal(preset.filter.choices.player.length, 2);
});

test('complete participation does not prompt another NFL Pro capture for a player who never appeared', () => {
  const r = renderer();
  for (const p of r.S.plays) {
    p.personnel = { offense: '11', defense: 'Nickel' };
    p.onField = Object.fromEntries(['offense', 'defense'].map(side => [side,
      Array.from({ length: 11 }, (_, i) => ({ id: `${side}-${i}`, name: `${side} ${i}` })),
    ]));
  }
  r.S.filter.choices.player = ['offense-0'];
  r.renderList();
  assert.equal(r.elements.get('filter-data-warning').hidden, true);
  r.S.filter.choices.player = ['benched'];
  r.renderList();
  assert.match(r.elements.get('filter-data-warning').textContent, /No matching data/);
  assert.doesNotMatch(r.elements.get('filter-data-warning').textContent, /NFL Pro extension/);
});

test('NGS-only filters and disagreement details keep flags separate from numeric FTN counts', () => {
  const r = renderer();
  r.S.plays[0].charting = { blitzers: 0, blitz: true, pressure: false, box: 6, boxCategory: 'Stacked (8+)', defPersonnelGroup: 'Nickel', motion: false };
  r.S.plays[0].chartingSources = { motion: 'FTN', blitz: 'NFL Pro / NGS' };
  r.S.plays[0].chartingConflicts = { motion: { source: 'FTN', value: false, nflPro: true } };
  r.derivePlays();
  r.renderAdvancedFilters();
  r.setAdvancedChoice('blitz', 'true');
  r.setAdvancedChoice('pressure', 'false');
  r.setAdvancedChoice('boxCategory', 'Stacked (8+)');
  assert.deepEqual(r.visible(), [0]);
  assert.equal(r.S.plays[0].charting.blitzers, 0);
  assert.equal(r.S.plays[0].charting.box, 6);
  r.S.curPlay = 0;
  r.renderInfo();
  assert.match(r.elements.get('play-source-list').innerHTML, /NFL Pro \/ NGS: NGS blitz/);
  assert.match(r.elements.get('play-adv').innerHTML, /class="play-warning">Data disagreement: Motion · FTN No retained; NFL Pro Yes/);
});

test('saving presets persists a deep snapshot, rejects duplicate names, reports failures and deletes without clearing filters', async () => {
  const r = contextualPlayers();
  r.S.sel = { team: 'BAL', gameId: 'game' };
  r.S.game = { homeTeam: 'BAL', awayTeam: 'JAX' };
  r.S.settings = settings.mergeSettings({});
  r.S.filter.offense = 'JAX';
  r.S.filter.choices.player = ['smith'];
  r.context.document.getElementById('filter-preset-name').value = ' My players ';
  let written;
  r.context.window.api = { saveSettings: async value => {
    written = JSON.parse(JSON.stringify(value));
    return written;
  } };
  await r.saveFilterPreset();
  assert.equal(written.filterPresets[0].filter.offense, 'opponent');
  assert.equal(written.filterPresets[0].playerTeam, 'BAL');
  assert.equal(written.filterPresets[0].playerNames.smith, 'Roquan Smith');
  assert.equal(r.S.appliedPreset.name, 'My players');
  r.S.filter.choices.player.push('hunter');
  assert.deepEqual(Array.from(r.S.settings.filterPresets[0].filter.choices.player), ['smith']);
  r.elements.get('filter-preset-name').value = 'my PLAYERS';
  await r.saveFilterPreset();
  assert.match(r.elements.get('filter-preset-status').textContent, /already exists/);
  r.elements.get('filter-preset-name').value = 'New';
  r.context.window.api.saveSettings = async () => { throw new Error('Disk full'); };
  await r.saveFilterPreset();
  assert.match(r.elements.get('filter-preset-status').textContent, /Disk full/);
  assert.equal(r.S.settings.filterPresets.length, 1);
  r.context.window.api.saveSettings = async value => value;
  await r.saveFilterPreset(true);
  assert.equal(r.S.settings.filterPresets.length, 0);
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['smith', 'hunter']);
});

function playerOptionIds(r) {
  return [...r.elements.get('player-choice').innerHTML.matchAll(/<option value="([^"]+)"/g)]
    .map(match => match[1]).sort();
}

function playerOptionCounts(r) {
  return Object.fromEntries([...r.elements.get('player-choice').innerHTML
    .matchAll(/<option value="([^"]+)">[^<]*\((\d+) plays?\)<\/option>/g)]
    .map(match => [match[1], Number(match[2])]));
}

function playerOptionGroups(r) {
  return [...r.elements.get('player-choice').innerHTML.matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)]
    .map(match => ({ label: match[1], ids: [...match[2].matchAll(/<option value="([^"]+)"/g)].map(option => option[1]) }));
}

function playerOrdering() {
  const r = contextualPlayers();
  const zebra = { id: 'zebra-cb', name: 'Zebra Corner', position: 'CB' };
  r.S.plays[2].onField.defense.push(zebra,
    { id: 'alpha-ilb', name: 'Alpha Linebacker', position: 'ILB' },
    { id: 'alpha-cb', name: 'Alpha Corner', position: 'CB' });
  r.S.plays[3].onField.defense.push(zebra);
  r.S.sel.team = 'BAL';
  r.S.settings.defaultTeam = 'JAX';
  r.S.filter.offense = 'JAX';
  r.derivePlays();
  r.renderAdvancedFilters();
  r.renderList();
  return r;
}

test('player dropdown groups the analyzed team first, not the filtered offense or default team, and defaults to alphabetical within teams', () => {
  const r = playerOrdering();
  assert.deepEqual(playerOptionGroups(r), [
    { label: 'Baltimore Ravens', ids: ['nflpro:202', 'alpha-cb', 'alpha-ilb', 'smith', 'q2-only', 'zebra-cb'] },
    { label: 'Jacksonville Jaguars', ids: ['hunter', 'lawrence'] },
  ]);
  r.S.sel.team = 'JAX';
  r.renderList();
  assert.deepEqual(playerOptionGroups(r).map(group => group.label), ['Jacksonville Jaguars', 'Baltimore Ravens']);
  assert.deepEqual(playerOptionGroups(r)[0].ids, ['hunter', 'lawrence']);
});

test('play-count sorting is descending inside each team, breaks ties alphabetically and reorders as selected players change', () => {
  const r = playerOrdering();
  r.S.settings.playerFilterSort = 'plays';
  r.renderList();
  const initial = playerOptionGroups(r);
  assert.deepEqual(initial, [
    { label: 'Baltimore Ravens', ids: ['smith', 'zebra-cb', 'nflpro:202', 'alpha-cb', 'alpha-ilb', 'q2-only'] },
    { label: 'Jacksonville Jaguars', ids: ['lawrence', 'hunter'] },
  ]);
  const mapping = Array.from(r.S.mapping);
  r.setAdvancedChoice('player', 'hunter');
  assert.deepEqual(playerOptionGroups(r)[0].ids, ['nflpro:202', 'alpha-cb', 'alpha-ilb', 'smith', 'zebra-cb']);
  assert.equal(playerOptionCounts(r)['q2-only'], undefined);
  r.removePlayerFilter('hunter');
  assert.deepEqual(playerOptionGroups(r), initial);
  assert.deepEqual(Array.from(r.S.mapping), mapping);
});

test('position sorting uses the shared football order and sorts within each position by current play count then name', () => {
  const r = playerOrdering();
  r.S.settings.playerFilterSort = 'position';
  r.renderList();
  assert.deepEqual(playerOptionGroups(r), [
    { label: 'Baltimore Ravens', ids: ['nflpro:202', 'smith', 'alpha-ilb', 'zebra-cb', 'alpha-cb', 'q2-only'] },
    { label: 'Jacksonville Jaguars', ids: ['hunter', 'lawrence'] },
  ]);
  r.setAdvancedChoice('player', 'hunter');
  assert.deepEqual(playerOptionGroups(r)[0].ids, ['nflpro:202', 'alpha-ilb', 'smith', 'alpha-cb', 'zebra-cb']);
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['hunter']);
  assert.deepEqual(r.visible(), [2]);
});

test('player dropdown position sorting marks inferred sides without assigning a snap-specific eligible role to a whole player', () => {
  const r = renderer();
  r.S.sel.team = 'BAL';
  r.S.settings.playerFilterSort = 'position';
  r.S.plays[0].onField = {
    offense: [
      { id: 'right', name: 'Right Tackle', position: 'T', positionInference: { position: 'RT' } },
      { id: 'left', name: 'Left Tackle', position: 'T', positionInference: { position: 'LT' } },
      { id: 'generic', name: 'Extra Tackle', position: 'T', eligibleReceiver: true },
      { id: 'receiver', name: 'Receiver', position: 'WR' },
    ], defense: [],
  };
  r.derivePlays();
  r.renderAdvancedFilters();
  assert.deepEqual(playerOptionGroups(r)[0].ids, ['receiver', 'left', 'right', 'generic']);
  assert.match(r.elements.get('player-choice').innerHTML, /Left Tackle · BAL LT\* \(1 play\)/);
  assert.match(r.elements.get('player-choice').innerHTML, /Extra Tackle · BAL T \(1 play\)/);
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /OL-E/);
});

test('player option counts predict adding a candidate to every selected player and update on additions, removals and other filters', () => {
  const r = contextualPlayers();
  r.S.filter.offense = 'JAX';
  r.renderList();
  assert.deepEqual(playerOptionCounts(r), { hunter: 1, lawrence: 2, 'nflpro:202': 1, 'q2-only': 1, smith: 2 });
  r.setAdvancedChoice('player', 'hunter');
  assert.deepEqual(playerOptionCounts(r), { lawrence: 1, 'nflpro:202': 1, smith: 1 });
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /Second Quarter Corner|\(0 plays\)/);
  assert.match(r.elements.get('player-choice').innerHTML, /Trevor Lawrence.*\(1 play\)/);
  r.setAdvancedChoice('player', 'lawrence');
  assert.deepEqual(playerOptionCounts(r), { 'nflpro:202': 1, smith: 1 });
  r.removePlayerFilter('hunter');
  assert.deepEqual(playerOptionCounts(r), { hunter: 1, 'nflpro:202': 1, 'q2-only': 1, smith: 2 });
  r.S.filter.qtr = '2';
  r.renderList();
  assert.deepEqual(playerOptionCounts(r), { 'q2-only': 1, smith: 1 });
  r.S.filter.qtr = '';
  r.setAdvancedChoice('player', 'q2-only');
  assert.equal(playerOptionCounts(r).hunter, undefined);
  r.removePlayerFilter('q2-only');
  assert.equal(playerOptionCounts(r).hunter, 1);
  r.removePlayerFilter('lawrence');
  assert.equal(playerOptionCounts(r).lawrence, 2);
});

test('player counts count each matching play once per identity and never invent participation on missing-data plays', () => {
  const r = contextualPlayers();
  r.S.plays[2].onField.defense.push(r.S.plays[2].onField.offense[0]);
  r.S.plays[4].posteam = 'JAX';
  r.S.filter.offense = 'JAX';
  r.derivePlays();
  r.renderList();
  assert.deepEqual(r.visible(), [2, 3, 4]);
  assert.equal(playerOptionCounts(r).lawrence, 2, 'duplicate appearances in a play count once');
  assert.equal(playerOptionCounts(r).smith, 2, 'a play without participation does not inflate player counts');
  assert.equal(playerOptionCounts(r).hunter, 1);
});

test('player options follow offense, quarter, type, ranges, charting and search using actual snap membership', () => {
  const r = contextualPlayers();
  const mapping = Array.from(r.S.mapping);
  const weights = Array.from(r.S.plays, p => p.filmWeight);
  r.S.filter.offense = 'JAX';
  r.renderList();
  assert.deepEqual(playerOptionIds(r), ['hunter', 'lawrence', 'nflpro:202', 'q2-only', 'smith']);
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /Derrick Henry|Jaguars Defender/);
  assert.match(r.elements.get('player-choice').innerHTML, /Actual Defending RB/, 'membership, not listed position, determines availability');
  r.S.filter.qtr = '1';
  r.renderList();
  assert.deepEqual(playerOptionIds(r), ['hunter', 'lawrence', 'nflpro:202', 'smith']);
  r.S.filter.type = 'run';
  r.renderList();
  assert.deepEqual(playerOptionIds(r), []);
  assert.match(r.elements.get('player-choice').innerHTML, /disabled.*No players match these filters/);
  r.S.filter.type = '';
  r.S.filter.qtr = '';
  r.S.filter.airMin = 30;
  r.renderList();
  assert.deepEqual(playerOptionIds(r), ['hunter', 'lawrence', 'nflpro:202', 'smith']);
  r.S.filter.airMin = null;
  r.setAdvancedChoice('motion', 'false');
  assert.deepEqual(playerOptionIds(r), ['lawrence', 'q2-only', 'smith']);
  r.setAdvancedChoice('motion', '');
  r.S.filter.text = 'Second Quarter Corner';
  r.renderList();
  assert.deepEqual(playerOptionIds(r), ['lawrence', 'q2-only', 'smith']);
  r.S.filter.text = '';
  r.S.filter.offense = '';
  r.renderList();
  assert.ok(playerOptionIds(r).includes('henry'), 'clearing context restores the wider roster');
  assert.deepEqual(Array.from(r.S.mapping), mapping);
  assert.deepEqual(Array.from(r.S.plays, p => p.filmWeight), weights);
});

test('context changes keep selected tags removable, hide incompatible candidates and never silently broaden results', () => {
  const r = contextualPlayers();
  r.setAdvancedChoice('player', 'henry');
  assert.deepEqual(r.visible(), [0, 1]);
  r.S.filter.offense = 'JAX';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  assert.deepEqual(playerOptionIds(r), []);
  assert.deepEqual(playerOptionGroups(r), []);
  assert.match(r.elements.get('player-choice').innerHTML, /disabled.*No players match these filters/);
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /All players selected/);
  assert.match(r.elements.get('player-choice').innerHTML, /data-remove-player="henry"/);
  r.renderAdvancedFilters();
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['henry']);
  r.removePlayerFilter('henry');
  assert.deepEqual(r.visible(), [2, 3]);
  r.setAdvancedChoice('player', 'hunter');
  assert.deepEqual(r.visible(), [2]);
  assert.ok(!playerOptionIds(r).includes('q2-only'), 'incompatible players are hidden after a selection');
  r.setAdvancedChoice('player', 'q2-only');
  assert.deepEqual(r.visible(), [], 'AND matching remains strict even for an impossible combination');
  r.removePlayerFilter('q2-only');
  assert.deepEqual(r.visible(), [2]);
  r.removePlayerFilter('hunter');
  assert.ok(playerOptionIds(r).includes('q2-only'), 'removing selections restores newly compatible players');
});

test('the player picker distinguishes all selected from no compatible candidates', () => {
  const r = contextualPlayers();
  r.S.filter.offense = 'JAX';
  for (const id of ['hunter', 'lawrence', 'nflpro:202', 'smith']) r.setAdvancedChoice('player', id);
  assert.deepEqual(r.visible(), [2]);
  assert.deepEqual(playerOptionIds(r), []);
  assert.match(r.elements.get('player-choice').innerHTML, /disabled.*No players match these filters/);
  r.S.filter.qtr = '1';
  r.renderList();
  assert.match(r.elements.get('player-choice').innerHTML, /disabled.*All players selected/);
  r.removePlayerFilter('hunter');
  assert.deepEqual(playerOptionIds(r), ['hunter']);
  r.S.filter.qtr = '2';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  assert.deepEqual(playerOptionIds(r), []);
  assert.match(r.elements.get('player-choice').innerHTML, /disabled.*No players match these filters/);
  assert.match(r.elements.get('player-choice').innerHTML, /data-remove-player="nflpro:202"/);
});

test('automatic participation refresh updates scoped player options without clearing context or valid selected tags', async () => {
  const r = contextualPlayers();
  vm.runInContext('realign = renderInfo = setStatus = () => {};', r.context);
  r.S.game = { gameId: 'test', season: 2026 };
  r.S.filter.offense = 'JAX';
  r.setAdvancedChoice('player', 'smith');
  const incoming = structuredClone(r.S.plays);
  incoming[2].onField.defense.push({ sourceId: 'new-defender', name: 'New Ravens Defender', position: 'CB' });
  r.context.window.api = { getPlays: async () => ({ plays: incoming }) };
  await r.refreshParticipation(true);
  assert.ok(playerOptionIds(r).includes('nflpro:new-defender'));
  assert.equal(playerOptionCounts(r)['nflpro:new-defender'], 1);
  assert.equal(playerOptionCounts(r).lawrence, 2);
  assert.ok(!playerOptionIds(r).includes('henry'));
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['smith']);
  assert.equal(r.S.filter.offense, 'JAX');
  assert.deepEqual(r.visible(), [2, 3]);
});

test('on-field details order both sides and clearly distinguish depth-chart inference and reported eligibility', () => {
  const r = renderer();
  const play = r.S.plays[0];
  play.onField = {
    offense: [
      { id: '00-1', position: 'T', number: '76', name: 'Eligible OL', eligibleReceiver: true },
      { id: '00-2', position: 'G', name: 'Left Guard', positionInference: { position: 'LG', source: '<Chart & source>', asOf: '2026-11-05' } },
      { id: '00-3', position: 'QB', name: 'Quarterback' },
      { id: '00-4', position: 'WR', name: 'Receiver' }, { id: '00-5', position: 'TE', name: 'Tight End' },
    ],
    defense: [{ position: 'SS', name: 'Safety' }, { position: 'DE', name: 'End' }, { position: 'CB', name: 'Corner' }],
  };
  r.S.curPlay = 0;
  r.renderInfo();
  const html = r.elements.get('on-field-lists').innerHTML;
  const names = ['Receiver', 'Tight End', 'Eligible OL', 'Quarterback', 'Left Guard'];
  for (let i = 1; i < names.length; i++) assert.ok(html.indexOf(`${names[i - 1]}</li>`) < html.indexOf(`${names[i]}</li>`));
  assert.ok(html.indexOf('</span>End') < html.indexOf('</span>Corner'));
  assert.ok(html.indexOf('</span>Corner') < html.indexOf('</span>Safety'));
  assert.match(html, />LG\*<\/span>/);
  assert.match(html, /&lt;Chart &amp; source&gt;, 2026-11-05/);
  assert.match(html, /listed G/);
  assert.match(html, /not confirmed snap alignment/);
  assert.match(html, />OL-E<\/span>#76 Eligible OL/);
  assert.match(html, /extra lineman explicitly reported eligible/);
  assert.equal(play.onField.offense[1].position, 'G');
});

test('player tags require all selected IDs across either side, deduplicate picks, and remove only the chosen player', () => {
  const r = renderer();
  const first = { id: '00-1', name: 'First Player', position: 'WR' };
  const second = { sourceId: '202', name: 'Second Player', position: 'CB' };
  r.S.plays[0].onField = { offense: [first], defense: [second] };
  r.S.plays[2].onField = { offense: [first], defense: [] };
  r.S.plays[3].onField = { offense: [], defense: [second] };
  r.derivePlays();
  const mapping = Array.from(r.S.mapping);
  const weights = Array.from(r.S.plays, (p) => p.filmWeight);
  r.renderAdvancedFilters();
  r.setAdvancedChoice('player', '00-1');
  r.setAdvancedChoice('player', 'nflpro:202');
  r.setAdvancedChoice('player', '00-1');
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['00-1', 'nflpro:202']);
  assert.deepEqual(r.visible(), [0]);
  assert.match(r.elements.get('adv-filter-active').textContent, /2 active/);
  const html = r.elements.get('player-choice').innerHTML;
  assert.match(html, /Match all selected players/);
  assert.match(html, /data-remove-player="00-1"/);
  assert.match(html, /aria-label="Remove Second Player from on-field filter"/);
  assert.doesNotMatch(html, /<option value="00-1"/);
  assert.match(html, /All players selected/);
  r.S.filter.type = 'pass';
  r.S.filter.offense = 'BAL';
  r.renderList();
  assert.deepEqual(r.visible(), [0]);
  r.removePlayerFilter('00-1');
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['nflpro:202']);
  assert.deepEqual(r.visible(), [0, 3]);
  assert.match(r.elements.get('player-choice').innerHTML, /<option value="00-1"/);
  r.removePlayerFilter('nflpro:202');
  assert.equal(r.S.filter.choices.player, undefined);
  assert.deepEqual(r.visible(), [0, 3, 4]);
  assert.equal(r.elements.get('adv-filter-active').hidden, true);
  assert.deepEqual(Array.from(r.S.mapping), mapping);
  assert.deepEqual(Array.from(r.S.plays, (p) => p.filmWeight), weights);
});

test('player tags retain available selections across rerenders and discard unavailable players without clearing other filters', () => {
  const r = renderer();
  const first = { id: '00-1', name: '<First & Player>', position: 'WR' };
  const second = { id: '00-2', name: 'Second Player', position: 'TE' };
  r.S.plays[0].onField = { offense: [first, second], defense: [] };
  r.S.filter.choices = { player: ['00-1', '00-2'], down: '2' };
  r.S.plays[0].down = 2;
  r.renderAdvancedFilters();
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['00-1', '00-2']);
  assert.equal(r.S.filter.choices.down, '2');
  assert.match(r.elements.get('player-choice').innerHTML, /&lt;First &amp; Player&gt;/);
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /<First & Player>/);
  r.S.plays[0].onField.offense = [first];
  r.renderAdvancedFilters();
  assert.deepEqual(Array.from(r.S.filter.choices.player), ['00-1']);
  assert.equal(r.S.filter.choices.down, '2');
  delete r.S.plays[0].onField;
  r.renderAdvancedFilters();
  assert.equal(r.S.filter.choices.player, undefined);
  assert.equal(r.S.filter.choices.down, '2');
  assert.doesNotMatch(r.elements.get('player-choice').innerHTML, /data-remove-player/);
});

test('persistent participation indicator shows watching, imported counts, automatic updates, and warnings', () => {
  const r = renderer();
  r.S.game = { gameId: 'test' };
  r.S.settings.participationRoot = '/configured-import-folder';
  r.renderList();
  assert.equal(r.elements.get('participation-status').hidden, false);
  assert.match(r.elements.get('participation-summary').textContent, /no matching plays/);
  assert.match(r.elements.get('participation-notice').textContent, /No manual refresh needed/);
  r.S.plays[0].participation = { source: 'NFL Pro', status: 'complete' };
  r.S.plays[1].participation = { source: 'NFL Pro', status: 'partial' };
  r.S.participationNotice = 'Updated automatically at 11:03 AM.';
  r.renderList();
  assert.match(r.elements.get('participation-summary').textContent, /2 plays imported.*1 complete, 1 partial/);
  assert.match(r.elements.get('participation-notice').textContent, /Updated automatically/);
  r.S.filter.offense = 'BUF';
  r.renderList();
  assert.deepEqual(r.visible(), [2]);
  assert.match(r.elements.get('participation-summary').textContent, /2 plays imported/);
  r.S.participationWarning = 'One source play could not be matched.';
  r.renderList();
  assert.match(r.elements.get('participation-notice').textContent, /Data warning: One source play/);
  r.S.game = null;
  r.renderList();
  assert.equal(r.elements.get('participation-status').hidden, true);
  r.S.game = { gameId: 'another-game' };
  r.S.settings.participationRoot = '';
  r.S.plays.forEach((p) => { delete p.participation; });
  r.renderList();
  assert.equal(r.elements.get('participation-status').hidden, true);
});

test('automatic refresh distinguishes participation changes from unrelated folder events and preserves selection', async () => {
  const r = renderer();
  vm.runInContext('realign = renderInfo = setStatus = () => {};', r.context);
  r.S.game = { gameId: 'test', season: 2024 };
  r.S.settings.participationRoot = '/configured-import-folder';
  r.S.curPlay = 2;
  r.S.selected = new Set([1, 2]);
  const incoming = r.S.plays.map((p, i) => ({
    ...p, ...(i === 0 ? { participation: { source: 'NFL Pro', status: 'complete' } } : {}),
  })).reverse();
  r.context.window.api = { getPlays: async () => ({ plays: incoming }) };
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-summary').textContent, /1 play imported/);
  assert.match(r.elements.get('participation-notice').textContent, /Updated automatically at/);
  assert.equal(r.S.plays[r.S.curPlay].playId, 3);
  assert.deepEqual(Array.from(r.S.selected, (i) => r.S.plays[i].playId).sort(), [2, 3]);
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-notice').textContent, /Checked automatically at/);
  r.context.window.api.getPlays = async () => ({ plays: incoming.map(({ participation, ...p }) => p) });
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-summary').textContent, /no matching plays/);
  assert.match(r.elements.get('participation-notice').textContent, /Updated automatically at/);
  r.context.window.api.getPlays = async () => { throw new Error('Import folder unreadable'); };
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-notice').textContent, /Data warning: Import folder unreadable/);
});

test('a charting-only automatic import is reported as an update while participation and selected play remain unchanged', async () => {
  const r = renderer();
  vm.runInContext('realign = renderInfo = setStatus = () => {};', r.context);
  r.S.game = { gameId: 'test', season: 2026 };
  r.S.settings.participationRoot = '/configured-import-folder';
  r.S.curPlay = 2;
  r.S.selected = new Set([1, 2]);
  const incoming = r.S.plays.map((p, i) => i === 0 ? {
    ...p, charting: { pressure: false }, chartingSources: { pressure: 'NFL Pro / NGS' },
    nflProCharting: { values: { pressure: false }, provenance: {} },
  } : p);
  r.context.window.api = { getPlays: async () => ({ plays: incoming }) };
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-notice').textContent, /Updated automatically at/);
  assert.equal(r.S.plays[0].charting.pressure, false);
  assert.equal(r.S.plays[r.S.curPlay].playId, 3);
  assert.deepEqual(Array.from(r.S.selected), [1, 2]);
  await r.refreshParticipation(true);
  assert.match(r.elements.get('participation-notice').textContent, /Checked automatically at/);
});

test('single-play export names retain game numbering and selected-team possession through Share', async () => {
  const r = renderer();
  vm.runInContext(`
    clearTimeout = pause = toggleOverlay = renderThemeOptions = renderPositionOptions =
      updatePositionControls = selectTrimPlay = updateExportOptions = updateThemeControls =
      updateReportOptions = () => {};
    currentOverlayAppearance = () => ({});
    globalThis.openShare = openShare;
    globalThis.exportSelection = exportSelection;
  `, r.context);
  r.S.settings = { ...settings.DEFAULT_SETTINGS, defaultTeam: 'BUF' };
  r.S.sel.team = 'BAL';
  r.S.film = { path: '/film.mp4', info: { fps: 30 } };
  r.S.pairs = Array.from({ length: 5 }, () => ({
    sideline: { start: 1, end: 3 }, endzone: { start: 4, end: 6 },
  }));
  r.S.plays[2].defteam = 'BAL';
  r.S.plays[4].playType = 'punt';
  r.derivePlays();
  const el = (id) => r.context.document.getElementById(id);
  el('share-angle').value = 'sideline';
  el('share-clean').checked = true;
  const requests = [];
  r.context.window.api = { exportClips: async (request) => {
    requests.push(request);
    return { cancelled: true };
  } };
  for (const [index, possession] of [[2, 'D'], [3, 'O'], [4, 'ST']]) {
    r.S.selected = new Set([index]);
    r.S.visible = [index];
    r.S.plays[index].down = 2;
    r.S.plays[index].ydstogo = 7;
    r.S.plays[index].playId = 1000 + index;
    r.context.openShare();
    assert.equal(r.S.exportDraft.clips[0].playNumber, index + 1);
    el('share-report-format').value = 'none';
    await r.context.exportSelection();
    assert.equal(requests.at(-1)?.suggestedName, `BAL-${possession}-${index + 1}-2-7.mp4`);
    assert.equal('playNumber' in requests.at(-1).clips[0], false);
  }
});

test('hardware test results name the method in use and everything that was tried', () => {
  const r = renderer();
  const describe = (status) => JSON.parse(JSON.stringify(r.describeHardwareTest(status)));
  const quickSync = [3, 6].map((count) => ({ decoder: 'qsv', name: 'Intel Quick Sync', count, speed: count === 6 ? 1.88 : 1.6 }));
  const nvidia = { decoder: 'cuvid', name: 'NVIDIA NVDEC', problem: 'unavailable', detail: 'Cannot load nvcuvid.dll' };
  const faster = describe({ testedAt: '2026-12-30T18:00:00Z', choice: { decoder: 'qsv', count: 6 }, results: [...quickSync, nvidia] });
  assert.match(faster.text, /^Intel Quick Sync with the processor is 1\.9 times as fast as the processor alone\. Tested /);
  assert.deepEqual(faster.rows, [
    ['Processor only', '1.0 times'],
    ['Intel Quick Sync, 3 decoders', '1.6 times'],
    ['Intel Quick Sync, 6 decoders', '1.9 times · chosen'],
    ['NVIDIA NVDEC', 'Not available on this computer'],
  ]);
  const alone = describe({ testedAt: '2026-12-30T18:00:00Z', choice: { decoder: null, count: 0 }, results: [{ ...nvidia, problem: 'different' }] });
  assert.match(alone.text, /^The processor alone is fastest/);
  assert.deepEqual(alone.rows, [['Processor only', '1.0 times · chosen'], ['NVIDIA NVDEC', 'Not used: its frames differ from the processor’s']]);
  assert.match(describe({ startedAt: '2026-12-30T18:00:00Z' }).text, /never finished/);
  assert.match(describe({ testedAt: '2026-12-30T18:00:00Z', error: 'No sample' }).text, /failed.*No sample/);
  assert.match(describe({}).text, /tests this computer once/);
});

test('a running hardware test shows in the toolbar and gives way to newer messages', () => {
  const r = renderer();
  const el = (id) => r.context.document.getElementById(id);
  const quickSync = { decoder: 'qsv', name: 'Intel Quick Sync', count: 3, speed: 1.6 };
  const done = { testedAt: '2026-12-30T18:00:00Z', choice: { decoder: 'qsv', count: 3 }, results: [quickSync] };
  r.renderHardwareTest({ running: true });
  assert.match(el('status').textContent, /^Testing this computer/);
  assert.match(el('hardware-test-status').textContent, /10 to 20 seconds/);
  assert.equal(el('hardware-test-run').disabled, true);
  assert.equal(el('hardware-test-details').hidden, true);
  r.renderHardwareTest({ running: false, ...done });
  assert.equal(el('status').textContent, 'Fastest for film analysis: Intel Quick Sync');
  assert.equal(el('hardware-test-run').disabled, false);
  assert.match(el('hardware-test-results').innerHTML, /<td>Processor only<\/td>/);

  r.renderHardwareTest({ running: true });
  r.renderHardwareTest({ running: false, ...done, choice: { decoder: null, count: 0 } });
  assert.equal(el('status').textContent, '', 'nothing to report when nothing changes');

  r.renderHardwareTest({ running: true });
  el('status').textContent = 'Found 188 plays on film';
  r.renderHardwareTest({ running: false, ...done });
  assert.equal(el('status').textContent, 'Found 188 plays on film');
});

test('update notes render as text and automatic checks do not interrupt playback or another dialog', async () => {
  const r = renderer();
  const result = {
    status: 'available', currentVersion: '0.2.3', notify: true,
    release: { version: '0.2.4', notes: '<img src=x onerror=alert(1)> release notes' },
  };
  r.context.window.api = { checkUpdates: async () => result, dismissUpdate: async () => {} };
  r.context.document.querySelectorAll = () => [];
  r.renderUpdate(result);
  const modal = r.elements.get('updates') || r.context.document.getElementById('updates');
  modal.showModal = () => { modal.open = true; };
  modal.close = () => { modal.open = false; };
  assert.equal(r.elements.get('updates-notes').textContent, result.release.notes);
  assert.equal(r.elements.get('updates-notes').innerHTML, '');
  r.S.playing = true;
  await r.checkUpdates(true);
  assert.ok(!modal.open);
  assert.equal(r.elements.get('btn-update').hidden, false);
  r.S.playing = false;
  r.context.document.querySelectorAll = () => [{ hidden: false }];
  await r.checkUpdates(true);
  assert.ok(!modal.open);
  await r.checkUpdates(false);
  assert.equal(modal.open, true, 'manual checks may open over Settings');
  r.handleKeydown({ key: ' ', target: {} });
  assert.equal(r.S.playing, false, 'film shortcuts are blocked while the update dialog is open');
  await r.closeUpdate();
  assert.equal(modal.open, false);
});

test('cut-up editor keys edit, play and change plays without taking keys a field needs', () => {
  const r = renderer();
  const el = id => r.context.document.getElementById(id);
  el('settings').hidden = el('command-palette').hidden = true;
  el('share').hidden = el('share-advanced').hidden = el('highlight-editor').hidden = false;
  r.S.keymap = settings.buildKeymap(settings.DEFAULT_SETTINGS.shortcuts);
  r.S.settings = { jumpFrames: 10 };
  const done = [];
  Object.assign(r.context, { done });
  vm.runInContext(`
    cutup = { move: by => { done.push('play ' + by); return true; }, guideOpen: () => false };
    highlightEditor = { picking: () => false, reviewing: () => false, step: by => done.push('frame ' + by), pick: () => done.push('pick'),
      trimHere: at => done.push(at), nextCheck: () => done.push('check'), confirmCheck: () => done.push('yes') };
  `, r.context);
  el('highlight-play').click = () => done.push('toggle');
  let prevented = 0;
  const press = (target, key = ' ', more = {}) => {
    done.length = 0;
    r.handleKeydown({ target: { blur: () => done.push('blur'), ...target }, key, preventDefault() { prevented++; }, ...more });
    return [...done];
  };
  const page = { tagName: 'BODY' }, slider = { tagName: 'INPUT', type: 'range' }, number = { tagName: 'INPUT', type: 'number' };
  assert.deepEqual(['ArrowDown', 'ArrowUp', 'ArrowRight', 't', 'c', 'i', 'o'].flatMap(key => press(page, key)),
    ['play 1', 'play -1', 'frame 1', 'pick', 'check', 'start', 'end']);
  assert.deepEqual(press(page, 'ArrowLeft', { shiftKey: true }), ['frame -10']);
  assert.deepEqual([press(slider, 'ArrowDown'), press(slider, 'ArrowRight')], [['play 1'], []], 'a slider keeps left and right, but plays always change');
  assert.deepEqual(press({ ...slider, id: 'highlight-time' }, 'ArrowRight'), ['frame 1']);
  assert.deepEqual([press(number), press(number, 't')], [['toggle'], ['pick']], 'a number field does not swallow shortcuts');
  assert.deepEqual(press({ tagName: 'INPUT', type: 'color' }, 't'), ['pick'], 'nor does a color');
  prevented = 0;
  for (const [target, key] of [[number, '5'], [number, 'e'], [number, '.'], [number, 'ArrowUp'], [number, 'Backspace'],
    [{ tagName: 'INPUT', type: 'text' }, 't'], [{ tagName: 'TEXTAREA' }, ' '], [{ tagName: 'SELECT' }, 'ArrowDown'], [{ isContentEditable: true }, 't'],
    [{ tagName: 'INPUT', type: 'checkbox' }, ' '], [{ tagName: 'INPUT', type: 'color' }, ' ']]) {
    assert.deepEqual(press(target, key), [], `${target.type || target.tagName} keeps ${key}`);
  }
  assert.equal(prevented, 0);
  assert.deepEqual(press(number, 'Enter'), ['blur'], 'Enter finishes typing');
  assert.deepEqual(press({ tagName: 'BUTTON' }), ['toggle']);
  assert.equal(prevented, 1, 'so Space does not press a focused button as well');
  assert.deepEqual(press({ tagName: 'BUTTON' }, ' ', { repeat: true }), [], 'holding Space does not toggle repeatedly');
  vm.runInContext('highlightEditor.reviewing = () => true; highlightEditor.picking = () => true;', r.context);
  assert.deepEqual(press(page, 'Enter'), ['yes']);
  assert.deepEqual([press({ id: 'highlight-canvas' }, 'ArrowDown'), press({ id: 'highlight-canvas' }, 'Enter')], [[], []], 'the crosshair is aimed with the arrow keys');
  r.S.exporting = true;
  assert.deepEqual(press(page), []);
  r.S.exporting = false;
  el('share-advanced').hidden = true;
  assert.deepEqual(press(page), [], 'Quick export has no film to control');
  el('share-advanced').hidden = false;
  r.S.keymap = new Map([['P', 'playPause']]);
  assert.deepEqual([press(page), press(page, 'p')], [[], ['toggle']], 'changed shortcuts work here too');
});

test('Escape leaves one thing at a time, so it cannot close the editor by surprise', () => {
  const r = renderer();
  const el = id => r.context.document.getElementById(id);
  el('command-palette').hidden = true;
  el('share').hidden = el('share-advanced').hidden = false;
  const open = ['guide', 'crosshair'], closed = [];
  Object.assign(r.context, { open, closed });
  vm.runInContext(`
    const close = name => { const at = open.indexOf(name); if (at < 0) return false; open.splice(at, 1); closed.push(name); return true; };
    cutup = { guideOpen: () => open.includes('guide'), guide: () => close('guide') };
    highlightEditor = { dismiss: () => close('crosshair') };
    toggleOverlay = (id, show) => closed.push(id + ' ' + show);
  `, r.context);
  const field = { tagName: 'INPUT', type: 'text', blur() { closed.push('field'); r.context.document.activeElement = null; } };
  r.context.document.activeElement = field;
  for (let i = 0; i < 4; i++) r.handleKeydown({ target: field, key: 'Escape', preventDefault() {} });
  assert.deepEqual(closed, ['guide', 'crosshair', 'field', 'share false']);
  el('share-advanced').hidden = true;
  r.handleKeydown({ target: field, key: 'Escape', preventDefault() {} });
  assert.equal(closed.at(-1), 'share false', 'Quick export closes the same way, which also frees the film');
});

test('trims and rewinds survive closing and reopening the editor, but not different film', () => {
  const r = renderer();
  const el = id => r.context.document.getElementById(id);
  vm.runInContext(`
    pause = toggleOverlay = renderThemeOptions = renderPositionOptions = updatePositionControls = selectTrimPlay =
      updateExportOptions = updateThemeControls = updateReportOptions = () => {};
    globalThis.cut = { openShare, leaveShare, editedClip, clipSeconds, videoSeconds };
  `, r.context);
  r.S.settings = { ...settings.DEFAULT_SETTINGS, exportTrim: 0.5 };
  r.S.sel = { team: 'BAL', gameId: 'game' };
  el('share-angle').value = 'sideline';
  r.S.film = { path: '/film.mp4', size: 1, mtimeMs: 2, info: { fps: 30 } };
  r.S.pairs = Array.from({ length: 5 }, (_, i) => ({ sideline: { start: i * 20, end: i * 20 + 9 }, endzone: { start: i * 20 + 10, end: i * 20 + 19 } }));
  r.S.selected = new Set([1, 2, 3]);
  r.S.curPlay = 2;
  const { openShare, leaveShare, editedClip, clipSeconds } = r.context.cut;
  openShare('customize');
  assert.equal(el('share-advanced').hidden, false);
  assert.equal(r.S.exportDraft.current, 1, 'it opens on the play being watched');
  const before = editedClip();
  assert.deepEqual([before.trim, before.trimEnd, before.rewinds.length], [0.5, 0, 0]);
  Object.assign(before, { trim: 2, trimEnd: 1, trimEdited: true, rewinds: [{ id: 'a', at: 4, seconds: 1, speed: 2, color: 0 }] });
  const length = clipSeconds(before);
  assert.ok(Math.abs(length - (before.len - 3 + 1.5)) < 1 / 30, 'a rewind adds its own time and the replay');
  leaveShare();
  openShare('customize');
  assert.notEqual(editedClip(), before);
  assert.deepEqual([editedClip().trim, editedClip().trimEnd, editedClip().trimEdited, editedClip().rewinds.length], [2, 1, true, 1]);
  assert.equal(r.S.exportDraft.clips[0].trim, 0.5);
  leaveShare();
  r.S.settings.exportTrim = 1;
  openShare('customize');
  assert.deepEqual(Array.from(r.S.exportDraft.clips, clip => clip.trim), [1, 2, 1], 'a new default applies to every play that was not changed');
  el('share-angle').value = 'sideline';
  const once = r.context.cut.videoSeconds();
  el('share-angle').value = 'sideline-first';
  assert.equal(r.context.cut.videoSeconds(), once * 2, 'every play is in the video twice');
  const newer = { sideline: { points: [1, 2, 3] } };
  r.context.newer = newer;
  vm.runInContext("highlightEditor = { edited: () => newer, close() {}, select() {}, pause() {} };", r.context);
  openShare('quick');
  assert.equal(editedClip().highlights, newer, 'players changed since the last save are not read from it');
  leaveShare();
  r.S.film.size = 999;
  openShare('customize');
  assert.deepEqual([editedClip().trim, editedClip().rewinds.length], [1, 0]);
});

test('film setup occupies the empty viewer and becomes an optional panel after analysis', () => {
  const r = renderer();
  const el = (id) => r.context.document.getElementById(id);
  r.renderFilmSetup();
  assert.equal(el('film-setup').hidden, false);
  assert.equal(el('film-setup-toggle').hidden, true);
  assert.equal(el('film-setup-close').hidden, true);
  r.S.film = {};
  r.S.pairs = [{}];
  r.renderFilmSetup();
  assert.equal(el('film-setup').hidden, true);
  assert.equal(el('film-setup-toggle').hidden, false);
  r.S.filmSetupOpen = true;
  el('message').innerHTML = '<div>Choose the missing film.</div>';
  r.renderFilmSetup();
  assert.equal(el('film-setup').hidden, false);
  assert.equal(el('film-setup-close').hidden, false);
  assert.equal(el('message').hidden, true);
  assert.equal(el('film-setup-message').innerHTML, '<div>Choose the missing film.</div>');
  r.S.filmSetupOpen = false;
  r.S.analyzing = {};
  r.renderFilmSetup();
  assert.equal(el('film-setup').hidden, false, 'analysis progress stays in the viewer panel');
  assert.equal(el('film-setup-close').hidden, true);
  r.S.analyzing = false;
  r.renderFilmSetup();
  assert.equal(el('film-setup').hidden, true);
  assert.equal(el('message').hidden, false);
});

test('update errors remain visible, offer retry, and leave controls enabled', async () => {
  const r = renderer();
  r.context.window.api = { checkUpdates: async () => { throw new Error('Offline'); } };
  const modal = r.context.document.getElementById('updates');
  modal.showModal = () => { modal.open = true; };
  await r.checkUpdates();
  assert.equal(modal.open, true);
  assert.match(r.elements.get('updates-summary').textContent, /Offline/);
  assert.equal(r.elements.get('updates-retry').hidden, false);
  assert.equal(r.elements.get('updates-download').hidden, true);
  assert.equal(r.elements.get('check-updates').disabled, false);
  assert.equal(r.elements.get('updates-retry').disabled, false);
});

test('angle pop-outs require analyzed film and report a refused window without hiding the player', () => {
  const r = renderer();
  r.updateAngleButtons();
  assert.equal(r.elements.get('pop-a').disabled, true);
  assert.equal(r.elements.get('pop-b').disabled, true);
  r.popAngle('a');
  r.S.film = { url: 'file:///film.mp4' };
  r.updateAngleButtons();
  assert.equal(r.elements.get('pop-a').disabled, true);
  r.popAngle('b');
  r.S.pairs = [{}];
  r.updateAngleButtons();
  assert.equal(r.elements.get('pop-a').disabled, false);
  assert.equal(r.elements.get('pop-b').disabled, false);
  r.popAngle('a');
  assert.match(r.elements.get('message').innerHTML, /Could not open the angle window/);
  assert.equal(r.elements.get('pop-a').disabled, false);
});

test('renderer displays air yards without changing play indices, film mapping, or drive grouping', () => {
  const r = renderer();
  r.renderList();
  assert.deepEqual(r.visible(), [0, 1, 2, 3, 4]);
  assert.equal((r.elements.get('play-list').innerHTML.match(/class="drive-head"/g) || []).length, 3);
  const html = r.elements.get('play-list').innerHTML;
  assert.ok(html.includes('Air: 39 yd'));
  assert.ok(html.includes('Air: 0 yd'));
  assert.ok(html.includes('Air: -3 yd'));
  assert.equal((html.match(/Air:/g) || []).length, 4);
  r.S.filter.airMin = 0;
  r.renderList();
  assert.deepEqual(r.visible(), [0, 2, 4]);
  assert.deepEqual(r.S.mapping, [4, 3, 2, 1, 0]);
  assert.deepEqual(r.S.plays.map((p) => p.playId), [1, 2, 3, 4, 5]);
});

test('air-yard bounds are inclusive, optional, and distinguish missing yards from zero', () => {
  const r = renderer();
  for (const [min, max, expected] of [
    [null, null, [0, 1, 2, 3, 4]],
    [5, null, [0, 2]],
    [null, 5, [0, 3, 4]],
    [0, 5, [0, 4]],
    [0, 0, [4]],
    [-3, -3, [3]],
    [null, -1, [3]],
    [5, 39, [0, 2]],
    [5.1, 39, [2]],
    [40, null, []],
    [10, 5, []],
  ]) {
    r.S.filter.airMin = min;
    r.S.filter.airMax = max;
    r.renderList();
    assert.deepEqual(r.visible(), expected, `bounds ${min} to ${max}`);
  }
});

test('air-yard bounds combine with offense, play type, and search filters', () => {
  const r = renderer();
  r.S.filter.airMin = 0;
  r.S.filter.offense = 'BAL';
  r.renderList();
  assert.deepEqual(r.visible(), [0, 4]);
  r.S.filter.type = 'run';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  r.S.filter.type = 'pass';
  r.S.filter.text = 'not present';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  r.S.filter.text = 'pass';
  r.renderList();
  assert.deepEqual(r.visible(), [0, 4]);
});

test('navigation follows filtered rows, including hidden current plays and unavailable film', () => {
  const r = renderer();
  r.S.filter.airMin = 0;
  r.renderList();
  r.S.curPlay = 0;
  assert.equal(r.navPlay(1), true);
  assert.equal(r.S.curPlay, 2);
  assert.equal(r.navPlay(-1), true);
  assert.equal(r.S.curPlay, 0);
  assert.equal(r.navPlay(-1), false);
  r.S.curPlay = 4;
  assert.equal(r.navPlay(1), false);
  r.S.curPlay = 1;
  assert.equal(r.navPlay(-1), true);
  assert.equal(r.S.curPlay, 0);
  r.S.curPlay = 1;
  assert.equal(r.navPlay(1), true);
  assert.equal(r.S.curPlay, 2);
  r.S.filter.airMin = 5;
  r.renderList();
  r.S.curPlay = 4;
  assert.equal(r.navPlay(1), false);
  assert.equal(r.navPlay(-1), true);
  assert.equal(r.S.curPlay, 2);
  r.S.filter.airMin = 0;
  r.renderList();
  r.S.pairs = [{}, {}, {}, {}, {}];
  r.S.settings.skipNoFilm = true;
  r.S.mapping[2] = null;
  r.S.curPlay = 0;
  assert.equal(r.navPlay(1), true);
  assert.equal(r.S.curPlay, 4);
});

test('Shift-click ranges and exports retain the filtered game order', () => {
  const r = renderer();
  r.S.filter.airMin = 0;
  r.renderList();
  const selection = clipExport.selectionRange(r.S.visible, 0, 4);
  assert.deepEqual(Array.from(selection), [0, 2, 4]);
  assert.deepEqual(clipExport.selectedIndices(new Set(selection)), [0, 2, 4]);
});

test('yardage and distance bounds apply to scrimmage plays and combine with advanced select filters', () => {
  const r = renderer();
  const rows = [
    { play_type: 'run', rush: '1', yards_gained: '12', down: '1', ydstogo: '10' },
    { play_type: 'pass', pass: '1', yards_gained: '0', down: '3', ydstogo: '7' },
    { play_type: 'pass', pass: '1', yards_gained: '25', down: '3', ydstogo: '2' },
    { play_type: 'kickoff', yards_gained: '0' },
    { play_type: 'no_play', pass: '1', yards_gained: '0', down: '2', ydstogo: '15', penalty: '1' },
  ];
  r.S.plays = rows.map((row, i) => plays.normalizePlay({ play_id: String(i + 1), desc: 'play', yrdln: 'BAL 25', posteam: 'BAL', fixed_drive: '1', ...row }));
  advanced.attach(r.S.plays[0], { offense_personnel: '2 RB, 1 TE, 2 WR', defense_personnel: '4 DL, 3 LB, 4 DB' }, { qb_location: 'U', n_defense_box: '8', is_motion: 'TRUE' });
  advanced.attach(r.S.plays[1], { offense_personnel: '1 RB, 1 TE, 3 WR', defense_personnel: '4 DL, 1 LB, 6 DB', defense_coverage_type: 'COVER_3' }, { qb_location: 'S', n_defense_box: '6', is_motion: 'FALSE', n_pass_rushers: '5', n_blitzers: '1' });
  advanced.attach(r.S.plays[2], { offense_personnel: '1 RB, 1 TE, 3 WR', defense_personnel: '4 DL, 2 LB, 5 DB' }, { qb_location: 'S', n_defense_box: '6', is_motion: 'TRUE', n_pass_rushers: '4', n_blitzers: '0' });
  r.S.mapping = r.S.plays.map(() => null);
  r.derivePlays();
  r.renderAdvancedFilters();
  const filters = ['adv-situation', 'adv-presnap', 'adv-passing', 'adv-defense', 'adv-players']
    .map(id => r.elements.get(id).innerHTML).join('');
  for (const label of ['Down', 'Off. personnel', 'Def. package', 'Box count', 'Blitzers', 'Motion', 'Coverage']) assert.ok(filters.includes(`>${label}<`), label);
  assert.match(r.elements.get('adv-situation').innerHTML, />Down</);
  assert.match(r.elements.get('adv-presnap').innerHTML, />Off\. personnel</);
  assert.match(r.elements.get('adv-passing').innerHTML, />Pass rushers</);
  assert.match(r.elements.get('adv-defense').innerHTML, />Def\. package</);
  assert.ok(!filters.includes('>RPO<'), 'filters without data are hidden');
  assert.ok(filters.indexOf('>4-3<') < filters.indexOf('>Nickel<') && filters.indexOf('>Nickel<') < filters.indexOf('>Dime<'));
  assert.equal(r.elements.get('filter-presnap').hidden, false);
  assert.equal(r.elements.get('filter-passing').hidden, false);
  assert.equal(r.elements.get('filter-defense').hidden, false);
  assert.equal(r.elements.get('filter-players').hidden, true, 'empty groups are not shown');
  assert.equal(r.elements.get('adv-note').hidden, true);

  const visible = (patch) => {
    Object.assign(r.S.filter, { yardsMin: null, yardsMax: null, distMin: null, distMax: null, choices: {} }, patch);
    r.renderList();
    return r.visible();
  };
  assert.deepEqual(visible({}), [0, 1, 2, 3, 4]);
  assert.deepEqual(visible({ yardsMin: 0 }), [0, 1, 2], 'kickoffs and no-plays have no yards gained');
  assert.deepEqual(visible({ yardsMin: 10, yardsMax: 20 }), [0]);
  assert.deepEqual(visible({ distMax: 7 }), [1, 2]);
  assert.deepEqual(visible({ choices: { down: '3' } }), [1, 2]);
  assert.deepEqual(visible({ choices: { offPersonnel: '11' } }), [1, 2]);
  assert.deepEqual(visible({ choices: { defPackage: '4-3' } }), [0]);
  assert.deepEqual(visible({ choices: { box: '8+' } }), [0]);
  assert.deepEqual(visible({ choices: { box: '<=5' } }), []);
  assert.deepEqual(visible({ choices: { blitzers: '1+' } }), [1]);
  assert.deepEqual(visible({ choices: { motion: 'false' } }), [1]);
  assert.deepEqual(visible({ choices: { motion: 'true', offPersonnel: '11' } }), [2]);
  assert.deepEqual(visible({ yardsMin: 1, choices: { qbLocation: 'Shotgun' } }), [2]);
  assert.deepEqual(visible({ choices: { coverage: 'Cover 3' } }), [1]);
  r.S.filter.text = 'nickel';
  assert.deepEqual(visible({}), [2], 'search covers personnel tags');
  r.S.filter.text = '';

  assert.ok(r.elements.get('play-list').innerHTML.includes('11 v Nickel'));
  r.S.filter.choices = { rpo: 'true', coverage: 'Cover 3' };
  r.renderAdvancedFilters();
  assert.deepEqual({ ...r.S.filter.choices }, { coverage: 'Cover 3' }, 'selections unavailable in the loaded game are cleared');
});

test('export clips carry only the rewinds the trimmed range keeps, timed from the new start', () => {
  const r = renderer();
  const clip = { play: {}, file: '/film.mp4', aStart: 10, bStart: 30, len: 10, fps: 30, trim: 2, trimEnd: 3, trimEdited: true,
    rewinds: [
      { id: 'early', at: 1.5, seconds: 1, speed: 2, color: 0 },
      { id: 'late', at: 8.5, seconds: 1, speed: 2, color: 1 },
      { id: 'long', at: 4, seconds: 5, speed: 1, color: 2 },
    ] };
  r.S.exportDraft = { clips: [clip, { play: {}, file: '/film.mp4', aStart: 10, bStart: 30, len: 4, fps: 30, trim: 0, rewinds: [] }] };
  const [trimmed, plain] = r.trimmedExportClips();
  assert.equal(trimmed.aStart, 12);
  assert.deepEqual(JSON.parse(JSON.stringify(trimmed.rewinds)), [{ at: 2, seconds: 1.966667, speed: 1 }]);
  assert.equal('rewinds' in plain, false, 'clips without rewinds keep the plain export shape');
  assert.equal('trimEdited' in trimmed, false);
});

test('ball carrier/receiver filter matches involvement rather than on-field presence or mentions', () => {
  const r = renderer();
  const flowers = { id: '00-4', name: 'Zay Flowers', position: 'WR' };
  const credit = (i, role, id, name, flags = {}) => {
    const p = r.S.plays[i];
    p.names[role] = name;
    p.playerIds[role] = id;
    Object.assign(p.flags, flags);
  };
  r.S.sel.team = 'BAL';
  for (const p of r.S.plays) p.onField = { offense: [flowers], defense: [] };
  credit(0, 'receiver', '00-4', 'Z.Flowers', { complete_pass: true });
  credit(1, 'rusher', '00-4', 'Z.Flowers');
  credit(2, 'receiver', '00-9', 'K.Coleman', { complete_pass: true });
  credit(3, 'receiver', '00-4', 'Z.Flowers', { incomplete_pass: true });
  r.derivePlays();
  r.renderAdvancedFilters();
  const html = () => r.elements.get('ball-choice').innerHTML;
  assert.match(html(), /<option value="touch:00-4">Zay Flowers \(2 plays\)/);
  assert.ok(html().indexOf('Zay Flowers') < html().indexOf('K.Coleman'), 'analyzed team first');
  r.setAdvancedChoice('ballPlayer', 'touch:00-4');
  assert.deepEqual(r.visible(), [0, 1]);
  assert.match(html(), /Carries \(1\).*Catches \(1\).*Targets \(2\)/);
  assert.match(r.elements.get('active-filter-chips').innerHTML, /Touches: Zay Flowers/);
  for (const [role, expected] of [['carry', [1]], ['catch', [0]], ['target', [0, 3]]]) {
    r.setAdvancedChoice('ballRole', role);
    assert.deepEqual(r.visible(), expected, role);
  }
  r.S.filter.type = 'run';
  r.renderList();
  assert.deepEqual(r.visible(), []);
  assert.match(html(), /<option value="target:00-4" selected>Zay Flowers \(0 plays\)/, 'the selection stays visible with no matches');
  r.renderAdvancedFilters();
  assert.equal(r.S.filter.choices.ballPlayer, 'target:00-4');
  r.S.filter.type = 'all';
  r.setAdvancedChoice('ballPlayer', '');
  assert.equal(r.visible().length, 5);
  assert.match(html(), /<option value="target" selected>/, 'clearing the player keeps the involvement choice');
  r.clearAllFilters();
  assert.match(html(), /<option value="touch" selected>/);
});
