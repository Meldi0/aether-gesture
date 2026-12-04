import type {
  GestureFrameAnalysis,
  GestureType,
  HeartAnchor,
  Landmark3D,
  StabilizedGestureState,
  TrackedHand,
} from './gestureTypes';

const WRIST = 0;
const THUMB_MCP = 2;
const THUMB_IP = 3;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_PIP = 6;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_PIP = 10;
const MIDDLE_TIP = 12;
const RING_MCP = 13;
const RING_PIP = 14;
const RING_TIP = 16;
const PINKY_MCP = 17;
const PINKY_PIP = 18;
const PINKY_TIP = 20;

export function dist2D(a: Landmark3D, b: Landmark3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function getPalmScale(lm: Landmark3D[]): number {
  if (lm.length < 21) return 0;
  return Math.max(dist2D(lm[WRIST], lm[MIDDLE_MCP]), dist2D(lm[INDEX_MCP], lm[PINKY_MCP]));
}

function fingerStraightness(lm: Landmark3D[], mcp: number, pip: number, tip: number): number {
  const v1x = lm[pip].x - lm[mcp].x;
  const v1y = lm[pip].y - lm[mcp].y;
  const v2x = lm[tip].x - lm[pip].x;
  const v2y = lm[tip].y - lm[pip].y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);
  if (len1 < 1e-5 || len2 < 1e-5) return 0;
  return (v1x * v2x + v1y * v2y) / (len1 * len2);
}

function isFingerFolded(lm: Landmark3D[], mcp: number, pip: number, tip: number, scale: number): boolean {
  const tipToWrist = dist2D(lm[tip], lm[WRIST]);
  const pipToWrist = dist2D(lm[pip], lm[WRIST]);
  const tipToMcp = dist2D(lm[tip], lm[mcp]);
  return tipToWrist < pipToWrist * 1.12 || tipToMcp < scale * 0.72;
}

function isFingerExtended(lm: Landmark3D[], mcp: number, pip: number, tip: number, scale: number): boolean {
  const tipToWrist = dist2D(lm[tip], lm[WRIST]);
  const pipToWrist = dist2D(lm[pip], lm[WRIST]);
  const tipToMcp = dist2D(lm[tip], lm[mcp]);
  const straight = fingerStraightness(lm, mcp, pip, tip);
  return tipToWrist > pipToWrist * 1.08 && tipToMcp > scale * 0.65 && straight > 0.3;
}

/**
 * Evaluates how strongly a single hand matches a "thumbs down" pose [0..1].
 * Handles natural tilted wrists and camera foreshortening while rejecting thumbs-up and open palms.
 */
export function scoreThumbDown(hand: TrackedHand): number {
  const lm = hand.landmarks;
  if (lm.length < 21) return 0;

  const scale = getPalmScale(lm);
  if (scale < 0.02) return 0;

  // Measure thumb vector from CMC (1) -> TIP (4) as well as MCP (2) -> TIP (4) for angle resilience
  const thumbDx = lm[THUMB_TIP].x - lm[THUMB_MCP].x;
  const thumbDy = lm[THUMB_TIP].y - lm[THUMB_MCP].y;
  const thumbLen = Math.hypot(thumbDx, thumbDy);
  const fullDy = lm[THUMB_TIP].y - lm[1].y;
  if (thumbLen < scale * 0.3 || fullDy < scale * 0.25) return 0;

  // In image coordinates, +Y is downward. Allow ~68-degree cone downward.
  const downwardRatio = thumbDy / thumbLen;
  if (downwardRatio < 0.36) return 0;

  // Tip must be lower than IP/MCP (with slight tolerance for Z-foreshortening)
  if (lm[THUMB_TIP].y <= lm[THUMB_IP].y - scale * 0.03 || lm[THUMB_TIP].y <= lm[THUMB_MCP].y + scale * 0.12) {
    return 0;
  }

  // Thumb tip separated from index MCP (allows front-facing foreshortened thumbs down)
  if (dist2D(lm[THUMB_TIP], lm[INDEX_MCP]) < scale * 0.28) return 0;

  // Check curled fingers (index, middle, ring, pinky) with foreshortening tolerance
  const fingerChecks = [
    { mcp: INDEX_MCP, pip: INDEX_PIP, tip: INDEX_TIP },
    { mcp: MIDDLE_MCP, pip: MIDDLE_PIP, tip: MIDDLE_TIP },
    { mcp: RING_MCP, pip: RING_PIP, tip: RING_TIP },
    { mcp: PINKY_MCP, pip: PINKY_PIP, tip: PINKY_TIP },
  ];

  let curledCount = 0;
  for (const f of fingerChecks) {
    const tipToMcp = dist2D(lm[f.tip], lm[f.mcp]);
    const tipToWrist = dist2D(lm[f.tip], lm[WRIST]);
    const pipToWrist = dist2D(lm[f.pip], lm[WRIST]);
    if (tipToWrist < pipToWrist * 1.24 || tipToMcp < scale * 0.92) {
      curledCount++;
    }
  }

  const indexOpen = isFingerExtended(lm, INDEX_MCP, INDEX_PIP, INDEX_TIP, scale);
  const middleOpen = isFingerExtended(lm, MIDDLE_MCP, MIDDLE_PIP, MIDDLE_TIP, scale);
  if (curledCount < 2 || (indexOpen && middleOpen)) return 0;

  const dirScore = clamp01((downwardRatio - 0.32) / 0.52);
  const curlScore = curledCount / 4;
  return clamp01(0.6 * dirScore + 0.4 * curlScore);
}

