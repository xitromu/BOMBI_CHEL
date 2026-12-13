import { deviceProfile } from './device.js';
import { TabletHud } from './tabletHud.js';

const DIRS = [['up', '↑'], ['left', '←'], ['right', '→'], ['down', '↓']];
const NAMES = ['Иван', 'Игорь'];

function button(className, text, label, data = {}) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  element.setAttribute('aria-label', label);
  element.tabIndex = -1;
  for (const [key, value] of Object.entries(data)) element.dataset[key] = value;
  return element;
}

function controller(player, compact) {
  const root = document.createElement('div');
  root.className = `touch-controller player-${player}${compact ? ' compact' : ''}`;
  root.dataset.player = player;
  const name = document.createElement('div');
  name.className = 'touch-name';
  name.textContent = NAMES[player];
  const pad = document.createElement('div');
  pad.className = 'touch-pad';
  const dpad = document.createElement('div');
  dpad.className = 'dpad';
  for (const [dir, arrow] of DIRS) dpad.append(button(`dpad-key dir-${dir}`, arrow, `${NAMES[player]}: ${dir}`, { dir, player }));
  const center = document.createElement('div');
  center.className = 'dpad-center';
  dpad.append(center);
  const actions = document.createElement('div');
  actions.className = 'touch-actions';
  const bomb = button('touch-bomb', 'БОМБА', `${NAMES[player]}: поставить бомбу`, { action: 'bomb', player });
  const utility = document.createElement('div');
  utility.className = 'touch-utility';
  utility.append(
    button('touch-small touch-remote', 'Пульт', `${NAMES[player]}: пульт`, { action: 'detonate', player }),
    button('touch-small touch-revive', 'Оживить', `${NAMES[player]}: воскресить напарника`, { action: 'revive', player }),
  );
  actions.append(bomb, utility);
  pad.append(name, dpad, actions);
  root.append(pad);
  return root;
}

export class TouchUI {
  constructor(scene, net, controls, players) {
    this.scene = scene;
    this.net = net;
    this.controls = controls;
    this.players = players;
    this.profile = deviceProfile();
    this.pointers = new Map();
    this.autoPaused = false;
    this.root = document.getElementById('touch-ui');
    this.root.innerHTML = '';
    this.root.hidden = false;
    document.body.classList.add('touch-game', `touch-${this.profile}`, players === 2 ? 'two-players' : 'one-player');

    this.hud = null;
    this.tablet = this.profile === 'tablet' ? new TabletHud(scene) : null;
    this.pause = button('touch-pause', 'Ⅱ', 'Пауза', { action: 'pause' });
    if (this.tablet) {
      // на планшете верхней полосы нет: сводка и карточки уезжают в боковые колонны
      this.tablet.mountControls(this.pause);
    } else {
      this.hud = document.createElement('div');
      this.hud.id = 'touch-hud';
      this.hud.innerHTML = '<div class="hud-player hud-p0"></div><div class="hud-center"></div><div class="hud-player hud-p1"></div>';
      this.hud.append(this.pause);
      this.root.append(this.hud);
    }

    this.controlsLayer = document.createElement('div');
    this.controlsLayer.id = 'touch-controls';
    const first = controller(0, this.profile === 'phone');
    this.controlsLayer.append(first);
    if (players === 2) this.controlsLayer.append(controller(1, false));
    else if (this.profile === 'tablet') first.classList.add('single-tablet');
    this.root.append(this.controlsLayer);
    if (this.tablet) this.mountCards(players);

    this.rotate = document.createElement('div');
    this.rotate.id = 'rotate-device';
    this.rotate.innerHTML = '<div class="rotate-icon">↻</div><strong>Переверните планшет</strong><span>Для игры вдвоём нужен горизонтальный экран</span>';
    this.root.append(this.rotate);

    this.onPointerDown = (event) => this.pointerDown(event);
    this.onPointerMove = (event) => this.pointerMove(event);
    this.onPointerUp = (event) => this.pointerUp(event);
    this.onContext = (event) => event.preventDefault();
    this.onOrientation = () => {
      this.scene.scale.refresh();
      this.checkOrientation();
    };
    this.root.addEventListener('pointerdown', this.onPointerDown);
    this.root.addEventListener('pointermove', this.onPointerMove);
    this.root.addEventListener('pointerup', this.onPointerUp);
    this.root.addEventListener('pointercancel', this.onPointerUp);
    this.root.addEventListener('lostpointercapture', this.onPointerUp);
    this.root.addEventListener('contextmenu', this.onContext);
    window.addEventListener('resize', this.onOrientation);
    window.addEventListener('orientationchange', this.onOrientation);
    this.onOrientation();
  }

