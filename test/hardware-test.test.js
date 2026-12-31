'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HardwareTest, testHardware, sampleFilm, takeTurns, choose, thisMachine } = require('../src/main/hardware-test');

test('hardware is chosen only when clearly faster, with no more decoders than help', () => {
  const quickSync = (count, speed) => ({ decoder: 'qsv', name: 'Intel Quick Sync', count, speed });
  const direct3d = (count, speed) => ({ decoder: 'd3d11va', name: 'Direct3D 11', count, speed });
  assert.deepEqual(choose([quickSync(3, 1.6), quickSync(6, 1.9)]), { decoder: 'qsv', count: 6 });
  assert.deepEqual(choose([quickSync(3, 1.85), quickSync(6, 1.9)]), { decoder: 'qsv', count: 3 }, 'about as fast with fewer');
  assert.deepEqual(choose([quickSync(3, 1.2), direct3d(3, 1.5)]), { decoder: 'd3d11va', count: 3 });
  assert.deepEqual(choose([quickSync(3, 0.8), quickSync(6, 1.08)]), { decoder: null, count: 0 });
  assert.deepEqual(choose([{ decoder: 'cuvid', name: 'NVIDIA NVDEC', problem: 'unavailable' }]), { decoder: null, count: 0 });
  assert.deepEqual(choose([]), { decoder: null, count: 0 });
});

test('the sample is as heavy as recorded film, however many cores made it', async () => {
  const megabits = (await sampleFilm()).length * 8 / 1e6;
  const seconds = 240 / (60000 / 1001);
  assert.ok(Math.abs(megabits / seconds - 8) < 0.5, `${(megabits / seconds).toFixed(1)} Mbps`);
});

test('decoders are not timed while those before them finish what they were given', async () => {
  // Two decoders share all that this computer can do: one frame per millisecond. After its turn, each has 200 left.
  const decoders = [];
  let time = performance.now();
  const advance = () => {
    for (const now = performance.now(); time < now; time++) {
      const active = decoders.filter((d) => d.left > 0);
      for (const d of active) {
        d.done += 1 / active.length;
        if (!d.fed) d.left -= 1 / active.length;
      }
    }
  };
  for (let i = 0; i < 2; i++) {
    decoders.push({
      done: 0,
      left: 0,
      fed: false,
      get frames() {
        advance();
        return this.done;
      },
      setFed(fed) {
        advance();
        this.fed = fed;
        if (fed) this.left = 200;
      },
      setLowPriority() {},
    });
  }
  const [processor, extra] = decoders;
  const [alone, both] = await takeTurns([[processor], [processor, extra]], decoders, [processor], { rounds: 1 });
  assert.ok(Math.abs(both / alone - 1) < 0.05, `another decoder seems to be ${(both / alone).toFixed(2)} times as fast`);
});

test('the test measures decoders that work and reports those that do not', async () => {
  // The processor stands in for graphics hardware, which these tests cannot count on.
  const { choice, results } = await testHardware({
    rounds: 1,
    methods: [
      { decoder: 'none', name: 'Stand-in', counts: [1, 2] },
      { decoder: 'no_such_decoder', name: 'Missing', counts: [1] },
    ],
  });
  assert.deepEqual(results.map(({ decoder, count, problem }) => [decoder, count, problem]),
    [['none', 1, undefined], ['none', 2, undefined], ['no_such_decoder', undefined, 'unavailable']]);
  assert.ok(results.slice(0, 2).every(({ speed }) => speed > 0));
  assert.match(results[2].detail, /no_such_decoder/);
  assert.notEqual(choice.decoder, 'no_such_decoder');
  await assert.rejects(testHardware({ signal: AbortSignal.abort() }));
});

