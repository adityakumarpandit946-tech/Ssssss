import { BiomeId, ColorGradePreset, GameMode, LeaderboardEntry, PersistentData, STORAGE_KEYS } from './types';

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

const VALID_MODES: GameMode[] = ['oneway', 'twoway', 'timeattack', 'police'];
const VALID_BIOMES: BiomeId[] = ['sunset', 'desert', 'snow', 'night'];
const VALID_GRADES: ColorGradePreset[] = ['auto', 'cinema', 'vivid', 'tealorange', 'noir'];

export function loadPersistentData(): PersistentData {
  const bestScore = Math.max(0, parseInt(safeGet(STORAGE_KEYS.best) || '0', 10) || 0);
  const totalCoins = Math.max(0, parseInt(safeGet(STORAGE_KEYS.coins) || '0', 10) || 0);

  let unlockedCars: string[] = ['street_red'];
  try {
    const parsed = JSON.parse(safeGet(STORAGE_KEYS.unlocked) || '["street_red"]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      unlockedCars = parsed.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    unlockedCars = ['street_red'];
  }
  if (!unlockedCars.includes('street_red')) {
    unlockedCars.push('street_red');
  }

  let selectedCarId = safeGet(STORAGE_KEYS.selected) || 'street_red';
  if (!unlockedCars.includes(selectedCarId)) {
    selectedCarId = 'street_red';
  }

  const rawMode = safeGet(STORAGE_KEYS.mode) as GameMode | null;
  const selectedMode: GameMode = rawMode && VALID_MODES.includes(rawMode) ? rawMode : 'oneway';

  const rawBiome = safeGet(STORAGE_KEYS.biome) as BiomeId | null;
  const selectedBiome: BiomeId = rawBiome && VALID_BIOMES.includes(rawBiome) ? rawBiome : 'sunset';

  const rawGrade = safeGet(STORAGE_KEYS.grade) as ColorGradePreset | null;
  const selectedGrade: ColorGradePreset = rawGrade && VALID_GRADES.includes(rawGrade) ? rawGrade : 'auto';

  const playerName = (safeGet(STORAGE_KEYS.name) || 'Driver').trim().slice(0, 16) || 'Driver';

  let leaderboard: LeaderboardEntry[] = [];
  try {
    const parsed = JSON.parse(safeGet(STORAGE_KEYS.leaderboard) || '[]');
    if (Array.isArray(parsed)) {
      leaderboard = parsed
        .filter(
          (item): item is LeaderboardEntry =>
            item && typeof item.name === 'string' && typeof item.score === 'number'
        )
        .map((item) => ({
          name: item.name.trim().slice(0, 16) || 'Driver',
          score: Math.max(0, Math.floor(item.score)),
          lastPlayed: typeof item.lastPlayed === 'number' ? item.lastPlayed : Date.now(),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 100);
    }
  } catch {
    leaderboard = [];
  }

  return {
    bestScore,
    totalCoins,
    unlockedCars,
    selectedCarId,
    selectedMode,
    selectedBiome,
    selectedGrade,
    playerName,
    leaderboard,
  };
}

export function savePersistentData(data: PersistentData): void {
  safeSet(STORAGE_KEYS.best, String(Math.floor(data.bestScore)));
  safeSet(STORAGE_KEYS.coins, String(Math.floor(data.totalCoins)));
  safeSet(STORAGE_KEYS.unlocked, JSON.stringify(data.unlockedCars));
  safeSet(STORAGE_KEYS.selected, data.selectedCarId);
  safeSet(STORAGE_KEYS.mode, data.selectedMode);
  safeSet(STORAGE_KEYS.biome, data.selectedBiome);
  safeSet(STORAGE_KEYS.grade, data.selectedGrade);
  safeSet(STORAGE_KEYS.name, data.playerName.trim().slice(0, 16) || 'Driver');
  safeSet(STORAGE_KEYS.leaderboard, JSON.stringify(data.leaderboard.slice(0, 100)));
}

export function recordPlayerScore(
  leaderboard: LeaderboardEntry[],
  name: string,
  scoreVal: number
): { nextLeaderboard: LeaderboardEntry[]; rank: number | null } {
  const cleanName = (name || 'Driver').trim().slice(0, 16) || 'Driver';
  const cleanScore = Math.max(0, Math.floor(scoreVal));
  if (cleanScore <= 0) {
    return { nextLeaderboard: leaderboard, rank: null };
  }

  const next = leaderboard.map((entry) => ({ ...entry }));
  const existingIdx = next.findIndex((e) => e.name.toLowerCase() === cleanName.toLowerCase());

  if (existingIdx >= 0) {
    if (cleanScore > next[existingIdx].score) {
      next[existingIdx].score = cleanScore;
    }
    next[existingIdx].lastPlayed = Date.now();
  } else {
    next.push({ name: cleanName, score: cleanScore, lastPlayed: Date.now() });
  }

  next.sort((a, b) => b.score - a.score);
  const trimmed = next.slice(0, 100);
  const rankIdx = trimmed.findIndex((e) => e.name.toLowerCase() === cleanName.toLowerCase());

  return {
    nextLeaderboard: trimmed,
    rank: rankIdx >= 0 ? rankIdx + 1 : null,
  };
}
