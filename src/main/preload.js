'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  checkUpdates: (automatic = false) => ipcRenderer.invoke('updates:check', automatic),
  dismissUpdate: () => ipcRenderer.invoke('updates:dismiss'),
  downloadUpdate: () => ipcRenderer.invoke('updates:download'),
  hardwareTest: () => ipcRenderer.invoke('hardware-test:status'),
  runHardwareTest: () => ipcRenderer.invoke('hardware-test:run'),
  onHardwareTest: (cb) => {
    const h = (_e, status) => cb(status);
    ipcRenderer.on('hardware-test:changed', h);
    return () => ipcRenderer.removeListener('hardware-test:changed', h);
  },
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  getSchedule: (opts) => ipcRenderer.invoke('schedule:get', opts),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  getPlays: (opts) => ipcRenderer.invoke('pbp:get', opts),
  getHeadshots: (ids) => ipcRenderer.invoke('players:headshots', ids),
  getGame: (gameId) => ipcRenderer.invoke('game:get', gameId),
  saveGame: (gameId, patch) => ipcRenderer.invoke('game:save', gameId, patch),
  chooseFilm: (opts) => ipcRenderer.invoke('dialog:film', opts),
  chooseFolder: () => ipcRenderer.invoke('dialog:folder'),
  chooseParticipationFolder: () => ipcRenderer.invoke('dialog:participation-folder'),
  exportData: (request) => ipcRenderer.invoke('data:export', request),
  exportAnalysis: (request) => ipcRenderer.invoke('analysis:export', request),
  discoverAnalysisAI: () => ipcRenderer.invoke('analysis-ai:discover'),
  planAnalysisQuestion: (request) => ipcRenderer.invoke('analysis-ai:plan', request),
  cancelAnalysisQuestion: () => ipcRenderer.invoke('analysis-ai:cancel'),
  cloudAIStatus: () => ipcRenderer.invoke('analysis-ai:cloud-status'),
  saveCloudAI: (request) => ipcRenderer.invoke('analysis-ai:cloud-save', request),
  disconnectCloudAI: (provider) => ipcRenderer.invoke('analysis-ai:cloud-disconnect', provider),
  checkCloudAI: (provider) => ipcRenderer.invoke('analysis-ai:cloud-check', provider),
  shareAnalysisContext: (request) => ipcRenderer.invoke('analysis-ai:handoff', request),
  onParticipationChanged: (cb) => {
    const h = () => cb();
    ipcRenderer.on('participation:changed', h);
    return () => ipcRenderer.removeListener('participation:changed', h);
  },
  onMenuAction: (cb) => {
    const h = (_e, action) => cb(action);
    ipcRenderer.on('app:menu-action', h);
    return () => ipcRenderer.removeListener('app:menu-action', h);
  },
  suggestFilm: (game) => ipcRenderer.invoke('film:suggest', game),
  getFilmLibrary: (games) => ipcRenderer.invoke('film:library', games),
  openFilm: (file) => ipcRenderer.invoke('film:open', file),
  analyzeFilm: (file, force, { filmWeights, auto } = {}) => ipcRenderer.invoke('film:analyze', { file, force, filmWeights, auto }),
  cancelAnalysis: (file) => ipcRenderer.invoke('film:cancel', file),
  exportClips: (request) => ipcRenderer.invoke('clips:export', request),
  previewFrame: (file, time) => ipcRenderer.invoke('clips:preview', { file, time }),
  prepareClip: (clip, ahead = false) => ipcRenderer.invoke('tracking:prepare', clip, ahead),
  findSnap: (cameras, wanted = false) => ipcRenderer.invoke('tracking:snap', cameras, wanted),
  locatePlayer: (clip, time, point) => ipcRenderer.invoke('tracking:locate', clip, time, point),
  trackPlayer: (request) => ipcRenderer.invoke('tracking:analyze', request),
  cancelTracking: () => ipcRenderer.invoke('tracking:cancel'),
  stopPreparingClips: () => ipcRenderer.invoke('tracking:stop'),
  releaseClips: () => ipcRenderer.invoke('tracking:release'),
  onTrackingProgress: (cb) => {
    const h = (_e, fraction) => cb(fraction);
    ipcRenderer.on('tracking:progress', h);
    return () => ipcRenderer.removeListener('tracking:progress', h);
  },
  cancelExport: () => ipcRenderer.invoke('clips:cancel'),
  revealExport: () => ipcRenderer.invoke('clips:reveal'),
  onExportProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('clips:progress', h);
    return () => ipcRenderer.removeListener('clips:progress', h);
  },
  onProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('film:progress', h);
    return () => ipcRenderer.removeListener('film:progress', h);
  },
});
