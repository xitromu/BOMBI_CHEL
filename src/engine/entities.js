import { BLAST_RADIUS, START_BOMBS, START_LIVES } from './config.js';
import { cellOf } from './movement.js';

export class Player {
  constructor(index, name, { facing = 'right' } = {}) {
    Object.assign(this, {
      index, name, x: 0, y: 0, facing, wanted: null, wanted_alt: null, moving: false,
      lives: START_LIVES, score: 0, lives_bought: 0, capacity: START_BOMBS, radius: BLAST_RADIUS,
      remote: false, armor: 0, boots: 0, state: 'alive', state_time: 0, shield: 0,
      death_kind: null, death_anim: null, death_cause: null, death_half: false, remains: null,
    });
  }
  get cell() { return cellOf(this.x, this.y); }
  get active() { return this.state === 'alive'; }
}

export class Enemy {
  constructor(id, x, y, { tier = 0, speed = 0, sight = 3, smart = 0, memory = 0, avoid_danger = 0,
    target = null, came_from = null, heading = [0, 0], chasing = false, last_seen = null, memory_left = 0,
    wait = 0, kind = 'ghost', trail = [], armor = 0, invuln = 0, mother = null, cooldown = 0,
    flee = 0, enraged = false, loot = null, burrowed = 0 } = {}) {
    Object.assign(this, { id, x, y, tier, speed, sight, smart, memory, avoid_danger, target, came_from,
      heading, chasing, last_seen, memory_left, wait, kind, trail, armor, invuln, mother, cooldown,
      flee, enraged, loot, burrowed });
  }
  get cell() { return cellOf(this.x, this.y); }
}

export class Bomb {
  constructor(id, cell, owner, fuse, total, { radius = BLAST_RADIUS, remote = false } = {}) {
    Object.assign(this, { id, cell: [...cell], owner, fuse, total, radius, remote });
  }
}

export class Flame {
  constructor(cell, kind, time_left, owner, { bomb = 0, wall = false } = {}) {
    Object.assign(this, { cell: [...cell], kind, time_left, owner, bomb, wall });
  }
}

export class Nest {
  constructor(cell, left, wait = 0) { Object.assign(this, { cell: [...cell], left, wait }); }
}

export class Item {
  constructor(id, cell, kind, { revealed_by = null, burned = false, carried = null } = {}) {
    Object.assign(this, { id, cell: [...cell], kind, revealed_by, burned, carried });
  }
}

// Кости павшего героя: кучка в клетке, kind — какой бонус она отдаёт (bomb/fire/shield/boots/remote),
// amount — сколько. Лежит, пока кто-нибудь живой не подберёт; второй раз не собирается.
export class Bone {
  constructor(id, cell, kind, amount) { Object.assign(this, { id, cell: [...cell], kind, amount }); }
}
