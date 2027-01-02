'use strict';

// One camera's film of one play, decoded and ready to search in either direction.

const camera = require('./camera-motion');
const { fieldModel, fieldMask, bodies } = require('./field-model');
const { PlayerTracker, describe, boxMeans } = require('./player-tracker');

const WIDTH = 640, HEIGHT = 360, RATE = 30; // Larger frames track no better and take twice as long.
// Of the frame's height: how tall players usually are before the snap from each camera.
const TYPICAL = { sideline: 0.115, endzone: 0.195 };

const SIZE_EVERY = 45; // Frames between measurements of how large players appear.
const BRIDGE = 20; // The longest a player can be out of sight, in frames, and still be shown in between.
const SMOOTH = 4;
// A player who mostly does not look like themselves for this many frames of so many is in a pile, or hidden.
const UNCLEAR = { looks: 0.6, frames: 25, of: 45 };

const clamp = (value, low, high) => value < low ? low : value > high ? high : value;

/** Whether a colour could be a yard line or number: white, and brighter than the field. */
function isPaint(y, u, v, base) {
  return y > base.y + 28 && Math.abs(u - 128) < 14 && Math.abs(v - 128) < 14;
}

/** Outlines standing apart from everything else in a frame, from left to right. Paint on the field is skipped. */
function outlines(frame) {
  const { halfWidth: w, halfHeight: h, field, luma, width, data, uAt, vAt, base } = frame;
  const body = bodies(field, w, h), stack = new Int32Array(w * h), found = [];
  for (let seed = 0; seed < body.length; seed++) {
    if (body[seed] !== 1) continue;
    let left = w, right = 0, top = h, bottom = 0, area = 0, paint = 0, depth = 0;
    body[seed] = 2;
    stack[depth++] = seed;
    while (depth) {
      const i = stack[--depth], x = i % w, y = (i / w) | 0;
      area++;
      if (isPaint(luma[y * 2 * width + x * 2], data[uAt + i], data[vAt + i], base)) paint++;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x > 0 && body[i - 1] === 1) { body[i - 1] = 2; stack[depth++] = i - 1; }
      if (x < w - 1 && body[i + 1] === 1) { body[i + 1] = 2; stack[depth++] = i + 1; }
      if (y > 0 && body[i - w] === 1) { body[i - w] = 2; stack[depth++] = i - w; }
      if (y < h - 1 && body[i + w] === 1) { body[i + w] = 2; stack[depth++] = i + w; }
    }
    const wide = right - left + 1, tall = bottom - top + 1;
    if (tall < h / 30 || tall > h * 0.45 || left < 2 || top < 2 || right > w - 3 || bottom > h - 3) continue;
    if (tall < wide * 1.35 || tall > wide * 4.5 || area < wide * tall * 0.3 || paint > area * 0.5) continue;
    found.push({ left, top, width: wide, height: tall });
  }
  return found;
}

/** The connected outline around a half-resolution point, ignoring strokes too thin to be a body. */
function outlineAt(frame, cx, cy, reach) {
  const { field, halfWidth: w, halfHeight: h } = frame, size = reach * 2 + 1;
  const left = Math.round(cx) - reach, top = Math.round(cy) - reach;
  const standing = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !field[y * w + x];
  const solid = new Uint8Array(size * size);
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const gx = left + x, gy = top + y;
    solid[y * size + x] = standing(gx, gy) && standing(gx - 1, gy) && standing(gx + 1, gy) && standing(gx, gy - 1) && standing(gx, gy + 1) ? 1 : 0;
  }
  let seed = -1, nearest = 40;
  for (let y = reach - 6; y <= reach + 6; y++) for (let x = reach - 6; x <= reach + 6; x++) {
    const distance = (x - reach) ** 2 + (y - reach) ** 2;
    if (solid[y * size + x] && distance < nearest) { nearest = distance; seed = y * size + x; }
  }
  if (seed < 0) return null;
  const queue = [seed], rows = new Int32Array(size), sums = new Int32Array(size);
  let minX = size, maxX = 0, minY = size, maxY = 0;
  solid[seed] = 2;
  while (queue.length) {
    const i = queue.pop(), x = i % size, y = (i / size) | 0;
    rows[y]++; sums[y] += x;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    for (const next of [i - 1, i + 1, i - size, i + size]) if (solid[next] === 1) { solid[next] = 2; queue.push(next); }
  }
  // The eroded outline is one pixel inside the real one all round.
  const height = maxY - minY + 3, width = maxX - minX + 3;
  let weight = 0, sum = 0;
  for (let y = minY; y < minY + height * 0.55; y++) { weight += rows[y] || 0; sum += sums[y] || 0; }
  return { top: top + minY - 1, width, height, x: left + sum / weight, clipped: minX < 2 || minY < 2 || maxX > size - 3 || maxY > size - 3 };
}

