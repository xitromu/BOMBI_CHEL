// Кости павшего героя на поле: та же кучка костей с черепом, что остаётся от съеденного змеёй
// (bonesView.js), — без подсветки и значков. Подобрали — исчезает.

import { DETAIL, addCanvas } from './canvasTexture.js';
import { CELL, DEPTH, cellLeft, cellTop } from './layout.js';

export class BonePickupView {
  constructor(scene, bone) {
    const half = scene.textures.get('bones_pile').getSourceImage().width / DETAIL / 2;
    this.body = addCanvas(scene, cellLeft(bone.x) + CELL / 2 - half, cellTop(bone.y) + CELL / 2 - half, 'bones_pile')
      .setDepth(DEPTH.items);
  }

  destroy() {
    this.body.destroy();
  }
}
