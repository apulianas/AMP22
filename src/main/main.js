'use strict';

const { app, BrowserWindow, ipcMain, dialog, net, shell, safeStorage, clipboard, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const media = require('./media');
const clipExport = require('./export');
const playReports = require('./reports');
const reportOptions = require('../shared/reports');
const { safeFilename, exportSequence } = require('../shared/export');
const { DataService } = require('./data');
const { CollegeData } = require('./college-data');
const { JsonStore } = require('./store');
const { UpdateService } = require('./updates');
const { HardwareTest, thisMachine } = require('./hardware-test');
const settingsMod = require('../shared/settings');
const schedule = require('../shared/schedule');
const films = require('../shared/films');
const teams = require('../shared/teams');
const { registerAnalysisExport } = require('./analysis');
const { registerAnalyticsAI } = require('./analytics-ai');
const { ClipAnalyst } = require('./tracking');

let win = null;
let data;
let collegeData;
let settingsStore;
let gamesStore;
let analysisDir;
let updates;
let hardwareTest;
let participationWatcher = null;
let participationTimer = null;
let participationWatchError = '';
const running = new Map(); // film path -> {controller, promise}
let exporting = null;
let lastExportPath = null;
const headshotLoads = new Set(); // Controllers of requests being answered or waiting their turn.
let headshotQueue = Promise.resolve();
let clipAnalyst = null;
let trackingJob = null;
const appIcon = path.join(__dirname, '..', 'renderer', 'assets', 'icon.png');
const headless = process.env.A22_HEADLESS === '1' && !!process.env.A22_DEV_SCRIPT;
// Development scripts would otherwise share the processor with it; A22_HW_DECODERS replaces its result.
const automaticHardwareTest = !process.env.A22_DEV_SCRIPT && !process.env.A22_HW_DECODERS;

function installApplicationMenu() {
  const action = (label, accelerator, name) => ({
    label, ...(accelerator ? { accelerator } : {}), click: () => {
      if (win && !win.isDestroyed()) win.webContents.send('app:menu-action', name);
    },
  });
  const settings = action('Settings…', 'CmdOrCtrl+,', 'settings');
  const template = [
    ...(process.platform === 'darwin' ? [{
      label: app.name,
      submenu: [{ role: 'about' }, { type: 'separator' }, settings, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
    }] : []),
    {
      label: 'File',
      submenu: [
        action('Open Film…', 'CmdOrCtrl+O', 'open-film'),
        action('Game library…', 'CmdOrCtrl+L', 'game-library'),
        { type: 'separator' },
        action('Edit cut-up…', 'CmdOrCtrl+E', 'edit-cutup'),
        action('Export clip…', 'CmdOrCtrl+Shift+E', 'export-clip'),
        { type: 'separator' },
        ...(process.platform === 'darwin' ? [] : [{ role: 'quit' }]),
      ],
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [action('Command palette…', 'CmdOrCtrl+K', 'command-palette'), { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [action('Keyboard shortcuts', null, 'help'), ...(process.platform === 'darwin' ? [] : [settings]), { type: 'separator' }, { label: 'AMP22 on GitHub', click: () => shell.openExternal('https://github.com/apulianas/AMP22') }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const angleUrl = pathToFileURL(path.join(__dirname, '..', 'renderer', 'angle.html')).href;
  win = new BrowserWindow({
    show: !headless,
    width: 1680,
    height: 980,
    minWidth: 1100,
    minHeight: 640,
    backgroundColor: '#0d1117',
    title: 'AMP22',
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      offscreen: headless,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === angleUrl) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          show: !headless,
          width: 1100,
          height: 700,
          minWidth: 480,
          minHeight: 300,
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          icon: appIcon,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,
            offscreen: headless,
          },
        },
      };
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (child) => {
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', (event, url) => {
      if (url !== angleUrl) event.preventDefault();
    });
  });
}

function getSettings() {
  return settingsMod.mergeSettings(settingsStore.get());
}

function watchParticipation() {
  participationWatcher?.close();
  participationWatcher = null;
  participationWatchError = '';
  clearTimeout(participationTimer);
  const folder = getSettings().participationRoot;
  if (!folder) return;
  try {
    participationWatcher = fs.watch(folder, (_event, filename) => {
      if (filename && !/^nflpro-.*\.csv$/i.test(String(filename))) return;
      clearTimeout(participationTimer);
      participationTimer = setTimeout(() => {
        if (win && !win.isDestroyed()) win.webContents.send('participation:changed');
      }, 750);
    });
    participationWatcher.on('error', (error) => {
      participationWatchError = `Automatic participation updates unavailable: ${error.message}`;
      participationWatcher?.close();
      participationWatcher = null;
      console.error('Participation folder watcher:', error.message);
      if (win && !win.isDestroyed()) win.webContents.send('participation:changed');
    });
  } catch (error) {
    participationWatchError = `Automatic participation updates unavailable: ${error.message}`;
    console.error('Participation folder watcher:', error.message);
  }
}

function analysisKey(file, st) {
  return crypto.createHash('sha1').update(`${path.resolve(file)}|${st.size}|${st.mtimeMs}`).digest('hex');
}

function readCachedAnalysis(file, st) {
  try {
    const a = JSON.parse(fs.readFileSync(path.join(analysisDir, analysisKey(file, st) + '.json'), 'utf8'));
    return a.version === media.ANALYSIS_VERSION ? a : null;
  } catch {
    return null;
  }
}

/** The hardware test's choice of decoders for a film, once the test is done. */
async function chosenDecoders({ signal, onWait }) {
  if (getSettings().filmDecoding === 'processor') return { count: 0 };
  if (automaticHardwareTest) {
    let cancel;
    const cancelled = new Promise((_resolve, reject) => {
      cancel = () => reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      signal.addEventListener('abort', cancel, { once: true });
    });
    const tested = hardwareTest.ensure();
    if (hardwareTest.status().running) onWait();
    await Promise.race([tested, cancelled]).finally(() => signal.removeEventListener('abort', cancel));
  }
  return hardwareTest.choice();
}

function listVideos(root, maxDepth = 4) {
  const out = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < maxDepth) walk(p, depth + 1);
      else if (e.isFile() && films.VIDEO_EXT.test(e.name)) out.push(path.relative(root, p));
    }
  };
  walk(root, 0);
  return out;
}

