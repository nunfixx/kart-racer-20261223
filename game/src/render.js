// Canvas renderer for Turbo Tide Karts: a pseudo-3D chase camera over the
// segment ring from track.js, with every kart, palm, lamp and grandstand
// drawn procedurally — no image assets, no network. The simulation lives
// in race.js; this module only reads race state and paints it, plus a
// particle layer for drift sparks, boost flames and confetti.

import { ROAD_WIDTH, RUMBLE, SEGMENT_LENGTH } from './track.js';
import { ITEM_LABEL, MAX_SPEED, TOTAL_LAPS, formatTime, placeLabel } from './race.js';

const CAMERA_HEIGHT = 1150;
const CAMERA_DEPTH = 0.84;
const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
const DRAW_DISTANCE = 115;
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280;
  let H = 820;
  const particles = [];
  let skyOffset = 0;
  let hillOffset = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 1280;
    H = canvas.clientHeight || 820;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------- particles ----------
  function spawn(x, y, vx, vy, life, size, color, gravity = 0) {
    if (particles.length > 420) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, size, color, gravity });
  }
  function burst(x, y, count, colors, speed = 260, life = 0.7, size = 5, gravity = 500) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.9);
      spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - 120, life * (0.5 + Math.random()), size * (0.5 + Math.random()), colors[i % colors.length], gravity);
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function handleEvents(events, race) {
    const px = W / 2;
    const py = H * 0.86;
    for (const ev of events) {
      if (ev.type === 'pickup' && ev.kart === 0) burst(px, py - 90, 22, ['#ffd23e', '#fff6d8', '#19c8d8'], 240, 0.6, 5, 300);
      if (ev.type === 'miniturbo' && ev.kart === 0) burst(px, py, 26, ['#ff9a3d', '#ffd23e', '#7ae0ff'], 320, 0.55, 6, 200);
      if (ev.type === 'spin' && ev.kart === 0) burst(px, py - 60, 30, ['#ffffff', '#ffd23e', '#e8452c'], 300, 0.8, 6, 500);
      if (ev.type === 'wall' && ev.kart === 0) burst(px, py - 40, 16, ['#ffe9a8', '#ffffff'], 220, 0.45, 4, 600);
      if (ev.type === 'finish' && ev.kart === 0) {
        for (let i = 0; i < 5; i += 1) {
          burst(W * (0.2 + i * 0.15), H * 0.3, 34, ['#e8452c', '#ffd23e', '#19c8d8', '#f06ba8', '#3fae4a'], 380, 1.4, 6, 420);
        }
      }
    }
  }

  // ---------- background ----------
  function drawBackground(race, time) {
    const pal = race.track.def.palette;
    const night = race.trackIndex === 1;
    const horizon = H * 0.44;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, pal.skyMid);
    sky.addColorStop(1, pal.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    if (night) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 90; i += 1) {
        const sx = ((i * 173.3 - skyOffset * 0.4) % W + W) % W;
        const sy = (i * 97.7) % (horizon * 0.8);
        ctx.globalAlpha = 0.35 + ((i * 37) % 10) / 16;
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    } else {
      // low sun with a halo, drifting slowly against the steering
      const sunX = W * 0.72 - skyOffset * 0.6;
      const sunY = horizon - H * 0.13;
      const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, H * 0.34);
      halo.addColorStop(0, 'rgba(255,217,138,0.85)');
      halo.addColorStop(1, 'rgba(255,154,61,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sunX - H * 0.34, sunY - H * 0.34, H * 0.68, H * 0.68);
      ctx.fillStyle = pal.sun;
      ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.055, 0, Math.PI * 2); ctx.fill();
      // clouds
      ctx.fillStyle = 'rgba(255,214,196,0.75)';
      for (let i = 0; i < 7; i += 1) {
        const cx = (((i * 311 + time * 6 - skyOffset) % (W + 320)) + W + 320) % (W + 320) - 160;
        const cy = H * (0.08 + (i % 3) * 0.07);
        cloud(cx, cy, 46 + (i % 4) * 16);
      }
    }
    if (night) {
      const moonX = W * 0.8 - skyOffset * 0.5;
      ctx.fillStyle = '#e8ecff';
      ctx.beginPath(); ctx.arc(moonX, H * 0.13, H * 0.04, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.skyTop;
      ctx.beginPath(); ctx.arc(moonX + H * 0.018, H * 0.118, H * 0.034, 0, Math.PI * 2); ctx.fill();
    }

    // far hills / skyline, then nearer ridge — parallax against curvature
    ridge(horizon, H * 0.1, pal.hillFar, hillOffset * 0.35, 0.9);
    ridge(horizon, H * 0.055, pal.hill, hillOffset * 0.7, 1.7);
    if (!night) ferrisWheel(W * 0.16 - hillOffset * 0.5, horizon, H * 0.21, time);
    else craneSilhouettes(horizon);

    // sea strip under the horizon (the road covers the middle of it)
    const sea = ctx.createLinearGradient(0, horizon, 0, H);
    sea.addColorStop(0, pal.sea);
    sea.addColorStop(1, pal.grassB);
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizon, W, H - horizon);
    ctx.fillStyle = pal.seaSparkle;
    for (let i = 0; i < 46; i += 1) {
      const sx = ((i * 211.7 - hillOffset * 2.2) % W + W) % W;
      const sy = horizon + 6 + ((i * 53.3) % (H * 0.16));
      ctx.globalAlpha = 0.25 + ((i * 29) % 10) / 18;
      ctx.fillRect(sx, sy, 14 + (i % 5) * 7, 2);
    }
    ctx.globalAlpha = 1;
  }

  function cloud(x, y, s) {
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 0.34, 0, 0, Math.PI * 2);
    ctx.ellipse(x - s * 0.55, y + s * 0.1, s * 0.6, s * 0.26, 0, 0, Math.PI * 2);
    ctx.ellipse(x + s * 0.55, y + s * 0.08, s * 0.65, s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function ridge(horizon, amp, color, offset, freq) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= W; x += 16) {
      const t = (x + offset) / W;
      const y = horizon - amp * (0.45 + 0.55 * Math.abs(Math.sin(t * freq * Math.PI * 2 + 1.3))) - amp * 0.3 * Math.sin(t * freq * 9);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, horizon + 2);
    ctx.closePath();
    ctx.fill();
  }

  function ferrisWheel(cx, horizon, r, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(46,32,74,0.9)';
    ctx.lineWidth = Math.max(2, r * 0.03);
    const cy = horizon - r * 0.92;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i += 1) {
      const a = time * 0.12 + (i / 8) * Math.PI * 2;
      const gx = cx + Math.cos(a) * r;
      const gy = cy + Math.sin(a) * r;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.fillStyle = ['#ffd23e', '#f06ba8', '#19c8d8', '#ff9a3d'][i % 4];
      roundRect(ctx, gx - r * 0.07, gy - r * 0.02, r * 0.14, r * 0.12, 3);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(46,32,74,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, horizon); ctx.lineTo(cx, cy);
    ctx.lineTo(cx + r * 0.55, horizon);
    ctx.stroke();
    ctx.restore();
  }

  function craneSilhouettes(horizon) {
    ctx.fillStyle = '#0d1330';
    for (let i = 0; i < 4; i += 1) {
      const x = W * (0.06 + i * 0.24) - (hillOffset * 0.6 % (W * 0.24));
      const hgt = H * (0.16 + (i % 3) * 0.045);
      ctx.fillRect(x, horizon - hgt, 7, hgt);
      ctx.fillRect(x - H * 0.05, horizon - hgt, H * 0.17, 6);
      ctx.fillRect(x + H * 0.1, horizon - hgt, 3, H * 0.07);
      ctx.fillRect(x + H * 0.085, horizon - hgt + H * 0.07, H * 0.035, H * 0.03);
    }
    // lit windows along the quay
    for (let i = 0; i < 60; i += 1) {
      const x = ((i * 137.9 - hillOffset) % W + W) % W;
      ctx.fillStyle = i % 3 ? 'rgba(255,233,94,0.8)' : 'rgba(57,213,232,0.8)';
      ctx.fillRect(x, horizon - 8 - (i % 4) * 7, 3, 4);
    }
  }

  // ---------- road ----------
  function project(p, cameraX, cameraY, cameraZ) {
    p.camera.x = (p.world.x || 0) - cameraX;
    p.camera.y = (p.world.y || 0) - cameraY;
    p.camera.z = (p.world.z || 0) - cameraZ;
    p.screen.scale = CAMERA_DEPTH / Math.max(1, p.camera.z);
    p.screen.x = Math.round(W / 2 + (p.screen.scale * p.camera.x * W) / 2);
    p.screen.y = Math.round(H * 0.44 - (p.screen.scale * p.camera.y * H) / 2);
    p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * W) / 2);
  }

  function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath(); ctx.fill();
  }

  function renderSegment(race, seg) {
    const pal = race.track.def.palette;
    const band = Math.floor(seg.index / RUMBLE) % 2 === 0;
    const p1 = seg.p1.screen;
    const p2 = seg.p2.screen;
    const r1 = p1.w / 5.2;
    const r2 = p2.w / 5.2;
    const l1 = p1.w / 34;
    const l2 = p2.w / 34;
    // ground (sand / dockside) full width
    ctx.fillStyle = band ? pal.grassA : pal.grassB;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    // boardwalk planks hugging the kerbs
    polygon(p1.x - p1.w - r1 * 2.1, p1.y, p1.x - p1.w - r1, p1.y, p2.x - p2.w - r2, p2.y, p2.x - p2.w - r2 * 2.1, p2.y, pal.boardwalk);
    polygon(p1.x + p1.w + r1, p1.y, p1.x + p1.w + r1 * 2.1, p1.y, p2.x + p2.w + r2 * 2.1, p2.y, p2.x + p2.w + r2, p2.y, pal.boardwalk);
    // kerbs
    polygon(p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, band ? pal.kerbA : pal.kerbB);
    polygon(p1.x + p1.w, p1.y, p1.x + p1.w + r1, p1.y, p2.x + p2.w + r2, p2.y, p2.x + p2.w, p2.y, band ? pal.kerbA : pal.kerbB);
    // tarmac
    polygon(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, band ? pal.roadA : pal.roadB);
    if (seg.startLine) {
      // checkered finish line across the road
      const cols = 10;
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < 2; r += 1) {
          const t0 = c / cols;
          const t1 = (c + 1) / cols;
          const yA = r === 0 ? p1.y : (p1.y + p2.y) / 2;
          const yB = r === 0 ? (p1.y + p2.y) / 2 : p2.y;
          const xA0 = lerp(p1.x - p1.w, p1.x + p1.w, t0);
          const xA1 = lerp(p1.x - p1.w, p1.x + p1.w, t1);
          const xB0 = lerp(p2.x - p2.w, p2.x + p2.w, t0);
          const xB1 = lerp(p2.x - p2.w, p2.x + p2.w, t1);
          polygon(xA0, yA, xA1, yA, xB1, yB, xB0, yB, (c + r) % 2 ? '#14161f' : '#f6f1e7');
        }
      }
    } else if (band) {
      // lane dashes
      for (const laneX of [-0.34, 0.34]) {
        polygon(
          p1.x + laneX * p1.w - l1 / 2, p1.y, p1.x + laneX * p1.w + l1 / 2, p1.y,
          p2.x + laneX * p2.w + l2 / 2, p2.y, p2.x + laneX * p2.w - l2 / 2, p2.y,
          pal.lane,
        );
      }
    }
    if (seg.fog > 0.02) {
      ctx.globalAlpha = seg.fog;
      ctx.fillStyle = pal.fog;
      ctx.fillRect(0, p2.y, W, p1.y - p2.y);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- roadside sprites (all procedural) ----------
  function drawSprite(kind, x, y, s, time, seedN) {
    // s ≈ sprite height in px; (x, y) is bottom-centre on the ground.
    if (s < 4) return;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'palm') {
      const lean = Math.sin(seedN * 7.3) * s * 0.14;
      ctx.strokeStyle = '#7a4a26';
      ctx.lineWidth = Math.max(2, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(lean * 0.4, -s * 0.55, lean, -s * 0.92);
      ctx.stroke();
      ctx.strokeStyle = '#2e7d46';
      ctx.lineWidth = Math.max(2, s * 0.035);
      for (let i = 0; i < 7; i += 1) {
        const a = -Math.PI * (0.08 + i * 0.14);
        const fx = lean + Math.cos(a) * s * 0.42;
        const fy = -s * 0.92 + Math.sin(a) * s * 0.3 + s * 0.1;
        ctx.beginPath();
        ctx.moveTo(lean, -s * 0.92);
        ctx.quadraticCurveTo(lean + Math.cos(a) * s * 0.3, -s * 0.92 + Math.sin(a) * s * 0.34 - s * 0.08, fx, fy);
        ctx.stroke();
      }
      ctx.fillStyle = '#5e3a17';
      ctx.beginPath(); ctx.arc(lean - s * 0.04, -s * 0.88, s * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(lean + s * 0.05, -s * 0.87, s * 0.045, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'lamp' || kind === 'neonlamp') {
      const neon = kind === 'neonlamp';
      ctx.strokeStyle = neon ? '#232a4a' : '#3d3550';
      ctx.lineWidth = Math.max(2, s * 0.035);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 0.94); ctx.stroke();
      const glow = ctx.createRadialGradient(0, -s * 0.97, 2, 0, -s * 0.97, s * 0.34);
      glow.addColorStop(0, neon ? 'rgba(57,213,232,0.75)' : 'rgba(255,214,130,0.8)');
      glow.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-s * 0.34, -s * 1.31, s * 0.68, s * 0.68);
      ctx.fillStyle = neon ? '#aef4ff' : '#ffe9b0';
      ctx.beginPath(); ctx.arc(0, -s * 0.97, s * 0.055, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'sign' || kind === 'neonsign') {
      const neon = kind === 'neonsign';
      ctx.fillStyle = '#4a3a2c';
      ctx.fillRect(-s * 0.03, -s * 0.62, s * 0.06, s * 0.62);
      ctx.fillStyle = neon ? '#141b3d' : '#f6f1e7';
      roundRect(ctx, -s * 0.42, -s * 1.0, s * 0.84, s * 0.42, s * 0.05);
      ctx.fill();
      ctx.strokeStyle = neon ? '#f06ba8' : '#e8452c';
      ctx.lineWidth = Math.max(2, s * 0.03);
      roundRect(ctx, -s * 0.42, -s * 1.0, s * 0.84, s * 0.42, s * 0.05);
      ctx.stroke();
      // chevrons
      ctx.strokeStyle = neon ? '#39d5e8' : '#e8452c';
      ctx.lineWidth = Math.max(2, s * 0.055);
      for (let i = 0; i < 3; i += 1) {
        const cx = -s * 0.24 + i * s * 0.24;
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.08, -s * 0.9);
        ctx.lineTo(cx + s * 0.06, -s * 0.79);
        ctx.lineTo(cx - s * 0.08, -s * 0.68);
        ctx.stroke();
      }
    } else if (kind === 'stand') {
      const w = s * 1.7;
      ctx.fillStyle = '#5e4a72';
      ctx.fillRect(-w / 2, -s * 0.62, w, s * 0.62);
      // crowd dots
      const crowd = ['#ffd23e', '#f06ba8', '#19c8d8', '#f6f1e7', '#ff9a3d', '#3fae4a'];
      for (let r = 0; r < 4; r += 1) {
        for (let c = 0; c < 16; c += 1) {
          ctx.fillStyle = crowd[(r * 16 + c + seedN) % crowd.length];
          ctx.beginPath();
          ctx.arc(-w / 2 + (c + 0.5) * (w / 16), -s * 0.55 + r * s * 0.13, s * 0.032, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // roof + banner
      ctx.fillStyle = '#e8452c';
      ctx.beginPath();
      ctx.moveTo(-w / 2 - s * 0.08, -s * 0.72);
      ctx.lineTo(0, -s * 0.98);
      ctx.lineTo(w / 2 + s * 0.08, -s * 0.72);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.fillRect(-w / 2, -s * 0.72, w, s * 0.07);
    } else if (kind === 'crate') {
      ctx.fillStyle = '#6e5636';
      ctx.fillRect(-s * 0.34, -s * 0.42, s * 0.68, s * 0.42);
      ctx.fillStyle = '#82683f';
      ctx.fillRect(-s * 0.26, -s * 0.78, s * 0.52, s * 0.36);
      ctx.strokeStyle = 'rgba(40,26,12,0.65)';
      ctx.lineWidth = Math.max(1.5, s * 0.025);
      ctx.strokeRect(-s * 0.34, -s * 0.42, s * 0.68, s * 0.42);
      ctx.strokeRect(-s * 0.26, -s * 0.78, s * 0.52, s * 0.36);
      ctx.fillStyle = '#19a7c8';
      ctx.beginPath(); ctx.ellipse(s * 0.48, -s * 0.2, s * 0.13, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawGantry(seg, time) {
    const p = seg.p1.screen;
    if (p.w < 30) return;
    const postH = p.w * 0.92;
    const x1 = p.x - p.w * 1.28;
    const x2 = p.x + p.w * 1.28;
    ctx.fillStyle = '#2c2440';
    ctx.fillRect(x1 - p.w * 0.045, p.y - postH, p.w * 0.09, postH);
    ctx.fillRect(x2 - p.w * 0.045, p.y - postH, p.w * 0.09, postH);
    // banner
    const bh = p.w * 0.27;
    const grad = ctx.createLinearGradient(x1, 0, x2, 0);
    grad.addColorStop(0, '#e8452c'); grad.addColorStop(0.5, '#f06ba8'); grad.addColorStop(1, '#19a7c8');
    ctx.fillStyle = grad;
    roundRect(ctx, x1 - p.w * 0.1, p.y - postH - bh * 0.4, (x2 - x1) + p.w * 0.2, bh, bh * 0.22);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.max(9, bh * 0.52)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TURBO TIDE KARTS', p.x, p.y - postH + bh * 0.12);
    // checkered trim under the banner
    const cols = 16;
    const cw = (x2 - x1) / cols;
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = c % 2 ? '#14161f' : '#f6f1e7';
      ctx.fillRect(x1 + c * cw, p.y - postH + bh * 0.62, cw, bh * 0.16);
    }
    // start lights
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = ['#e8452c', '#ffd23e', '#3fae4a'][i];
      ctx.beginPath();
      ctx.arc(p.x + (i - 1) * p.w * 0.16, p.y - postH + bh * 0.95, Math.max(2.5, p.w * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawItemBox(x, y, s, time, phase) {
    if (s < 5) return;
    const bob = Math.sin(time * 3.2 + phase) * s * 0.08;
    const spin = Math.sin(time * 2.4 + phase) * 0.35;
    ctx.save();
    ctx.translate(x, y - s * 0.55 + bob);
    // glow
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 0.95);
    glow.addColorStop(0, 'rgba(255,210,62,0.55)');
    glow.addColorStop(1, 'rgba(255,210,62,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.transform(1, 0, spin * 0.4, 1, 0, 0);
    const grad = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
    grad.addColorStop(0, '#ffe95e'); grad.addColorStop(0.55, '#ffb02c'); grad.addColorStop(1, '#f06ba8');
    ctx.fillStyle = grad;
    roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.5, s * 0.05);
    roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${s * 0.72}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, s * 0.04);
    ctx.restore();
  }

  function drawSlick(x, y, w) {
    if (w < 6) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(16,14,26,0.88)';
    ctx.beginPath(); ctx.ellipse(0, 0, w / 2, w * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(122,224,255,0.55)';
    ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.beginPath(); ctx.ellipse(-w * 0.12, -w * 0.03, w * 0.26, w * 0.08, -0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,107,168,0.5)';
    ctx.beginPath(); ctx.ellipse(w * 0.16, w * 0.02, w * 0.18, w * 0.055, 0.15, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawSeeker(x, y, s, time) {
    if (s < 4) return;
    ctx.save();
    ctx.translate(x, y - s * 0.5);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 1.1);
    glow.addColorStop(0, 'rgba(122,224,255,0.8)');
    glow.addColorStop(1, 'rgba(122,224,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-s * 1.1, -s * 1.1, s * 2.2, s * 2.2);
    ctx.fillStyle = '#19c8d8';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath(); ctx.arc(-s * 0.13, -s * 0.14, s * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8452c';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * s * 0.3, s * 0.1);
      ctx.lineTo(dir * s * 0.85, s * 0.55);
      ctx.lineTo(dir * s * 0.28, s * 0.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- karts (rear view, procedural) ----------
  function drawKart(kart, x, y, w, time, isPlayerSprite) {
    if (w < 8) return;
    const h = w * 0.78;
    ctx.save();
    ctx.translate(x, y);
    // shadow
    ctx.fillStyle = 'rgba(10,10,24,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    const spin = kart.spinTime > 0 ? Math.sin(time * 22) * 0.5 : 0;
    ctx.rotate(spin + kart.steer * 0.06);
    const bounce = kart.offroad && kart.speed > 2000 ? Math.sin(time * 46 + kart.id) * h * 0.02 : 0;
    ctx.translate(0, bounce - (kart.bump > 0 ? h * 0.03 : 0));

    // boost flames
    if (kart.boostTime > 0) {
      for (const dir of [-1, 1]) {
        const fl = h * (0.34 + Math.random() * 0.22);
        const grad = ctx.createLinearGradient(dir * w * 0.2, -h * 0.16, dir * w * 0.2, -h * 0.16 + fl);
        grad.addColorStop(0, '#bff3ff'); grad.addColorStop(0.4, '#39d5e8'); grad.addColorStop(1, 'rgba(240,107,168,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(dir * w * 0.14, -h * 0.18);
        ctx.lineTo(dir * w * 0.26, -h * 0.18);
        ctx.lineTo(dir * w * 0.2, -h * 0.18 + fl);
        ctx.closePath(); ctx.fill();
      }
    }
    // rear tyres
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#171a24';
      roundRect(ctx, dir * w * 0.5 - w * 0.13, -h * 0.34, w * 0.26, h * 0.34, w * 0.07);
      ctx.fill();
      ctx.fillStyle = '#3c4157';
      ctx.beginPath(); ctx.arc(dir * w * 0.5, -h * 0.17, w * 0.055, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = kart.accent;
      ctx.beginPath(); ctx.arc(dir * w * 0.5, -h * 0.17, w * 0.028, 0, Math.PI * 2); ctx.fill();
    }
    // body shell
    const body = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.1);
    body.addColorStop(0, kart.color);
    body.addColorStop(1, shade(kart.color, -38));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.44, -h * 0.12);
    ctx.quadraticCurveTo(-w * 0.47, -h * 0.52, -w * 0.3, -h * 0.62);
    ctx.lineTo(w * 0.3, -h * 0.62);
    ctx.quadraticCurveTo(w * 0.47, -h * 0.52, w * 0.44, -h * 0.12);
    ctx.quadraticCurveTo(0, -h * 0.02, -w * 0.44, -h * 0.12);
    ctx.closePath(); ctx.fill();
    // racing stripe + number roundel
    ctx.fillStyle = kart.accent;
    ctx.fillRect(-w * 0.07, -h * 0.62, w * 0.14, h * 0.5);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -h * 0.34, w * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22263a';
    ctx.font = `900 ${w * 0.15}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.id + 1), 0, -h * 0.33);
    // exhausts
    ctx.fillStyle = '#9aa3b8';
    for (const dir of [-1, 1]) {
      roundRect(ctx, dir * w * 0.2 - w * 0.045, -h * 0.2, w * 0.09, h * 0.09, w * 0.03);
      ctx.fill();
    }
    // seat + driver
    ctx.fillStyle = '#22263a';
    roundRect(ctx, -w * 0.21, -h * 0.78, w * 0.42, h * 0.3, w * 0.09);
    ctx.fill();
    ctx.fillStyle = shade(kart.color, 26);
    roundRect(ctx, -w * 0.17, -h * 0.82, w * 0.34, h * 0.26, w * 0.1);
    ctx.fill();
    // arms to the wheel
    ctx.strokeStyle = shade(kart.color, 10);
    ctx.lineWidth = Math.max(2, w * 0.055);
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * w * 0.15, -h * 0.74);
      ctx.quadraticCurveTo(dir * w * 0.3, -h * 0.66, dir * w * 0.24, -h * 0.56);
      ctx.stroke();
    }
    // helmet
    const hx = kart.steer * w * 0.05;
    ctx.fillStyle = kart.helmet;
    ctx.beginPath(); ctx.arc(hx, -h * 0.94, w * 0.165, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(hx, -h * 0.94, w * 0.165, Math.PI * 1.08, Math.PI * 1.92); ctx.fill();
    ctx.fillRect(hx - w * 0.035, -h * 1.1, w * 0.07, h * 0.16);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(hx - w * 0.06, -h * 1.0, w * 0.045, h * 0.05, -0.5, 0, Math.PI * 2); ctx.fill();
    // spoiler
    ctx.fillStyle = '#22263a';
    ctx.fillRect(-w * 0.3, -h * 0.66, w * 0.05, h * 0.14);
    ctx.fillRect(w * 0.25, -h * 0.66, w * 0.05, h * 0.14);
    ctx.fillStyle = kart.accent;
    roundRect(ctx, -w * 0.46, -h * 0.74, w * 0.92, h * 0.09, h * 0.04);
    ctx.fill();
    // shield bubble
    if (kart.shieldTime > 0) {
      ctx.strokeStyle = 'rgba(122,224,255,0.85)';
      ctx.fillStyle = 'rgba(122,224,255,0.14)';
      ctx.lineWidth = Math.max(2, w * 0.02);
      ctx.beginPath(); ctx.ellipse(0, -h * 0.52, w * 0.62, h * 0.66, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();

    if (!isPlayerSprite && w > 46) {
      ctx.save();
      ctx.font = `800 ${clamp(w * 0.16, 10, 19)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(16,16,34,0.75)';
      const label = `${placeLabel(kart.place)} ${kart.name}`;
      ctx.strokeText(label, x, y - h * 1.22);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, x, y - h * 1.22);
      ctx.restore();
    }
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const r = clamp((n >> 16) + amt, 0, 255);
    const g = clamp(((n >> 8) & 0xff) + amt, 0, 255);
    const b = clamp((n & 0xff) + amt, 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  // ---------- world ----------
  function drawWorld(race, time, cameraBack = 0) {
    const track = race.track;
    const player = race.player;
    const position = (((player.dist - cameraBack) % track.length) + track.length) % track.length;
    const baseSegment = track.segmentAt(position);
    const basePercent = ((position % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
    const playerSegment = track.segmentAt(position + PLAYER_Z);
    const playerPercent = (((position + PLAYER_Z) % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
    const playerY = lerp(playerSegment.y1, playerSegment.y2, playerPercent);
    const cameraX = cameraBack > 0 ? 0 : player.x * ROAD_WIDTH;
    const cameraY = playerY + CAMERA_HEIGHT;

    skyOffset += playerSegment.curve * (player.speed / MAX_SPEED) * 0.55;
    hillOffset += playerSegment.curve * (player.speed / MAX_SPEED) * 1.6;
    drawBackground(race, time);

    for (const seg of track.segments) seg.inRange = false;
    let maxy = H;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);
    const drawn = [];
    for (let n = 0; n < DRAW_DISTANCE; n += 1) {
      const seg = track.segments[(baseSegment.index + n) % track.segments.length];
      seg.looped = seg.index < baseSegment.index;
      seg.fog = Math.pow(n / DRAW_DISTANCE, 2.1) * 0.92;
      seg.clip = maxy;
      seg.p1 = seg.p1 || { world: {}, camera: {}, screen: {} };
      seg.p2 = seg.p2 || { world: {}, camera: {}, screen: {} };
      seg.p1.world = { x: 0, y: seg.y1, z: seg.index * SEGMENT_LENGTH };
      seg.p2.world = { x: 0, y: seg.y2, z: (seg.index + 1) * SEGMENT_LENGTH };
      const loopZ = seg.looped ? track.length : 0;
      project(seg.p1, cameraX - x, cameraY, position - loopZ);
      project(seg.p2, cameraX - x - dx, cameraY, position - loopZ);
      x += dx;
      dx += seg.curve;
      seg.inRange = true;
      drawn.push(seg);
      if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) {
        seg.visible = false;
        continue;
      }
      seg.visible = true;
      renderSegment(race, seg);
      maxy = seg.p1.screen.y;
    }

    // Things standing on the road, far to near.
    const things = [];
    for (const seg of drawn) {
      for (const spr of seg.sprites) things.push({ z: seg.index * SEGMENT_LENGTH + (seg.looped ? track.length : 0), seg, spr });
      if (seg.itemRow) things.push({ z: seg.index * SEGMENT_LENGTH + (seg.looped ? track.length : 0), seg, itemRow: true });
    }
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      things.push({ z: kart.dist, kart });
    }
    for (const slick of race.slicks) things.push({ z: slick.dist, slick });
    for (const seeker of race.seekers) things.push({ z: seeker.dist, seeker });
    things.sort((a, b) => b.z - a.z);

    for (const thing of things) {
      const rel = thing.z - (player.dist - cameraBack);
      if (thing.seg) {
        // roadside things carry a loop-adjusted z; measure from render pos
        const relSeg = thing.z - position;
        if (relSeg < -SEGMENT_LENGTH || relSeg > DRAW_DISTANCE * SEGMENT_LENGTH) continue;
      } else if (rel < -SEGMENT_LENGTH || rel > DRAW_DISTANCE * SEGMENT_LENGTH) continue;
      const seg = thing.seg || track.segmentAt(thing.z);
      if (!seg.p1 || !seg.inRange) continue;
      const pct = (((thing.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const destY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const roadX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct);
      const roadW = lerp(seg.p1.screen.w, seg.p2.screen.w, pct);
      if (destY > seg.clip + 4 && !thing.kart) continue;
      ctx.save();
      if (seg.clip < H) {
        ctx.beginPath();
        ctx.rect(0, 0, W, seg.clip);
        ctx.clip();
      }
      if (thing.spr) {
        if (thing.spr.kind === 'gantry') drawGantry(seg, time);
        else {
          const destX = roadX + scale * thing.spr.offset * ROAD_WIDTH * W / 2;
          const size = scale * W / 2 * 1500;
          drawSprite(thing.spr.kind, destX, destY, size, time, seg.index);
        }
      } else if (thing.itemRow) {
        for (const [i, boxX] of [-0.55, 0, 0.55].entries()) {
          const destX = roadX + boxX * roadW;
          drawItemBox(destX, destY, scale * W / 2 * 620, time, seg.index + i * 2.1);
        }
      } else if (thing.kart) {
        const destX = roadX + thing.kart.x * roadW;
        drawKart(thing.kart, destX, destY, scale * W / 2 * 560, time, false);
      } else if (thing.slick) {
        drawSlick(roadX + thing.slick.x * roadW, destY, scale * W / 2 * 700);
      } else if (thing.seeker) {
        drawSeeker(roadX + thing.seeker.x * roadW, destY, scale * W / 2 * 420, time);
      }
      ctx.restore();
    }

    // Player kart, big at the bottom of the frame.
    const speedPct = player.speed / MAX_SPEED;
    const bounce = player.offroad && player.speed > 2000 ? Math.sin(time * 44) * 3 : Math.sin(time * 9) * speedPct * 1.6;
    const px = W / 2 + player.steer * W * 0.018 + (cameraBack > 0 ? player.x * W * 0.17 : 0);
    const py = H - H * 0.015 + bounce;
    const pw = clamp(W * 0.27, 230, 380);
    if (player.drift !== 0) {
      const tier = player.driftCharge >= 1.6 ? '#ff9a3d' : player.driftCharge >= 0.8 ? '#39d5e8' : '#ffffff';
      for (let i = 0; i < 3; i += 1) {
        spawn(px + (Math.random() - 0.5) * pw * 0.9, py - pw * 0.06, -player.drift * (120 + Math.random() * 220), -40 - Math.random() * 130, 0.4, 3.5, tier, 380);
      }
    }
    if (player.offroad && player.speed > 2500) {
      spawn(px + (Math.random() - 0.5) * pw, py - 6, (Math.random() - 0.5) * 160, -60 - Math.random() * 120, 0.55, 6, 'rgba(232,196,140,0.8)', 260);
    }
    drawKart(player, px, py, pw, time, true);
    drawParticles();
    return { px, py, pw };
  }

  // ---------- HUD ----------
  function panel(x, y, w, h, alpha = 0.55) {
    ctx.fillStyle = `rgba(16,16,38,${alpha})`;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 14);
    ctx.stroke();
  }

  function drawHud(race, time) {
    const player = race.player;
    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // position + lap, top-left
    panel(18, 16, 196, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23e';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText(placeLabel(player.place), 34, 72);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText('of 8', 138, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 110);

    // clock, top-centre
    panel(W / 2 - 118, 16, 236, 64);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText(formatTime(race.time), W / 2, 52);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(player.bestLap ? `BEST LAP ${formatTime(player.bestLap)}` : race.track.def.name.toUpperCase(), W / 2, 72);

    // minimap, top-right
    const mapS = 132;
    const mapX = W - mapS - 26;
    const mapY = 16;
    panel(mapX - 8, mapY - 4, mapS + 16, mapS + 16, 0.5);
    const pts = race.track.minimap;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => {
      const mx = mapX + mapS / 2 + p.x * mapS * 0.42;
      const my = mapY + mapS / 2 + p.y * mapS * 0.42;
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.stroke();
    for (const kart of race.karts) {
      const frac = (((kart.dist / race.track.length) % 1) + 1) % 1;
      let best = pts[0];
      for (const p of pts) if (Math.abs(p.frac - frac) < Math.abs(best.frac - frac)) best = p;
      const mx = mapX + mapS / 2 + best.x * mapS * 0.42;
      const my = mapY + mapS / 2 + best.y * mapS * 0.42;
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(mx, my, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
      if (kart.isPlayer) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(mx, my, 8.5, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // item slot, bottom-left
    const slot = 92;
    panel(18, H - slot - 42, slot + 66, slot + 24, 0.55);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('ITEM · E', 32, H - slot - 16);
    if (player.item) {
      drawItemIcon(player.item, 32 + slot / 2 - 14, H - slot / 2 - 14, 62, time);
      ctx.fillStyle = '#ffd23e';
      ctx.font = `900 19px ${FONT}`;
      ctx.fillText(ITEM_LABEL[player.item], 32 + slot - 22, H - slot / 2 - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText('press E', 32 + slot - 22, H - slot / 2 + 18);
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      roundRect(ctx, 40, H - slot - 2, 62, 62, 10);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = `700 15px ${FONT}`;
      ctx.fillText('grab a ?', 112, H - slot / 2 + 4);
      ctx.fillText('box!', 112, H - slot / 2 + 24);
    }
    // drift charge bar
    if (player.drift !== 0 || player.driftCharge > 0) {
      const bw = slot + 66;
      ctx.fillStyle = 'rgba(16,16,38,0.6)';
      roundRect(ctx, 18, H - slot - 62, bw, 14, 7); ctx.fill();
      const tier = player.driftCharge >= 1.6 ? '#ff9a3d' : player.driftCharge >= 0.8 ? '#39d5e8' : '#ffffff';
      ctx.fillStyle = tier;
      roundRect(ctx, 20, H - slot - 60, (bw - 4) * clamp(player.driftCharge / 1.6, 0, 1), 10, 5);
      ctx.fill();
    }

    // speedometer, bottom-right
    const kmh = Math.round((player.speed / MAX_SPEED) * 178);
    const cx = W - 108;
    const cy = H - 96;
    const r = 74;
    panel(cx - r - 14, cy - r - 14, (r + 14) * 2, (r + 14) * 2 - 18, 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
    const frac = clamp(player.speed / (MAX_SPEED * 1.3), 0, 1);
    ctx.strokeStyle = player.boostTime > 0 ? '#39d5e8' : '#ffd23e';
    ctx.beginPath(); ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * frac)); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText(String(kmh), cx, cy + 16);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('km/h', cx, cy + 38);
    if (player.boostTime > 0) {
      ctx.fillStyle = '#39d5e8';
      ctx.font = `900 17px ${FONT}`;
      ctx.fillText('TURBO!', cx, cy - 34);
    }

    // centre messages: countdown, lap banners
    if (race.phase === 'countdown') {
      const n = Math.ceil(race.countdown);
      ctx.textAlign = 'center';
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = race.countdown <= 3 - i ? '#e8452c' : 'rgba(20,20,40,0.65)';
        ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 74, H * 0.3, 27, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 74, H * 0.3, 27, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 84px ${FONT}`;
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(16,16,38,0.8)';
      const label = n >= 1 ? String(n) : 'GO!';
      ctx.strokeText(label, W / 2, H * 0.3 + 118);
      ctx.fillText(label, W / 2, H * 0.3 + 118);
    }
    if (race.message && race.messageTime > 0) {
      ctx.textAlign = 'center';
      ctx.globalAlpha = clamp(race.messageTime, 0, 1);
      ctx.font = `900 54px ${FONT}`;
      ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(16,16,38,0.85)';
      ctx.strokeText(race.message, W / 2, H * 0.26);
      ctx.fillStyle = '#ffd23e';
      ctx.fillText(race.message, W / 2, H * 0.26);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawItemIcon(item, x, y, s, time) {
    ctx.save();
    ctx.translate(x, y);
    if (item === 'boost') {
      ctx.fillStyle = '#39d5e8';
      ctx.beginPath();
      ctx.moveTo(-s * 0.32, s * 0.34);
      ctx.quadraticCurveTo(-s * 0.42, -s * 0.1, 0, -s * 0.46);
      ctx.quadraticCurveTo(s * 0.42, -s * 0.1, s * 0.32, s * 0.34);
      ctx.quadraticCurveTo(0, s * 0.14, -s * 0.32, s * 0.34);
      ctx.fill();
      ctx.fillStyle = '#e8fbff';
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, s * 0.3);
      ctx.quadraticCurveTo(-s * 0.18, 0, 0, -s * 0.22);
      ctx.quadraticCurveTo(s * 0.18, 0, s * 0.15, s * 0.3);
      ctx.quadraticCurveTo(0, s * 0.18, -s * 0.15, s * 0.3);
      ctx.fill();
    } else if (item === 'shield') {
      ctx.strokeStyle = '#7ae0ff';
      ctx.fillStyle = 'rgba(122,224,255,0.25)';
      ctx.lineWidth = s * 0.07;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.ellipse(-s * 0.15, -s * 0.18, s * 0.1, s * 0.06, -0.6, 0, Math.PI * 2); ctx.fill();
    } else if (item === 'slick') {
      ctx.fillStyle = '#171a24';
      ctx.beginPath(); ctx.ellipse(0, s * 0.12, s * 0.44, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2c2440';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.44);
      ctx.quadraticCurveTo(s * 0.3, -s * 0.02, s * 0.2, s * 0.14);
      ctx.quadraticCurveTo(0, s * 0.3, -s * 0.2, s * 0.14);
      ctx.quadraticCurveTo(-s * 0.3, -s * 0.02, 0, -s * 0.44);
      ctx.fill();
      ctx.strokeStyle = 'rgba(122,224,255,0.7)';
      ctx.lineWidth = s * 0.04;
      ctx.beginPath(); ctx.ellipse(-s * 0.1, s * 0.1, s * 0.22, s * 0.08, -0.2, 0, Math.PI * 2); ctx.stroke();
    } else if (item === 'seeker') {
      drawSeeker(0, s * 0.42, s * 0.85, time);
    }
    ctx.restore();
  }

  // ---------- overlays ----------
  function drawTitle(race, time, trackIndex) {
    const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    grad.addColorStop(0, 'rgba(14,12,40,0.72)');
    grad.addColorStop(1, 'rgba(14,12,40,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H * 0.62);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `900 ${clamp(W * 0.072, 52, 96)}px ${FONT}`;
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(20,14,44,0.9)';
    ctx.strokeText('TURBO TIDE', W / 2, H * 0.17);
    const titleGrad = ctx.createLinearGradient(W * 0.2, 0, W * 0.8, 0);
    titleGrad.addColorStop(0, '#ffd23e'); titleGrad.addColorStop(0.55, '#ff9a3d'); titleGrad.addColorStop(1, '#f06ba8');
    ctx.fillStyle = titleGrad;
    ctx.fillText('TURBO TIDE', W / 2, H * 0.17);
    ctx.font = `900 ${clamp(W * 0.052, 38, 68)}px ${FONT}`;
    ctx.lineWidth = 11;
    ctx.strokeText('K A R T S', W / 2, H * 0.17 + clamp(W * 0.056, 42, 72));
    ctx.fillStyle = '#aef4ff';
    ctx.fillText('K A R T S', W / 2, H * 0.17 + clamp(W * 0.056, 42, 72));
    ctx.font = `700 ${clamp(W * 0.016, 15, 21)}px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('8 karts · 3 laps · items, drift turbos and one very smug seagull', W / 2, H * 0.17 + clamp(W * 0.056, 42, 72) + 36);

    // track select chips
    const names = ['1 · Sunset Boardwalk', '2 · Neon Harbour'];
    names.forEach((name, i) => {
      const cw = 272;
      const cx = i === 0 ? 36 : W - cw - 36;
      const cy = H * 0.42;
      ctx.fillStyle = i === trackIndex ? 'rgba(255,210,62,0.92)' : 'rgba(16,16,38,0.66)';
      roundRect(ctx, cx, cy, cw, 46, 12); ctx.fill();
      ctx.fillStyle = i === trackIndex ? '#2c2440' : '#ffffff';
      ctx.font = `900 19px ${FONT}`;
      ctx.fillText(name, cx + cw / 2, cy + 30);
    });

    if (Math.sin(time * 4) > -0.35) {
      ctx.font = `900 ${clamp(W * 0.024, 22, 32)}px ${FONT}`;
      ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(16,16,38,0.85)';
      ctx.strokeText('PRESS ENTER TO RACE', W / 2, H * 0.62);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('PRESS ENTER TO RACE', W / 2, H * 0.62);
    }
    // controls strip
    panel(W / 2 - 430, H - 64, 860, 48, 0.62);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.font = `700 15.5px ${FONT}`;
    ctx.fillText('↑/W drive · ↓/S brake · ←→ steer · SPACE drift → mini-turbo · E item · P pause · R restart · M mute', W / 2, H - 34);
    ctx.restore();
  }

  function drawResults(race, time) {
    ctx.fillStyle = 'rgba(12,10,34,0.45)';
    ctx.fillRect(0, 0, W, H);
    const pw = Math.min(620, W * 0.62);
    const ph = 118 + race.karts.length * 52 + 64;
    const px = W / 2 - pw / 2;
    const py = H / 2 - ph / 2;
    panel(px, py, pw, ph, 0.88);
    ctx.save();
    ctx.textAlign = 'center';
    const player = race.player;
    ctx.font = `900 46px ${FONT}`;
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(player.place === 1 ? '🏆 YOU WIN!' : `FINISHED ${placeLabel(player.place).toUpperCase()}`, W / 2, py + 62);
    ctx.font = `700 18px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${race.track.def.name} · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, W / 2, py + 92);
    race.standings.forEach((kart, i) => {
      const ry = py + 122 + i * 52;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,210,62,0.22)';
        roundRect(ctx, px + 18, ry - 34, pw - 36, 46, 10);
        ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.font = `900 26px ${FONT}`;
      ctx.fillStyle = i === 0 ? '#ffd23e' : '#ffffff';
      ctx.fillText(placeLabel(i + 1), px + 40, ry);
      ctx.fillStyle = kart.color;
      roundRect(ctx, px + 118, ry - 26, 34, 26, 6);
      ctx.fill();
      ctx.fillStyle = kart.accent;
      ctx.fillRect(px + 130, ry - 26, 10, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 24px ${FONT}`;
      ctx.fillText(kart.name, px + 168, ry);
      ctx.textAlign = 'right';
      ctx.font = `700 21px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      const gap = kart.finished
        ? (i === 0 ? formatTime(kart.finishTime) : `+${(kart.finishTime - race.standings[0].finishTime).toFixed(2)}`)
        : `${Math.max(0, Math.round((race.track.length * TOTAL_LAPS - kart.dist) / 100))}m behind`;
      ctx.fillText(gap, px + pw - 40, ry);
    });
    ctx.textAlign = 'center';
    if (Math.sin(time * 4) > -0.35) {
      ctx.font = `900 21px ${FONT}`;
      ctx.fillStyle = '#aef4ff';
      ctx.fillText('ENTER race again · T title screen', W / 2, py + ph - 26);
    }
    ctx.restore();
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(12,10,34,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `900 58px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED', W / 2, H * 0.46);
    ctx.font = `700 20px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('P resume · R restart · T title', W / 2, H * 0.46 + 44);
    ctx.restore();
  }

  /**
   * Paint one frame. screen: 'title' | 'race' | 'paused' | 'results'.
   * opts: {time, trackIndex}
   */
  function draw(race, screen, opts = {}) {
    const time = opts.time || 0;
    drawWorld(race, time, screen === 'title' ? 1500 : 0);
    if (screen === 'title') drawTitle(race, time, opts.trackIndex ?? race.trackIndex);
    else {
      drawHud(race, time);
      if (screen === 'results') drawResults(race, time);
      if (screen === 'paused') drawPaused();
    }
  }

  return { draw, handleEvents, updateParticles, burst, resize, get size() { return { W, H }; } };
}