const median = values => values.sort((a, b) => a - b)[values.length >> 1];

class ClipFilm {
  /** `frames` are consecutive planar yuv420p images at RATE. */
  constructor(frames, angle = 'sideline', { width = WIDTH, height = HEIGHT, ...options } = {}) {
    this.frames = frames;
    this.width = width;
    this.height = height;
    this.angle = angle;
    this.options = options;
    const sampled = [], every = Math.max(1, Math.floor(frames.length / 8));
    for (let i = 0; i < frames.length; i += every) sampled.push(frames[i]);
    this.model = fieldModel(sampled, width, height);
    this.motions = [camera.IDENTITY];
    this.ready = new Map();
    this.sizes = new Map();
    this.zooms = [1];
    this.segments = new Map();
  }

  frame(index) {
    let frame = this.ready.get(index);
    if (!frame) {
      if (this.ready.size >= 6) this.ready.delete(this.ready.keys().next().value);
      const { width, height } = this, data = this.frames[index], luma = data.subarray(0, width * height);
      const halfWidth = width >> 1, halfHeight = height >> 1, uAt = width * height;
      frame = { data, luma, width, height, halfWidth, halfHeight, uAt, vAt: uAt + halfWidth * halfHeight,
        levels: camera.pyramid(luma, width, height), field: fieldMask(this.model, data, width, height), base: this.model.base };
      this.ready.set(index, frame);
    }
    return frame;
  }

  /** The camera's movement from the frame before `index` to it. */
  motion(index) {
    for (let i = this.motions.length; i <= index; i++) {
      this.motions.push(camera.estimate(this.frame(i - 1), this.frame(i), this.motions[i - 1]) || camera.IDENTITY);
    }
    return this.motions[index];
  }

  /** The people standing apart in a frame, as the middle and height of their outlines in pixels. */
  sizesIn(index) {
    let sizes = this.sizes.get(index);
    if (!sizes) {
      const usual = this.height * TYPICAL[this.angle];
      sizes = outlines(this.frame(index)).map(body => ({ y: (body.top + body.height * 0.5) * 2, height: body.height * 2 }))
        .filter(size => size.height > usual * 0.3 && size.height < usual * 2.2);
      this.sizes.set(index, sizes);
    }
    return sizes;
  }

  /** How far the camera has zoomed in since the start of the clip. */
  zoomAt(index) {
    for (let i = this.zooms.length; i <= index; i++) this.zooms.push(this.zooms[i - 1] * camera.zoom(this.motion(i)));
    return this.zooms[index];
  }

  /**
   * How tall a standing player is at height `y` of a frame. Measured over the whole clip, allowing for zoom, then
   * adjusted to people at a similar depth in this frame.
   */
  typicalHeight(index, y) {
    // Measuring needs the camera's movement throughout; until that is known, go by this frame alone.
    if (this.scale === undefined && this.motions.length === this.frames.length) {
      const all = [];
      for (let i = 0; i < this.frames.length; i += SIZE_EVERY) {
        const zoom = this.zoomAt(i);
        for (const size of this.sizesIn(i)) all.push(size.height / zoom);
      }
      this.scale = all.length >= 6 ? median(all) : null;
    }
    const overall = (this.scale || this.height * TYPICAL[this.angle]) * (this.scale ? this.zoomAt(index) : 1);
    const near = this.sizesIn(index).filter(size => Math.abs(size.y - y) < this.height * 0.2);
    if (near.length < 3) return overall;
    return Math.sqrt(overall * clamp(median(near.map(size => size.height)), overall * 0.7, overall * 1.35));
  }

