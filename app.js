(function () {
  'use strict';

  const Logic = window.SnowCatchLogic;
  const Sound = window.SnowCatchAudio;

  const STORAGE_KEYS = {
    best: 'snowcatch_best_score',
    muted: 'snowcatch_muted',
    installDismissed: 'snowcatch_install_dismissed'
  };

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // HUD elements
  const scoreEl = document.getElementById('score-value');
  const bestEl = document.getElementById('best-value');
  const comboEl = document.getElementById('combo-badge');
  const livesEl = document.getElementById('lives-display');
  const muteBtn = document.getElementById('mute-btn');
  const muteIcon = document.getElementById('mute-icon');
  const pauseBtn = document.getElementById('pause-btn');

  // Overlays & buttons
  const startScreen = document.getElementById('start-screen');
  const pauseScreen = document.getElementById('pause-screen');
  const gameoverScreen = document.getElementById('gameover-screen');
  const startBtn = document.getElementById('start-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const restartPauseBtn = document.getElementById('restart-from-pause-btn');
  const playAgainBtn = document.getElementById('play-again-btn');
  const finalScoreEl = document.getElementById('final-score');
  const finalCaughtEl = document.getElementById('final-caught');
  const finalBestEl = document.getElementById('final-best');
  const newBestBadge = document.getElementById('new-best-badge');
  const iosInstallBanner = document.getElementById('ios-install-banner');
  const dismissInstallBtn = document.getElementById('dismiss-install-btn');

  let viewWidth = window.innerWidth;
  let viewHeight = window.innerHeight;
  let bottomSafeInset = 0;

  let mode = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
  let bestScore = loadNumber(STORAGE_KEYS.best, 0);
  let muted = loadBoolean(STORAGE_KEYS.muted, false);
  let state = Logic.createInitialState(viewWidth, viewHeight, bestScore);

  let ambientStars = [];
  let ambientFlakes = [];
  let lastFrameTime = performance.now();
  let activePointerId = null;
  const keysHeld = { left: false, right: false };

  function loadNumber(key, fallback) {
    try {
      const val = Number(localStorage.getItem(key));
      return Number.isFinite(val) && val >= 0 ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function loadBoolean(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw === 'true';
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function readBottomSafeInset() {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;bottom:0;left:0;height:env(safe-area-inset-bottom,0px);width:0;pointer-events:none;';
    document.body.appendChild(probe);
    const height = probe.getBoundingClientRect().height || 0;
    probe.remove();
    return Math.min(48, Math.max(0, height));
  }

  function initAmbientBackdrop() {
    ambientStars = [];
    for (let i = 0; i < 42; i++) {
      ambientStars.push({
        x: Math.random() * viewWidth,
        y: Math.random() * viewHeight * 0.72,
        r: 0.8 + Math.random() * 1.6,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 2.2
      });
    }

    ambientFlakes = [];
    for (let i = 0; i < 34; i++) {
      ambientFlakes.push({
        x: Math.random() * viewWidth,
        y: Math.random() * viewHeight,
        r: 1.2 + Math.random() * 2.4,
        speed: 18 + Math.random() * 34,
        sway: Math.random() * Math.PI * 2,
        alpha: 0.18 + Math.random() * 0.35
      });
    }
  }

  function resizeCanvas() {
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
    bottomSafeInset = readBottomSafeInset();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.floor(viewWidth * dpr);
    canvas.height = Math.floor(viewHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    state.catcher.width = Logic.computeCatcherWidth(viewWidth);
    Logic.setCatcherTarget(state, state.catcher.targetX, viewWidth);
    initAmbientBackdrop();
  }

  function updateMuteUI() {
    Sound.setMuted(muted);
    muteIcon.textContent = muted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  function renderLives() {
    livesEl.innerHTML = '';
    for (let i = 0; i < Logic.GAME_CONFIG.maxLives; i++) {
      const span = document.createElement('span');
      span.className = i < state.lives ? 'heart' : 'heart heart--lost';
      span.textContent = '❤️';
      span.setAttribute('aria-hidden', 'true');
      livesEl.appendChild(span);
    }
    livesEl.setAttribute('aria-label', `${state.lives} of ${Logic.GAME_CONFIG.maxLives} lives remaining`);
  }

  function syncHUD() {
    scoreEl.textContent = String(state.score);
    bestEl.textContent = String(state.bestScore);

    const mult = Logic.computeComboMultiplier(state.combo);
    if (mult > 1) {
      comboEl.textContent = `x${mult}`;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }

    renderLives();
  }

  function startNewGame() {
    Sound.unlock();
    state = Logic.createInitialState(viewWidth, viewHeight, bestScore);
    mode = 'playing';
    startScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    pauseBtn.classList.remove('hidden');
    syncHUD();
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    pauseScreen.classList.remove('hidden');
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    Sound.unlock();
    mode = 'playing';
    lastFrameTime = performance.now();
    pauseScreen.classList.add('hidden');
  }

  function triggerGameOver() {
    mode = 'gameover';
    pauseBtn.classList.add('hidden');
    if (state.bestScore > bestScore) {
      bestScore = state.bestScore;
      saveStorage(STORAGE_KEYS.best, bestScore);
    }
    finalScoreEl.textContent = String(state.score);
    finalCaughtEl.textContent = String(state.caughtCount);
    finalBestEl.textContent = String(bestScore);
    if (state.isNewBest && state.score > 0) {
      newBestBadge.classList.remove('hidden');
    } else {
      newBestBadge.classList.add('hidden');
    }
    gameoverScreen.classList.remove('hidden');
  }

  // Input handlers
  function updateTargetFromClientX(clientX) {
    if (mode !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    Logic.setCatcherTarget(state, clientX - rect.left, viewWidth);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    Sound.unlock();
    activePointerId = e.pointerId;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }
    updateTargetFromClientX(e.clientX);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'playing') return;
    if (activePointerId === null || e.pointerId === activePointerId) {
      updateTargetFromClientX(e.clientX);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId === activePointerId) {
      activePointerId = null;
    }
  });

  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId === activePointerId) {
      activePointerId = null;
    }
  });

  // Prevent iOS Safari scroll/zoom gestures on the game surface
  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (mode === 'playing') {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysHeld.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysHeld.right = true;
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') resumeGame();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysHeld.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysHeld.right = false;
  });

  // UI Buttons
  startBtn.addEventListener('click', startNewGame);
  playAgainBtn.addEventListener('click', startNewGame);
  pauseBtn.addEventListener('click', () => {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
  });
  resumeBtn.addEventListener('click', resumeGame);
  restartPauseBtn.addEventListener('click', startNewGame);

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    saveStorage(STORAGE_KEYS.muted, muted);
    updateMuteUI();
    if (!muted) Sound.unlock();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'playing') {
      pauseGame();
    }
  });

  // iOS Install Banner
  function maybeShowIOSInstallBanner() {
    const ua = window.navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    const dismissed = loadBoolean(STORAGE_KEYS.installDismissed, false);
    if (isIOS && !isStandalone && !dismissed) {
      iosInstallBanner.classList.remove('hidden');
    }
  }

  dismissInstallBtn.addEventListener('click', () => {
    iosInstallBanner.classList.add('hidden');
    saveStorage(STORAGE_KEYS.installDismissed, true);
  });

  // Drawing helpers
  function drawBackground(timeSec) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewHeight);
    grad.addColorStop(0, '#08152b');
    grad.addColorStop(0.6, '#102951');
    grad.addColorStop(1, '#1a4276');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    // Subtle moon glow
    const moonX = viewWidth * 0.82;
    const moonY = Math.max(92, viewHeight * 0.14);
    const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 85);
    moonGlow.addColorStop(0, 'rgba(224, 244, 255, 0.35)');
    moonGlow.addColorStop(0.4, 'rgba(130, 200, 255, 0.12)');
    moonGlow.addColorStop(1, 'rgba(130, 200, 255, 0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 85, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars
    for (let i = 0; i < ambientStars.length; i++) {
      const s = ambientStars[i];
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase));
      ctx.fillStyle = `rgba(225, 242, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ambient distant snowfall
    for (let i = 0; i < ambientFlakes.length; i++) {
      const f = ambientFlakes[i];
      ctx.fillStyle = `rgba(235, 248, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawGround() {
    const baseY = viewHeight - Logic.GAME_CONFIG.groundHeight - bottomSafeInset;

    // Back snow hill
    ctx.fillStyle = '#c9e6ff';
    ctx.beginPath();
    ctx.moveTo(0, baseY + 12);
    ctx.quadraticCurveTo(viewWidth * 0.28, baseY - 14, viewWidth * 0.62, baseY + 6);
    ctx.quadraticCurveTo(viewWidth * 0.85, baseY + 18, viewWidth, baseY - 4);
    ctx.lineTo(viewWidth, viewHeight);
    ctx.lineTo(0, viewHeight);
    ctx.closePath();
    ctx.fill();

    // Foreground snowbank
    const snowGrad = ctx.createLinearGradient(0, baseY, 0, viewHeight);
    snowGrad.addColorStop(0, '#eef7ff');
    snowGrad.addColorStop(1, '#cde4f9');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 20);
    ctx.quadraticCurveTo(viewWidth * 0.35, baseY + 2, viewWidth * 0.72, baseY + 18);
    ctx.quadraticCurveTo(viewWidth * 0.9, baseY + 24, viewWidth, baseY + 14);
    ctx.lineTo(viewWidth, viewHeight);
    ctx.lineTo(0, viewHeight);
    ctx.closePath();
    ctx.fill();
  }

  function drawSnowflake(item, isStar) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    const r = item.radius;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.45);
    if (isStar) {
      glow.addColorStop(0, 'rgba(255, 224, 120, 0.55)');
      glow.addColorStop(1, 'rgba(255, 216, 107, 0)');
    } else {
      glow.addColorStop(0, 'rgba(170, 232, 255, 0.38)');
      glow.addColorStop(1, 'rgba(170, 232, 255, 0)');
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isStar ? '#ffe38a' : '#f4fbff';
    ctx.lineWidth = isStar ? 2.4 : 2.1;
    ctx.lineCap = 'round';

    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(-r * 0.24, -r * 0.68);
      ctx.moveTo(0, -r * 0.48);
      ctx.lineTo(r * 0.24, -r * 0.68);
      if (isStar) {
        ctx.moveTo(0, -r * 0.74);
        ctx.lineTo(-r * 0.16, -r * 0.88);
        ctx.moveTo(0, -r * 0.74);
        ctx.lineTo(r * 0.16, -r * 0.88);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = isStar ? '#fff6cf' : '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, isStar ? 3.5 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawIcicle(item) {
    ctx.save();
    ctx.translate(item.x, item.y);

    const r = item.radius;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.5);
    glow.addColorStop(0, 'rgba(255, 110, 145, 0.38)');
    glow.addColorStop(1, 'rgba(255, 110, 145, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, -r, 0, r * 1.35);
    grad.addColorStop(0, '#ffd0dc');
    grad.addColorStop(0.45, '#ff7d9b');
    grad.addColorStop(1, '#c73a62');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.58, -r * 0.9);
    ctx.lineTo(r * 0.58, -r * 0.9);
    ctx.lineTo(r * 0.22, r * 0.25);
    ctx.lineTo(0, r * 1.35);
    ctx.lineTo(-r * 0.22, r * 0.25);
    ctx.closePath();
    ctx.fill();

    // Crisp highlight facet
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.8);
    ctx.lineTo(-r * 0.05, -r * 0.8);
    ctx.lineTo(-r * 0.04, r * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawCatcher() {
    const catcher = state.catcher;
    const cy = Logic.getCatcherY(viewHeight, bottomSafeInset) + catcher.bounce * 5;
    const w = catcher.width;
    const h = catcher.height;

    ctx.save();
    ctx.translate(catcher.x, cy);
    ctx.rotate(catcher.tilt);

    // Shadow on snow
    ctx.fillStyle = 'rgba(13, 39, 76, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, h * 0.85, w * 0.42, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cozy frosted basket body
    const bodyGrad = ctx.createLinearGradient(0, -h * 0.4, 0, h * 0.65);
    bodyGrad.addColorStop(0, '#ff8e72');
    bodyGrad.addColorStop(1, '#d94d4d');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, -h * 0.25);
    ctx.lineTo(w * 0.48, -h * 0.25);
    ctx.quadraticCurveTo(w * 0.42, h * 0.68, w * 0.26, h * 0.68);
    ctx.lineTo(-w * 0.26, h * 0.68);
    ctx.quadraticCurveTo(-w * 0.42, h * 0.68, -w * 0.48, -h * 0.25);
    ctx.closePath();
    ctx.fill();

    // Fluffy white snow/fur rim
    ctx.fillStyle = '#f5fbff';
    const rx = -w * 0.52;
    const ry = -h * 0.48;
    const rw = w * 1.04;
    const rh = h * 0.42;
    const rr = Math.min(10, rw / 2, rh / 2);
    ctx.beginPath();
    ctx.moveTo(rx + rr, ry);
    ctx.lineTo(rx + rw - rr, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rr);
    ctx.lineTo(rx + rw, ry + rh - rr);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rr, ry + rh);
    ctx.lineTo(rx + rr, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rr);
    ctx.lineTo(rx, ry + rr);
    ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
    ctx.closePath();
    ctx.fill();

    // Subtle rim shine
    ctx.strokeStyle = 'rgba(140, 210, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  function drawParticlesAndPopups() {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 15px -apple-system, BlinkMacSystemFont, sans-serif';
    for (let i = 0; i < state.popups.length; i++) {
      const pop = state.popups[i];
      const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(6, 16, 36, 0.55)';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;
  }

  function updateAmbient(dt) {
    for (let i = 0; i < ambientFlakes.length; i++) {
      const f = ambientFlakes[i];
      f.y += f.speed * dt;
      f.x += Math.sin(f.y * 0.02 + f.sway) * 14 * dt;
      if (f.y > viewHeight + 6) {
        f.y = -6;
        f.x = Math.random() * viewWidth;
      }
    }
  }

  function handleEvents(events) {
    if (!events.length) return;
    let hudDirty = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'catch') {
        Sound.playCatch(ev.combo);
        hudDirty = true;
      } else if (ev.type === 'catch-star') {
        Sound.playStarCatch();
        hudDirty = true;
      } else if (ev.type === 'miss') {
        Sound.playMiss();
        hudDirty = true;
      } else if (ev.type === 'hit-icicle') {
        Sound.playIcicleHit();
        if (navigator.vibrate) {
          try {
            navigator.vibrate(40);
          } catch {
            // Ignore
          }
        }
        hudDirty = true;
      }
    }
    if (hudDirty) {
      if (state.bestScore > bestScore) {
        bestScore = state.bestScore;
        saveStorage(STORAGE_KEYS.best, bestScore);
      }
      syncHUD();
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    const timeSec = now / 1000;

    updateAmbient(dt);

    if (mode === 'playing') {
      if (keysHeld.left) {
        Logic.setCatcherTarget(state, state.catcher.targetX - 460 * dt, viewWidth);
      }
      if (keysHeld.right) {
        Logic.setCatcherTarget(state, state.catcher.targetX + 460 * dt, viewWidth);
      }

      const result = Logic.stepGame(state, dt, viewWidth, viewHeight, {
        bottomInset: bottomSafeInset
      });
      handleEvents(result.events);
      if (result.gameOver) {
        triggerGameOver();
      }
    }

    // Render scene
    ctx.save();
    if (state.shakeTimer > 0 && mode === 'playing') {
      const mag = state.shakeTimer * 22;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawBackground(timeSec);
    drawGround();

    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      if (item.kind === 'icicle') drawIcicle(item);
      else drawSnowflake(item, item.kind === 'star');
    }

    drawCatcher();
    drawParticlesAndPopups();
    ctx.restore();

    requestAnimationFrame(frame);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Service worker requires HTTPS or localhost
        });
      });
    }
  }

  // Boot
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  updateMuteUI();
  syncHUD();
  maybeShowIOSInstallBanner();
  registerServiceWorker();
  requestAnimationFrame(frame);
}());
