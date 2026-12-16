const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Logic = require('../game-logic.js');

test('createInitialState initializes lives, score, and clamped catcher width', () => {
  const seState = Logic.createInitialState(320, 568, 12);
  assert.equal(seState.lives, 3);
  assert.equal(seState.score, 0);
  assert.equal(seState.bestScore, 12);
  assert.equal(seState.catcher.width, 80);

  const proState = Logic.createInitialState(430, 932, 0);
  assert.equal(proState.catcher.width, 103);
});

test('computeComboMultiplier scales every 5 catches up to 4x', () => {
  assert.equal(Logic.computeComboMultiplier(0), 1);
  assert.equal(Logic.computeComboMultiplier(4), 1);
  assert.equal(Logic.computeComboMultiplier(5), 2);
  assert.equal(Logic.computeComboMultiplier(9), 2);
  assert.equal(Logic.computeComboMultiplier(10), 3);
  assert.equal(Logic.computeComboMultiplier(15), 4);
  assert.equal(Logic.computeComboMultiplier(40), 4);
});

test('setCatcherTarget clamps catcher inside horizontal screen bounds', () => {
  const state = Logic.createInitialState(390, 844, 0);
  const half = state.catcher.width / 2;

  Logic.setCatcherTarget(state, -100, 390);
  assert.equal(state.catcher.targetX, half + 8);

  Logic.setCatcherTarget(state, 999, 390);
  assert.equal(state.catcher.targetX, 390 - half - 8);
});

test('catching regular and starlight snowflakes updates score, combo, and bestScore', () => {
  const width = 390;
  const height = 844;
  const state = Logic.createInitialState(width, height, 3);
  state.combo = 5; // 2x multiplier
  state.spawnTimer = 10;

  const catcherY = Logic.getCatcherY(height, 0);
  state.items.push(
    {
      kind: 'snow',
      x: state.catcher.x,
      baseX: state.catcher.x,
      y: catcherY - 2,
      radius: 16,
      speed: 120,
      swayAmp: 0,
      swayFreq: 0,
      phase: 0,
      rotation: 0,
      spin: 0
    },
    {
      kind: 'star',
      x: state.catcher.x,
      baseX: state.catcher.x,
      y: catcherY - 2,
      radius: 18,
      speed: 120,
      swayAmp: 0,
      swayFreq: 0,
      phase: 0,
      rotation: 0,
      spin: 0
    }
  );

  const res = Logic.stepGame(state, 0.016, width, height, { rng: () => 0.5 });
  assert.equal(res.gameOver, false);
  assert.equal(state.combo, 7);
  assert.equal(state.caughtCount, 2);
  // First catch: combo becomes 6 -> 2x -> +2; Second catch: combo becomes 7 -> 2x -> +10; total 12
  assert.equal(state.score, 12);
  assert.equal(state.bestScore, 12);
  assert.equal(state.isNewBest, true);
});

test('missing regular snowflake deducts life and resets combo; missing star or icicle does not', () => {
  const width = 390;
  const height = 844;
  const state = Logic.createInitialState(width, height, 0);
  state.combo = 8;
  state.spawnTimer = 10;

  const groundY = height - Logic.GAME_CONFIG.groundHeight + 6;
  state.items.push(
    {
      kind: 'star',
      x: 50,
      baseX: 50,
      y: groundY + 25,
      radius: 18,
      speed: 100,
      swayAmp: 0,
      swayFreq: 0,
      phase: 0,
      rotation: 0,
      spin: 0
    },
    {
      kind: 'icicle',
      x: 90,
      baseX: 90,
      y: groundY + 25,
      radius: 15,
      speed: 100,
      swayAmp: 0,
      swayFreq: 0,
      phase: 0,
      rotation: 0,
      spin: 0
    }
  );

  Logic.stepGame(state, 0.016, width, height, { rng: () => 0.5 });
  assert.equal(state.lives, 3);
  assert.equal(state.combo, 8);

  state.items.push({
    kind: 'snow',
    x: 50,
    baseX: 50,
    y: groundY + 25,
    radius: 16,
    speed: 100,
    swayAmp: 0,
    swayFreq: 0,
    phase: 0,
    rotation: 0,
    spin: 0
  });

  const res = Logic.stepGame(state, 0.016, width, height, { rng: () => 0.5 });
  assert.equal(state.lives, 2);
  assert.equal(state.combo, 0);
  assert.equal(res.gameOver, false);
});

test('catching icicle deducts life, triggers shake, and ends game at 0 lives', () => {
  const width = 390;
  const height = 844;
  const state = Logic.createInitialState(width, height, 0);
  state.lives = 1;
  state.combo = 4;
  state.spawnTimer = 10;

  const catcherY = Logic.getCatcherY(height, 0);
  state.items.push({
    kind: 'icicle',
    x: state.catcher.x,
    baseX: state.catcher.x,
    y: catcherY,
    radius: 15,
    speed: 100,
    swayAmp: 0,
    swayFreq: 0,
    phase: 0,
    rotation: 0,
    spin: 0
  });

  const res = Logic.stepGame(state, 0.016, width, height, { rng: () => 0.5 });
  assert.equal(state.lives, 0);
  assert.equal(state.combo, 0);
  assert.ok(state.shakeTimer > 0);
  assert.equal(res.gameOver, true);
});

test('PWA manifest and service worker assets exist on disk', () => {
  const rootDir = path.resolve(__dirname, '..');
  const manifestPath = path.join(rootDir, 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    const resolved = path.join(rootDir, icon.src);
    assert.ok(fs.existsSync(resolved), `Missing manifest icon: ${icon.src}`);
  }

  assert.ok(fs.existsSync(path.join(rootDir, 'icons/apple-touch-icon.png')));
  assert.ok(fs.existsSync(path.join(rootDir, 'sw.js')));
});
