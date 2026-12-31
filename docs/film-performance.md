# Film analysis performance

How AMP22 finds every play in a full game of film, what makes it fast, how the results were checked, and
what was not measured. The newest work is first.

## The hardware test, corrected and measured on Apple silicon

Measured December 30, 2026, on a 10-core Apple M1 Pro with 32 GB.

The hardware test described in [the next section](#a-quick-hardware-test-picks-the-decoder-measured-on-windows) did not
work on this Mac: in ten tests it chose three different numbers of media engine decoders, and three times the processor
alone. Its made-up film was too easy for the processor. Now it picks **12 decoders**, and one process decodes many
stretches, as on Windows. A full game takes **18–21% less time** than with the processor alone and 10–13% less than with
the six decoders that AMP22 always ran before. Clips, pairs, and play links were identical in every run.

| Full-game analysis, in seconds | Week 16 Browns | Average | Week 7 Bengals | Average |
|---|---:|---:|---:|---:|
| AMP22 2.1.0 | 84.7 / 84.5 | 84.6 | | |
| Processor only | 62.8 / 64.7 / 63.1 | 63.5 | 93.3 / 92.2 | 92.8 |
| Commit `f0c461e`: 6 decoders, one process per stretch | 60.5 / 58.8 / 59.0 / 59.1 | 59.4 | 85.8 / 78.8 | 82.3 |
| 4 decoders | 55.8 / 55.3 | 55.5 | 81.3 / 86.6 | 83.9 |
| 6 decoders | 59.4 / 54.7 | 57.1 | | |
| 8 decoders | 51.7 / 52.5 | 52.1 | 81.3 / 73.7 | 77.5 |
| **12 decoders, the test's choice** | 52.1 / 50.9 / 51.5 / 52.5 / 52.5 | **51.9** | 76.4 / 70.9 | **73.7** |
| 16 decoders | | | 74.4 / 71.1 | 72.8 |

The last five settings use one process for many stretches. In the running app, the Browns film took
45.6 / 45.3 / 45.3 s with the test's choice and 55.2 / 55.6 / 55.0 s with **Processor only**, taking turns.

### What changed

1. **One media engine process decodes many stretches.** Starting one and decoding a frame takes 0.19 s, against 0.07 s
   for the processor. With a process for each stretch, 4, 6, 8, and 12 decoders took 60.6 / 60.6, 59.3 / 59.9,
   58.5 / 58.0, and 57.2 / 58.6 s on the Browns film. Films with B-frames still get a process for each stretch.
2. **The made-up film is the same on every computer.** Its bitrate was meant to be 8 Mbps, but depended on how many
   threads the encoder started, and so on the number of cores: 7.5 Mbps with up to 6 threads, 6.1 with 12, 5.1 on this
   Mac with 15, and 3.2 with 36. Fewer bits are easier for the processor, but not for the media engine:

   | | Bitrate | Processor time per frame | Eight media engine decoders |
   |---|---:|---:|---:|
   | Four stretches of real film | 8.2–8.6 Mbps | 3.9–4.0 ms | 1,124–1,130 frames per second |
   | Made-up film before | 5.0 Mbps | 2.9 ms | 1,153 |
   | Made-up film now | 7.9 Mbps | 3.7 ms | 1,140 |

3. **Macs try 4 and 12 decoders instead of 4, 8, and 12, and take twice as many turns.** Eight decoders came out about
   7% faster than four and 3% slower than twelve. That is too close to the 5% that the test asks for, so noise decided.
   The test takes 16.5 s now, instead of 12.

| Speed compared with the processor alone | 4 decoders | 8 decoders | 12 decoders | Chosen |
|---|---:|---:|---:|---|
| Ten tests before | 1.0–1.1 times | 1.0–1.1 times | 1.0–1.2 times | 12 five times, 8 once, 4 once, the processor alone three times |
| Ten tests now | 1.1–1.2 times | | 1.2–1.3 times | 12 nine times, 4 once |
| Full games above, without reading the keyframes | 1.1–1.2 times | 1.2–1.3 times | 1.3 times | |

Computers that were already tested are tested once more because of this. The corrected test was then
[checked on Windows](#checked-again-with-the-corrected-test) too, where one of its decoder counts changed.

Hardware helped with HEVC too. Results were again identical:

| Eight minutes of the Browns film, re-encoded, two runs each | Processor only | 12 decoders |
|---|---:|---:|
| HEVC without B-frames | 17.8 / 17.6 s | 14.3 / 14.4 s |
| H.264 with B-frames | 9.2 / 9.1 s | 9.0 / 9.1 s |

### Tried and not used

| Experiment | Result |
|---|---|
| 16 decoders | No clear gain over 12, and more memory |
| The median of a test's turns instead of their average | Hardly steadier here. In a simulation of a laptop that keeps slowing down, it wrongly gave up on hardware in 10% of tests instead of 1% |
| Having the test's decoders write every frame at once | No difference |
| Decoding the longest stretches first | Not tried: with many stretches per process, the hardware decoders already finish within one or two seconds of each other |

### Side effects

The FFmpeg processes together held up to 2.5 GB in memory with 12 decoders, against 1.2 GB at `f0c461e` and 0.6 GB
with the processor only. These sums count shared memory more than once and include memory that macOS can reclaim. A
hardware decoder's own footprint was about 50 MB.

### Machine and conditions

AC power, macOS 27.4, Node 26.5.0, bundled FFmpeg 6.0. Settings ran in order and then back again, with at least 30 s
between runs. Other desktop and remote-access apps stayed open and used about a quarter of the processor, sometimes more
during the Bengals runs. The Mac was slower than when `f0c461e` was
[first measured](#media-engine-decoding-and-a-calibrated-limit-measured-on-apple-silicon), so compare times within
one table only. The first Bengals run with 8 decoders was disturbed by another command. The page cache was not controlled.

### Not measured

- Other Macs. One with less memory or fewer cores may do better with fewer decoders than the test picks. Intel Macs
  have not been tried at all.
- Playing one game on a Mac while another is analyzed.

## A quick hardware test picks the decoder, measured on Windows

Measured December 30, 2026, on the laptop described in
[Selective scanning, measured on Windows](#selective-scanning-measured-on-windows).

AMP22 now tests each computer once, in 10 to 20 seconds, and decodes film the way that was fastest there. On this
laptop it picks Intel Quick Sync, which takes **49% less time for a full game** than the processor alone.
Clips, pairs, and play links were identical in every run.

| Full-game analysis, 2026 week 16 Browns | Elapsed, two runs each | Average | Less time than the processor only |
|---|---:|---:|---:|
| AMP22 2.1.0, earlier that day | 247.2 / 262.3 s | 254.8 s | |
| Processor only | 209.4 / 203.8 s | 206.6 s | |
| 3 Direct3D 11 decoders | 157.5 / 182.6 s | 170.1 s | 18% |
| 6 Direct3D 11 decoders | 160.1 / 163.4 s | 161.8 s | 22% |
| **6 Quick Sync decoders, the test's choice** | 114.3 / 96.0 s | 105.1 s | **49%** |

| Other 2026 Ravens games, one run each | Processor only | 6 Quick Sync decoders | Less time | Clips, pairs, and play links |
|---|---:|---:|---:|---|
| Week 1 Colts | 337.0 s | 162.8 s | 52% | Identical |
| Week 2 Saints | 295.4 s | 166.1 s | 44% | Identical |
| Week 7 Bengals | 295.8 s | 154.8 s | 48% | Identical |

In the running app, a new profile with the Browns film took 10.3 s for the test and then 118.8 s for the analysis,
with the same plays. AMP22 2.1.0 took 250.8 s there.

The settings ran in order and then back again, with at least 95 s of idle time before each run. Normal desktop and
remote-access software kept using 2.2 to 3.6 of the 8 logical processors. Commands and conditions were otherwise the
same as in the section below. The processor alone was faster there (184.8 s) because of the conditions, not the code:
taking turns on six minutes of film, the new code averaged 28.0 s and that version 29.9 s, over eight runs each.

### What changed

1. **One hardware process decodes many stretches.** [The first attempt](#first-windows-attempt-one-process-per-stretch)
   started a process for each stretch. Most stretches are two seconds long, and Quick Sync takes 0.7 s to start. Now
   FFmpeg's concat demuxer gives each process a long list of stretches, and going on to the next one takes 0.05 s.
   The processor's decoders take stretches from the ends of those lists, so that all finish together.
2. **The processor's decoders yield to the hardware ones.** On Windows they run at a lower priority. At equal
   priority, eight of them kept two Quick Sync decoders from delivering a single frame for 2.5 s.
3. **Hardware has to match the processor on every film.** AMP22 first decodes two half-second pieces of the film both
   ways and compares the time and score of every frame. If anything differs, the processor decodes the whole film. If
   a decoder fails or stops responding later, the processor takes over its stretches. Two of six decoders were killed
   in the middle of a game: the analysis took 121.0 s, and every candidate, clip, angle, pair, and play link was still
   the same.
4. **The test chooses the decoder and how many to run.** On this laptop, the first two changes make even Direct3D 11
   worthwhile, which did not help before and is the only choice for AMD graphics.

Hardware also helped with other encodings, again with identical results in every run:

| Eight minutes of the Browns film, re-encoded, two runs each | Processor only | Direct3D 11 | 6 Quick Sync decoders |
|---|---:|---:|---:|
| H.264 with B-frames | 29.0 / 27.0 s | 23.6 / 23.8 s with 4 decoders | Not used |
| HEVC without B-frames | 65.9 / 67.4 s | 57.3 / 43.8 s with 3 decoders | 47.3 / 36.2 s |
| HEVC with B-frames | 40.5 / 30.3 s | 22.8 / 23.7 s with 3 decoders | Not used |

Quick Sync and NVDEC cannot skip B-frames like the analysis does, so films with B-frames never use them. Where the test
chose one of them, the processor decodes such films alone. Direct3D 11 can skip B-frames, with a process for each
stretch, so using it for those films there is a possible next step.

### How the test works

FFmpeg makes four seconds of film in memory: a panning, grainy texture that decodes about as fast as recorded All-22
film. Since its bitrate was [corrected](#the-hardware-test-corrected-and-measured-on-apple-silicon), from about 6 to
7.9 Mbps on this laptop, it is 4% slower than four stretches of the Browns film with the processor, 8% with Quick Sync,
and 5% with Direct3D 11. Those are averages of four to six runs; single runs with hardware were up to 24% off either
way. Eight processor decoders and the hardware ones start, and then different sets of them take short turns, forward and
backward, for seven to ten seconds. This laptop changes speed so much with its temperature that short measurements of
the processor alone, one after another, ranged from 388 to 1,229 frames per second. Taking turns spreads such swings
over every set. A turn is timed only once the decoders of the turn before have finished what they were given, which
would otherwise favor more decoders. Each frame is also compared with the processor's.

On Windows the test tries two and six decoders with Quick Sync, three and six with NVDEC, and three and six with
Direct3D 11 if neither helps. On Macs it tries 4 and 12 media engine decoders. Hardware must be at least 10% faster than
the processor alone to be used, and more decoders at least 5% faster than fewer.

| Speed compared with the processor alone | Fewer decoders | 6 decoders | Chosen |
|---|---:|---:|---|
| Quick Sync, ten tests | 2: 1.3–1.7 times, average 1.6 | 1.8–2.3 times, average 2.0 | 6, every time |
| Quick Sync with 3 decoders instead of 2, twenty tests | 3: 1.7–2.2 times, average 1.8 | 1.8–2.7 times, average 2.1 | 6 seventeen times, 3 three times |
| Direct3D 11 without Quick Sync, ten tests | 3: 1.1–1.3 times, average 1.2 | 1.3–1.5 times, average 1.4 | 6, every time |
| More processor decoders, which cannot help, ten tests before the correction | 3: 0.7–1.0 times, average 0.9 | 0.9–1.1 times, average 1.0 | The processor alone nine times, 6 once |
| Full game above, Quick Sync | | 2.0 times | |
| Full game below, Quick Sync | 2: 1.4 times | 1.8 times | |
| Full game above, Direct3D 11 | 3: 1.2 times | 1.3 times | |

The result is kept for each computer, identified by its processor and, on Windows, its graphics cards. A new card is
tested too, and going back to an earlier one uses its result again. A test that never finishes, because a driver took
AMP22 or the computer down, is not repeated by itself.

### Checked again with the corrected test

Measured later that evening on the same laptop and film. It was less busy then, with 1.3 to 1.8 of the 8 logical
processors in use before the five runs where this was recorded, so compare times within one table only.

| Full-game analysis, 2026 week 16 Browns | Elapsed | Average |
|---|---:|---:|
| Processor only | 154.0 s | |
| 2 Quick Sync decoders | 106.8 s | |
| 6 Quick Sync decoders at commit `f376c3a`, before the correction | 89.5 / 84.4 s | 87.0 s |
| **6 Quick Sync decoders now, the test's choice** | 86.1 / 86.5 s | **86.3 s** |

Every cut candidate, clip, pair, and play link was identical in all of them. In the running app, an analysis that
started as AMP22 opened waited 11.3 s for the test and then took 101.5 s, with the same plays.

The corrected film makes hardware score higher here too: taking turns, ten tests each, six Quick Sync decoders averaged
2.0 times the speed of the processor alone, instead of 1.8 before.

**The test now compares six Quick Sync decoders with two instead of three.** Six were 14% faster than three on average,
but only 1% in the closest test, so noise sometimes decided. Three were chosen in 3 of 20 tests, and in 2 of 10 with the
test from before the correction, although a full game takes about 17% longer with them (see the next table). Six are 31%
faster than two on average. They won all ten tests above and eight of nine in the running app. This laptop sometimes
slows down to a twentieth of its speed for several seconds, which can still spoil a test. Computers that were already
tested are tested once more because of this.

### Tried and not used

These used nearly finished code, on the Browns game.

| Experiment | Result |
|---|---|
| Three or four Quick Sync decoders | 117–126 s and 102–116 s, against 100–108 s with six |
| Two or four processor decoders alongside six Quick Sync ones, instead of eight | 100–106 s and 104 s, against 104–108 s; no clear difference here, and eight suit faster processors |
| Reading the keyframes with Quick Sync | 5.8 s instead of 12.2 s, with identical samples; a possible next step |
| Reading the keyframes with Direct3D 11 | 22–24 s; slower |

### Side effects

- The 14 FFmpeg processes used up to 1.1 GB of memory together. Quick Sync ones took about 130 MB each, processor ones
  44 MB.
- Playing one game while another is analyzed stutters about as much as before: 36–52 frames per second for each angle
  with Quick Sync and 35–44 with the processor only, instead of 60.

### Not measured

- NVIDIA and AMD graphics, other Intel graphics, and desktop PCs. The test tries their decoders, but its choices there
  have not been compared with full games.

### Trying it on another computer

**Settings → Analysis → Film decoding** shows the test's results, and so does the first command below.
`A22_HW_DECODERS=<count>[:<decoder>]` replaces the test's choice to measure any other: `qsv`, `cuvid` (NVDEC),
`d3d11va`, `videotoolbox`, or another FFmpeg hwaccel, and `0` for the processor only.

```powershell
node -e "require('./src/main/hardware-test').testHardware().then((r) => console.table(r.results))"
$env:A22_HW_DECODERS = "6:qsv"
node scripts\benchmark-film.js $film --compare "$results\before" --out "$results\quick-sync"
```

The comparison must show identical clips and pairs. The benchmark records the setting, but not the processor time of
hardware decoders that AMP22 stops because others finished their work.

## First Windows attempt: one process per stretch

Measured December 30, 2026, at commit `f0c461e`, against commit `803a90f` (AMP22 2.1.0). The section above replaced
this approach.

**Started once for each stretch, at the same priority as the processor's workers, hardware workers did not make the
analysis clearly faster on this laptop.** The raised limit described in the next section did: the analysis takes 27%
less time than in 2.1.0.

| Full-game analysis, 2026 week 16 Browns | Elapsed, each run | Average | FFmpeg processor time | Decoded in hardware |
|---|---:|---:|---:|---:|
| 2.1.0 | 247.2 / 262.3 s | 254.8 s | 1,249 s | |
| **No hardware workers** | 180.9 / 197.4 / 173.1 / 187.9 s | **184.8 s** | 899 s | |
| 2 Direct3D 11 workers | 179.1 / 185.4 / 177.8 / 179.1 s | 180.4 s | 822 s | 20% |
| 4 Direct3D 11 workers | 194.3 / 176.2 / 194.6 / 174.1 s | 184.8 s | 768 s | 33% |
| 6 Direct3D 11 workers | 200.6 / 185.8 s | 193.2 s | 767 s | 41% |
| 2 Quick Sync workers | 208.1 s | 208.1 s | 926 s | 10% |
| 4 Quick Sync workers | 217.2 / 195.7 s | 206.5 s | 884 s | 18% |
| 6 Quick Sync workers | 227.9 s | 227.9 s | 903 s | 22% |

"Decoded in hardware" is the hardware workers' share of the 1,259 s of film that was decoded in full.

Every run found the same 390 clips, 188 pairs, and 184 play links as 2.1.0. All 18 runs of the new code also
agreed on every cut candidate and camera angle. The raised limit skips one of the 463 candidates that 2.1.0
found; its score (0.0398) is below the sensitivity chosen for this film (0.04).

Two Direct3D 11 workers averaged 4.4 s less than none, but identical runs without any differed by up to 24 s.
Leaving out other programs, the analysis used 3% less processor time in total with two of them, 7% less with
four, and 4–8% more with Quick Sync workers.

### Why it did not help

1. **Most stretches are short.** Of the 468 stretches decoded, 359 are about two seconds long, a single keyframe
   interval, and each one starts FFmpeg again. Decoding a single frame that way took 0.1 s in software, 0.2 s with
   Direct3D 11, and 0.7 s with Quick Sync.
2. **Copying frames back is slow**, except with Quick Sync's own decoder:

   | One FFmpeg process, with nothing else decoding | Frames per second | Processor time per frame |
   |---|---:|---:|
   | Software, one thread | 183–219 | 4.5–5.3 ms |
   | Direct3D 11, `-hwaccel d3d11va` | 129–166 | 2.8–5.0 ms |
   | DXVA2, `-hwaccel dxva2` | 153–180 | 3.3–4.3 ms |
   | Quick Sync, `-hwaccel qsv -hwaccel_output_format nv12` | 154–171 | 8.6–9.5 ms |
   | Quick Sync, `-c:v h264_qsv` | 713–741 | 1.8 ms |

   All of them gave exactly the same scene scores as software, byte for byte, for every frame of three one-minute
   stretches from the start, middle, and end of the film (10,890 frames).
3. **The processor is already full.** Eight software workers use all eight logical processors. During the analysis
   a Direct3D 11 worker reached only 30–54 frames per second, and each software worker slowed down from about 59
   to 32–51.

The Quick Sync runs in the first table used a temporary copy of AMP22 with `-c:v h264_qsv`.

### What came of it

In a separate test outside AMP22, two to six long-running Quick Sync processes decoded and shrank the same 468
stretches in 75–96 s, instead of 165–170 s for eight software workers. All 75,687 shrunken frames were identical to
software's. The section above builds on that.

### Machine and conditions

The laptop, film, and play weights are the ones in
[Selective scanning, measured on Windows](#selective-scanning-measured-on-windows), with Intel Iris Xe graphics
(driver 32.0.101.7026), AC power, and the Balanced plan. Worker counts went up and then back down, with at least
95 s of idle time before each run. Every run averaged 86–89 °C, and the reported processor performance fell below
20% of base speed at times. Normal desktop and remote-access software kept running. It used 2.0 to 3.1 of the
8 logical processors in the ten runs where this was recorded, usually more in the slower ones. The page cache was not
controlled.

## Media engine decoding and a calibrated limit, measured on Apple silicon

Measured December 30, 2026, against commit `803a90f` (AMP22 2.1.0).

| Full-game analysis | 2.1.0 | Now | Change |
|---|---:|---:|---:|
| 2026 week 16 Browns, elapsed, two runs each | 76.9 / 81.1 s | 54.5 / 54.8 s | **31% less** |
| 2026 week 7 Bengals, elapsed, two runs each | 102.7 / 100.2 s | 71.3 / 69.4 s | **30% less** |
| FFmpeg processor time, Browns / Bengals | 606 / 821 s | 351 / 486 s | 42% less |
| Clips, pairs, and play links | | | Identical in every run |

### What changed

1. **The media engine decodes alongside the processor.** On Apple silicon, six extra FFmpeg workers decode
   stretches with VideoToolbox while the eight usual workers keep decoding in software. H.264 and HEVC decoding
   is exact, so the scene scores were byte-for-byte identical to software decoding, here and in the comparison
   runs below. The media engine is slower than the processor on a single stretch (about 160 frames per
   second), but it reached about 600 with four streams and 690 with six. Its workers still use some processor
   time to copy and shrink frames, so the analysis is still limited by the processor and more workers add
   little: 2, 4, 6, and 8 took 71.5, 67–69, 66.4, and 65.2 s on the Browns film, against 76–83 s with none.
   This applies only to 8-bit 4:2:0 H.264 and HEVC. If a hardware decode fails, that stretch is decoded in
   software, and so is every stretch after it. Since then, each worker decodes many stretches, and
   [the hardware test](#the-hardware-test-corrected-and-measured-on-apple-silicon) decides how many workers to run; six is
   what AMP22 uses without one.
2. **The limit for decoding a stretch was raised from 1.5 to 2**, after checking it on all eleven full games
   available, not just one. Each game was first analyzed by decoding every frame, as ground truth. Then the
   selective analysis ran at both limits.

### Checking the limit on eleven games

All are 2026 Ravens All-22 recordings: 1920×1080 H.264 at 60000/1001 fps without B-frames, 4.4–6.0 GB each,
with a keyframe every 2 s (week 16) or 4 s (all others). Play weights came from the play-by-play, as in the app.
Times include media engine decoding at both limits.

| Game | Every frame | Limit 1.5 | Limit 2 | Same as every frame |
|---|---:|---:|---:|---|
| Week 1 Colts | 223 s | 97.6 s | 82.3 s | Yes |
| Week 2 Saints | 209 s | 72.1 s | 74.1 s | Yes |
| Week 3 Cowboys | 245 s | 111.8 s | 96.0 s | Yes |
| Week 4 Titans | 234 s | 89.7 s | 93.3 s | Yes |
| Week 5 Falcons | 271 s | 105.6 s | 79.6 s | Yes |
| Week 6 Browns | 225 s | 90.5 s | 70.4 s | Pairs and links yes; see below |
| Week 7 Bengals | 223 s | 84.7 s | 70.1 s | Yes |
| Week 8 Bills | 244 s | 94.5 s | 80.9 s | Yes |
| Week 9 Jaguars | 207 s | 76.2 s | 88.8 s | Yes |
| Week 10 Chargers | 220 s | 94.0 s | 75.3 s | Yes |
| Week 16 Browns | 266 s | 66.7 s | 52.8 s | Yes |
| **Total** | **2,567 s** | **983 s** | **864 s** | |

At both limits, every game produced the same clips, pairs (start and end), and play links as each other.
In ten games they also matched the full scan. In week 6 Browns, both limits miss a 0.5 s flash inside one
continuous shot, so one clip is not split in three. The camera is the same on both sides of the flash, so
neither keyframe check can see it. No pair or play link changes.

A higher limit decodes less at first, but more clips can then fail to pair up and need a second look. That is
why three games took a few seconds longer. Overall, analysis took 12% less time.

The limit is not a minimum for real cuts. Short clips that start and end within one keyframe stretch can leave
keyframes on both sides that look alike, with a change as low as 0.1. Those clips do not pair up, and the
double-check finds them at either limit. In a synthetic test, a brightness jump of 40 gray levels with
identical lines no longer counts as suspect by itself; 50 levels still does.

### Tried and not used

| Experiment | Result |
|---|---|
| Keyframe sampling on the media engine | Identical frames, but 24.5 s instead of 7.2 s; software already uses about six cores |
| `-skip_loop_filter all` | 20% less decoding time, but changes the frames, and so the scores |
| `-flags2 +fast` | No measurable difference |
| Starting fewer FFmpeg processes | Opening the film takes 0.05 s, so 513 processes cost little. Media engine ones take longer to start, and fewer of those [did help](#the-hardware-test-corrected-and-measured-on-apple-silicon) |

Shrinking each frame to 64×36 still costs about 30% of the processor time in a software scan of this film.
FFmpeg 6.0 has no VideoToolbox scaler, and other scaling methods change the scores.

### Machine and conditions

10-core Apple M1 Pro, 32 GB, macOS on AC power, Node 26.5.0, bundled FFmpeg 6.0. Each run was a fresh Node
process with at least 10 s between runs. Other desktop apps stayed open, and the page cache was not controlled.
The 2.1.0 and new runs alternated.

## Selective scanning, measured on Windows

Measured December 29, 2026, against commit `dda053f` (AMP22 2.0.0).

| Full-game analysis | Original | Now | Change |
|---|---:|---:|---:|
| Elapsed, average of two runs | 1,409 s (23 min 29 s) | 241 s (4 min 1 s) | **5.9 times faster** |
| FFmpeg processor time | 7,755 s | 1,276 s | 84% less |
| Film decoded in full | 100% | 29% | |
| Cut candidates (time and score) | 463 | 463 | Identical |
| Clips and camera pairs (start and end) | 390 and 188 | 390 and 188 | Identical |
| Play links, automatic detection | 184 of 184 expected | 184 of 184 expected | Identical |

### What changed

1. **Keyframes rule out most of the film.** AMP22 first decodes only the keyframes, one every two seconds
   here, as 320×180 grayscale samples. That takes 13 s for the whole game. Panning and zooming keep the same
   mix of line directions and change the picture gradually; a cut to another camera changes one or both
   sharply. `src/shared/continuity.js` adds the two changes together and skips stretches that stay below a limit.
2. **Only suspicious stretches are decoded.** Up to eight FFmpeg processes each decode one stretch from its
   keyframe and score it with the same filter as before. A score depends on the two frames before it, so
   when the first frame after a keyframe scores high, the stretch before it is decoded as well. The end of
   the film is always decoded, and so is the start of a film that was cut without re-encoding, because its
   first keyframe is hidden.
3. **Clips that do not pair up are scanned in full.** A missed cut joins two clips, which leaves one unpaired
   or makes the halves of a pair differ in length or camera angle. AMP22 decodes everything it skipped inside
   such clips and matches again, until nothing doubtful is left unscanned.
4. **A scaler without slow instructions.** Shrinking frames to 64×36 cost as much processor time as decoding
   them. FFmpeg's AVX2 scaler uses gather instructions, which Intel's 2023 security microcode made much slower
   on 6th- to 11th-generation processors. `-cpuflags +slowgather` selects FFmpeg's other scaler, whose output
   is identical byte for byte.
5. **Camera angles come from the keyframes already decoded** when one is close enough to the 35% and 65%
   points of a clip, instead of starting FFmpeg twice per clip (808 times for this film).

Films whose keyframes average less than 0.25 s or more than 12 s apart, and films with stretches that cannot
be read separately, are scanned in full as before, with the faster scaler. Existing analyses are not redone.

### Machine, film, and conditions

| Item | Value |
|---|---|
| Machine | Intel Core i7-1185G7 laptop (4 cores, 8 threads, microcode 0xBE), 32 GB RAM, Windows 11 Pro, AC power, Balanced plan, Microsoft Defender real-time protection on |
| Runtime | Node 26.15.0; bundled FFmpeg and FFprobe 6.1.1 |
| Film | 2026 week 16 Browns at Ravens All-22, 6,041,169,857 bytes (5.6 GiB), 5,926 s |
| Encoding | 1920×1080 H.264 at 60000/1001 fps, a keyframe every 120 frames, no B-frames |
| Play-by-play | 188 plays for `2026_16_CLE_BAL`, 184 certain to be on film; automatic play-cut detection |

Every frame of this film depends on the one before it, so `-skip_frame noref`, the original scan's only
shortcut, skipped nothing. The laptop also throttled: during the original scan the reported processor
performance swung between about 125% and 13% of its base speed. Doing less work therefore matters more here
than running more of it at once.

| Run, in order | Probe | Scan | Classify or double-check | Total | FFmpeg processor time |
|---|---:|---:|---:|---:|---:|
| Original 1 | 0.1 | 1,217.5 | 165.3 | 1,382.8 | Not recorded |
| Original with only the scaler changed | 0.1 | 788.9 | 152.8 | 941.8 | Not recorded |
| Original 2 | 0.1 | 1,270.6 | 165.1 | 1,435.8 | 7,755.3 |
| Now 1 | 0.1 | 231.0 | 9.6 | 240.8 | 1,282.9 |
| Now 2 | 0.1 | 237.8 | 3.0 | 241.0 | 1,268.1 |

Times are seconds, with at least 90 s of idle time before each run. Runs of nearly finished code before and
after "Original 2" took 240.0 and 248.6 s and are not averaged in. The page cache was not controlled, and
normal desktop and remote-access software kept running (10–20% processor use when idle). The scaler change
alone gave results identical in every field, including camera angles. In the running app, analyzing the same
film took 250.8 s and gave the same clips, pairs, and play links.

### Does skipping lose anything?

Clip boundaries, pairs, and play links are what users see, and all of them are identical. The measured camera
angles differ by 0.016 on average (0.18 at most, on a scale of -1 to 1) because they come from nearby frames;
sideline and end zone clips remain as clearly separated as before.

To test the limit itself, every frame's exact score was recorded once, and the selection was replayed against
that record with other limits, including unreasonable ones. The app used 1.5 (it now uses 2; see the
eleven-game check above); the smallest change at any clip boundary was 2.0.

| Limit | Decoded at first | Decoded in total | Pairs without the double-check | Pairs with it | Play links with it |
|---:|---:|---:|---:|---:|---|
| 1.2 | 39.6% | 40.5% | 188 | 188 | All identical |
| **1.5** | 28.4% | 29.4% | 188 | 188 | All identical |
| 2.0 | 19.2% | 20.4% | 188 | 188 | All identical |
| 2.5 | 14.6% | 34.0% | 169 | 188 | All identical |
| 3.0 | 8.7% | 74.1% | 106 | 188 | All identical |
| 4.0 | 1.5% | 99.2% | 18 | 188 | All identical |

From 2.25 up, one stray cut inside an otherwise well-matched pair goes unnoticed, so one clip ends about a
second later than in a full scan.

### Other encodings

The same footage was re-encoded to resemble other recorders, and each file was analyzed by the original and
the new code. Clips and pairs were identical for every file with automatic detection. The files in the second
table were also compared at a fixed threshold, with the same result.

Typical play, the first 492 s (15 plays), automatic detection, two runs each:

| Encoding | Original | Now | Speedup |
|---|---:|---:|---:|
| Original recording | 94.0 / 100.5 s | 13.7 / 14.7 s | 6.8 times |
| H.264, Intel hardware encoder, 250-frame keyframe interval, B-frames | 84.2 / 75.1 s | 18.3 / 17.5 s | 4.4 times |
| HEVC, Intel hardware encoder, 120-frame keyframe interval, B-frames | 99.8 / 102.9 s | 18.6 / 19.8 s | 5.3 times |

The hardest four minutes, with several stray cuts that keep clips from pairing up, automatic detection, one
run each:

| Encoding | Original | Now | Speedup |
|---|---:|---:|---:|
| Original stream in an MKV file | 59.4 s | 20.6 s | 2.9 times |
| H.264, keyframe every 0.5 s | 50.0 s | 8.2 s | 6.1 times |
| H.264, constant bitrate, low delay, keyframe every 4 s | 62.5 s | 20.2 s | 3.1 times |
| H.264, keyframes on cuts and at least every 4 s, B-frames | 61.6 s | 23.4 s | 2.6 times |
| H.264, keyframe every 8 s, B-frames | 87.4 s | 56.9 s | 1.5 times |
| H.264, 720p at 30 fps, keyframe every 2 s, B-frames | 24.0 s | 10.0 s | 2.4 times |
| H.264, 720p at 30 fps, x264 defaults | 26.5 s | 18.7 s | 1.4 times |
| HEVC, keyframe every 2 s, B-frames | 41.6 s | 11.4 s | 3.6 times |
| H.264, variable frame rate with gaps, B-frames | 53.7 s | 34.4 s | 1.6 times |
| H.264, timestamps starting at 7.3 s, B-frames | 54.7 s | 19.1 s | 2.9 times |
| H.264, picture starting 1.5 s after the sound | 46.9 s | 9.4 s | 5.0 times |
| Original stream cut without re-encoding (a different four minutes) | 55.5 s | 12.6 s | 4.4 times |
| *Scanned in full:* H.264 with open keyframe groups | 43.8 s | 38.5 s | 1.1 times |
| *Scanned in full:* H.264, keyframe every 30 s | 188.6 s | 162.2 s | 1.2 times |
| *Scanned in full:* H.264, only keyframes (one minute) | 10.4 s | 6.0 s | 1.7 times |

Films with frequent keyframes and none of the skippable B-frames that already helped the original scan gain
the most. In two of these files the scan skipped 2 of 164 and 1 of 98 candidates; all three scored below the
sensitivity that automatic detection chose, so no clip changed.

Keyframe times needed care. When FFmpeg skips packets in an MP4 file with B-frames, it loses track of how
later frames are reordered for display and reports keyframes up to several frames off (0.55 s in the
variable-frame-rate file). AMP22 looks up the exact times with FFprobe, which takes about a second for a full
game.

### Tried and not used

| Experiment | Result |
|---|---|
| Direct3D 11 or DXVA2 decoding | Identical frames and about 20 times less processor time to decode, but copying frames back limited it to 93–210 fps, versus 560–690 fps for decoding and scaling in software |
| Intel Quick Sync decoding with GPU scaling | 690–800 fps, but only on Intel graphics, and the scaled pixels differ |
| Compressed frame sizes to find cuts | Ordinary frames of this recording vary too much in size |
| Matching keyframes after shifting for camera movement, or comparing their colors | Separated cuts from pans no better, or worse, than the two changes used |
| The scaler flag for clip exports and player tracking | Identical output, 0–5% faster; not worth changing |

### Limits of these measurements

- One game, one laptop. The re-encoded files share its footage. AMD, NVIDIA, and newer Intel systems, hard
  disks, and Macs were not measured.
- The limit was chosen on this film; the eleven-game check above was done later. On other film a cut could
  fall below it; the double-check is there to find it, at the cost of decoding more.
- Macs use the same selective scan, and Intel Macs the same scaler setting. Gather instructions exist only on
  Intel and AMD processors, so Apple silicon is not affected.

### Reproducing the measurements

Close AMP22 and other video tools first; the benchmark stops if it finds any running. In PowerShell:

```powershell
npm ci
git worktree add ..\amp22-before dda053f
$film = "$HOME\Videos\a22vBrowns.mp4"
$results = New-Item -ItemType Directory "$env:TEMP\amp22-performance"

node scripts\benchmark-film.js $film --source ..\amp22-before\src --out "$results\before"
node scripts\benchmark-film.js $film --compare "$results\before" --out "$results\after"
```

`--compare` reports what differs and fails if clips, pairs, or linked plays do. Add
`--play-weights weights.json` to both commands to follow the app's automatic play-cut detection: a JSON array
with one number per play in game order, `1` if it should be on film, `0.5` for a penalty before the snap, and
`0` for anything else. Each results folder must be new. It holds `analysis.json` and `metrics.json`, which
contain the film's location, so keep them private. On macOS the same options work with `/` paths.

## Earlier experiments on Apple M1 Pro

These measurements predate selective scanning. They describe a scan of every frame, which AMP22 now uses only
as a fallback, and `-filter_threads 2` now applies to it on every platform. To repeat them, check out commit
`f65a0fe`.

Measured November 6, 2026, starting from clean AMP22 0.5.0 commit
`6bec5f34df70fa63d8214507e914954d00456639` in an isolated worktree.
[PR #13](https://github.com/apulianas/AMP22/pull/13) was reference material only:
none of its processing changes were imported, and it remains unmerged.

### Recommendation and retained change

Retain **`-filter_threads 2` on the scene-scan filter graph only, on native
Apple Silicon macOS**. Keep automatic decoder threading, individual orientation
frame extraction with four concurrent clip workers, and software decoding.
Other platforms keep their previous command options.

The alternating Bengals confirmation runs averaged **241.08 s before versus
220.92 s after: 8.4% less elapsed time**, not a multiple-fold speedup. Their scan
averages were 197.60 s versus 178.99 s (9.4% less). Scan helper CPU time fell from
1,562.90 to 1,392.89 CPU-seconds (10.9% less). A later clean Saints control and
the actual retained implementation took **228.37 s versus 211.88 s** (7.2%
less elapsed time; one clean comparison, not an independent repeated-trial
estimate). Do not generalize these percentages to all films or Macs.

No decoder cap, batching, hardware acceleration, queue redesign, new setting,
cache invalidation, playback change, or single-file progressive loading ships
with this change.

### Machine, inputs, and measurement conditions

| Item | Value |
|---|---|
| Machine | 10-core Apple M1 Pro, 32 GiB RAM, native arm64, AC power |
| Runtime | Node 26.5.0; locked `ffmpeg-static` binary reporting FFmpeg 6.0 |
| Primary film | `w7vBengals/bengalsA22.mp4`, 5,094,927,762 bytes (4.75 GiB), 5,003.483 s |
| Second film | `w2vSaints/SaintsA22.mp4`, 4,757,487,124 bytes (4.43 GiB), 4,670.184 s |
| Both sources | 1920x1080 H.264, 60000/1001 fps, one full-game file containing both camera angles |
| Cut threshold | 0.1; scan candidate floor 0.06; minimum cut gap 0.4 s |

Original recordings were opened read-only by FFmpeg. File size and modification
time were checked before/after each run; neither changed. No three-file import,
film conversion, or trimmed proxy was used.

Each measurement launched a fresh Node process, performed fresh analysis
(not an app-cache hit), and wrote results outside the checkout. CPU benchmarks
ran sequentially, with no tests, exports, or deliberately concurrent analysis.
Full confirmation runs had 20-second gaps. Normal desktop/system processes
remained present; this was not a dedicated, pristine OS environment.
`pmset -g therm` reported no thermal/performance warning. No privileged cache
purge was used: **OS page-cache state is not controlled**, and the first run is
not claimed to be cold. All later runs benefited to an unknown extent from
previous access.

The first probe took 5.29 s versus 0.12 s on the next run despite only 0.06
helper CPU-seconds each. This is a startup/wall-time effect, not evidence that
the analysis algorithm became faster. Dependencies were installed before
measurements; no builds or native tests ran alongside the primary benchmarks.

The harness records every helper's complete arguments, wall time, exit code,
user/system CPU time via macOS `/usr/bin/time -p`, and grayscale-frame SHA-256
hashes. It also samples system load/free memory every two seconds.
**CPU percentages below are aggregate helper CPU time / phase wall time;
100% means one fully occupied core.** Node's feature scoring and pairing CPU
are not included in that helper CPU figure. GPU/media-engine time and power
consumption are not measured.

Initial runs checked for competing media/apps at startup only. A second
session subsequently opened a test Electron instance around 22:22:54 UTC,
during the final original Saints control. That control is excluded from clean
comparisons. The whole original Saints ABBA block is treated as exploratory,
since preceding validation in that session could not be ruled out. The owner
closed its app and paused validation before the clean repeat. The final harness
also checks for competing FFmpeg, FFprobe, Electron, or AMP22 processes every
two seconds and cancels an interfered run. Both clean Saints runs recorded
zero detected interference. This conservative detector may also refuse an
unrelated idle Electron app; it does not terminate someone else's job.

### Full-game measurements

All phase times below are seconds; pairing is milliseconds. Total includes
small harness/serialization overhead. The first six rows used byte-identical
0.5.0 media code; candidate arguments were changed only by the benchmark
instrumentation. The final row ran the retained production code without
benchmark option overrides.

| Film / run, in execution order | Probe | Scan | Classify | Pair (ms) | Total |
|---|---:|---:|---:|---:|---:|
| Bengals baseline 1 | 5.293 | 204.03 | 44.32 | 1.37 | 253.64 |
| Bengals baseline 2 | 0.121 | 193.64 | 41.48 | 1.15 | 235.25 |
| Bengals filter=2, confirmation 1 | 0.123 | 180.64 | 44.06 | 1.37 | 224.82 |
| Bengals control 3 | 0.130 | 205.84 | 43.75 | 1.35 | 249.73 |
| Bengals filter=2, confirmation 2 | 0.119 | 177.33 | 39.56 | 1.09 | 217.02 |
| Bengals control 4 | 0.106 | 189.36 | 42.97 | 1.24 | 232.44 |
| Saints clean control, automatic filters | 0.119 | 187.60 | 40.65 | 1.04 | 228.37 |
| Saints retained code, filter=2 | 0.133 | 170.81 | 40.94 | 1.38 | 211.88 |

The primary headline compares the two alternating confirmation controls with
the two candidates, rather than comparing just the slow first startup against
the fastest candidate. All four Bengals controls ranged from 232.44 to 253.64 s;
both candidates were faster than every control, but classification still varied
from 39.56 to 44.32 s without any classification changes. These are small-sample
home-machine results, not confidence intervals.

| Full run | Scan helper CPU % | Classification helper CPU % |
|---|---:|---:|
| Bengals baseline 1 / 2 | 763 / 816 | 800 / 861 |
| Bengals confirmation control 3 / 4 | 760 / 825 | 815 / 832 |
| Bengals filter=2, 1 / 2 | 772 / 785 | 810 / 898 |
| Saints clean control / retained | 779 / 742 | 823 / 816 |

For completeness, the quarantined/exploratory Saints block was:

| Run | Probe | Scan | Classify | Pair (ms) | Total |
|---|---:|---:|---:|---:|---:|
| Original control 1 | 0.117 | 187.22 | 41.04 | 1.30 | 228.38 |
| Original filter=2, 1 | 0.110 | 178.13 | 44.71 | 1.51 | 222.96 |
| Original filter=2, 2 | 0.794 | 176.62 | 41.39 | 3.46 | 218.81 |
| Original control 2, competing app appeared | 0.134 | 189.67 | 40.58 | 1.17 | 230.39 |

The supplied earlier 271.34 s baseline and 750.66 s PR #13 measurement are
historical exploratory observations, not controls pooled into these results.

### Isolated staged experiments

#### Decoder threads, then filter threads

Two nominal 180-second scan windows started at 0 and 2,400 s in the original
Bengals file. Thread-count order was reversed in the second window. Except for
the option being varied, commands matched 0.5.0. Because output `-t 180` is
downstream of scene selection, FFmpeg processes through the next selected cut:
the last emitted timestamps were 187.683 and 183.073 s relative to the window
start. These are matched-work comparisons, **not exact 180-second decode
throughput estimates**. Seeking into the second window also changes timestamp
origin/printed precision; window JSON should not be compared literally to
full-game timestamps.

| Scan configuration | Window 1 elapsed | Window 2 elapsed | Helper CPU %, windows 1 / 2 |
|---|---:|---:|---:|
| Automatic decoding, automatic filters | 7.12 | 7.36 | 843 / 796 |
| Decoder `-threads 2` | 23.73 | 23.08 | 240 / 238 |
| Decoder `-threads 4` | 12.15 | 12.60 | 463 / 432 |
| Decoder `-threads 6` | 8.61 | 8.68 | 670 / 650 |
| Decoder `-threads 8` | 7.51 | 7.73 | 784 / 737 |
| Decoder `-threads 10` | 7.16 | 7.38 | 836 / 785 |
| Automatic decoding, `-filter_threads 1` | 7.25 | 7.29 | 701 / 682 |
| Automatic decoding, `-filter_threads 2` | 6.86 | 7.06 | 773 / 749 |
| Automatic decoding, `-filter_threads 4` | 7.18 | 7.12 | 769 / 776 |

The decoder two-thread cap reproducibly costs about 3.2x on these windows.
Automatic decoding is at least as good as the sensible explicit counts tested.
The modest filter=2 signal was the only scan change advanced to full-game
confirmation. Do not confuse **filter threads** with **decoder threads**.

#### Orientation extraction, independently of scanning

Each trial classified the same 40 clips distributed across the full game
(`floor(i * 302 / 40)`, i=0..39), using the baseline cut boundaries, four clip
workers, and the original 35%/65% sample times. Each method was repeated in
reverse configuration order. Batched extraction used two independent input
seeks, trimmed each to its first frame, then concatenated two grayscale frames
in one process; it did not decode the entire interval between samples.

| Extraction configuration | Trial 1 | Trial 2 |
|---|---:|---:|
| Individual, automatic decoding/filtering | 6.03 | 5.90 |
| Batched, automatic decoding/filtering | 5.93 | 5.89 |
| Individual, decoder=1 | 10.28 | 10.11 |
| Batched, decoder=1 | 10.14 | 10.03 |
| Individual, decoder=1 and filters=1 | 9.98 | 9.96 |
| Batched, decoder=1 and filters=1 | 9.85 | 9.84 |
| Individual, decoder=2, filters auto / 1 | 6.44 / 6.32 | 6.44 / 6.41 |
| Individual, decoder=4, filters auto / 1 | 5.84 / 5.66 | 5.81 / 5.74 |
| Individual, decoder=6, filters auto / 1 | 5.89 / 5.75 | 5.89 / 5.68 |
| Individual, decoder=8, filters auto / 1 | 6.10 / 5.89 | 5.95 / 5.84 |

Automatic individual and automatic batched trials both consumed about 49.9-50.1
helper CPU-seconds (829-848% and 845-848% utilization respectively). The
decoder=1/filter=1 trials used about 37.7 CPU-seconds but took almost ten seconds.
Lower CPU consumption alone does not establish a throughput improvement.

Batching's approximately 0-2% difference is too small to justify another
extraction path. Moderate explicit decoder counts had only a small staged
signal, below the observed full-game classification variation; they were not
promoted or claimed as improvements. Every staged extraction produced exactly
the same 80 raw grayscale-frame hashes and all 40 orientation scores.

#### VideoToolbox and CPU-frame transfers

The bundled binary advertises VideoToolbox. Both of these working paths were
tested against the best CPU configuration, with the original CPU-only filters:

1. Input `-hwaccel videotoolbox`: FFmpeg's implicit transfer to software frames.
2. Additionally `-hwaccel_output_format videotoolbox_vld`, followed by
   `hwdownload,format=nv12` before `scale`/`select` or grayscale conversion.

| Method | Scan window 1 / 2 | 40-clip classification, trials 1 / 2 |
|---|---:|---:|
| CPU, automatic decoder | 7.12 / 7.36 | 6.03 / 5.90 |
| CPU, automatic decoder, scan filters=2 | 6.86 / 7.06 | Unchanged individual path |
| VideoToolbox, implicit transfer | 57.88 / 58.41 | 14.50 / 14.70 |
| VideoToolbox, explicit download | 57.59 / 57.52 | 13.92 / 13.74 |

Hardware scan helper utilization was only about 68-70%, versus roughly
749-773% for the best staged CPU scan. Its longer wall time includes hardware
decode/session overhead, transfer, and software filters; no reliable attribution
to each component or power savings is available. `-skip_frame noref` remained
in the scan command; hardware advertising support does not prove equivalent
reference-frame skipping or a benefit for this workload.

Both hardware paths preserved all window candidates and all 80 sampled frame
hashes/orientation scores. They are compatible here but substantially slower.
There was no reason to spend full-game runs on these rejected paths.

### Correctness, application behavior, and remaining limitations

| Comparison | Result |
|---|---|
| All six Bengals full runs | Identical info, 308 candidates, cut boundaries, 302 clips, orientation scores, and all fields of 150 camera pairs |
| All six Saints full runs, including exploratory ones | Identical info, 305 candidates, cut boundaries, 289 clips, orientations, and all fields of 140 pairs |
| Bengals orientation inputs | All 604 raw-frame hashes identical in every full run |
| Clean Saints orientation inputs | All 578 raw-frame hashes identical between control and retained code |
| All staged scan variants | Exact candidate times/scores match the automatic CPU reference within each respective window |
| Low cut sensitivity | Regression fixture at threshold 0.03 retains both subtle cuts; candidate scores also match the original automatic-filter command |

For reproducibility, SHA-256 of JSON containing sorted `[sample timestamp,
frame SHA-256]` entries was:

```text
Bengals: eb7d3d1bd2c546a4e1b7f316360ea45c82b6d94c428df25b5670c5aa10a28b80
Saints:  2650c1ee1b326a7841b98c102f19cc97e8d82707147c304b7d94da8b8fb78da0
```

The actual running app used an isolated `A22_USER_DATA` directory, actual 2026
week 7 CIN/BAL play-by-play, and only `bengalsA22.mp4` in single-file mode. All
151 play-to-pair mapping entries matched baseline, with 150 linked plays.
Twelve selections distributed across all four quarters settled in 21.5-287.4 ms
(median 94.3 ms). Opening plus requesting cached analysis took 3.5 ms, returned
the same clip data, and did not launch another scan. Cancelling a forced
analysis at the beginning of its scan rejected with `Cancelled` in 123.5 ms;
the existing cached result remained usable. Analysis version/key semantics
are unchanged.

Actual first-linked-play images from Q1/Q2/Q3/Q4 were inspected, not just
counts. The **existing Q1/Q2 sequence-alignment mismatch remains**: Q2 15:00,
D. Henry at CIN 49, maps to zero-based pair 34 (sideline 1179.670 s, end zone
1197.690 s), showing a formation around BAL 36. It is the same mapping and
footage as baseline, not a new scan regression. The first-quarter kickoff,
third-quarter kickoff, and fourth-quarter CIN 12 formation were plausible
spot checks, not verification of every snap or play result. Use existing
**Link clip ↔ play** and **No film** corrections; 150 pairs do not certify
correct alignment.

Four plays, one per quarter, were also sampled at 1x, 0.5x, and 0.25x, after a
one-second warm-up with three seconds of measurement each. In the final pass:

| Rate | Sideline dropped / total, by play | End zone dropped / total, by play |
|---|---|---|
| 1x | 0/180, 0/181, 0/180, 0/180 | 0/180, 5/181, 0/181, 1/181 |
| 0.5x | 7/91, 5/91, 2/91, 15/91 | 3/91, 5/90, 0/90, 2/90 |
| 0.25x | 0/45, 0/46, 0/45, 0/45 | 0/45, 0/46, 0/45, 0/45 |

Maximum sampled inter-angle `currentTime` offset difference was 23.45 ms.
**Half-speed is not consistently drop-free; neither is 1x in these samples.**
These app checks occurred after the benchmark pause ended, so they are not
isolated playback performance benchmarks or before/after evidence of a playback
improvement. Playback code was not changed. The full file still completes
before play links are published; progressive loading remains deferred.

Documentation/screenshots: existing screenshots are unchanged and screenshot
refresh is **not applicable** because this is an internal processing-option
change with no new UI or controls. Private validation captures were taken only
from the real running app and real game film, not used as replacement product
screenshots or as proof that all automatic links are correct.

### Reproducing the measurements

Install locked dependencies with `npm ci`. On this Mac, set the source and a
fresh parent output directory (never place outputs over an original recording):

```sh
FILM="$HOME/Movies/2026 Ravens Games/w7vBengals/bengalsA22.mp4"
RESULTS="$(mktemp -d /tmp/amp22-performance.XXXXXX)"

# Baseline-equivalent scan command on this branch: explicitly remove the filter cap.
node scripts/benchmark-film.js "$FILM" --scan-filter-threads auto --out "$RESULTS/control-1"
sleep 20
# Actual production defaults, with no benchmark option overrides.
node scripts/benchmark-film.js "$FILM" --out "$RESULTS/retained-1"
sleep 20
node scripts/benchmark-film.js "$FILM" --out "$RESULTS/retained-2"
sleep 20
node scripts/benchmark-film.js "$FILM" --scan-filter-threads auto --out "$RESULTS/control-2"
```

Each output directory must be new. `analysis.json` contains the results;
`metrics.json` contains timings, command options, helper CPU, frame hashes,
source code hash, startup/cache notes, and interference diagnostics. Keep
these local: reports/analysis contain the source file path. Do not run tests,
exports, another AMP22 instance, or other analysis during a measurement.
The harness deliberately refuses/cancels competing media/app jobs. At that
commit it uses macOS `/usr/bin/time` and `ps` and does not run on Windows.

Compare full results and every sampled frame, excluding only volatile analysis
metadata such as creation time:

```sh
node - "$RESULTS/control-1" "$RESULTS/retained-1" <<'NODE'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [before, after] = process.argv.slice(2);
const read = (dir, file) => JSON.parse(fs.readFileSync(`${dir}/${file}.json`));
const a = read(before, 'analysis'), b = read(after, 'analysis');
for (const key of ['info', 'candidates', 'clips', 'pairs']) assert.deepEqual(a[key], b[key], key);
function frames(dir) {
  return read(dir, 'metrics').commands.flatMap(c => {
    const times = c.args.flatMap((v, i) => v === '-ss' ? [c.args[i + 1]] : []);
    return c.frames.map((hash, i) => [times[i], hash]);
  }).sort((a, b) => a[0].localeCompare(b[0]));
}
assert.deepEqual(frames(before), frames(after), 'raw orientation samples');
console.log('Identical candidates, clips, orientations, pairs, and sampled frames');
NODE
```

To reproduce individual staged variables:

```sh
node scripts/benchmark-film.js "$FILM" --mode scan --seconds 180 --start 0 \
  --scan-filter-threads auto --threads 2 --out "$RESULTS/scan-decoder-2"
node scripts/benchmark-film.js "$FILM" --mode scan --seconds 180 --start 2400 \
  --scan-filter-threads 2 --out "$RESULTS/scan-filter-2"
node scripts/benchmark-film.js "$FILM" --mode classify \
  --analysis "$RESULTS/control-1/analysis.json" --samples 40 --out "$RESULTS/individual"
node scripts/benchmark-film.js "$FILM" --mode classify --batch \
  --analysis "$RESULTS/control-1/analysis.json" --samples 40 --out "$RESULTS/batch"
node scripts/benchmark-film.js "$FILM" --mode scan --seconds 180 \
  --scan-filter-threads auto --hardware videotoolbox --out "$RESULTS/hardware-implicit"
node scripts/benchmark-film.js "$FILM" --mode scan --seconds 180 \
  --scan-filter-threads auto --hardware download --out "$RESULTS/hardware-download"
```

`--threads N` changes input decoding only. `--filter-threads N` changes software
filter threading for the measured phases; `--scan-filter-threads auto|N`
overrides scan filtering independently. Omit these flags to measure production
defaults; automatic decoder selection remains the default. Use `--samples 302`
with Bengals classification mode to cover every clip rather than the staged
subset. Always reverse/repeat configuration order and compare output content
before accepting a timing difference. Ctrl-C cancels the helper processes.

Focused regression command:

```sh
node --test test/benchmark-film.test.js test/media.test.js test/scenes.test.js \
  test/orientation.test.js test/pairing.test.js test/align.test.js test/film-workflows.test.js
```

Result: **30 passed, 0 failed, 1 skipped** (the existing opt-in native split-film
workflow test). Real single-file app checks above cover the requested workflow;
no synthetic three-file import was substituted.