  /**
   * The player nearest a point: chest position and height in pixels. `alone` is true when their outline stands
   * clear of everyone else's, which makes the height a measurement rather than an estimate.
   */
  findPlayer(index, point) {
    const expected = this.typicalHeight(index, point.y), frame = this.frame(index), cx = point.x / 2, cy = point.y / 2;
    const body = outlineAt(frame, cx, cy, Math.round(expected * 0.8));
    const alone = !!body && !body.clipped && body.height * 2 > expected * 0.6 && body.height * 2 < expected * 1.3 &&
      body.height > body.width * 0.95 && body.height < body.width * 5;
    // Fit a body-shaped box near the click. Shadows and neighbours touch outlines, so an outline only sets the size.
    const target = (alone ? body.height : expected / 2), loose = alone ? 1.06 : 1.25;
    const standing = boxMeans(frame, cx, cy, expected, expected, i => frame.field[i] ? 0 : 1);
    let best = { score: 0.2, x: cx, y: alone ? clamp(body.top + body.height * 0.3, cy - 0.3 * target, cy + 0.3 * target) : cy, height: target };
    for (let height = target / loose; height <= target * loose; height *= 1.06) {
      const width = 0.34 * height, step = Math.max(1, height / 16), rise = alone ? 0.3 : 0.18;
      for (let dy = -rise * height; dy <= rise * height; dy += step) for (let dx = -0.12 * height; dx <= 0.12 * height; dx += step) {
        const x = cx + dx, chest = cy + dy, middle = chest + 0.18 * height;
        const inside = standing(x, middle, width, height * 0.9), core = standing(x, chest, width * 0.8, height * 0.4);
        const beside = (standing(x - width, middle, width * 0.5, height * 0.8) + standing(x + width, middle, width * 0.5, height * 0.8)) / 2;
        const above = standing(x, chest - height * 0.42, width, height * 0.16), below = standing(x, chest + height * 0.78, width, height * 0.16);
        const score = inside * 0.5 + core * 0.6 - beside * 0.35 - above * 0.35 - below * 0.2 -
          Math.hypot(dx * 1.6, dy) / height * (alone ? 0.6 : 1.3) - Math.abs(Math.log(height / target)) * 0.5;
        if (score > best.score) best = { score, x, y: chest, height };
      }
    }
    return { x: best.x * 2, y: best.y * 2, height: best.height * 2, alone };
  }

  /** Who a click at a point would follow, as `findPlayer` gives them, or null where there is only field or paint. */
  locate(index, point) {
    const player = this.findPlayer(index, point), { field, halfWidth: w, luma, width, base } = this.frame(index), shades = [];
    const h = player.height / 2, x = player.x / 2, top = player.y / 2 - 0.22 * h;
    let total = 0;
    for (let py = Math.max(0, Math.round(top)); py < Math.min(this.height >> 1, top + 0.75 * h); py++) {
      for (let px = Math.max(0, Math.round(x - 0.16 * h)); px < Math.min(w, x + 0.16 * h); px++) {
        total++;
        if (!field[py * w + px]) shades.push(luma[py * 2 * width + px * 2]);
      }
    }
    if (shades.length < total * 0.35) return null;
    // Paint is brighter than the field all over but duller than a white jersey. Players always have some shade.
    shades.sort((a, b) => a - b);
    const darkest = shades[Math.floor(shades.length * 0.1)], brightest = shades[Math.floor(shades.length * 0.9)];
    return darkest > base.y - 3 && brightest < 205 ? null : player;
  }

  /** Runs one tracker from `seed` on frame `from` towards frame `to`, either way. `onFrame` may pause or stop it. */
  async follow(seed, description, from, to, onFrame) {
    const tracker = new PlayerTracker(seed, description, this.options), direction = Math.sign(to - from);
    let others = this.teammates(tracker, [], from);
    for (let index = from + direction; direction && index !== to + direction; index += direction) {
      const frame = this.frame(index), motion = direction > 0 ? this.motion(index) : camera.invert(this.motion(index + 1));
      if (others.length) {
        const expected = tracker.place(motion), places = others.map(other => other.place(motion));
        others.forEach((other, i) => other.step(frame, motion, [expected, ...places.filter((_place, j) => j !== i)]));
      }
      tracker.step(frame, motion, others.map(other => other.place()));
      if ((index - from) % 3 === 0) others = this.teammates(tracker, others, index);
      await onFrame?.();
    }
    return tracker;
  }

