import { MOLE_PERIOD, THIEF_SIGHT } from './config.js';
import { cellKey, hasCell, sameCell } from './cells.js';
import { PILLAR, WALL } from './board.js';

const GREEDY_SHARE = 0.7;
const KEEP_STRAIGHT = 0.75;
const distance = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

export function perceive(enemy, players, dt) {
  let nearest = null, best = Infinity;
  for (const player of players) if (player.active) {
    const d = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (d < best) { nearest = player; best = d; }
  }
  if (nearest && best <= enemy.sight) {
    enemy.chasing = true;
    enemy.last_seen = nearest.cell;
    enemy.memory_left = enemy.memory;
    return;
  }
  enemy.memory_left -= dt;
  if (enemy.memory_left <= 0) { enemy.chasing = false; enemy.last_seen = null; }
}

export function bfsNextStep(start, goal, walkable, board) {
  const came = new Map([[cellKey(start), null]]);
  const cells = new Map([[cellKey(start), start]]);
  const queue = [start];
  for (let index = 0; index < queue.length; index++) {
    let cell = queue[index];
    if (sameCell(cell, goal)) {
      while (!sameCell(came.get(cellKey(cell)), start)) cell = came.get(cellKey(cell));
      return cell;
    }
    for (const next of board.neighbors(cell)) {
      const key = cellKey(next);
      if (!came.has(key) && (sameCell(next, goal) || walkable(next))) {
        came.set(key, cell);
        cells.set(key, next);
        queue.push(next);
      }
    }
  }
  return null;
}

function greedy(goal, options, rng) {
  const best = Math.min(...options.map((cell) => distance(cell, goal)));
  return rng.choice(options.filter((cell) => distance(cell, goal) === best));
}
function wander(enemy, here, options, rng) {
  const straight = [here[0] + enemy.heading[0], here[1] + enemy.heading[1]];
  if (options.some((cell) => sameCell(cell, straight)) && rng.random() < KEEP_STRAIGHT) return straight;
  const forward = options.filter((cell) => !sameCell(cell, enemy.came_from));
  return rng.choice(forward.length ? forward : options);
}
function fleeStep(options, threat, rng) {
  const worst = Math.max(...options.map((cell) => distance(cell, threat)));
  return rng.choice(options.filter((cell) => distance(cell, threat) === worst));
}

export function goalFor(enemy, board, items, players, rng) {
  const nearest = (cells) => {
    cells = cells.filter((cell) => board.inside(cell));
    if (!cells.length) return null;
    const here = enemy.cell;
    const ranked = cells.map((cell) => ({ cell, value: distance(cell, here) + rng.random() * 0.001 }));
    return ranked.reduce((best, item) => item.value < best.value ? item : best).cell;
  };
  if (enemy.kind === 'thief') {
    if (enemy.loot !== null) return nearest(board.cellsOf(WALL));
    const cells = [...items.values()].map((item) => item.cell);
    return nearest(cells.filter((cell) => distance(cell, enemy.cell) <= THIEF_SIGHT));
  }
  if (enemy.kind === 'mole') {
    const cells = [...items.values()].map((item) => item.cell);
    const hungry = enemy.cooldown < MOLE_PERIOD * 0.6;
    if (cells.length && (hungry || !board.cellsOf(WALL).length)) return nearest(cells);
    return nearest(board.cellsOf(WALL));
  }
  return null;
}

export function chooseStep(enemy, board, blocked, danger, rng) {
  const here = enemy.cell;
  const walkable = (cell) => enemy.kind === 'phantom'
    ? board.inside(cell) && board.get(cell) !== PILLAR && !hasCell(blocked, cell)
    : board.isFloor(cell) && !hasCell(blocked, cell);
  let options = board.neighbors(here).filter(walkable);
  if (!options.length) return null;
  if (danger.size && rng.random() < enemy.avoid_danger) {
    const safe = options.filter((cell) => !hasCell(danger, cell));
    if (hasCell(danger, here)) options = safe.length ? safe : options;
    else if (safe.length) options = safe;
    else return null;
  }
  if (enemy.flee > 0 && enemy.last_seen !== null) return fleeStep(options, enemy.last_seen, rng);
  const goal = enemy.chasing ? enemy.last_seen : null;
  if (goal === null || sameCell(goal, here)) return wander(enemy, here, options, rng);
  const roll = rng.random();
  if (roll < enemy.smart) {
    const step = bfsNextStep(here, goal, walkable, board);
    if (options.some((cell) => sameCell(cell, step))) return step;
  }
  if (roll < enemy.smart + (1 - enemy.smart) * GREEDY_SHARE) return greedy(goal, options, rng);
  return rng.choice(options);
}
