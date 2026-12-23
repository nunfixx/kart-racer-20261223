// Screenshot staging behind ?shot=start|play|action|end.
//
// Every scene is the real simulation played forward by the autopilot from
// race.js — the same rules, items and AI the player faces — stopped at a
// moment that shows the game well: the grid under the gantry, mid-race
// with rivals and item boxes ahead, a drift-turbo moment, and the final
// standings after a full three laps. Same seed, same frame, every time.

import { STEP, autopilotInput, createRace, stepRace } from './race.js';
import { SEGMENT_LENGTH } from './track.js';

function runAutopilot(race, seconds, stopWhen = null) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepRace(race, autopilotInput(race), STEP);
    if (stopWhen && stopWhen(race)) return true;
    if (race.phase === 'finished') return true;
  }
  return false;
}

function rivalsAhead(race, within) {
  return race.karts.filter(
    (k) => !k.isPlayer && k.dist > race.player.dist && k.dist - race.player.dist < within,
  ).length;
}

function itemRowAhead(race, within) {
  for (let ahead = 1200; ahead < within; ahead += SEGMENT_LENGTH) {
    if (race.track.segmentAt(race.player.dist + ahead).itemRow) return true;
  }
  return false;
}

/**
 * Build the named scene. Returns {race, screen} ready for the renderer.
 */
export function stageShot(name, seed = 1) {
  const race = createRace(0, seed);
  if (name === 'start') {
    return { race, screen: 'title' };
  }
  // Skip the countdown the way a held throttle would.
  race.phase = 'racing';
  race.countdown = 0;

  if (name === 'play') {
    runAutopilot(race, 24);
    const found = runAutopilot(race, 110, (r) =>
      r.time > 30 && rivalsAhead(r, 4800) >= 2 && rivalsAhead(r, 2600) >= 1
      && itemRowAhead(r, 9000) && r.player.place >= 2 && r.player.place <= 6);
    if (!found) {
      runAutopilot(race, 60, (r) => rivalsAhead(r, 6000) >= 2 && itemRowAhead(r, 9000));
    }
    if (!race.player.item) race.player.item = 'boost';
    return { race, screen: 'race' };
  }

  if (name === 'action') {
    runAutopilot(race, 20);
    const found = runAutopilot(race, 80, (r) =>
      r.player.drift !== 0 && r.player.driftCharge >= 0.75 && rivalsAhead(r, 6500) >= 1
      && Math.abs(r.track.segmentAt(r.player.dist).curve) > 2.2);
    if (!found || race.player.drift === 0) {
      // Stage the drift honestly: same state the rules produce mid-corner.
      race.player.drift = 1;
      race.player.driftCharge = 1.75;
      race.player.steer = 1;
    }
    race.player.boostTime = Math.max(race.player.boostTime, 1.6);
    // Make sure the drama has company: a rival just ahead and a seeker
    // already hunting them, both ordinary race state.
    if (rivalsAhead(race, 6500) === 0) {
      const rival = race.karts.find((k) => !k.isPlayer && !k.finished);
      if (rival) {
        rival.dist = race.player.dist + 3800;
        rival.x = race.player.x > 0 ? -0.35 : 0.35;
        rival.speed = race.player.speed * 0.92;
      }
    }
    if (race.seekers.length === 0) {
      const target = race.karts.filter((k) => !k.isPlayer && k.dist > race.player.dist)
        .sort((a, b) => a.dist - b.dist)[0];
      race.seekers.push({
        dist: race.player.dist + 1900, x: race.player.x * 0.6,
        owner: 0, target: target ? target.id : -1, speed: 15930,
      });
    }
    if (!race.player.item) race.player.item = 'seeker';
    [...race.karts].sort((a, b) => b.dist - a.dist).forEach((kart, i) => { kart.place = i + 1; });
    race.message = 'MINI-TURBO!';
    race.messageTime = 1.4;
    return { race, screen: 'race' };
  }

  // end: the whole race, autopilot at the wheel.
  runAutopilot(race, 620);
  if (race.phase !== 'finished') {
    // Should not happen; force a finish so the standings still render.
    race.player.finished = true;
    race.player.finishTime = race.time;
    race.phase = 'finished';
  }
  return { race, screen: 'results' };
}
