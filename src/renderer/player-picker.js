/* global A22 */
(function () {
  'use strict';
  const LENS = 84; // Radius of the magnifier, in CSS pixels.
  const ZOOM = 2.6;
  const AIM = '#ffe14d', DARK = 'rgba(0, 0, 0, .75)';

  /**
   * The crosshair for choosing a player on the film. While it is on, guide lines follow the pointer, a magnifier
   * shows who is under it, and brackets mark the player a click would follow.
   */
  A22.createPlayerPicker = function ({ film, overlay, viewportAt, pictures, locate, pick, onChange = () => {} }) {
    let active = false, aim = null, found = null, asking = false, stale = false, frame = null;

    const scale = () => film.width / (film.getBoundingClientRect().width || 1);
    /** The pointer in film pixels, with the camera under it and where in that camera's picture it is. */
    function place(event) {
      const bounds = film.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width * film.width, y = (event.clientY - bounds.top) / bounds.height * film.height;
      const camera = viewportAt(x, y);
      if (!camera) return { x, y, camera: null };
      const { box } = camera;
      return { x, y, camera: camera.name, box, point: { x: (x - box.x) / box.w, y: (y - box.y) / box.h } };
    }
    async function look() {
      if (asking) { stale = true; return; }
      if (!aim?.camera) { found = null; redraw(); return; }
      asking = true;
      const asked = aim;
      try {
        const who = await locate(asked.camera, asked.point);
        if (active && aim?.camera === asked.camera) found = who && { ...who, camera: asked.camera };
      } catch { found = null; /* The film is still being read; the crosshair works without brackets. */ }
      asking = false;
      redraw();
      if (stale) { stale = false; look(); }
    }
    function redraw() {
      if (frame === null) frame = requestAnimationFrame(() => { frame = null; draw(); });
    }
    function draw() {
      const bounds = film.getBoundingClientRect(), density = window.devicePixelRatio || 1;
      const width = Math.round(bounds.width * density), height = Math.round(bounds.height * density);
      if (overlay.width !== width) overlay.width = width;
      if (overlay.height !== height) overlay.height = height;
      const ctx = overlay.getContext('2d');
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, bounds.width, bounds.height);
      if (!active || !aim) return;
      const k = 1 / scale(), x = aim.x * k, y = aim.y * k;
      const stroke = (path, color, line) => { ctx.strokeStyle = DARK; ctx.lineWidth = line + 1.5; ctx.stroke(path); ctx.strokeStyle = color; ctx.lineWidth = line; ctx.stroke(path); };
      const box = aim.box && { x: aim.box.x * k, y: aim.box.y * k, w: aim.box.w * k, h: aim.box.h * k };
      if (!box) return;
      const lines = new Path2D(), gap = 15;
      lines.moveTo(box.x, y); lines.lineTo(x - gap, y); lines.moveTo(x + gap, y); lines.lineTo(box.x + box.w, y);
      lines.moveTo(x, box.y); lines.lineTo(x, y - gap); lines.moveTo(x, y + gap); lines.lineTo(x, box.y + box.h);
      ctx.globalAlpha = 0.8;
      stroke(lines, '#fff', 1);
      ctx.globalAlpha = 1;
      const dot = new Path2D();
      dot.arc(x, y, 2.5, 0, Math.PI * 2);
      const over = found?.camera === aim.camera && Math.hypot((found.x - aim.point.x) * box.w, (found.y - aim.point.y) * box.h) < found.height * box.h * 0.75;
      if (over) {
        const tall = found.height * box.h, left = box.x + found.x * box.w - tall * 0.24, top = box.y + found.y * box.h - tall * 0.36;
        const wide = tall * 0.48, high = tall * 1.12, corner = Math.min(wide, high) * 0.28, brackets = new Path2D();
        for (const [cx, cy, dx, dy] of [[left, top, 1, 1], [left + wide, top, -1, 1], [left, top + high, 1, -1], [left + wide, top + high, -1, -1]]) {
          brackets.moveTo(cx + dx * corner, cy); brackets.lineTo(cx, cy); brackets.lineTo(cx, cy + dy * corner);
        }
        stroke(brackets, AIM, 2);
      }
      stroke(dot, over ? AIM : '#fff', 1);
      lens(ctx, bounds, x, y, over);
    }
    function lens(ctx, bounds, x, y, over) {
      const picture = pictures()?.[aim.camera];
      if (!picture?.videoWidth) return;
      // Beside the pointer, on whichever side has room, so it never covers the player.
      const side = x + LENS * 2 + 44 < bounds.width ? 1 : -1, cx = x + side * (LENS + 34);
      const cy = Math.max(LENS + 6, Math.min(bounds.height - LENS - 6, y - LENS - 10));
      const perPixel = picture.videoWidth / (aim.box.w / scale()), reach = LENS / ZOOM * perPixel;
      const sx = aim.point.x * picture.videoWidth - reach, sy = aim.point.y * picture.videoHeight - reach;
      const circle = new Path2D();
      circle.arc(cx, cy, LENS, 0, Math.PI * 2);
      ctx.save();
      ctx.clip(circle);
      ctx.fillStyle = '#000';
      ctx.fillRect(cx - LENS, cy - LENS, LENS * 2, LENS * 2);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, sx, sy, reach * 2, reach * 2, cx - LENS, cy - LENS, LENS * 2, LENS * 2);
      const cross = new Path2D();
      cross.moveTo(cx - 9, cy); cross.lineTo(cx + 9, cy); cross.moveTo(cx, cy - 9); cross.lineTo(cx, cy + 9);
      ctx.strokeStyle = DARK; ctx.lineWidth = 3; ctx.stroke(cross);
      ctx.strokeStyle = over ? AIM : '#fff'; ctx.lineWidth = 1.5; ctx.stroke(cross);
      ctx.restore();
      ctx.strokeStyle = DARK; ctx.lineWidth = 5; ctx.stroke(circle);
      ctx.strokeStyle = over ? AIM : '#fff'; ctx.lineWidth = 2.5; ctx.stroke(circle);
    }
    function moveTo(next) {
      aim = next;
      redraw();
      look();
    }
    function set(value) {
      if (active === value) return;
      active = value;
      film.classList.toggle('picking', value);
      if (!value) aim = found = null;
      redraw();
      onChange(value);
    }

    film.addEventListener('pointermove', (event) => { if (active) moveTo(place(event)); });
    film.addEventListener('pointerleave', () => { if (active) { aim = found = null; redraw(); } });
    film.addEventListener('click', (event) => {
      if (!active) return;
      const at = place(event);
      return pick(at.camera, at.point);
    });
    film.addEventListener('keydown', (event) => {
      if (!active) return;
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (by) {
        event.preventDefault();
        event.stopPropagation();
        const bounds = film.getBoundingClientRect(), pixels = event.shiftKey ? 40 : 8, k = 1 / scale();
        const x = aim ? aim.x * k : bounds.width / 2, y = aim ? aim.y * k : bounds.height / 2;
        moveTo(place({ clientX: bounds.left + Math.max(0, Math.min(bounds.width, x + by[0] * pixels)), clientY: bounds.top + Math.max(0, Math.min(bounds.height, y + by[1] * pixels)) }));
      } else if (event.key === 'Enter' && aim?.camera) {
        event.preventDefault();
        event.stopPropagation();
        return pick(aim.camera, aim.point);
      }
    });

    return {
      start: () => set(true),
      stop: () => set(false),
      get active() { return active; },
      /** Looks again after the picture under a still pointer has changed. */
      refresh() { if (active) { redraw(); look(); } },
    };
  };
})();