/**
 * Evaluates how strongly a single hand matches a "rock on / horns" pose [0..1].
 */
export function scoreRockOn(hand: TrackedHand): number {
  const lm = hand.landmarks;
  if (lm.length < 21) return 0;

  const scale = getPalmScale(lm);
  if (scale < 0.025) return 0;

  // Reject downward-pointing or resting hands (index & pinky tips must not drop below wrist)
  if (
    lm[INDEX_TIP].y > lm[WRIST].y + scale * 0.05 ||
    lm[PINKY_TIP].y > lm[WRIST].y + scale * 0.05 ||
    lm[INDEX_TIP].y >= lm[INDEX_PIP].y ||
    lm[PINKY_TIP].y >= lm[PINKY_PIP].y
  ) {
    return 0;
  }

  const indexExt = isFingerExtended(lm, INDEX_MCP, INDEX_PIP, INDEX_TIP, scale);
  const pinkyExt = isFingerExtended(lm, PINKY_MCP, PINKY_PIP, PINKY_TIP, scale);
  if (!indexExt || !pinkyExt) return 0;

  const indexMcpDist = dist2D(lm[INDEX_TIP], lm[INDEX_MCP]);
  const pinkyMcpDist = dist2D(lm[PINKY_TIP], lm[PINKY_MCP]);
  const indexPipWrist = dist2D(lm[INDEX_PIP], lm[WRIST]);
  const pinkyPipWrist = dist2D(lm[PINKY_PIP], lm[WRIST]);
  const indexDist = dist2D(lm[INDEX_TIP], lm[WRIST]);
  const pinkyDist = dist2D(lm[PINKY_TIP], lm[WRIST]);

  if (
    indexMcpDist < scale * 0.8 ||
    pinkyMcpDist < scale * 0.72 ||
    indexDist < indexPipWrist * 1.15 ||
    pinkyDist < pinkyPipWrist * 1.14
  ) {
    return 0;
  }

  const middleFolded = isFingerFolded(lm, MIDDLE_MCP, MIDDLE_PIP, MIDDLE_TIP, scale);
  const ringFolded = isFingerFolded(lm, RING_MCP, RING_PIP, RING_TIP, scale);
  if (!middleFolded || !ringFolded) return 0;

  // Distinguish clearly from peace sign, open palm, or resting curved fingers:
  // middle & ring tips must be significantly closer to wrist than extended index & pinky tips
  const middleDist = dist2D(lm[MIDDLE_TIP], lm[WRIST]);
  const ringDist = dist2D(lm[RING_TIP], lm[WRIST]);

  if (middleDist > indexDist * 0.78 || ringDist > pinkyDist * 0.85) {
    return 0;
  }

  const indexStraight = fingerStraightness(lm, INDEX_MCP, INDEX_PIP, INDEX_TIP);
  const pinkyStraight = fingerStraightness(lm, PINKY_MCP, PINKY_PIP, PINKY_TIP);
  if (indexStraight < 0.45 || pinkyStraight < 0.45) {
    return 0;
  }

  const separation = clamp01(dist2D(lm[INDEX_TIP], lm[PINKY_TIP]) / (scale * 1.1));

  return clamp01(0.35 * clamp01(indexStraight) + 0.35 * clamp01(pinkyStraight) + 0.3 * separation);
}

