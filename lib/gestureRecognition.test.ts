import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeGestureFrame,
  detectHeartFormation,
  GestureStabilizer,
  scoreRockOn,
  scoreThumbDown,
} from './gestureRecognition';
import type { Landmark3D, TrackedHand } from './gestureTypes';

function makeBlankHand(): Landmark3D[] {
  return Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
}

function makeThumbDownHand(cx: number, cy: number, handedness: 'Left' | 'Right'): TrackedHand {
  const lm = makeBlankHand();
  // Wrist & Palm base
  lm[0] = { x: cx, y: cy, z: 0 };
  lm[1] = { x: cx - 0.02, y: cy + 0.02, z: 0 };
  lm[2] = { x: cx - 0.03, y: cy + 0.05, z: 0 };
  lm[3] = { x: cx - 0.03, y: cy + 0.11, z: 0 };
  lm[4] = { x: cx - 0.03, y: cy + 0.17, z: 0 }; // Thumb tip clearly downward

  // Palm MCPs
  lm[5] = { x: cx + 0.03, y: cy - 0.03, z: 0 };
  lm[9] = { x: cx + 0.03, y: cy - 0.08, z: 0 }; // palm scale ~0.08
  lm[13] = { x: cx + 0.03, y: cy - 0.02, z: 0 };
  lm[17] = { x: cx + 0.03, y: cy + 0.02, z: 0 };

  // Curled fingers (tips tucked close to wrist/MCPs)
  lm[6] = { x: cx + 0.07, y: cy - 0.03, z: 0 };
  lm[7] = { x: cx + 0.06, y: cy - 0.02, z: 0 };
  lm[8] = { x: cx + 0.04, y: cy - 0.02, z: 0 };

  lm[10] = { x: cx + 0.07, y: cy - 0.06, z: 0 };
  lm[11] = { x: cx + 0.06, y: cy - 0.04, z: 0 };
  lm[12] = { x: cx + 0.04, y: cy - 0.03, z: 0 };

  lm[14] = { x: cx + 0.07, y: cy - 0.01, z: 0 };
  lm[15] = { x: cx + 0.06, y: cy, z: 0 };
  lm[16] = { x: cx + 0.04, y: cy, z: 0 };

  lm[18] = { x: cx + 0.06, y: cy + 0.02, z: 0 };
  lm[19] = { x: cx + 0.05, y: cy + 0.02, z: 0 };
  lm[20] = { x: cx + 0.04, y: cy + 0.02, z: 0 };

  return { landmarks: lm, handedness, score: 0.96 };
}

function makeThumbUpHand(cx: number, cy: number, handedness: 'Left' | 'Right'): TrackedHand {
  const hand = makeThumbDownHand(cx, cy, handedness);
  // Flip thumb upward
  hand.landmarks[2].y = cy - 0.05;
  hand.landmarks[3].y = cy - 0.11;
  hand.landmarks[4].y = cy - 0.17;
  return hand;
}

function makeRockOnHand(cx: number, cy: number, handedness: 'Left' | 'Right'): TrackedHand {
  const lm = makeBlankHand();
  lm[0] = { x: cx, y: cy + 0.1, z: 0 };
  lm[1] = { x: cx - 0.02, y: cy + 0.06, z: 0 };
  lm[2] = { x: cx - 0.02, y: cy + 0.03, z: 0 };
  lm[3] = { x: cx, y: cy + 0.01, z: 0 };
  lm[4] = { x: cx + 0.02, y: cy + 0.01, z: 0 };

  // Palm MCPs
  lm[5] = { x: cx - 0.03, y: cy, z: 0 };
  lm[9] = { x: cx, y: cy - 0.01, z: 0 }; // scale ~0.11
  lm[13] = { x: cx + 0.03, y: cy, z: 0 };
  lm[17] = { x: cx + 0.05, y: cy + 0.01, z: 0 };

  // Index extended straight up
  lm[6] = { x: cx - 0.035, y: cy - 0.07, z: 0 };
  lm[7] = { x: cx - 0.04, y: cy - 0.12, z: 0 };
  lm[8] = { x: cx - 0.045, y: cy - 0.17, z: 0 };

  // Middle folded down
  lm[10] = { x: cx, y: cy - 0.05, z: 0 };
  lm[11] = { x: cx, y: cy - 0.01, z: 0 };
  lm[12] = { x: cx, y: cy + 0.03, z: 0 };

  // Ring folded down
  lm[14] = { x: cx + 0.03, y: cy - 0.04, z: 0 };
  lm[15] = { x: cx + 0.03, y: cy, z: 0 };
  lm[16] = { x: cx + 0.03, y: cy + 0.03, z: 0 };

  // Pinky extended straight up
  lm[18] = { x: cx + 0.06, y: cy - 0.05, z: 0 };
  lm[19] = { x: cx + 0.07, y: cy - 0.1, z: 0 };
  lm[20] = { x: cx + 0.08, y: cy - 0.14, z: 0 };

  return { landmarks: lm, handedness, score: 0.95 };
}

