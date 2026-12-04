import type { GestureType, HeartAnchor } from '../gestureTypes';
import { DiscoEffect } from './discoEffect';
import { Heart3DEffect } from './heartEffect';
import { RainEffect } from './rainEffect';

export class EffectManager {
  private canvas2d: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;
  private rain: RainEffect;
  private disco: DiscoEffect;
  private heart3d: Heart3DEffect;

  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private activeGesture: GestureType = 'none';
  private heartAnchor: HeartAnchor = { x: 0.5, y: 0.5, scale: 1 };
  private isPaused = false;
  private avgFrameMs = 16.7;
  private isSoftwareGl: boolean;
  private canvas2dVisible = false;
  private stage3dVisible = false;

  constructor(canvas2d: HTMLCanvasElement, threeContainer: HTMLElement) {
    this.canvas2d = canvas2d;
    const ctx = canvas2d.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx2d = ctx;

    this.rain = new RainEffect();
    this.disco = new DiscoEffect();
    this.heart3d = new Heart3DEffect(threeContainer);
    this.isSoftwareGl = this.heart3d.isSoftwareRenderer();

    this.canvas2d.style.visibility = 'hidden';
    this.heart3d.getRenderer().domElement.style.visibility = 'hidden';

    this.resize(threeContainer.clientWidth || window.innerWidth, threeContainer.clientHeight || window.innerHeight);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onVisibilityChange = (): void => {
    this.isPaused = document.visibilityState === 'hidden';
    if (!this.isPaused) {
      this.lastTimeMs = performance.now();
    }
  };

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);

    this.canvas2d.width = Math.floor(w * dpr);
    this.canvas2d.height = Math.floor(h * dpr);
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.rain.setSize(w, h);
    this.disco.setSize(w, h);
    this.heart3d.setSize(w, h);
  }

  public setEffect(gesture: GestureType, heartAnchor: HeartAnchor): void {
    this.activeGesture = gesture;
    this.heartAnchor = heartAnchor;
    this.rain.setActive(gesture === 'rain');
    this.disco.setActive(gesture === 'disco');
    this.heart3d.setState(gesture === 'heart', heartAnchor);
  }

  public start(): void {
    if (this.disposed) return;
    this.lastTimeMs = performance.now();
    this.tick();
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    try {
      const gl = this.heart3d.getRenderer().getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        this.timeoutId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(cb, 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    } catch {
      this.timeoutId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.08);

    if (!this.isPaused) {
      // Adaptive quality scaling based on smoothed frame time (reacts fast under screen recording load)
      this.avgFrameMs = this.avgFrameMs * 0.9 + rawDt * 1000 * 0.1;
      const q = this.avgFrameMs > 28 ? 0.48 : this.avgFrameMs > 20 ? 0.72 : 1;
      this.rain.setQualityScale(q);
      this.disco.setQualityScale(q);
      this.heart3d.setQualityScale(q);

      this.rain.update(dt);
      this.disco.update(dt);
      this.heart3d.update(dt);

      const rainActive = this.rain.getIntensity() > 0.005;
      const discoActive = this.disco.getIntensity() > 0.005;
      const show2d = rainActive || discoActive;

      if (show2d) {
        if (!this.canvas2dVisible) {
          this.canvas2d.style.visibility = 'visible';
          this.canvas2dVisible = true;
        }
        const logicalW = this.canvas2d.clientWidth || window.innerWidth;
        const logicalH = this.canvas2d.clientHeight || window.innerHeight;
        this.ctx2d.clearRect(0, 0, logicalW, logicalH);
        if (rainActive) this.rain.render(this.ctx2d);
        if (discoActive) this.disco.render(this.ctx2d);
      } else if (this.canvas2dVisible) {
        const logicalW = this.canvas2d.clientWidth || window.innerWidth;
        const logicalH = this.canvas2d.clientHeight || window.innerHeight;
        this.ctx2d.clearRect(0, 0, logicalW, logicalH);
        this.canvas2d.style.visibility = 'hidden';
        this.canvas2dVisible = false;
      }

      // Render Three.js 3D heart scene only when visible; hide WebGL canvas completely when idle
      const heartVisible = this.heart3d.isVisible();
      const show3d = heartVisible || this.activeGesture === 'heart';
      if (show3d) {
        if (!this.stage3dVisible) {
          this.heart3d.getRenderer().domElement.style.visibility = 'visible';
          this.stage3dVisible = true;
        }
        this.heart3d.render();
      } else if (this.stage3dVisible) {
        this.heart3d.getRenderer().clear();
        this.heart3d.getRenderer().domElement.style.visibility = 'hidden';
        this.stage3dVisible = false;
      }

      if (this.isSoftwareGl) {
        if (heartVisible) {
          this.afterDraw(this.tick);
        } else {
          this.timeoutId = window.setTimeout(this.tick, 24);
        }
        return;
      }
    }

    if (this.isSoftwareGl) {
      this.timeoutId = window.setTimeout(this.tick, 40);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  public getDebugSnapshot() {
    return {
      activeGesture: this.activeGesture,
      heartAnchor: this.heartAnchor,
      rainIntensity: this.rain.getIntensity(),
      discoIntensity: this.disco.getIntensity(),
      heartVisible: this.heart3d.isVisible(),
    };
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timeoutId);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.heart3d.dispose();
  }
}
