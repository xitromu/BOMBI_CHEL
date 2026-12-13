import { BOSS_EVERY, BOSS_WALLS, LAYOUTS, LAYOUT_FROM_LEVEL, PLAYER_SPEED } from './config.js';
import { pyRound } from './cells.js';

const TIER_BONUS = { speed: 0.2, sight: 1.5, smart: 0.15, memory: 1, avoid_danger: 0.15 };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function forLevel(level, players = 1) {
  const n = level - 1;
  const boss = level % BOSS_EVERY === 0;
  let snakes = level < 4 ? 0 : level < 9 ? 1 : 2;
  let armored = 0, phantoms = 0, queens = 0, bombers = 0, thieves = 0, moles = 0;
  let walls = Math.min(40 + 2 * n, 70);
  const layout = boss || level < LAYOUT_FROM_LEVEL ? 'random' : LAYOUTS[(level - LAYOUT_FROM_LEVEL) % LAYOUTS.length];
  let enemies;
  if (boss) {
    enemies = 2 + (players === 2 ? 1 : 0);
    snakes = 0;
    walls = BOSS_WALLS;
  } else {
    armored = level < 6 ? 0 : level < 12 ? 1 : 2;
    phantoms = level < 7 ? 0 : level < 14 ? 1 : 2;
    queens = level >= 8 ? 1 : 0;
    bombers = level < 9 ? 0 : level < 13 ? 1 : 2;
    thieves = level < 7 ? 0 : level < 16 ? 1 : 2;
    moles = level >= 10 ? 1 : 0;
    const extras = snakes + armored + phantoms + queens + bombers + thieves + moles;
    enemies = Math.max(Math.min(2 + Math.floor(0.6 * n + 0.5), 10), extras) + (players === 2 ? 1 : 0);
  }
  return {
    level, walls, enemies, enemy_tier: Math.min(Math.floor(n / 3), 3),
    strong_enemies: level >= 2 && Math.floor(n / 3) < 3 ? Math.floor(enemies / 3) : 0,
    enemy_speed: pyRound(Math.min(1.5 + 0.07 * n, PLAYER_SPEED * 0.8), 2),
    sight: Math.min(2.5 + 0.5 * n, 9),
    smart: pyRound(clamp(0.1 * (level - 2), 0, 0.85), 2),
    memory: pyRound(Math.min(0.4 * n, 4), 1),
    avoid_danger: pyRound(clamp(0.12 * (level - 3), 0, 0.9), 2),
    life_chance: level <= 3 ? 1 : 0.5,
    snakes, boss, armored, phantoms, queens, bombers, thieves, moles, layout,
  };
}

export function enemyStats(settings, strong = false) {
  const tier = Math.min(settings.enemy_tier + (strong ? 1 : 0), 3);
  const k = tier - settings.enemy_tier;
  return {
    tier,
    speed: pyRound(Math.min(settings.enemy_speed + TIER_BONUS.speed * k, PLAYER_SPEED * 0.85), 2),
    sight: settings.sight + TIER_BONUS.sight * k,
    smart: pyRound(Math.min(settings.smart + TIER_BONUS.smart * k, 0.95), 2),
    memory: settings.memory + TIER_BONUS.memory * k,
    avoid_danger: pyRound(Math.min(settings.avoid_danger + TIER_BONUS.avoid_danger * k, 0.95), 2),
  };
}

export const difficultyTable = (levels = 15, players = 1) => Array.from({ length: levels }, (_, i) => forLevel(i + 1, players));
