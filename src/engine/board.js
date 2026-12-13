import { GRID } from './config.js';
import { cellKey, hasCell } from './cells.js';
import { Random } from './random.js';

export const EMPTY = '.';
export const WALL = 'w';
export const PILLAR = '#';
export const NEIGHBOR_STEPS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const SHELTER_BLOCKS = [
  [[3, 3], [4, 3], [3, 4], [4, 4]],
  [[10, 3], [11, 3], [10, 4], [11, 4], [10, 5], [11, 5]],
  [[3, 9], [4, 9], [3, 10], [4, 10], [3, 11], [4, 11]],
  [[10, 10], [11, 10], [10, 11], [11, 11]],
];
const SHELTER_CLEARINGS = [[1, 3], [3, 1], [5, 3], [3, 5], [9, 3], [9, 5], [13, 5],
  [5, 9], [1, 9], [5, 11], [9, 11], [13, 11], [11, 9], [11, 13]];
const keys = (cells) => new Set(cells.map(cellKey));
function mirror4(cells) {
  const out = new Set();
  for (const [x, y] of cells) for (const cell of [[x, y], [GRID - 1 - x, y], [x, GRID - 1 - y], [GRID - 1 - x, GRID - 1 - y]]) out.add(cellKey(cell));
  return out;
}
const classic = new Set();
for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (x % 2 === 1 && y % 2 === 1) classic.add(cellKey([x, y]));
const blocks = new Set([...classic].filter((key) => !keys(SHELTER_CLEARINGS).has(key)));
for (const block of SHELTER_BLOCKS) for (const cell of block) blocks.add(cellKey(cell));
const bastions = mirror4([[3, 3], [4, 3], [3, 4], [4, 4], [1, 5], [5, 1], [5, 5], [2, 6], [6, 2]]);
for (const key of [...bastions]) {
  const [x, y] = key.split(',').map(Number);
  if (x === Math.floor(GRID / 2) || y === Math.floor(GRID / 2)) bastions.delete(key);
}
for (let y = 5; y < 10; y++) bastions.add(cellKey([Math.floor(GRID / 2), y]));
for (let x = 5; x < 10; x++) bastions.add(cellKey([x, Math.floor(GRID / 2)]));
const ring = new Set();
for (let x = 3; x < 12; x++) if (x !== 7) { ring.add(cellKey([x, 3])); ring.add(cellKey([x, 11])); }
for (let y = 4; y < 11; y++) if (y !== 7) { ring.add(cellKey([3, y])); ring.add(cellKey([11, y])); }
for (const key of mirror4([[1, 1], [2, 1], [1, 2], [6, 6], [7, 6], [6, 7], [7, 7]])) ring.add(key);
const cross = mirror4([[7, 2], [7, 4], [2, 7], [4, 7], [3, 3], [4, 3], [3, 4], [4, 4], [5, 5]]);
const colonnade = mirror4([[2, 2], [3, 2], [2, 3], [3, 3], [6, 2], [6, 3], [2, 6], [3, 6], [6, 6], [6, 7], [7, 6], [7, 7]]);
export const PILLAR_PATTERNS = { classic, blocks, bastions, ring, cross, colonnade };
export const PILLAR_PATTERN_ORDER = ['classic', 'blocks', 'bastions', 'ring', 'cross', 'colonnade'];
export const PILLAR_PATTERN_SEQUENCE = new Random(2027).shuffle([...PILLAR_PATTERN_ORDER]);

