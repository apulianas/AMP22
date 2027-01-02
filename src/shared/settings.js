(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const mod = factory(node ? require('./reports') : root.A22.reports, node ? require('./export') : root.A22.clipExport, node ? require('./overlay') : root.A22.overlay, node ? require('./filter-presets') : root.A22.filterPresets, node ? require('./tracking') : root.A22.tracking);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.A22 = root.A22 || {}).settings = mod;
})(typeof self !== 'undefined' ? self : this, function (reports, clipExport, overlay, filterPresets, tracking) {
  'use strict';

  const ACTIONS = [
    { id: 'playPause', label: 'Play / pause', keys: ['Space', 'K'] },
    { id: 'frameForward', label: 'Forward 1 frame', keys: ['ArrowRight', '.'] },
    { id: 'frameBack', label: 'Back 1 frame', keys: ['ArrowLeft', ','] },
    { id: 'jumpForward', label: 'Forward N frames', keys: ['Shift+ArrowRight'] },
    { id: 'jumpBack', label: 'Back N frames', keys: ['Shift+ArrowLeft'] },
    { id: 'nextPlay', label: 'Next play', keys: ['ArrowDown', 'N'] },
    { id: 'prevPlay', label: 'Previous play', keys: ['ArrowUp', 'P'] },
    { id: 'restartPlay', label: 'Restart play', keys: ['R', 'Home'] },
    { id: 'cycleSpeed', label: 'Cycle slow-motion speed', keys: ['S'] },
    { id: 'toggleEnd', label: 'Toggle end-of-play behaviour (stop / auto-advance / loop)', keys: ['E'] },
    { id: 'nudgeBack', label: 'Sync: end zone 1 frame earlier', keys: ['['] },
    { id: 'nudgeForward', label: 'Sync: end zone 1 frame later', keys: [']'] },
    { id: 'nudgeReset', label: 'Sync: reset offset', keys: ['\\'] },
    { id: 'nextClip', label: 'Browse film: next clip pair', keys: ['Shift+ArrowDown'] },
    { id: 'prevClip', label: 'Browse film: previous clip pair', keys: ['Shift+ArrowUp'] },
    { id: 'linkClip', label: 'Fix: link shown clip to selected play', keys: ['Shift+L'] },
    { id: 'markNoFilm', label: 'Fix: mark selected play as no film', keys: ['Shift+X'] },
    { id: 'clearFix', label: 'Fix: clear correction on selected play', keys: ['Shift+C'] },
    { id: 'markSnap', label: 'Mark the snap at this frame', keys: ['M'] },
    { id: 'cutPick', label: 'Cut-up editor: pick the player to follow', keys: ['T'] },
    { id: 'cutCheck', label: 'Cut-up editor: next place to check', keys: ['C'] },
    { id: 'cutStart', label: 'Cut-up editor: start the clip at this frame', keys: ['I'] },
    { id: 'cutEnd', label: 'Cut-up editor: end the clip at this frame', keys: ['O'] },
    { id: 'cutRewind', label: 'Cut-up editor: add a rewind', keys: ['B'] },
    { id: 'cutCamera', label: 'Cut-up editor: switch camera', keys: ['A'] },
    { id: 'search', label: 'Search plays', keys: ['/'] },
    { id: 'help', label: 'Show / hide shortcuts', keys: ['?'] },
    { id: 'commandPalette', label: 'Search games and actions', keys: ['Meta+K', 'Ctrl+K'] },
  ];

  const DEFAULT_SETTINGS = {
    jumpFrames: 10,
    endOfPlay: 'stop', // 'stop' | 'advance' | 'loop'
    speeds: [1, 0.5, 0.25],
    defaultTeam: 'BAL',
    uiTheme: 'dark',
    textScale: 1,
    sidebarWidth: 380,
    playerFilterSort: 'name',
    filterPresets: [],
    filmRoot: '',
    participationRoot: '',
    autoAnalyze: true,
    filmDecoding: 'auto', // 'auto' uses what the hardware test found fastest; 'processor' never uses graphics hardware
    cutMode: 'auto', // 'auto' matches cut sensitivity to the play-by-play; 'manual' uses cutThreshold
    cutThreshold: 0.1,
    skipNoFilm: true,
    exportTrim: 0,
    exportLearnDuration: true,
    exportDurations: [],
    snapLearning: true,
    snapSamples: [],
    overlaySeconds: 3,
    overlayPosition: { preset: 'original' },
    overlayLocations: [],
    overlayTheme: null,
    overlayThemes: [],
    overlayOpacity: overlay.DEFAULT_OPACITY,
    highlightDefaults: tracking.defaults(),
    playReport: reports.mergeOptions(),
    keyPlays: {
      turnovers: true,
      scores: true,
      runYards: 10,
      passYards: 20,
      sacks: false,
      fourthDownConversions: true,
      lossYards: 3,
    },
    shortcuts: Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys.slice()])),
  };

  function mergeSettings(saved) {
    const s = saved || {};
    const out = Object.assign({}, DEFAULT_SETTINGS, s);
    out.keyPlays = Object.assign({}, DEFAULT_SETTINGS.keyPlays, s.keyPlays || {});
    out.playReport = reports.mergeOptions(s.playReport);
    out.filterPresets = filterPresets.savedPresets(s.filterPresets);
    out.exportDurations = clipExport.durationHistory(s.exportDurations);
    out.exportLearnDuration = typeof s.exportLearnDuration === 'boolean' ? s.exportLearnDuration : true;
    out.snapSamples = tracking.snapSamples(s.snapSamples);
    out.snapLearning = typeof s.snapLearning === 'boolean' ? s.snapLearning : true;
    out.highlightDefaults = tracking.defaults(s.highlightDefaults || {});
    try { out.overlayTheme = s.overlayTheme == null ? null : overlay.theme(s.overlayTheme); }
    catch { out.overlayTheme = null; }
    try { out.overlayOpacity = overlay.opacity(out.overlayOpacity); }
    catch { out.overlayOpacity = overlay.DEFAULT_OPACITY; }
    out.overlayThemes = [];
    for (const item of Array.isArray(s.overlayThemes) ? s.overlayThemes : []) {
      if (typeof item?.name !== 'string' || !item.name.trim() || item.name.trim().length > 60 ||
          out.overlayThemes.some((saved) => saved.name === item.name.trim())) continue;
      try { out.overlayThemes.push({ name: item.name.trim(), ...overlay.theme(item) }); }
      catch { /* Ignore malformed saved preferences. */ }
    }
    try { out.overlayPosition = clipExport.overlayPosition(s.overlayPosition); }
    catch { out.overlayPosition = { preset: 'original' }; }
    out.overlayLocations = [];
    for (const location of Array.isArray(s.overlayLocations) ? s.overlayLocations : []) {
      if (typeof location?.name !== 'string' || !location.name.trim() || location.name.trim().length > 60 ||
          out.overlayLocations.some((item) => item.name === location.name.trim())) continue;
      try {
        out.overlayLocations.push({ name: location.name.trim(), position: clipExport.overlayPosition(location.position) });
      } catch { /* Ignore malformed saved preferences. */ }
    }
    for (const key of ['exportTrim', 'overlaySeconds']) {
      if (!Number.isFinite(out[key]) || out[key] < 0) out[key] = DEFAULT_SETTINGS[key];
    }
    out.shortcuts = {};
    const taken = new Set(ACTIONS.flatMap((a) => Array.isArray(s.shortcuts?.[a.id]) ? s.shortcuts[a.id] : []));
    for (const a of ACTIONS) {
      const v = s.shortcuts && s.shortcuts[a.id];
      // Actions added since these were saved must not take over keys already given to something else.
      out.shortcuts[a.id] = Array.isArray(v) ? v.slice() : a.keys.filter((key) => !taken.has(key));
    }
    const jf = Math.round(Number(out.jumpFrames));
    out.jumpFrames = jf >= 1 && jf <= 600 ? jf : DEFAULT_SETTINGS.jumpFrames;
    if (!['stop', 'advance', 'loop'].includes(out.endOfPlay)) out.endOfPlay = 'stop';
    if (!['auto', 'manual'].includes(out.cutMode)) out.cutMode = DEFAULT_SETTINGS.cutMode;
    if (!['auto', 'processor'].includes(out.filmDecoding)) out.filmDecoding = DEFAULT_SETTINGS.filmDecoding;
    const cut = Number(out.cutThreshold);
    out.cutThreshold = Number.isFinite(cut) && cut >= 0.03 && cut <= 0.5 ? cut : DEFAULT_SETTINGS.cutThreshold;
    if (!['name', 'plays', 'position'].includes(out.playerFilterSort)) out.playerFilterSort = DEFAULT_SETTINGS.playerFilterSort;
    if (!['dark', 'light', 'system'].includes(out.uiTheme)) out.uiTheme = DEFAULT_SETTINGS.uiTheme;
    const textScale = Number(out.textScale);
    out.textScale = Number.isFinite(textScale) && textScale >= 0.9 && textScale <= 1.25 ? textScale : DEFAULT_SETTINGS.textScale;
    const sidebarWidth = Math.round(Number(out.sidebarWidth));
    out.sidebarWidth = Number.isFinite(sidebarWidth) && sidebarWidth >= 300 && sidebarWidth <= 560 ? sidebarWidth : DEFAULT_SETTINGS.sidebarWidth;
    if (!Array.isArray(out.speeds) || !out.speeds.length || out.speeds.some((x) => !(x > 0 && x <= 4))) out.speeds = DEFAULT_SETTINGS.speeds.slice();
    return out;
  }

  /** Converts a KeyboardEvent to a combo string like "Shift+ArrowRight", "K", "[" or "?". */
  function comboFromEvent(e) {
    let key = e.key;
    if (key === ' ' || key === 'Spacebar') key = 'Space';
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Dead', 'Unidentified'].includes(key)) return null;
    const single = key.length === 1;
    const letter = single && /[a-z]/i.test(key);
    if (single) key = key.toUpperCase();
    const parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.metaKey) parts.push('Meta');
    if (e.shiftKey && (letter || !single)) parts.push('Shift');
    parts.push(key);
    return parts.join('+');
  }

  const PRETTY = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', Meta: '⌘' };
  function keyLabel(combo) {
    return combo.split('+').map((p) => PRETTY[p] || p).join(' + ');
  }

  function buildKeymap(shortcuts) {
    const map = new Map();
    for (const [id, keys] of Object.entries(shortcuts)) for (const k of keys) map.set(k, id);
    return map;
  }

  return { ACTIONS, DEFAULT_SETTINGS, mergeSettings, comboFromEvent, keyLabel, buildKeymap };
});
