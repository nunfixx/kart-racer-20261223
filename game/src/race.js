// Race rules for Turbo Tide Karts: eight karts, three laps, items, drift.
//
// This module is pure simulation — no canvas, no DOM — so the play-test can
// drive whole races headlessly in Node and the screenshot staging can fast
// -forward the exact same rules the player races under.
//
// Positions: `dist` is total distance travelled along the circuit in world
// units (the grid starts a few kart-lengths behind the line, so dist begins
// negative). `x` is lateral offset in road half-widths: -1..1 is tarmac.

import { SEGMENT_LENGTH, buildTrack } from './track.js';
import { makeRng } from './rng.js';

export const STEP = 1 / 60;
export const MAX_SPEED = 11800; // world units / second, ~178 km/h on the HUD
export const BOOST_SPEED = 15200;
export const TOTAL_LAPS = 3;
export const ITEMS = ['boost', 'shield', 'slick', 'seeker'];
export const ITEM_LABEL = { boost: 'TURBO', shield: 'BUBBLE', slick: 'OIL SLICK', seeker: 'SEEKER' };

const RACERS = [
  { name: 'YOU', color: '#e8452c', accent: '#ffd23e', helmet: '#f6f1e7' },
  { name: 'PIP', color: '#19a7c8', accent: '#e8fbff', helmet: '#ffd23e' },
  { name: 'MOMO', color: '#f06ba8', accent: '#fff0f6', helmet: '#7a2c5e' },
  { name: 'DEX', color: '#3fae4a', accent: '#eaffea', helmet: '#173d1e' },
  { name: 'LUNA', color: '#7a5fd0', accent: '#efe9ff', helmet: '#ffd98a' },
  { name: 'BRUNO', color: '#f28a2c', accent: '#fff3e0', helmet: '#5e3410' },
  { name: 'KIKI', color: '#f2d13d', accent: '#3a3410', helmet: '#e8452c' },
  { name: 'ORCA', color: '#2c3e50', accent: '#bfe9ff', helmet: '#f6f1e7' },
];

function makeKart(i, rng) {
  // Grid: two columns, player at the back so the whole field is in frame
  // for the start, rivals staggered ahead.
  const row = Math.floor(i / 2);
  const col = i % 2 === 0 ? -0.45 : 0.45;
  const gridOrder = i === 0 ? 7 : i - 1; // player starts 8th
  const gridRow = Math.floor(gridOrder / 2);
  return {
    id: i,
    ...RACERS[i],
    isPlayer: i === 0,
    dist: -(gridRow * 950 + 700),
    x: (gridOrder % 2 === 0 ? -0.45 : 0.45),
    speed: 0,
    steer: 0, // visual lean, -1..1
    drift: 0, // 0 = not drifting, else direction
    driftCharge: 0, // seconds of drift banked
    boostTime: 0,
    shieldTime: 0,
    spinTime: 0,
    item: null,
    itemCooldown: rng.range(2, 6),
    skill: i === 0 ? 1 : rng.range(0.9, 1.0),
    wobble: rng.range(0, Math.PI * 2),
    lap: 1,
    lapStart: 0,
    bestLap: null,
    finished: false,
    finishTime: null,
    place: i + 1,
    offroad: false,
    bump: 0,
    row, col,
  };
}

export function createRace(trackIndex = 0, seed = 1) {
  const rng = makeRng(seed);
  const track = buildTrack(trackIndex);
  const karts = RACERS.map((_, i) => makeKart(i, rng));
  [...karts].sort((a, b) => b.dist - a.dist).forEach((kart, i) => { kart.place = i + 1; });
  return {
    track,
    trackIndex,
    rng,
    karts,
    player: karts[0],
    phase: 'countdown', // countdown -> racing -> finished
    countdown: 3.2,
    time: 0,
    slicks: [], // {dist, x, owner, age}
    seekers: [], // {dist, x, target, owner, speed}
    takenBoxes: new Set(), // "segmentIndex:lap" rows already looted this lap pass
    events: [],
    message: '',
    messageTime: 0,
  };
}

function segmentOf(race, dist) {
  return race.track.segmentAt(dist);
}

function rollItem(race, kart) {
  // Leaders get defensive toys, the back of the pack gets speed.
  const back = (kart.place - 1) / 7;
  const weights = [
    ['boost', 0.25 + back * 0.45],
    ['shield', 0.35 - back * 0.15],
    ['slick', 0.3 - back * 0.1],
    ['seeker', 0.1 + back * 0.35],
  ];
  let roll = race.rng.next();
  for (const [item, w] of weights) {
    if (roll < w) return item;
    roll -= w;
  }
  return 'boost';
}

