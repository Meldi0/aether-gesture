'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CloudRain,
  Disc3,
  Heart,
  RefreshCw,
  ShieldAlert,
  SwitchCamera,
  ThumbsDown,
  VideoOff,
} from 'lucide-react';
import { EffectManager } from '@/lib/effects/effectManager';
import { GestureStabilizer } from '@/lib/gestureRecognition';
import type { GestureType, HeartAnchor } from '@/lib/gestureTypes';
import { HandTrackingService } from '@/lib/handTracking';
import GestureDock, { type EffectControlMode } from './GestureDock';

type CameraStatus = 'idle' | 'starting' | 'active' | 'error';

const GESTURE_META: Record<GestureType, { title: string; subtitle: string }> = {
  none: {
    title: 'Aether Stage',
    subtitle: 'Perform a two-hand gesture or choose a scene below',
  },
  rain: {
    title: 'Atmospheric Rain',
    subtitle: 'Double thumbs-down detected',
  },
  heart: {
    title: '3D Love Experience',
    subtitle: 'Heart formation detected',
  },
  disco: {
    title: 'Dynamic Disco',
    subtitle: 'Double rock-on detected',
  },
};

interface AuraStageProps {
  initialMode?: EffectControlMode;
  autoStart?: boolean;
}

export default function AuraStage({ initialMode = 'auto', autoStart = false }: AuraStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const threeMountRef = useRef<HTMLDivElement | null>(null);

  const effectManagerRef = useRef<EffectManager | null>(null);
  const handTrackerRef = useRef<HandTrackingService | null>(null);
  const stabilizerRef = useRef<GestureStabilizer>(new GestureStabilizer());
  const streamRef = useRef<MediaStream | null>(null);
  const trackingTimerRef = useRef<number>(0);

  const controlModeRef = useRef<EffectControlMode>(initialMode);
  const manualAnchorRef = useRef<HeartAnchor>({ x: 0.5, y: 0.52, scale: 1.05 });
  const facingModeRef = useRef<'user' | 'environment'>('user');

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [trackingReady, setTrackingReady] = useState(false);
  const [trackingWarning, setTrackingWarning] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [controlMode, setControlMode] = useState<EffectControlMode>(initialMode);
  const [activeGesture, setActiveGesture] = useState<GestureType>('none');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const stopCameraStream = useCallback(() => {
    if (trackingTimerRef.current) {
      window.clearTimeout(trackingTimerRef.current);
      trackingTimerRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Initialize EffectManager once on mount
  useEffect(() => {
    const canvas2d = canvas2dRef.current;
    const threeMount = threeMountRef.current;
    if (!canvas2d || !threeMount) return;

    const manager = new EffectManager(canvas2d, threeMount);
    effectManagerRef.current = manager;
    if (controlModeRef.current !== 'auto') {
      manager.setEffect(controlModeRef.current, manualAnchorRef.current);
    }
    manager.start();

    const handleResize = () => {
      const container = stageRef.current;
      const w = container ? container.clientWidth : window.innerWidth;
      const h = container ? container.clientHeight : window.innerHeight;
      manager.resize(w, h);
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      manager.dispose();
      effectManagerRef.current = null;
    };
  }, []);

  const handleSelectMode = useCallback((nextMode: EffectControlMode) => {
    controlModeRef.current = nextMode;
    setControlMode(nextMode);
    if (nextMode !== 'auto') {
      effectManagerRef.current?.setEffect(nextMode, manualAnchorRef.current);
    } else {
      stabilizerRef.current.reset();
      setActiveGesture('none');
      effectManagerRef.current?.setEffect('none', manualAnchorRef.current);
    }
  }, []);

  // Separate lightweight hand-tracking loop (~20 FPS to keep CPU/GPU smooth)
  const startTrackingLoop = useCallback(() => {
    if (trackingTimerRef.current) {
      window.clearTimeout(trackingTimerRef.current);
    }

    const step = () => {
      const video = videoRef.current;
      const tracker = handTrackerRef.current;
      const manager = effectManagerRef.current;

      if (
        video &&
        tracker &&
        tracker.isReady() &&
        manager &&
        controlModeRef.current === 'auto' &&
        document.visibilityState === 'visible'
      ) {
        try {
          const hands = tracker.detectForVideo(video, performance.now());
          const mirrored = facingModeRef.current === 'user';
          const state = stabilizerRef.current.update(hands, performance.now(), mirrored);
          manager.setEffect(state.activeGesture, state.heartAnchor);
          setActiveGesture((prev) => (prev !== state.activeGesture ? state.activeGesture : prev));
        } catch {
          // Ignore transient frame read errors during stream switches
        }
      }

      trackingTimerRef.current = window.setTimeout(step, 55);
    };

    trackingTimerRef.current = window.setTimeout(step, 55);
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'user' | 'environment' = facingModeRef.current) => {
      setCameraStatus('starting');
      setCameraError(null);
      setTrackingWarning(null);
      stopCameraStream();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Webcam access is not supported in this browser or requires a secure HTTPS connection.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: requestedFacing,
            width: { ideal: 960 },
            height: { ideal: 540 },
            frameRate: { ideal: 30, max: 30 },
          },
        });

        streamRef.current = stream;
        facingModeRef.current = requestedFacing;
        setFacingMode(requestedFacing);

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        setCameraStatus('active');

        if (!handTrackerRef.current) {
          handTrackerRef.current = new HandTrackingService();
        }
        try {
          await handTrackerRef.current.initialize();
          setTrackingReady(true);
          startTrackingLoop();
        } catch {
          setTrackingWarning(
            'Hand tracking model could not initialize on this device. You can still trigger effects manually below.'
          );
        }
      } catch (err) {
        setCameraStatus('error');
        const message = err instanceof Error ? err.message : '';
        if (/Permission|NotAllowed|denied/i.test(message)) {
          setCameraError(
            'Camera permission was denied. Allow camera access in your browser settings, or preview effects directly using the controls below.'
          );
        } else if (/NotFound|DevicesNotFound|Requested device not found/i.test(message)) {
          setCameraError(
            'No webcam was detected on this device. You can still interact with all visual effects using the controls below.'
          );
        } else {
          setCameraError(
            'Unable to start the camera. Close other apps using the webcam and try again, or use manual effect controls below.'
          );
        }
      }
    },
    [startTrackingLoop, stopCameraStream]
  );

  // Clean up camera & tracker on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      handTrackerRef.current?.dispose();
      handTrackerRef.current = null;
    };
  }, [stopCameraStream]);

  // Support ?autostart=1 for automated inspection or direct-launch links
  useEffect(() => {
    if (!autoStart) return;
    const timer = window.setTimeout(() => {
      void startCamera('user');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoStart, startCamera]);

  const handleFlipCamera = useCallback(() => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    void startCamera(next);
  }, [facingMode, startCamera]);

  const handleReset = useCallback(() => {
    stabilizerRef.current.reset();
    manualAnchorRef.current = { x: 0.5, y: 0.52, scale: 1.05 };
    controlModeRef.current = 'auto';
    setControlMode('auto');
    setActiveGesture('none');
    effectManagerRef.current?.setEffect('none', manualAnchorRef.current);
  }, []);

  // Interactive pointer / touch guidance for mobile & desktop when previewing 3D Heart
  const updateTouchHeartAnchor = useCallback((clientX: number, clientY: number) => {
    if (controlModeRef.current !== 'heart') return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0.12, Math.min(0.88, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0.15, Math.min(0.82, (clientY - rect.top) / Math.max(1, rect.height)));
    manualAnchorRef.current = { x: nx, y: ny, scale: 1.08 };
    effectManagerRef.current?.setEffect('heart', manualAnchorRef.current);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlModeRef.current === 'heart') {
      updateTouchHeartAnchor(e.clientX, e.clientY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (controlModeRef.current === 'heart' && e.buttons > 0) {
      updateTouchHeartAnchor(e.clientX, e.clientY);
    }
  };

  const displayedGesture: GestureType = controlMode === 'auto' ? activeGesture : controlMode;
  const meta = GESTURE_META[displayedGesture];
  const isMirrored = facingMode === 'user';

  return (
    <main
      ref={stageRef}
      data-active-effect={displayedGesture}
      data-camera-status={cameraStatus}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      className="relative h-[100dvh] w-full overflow-hidden studio-ambient-bg select-none"
    >
      {/* Layer 1: Completely clean mirrored live camera feed (NO skeletons, NO lines, NO dots) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-label="Live webcam preview"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
          cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
        } ${isMirrored ? '-scale-x-100' : ''}`}
      />

      {/* Layer 2: 2D Canvas atmospheric Rain & Disco engine */}
      <canvas
        ref={canvas2dRef}
        data-testid="effects-2d-canvas"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      {/* Layer 3: Isolated Three.js WebGL 3D Heart container */}
      <div
        ref={threeMountRef}
        data-testid="effects-3d-stage"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      />

      {/* Top minimal header bar (single row, compact, zero backdrop-blur over WebGL) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-white/12 bg-zinc-950/82 px-3.5 py-2">
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            Aether Gesture
          </span>
          <span className="hidden sm:inline text-zinc-500" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-xs font-medium text-zinc-300 whitespace-nowrap truncate max-w-[220px]">
            {meta.title}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {cameraStatus === 'active' && (
            <button
              type="button"
              onClick={handleFlipCamera}
              aria-label="Switch camera"
              title="Switch front or rear camera"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-zinc-950/82 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap shrink-0"
            >
              <SwitchCamera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Flip</span>
            </button>
          )}

          {cameraStatus !== 'active' && (
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              disabled={cameraStatus === 'starting'}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{cameraStatus === 'starting' ? 'Starting...' : 'Enable Camera'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Center standby / error card — disappears cleanly as soon as camera is active or an effect is previewed */}
      {cameraStatus !== 'active' && controlMode === 'auto' && (
        <section
          aria-label="Camera setup"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 pb-20 pt-16"
        >
          <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-white/12 bg-zinc-950/88 p-6 sm:p-8 shadow-2xl">
            {cameraStatus === 'error' && cameraError ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/25">
                    <VideoOff className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h1 className="font-display text-lg sm:text-xl font-semibold text-white">
                      Camera Unavailable
                    </h1>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-300">{cameraError}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Retry Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectMode('heart')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-zinc-100 transition-colors hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap shrink-0"
                  >
                    <Heart className="h-4 w-4 text-rose-400" aria-hidden="true" />
                    <span>Try 3D Heart</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
                    Interactive AI Hand Stage
                  </h1>
                  <p className="mt-2 text-sm sm:text-base leading-relaxed text-zinc-300">
                    Start your webcam to command atmospheric rain, a floating 3D heart, and dynamic
                    disco spotlights with two-hand gestures.
                  </p>
                </div>

                {/* Clean 3-gesture reference list using Lucide icons (zero emojis) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectMode('rain')}
                    className="flex items-center sm:flex-col sm:items-start gap-3 sm:gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-rose-400"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300">
                      <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Double Thumbs Down</div>
                      <div className="text-xs text-zinc-400">Cinematic Rain</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectMode('heart')}
                    className="flex items-center sm:flex-col sm:items-start gap-3 sm:gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-rose-400"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
                      <Heart className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Heart Hands</div>
                      <div className="text-xs text-zinc-400">Floating 3D Heart</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectMode('disco')}
                    className="flex items-center sm:flex-col sm:items-start gap-3 sm:gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-rose-400"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-fuchsia-500/15 text-fuchsia-300">
                      <Disc3 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Double Rock-On</div>
                      <div className="text-xs text-zinc-400">Dynamic Disco Lights</div>
                    </div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    disabled={cameraStatus === 'starting'}
                    className="inline-flex min-h-[46px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>{cameraStatus === 'starting' ? 'Initializing Camera...' : 'Start Camera'}</span>
                  </button>
                  <span className="text-xs text-zinc-400">
                    Camera feed stays clean and local in your browser.
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Quiet status hint when tracking warning occurs or when in manual Heart drag mode */}
      {trackingWarning && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4"
        >
          <div className="inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-zinc-950/88 px-3.5 py-2 text-xs text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{trackingWarning}</span>
          </div>
        </div>
      )}

      {controlMode === 'heart' && !dockCollapsed && (
        <div className="pointer-events-none fixed inset-x-0 top-[68px] z-20 flex justify-center px-4">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950/82 px-3 py-1.5 text-xs text-zinc-200 border border-white/10">
            <Heart className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden="true" />
            <span>Touch or drag anywhere to spread 3D hearts</span>
          </div>
        </div>
      )}

      {cameraStatus === 'active' &&
        trackingReady &&
        controlMode === 'auto' &&
        displayedGesture !== 'none' &&
        !dockCollapsed && (
        <div className="pointer-events-none fixed inset-x-0 top-[68px] z-20 flex justify-center px-4">
          <div className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-zinc-950/82 px-3 py-1.5 text-xs font-medium text-zinc-100">
            {displayedGesture === 'rain' && <CloudRain className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />}
            {displayedGesture === 'heart' && <Heart className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden="true" />}
            {displayedGesture === 'disco' && <Disc3 className="h-3.5 w-3.5 text-fuchsia-300 shrink-0" aria-hidden="true" />}
            <span>{meta.subtitle}</span>
          </div>
        </div>
      )}

      {/* Bottom collapsible unified control dock */}
      <GestureDock
        controlMode={controlMode}
        activeGesture={displayedGesture}
        collapsed={dockCollapsed}
        cameraActive={cameraStatus === 'active'}
        onSelectMode={handleSelectMode}
        onReset={handleReset}
        onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
      />
    </main>
  );
}
