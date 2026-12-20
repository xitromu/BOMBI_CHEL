import * as C from './config.js';
import * as ai from './ai.js';
import * as snake from './snake.js';
import { Board, EMPTY, PILLAR, PILLAR_PATTERN_SEQUENCE, WALL } from './board.js';
import { cellKey, compareCells, hasCell, pyRound, sameCell } from './cells.js';
import { enemyStats, forLevel } from './difficulty.js';
import { Bomb, Bone, Enemy, Flame, Item, Nest, Player } from './entities.js';
import { DIRECTIONS, moveOnGrid, touchedCells } from './movement.js';
import { Random } from './random.js';

const COINS = ['bag', 'bigbag', 'gems'];
const DOOR_MIN_DISTANCE = 6, ENEMY_SPAWN_DISTANCE = 6, SNAKE_TAIL_DISTANCE = 3, ENEMY_REST = 0.25;
const manhattan = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const byId = (a, b) => a.id - b.id;
const mapKeys = (cells) => new Set([...cells].map(([cell]) => cellKey(cell)));

export function blastCells(board, origin, radius = C.BLAST_RADIUS) {
  const cells = [[origin, 'near']];
  for (const [dx, dy] of Object.values(DIRECTIONS)) {
    for (let step = 1; step <= radius; step++) {
      const cell = [origin[0] + dx * step, origin[1] + dy * step];
      if (!board.inside(cell) || board.get(cell) === PILLAR) break;
      cells.push([cell, step === 1 ? 'near' : 'far']);
      if (board.get(cell) === WALL) break;
    }
  }
  return cells;
}

export class Game {
  constructor(players = 1, rng = null, level = 1) {
    if (![1, 2].includes(players)) throw new Error('Игроков может быть 1 или 2');
    this.rng = rng ?? new Random();
    this.nextId = 1;
    this.players = Array.from({ length: players }, (_, i) => new Player(i, C.NAMES[i], { facing: C.START_FACING[i] }));
    this.level = level;
    this.events = [];
    this.result = null;
    this.startLevel();
  }
  id() { return this.nextId++; }