function useItem(race, kart) {
  if (!kart.item || kart.spinTime > 0) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'boost') {
    kart.boostTime = Math.max(kart.boostTime, 2.4);
  } else if (item === 'shield') {
    kart.shieldTime = 9;
  } else if (item === 'slick') {
    race.slicks.push({ dist: kart.dist - 500, x: kart.x, owner: kart.id, age: 0 });
  } else if (item === 'seeker') {
    const ahead = race.karts
      .filter((k) => k !== kart && !k.finished && k.dist > kart.dist + 200)
      .sort((a, b) => a.dist - b.dist)[0];
    race.seekers.push({
      dist: kart.dist + 400, x: kart.x, owner: kart.id,
      target: ahead ? ahead.id : -1, speed: MAX_SPEED * 1.35,
    });
  }
  race.events.push({ type: 'item', kart: kart.id, item });
}

function spinOut(race, kart, cause) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    race.events.push({ type: 'shieldPop', kart: kart.id });
    return;
  }
  if (kart.spinTime > 0) return;
  kart.spinTime = 1.5;
  kart.drift = 0;
  kart.driftCharge = 0;
  race.events.push({ type: 'spin', kart: kart.id, cause });
}

function driveKart(race, kart, input, dt) {
  const seg = segmentOf(race, kart.dist);
  const speedPct = kart.speed / MAX_SPEED;
  const boosting = kart.boostTime > 0;
  const topSpeed = (boosting ? BOOST_SPEED : MAX_SPEED) * (kart.isPlayer ? 1 : kart.skill);

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.speed = Math.max(0, kart.speed - MAX_SPEED * 1.6 * dt);
  } else if (input.throttle) {
    const accel = boosting ? MAX_SPEED * 0.85 : MAX_SPEED * 0.42;
    kart.speed += accel * dt * (1 - (kart.speed / (topSpeed * 1.15)) ** 2);
  } else if (input.brake) {
    kart.speed -= MAX_SPEED * 0.9 * dt;
  } else {
    kart.speed -= MAX_SPEED * 0.16 * dt;
  }
  kart.offroad = Math.abs(kart.x) > 1.02;
  if (kart.offroad && !boosting) {
    kart.speed -= MAX_SPEED * 0.85 * dt * Math.min(1, speedPct + 0.25);
  }
  kart.speed = Math.max(0, Math.min(BOOST_SPEED, kart.speed));
  if (!boosting && kart.speed > topSpeed) {
    kart.speed = Math.max(topSpeed, kart.speed - MAX_SPEED * 0.5 * dt);
  }

  // Steering: lateral speed grows with road speed; the bend itself throws
  // the kart outward, which is what makes fast corners need real input.
  const steerPower = 2.15 * Math.min(1, speedPct * 1.6);
  let lateral = input.steer * steerPower;
  if (kart.drift !== 0) lateral = kart.drift * steerPower * 1.35 + input.steer * steerPower * 0.35;
  kart.x += lateral * dt;
  kart.x -= seg.curve * speedPct * dt * 0.24;
  kart.steer += ((kart.drift !== 0 ? kart.drift : input.steer) - kart.steer) * Math.min(1, dt * 9);

  // Barriers: boardwalk railings keep everyone out of the sea.
  if (Math.abs(kart.x) > 2.25) {
    kart.x = Math.sign(kart.x) * 2.25;
    if (kart.speed > MAX_SPEED * 0.35) {
      kart.speed *= 0.72;
      kart.bump = 0.35;
      race.events.push({ type: 'wall', kart: kart.id });
    }
  }

  // Drift: hold the button while steering hard at speed to bank charge;
  // releasing after a second or more fires a mini-turbo.
  const wantsDrift = input.drift && Math.abs(input.steer) > 0.4 && kart.speed > MAX_SPEED * 0.45 && kart.spinTime <= 0;
  if (kart.drift === 0 && wantsDrift) {
    kart.drift = Math.sign(input.steer);
    kart.driftCharge = 0;
  } else if (kart.drift !== 0) {
    if (input.drift && kart.speed > MAX_SPEED * 0.3) {
      kart.driftCharge += dt;
    } else {
      if (kart.driftCharge >= 1.6) kart.boostTime = Math.max(kart.boostTime, 1.5);
      else if (kart.driftCharge >= 0.8) kart.boostTime = Math.max(kart.boostTime, 0.8);
      if (kart.driftCharge >= 0.8) race.events.push({ type: 'miniturbo', kart: kart.id });
      kart.drift = 0;
      kart.driftCharge = 0;
    }
  }

  kart.dist += kart.speed * dt;
  kart.boostTime = Math.max(0, kart.boostTime - dt);
  kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  kart.bump = Math.max(0, kart.bump - dt);

  // Lap counting off total distance; the line is at multiples of length.
  const lapNow = Math.floor(kart.dist / race.track.length) + 1;
  if (lapNow > kart.lap && !kart.finished) {
    const lapTime = race.time - kart.lapStart;
    if (kart.lap >= 1 && kart.dist > 0) {
      kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    }
    kart.lapStart = race.time;
    kart.lap = lapNow;
    if (kart.lap > TOTAL_LAPS) {
      kart.finished = true;
      kart.finishTime = race.time;
      race.events.push({ type: 'finish', kart: kart.id });
    } else if (kart.isPlayer) {
      race.events.push({ type: 'lap', lap: kart.lap });
    }
  }
}

