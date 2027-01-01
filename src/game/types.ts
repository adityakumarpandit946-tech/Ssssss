export type GameScreen = 'home' | 'garage' | 'leaderboard' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'oneway' | 'twoway' | 'timeattack' | 'police';

export type BiomeId = 'sunset' | 'desert' | 'snow' | 'night';

export type EndReason = 'crash' | 'timeup' | 'busted';

export type CarStyle = 'sports' | 'gt' | 'viper' | 'neon' | 'hyper';

export type ColorGradePreset = 'auto' | 'cinema' | 'vivid' | 'tealorange' | 'noir';

export interface ColorGradeSpec {
  id: ColorGradePreset;
  label: string;
}

export interface ModeSpec {
  id: GameMode;
  label: string;
  shortDesc: string;
}

export interface BiomeSpec {
  id: BiomeId;
  label: string;
  swatch: string;
  accent: string;
}

export interface CarSpec {
  id: string;
  name: string;
  price: number;
  color: string;
  accent: string;
  speedBonus: number;
  handling: number;
  style: CarStyle;
  summary: string;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  lastPlayed: number;
}

export interface PersistentData {
  bestScore: number;
  totalCoins: number;
  unlockedCars: string[];
  selectedCarId: string;
  selectedMode: GameMode;
  selectedBiome: BiomeId;
  selectedGrade: ColorGradePreset;
  playerName: string;
  leaderboard: LeaderboardEntry[];
}

export interface TrafficRadarBlip {
  lane: number; // -1..1 normalized across road width
  zNorm: number; // 0 = rear behind player, 1 = far ahead
  oncoming: boolean;
  isTruck: boolean;
}

export interface HudSnapshot {
  score: number;
  coins: number;
  distanceMeters: number;
  speedKmh: number;
  gear: number;
  playerX: number;
  nitroPercent: number;
  nitroTimer: number;
  nitroActive: boolean;
  nitroReady: boolean;
  combo: number;
  braking: boolean;
  gassing: boolean;
  mode: GameMode;
  biomeId: BiomeId;
  timeRemaining: number;
  nextCheckpointMeters: number;
  policeGap: number;
  trafficBlips: TrafficRadarBlip[];
}

export interface EventPopupMessage {
  id: number;
  text: string;
  tone: 'amber' | 'cyan' | 'emerald' | 'rose';
}

export interface GameOverSummary {
  score: number;
  coinsEarned: number;
  totalCoins: number;
  bestScore: number;
  isNewBest: boolean;
  distanceMeters: number;
  nearMisses: number;
  rank: number | null;
  mode: GameMode;
  biomeId: BiomeId;
  endReason: EndReason;
}

export const ROAD_WIDTH = 9.0;
export const LANES = [-2.7, 0, 2.7] as const;
export const CLAMP_MIN = -3.1;
export const CLAMP_MAX = 3.1;
export const NITRO_DURATION = 10.0;
export const TIME_ATTACK_START = 45.0;
export const TIME_ATTACK_BONUS = 15.0;
export const CHECKPOINT_INTERVAL_M = 650;

export const MODE_CATALOG: ModeSpec[] = [
  { id: 'oneway', label: 'One-Way', shortDesc: 'Classic endless highway' },
  { id: 'twoway', label: 'Two-Way', shortDesc: 'Left lane oncoming · 2x bonus' },
  { id: 'timeattack', label: 'Time Attack', shortDesc: 'Hit gates for +15s time' },
  { id: 'police', label: 'Police Chase', shortDesc: 'Outrun the pursuit cruiser' },
];

export const BIOME_CATALOG: BiomeSpec[] = [
  { id: 'sunset', label: 'Sunset', swatch: '#f08c4b', accent: '#fde047' },
  { id: 'desert', label: 'Desert', swatch: '#d97706', accent: '#fed7aa' },
  { id: 'snow', label: 'Snow', swatch: '#93c5fd', accent: '#e0f2fe' },
  { id: 'night', label: 'Night', swatch: '#1e1b4b', accent: '#22d3ee' },
];

export const COLOR_GRADE_CATALOG: ColorGradeSpec[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'tealorange', label: 'Teal/Org' },
  { id: 'noir', label: 'Noir' },
];

export const CAR_CATALOG: CarSpec[] = [
  {
    id: 'street_red',
    name: 'Street Red',
    price: 0,
    color: '#dc2626',
    accent: '#f87171',
    speedBonus: 0,
    handling: 13.0,
    style: 'sports',
    summary: 'Balanced Sports Coupe',
  },
  {
    id: 'blue_gt',
    name: 'Blue GT',
    price: 200,
    color: '#2563eb',
    accent: '#38bdf8',
    speedBonus: 3,
    handling: 15.0,
    style: 'gt',
    summary: 'Racing Stripes · Agile Grip',
  },
  {
    id: 'gold_viper',
    name: 'Gold Viper',
    price: 500,
    color: '#eab308',
    accent: '#111827',
    speedBonus: 6,
    handling: 16.5,
    style: 'viper',
    summary: 'Track Wing · High Top Speed',
  },
  {
    id: 'neon_interceptor',
    name: 'Neon Interceptor',
    price: 1000,
    color: '#06b6d4',
    accent: '#10b981',
    speedBonus: 9,
    handling: 18.0,
    style: 'neon',
    summary: 'Underglow Kit · Fast Cornering',
  },
  {
    id: 'cyber_apex',
    name: 'Cyber Apex',
    price: 2000,
    color: '#111827',
    accent: '#e11d48',
    speedBonus: 13,
    handling: 19.5,
    style: 'hyper',
    summary: 'Dual-Wing Hypercar · Ultimate',
  },
];

export const STORAGE_KEYS = {
  best: 'hr3d_best_v7',
  coins: 'hr3d_coins_v7',
  unlocked: 'hr3d_unlocked_v7',
  selected: 'hr3d_selected_v7',
  mode: 'hr3d_mode_v8',
  biome: 'hr3d_biome_v8',
  grade: 'hr3d_grade_v9',
  name: 'hr3d_name_v7',
  leaderboard: 'hr3d_real_lb_v7',
} as const;

export function getCarSpec(id: string): CarSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export function getModeSpec(id: GameMode): ModeSpec {
  return MODE_CATALOG.find((m) => m.id === id) ?? MODE_CATALOG[0];
}

export function getBiomeSpec(id: BiomeId): BiomeSpec {
  return BIOME_CATALOG.find((b) => b.id === id) ?? BIOME_CATALOG[0];
}
