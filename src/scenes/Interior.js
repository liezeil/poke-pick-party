// WORLD: small interior rooms (houses, lab, Rest Stop, Pixel Arcade). Map id comes from scene data {map, tx, ty}.
import { SCENE } from '../config/constants.js';
import { MapScene } from '../entities/MapScene.js';

export class Interior extends MapScene {
  constructor() { super(SCENE.INTERIOR); }
}
