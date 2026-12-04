import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { TrackedHand } from './gestureTypes';

const TRACK_W = 320;
const TRACK_H = 180;

export class HandTrackingService {
  private landmarker: HandLandmarker | null = null;
  private isInitializing = false;
  private lastVideoTime = -1;
  private sampleCanvas: HTMLCanvasElement | null = null;
  private sampleCtx: CanvasRenderingContext2D | null = null;

  public async initialize(): Promise<void> {
    if (this.landmarker || this.isInitializing) return;
    this.isInitializing = true;

    try {
      const vision = await FilesetResolver.forVisionTasks('/wasm');
      try {
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
      } catch {
        // Fallback cleanly to CPU delegate if WebGL GPU delegate is unavailable
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
      }
    } finally {
      this.isInitializing = false;
    }
  }

  public isReady(): boolean {
    return this.landmarker !== null;
  }

  private getSampleSource(video: HTMLVideoElement): HTMLVideoElement | HTMLCanvasElement {
    if (typeof document === 'undefined') return video;
    if (video.videoWidth <= TRACK_W && video.videoHeight <= TRACK_H) {
      return video;
    }
    if (!this.sampleCanvas) {
      this.sampleCanvas = document.createElement('canvas');
      this.sampleCanvas.width = TRACK_W;
      this.sampleCanvas.height = TRACK_H;
      this.sampleCtx = this.sampleCanvas.getContext('2d', { alpha: false, willReadFrequently: false });
    }
    if (this.sampleCtx && this.sampleCanvas) {
      const aspect = video.videoWidth / Math.max(1, video.videoHeight);
      const targetH = Math.round(TRACK_W / Math.max(0.5, aspect));
      if (this.sampleCanvas.height !== targetH) {
        this.sampleCanvas.height = targetH;
      }
      this.sampleCtx.drawImage(video, 0, 0, this.sampleCanvas.width, this.sampleCanvas.height);
      return this.sampleCanvas;
    }
    return video;
  }

  public detectForVideo(video: HTMLVideoElement, timestampMs: number): TrackedHand[] {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return [];
    }

    if (video.currentTime === this.lastVideoTime) {
      return [];
    }
    this.lastVideoTime = video.currentTime;

    const source = this.getSampleSource(video);
    const result = this.landmarker.detectForVideo(source, timestampMs);
    if (!result.landmarks || result.landmarks.length === 0) {
      return [];
    }

    const hands: TrackedHand[] = [];
    for (let i = 0; i < result.landmarks.length; i++) {
      const lm = result.landmarks[i];
      const cat = result.handednesses?.[i]?.[0];
      const rawName = cat?.categoryName;
      const handedness = rawName === 'Left' || rawName === 'Right' ? rawName : 'Unknown';
      hands.push({
        landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        handedness,
        score: cat?.score ?? 0.9,
      });
    }
    return hands;
  }

  public dispose(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.sampleCanvas = null;
    this.sampleCtx = null;
    this.lastVideoTime = -1;
  }
}
