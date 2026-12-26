import { useState } from 'react';
import { ArrowLeft, Trophy } from 'lucide-react';
import { LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  playerName: string;
  onBack: () => void;
}

export function LeaderboardModal({ entries, playerName, onBack }: LeaderboardModalProps) {
  const [tab, setTab] = useState<'top10' | 'rest'>('top10');

  const ranked = entries.map((e, index) => ({
    ...e,
    rank: index + 1,
    isUser: e.name.toLowerCase() === playerName.trim().toLowerCase(),
  }));

  const myEntry = ranked.find((e) => e.isUser);
  const start = tab === 'top10' ? 0 : 10;
  const end = tab === 'top10' ? 10 : 100;
  const slice = ranked.slice(start, end);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60">
      <div className="hud-surface-strong w-full max-w-md rounded-2xl p-5 text-slate-100 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Home
          </button>

          <h2 className="font-display text-lg font-bold tracking-wide text-amber-300 uppercase">
            Leaderboard
          </h2>

          <span className="text-xs font-medium text-slate-300 tabular-nums whitespace-nowrap shrink-0">
            Top 100
          </span>
        </div>

        {/* Segmented tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-white/5 rounded-xl mt-3">
          <button
            type="button"
            onClick={() => setTab('top10')}
            className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'top10'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Top 10
          </button>
          <button
            type="button"
            onClick={() => setTab('rest')}
            className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'rest'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Ranks 11–100
          </button>
        </div>

        {/* Your rank summary */}
        <div className="flex items-center justify-between mt-3 px-3 py-2 rounded-lg bg-sky-500/12 border border-sky-400/30 text-xs">
          <span className="text-slate-200 font-medium">Your Rank</span>
          <span className="font-display font-bold text-amber-300 tabular-nums">
            {myEntry ? `#${myEntry.rank} · ${myEntry.score.toLocaleString()}` : 'Unranked'}
          </span>
        </div>

        {/* Entries list */}
        <div className="mt-3 space-y-1.5 overflow-y-auto custom-scroll pr-1 flex-1 min-h-[180px]">
          {ranked.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-10 px-4 text-slate-300">
              <Trophy className="w-8 h-8 text-amber-400/70 mb-2" />
              <div className="font-display font-bold text-sm text-white">No Runs Recorded Yet</div>
              <p className="text-xs text-slate-400 mt-1 max-w-[240px]">
                Complete your first highway race to claim the #1 spot on the leaderboard.
              </p>
            </div>
          ) : slice.length === 0 ? (
            <div className="text-center py-8 px-4 text-xs text-slate-400 tabular-nums">
              {ranked.length} driver{ranked.length === 1 ? '' : 's'} ranked so far. Ranks 11–100 will appear here as more players finish runs.
            </div>
          ) : (
            slice.map((entry) => {
              const rankLabel =
                entry.rank === 1
                  ? '1st'
                  : entry.rank === 2
                    ? '2nd'
                    : entry.rank === 3
                      ? '3rd'
                      : `#${entry.rank}`;
              return (
                <div
                  key={`${entry.name}-${entry.rank}`}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
                    entry.isUser
                      ? 'bg-sky-500/20 border-sky-400/50 text-white font-bold'
                      : entry.rank <= 3
                        ? 'bg-amber-400/10 border-amber-300/30 text-amber-50'
                        : 'bg-white/[0.03] border-white/10 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 font-display font-bold tabular-nums shrink-0 ${
                        entry.rank === 1
                          ? 'text-amber-300'
                          : entry.rank === 2
                            ? 'text-slate-200'
                            : entry.rank === 3
                              ? 'text-orange-300'
                              : 'text-slate-400'
                      }`}
                    >
                      {rankLabel}
                    </span>
                    <span className="truncate">
                      {entry.name}
                      {entry.isUser ? ' (You)' : ''}
                    </span>
                  </div>
                  <span className="font-display font-bold text-amber-300 tabular-nums shrink-0">
                    {entry.score.toLocaleString()}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
