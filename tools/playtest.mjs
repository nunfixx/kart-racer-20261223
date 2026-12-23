// Headless play-test for the race rules: drives whole races with the
// autopilot and checks the invariants a player depends on.
//   node tools/playtest.mjs
import { MAX_SPEED, STEP, TOTAL_LAPS, autopilotInput, createRace, stepRace } from '../game/src/race.js';
import { stageShot } from '../game/src/shots.js';

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`  ok   ${name}`); }
  else { failed += 1; console.log(`  FAIL ${name} ${detail}`); }
}

function freshRace(seed = 7) {
  const race = createRace(0, seed);
  race.phase = 'racing';
  race.countdown = 0;
  return race;
}

// --- grid & countdown ---
{
  const race = createRace(0, 7);
  check('eight karts on the grid', race.karts.length === 8);
  check('player starts at the back', race.player.dist === Math.min(...race.karts.map((k) => k.dist)));
  check('countdown holds the field', (() => {
    const before = race.player.dist;
    for (let i = 0; i < 60; i += 1) stepRace(race, { steer: 0, throttle: true }, STEP);
    return race.player.dist === before && race.phase === 'countdown';
  })());
  for (let i = 0; i < 200 && race.phase === 'countdown'; i += 1) stepRace(race, { steer: 0, throttle: true }, STEP);
  check('countdown reaches GO', race.phase === 'racing');
}

// --- driving model ---
{
  const race = freshRace();
  for (const k of race.karts) if (!k.isPlayer) k.dist -= 60000; // clear road: this tests the engine, not traffic
  for (let i = 0; i < 60 * 6; i += 1) {
    const steer = Math.max(-1, Math.min(1, -race.player.x * 2));
    stepRace(race, { steer, throttle: true }, STEP);
  }
  check('throttle builds speed', race.player.speed > MAX_SPEED * 0.7, `speed=${Math.round(race.player.speed)}`);
  const fast = race.player.speed;
  for (let i = 0; i < 60 * 3; i += 1) stepRace(race, { steer: 0, throttle: false, brake: true }, STEP);
  check('brake sheds speed', race.player.speed < fast * 0.45, `speed=${Math.round(race.player.speed)}`);

  const off = freshRace();
  off.player.x = 1.9;
  off.player.speed = MAX_SPEED;
  for (let i = 0; i < 60 * 2; i += 1) stepRace(off, { steer: 0, throttle: true }, STEP);
  check('off-road drags the kart down', off.player.speed < MAX_SPEED * 0.75, `speed=${Math.round(off.player.speed)}`);

  const wall = freshRace();
  wall.player.x = 2.2;
  wall.player.speed = MAX_SPEED;
  for (let i = 0; i < 30; i += 1) stepRace(wall, { steer: 1, throttle: true }, STEP);
  check('barrier keeps kart in bounds', Math.abs(wall.player.x) <= 2.25, `x=${wall.player.x.toFixed(2)}`);
}

// --- drift mini-turbo ---
{
  const race = freshRace();
  race.player.speed = MAX_SPEED * 0.9;
  race.player.dist = 20000;
  for (let i = 0; i < 60 * 4 && race.player.driftCharge < 0.9; i += 1) {
    const steer = i < 20 ? 1 : Math.max(-0.6, Math.min(0.6, -race.player.x * 1.4));
    stepRace(race, { steer, throttle: true, drift: true }, STEP);
  }
  check('drift banks charge', race.player.driftCharge >= 0.8, `charge=${race.player.driftCharge.toFixed(2)}`);
  stepRace(race, { steer: 0, throttle: true, drift: false }, STEP);
  check('releasing drift fires mini-turbo', race.player.boostTime > 0, `boost=${race.player.boostTime.toFixed(2)}`);
}