function makePeaceSignHand(cx: number, cy: number, handedness: 'Left' | 'Right'): TrackedHand {
  const hand = makeRockOnHand(cx, cy, handedness);
  // Extend middle finger and fold pinky to mimic peace sign
  hand.landmarks[10] = { x: cx, y: cy - 0.07, z: 0 };
  hand.landmarks[11] = { x: cx, y: cy - 0.12, z: 0 };
  hand.landmarks[12] = { x: cx, y: cy - 0.17, z: 0 };
  hand.landmarks[18] = { x: cx + 0.05, y: cy - 0.02, z: 0 };
  hand.landmarks[20] = { x: cx + 0.05, y: cy + 0.03, z: 0 };
  return hand;
}

function makeHeartPair(centerX: number, centerY: number): [TrackedHand, TrackedHand] {
  const left = makeBlankHand();
  const right = makeBlankHand();

  // Left half of heart
  left[0] = { x: centerX - 0.13, y: centerY + 0.04, z: 0 };
  left[2] = { x: centerX - 0.08, y: centerY + 0.05, z: 0 };
  left[4] = { x: centerX - 0.008, y: centerY + 0.08, z: 0 }; // Bottom heart tip
  left[5] = { x: centerX - 0.09, y: centerY - 0.03, z: 0 };
  left[6] = { x: centerX - 0.055, y: centerY - 0.085, z: 0 }; // Upper arch
  left[8] = { x: centerX - 0.008, y: centerY - 0.045, z: 0 }; // Top heart cleft
  left[9] = { x: centerX - 0.1, y: centerY - 0.01, z: 0 };
  left[17] = { x: centerX - 0.11, y: centerY + 0.02, z: 0 };

  // Right half of heart
  right[0] = { x: centerX + 0.13, y: centerY + 0.04, z: 0 };
  right[2] = { x: centerX + 0.08, y: centerY + 0.05, z: 0 };
  right[4] = { x: centerX + 0.008, y: centerY + 0.08, z: 0 }; // Bottom heart tip
  right[5] = { x: centerX + 0.09, y: centerY - 0.03, z: 0 };
  right[6] = { x: centerX + 0.055, y: centerY - 0.085, z: 0 }; // Upper arch
  right[8] = { x: centerX + 0.008, y: centerY - 0.045, z: 0 }; // Top heart cleft
  right[9] = { x: centerX + 0.1, y: centerY - 0.01, z: 0 };
  right[17] = { x: centerX + 0.11, y: centerY + 0.02, z: 0 };

  return [
    { landmarks: left, handedness: 'Left', score: 0.97 },
    { landmarks: right, handedness: 'Right', score: 0.97 },
  ];
}

test('detects double thumbs down accurately and rejects thumbs up', () => {
  const leftDown = makeThumbDownHand(0.3, 0.5, 'Left');
  const rightDown = makeThumbDownHand(0.7, 0.5, 'Right');
  assert.ok(scoreThumbDown(leftDown) > 0.7);
  assert.equal(analyzeGestureFrame([leftDown, rightDown]).detectedGesture, 'rain');

  const leftUp = makeThumbUpHand(0.3, 0.5, 'Left');
  assert.equal(scoreThumbDown(leftUp), 0);
  assert.equal(analyzeGestureFrame([leftUp, rightDown]).detectedGesture, 'none');
});

test('detects double rock-on accurately and rejects peace sign', () => {
  const leftRock = makeRockOnHand(0.3, 0.55, 'Left');
  const rightRock = makeRockOnHand(0.7, 0.55, 'Right');
  assert.ok(scoreRockOn(leftRock) > 0.6);
  assert.equal(analyzeGestureFrame([leftRock, rightRock]).detectedGesture, 'disco');

  const peace = makePeaceSignHand(0.3, 0.55, 'Left');
  assert.equal(scoreRockOn(peace), 0);
  assert.equal(analyzeGestureFrame([peace, rightRock]).detectedGesture, 'none');
});

