'use strict';

const orientation = require('./orientation');

/**
 * Finds the stretches of film that could hide a camera cut by comparing neighboring keyframes, which
 * decode in a small fraction of the time a full scan takes. Panning and zooming keep the same mix of
 * line directions and change the picture gradually; a different camera changes one or both sharply.
 */
const THUMB_W = 64;
const THUMB_H = 36;
const EDGE_CHANGE = 0.3;
const PICTURE_CHANGE = 20;
const SUSPECT_CHANGE = 1.5;

/** Comparable signature of a grayscale keyframe whose size is a multiple of 64x36. */
function view(gray, w, h) {
  const { score, directions } = orientation.features(gray, w, h);
  const blockW = w / THUMB_W;
  const blockH = h / THUMB_H;
  const thumb = new Float32Array(THUMB_W * THUMB_H);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / blockH) * THUMB_W;
    for (let x = 0; x < w; x++) thumb[row + Math.floor(x / blockW)] += gray[y * w + x];
  }
  for (let i = 0; i < thumb.length; i++) thumb[i] /= blockW * blockH;
  return { orient: score, directions, thumb };
}

/** 0 for identical views; SUSPECT_CHANGE and above could be two different cameras. */
function viewChange(a, b) {
  let edges = 0;
  for (let i = 0; i < a.directions.length; i++) edges += Math.abs(a.directions[i] - b.directions[i]);
  let picture = 0;
  for (let i = 0; i < a.thumb.length; i++) picture += Math.abs(a.thumb[i] - b.thumb[i]);
  return edges / EDGE_CHANGE + picture / a.thumb.length / PICTURE_CHANGE;
}

/**
 * One stretch per keyframe, covering the frames after `start` up to and including `end`. Nothing follows
 * the last keyframe to compare it with, so the end of the film is always suspect. So is any film before the
 * first one: cutting a video without re-encoding it hides the keyframe that its first frames depend on.
 * @param {{time:number, change:number}[]} keyframes `change` is viewChange from the previous keyframe
 */
function stretches(keyframes, duration) {
  const parts = keyframes.map(({ time }, i) => {
    const next = keyframes[i + 1];
    return { start: time, end: next ? next.time : Math.max(time, duration), suspect: !next || next.change >= SUSPECT_CHANGE };
  });
  if (keyframes[0].time > 0) parts.unshift({ start: 0, end: keyframes[0].time, suspect: true });
  return parts;
}

/** Joins neighboring stretches so each is decoded once, in pieces short enough to share between workers. */
function joinStretches(list, maxSeconds = 30) {
  const spans = [];
  for (const { start, end } of [...list].sort((a, b) => a.start - b.start)) {
    const last = spans[spans.length - 1];
    if (last && last.end === start && end - last.start <= maxSeconds) last.end = end;
    else spans.push({ start, end });
  }
  return spans;
}

module.exports = { SUSPECT_CHANGE, view, viewChange, stretches, joinStretches };
