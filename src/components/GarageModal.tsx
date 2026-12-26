import { ArrowLeft, Check, Clapperboard, Coins, Lock } from 'lucide-react';
import { CAR_CATALOG, CarSpec } from '../game/types';

interface GarageModalProps {
  totalCoins: number;
  unlockedCars: string[];
  selectedCarId: string;
  previewCarId: string;
  statusMessage: string;
  adLoading: boolean;
  onBack: () => void;
  onPreview: (car: CarSpec) => void;
  onAction: (car: CarSpec) => void;
  onWatchAd: () => void;
}

export function GarageModal({
  totalCoins,
  unlockedCars,
  selectedCarId,
  previewCarId,
  statusMessage,
  adLoading,
  onBack,
  onPreview,
  onAction,
  onWatchAd,
}: GarageModalProps) {
  return (
    <div className="fixed inset-0 z-40 pointer-events-none flex items-end md:items-center justify-center md:justify-start p-3 sm:p-6">
      <div className="pointer-events-auto hud-surface-strong w-full max-w-md rounded-2xl p-4 sm:p-5 text-slate-100 max-h-[82vh] flex flex-col">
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
            Car Garage
          </h2>

          <div className="flex items-center gap-1.5 text-amber-300 font-display font-bold text-sm tabular-nums whitespace-nowrap shrink-0">
            <Coins className="w-4 h-4" />
            {totalCoins.toLocaleString()}
          </div>
        </div>

        <p className="text-xs text-slate-300 mt-2.5 mb-3">
          Select any car to rotate and preview on the road, or unlock it with race coins.
        </p>

        <div className="space-y-2 overflow-y-auto custom-scroll pr-1 flex-1">
          {CAR_CATALOG.map((car) => {
            const isUnlocked = unlockedCars.includes(car.id);
            const isEquipped = selectedCarId === car.id;
            const isPreviewed = previewCarId === car.id;
            const canAfford = totalCoins >= car.price;
            const speedPct = Math.min(100, Math.round(((48 + car.speedBonus) / 62) * 100));
            const handlePct = Math.min(100, Math.round((car.handling / 20) * 100));

            return (
              <div
                key={car.id}
                onClick={() => onPreview(car)}
                className={`rounded-xl p-3 border transition-colors cursor-pointer ${
                  isEquipped
                    ? 'bg-amber-400/12 border-amber-300/60'
                    : isPreviewed
                      ? 'bg-white/10 border-sky-400/60'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-lg border border-white/30 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${car.color} 55%, ${car.accent} 100%)`,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white truncate">
                        {car.name}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">{car.summary}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAction(car);
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 tabular-nums ${
                      isEquipped
                        ? 'bg-emerald-500 text-slate-950'
                        : isUnlocked
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          : canAfford
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                            : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {isEquipped ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Equipped
                      </>
                    ) : isUnlocked ? (
                      'Equip'
                    ) : (
                      <>
                        {!canAfford && <Lock className="w-3 h-3" />}
                        {car.price.toLocaleString()}
                      </>
                    )}
                  </button>
                </div>

                {/* Compact stat bars */}
                <div className="grid grid-cols-2 gap-3 mt-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 tabular-nums">
                      <span>Top Speed</span>
                      <span className="text-slate-200">+{car.speedBonus}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 rounded-full"
                        style={{ width: `${speedPct}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 tabular-nums">
                      <span>Handling</span>
                      <span className="text-slate-200">{car.handling.toFixed(1)}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${handlePct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onWatchAd}
          disabled={adLoading}
          className="mt-3 w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 disabled:cursor-not-allowed border border-amber-200/70 text-slate-950 font-display font-bold text-xs tracking-wide uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer tabular-nums"
        >
          <Clapperboard className="w-4 h-4" />
          {adLoading ? 'Loading Ad...' : 'Watch Ad · +10,000 Coins'}
        </button>

        <div className="mt-2 min-h-[18px] text-center text-xs font-semibold text-amber-300">
          {statusMessage}
        </div>
      </div>
    </div>
  );
}
