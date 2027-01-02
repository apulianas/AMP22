# Player tracking

How AMP22 follows a player from one click, how that was checked against film marked by hand, and where it still goes
wrong. It runs on the processor, on your computer, with no model to download and nothing sent anywhere.

## How a player is followed

1. **The play is decoded once** into 640×360 frames at 30 per second. The same pass makes a copy in which every frame
   can be jumped to at once, for scrubbing. 960×540 frames tracked no better and took twice as long.
2. **The field is recognised by color.** All-22 film is mostly grass, so its color is the most common one in the play.
   Shade still counts as field; paint and uniforms never do. What is left standing on the field is people.
3. **The camera's own movement is measured on the painted lines** and taken out. What remains is how the player moves,
   which is smooth enough to predict.
4. **Three kinds of evidence have to agree**: what the player looks like, the colors of their uniform, and where someone
   running at human speed could be. Where players cross, up to eight possible paths are kept, and the frames after the
   crossing decide between them. Teammates nearby are followed too, so that one of them is not mistaken for the player.
5. **Both directions.** The player is followed from the click to the start of the play and to its end. With more than
   one pick, the film between two picks is followed from both ends and joined where they agree, so a correction also
   repairs the film before it, and only the part next to the new pick is done again.
6. **Places to check** are where a teammate passed close enough that the circle could have changed hands, where the player
   came out of a pile, and where they were last seen if they were not found again.

## Measured on real film

Measured January 2, 2027, on a 10-core Apple M1 Pro. The film is 12 clips from eight plays in four Ravens games, six from
each camera: night and afternoon, field half in shade, and purple, white, and orange uniforms. 58 players were followed by
hand for 824 seconds in total, 8,063 positions. A position is right when it is within 0.42 body heights of the player's chest;
a player is fully right when at least 97% of their positions are.

| One click, whole play | Right | On someone else | Lost | Fully right |
|---|---:|---:|---:|---:|
| AMP22 2.3.0, clicked early in the play | 80.7% | 12.6% | 6.7% | 31 of 58 |
| OpenCV CSRT, a widely used general tracker | 91.2% | 8.4% | 0.4% | 46 of 58 |
| **Now** | **95.6%** | **4.2%** | **0.2%** | **50 of 58** |
| AMP22 2.3.0, clicked at a random moment | 35.9% | 10.0% | 54.2% | 3 of 232 |
| **Now, clicked at a random moment** | **90.9%** | **7.3%** | **1.9%** | **183 of 232** |

2.3.0 only followed forward from the click. Judged on that part alone, it was right 76.0% of the time from random moments,
and fully right for 127 of 232.

| Clicking again wherever it is wrong, until fully right | AMP22 2.3.0 | Now |
|---|---:|---:|
| Clicks per player, on average | 2.45 | **1.29** |
| Done in one click | 29 of 58 | **50 of 58** |
| Not done after eight | 3 | **0** |
| Waiting per player | 9.5 s | **1.3 s** |

- **Time.** Following a player through a 25-second play takes about 2 seconds: 1 if the play has been open for a few
  seconds, 3 if it has only just been opened. Before, it took 3.7 for the part after the click. Seeing who is under the crosshair takes about 1 ms.
- **Places to check** catch most mistakes, not all. Of 290 followed players, 52 went wrong somewhere. 34 of those had a
  mark where it happened, from 0.7 seconds before to 2.5 after. For the other 18, only playing the clip shows it. Players
  followed correctly had 1.4 marks on average, and 78 of 238 had none.
- **The crosshair.** In 134 clicks on empty grass and paint it found no one; in 290 on players it found every one.
- **The camera's movement** is within 0.08 pixels of a feature-tracking reference (OpenCV) for half of 4,835 frame pairs,
  and within 0.47 for 99%, at 960×540. Crisper film is harder than it looks, since a yard line is then one pixel wide; the
  tests draw such film and require 0.6 pixels at 640×360.
- **Scrubbing.** From moving the playhead to the exact frame on screen takes 5 ms at the median, against 58–95 before.
  The copy that makes this possible takes about 1.5 seconds and 36 MB for each camera of a 25-second play. It is made in
  the background, and removed when the editor closes.
- **The snap.** In 43 plays from the same games, 36 were given a snap and 7 were left without one. Twelve plays were
  compared by eye with the moment the ball moves, in steps of 0.1 to 0.2 seconds: ten were within about 0.2 seconds of
  it, and two within 0.35, one early and one late. That is close enough to trim by, but mark the snap yourself where it
  has to be exact.

## Where it goes wrong

This is assisted tracking, not a verified trajectory. Check the circle before you rely on it.

- **Piles and close crossings between teammates** are still the main cause of mistakes: in the end zone view of a run up
  the middle, the ball carrier can vanish behind a lineman in the same uniform. That is what the places to check are for.
- **Players who leave the picture** are found again only if they come back near where they would be expected.
- **Other film** was hardly tested. Six more games were looked at by eye, without marking players by hand. All of it is NFL
  All-22 at 1080p: not college or high school film, close-ups, or handheld cameras.
- **Windows and Intel Macs** run the same code, and the automatic tests follow a drawn player through a video file on both.
  Real film, the timings above, and the editor in the running app were only checked on the M1 Pro.