/**
 * Evaluates two hands forming a heart silhouette with thumbs & index fingers,
 * returning both confidence score [0..1] and the center opening anchor.
 */
export function detectHeartFormation(
  handA: TrackedHand,
  handB: TrackedHand
): { score: number; anchor: HeartAnchor | null } {
  const lmA = handA.landmarks;
  const lmB = handB.landmarks;
  if (lmA.length < 21 || lmB.length < 21) return { score: 0, anchor: null };

  const scaleA = getPalmScale(lmA);
  const scaleB = getPalmScale(lmB);
  const avgScale = (scaleA + scaleB) * 0.5;
  if (avgScale < 0.025) return { score: 0, anchor: null };

  // Thumbs meet at bottom tip of heart; index tips meet at top cleft of heart
  const dIndexTips = dist2D(lmA[INDEX_TIP], lmB[INDEX_TIP]);
  const dThumbTips = dist2D(lmA[THUMB_TIP], lmB[THUMB_TIP]);

  // Must be reasonably close to close the heart silhouette
  const maxMeetDist = avgScale * 1.45;
  if (dIndexTips > maxMeetDist || dThumbTips > maxMeetDist) {
    return { score: 0, anchor: null };
  }

  const avgIndexTipY = (lmA[INDEX_TIP].y + lmB[INDEX_TIP].y) * 0.5;
  const avgThumbTipY = (lmA[THUMB_TIP].y + lmB[THUMB_TIP].y) * 0.5;

  // Top cleft (index tips) must be vertically above bottom point (thumb tips)
  const apertureHeight = avgThumbTipY - avgIndexTipY;
  if (apertureHeight < avgScale * 0.22) {
    return { score: 0, anchor: null };
  }

  // Arched index PIPs or MCPs should create a visible hollow opening width
  const archWidth = Math.abs(lmA[INDEX_PIP].x - lmB[INDEX_PIP].x);
  const palmSpan = Math.abs(lmA[WRIST].x - lmB[WRIST].x);
  if (archWidth < avgScale * 0.32 || palmSpan < avgScale * 0.55) {
    return { score: 0, anchor: null };
  }

  // Reject if both hands are flat thumbs-down or rock-on
  if (scoreThumbDown(handA) > 0.65 && scoreThumbDown(handB) > 0.65) {
    return { score: 0, anchor: null };
  }

  // Calculate exact center of the empty heart-shaped opening
  const centerX =
    (lmA[INDEX_TIP].x +
      lmB[INDEX_TIP].x +
      lmA[THUMB_TIP].x +
      lmB[THUMB_TIP].x +
      lmA[INDEX_PIP].x +
      lmB[INDEX_PIP].x) /
    6;

  const centerY =
    (lmA[INDEX_TIP].y +
      lmB[INDEX_TIP].y +
      lmA[THUMB_TIP].y +
      lmB[THUMB_TIP].y +
      lmA[INDEX_PIP].y +
      lmB[INDEX_PIP].y) /
    6;

  const indexCloseness = clamp01(1 - dIndexTips / maxMeetDist);
  const thumbCloseness = clamp01(1 - dThumbTips / maxMeetDist);
  const openingScore = clamp01(apertureHeight / (avgScale * 0.9));

  const score = clamp01(0.38 * indexCloseness + 0.38 * thumbCloseness + 0.24 * openingScore);
  if (score < 0.36) return { score: 0, anchor: null };

  const heartSpan = clamp01(Math.max(archWidth, apertureHeight) * 2.2);

  return {
    score,
    anchor: {
      x: clamp01(centerX),
      y: clamp01(centerY),
      scale: Math.max(0.45, Math.min(1.6, 0.65 + heartSpan * 0.75)),
    },
  };
}

