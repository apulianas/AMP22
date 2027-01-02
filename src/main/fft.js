'use strict';

/** In-place two-dimensional FFT of one fixed power-of-two size, on split real and imaginary arrays. */
function createFFT(width, height) {
  const plan = (size) => {
    const bits = Math.log2(size);
    if (!Number.isInteger(bits)) throw new Error('FFT sizes must be powers of two.');
    const reverse = new Uint16Array(size), cos = new Float64Array(size / 2), sin = new Float64Array(size / 2);
    for (let i = 0; i < size; i++) for (let b = 0; b < bits; b++) if (i >> b & 1) reverse[i] |= 1 << (bits - 1 - b);
    for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = Math.sin(2 * Math.PI * i / size); }
    return { size, reverse, cos, sin };
  };
  const across = plan(width), down = plan(height);

  // `count` transforms side by side: element k of transform j is at k * stride + j * step.
  function pass(re, im, { size, reverse, cos, sin }, stride, count, step, sign) {
    for (let i = 0; i < size; i++) {
      const r = reverse[i];
      if (r <= i) continue;
      for (let j = 0, a = i * stride, b = r * stride; j < count; j++, a += step, b += step) {
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const jump = size / (half * 2);
      for (let start = 0; start < size; start += half * 2) for (let k = 0; k < half; k++) {
        const wr = cos[k * jump], wi = sign * sin[k * jump];
        for (let j = 0, a = (start + k) * stride, b = a + half * stride; j < count; j++, a += step, b += step) {
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  return {
    forward(re, im) {
      pass(re, im, across, 1, height, width, -1);
      pass(re, im, down, width, width, 1, -1);
    },
    /** Scaled, so forward then inverse returns the input. */
    inverse(re, im) {
      pass(re, im, across, 1, height, width, 1);
      pass(re, im, down, width, width, 1, 1);
      const scale = 1 / (width * height);
      for (let i = 0; i < re.length; i++) { re[i] *= scale; im[i] *= scale; }
    },
  };
}

module.exports = { createFFT };
