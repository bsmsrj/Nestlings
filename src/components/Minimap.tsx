import React, { useState } from 'react';
import { CloseIcon, ExpandIcon } from './Icons';

export interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  habitatName: string;
  isSneaking: boolean;
  wildPetPositions?: Array<{ id: string; x: number; z: number; active: boolean; isFleeing: boolean }>;
  companionPos?: { x: number; z: number } | null;
  bushPositions?: Array<{ id: string; x: number; z: number; harvested: boolean }>;
  timeOfDay?: 'day' | 'sunset' | 'night' | 'dawn';
  onToggleTimeOfDay?: () => void;
}

export const Minimap: React.FC<MinimapProps> = ({
  playerX,
  playerZ,
  playerYaw,
  habitatName,
  isSneaking,
  wildPetPositions = [],
  companionPos = null,
  bushPositions = [],
  timeOfDay = 'day',
  onToggleTimeOfDay,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // Convert real world coords (X in [-30, 30], Z in [-30, 30]) to percentage (0..100)
  // -Z is North (top), +Z is South (bottom)
  const toMapPctX = (x: number) => Math.max(2, Math.min(98, ((x + 30) / 60) * 100));
  const toMapPctY = (z: number) => Math.max(2, Math.min(98, ((z + 30) / 60) * 100));

  const pX = toMapPctX(playerX);
  const pY = toMapPctY(playerZ);

  // Heading rotation in degrees for SVG arrow. Three.js yaw=0 points along +Z (South), Math.atan2(dx, dz)
  const headingDeg = (playerYaw * 180) / Math.PI + 180;

  // Real schematic world features scaled to 60x60m world bounds
  const buildingA = {
    x: toMapPctX(-6.2),
    y: toMapPctY(-15.2),
    w: (7.4 / 60) * 100,
    h: (9.4 / 60) * 100,
  };
  const ramp = {
    x: toMapPctX(0.6),
    y: toMapPctY(-11.2),
    w: (2.8 / 60) * 100,
    h: (6.6 / 60) * 100,
  };
  const buildingB = {
    x: toMapPctX(-19.2),
    y: toMapPctY(-15.2),
    w: (7.4 / 60) * 100,
    h: (18.4 / 60) * 100,
  };
  const buildingC = {
    x: toMapPctX(-29.8),
    y: toMapPctY(-15.2),
    w: (5.4 / 60) * 100,
    h: (18.4 / 60) * 100,
  };
  const parkLawn = {
    x: toMapPctX(2.8),
    y: toMapPctY(-18.0),
    w: (26.8 / 60) * 100,
    h: (24.5 / 60) * 100,
  };
  const parkMeadow = {
    x: toMapPctX(4.0),
    y: toMapPctY(12.5),
    w: (25.5 / 60) * 100,
    h: (14.0 / 60) * 100,
  };
  const pond = {
    cx: toMapPctX(15.2),
    cy: toMapPctY(-11.0),
    r: (3.3 / 60) * 100,
  };
  const street = {
    x: 0,
    y: toMapPctY(7.8),
    w: 100,
    h: (7.4 / 60) * 100,
  };
  const nestSpots = [
    { label: 'Nest 1', x: toMapPctX(8.5), y: toMapPctY(-1.0) },
    { label: 'Nest 2', x: toMapPctX(12.0), y: toMapPctY(-1.0) },
  ];

  return (
    <>
      {/* Compact Top-Left Minimap */}
      <div className="relative pointer-events-auto select-none">
        <button
          onClick={() => setIsExpanded(true)}
          className="group relative flex flex-col items-center justify-center p-1 rounded-2xl bg-[#0f0c1a]/85 hover:bg-[#141024]/95 border border-white/20 hover:border-amber-400/50 shadow-2xl backdrop-blur-md transition-all duration-150 active:scale-95"
          title="World Map (Click to expand)"
          aria-label="Expand world map"
        >
          {/* Circular/Rounded Radar Display */}
          <div className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden bg-[#181426] border border-white/10 shadow-inner">
            <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
              {/* Outer Ground Plaza */}
              <rect x="0" y="0" width="100" height="100" fill="#242033" />

              {/* Park Lawn */}
              <rect
                x={parkLawn.x}
                y={parkLawn.y}
                width={parkLawn.w}
                height={parkLawn.h}
                fill="#2d4a2a"
                rx="2"
              />

              {/* Park Meadow (South) */}
              <rect
                x={parkMeadow.x}
                y={parkMeadow.y}
                width={parkMeadow.w}
                height={parkMeadow.h}
                fill="#2d4a2a"
                rx="2"
              />

              {/* Pond */}
              <circle cx={pond.cx} cy={pond.cy} r={pond.r} fill="#1e3a8a" />

              {/* Street Road Strip */}
              <rect
                x={street.x}
                y={street.y}
                width={street.w}
                height={street.h}
                fill="#161420"
              />

              {/* Building C (West Brick Facade) */}
              <rect
                x={buildingC.x}
                y={buildingC.y}
                width={buildingC.w}
                height={buildingC.h}
                fill="#4a251b"
                stroke="#633123"
                strokeWidth="0.8"
                rx="1"
              />

              {/* Building B (Tall Brick Tower) */}
              <rect
                x={buildingB.x}
                y={buildingB.y}
                width={buildingB.w}
                height={buildingB.h}
                fill="#4a251b"
                stroke="#633123"
                strokeWidth="0.8"
                rx="1"
              />

              {/* Building A (Sunset Rooftop) */}
              <rect
                x={buildingA.x}
                y={buildingA.y}
                width={buildingA.w}
                height={buildingA.h}
                fill="#544334"
                stroke="#d97706"
                strokeWidth="1"
                rx="1"
              />

              {/* Wooden Ramp */}
              <rect
                x={ramp.x}
                y={ramp.y}
                width={ramp.w}
                height={ramp.h}
                fill="#78502f"
                stroke="#a16207"
                strokeWidth="0.6"
              />

              {/* In-world Nest Spots */}
              {nestSpots.map((n, idx) => (
                <circle
                  key={idx}
                  cx={n.x}
                  cy={n.y}
                  r="2.2"
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth="0.6"
                />
              ))}

              {/* Foraging Bushes */}
              {bushPositions.map((b) => {
                const bx = toMapPctX(b.x);
                const by = toMapPctY(b.z);
                return (
                  <circle
                    key={b.id}
                    cx={bx}
                    cy={by}
                    r="1.8"
                    fill={b.harvested ? '#4b5563' : '#10b981'}
                    stroke={b.harvested ? '#1f2937' : '#6ee7b7'}
                    strokeWidth="0.5"
                  />
                );
              })}

              {/* Active Companion Pet */}
              {companionPos && (
                <circle
                  cx={toMapPctX(companionPos.x)}
                  cy={toMapPctY(companionPos.z)}
                  r="2.2"
                  fill="#38bdf8"
                  stroke="#ffffff"
                  strokeWidth="0.6"
                />
              )}

              {/* Active Wild Pets */}
              {wildPetPositions.map((wp) => {
                if (!wp.active) return null;
                const wx = toMapPctX(wp.x);
                const wy = toMapPctY(wp.z);
                return (
                  <circle
                    key={wp.id}
                    cx={wx}
                    cy={wy}
                    r="2.5"
                    fill={wp.isFleeing ? '#f43f5e' : '#fbbf24'}
                    stroke="#ffffff"
                    strokeWidth="0.6"
                  />
                );
              })}

              {/* Current Player Marker with Heading Arrow */}
              <g transform={`translate(${pX}, ${pY}) rotate(${headingDeg})`}>
                {/* Soft pulse glow around player */}
                <circle
                  cx="0"
                  cy="0"
                  r="5.5"
                  fill={isSneaking ? '#10b981' : '#f59e0b'}
                  opacity="0.35"
                />
                {/* Player direction arrow */}
                <polygon
                  points="0,-4 3,3 0,1.5 -3,3"
                  fill={isSneaking ? '#34d399' : '#fbbf24'}
                  stroke="#ffffff"
                  strokeWidth="0.8"
                />
              </g>

              {/* Map grid lines */}
              <line x1="50" y1="0" x2="50" y2="100" stroke="#ffffff" strokeWidth="0.3" strokeDasharray="1 3" opacity="0.4" />
              <line x1="0" y1="50" x2="100" y2="50" stroke="#ffffff" strokeWidth="0.3" strokeDasharray="1 3" opacity="0.4" />
            </svg>

            {/* Expand badge */}
            <div className="absolute top-1 right-1 p-0.5 rounded bg-black/60 text-slate-300 group-hover:text-amber-300">
              <ExpandIcon className="w-2.5 h-2.5" />
            </div>
          </div>

          {/* Coordinate & Zone Subtext + Time of Day Toggle */}
          <div className="flex items-center justify-between gap-1.5 mt-1 px-1 text-[10px] font-mono tabular-nums text-slate-300 w-full">
            <span className="text-amber-300 font-semibold">{habitatName}</span>
            <span className="text-slate-400">
              {playerX.toFixed(0)}, {playerZ.toFixed(0)}
            </span>
          </div>
        </button>

        {onToggleTimeOfDay && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleTimeOfDay();
            }}
            className="mt-1 w-full py-1 px-2 rounded-xl bg-black/60 hover:bg-black/80 border border-white/10 hover:border-amber-400/40 text-[10px] font-bold text-amber-200 flex items-center justify-center gap-1 transition-colors cursor-pointer shadow-sm"
            title="Click to cycle Time of Day (Day / Sunset / Night / Dawn)"
          >
            <span>{timeOfDay === 'day' ? '☀️ Daylight' : timeOfDay === 'sunset' ? '🌇 Sunset' : timeOfDay === 'night' ? '🌙 Night' : '🌅 Dawn'}</span>
          </button>
        )}
      </div>

      {/* Expanded Detailed World Map Overlay */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded World Map"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-150 pointer-events-auto"
          onClick={() => setIsExpanded(false)}
        >
          <div
            className="relative w-full max-w-xl max-h-[92vh] flex flex-col bg-[#14111F] border border-amber-400/40 rounded-3xl shadow-2xl p-4 sm:p-6 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="text-xl">🗺️</span>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-amber-100 leading-tight">
                    City Block Map
                  </h2>
                  <p className="text-xs text-slate-400">
                    Current Zone: <strong className="text-amber-300">{habitatName}</strong> · Position:{' '}
                    <span className="font-mono text-emerald-300 font-bold tabular-nums">
                      X: {playerX.toFixed(1)}, Z: {playerZ.toFixed(1)}
                    </span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsExpanded(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
                aria-label="Close map"
                title="Close map (Esc)"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Map Canvas */}
            <div className="relative my-3 aspect-square max-h-[56vh] w-full mx-auto rounded-2xl overflow-hidden border border-white/15 bg-[#181426] shadow-inner">
              <svg viewBox="0 0 100 100" className="w-full h-full select-none">
                {/* Outer Plaza */}
                <rect x="0" y="0" width="100" height="100" fill="#242033" />

                {/* Grid */}
                <defs>
                  <pattern id="fullGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                    <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.5" />
                  </pattern>
                </defs>
                <rect width="100" height="100" fill="url(#fullGrid)" />

                {/* Park Lawn */}
                <rect
                  x={parkLawn.x}
                  y={parkLawn.y}
                  width={parkLawn.w}
                  height={parkLawn.h}
                  fill="#2d4a2a"
                  stroke="#3f6a34"
                  strokeWidth="0.6"
                  rx="3"
                />
                <text
                  x={parkLawn.x + parkLawn.w / 2}
                  y={parkLawn.y + 6}
                  textAnchor="middle"
                  fill="#86efac"
                  fontSize="3"
                  fontWeight="bold"
                >
                  Park Corner
                </text>

                {/* Park Meadow (South) */}
                <rect
                  x={parkMeadow.x}
                  y={parkMeadow.y}
                  width={parkMeadow.w}
                  height={parkMeadow.h}
                  fill="#2d4a2a"
                  stroke="#3f6a34"
                  strokeWidth="0.6"
                  rx="3"
                />
                <text
                  x={parkMeadow.x + parkMeadow.w / 2}
                  y={parkMeadow.y + 7}
                  textAnchor="middle"
                  fill="#86efac"
                  fontSize="2.4"
                  fontWeight="bold"
                >
                  Park Meadow
                </text>

                {/* Park Pond */}
                <circle cx={pond.cx} cy={pond.cy} r={pond.r} fill="#1e3a8a" stroke="#60a5fa" strokeWidth="0.6" />
                <text x={pond.cx} y={pond.cy + 1} textAnchor="middle" fill="#bfdbfe" fontSize="2.4">
                  Pond
                </text>

                {/* Street Strip */}
                <rect x={street.x} y={street.y} width={street.w} height={street.h} fill="#161420" />
                <text x="50" y={street.y + 4.5} textAnchor="middle" fill="#9ca3af" fontSize="2.8" letterSpacing="0.5">
                  Dusk City Street
                </text>

                {/* Building C (West Block) */}
                <rect
                  x={buildingC.x}
                  y={buildingC.y}
                  width={buildingC.w}
                  height={buildingC.h}
                  fill="#4a251b"
                  stroke="#7c2d12"
                  strokeWidth="0.8"
                  rx="2"
                />
                <text
                  x={buildingC.x + buildingC.w / 2}
                  y={buildingC.y + buildingC.h / 2}
                  textAnchor="middle"
                  fill="#fdba74"
                  fontSize="2.0"
                  fontWeight="bold"
                >
                  West Block
                </text>

                {/* Building B (Brick Tower) */}
                <rect
                  x={buildingB.x}
                  y={buildingB.y}
                  width={buildingB.w}
                  height={buildingB.h}
                  fill="#4a251b"
                  stroke="#7c2d12"
                  strokeWidth="0.8"
                  rx="2"
                />
                <text
                  x={buildingB.x + buildingB.w / 2}
                  y={buildingB.y + buildingB.h / 2}
                  textAnchor="middle"
                  fill="#fdba74"
                  fontSize="2.2"
                  fontWeight="bold"
                >
                  Brick Tower
                </text>

                {/* Alley labels */}
                <text x={toMapPctX(-9.0)} y={toMapPctY(-3.0)} textAnchor="middle" fill="#d1d5db" fontSize="2.2" fontStyle="italic">
                  Alley 1
                </text>
                <text x={toMapPctX(-21.8)} y={toMapPctY(-3.0)} textAnchor="middle" fill="#d1d5db" fontSize="2.2" fontStyle="italic">
                  Alley 2
                </text>

                {/* Building A (Sunset Rooftop) */}
                <rect
                  x={buildingA.x}
                  y={buildingA.y}
                  width={buildingA.w}
                  height={buildingA.h}
                  fill="#544334"
                  stroke="#f59e0b"
                  strokeWidth="0.8"
                  rx="2"
                />
                <text
                  x={buildingA.x + buildingA.w / 2}
                  y={buildingA.y + 4}
                  textAnchor="middle"
                  fill="#fef08a"
                  fontSize="2.4"
                  fontWeight="bold"
                >
                  Rooftop Ledge
                </text>

                {/* Wooden Ramp */}
                <rect
                  x={ramp.x}
                  y={ramp.y}
                  width={ramp.w}
                  height={ramp.h}
                  fill="#78502f"
                  stroke="#d97706"
                  strokeWidth="0.6"
                />
                <text
                  x={ramp.x + ramp.w / 2}
                  y={ramp.y + ramp.h / 2 + 0.8}
                  textAnchor="middle"
                  fill="#fed7aa"
                  fontSize="1.9"
                  transform={`rotate(-90 ${ramp.x + ramp.w / 2} ${ramp.y + ramp.h / 2})`}
                >
                  Ramp ↑
                </text>

                {/* Nest Spots */}
                {nestSpots.map((n, idx) => (
                  <g key={idx}>
                    <circle cx={n.x} cy={n.y} r="2.8" fill="#f59e0b" stroke="#ffffff" strokeWidth="0.6" />
                    <text x={n.x} y={n.y - 3.5} textAnchor="middle" fill="#fde68a" fontSize="2.2" fontWeight="bold">
                      🪺 {n.label}
                    </text>
                  </g>
                ))}

                {/* Active Wild Pets */}
                {wildPetPositions.map((wp) => {
                  if (!wp.active) return null;
                  const wx = toMapPctX(wp.x);
                  const wy = toMapPctY(wp.z);
                  return (
                    <g key={wp.id}>
                      <circle
                        cx={wx}
                        cy={wy}
                        r="3.2"
                        fill={wp.isFleeing ? '#f43f5e' : '#fbbf24'}
                        stroke="#ffffff"
                        strokeWidth="0.8"
                      />
                      <text x={wx} y={wy + 0.9} textAnchor="middle" fill="#0f172a" fontSize="2.2" fontWeight="bold">
                        {wp.isFleeing ? '!' : '★'}
                      </text>
                    </g>
                  );
                })}

                {/* Player Marker */}
                <g transform={`translate(${pX}, ${pY}) rotate(${headingDeg})`}>
                  <circle
                    cx="0"
                    cy="0"
                    r="6.5"
                    fill={isSneaking ? '#10b981' : '#f59e0b'}
                    opacity="0.4"
                    className="animate-pulse"
                  />
                  <polygon
                    points="0,-5 4,4 0,2 -4,4"
                    fill={isSneaking ? '#34d399' : '#fbbf24'}
                    stroke="#ffffff"
                    strokeWidth="1"
                  />
                </g>

                {/* Compass Rose */}
                <g transform="translate(90, 10)">
                  <circle cx="0" cy="0" r="6" fill="#0f172a" stroke="#ffffff" strokeWidth="0.5" opacity="0.8" />
                  <text x="0" y="-1.5" textAnchor="middle" fill="#ef4444" fontSize="3.2" fontWeight="bold">
                    N
                  </text>
                  <text x="0" y="4.5" textAnchor="middle" fill="#9ca3af" fontSize="2.5">
                    S
                  </text>
                </g>
              </svg>
            </div>

            {/* Map Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-slate-300">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-white inline-block" />
                  You
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                  Companion
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                  Forage Bush
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                  Wild Pets
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                  🪺 Nests (Park)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-[#544334] border border-amber-500 inline-block" />
                  Rooftop & Ramp
                </span>
              </div>
              <button
                onClick={() => setIsExpanded(false)}
                className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors ml-auto"
              >
                Close Map
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