/**
 * Classifies a single frame of up to 2 hands using deterministic priority:
 * Heart > Double Thumbs Down (Rain) > Double Rock-On (Disco).
 */
export function analyzeGestureFrame(hands: TrackedHand[]): GestureFrameAnalysis {
  if (hands.length < 2) {
    return {
      detectedGesture: 'none',
      confidence: 0,
      heartAnchor: null,
      scores: { rain: 0, heart: 0, disco: 0 },
    };
  }

  const [handA, handB] = hands;

  // Ensure two distinct hands (wrists not stacked identically)
  const wristSeparation = dist2D(handA.landmarks[WRIST], handB.landmarks[WRIST]);
  if (wristSeparation < 0.05) {
    return {
      detectedGesture: 'none',
      confidence: 0,
      heartAnchor: null,
      scores: { rain: 0, heart: 0, disco: 0 },
    };
  }

  const heartResult = detectHeartFormation(handA, handB);
  const rainScore = Math.min(scoreThumbDown(handA), scoreThumbDown(handB));
  const discoScore = Math.min(scoreRockOn(handA), scoreRockOn(handB));

  // Thresholds
  const HEART_THRESHOLD = 0.44;
  const RAIN_THRESHOLD = 0.40;
  const DISCO_THRESHOLD = 0.50;

  let detectedGesture: GestureType = 'none';
  let confidence = 0;

  // Deterministic priority: Heart > Rain > Disco
  if (heartResult.score >= HEART_THRESHOLD && heartResult.anchor) {
    detectedGesture = 'heart';
    confidence = heartResult.score;
  } else if (rainScore >= RAIN_THRESHOLD) {
    detectedGesture = 'rain';
    confidence = rainScore;
  } else if (discoScore >= DISCO_THRESHOLD) {
    detectedGesture = 'disco';
    confidence = discoScore;
  }

  return {
    detectedGesture,
    confidence,
    heartAnchor: heartResult.anchor,
    scores: {
      rain: rainScore,
      heart: heartResult.score,
      disco: discoScore,
    },
  };
}

export interface StabilizerConfig {
  activationMs: number;
  occlusionGraceMs: number;
  switchCooldownMs: number;
  landmarkAlpha: number;
  anchorAlpha: number;
}

const DEFAULT_CONFIG: StabilizerConfig = {
  activationMs: 140,
  occlusionGraceMs: 420,
  switchCooldownMs: 220,
  landmarkAlpha: 0.5,
  anchorAlpha: 0.24,
};

/**
 * Stateful temporal gesture stabilizer:
 * - Exponentially smooths landmark coordinates to eliminate tracking jitter
 * - Requires sustained detection before activating an effect
 * - Handles temporary hand occlusion gracefully without flickering
 * - Applies smooth exponential smoothing to the 3D heart anchor coordinate
 */
export class GestureStabilizer {
  private config: StabilizerConfig;
  private smoothedHands: Map<string, Landmark3D[]> = new Map();
  private activeGesture: GestureType = 'none';
  private candidateGesture: GestureType = 'none';
  private candidateSince = 0;
  private lastActiveMatchAt = 0;
  private lastSwitchAt = 0;
  private smoothedAnchor: HeartAnchor = { x: 0.5, y: 0.5, scale: 1 };
  private lastConfidence = 0;