test('detects two-hand heart formation and anchors at center opening', () => {
  const [leftHeart, rightHeart] = makeHeartPair(0.65, 0.4);
  const res = detectHeartFormation(leftHeart, rightHeart);
  assert.ok(res.score > 0.65);
  assert.ok(res.anchor);
  assert.ok(Math.abs(res.anchor.x - 0.65) < 0.03);
  assert.ok(Math.abs(res.anchor.y - 0.4) < 0.04);

  const frame = analyzeGestureFrame([leftHeart, rightHeart]);
  assert.equal(frame.detectedGesture, 'heart');
});

test('stabilizer prevents single-frame glitches, handles occlusion grace, and mirrors heart anchor', () => {
  const stabilizer = new GestureStabilizer({
    activationMs: 200,
    occlusionGraceMs: 350,
    switchCooldownMs: 200,
    landmarkAlpha: 1,
    anchorAlpha: 1,
  });

  const [hL, hR] = makeHeartPair(0.25, 0.45);

  // Single frame should NOT activate immediately
  let state = stabilizer.update([hL, hR], 1000, true);
  assert.equal(state.activeGesture, 'none');

  // Holding past activationMs activates heart and mirrors x (1 - 0.25 = 0.75)
  state = stabilizer.update([hL, hR], 1250, true);
  assert.equal(state.activeGesture, 'heart');
  assert.ok(Math.abs(state.heartAnchor.x - 0.75) < 0.03);

  // Brief occlusion (200ms) keeps effect active in grace mode
  state = stabilizer.update([], 1450, true);
  assert.equal(state.activeGesture, 'heart');
  assert.equal(state.isHoldingGrace, true);

  // Prolonged loss (> 350ms) gracefully deactivates
  state = stabilizer.update([], 1700, true);
  assert.equal(state.activeGesture, 'none');
});

test('detects angled and foreshortened double thumbs down responsively', () => {
  const leftAngled = makeThumbDownHand(0.32, 0.5, 'Left');
  const rightAngled = makeThumbDownHand(0.68, 0.5, 'Right');

  // Tilt thumb diagonally ~45 degrees and foreshorten slightly toward camera
  leftAngled.landmarks[4] = { x: 0.37, y: 0.61, z: -0.05 };
  leftAngled.landmarks[3] = { x: 0.34, y: 0.57, z: -0.03 };
  rightAngled.landmarks[4] = { x: 0.63, y: 0.61, z: -0.05 };
  rightAngled.landmarks[3] = { x: 0.66, y: 0.57, z: -0.03 };

  assert.ok(scoreThumbDown(leftAngled) >= 0.4);
  assert.equal(analyzeGestureFrame([leftAngled, rightAngled]).detectedGesture, 'rain');

  const stabilizer = new GestureStabilizer();
  let state = stabilizer.update([leftAngled, rightAngled], 1000, true);
  assert.equal(state.activeGesture, 'none');

  // Single brief noise frame at 1050ms shouldn't reset candidate buildup at 1160ms
  stabilizer.update([], 1050, true);
  state = stabilizer.update([leftAngled, rightAngled], 1160, true);
  assert.equal(state.activeGesture, 'rain');
});

test('rejects downward-tilted or resting hands for rock-on', () => {
  const leftDown = makeRockOnHand(0.3, 0.55, 'Left');
  const rightDown = makeRockOnHand(0.7, 0.55, 'Right');

  // Invert fingers downward below wrist
  for (const h of [leftDown, rightDown]) {
    const wristY = h.landmarks[0].y;
    h.landmarks[6].y = wristY + 0.08;
    h.landmarks[7].y = wristY + 0.13;
    h.landmarks[8].y = wristY + 0.18;
    h.landmarks[18].y = wristY + 0.07;
    h.landmarks[19].y = wristY + 0.11;
    h.landmarks[20].y = wristY + 0.15;
  }

  assert.equal(scoreRockOn(leftDown), 0);
  assert.equal(analyzeGestureFrame([leftDown, rightDown]).detectedGesture, 'none');

  // Also reject weakly curled resting fingers
  const resting = makeRockOnHand(0.3, 0.55, 'Left');
  resting.landmarks[12] = { x: 0.3, y: 0.42, z: 0 }; // middle tip nearly as far as index
  assert.equal(scoreRockOn(resting), 0);
});
