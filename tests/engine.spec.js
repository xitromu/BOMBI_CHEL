let E;
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const assert = (condition, message = 'assertion failed') => { if (!condition) throw new Error(message); };
const equal = (actual, expected, message = '') => {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${message}\nОжидалось: ${b}\nПолучено: ${a}`);
};
const close = (actual, expected, tolerance = 1e-8) => assert(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const cells = (list) => list.map(E.cellKey).sort();
const makeGame = (players = 1, seed = 1, level = 1, board = null) => {
  const game = new E.Game(players, new E.Random(seed), level);
  if (board) { game.board = board; game.hidden = new Map(); game.enemies = new Map(); }
  game.phase = 'playing';
  return game;
};
const run = (game, seconds, dt = 1 / 30) => { for (let i = 0; i < Math.round(seconds / dt); i++) game.update(dt); };
const setEnemies = (game, enemies) => { game.enemies = new Map(enemies.map((enemy) => [enemy.id, enemy])); };
const addEnemy = (game, enemy) => { game.enemies.set(enemy.id, enemy); return enemy; };
const enemy = (id, x, y, options = {}) => new E.Enemy(id, x, y, { tier: 0, speed: 0, ...options });
const bomb = (game, id, cell, fuse = 0.05, owner = 0, options = {}) => {
  const value = new E.Bomb(id, cell, owner, fuse, E.C.BOMB_FUSE, options);
  game.bombs.set(id, value);
  return value;
};
const item = (game, id, cell, kind) => {
  const value = new E.Item(id, cell, kind);
  game.items.set(id, value);
  return value;
};
const farPlayer = (game) => { game.players[0].x = 14; game.players[0].y = 14; };
const dummy = (game) => addEnemy(game, enemy(9999, 14, 12));
const give = (game, kind) => {
  const player = game.players[0], value = new E.Item(777, player.cell, kind);
  game.items.set(value.id, value);
  game.applyItem(player, value);
};
const keepCorners = () => new Set([[0, 0], [1, 0], [0, 1], [14, 14], [13, 14], [14, 13]].map(E.cellKey));
const pathLength = (points) => points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - points[i][0], point[1] - points[i][1]), 0);

function assertConnected(board) {
  const seen = new Set(), stack = [[0, 0]];
  while (stack.length) {
    const cell = stack.pop(), key = E.cellKey(cell);
    if (seen.has(key) || board.get(cell) === E.PILLAR) continue;
    seen.add(key);
    stack.push(...board.neighbors(cell));
  }
  const expected = board.cellsOf(E.EMPTY).concat(board.cellsOf(E.WALL));
  equal(seen.size, expected.length, 'Поле разорвано колоннами');
}

// Python-совместимый генератор нужен для воспроизводимых уровней и проверок.
test('Random совпадает с Python random.Random', () => {
  const rng = new E.Random(1234);
  equal([rng.random(), rng.random(), rng.random()], [0.9664535356921388, 0.4407325991753527, 0.007491470058587191]);
  equal(new E.Random(5).sample(Array.from({ length: 20 }, (_, i) => i), 5), [19, 8, 11, 16, 0]);
  const shuffled = new E.Random(2027).shuffle(['classic', 'blocks', 'bastions', 'ring', 'cross', 'colonnade']);
  equal(shuffled, ['bastions', 'blocks', 'cross', 'colonnade', 'ring', 'classic']);
});
test('Поле содержит 49 колонн, 40 стен и свободные углы', () => {
  const board = E.Board.generate(new E.Random(5), 40, keepCorners());
  equal(board.cellsOf(E.PILLAR).length, 49); equal(board.cellsOf(E.WALL).length, 40);
  for (const key of keepCorners()) equal(board.get(key.split(',').map(Number)), E.EMPTY);
  equal(board.encode().length, 225); assertConnected(board);
});
test('Все шесть узоров колонн симметричны и связны', () => {
  for (const [name, pillars] of Object.entries(E.PILLAR_PATTERNS)) {
    const board = E.Board.empty(name);
    equal(cells(board.cellsOf(E.PILLAR)), [...pillars].sort(), name);
    for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
      equal(board.get([x, y]) === E.PILLAR, board.get([14 - x, 14 - y]) === E.PILLAR, name);
    }
    assertConnected(board);
  }
});
test('Бастионы имеют центральный крест из пяти клеток', () => {
  const board = E.Board.empty('bastions');
  for (let i = 5; i < 10; i++) { equal(board.get([7, i]), E.PILLAR); equal(board.get([i, 7]), E.PILLAR); }
  for (const i of [0, 1, 2, 3, 4, 10, 11, 12, 13, 14]) { equal(board.get([7, i]), E.EMPTY); equal(board.get([i, 7]), E.EMPTY); }
});
test('Нечётные уровни перебирают шесть узоров', () => {
  for (let level = 1; level < 25; level += 2) {
    const game = new E.Game(1, new E.Random(level), level);
    const expected = E.PILLAR_PATTERN_SEQUENCE[Math.floor((level - 1) / 2) % 6];
    equal(cells(game.board.cellsOf(E.PILLAR)), [...E.PILLAR_PATTERNS[expected]].sort(), `Уровень ${level}`);
  }
});
test('Чётные уровни совпадают с классической генерацией', () => {
  for (let level = 2; level < 13; level += 2) {
    const game = new E.Game(1, new E.Random(100 + level), level);
    const old = E.Board.generate(new E.Random(100 + level), E.forLevel(level).walls, keepCorners());
    equal(game.board.encode(), old.encode(), `Уровень ${level}`);
  }
});
test('Все планировки сохраняют узор и связность', () => {
  for (const layout of ['random', 'corridor', 'island', 'spiral']) for (const name of Object.keys(E.PILLAR_PATTERNS)) for (let seed = 0; seed < 4; seed++) {
    const board = E.Board.withLayout(new E.Random(seed), 70, keepCorners(), layout, name);
    equal(cells(board.cellsOf(E.PILLAR)), [...E.PILLAR_PATTERNS[name]].sort());
    assertConnected(board);
  }
});
test('Герой идёт по коридору и останавливается у колонны', () => {
  const board = E.Board.empty(); let x = 0, y = 0;
  for (let i = 0; i < 200; i++) [x, y] = E.moveOnGrid(x, y, 'down', 0.1, board.isFloor);
  equal([x, y], [0, 14]);
  equal(E.moveOnGrid(0, 1, 'right', 0.1, board.isFloor), [0, 1]);
});
test('Мягкий поворот прощает промах 0.8 клетки', () => {
  const board = E.Board.empty(); let x = 2.8, y = 0;
  for (let i = 0; i < 20; i++) [x, y] = E.moveOnGrid(x, y, 'down', 0.1, board.isFloor);
  equal(x, 2); assert(y > 0.5);
});
test('Мягкий поворот подтягивает к оси прохода', () => {
  const board = E.Board.empty(); let [x, y] = E.moveOnGrid(0, 2.2, 'right', 0.1, board.isFloor);
  equal(x, 0); close(y, 2.1);
  [x, y] = E.moveOnGrid(x, y, 'right', 0.2, board.isFloor); equal(y, 2);
});
test('Взрыв образует крест и останавливается у колонн', () => {
  const board = E.Board.empty();
  equal(cells(E.blastCells(board, [2, 2]).map(([cell]) => cell)), cells([[2, 2], [1, 2], [0, 2], [3, 2], [4, 2], [2, 1], [2, 0], [2, 3], [2, 4]]));
  equal(cells(E.blastCells(board, [2, 1]).map(([cell]) => cell)), cells([[2, 1], [2, 0], [2, 2], [2, 3]]));
});
test('Стена сгорает и останавливает огонь', () => {
  const board = E.Board.empty(); board.set([0, 1], E.WALL);
  const result = cells(E.blastCells(board, [0, 0]).map(([cell]) => cell));
  assert(result.includes('0,1')); assert(!result.includes('0,2'));
});
test('Бомба разрушает стену и открывает сундук', () => {
  const board = E.Board.empty(); board.set([2, 0], E.WALL);
  const game = makeGame(1, 1, 1, board); game.hidden.set(E.cellKey([2, 0]), 'chest');
  game.placeBomb(0); game.setDirection(0, 'down'); run(game, 1); game.setDirection(0, 'right'); run(game, 0.4); run(game, E.C.BOMB_FUSE);
  equal(board.get([2, 0]), E.EMPTY); equal([...game.items.values()].map((value) => value.kind), ['chest']); equal(game.players[0].state, 'alive');
});
test('Цепная реакция идёт волной', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  player.x = 4; game.placeBomb(0); player.capacity = 5; player.x = 6; game.placeBomb(0); farPlayer(game);
  const [first, second] = game.bombs.values(); second.fuse = 100;
  run(game, E.C.BOMB_FUSE + 0.05); equal([...game.bombs.keys()], [second.id]);
  run(game, E.C.CHAIN_DELAY + 0.05); equal(game.bombs.size, 0);
});
test('Цепная волна идёт от ранней бомбы к поздней', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; player.capacity = 5;
  for (const x of [4, 2, 6]) { player.x = x; player.y = 0; game.placeBomb(0); }
  farPlayer(game); const [middle, left, right] = game.bombs.values(); left.fuse = right.fuse = 100;
  const order = [];
  for (let i = 0; i < 200; i++) { game.update(1 / 30); order.push(...game.snapshot().events.filter((e) => e.type === 'explosion').map((e) => e.x)); }
  equal(order, [4, 2, 6]);
});
test('Огонь убивает героя и врага и начисляет очки', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); addEnemy(game, enemy(99, 2, 0)); game.placeBomb(0); run(game, E.C.BOMB_FUSE + 0.1);
  const player = game.players[0]; equal(player.state, 'dying'); equal(player.death_kind, 'super'); equal(player.lives, 4); equal(game.enemies.size, 0); equal(player.score, 100);
  equal(game.snapshot().events.find((e) => e.type === 'player_died').killer, 0);
});
test('Бомба не сжигает открытый ею бонус, следующая сжигает', () => {
  const board = E.Board.empty(); board.set([2, 0], E.WALL); const game = makeGame(1, 1, 1, board);
  game.hidden.set(E.cellKey([2, 0]), 'gems'); game.players[0].x = 4; game.placeBomb(0); farPlayer(game); run(game, E.C.BOMB_FUSE + E.C.FLAME_TIME);
  equal([...game.items.values()].map((i) => i.kind), ['gems']);
  game.players[0].x = 0; game.players[0].y = 0; game.placeBomb(0); farPlayer(game); run(game, E.C.BOMB_FUSE + 0.1); equal(game.items.size, 0);
});
test('Взорванная дверь заперта, пока живы враги', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); item(game, 1, [2, 0], 'door'); addEnemy(game, enemy(9, 14, 14));
  game.placeBomb(0); game.setDirection(0, 'down'); run(game, 1); game.setDirection(0, null); run(game, E.C.BOMB_FUSE);
  assert(game.items.get(1).burned); assert(game.snapshot().items[0].locked);
  game.players[0].x = 2; game.players[0].y = 0; run(game, 0.5); equal(game.players[0].state, 'alive');
  game.enemies.clear(); run(game, 0.1); equal(game.players[0].state, 'exited');
});
test('Сильный враг стоит больше очков', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); setEnemies(game, [enemy(1, 2, 0), enemy(2, 0, 2, { tier: 3 })]); game.placeBomb(0); farPlayer(game); run(game, E.C.BOMB_FUSE + 0.1); equal(game.players[0].score, 1100);
});
test('После гибели уровень переигрывается', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); game.placeBomb(0); run(game, E.C.BOMB_FUSE + E.C.FLAME_TIME + 2);
  equal(game.phase, 'level_done'); equal(game.result, 'retry'); run(game, 1); equal(game.phase, 'ready'); equal(game.level, 1); equal(game.players[0].state, 'alive');
});
test('Уровень ждёт последние бомбы обоих героев', () => {
  const game = makeGame(2, 1, 1, E.Board.empty());
  for (const [index, x] of [[0, 0], [1, 14]]) { const p = game.players[index]; p.remote = true; p.x = x; game.placeBomb(index); }
  setEnemies(game, [enemy(99, 2, 0), enemy(98, 12, 14)]);
  for (const player of game.players) game.kill(player, false, 'enemy');
  run(game, E.C.DEATH_TIME + 0.2); equal(game.phase, 'level_done'); equal(game.bombs.size, 2); equal(game.enemies.size, 2);
  run(game, 0.4); equal(game.bombs.size, 0); assert(game.flames.length); equal(game.enemies.size, 0); equal(game.players[0].score, 100); equal(game.players[1].score, 100);
  run(game, E.C.FLAME_TIME); equal(game.phase, 'level_done'); run(game, E.C.LEVEL_END_TIME); equal(game.phase, 'ready');
});
test('Дальний огонь даёт обычную гибель', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); game.players[0].x = 2; game.placeBomb(0); game.players[0].x = 0; run(game, E.C.BOMB_FUSE + 0.1);
  equal(game.players[0].state, 'dying'); equal(game.players[0].death_kind, 'normal');
});
test('Движок выбирает варианты падения героя', () => {
  const seen = new Set();
  for (let seed = 0; seed < 30; seed++) {
    const game = makeGame(1, seed, 1, E.Board.empty()); game.players[0].x = 2; game.placeBomb(0); run(game, E.C.BOMB_FUSE + 0.1);
    const player = game.snapshot().players[0]; equal(player.death, 'super'); assert(E.C.SUPER_DEATHS.includes(player.death_anim)); seen.add(player.death_anim);
  }
  equal([...seen].sort(), [...E.C.SUPER_DEATHS].sort());
  for (const [bombCell, heroCell, facing, wall] of [[[0, 0], [0, 0], 'right', null], [[2, 1], [2, 1], 'right', null], [[2, 1], [2, 2], 'left', [3, 2]]]) {
    const game = makeGame(1, 1, 1, E.Board.empty()); if (wall) game.board.set(wall, E.WALL);
    game.players[0].x = bombCell[0]; game.players[0].y = bombCell[1]; game.placeBomb(0);
    game.players[0].x = heroCell[0]; game.players[0].y = heroCell[1]; game.players[0].facing = facing; run(game, E.C.BOMB_FUSE + 0.1);
    equal(game.snapshot().players[0].death_anim, E.C.SUPER_DEATH_IN_PLACE);
  }
});
test('Герои проходят мимо бомб, враги нет', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()); game.players[1].x = 4; game.players[1].y = 0; game.placeBomb(1); game.setDirection(0, 'right'); run(game, 2); assert(game.players[0].x > 5);
  const other = makeGame(1, 1, 1, E.Board.empty()); farPlayer(other); bomb(other, 998, [2, 0], E.C.BOMB_FUSE); addEnemy(other, enemy(1, 0, 0, { speed: 2, sight: 0 })); run(other, 2); assert(other.enemies.get(1).x < 1.5);
});
test('Враг ждёт, пока погаснет огонь на месте стены', () => {
  const board = E.Board.empty(); board.set([2, 0], E.WALL); board.set([4, 0], E.WALL); const game = makeGame(1, 1, 1, board);
  addEnemy(game, enemy(999, 3, 0, { speed: 1.5 })); farPlayer(game); bomb(game, 998, [0, 0], 0.1);
  run(game, 0.1 + E.C.FLAME_TIME - 0.1); equal(board.get([2, 0]), E.EMPTY); equal(game.enemies.get(999).cell, [3, 0]);
  run(game, 2); assert(game.enemies.has(999)); assert(!E.sameCell(game.enemies.get(999).cell, [3, 0]));
});
test('Сгоревшая жизнь выпускает трёх врагов', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); item(game, 900, [2, 0], 'life'); farPlayer(game); bomb(game, 998, [0, 0], 0.1);
  run(game, 0.3); equal(game.items.size, 0); equal(game.enemies.size, 0);
  run(game, E.C.FLAME_TIME + 0.1); equal(game.enemies.size, 1); run(game, 2); equal(game.enemies.size, 3); equal(game.nests.length, 0);
});
test('Дверь ждёт врагов из сгоревшей жизни', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); item(game, 900, [2, 0], 'life'); const door = item(game, 901, [1, 0], 'door'); farPlayer(game); bomb(game, 998, [0, 0], 0.1);
  run(game, 0.3); assert(door.burned); equal(game.enemies.size, 0); assert(game.doorLocked(door));
});


test('Под каждой стеной спрятаны два механических бонуса и три награды', () => {
  for (let seed = 0; seed < 10; seed++) {
    const game = new E.Game(1, new E.Random(seed), 2), kinds = [...game.hidden.values()];
    equal(kinds.filter((kind) => E.C.MECHANIC_ITEMS.includes(kind)).length, 2);
    equal(kinds.filter((kind) => ['bag', 'bigbag', 'gems'].includes(kind)).length, 3);
    equal(kinds.filter((kind) => kind === 'door').length, 1);
  }
});
test('Бомба с пультом ждёт команду', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  give(game, 'remote'); game.placeBomb(0); player.x = 6; run(game, E.C.BOMB_FUSE + 0.5);
  equal(game.bombs.size, 1); assert(game.snapshot().bombs[0].remote); game.detonate(0);
  equal(game.bombs.size, 0); assert(game.events.some((event) => event.type === 'explosion')); equal(player.state, 'alive');
});
test('Пульт без бонуса ничего не делает', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); game.placeBomb(0); game.players[0].x = 6; game.detonate(0);
  equal(game.bombs.size, 1); run(game, E.C.BOMB_FUSE + 0.2); equal(game.bombs.size, 0);
});
test('Пульт подрывает самую раннюю бомбу', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; give(game, 'remote');
  game.placeBomb(0); player.x = 6; game.placeBomb(0); player.x = 12; game.detonate(0);
  equal([...game.bombs.values()].map((value) => value.cell), [[6, 0]]); game.detonate(0); equal(game.bombs.size, 0);
});
test('Цепная реакция поджигает бомбы с пультом', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; give(game, 'remote');
  game.placeBomb(0); player.x = 2; game.placeBomb(0); player.x = 8; game.detonate(0); run(game, 0.5); equal(game.bombs.size, 0);
});
test('Вышедший герой может подорвать бомбы во время и после уровня', () => {
  for (const players of [2, 1]) {
    const game = makeGame(players, 1, 1, E.Board.empty()), player = game.players[0]; give(game, 'remote');
    game.placeBomb(0); player.x = 2; item(game, 900, [2, 0], 'door'); run(game, 0.1);
    equal(player.state, 'exited'); equal(game.phase, players === 2 ? 'playing' : 'level_done');
    game.detonate(0); equal(game.bombs.size, 0);
  }
});
test('Бонус огня увеличивает крест до четырёх клеток', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  equal(player.radius, E.C.BLAST_RADIUS); give(game, 'fire'); equal(player.radius, E.C.BLAST_RADIUS + 1);
  give(game, 'fire'); equal(player.radius, E.C.MAX_RADIUS); const score = player.score; give(game, 'fire');
  equal(player.radius, E.C.MAX_RADIUS); equal(player.score, score); assert(game.items.has(777));
  player.radius = E.C.MAX_RADIUS; game.placeBomb(0); player.x = 8; run(game, E.C.BOMB_FUSE + 0.1);
  assert(game.flames.some((flame) => E.sameCell(flame.cell, [4, 0])));
});
test('Щит принимает один удар и ломается', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; give(game, 'shield');
  bomb(game, 900, [2, 0]); run(game, 0.3); equal(player.state, 'alive'); equal(player.armor, 0);
  assert(game.events.some((event) => event.type === 'shield_saved')); run(game, 1);
  bomb(game, 901, [2, 0]); run(game, 0.3); equal(player.state, 'dying');
});
test('Щит защищает от ловушки, два шлема копятся', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  give(game, 'shield'); give(game, 'death'); equal(player.state, 'alive'); equal(player.armor, 0);
  run(game, E.C.ARMOR_INVULN + 0.1);
  give(game, 'shield'); give(game, 'shield'); equal(player.armor, E.C.MAX_ARMOR); give(game, 'death');
  equal(player.state, 'alive'); equal(player.armor, 1); run(game, E.C.ARMOR_INVULN + 0.1); give(game, 'death');
  equal(player.armor, 0); give(game, 'shield'); give(game, 'shield'); const score = player.score; give(game, 'shield');
  equal(player.armor, 2); equal(player.score, score); assert(game.items.has(777));
  for (const armor of [1, 0]) { run(game, E.C.ARMOR_INVULN + 0.1); give(game, 'death'); equal(player.armor, armor); }
  run(game, E.C.ARMOR_INVULN + 0.1); give(game, 'death'); equal(player.state, 'dying');
});
test('Сапоги ускоряют героя не более двух раз', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  for (const count of [1, 2]) {
    give(game, 'boots'); const start = player.x; game.setDirection(0, 'right'); run(game, count === 1 ? 0.5 : 1);
    close(player.x - start, (E.C.PLAYER_SPEED + E.C.BOOTS_BONUS * count) * (count === 1 ? 0.5 : 1), 0.06);
  }
  const score = player.score; give(game, 'boots'); equal(player.boots, 2); equal(player.score, score); assert(game.items.has(777));
});
test('Смерть снимает механические бонусы, новый уровень сохраняет', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0];
  for (const kind of E.C.MECHANIC_ITEMS) give(game, kind);
  player.armor = 0; give(game, 'death'); equal(player.state, 'dying'); equal(player.capacity, E.C.START_BOMBS);
  equal(player.radius, E.C.BLAST_RADIUS); assert(!player.remote && !player.armor && !player.boots);
  const next = makeGame(1, 1, 1, E.Board.empty()), hero = next.players[0];
  give(next, 'remote'); give(next, 'fire'); give(next, 'boots'); hero.state = 'exited'; run(next, E.C.LEVEL_END_TIME + 0.2);
  equal(next.level, 2); assert(hero.remote && hero.boots); equal(hero.radius, E.C.BLAST_RADIUS + 1);
});
test('Лишние бонусы остаются на поле', () => {
  for (const [kind, prepare, property, limit] of [
    ['remote', () => {}, 'remote', true], ['bomb', (player) => { player.capacity = E.C.MAX_BOMBS; }, 'capacity', E.C.MAX_BOMBS],
  ]) {
    const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; prepare(player); give(game, kind);
    const score = player.score; give(game, kind); equal(player[property], limit); equal(player.score, score); assert(game.items.has(777));
  }
});
test('Снимок содержит усиления героя', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); give(game, 'bomb'); give(game, 'fire'); give(game, 'boots');
  const player = game.snapshot().players[0]; equal(player.capacity, E.C.START_BOMBS + 1);
  equal(player.radius, E.C.BLAST_RADIUS + 1); equal(player.boots, 1); equal(player.armor, 0);
});
test('Каждая следующая дополнительная жизнь стоит дороже', () => {
  equal([1, 2, 3].map(E.C.extraLifeThreshold), [5000, 10500, 16500]);
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0], start = player.lives;
  for (const [points, lives] of [[4999, 0], [1, 1], [5499, 1], [1, 2], [5999, 2], [1, 3]]) {
    game.addScore(player, points); equal(player.lives, start + lives);
  }
});
test('Дверь ведёт на следующий уровень и остаётся напарнику', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), door = item(game, 1, [2, 0], 'door');
  game.setDirection(0, 'right'); run(game, 1); equal(game.players[0].state, 'exited'); assert(game.items.get(1) === door);
  game.players[1].x = 0; game.players[1].y = 0; game.setDirection(1, 'right'); run(game, 1);
  equal(game.players[1].state, 'exited'); run(game, 2); equal(game.level, 2); equal(game.phase, 'ready');
});
test('Ранний поворот продолжает движение до прохода', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); game.players[0].x = 1; game.setDirection(0, 'down', 'right'); run(game, 1.2);
  equal(game.players[0].x, 2); assert(game.players[0].y > 0.5);
});
test('При гибели от чужой бомбы указан владелец', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), [ivan, igor] = game.players;
  igor.x = 2; igor.y = 0; game.placeBomb(0); ivan.x = 0; ivan.y = 4; run(game, E.C.BOMB_FUSE + 0.1);
  equal(game.snapshot().events.filter((event) => event.type === 'player_died'), [
    { type: 'player_died', player: 1, kind: 'normal', cause: 'bomb', killer: 0 },
  ]);
});
test('Причина гибели различает врага и ловушку', () => {
  const first = makeGame(1, 1, 1, E.Board.empty()); setEnemies(first, [enemy(1, 0, 0, { sight: 9 })]); run(first, 0.1);
  const enemyDeath = first.snapshot().events.find((event) => event.type === 'player_died');
  equal(enemyDeath.cause, 'enemy'); equal(enemyDeath.killer, null);
  const second = makeGame(1, 1, 1, E.Board.empty()); item(second, 1, [1, 0], 'death'); second.setDirection(0, 'right'); run(second, 1);
  equal(second.snapshot().events.find((event) => event.type === 'player_died').cause, 'trap');
});
test('Глаза врага смотрят на преследуемого героя', () => {
  const game = makeGame(1, 1, 10, E.Board.empty()); setEnemies(game, [enemy(1, 4, 0, { sight: 9 })]); run(game, 0.1);
  const seen = game.snapshot().enemies[0]; assert(seen.chasing); equal(seen.look, [-1, 0]);
});
test('Вдвоём уровень продолжается, пока жив напарник', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()); game.kill(game.players[0], false, 'enemy'); run(game, 3); equal(game.phase, 'playing');
});
test('Игра заканчивается, когда жизни исчерпаны', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); game.players[0].lives = 1; game.kill(game.players[0], false, 'enemy');
  run(game, 4); equal(game.phase, 'game_over');
});
test('Воскрешение стоит жизнь и возвращает в свой угол', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), [ivan, igor] = game.players; igor.x = 6; igor.y = 8;
  game.kill(igor, false, 'enemy'); run(game, 2); equal(igor.state, 'dead'); equal(igor.lives, 4);
  equal(game.snapshot().players.map((player) => player.can_revive), [true, false]); game.revive(0);
  equal(igor.state, 'alive'); equal([igor.x, igor.y], [14, 14]); equal([ivan.lives, igor.lives], [4, 4]);
  const state = game.snapshot(); assert(state.events.some((event) => event.type === 'player_revived' && event.player === 1 && event.by === 0));
  equal(state.players.map((player) => player.can_revive), [false, false]); ivan.lives = 1; run(game, E.C.REVIVE_SHIELD + 0.1);
  game.kill(igor, false, 'enemy'); run(game, 2); game.revive(0); equal(igor.state, 'dead'); equal(ivan.lives, 1);
});
test('Можно воскресить выбывшего на прошлом уровне', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), [ivan, igor] = game.players; igor.lives = 1; game.kill(igor, false, 'enemy');
  item(game, 1, [2, 0], 'door'); game.setDirection(0, 'right'); run(game, 5);
  equal(game.level, 2); equal(game.phase, 'playing'); equal(igor.state, 'out'); equal(igor.lives, 0);
  game.enemies.clear(); game.revive(0); equal(igor.state, 'alive'); equal([igor.x, igor.y], [14, 14]); equal([ivan.lives, igor.lives], [4, 1]);
});
test('Воскрешённый защищён на две секунды', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), igor = game.players[1]; game.kill(igor, false, 'enemy'); run(game, 2);
  game.flames = [new E.Flame([14, 14], 'near', 1, 0)]; game.revive(0); run(game, 1.2);
  equal(igor.state, 'alive'); assert(game.snapshot().players[1].shield);
  setEnemies(game, [enemy(1, 14, 14, { sight: 9 })]); run(game, E.C.REVIVE_SHIELD - 1.2 - 0.2); equal(igor.state, 'alive');
  run(game, 0.4); equal(igor.state, 'dying'); assert(!game.snapshot().players[1].shield);
});
test('Случайные команды не ломают движок', () => {
  for (const players of [1, 2]) for (const level of [1, 5, 10, 15]) {
    const rng = new E.Random(level * 10 + players), game = new E.Game(players, new E.Random(level), level);
    for (let step = 0; step < 3000; step++) {
      for (let index = 0; index < players; index++) {
        if (rng.random() < 0.1) game.setDirection(index, rng.choice(['left', 'right', 'up', 'down', null]));
        if (rng.random() < 0.02) game.placeBomb(index);
        if (rng.random() < 0.01) game.revive(index);
      }
      game.update(1 / 30); if (game.snapshot().phase === 'game_over') break;
    }
  }
});


const corridorGame = (seed = 1) => {
  const board = E.Board.empty(); for (let x = 0; x < 15; x += 2) board.set([x, 1], E.WALL);
  const game = makeGame(1, seed, 1, board); farPlayer(game); return game;
};
const addSnake = (game, x, y, trail = []) => addEnemy(game, enemy(999, x, y, {
  speed: 2, kind: 'snake', trail: trail.map(([px, py]) => [px, py]),
}));

test('Тело змеи повторяет поворот головы', () => {
  const game = corridorGame(); game.board.set([2, 1], E.EMPTY); game.board.set([3, 0], E.WALL); const snake = addSnake(game, 0, 0);
  let guard = 0; while (snake.y < 1.5 && guard++ < 1000) game.update(1 / 30);
  const [head, middle, tail] = E.snake.snakeBody(snake, 1); equal(head[0], 2); equal(middle, [2, head[1] - 1]);
  equal(tail[1], 0); close(tail[0], head[1]); close(pathLength(E.snake.snakePath(snake)), E.C.SNAKE_LENGTH);
});
test('Огонь на хвосте убивает змею за тройные очки', () => {
  const game = corridorGame(), snake = addSnake(game, 6, 0, [[5, 0], [4, 0], [3, 0]]); snake.wait = 100;
  bomb(game, 998, [2, 0], 0.1); run(game, 0.3); equal(game.enemies.size, 0);
  equal(game.players[0].score, E.C.ENEMY_SCORES[0] * E.C.SNAKE_SCORE_FACTOR);
});
test('Касание хвоста убивает героя и оставляет останки', () => {
  const seen = new Set();
  for (let seed = 0; seed < 20; seed++) {
    const game = corridorGame(seed); addSnake(game, 6, 0, [[5, 0], [4, 0], [3, 0]]).wait = 100;
    game.players[0].x = 4; game.players[0].y = 0; run(game, 0.1); equal(game.players[0].state, 'dying');
    equal(game.events.find((event) => event.type === 'player_died').cause, 'snake');
    const player = game.snapshot().players[0]; equal(player.cause, 'snake'); seen.add(player.remains);
  }
  equal([...seen].sort(), [...E.C.SNAKE_REMAINS].sort());
  const game = corridorGame(); addEnemy(game, enemy(1, 14, 14, { sight: 9 })); run(game, 0.1);
  const player = game.snapshot().players[0]; equal(player.cause, 'enemy'); equal(player.remains, null);
});
test('В тупике змея разворачивается и ползёт по себе', () => {
  const game = corridorGame(), snake = addSnake(game, 13, 0, [[12, 0], [11, 0]]); run(game, 0.8);
  const line = E.snake.snakePath(snake); assert(snake.x > 13 && snake.x < 14); equal(line[1], [14, 0]);
  close(pathLength(line), E.C.SNAKE_LENGTH); run(game, 3.2); assert(game.enemies.has(999)); assert(snake.x < 11);
  close(pathLength(E.snake.snakePath(snake)), E.C.SNAKE_LENGTH);
});
test('Змея отступает от появившейся впереди бомбы', () => {
  const game = corridorGame(), snake = addSnake(game, 10, 0, [[9, 0], [8, 0]]); run(game, 0.2);
  bomb(game, 998, [11, 0], E.C.BOMB_FUSE); run(game, E.C.BOMB_FUSE + 0.3); assert(game.enemies.has(999));
  close(pathLength(E.snake.snakePath(snake)), E.C.SNAKE_LENGTH);
});
test('Змеи появляются с четвёртого уровня сразу во всю длину', () => {
  equal([1, 3, 4, 8, 9].map((level) => E.forLevel(level).snakes), [0, 0, 1, 1, 2]);
  const game = new E.Game(1, new E.Random(2), 4), kinds = [...game.enemies.values()].map((value) => value.kind);
  equal(kinds.filter((kind) => kind === 'snake').length, 1); equal(kinds.length, E.forLevel(4).enemies);
  const seen = game.snapshot().enemies.find((value) => value.kind === 'snake'); equal(seen.path[0], [seen.x, seen.y]);
  close(pathLength(seen.path), E.C.SNAKE_LENGTH);
});
test('Ранги змей меняются по расписанию', () => {
  equal([4, 6, 7, 9, 10, 12, 13, 20].map(E.C.snakeRank), [0, 0, 1, 1, 2, 2, 3, 3]);
  for (const [level, rank] of [[4, 0], [7, 1], [11, 2], [13, 3]]) {
    const snakes = new E.Game(1, new E.Random(2), level).snapshot().enemies.filter((value) => value.kind === 'snake');
    assert(snakes.length); assert(snakes.every((value) => value.rank === rank));
  }
});
test('Змея появляется на свободных клетках вдали от углов', () => {
  for (const level of [4, 9, 15]) for (let seed = 0; seed < 30; seed++) {
    const game = new E.Game(2, new E.Random(seed), level), snakes = [...game.enemies.values()].filter((value) => value.kind === 'snake');
    equal(snakes.length, E.forLevel(level, 2).snakes);
    for (const snake of snakes) {
      const path = E.snake.snakePath(snake), body = path.map(([x, y]) => [E.pyRound(x), E.pyRound(y)]);
      close(pathLength(path), E.C.SNAKE_LENGTH); equal(new Set(body.map(E.cellKey)).size, 3);
      assert(body.every(game.board.isFloor));
      assert(body.every(([x, y]) => [[0, 0], [14, 14]].every(([sx, sy]) => Math.abs(x - sx) + Math.abs(y - sy) >= 3)));
      equal(E.snake.snakeBehind(snake), body[1]);
    }
  }
});
test('Броненосец переживает первый взрыв и ускоряется', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); const armored = game.newEnemy([6, 0], false, 'armored');
  armored.wait = 100; addEnemy(game, armored); dummy(game); const baseSpeed = armored.speed; bomb(game, 9000, [4, 0]); run(game, 0.3);
  assert(game.enemies.has(armored.id)); equal(armored.armor, 0); assert(armored.speed > baseSpeed);
  assert(game.events.some((event) => event.type === 'armor_cracked')); run(game, E.C.FLAME_TIME + 1);
  bomb(game, 9001, [4, 0]); run(game, 0.3); assert(!game.enemies.has(armored.id));
  equal(game.players[0].score, E.C.ENEMY_SCORES[armored.tier] * E.C.KIND_SCORE_FACTOR.armored);
});
test('Один взрыв не снимает два панциря босса', () => {
  const game = makeGame(1, 1, 5, E.Board.empty()); farPlayer(game); const boss = game.newEnemy([6, 0], false, 'boss');
  boss.wait = 100; addEnemy(game, boss); bomb(game, 9000, [4, 0]); run(game, E.C.FLAME_TIME); equal(boss.armor, E.C.BOSS_ARMOR - 1);
});
test('Призрак проходит сквозь стены, но не колонны', () => {
  const board = E.Board.empty(); board.set([1, 0], E.WALL); const game = makeGame(1, 1, 1, board);
  const phantom = game.newEnemy([0, 0], false, 'phantom'); phantom.chasing = true; phantom.last_seen = [2, 0]; phantom.smart = 1;
  equal(E.ai.chooseStep(phantom, board, new Set(), new Set(), game.rng), [1, 0]); board.set([1, 0], E.PILLAR);
  assert(!E.sameCell(E.ai.chooseStep(phantom, board, new Set(), new Set(), game.rng), [1, 0]));
});
test('Призрак внутри стены безопасен и неуязвим', () => {
  const board = E.Board.empty(); board.set([1, 0], E.WALL); const game = makeGame(1, 1, 1, board);
  const phantom = game.newEnemy([1, 0], false, 'phantom'); phantom.x = 1.4; phantom.wait = 100; addEnemy(game, phantom);
  game.players[0].x = 1; game.players[0].y = 0; bomb(game, 9000, [4, 0]); run(game, 0.3);
  equal(game.players[0].state, 'alive'); assert(game.enemies.has(phantom.id)); assert(game.snapshot().enemies[0].in_wall);
  phantom.x = 2; run(game, 0.1); assert(!game.enemies.has(phantom.id) || game.players[0].state !== 'alive');
});
test('Выползший призрак погибает от огня', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); const phantom = game.newEnemy([6, 0], false, 'phantom');
  phantom.wait = 100; addEnemy(game, phantom); dummy(game); bomb(game, 9000, [4, 0]); run(game, 0.3); assert(!game.enemies.has(phantom.id));
});
test('Матка выпускает не более трёх детей', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); const queen = game.newEnemy([6, 6], false, 'queen');
  queen.wait = 1000; addEnemy(game, queen); run(game, E.C.QUEEN_PERIOD + 0.2);
  let children = [...game.enemies.values()].filter((value) => value.mother === queen.id);
  equal(children.length, 1); equal(children[0].tier, 0); equal(children[0].kind, 'ghost');
  for (let i = 0; i < E.C.QUEEN_MAX_CHILDREN + 2; i++) { queen.cooldown = 0.05; run(game, 0.1); }
  children = [...game.enemies.values()].filter((value) => value.mother === queen.id); equal(children.length, E.C.QUEEN_MAX_CHILDREN);
});
test('После гибели матки дети остаются, но новые не появляются', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); const queen = game.newEnemy([6, 6], false, 'queen');
  queen.wait = 1000; queen.cooldown = 0.05; addEnemy(game, queen); run(game, 0.1);
  const child = [...game.enemies.values()].find((value) => value.mother === queen.id); child.x = 12; child.y = 12; child.wait = 100;
  bomb(game, 9000, [4, 6]); run(game, 0.3); assert(!game.enemies.has(queen.id));
  equal(game.players[0].score, E.C.ENEMY_SCORES[queen.tier] * E.C.KIND_SCORE_FACTOR.queen); assert(game.enemies.has(child.id));
  run(game, E.C.QUEEN_PERIOD + 0.5); equal([...game.enemies.values()].filter((value) => value.mother === queen.id).length, 1);
});
test('Подрывник ставит маленькую бомбу и убегает', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), bomber = game.newEnemy([4, 0], false, 'bomber'); bomber.cooldown = 0.05;
  addEnemy(game, bomber); run(game, 0.2); const mines = [...game.bombs.values()].filter((value) => value.owner === E.C.ENEMY_BOMB_OWNER);
  equal(mines.length, 1); equal(mines[0].radius, 1); assert(bomber.flee > 0);
  assert(game.events.some((event) => event.type === 'bomb_placed' && event.player === E.C.ENEMY_BOMB_OWNER));
});
test('Подрывник ждёт, пока на поле его две бомбы', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), bomber = game.newEnemy([4, 0], false, 'bomber');
  Object.assign(bomber, { chasing: true, last_seen: [0, 0], memory_left: 10, cooldown: 0.01 }); addEnemy(game, bomber);
  for (const cell of [[8, 0], [10, 0]]) bomb(game, 900 + cell[0], cell, E.C.BOMB_FUSE, E.C.ENEMY_BOMB_OWNER, { radius: 1 });
  run(game, 0.1); equal([...game.bombs.values()].filter((value) => value.owner === E.C.ENEMY_BOMB_OWNER).length, 2);
});
test('Бомба подрывника убивает без очков и виновника', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); addEnemy(game, enemy(1, 5, 0, { wait: 100 }));
  bomb(game, 900, [4, 0], 0.05, E.C.ENEMY_BOMB_OWNER, { radius: 1 }); run(game, 0.3);
  assert(!game.enemies.has(1)); equal(game.players[0].score, 0);
  const killed = game.events.find((event) => event.type === 'enemy_killed'); equal(killed.player, null); equal(killed.score, 0);
  game.players[0].x = 5; game.players[0].y = 0; bomb(game, 901, [4, 0], 0.05, E.C.ENEMY_BOMB_OWNER, { radius: 1 }); run(game, 0.3);
  const died = game.events.find((event) => event.type === 'player_died'); equal(died.killer, null); equal(died.cause, 'bomb');
});
test('Последний обычный враг впадает в ярость', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game); setEnemies(game, [enemy(1, 8, 8, { speed: 1.5, sight: 3 })]);
  run(game, 0.1); const value = game.enemies.get(1); assert(value.enraged); equal(value.speed, 2.1); assert(value.sight >= 12);
  assert(game.events.some((event) => event.type === 'enemy_enraged'));
});
test('Два врага или матка не впадают в ярость', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()); farPlayer(game);
  setEnemies(game, [enemy(1, 8, 8, { speed: 1.5 }), enemy(2, 10, 8, { speed: 1.5 })]); run(game, 0.1);
  assert(![...game.enemies.values()].some((value) => value.enraged));
  const other = makeGame(1, 1, 1, E.Board.empty()); farPlayer(other); addEnemy(other, other.newEnemy([6, 6], false, 'queen'));
  run(other, 0.1); assert(![...other.enemies.values()].some((value) => value.enraged));
});
test('Ранги боссов различаются видом и поведением', () => {
  equal([5, 10, 15, 20, 25, 1].map(E.C.bossRank), [0, 1, 2, 3, 3, 0]); const speeds = [], armors = [];
  for (const [level, rank] of [[5, 0], [10, 1], [15, 2], [20, 3]]) {
    const game = makeGame(1, 1, level, E.Board.empty()), boss = game.newEnemy([8, 0], false, 'boss');
    equal(boss.armor, E.C.BOSS_RANKS[rank].armor); armors.push(boss.armor); speeds.push(boss.speed);
  }
  equal(armors, [2, 3, 2, 4]); assert(speeds[2] > speeds[1]);
  const boss = new E.Game(1, new E.Random(2), 15).snapshot().enemies.find((value) => value.kind === 'boss'); equal(boss.rank, 2);
});
test('Подмога босса зависит от ранга', () => {
  const game = makeGame(1, 1, 15, E.Board.empty()), boss = game.newEnemy([8, 8], false, 'boss'); setEnemies(game, [boss]);
  game.bossMinions(boss); const rank = E.C.BOSS_RANKS[E.C.bossRank(15)], minions = [...game.enemies.values()].filter((value) => value.id !== boss.id);
  equal(minions.length, rank.minions); assert(minions.every((value) => value.kind === rank.minion && value.trail.length >= 2));
});
test('Очки за босса растут с рангом', () => {
  for (const [level, mult] of [[5, 1], [10, 2]]) {
    const game = makeGame(1, 1, level, E.Board.empty()); farPlayer(game); const boss = game.newEnemy([6, 0], false, 'boss');
    boss.wait = 100; setEnemies(game, [boss]); dummy(game);
    for (let hit = 0; hit < E.C.BOSS_RANKS[E.C.bossRank(level)].armor; hit++) {
      bomb(game, 9000 + hit, [4, 0], 0.05); run(game, 0.1);
      for (const minion of game.enemies.values()) { minion.wait = 1000; if (![boss.id, 9999].includes(minion.id)) { minion.x = 12; minion.y = 12; } }
      run(game, E.C.FLAME_TIME + 1.2);
    }
    bomb(game, 9100, [4, 0]); run(game, 0.3); assert(!game.enemies.has(boss.id)); equal(game.players[0].score, E.C.BOSS_SCORE * mult);
  }
});
test('Арена босса не содержит спрятанной двери', () => {
  const settings = E.forLevel(5); assert(settings.boss); equal(settings.walls, E.C.BOSS_WALLS); equal(settings.snakes, 0);
  const game = new E.Game(1, new E.Random(3), 5), kinds = [...game.enemies.values()].map((value) => value.kind);
  equal(kinds.filter((kind) => kind === 'boss').length, 1); equal(kinds.length, settings.enemies + 1);
  assert(![...game.hidden.values()].includes('door')); equal([...game.enemies.values()].find((value) => value.kind === 'boss').armor, E.C.BOSS_ARMOR);
});
test('Босс выпускает подмогу и открывает дверь после гибели', () => {
  const game = makeGame(1, 1, 5, E.Board.empty()), boss = game.newEnemy([8, 0], false, 'boss'); boss.wait = 1000; addEnemy(game, boss);
  for (let phase = 0; phase < E.C.BOSS_ARMOR; phase++) {
    bomb(game, 9000 + phase, [6, 0]); run(game, 0.1); assert(game.enemies.has(boss.id)); equal(boss.armor, E.C.BOSS_ARMOR - phase - 1);
    assert(game.events.some((event) => event.type === 'boss_phase'));
    for (const minion of game.enemies.values()) { minion.wait = 1000; if (minion.id !== boss.id) { minion.x = 12; minion.y = 12; } }
    run(game, E.C.FLAME_TIME + 1);
  }
  equal(game.enemies.size - 1, E.C.BOSS_ARMOR * E.C.BOSS_MINIONS); bomb(game, 9100, [6, 0]); run(game, 0.3);
  assert(!game.enemies.has(boss.id)); equal(game.players[0].score, E.C.BOSS_SCORE);
  assert(game.events.some((event) => event.type === 'extra_life')); assert(game.events.some((event) => event.type === 'door_appeared'));
  const doors = [...game.items.values()].filter((value) => value.kind === 'door'); equal(doors.length, 1); assert(game.board.isFloor(doors[0].cell));
});
test('Особые враги появляются по расписанию', () => {
  equal([E.forLevel(5).armored, E.forLevel(6).armored], [0, 1]); equal([E.forLevel(6).phantoms, E.forLevel(7).phantoms], [0, 1]);
  equal([E.forLevel(7).queens, E.forLevel(8).queens], [0, 1]); equal([E.forLevel(8).bombers, E.forLevel(9).bombers], [0, 1]);
  equal([E.forLevel(6).thieves, E.forLevel(7).thieves], [0, 1]); equal([E.forLevel(10).moles, E.forLevel(11).moles], [0, 1]);
  equal([E.forLevel(12).armored, E.forLevel(13).bombers, E.forLevel(14).phantoms], [2, 2, 2]);
  for (let level = 1; level <= 20; level++) {
    const s = E.forLevel(level); if (!s.boss) assert(s.snakes + s.armored + s.phantoms + s.queens + s.bombers + s.thieves + s.moles <= s.enemies);
  }
  const game = new E.Game(1, new E.Random(5), 9), kinds = [...game.enemies.values()].map((value) => value.kind), s = E.forLevel(9);
  equal(kinds.length, s.enemies); for (const [kind, count] of [['armored', s.armored], ['phantom', s.phantoms], ['queen', s.queens],
    ['bomber', s.bombers], ['snake', s.snakes], ['thief', s.thieves]]) equal(kinds.filter((value) => value === kind).length, count, kind);
});
test('Крупные враги кусают половину тела', () => {
  for (const [kind, half] of [['boss', true], ['queen', true], ['ghost', false], ['armored', false]]) {
    const game = makeGame(1, 1, 5, E.Board.empty()), player = game.players[0]; player.x = 5; player.y = 5;
    const value = game.newEnemy([5, 5], false, kind); value.wait = 100; addEnemy(game, value); dummy(game); run(game, 0.1);
    equal(player.state, 'dying', kind); equal(player.death_half, half, kind); equal(game.snapshot().players[0].half, half, kind);
  }
});


test('Сложность растёт плавно и не снижается', () => {
  const levels = Array.from({ length: 20 }, (_, i) => i + 1).filter((level) => level % 5).map(E.forLevel);
  for (const field of ['enemies', 'enemy_speed', 'sight', 'smart', 'memory', 'avoid_danger', 'walls']) {
    const values = levels.map((settings) => settings[field]); equal(values, [...values].sort((a, b) => a - b), field);
  }
  assert(levels.slice(1).every((settings, index) => settings.enemies - levels[index].enemies <= 1));
});
test('Враги всегда медленнее героя', () => {
  for (let level = 1; level < 100; level++) for (const strong of [false, true]) assert(E.enemyStats(E.forLevel(level), strong).speed < E.C.PLAYER_SPEED);
});
test('Сильные враги лучше и появляются со второго уровня', () => {
  equal(E.forLevel(1).strong_enemies, 0); equal(E.forLevel(2).strong_enemies, 1);
  const settings = E.forLevel(5), normal = E.enemyStats(settings), strong = E.enemyStats(settings, true);
  equal(strong.tier, normal.tier + 1); assert(strong.speed > normal.speed && strong.sight > normal.sight && strong.smart > normal.smart);
});
test('Первые уровни щадящие', () => {
  const first = E.forLevel(1); equal(first.enemies, 2); equal(first.smart, 0); assert(first.sight <= 3); equal(E.forLevel(1, 2).enemies, 3);
});
test('Поиск пути обходит стену', () => {
  const board = E.Board.empty(); board.set([0, 1], E.WALL); equal(E.ai.bfsNextStep([0, 0], [0, 2], board.isFloor, board), [1, 0]);
});
test('Умный враг догоняет неподвижного героя', () => {
  const game = makeGame(1, 1, 12, E.Board.empty()); game.players[0].x = 0; game.players[0].y = 0;
  setEnemies(game, [enemy(1, 8, 6, { tier: 3, speed: 2.5, sight: 9, smart: 0.85, memory: 4 })]); let caught = false;
  for (let i = 0; i < 450; i++) { game.update(1 / 30); if (game.players[0].state !== 'alive') { caught = true; break; } }
  assert(caught);
});
test('Враг первого уровня не видит далёкого героя', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), value = enemy(1, 10, 10, { speed: 1.5, sight: game.settings.sight });
  E.ai.perceive(value, game.players, 1 / 30); assert(!value.chasing);
});
test('Умный враг избегает зоны бомбы', () => {
  const game = makeGame(1, 1, 15, E.Board.empty()); game.rng = new E.Random(3); game.players[0].x = 14; game.players[0].y = 14;
  const value = enemy(1, 0, 4, { tier: 3, avoid_danger: 0.9 }), danger = new Set(['0,3', '0,5']);
  const steps = Array.from({ length: 200 }, () => E.ai.chooseStep(value, game.board, new Set(), danger, game.rng));
  assert(steps.filter((step) => step && danger.has(E.cellKey(step))).length < 40);
});
test('Воришка хватает бонус и прячет под стену', () => {
  const board = E.Board.empty(); board.set([2, 0], E.WALL); const game = makeGame(1, 1, 1, board); farPlayer(game);
  const thief = game.newEnemy([0, 0], false, 'thief'); setEnemies(game, [thief]); item(game, 1, [0, 0], 'chest'); run(game, 0.2);
  equal(thief.loot, 1); assert(game.events.some((event) => event.type === 'loot_grabbed'));
  assert(!game.snapshot().items.some((value) => value.id === 1)); run(game, 4); equal(thief.loot, null);
  equal(game.hidden.get('2,0'), 'chest'); assert(game.events.some((event) => event.type === 'loot_hidden'));
  run(game, 2); equal(board.get([2, 0]), E.WALL);
});
test('Воришка не перезаписывает спрятанную дверь', () => {
  const board = E.Board.empty(); board.set([2, 0], E.WALL); const game = makeGame(1, 1, 1, board); farPlayer(game);
  game.hidden = new Map([['2,0', 'door']]); const thief = game.newEnemy([0, 0], false, 'thief'); setEnemies(game, [thief]);
  item(game, 1, [0, 0], 'chest'); run(game, 6); equal(game.hidden.get('2,0'), 'door'); equal(thief.loot, 1);
});
test('Воришка паникует рядом с героем и роняет добычу', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), thief = game.newEnemy([7, 7], false, 'thief'); setEnemies(game, [thief]);
  item(game, 1, [7, 7], 'gems'); game.players[0].x = 10; game.players[0].y = 7; run(game, 0.2); equal(thief.loot, 1);
  game.players[0].x = 8.6; run(game, 0.2); equal(thief.loot, null); equal(game.items.get(1).carried, null);
  assert(game.events.some((event) => event.type === 'loot_dropped')); assert(thief.flee > 0);
});
test('Воришка безвреден и роняет добычу при гибели', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), thief = game.newEnemy([0, 0], false, 'thief'); setEnemies(game, [thief]);
  item(game, 1, [0, 0], 'bag'); game.players[0].x = 0; game.players[0].y = 1; run(game, 0.5);
  equal(game.players[0].state, 'alive'); assert(game.items.has(1)); farPlayer(game); run(game, 6.5); equal(thief.loot, 1);
  thief.wait = 5; game.flames = [new E.Flame(thief.cell, 'near', E.C.FLAME_TIME, 0)]; run(game, 0.3); assert(!game.enemies.has(thief.id));
  const dropped = game.items.get(1); assert(!dropped || dropped.carried === null);
  equal(game.players[0].score, E.C.ENEMY_SCORES[thief.tier] * E.C.KIND_SCORE_FACTOR.thief);
});
test('Крот ныряет, роет стену и съедает бонус', () => {
  const board = E.Board.empty(); board.set([3, 0], E.WALL); const game = makeGame(1, 1, 1, board); farPlayer(game);
  const mole = game.newEnemy([2, 0], false, 'mole'); mole.cooldown = 0.05; setEnemies(game, [mole]);
  game.hidden = new Map([['3,0', 'gems']]); run(game, 0.2); assert(mole.burrowed > 0);
  assert(game.events.some((event) => event.type === 'mole_burrowed')); run(game, E.C.MOLE_BURROW_TIME + 0.3);
  equal(board.get([3, 0]), E.EMPTY); assert(game.events.some((event) => event.type === 'wall_destroyed'));
  assert(game.events.some((event) => event.type === 'mole_ate')); equal(game.items.size, 0);
});
test('Крот под землёй безопасен и неуязвим', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), mole = game.newEnemy([0, 0], false, 'mole'); mole.burrowed = 5;
  setEnemies(game, [mole]); run(game, 0.2); equal(game.players[0].state, 'alive'); farPlayer(game);
  bomb(game, 900, [0, 0]); run(game, 0.3); assert(game.enemies.has(mole.id)); mole.burrowed = 0; run(game, 0.3); assert(!game.enemies.has(mole.id));
});
test('Планировки различаются и сохраняют свободные углы', () => {
  const boards = Object.fromEntries(['random', 'corridor', 'island', 'spiral'].map((name) => [name,
    E.Board.withLayout(new E.Random(7), 40, keepCorners(), name)]));
  for (const [name, board] of Object.entries(boards)) {
    for (const key of keepCorners()) equal(board.get(key.split(',').map(Number)), E.EMPTY, name);
    const walls = board.cellsOf(E.WALL).length; assert(walls >= 30 && walls <= 55, name);
  }
  const freeRows = Array.from({ length: E.C.GRID }, (_, y) => y).filter((y) =>
    Array.from({ length: E.C.GRID }, (_, x) => x).every((x) => boards.corridor.get([x, y]) !== E.WALL));
  assert(freeRows.slice(1).some((row, index) => row - freeRows[index] === 1));
  equal(boards.island.get([6, 6]), E.WALL); equal(boards.island.get([8, 8]), E.WALL);
  for (const cell of [[4, 4], [10, 4], [4, 10], [10, 10]]) assert(boards.island.get(cell) !== E.WALL);
  for (const cell of [[4, 2], [10, 2], [8, 6], [8, 8], [8, 12]]) equal(boards.spiral.get(cell), E.WALL);
  for (const cell of [[7, 2], [7, 8]]) assert(boards.spiral.get(cell) !== E.WALL);
  equal(new Set(Object.values(boards).map((board) => board.encode())).size, 4);
});
test('Планировка определяется уровнем', () => {
  equal(E.forLevel(2).layout, 'corridor'); equal(E.forLevel(3).layout, 'island'); equal(E.forLevel(4).layout, 'spiral');
  equal(E.forLevel(5).layout, 'random'); equal(E.forLevel(6).layout, 'island');
  assert(new E.Game(1, new E.Random(11), 3).board.cellsOf(E.WALL).length >= 30);
});
test('Бомба с пультом взрывается через две секунды после гибели хозяина', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; player.remote = true; game.placeBomb(0);
  const mine = game.bombs.values().next().value; assert(mine.remote); run(game, 1); assert(game.bombs.size);
  game.kill(player, false, 'enemy'); run(game, 1); assert(game.bombs.size); run(game, E.C.REMOTE_DEATH_FUSE + 0.3);
  equal(game.bombs.size, 0); assert(game.events.some((event) => event.type === 'explosion' && event.id === mine.id));
});
test('Бомба погибшего хозяина приносит ему очки', () => {
  const game = makeGame(1, 1, 1, E.Board.empty()), player = game.players[0]; player.remote = true;
  setEnemies(game, [enemy(99, 2, 0)]); game.placeBomb(0); farPlayer(game); game.kill(player, false, 'enemy');
  run(game, E.C.DEATH_TIME + 0.2); equal(game.phase, 'level_done'); assert(game.bombs.size); equal(game.enemies.size, 1);
  run(game, 0.4); equal(game.enemies.size, 0); equal(player.score, E.C.ENEMY_SCORES[0]);
});

test('Кости павшего отдают напарнику половину бонусов', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), [ivan, igor] = game.players;
  ivan.capacity = E.C.START_BOMBS + 2; ivan.radius = E.C.BLAST_RADIUS + 2;
  ivan.boots = 1; ivan.remote = true;
  game.kill(ivan, false, 'enemy');
  equal(game.bones.size, 4, 'по кучке на каждый бонус');
  const spots = [...game.bones.values()].map((bone) => E.cellKey(bone.cell));
  equal(new Set(spots).size, spots.length, 'кучки в разных клетках');
  for (const bone of game.bones.values()) {
    equal(bone.amount, 1, 'половина бонуса — одна штука');
    assert(game.board.get(bone.cell) === E.EMPTY, 'кость лежит на полу');
  }
  for (const bone of [...game.bones.values()]) {
    igor.x = bone.cell[0]; igor.y = bone.cell[1];
    game.update(1 / 30);
  }
  equal(game.bones.size, 0, 'кости собраны');
  equal(igor.capacity, E.C.START_BOMBS + 1); equal(igor.radius, E.C.BLAST_RADIUS + 1);
  equal(igor.boots, 1); assert(igor.remote);
  equal(game.events.filter((event) => event.type === 'bones_taken' && event.player === 1).length, 4);
});
test('Кости не поднимают бонус выше предела и не собираются дважды', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), [ivan, igor] = game.players;
  ivan.capacity = E.C.MAX_BOMBS; ivan.boots = E.C.MAX_BOOTS;
  igor.capacity = E.C.MAX_BOMBS; igor.boots = E.C.MAX_BOOTS;
  game.kill(ivan, false, 'enemy');
  equal(game.bones.size, 2);
  for (const bone of [...game.bones.values()]) {
    igor.x = bone.cell[0]; igor.y = bone.cell[1];
    game.update(1 / 30);
  }
  equal(game.bones.size, 0, 'кости на пределе всё равно собраны один раз');
  equal(igor.capacity, E.C.MAX_BOMBS, 'на пределе — без изменений');
  equal(igor.boots, E.C.MAX_BOOTS);
  const taken = () => game.events.filter((event) => event.type === 'bones_taken').length;
  equal(taken(), 2);
  run(game, 0.2);
  equal(taken(), 2, 'второй раз кости не собрать');
});
test('Кости павшего без бонусов не остаются, а с новым уровнем исчезают', () => {
  const game = makeGame(2, 1, 1, E.Board.empty());
  game.kill(game.players[0], false, 'enemy');
  equal(game.bones.size, 0, 'без бонусов — пусто');
  const again = makeGame(2, 1, 1, E.Board.empty()), hero = again.players[0];
  hero.capacity = E.C.START_BOMBS + 1;
  again.kill(hero, false, 'enemy');
  equal(again.bones.size, 1);
  equal(again.snapshot().bones.length, 1, 'кости видны в снимке');
  again.startLevel();
  equal(again.bones.size, 0, 'новый уровень — поле чистое');
});
test('Кости появляются только после настоящей гибели', () => {
  const game = makeGame(2, 1, 1, E.Board.empty()), ivan = game.players[0];
  ivan.capacity = E.C.START_BOMBS + 1; ivan.armor = 1;
  game.kill(ivan, false, 'enemy');
  equal(ivan.state, 'alive'); equal(ivan.armor, 0); equal(game.bones.size, 0, 'щит спас — костей нет');
  run(game, E.C.ARMOR_INVULN + 0.1);
  game.kill(ivan, false, 'enemy');
  equal(ivan.state, 'dying'); equal(game.bones.size, 1, 'вторая гибель оставляет кости');
});

export function runTests(environment) {
  E = environment;
  const results = [];
  for (const { name, fn } of tests) {
    try { fn(); results.push({ name, ok: true }); }
    catch (error) { results.push({ name, ok: false, error: error.stack || String(error) }); }
  }
  return results;
}
