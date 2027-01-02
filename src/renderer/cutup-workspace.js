/* global A22 */
(function () {
  'use strict';
  const $ = id => document.getElementById(`cutup-${id}`);
  const TABS = ['trim', 'player', 'card', 'output'];
  const GUIDE = 'amp22.cutup.guide';
  // What the guide lists, as [what it does, shortcut ids].
  const KEYS = [
    ['Play or pause', ['playPause']], ['One frame', ['frameBack', 'frameForward']], ['Several frames', ['jumpBack', 'jumpForward']],
    ['Previous or next play', ['prevPlay', 'nextPlay']], ['Start or end the clip here', ['cutStart', 'cutEnd']], ['Pick a player', ['cutPick']],
    ['Next place to check', ['cutCheck']], ['Mark the snap', ['markSnap']], ['Add a rewind', ['cutRewind']], ['Switch camera', ['cutCamera']],
    ['Stop, go on, or repeat at the end', ['toggleEnd']],
  ];

  /** Everything around the film in the cut-up editor: the list of plays, the tabs, the guide, and trimming to the snap. */
  A22.createCutupWorkspace = function (options) {
    const { escape } = options;
    let trimming = 0;

    /* Plays */

    function facts(clip) {
      const found = [`<span>${options.length(clip).toFixed(1)} s</span>`];
      const { names, checks } = options.followed(clip);
      if (names) found.push(`<span class="who">${escape(names.join(', ') || 'Player')}</span>`);
      if (checks) found.push(`<span class="todo">${checks} to check</span>`);
      if (clip.rewinds?.length) found.push(`<span>◀◀ ${clip.rewinds.length}</span>`);
      return found.join('');
    }
    function render() {
      const clips = options.clips(), current = options.current();
      $('list').innerHTML = clips.map((clip, index) => {
        const { when, down, title } = options.label(clip);
        return `<li id="cutup-play-${index}" role="option" data-index="${index}" aria-selected="${index === current}"><b>${index + 1}</b><div>` +
          `<div class="when"><strong>${escape(when)}</strong> ${escape(down)}</div><div class="title">${escape(title)}</div><div class="facts">${facts(clip)}</div></div></li>`;
      }).join('');
      $('list').setAttribute('aria-activedescendant', `cutup-play-${current}`);
      $('list').querySelector?.('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
      const seconds = Math.round(options.total());
      $('total').textContent = clips.length ? `${clips.length} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
      $('prev').disabled = current <= 0;
      $('next').disabled = current >= clips.length - 1;
      const clip = clips[current];
      $('length').textContent = clip ? `${options.length(clip).toFixed(2)} s` : '';
      $('untrim').disabled = !clip || options.locked() || !clip.trim && !clip.trimEnd;
      for (const id of ['snap-this', 'snap-all', 'lead']) $(id).disabled = !clip || options.locked();
    }
    function move(by) {
      const next = options.current() + by;
      if (next < 0 || next >= options.clips().length) return false;
      options.select(next);
      return true;
    }

    /* Tabs */

    function show(name, focus = false) {
      for (const tab of TABS) {
        const on = tab === name;
        $(`tab-${tab}`).setAttribute('aria-selected', String(on));
        $(`tab-${tab}`).tabIndex = on ? 0 : -1;
        $(tab).hidden = !on;
      }
      if (focus) $(`tab-${name}`).focus();
    }

    /* Guide */

    function guide(open) {
      $('guide').hidden = !open;
      $('guide-open').setAttribute('aria-expanded', String(open));
      if (!open) {
        try { localStorage.setItem(GUIDE, 'seen'); } catch { /* It is shown again next time. */ }
        return;
      }
      $('guide-keys').innerHTML = KEYS.map(([what, ids]) => {
        const keys = ids.map(options.keyFor).filter(Boolean);
        return keys.length ? `<tr><td>${what}</td><td>${keys.map(key => `<kbd>${escape(key)}</kbd>`).join(' ')}</td></tr>` : '';
      }).join('');
      $('guide-close').focus({ preventScroll: true });
      $('guide').scrollTop = 0;
    }
    function firstTime() {
      try { return localStorage.getItem(GUIDE) === null; } catch { return false; }
    }

    /* Trimming to the snap */

    function progress(message) { $('snap-progress').textContent = message; }
    function stopTrimming(message = '') {
      if (!trimming) return;
      trimming = 0;
      $('snap-all').textContent = 'Trim every play';
      if (message) progress(message);
      options.onTrimming();
    }
    async function trimToSnap(clips) {
      const turn = trimming = performance.now(), lead = Math.max(0, Number($('lead').value) || 0), missed = [];
      if (clips.length > 1) $('snap-all').textContent = 'Stop';
      options.onTrimming();
      for (const [index, clip] of clips.entries()) {
        progress(clips.length > 1 ? `Looking for the snap in play ${index + 1} of ${clips.length}…` : 'Looking for the snap…');
        let snap = null;
        try { snap = await options.findSnap(clip); } catch { /* Counted as not found. */ }
        if (trimming !== turn) return;
        if (snap === null || !options.trimStart(clip, snap - lead)) missed.push(options.clips().indexOf(clip) + 1);
      }
      const done = clips.length - missed.length;
      stopTrimming(clips.length === 1 ? done ? `Starts ${lead} s before the snap.` : 'No clear snap in this play. Mark it, then try again.'
        : `Trimmed ${done} of ${clips.length} plays.${missed.length ? ` No clear snap in play${missed.length === 1 ? '' : 's'} ${missed.join(', ')}.` : ''}`);
    }

    $('list').addEventListener('click', (event) => {
      const item = event.target.closest('[data-index]');
      if (item) options.select(Number(item.dataset.index));
    });
    $('prev').addEventListener('click', () => move(-1));
    $('next').addEventListener('click', () => move(1));
    for (const tab of TABS) {
      $(`tab-${tab}`).addEventListener('click', () => show(tab));
      $(`tab-${tab}`).addEventListener('keydown', (event) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!by) return;
        event.preventDefault();
        event.stopPropagation();
        show(TABS[(TABS.indexOf(tab) + by + TABS.length) % TABS.length], true);
      });
    }
    $('guide-open').addEventListener('click', () => guide($('guide').hidden));
    $('guide-close').addEventListener('click', () => guide(false));
    $('untrim').addEventListener('click', () => options.untrim());
    $('snap-this').addEventListener('click', () => trimToSnap([options.clips()[options.current()]]));
    $('snap-all').addEventListener('click', () => {
      if (trimming && options.clips().length > 1) stopTrimming('Stopped. Plays already trimmed stay that way.');
      else trimToSnap(options.clips());
    });

    return {
      render, move, show, guide,
      guideOpen: () => !$('guide').hidden,
      trimming: () => trimming !== 0,
      /** Called when the editor opens. The guide explains it the first time. */
      open() { stopTrimming(); progress('Cuts the wait before the snap. Plays without a clear snap are left alone.'); guide(firstTime()); },
      close() { stopTrimming(); },
    };
  };
})();
