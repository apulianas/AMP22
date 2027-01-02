'use strict';

const media = require('./media');
const { ffmpegPath } = require('./ffpaths');
const { WIDTH, HEIGHT, RATE } = require('./clip-film');

const PREVIEW_WIDTH = 960;

/**
 * Decodes one camera's film of one play, once, into small frames for analysis. With `preview`, the same pass also
 * writes a copy there in which every frame is a keyframe, so a player can jump to any of them at once.
 * `origin` is the film time of the first frame: the one on screen at `start`, so that times match what is shown.
 */
async function decodeClip({ file, start, len }, { preview, signal, lowPriority = false } = {}) {
  const info = await media.probe(file);
  signal?.throwIfAborted();
  if (start + len > info.duration + 0.05) throw new Error('This play extends past the end of the film.');
  const shown = await media.frameStart(file, start, { startTime: info.startTime, signal });
  const origin = Number.isFinite(shown) && shown <= start && start - shown < 1 ? shown : start;
  const fit = Math.min(WIDTH / info.width, HEIGHT / info.height), even = value => Math.max(16, Math.round(value * fit / 8) * 8);
  const width = even(info.width), height = even(info.height), size = width * height * 3 / 2, limit = Math.ceil((start - origin + len) * RATE) + 1;
  const frames = [];
  let frame = new Uint8Array(size), filled = 0;
  // Rounding up gives each step the newest frame already on screen at that time, as a player would show it.
  const sampled = `fps=${RATE}:round=up,scale=${width}:${height}:flags=bilinear,format=yuv420p`;
  await media.run(ffmpegPath(), ['-hide_banner', '-nostdin', '-v', 'error', ...await media.ffmpegFlags(),
    '-ss', Math.max(0, origin - 0.0005).toFixed(6), '-t', (start - origin + len + 0.05).toFixed(6), '-i', file,
    '-filter_complex', preview
      ? `[0:v]setpts=PTS-STARTPTS,split[full][small];[full]scale=w='min(${PREVIEW_WIDTH},iw)':h=-2:flags=bilinear,format=yuv420p[preview];[small]${sampled}[frames]`
      : `[0:v]setpts=PTS-STARTPTS,${sampled}[frames]`,
    ...(preview ? ['-map', '[preview]', '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode',
      '-g', '1', '-crf', '24', '-f', 'mp4', '-y', preview] : []),
    '-map', '[frames]', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], {
    signal, lowPriority,
    onStdout(chunk) {
      for (let at = 0; at < chunk.length && frames.length < limit;) {
        const take = Math.min(size - filled, chunk.length - at);
        frame.set(chunk.subarray(at, at + take), filled);
        filled += take;
        at += take;
        if (filled < size) continue;
        frames.push(frame);
        frame = new Uint8Array(size);
        filled = 0;
      }
    },
  });
  if (!frames.length) throw new Error('No frames could be read from this play.');
  return { frames, width, height, origin };
}

module.exports = { decodeClip };
