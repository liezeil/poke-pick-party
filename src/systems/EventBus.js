import Phaser from 'phaser';
import { EVT } from '../config/constants.js';

// Single shared emitter. Scenes never call each other directly; they emit/listen here.
export const bus = new Phaser.Events.EventEmitter();
export { EVT };