function aiInput(race, kart, dt) {
  const seg = segmentOf(race, kart.dist + kart.speed * 0.55);
  // Aim for the inside of the coming bend, with a personal wobble so the
  // field does not drive in single file.
  kart.wobble += dt * 0.35;
  let targetX = Math.max(-0.72, Math.min(0.72, -seg.curve * 0.16)) + Math.sin(kart.wobble) * 0.28;
  // Dodge slicks and slower karts directly ahead.
  for (const slick of race.slicks) {
    const gap = slick.dist - kart.dist;
    if (gap > 0 && gap < 2600 && Math.abs(slick.x - kart.x) < 0.55) {
      targetX = slick.x + (kart.x >= slick.x ? 0.85 : -0.85);
    }
  }
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = other.dist - kart.dist;
    if (gap > 0 && gap < 1500 && Math.abs(other.x - kart.x) < 0.5 && other.speed < kart.speed) {
      targetX = other.x + (kart.x >= other.x ? 0.8 : -0.8);
    }
  }
  const steer = Math.max(-1, Math.min(1, (targetX - kart.x) * 3.0));
  const sharp = Math.abs(seg.curve) > 5.2 && kart.speed > MAX_SPEED * 0.86;
  // Rubber-banding, gentle: the pack stays a race, not a parade.
  const gapToPlayer = kart.dist - race.player.dist;
  kart.skill += ((gapToPlayer > 14000 ? -0.02 : gapToPlayer < -14000 ? 0.02 : 0) * dt);
  kart.skill = Math.max(0.85, Math.min(1.02, kart.skill));

  kart.itemCooldown -= dt;
  if (kart.item && kart.itemCooldown <= 0 && kart.spinTime <= 0) {
    useItem(race, kart);
    kart.itemCooldown = race.rng.range(3, 8);
  }
  return {
    steer,
    throttle: !sharp,
    brake: sharp,
    drift: Math.abs(seg.curve) > 3.6 && Math.abs(steer) > 0.55,
  };
}

function pickups(race, kart) {
  if (kart.item || kart.finished) return;
  const seg = segmentOf(race, kart.dist);
  if (!seg.itemRow) return;
  const key = `${seg.index}:${Math.floor(kart.dist / race.track.length)}:${kart.id}`;
  for (const boxX of [-0.55, 0, 0.55]) {
    if (Math.abs(kart.x - boxX) < 0.38) {
      if (race.takenBoxes.has(key)) return;
      race.takenBoxes.add(key);
      kart.item = rollItem(race, kart);
      kart.itemCooldown = race.rng.range(1.2, 4);
      race.events.push({ type: 'pickup', kart: kart.id, item: kart.item });
      return;
    }
  }
}

function hazards(race, dt) {
  for (const slick of race.slicks) slick.age += dt;
  race.slicks = race.slicks.filter((s) => s.age < 25);
  for (const kart of race.karts) {
    if (kart.finished) continue;
    for (const slick of race.slicks) {
      if (slick.owner === kart.id && slick.age < 1.2) continue;
      if (Math.abs(slick.dist - kart.dist) < 320 && Math.abs(slick.x - kart.x) < 0.42 && kart.speed > 1500) {
        spinOut(race, kart, 'slick');
        slick.age = 999; // consumed: a popped shield must not leave it live
      }
    }
  }
  for (const seeker of race.seekers) {
    const target = race.karts[seeker.target];
    if (target && !target.finished) {
      seeker.x += Math.max(-2.4 * dt, Math.min(2.4 * dt, (target.x - seeker.x) * 3 * dt));
      if (Math.abs(target.dist - seeker.dist) < 380 && Math.abs(target.x - seeker.x) < 0.5) {
        spinOut(race, target, 'seeker');
        seeker.dead = true;
      }
      if (seeker.dist > target.dist + 4000) seeker.dead = true;
    }
    seeker.dist += seeker.speed * dt;
    if (seeker.dist > race.track.length * (TOTAL_LAPS + 1)) seeker.dead = true;
  }
  race.seekers = race.seekers.filter((s) => !s.dead);
}

