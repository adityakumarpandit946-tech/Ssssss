/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  ChevronUp,
  Clapperboard,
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
import { GarageModal } from './components/GarageModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { StatusModal } from './components/StatusModal';
import { TitleLockup } from './components/TitleLockup';
import { HighwayEngine } from './game/HighwayEngine';
import {
  initPlaygamaBridge,
  sendGameReady,
  sendGameplayStart,
  sendGameplayStop,
  showInterstitialAd,
  showRewardedAd,
} from './game/playgama';
import { loadPersistentData, recordPlayerScore, savePersistentData } from './game/storage';
import {
  BIOME_CATALOG,
  BiomeId,
  CarSpec,
  CHECKPOINT_INTERVAL_M,
  EventPopupMessage,
  GameMode,
  GameOverSummary,
  GameScreen,
  getBiomeSpec,
  getCarSpec,
  getModeSpec,
  HudSnapshot,
  MODE_CATALOG,
  PersistentData,
  TIME_ATTACK_START,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  coins: 0,
  distanceMeters: 0,
  speedKmh: 0,
  nitroPercent: 100,
  nitroTimer: 0,
  nitroActive: false,
  nitroReady: true,
  combo: 0,
  braking: false,
  gassing: false,
  mode: 'oneway',
  biomeId: 'sunset',
  timeRemaining: TIME_ATTACK_START,
  nextCheckpointMeters: CHECKPOINT_INTERVAL_M,
  policeGap: 65,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HighwayEngine | null>(null);

  const [data, setData] = useState<PersistentData>(() => loadPersistentData());
  const dataRef = useRef<PersistentData>(data);
  dataRef.current = data;

  const [screen, setScreen] = useState<GameScreen>('home');
  const screenRef = useRef<GameScreen>('home');
  screenRef.current = screen;

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [soundOn, setSoundOn] = useState(true);
  const [previewCarId, setPreviewCarId] = useState(data.selectedCarId);
  const [garageMsg, setGarageMsg] = useState('');
  const [popup, setPopup] = useState<EventPopupMessage | null>(null);
  const [summary, setSummary] = useState<GameOverSummary | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [adLoading, setAdLoading] = useState(false);
  const [adToast, setAdToast] = useState<string | null>(null);

  const popupTimerRef = useRef<number | null>(null);
  const adToastTimerRef = useRef<number | null>(null);

  const commitData = useCallback((updater: (prev: PersistentData) => PersistentData) => {
    setData((prev) => {
      const next = updater(prev);
      dataRef.current = next;
      savePersistentData(next);
      return next;
    });
  }, []);

  // Initialize isolated 3D engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    void initPlaygamaBridge();

    const engine = new HighwayEngine(
      container,
      dataRef.current.selectedCarId,
      dataRef.current.selectedMode,
      dataRef.current.selectedBiome,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onEventPopup: (msg) => {
          setPopup(msg);
          if (popupTimerRef.current) {
            window.clearTimeout(popupTimerRef.current);
          }
          popupTimerRef.current = window.setTimeout(() => {
            setPopup(null);
          }, 880);
        },
        onRunEnd: ({ score, coinsEarned, distanceMeters, nearMisses, mode, biomeId, endReason }) => {
          const current = dataRef.current;
          const isNewBest = score > current.bestScore;
          const nextBest = Math.max(current.bestScore, score);
          const nextCoins = current.totalCoins + coinsEarned;
          const { nextLeaderboard, rank } = recordPlayerScore(
            current.leaderboard,
            current.playerName,
            score
          );

          const nextData: PersistentData = {
            ...current,
            bestScore: nextBest,
            totalCoins: nextCoins,
            leaderboard: nextLeaderboard,
          };
          dataRef.current = nextData;
          savePersistentData(nextData);
          setData(nextData);

          setSummary({
            score,
            coinsEarned,
            totalCoins: nextCoins,
            bestScore: nextBest,
            isNewBest,
            distanceMeters,
            nearMisses,
            rank,
            mode,
            biomeId,
            endReason,
          });
          sendGameplayStop();
          showInterstitialAd();
          setScreen('gameover');
        },
        onWebglFallback: () => {
          setWebglUnavailable(true);
        },
      }
    );

    engineRef.current = engine;
    sendGameReady();

    return () => {
      if (popupTimerRef.current) {
        window.clearTimeout(popupTimerRef.current);
      }
      if (adToastTimerRef.current) {
        window.clearTimeout(adToastTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const startRace = useCallback(() => {
    setPopup(null);
    setSummary(null);
    setScreen('playing');
    setHud(INITIAL_HUD);
    sendGameplayStart();
    engineRef.current?.startRace();
  }, []);

  const goHome = useCallback(() => {
    setPopup(null);
    setGarageMsg('');
    setPreviewCarId(dataRef.current.selectedCarId);
    sendGameplayStop();
    setScreen('home');
    engineRef.current?.setScreen('home');
  }, []);

  const openGarage = useCallback(() => {
    engineRef.current?.unlockAudio();
    setGarageMsg('');
    setPreviewCarId(dataRef.current.selectedCarId);
    setScreen('garage');
    engineRef.current?.setScreen('garage');
  }, []);

  const openLeaderboard = useCallback(() => {
    engineRef.current?.unlockAudio();
    setScreen('leaderboard');
    engineRef.current?.setScreen('leaderboard');
  }, []);

  const togglePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const isPaused = engine.togglePause();
    if (isPaused) sendGameplayStop();
    else sendGameplayStart();
    setScreen(isPaused ? 'paused' : 'playing');
  }, []);

  // Start race on Enter / Space from Home screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (screenRef.current === 'home' && (e.key === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startRace();
      } else if (
        screenRef.current === 'paused' &&
        (e.key === 'Enter' || e.key === 'Escape' || e.key === 'p' || e.key === 'P')
      ) {
        e.preventDefault();
        togglePause();
      } else if (screenRef.current === 'gameover' && e.key === 'Enter') {
        e.preventDefault();
        startRace();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [startRace, togglePause]);

  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      engineRef.current?.setSoundEnabled(next);
      return next;
    });
  }, []);

  const handleSelectMode = useCallback(
    (mode: GameMode) => {
      engineRef.current?.unlockAudio();
      commitData((prev) => ({ ...prev, selectedMode: mode }));
      engineRef.current?.setMode(mode);
    },
    [commitData]
  );

  const handleSelectBiome = useCallback(
    (biomeId: BiomeId) => {
      engineRef.current?.unlockAudio();
      commitData((prev) => ({ ...prev, selectedBiome: biomeId }));
      engineRef.current?.setBiome(biomeId);
    },
    [commitData]
  );

  const handleWatchAd = useCallback(() => {
    if (adLoading) return;
    engineRef.current?.unlockAudio();
    setAdLoading(true);

    const showToast = (msg: string) => {
      setAdToast(msg);
      if (adToastTimerRef.current) {
        window.clearTimeout(adToastTimerRef.current);
      }
      adToastTimerRef.current = window.setTimeout(() => {
        setAdToast(null);
      }, 2800);
    };

    showRewardedAd(
      () => {
        const updatedTotal = dataRef.current.totalCoins + 10000;
        commitData((prev) => ({ ...prev, totalCoins: prev.totalCoins + 10000 }));
        engineRef.current?.playCoinChime();
        setGarageMsg('+10,000 coins added!');
        showToast(`+10,000 Coins Added · Total: ${updatedTotal.toLocaleString()}`);
      },
      (rewarded) => {
        setAdLoading(false);
        if (!rewarded) {
          showToast('Ad closed before reward.');
        }
      }
    );
  }, [adLoading, commitData]);

  const handleNameChange = useCallback(
    (value: string) => {
      const clean = value.slice(0, 16);
      commitData((prev) => ({ ...prev, playerName: clean || 'Driver' }));
    },
    [commitData]
  );

  const handlePreviewCar = useCallback((car: CarSpec) => {
    setPreviewCarId(car.id);
    setGarageMsg(`Previewing ${car.name}`);
    engineRef.current?.previewCar(car.id);
  }, []);

  const handleGarageAction = useCallback(
    (car: CarSpec) => {
      engineRef.current?.unlockAudio();
      const current = dataRef.current;
      const isUnlocked = current.unlockedCars.includes(car.id);
      setPreviewCarId(car.id);

      if (isUnlocked) {
        commitData((prev) => ({ ...prev, selectedCarId: car.id }));
        engineRef.current?.setSelectedCar(car.id);
        setGarageMsg(`${car.name} equipped.`);
      } else if (current.totalCoins >= car.price) {
        commitData((prev) => ({
          ...prev,
          totalCoins: prev.totalCoins - car.price,
          unlockedCars: [...prev.unlockedCars, car.id],
          selectedCarId: car.id,
        }));
        engineRef.current?.setSelectedCar(car.id);
        engineRef.current?.playCoinChime();
        setGarageMsg(`Unlocked and equipped ${car.name}.`);
      } else {
        engineRef.current?.previewCar(car.id);
        setGarageMsg(`Need ${(car.price - current.totalCoins).toLocaleString()} more coins.`);
      }
    },
    [commitData]
  );

  const equippedCar = getCarSpec(data.selectedCarId);

  const popupToneClass =
    popup?.tone === 'emerald'
      ? 'bg-emerald-400 text-slate-950'
      : popup?.tone === 'cyan'
        ? 'bg-sky-400 text-slate-950'
        : popup?.tone === 'rose'
          ? 'bg-rose-500 text-white'
          : 'bg-amber-400 text-slate-950';

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-[#0b1120]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle atmospheric vignette */}
      <div className="fixed inset-0 pointer-events-none z-10 vignette-layer" />

      {/* Fallback if WebGL unavailable */}
      {webglUnavailable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0b1120] text-center">
          <div className="hud-surface-strong max-w-sm rounded-2xl p-6">
            <h1 className="font-display text-2xl font-bold text-amber-300">WebGL Unavailable</h1>
            <p className="text-sm text-slate-300 mt-2">
              Highway Racer 3D requires WebGL graphics support. Please enable hardware acceleration or try a modern browser.
            </p>
          </div>
        </div>
      )}

      {/* Floating event popup (Near Miss / Coin / Nitro) */}
      {popup && screen === 'playing' && (
        <div
          key={popup.id}
          className={`event-pop fixed top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-lg font-display font-bold italic text-sm tracking-wide shadow-xl ${popupToneClass}`}
        >
          {popup.text}
        </div>
      )}

      {/* Braking / Gas active badge */}
      {screen === 'playing' && hud.braking && (
        <div className="fixed top-20 right-4 z-30 pointer-events-none px-3 py-1 rounded-md bg-red-600/95 border border-red-200/70 font-display text-xs font-bold text-white tracking-wider">
          BRAKING
        </div>
      )}
      {screen === 'playing' && !hud.braking && hud.gassing && (
        <div className="fixed top-20 right-4 z-30 pointer-events-none px-3 py-1 rounded-md bg-emerald-600/95 border border-emerald-200/70 font-display text-xs font-bold text-white tracking-wider">
          FULL GAS
        </div>
      )}

      {/* HOME / TITLE SCREEN */}
      {screen === 'home' && (
        <div className="fixed inset-0 z-20 p-4 sm:p-6 flex flex-col justify-between pointer-events-none">
          {/* Top row: Title lockup & equipped car | Coins, Sound, Driver */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <TitleLockup />
              <div className="flex items-center gap-2 text-xs text-slate-200/90 pl-1 font-medium">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-sm border border-white/50"
                  style={{ backgroundColor: equippedCar.color }}
                />
                <span>{equippedCar.name}</span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="text-amber-300 tabular-nums">
                  Best {data.bestScore.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2 pointer-events-auto">
              <div className="flex items-center gap-2">
                <div className="hud-surface rounded-lg px-3 py-1.5 flex items-center gap-1.5 font-display font-bold text-amber-300 text-sm tabular-nums">
                  <Coins className="w-4 h-4" />
                  <span>{data.totalCoins.toLocaleString()}</span>
                </div>
                <button
                  type="button"
                  onClick={toggleSound}
                  className="hud-surface w-9 h-9 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
                  title={soundOn ? 'Mute sound' : 'Unmute sound'}
                >
                  {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                </button>
              </div>

              <label className="hud-surface rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
                <span className="text-slate-400 font-semibold">Driver</span>
                <input
                  type="text"
                  maxLength={16}
                  defaultValue={data.playerName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Your name"
                  className="w-24 sm:w-28 bg-transparent text-white font-semibold outline-none text-right placeholder:text-slate-500"
                />
              </label>

              <button
                type="button"
                onClick={handleWatchAd}
                disabled={adLoading}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-65 disabled:cursor-not-allowed border border-amber-200/75 text-slate-950 font-display font-bold text-xs tracking-wide flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums"
              >
                <Clapperboard className="w-3.5 h-3.5" />
                {adLoading ? 'Loading Ad...' : 'Watch Ad · +10,000'}
              </button>
            </div>
          </div>

          {/* Bottom floating dock (center stays completely open to view orbiting 3D car & biome) */}
          <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2 pointer-events-auto mb-1 sm:mb-2">
            {/* Compact Mode & Biome selectors */}
            <div className="w-full hud-surface rounded-xl p-2 flex flex-col gap-2">
              <div className="grid grid-cols-4 gap-1" role="group" aria-label="Game mode">
                {MODE_CATALOG.map((m) => {
                  const active = data.selectedMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMode(m.id)}
                      className={`py-1.5 px-1 rounded-lg text-[11px] font-display font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-4 gap-1" role="group" aria-label="Biome">
                {BIOME_CATALOG.map((b) => {
                  const active = data.selectedBiome === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => handleSelectBiome(b.id)}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white/18 text-white ring-1 ring-white/40'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-white/40 shrink-0"
                        style={{ background: `linear-gradient(135deg, ${b.swatch}, ${b.accent})` }}
                      />
                      {b.label}
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] text-slate-300 text-center">
                {getModeSpec(data.selectedMode).shortDesc} · {getBiomeSpec(data.selectedBiome).label}
              </div>
            </div>

            <button
              type="button"
              onClick={startRace}
              className="play-cta w-full py-3.5 rounded-xl font-display font-bold italic text-2xl text-slate-950 tracking-widest uppercase flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-6 h-6 fill-current" />
              Play
            </button>

            <div className="grid grid-cols-2 gap-2.5 w-full">
              <button
                type="button"
                onClick={openGarage}
                className="hud-surface py-2.5 rounded-xl text-white hover:bg-white/10 font-display font-bold text-sm tracking-wide uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Car className="w-4 h-4 text-sky-300" />
                Garage
              </button>
              <button
                type="button"
                onClick={openLeaderboard}
                className="hud-surface py-2.5 rounded-xl text-amber-200 hover:bg-white/10 font-display font-bold text-sm tracking-wide uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                Top 100
              </button>
            </div>

            <div className="text-[11px] text-slate-200/80 tracking-wide text-center pt-0.5">
              A/D Steer · W Gas · S Brake · Space Nitro · Esc Pause
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD (low-occlusion perimeter clusters) */}
      {(screen === 'playing' || screen === 'paused') && (
        <>
          <div className="fixed top-0 left-0 right-0 z-20 p-3 sm:p-4 flex items-start justify-between gap-2 pointer-events-none">
            {/* Top-left score & coins */}
            <div className="hud-surface rounded-xl px-3.5 py-2 text-white">
              <div className="flex items-center gap-4 font-display font-bold text-sm sm:text-base tabular-nums">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Trophy className="w-4 h-4" />
                  {hud.score.toLocaleString()}
                </span>
                <span className="flex items-center gap-1.5 text-yellow-300">
                  <Coins className="w-4 h-4" />
                  {hud.coins.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-300 mt-0.5 tabular-nums">
                <span>{hud.distanceMeters.toLocaleString()} m</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-200">{getModeSpec(hud.mode).label}</span>
                {hud.combo > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-display font-bold text-pink-400">x{hud.combo} Combo</span>
                  </>
                )}
              </div>
              {hud.mode === 'timeattack' && (
                <div className="flex items-center gap-2 text-[11px] mt-1 font-display font-bold tabular-nums">
                  <span className={hud.timeRemaining <= 10 ? 'text-rose-400' : 'text-sky-300'}>
                    TIME {hud.timeRemaining.toFixed(1)}s
                  </span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-amber-300">GATE {hud.nextCheckpointMeters} m</span>
                </div>
              )}
              {hud.mode === 'police' && (
                <div className="mt-1">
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
                <div className="text-[10px] font-display font-bold text-amber-300 mt-1">
                  LEFT LANE ONCOMING · 2X NEAR MISS
                </div>
              )}
            </div>

            {/* Top-center speedometer & nitro bar */}
            <div className="hud-surface rounded-xl px-4 py-1.5 text-center min-w-[144px] sm:min-w-[176px]">
              <div className="font-display font-bold leading-none tabular-nums">
                <span className="text-xl sm:text-2xl text-sky-300">{hud.speedKmh}</span>
                <span className="text-[10px] text-slate-300 ml-1">KM/H</span>
              </div>
              <div className="flex items-center justify-between text-[10px] font-display font-semibold mt-1 tabular-nums">
                <span className={hud.nitroActive ? 'text-sky-300' : hud.nitroReady ? 'text-amber-300' : 'text-slate-400'}>
                  {hud.nitroActive
                    ? `NITRO ${hud.nitroTimer.toFixed(1)}s`
                    : hud.nitroReady
                      ? 'NITRO READY'
                      : `CHARGING ${Math.floor(hud.nitroPercent)}%`}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.nitroActive
                      ? 'bg-gradient-to-r from-sky-400 to-cyan-200'
                      : 'bg-gradient-to-r from-amber-400 to-orange-500'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.nitroPercent))}%` }}
                />
              </div>
            </div>

            {/* Top-right compact utility buttons */}
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={toggleSound}
                className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
              >
                {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              </button>
              <button
                type="button"
                onClick={togglePause}
                className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label={screen === 'paused' ? 'Resume race' : 'Pause race'}
              >
                {screen === 'paused' ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={startRace}
                className="hud-surface w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Restart race"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bottom touch controls */}
          {screen === 'playing' && (
            <div className="fixed bottom-0 left-0 right-0 z-20 p-3 sm:p-5 flex items-end justify-between pointer-events-none">
              <div className="flex items-center gap-2.5 pointer-events-auto">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    engineRef.current?.shiftLane(-1);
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
                    engineRef.current?.shiftLane(1);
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
                    engineRef.current?.setBraking(true);
                  }}
                  onPointerUp={() => engineRef.current?.setBraking(false)}
                  onPointerLeave={() => engineRef.current?.setBraking(false)}
                  onPointerCancel={() => engineRef.current?.setBraking(false)}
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
                    engineRef.current?.setGassing(true);
                  }}
                  onPointerUp={() => engineRef.current?.setGassing(false)}
                  onPointerLeave={() => engineRef.current?.setGassing(false)}
                  onPointerCancel={() => engineRef.current?.setGassing(false)}
                  className={`ctrl-pad ctrl-gas w-15 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl flex flex-col items-center justify-center cursor-pointer ${
                    hud.gassing ? 'is-active' : ''
                  }`}
                  aria-label="Gas"
                >
                  <ChevronUp className="w-6 h-6" />
                  <span className="font-display text-[10px] font-bold tracking-wider">
                    GAS
                  </span>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    engineRef.current?.triggerNitro();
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
      )}

      {/* GARAGE DRAWER (keeps orbiting 3D car visible beside it on desktop) */}
      {screen === 'garage' && (
        <GarageModal
          totalCoins={data.totalCoins}
          unlockedCars={data.unlockedCars}
          selectedCarId={data.selectedCarId}
          previewCarId={previewCarId}
          statusMessage={garageMsg}
          adLoading={adLoading}
          onBack={goHome}
          onPreview={handlePreviewCar}
          onAction={handleGarageAction}
          onWatchAd={handleWatchAd}
        />
      )}

      {/* Rewarded Ad toast */}
      {adToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 py-2 rounded-lg hud-surface-strong border border-amber-300/60 text-amber-300 font-display font-bold text-xs sm:text-sm tracking-wide shadow-2xl whitespace-nowrap tabular-nums">
          {adToast}
        </div>
      )}

      {/* LEADERBOARD MODAL */}
      {screen === 'leaderboard' && (
        <LeaderboardModal
          entries={data.leaderboard}
          playerName={data.playerName}
          onBack={goHome}
        />
      )}

      {/* PAUSE / GAME OVER MODAL */}
      {(screen === 'paused' || screen === 'gameover') && (
        <StatusModal
          mode={screen}
          summary={summary}
          onPrimary={screen === 'paused' ? togglePause : startRace}
          onHome={goHome}
          onLeaderboard={openLeaderboard}
        />
      )}
    </div>
  );
}
