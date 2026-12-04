export type GestureType = 'none' | 'rain' | 'heart' | 'disco';

export interface Landmark3D {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  landmarks: Landmark3D[];
  handedness: 'Left' | 'Right' | 'Unknown';
  score: number;
}

export interface HeartAnchor {
  /** Normalized horizontal coordinate [0..1] in display space (already mirrored if applicable) */
  x: number;
  /** Normalized vertical coordinate [0..1] top-to-bottom */
  y: number;
  /** Normalized aperture size between hands for depth scaling */
  scale: number;
}

export interface GestureFrameAnalysis {
  detectedGesture: GestureType;
  confidence: number;
  heartAnchor: HeartAnchor | null;
  scores: {
    rain: number;
    heart: number;
    disco: number;
  };
}

export interface StabilizedGestureState {
  activeGesture: GestureType;
  candidateGesture: GestureType;
  confidence: number;
  heartAnchor: HeartAnchor;
  handsDetected: number;
  isHoldingGrace: boolean;
}