  startLevel() {
    this.settings = forLevel(this.level, this.players.length);
    const keepFree = new Set();
    for (const [sx, sy] of C.SPAWNS) for (const cell of [[sx, sy], [sx + (sx === 0 ? 1 : -1), sy], [sx, sy + (sy === 0 ? 1 : -1)]]) keepFree.add(cellKey(cell));
    if (this.level % 2) {
      const pattern = PILLAR_PATTERN_SEQUENCE[Math.floor((this.level - 1) / 2) % PILLAR_PATTERN_SEQUENCE.length];
      this.board = Board.withLayout(this.rng, this.settings.walls, keepFree, this.settings.layout, pattern);
    } else this.board = Board.generate(this.rng, this.settings.walls, keepFree);
    this.hidden = this.hideItems();
    this.items = new Map();
    this.bombs = new Map();
    this.bones = new Map();
    this.flames = [];
    this.nests = [];
    this.atLockedDoor = new Set();
    this.result = null;
    for (const player of this.players) {
      if (player.lives > 0) this.standUp(player);
      else player.state = 'out';
    }
    this.enemies = this.spawnEnemies();
    this.setPhase('ready');
    this.emit('level_start', { level: this.level });
  }
  standUp(player) {
    const [sx, sy] = C.SPAWNS[player.index];
    player.x = sx; player.y = sy;
    player.state = 'alive'; player.state_time = 0; player.shield = 0;
    player.facing = C.START_FACING[player.index];
    player.wanted = null; player.moving = false;
    player.death_kind = null; player.death_anim = null; player.death_cause = null; player.remains = null;
    player.death_half = false;
  }
  hideItems() {
    const walls = this.board.cellsOf(WALL);
    this.rng.shuffle(walls);
    const kinds = ['chest', 'bomb', this.rng.random() < this.settings.life_chance ? 'life' : 'death'];
    kinds.push(...this.rng.sample([...C.MECHANIC_ITEMS], 2));
    for (let i = 0; i < 3; i++) kinds.push(this.rng.choice(COINS));
    if (this.settings.boss) return new Map(walls.slice(0, kinds.length).map((cell, i) => [cellKey(cell), kinds[i]]));
    const starts = this.players.map((player) => C.SPAWNS[player.index]);
    const far = walls.filter((cell) => Math.min(...starts.map((start) => manhattan(cell, start))) >= DOOR_MIN_DISTANCE);
    const door = far[0] ?? walls[0];
    const hidden = new Map([[cellKey(door), 'door']]);
    let index = 0;
    for (const cell of walls) if (!sameCell(cell, door) && index < kinds.length) hidden.set(cellKey(cell), kinds[index++]);
    return hidden;
  }
  spawnEnemies() {
    const s = this.settings;
    const total = s.enemies + (s.boss ? 1 : 0);
    const free = this.board.cellsOf(EMPTY);
    let candidates = [];
    for (const minDistance of [ENEMY_SPAWN_DISTANCE, 4, 2]) {
      candidates = free.filter((cell) => C.SPAWNS.every((spawn) => manhattan(cell, spawn) >= minDistance));
      if (candidates.length >= total) break;
    }
    const cells = this.rng.sample(candidates, Math.min(candidates.length, total));
    const spare = candidates.filter((cell) => !cells.some((chosen) => sameCell(chosen, cell)));
    const specials = [...Array(s.armored).fill('armored'), ...Array(s.phantoms).fill('phantom'), ...Array(s.queens).fill('queen'),
      ...Array(s.bombers).fill('bomber'), ...Array(s.thieves).fill('thief'), ...Array(s.moles).fill('mole')];
    const regulars = Math.max(0, s.enemies - specials.length - s.snakes);
    const kinds = [...(s.boss ? ['boss'] : []), ...Array(regulars).fill('ghost'), ...specials, ...Array(s.snakes).fill('snake')];
    const enemies = new Map();
    let strongLeft = Math.min(s.strong_enemies, regulars);
    for (let i = 0; i < Math.min(cells.length, kinds.length); i++) {
      const cell = cells[i], kind = kinds[i];
      const strong = kind === 'ghost' && strongLeft > 0;
      if (strong) strongLeft--;
      const enemy = this.newEnemy(cell, strong, kind);
      if (kind === 'snake') this.laySnake(enemy, spare);
      enemies.set(enemy.id, enemy);
    }
    return enemies;
  }
  laySnake(enemy, spare) {
    this.rng.shuffle(spare);
    for (const head of [enemy.cell, ...spare]) {
      const tail = this.roomBehind([head]);
      if (tail) {
        const index = spare.findIndex((cell) => sameCell(cell, head));
        if (index >= 0) spare.splice(index, 1);
        enemy.x = head[0]; enemy.y = head[1];
        enemy.trail = tail.map(([x, y]) => [x, y]);
        enemy.came_from = tail[0];
        enemy.heading = [head[0] - tail[0][0], head[1] - tail[0][1]];
        return;
      }
    }
  }
  roomBehind(chain) {
    if (chain.length > Math.ceil(C.SNAKE_LENGTH)) return chain.slice(1);
    const ways = this.board.neighbors(chain.at(-1)).filter((cell) => this.board.isFloor(cell)
      && !chain.some((part) => sameCell(part, cell)) && C.SPAWNS.every((spawn) => manhattan(cell, spawn) >= SNAKE_TAIL_DISTANCE));
    this.rng.shuffle(ways);
    for (const cell of ways) {
      const found = this.roomBehind([...chain, cell]);
      if (found) return found;
    }
    return null;
  }
  newEnemy(cell, strong = false, kind = 'ghost') {
    const stats = enemyStats(this.settings, strong);
    const enemy = new Enemy(this.id(), cell[0], cell[1], { tier: stats.tier, speed: stats.speed, sight: stats.sight,
      smart: stats.smart, memory: stats.memory, avoid_danger: stats.avoid_danger, kind });
    if (kind === 'phantom') {
      enemy.speed = pyRound(stats.speed * 0.6, 2); enemy.smart = stats.smart * 0.5; enemy.avoid_danger = 0;
    } else if (kind === 'queen') {
      enemy.speed = pyRound(stats.speed * 0.35, 2); enemy.sight = 3; enemy.smart = 0.1; enemy.cooldown = C.QUEEN_PERIOD;
    } else if (kind === 'bomber') {
      enemy.avoid_danger = Math.max(stats.avoid_danger, 0.9); enemy.cooldown = C.BOMBER_PERIOD / 2;
    } else if (kind === 'armored') {
      enemy.speed = pyRound(stats.speed * 0.8, 2); enemy.armor = 1;
    } else if (kind === 'thief') {
      enemy.speed = pyRound(stats.speed * C.THIEF_SPEED_FACTOR, 2); enemy.sight = 0; enemy.smart = 0.75;
      enemy.memory = 0; enemy.avoid_danger = 0.85;
    } else if (kind === 'mole') {
      enemy.speed = pyRound(stats.speed * C.MOLE_SPEED_FACTOR, 2); enemy.sight = 0; enemy.smart = 0.75;
      enemy.memory = 0; enemy.avoid_danger = 0.6; enemy.cooldown = C.MOLE_PERIOD / 2;
    } else if (kind === 'boss') {
      const rank = C.BOSS_RANKS[C.bossRank(this.level)];
      enemy.speed = pyRound(stats.speed * rank.speed, 2); enemy.sight = 9; enemy.smart = 0.8; enemy.memory = 5;
      enemy.avoid_danger = 0.5; enemy.armor = rank.armor;
    }
    return enemy;
  }
  setPhase(phase) { this.phase = phase; this.phase_time = 0; }
  emit(type, data = {}) { this.events.push({ type, ...data }); }

