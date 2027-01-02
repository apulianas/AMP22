(function (root, factory) {
  const mod = factory(typeof module === 'object' && module.exports ? require('./overlay') : root.A22.overlay);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else (root.A22 = root.A22 || {}).tracking = mod;
})(typeof self !== 'undefined' ? self : this, function (overlay) {
  'use strict';

  const RATE = 10;
  const MAX_SECONDS = 60;
  const MAX_POINTS = MAX_SECONDS * RATE + 2;
  const MAX_ANCHORS = 24;
  const GAP = 0.151; // Positions further apart than this were not seen in between.
  const DEFAULTS = { mode: 'full', radius: 0.035, showName: true, showPhoto: true };

  function defaults(value = {}) {
    let theme = null;
    if (value.theme != null) {
      try { theme = overlay.theme(value.theme); }
      catch { /* Ignore malformed saved preferences. */ }
    }
    return {
      mode: ['full', 'presnap'].includes(value.mode) ? value.mode : DEFAULTS.mode,
      radius: Number.isFinite(value.radius) && value.radius >= 0.015 && value.radius <= 0.1 ? value.radius : DEFAULTS.radius,
      showName: typeof value.showName === 'boolean' ? value.showName : DEFAULTS.showName,
      showPhoto: typeof value.showPhoto === 'boolean' ? value.showPhoto : DEFAULTS.showPhoto,
      ...(Object.hasOwn(value, 'theme') ? { theme } : {}),
      ...(Object.hasOwn(value, 'opacity') ? { opacity: Number.isFinite(value.opacity) && value.opacity >= 0 && value.opacity <= 1 ? value.opacity : null } : {}),
    };
  }

  function validateTrack(track) {
    if (!track || !['full', 'presnap'].includes(track.mode) ||
        !Number.isFinite(track.radius) || track.radius < 0.015 || track.radius > 0.1 ||
        typeof track.name !== 'string' || track.name.length > 100 ||
        typeof track.showName !== 'boolean' || typeof track.showPhoto !== 'boolean' ||
        (track.id !== null && (typeof track.id !== 'string' || !/^[a-zA-Z0-9-]{1,32}$/.test(track.id))) ||
        (track.snap !== null && (!Number.isFinite(track.snap) || track.snap < 0)) ||
        !Array.isArray(track.points) || track.points.length > MAX_POINTS) throw new Error('Invalid player highlight.');
    if (track.theme != null) overlay.theme(track.theme);
    if (track.opacity != null) overlay.opacity(track.opacity);
    let previous = -1;
    for (const point of track.points) {
      if (!point || ![point.t, point.x, point.y].every(Number.isFinite) || point.t <= previous ||
          point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) throw new Error('Invalid highlight track points.');
      previous = point.t;
    }
    const inFilm = value => value && Number.isFinite(value.t) && value.t >= 0;
    if (track.anchors !== undefined && (!Array.isArray(track.anchors) || track.anchors.length > MAX_ANCHORS ||
        !track.anchors.every(anchor => inFilm(anchor) && [anchor.x, anchor.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)))) {
      throw new Error('Invalid picked positions.');
    }
    if (track.checks !== undefined && (!Array.isArray(track.checks) || track.checks.length > MAX_POINTS || !track.checks.every(inFilm))) {
      throw new Error('Invalid places to check.');
    }
    return track;
  }

  /** Where the player was picked by hand. Tracks saved before picks were recorded began with one. */
  function anchorsOf(track) {
    return track?.anchors || (track?.points.length ? [track.points[0]] : []);
  }

  /** The stretches between `from` and `to` in which the player's position is known: [{ from, to }]. */
  function stretches(points, from = -Infinity, to = Infinity) {
    const found = [];
    for (const { t } of points) {
      if (t < from || t > to) continue;
      const last = found.at(-1);
      if (last && t - last.to <= GAP) last.to = t;
      else found.push({ from: t, to: t });
    }
    return found;
  }

  function position(points, time) {
    if (!points.length || time < points[0].t || time > points[points.length - 1].t + 0.051) return null;
    let i = points.findIndex(point => point.t > time);
    if (i < 0) return points[points.length - 1];
    if (i === 0) return null;
    const a = points[i - 1], b = points[i];
    if (b.t - a.t > GAP) return time - a.t <= 0.051 ? a : null;
    const fraction = (time - a.t) / (b.t - a.t);
    return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
  }

  function visible(track, time) {
    return track.mode !== 'presnap' || (track.snap !== null && time < track.snap);
  }

  function appearance(track, inherited) {
    return overlay.appearance(track.theme ?? inherited, track.opacity ?? inherited.opacity);
  }

  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  function snapSamples(values) {
    const result = new Map();
    for (const value of Array.isArray(values) ? values : []) {
      if (!value || typeof value.id !== 'string' || !value.id ||
          !Number.isFinite(value.offset) || value.offset < 0 ||
          !(value.leadIn === null || Number.isFinite(value.leadIn) && value.leadIn >= 0 && value.leadIn <= value.offset)) continue;
      result.delete(value.id);
      result.set(value.id, { id: value.id, offset: value.offset, leadIn: value.leadIn,
        type: typeof value.type === 'string' ? value.type : '' });
    }
    return [...result.values()].slice(-60);
  }

  function recordSnap(values, sample) {
    const valid = snapSamples([sample]);
    if (!valid.length) throw new Error('Invalid confirmed snap timing.');
    return snapSamples([...snapSamples(values), valid[0]]);
  }

  function expectedSnap(values, { len, trim = 0, trimEnd = 0, type = '' }) {
    if (![len, trim, trimEnd].every(Number.isFinite) || trim < 0 || trimEnd < 0 || trim + trimEnd >= len) return null;
    const all = snapSamples(values);
    const matching = all.filter(sample => sample.type === type);
    let samples = matching.length >= 3 ? matching : all;
    if (samples.length < 3) return null;
    const trimmed = samples.filter(sample => sample.leadIn !== null);
    const useTrim = trim > 0 && trimmed.length >= 3;
    if (useTrim) samples = trimmed;
    const times = samples.map(sample => useTrim ? trim + sample.leadIn : sample.offset);
    const time = median(times);
    if (time < trim || time >= len - trimEnd) return null;
    return { time, confirmed: false, count: samples.length, basis: useTrim ? 'trim' : 'original',
      spread: median(times.map(value => Math.abs(value - time))) };
  }

  function snapLabel(value) {
    if (!value) return 'No in-range estimate yet. Mark snaps to learn timing (at least 3 plays).';
    if (value.found) return `Snap seen in the film at ${value.time.toFixed(2)}s. Mark it to confirm or correct it.`;
    return value.confirmed ? `Snap: ${value.time.toFixed(2)}s (confirmed)`
      : `Expected snap: ${value.time.toFixed(2)}s (local timing estimate; ${value.count} examples, typical variation ${value.spread.toFixed(2)}s). Not video detection.`;
  }

  function geometry(mode, angle, info, centered) {
    const box = mode === 'both' ? { w: 1080, h: 608 } : { w: 1920, h: 1080 };
    const scale = Math.min(box.w / info.width, box.h / info.height);
    const w = Math.round(info.width * scale), h = Math.round(info.height * scale);
    return {
      x: (box.w - w) / 2,
      y: (box.h - h) / 2 + (mode === 'both' ? (centered ? 352 : 0) + (angle === 'endzone' ? 608 : 0) : 0),
      w, h,
    };
  }

  function intervals(track, start, len) {
    const end = Math.min(start + len, track.mode === 'presnap' ? track.snap ?? start : Infinity);
    const result = [];
    for (let i = 0; i < track.points.length; i++) {
      const a = track.points[i], b = track.points[i + 1];
      const joined = b && b.t - a.t <= GAP, stop = joined ? b.t : a.t + 0.05;
      if (a.t < end && stop > start) result.push({ a, b: joined ? b : a, from: Math.max(start, a.t) - start, to: Math.min(end, stop) - start });
    }
    return result;
  }

  return { RATE, MAX_SECONDS, MAX_POINTS, MAX_ANCHORS, DEFAULTS, defaults, validateTrack, anchorsOf, stretches, position, visible, appearance, snapSamples, recordSnap, expectedSnap, snapLabel, geometry, intervals };
});
