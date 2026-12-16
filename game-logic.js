(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SnowCatchLogic = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const GAME_CONFIG = {
    maxLives: 3,
    catcherHeight: 28,
    groundHeight: 54,
    baseSpawnInterval: 0.92,
    minSpawnInterval: 0.34,
    baseFallSpeed: 150,
    maxFallSpeedBonus: 210
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function computeCatcherWidth(viewportWidth) {
    return clamp(Math.round(viewportWidth * 0.24), 80, 120);
  }

  function computeComboMultiplier(combo) {
    return 1 + Math.min(3, Math.floor(Math.max(0, combo) / 5));
  }

  function computeDifficulty(elapsed) {
    const t = Math.max(0, elapsed);
    const ramp = Math.min(1, t / 75);
    const spawnInterval =
      GAME_CONFIG.baseSpawnInterval -
      (GAME_CONFIG.baseSpawnInterval - GAME_CONFIG.minSpawnInterval) * ramp;
    const speedBonus = GAME_CONFIG.maxFallSpeedBonus * ramp;
    const icicleChance = 0.1 + 0.14 * Math.min(1, t / 50);
    return { spawnInterval, speedBonus, icicleChance };
  }

  function createInitialState(width, height, bestScore) {
    const safeWidth = Math.max(240, width || 375);
    const catcherWidth = computeCatcherWidth(safeWidth);
    return {
      score: 0,
      bestScore: Math.max(0, bestScore || 0),
      isNewBest: false,
      lives: GAME_CONFIG.maxLives,
      combo: 0,
      caughtCount: 0,
      elapsed: 0,
      spawnTimer: 0.2,
      shakeTimer: 0,
      catcher: {
        x: safeWidth / 2,
        targetX: safeWidth / 2,
        width: catcherWidth,
        height: GAME_CONFIG.catcherHeight,
        tilt: 0,
        bounce: 0
      },
      items: [],
      particles: [],
      popups: []
    };
  }

  function setCatcherTarget(state, targetX, width) {
    const half = state.catcher.width / 2;
    const margin = 8;
    state.catcher.targetX = clamp(targetX, half + margin, Math.max(half + margin, width - half - margin));
  }

  function pickItemKind(elapsed, rng) {
    const rand = (rng || Math.random)();
    const { icicleChance } = computeDifficulty(elapsed);
    if (rand < icicleChance) {
      return 'icicle';
    }
    if (rand < icicleChance + 0.11) {
      return 'star';
    }
    return 'snow';
  }

  function createItem(kind, width, elapsed, rng) {
    const rand = rng || Math.random;
    const { speedBonus } = computeDifficulty(elapsed);
    const margin = 26;
    const usableWidth = Math.max(40, width - margin * 2);
    const x = margin + rand() * usableWidth;

    if (kind === 'icicle') {
      return {
        kind: 'icicle',
        x,
        baseX: x,
        y: -28,
        radius: 15,
        speed: GAME_CONFIG.baseFallSpeed + 55 + speedBonus * 1.05 + rand() * 35,
        swayAmp: 0,
        swayFreq: 0,
        phase: 0,
        rotation: 0,
        spin: 0
      };
    }

    if (kind === 'star') {
      return {
        kind: 'star',
        x,
        baseX: x,
        y: -26,
        radius: 18,
        speed: GAME_CONFIG.baseFallSpeed + 42 + speedBonus + rand() * 35,
        swayAmp: 20 + rand() * 14,
        swayFreq: 2.4 + rand() * 1.2,
        phase: rand() * Math.PI * 2,
        rotation: rand() * Math.PI * 2,
        spin: (rand() > 0.5 ? 1 : -1) * (1.2 + rand() * 1.1)
      };
    }

    return {
      kind: 'snow',
      x,
      baseX: x,
      y: -24,
      radius: 16 + rand() * 5,
      speed: GAME_CONFIG.baseFallSpeed + speedBonus * 0.92 + rand() * 42,
      swayAmp: 14 + rand() * 16,
      swayFreq: 1.5 + rand() * 1.3,
      phase: rand() * Math.PI * 2,
      rotation: rand() * Math.PI * 2,
      spin: (rand() > 0.5 ? 1 : -1) * (0.6 + rand() * 0.9)
    };
  }

  function getCatcherY(height, bottomInset) {
    return height - GAME_CONFIG.groundHeight - 30 - (bottomInset || 0);
  }

  function itemHitsCatcher(item, catcher, catcherY) {
    const catchTop = catcherY - catcher.height * 0.45;
    const catchBottom = catcherY + catcher.height * 0.55;
    if (item.y + item.radius * 0.65 < catchTop || item.y - item.radius * 0.5 > catchBottom) {
      return false;
    }
    const halfWidth = catcher.width * 0.5 + item.radius * 0.42;
    return Math.abs(item.x - catcher.x) <= halfWidth;
  }

  function spawnBurst(state, x, y, color, count, rng) {
    const rand = rng || Math.random;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const speed = 45 + rand() * 135;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        radius: 2 + rand() * 3.2,
        life: 0.42 + rand() * 0.28,
        maxLife: 0.7,
        color
      });
    }
  }

  function addPopup(state, x, y, text, color) {
    state.popups.push({
      x,
      y,
      text,
      color,
      life: 0.75,
      maxLife: 0.75
    });
  }

  function stepGame(state, dt, width, height, options) {
    const opts = options || {};
    const rng = opts.rng || Math.random;
    const bottomInset = opts.bottomInset || 0;
    const safeDt = clamp(dt, 0, 0.05);
    const events = [];

    state.elapsed += safeDt;
    state.shakeTimer = Math.max(0, state.shakeTimer - safeDt);
    state.catcher.bounce = Math.max(0, state.catcher.bounce - safeDt * 4.5);

    // Smooth catcher tracking
    const prevX = state.catcher.x;
    const half = state.catcher.width / 2;
    const clampedTarget = clamp(state.catcher.targetX, half + 8, Math.max(half + 8, width - half - 8));
    const lerpFactor = 1 - Math.exp(-24 * safeDt);
    state.catcher.x += (clampedTarget - state.catcher.x) * lerpFactor;
    const vx = safeDt > 0 ? (state.catcher.x - prevX) / safeDt : 0;
    state.catcher.tilt = clamp(vx / 1800, -0.18, 0.18);

    // Spawning
    const { spawnInterval } = computeDifficulty(state.elapsed);
    state.spawnTimer -= safeDt;
    if (state.spawnTimer <= 0) {
      const kind = pickItemKind(state.elapsed, rng);
      state.items.push(createItem(kind, width, state.elapsed, rng));
      state.spawnTimer = spawnInterval * (0.82 + rng() * 0.36);
    }

    const catcherY = getCatcherY(height, bottomInset);
    const groundY = height - GAME_CONFIG.groundHeight - bottomInset + 6;
    const remainingItems = [];

    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      item.y += item.speed * safeDt;
      item.rotation += item.spin * safeDt;
      if (item.swayAmp > 0) {
        item.x = clamp(
          item.baseX + Math.sin(state.elapsed * item.swayFreq + item.phase) * item.swayAmp,
          item.radius + 8,
          Math.max(item.radius + 8, width - item.radius - 8)
        );
      }

      if (itemHitsCatcher(item, state.catcher, catcherY)) {
        if (item.kind === 'icicle') {
          state.lives = Math.max(0, state.lives - 1);
          state.combo = 0;
          state.shakeTimer = 0.28;
          spawnBurst(state, item.x, catcherY, '#ff7a90', 14, rng);
          addPopup(state, item.x, catcherY - 18, 'OUCH!', '#ff8fa3');
          events.push({ type: 'hit-icicle', x: item.x, y: catcherY });
        } else {
          state.combo += 1;
          state.caughtCount += 1;
          const mult = computeComboMultiplier(state.combo);
          const basePoints = item.kind === 'star' ? 5 : 1;
          const points = basePoints * mult;
          state.score += points;
          state.catcher.bounce = 1;

          if (state.score > state.bestScore) {
            state.bestScore = state.score;
            state.isNewBest = true;
          }

          const color = item.kind === 'star' ? '#ffd86b' : '#b8ecff';
          spawnBurst(state, item.x, catcherY - 4, color, item.kind === 'star' ? 16 : 9, rng);
          addPopup(
            state,
            item.x,
            catcherY - 22,
            mult > 1 ? `+${points} (x${mult})` : `+${points}`,
            item.kind === 'star' ? '#ffd86b' : '#ffffff'
          );
          events.push({
            type: item.kind === 'star' ? 'catch-star' : 'catch',
            points,
            combo: state.combo,
            multiplier: mult
          });
        }
        continue;
      }

      if (item.y - item.radius > groundY) {
        if (item.kind === 'snow') {
          state.lives = Math.max(0, state.lives - 1);
          state.combo = 0;
          spawnBurst(state, item.x, groundY - 4, '#9dd9ff', 6, rng);
          addPopup(state, item.x, groundY - 16, 'Missed', '#9ec5e8');
          events.push({ type: 'miss', x: item.x, y: groundY });
        }
        continue;
      }

      remainingItems.push(item);
    }

    state.items = remainingItems;

    // Particles
    const activeParticles = [];
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      p.life -= safeDt;
      if (p.life <= 0) continue;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vy += 190 * safeDt;
      activeParticles.push(p);
    }
    state.particles = activeParticles;

    // Popups
    const activePopups = [];
    for (let i = 0; i < state.popups.length; i++) {
      const pop = state.popups[i];
      pop.life -= safeDt;
      if (pop.life <= 0) continue;
      pop.y -= 38 * safeDt;
      activePopups.push(pop);
    }
    state.popups = activePopups;

    return {
      events,
      gameOver: state.lives <= 0
    };
  }

  return {
    GAME_CONFIG,
    clamp,
    computeCatcherWidth,
    computeComboMultiplier,
    computeDifficulty,
    createInitialState,
    setCatcherTarget,
    pickItemKind,
    createItem,
    getCatcherY,
    itemHitsCatcher,
    stepGame
  };
}));
