(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const startOverlay = document.getElementById('startOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const startBtn = document.getElementById('startBtn');
  const restartBtn = document.getElementById('restartBtn');
  const nextLevelBtn = document.getElementById('nextLevelBtn');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const retryBtn = document.getElementById('retryBtn');
  const muteBtn = document.getElementById('muteBtn');
  const switchBtn = document.getElementById('switchBtn');

  // Lightweight Web Audio synth initialized only after user input
  let audioCtx = null;
  function unlockAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, endFreq, duration, type, gainPeak) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playSound(kind) {
    if (state.muted) return;
    if (kind === 'action') {
      playTone(520, 660, 0.08, 'triangle', 0.09);
    } else if (kind === 'warning') {
      playTone(210, 165, 0.19, 'sawtooth', 0.06);
    } else if (kind === 'complete') {
      playTone(440, 440, 0.14, 'triangle', 0.1);
      setTimeout(() => playTone(554.37, 554.37, 0.14, 'triangle', 0.1), 90);
      setTimeout(() => playTone(659.25, 659.25, 0.24, 'triangle', 0.11), 180);
    }
  }

  const LEVELS = {
    1: {
      id: 1,
      name: 'Level 1',
      goal: 3,
      hazardsEnabled: false,
      fadeBase: 2.6,
      dripInterval: 2.9,
      maxActiveDrips: 0,
      lightRestore: 24,
      bgCoreColor: 'rgba(110, 56, 18, ',
    },
    2: {
      id: 2,
      name: 'Level 2 Finale',
      goal: 5,
      hazardsEnabled: true,
      fadeBase: 3.1, // Tuned for repeatable clean win with light pressure on delayed runs
      dripInterval: 1.9,
      maxActiveDrips: 3,
      lightRestore: 26,
      bgCoreColor: 'rgba(165, 68, 16, ',
    },
  };

  const goalValue = document.getElementById('goalValue');
  const scoreValue = document.getElementById('scoreValue');
  const timeValue = document.getElementById('timeValue');
  const lightValue = document.getElementById('lightValue');
  const mirrorValue = document.getElementById('mirrorValue');
  const integrityValue = document.getElementById('integrityValue');
  const LEVEL_1_GOAL = 3;
  const irisReadout = document.getElementById('irisReadout');
  const targetReadout = document.getElementById('targetReadout');
  const alignReadout = document.getElementById('alignReadout');
  const pointerReadout = document.getElementById('pointerReadout');
  const canvasSizeReadout = document.getElementById('canvasSizeReadout');
  const finalScore = document.getElementById('finalScore');
  const endTitle = document.getElementById('endTitle');
  const endEyebrow = document.getElementById('endEyebrow');
  const endReason = document.getElementById('endReason');

  const LOGICAL_W = 960;
  const LOGICAL_H = 540;
  canvas.width = LOGICAL_W;
  canvas.height = LOGICAL_H;
  const W = LOGICAL_W;
  const H = LOGICAL_H;
  const CX = W * 0.5;
  const CY = H * 0.52;
  const APERTURE_OUTER = 140;
  const APERTURE_MIN = 26;
  const APERTURE_MAX = 114;
  const IRIS_STEP = 6; // Exact same delta for one key press, one node click, or one wheel step
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function mapPointerToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return { x: 0, y: 0 };
    }
    const x = ((clientX - rect.left) / rect.width) * LOGICAL_W;
    const y = ((clientY - rect.top) / rect.height) * LOGICAL_H;
    return {
      x: Math.max(0, Math.min(LOGICAL_W, x)),
      y: Math.max(0, Math.min(LOGICAL_H, y)),
    };
  }

  function updateCanvasReadout() {
    const rect = canvas.getBoundingClientRect();
    if (canvasSizeReadout) {
      canvasSizeReadout.textContent = `${LOGICAL_W}×${LOGICAL_H} (${Math.round(rect.width)}×${Math.round(rect.height)} css)`;
    }
  }

  const SILHOUETTES = [
    { name: 'Trilobite', kind: 'trilobite' },
    { name: 'Fern', kind: 'fern' },
    { name: 'Amber Moth', kind: 'moth' },
    { name: 'Ammonite', kind: 'ammonite' },
  ];

  // Separate Level 2 constraint state (inactive in Level 1)
  const level2Constraints = {
    dripJamDuration: 2.2,
    dripJamSpeedFactor: 0.45,
    dripSpeedBase: 46,
    maxActiveDrips: 4,
    warningDuration: 1.4,
    activeDuration: 3.0,
    recoveryDuration: 1.8,
  };

  const state = {
    mode: 'title', // 'title' | 'playing' | 'gameover' | 'victory'
    level: 1,
    time: 0,
    elapsedTime: 0,
    score: 0,
    light: 100,
    integrity: 3,
    jamTimer: 0,
    hazardPhase: 'recovery', // 'warning' | 'active' | 'recovery'
    hazardTimer: 1.2,
    irisRadius: 72,
    displayIrisRadius: 72,
    irisVelocity: 0,
    invalidCueTimer: 0,
    targetRadius: 64,
    mirrorAngle: 0, // discrete steps of 45 deg
    mirrorDisplayAngle: 0, // smoothly interpolated
    requiredAngle: 90, // one of 0,45,90,135,180,225,270,315
    captureProgress: 0,
    captureLocked: false, // Prevents double credit on a single capture window
    resultShown: false, // Ensures only one result overlay appears per run
    muted: false,
    currentSilhouette: SILHOUETTES[0],
    hazardsEnabled: false, // Step 03: keep hardening resin drips inactive
    firstSuccessDone: false,
    selectedPartId: null,
    exposure: 50,
    edgeClarity: 50,
    outlineMatch: 0,
    lastResultText: '',
    lastResultTimer: 0,
    drips: [],
    dripTimer: 1.8,
    particles: [],
    keys: { up: false, down: false },
    switchFlash: 0,
    captureFlash: 0,
    hitFlash: 0,
  };

  // Interactive objects with position, shape, state, and reset values
  const interactiveParts = [
    {
      id: 'leftMirror',
      label: 'Left Mirror',
      x: CX - 255,
      y: CY - 115,
      shape: { type: 'circle', r: 34 },
      state: 'idle',
      reset: { x: CX - 255, y: CY - 115, state: 'idle', value: 0 },
      value: 0,
    },
    {
      id: 'rightMirror',
      label: 'Right Mirror',
      x: CX + 255,
      y: CY - 115,
      shape: { type: 'circle', r: 34 },
      state: 'idle',
      reset: { x: CX + 255, y: CY - 115, state: 'idle', value: 0 },
      value: 0,
    },
    {
      id: 'leftNode',
      label: 'Focus Node L',
      x: CX - APERTURE_OUTER - 38,
      y: CY,
      shape: { type: 'circle', r: 18 },
      state: 'idle',
      reset: { x: CX - APERTURE_OUTER - 38, y: CY, state: 'idle', value: 72 },
      value: 72,
    },
    {
      id: 'rightNode',
      label: 'Focus Node R',
      x: CX + APERTURE_OUTER + 38,
      y: CY,
      shape: { type: 'circle', r: 18 },
      state: 'idle',
      reset: { x: CX + APERTURE_OUTER + 38, y: CY, state: 'idle', value: 72 },
      value: 72,
    },
    {
      id: 'apertureCore',
      label: 'Iris Aperture',
      x: CX,
      y: CY,
      shape: { type: 'circle', r: APERTURE_OUTER },
      state: 'idle',
      reset: { x: CX, y: CY, state: 'idle', value: 72 },
      value: 72,
    },
  ];

  function resetInteractiveParts() {
    for (const part of interactiveParts) {
      part.x = part.reset.x;
      part.y = part.reset.y;
      part.state = part.reset.state;
      part.value = part.reset.value;
    }
    state.selectedPartId = null;
  }

  function hitTestPart(px, py) {
    // Check smaller controls before central aperture
    for (const part of interactiveParts) {
      if (part.id === 'apertureCore') continue;
      if (Math.hypot(px - part.x, py - part.y) <= part.shape.r + 8) return part;
    }
    const core = interactiveParts.find((p) => p.id === 'apertureCore');
    if (core && Math.hypot(px - core.x, py - core.y) <= core.shape.r) return core;
    return null;
  }

  function syncPartStates() {
    const aligned = isMirrorAligned();
    const focused = Math.abs(state.irisRadius - state.targetRadius) <= 10;
    for (const part of interactiveParts) {
      if (part.id === 'leftMirror' || part.id === 'rightMirror') {
        part.value = state.mirrorAngle;
        part.state = aligned
          ? 'completed'
          : state.selectedPartId === part.id
            ? 'selected'
            : 'idle';
      } else if (part.id === 'leftNode' || part.id === 'rightNode' || part.id === 'apertureCore') {
        part.value = Math.round(state.irisRadius);
        part.state = focused
          ? 'completed'
          : state.selectedPartId === part.id
            ? 'selected'
            : 'idle';
      }
    }
  }

  function pickNextTarget() {
    const idx = Math.floor(Math.random() * SILHOUETTES.length);
    state.currentSilhouette = SILHOUETTES[idx];
    state.targetRadius = Math.round(42 + Math.random() * 68);
    const angleStep = Math.floor(Math.random() * 8) * 45;
    state.requiredAngle = angleStep === state.mirrorAngle ? (angleStep + 90) % 360 : angleStep;
    state.captureProgress = 0;
    state.captureLocked = false;
    state.resultShown = false;
  }

  function getLevelConfig() {
    return LEVELS[state.level] || LEVELS[1];
  }

  function startLevel(levelNum) {
    unlockAudio();
    const cfg = LEVELS[levelNum] || LEVELS[1];
    state.level = cfg.id;
    state.hazardsEnabled = cfg.hazardsEnabled;
    state.mode = 'playing';
    state.elapsedTime = 0;
    state.score = 0;
    state.light = 100;
    state.integrity = 3;
    state.jamTimer = 0;
    state.hazardPhase = 'recovery';
    state.hazardTimer = 1.2;
    state.irisRadius = 72;
    state.displayIrisRadius = 72;
    state.irisVelocity = 0;
    state.invalidCueTimer = 0;
    state.mirrorAngle = 0;
    state.mirrorDisplayAngle = 0;
    state.captureProgress = 0;
    state.captureLocked = false;
    state.resultShown = false;
    state.firstSuccessDone = false;
    state.drips = [];
    state.dripTimer = cfg.dripInterval;
    state.particles = [];
    state.keys.up = false;
    state.keys.down = false;
    state.switchFlash = 0;
    state.captureFlash = 0;
    state.hitFlash = 0;
    state.exposure = 50;
    state.edgeClarity = 50;
    state.outlineMatch = 0;
    state.lastResultText = '';
    state.lastResultTimer = 0;
    resetInteractiveParts();
    pickNextTarget();
    startOverlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
    if (nextLevelBtn) nextLevelBtn.classList.add('hidden');
    if (playAgainBtn) playAgainBtn.classList.add('hidden');
    switchBtn.disabled = false;
    syncHud();
    console.info(`[G1567 Amber Aperture] Started ${cfg.name} (goal: ${cfg.goal}, drips: ${cfg.hazardsEnabled}).`);
  }

  function resetGame() {
    startLevel(state.level);
  }

  function adjustIris(delta) {
    if (state.mode !== 'playing') return;

    state.elapsedTime += dt;
    state.irisRadius = Math.max(
      APERTURE_MIN,
      Math.min(APERTURE_MAX, state.irisRadius + delta)
    );
    syncPartStates();
    syncHud();
  }

  function actionIrisOpen() {
    adjustIris(IRIS_STEP);
  }

  function actionIrisClose() {
    adjustIris(-IRIS_STEP);
  }

  function clearHeldInput() {
    state.keys.up = false;
    state.keys.down = false;
  }

  function toggleMirrors() {
    if (state.mode !== 'playing') return;

    state.elapsedTime += dt;
    state.mirrorAngle = (state.mirrorAngle + 45) % 360;
    state.switchFlash = 1;
    spawnBurst(CX - 255, CY - 115, '#ffd37a', 8);
    spawnBurst(CX + 255, CY - 115, '#ffd37a', 8);
    syncHud();
  }

  function spawnDrip() {
    const spread = 128;
    const x = CX + (Math.random() * 2 - 1) * spread;
    state.drips.push({
      x,
      y: 34,
      r: 9 + Math.random() * 5,
      vy: 42 + Math.random() * 26 + state.score * 4,
      swell: 0,
      hardened: false,
      hardenTimer: 0,
    });
  }

  function spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 110;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        r: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function endGame(reason, detail) {
    if (state.resultShown) return;
    state.resultShown = true;
    state.mode = 'gameover';
    switchBtn.disabled = true;
    if (endEyebrow) endEyebrow.textContent = 'Run Ended';
    endTitle.textContent = reason;
    if (endReason) {
      endReason.textContent = detail || 'Cavern light faded before all silhouettes were captured.';
    }
    finalScore.textContent = `${state.score}/${LEVEL_1_GOAL} in ${formatElapsed(state.elapsedTime)}`;
    gameOverOverlay.classList.remove('hidden');
    syncHud();
  }

  function isMirrorAligned() {
    return state.mirrorAngle === state.requiredAngle;
  }

  function formatElapsed(sec) {
    const total = Math.floor(sec);
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function syncHud() {
    const cfg = getLevelConfig();
    if (goalValue) goalValue.textContent = `${Math.min(state.score, cfg.goal)}/${cfg.goal}`;
    scoreValue.textContent = String(state.score);
    if (timeValue) timeValue.textContent = formatElapsed(state.elapsedTime);
    lightValue.textContent = `${Math.max(0, Math.round(state.light))}%`;
    mirrorValue.textContent = `${state.mirrorAngle}°`;
    if (integrityValue) integrityValue.textContent = `${state.integrity}/3`;

    const irisPct = Math.round(
      ((state.irisRadius - APERTURE_MIN) / (APERTURE_MAX - APERTURE_MIN)) * 100
    );
    const targetPct = Math.round(
      ((state.targetRadius - APERTURE_MIN) / (APERTURE_MAX - APERTURE_MIN)) * 100
    );
    irisReadout.textContent = `${irisPct}%`;
    targetReadout.textContent = state.mode === 'playing' ? `${targetPct}%` : '--';
    alignReadout.textContent =
      state.mode === 'playing'
        ? isMirrorAligned()
          ? 'Aligned'
          : `Need ${state.requiredAngle}°`
        : '--';
  }

  function update(dt) {
    state.time += dt;

    // Smoothly rotate mirror visual angle toward target discrete 45° angle
    if (prefersReducedMotion) {
      state.mirrorDisplayAngle = state.mirrorAngle;
      state.displayIrisRadius = state.irisRadius;
    } else {
      let diff = state.mirrorAngle - state.mirrorDisplayAngle;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      state.mirrorDisplayAngle += diff * Math.min(1, dt * 12);
      state.displayIrisRadius += (state.irisRadius - state.displayIrisRadius) * Math.min(1, dt * 14);
    }
    state.invalidCueTimer = Math.max(0, state.invalidCueTimer - dt);

    state.switchFlash = Math.max(0, state.switchFlash - dt * 2.5);
    state.captureFlash = Math.max(0, state.captureFlash - dt * 1.8);
    state.hitFlash = Math.max(0, state.hitFlash - dt * 2.2);
    state.lastResultTimer = Math.max(0, state.lastResultTimer - dt);

    // Update particles even outside active play for smooth transitions
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 45 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    if (state.mode !== 'playing') return;

    state.elapsedTime += dt;

    // Iris blade focusing controls (slowed temporarily when jammed by Level 2 resin drip)
    const jamFactor = state.level === 2 && state.jamTimer > 0 ? level2Constraints.dripJamSpeedFactor : 1;
    const focusSpeed = 120 * jamFactor;
    if (state.keys.up) state.irisRadius += focusSpeed * dt;
    if (state.keys.down) state.irisRadius -= focusSpeed * dt;
    state.irisRadius = Math.max(APERTURE_MIN, Math.min(APERTURE_MAX, state.irisRadius));
    if (state.jamTimer > 0) state.jamTimer = Math.max(0, state.jamTimer - dt);

    // Light fades over time, using per-level fadeBase
    const cfg = getLevelConfig();
    const fadeRate = cfg.fadeBase + Math.min(3.4, state.score * 0.25);
    state.light -= fadeRate * dt;
    if (state.light <= 0) {
      state.light = 0;
      endGame('Light Faded');
      return;
    }

    // Level 1 core rule: trade iris exposure for edge clarity, score outline vs guide while light remains
    const normalizedIris = (state.irisRadius - APERTURE_MIN) / (APERTURE_MAX - APERTURE_MIN);
    state.exposure = Math.round(normalizedIris * 100);
    const focusError = Math.abs(state.irisRadius - state.targetRadius);
    const aligned = isMirrorAligned();
    const sharpness = aligned ? Math.max(0, 1 - focusError / 22) : 0;
    state.edgeClarity = Math.round(Math.max(0, 1 - focusError / (APERTURE_MAX - APERTURE_MIN)) * 100);
    state.outlineMatch = Math.round(sharpness * 100);

    if (sharpness > 0.62 && !state.captureLocked) {
      state.captureProgress += (0.55 + sharpness * 0.6) * dt;
      if (state.captureProgress >= 1) {
        state.captureLocked = true; // Guard against double credit
        const matchPct = Math.round(sharpness * 100);
        state.score += 1;
        state.firstSuccessDone = true;
        state.light = Math.min(100, state.light + 24);
        state.captureFlash = 1;
        state.lastResultText = `Captured ${state.currentSilhouette.name} (${matchPct}% match)`;
        state.lastResultTimer = 2.0;
        spawnBurst(CX, CY, '#ffe29c', 22);
        console.info(`[G1567] Captured ${state.currentSilhouette.name} (${matchPct}% match)! Score: ${state.score}`);
        const cfg = getLevelConfig();
        const mandatoryMet =
          state.score >= cfg.goal &&
          state.light > 0 &&
          (!cfg.hazardsEnabled || state.integrity > 0);
        if (mandatoryMet && !state.resultShown) {
          state.resultShown = true;
          state.mode = 'victory';
          playSound('complete');
          switchBtn.disabled = true;
          if (endEyebrow) endEyebrow.textContent = 'Objective Complete';
          endTitle.textContent = `${cfg.name} Complete`;
          if (endReason) {
            endReason.textContent = `Captured all ${cfg.goal} sharp silhouettes before the light faded.`;
          }
          finalScore.textContent = `${state.score}/${cfg.goal} in ${formatElapsed(state.elapsedTime)}`;
          if (nextLevelBtn) {
            nextLevelBtn.classList.toggle('hidden', state.level !== 1);
          }
          if (playAgainBtn) {
            playAgainBtn.classList.toggle('hidden', state.level !== 2);
          }
          gameOverOverlay.classList.remove('hidden');
          syncHud(); // Freeze final readout
          return;
        }
        pickNextTarget();
      }
    } else if (sharpness <= 0.62) {
      state.captureProgress = Math.max(0, state.captureProgress - dt * 0.35);
    }

    // Step 13: Level 2 3-phase hazard cycle (warning -> active -> recovery)
    if (state.hazardsEnabled) {
      state.hazardTimer -= dt;
      if (state.hazardTimer <= 0) {
        if (state.hazardPhase === 'recovery') {
          state.hazardPhase = 'warning';
          state.hazardTimer = level2Constraints.warningDuration;
          playSound('warning');
        } else if (state.hazardPhase === 'warning') {
          state.hazardPhase = 'active';
          state.hazardTimer = level2Constraints.activeDuration;
          state.dripTimer = 0.1;
        } else {
          state.hazardPhase = 'recovery';
          state.hazardTimer = level2Constraints.recoveryDuration;
        }
      }

      if (state.hazardPhase === 'active') {
        state.dripTimer -= dt;
        if (state.dripTimer <= 0 && state.drips.length < level2Constraints.maxActiveDrips) {
          spawnDrip();
          state.dripTimer = Math.max(0.85, cfg.dripInterval * 0.65 - state.score * 0.1);
        }
      }

      for (let i = state.drips.length - 1; i >= 0; i--) {
        const d = state.drips[i];
        if (!d.hardened) {
          d.y += d.vy * dt;
          const distToAperture = Math.hypot(d.x - CX, d.y - CY);
          if (distToAperture < APERTURE_OUTER - 8 && d.y >= CY - APERTURE_OUTER * 0.55) {
            d.hardened = true;
            d.hardenTimer = 0;
            state.integrity -= 1;
            state.jamTimer = level2Constraints.dripJamDuration;
            state.hitFlash = 1;
            spawnBurst(d.x, d.y, '#e87a24', 12);
            if (state.integrity <= 0) {
              state.drips.splice(i, 1);
              endGame('Aperture Jammed', 'Hardening resin drips jammed all 3 aperture seals.');
              return;
            }
          } else if (d.y > H + 30) {
            state.drips.splice(i, 1);
          }
        } else {
          d.hardenTimer += dt;
          if (d.hardenTimer > 2.6) {
            state.drips.splice(i, 1);
          }
        }
      }
    }

    syncPartStates();
    syncHud();
  }

  function drawBackground() {
    const lightRatio = Math.max(0.18, state.light / 100);
    const cfg = getLevelConfig();
    const bgGrad = ctx.createRadialGradient(CX, CY - 40, 30, CX, CY, W * 0.68);
    bgGrad.addColorStop(0, `${cfg.bgCoreColor}${0.42 * lightRatio})`);
    bgGrad.addColorStop(0.55, state.level === 2 ? '#231008' : '#1b1008');
    bgGrad.addColorStop(1, '#0b0604');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Draw Level 2 ceiling resin drip spouts with warning glow
    if (state.level === 2) {
      const warning = state.hazardPhase === 'warning';
      const active = state.hazardPhase === 'active';
      for (const sx of [CX - 90, CX, CX + 90]) {
        ctx.fillStyle = warning ? '#c45814' : active ? '#8c3b10' : '#4a210a';
        ctx.beginPath();
        ctx.moveTo(sx - 12, 0);
        ctx.lineTo(sx + 12, 0);
        ctx.lineTo(sx + 4, 34);
        ctx.lineTo(sx - 4, 34);
        ctx.closePath();
        ctx.fill();
        if (warning) {
          const pulse = 5 + Math.sin(state.time * 14) * 2.5;
          ctx.fillStyle = '#ffd36e';
          ctx.beginPath();
          ctx.arc(sx, 36, pulse, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (warning) {
        ctx.save();
        ctx.font = '700 12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd36e';
        ctx.fillText('Resin Drip Warning!', CX, 56);
        ctx.restore();
      }
    }

    // Fossilized cavern rock silhouettes (ceiling & sides)
    ctx.fillStyle = '#0d0704';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 62);
    ctx.quadraticCurveTo(W * 0.82, 30, W * 0.68, 52);
    ctx.quadraticCurveTo(W * 0.5, 22, W * 0.32, 50);
    ctx.quadraticCurveTo(W * 0.16, 28, 0, 68);
    ctx.closePath();
    ctx.fill();

    // Subtle amber veins
    ctx.strokeStyle = `rgba(245, 166, 35, ${0.14 * lightRatio})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      const sy = 120 + i * 110;
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(180, sy - 30, 260, sy + 40, 390, sy - 10);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(W, sy + 20);
      ctx.bezierCurveTo(W - 180, sy - 20, W - 260, sy + 30, W - 390, sy - 12);
      ctx.stroke();
    }
  }

  function drawLightBeams() {
    const aligned = isMirrorAligned();
    const lightRatio = Math.max(0.15, state.light / 100);
    const leftMirrorX = CX - 255;
    const rightMirrorX = CX + 255;
    const mirrorY = CY - 115;

    ctx.save();
    // Incoming shaft from upper cavern
    const beamGrad = ctx.createLinearGradient(80, 0, leftMirrorX, mirrorY);
    beamGrad.addColorStop(0, `rgba(255, 224, 138, ${0.32 * lightRatio})`);
    beamGrad.addColorStop(1, `rgba(245, 166, 35, ${0.18 * lightRatio})`);
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(130, 0);
    ctx.lineTo(leftMirrorX + 18, mirrorY);
    ctx.lineTo(leftMirrorX - 18, mirrorY);
    ctx.closePath();
    ctx.fill();

    // Reflected beam toward aperture (sharp & golden when aligned)
    const dir = (state.mirrorDisplayAngle * Math.PI) / 180;
    const aimOffset = aligned ? 0 : Math.sin(dir) * 85;
    ctx.strokeStyle = aligned
      ? `rgba(255, 218, 128, ${0.42 * lightRatio})`
      : `rgba(218, 126, 42, ${0.18 * lightRatio})`;
    ctx.lineWidth = aligned ? 26 : 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftMirrorX, mirrorY);
    ctx.lineTo(CX, CY + aimOffset);
    ctx.stroke();

    ctx.strokeStyle = aligned
      ? `rgba(255, 218, 128, ${0.28 * lightRatio})`
      : `rgba(218, 126, 42, ${0.12 * lightRatio})`;
    ctx.lineWidth = aligned ? 18 : 10;
    ctx.beginPath();
    ctx.moveTo(rightMirrorX, mirrorY);
    ctx.lineTo(CX, CY - aimOffset);
    ctx.stroke();
    ctx.restore();
  }

  function drawMirrorPanel(x, y, angleDeg) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angleDeg * Math.PI) / 180);

    // Brass mount ring
    ctx.strokeStyle = state.switchFlash > 0 ? '#ffe6a3' : '#a86b24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();

    // Mirror slab
    const slabGrad = ctx.createLinearGradient(-32, -8, 32, 8);
    slabGrad.addColorStop(0, '#5a3310');
    slabGrad.addColorStop(0.5, '#ffd88a');
    slabGrad.addColorStop(1, '#5a3310');
    ctx.fillStyle = slabGrad;
    ctx.fillRect(-34, -7, 68, 14);

    // Direction notch
    ctx.fillStyle = '#fff0c4';
    ctx.beginPath();
    ctx.arc(0, -14, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Angle label below mirror
    ctx.fillStyle = isMirrorAligned() ? '#b9f07f' : '#c9a06c';
    ctx.font = '600 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${state.mirrorAngle}°`, x, y + 54);
  }

  function drawSilhouette(kind, radius, blurAlpha) {
    ctx.save();
    ctx.translate(CX, CY);
    const scale = Math.max(0.5, radius / 68);
    ctx.scale(scale, scale);
    ctx.fillStyle = `rgba(18, 8, 3, ${blurAlpha})`;
    ctx.strokeStyle = `rgba(255, 206, 112, ${blurAlpha * 0.45})`;
    ctx.lineWidth = 2;

    if (kind === 'trilobite') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-24, i * 11);
        ctx.lineTo(24, i * 11);
        ctx.stroke();
      }
    } else if (kind === 'fern') {
      ctx.beginPath();
      ctx.moveTo(0, 44);
      ctx.quadraticCurveTo(6, 0, 0, -44);
      ctx.stroke();
      for (let i = -3; i <= 2; i++) {
        const y = i * 12;
        ctx.beginPath();
        ctx.ellipse(-15, y, 16, 5, -0.35, 0, Math.PI * 2);
        ctx.ellipse(15, y, 16, 5, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'moth') {
      ctx.beginPath();
      ctx.ellipse(-22, -6, 22, 16, -0.3, 0, Math.PI * 2);
      ctx.ellipse(22, -6, 22, 16, 0.3, 0, Math.PI * 2);
      ctx.ellipse(-14, 18, 14, 11, -0.5, 0, Math.PI * 2);
      ctx.ellipse(14, 18, 14, 11, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 4, 6, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      for (let t = 0; t < Math.PI * 4.5; t += 0.15) {
        const r = 4 + t * 2.5;
        const x = Math.cos(t) * r;
        const y = Math.sin(t) * r;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 8;
      ctx.strokeStyle = `rgba(18, 8, 3, ${blurAlpha})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAperture() {
    const lightRatio = Math.max(0.18, state.light / 100);
    const aligned = isMirrorAligned();
    const focusError = Math.abs(state.irisRadius - state.targetRadius);
    const sharpness = aligned ? Math.max(0, 1 - focusError / 22) : 0.15;

    // Outer amber resin housing
    ctx.save();
    const outerGrad = ctx.createRadialGradient(CX, CY, APERTURE_OUTER - 30, CX, CY, APERTURE_OUTER + 28);
    outerGrad.addColorStop(0, '#c86f18');
    outerGrad.addColorStop(0.65, '#59290a');
    outerGrad.addColorStop(1, '#220e04');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(CX, CY, APERTURE_OUTER + 22, 0, Math.PI * 2);
    ctx.fill();

    // Glowing inner chamber
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, APERTURE_OUTER, 0, Math.PI * 2);
    ctx.clip();

    const chamberGrad = ctx.createRadialGradient(CX, CY, 10, CX, CY, APERTURE_OUTER);
    chamberGrad.addColorStop(0, `rgba(255, 226, 148, ${0.9 * lightRatio})`);
    chamberGrad.addColorStop(0.65, `rgba(232, 134, 24, ${0.72 * lightRatio})`);
    chamberGrad.addColorStop(1, `rgba(92, 34, 6, ${0.92})`);
    ctx.fillStyle = chamberGrad;
    ctx.fillRect(CX - APERTURE_OUTER, CY - APERTURE_OUTER, APERTURE_OUTER * 2, APERTURE_OUTER * 2);

    // Fossil silhouette inside chamber
    drawSilhouette(state.currentSilhouette.kind, state.targetRadius, 0.35 + sharpness * 0.58);

    // Target focus ring guide
    ctx.strokeStyle =
      sharpness > 0.62 ? 'rgba(182, 247, 114, 0.85)' : 'rgba(255, 232, 178, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(CX, CY, state.targetRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 8 Iris shutter blades closing down to state.irisRadius
    const bladeCount = 8;
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * Math.PI * 2 + (state.irisRadius - APERTURE_MIN) * 0.004;
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? '#2b1408' : '#3a1b0b';
      ctx.strokeStyle = 'rgba(245, 178, 72, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(state.irisRadius, -95);
      ctx.lineTo(APERTURE_OUTER + 40, -140);
      ctx.lineTo(APERTURE_OUTER + 40, 140);
      ctx.lineTo(state.irisRadius, 95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Capture progress arc
    if (state.captureProgress > 0.01) {
      ctx.strokeStyle = '#c8ff82';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        CX,
        CY,
        APERTURE_OUTER + 10,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * state.captureProgress
      );
      ctx.stroke();
    }

    // Flashes
    if (state.captureFlash > 0) {
      ctx.strokeStyle = `rgba(255, 240, 180, ${state.captureFlash})`;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(CX, CY, APERTURE_OUTER + 28 * (1 - state.captureFlash), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (state.hitFlash > 0) {
      ctx.strokeStyle = `rgba(232, 90, 52, ${state.hitFlash})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(CX, CY, APERTURE_OUTER + 16, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (state.invalidCueTimer > 0) {
      ctx.strokeStyle = `rgba(255, 112, 72, ${Math.min(1, state.invalidCueTimer * 2.5)})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(CX, CY, state.displayIrisRadius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Caption under aperture
    ctx.fillStyle = '#e7c9a0';
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.currentSilhouette.name, CX, CY + APERTURE_OUTER + 46);
    ctx.restore();
  }

  function drawDrips() {
    for (const d of state.drips) {
      ctx.save();
      const grad = ctx.createRadialGradient(d.x - 3, d.y - 3, 2, d.x, d.y, d.r * 1.3);
      if (d.hardened) {
        grad.addColorStop(0, '#a84414');
        grad.addColorStop(1, '#3d1605');
      } else {
        grad.addColorStop(0, '#ffe49e');
        grad.addColorStop(0.55, '#f09018');
        grad.addColorStop(1, '#7a3308');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - d.r * 1.7);
      ctx.quadraticCurveTo(d.x + d.r, d.y - d.r * 0.2, d.x, d.y + d.r);
      ctx.quadraticCurveTo(d.x - d.r, d.y - d.r * 0.2, d.x, d.y - d.r * 1.7);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCornerGuides() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 211, 122, 0.4)';
    ctx.lineWidth = 2;
    const len = 18;
    const pad = 8;
    const corners = [
      [pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [pad, H - pad, 1, -1],
      [W - pad, H - pad, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTwoNodeHousing() {
    const leftNodeX = CX - APERTURE_OUTER - 38;
    const rightNodeX = CX + APERTURE_OUTER + 38;
    const nodeY = CY;

    ctx.save();
    // Brass connecting yoke
    ctx.strokeStyle = '#9a6220';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(leftNodeX, nodeY);
    ctx.lineTo(rightNodeX, nodeY);
    ctx.stroke();

    ctx.strokeStyle = '#ffd88a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftNodeX, nodeY - 4);
    ctx.lineTo(rightNodeX, nodeY - 4);
    ctx.stroke();

    // Two aperture control nodes
    for (const nx of [leftNodeX, rightNodeX]) {
      const grad = ctx.createRadialGradient(nx - 4, nodeY - 4, 2, nx, nodeY, 20);
      grad.addColorStop(0, '#ffe6a6');
      grad.addColorStop(0.55, '#d47c18');
      grad.addColorStop(1, '#4a2108');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(nx, nodeY, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 226, 156, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFirstInteractionHint() {
    if (state.mode !== 'playing' || state.firstSuccessDone) return;
    const msg = isMirrorAligned()
      ? 'Focus iris (W/S or Scroll) to match dashed ring'
      : 'Press Space to align mirrors, then focus iris';
    ctx.save();
    ctx.font = '600 13px "Segoe UI", sans-serif';
    const textW = ctx.measureText(msg).width;
    const boxW = textW + 26;
    const boxH = 30;
    const x = CX - boxW / 2;
    const y = 26;
    ctx.fillStyle = 'rgba(20, 12, 8, 0.88)';
    ctx.strokeStyle = 'rgba(255, 211, 122, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe5a8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, CX, y + boxH / 2 + 1);
    ctx.restore();
  }

  function drawPartStateRing(part) {
    ctx.save();
    if (part.state === 'selected') {
      ctx.strokeStyle = '#7ce8ff';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.shape.r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (part.state === 'completed') {
      ctx.strokeStyle = '#9ef068';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.shape.r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawLightBeams();
    drawMirrorPanel(CX - 255, CY - 115, state.mirrorDisplayAngle);
    drawMirrorPanel(CX + 255, CY - 115, -state.mirrorDisplayAngle);
    drawTwoNodeHousing();
    drawAperture();
    for (const part of interactiveParts) {
      drawPartStateRing(part);
    }
    if (state.hazardsEnabled) drawDrips();
    drawParticles();
    drawCornerGuides();
    drawFirstInteractionHint();
    if (state.lastResultTimer > 0 && state.lastResultText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.lastResultTimer);
      ctx.font = '700 15px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#c8ff82';
      ctx.fillText(state.lastResultText, CX, CY - APERTURE_OUTER - 32);
      ctx.restore();
    }
  }

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // Input listeners
  startBtn.addEventListener('click', () => startLevel(1));
  restartBtn.addEventListener('click', resetGame);
  if (nextLevelBtn) nextLevelBtn.addEventListener('click', () => startLevel(2));
  if (playAgainBtn) playAgainBtn.addEventListener('click', () => startLevel(1));
  if (retryBtn) retryBtn.addEventListener('click', resetGame);
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      state.muted = !state.muted;
      muteBtn.textContent = state.muted ? 'Muted' : 'Sound: On';
      muteBtn.setAttribute('aria-pressed', String(state.muted));
    });
  }
  switchBtn.addEventListener('click', toggleMirrors);
  window.addEventListener('resize', updateCanvasReadout);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (!e.repeat && state.mode === 'playing') actionIrisOpen();
      state.keys.up = true;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      if (!e.repeat && state.mode === 'playing') actionIrisClose();
      state.keys.down = true;
    } else if (e.code === 'Space' && state.mode === 'playing') {
      e.preventDefault();
      if (!e.repeat) toggleMirrors();
    } else if (e.code === 'KeyR' && !e.repeat && state.mode !== 'title') {
      resetGame();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      state.keys.up = false;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      state.keys.down = false;
    }
  });

  window.addEventListener('blur', clearHeldInput);

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (state.mode !== 'playing') return;

    state.elapsedTime += dt;
      e.preventDefault();
      if (e.deltaY < 0) actionIrisOpen();
      else if (e.deltaY > 0) actionIrisClose();
    },
    { passive: false }
  );

  canvas.addEventListener('pointermove', (e) => {
    const pt = mapPointerToLogical(e.clientX, e.clientY);
    if (pointerReadout) {
      pointerReadout.textContent = `${Math.round(pt.x)}, ${Math.round(pt.y)}`;
    }
    const hit = hitTestPart(pt.x, pt.y);
    state.selectedPartId = hit ? hit.id : null;
    syncPartStates();
  });

  canvas.addEventListener('pointerdown', (e) => {
    const pt = mapPointerToLogical(e.clientX, e.clientY);
    const px = pt.x;
    const py = pt.y;
    if (pointerReadout) {
      pointerReadout.textContent = `${Math.round(px)}, ${Math.round(py)}`;
    }
    if (state.mode !== 'playing') return;

    state.elapsedTime += dt;

    // Click falling drips to clear them
    for (let i = state.drips.length - 1; i >= 0; i--) {
      const d = state.drips[i];
      if (!d.hardened && Math.hypot(px - d.x, py - d.y) <= d.r + 18) {
        spawnBurst(d.x, d.y, '#ffbe5c', 10);
        state.drips.splice(i, 1);
        return;
      }
    }

    // Clicking left/right aperture nodes steps iris close/open by the exact same IRIS_STEP
    const leftNode = interactiveParts.find((p) => p.id === 'leftNode');
    const rightNode = interactiveParts.find((p) => p.id === 'rightNode');
    if (leftNode && Math.hypot(px - leftNode.x, py - leftNode.y) <= leftNode.shape.r + 8) {
      actionIrisClose();
      return;
    }
    if (rightNode && Math.hypot(px - rightNode.x, py - rightNode.y) <= rightNode.shape.r + 8) {
      actionIrisOpen();
      return;
    }

    // Clicking inside the mirror panels also toggles the switch
    if (
      Math.hypot(px - (CX - 255), py - (CY - 115)) <= 40 ||
      Math.hypot(px - (CX + 255), py - (CY - 115)) <= 40
    ) {
      toggleMirrors();
    }
  });

  // Expose lightweight interaction self-test helper for DevTools verification
  window.__G1567_runInteractionTests = function runInteractionTests() {
    const saved = {
      mode: state.mode,
      score: state.score,
      light: state.light,
      irisRadius: state.irisRadius,
      targetRadius: state.targetRadius,
      mirrorAngle: state.mirrorAngle,
      requiredAngle: state.requiredAngle,
      captureProgress: state.captureProgress,
      captureLocked: state.captureLocked,
    };

    const results = {};
    state.mode = 'playing';
    state.score = 0;
    state.light = 100;
    state.targetRadius = 70;
    state.requiredAngle = 90;

    // 1. Valid action: exact mirror angle + centered iris
    state.mirrorAngle = 90;
    state.irisRadius = 70;
    state.captureProgress = 0.99;
    state.captureLocked = false;
    update(0.05);
    results.validAction = state.score === 1;

    // 2. Near miss: mirror off by 45° must not score
    state.mirrorAngle = 45;
    state.irisRadius = state.targetRadius;
    state.captureProgress = 0.99;
    state.captureLocked = false;
    update(0.05);
    results.nearMissNoScore = state.score === 1;

    // 3. Held / duplicate credit guard: captureLocked prevents extra credit
    state.mirrorAngle = state.requiredAngle;
    state.irisRadius = state.targetRadius;
    state.captureProgress = 1;
    state.captureLocked = true;
    update(0.05);
    results.doubleCreditPrevented = state.score === 1;

    Object.assign(state, saved);
    syncHud();
    console.info('[G1567 Interaction Tests]', results);
    return results;
  };

  syncHud();
  updateCanvasReadout();
  console.info('[G1567 Amber Aperture] Ready (960x540 logical canvas). Click Start to begin.');
  requestAnimationFrame(frame);
})();