function registerIpc() {
  registerAnalysisExport({ ipcMain, dialog, app, getWindow: () => win, participationRoot: () => getSettings().participationRoot });
  registerAnalyticsAI({ ipcMain, app, getWindow: () => win, dialog, safeStorage, clipboard });
  ipcMain.handle('app:init', () => ({ settings: getSettings(), platform: process.platform, version: app.getVersion(), teams: teams.TEAMS }));
  ipcMain.handle('updates:check', (_e, automatic) => updates.check({ automatic: automatic === true }));
  ipcMain.handle('updates:dismiss', () => updates.dismiss());
  ipcMain.handle('updates:download', () => updates.openDownload());

  ipcMain.handle('hardware-test:status', () => hardwareTest.status());
  ipcMain.handle('hardware-test:run', async () => {
    if (running.size || exporting || trackingJob) throw new Error('Film is being analyzed or exported. Try again when it is done.');
    await hardwareTest.run();
    return hardwareTest.status();
  });

  ipcMain.handle('settings:save', (_e, s) => {
    if (typeof s?.participationRoot !== 'string') throw new Error('Invalid participation folder.');
    const previousFolder = getSettings().participationRoot;
    settingsStore.set(settingsMod.mergeSettings(s));
    if (previousFolder !== getSettings().participationRoot || (!participationWatcher && getSettings().participationRoot)) watchParticipation();
    return getSettings();
  });

  ipcMain.handle('schedule:get', async (_e, { force, league = 'nfl', season, team } = {}) => {
    if (league === 'college') return collegeData.loadSchedule({ force, season, team });
    if (league !== 'nfl') throw new Error('Invalid league.');
    const { games, warning } = await data.loadSchedule({ force });
    const def = schedule.defaultSelection(games, { team: getSettings().defaultTeam });
    return { games, defaultSelection: def, warning };
  });

  ipcMain.handle('pbp:get', async (_e, { season, gameId, force, forceSeason }) => {
    if (typeof gameId === 'string' && gameId.startsWith('cfb-')) return collegeData.loadGamePlays(season, gameId, { force, forceSeason });
    const def = data.games ? schedule.defaultSelection(data.games.list) : null;
    const result = await data.loadGamePlays(season, gameId, { force, current: !def || season >= def.season, participationRoot: getSettings().participationRoot });
    return { ...result, warning: [result.warning, participationWatchError].filter(Boolean).join(' ') };
  });
  ipcMain.handle('players:headshots', async (_e, ids) => {
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string' && /^[a-zA-Z0-9-]{1,32}$/.test(id))) {
      throw new Error('Invalid player IDs');
    }
    const controller = new AbortController(), unique = [...new Set(ids)];
    headshotLoads.add(controller);
    // One at a time: the info card and a followed player can ask for theirs together.
    const before = headshotQueue;
    let finished;
    headshotQueue = new Promise(resolve => { finished = resolve; });
    try {
      if (!unique.length) return [];
      await before;
      controller.signal.throwIfAborted();
      const directory = await data.loadPlayers({ signal: controller.signal });
      return await media.mapLimit(unique, 4, async (id) => {
        controller.signal.throwIfAborted();
        try {
          return await data.loadHeadshot(id, directory, { signal: controller.signal });
        } catch (e) {
          if (controller.signal.aborted) throw e;
          return { id, dataUrl: null, warning: e.message };
        }
      });
    } catch (e) {
      if (controller.signal.aborted) throw e;
      return unique.map((id) => ({ id, dataUrl: null, warning: e.message }));
    } finally {
      headshotLoads.delete(controller);
      before.then(finished);
    }
  });

  ipcMain.handle('game:get', (_e, gameId) => gamesStore.get()[gameId] || {});
  ipcMain.handle('game:save', (_e, gameId, patch) => {
    const all = gamesStore.get();
    all[gameId] = Object.assign({}, all[gameId] || {}, patch);
    gamesStore.set(all);
    return all[gameId];
  });

  ipcMain.handle('dialog:film', async (_e, { defaultPath } = {}) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Choose A22 film',
      defaultPath: defaultPath || getSettings().filmRoot || app.getPath('videos'),
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: ['mp4', 'm4v', 'mov', 'mkv'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('dialog:folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose film folder', properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:participation-folder', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Choose participation CSV folder', defaultPath: getSettings().participationRoot || app.getPath('downloads'),
      properties: ['openDirectory'],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('data:export', async (_e, request) => {
    reportOptions.validateReport(request, request?.plays?.length);
    if (request.format !== 'csv' || !request.plays.length || request.plays.length > 20000) throw new Error('Invalid analysis export (1-20,000 plays required).');
    const content = reportOptions.analysisCsv(request, request.layout);
    const r = await dialog.showSaveDialog(win, {
      title: 'Export play analysis CSV',
      defaultPath: path.join(app.getPath('downloads'), `AMP22-${request.plays[0].gameId || 'game'}-${request.layout}.csv`),
      filters: [{ name: 'CSV spreadsheet', extensions: ['csv'] }],
    });
    if (r.canceled) return { cancelled: true };
    const destination = /\.csv$/i.test(r.filePath) ? r.filePath : `${r.filePath}.csv`;
    // Analysis export must not replace its own participation input.
    if (getSettings().participationRoot && path.resolve(path.dirname(destination)) === path.resolve(getSettings().participationRoot) &&
        /^nflpro-/i.test(path.basename(destination))) throw new Error('Choose a filename outside the nflpro- import namespace.');
    await playReports.saveReport(destination, Buffer.from(content));
    return { path: destination };
  });

  ipcMain.handle('film:suggest', (_e, game) => {
    const root = getSettings().filmRoot;
    if (!root || !fs.existsSync(root)) return { ranked: [], auto: null };
    const { ranked, auto } = films.rankCandidates(listVideos(root), game);
    const abs = (p) => path.join(root, p);
    return { ranked: ranked.slice(0, 10).map((c) => ({ ...c, path: abs(c.path) })), auto: auto ? abs(auto) : null };
  });

  ipcMain.handle('film:library', (_e, games) => {
    if (!Array.isArray(games) || games.length > 32) throw new Error('Invalid game-library request.');
    const root = getSettings().filmRoot;
    const videos = root && fs.existsSync(root) ? listVideos(root) : [];
    return games.map((game) => {
      if (!game || typeof game.gameId !== 'string' || typeof game.team !== 'string') throw new Error('Invalid game-library entry.');
      const saved = gamesStore.get()[game.gameId] || {};
      const paths = saved.filmFormat === 'split'
        ? Object.values((saved.splitFilmPaths || {})[game.team] || {}).filter(Boolean)
        : [saved.filmPath].filter(Boolean);
      const candidates = root && videos.length && !game.gameId.startsWith('cfb-')
        ? films.rankCandidates(videos, { week: game.week, opponent: game.opponent, season: game.season, team: game.team }).ranked
        : [];
      const suggested = candidates[0] ? path.join(root, candidates[0].path) : null;
      const chosen = paths.length ? paths : suggested ? [suggested] : [];
      return {
        gameId: game.gameId,
        hasFilm: chosen.length > 0,
        suggested: !paths.length && !!suggested,
        filmNames: chosen.map((file) => path.basename(file)),
        analyzed: chosen.length > 0 && chosen.every((file) => {
          try { return !!readCachedAnalysis(file, fs.statSync(file)); } catch { return false; }
        }),
      };
    });
  });

  ipcMain.handle('film:open', async (_e, file) => {
    const st = fs.statSync(file);
    const cached = readCachedAnalysis(file, st);
    const info = cached ? cached.info : await media.probe(file);
    return { path: file, url: pathToFileURL(file).href, size: st.size, mtimeMs: st.mtimeMs, info, analysis: cached };
  });

  ipcMain.handle('film:analyze', async (e, { file, force, filmWeights, auto } = {}) => {
    if (filmWeights != null && (!Array.isArray(filmWeights) || filmWeights.length > 2000
      || !filmWeights.every((w) => typeof w === 'number' && w >= 0 && w <= 1))) {
      throw new Error('Invalid play-by-play weights for film analysis.');
    }
    const st = fs.statSync(file);
    if (!force) {
      const cached = readCachedAnalysis(file, st);
      if (cached) return cached;
    }
    if (running.has(file)) return running.get(file).promise;
    const controller = new AbortController();
    const sender = e.sender;
    const settings = getSettings();
    const automatic = auto === true || settings.cutMode !== 'manual';
    const onProgress = (p) => { if (!sender.isDestroyed()) sender.send('film:progress', { file, ...p }); };
    const promise = chosenDecoders({
      signal: controller.signal,
      onWait: () => onProgress({ phase: 'probe', fraction: 0, message: 'Finding this computer’s fastest decoder (once)' }),
    })
      .then((hardware) => media.analyzeFilm(file, {
        signal: controller.signal,
        cutThreshold: settings.cutThreshold,
        filmWeights: automatic ? filmWeights : null,
        hardware,
        onProgress,
      }))
      .then((a) => {
        fs.mkdirSync(analysisDir, { recursive: true });
        fs.writeFileSync(path.join(analysisDir, analysisKey(file, st) + '.json'), JSON.stringify(a));
        return a;
      })
      .finally(() => running.delete(file));
    running.set(file, { controller, promise });
    return promise;
  });

  ipcMain.handle('film:cancel', (_e, file) => {
    const r = running.get(file);
    if (r) r.controller.abort();
    return !!r;
  });

  ipcMain.handle('clips:preview', (_e, { file, time }) => media.previewFrame(file, time));
  // Work is often abandoned on purpose, when someone moves on to another play, so that is not an error.
  const unlessCancelled = (error) => {
    if (error.cancelled) return undefined;
    throw error;
  };
  ipcMain.handle('tracking:prepare', async (_e, clip, ahead) => {
    const preview = await clipAnalyst.prepare(clip, { ahead: ahead === true }).catch(unlessCancelled);
    return preview && { url: pathToFileURL(preview.path).href, offset: preview.offset };
  });
  ipcMain.handle('tracking:snap', (_e, cameras, wanted) => clipAnalyst.snap(cameras, { wanted: wanted === true }).catch(unlessCancelled));
  ipcMain.handle('tracking:locate', (_e, clip, time, point) => clipAnalyst.locate(clip, time, point).catch(unlessCancelled));
  ipcMain.handle('tracking:analyze', async (event, request) => {
    if (trackingJob) throw new Error('Player tracking is already running. Cancel it before starting another clip.');
    const controller = new AbortController();
    trackingJob = controller;
    try {
      return await clipAnalyst.track(request, {
        signal: controller.signal,
        onProgress: fraction => { if (!event.sender.isDestroyed()) event.sender.send('tracking:progress', fraction); },
      }).catch(unlessCancelled);
    } finally { trackingJob = null; }
  });
  ipcMain.handle('tracking:cancel', () => { trackingJob?.abort(); });
  ipcMain.handle('tracking:stop', () => clipAnalyst.stop());
  ipcMain.handle('tracking:release', () => clipAnalyst.release());

  ipcMain.handle('clips:export', async (e, request) => {
    if (exporting) throw new Error('A clip export is already in progress.');
    clipExport.validateRequest(request);
    const clipCount = exportSequence(request.clips, request.mode).length;
    if (request.report) reportOptions.validateReport(request.report, clipCount);
    const controller = new AbortController();
    exporting = controller;
    try {
      const result = await dialog.showSaveDialog(win, {
        title: 'Export selected plays',
        defaultPath: path.join(app.getPath('videos'), safeFilename(request.suggestedName || `AMP22-${request.clips.length}-plays-${request.mode}`)),
        filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
      });
      if (result.canceled || controller.signal.aborted) return { cancelled: true };
      const destination = /\.mp4$/i.test(result.filePath) ? result.filePath : result.filePath + '.mp4';
      const reportFile = request.report && request.report.format !== 'none'
        ? playReports.reportPath(destination, request.report.format) : null;
      if (reportFile && fs.existsSync(reportFile)) {
        const answer = await dialog.showMessageBox(win, {
          type: 'warning',
          message: `Replace ${path.basename(reportFile)}?`,
          detail: 'A play breakdown already exists alongside this video.',
          buttons: ['Cancel', 'Replace'],
          defaultId: 0,
          cancelId: 0,
        });
        if (answer.response !== 1 || controller.signal.aborted) return { cancelled: true };
      }
      if (reportFile) {
        const target = fs.existsSync(reportFile) ? await fs.promises.realpath(reportFile) : path.resolve(reportFile);
        for (const file of new Set(request.clips.map((clip) => clip.file || request.file))) {
          if (await fs.promises.realpath(file) === target) throw new Error('The play breakdown cannot replace an original film.');
        }
      }
      const report = reportFile ? await playReports.prepareReport(request.report, clipCount, { signal: controller.signal }) : null;
      const exported = await clipExport.exportClips(request, destination, {
        signal: controller.signal,
        onProgress: (progress) => { if (!e.sender.isDestroyed()) e.sender.send('clips:progress', progress); },
      });
      lastExportPath = exported.path;
      if (reportFile) {
        try {
          await playReports.saveReport(reportFile, report);
          exported.reportPath = reportFile;
        } catch (error) {
          exported.reportError = `Video saved, but the play breakdown could not be saved: ${error.message}`;
        }
      }
      return exported;
    } catch (error) {
      if (controller.signal.aborted) return { cancelled: true };
      throw error;
    } finally {
      exporting = null;
    }
  });
  ipcMain.handle('clips:cancel', () => {
    if (exporting) exporting.abort();
    for (const load of headshotLoads) load.abort();
  });
  ipcMain.handle('clips:reveal', () => {
    if (!lastExportPath) throw new Error('Export a clip before opening its folder.');
    fs.statSync(lastExportPath);
    shell.showItemInFolder(lastExportPath);
  });
}

app.setName('AMP22');
if (headless && process.platform === 'darwin') app.setActivationPolicy('prohibited');
// Keep the original profile so the rebrand retains settings, film links, and caches.
app.setPath('userData', process.env.A22_USER_DATA
  ? path.resolve(process.env.A22_USER_DATA)
  : path.join(app.getPath('appData'), 'A22 Film Tool'));

app.whenReady().then(async () => {
  installApplicationMenu();
  if (process.platform === 'darwin' && !app.isPackaged) app.dock.setIcon(appIcon);
  const ud = app.getPath('userData');
  data = new DataService(path.join(ud, 'cache'), (url, options) => net.fetch(url, options));
  collegeData = new CollegeData(data.cached.bind(data));
  settingsStore = new JsonStore(path.join(ud, 'settings.json'), {});
  if (!Object.hasOwn(settingsStore.get(), 'participationRoot')) {
    const participationRoot = app.getPath('downloads');
    settingsStore.set({ ...settingsStore.get(), participationRoot });
  }
  gamesStore = new JsonStore(path.join(ud, 'games.json'), {});
  analysisDir = path.join(ud, 'analysis');
  updates = new UpdateService({
    version: app.getVersion(),
    packaged: app.isPackaged,
    fetch: (url, options) => net.fetch(url, options),
    store: new JsonStore(path.join(ud, 'updates.json'), {}),
    openExternal: (url) => shell.openExternal(url),
  });
  // Macs come with their graphics hardware, so it does not tell them apart.
  const { gpuDevice } = process.platform === 'win32' ? await app.getGPUInfo('basic').catch(() => ({})) : {};
  hardwareTest = new HardwareTest({
    machine: thisMachine(gpuDevice),
    store: new JsonStore(path.join(ud, 'hardware-test.json'), {}),
    onChange: (status) => { if (win && !win.isDestroyed()) win.webContents.send('hardware-test:changed', status); },
  });
  clipAnalyst = new ClipAnalyst({ folder: app.getPath('temp') });
  ClipAnalyst.sweep(app.getPath('temp'));
  registerIpc();
  createWindow();
  if (automaticHardwareTest) {
    // Opening AMP22 uses the processor too, so give it a moment. An analysis started before that runs the test itself.
    win.webContents.once('did-finish-load', () => setTimeout(() => {
      if (!running.size && getSettings().filmDecoding !== 'processor') hardwareTest.ensure();
    }, 4000));
  }
  watchParticipation();
  if (process.env.A22_DEV_SCRIPT) {
    Promise.resolve()
      .then(() => require(path.resolve(process.env.A22_DEV_SCRIPT))({ app, win, analysisDir }))
      .catch((err) => { console.error(err); app.exit(1); });
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  trackingJob?.abort();
  for (const r of running.values()) r.controller.abort();
  if (exporting) exporting.abort();
  for (const load of headshotLoads) load.abort();
  if (process.platform !== 'darwin') app.quit();
  else clipAnalyst?.release();
});
app.on('before-quit', () => {
  trackingJob?.abort();
  clipAnalyst?.abandon();
  hardwareTest?.stop();
  participationWatcher?.close();
  clearTimeout(participationTimer);
});