  setDirection(index, direction, alt = null) {
    if (index >= 0 && index < this.players.length && (direction === null || direction in DIRECTIONS)) {
      this.players[index].wanted = direction;
      this.players[index].wanted_alt = alt in DIRECTIONS && alt !== direction ? alt : null;
    }
  }
  placeBomb(index) {
    if (this.phase !== 'playing' || index < 0 || index >= this.players.length) return;
    const player = this.players[index];
    if (!player.active) return;
    const cell = player.cell;
    if ([...this.bombs.values()].some((bomb) => sameCell(bomb.cell, cell)) || this.bombsOf(index) >= player.capacity) return;
    const bomb = new Bomb(this.id(), cell, index, C.BOMB_FUSE, C.BOMB_FUSE, { radius: player.radius, remote: player.remote });
    this.bombs.set(bomb.id, bomb);
    this.emit('bomb_placed', { player: index, x: cell[0], y: cell[1] });
  }
  detonate(index) {
    if (!['playing', 'level_done'].includes(this.phase) || index < 0 || index >= this.players.length) return;
    const player = this.players[index];
    if (!['alive', 'exited'].includes(player.state) || !player.remote) return;
    const mine = [...this.bombs.values()].filter((bomb) => bomb.owner === index && bomb.remote).sort(byId);
    if (mine.length) this.explode(mine[0]);
  }
  revive(index) {
    if (index < 0 || index >= this.players.length) return;
    const player = this.players[index], partner = this.revivable(player);
    if (!partner) return;
    player.lives -= C.REVIVE_COST;
    partner.lives = Math.max(partner.lives, 1);
    this.standUp(partner);
    partner.shield = C.REVIVE_SHIELD;
    this.emit('player_revived', { player: partner.index, by: index, x: pyRound(partner.x), y: pyRound(partner.y) });
  }
  revivable(player) {
    if (this.phase !== 'playing' || this.players.length < 2 || !player.active || player.lives <= C.REVIVE_COST) return null;
    const partner = this.players[1 - player.index];
    return ['dead', 'out'].includes(partner.state) ? partner : null;
  }
  togglePause() {
    if (this.phase === 'playing') this.setPhase('paused');
    else if (this.phase === 'paused') this.setPhase('playing');
  }
  update(dt) {
    this.phase_time += dt;
    if (this.phase === 'ready' && this.phase_time >= C.READY_TIME) this.setPhase('playing');
    else if (this.phase === 'playing') this.step(dt);
    else if (this.phase === 'level_done') {
      this.tickBombs(dt); this.tickFlames(dt); this.checkHits(); this.checkLevelEnd();
      if (this.phase_time >= C.LEVEL_END_TIME && !this.blastsPending()) this.finishLevel();
    }
  }
  step(dt) {
    for (const player of this.players) {
      if (player.active) { player.shield = Math.max(0, player.shield - dt); this.movePlayer(player, dt); }
      else if (player.state === 'dying') {
        player.state_time += dt;
        if (player.state_time >= C.DEATH_TIME) player.state = 'dead';
      }
    }
    this.pickItems(); this.tickBombs(dt); this.tickFlames(dt); this.tickEnemies(dt); this.checkHits(); this.checkLevelEnd();
  }
  bombsOf(index) { return [...this.bombs.values()].filter((bomb) => bomb.owner === index).length; }
  movePlayer(player, dt) {
    player.moving = false;
    if (player.wanted === null) return;
    for (const direction of [player.wanted, player.wanted_alt]) {
      if (direction === null) continue;
      const speed = C.PLAYER_SPEED + C.BOOTS_BONUS * player.boots;
      const [x, y] = moveOnGrid(player.x, player.y, direction, speed * dt, this.board.isFloor);
      if (x !== player.x || y !== player.y) {
        player.x = x; player.y = y; player.facing = direction; player.moving = true;
        return;
      }
    }
    player.facing = player.wanted;
  }
  doorLocked(item) { return item.kind === 'door' && item.burned && this.enemiesRemain(); }
  enemiesRemain() { return this.enemies.size > 0 || this.nests.length > 0; }
  pickItems() {
    for (const player of this.players) {
      let atLocked = false;
      for (const item of [...this.items.values()]) {
        if (!player.active) break;
        if (item.carried !== null) continue;
        if (Math.hypot(player.x - item.cell[0], player.y - item.cell[1]) < C.PICKUP_DISTANCE) {
          if (this.doorLocked(item)) {
            atLocked = true;
            if (!this.atLockedDoor.has(player.index)) this.emit('door_closed', { player: player.index, x: item.cell[0], y: item.cell[1] });
          } else this.applyItem(player, item);
        }
      }
      if (atLocked) this.atLockedDoor.add(player.index); else this.atLockedDoor.delete(player.index);
      if (!player.active) continue;
      for (const bone of [...this.bones.values()]) {
        if (Math.hypot(player.x - bone.cell[0], player.y - bone.cell[1]) < C.PICKUP_DISTANCE) this.takeBones(player, bone);
      }
    }
  }
  itemGivesEffect(player, kind) {
    if (kind === 'bomb') return player.capacity < C.MAX_BOMBS;
    if (kind === 'remote') return !player.remote;
    if (kind === 'fire') return player.radius < C.MAX_RADIUS;
    if (kind === 'shield') return player.armor < C.MAX_ARMOR;
    if (kind === 'boots') return player.boots < C.MAX_BOOTS;
    return true;
  }
  applyItem(player, item) {
    const kind = item.kind;
    if (kind !== 'door' && !this.itemGivesEffect(player, kind)) return;
    if (kind === 'door') {
      player.state = 'exited'; player.state_time = 0; player.wanted = null; player.moving = false;
      this.emit('player_exited', { player: player.index });
      return;
    }
    this.items.delete(item.id);
    this.emit('item_taken', { player: player.index, kind, x: item.cell[0], y: item.cell[1] });
    if (kind === 'bomb') player.capacity++;
    else if (kind === 'life') player.lives++;
    else if (kind === 'death') this.kill(player, false, 'trap');
    else if (C.MECHANIC_ITEMS.includes(kind)) {
      if (kind === 'remote') player.remote = true;
      else if (kind === 'fire') player.radius++;
      else if (kind === 'shield') player.armor++;
      else player.boots++;
    } else this.addScore(player, C.ITEM_SCORES[kind]);
  }
  addScore(player, points) {
    player.score += points;
    let gained = 0;
    while (player.score >= C.extraLifeThreshold(player.lives_bought + 1)) { player.lives_bought++; gained++; }
    if (gained) { player.lives += gained; this.emit('extra_life', { player: player.index }); }
  }
  kill(player, epic, cause, killer = null, half = false) {
    if (player.shield > 0) return;
    if (player.armor > 0) {
      player.armor--; player.shield = C.ARMOR_INVULN; this.emit('shield_saved', { player: player.index }); return;
    }
    player.state = 'dying'; player.state_time = 0; player.death_cause = cause; player.death_half = half;
    player.wanted = null; player.moving = false; player.lives = Math.max(0, player.lives - 1);
    const spoils = this.bonusBundle(player);   // что было сверх исходного — уходит в кости
    player.capacity = C.START_BOMBS; player.radius = C.BLAST_RADIUS; player.remote = false; player.armor = 0; player.boots = 0;
    for (const bomb of this.bombs.values()) if (bomb.owner === player.index && bomb.remote) {
      bomb.remote = false; bomb.fuse = C.REMOTE_DEATH_FUSE;
    }
    player.death_kind = epic ? 'super' : 'normal';
    player.death_anim = epic ? this.fall(player) : C.NORMAL_DEATH;
    player.remains = cause === 'snake' ? this.rng.choice(C.SNAKE_REMAINS) : null;
    this.dropBones(player, spoils);
    this.emit('player_died', { player: player.index, kind: player.death_kind, cause, killer });
  }
  bonusBundle(player) {
    return {
      bomb: player.capacity - C.START_BOMBS,
      fire: player.radius - C.BLAST_RADIUS,
      shield: player.armor,
      boots: player.boots,
      remote: player.remote ? 1 : 0,
    };
  }
  // Кости павшего: на каждый бонус, что у него был, — кучка в случайной свободной клетке,
  // и отдаёт она половину (0.5 округляем вверх, чтобы одна взятая вещь не пропадала зря).
  dropBones(player, spoils) {
    const piles = [];
    for (const [kind, bonus] of Object.entries(spoils)) {
      if (bonus > 0) piles.push([kind, Math.ceil(bonus / 2)]);
    }
    if (!piles.length) return;
    const taken = new Set();
    for (const item of this.items.values()) taken.add(cellKey(item.cell));
    for (const bomb of this.bombs.values()) taken.add(cellKey(bomb.cell));
    for (const bone of this.bones.values()) taken.add(cellKey(bone.cell));
    for (const flame of this.flames) taken.add(cellKey(flame.cell));
    const alive = this.players.filter((other) => other.active).map((other) => other.cell);
    const free = this.board.cellsOf(EMPTY).filter((cell) => !hasCell(taken, cell));
    const far = free.filter((cell) => alive.every((start) => manhattan(cell, start) >= 2));
    const pool = far.length >= piles.length ? far : free;
    const spots = this.rng.sample(pool, Math.min(pool.length, piles.length));
    spots.forEach((cell, i) => {
      const [kind, amount] = piles[i];
      const bone = new Bone(this.id(), cell, kind, amount);
      this.bones.set(bone.id, bone);
    });
  }
  takeBones(player, bone) {
    this.bones.delete(bone.id);
    const gained = this.grantBonus(player, bone.kind, bone.amount);
    this.emit('bones_taken', { player: player.index, kind: bone.kind, amount: gained, x: bone.cell[0], y: bone.cell[1] });
  }
  // Бонус с костей: не выше предела героя; уже на пределе — не меняется, но кости всё равно собраны.
  grantBonus(player, kind, amount) {
    if (kind === 'bomb') {
      const add = Math.min(amount, Math.max(0, C.MAX_BOMBS - player.capacity));
      player.capacity += add; return add;
    }
    if (kind === 'fire') {
      const add = Math.min(amount, Math.max(0, C.MAX_RADIUS - player.radius));
      player.radius += add; return add;
    }
    if (kind === 'shield') {
      const add = Math.min(amount, Math.max(0, C.MAX_ARMOR - player.armor));
      player.armor += add; return add;
    }
    if (kind === 'boots') {
      const add = Math.min(amount, Math.max(0, C.MAX_BOOTS - player.boots));
      player.boots += add; return add;
    }
    if (kind === 'remote') {
      if (player.remote) return 0;
      player.remote = true; return 1;
    }
    return 0;
  }
  fall(player) {
    const [dx, dy] = DIRECTIONS[player.facing], [x, y] = player.cell, back = [x - dx, y - dy];
    const free = this.board.isFloor(back) && [...this.items.values()].every((item) => !sameCell(item.cell, back));
    return free ? this.rng.choice(C.SUPER_DEATHS) : C.SUPER_DEATH_IN_PLACE;
  }
  tickBombs(dt) {
    for (const bomb of this.bombs.values()) if (!bomb.remote) bomb.fuse -= dt;
    const ready = [...this.bombs.values()].filter((bomb) => bomb.fuse <= 0).sort(byId);
    for (const bomb of ready) this.explode(bomb);
  }
  explode(bomb) {
    this.bombs.delete(bomb.id);
    this.emit('explosion', { id: bomb.id, x: bomb.cell[0], y: bomb.cell[1] });
    const caught = [];
    for (const [cell, kind] of blastCells(this.board, bomb.cell, bomb.radius)) {
      const wasWall = this.board.get(cell) === WALL;
      this.flames.push(new Flame(cell, kind, C.FLAME_TIME, bomb.owner, { bomb: bomb.id, wall: wasWall }));
      if (wasWall) this.breakWall(cell, bomb.id);
      for (const other of this.bombs.values()) if (sameCell(other.cell, cell)) caught.push(other);
    }
    caught.sort(byId).forEach((other, index) => { other.remote = false; other.fuse = Math.min(other.fuse, C.CHAIN_DELAY * (index + 1)); });
  }
  breakWall(cell, bomb = null) {
    if (this.board.get(cell) !== WALL) return;
    this.board.set(cell, EMPTY);
    this.emit('wall_destroyed', { x: cell[0], y: cell[1] });
    const key = cellKey(cell), hidden = this.hidden.get(key);
    if (hidden) {
      this.hidden.delete(key);
      const item = new Item(this.id(), cell, hidden, { revealed_by: bomb });
      this.items.set(item.id, item);
    }
  }
  tickFlames(dt) {
    for (const flame of this.flames) flame.time_left -= dt;
    this.flames = this.flames.filter((flame) => flame.time_left > 0);
    this.burnItems();
  }
  burnItems() {
    for (const item of [...this.items.values()]) {
      if (item.carried !== null) continue;
      if (!this.flames.some((flame) => sameCell(flame.cell, item.cell) && flame.bomb !== item.revealed_by)) continue;
      const [x, y] = item.cell;
      if (item.kind !== 'door') {
        this.items.delete(item.id);
        this.emit('item_destroyed', { kind: item.kind, x, y });
        if (item.kind === 'life') {
          this.nests.push(new Nest(item.cell, C.BURNED_LIFE_ENEMIES));
          this.emit('life_burned', { x, y, enemies: C.BURNED_LIFE_ENEMIES });
        }
      } else if (!item.burned) {
        item.burned = true;
        if (this.enemiesRemain()) this.emit('door_locked', { x, y });
      }
    }
  }
  dangerCells() {
    const cells = new Set(this.flames.map((flame) => cellKey(flame.cell)));
    for (const bomb of this.bombs.values()) for (const [cell] of blastCells(this.board, bomb.cell, bomb.radius)) cells.add(cellKey(cell));
    return cells;
  }
  releaseEnemies(dt) {
    const burning = new Set(this.flames.map((flame) => cellKey(flame.cell)));
    for (const nest of this.nests) {
      if (hasCell(burning, nest.cell)) continue;
      nest.wait -= dt;
      if (nest.wait <= 0) {
        const enemy = this.newEnemy(nest.cell);
        const ways = this.board.neighbors(nest.cell).filter(this.board.isFloor);
        if (ways.length) {
          const way = ways[nest.left % ways.length];
          enemy.heading = [way[0] - nest.cell[0], way[1] - nest.cell[1]];
        }
        this.enemies.set(enemy.id, enemy);
        nest.left--; nest.wait = C.BURNED_LIFE_PAUSE;
        this.emit('enemy_released', { id: enemy.id, x: nest.cell[0], y: nest.cell[1], tier: enemy.tier });
      }
    }
    this.nests = this.nests.filter((nest) => nest.left > 0);
  }
  tickEnemies(dt) {
    this.releaseEnemies(dt);
    const blocked = new Set([...this.bombs.values()].map((bomb) => cellKey(bomb.cell)));
    for (const flame of this.flames) if (flame.wall) blocked.add(cellKey(flame.cell));
    const danger = this.bombs.size || this.flames.length ? this.dangerCells() : new Set();
    for (const enemy of [...this.enemies.values()]) {
      enemy.invuln = Math.max(0, enemy.invuln - dt); enemy.flee = Math.max(0, enemy.flee - dt);
      if (enemy.kind === 'queen') this.queenSpawn(enemy, dt);
      else if (enemy.kind === 'bomber') this.bomberBomb(enemy, dt);
      else if (enemy.kind === 'thief') this.thiefAct(enemy, dt);
      else if (enemy.kind === 'mole') this.moleAct(enemy, dt);
      if (enemy.burrowed > 0) continue;
      if (['thief', 'mole'].includes(enemy.kind) && enemy.flee <= 0) {
        const goal = ai.goalFor(enemy, this.board, this.items, this.players, this.rng);
        enemy.chasing = goal !== null; enemy.last_seen = goal;
      }
      if (!['thief', 'mole'].includes(enemy.kind)) ai.perceive(enemy, this.players, dt);
      if (enemy.kind === 'phantom') this.moveEnemy(enemy, dt, new Set([...this.bombs.values()].map((bomb) => cellKey(bomb.cell))), new Set());
      else this.moveEnemy(enemy, dt, blocked, danger);
    }
    this.checkFrenzy();
  }
  thiefAct(thief, dt) {
    if (thief.loot !== null) {
      const item = this.items.get(thief.loot);
      if (!item) thief.loot = null;
      else {
        item.cell = thief.cell;
        const hideAt = this.board.neighbors(thief.cell).find((cell) => this.board.get(cell) === WALL && !this.hidden.has(cellKey(cell)));
        if (hideAt) {
          this.items.delete(item.id); thief.loot = null; this.hidden.set(cellKey(hideAt), item.kind);
          this.emit('loot_hidden', { id: thief.id, kind: item.kind, x: hideAt[0], y: hideAt[1] });
          return;
        }
      }
    }
    const near = this.players.filter((player) => player.active && Math.hypot(player.x - thief.x, player.y - thief.y) < C.THIEF_PANIC_RADIUS);
    if (near.length) {
      if (thief.loot !== null) {
        const item = this.items.get(thief.loot);
        thief.loot = null;
        if (item) {
          item.carried = null;
          this.emit('loot_dropped', { id: thief.id, kind: item.kind, x: item.cell[0], y: item.cell[1] });
        }
      }
      const threat = near.reduce((best, player) => Math.hypot(player.x - thief.x, player.y - thief.y)
        < Math.hypot(best.x - thief.x, best.y - thief.y) ? player : best);
      thief.last_seen = threat.cell; thief.memory_left = C.THIEF_FLEE; thief.flee = C.THIEF_FLEE;
      return;
    }
    if (thief.loot === null) for (const item of this.items.values()) {
      if (item.carried === null && item.kind !== 'door' && sameCell(item.cell, thief.cell)) {
        item.carried = thief.id; thief.loot = item.id;
        this.emit('loot_grabbed', { id: thief.id, kind: item.kind, x: item.cell[0], y: item.cell[1] });
        break;
      }
    }
  }
  moleAct(mole, dt) {
    if (mole.burrowed > 0) {
      mole.burrowed -= dt;
      const burning = new Set(this.flames.map((flame) => cellKey(flame.cell)));
      const walls = this.board.neighbors(mole.cell).filter((cell) => this.board.get(cell) === WALL && !hasCell(burning, cell));
      if (walls.length) this.breakWall(this.rng.choice(walls));
      const reach = new Set([cellKey(mole.cell), ...this.board.neighbors(mole.cell).map(cellKey)]);
      for (const item of [...this.items.values()]) if (item.carried === null && item.kind !== 'door' && hasCell(reach, item.cell)) {
        this.items.delete(item.id);
        this.emit('mole_ate', { id: mole.id, kind: item.kind, x: item.cell[0], y: item.cell[1] });
        break;
      }
      if (mole.burrowed <= 0) {
        mole.target = null;
        this.emit('mole_surfaced', { id: mole.id, x: pyRound(mole.x, 3), y: pyRound(mole.y, 3) });
      }
      return;
    }
    mole.cooldown -= dt;
    if (mole.cooldown <= 0) {
      mole.burrowed = C.MOLE_BURROW_TIME; mole.cooldown = C.MOLE_PERIOD; mole.target = null;
      this.emit('mole_burrowed', { id: mole.id, x: pyRound(mole.x, 3), y: pyRound(mole.y, 3) });
    }
  }
  queenSpawn(queen, dt) {
    queen.cooldown -= dt;
    if (queen.cooldown > 0) return;
    const children = [...this.enemies.values()].filter((enemy) => enemy.mother === queen.id).length;
    if (children >= C.QUEEN_MAX_CHILDREN || this.flames.some((flame) => sameCell(flame.cell, queen.cell))) return;
    const child = this.newEnemy(queen.cell);
    child.tier = 0; child.mother = queen.id;
    const ways = this.board.neighbors(queen.cell).filter(this.board.isFloor);
    if (ways.length) {
      const way = ways[children % ways.length];
      child.heading = [way[0] - queen.cell[0], way[1] - queen.cell[1]];
    }
    this.enemies.set(child.id, child); queen.cooldown = C.QUEEN_PERIOD;
    this.emit('enemy_released', { id: child.id, x: queen.cell[0], y: queen.cell[1], tier: 0 });
  }
  bomberBomb(enemy, dt) {
    enemy.cooldown -= dt;
    if (enemy.cooldown > 0 || !enemy.chasing) return;
    const cell = enemy.cell;
    if ([...this.bombs.values()].some((bomb) => sameCell(bomb.cell, cell))) return;
    if ([...this.bombs.values()].filter((bomb) => bomb.owner === C.ENEMY_BOMB_OWNER).length >= C.BOMBER_MAX_BOMBS) return;
    const bomb = new Bomb(this.id(), cell, C.ENEMY_BOMB_OWNER, C.BOMB_FUSE, C.BOMB_FUSE, { radius: C.BOMBER_RADIUS });
    this.bombs.set(bomb.id, bomb); enemy.cooldown = C.BOMBER_PERIOD; enemy.flee = C.BOMBER_FLEE;
    this.emit('bomb_placed', { player: C.ENEMY_BOMB_OWNER, x: cell[0], y: cell[1] });
  }
  checkFrenzy() {
    if (this.nests.length || this.enemies.size !== 1) return;
    const enemy = this.enemies.values().next().value;
    if (enemy.enraged || ['queen', 'boss', 'snake', 'thief', 'mole'].includes(enemy.kind)) return;
    enemy.enraged = true;
    enemy.speed = Math.min(pyRound(enemy.speed * C.FRENZY_SPEED_FACTOR, 2), C.FRENZY_SPEED_CAP);
    enemy.sight = Math.max(enemy.sight, C.FRENZY_SIGHT); enemy.smart = Math.max(enemy.smart, C.FRENZY_SMART);
    enemy.memory = Math.max(enemy.memory, C.FRENZY_MEMORY);
    this.emit('enemy_enraged', { id: enemy.id, x: pyRound(enemy.x, 3), y: pyRound(enemy.y, 3) });
  }
  moveEnemy(enemy, dt, blocked, danger) {
    if (enemy.wait > 0) { enemy.wait -= dt; return; }
    const isSnake = enemy.kind === 'snake';
    if (enemy.target !== null && hasCell(blocked, enemy.target) && !sameCell(enemy.target, enemy.cell)) {
      if (isSnake) snake.foldSnake(enemy);
      const back = enemy.came_from;
      enemy.came_from = enemy.target;
      enemy.target = back !== null && !hasCell(blocked, back) ? back : null;
    }
    if (enemy.target === null) {
      const here = enemy.cell;
      if (enemy.x !== here[0] || enemy.y !== here[1]) enemy.target = here;
      else {
        let closed = new Set(blocked);
        const behind = isSnake ? snake.snakeBehind(enemy) : null;
        if (behind) closed.add(cellKey(behind));
        let step = ai.chooseStep(enemy, this.board, closed, danger, this.rng);
        if (step === null && isSnake) {
          const back = snake.snakeBehind(enemy);
          const deadEnd = !this.board.neighbors(here).some((cell) => this.board.isFloor(cell) && !hasCell(closed, cell));
          if (deadEnd && back !== null && this.board.isFloor(back) && !hasCell(blocked, back)) step = back;
        }
        if (step === null) { enemy.wait = ENEMY_REST; return; }
        enemy.came_from = here; enemy.target = step;
        enemy.heading = [step[0] - here[0], step[1] - here[1]];
        if (isSnake) snake.leaveCell(enemy, here);
      }
    }
    const [tx, ty] = enemy.target, dx = tx - enemy.x, dy = ty - enemy.y;
    const length = Math.hypot(dx, dy), distance = enemy.speed * dt;
    if (length <= distance) { enemy.x = tx; enemy.y = ty; enemy.target = null; }
    else { enemy.x += dx / length * distance; enemy.y += dy / length * distance; }
  }
  checkHits() {
    const fire = new Map(), close = new Set();
    for (const flame of this.flames) {
      const key = cellKey(flame.cell);
      if (!fire.has(key)) fire.set(key, flame.owner);
      if (flame.kind === 'near') close.add(key);
    }
    if (fire.size) {
      for (const player of this.players) {
        const hit = [...touchedCells(player.x, player.y, C.HITBOX)].filter((key) => fire.has(key));
        if (player.active && hit.length) {
          const sorted = hit.map((key) => key.split(',').map(Number)).sort(compareCells);
          const atPlayer = cellKey(player.cell);
          const killer = fire.get(fire.has(atPlayer) ? atPlayer : cellKey(sorted[0]));
          this.kill(player, close.has(cellKey(player.cell)), 'bomb', killer >= 0 ? killer : null);
        }
      }
      for (const enemy of [...this.enemies.values()]) {
        if (enemy.invuln > 0 || enemy.burrowed > 0) continue;
        const hit = [...this.enemyCells(enemy)].filter((key) => fire.has(key));
        if (!hit.length) continue;
        const first = hit.map((key) => key.split(',').map(Number)).sort(compareCells)[0];
        const owner = fire.get(cellKey(first));
        if (enemy.armor > 0) {
          enemy.armor--; enemy.invuln = C.ARMOR_INVULN;
          if (enemy.kind === 'boss') {
            const rankIndex = C.bossRank(this.level), rank = C.BOSS_RANKS[rankIndex];
            enemy.speed = Math.min(pyRound(enemy.speed * rank.speedup, 2), pyRound(C.PLAYER_SPEED * 0.95, 2));
            this.bossMinions(enemy);
            this.emit('boss_phase', { id: enemy.id, armor: enemy.armor, rank: rankIndex, x: pyRound(enemy.x, 3), y: pyRound(enemy.y, 3) });
          } else {
            enemy.speed = Math.min(pyRound(enemy.speed * C.ARMORED_SPEEDUP, 2), pyRound(C.PLAYER_SPEED * 0.95, 2));
            this.emit('armor_cracked', { id: enemy.id, armor: enemy.armor, x: pyRound(enemy.x, 3), y: pyRound(enemy.y, 3) });
          }
          continue;
        }
        const isSnake = enemy.kind === 'snake';
        const factor = isSnake ? C.SNAKE_SCORE_FACTOR : (C.KIND_SCORE_FACTOR[enemy.kind] ?? 1);
        const points = enemy.kind === 'boss' ? C.BOSS_SCORE * (C.bossRank(this.level) + 1) : C.ENEMY_SCORES[enemy.tier] * factor;
        this.enemies.delete(enemy.id);
        if (enemy.loot !== null) {
          const dropped = this.items.get(enemy.loot);
          if (dropped) {
            dropped.carried = null;
            this.emit('loot_dropped', { id: enemy.id, kind: dropped.kind, x: dropped.cell[0], y: dropped.cell[1] });
          }
        }
        if (owner >= 0) this.addScore(this.players[owner], points);
        this.emit('enemy_killed', { id: enemy.id, x: pyRound(enemy.x, 3), y: pyRound(enemy.y, 3), tier: enemy.tier,
          player: owner >= 0 ? owner : null, score: owner >= 0 ? points : 0, kind: enemy.kind,
          body: isSnake ? this.bodyForBrowser(enemy) : [] });
        if (enemy.kind === 'boss') this.revealBossDoor();
        if (!this.enemiesRemain()) {
          const doors = [...this.items.values()].filter((item) => item.kind === 'door' && item.burned);
          this.emit('all_enemies_killed', { door_unlocked: doors.length > 0,
            x: doors.length ? doors[0].cell[0] : null, y: doors.length ? doors[0].cell[1] : null });
        }
      }
    }
    for (const player of this.players) for (const enemy of this.enemies.values()) {
      if (enemy.kind === 'thief' || enemy.burrowed > 0) continue;
      const touch = enemy.kind === 'boss' ? C.BOSS_TOUCH_DISTANCE : C.ENEMY_TOUCH_DISTANCE;
      if (player.active && this.enemyPoints(enemy).some(([x, y]) => Math.hypot(player.x - x, player.y - y) < touch)) {
        this.kill(player, false, enemy.kind === 'snake' ? 'snake' : 'enemy', null, C.BIG_EATERS.includes(enemy.kind));
      }
    }
  }
  bossMinions(boss) {
    const rank = C.BOSS_RANKS[C.bossRank(this.level)];
    const found = this.board.neighbors(boss.cell).filter(this.board.isFloor);
    const ways = found.length ? found : [boss.cell];
    for (let number = 0; number < rank.minions; number++) {
      const cell = ways[number % ways.length];
      let minion;
      if (rank.minion === 'snake') {
        minion = this.newEnemy(cell, false, 'snake');
        const spare = this.board.cellsOf(EMPTY).filter((cell) => C.SPAWNS.every((spawn) => manhattan(cell, spawn) >= SNAKE_TAIL_DISTANCE));
        this.laySnake(minion, spare);
      } else minion = this.newEnemy(cell);
      minion.invuln = C.ARMOR_INVULN;
      this.enemies.set(minion.id, minion);
      this.emit('enemy_released', { id: minion.id, x: minion.cell[0], y: minion.cell[1], tier: minion.tier });
    }
  }
  revealBossDoor() {
    const active = this.players.filter((player) => player.active).map((player) => player.cell);
    const starts = active.length ? active : C.SPAWNS;
    const taken = new Set([...this.items.values()].map((item) => cellKey(item.cell)));
    for (const bomb of this.bombs.values()) taken.add(cellKey(bomb.cell));
    const free = this.board.cellsOf(EMPTY).filter((cell) => !hasCell(taken, cell));
    let far = [];
    for (const distance of [DOOR_MIN_DISTANCE, 4, 2, 0]) {
      far = free.filter((cell) => starts.every((start) => manhattan(cell, start) >= distance));
      if (far.length) break;
    }
    const cell = this.rng.choice(far.length ? far : free);
    const item = new Item(this.id(), cell, 'door');
    this.items.set(item.id, item);
    this.emit('door_appeared', { x: cell[0], y: cell[1] });
  }
  inWall(enemy) { return enemy.kind === 'phantom' && this.board.get(enemy.cell) === WALL; }
  enemyPoints(enemy) {
    if (this.inWall(enemy) || enemy.burrowed > 0) return [];
    return enemy.kind === 'snake' ? snake.snakeBody(enemy, 0.25) : [[enemy.x, enemy.y]];
  }
  enemyCells(enemy) {
    if (this.inWall(enemy) || enemy.burrowed > 0) return new Set();
    if (enemy.kind !== 'snake') return touchedCells(enemy.x, enemy.y, enemy.kind === 'boss' ? C.BOSS_HITBOX : C.HITBOX);
    const cells = new Set();
    for (const [x, y] of snake.snakeBody(enemy, 0.5)) for (const key of touchedCells(x, y, C.HITBOX)) cells.add(key);
    return cells;
  }
  bodyForBrowser(enemy) { return snake.snakeBody(enemy, 0.25).slice(1).map(([x, y]) => [pyRound(x, 3), pyRound(y, 3)]); }
  pathForBrowser(enemy) { return snake.snakePath(enemy).map(([x, y]) => [pyRound(x, 3), pyRound(y, 3)]); }
  blastsPending() { return this.flames.length > 0 || [...this.bombs.values()].some((bomb) => !bomb.remote); }
  checkLevelEnd() {
    if (this.players.some((player) => ['alive', 'dying'].includes(player.state))) return;
    if (this.phase !== 'level_done') {
      this.result = this.players.some((player) => player.state === 'exited') ? 'next' : 'retry';
      this.setPhase('level_done'); this.emit('level_done', { result: this.result });
    }
  }
  finishLevel() {
    if (this.players.every((player) => player.lives === 0)) {
      this.setPhase('game_over'); this.emit('game_over', { level: this.level, score: this.totalScore }); return;
    }
    if (this.result === 'next') this.level++;
    this.startLevel();
  }
  look(enemy) {
    let dx, dy;
    if (enemy.chasing && enemy.last_seen !== null) { dx = enemy.last_seen[0] - enemy.x; dy = enemy.last_seen[1] - enemy.y; }
    else [dx, dy] = enemy.heading;
    const length = Math.hypot(dx, dy);
    return length > 1e-6 ? [pyRound(dx / length, 2), pyRound(dy / length, 2)] : [0, 0];
  }
  get totalScore() { return this.players.reduce((sum, player) => sum + player.score, 0); }
  snapshot() {
    const events = this.events;
    this.events = [];
    const r = (value) => pyRound(value, 3);
    return {
      type: 'state', phase: this.phase, level: this.level, result: this.result, grid: this.board.encode(),
      players: this.players.map((player) => ({
        index: player.index, name: player.name, x: r(player.x), y: r(player.y), facing: player.facing,
        moving: player.moving, state: player.state, death: player.death_kind, death_anim: player.death_anim,
        cause: player.death_cause, half: player.death_half, remains: player.remains, lives: player.lives,
        score: player.score, bombs: Math.max(0, player.capacity - this.bombsOf(player.index)),
        can_revive: this.revivable(player) !== null, shield: player.shield > 0, remote: player.remote,
        radius: player.radius, armor: player.armor, boots: player.boots, capacity: player.capacity,
      })),
      enemies: [...this.enemies.values()].map((enemy) => ({
        id: enemy.id, x: r(enemy.x), y: r(enemy.y), tier: enemy.tier, chasing: enemy.chasing, look: this.look(enemy),
        kind: enemy.kind, path: enemy.kind === 'snake' ? this.pathForBrowser(enemy) : [], armor: enemy.armor,
        enraged: enemy.enraged, in_wall: this.inWall(enemy), burrowed: enemy.burrowed > 0, loot: enemy.loot !== null,
        rank: enemy.kind === 'boss' ? C.bossRank(this.level) : enemy.kind === 'snake' ? C.snakeRank(this.level) : 0,
      })),
      bombs: [...this.bombs.values()].map((bomb) => ({ id: bomb.id, x: bomb.cell[0], y: bomb.cell[1], owner: bomb.owner,
        progress: r(1 - bomb.fuse / bomb.total), remote: bomb.remote })),
      flames: this.flames.map((flame) => ({ x: flame.cell[0], y: flame.cell[1], kind: flame.kind })),
      items: [...this.items.values()].filter((item) => item.carried === null).map((item) => ({
        id: item.id, x: item.cell[0], y: item.cell[1], kind: item.kind, locked: this.doorLocked(item),
      })),
      bones: [...this.bones.values()].map((bone) => ({ id: bone.id, x: bone.cell[0], y: bone.cell[1], kind: bone.kind })),
      events,
    };
  }
}
