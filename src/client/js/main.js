// Точка входа: создаёт локальный движок и запускает Phaser со сценами игры.
// Сцена — это «экран»: загрузка → меню (↔ настройка клавиш) → игра → GAME OVER → снова меню.

import { Net } from './net.js';
import { WIDTH, HEIGHT } from './layout.js';
import { BUTTONS } from './bunker.js';
import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { KeysScene } from './scenes/KeysScene.js';
import { GameScene } from './scenes/GameScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { MODE_LABELS, sound } from './audio/sound.js';
import { isTouch } from './device.js';
import { gameVersion } from './version.js';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#000000',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, MenuScene, KeysScene, GameScene, GameOverScene],
});

// Общие для всех сцен вещи кладём в registry — «общую полку» Phaser.
game.registry.set('net', new Net());
globalThis.bombersys = game;

// Звук: M или кнопка в углу переключают «всё → без музыки → тишина», − и + — громкость.
sound.init();
const soundButton = document.getElementById('sound');
const showSound = () => {
  soundButton.textContent = isTouch()
    ? { all: '🔊', sfx: '🔉', off: '🔇' }[sound.mode]
    : sound.mode === 'off' ? MODE_LABELS.off : `${MODE_LABELS[sound.mode]} · ${sound.volume}%`;
};
const SOUND_KEYS = {
  KeyM: () => sound.cycleMode(),
  Minus: () => sound.changeVolume(-10), NumpadSubtract: () => sound.changeVolume(-10),
  Equal: () => sound.changeVolume(10), NumpadAdd: () => sound.changeVolume(10),
};
showSound();
for (const [id, action] of [['sound', 'KeyM'], ['volume-down', 'Minus'], ['volume-up', 'Equal']]) {
  const button = document.getElementById(id);
  button.addEventListener('click', () => {
    SOUND_KEYS[action]();
    showSound();
    button.blur(); // иначе Пробел/Enter в игре снова «нажмут» кнопку
  });
}
window.addEventListener('keydown', (event) => {
  if (SOUND_KEYS[event.code] && !(event.repeat && event.code === 'KeyM')) {
    SOUND_KEYS[event.code]();
    showSound();
  }
});

// Кнопка «На весь экран» — обычная HTML-кнопка поверх игры.
const fullscreen = document.getElementById('fullscreen');
if (!document.fullscreenEnabled) fullscreen.hidden = true;
fullscreen.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
  fullscreen.blur(); // иначе Пробел/Enter в игре снова «нажмут» кнопку
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? '✕' : '⛶';
  fullscreen.title = document.fullscreenElement ? 'Обычный экран' : 'На весь экран';
});

// Кнопки стоят в нижней полосе правой панели и растут вместе с игрой: место и размер считаем от холста.
const BUTTONS_FONT = 12;                       // размер шрифта кнопок в точках игры
const buttons = document.getElementById('buttons');
const placeButtons = () => {
  if (buttons.parentElement !== document.body) {
    buttons.removeAttribute('style');   // на планшете блок переехал в правую тех-область, им рулит CSS
    return;
  }
  if (isTouch()) {
    buttons.style.left = 'auto';
    buttons.style.right = '54px';
    buttons.style.top = '9px';
    buttons.style.transform = 'none';
    buttons.style.fontSize = '12px';
    buttons.style.visibility = 'visible';
    return;
  }
  const box = game.canvas.getBoundingClientRect();
  const k = box.width / WIDTH;                 // во сколько раз игра растянута под окно
  buttons.style.left = `${box.left + BUTTONS[0] * k}px`;
  buttons.style.top = `${box.top + BUTTONS[1] * k}px`;
  buttons.style.fontSize = `${BUTTONS_FONT * k}px`;
  buttons.style.visibility = 'visible';
};
game.events.once('ready', () => {
  game.scale.on('resize', placeButtons);
  placeButtons();
});

// Страница не должна застрять на старой сборке: если в сети уже новее (её мог держать кэш браузера
// или прежний service worker), перезагружаемся один раз — reload спрашивает сервер заново.
const RELOAD_KEY = 'bombersys.reloadedAt';
const reloadOnce = () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < 10000) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* без хранилища всё равно пробуем */ }
  location.reload();
};
const checkPublished = async () => {
  try {
    const text = await (await fetch('sw.js', { cache: 'no-store' })).text();
    const published = /bombi-chel-v(\d+\.\d+\.\d+)/.exec(text)?.[1];
    if (published && published !== await gameVersion) reloadOnce();
  } catch { /* нет сети — играем то, что уже загружено */ }
};

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', async () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) reloadOnce(); });
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      reg.update().catch(() => {});
    } catch { /* без service worker игра работает из сети */ }
    checkPublished();
  });
}