/** The service with an in-memory store. `finish` ends the running test, which otherwise goes on until it is stopped. */
function service({ store = {}, machine = 'laptop' } = {}) {
  const runs = [];
  const changes = [];
  const hardware = new HardwareTest({
    machine,
    store: { get: () => store, set: (data) => { store = JSON.parse(JSON.stringify(data)); } },
    onChange: (status) => changes.push(status.running),
    test: ({ signal }) => new Promise((resolve, reject) => {
      runs.push({ resolve, reject });
      signal.addEventListener('abort', () => reject(new Error('Stopped')));
    }),
  });
  return { hardware, runs, changes, stored: () => store };
}

const outcome = { choice: { decoder: 'qsv', count: 6 }, results: [{ decoder: 'qsv', name: 'Intel Quick Sync', count: 6, speed: 1.9 }] };

test('each computer is tested once, and everyone who asks waits for the same test', async () => {
  const { hardware, runs, changes, stored } = service();
  assert.equal(hardware.choice(), undefined);
  const waiting = [hardware.ensure(), hardware.ensure(), hardware.run()];
  assert.equal(hardware.status().running, true);
  runs[0].resolve(outcome);
  await Promise.all(waiting);
  await hardware.ensure();
  assert.equal(runs.length, 1);
  assert.deepEqual(changes, [true, false]);
  assert.deepEqual(hardware.choice(), outcome.choice);
  assert.ok(hardware.status().testedAt);

  // The same profile on another computer, and later on the first one again.
  const moved = service({ store: stored(), machine: 'desktop' });
  const tested = moved.hardware.ensure();
  moved.runs[0].resolve({ choice: { decoder: null, count: 0 }, results: [] });
  await tested;
  assert.equal(moved.hardware.choice().count, 0);
  assert.deepEqual(service({ store: moved.stored() }).hardware.choice(), outcome.choice);
});

test('a new graphics card makes it another computer, but the displays of a remote session do not', () => {
  const intel = { vendorId: 0x8086, deviceId: 0x9a49 };
  const nvidia = { vendorId: 0x10de, deviceId: 0x2684 };
  const microsoft = { vendorId: 0x1414, deviceId: 0x8c };
  const machine = thisMachine([intel]);
  assert.match(machine, /\|8086:9a49$/);
  // Windows lists a card once for every way to prefer it.
  assert.equal(thisMachine([intel, intel, microsoft]), machine);
  assert.notEqual(thisMachine([intel, nvidia]), machine);
  assert.equal(thisMachine([intel, nvidia]), thisMachine([nvidia, intel]));
  assert.equal(machine, `${thisMachine()}|8086:9a49`, 'without a list, as on Macs, the processor identifies it');
});

test('a test that takes the computer down is not repeated by itself, but one that is stopped is', async () => {
  const crashed = service();
  crashed.hardware.ensure();
  const reopened = service({ store: crashed.stored() });
  await reopened.hardware.ensure();
  assert.equal(reopened.runs.length, 0);
  assert.equal(reopened.hardware.choice(), undefined);
  assert.ok(reopened.hardware.status().startedAt && !reopened.hardware.status().running);

  const again = reopened.hardware.run();
  reopened.hardware.stop();
  await again;
  assert.ok(reopened.hardware.status().startedAt, 'stopping keeps what was known before');
  const retried = reopened.hardware.run();
  reopened.runs[1].resolve(outcome);
  await retried;
  assert.deepEqual(reopened.hardware.choice(), outcome.choice);

  const closed = service();
  const running = closed.hardware.ensure();
  closed.hardware.stop();
  assert.deepEqual(closed.stored(), {}, 'saved at once, because AMP22 may be closing');
  await running;
  closed.hardware.ensure();
  assert.equal(closed.runs.length, 2);
});

test('a failed test keeps the standard way of decoding and says why', async () => {
  const { hardware, runs } = service();
  const tested = hardware.ensure();
  runs[0].reject(new Error('No sample'));
  await tested;
  await hardware.ensure();
  assert.equal(runs.length, 1);
  assert.equal(hardware.choice(), undefined);
  assert.equal(hardware.status().error, 'No sample');
});