  /** Keeps followers on everyone in the same colours near a tracked player, so they are not confused when they cross. */
  teammates(tracker, others, index) {
    if (this.options.teammates === 0) return [];
    const [{ x, y, height, missing }] = tracker.paths, frame = this.frame(index);
    const apart = (ax, ay, bx, by) => Math.hypot((ax - bx) / 0.4, (ay - by) / 0.72) / height;
    const kept = others.filter(other => {
      const [path] = other.paths;
      return path.missing < 20 && Math.hypot(path.x - x, path.y - y) < height * 2.4;
    }).filter((other, i, all) => all.findIndex(rival => apart(rival.paths[0].x, rival.paths[0].y, other.paths[0].x, other.paths[0].y) < 0.6) === i);
    if (missing) return kept;
    for (const place of tracker.search(frame, x, y, height, 0.25)) {
      if (kept.length >= 5) break;
      if (place.value < 0.62 || apart(place.x, place.y, x, y) < 1) continue;
      const seed = this.findPlayer(index, place);
      if (apart(seed.x, seed.y, x, y) < 1 || kept.some(other => apart(other.paths[0].x, other.paths[0].y, seed.x, seed.y) < 0.9)) continue;
      kept.push(new PlayerTracker(seed, describe(frame, seed, tracker.favour), { ...this.options, paths: 3 }));
    }
    return kept;
  }

  /** Measures the camera's movement through the whole clip, pausing between frames if `onFrame` does. */
  async settle(onFrame) {
    while (this.motions.length < this.frames.length) {
      this.motion(this.motions.length);
      await onFrame?.();
    }
  }

  /**
   * Where a player is in every frame, given where they are in a few: `anchors` are [{ frame, x, y }] in pixels, in
   * order. Stretches between unchanged anchors are remembered, so adding one redoes only what is next to it.
   */
  async track(anchors, { onFrame, onProgress } = {}) {
    const last = this.frames.length - 1, out = new Array(last + 1).fill(null);
    const seeds = anchors.map(anchor => {
      const seed = this.findPlayer(anchor.frame, anchor);
      return { ...seed, frame: anchor.frame, key: [anchor.frame, anchor.x, anchor.y].map(value => value.toFixed(2)).join() };
    });
    const start = seeds[0], end = seeds.at(-1), jobs = [];
    const part = (key, steps, from, run) => {
      if (this.segments.has(key)) jobs.push({ from, steps: 0, run: () => this.segments.get(key) });
      else jobs.push({ from, steps, run: async tick => {
        const nodes = await run(tick);
        this.segments.set(key, nodes);
        return nodes;
      } });
    };
    part(`<${start.key}`, start.frame, 0, async tick => (await this.follow(start, this.describe(start), start.frame, 0, tick)).trace().reverse());
    for (let i = 1; i < seeds.length; i++) {
      const a = seeds[i - 1], b = seeds[i];
      part(`${a.key}-${b.key}`, 2 * (b.frame - a.frame), a.frame, tick => this.join(a, b, tick));
    }
    part(`${end.key}>`, last - end.frame, end.frame, async tick => (await this.follow(end, this.describe(end), end.frame, last, tick)).trace());
    const total = Math.max(1, jobs.reduce((sum, job) => sum + job.steps, 0));
    let done = 0;
    for (const job of jobs) {
      const nodes = await job.run(async () => {
        if (++done % 15 === 0) onProgress?.(done / total);
        await onFrame?.();
      });
      nodes.forEach((node, i) => { out[job.from + i] = node; });
    }
    return out;
  }

  describe(seed) {
    return describe(this.frame(seed.frame), seed);
  }

  /** Carries a point from one frame to another as if it were painted on the field. */
  carry(point, from, to) {
    let { x, y } = point;
    for (let i = from; i < to; i++) ({ x, y } = camera.apply(this.motion(i + 1), x, y));
    for (let i = from; i > to; i--) ({ x, y } = camera.apply(camera.invert(this.motion(i)), x, y));
    return { x, y };
  }

