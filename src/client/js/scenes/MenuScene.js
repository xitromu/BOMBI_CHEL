// Главное меню: локальная игра на одного или двоих, настройка клавиш.

import { FIELD_SIZE, FIELD_X, HEIGHT, textStyle } from '../layout.js';
import { addButton, drawBackdrop, drawTitle } from '../backdrop.js';
import { ACTIONS, keyLabel, loadBindings } from '../keybindings.js';
import { EnemyView } from '../enemyView.js';
import { sound } from '../audio/sound.js';
import { gameVersion } from '../version.js';
import { allowsTwoPlayers, isTouch } from '../device.js';

const CENTER_X = FIELD_X + FIELD_SIZE / 2;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('menu');
  }

  create() {
    sound.music('menu');
    drawBackdrop(this);
    drawTitle(this);

    // Немного жизни на фоне: взрыв и пара врагов.
    const boom = this.add.sprite(CENTER_X, 205, 'explosion').setAlpha(0.9);
    const replay = () => boom.setVisible(true).play('explosion');
    replay();
    this.time.addEvent({ delay: 2200, loop: true, callback: replay });
    // Зелёный спокойно озирается, красный уже «заметил» игрока.
    this.decor = [[150, 0, false], [590, 2, true]].map(([x, tier, alert]) => {
      const view = new EnemyView(this, { tier });
      view.image.setPosition(x, 205).setScale(view.image.scale * 1.4);
      return { view, alert };
    });
    this.events.once('shutdown', () => this.decor.forEach(({ view }) => view.destroy()));

    this.add.rectangle(CENTER_X, 480, 600, 420, 0x000000, 0.7).setStrokeStyle(2, 0x0000c8);
    const start = (players) => this.scene.start('game', { players });
    const touch = isTouch();
    addButton(this, CENTER_X, 300, touch ? 'ИГРАТЬ ОДНОМУ' : '1  —  играть одному', () => start(1), 28);
    let row = 342;
    if (allowsTwoPlayers()) {
      addButton(this, CENTER_X, row, touch ? 'ИГРАТЬ ВДВОЁМ' : '2  —  вдвоём за одной клавиатурой', () => start(2), 28);
      row += 42;
    }
    if (!touch) {
      addButton(this, CENTER_X, row, 'K  —  настроить клавиши', () => this.scene.start('keys'), 28);
      row += 42;
    }

    const keys = loadBindings();
    const describe = (set) => {
      const move = ACTIONS.slice(0, 4).map((a) => keyLabel(set[a])).join(' ');
      return `ходить: ${move}    бомба: ${keyLabel(set.bomb)}`;
    };
    if (!touch) this.add.text(CENTER_X, 444,
      `Иван —  ${describe(keys[0])}\nИгорь —  ${describe(keys[1])}\n`
      + `воскресить напарника:  Иван — ${keyLabel(keys[0].revive)},   Игорь — ${keyLabel(keys[1].revive)}\n\n`
      + 'P — пауза,   M — звук,   − / + — громкость\n'
      + 'Esc в игре — настройка клавиш,   Q — в меню',
      textStyle(19, '#cccccc', { align: 'center', lineSpacing: 6, wordWrap: { width: 540 } })).setOrigin(0.5, 0);

    // Номер версии внизу — чтобы сразу видеть, какая версия открыта (нет его — браузер показывает старую).
    const versionText = this.add.text(10, HEIGHT - 8, '', textStyle(15, '#777799')).setOrigin(0, 1);
    gameVersion.then((version) => {
      if (version && versionText.active) versionText.setText(`версия ${version}`);
    });

    this.input.keyboard.on('keydown', (event) => {
      const players = { Digit1: 1, Numpad1: 1, Digit2: 2, Numpad2: 2 }[event.code];
      if (players && (players === 1 || allowsTwoPlayers())) start(players);
      if (event.code === 'KeyK' && !touch) this.scene.start('keys');
    });
  }

  update(time) {
    const angle = time / 900, clock = time / 1000;
    const looks = [[Math.cos(angle), Math.sin(angle * 0.7) * 0.6], [-1, 0.3]];
    this.decor.forEach(({ view, alert }, i) => view.paint(clock, looks[i], alert));
  }
}
