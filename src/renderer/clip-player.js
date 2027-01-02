/* global A22 */
(function () {
  'use strict';
  const R = A22.rewind;
  const EXACT = 0.0005; // Requests are met exactly, so anything closer than this is the requested frame.
  const SETTLE = 90; // Milliseconds without a new request before the film itself catches up with the quick copy.

  // One camera of the play being edited. The film is sharp but slow to jump around in. The quick copy, once it is
  // ready, shows any frame at once. Whichever is on the requested frame is used, the film by preference.
  function createReel(film, quick, { changed, arrived, failed }) {
    // `wanted` is the frame to show. `due` is where the film itself should go, or null while it is left alone: as it
    // plays, and while the quick copy keeps up with a drag.
    let start = 0, offset = null, wanted = 0, due = null, settling = null, late = 0, cued = null;
    const at = (element, from, relative, by) => from !== null && Math.abs(element.currentTime - from - relative) < by;
    const shows = (element, from) => element.readyState >= 2 && !element.seeking && at(element, from, wanted, EXACT);
    function aim(element, from, relative) {
      // A seek in progress is never restarted; the newest request follows when it is done.
      if (from === null || relative === null || element.readyState < 1 || element.seeking || at(element, from, relative, 1e-6)) return;
      element.currentTime = from + relative;
    }
    /** Ends a wait for `cue`, because the film has arrived or is needed for something else. */
    function release() { cued?.(); cued = null; }
    const aimQuick = () => aim(quick, offset, wanted);
    function aimFilm() {
      aim(film, start, due);
      if (cued && !film.seeking && film.readyState >= 2) release();
    }
    for (const [element, next] of [[film, aimFilm], [quick, aimQuick]]) {
      element.addEventListener('loadedmetadata', next);
      element.addEventListener('loadeddata', () => { changed(); next(); });
    }
    film.addEventListener('seeked', arrived);
    quick.addEventListener('seeked', () => { changed(); aimQuick(); });
    film.addEventListener('error', failed);
    quick.addEventListener('error', () => {
      if (offset === null) return;
      offset = null;
      if (film.paused && due === null) { due = wanted; aimFilm(); }
    });
    return {
      open(url, from) {
        start = from;
        offset = null;
        clearTimeout(settling);
        release();
        if (film.src !== url) film.src = url;
        this.unload();
      },
      /** Lets go of the quick copy, so that its file can be deleted. */
      unload() {
        offset = null;
        if (quick.src) { quick.removeAttribute('src'); quick.load(); }
      },
      useQuick(url, from) { offset = from; quick.src = url; },
      get quick() { return offset !== null && quick.readyState >= 2; },
      get time() { return film.currentTime - start; },
      get ended() { return film.ended; },
      get moving() { return film.seeking && due !== null; },
      /** Sends the film on to the newest request. */
      next: aimFilm,
      show(relative) {
        wanted = relative;
        clearTimeout(settling);
        release();
        if (!this.quick) { due = relative; aimFilm(); return; }
        due = null;
        aimQuick();
        settling = setTimeout(() => { due = wanted; aimFilm(); }, SETTLE);
      },
      /** Moves the film alone, to be ready to play from there while the quick copy shows something else. */
      park(relative) {
        clearTimeout(settling);
        due = relative;
        aimFilm();
      },
      /** Puts the film on the frame to play from. Resolves once it is there. */
      cue(relative) {
        clearTimeout(settling);
        release();
        wanted = due = relative;
        return new Promise((resolve) => { cued = resolve; aimFilm(); });
      },
      play(relative) {
        clearTimeout(settling);
        wanted = relative;
        due = null;
        late = 0;
        film.playbackRate = 1;
        if (!at(film, start, relative, 1e-6)) film.currentTime = start + relative;
        return film.play();
      },
      pause() { film.pause(); },
      follow() { wanted = film.currentTime - start; },
      /** Keeps this camera level with the other while both play, by running slightly fast or slow. */
      keepUp(relative) {
        if (film.seeking) return;
        const behind = relative - this.time;
        if (Math.abs(behind) > 0.25) {
          film.currentTime = start + relative + 0.03;
          late = 0;
        } else late = late * 0.85 + behind * 0.15;
        const rate = Math.abs(late) < 0.006 ? 1 : 1 + Math.max(-0.12, Math.min(0.12, late * 4));
        if (Math.abs(film.playbackRate - rate) > 0.004) film.playbackRate = rate;
      },
      get exact() { return shows(film, start) ? film : shows(quick, offset) ? quick : null; },
      /** The film on some recent frame, so a drag shows progress before the quick copy is ready. */
      get recent() { return film.readyState >= 2 && !film.seeking ? film : null; },
    };
  }

  /**
   * Plays and scrubs one play, from both cameras together or one alone, including its trims and rewinds. Times are
   * in seconds from the start of the untrimmed play.
   */
  A22.createClipPlayer = function ({ elements, draw, onState = () => {}, onEnd = () => {}, onError = () => {} }) {
    const cameras = ['sideline', 'endzone'];
    const reels = Object.fromEntries(cameras.map(name => [name, createReel(elements[name], elements[`${name}Quick`], { changed, arrived, failed: onError })]));
    let clip = null, camera = 'sideline', paired = false, position = 0, playing = false, loop = null;
    // Rewinds: `reverse` is the one being stepped backward, `done` those already played.
    let reverse = null, done = new Set(), rewinds = [];
    const shown = () => paired ? cameras : [camera];
    const first = () => clip.trim, end = () => clip.len - (clip.trimEnd ?? 0);

    function changed() { if (clip && (!playing || reverse)) draw(); }
    function arrived() {
      changed();
      // Two cameras move on together, so a drag shows both of them on every frame it reaches.
      if (shown().every(name => !reels[name].moving)) for (const name of shown()) reels[name].next();
    }
    function state() { onState({ playing, rewinding: reverse }); }

    function seek(relative) {
      if (!clip) return;
      pause();
      position = Math.min(clip.len - 0.001, Math.max(0, relative));
      for (const name of shown()) reels[name].show(position);
      draw();
    }
    function pause() {
      const was = playing;
      playing = false;
      reverse = null;
      if (loop !== null) cancelAnimationFrame(loop);
      loop = null;
      for (const name of cameras) reels[name].pause();
      if (!was || !clip) return;
      for (const name of shown()) reels[name].show(position);
      state();
      draw();
    }
    async function forward() {
      const starting = clip, names = shown(), from = position;
      try {
        // Two cameras start together, once each is on its first frame.
        if (names.length > 1) await Promise.all(names.map(name => reels[name].cue(from)));
        if (clip !== starting || !playing || reverse) return;
        await Promise.all(names.map(name => reels[name].play(from)));
      } catch (error) {
        if (clip !== starting || !playing) return;
        pause();
        onError(error);
      }
    }
    function play() {
      if (!clip || playing) return Promise.resolve();
      // Scrubbing to the end parks just short of it, so anywhere in the last frame counts as the end.
      if (position < first() || position >= end() - 1.5 / clip.fps) position = first();
      rewinds = (clip.rewinds || []).map((rewind) => {
        const value = R.effective(rewind, clip.trim, clip.trimEnd ?? 0, clip.len, clip.fps);
        return value && { ...value, span: R.span(value, clip.fps), number: rewind.color + 1, source: rewind };
      }).filter(Boolean).sort((a, b) => a.span.turn - b.span.turn);
      done = new Set(rewinds.filter(value => value.span.turn < position - 0.5 / clip.fps).map(value => value.source));
      playing = true;
      state();
      const started = forward();
      loop ??= requestAnimationFrame(tick);
      return started;
    }
    function rewind(item) {
      done.add(item.source);
      reverse = { ...item, began: performance.now(), from: item.span.turn };
      for (const name of shown()) {
        reels[name].pause();
        if (reels[name].quick) reels[name].park(item.span.start + 1 / clip.fps);
      }
      back(item.span.turn);
      state();
    }
    function back(target) {
      position = target;
      for (const name of shown()) {
        if (reels[name].quick) { reels[name].show(target); reels[name].park(reverse.span.start + 1 / clip.fps); }
        else reels[name].show(target);
      }
    }
    function tick() {
      loop = null;
      if (!playing) return;
      if (reverse) {
        const { span, speed, began } = reverse, frame = 1 / clip.fps, wanted = span.turn - (performance.now() - began) / 1000 * speed;
        if (wanted > span.start - frame / 2) {
          const target = Math.max(span.start, Math.round(wanted * clip.fps) / clip.fps);
          if (Math.abs(target - position) > 1e-6) back(target);
        } else {
          // The earliest rewound frame has been shown; play resumes on the one after it.
          reverse = null;
          position = span.start + frame;
          forward();
          state();
        }
      } else advance();
      if (playing) {
        draw();
        loop ??= requestAnimationFrame(tick); // Repeating the play has already asked for the next one.
      }
    }
    function advance() {
      const lead = reels[camera];
      position = Math.max(0, lead.time);
      for (const name of shown()) {
        const reel = reels[name];
        if (reel !== lead) reel.keepUp(position);
        reel.follow();
      }
      const due = rewinds.find(value => !done.has(value.source) && position >= value.span.turn - 1e-6);
      if (due) { rewind(due); return; }
      if (position < end() && !lead.ended) return;
      position = Math.max(first(), end() - 0.001);
      pause();
      onEnd();
    }
    // Animation frames stop in a hidden window; the end of the play must not be missed there.
    for (const name of cameras) elements[name].addEventListener('timeupdate', () => { if (playing && !reverse && name === camera && (reels[name].ended || reels[name].time >= end())) advance(); });

    return {
      open(next, view = {}) {
        pause();
        clip = next;
        ({ camera = camera, paired = paired } = view);
        if (!clip) return;
        reels.sideline.open(clip.url, clip.aStart);
        reels.endzone.open(clip.url, clip.bStart);
        seek(view.at ?? clip.trim);
      },
      view(next) {
        ({ camera = camera, paired = paired } = next);
        seek(position);
      },
      useQuick(name, { url, offset }) { reels[name].useQuick(url, offset); },
      unload() { for (const name of cameras) reels[name].unload(); },
      seek, play, pause,
      toggle() { if (playing) { pause(); return Promise.resolve(); } return play(); },
      step(frames) { seek(Math.round((position + frames / clip.fps) * 1e6) / 1e6); },
      get position() { return position; },
      get playing() { return playing; },
      get rewinding() { return reverse; },
      get camera() { return camera; },
      /** Whether the exact requested frame is on screen, from every camera shown. */
      get ready() { return !!clip && shown().every(name => reels[name].exact); },
      /** What to draw: { sideline, endzone } video elements, or null until every camera shown has one. */
      get pictures() {
        if (!clip) return null;
        const exact = shown().map(name => [name, playing && !reverse ? reels[name].recent : reels[name].exact]);
        if (exact.every(([, element]) => element)) return Object.fromEntries(exact);
        const recent = shown().map(name => [name, reels[name].recent]);
        return recent.every(([name, element]) => element && !reels[name].quick) ? Object.fromEntries(recent) : null;
      },
    };
  };
})();
