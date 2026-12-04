'use client';

import React from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Disc3,
  Hand,
  Heart,
  RotateCcw,
} from 'lucide-react';
import type { GestureType } from '@/lib/gestureTypes';

export type EffectControlMode = 'auto' | GestureType;

interface GestureDockProps {
  controlMode: EffectControlMode;
  activeGesture: GestureType;
  collapsed: boolean;
  cameraActive: boolean;
  onSelectMode: (mode: EffectControlMode) => void;
  onReset: () => void;
  onToggleCollapse: () => void;
}

const MODE_OPTIONS: Array<{
  id: EffectControlMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'auto', label: 'AI Tracking', shortLabel: 'AI Auto', icon: Hand },
  { id: 'rain', label: 'Rain', shortLabel: 'Rain', icon: CloudRain },
  { id: 'heart', label: '3D Heart', shortLabel: 'Heart', icon: Heart },
  { id: 'disco', label: 'Disco', shortLabel: 'Disco', icon: Disc3 },
];

export default function GestureDock({
  controlMode,
  activeGesture,
  collapsed,
  cameraActive,
  onSelectMode,
  onReset,
  onToggleCollapse,
}: GestureDockProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center pb-[max(0.75rem,env(safe-area-inset-bottom))] px-3">
      {/* Collapse / Expand toggle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show controls' : 'Hide controls'}
        className="pointer-events-auto mb-1.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-t-lg rounded-b-md border border-white/12 bg-zinc-950/85 px-3 py-1 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap shrink-0"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide</span>
          </>
        )}
      </button>

      {/* Main single-row responsive dock */}
      {!collapsed && (
        <nav
          aria-label="Effect controls"
          className="pointer-events-auto flex w-full max-w-xl items-center justify-between gap-1 rounded-2xl border border-white/14 bg-zinc-950/90 p-1.5 shadow-2xl"
        >
          <div className="flex flex-1 min-w-0 items-center gap-1">
            {MODE_OPTIONS.map((item) => {
              const Icon = item.icon;
              const isSelected = controlMode === item.id;
              const isLiveTriggered =
                controlMode === 'auto' && item.id !== 'auto' && activeGesture === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectMode(item.id)}
                  aria-pressed={isSelected}
                  className={`flex flex-1 min-w-0 min-h-[44px] items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-1.5 sm:px-3.5 py-2 text-[11px] sm:text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 ${
                    isSelected
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : isLiveTriggered
                        ? 'bg-rose-500/25 text-rose-100 border border-rose-400/40'
                        : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden truncate">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="h-6 w-px bg-white/12 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={onReset}
            aria-label="Reset effects"
            title={cameraActive ? 'Return to AI tracking and clear effect' : 'Clear active effect'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 whitespace-nowrap shrink-0"
          >
            {cameraActive ? (
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden md:inline">Reset</span>
          </button>
        </nav>
      )}
    </div>
  );
}
