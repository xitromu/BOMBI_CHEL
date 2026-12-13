import * as C from '../src/engine/config.js';
import * as ai from '../src/engine/ai.js';
import * as snake from '../src/engine/snake.js';
import { Game, blastCells } from '../src/engine/engine.js';
import { Random } from '../src/engine/random.js';
import { Board, EMPTY, WALL, PILLAR, PILLAR_PATTERNS, PILLAR_PATTERN_SEQUENCE } from '../src/engine/board.js';
import { Bomb, Enemy, Flame, Item, Player } from '../src/engine/entities.js';
import { cellKey, sameCell, pyRound } from '../src/engine/cells.js';
import { moveOnGrid } from '../src/engine/movement.js';
import { forLevel, enemyStats } from '../src/engine/difficulty.js';
import { runTests } from './engine.spec.js';

globalThis.__engineTestResults = runTests({ C, ai, snake, Game, blastCells, Random, Board, EMPTY, WALL, PILLAR,
  PILLAR_PATTERNS, PILLAR_PATTERN_SEQUENCE, Bomb, Enemy, Flame, Item, Player, cellKey, sameCell, pyRound,
  moveOnGrid, forLevel, enemyStats });
