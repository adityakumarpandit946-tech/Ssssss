import {
  ArrowLeft,
  ArrowRight,
  ChevronUp,
  Coins,
  Octagon,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GameScreen, getModeSpec, HudSnapshot } from '../game/types';

interface RaceHudProps {
  hud: HudSnapshot;
  screen: Extract<GameScreen, 'playing' | 'paused'>;
  soundOn: boolean;
  onToggleSound: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onShiftLane: (dir: -1 | 1) => void;
  onBrake: (active: boolean) => void;
  onGas: (active: boolean) => void;
  onNitro: () => void;
}

export function RaceHud({
  hud,
  screen,
  soundOn,
  onToggleSound,
  onTogglePause,
  onRestart,
  onShiftLane,
  onBrake,
  onGas,
  onNitro,
}: RaceHudProps) {
  // Smooth SVG arc tachometer math (220° sweep from 160° to 380°)
  const maxSpeedRef = 285;
  const speedFrac = Math.max(0, Math.min(1, hud.speedKmh / maxSpeedRef));
  const arcRadius = 38;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const sweepFrac = 0.62; // ~223°
  const totalArcLen = arcCircumference * sweepFrac;
  const activeArcLen = totalArcLen * speedFrac;

  const gaugeColor = hud.nitroActive
    ? '#38bdf8'
    : speedFrac > 0.8
      ? '#f43f5e'
      : speedFrac > 0.55
        ? '#f59e0b'
        : '#22d3ee';

  const playerRadarX = 50 + Math.max(-1, Math.min(1, hud.playerX / 2.7)) * 31;

  return (
    <>
      {/* Subtle Nitro speed edge glow (zero backdrop-filter) */}
      {screen === 'playing' && hud.nitroActive && (
        <div className="fixed inset-0 pointer-events-none z-10 nitro-speed-vignette" />
      )}

      {/* Top Perimeter Telemetry Bar */}
      <div className="fixed top-0 left-0 right-0 z-20 p-2.5 sm:p-4 flex items-start justify-between gap-2 pointer-events-none">
        {/* Top-Left: Score, Coins, Distance, Combo & Mode status */}
        <div className="hud-surface rounded-xl px-3 sm:px-3.5 py-2 text-white min-w-[148px] sm:min-w-[192px]">
          <div className="flex items-center gap-3 sm:gap-4 font-display font-bold text-sm sm:text-base tabular-nums">
            <span className="flex items-center gap-1.5 text-amber-300">
              <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              {hud.score.toLocaleString()}
            </span>
            <span className="flex items-center gap-1.5 text-yellow-300">
              <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              {hud.coins.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-300 mt-0.5 tabular-nums">
            <span className="font-semibold text-white">{hud.distanceMeters.toLocaleString()} m</span>
            <span aria-hidden="true" className="text-slate-500">
              ·
            </span>
            <span className="text-slate-300 truncate">{getModeSpec(hud.mode).label}</span>
          </div>

          {hud.combo > 0 && (
            <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-pink-500/20 border border-pink-400/50 font-display font-bold text-[10px] text-pink-300 tracking-wider tabular-nums">
              NEAR MISS ×{hud.combo}
            </div>
          )}

          {hud.mode === 'timeattack' && (
            <div className="flex items-center gap-2 text-[11px] mt-1 font-display font-bold tabular-nums">
              <span className={hud.timeRemaining <= 10 ? 'text-rose-400' : 'text-sky-300'}>
                {hud.timeRemaining.toFixed(1)}s
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span className="text-amber-300">GATE {hud.nextCheckpointMeters} m</span>
            </div>
          )}

          {hud.mode === 'police' && (
            <div className="mt-1.5">
              <div className="flex items-center justify-between text-[10px] font-display font-bold tabular-nums">
                <span className={hud.policeGap < 28 ? 'text-rose-400' : 'text-sky-300'}>
                  {hud.policeGap < 28 ? 'POLICE CLOSING' : 'PURSUIT GAP'}
                </span>
                <span className="text-slate-200">{Math.round(hud.policeGap)}%</span>
              </div>
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.policeGap < 28 ? 'bg-rose-500' : 'bg-sky-400'
                  }`}
                  style={{ width: `${hud.policeGap}%` }}
                />
              </div>
            </div>
          )}

          {hud.mode === 'twoway' && (
            <div className="text-[10px] font-display font-bold text-rose-300 mt-1 tracking-wide">
              LEFT ONCOMING · 2× BONUS
            </div>
          )}
        </div>

        {/* Top-Center: Arc Tachometer, Digital Speedometer, Gear & Nitro Bar */}
        <div className="hud-surface rounded-2xl px-3 sm:px-4 pt-1.5 pb-2 flex flex-col items-center min-w-[138px] sm:min-w-[172px]">
          <div className="relative w-[96px] h-[54px] sm:w-[114px] sm:h-[62px] flex items-end justify-center">
            <svg
              viewBox="0 0 100 62"
              className="absolute inset-0 w-full h-full overflow-visible"
              aria-hidden="true"
            >
              {/* Background Track Arc */}
              <circle
                cx="50"
                cy="50"
                r={arcRadius}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${totalArcLen} ${arcCircumference}`}
                transform="rotate(158 50 50)"
              />
              {/* Active RPM/Speed Arc */}
              <circle
                cx="50"
                cy="50"
                r={arcRadius}
                fill="none"
                stroke={gaugeColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${activeArcLen} ${arcCircumference}`}
                transform="rotate(158 50 50)"
              />
              {/* Redline Tick Marker */}
              <line
                x1="82"
                y1="26"
                x2="88"
                y2="21"
                stroke="#f43f5e"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center leading-none pb-0.5 tabular-nums">
              <span className="font-display font-bold text-xl sm:text-2xl text-white tracking-tight">
                {hud.speedKmh}
              </span>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[9px] font-display font-bold text-slate-400 tracking-wider">
                  KM/H
                </span>
                <span className="px-1 py-[1px] rounded bg-amber-400/20 border border-amber-300/45 text-[9px] font-display font-bold text-amber-300">
                  G{hud.gear}
                </span>
              </div>
            </div>
          </div>

          {/* Segmented Nitro Charge Bar */}
          <div className="w-full mt-1">
            <div className="flex items-center justify-between text-[9px] font-display font-bold tracking-wider tabular-nums">
              <span
                className={
                  hud.nitroActive
                    ? 'text-sky-300'
                    : hud.nitroReady
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }
              >
                {hud.nitroActive
                  ? `NITRO ${hud.nitroTimer.toFixed(1)}s`
                  : hud.nitroReady
                    ? 'NITRO READY'
                    : 'NITRO'}
              </span>
              <span className="text-slate-300">{Math.floor(hud.nitroPercent)}%</span>
            </div>
            <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden mt-0.5">
              <div
                className={`h-full transition-[width] duration-75 ${
                  hud.nitroActive
                    ? 'bg-gradient-to-r from-sky-400 to-cyan-200'
                    : hud.nitroReady
                      ? 'bg-gradient-to-r from-amber-300 to-orange-500'
                      : 'bg-gradient-to-r from-amber-500/80 to-orange-600/80'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hud.nitroPercent))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Top-Right: Utility Controls + Compact 3-Lane Traffic Radar */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onToggleSound}
              className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={screen === 'paused' ? 'Resume race' : 'Pause race'}
            >
              {screen === 'paused' ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Restart race"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Live 3-Lane Highway Proximity Radar (hidden on extra-tiny phones vertically to protect road view) */}
          <div className="hidden sm:flex flex-col items-center hud-surface rounded-xl px-2 py-1.5 w-[78px]">
            <span className="text-[8px] font-display font-bold tracking-widest text-slate-400 mb-1">
              RADAR
            </span>
            <div className="relative w-full h-[78px] rounded-md bg-slate-950/90 border border-white/10 overflow-hidden">
              {/* Lane guide dashes */}
              <div
                className={`absolute top-0 bottom-0 left-[33.3%] w-px ${
                  hud.mode === 'twoway'
                    ? 'bg-rose-500/70'
                    : 'border-l border-dashed border-white/20'
                }`}
              />
              <div className="absolute top-0 bottom-0 left-[66.6%] border-l border-dashed border-white/20" />

              {/* Traffic vehicle blips */}
              {hud.trafficBlips.map((blip, idx) => {
                const bx = 50 + blip.lane * 31;
                const by = (1 - blip.zNorm) * 86;
                return (
                  <div
                    key={idx}
                    className={`absolute -translate-x-1/2 rounded-[2px] ${
                      blip.oncoming
                        ? 'bg-rose-500'
                        : blip.isTruck
                          ? 'bg-amber-400'
                          : 'bg-slate-200'
                    }`}
                    style={{
                      left: `${bx}%`,
                      top: `${by}%`,
                      width: blip.isTruck ? '8px' : '6px',
                      height: blip.isTruck ? '11px' : '7px',
                    }}
                  />
                );
              })}

              {/* Player vehicle marker */}
              <div
                className="absolute bottom-1.5 -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[9px] border-b-sky-400"
                style={{ left: `${playerRadarX}%` }}
              />
            </div>
          </div>

          {screen === 'playing' && hud.braking && (
            <div className="px-2.5 py-1 rounded-md bg-red-600/95 border border-red-200/70 font-display text-[10px] font-bold text-white tracking-wider">
              BRAKING
            </div>
          )}
          {screen === 'playing' && !hud.braking && hud.gassing && (
            <div className="px-2.5 py-1 rounded-md bg-emerald-600/95 border border-emerald-200/70 font-display text-[10px] font-bold text-white tracking-wider">
              FULL GAS
            </div>
          )}
        </div>
      </div>

      {/* Bottom Ergonomic Touch Controls */}
      {screen === 'playing' && (
        <div className="fixed bottom-0 left-0 right-0 z-20 p-3 sm:p-5 flex items-end justify-between pointer-events-none">
          <div className="flex items-center gap-2.5 pointer-events-auto">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onShiftLane(-1);
              }}
              className="ctrl-pad w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer"
              aria-label="Steer left"
            >
              <ArrowLeft className="w-6 h-6" />
              <span className="font-display text-[10px] font-bold tracking-wider opacity-85 mt-0.5">
                LEFT
              </span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onShiftLane(1);
              }}
              className="ctrl-pad w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer"
              aria-label="Steer right"
            >
              <ArrowRight className="w-6 h-6" />
              <span className="font-display text-[10px] font-bold tracking-wider opacity-85 mt-0.5">
                RIGHT
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 pointer-events-auto">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onBrake(true);
              }}
              onPointerUp={() => onBrake(false)}
              onPointerLeave={() => onBrake(false)}
              onPointerCancel={() => onBrake(false)}
              className={`ctrl-pad ctrl-brake w-15 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer ${
                hud.braking ? 'is-active' : ''
              }`}
              aria-label="Brake"
            >
              <Octagon className="w-5 h-5" />
              <span className="font-display text-[10px] font-bold tracking-wider mt-0.5">
                BRAKE
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onGas(true);
              }}
              onPointerUp={() => onGas(false)}
              onPointerLeave={() => onGas(false)}
              onPointerCancel={() => onGas(false)}
              className={`ctrl-pad ctrl-gas w-15 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer ${
                hud.gassing ? 'is-active' : ''
              }`}
              aria-label="Gas"
            >
              <ChevronUp className="w-6 h-6" />
              <span className="font-display text-[10px] font-bold tracking-wider">GAS</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onNitro();
              }}
              className={`ctrl-pad ctrl-nitro w-15 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer ${
                !hud.nitroReady && !hud.nitroActive ? 'is-disabled' : ''
              }`}
              aria-label="Activate nitro boost"
            >
              <Zap className="w-5 h-5 fill-current" />
              <span className="font-display text-[10px] font-bold tracking-wide mt-0.5 tabular-nums">
                {hud.nitroActive
                  ? `${hud.nitroTimer.toFixed(1)}s`
                  : hud.nitroReady
                    ? '10.0s'
                    : `${Math.floor(hud.nitroPercent)}%`}
              </span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
