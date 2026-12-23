// Turbo Tide Karts — boot, screens and the fixed-step game loop.
//
// Screens: title (track select over the starting grid) -> race (countdown,
// three laps against seven AI karts) -> results. The simulation itself is
// race.js; rendering is render.js; this file wires input, audio and time.

import { MAX_SPEED, STEP, TOTAL_LAPS, createRace, stepRace } from './race.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 1) || 1;

let screen = 'title';
let trackIndex = 0;
let race = createRace(trackIndex, seed);
let paused = false;
let animTime = 0;
let lastCountdown = 4;

if (shot) {
  const staged = stageShot(shot, seed);
  race = staged.race;
  screen = staged.screen;
  trackIndex = race.trackIndex;
  animTime = 2.35; // a flattering phase for bobbing boxes and blink text
  renderer.draw(race, screen, { time: animTime, trackIndex });
  // A few particle updates so staged sparks/flames are mid-flight.
  for (let i = 0; i < 14; i += 1) {
    renderer.updateParticles(1 / 60);
    renderer.draw(race, screen, { time: animTime + i / 60, trackIndex });
  }
  status.textContent = `Turbo Tide Karts screenshot scene: ${shot}`;
} else {
  const input = createInput((code) => {
    audio.unlock();
    if (code === 'KeyM') {
      status.textContent = audio.toggleMute() ? 'Sound off' : 'Sound on';
      return;
    }
    if (screen === 'title') {
      if (code === 'Digit1' || code === 'Digit2') {
        trackIndex = code === 'Digit1' ? 0 : 1;
        race = createRace(trackIndex, (Math.random() * 1e9) | 0);
      } else if (code === 'Enter' || code === 'Space') {
        startRace();
      }
    } else if (screen === 'race') {
      if (code === 'KeyP' || code === 'Escape') paused = !paused;
      if (code === 'KeyR') startRace();
      if (code === 'KeyT') toTitle();
    } else if (screen === 'results') {
      if (code === 'Enter' || code === 'KeyR') startRace();
      if (code === 'KeyT' || code === 'Escape') toTitle();
    }
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === 'title') startRace();
    else if (screen === 'results') startRace();
  });

  function startRace() {
    race = createRace(trackIndex, (Math.random() * 1e9) | 0);
    screen = 'race';
    paused = false;
    lastCountdown = 4;
    status.textContent = `Race started on ${race.track.def.name}. Three laps, eight karts.`;
  }
  function toTitle() {
    race = createRace(trackIndex, seed);
    screen = 'title';
    paused = false;
  }

  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    animTime += dt;

    if (screen === 'race' && !paused) {
      accumulator += dt;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const events = stepRace(race, input.read(), STEP);
        renderer.handleEvents(events, race);
        audio.handleEvents(events);
        for (const ev of events) {
          if (ev.type === 'lap') {
            race.message = ev.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${ev.lap}`;
            race.messageTime = 1.8;
          }
          if (ev.type === 'go') {
            race.message = 'GO!';
            race.messageTime = 1.1;
          }
        }
        if (race.phase === 'finished') {
          screen = 'results';
          status.textContent = `Finished ${race.player.place} of 8.`;
          break;
        }
      }
      if (race.phase === 'countdown') {
        const n = Math.ceil(race.countdown);
        if (n !== lastCountdown && n >= 1) {
          lastCountdown = n;
          audio.countdownBeep(false);
        }
      }
      race.messageTime = Math.max(0, (race.messageTime || 0) - dt);
    }

    const player = race.player;
    audio.update(
      player.speed / MAX_SPEED,
      player.drift !== 0,
      player.boostTime > 0,
      screen === 'race' && !paused && race.phase === 'racing',
    );
    renderer.updateParticles(dt);
    renderer.draw(race, paused && screen === 'race' ? 'paused' : screen, { time: animTime, trackIndex });
  }
  requestAnimationFrame(frame);
}