  pointerDown(event) {
    const target = event.target.closest('button');
    if (!target || !this.root.contains(target)) return;
    event.preventDefault();
    const player = Number(target.dataset.player ?? 0);
    if (target.dataset.dir) {
      const dir = target.dataset.dir;
      this.pointers.set(event.pointerId, { player, dir, target });
      target.setPointerCapture(event.pointerId);
      target.classList.add('pressed');
      this.controls.press(player, dir);
    } else if (target.dataset.action) {
      target.classList.add('pressed');
      this.pointers.set(event.pointerId, { player, action: target.dataset.action, target });
      target.setPointerCapture(event.pointerId);
      this.net.send({ type: target.dataset.action, player });
    }
  }

  pointerMove(event) {
    const held = this.pointers.get(event.pointerId);
    if (!held?.dir) return;
    event.preventDefault();
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-dir]');
    const dir = hit?.dataset.dir;
    const player = Number(hit?.dataset.player);
    if (!dir || player !== held.player || dir === held.dir) return;
    this.controls.release(held.player, held.dir);
    held.target.classList.remove('pressed');
    held.dir = dir;
    held.target = hit;
    hit.classList.add('pressed');
    this.controls.press(player, dir);
  }

  pointerUp(event) {
    const held = this.pointers.get(event.pointerId);
    if (!held) return;
    if (held.dir) this.controls.release(held.player, held.dir);
    held.target?.classList.remove('pressed');
    this.pointers.delete(event.pointerId);
  }

  // Планшет: сводка и карточка игрока встают в его боковую колонну, а в игре на одного
  // боковые области отдельные (слева сводка и карточка, справа кнопки) — управление лежит поверх поля.
  mountCards(players) {
    const columns = [...this.controlsLayer.querySelectorAll('.touch-controller')];
    if (players === 2) {
      columns.forEach((column, index) => {
        column.prepend(index === 0 ? this.tablet.tech : this.tablet.buttons, this.tablet.heroes[index].root);
        if (index === 0) column.insertBefore(this.tablet.haiku, column.querySelector('.touch-pad'));
      });
      return;
    }
    const rails = ['left', 'right'].map((side) => {
      const rail = document.createElement('div');
      rail.className = `tablet-rail ${side}`;
      this.root.append(rail);
      return rail;
    });
    rails[0].append(this.tablet.tech, this.tablet.heroes[0].root, this.tablet.haiku);
    rails[1].append(this.tablet.buttons);
  }

  update(state) {
    this.checkOrientation();
    if (this.tablet) {
      this.tablet.update(state);
    } else {
      const p0 = this.hud.querySelector('.hud-p0');
      const center = this.hud.querySelector('.hud-center');
      const p1 = this.hud.querySelector('.hud-p1');
      const format = (player) => `<b>${player.name}</b><span>♥ ${player.lives} · Бомбы ${player.bombs} · ${player.score.toLocaleString('ru-RU')}</span>`;
      p0.innerHTML = format(state.players[0]);
      center.innerHTML = `<b>УРОВЕНЬ ${state.level}</b><span>Врагов: ${state.enemies.length}</span>`;
      p1.innerHTML = state.players[1] ? format(state.players[1]) : '';
      this.hud.classList.toggle('single', !state.players[1]);
    }
    for (const player of state.players) {
      const root = this.controlsLayer.querySelector(`.player-${player.index}`);
      root?.querySelector('.touch-remote')?.classList.toggle('available', player.remote);
      root?.querySelector('.touch-revive')?.classList.toggle('available', player.can_revive);
      root?.classList.toggle('inactive', !['alive', 'exited'].includes(player.state));
    }
  }

  checkOrientation() {
    const blocked = this.profile === 'tablet' && this.players === 2 && innerHeight > innerWidth;
    this.rotate.classList.toggle('visible', blocked);
    if (blocked && this.net.game?.phase === 'playing') {
      this.net.send({ type: 'pause' });
      this.autoPaused = true;
    } else if (!blocked && this.autoPaused) {
      this.autoPaused = false;
      if (this.net.game?.phase === 'paused') this.net.send({ type: 'pause' });
    }
  }

  showHaiku(title, text) {
    this.tablet?.showHaiku(title, text);
  }

  releaseAll() {
    for (const held of this.pointers.values()) {
      if (held.dir) this.controls.release(held.player, held.dir);
      held.target?.classList.remove('pressed');
    }
    this.pointers.clear();
  }

  destroy() {
    this.releaseAll();
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('pointermove', this.onPointerMove);
    this.root.removeEventListener('pointerup', this.onPointerUp);
    this.root.removeEventListener('pointercancel', this.onPointerUp);
    this.root.removeEventListener('lostpointercapture', this.onPointerUp);
    this.root.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('resize', this.onOrientation);
    window.removeEventListener('orientationchange', this.onOrientation);
    this.tablet?.destroy();  // #buttons из main.js переехал в колонку — возвращаем его в body до очистки
    this.root.innerHTML = '';
    this.root.hidden = true;
    document.body.classList.remove('touch-game', 'touch-phone', 'touch-tablet', 'two-players', 'one-player');
    this.scene.scale.refresh();
  }
}