function collisions(race) {
  for (let i = 0; i < race.karts.length; i += 1) {
    for (let j = i + 1; j < race.karts.length; j += 1) {
      const a = race.karts[i];
      const b = race.karts[j];
      const dz = b.dist - a.dist;
      const dx = b.x - a.x;
      if (Math.abs(dz) < 520 && Math.abs(dx) < 0.46) {
        const push = (0.46 - Math.abs(dx)) * 0.5 * Math.sign(dx || 1);
        a.x -= push;
        b.x += push;
        const faster = a.speed > b.speed ? a : b;
        const slower = faster === a ? b : a;
        if (Math.abs(dz) < 380) {
          faster.speed = Math.max(slower.speed * 0.92, faster.speed * 0.9);
          faster.bump = Math.max(faster.bump, 0.25);
          race.events.push({ type: 'bump', kart: faster.id });
        }
      }
    }
  }
}

function rankKarts(race) {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  race.standings = sorted;
}

/**
 * Advance the race one fixed step. `input` drives the player:
 * {steer:-1..1, throttle, brake, drift, item}. Returns event list.
 */
export function stepRace(race, input, dt = STEP) {
  race.events = [];
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.events.push({ type: 'go' });
    }
    rankKarts(race);
    return race.events;
  }
  if (race.phase === 'finished') return race.events;

  race.time += dt;
  if (input.item) useItem(race, race.player);
  driveKart(race, race.player, input, dt);
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    if (kart.finished) {
      // Winners cruise a victory lap at half pace.
      driveKart(race, kart, { steer: 0, throttle: kart.speed < MAX_SPEED * 0.45, brake: false, drift: false }, dt);
    } else {
      driveKart(race, kart, aiInput(race, kart, dt), dt);
    }
  }
  for (const kart of race.karts) pickups(race, kart);
  hazards(race, dt);
  collisions(race);
  rankKarts(race);

  if (race.player.finished) {
    race.phase = 'finished';
    race.events.push({ type: 'results' });
  }
  return race.events;
}

/** A decent autopilot, used by screenshot staging and the play-test. */
export function autopilotInput(race) {
  const kart = race.player;
  const seg = race.track.segmentAt(kart.dist + kart.speed * 0.6);
  let targetX = Math.max(-0.7, Math.min(0.7, -seg.curve * 0.15));
  for (const slick of race.slicks) {
    const gap = slick.dist - kart.dist;
    if (gap > 0 && gap < 3000 && Math.abs(slick.x - kart.x) < 0.6) {
      targetX = slick.x + (kart.x >= slick.x ? 0.9 : -0.9);
    }
  }
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = other.dist - kart.dist;
    if (gap > 0 && gap < 1800 && Math.abs(other.x - kart.x) < 0.55) {
      targetX = other.x + (kart.x >= other.x ? 0.85 : -0.85);
    }
  }
  // Grab an item box when one is coming up and hands are empty.
  if (!kart.item) {
    for (let ahead = 0; ahead < 9000; ahead += SEGMENT_LENGTH) {
      const s = race.track.segmentAt(kart.dist + ahead);
      if (s.itemRow) {
        targetX = [-0.55, 0, 0.55].reduce((best, bx) => (Math.abs(bx - kart.x) < Math.abs(best - kart.x) ? bx : best), 0);
        break;
      }
    }
  }
  const steer = Math.max(-1, Math.min(1, (targetX - kart.x) * 2.6));
  return {
    steer,
    throttle: true,
    brake: Math.abs(seg.curve) > 5 && kart.speed > MAX_SPEED * 0.88,
    drift: Math.abs(seg.curve) > 3.4 && Math.abs(steer) > 0.5,
    item: Boolean(kart.item) && race.rng.next() < 0.004,
  };
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function placeLabel(place) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][place - 1] || `${place}th`;
}