  constructor(config: Partial<StabilizerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  public reset(): void {
    this.smoothedHands.clear();
    this.activeGesture = 'none';
    this.candidateGesture = 'none';
    this.candidateSince = 0;
    this.lastActiveMatchAt = 0;
    this.lastSwitchAt = 0;
    this.smoothedAnchor = { x: 0.5, y: 0.5, scale: 1 };
    this.lastConfidence = 0;
  }

  private smoothHand(hand: TrackedHand, slotKey: string): TrackedHand {
    const prev = this.smoothedHands.get(slotKey);
    const alpha = this.config.landmarkAlpha;
    if (!prev || prev.length !== hand.landmarks.length) {
      const copy = hand.landmarks.map((p) => ({ ...p }));
      this.smoothedHands.set(slotKey, copy);
      return { ...hand, landmarks: copy };
    }
    const next = hand.landmarks.map((p, i) => ({
      x: prev[i].x + (p.x - prev[i].x) * alpha,
      y: prev[i].y + (p.y - prev[i].y) * alpha,
      z: prev[i].z + (p.z - prev[i].z) * alpha,
    }));
    this.smoothedHands.set(slotKey, next);
    return { ...hand, landmarks: next };
  }

  public update(rawHands: TrackedHand[], nowMs: number, mirrored = true): StabilizedGestureState {
    // Smooth landmarks per stable slot key
    const orderedHands = [...rawHands].sort((a, b) => a.landmarks[WRIST].x - b.landmarks[WRIST].x);
    const smoothed = orderedHands.map((h, idx) => {
      const key = h.handedness !== 'Unknown' ? `${h.handedness}_${idx}` : `slot_${idx}`;
      return this.smoothHand(h, key);
    });

    if (smoothed.length === 0) {
      this.smoothedHands.clear();
    }

    const analysis = analyzeGestureFrame(smoothed);

    // Update smoothed heart anchor if detected
    if (analysis.heartAnchor) {
      const targetX = mirrored ? 1 - analysis.heartAnchor.x : analysis.heartAnchor.x;
      const targetY = analysis.heartAnchor.y;
      const a = this.config.anchorAlpha;
      this.smoothedAnchor = {
        x: this.smoothedAnchor.x + (targetX - this.smoothedAnchor.x) * a,
        y: this.smoothedAnchor.y + (targetY - this.smoothedAnchor.y) * a,
        scale: this.smoothedAnchor.scale + (analysis.heartAnchor.scale - this.smoothedAnchor.scale) * a,
      };
    }

    const detected = analysis.detectedGesture;
    let isHoldingGrace = false;

    if (this.activeGesture !== 'none') {
      if (detected === this.activeGesture) {
        this.lastActiveMatchAt = nowMs;
        this.lastConfidence = analysis.confidence;
        this.candidateGesture = this.activeGesture;
      } else if (detected === 'none') {
        // Occlusion grace period
        if (nowMs - this.lastActiveMatchAt <= this.config.occlusionGraceMs) {
          isHoldingGrace = true;
        } else {
          this.activeGesture = 'none';
          this.candidateGesture = 'none';
          this.lastConfidence = 0;
          this.lastSwitchAt = nowMs;
        }
      } else {
        // Switching to a different gesture
        if (nowMs - this.lastSwitchAt >= this.config.switchCooldownMs) {
          if (this.candidateGesture !== detected) {
            this.candidateGesture = detected;
            this.candidateSince = nowMs;
          } else if (nowMs - this.candidateSince >= this.config.activationMs) {
            this.activeGesture = detected;
            this.lastActiveMatchAt = nowMs;
            this.lastSwitchAt = nowMs;
            this.lastConfidence = analysis.confidence;
          }
        }
      }
    } else {
      // Currently no active gesture
      if (detected === 'none') {
        // Brief candidate tolerance (100ms) so 1 noisy frame doesn't reset gesture buildup
        if (this.candidateGesture !== 'none' && nowMs - this.lastActiveMatchAt > 100) {
          this.candidateGesture = 'none';
          this.candidateSince = nowMs;
          this.lastConfidence = 0;
        }
      } else {
        this.lastActiveMatchAt = nowMs;
        if (nowMs - this.lastSwitchAt >= this.config.switchCooldownMs * 0.5) {
          if (this.candidateGesture !== detected) {
            this.candidateGesture = detected;
            this.candidateSince = nowMs;
          } else if (nowMs - this.candidateSince >= this.config.activationMs) {
            this.activeGesture = detected;
            this.lastActiveMatchAt = nowMs;
            this.lastSwitchAt = nowMs;
            this.lastConfidence = analysis.confidence;
          }
        }
      }
    }

    return {
      activeGesture: this.activeGesture,
      candidateGesture: this.candidateGesture,
      confidence: this.lastConfidence,
      heartAnchor: { ...this.smoothedAnchor },
      handsDetected: smoothed.length,
      isHoldingGrace,
    };
  }
}
