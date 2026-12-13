// Боковые карточки и сводка для планшета: то же самое, что правая панель «блиндаж» на компьютере,
// только в узких колоннах по бокам поля — поле на планшете занимает весь экран.
// Картинки берутся из уже загруженных текстур Phaser (бонусы, бомбы, фотографии), новых ресурсов нет.

import { MODIFIER_KINDS, MODIFIERS, count, points } from './bunker.js';

const MOD_ICON = {
  bomb: 'bonus_bomb', remote: 'bonus_remote', fire: 'bonus_fire', shield: 'bonus_shield', boots: 'bonus_boots',
};
// Сердце жизни — тот же контур, что bunker.heart() рисует на канвасе панели.
const HEART = '<svg viewBox="-22 -20 44 38" aria-hidden="true"><path d="M0 15C-21 0 -13 -18 0 -7C13 -18 21 0 0 15Z"/></svg>';

let icons = null;      // data URL: текстуры за игру не меняются, рисуем их один раз

// Первый кадр полосы bomb<N>.png — та же связка динамита в цвете героя, что и на панели компьютера.
function bombIcon(scene, n) {
  const strip = scene.textures.get(`bomb${n}`).getSourceImage();
  const canvas = document.createElement('canvas');
  canvas.width = 49;
  canvas.height = 49;
  canvas.getContext('2d').drawImage(strip, 0, 0, 49, 49, 0, 0, 49, 49);
  return canvas.toDataURL('image/png');
}

function loadIcons(scene) {
  if (icons) return icons;
  icons = { mod: {}, bomb: [], photo: [] };
  for (const [kind, key] of Object.entries(MOD_ICON)) {
    icons.mod[kind] = scene.textures.get(key).getSourceImage().toDataURL('image/png');
  }
  for (const n of [1, 2]) {
    icons.bomb[n - 1] = bombIcon(scene, n);
    icons.photo[n - 1] = ASSETS[`photo${n}.png`];
  }
  return icons;
}

const el = (className, html) => {
  const node = document.createElement('div');
  node.className = className;
  if (html) node.innerHTML = html;
  return node;
};

export class TabletHud {
  constructor(scene) {
    const art = loadIcons(scene);
    this.tech = el('tablet-tech', '<div class="tt-level"></div><div class="tt-enemies"></div><div class="tt-score"></div>');
    this.haiku = el('tablet-haiku', '<b></b><span></span>');
    this.haiku.hidden = true;
    this.buttons = el('tablet-buttons');
    this.heroes = [0, 1].map((index) => {
      const root = el('tablet-card');
      root.dataset.player = index;
      root.innerHTML = '<div class="tc-photo"><img alt=""><span class="tc-dead">ПОГИБ</span></div>'
        + '<div class="tc-info"><div class="tc-name"></div><div class="tc-score"></div>'
        + `<div class="tc-counts"><span class="tc-heart">${HEART}<b></b></span>`
        + '<span class="tc-bombs"><img alt=""><b></b></span></div></div>'
        + '<div class="tc-mods"></div><div class="tc-revive">ВОСКРЕСИТЬ · жми «Оживить»</div>';
      root.querySelector('.tc-photo img').src = art.photo[index];
      root.querySelector('.tc-bombs img').src = art.bomb[index];
      const mods = root.querySelector('.tc-mods');
      const chips = MODIFIER_KINDS.map((kind) => {
        const chip = el('tc-mod');
        chip.dataset.kind = kind;
        chip.innerHTML = `<img src="${art.mod[kind]}" alt=""><em></em>`;
        mods.append(chip);
        return { chip, amount: chip.querySelector('em') };
      });
      return {
        root,
        chips,
        name: root.querySelector('.tc-name'),
        score: root.querySelector('.tc-score'),
        lives: root.querySelector('.tc-heart b'),
        bombs: root.querySelector('.tc-bombs b'),
        revive: root.querySelector('.tc-revive'),
      };
    });
    this.haikuTimer = 0;
  }

  // Кнопка паузы встаёт в правую тех-область рядом со звуком, туда же переезжает блок #buttons из main.js.
  mountControls(pauseButton) {
    const sound = document.getElementById('buttons');
    pauseButton.classList.add('tablet');
    this.buttons.append(pauseButton, sound);
    sound.removeAttribute('style');
  }

  update(state) {
    const locked = state.items.some((item) => item.locked);
    const [level, enemies, score] = this.tech.children;
    level.textContent = `Уровень ${state.level}`;
    enemies.textContent = locked ? `Врагов: ${state.enemies.length} — дверь заперта` : `Врагов: ${state.enemies.length}`;
    enemies.classList.toggle('locked', locked);
    score.textContent = `Очки: ${points(state.players.reduce((sum, p) => sum + p.score, 0))}`;
    state.players.forEach((player, i) => {
      const card = this.heroes[i];
      card.name.textContent = player.name;
      card.score.textContent = points(player.score);
      card.lives.textContent = count(player.lives);
      card.bombs.textContent = count(player.bombs);
      card.root.classList.toggle('dead', ['dying', 'dead', 'out'].includes(player.state));
      card.chips.forEach(({ chip, amount }, k) => {
        const value = MODIFIERS[MODIFIER_KINDS[k]](player);
        chip.classList.toggle('off', value === 0);
        amount.textContent = value > 1 ? String(value) : '';
      });
      card.revive.classList.toggle('show', Boolean(state.players[1 - i]?.can_revive));
    });
  }

  // Хокку живёт на панели компьютера; на планшете она всплывает в левой колонне и гаснет сама.
  showHaiku(title, text) {
    this.haiku.querySelector('b').textContent = title;
    this.haiku.querySelector('span').textContent = text;
    this.haiku.hidden = false;
    clearTimeout(this.haikuTimer);
    this.haikuTimer = setTimeout(() => { this.haiku.hidden = true; }, 9000);
  }

  destroy() {
    clearTimeout(this.haikuTimer);
    const sound = document.getElementById('buttons');
    if (sound && sound.parentElement !== document.body) {
      document.body.append(sound);
      sound.removeAttribute('style');
    }
  }
}
