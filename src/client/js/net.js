import { Game } from '../../engine/engine.js';
import { Random } from '../../engine/random.js';
import { TICK_RATE } from '../../engine/config.js';

const STORAGE_KEY = 'bombi_chel.records';
const TOP = 10;

function loadRecords() {
  try {
    const records = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(records) ? records : [];
  } catch { return []; }
}
function saveRecords(records) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch { }
}
function addRecord(game) {
  const date = new Date();
  const entry = {
    names: game.players.map((player) => player.name).join(' и '), level: game.level, score: game.totalScore,
    date: `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`,
  };
  const records = [...loadRecords(), entry].sort((a, b) => b.score - a.score || b.level - a.level).slice(0, TOP);
  saveRecords(records);
  return records;
}

export class Net {
  constructor() {
    this.stateListeners = new Set();
    this.game = null;
    this.timer = null;
    this.lastTick = 0;
    this.accumulator = 0;
  }
  send(message) {
    if (message.type === 'start') {
      this.stop();
      this.game = new Game(message.players === 2 ? 2 : 1);
      this.lastTick = performance.now();
      this.accumulator = 0;
      this.emitState();
      this.timer = setInterval(() => this.tick(), 1000 / TICK_RATE);
      return;
    }
    if (message.type === 'quit') { this.stop(); return; }
    const game = this.game;
    if (!game) return;
    const player = Number(message.player ?? 0);
    if (message.type === 'dir') game.setDirection(player, message.dir ?? null, message.alt ?? null);
    else if (message.type === 'bomb') game.placeBomb(player);
    else if (message.type === 'detonate') game.detonate(player);
    else if (message.type === 'revive') game.revive(player);
    else if (message.type === 'pause') game.togglePause();
  }
  tick() {
    if (!this.game) return;
    const now = performance.now();
    this.accumulator += Math.min((now - this.lastTick) / 1000, 0.25);
    this.lastTick = now;
    const dt = 1 / TICK_RATE;
    while (this.accumulator >= dt && this.game) {
      this.game.update(dt);
      this.accumulator -= dt;
      if (this.game.phase === 'game_over') {
        const state = this.game.snapshot();
        state.records = addRecord(this.game);
        this.stateListeners.forEach((fn) => fn(state));
        this.stop();
      } else this.emitState();
    }
  }
  emitState() {
    if (!this.game) return;
    const state = this.game.snapshot();
    this.stateListeners.forEach((fn) => fn(state));
  }
  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.game = null;
  }
  onState(fn) { this.stateListeners.add(fn); return () => this.stateListeners.delete(fn); }
}
