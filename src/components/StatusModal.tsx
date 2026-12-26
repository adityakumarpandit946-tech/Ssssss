import { Home, Play, RotateCcw, Trophy } from 'lucide-react';
import { GameOverSummary, getBiomeSpec, getModeSpec } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'gameover';
  summary: GameOverSummary | null;
  onPrimary: () => void;
  onHome: () => void;
  onLeaderboard: () => void;
}

export function StatusModal({
  mode,
  summary,
  onPrimary,
  onHome,
  onLeaderboard,
}: StatusModalProps) {
  const isGameOver = mode === 'gameover' && summary !== null;

  const heading = !isGameOver
    ? 'Paused'
    : summary.endReason === 'busted'
      ? 'Busted'
      : summary.endReason === 'timeup'
        ? 'Time Up'
        : 'Game Over';

  const kicker = !isGameOver
    ? 'Race Paused'
    : summary.isNewBest
      ? 'New Best Score'
      : summary.endReason === 'busted'
        ? 'Caught by Police'
        : summary.endReason === 'timeup'
          ? 'Clock Expired'
          : 'Race Finished';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/60">
      <div className="hud-surface-strong w-full max-w-sm rounded-2xl p-6 text-center text-slate-100">
        <div
          className={`text-xs font-display font-semibold tracking-widest uppercase ${
            isGameOver && summary.endReason === 'busted'
              ? 'text-rose-400'
              : isGameOver && summary.endReason === 'timeup'
                ? 'text-sky-300'
                : 'text-amber-300'
          }`}
        >
          {kicker}
        </div>

        <h2 className="font-display text-3xl font-bold italic text-white mt-1 uppercase tracking-wide">
          {heading}
        </h2>

        <p className="text-xs text-slate-300 mt-1.5">
          {isGameOver
            ? `Collected +${summary.coinsEarned.toLocaleString()} coins · Total bank: ${summary.totalCoins.toLocaleString()}`
            : 'Take a breather or jump straight back onto the highway.'}
        </p>

        {isGameOver && (
          <div className="mt-5">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-sky-300 font-semibold uppercase">Score</div>
                <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
                  {summary.score.toLocaleString()}
                </div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-amber-300 font-semibold uppercase">Coins</div>
                <div className="font-display text-lg font-bold text-amber-300 tabular-nums mt-0.5">
                  +{summary.coinsEarned.toLocaleString()}
                </div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-emerald-300 font-semibold uppercase">Best</div>
                <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
                  {summary.bestScore.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-300 mt-3 tabular-nums">
              <span>{getModeSpec(summary.mode).label}</span>
              <span aria-hidden="true">·</span>
              <span>{getBiomeSpec(summary.biomeId).label}</span>
              <span aria-hidden="true">·</span>
              <span>{summary.distanceMeters.toLocaleString()} m</span>
              <span aria-hidden="true">·</span>
              <span>{summary.nearMisses} near misses</span>
              {summary.rank !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300 font-semibold">Rank #{summary.rank}</span>
                </>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onPrimary}
          className="play-cta mt-5 w-full py-3.5 rounded-xl font-display font-bold italic text-lg text-slate-950 uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
        >
          {isGameOver ? (
            <>
              <RotateCcw className="w-5 h-5" /> Play Again
            </>
          ) : (
            <>
              <Play className="w-5 h-5 fill-current" /> Resume
            </>
          )}
        </button>

        <div className="grid grid-cols-2 gap-2 mt-2.5">
          <button
            type="button"
            onClick={onHome}
            className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" /> Home
          </button>
          <button
            type="button"
            onClick={onLeaderboard}
            className="py-2.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" /> Leaderboard
          </button>
        </div>
      </div>
    </div>
  );
}
