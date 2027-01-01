/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Car, Clapperboard, Coins, Play, Trophy, Volume2, VolumeX } from 'lucide-react';
import { GarageModal } from './components/GarageModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { RaceHud } from './components/RaceHud';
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
  COLOR_GRADE_CATALOG,
  ColorGradePreset,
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
  gear: 1,
  playerX: 0,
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
  trafficBlips: [],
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
      dataRef.current.selectedGrade,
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

  const handleSelectGrade = useCallback(
    (grade: ColorGradePreset) => {
      engineRef.current?.unlockAudio();
      commitData((prev) => ({ ...prev, selectedGrade: grade }));
      engineRef.current?.setColorGrade(grade);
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

              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Colour grade">
                {COLOR_GRADE_CATALOG.map((g) => {
                  const active = data.selectedGrade === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelectGrade(g.id)}
                      className={`py-1 px-1 rounded-md text-[10px] font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-sky-400/90 text-slate-950 font-bold'
                          : 'bg-white/[0.03] text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {g.label}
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

      {/* ACTIVE PLAYING HUD (tachometer, live 3-lane radar, nitro vignette & touch controls) */}
      {(screen === 'playing' || screen === 'paused') && (
        <RaceHud
          hud={hud}
          screen={screen}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onTogglePause={togglePause}
          onRestart={startRace}
          onShiftLane={(dir) => engineRef.current?.shiftLane(dir)}
          onBrake={(active) => engineRef.current?.setBraking(active)}
          onGas={(active) => engineRef.current?.setGassing(active)}
          onNitro={() => engineRef.current?.triggerNitro()}
        />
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
