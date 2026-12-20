(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    circuitName: document.getElementById('circuit-name'),
    levelSelect: document.getElementById('level-select'),
    btnAudio: document.getElementById('btn-audio'),
    btnRestart: document.getElementById('btn-restart'),
    btnStart: document.getElementById('btn-start'),
    overlay: document.getElementById('overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySubtitle: document.getElementById('overlay-subtitle'),
    p1Lap: document.getElementById('p1-lap'),
    p2Lap: document.getElementById('p2-lap'),
    p1Nitro: document.getElementById('p1-nitro'),
    p2Nitro: document.getElementById('p2-nitro'),
  };

  // 5 niveles complejos (control points cerrados + ancho de pista + vueltas + dificultad)
  const LEVELS = [
    {
      name: 'Nivel 1 · GP Guanacaste',
      laps: 2,
      roadWidth: 132,
      grip: 0.965,
      surface: '#2b3138',
      curbA: '#d92638',
      curbB: '#f4f6f8',
      points: [
        [220, 160], [640, 140], [1040, 170], [1140, 340],
        [930, 440], [1080, 580], [660, 600], [220, 560], [130, 360]
      ]
    },
    {
      name: 'Nivel 2 · Monza Chicane',
      laps: 2,
      roadWidth: 122,
      grip: 0.958,
      surface: '#272c33',
      curbA: '#e02836',
      curbB: '#ffffff',
      points: [
        [200, 140], [650, 130], [1090, 160], [1140, 350],
        [820, 330], [740, 470], [1090, 560], [540, 610], [150, 530], [140, 290]
      ]
    },
    {
      name: 'Nivel 3 · Suzuka Esses',
      laps: 3,
      roadWidth: 114,
      grip: 0.952,
      surface: '#252a32',
      curbA: '#ff3b30',
      curbB: '#f2f2f7',
      points: [
        [200, 150], [560, 130], [760, 250], [990, 140], [1150, 290],
        [920, 410], [1120, 570], [760, 615], [520, 470], [250, 600], [130, 410]
      ]
    },
    {
      name: 'Nivel 4 · Monaco Hairpin',
      laps: 3,
      roadWidth: 106,
      grip: 0.946,
      surface: '#22272e',
      curbA: '#d7263d',
      curbB: '#fff8e7',
      points: [
        [240, 130], [1030, 135], [1155, 270], [960, 380],
        [1140, 550], [680, 620], [560, 420], [340, 610], [125, 480], [140, 240]
      ]
    },
    {
      name: 'Nivel 5 · Interlagos Storm',
      laps: 3,
      roadWidth: 102,
      grip: 0.935,
      surface: '#1d2633',
      curbA: '#ffcc00',
      curbB: '#161b22',
      points: [
        [200, 145], [620, 125], [1080, 165], [1160, 360],
        [860, 380], [1090, 585], [620, 620], [410, 440], [180, 595], [125, 340]
      ]
    }
  ];

  // Motor de sonido alto de competencia (Web Audio API)
  class RaceAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.osc1 = null;
      this.osc2 = null;
      this.master = null;
      this.engineGain = null;
    }

    init() {
      if (this.ctx) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.65 : 0;
      this.master.connect(this.ctx.destination);

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.ratio.value = 6;
      compressor.connect(this.master);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.001;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1200;

      this.osc1 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc1.frequency.value = 85;

      this.osc2 = this.ctx.createOscillator();
      this.osc2.type = 'triangle';
      this.osc2.frequency.value = 170;

      this.osc1.connect(filter);
      this.osc2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(compressor);

      this.osc1.start();
      this.osc2.start();
    }

    setEnabled(val) {
      this.enabled = val;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(val ? 0.65 : 0, this.ctx.currentTime, 0.03);
      }
    }

    updateEngine(maxSpeedRatio, isBoosting) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const baseFreq = 72 + maxSpeedRatio * 290 + (isBoosting ? 95 : 0);
      this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.osc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
      this.engineGain.gain.setTargetAtTime(0.16 + maxSpeedRatio * 0.22, now, 0.05);
    }

    playBeep(freq = 660, duration = 0.14) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + duration);
    }

    playCrash(intensity = 0.6) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.16);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const gain = this.ctx.createGain();
      gain.gain.value = Math.min(0.85, 0.35 + intensity * 0.5);
      noise.connect(gain);
      gain.connect(this.master);
      noise.start(now);
    }

    playFinish() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playBeep(n, 0.22), idx * 120);
      });
    }
  }

  const audio = new RaceAudio();

  // Muestreo de spline Catmull-Rom para carretera suave tipo F1
  function sampleTrack(points, samplesPerSegment = 28) {
    const sampled = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p0 = points[(i - 1 + n) % n];
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const p3 = points[(i + 2) % n];
      for (let s = 0; s < samplesPerSegment; s++) {
        const t = s / samplesPerSegment;
        const t2 = t * t;
        const t3 = t2 * t;
        const x = 0.5 * (
          (2 * p1[0]) +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
        );
        const y = 0.5 * (
          (2 * p1[1]) +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
        );
        sampled.push({ x, y });
      }
    }
    return sampled;
  }

  function createCar(id, name, color, accent, spawn, angle, controls) {
    return {
      id,
      name,
      color,
      accent,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle,
      speed: 0,
      nitro: 100,
      lap: 1,
      checkpoint: 0,
      finished: false,
      controls,
      crashCooldown: 0
    };
  }

  const state = {
    levelIndex: 0,
    track: [],
    running: false,
    countdown: 0,
    keys: new Set(),
    cars: [],
    particles: []
  };

  function setupLevel(index) {
    state.levelIndex = index;
    const lvl = LEVELS[index];
    ui.circuitName.textContent = `${lvl.name} · ${lvl.laps} vueltas`;
    ui.levelSelect.value = String(index);

    state.track = sampleTrack(lvl.points, 30);
    const p0 = state.track[0];
    const p1 = state.track[1];
    const baseAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const nx = -Math.sin(baseAngle);
    const ny = Math.cos(baseAngle);

    state.cars = [
      createCar(
        'p1', 'ROJO', '#ff2e3d', '#ffd13b',
        { x: p0.x - nx * 22, y: p0.y - ny * 22 },
        baseAngle,
        { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', boost: 'ShiftLeft' }
      ),
      createCar(
        'p2', 'AZUL', '#2d8cff', '#7cf4ff',
        { x: p0.x + nx * 22, y: p0.y + ny * 22 },
        baseAngle,
        { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', boost: 'Slash' }
      )
    ];

    state.particles = [];
    state.running = false;
    state.countdown = 3.0;
    syncHud();
  }

  function distanceToTrack(x, y) {
    let minDistSq = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < state.track.length; i++) {
      const dx = x - state.track[i].x;
      const dy = y - state.track[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < minDistSq) {
        minDistSq = d2;
        bestIdx = i;
      }
    }
    return { dist: Math.sqrt(minDistSq), index: bestIdx };
  }

  function spawnSpark(x, y, color) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4.5;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 1,
        color
      });
    }
  }

  function updateCar(car, dt) {
    const lvl = LEVELS[state.levelIndex];
    const c = car.controls;

    const throttle = state.keys.has(c.up) ? 1 : 0;
    const brake = state.keys.has(c.down) ? 1 : 0;
    const steerLeft = state.keys.has(c.left) ? 1 : 0;
    const steerRight = state.keys.has(c.right) ? 1 : 0;
    const wantsBoost = state.keys.has(c.boost) || (car.id === 'p2' && state.keys.has('Enter'));

    const boosting = wantsBoost && car.nitro > 1 && throttle > 0;
    if (boosting) {
      car.nitro = Math.max(0, car.nitro - 38 * dt);
    } else {
      car.nitro = Math.min(100, car.nitro + 14 * dt);
    }

    const trackInfo = distanceToTrack(car.x, car.y);
    const offRoad = trackInfo.dist > lvl.roadWidth * 0.56;

    const maxSpeed = offRoad ? 4.3 : (boosting ? 10.6 : 8.2);
    const accel = offRoad ? 0.22 : (boosting ? 0.68 : 0.44);

    const forwardX = Math.cos(car.angle);
    const forwardY = Math.sin(car.angle);

    if (throttle) {
      car.vx += forwardX * accel;
      car.vy += forwardY * accel;
    }
    if (brake) {
      car.vx -= forwardX * 0.34;
      car.vy -= forwardY * 0.34;
    }

    const speed = Math.hypot(car.vx, car.vy);
    const steerFactor = Math.min(1, speed / 2.2) * (offRoad ? 0.045 : 0.062);
    if (steerLeft) car.angle -= steerFactor;
    if (steerRight) car.angle += steerFactor;

    // Mezcla de velocidad hacia dirección del chasis (sensación F1)
    const grip = offRoad ? 0.84 : lvl.grip;
    const alignedVx = forwardX * speed;
    const alignedVy = forwardY * speed;
    car.vx = car.vx * (1 - grip) + alignedVx * grip;
    car.vy = car.vy * (1 - grip) + alignedVy * grip;

    // Arrastre
    car.vx *= offRoad ? 0.94 : 0.985;
    car.vy *= offRoad ? 0.94 : 0.985;

    const nextSpeed = Math.hypot(car.vx, car.vy);
    if (nextSpeed > maxSpeed) {
      const scale = maxSpeed / nextSpeed;
      car.vx *= scale;
      car.vy *= scale;
    }

    car.x += car.vx;
    car.y += car.vy;
    car.speed = Math.hypot(car.vx, car.vy);

    if (boosting && Math.random() < 0.7) {
      spawnSpark(car.x - forwardX * 22, car.y - forwardY * 22, car.accent);
    }

    // Checkpoints y vueltas
    const n = state.track.length;
    const cp1 = Math.floor(n * 0.33);
    const cp2 = Math.floor(n * 0.66);
    if (car.checkpoint === 0 && Math.abs(trackInfo.index - cp1) < 16) car.checkpoint = 1;
    if (car.checkpoint === 1 && Math.abs(trackInfo.index - cp2) < 16) car.checkpoint = 2;
    if (car.checkpoint === 2 && trackInfo.index < 14 && !car.finished) {
      car.checkpoint = 0;
      car.lap += 1;
      audio.playBeep(880, 0.16);
      if (car.lap > lvl.laps) {
        car.finished = true;
        finishRace(car);
      }
    }

    if (car.crashCooldown > 0) car.crashCooldown -= dt;
  }

  function resolveCarCollisions() {
    const [a, b] = state.cars;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minDist = 34;

    if (dist > 0 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (minDist - dist) * 0.5;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      a.vx -= nx * 2.4;
      a.vy -= ny * 2.4;
      b.vx += nx * 2.4;
      b.vy += ny * 2.4;

      if (a.crashCooldown <= 0) {
        audio.playCrash(0.7);
        spawnSpark((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, '#ffffff');
        a.crashCooldown = 0.25;
      }
    }
  }

  function finishRace(winner) {
    state.running = false;
    audio.updateEngine(0, false);
    audio.playFinish();

    const nextIdx = state.levelIndex + 1;
    ui.overlayTitle.textContent = `🏆 ¡Ganó el Coche ${winner.name}!`;
    if (nextIdx < LEVELS.length) {
      ui.overlaySubtitle.textContent = `Completaste ${LEVELS[state.levelIndex].name}. ¿Listo para el siguiente circuito?`;
      ui.btnStart.textContent = `Ir a ${LEVELS[nextIdx].name}`;
      ui.btnStart.dataset.nextLevel = String(nextIdx);
    } else {
      ui.overlaySubtitle.textContent = '¡Campeonato Gordis Car F1 completado en los 5 niveles!';
      ui.btnStart.textContent = 'Jugar Campeonato de Nuevo';
      ui.btnStart.dataset.nextLevel = '0';
    }
    ui.overlay.classList.remove('hidden');
  }

  function drawTrack() {
    const lvl = LEVELS[state.levelIndex];
    const pts = state.track;

    // Césped / entorno
    ctx.fillStyle = state.levelIndex === 4 ? '#101a24' : '#132219';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Pianos (curbs)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineWidth = lvl.roadWidth + 18;
    ctx.strokeStyle = lvl.curbA;
    ctx.stroke();

    ctx.setLineDash([28, 28]);
    ctx.strokeStyle = lvl.curbB;
    ctx.stroke();
    ctx.setLineDash([]);

    // Asfalto F1
    ctx.lineWidth = lvl.roadWidth;
    ctx.strokeStyle = lvl.surface;
    ctx.stroke();

    // Línea central punteada
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 24]);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Línea de meta
    const p0 = pts[0];
    const p1 = pts[1];
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    ctx.save();
    ctx.translate(p0.x, p0.y);
    ctx.rotate(angle);
    const squares = 8;
    const size = lvl.roadWidth / squares;
    for (let r = 0; r < squares; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
        ctx.fillRect(-size + c * size, -lvl.roadWidth / 2 + r * size, size, size);
      }
    }
    ctx.restore();
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Chasis F1
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(4, -10);
    ctx.lineTo(-22, -12);
    ctx.lineTo(-22, 12);
    ctx.lineTo(4, 10);
    ctx.closePath();
    ctx.fill();

    // Alerón trasero y casco
    ctx.fillStyle = '#11161f';
    ctx.fillRect(-25, -15, 7, 30);
    ctx.fillStyle = car.accent;
    ctx.beginPath();
    ctx.arc(-2, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // 4 ruedas
    ctx.fillStyle = '#090b0e';
    const wheels = [[12, -15], [12, 11], [-16, -15], [-16, 11]];
    wheels.forEach(([wx, wy]) => ctx.fillRect(wx, wy, 11, 4));

    ctx.restore();
  }

  function drawParticles() {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.05;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;
  }

  function syncHud() {
    const lvl = LEVELS[state.levelIndex];
    const [p1, p2] = state.cars;
    ui.p1Lap.textContent = `Vuelta ${Math.min(p1.lap, lvl.laps)}/${lvl.laps}`;
    ui.p2Lap.textContent = `Vuelta ${Math.min(p2.lap, lvl.laps)}/${lvl.laps}`;
    ui.p1Nitro.textContent = `NITRO ${Math.round(p1.nitro)}%`;
    ui.p2Nitro.textContent = `NITRO ${Math.round(p2.nitro)}%`;
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state.countdown > 0 && !ui.overlay.classList.contains('hidden')) {
      // Espera al inicio
    } else if (state.countdown > 0) {
      const prevSec = Math.ceil(state.countdown);
      state.countdown -= dt;
      const curSec = Math.ceil(state.countdown);
      if (curSec !== prevSec && curSec > 0) audio.playBeep(520, 0.12);
      if (state.countdown <= 0) {
        state.running = true;
        audio.playBeep(1046, 0.35);
      }
    }

    if (state.running) {
      state.cars.forEach((car) => updateCar(car, dt));
      resolveCarCollisions();

      const maxRatio = Math.max(state.cars[0].speed, state.cars[1].speed) / 10.6;
      const anyBoost = (state.keys.has('ShiftLeft') && state.cars[0].nitro > 1) ||
        ((state.keys.has('Slash') || state.keys.has('Enter')) && state.cars[1].nitro > 1);
      audio.updateEngine(maxRatio, anyBoost);
      syncHud();
    }

    drawTrack();
    state.cars.forEach(drawCar);
    drawParticles();

    if (state.countdown > 0 && ui.overlay.classList.contains('hidden')) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffd13b';
      ctx.font = '900 96px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.max(1, Math.ceil(state.countdown))), canvas.width / 2, canvas.height / 2);
      ctx.restore();
    }

    requestAnimationFrame(loop);
  }

  // Eventos de teclado
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    state.keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  // Controles táctiles
  const touchMap = {
    'p1-up': 'KeyW', 'p1-down': 'KeyS', 'p1-left': 'KeyA', 'p1-right': 'KeyD', 'p1-boost': 'ShiftLeft',
    'p2-up': 'ArrowUp', 'p2-down': 'ArrowDown', 'p2-left': 'ArrowLeft', 'p2-right': 'ArrowRight', 'p2-boost': 'Slash'
  };
  document.querySelectorAll('[data-ctrl]').forEach((btn) => {
    const code = touchMap[btn.dataset.ctrl];
    const press = (ev) => { ev.preventDefault(); state.keys.add(code); };
    const release = (ev) => { ev.preventDefault(); state.keys.delete(code); };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);
  });

  ui.btnStart.addEventListener('click', () => {
    audio.init();
    const nextIdx = Number(ui.btnStart.dataset.nextLevel ?? state.levelIndex);
    delete ui.btnStart.dataset.nextLevel;
    setupLevel(nextIdx);
    ui.overlay.classList.add('hidden');
    audio.playBeep(520, 0.12);
  });

  ui.btnRestart.addEventListener('click', () => {
    audio.init();
    setupLevel(state.levelIndex);
    ui.overlay.classList.add('hidden');
    audio.playBeep(520, 0.12);
  });

  ui.levelSelect.addEventListener('change', (e) => {
    const idx = Number(e.target.value);
    setupLevel(idx);
    ui.overlayTitle.textContent = LEVELS[idx].name;
    ui.overlaySubtitle.textContent = 'Listo para competir en modo 2 jugadores.';
    ui.btnStart.textContent = 'Iniciar Carrera';
    ui.overlay.classList.remove('hidden');
  });

  ui.btnAudio.addEventListener('click', () => {
    audio.init();
    const next = !audio.enabled;
    audio.setEnabled(next);
    ui.btnAudio.textContent = next ? '🔊 Audio: ON' : '🔇 Audio: OFF';
  });

  setupLevel(0);
  requestAnimationFrame(loop);
})();