export class Board {
  constructor(cells) {
    this.cells = cells;
    this.isFloor = (cell) => this.inside(cell) && this.get(cell) === EMPTY;
  }
  static isPillarCell(x, y) { return x % 2 === 1 && y % 2 === 1; }
  static empty(pattern = 'classic') {
    const pillars = PILLAR_PATTERNS[pattern] ?? classic;
    return new Board(Array.from({ length: GRID }, (_, y) => Array.from({ length: GRID }, (_, x) => pillars.has(cellKey([x, y])) ? PILLAR : EMPTY)));
  }
  static generate(rng, walls, keepFree, pattern = 'classic') {
    const board = Board.empty(pattern);
    const candidates = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const cell = [x, y];
      if (board.get(cell) === EMPTY && !hasCell(keepFree, cell)) candidates.push(cell);
    }
    for (const cell of rng.sample(candidates, Math.min(walls, candidates.length))) board.set(cell, WALL);
    return board;
  }
  static withLayout(rng, walls, keepFree, layout, pattern = 'classic') {
    if (layout === 'corridor') return Board.layoutCorridor(rng, walls, keepFree, pattern);
    if (layout === 'island') return Board.layoutIsland(rng, walls, keepFree, pattern);
    if (layout === 'spiral') return Board.layoutSpiral(rng, walls, keepFree, pattern);
    return Board.generate(rng, walls, keepFree, pattern);
  }
  static layoutCorridor(rng, walls, keepFree, pattern) {
    const board = Board.empty(pattern);
    const y0 = rng.choice([6, 7]);
    const band = new Set([y0, y0 + 1]);
    const blocks = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const cell = [x, y];
      if (!band.has(y) && x % 2 === 0 && y % 2 === 0 && board.get(cell) === EMPTY && !hasCell(keepFree, cell)) blocks.push(cell);
    }
    for (const cell of rng.sample(blocks, Math.min(walls, blocks.length))) board.set(cell, WALL);
    const rest = board.cellsOf(EMPTY).filter((cell) => !hasCell(keepFree, cell) && !band.has(cell[1]));
    const over = walls - Math.min(walls, blocks.length);
    if (over > 0) for (const cell of rng.sample(rest, Math.min(over, rest.length))) board.set(cell, WALL);
    return board;
  }
  static layoutIsland(rng, walls, keepFree, pattern) {
    const board = Board.empty(pattern);
    const island = [];
    for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) if (board.get([x, y]) !== PILLAR) island.push([x, y]);
    for (const cell of island) board.set(cell, WALL);
    const gates = [[6, 5], [8, 5], [6, 9], [8, 9]];
    for (const cell of gates) board.set(cell, EMPTY);
    const made = island.length - gates.length;
    const arena = new Set();
    for (let y = 4; y < 11; y++) for (let x = 4; x < 11; x++) arena.add(cellKey([x, y]));
    const pool = board.cellsOf(EMPTY).filter((cell) => !hasCell(keepFree, cell) && !hasCell(arena, cell));
    for (const cell of rng.sample(pool, Math.min(Math.max(walls - made, 0), pool.length))) board.set(cell, WALL);
    return board;
  }
  static layoutSpiral(rng, walls, keepFree, pattern) {
    const board = Board.empty(pattern);
    const forbidden = new Set([...keepFree, cellKey([7, 7])]);
    const ringAt = (offset, gap) => {
      const lo = offset, hi = GRID - 1 - offset;
      const cells = [];
      for (let x = lo; x <= hi; x++) cells.push([x, lo]);
      for (let x = lo; x <= hi; x++) cells.push([x, hi]);
      for (let y = lo + 1; y < hi; y++) cells.push([lo, y]);
      for (let y = lo + 1; y < hi; y++) cells.push([hi, y]);
      return cells.filter((cell) => !(cell[0] === gap[0] && cell[1] === gap[1]) && !hasCell(forbidden, cell) && board.get(cell) === EMPTY);
    };
    let route = [...ringAt(2, [7, 2]), ...ringAt(6, [7, 8])];
    if (walls < route.length) route = rng.sample(route, walls);
    for (const cell of route) board.set(cell, WALL);
    const rest = board.cellsOf(EMPTY).filter((cell) => !hasCell(keepFree, cell) && (cell[0] < 2 || cell[1] < 2 || cell[0] > 12 || cell[1] > 12));
    for (const cell of rng.sample(rest, Math.min(Math.max(walls - route.length, 0), rest.length))) board.set(cell, WALL);
    return board;
  }
  static fromRows(rows) { return new Board(rows.map((row) => [...row])); }
  inside(cell) { const [x, y] = cell; return x >= 0 && x < GRID && y >= 0 && y < GRID; }
  get(cell) { return this.cells[cell[1]][cell[0]]; }
  set(cell, value) { this.cells[cell[1]][cell[0]] = value; }
  cellsOf(kind) {
    const result = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (this.cells[y][x] === kind) result.push([x, y]);
    return result;
  }
  neighbors(cell) {
    const [x, y] = cell;
    return NEIGHBOR_STEPS.map(([dx, dy]) => [x + dx, y + dy]).filter((next) => this.inside(next));
  }
  encode() { return this.cells.map((row) => row.join('')).join(''); }
}