// --- items ---
{
  const race = freshRace();
  // Park the player on an item row and roll through it.
  const row = race.track.segments.find((s) => s.itemRow);
  race.player.dist = row.index * 200 - 100;
  race.player.x = 0;
  race.player.speed = MAX_SPEED * 0.6;
  let got = null;
  for (let i = 0; i < 120 && !got; i += 1) {
    stepRace(race, { steer: 0, throttle: true }, STEP);
    got = race.player.item;
  }
  check('item box grants an item', Boolean(got), `item=${got}`);

  const slickRace = freshRace();
  slickRace.player.item = 'slick';
  stepRace(slickRace, { steer: 0, throttle: true, item: true }, STEP);
  check('oil slick drops behind', slickRace.slicks.length === 1 && slickRace.player.item === null);
  const victim = slickRace.karts[1];
  victim.dist = slickRace.slicks[0].dist - 200;
  victim.x = slickRace.slicks[0].x;
  victim.speed = MAX_SPEED * 0.7;
  slickRace.slicks[0].age = 2;
  for (let i = 0; i < 30; i += 1) stepRace(slickRace, { steer: 0, throttle: true }, STEP);
  check('slick spins a rival out', victim.spinTime > 0 || victim.speed < MAX_SPEED * 0.4);

  const shieldRace = freshRace();
  shieldRace.player.item = 'shield';
  stepRace(shieldRace, { steer: 0, throttle: true, item: true }, STEP);
  check('bubble shield arms', shieldRace.player.shieldTime > 0);
  shieldRace.slicks.push({ dist: shieldRace.player.dist + 100, x: shieldRace.player.x, owner: 3, age: 3 });
  shieldRace.player.speed = MAX_SPEED * 0.7;
  for (let i = 0; i < 20; i += 1) stepRace(shieldRace, { steer: 0, throttle: true }, STEP);
  check('shield pops instead of spinning', shieldRace.player.spinTime <= 0 && shieldRace.player.shieldTime === 0);

  const seekerRace = freshRace();
  const target = seekerRace.karts[1];
  for (const k of seekerRace.karts) if (!k.isPlayer && k !== target) k.dist = seekerRace.player.dist - 8000;
  target.dist = seekerRace.player.dist + 6000;
  target.x = 0.3;
  seekerRace.player.item = 'seeker';
  stepRace(seekerRace, { steer: 0, throttle: true, item: true }, STEP);
  check('seeker launches at kart ahead', seekerRace.seekers.length === 1 && seekerRace.seekers[0].target === target.id);
  let hit = false;
  for (let i = 0; i < 60 * 6 && !hit; i += 1) {
    const evs = stepRace(seekerRace, { steer: 0, throttle: true }, STEP);
    hit = evs.some((e) => e.type === 'spin' && e.kart === target.id) || target.spinTime > 0;
  }
  check('seeker connects', hit);
}

// --- full race: laps, ranking, finish ---
for (const trackIndex of [0, 1]) {
  const race = createRace(trackIndex, 7);
  race.phase = 'racing';
  race.countdown = 0;
  let sawLap2 = false;
  let sawFinalLap = false;
  let placesOk = true;
  for (let i = 0; i < 60 * 620 && race.phase !== 'finished'; i += 1) {
    const evs = stepRace(race, autopilotInput(race), STEP);
    for (const ev of evs) {
      if (ev.type === 'lap' && ev.lap === 2) sawLap2 = true;
      if (ev.type === 'lap' && ev.lap === TOTAL_LAPS) sawFinalLap = true;
    }
    if (i % 600 === 0) {
      const places = race.karts.map((k) => k.place).sort((a, b) => a - b).join(',');
      if (places !== '1,2,3,4,5,6,7,8') placesOk = false;
    }
  }
  const name = race.track.def.name;
  check(`${name}: autopilot finishes 3 laps`, race.phase === 'finished' && race.player.finished,
    `time=${race.time.toFixed(1)} place=${race.player.place}`);
  check(`${name}: lap events fired (2 and final)`, sawLap2 && sawFinalLap);
  check(`${name}: places are always 1..8`, placesOk);
  check(`${name}: best lap recorded`, race.player.bestLap > 20 && race.player.bestLap < 240,
    `best=${race.player.bestLap && race.player.bestLap.toFixed(1)}`);
  check(`${name}: AI made real progress`, race.karts.filter((k) => !k.isPlayer && k.dist > race.track.length * 2).length >= 6);
  console.log(`       ${name}: player ${race.player.place}/8 in ${race.time.toFixed(1)}s, best lap ${race.player.bestLap.toFixed(1)}s`);
}

// --- determinism + screenshot staging ---
{
  const a = stageShot('play', 7).race;
  const b = stageShot('play', 7).race;
  check('same seed stages the same frame',
    a.player.dist === b.player.dist && a.player.place === b.player.place && a.time === b.time);
  const end = stageShot('end', 7);
  check('end scene is a finished race', end.screen === 'results' && end.race.player.finished,
    `place=${end.race.player.place}`);
  console.log(`       end scene: player ${end.race.player.place}/8, time ${end.race.player.finishTime.toFixed(1)}s`);
  const action = stageShot('action', 7).race;
  check('action scene is mid-drift with boost', action.player.drift !== 0 && action.player.boostTime > 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
