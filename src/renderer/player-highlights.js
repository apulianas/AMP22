/* global A22 */
(function () {
  'use strict';
  const T = A22.tracking;
  const $ = id => document.getElementById(`highlight-${id}`);

  function graphic(track, appearance, width, photo) {
    const radius = width * track.radius;
    const label = track.showName && track.name;
    const hasPhoto = track.showPhoto && photo;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(Math.max(radius * 2 + 8, label || hasPhoto ? width * 0.21 : 0));
    const labelHeight = label || hasPhoto ? Math.round(width * 0.0375) : 0;
    canvas.height = Math.ceil(radius * 2 + 8 + labelHeight);
    const ctx = canvas.getContext('2d');
    const anchorX = canvas.width / 2, anchorY = canvas.height - radius - 4;
    ctx.beginPath();
    ctx.arc(anchorX, anchorY, radius, 0, Math.PI * 2);
    ctx.fillStyle = appearance.accent;
    ctx.globalAlpha = 0.18 * appearance.opacity;
    ctx.fill();
    ctx.globalAlpha = Math.max(0.35, appearance.opacity);
    ctx.strokeStyle = appearance.text;
    ctx.lineWidth = Math.max(4, width / 240);
    ctx.stroke();
    ctx.strokeStyle = appearance.accent;
    ctx.lineWidth = Math.max(2, width / 480);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (labelHeight) {
      ctx.fillStyle = appearance.background;
      ctx.globalAlpha = appearance.opacity;
      ctx.fillRect(0, 0, canvas.width, labelHeight);
      ctx.globalAlpha = 1;
      if (hasPhoto) ctx.drawImage(photo, 0, 0, labelHeight, labelHeight);
      if (label) {
        ctx.font = `bold ${Math.round(width * 0.014)}px sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = appearance.text;
        ctx.strokeStyle = appearance.outline;
        ctx.lineWidth = 2;
        const left = hasPhoto ? labelHeight + 5 : 8;
        ctx.strokeText(track.name, left, labelHeight / 2, canvas.width - left - 8);
        ctx.fillText(track.name, left, labelHeight / 2, canvas.width - left - 8);
      }
    }
    return { canvas, anchorX, anchorY };
  }

  A22.createHighlightEditor = function (options) {
    const canvas = $('canvas');
    let clip = null, angle = 'sideline', viewports = null;
    // Players being followed or waiting their turn: one request each, as { clip, angle, value, progress }.
    const jobs = new Map();
    let running = null, analysisQueue = Promise.resolve();
    let saving = Promise.resolve(), snapSaving = false, preparing = null, confirming = false;
    let reviewing = null, hinted = '', fading = null;
    let preparations = 0, photoRevision = 0, themeChoices = [], themeSaving = false, playerChoices = [];
    const saveErrors = new Map(), saveKey = value => value.highlightKey || value;
    // What is on the plays edited since launch. Opening a play again continues with the same object, so that work
    // still going on, or not saved yet, is never replaced by an older copy.
    const edited = new Map();
    const unsearched = new WeakSet(); // Plays whose film could not be searched for the snap.
    const photos = new Map(), graphics = new WeakMap(), undo = new WeakMap();
    const faces = new WeakMap(); // Players up close when they were picked, to compare with later frames.

    const player = A22.createClipPlayer({
      elements: { sideline: $('film-sideline'), sidelineQuick: $('quick-sideline'), endzone: $('film-endzone'), endzoneQuick: $('quick-endzone') },
      draw,
      onState: syncPlayback,
      onEnd: () => options.onEnd?.(),
      onError: error => say(`This film could not be shown${error?.message ? `: ${error.message}` : '.'}`, true),
    });
    const base = (camera = angle, of = clip) => camera === 'sideline' ? of.aStart : of.bStart;
    const other = () => angle === 'sideline' ? 'endzone' : 'sideline';
    const track = () => clip?.highlights?.[angle];
    const start = () => base() + clip.trim, end = () => base() + clip.len - (clip.trimEnd ?? 0);
    const time = () => base() + player.position;
    const retained = () => !!clip && player.position >= clip.trim - 1e-6 && player.position < clip.len - (clip.trimEnd ?? 0);
    const following = () => jobs.has(track());
    /** Places to check in one camera, leaving out film that is trimmed away. */
    function checks(camera = angle, of = clip) {
      const from = base(camera, of) + of.trim, to = base(camera, of) + of.len - (of.trimEnd ?? 0);
      return (of.highlights?.[camera]?.checks || []).filter(check => check.t >= from && check.t < to);
    }
    const at = ratio => String(Math.max(0, Math.min(1, ratio)));

    /** The film a request is about: the whole play, or a minute of it around `near` if it is longer than that. */
    function request(of, camera, near = 0) {
      const from = Math.max(0, Math.min(of.len - T.MAX_SECONDS, near - 10));
      return { file: of.file, start: base(camera, of) + from, len: Math.min(T.MAX_SECONDS, of.len), angle: camera };
    }

    const picker = A22.createPlayerPicker({
      film: canvas, overlay: $('reticle'),
      viewportAt(x, y) {
        for (const [name, box] of Object.entries(viewports || {})) {
          if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return { name, box };
        }
        return null;
      },
      pictures: () => player.pictures,
      locate: (camera, point) => window.api.locatePlayer(request(clip, camera, player.position), base(camera) + player.position, point),
      pick, onChange: syncPicking,
    });
    const rewindTimeline = A22.createRewindTimeline({
      clip: () => clip,
      locked: () => !!options.isExporting?.(),
      ready: () => player.ready,
      pause: () => player.pause(),
      playhead: () => player.position,
      say,
      changed: () => { player.pause(); options.onRewind?.(clip); draw(); },
    });

    function say(message, error = false) {
      clearTimeout(fading);
      $('status').textContent = message;
      $('status').classList.toggle('error', error);
      if (message && !error) fading = setTimeout(() => { $('status').textContent = ''; }, 7000);
    }
    function settled() {
      if (player.ready) return true;
      say('One moment, this frame is still loading.', true);
      return false;
    }
    function syncJobs() {
      showProgress();
      options.onBusy(jobs.size > 0);
    }
    function persist(current = clip) {
      const value = structuredClone(current.highlights);
      edited.set(saveKey(current), current.highlights);
      saving = saving.then(() => options.save(current, value)).then(() => {
        saveErrors.delete(saveKey(current));
      }).catch(error => { saveErrors.set(saveKey(current), error); say(`This player could not be saved: ${error.message}`, true); });
      options.onEdit?.(current);
      return saving;
    }
    function ensureTrack(camera = angle) {
      if (!clip.highlights?.[camera]) {
        clip.highlights ||= {};
        const marked = options.getSnap?.(clip);
        clip.highlights[camera] = { ...T.defaults(options.defaults()), name: '', id: null, points: [],
          snap: marked?.confirmed ? base(camera) + marked.time : null };
      }
      return clip.highlights[camera];
    }

    /* Picking and following */

    function togglePicking() {
      if (picker.active) { picker.stop(); return; }
      if (!clip || options.isExporting?.()) return;
      player.pause();
      options.openPlayer?.();
      if (options.isClean()) { say('Plain film is on. Turn it off to show a player.', true); return; }
      picker.start();
    }
    function syncPicking(active) {
      for (const id of ['pick', 'pick-first', 'fix']) $(id).setAttribute('aria-pressed', String(active));
      syncReview();
      syncHint();
    }
    async function pick(camera, point) {
      if (!clip || confirming) return;
      if (!camera) { say('Click inside the picture.', true); return; }
      player.pause();
      if (!settled()) return;
      const current = clip, position = player.position;
      confirming = true;
      let who = point;
      try { who = await window.api.locatePlayer(request(current, camera, position), base(camera) + position, point); }
      catch { /* Follow them anyway; that reports what is wrong with the film. */ }
      finally { confirming = false; }
      if (clip !== current || player.position !== position) return;
      if (who === null) { say('No one is there. Click on a player’s chest.', true); return; }
      who ??= point; // The question was abandoned before it was answered.
      if (camera !== angle) setCamera(camera);
      const value = ensureTrack(), t = time(), anchors = T.anchorsOf(value).filter(anchor => Math.abs(anchor.t - t) > 0.2);
      if (anchors.length >= T.MAX_ANCHORS) { say('This player has been picked many times already. Undo some picks first.', true); return; }
      // While they are still being followed, going back means to before the first of these picks.
      if (!following()) undo.set(value, [...(undo.get(value) || []), structuredClone({ points: value.points, anchors: value.anchors, checks: value.checks })]);
      value.anchors = [...anchors, { t, x: point.x, y: point.y }].sort((a, b) => a.t - b.t);
      value.points = [...value.points.filter(p => Math.abs(p.t - t) > 0.06), { t, x: who.x, y: who.y }].sort((a, b) => a.t - b.t).slice(0, T.MAX_POINTS);
      value.checks = [];
      const face = document.createElement('canvas');
      face.width = face.height = 192;
      if (closeUp(face, player.pictures?.[angle], who, value)) faces.set(value, face);
      reviewing = null;
      picker.stop();
      persist();
      return follow(current, angle);
    }
    /** Follows a player from all their picks. Others already being followed are finished first; an older request for this one is not. */
    function follow(current, camera) {
      const value = current.highlights[camera], next = { clip: current, angle: camera, value, progress: 0 };
      const wanted = () => jobs.get(value) === next, shown = () => clip === current && angle === camera;
      const stopped = running?.value === value ? cancelRunning() : null;
      jobs.set(value, next);
      syncJobs();
      syncControls();
      draw();
      say('');
      analysisQueue = analysisQueue.then(async () => {
        await stopped;
        if (!wanted()) return;
        running = next;
        showProgress();
        try {
          const film = request(current, camera, value.anchors[0].t - base(camera, current));
          const anchors = value.anchors.filter(anchor => anchor.t >= film.start - 0.05 && anchor.t <= film.start + film.len);
          const result = await window.api.trackPlayer({ ...film, anchors });
          if (!wanted()) return;
          if (!result) throw new Error('it was interrupted. Try again.');
          value.points = result.points;
          value.checks = result.checks;
          await persist(current);
          if (!wanted()) return;
          if (saveErrors.has(saveKey(current))) throw new Error(`they could not be saved (${saveErrors.get(saveKey(current)).message})`);
          if (shown()) {
            say(result.points.length < 3 ? 'They could not be followed from here. Try a frame where they stand clear of others.'
              : checks().length ? '' : 'Followed through the play. Play it once to be sure.', result.points.length < 3);
          }
        } catch (error) {
          if (!wanted()) return;
          restore(value, current, camera);
          say(`${shown() ? 'The player' : 'A player you picked earlier'} was not followed: ${error.message}`, true);
        } finally {
          running = null;
          if (wanted()) { jobs.delete(value); syncJobs(); syncControls(); draw(); }
        }
      });
      return analysisQueue;
    }
    /** Puts a player back to how they were before the latest pick. */
    function restore(value, current = clip, camera = angle) {
      const before = undo.get(value)?.pop();
      if (!before) return false;
      for (const key of ['points', 'anchors', 'checks']) {
        if (before[key] === undefined) delete value[key];
        else value[key] = before[key];
      }
      if (!value.points.length && current.highlights?.[camera] === value) delete current.highlights[camera];
      persist(current);
      return true;
    }
    async function cancelRunning() {
      if (!running) return;
      try { await window.api.cancelTracking(); }
      catch (error) { say(`Could not stop following: ${error.message}`, true); }
    }
    /** Gives up on the player being followed in this camera. */
    function abandon() {
      const job = jobs.get(track());
      if (!job) return null;
      jobs.delete(job.value);
      syncJobs();
      if (running === job) cancelRunning();
      return job;
    }
    function cancelTracking() {
      const job = abandon();
      if (!job) return;
      restore(job.value, job.clip, job.angle);
      say('Cancelled. Nothing was changed.');
      syncControls();
      draw();
    }
    function undoPick() {
      if (following()) return cancelTracking();
      const value = track();
      if (!value || !restore(value)) return;
      reviewing = null;
      say('Pick undone.');
      syncControls();
      draw();
    }
    function removeTrack() {
      if (!track()) return;
      abandon();
      delete clip.highlights[angle];
      reviewing = null;
      persist();
      say('Player removed from this camera.');
      syncControls();
      draw();
    }
    function showProgress() {
      const job = jobs.get(track());
      $('progress-panel').hidden = !job;
      if (!job) return;
      $('progress').value = job.progress;
      $('progress-label').textContent = running && running !== job ? 'Waiting for the other player…' : `Following the player… ${Math.round(job.progress * 100)}%`;
    }

    /* Checking */

    /** Draws the film around a player into a small square. */
    function closeUp(target, picture, point, { radius }) {
      if (!picture?.videoWidth || !point) return false;
      const side = picture.videoWidth * radius * 2.5;
      const ctx = target.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, target.width, target.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, point.x * picture.videoWidth - side / 2, point.y * picture.videoHeight - side / 2, side, side, 0, 0, target.width, target.height);
      return true;
    }

    function nextCheck() {
      const found = checks();
      if (!found.length) {
        say(following() ? 'Still following the player.' : track() ? 'Nothing left to check.' : 'No player is followed in this camera yet.');
        return;
      }
      picker.stop();
      const after = time() + 0.04;
      reviewing = found.find(check => check.t > after) || found[0];
      player.seek(reviewing.t - base());
      syncReview();
      syncHint();
      $('review-yes').focus();
    }
    function confirmCheck() {
      const value = track();
      if (!reviewing || !value) return false;
      value.checks = value.checks.filter(check => check !== reviewing);
      reviewing = null;
      persist();
      syncControls();
      if (checks().length) nextCheck();
      else say('All checked. Play it once to be sure.');
      draw();
      return true;
    }
    function syncReview() {
      if (reviewing && !track()?.checks?.includes(reviewing)) reviewing = null;
      $('review').hidden = !reviewing || picker.active;
      if (!reviewing) return;
      const face = faces.get(track());
      $('then').hidden = !face;
      if (face) $('face-then').getContext('2d').drawImage(face, 0, 0);
      // Out of the way of the player it asks about.
      const box = viewports?.[angle], where = T.position(track().points, reviewing.t);
      $('review').classList.toggle('high', !!box && !!where && (box.y + where.y * box.h) / canvas.height > 0.6);
      const left = checks().length - 1;
      $('review-title').textContent = reviewing.lost ? 'Lost from here' : 'Is the circle still on your player?';
      $('review-text').textContent = reviewing.lost ? 'Move ahead to where you can see them again, then pick them.'
        : left > 0 ? `${left} more to check` : 'Last one';
      $('review-yes').textContent = reviewing.lost ? 'Leave it' : 'Yes';
    }

    /* Controls */

    function syncControls() {
      const value = track(), shown = value || { ...T.defaults(options.defaults()), name: '', snap: null };
      const locked = !clip || !!options.isExporting?.();
      $('controls').disabled = locked || options.isClean();
      $('off').hidden = locked || !options.isClean();
      for (const id of ['pick', 'mark-play-snap', 'add-rewind']) $(id).disabled = locked;
      showProgress();
      $('start').hidden = !!value;
      $('result').hidden = !value || following();
      $('mode').value = shown.mode;
      $('mode-note').textContent = value?.mode === 'presnap' && value.snap === null ? 'Mark the snap so it knows when to hide.' : '';
      $('radius').value = Number((shown.radius * 100).toFixed(2));
      if (document.activeElement !== $('name')) $('name').value = shown.name;
      $('show-name').checked = shown.showName;
      $('show-photo').checked = shown.showPhoto;
      $('undo-pick').disabled = !value || !undo.get(value)?.length;
      const left = clip ? checks().length : 0;
      $('next-check').hidden = !left;
      $('next-check').textContent = `Check ${left} place${left === 1 ? '' : 's'}`;
      $('coverage').textContent = value && clip ? describe(value) : '';
      for (const button of $('angles').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.angle === angle));
      $('angles').hidden = ['sideline', 'endzone'].includes(options.mode());
      syncThemeControls(shown);
      syncLane();
      syncReview();
      syncHint();
    }
    function describe(value) {
      const from = start(), to = end(), runs = T.stretches(value.points, from - 0.05, to + 0.05), seconds = value => value.toFixed(1);
      if (value.points.length < 3) return 'Not followed yet. Pick them on a frame where they stand clear of others.';
      const seen = runs.reduce((sum, run) => sum + run.to - run.from, 0), gaps = [];
      let last = from;
      for (const run of [...runs, { from: to, to }]) {
        if (run.from - last > 0.4) gaps.push(`${seconds(last - base())}–${seconds(run.from - base())} s`);
        last = run.to;
      }
      return `Followed for ${seconds(Math.min(seen, to - from))} of ${seconds(to - from)} seconds.${gaps.length ? ` Hidden or off screen at ${gaps.slice(0, 3).join(', ')}${gaps.length > 3 ? ` and ${gaps.length - 3} more` : ''}.` : ''}`;
    }
    function syncLane() {
      const value = track(), lane = $('lane');
      lane.hidden = !value;
      if (!value) { lane.replaceChildren(); return; }
      const origin = base(), ratio = t => (t - origin) / clip.len, parts = [];
      const mark = (tag, kind, place) => {
        const element = document.createElement(tag);
        element.className = kind;
        for (const [name, number] of Object.entries(place)) element.style.setProperty(`--${name}`, at(number));
        parts.push(element);
        return element;
      };
      for (const run of T.stretches(value.points)) mark('i', `run${following() ? ' working' : ''}`, { from: ratio(run.from), to: ratio(run.to) });
      for (const anchor of T.anchorsOf(value)) mark('i', 'pick', { at: ratio(anchor.t) }).title = 'You picked them here';
      for (const check of value.checks || []) {
        if (check.t < start() || check.t >= end()) continue;
        const button = mark('button', `check${check === reviewing ? ' current' : ''}`, { at: ratio(check.t) });
        button.type = 'button';
        button.title = check.lost ? 'Lost from here' : 'They were hard to tell apart here. Check that this is still them.';
        button.setAttribute('aria-label', `${check.lost ? 'Lost' : 'Check'} at ${(check.t - origin).toFixed(1)} seconds`);
        button.addEventListener('click', () => { reviewing = check; player.seek(check.t - origin); syncControls(); });
      }
      lane.replaceChildren(...parts);
    }
    function syncTimeline() {
      for (const boundary of ['start', 'end']) {
        const input = $('trim-' + boundary);
        input.disabled = !clip || !!options.isExporting?.();
        if (!clip) continue;
        const value = boundary === 'start' ? clip.trim : clip.len - (clip.trimEnd ?? 0);
        input.max = clip.len;
        input.step = 1 / clip.fps;
        input.value = value;
        input.setAttribute('aria-valuetext', `${value.toFixed(2)} seconds`);
      }
      rewindTimeline.sync();
      if (!clip) return;
      const host = $('rewind-timeline');
      host.style.setProperty('--trim-start', at(clip.trim / clip.len));
      host.style.setProperty('--trim-end', at((clip.len - (clip.trimEnd ?? 0)) / clip.len));
      syncSnap();
      syncLane();
    }
    function syncRuler() {
      const every = clip.len > 30 ? 10 : clip.len > 12 ? 5 : 2, ticks = [];
      for (let second = 0; second <= clip.len; second++) {
        const tick = document.createElement('i');
        tick.style.setProperty('--at', at(second / clip.len));
        if (second && second % every === 0) tick.textContent = `${second}s`;
        ticks.push(tick);
      }
      $('ruler').replaceChildren(...ticks);
    }
    function syncSnap() {
      const value = clip && options.getSnap?.(clip), locked = !clip || snapSaving || !!options.isExporting?.() || !options.saveSnap;
      $('snap-marker').hidden = !value;
      $('mark-play-snap').disabled = locked;
      $('clear-play-snap').disabled = locked || !value?.confirmed;
      $('go-play-snap').disabled = !value || !!options.isExporting?.();
      $('play-snap-status').textContent = value ? T.snapLabel(value)
        : unsearched.has(clip) ? 'This film could not be searched for the snap. Go to it and press Snap.'
        : clip && clip.snapFound === undefined && clip.len <= T.MAX_SECONDS ? 'Looking for the snap…' : 'No clear snap was seen. Go to it and press Snap.';
      if (!value) return;
      $('snap-marker').style.setProperty('--snap-position', value.time / clip.len);
      $('snap-marker').classList.toggle('confirmed', value.confirmed);
    }
    async function saveSnap(relative) {
      if (!clip || snapSaving || options.isExporting?.() || !options.saveSnap) return;
      const current = clip;
      snapSaving = true;
      syncSnap();
      try {
        const result = await options.saveSnap(current, relative);
        const tracks = Object.entries(current.highlights || {}).filter(([name]) => ['sideline', 'endzone'].includes(name));
        for (const [name, value] of tracks) value.snap = relative === null ? null : base(name, current) + relative;
        if (tracks.length) await persist(current);
        else options.onEdit?.(current);
        if (clip === current) {
          syncControls();
          draw();
          if (!saveErrors.has(saveKey(current))) say(result?.warning || (relative === null ? 'Snap cleared.' : 'Snap marked.'), !!result?.warning);
        }
      } catch (error) {
        say(`The snap could not be saved: ${error.message}`, true);
      } finally {
        snapSaving = false;
        syncSnap();
      }
    }
    function markSnap() {
      if (!clip || options.isExporting?.()) return;
      player.pause();
      if (settled()) return saveSnap(player.position);
    }
    function trimTo(boundary, value) {
      if (!clip || options.isExporting?.() || !Number.isFinite(value)) return;
      const frame = 1 / clip.fps, snapped = value >= clip.len - frame / 2 ? clip.len : Math.round(value * clip.fps) / clip.fps;
      if (boundary === 'start') {
        clip.trim = Math.max(0, Math.min(snapped, clip.len - (clip.trimEnd ?? 0) - frame));
      } else {
        const endTime = Math.min(clip.len, Math.max(snapped, clip.trim + Math.min(frame, clip.len - clip.trim)));
        clip.trimEnd = clip.len - endTime;
      }
      clip.trimEdited = true;
      syncTimeline();
      syncControls();
      player.seek(boundary === 'start' ? clip.trim : Math.max(clip.trim, clip.len - (clip.trimEnd ?? 0) - 0.001));
      options.onTrim?.(clip);
    }
    function syncThemeControls(value = track() || options.defaults()) {
      if (!options.themes) return;
      themeChoices = options.themes();
      const inherited = options.appearance();
      const appearance = T.appearance(value, inherited);
      $('theme').replaceChildren(new Option('Same as the info card', 'match'));
      for (const item of themeChoices) $('theme').add(new Option(item.label, item.value));
      $('theme').add(new Option('Custom', 'custom'));
      const match = value.theme && themeChoices.find(item => item.theme.background === value.theme.background && item.theme.accent === value.theme.accent);
      $('theme').value = value.theme == null ? 'match' : match?.value || 'custom';
      $('theme-background').value = appearance.background;
      $('theme-accent').value = appearance.accent;
      $('opacity-match').checked = value.opacity == null;
      $('opacity').value = appearance.opacity * 100;
      $('opacity-value').textContent = `${Math.round(appearance.opacity * 100)}%`;
      $('theme-delete').disabled = themeSaving || !$('theme').value.startsWith('saved-');
      $('theme-save').disabled = themeSaving;
    }
    function syncPlayback({ playing }) {
      $('play').classList.toggle('playing', playing);
      $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
      syncHint();
    }

    /* What to do next, in one line. Parts are text, { key } for a shortcut, or { press } for a fixed key. */
    function hint() {
      if (!clip) return [];
      if (options.isExporting?.()) return ['Exporting. Editing is paused.'];
      if (picker.active) return ['Put the crosshair on the player and click. ', { press: 'Esc' }, ' cancels.'];
      if (reviewing) return reviewing.lost ? ['Step ahead with ', { key: 'jumpForward' }, ' until you see them, then press ', { key: 'cutPick' }, ' and click them.']
        : [{ press: 'Enter' }, ' if it is the right player, or ', { key: 'cutPick' }, ' and click the right one.'];
      if (following()) return ['Following the player. You can keep editing.'];
      if (!retained()) return ['This part is trimmed away. Drag the nearest end of the timeline to bring it back.'];
      const left = checks().length, value = track();
      if (left) return left === 1 ? ['One place where they were hard to follow. ', { key: 'cutCheck' }, ' goes there.']
        : [`${left} places where they were hard to follow. `, { key: 'cutCheck' }, ' goes to the next one.'];
      if (!clip.trim && !clip.trimEnd) return ['Drag the ends of the timeline to trim, or press ', { key: 'cutStart' }, ' and ', { key: 'cutEnd' }, ' at the playhead.'];
      if (!value && !options.isClean()) return ['To point someone out, press ', { key: 'cutPick' }, ' and click them.'];
      return options.hasNext?.(clip) ? [{ key: 'nextPlay' }, ' goes to the next play. Your edits are kept.'] : ['That was the last play. Export when you are ready.'];
    }
    function syncHint() {
      const parts = hint().map(part => typeof part === 'string' ? part : part.press ? { kbd: part.press } : { kbd: options.keyFor?.(part.key) || '' });
      const text = parts.map(part => part.kbd ?? part).join('');
      if (text === hinted) return;
      hinted = text;
      $('hint').replaceChildren(...parts.filter(part => part.kbd !== '').map(part => {
        if (typeof part === 'string') return document.createTextNode(part);
        const key = document.createElement('kbd');
        key.textContent = part.kbd;
        return key;
      }));
    }

    /* Drawing */

    function drawTrack(ctx, viewport, camera, timestamp) {
      const value = clip.highlights?.[camera];
      const p = value && !options.isClean() && T.visible(value, timestamp) && T.position(value.points, timestamp);
      if (!p) return;
      const appearance = T.appearance(value, options.appearance()), photo = photos.get(value.id);
      const key = JSON.stringify([value.radius, value.name, value.showName, value.showPhoto, appearance, viewport.w]);
      let cached = graphics.get(value);
      if (!cached || cached.key !== key || cached.photo !== photo) {
        cached = { key, photo, image: graphic(value, appearance, viewport.w, photo) };
        graphics.set(value, cached);
      }
      const { image } = cached;
      ctx.drawImage(image.canvas, viewport.x + p.x * viewport.w - image.anchorX, viewport.y + p.y * viewport.h - image.anchorY);
    }
    function draw() {
      const pictures = clip && player.pictures;
      syncTime();
      if (!pictures) return;
      canvas.hidden = false;
      viewports = options.renderPreview({ canvas, clip, camera: angle, pictures, time: player.position - clip.trim, drawTrack });
      if (reviewing) closeUp($('face-now'), pictures[angle], T.position(track()?.points || [], time()), track() || {});
      if (!player.playing) picker.refresh();
    }
    function syncTime() {
      if (!clip) return;
      const { position, rewinding } = player;
      $('time').value = position;
      $('time').setAttribute('aria-valuetext', `${position.toFixed(2)} seconds${retained() ? '' : ', trimmed away'}`);
      $('time-label').textContent = `${position.toFixed(2)} / ${clip.len.toFixed(2)} s`;
      const notice = rewinding ? `Rewind ${rewinding.number} at ${rewinding.speed}×` : retained() ? '' : 'Trimmed away';
      if ($('notice').textContent !== notice) $('notice').textContent = notice;
      $('notice').hidden = !notice;
      syncHint();
    }

    /* Choosing what is edited */

    function prepare(current) {
      clearTimeout(preparing);
      const turn = ++preparations, stale = () => turn !== preparations;
      window.api.stopPreparingClips?.();
      // Passing quickly over several plays should not start work on each of them.
      preparing = setTimeout(async () => {
        /** Both cameras of a play, the one on screen first, then its snap. False once another play is wanted instead. */
        const ready = async (of, ahead) => {
          for (const camera of of.len > T.MAX_SECONDS ? [] : [angle, other()]) {
            const quick = await window.api.prepareClip(request(of, camera), ahead);
            if (stale()) return false;
            if (quick && of === clip) player.useQuick(camera, quick);
          }
          await findSnap(of);
          return !stale();
        };
        try {
          const next = options.next?.(current);
          if (await ready(current, false) && next) await ready(next, true);
        } catch {
          // The film itself still plays; only the head start is missing.
          if (!stale() && current.snapFound === undefined) { unsearched.add(current); syncSnap(); }
        }
      }, 250);
    }
    /** Looks for the snap in the film once per play, unless it is already marked. */
    async function findSnap(of, wanted = false) {
      if (of.snapFound === undefined && of.len <= T.MAX_SECONDS) {
        const found = await window.api.findSnap(['sideline', 'endzone'].map(camera => request(of, camera)), wanted);
        if (found === undefined) return null; // It was stopped before there was an answer.
        of.snapFound = found;
        if (of === clip) syncSnap();
      }
      return of.snapFound ?? null;
    }
    function setCamera(name) {
      if (!clip || name === angle) return;
      angle = name;
      picker.stop();
      reviewing = null;
      player.view({ camera: angle });
      syncIdentity();
      syncControls();
      draw();
    }
    function syncIdentity() {
      playerChoices = options.players(clip);
      $('player').replaceChildren(new Option('Not set', ''));
      for (const p of playerChoices) $('player').add(new Option(`${p.number ? `#${p.number} ` : ''}${p.name || p.id}${p.team ? ` · ${p.team}` : ''}`, p.id));
      const value = track();
      if (value?.id && !playerChoices.some(p => p.id === value.id)) {
        playerChoices = [...playerChoices, { id: value.id, name: value.name }];
        $('player').add(new Option(value.name || value.id, value.id));
      }
      $('player').value = value?.id || '';
    }
    function select(next, keepPlace = false) {
      const same = !!next && next === clip, at = same && keepPlace ? player.position : next?.trim || 0;
      // A field being typed in belongs to the play it was opened for, so it has to finish before that changes.
      const typing = document.activeElement;
      if (!same && typing && $('controls').contains(typing)) typing.blur();
      picker.stop();
      reviewing = null;
      if (next && edited.has(saveKey(next))) next.highlights = edited.get(saveKey(next));
      if (!same) { canvas.hidden = true; viewports = null; say(''); }
      clip = next;
      photoRevision++;
      $('editor').hidden = !clip;
      if (!clip) { player.open(null); clearTimeout(preparing); preparations++; syncTimeline(); syncJobs(); return; }
      const mode = options.mode();
      if (['sideline', 'endzone'].includes(mode)) angle = mode;
      if (same) { player.view({ camera: angle, paired: mode === 'both' }); player.seek(at); }
      else {
        player.open(clip, { camera: angle, paired: mode === 'both', at });
        $('time').max = clip.len;
        $('time').step = 1 / clip.fps;
        syncRuler();
        prepare(clip);
      }
      syncTimeline();
      syncIdentity();
      syncJobs();
      syncControls();
      draw();
      loadPhoto();
    }

    /* Events */

    $('play').addEventListener('click', () => { if (clip) return player.toggle(); });
    $('time').addEventListener('input', () => player.seek(Number($('time').value)));
    for (const boundary of ['start', 'end']) $('trim-' + boundary).addEventListener('input', () => trimTo(boundary, Number($('trim-' + boundary).value)));
    $('back').addEventListener('click', () => { if (clip) player.step(-1); });
    $('forward').addEventListener('click', () => { if (clip) player.step(1); });
    $('jump-back').addEventListener('click', () => { if (clip) player.step(-options.jump()); });
    $('jump-forward').addEventListener('click', () => { if (clip) player.step(options.jump()); });
    for (const id of ['pick', 'pick-first', 'fix', 'review-no']) $(id).addEventListener('click', togglePicking);
    for (const button of $('angles').querySelectorAll('button')) button.addEventListener('click', () => setCamera(button.dataset.angle));
    $('cancel').addEventListener('click', cancelTracking);
    $('undo-pick').addEventListener('click', undoPick);
    $('clear-track').addEventListener('click', removeTrack);
    $('next-check').addEventListener('click', nextCheck);
    $('review-yes').addEventListener('click', confirmCheck);
    $('mark-play-snap').addEventListener('click', markSnap);
    $('clear-play-snap').addEventListener('click', () => saveSnap(null));
    $('go-play-snap').addEventListener('click', () => {
      const value = clip && options.getSnap?.(clip);
      if (value) player.seek(value.time);
    });
    window.api.onTrackingProgress((fraction) => {
      if (!running) return;
      running.progress = Math.max(0, Math.min(1, fraction));
      showProgress();
    });
    for (const [id, field, read, live] of [
      ['mode', 'mode', element => element.value],
      ['radius', 'radius', element => Number(element.value) / 100, true],
      ['name', 'name', element => element.value],
      ['show-name', 'showName', element => element.checked],
      ['show-photo', 'showPhoto', element => element.checked],
    ]) {
      const apply = () => {
        const value = ensureTrack();
        value[field] = read($(id));
        Object.assign(value, T.defaults(value));
        const marked = options.getSnap?.(clip);
        if (value.mode === 'presnap' && value.snap === null && marked?.confirmed) value.snap = base() + marked.time;
      };
      if (live) $(id).addEventListener('input', () => { apply(); draw(); });
      $(id).addEventListener('change', () => {
        apply();
        syncControls(); persist(); draw();
        if (id === 'show-photo') loadPhoto();
      });
    }
    $('player').addEventListener('change', () => {
      const chosen = playerChoices.find(p => p.id === $('player').value), value = ensureTrack();
      value.id = chosen?.id || null;
      value.name = chosen?.name || '';
      syncControls(); persist(); loadPhoto(); draw();
    });
    $('defaults').addEventListener('click', async () => {
      try { await options.saveDefaults(T.defaults(track() || options.defaults())); say('New players will look like this.'); }
      catch (error) { say(`Could not save this look: ${error.message}`, true); }
    });
    $('theme').addEventListener('change', () => {
      const value = ensureTrack(), selected = $('theme').value;
      value.theme = selected === 'match' ? null : A22.overlay.theme(themeChoices.find(item => item.value === selected)?.theme || T.appearance(value, options.appearance()));
      syncThemeControls(); persist(); draw();
    });
    for (const key of ['background', 'accent']) {
      $('theme-' + key).addEventListener('input', () => {
        const value = ensureTrack();
        value.theme = A22.overlay.theme({ ...T.appearance(value, options.appearance()), [key]: $('theme-' + key).value });
        syncThemeControls(); draw();
      });
      $('theme-' + key).addEventListener('change', () => persist());
    }
    $('opacity-match').addEventListener('change', () => {
      ensureTrack().opacity = $('opacity-match').checked ? null : Number($('opacity').value) / 100;
      syncThemeControls(); persist(); draw();
    });
    $('opacity').addEventListener('input', () => {
      ensureTrack().opacity = Number($('opacity').value) / 100;
      syncThemeControls(); draw();
    });
    $('opacity').addEventListener('change', () => persist());
    async function saveTheme(remove) {
      if (themeSaving) return;
      const selected = $('theme').value;
      const name = $('theme-name').value.trim();
      if (!remove && (!name || name.length > 60)) { say('Give the theme a name first.', true); return; }
      if (remove && !selected.startsWith('saved-')) return;
      themeSaving = true; syncThemeControls();
      try {
        await options.saveTheme({ name, theme: A22.overlay.theme(T.appearance(track() || options.defaults(), options.appearance())), remove: remove ? Number(selected.slice(6)) : null });
        say(remove ? 'Theme deleted. Colors in use are unchanged.' : `Saved “${name}” for players and info cards.`);
      } catch (error) { say(`Could not save the theme: ${error.message}`, true); }
      finally { themeSaving = false; syncThemeControls(); }
    }
    $('theme-save').addEventListener('click', () => saveTheme(false));
    $('theme-delete').addEventListener('click', () => saveTheme(true));
    async function loadPhoto() {
      const token = ++photoRevision;
      const ids = [...new Set(Object.values(clip?.highlights || {}).filter(value => value.showPhoto && value.id && !photos.has(value.id)).map(value => value.id))];
      if (!ids.length) { draw(); return; }
      try {
        for (const result of await window.api.getHeadshots(ids)) {
          if (token !== photoRevision) return;
          if (!result?.dataUrl) { say(`No headshot: ${result?.warning || 'none is available for this player.'}`, true); continue; }
          const image = new Image();
          image.src = result.dataUrl;
          await image.decode();
          if (token !== photoRevision) return;
          photos.set(result.id, options.preparePhoto(image));
        }
        draw();
      } catch (error) {
        if (token === photoRevision) say(`No headshot: ${error.message}`, true);
      }
    }

    return {
      /** Who is followed in the cameras being exported, as { names, checks }. `names` is null when no one is. */
      followed(of) {
        const mode = options.mode(), cameras = ['sideline', 'endzone'].filter(camera => !['sideline', 'endzone'].includes(mode) || camera === mode);
        const tracks = cameras.map(camera => of.highlights?.[camera]).filter(value => value?.points.length > 1);
        return {
          names: tracks.length ? [...new Set(tracks.map(value => value.name.split(' ').at(-1)).filter(Boolean))] : null,
          checks: cameras.reduce((sum, camera) => sum + checks(camera, of).length, 0),
        };
      },
      select, pick: togglePicking, nextCheck, confirmCheck, markSnap, findSnap,
      /** Starts the clip at the frame on screen, or ends it just after that frame. */
      trimHere(boundary) {
        // Playing can stop partway through a frame, which is still the one on screen.
        if (clip) trimTo(boundary, (Math.floor(player.position * clip.fps + 0.05) + (boundary === 'end' ? 1 : 0)) / clip.fps);
      },
      togglePlay: () => $('play').click(),
      play: () => player.play(),
      step: frames => { if (clip) player.step(frames); },
      restart: () => { if (clip) player.seek(clip.trim); },
      switchCamera: () => { if (!$('angles').hidden) setCamera(other()); },
      addRewind: () => rewindTimeline.add(),
      relativeTime: () => clip ? player.position : 0,
      ready: () => player.ready,
      busy: () => jobs.size > 0,
      /** What is on a play edited since launch, which may be newer than what is saved, or undefined. */
      edited: key => edited.get(key),
      playing: () => player.playing,
      picking: () => picker.active,
      reviewing: () => !!reviewing,
      pause: () => player.pause(),
      say,
      /** Closes whatever is open inside the editor, one thing at a time. Returns false when nothing was. */
      dismiss() {
        if (picker.active) { picker.stop(); return true; }
        if (rewindTimeline.close(true)) return true;
        if (!reviewing) return false;
        reviewing = null;
        syncControls();
        return true;
      },
      /** Leaves the editor. A player still being followed is finished and saved first. */
      async close() {
        player.pause();
        picker.stop();
        clearTimeout(preparing);
        preparations++;
        window.api.stopPreparingClips?.();
        const closed = clip;
        await analysisQueue;
        if (clip !== closed || !options.isClosed()) return;
        player.unload(); // Windows cannot delete the quick copies while they are open.
        window.api.releaseClips?.();
      },
      refresh() { syncTimeline(); syncControls(); draw(); },
      async export(clips, mode, appearance, centered) {
        if (jobs.size) throw new Error('Wait for the player to be followed, or cancel it, before exporting.');
        await saving;
        const failed = clips.find(value => saveErrors.has(saveKey(value)));
        if (failed) throw new Error(`Player highlights must be saved before exporting: ${saveErrors.get(saveKey(failed)).message}`);
        const ids = [...new Set(clips.flatMap(c => Object.values(c.highlights || {}).filter(t => t.showPhoto && t.id).map(t => t.id)))];
        const images = new Map(), warnings = [];
        if (ids.length) {
          for (const result of await window.api.getHeadshots(ids)) {
            if (!result.dataUrl) { warnings.push(`Highlight headshot ${result.id}: ${result.warning || 'unavailable'}`); continue; }
            try {
              const image = new Image(); image.src = result.dataUrl; await image.decode(); images.set(result.id, options.preparePhoto(image));
            } catch (error) { warnings.push(`Highlight headshot ${result.id}: ${error.message}`); }
          }
        }
        const result = clips.map(c => {
          const highlights = {};
          for (const [angleName, value] of Object.entries(c.highlights || {})) {
            if (['sideline', 'endzone'].includes(mode) && angleName !== mode) continue;
            T.validateTrack(value);
            if (value.points.length === 0) throw new Error('A highlight has no player yet. Pick the player or remove that highlight.');
            if (value.mode === 'presnap' && value.snap === null) throw new Error('Mark the snap for each player shown only until the snap.');
            const geometry = T.geometry(mode === 'both' ? 'both' : angleName, angleName, c.info, centered);
            const image = graphic(value, T.appearance(value, appearance), geometry.w, images.get(value.id));
            highlights[angleName] = { ...value, graphic: {
              dataUrl: image.canvas.toDataURL('image/png'), width: image.canvas.width, height: image.canvas.height,
              anchorX: image.anchorX, anchorY: image.anchorY,
            } };
          }
          return { ...c, highlights };
        });
        return { clips: result, warnings };
      },
    };
  };
})();