  /**
   * Turns tracked frames into a steady path. Brief occlusions are bridged, and jitter is averaged out relative to
   * the field, so neither camera movement nor a hard cut by the player is smoothed away. Entries are null where
   * the player is out of sight for longer.
   */
  smooth(nodes) {
    const path = nodes.map(node => node.state === 'seen' ? { x: node.x, y: node.y } : null);
    for (let i = 1; i < nodes.length; i++) {
      if (path[i] || !path[i - 1]) continue;
      let end = i;
      while (end < nodes.length && !path[end] && nodes[end].state === 'hidden') end++;
      if (path[end] && end - i <= BRIDGE) {
        for (let k = i; k < end; k++) {
          const a = this.carry(path[i - 1], i - 1, k), b = this.carry(path[end], end, k), part = (k - i + 1) / (end - i + 1);
          path[k] = { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
        }
      }
      i = end;
    }
    return path.map((point, i) => {
      if (!point) return null;
      let { x, y } = point, total = 1;
      for (const step of [-1, 1]) for (let k = 1; k <= SMOOTH; k++) {
        const near = path[i + step * k];
        if (!near) break;
        const moved = this.carry(near, i + step * k, i), weight = Math.exp(-0.5 * (k / 1.6) ** 2);
        x += moved.x * weight; y += moved.y * weight; total += weight;
      }
      return { x: x / total, y: y / total };
    });
  }

  /**
   * Frames worth a look, as [{ frame, lost }]: just after the player was level with a lookalike or came out of a
   * pile, when someone else could have been followed from there on, and where they were last seen if they were never
   * found again.
   */
  doubts(nodes, anchors) {
    const marks = [], found = [], nearAnchor = frame => anchors.some(anchor => Math.abs(anchor.frame - frame) < RATE * 0.5);
    const obscured = node => node?.state === 'hidden' || node?.state === 'seen' && node.looks < UNCLEAR.looks;
    let unsure = 0, quiet = 0, seen = -1, unclear = 0, piled = false;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.state === 'seen') seen = i;
      unclear += obscured(node) - obscured(nodes[i - UNCLEAR.of]);
      if (unclear >= UNCLEAR.frames) piled = true;
      else if (piled && unclear < UNCLEAR.frames / 2) { piled = false; marks.push(i); }
      if (node.state === 'outside') { unsure = 0; continue; }
      if (node.state === 'hidden' || (node.lead ?? 9) < 0.8) { unsure++; quiet = 0; continue; }
      if (!unsure) continue;
      // Wait until they are clear of the others, when it is easy to see who is being followed.
      if (++quiet < 6 && i < nodes.length - 1) continue;
      if (unsure >= 4) marks.push(i);
      unsure = 0;
    }
    for (const frame of marks.sort((a, b) => a - b)) {
      if (!nearAnchor(frame) && !(found.length && frame - found.at(-1).frame < RATE)) found.push({ frame, lost: false });
    }
    if (seen >= 0 && nodes.length - seen > RATE && nodes[seen + 1].state === 'hidden') found.push({ frame: seen, lost: true });
    return found;
  }

  /** The best way from one anchor to the next, tracked from both ends. */
  async join(a, b, onFrame) {
    const count = b.frame - a.frame + 1;
    const closest = (tracker, goal) => tracker.paths.map(path => ({ path, worth: path.score - 30 * Math.min(1, Math.hypot(path.x - goal.x, path.y - goal.y) / goal.height) ** 2 }))
      .sort((p, q) => q.worth - p.worth)[0].path;
    const forwards = await this.follow(a, this.describe(a), a.frame, b.frame, onFrame), backwards = await this.follow(b, this.describe(b), b.frame, a.frame, onFrame);
    const ahead = forwards.trace(closest(forwards, b)), behind = backwards.trace(closest(backwards, a)).reverse();
    // Change over where the two agree best, weighing how sure each is on its own side.
    let best = { worth: -Infinity, at: 0 }, before = 0, after = behind.reduce((sum, node) => sum + node.looks, 0);
    for (let i = 0; i < count; i++) {
      before += ahead[i].looks;
      const apart = Math.hypot(ahead[i].x - behind[i].x, ahead[i].y - behind[i].y) / ahead[i].height;
      const worth = before + after - behind[i].looks - 12 * Math.min(1.5, apart) ** 2;
      if (worth > best.worth) best = { worth, at: i };
      after -= behind[i].looks;
    }
    return ahead.map((node, i) => i <= best.at ? node : behind[i]);
  }
}

module.exports = { ClipFilm, WIDTH, HEIGHT, RATE };
