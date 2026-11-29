import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, BACKGROUND_COLOR } from './config/constants.js';
import { installSceneRouter } from './systems/SceneRouter.js';
import { Boot, DataError } from './scenes/Boot.js';
import { Title } from './scenes/Title.js';
import { Intro } from './scenes/Intro.js';
import { World } from './scenes/World.js';
import { Interior } from './scenes/Interior.js';
import { Binder } from './scenes/Binder.js';
import { TradingPost } from './scenes/TradingPost.js';
import { Redeem } from './scenes/Redeem.js';
import { Credits } from './scenes/Credits.js';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: BACKGROUND_COLOR,
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { keyboard: true },
  // All sound is our own Web Audio synth (AudioSystem); disable Phaser's sound manager so no AudioContext is made before input.
  audio: { noAudio: true },
  // Boot first; it starts Title (or the error scene) itself.
  scene: [Boot, DataError, Title, Intro, World, Interior, Binder, TradingPost, Redeem, Credits],
});

import './systems/AudioSystem.js'; // AUDIO: self-initializes (listens on the bus)
installSceneRouter(game);

// Debug hooks exist only in dev builds, or when ?debug=1 is on the URL (never reachable by accident in production).
const DEBUG = import.meta.env.DEV || new URLSearchParams(location.search).get('debug') === '1';
if (DEBUG) window.__game = game;
if (import.meta.env.DEV && new URLSearchParams(location.search).has('uidemo')) import('./ui/uiDemo.js').then((m) => m.installUiDemo(game));
