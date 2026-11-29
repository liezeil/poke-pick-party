import { EVT } from '../config/constants.js';
import { bus } from './EventBus.js';
import { ensureUi, lockCaller } from '../ui/UiLayer.js';
import { DialogueBox } from '../ui/DialogueBox.js';
import { CardSystem } from './CardSystem.js';
import dialogueData from '../data/dialogue.json';

// Promise-based dialogue. Calls queue (a second say() waits for the first). Caller input is locked while open.
let chain = Promise.resolve();

function run(scene, speaker, lines, id, opts) {
  return new Promise((resolve) => {
    ensureUi(scene).then((ui) => {
      const release = lockCaller(scene, opts.input);
      bus.emit(EVT.dialogueStart, { speaker, lines, id });
      const box = new DialogueBox(ui, {
        speaker, lines, portrait: opts.portrait || null,
        onDone: () => { release(); bus.emit(EVT.dialogueEnd, { speaker, id }); resolve(); },
      });
      ui.pushModal(box);
    });
  });
}

export const DialogueSystem = {
  /** say(scene, 'Prof. Fir', ['line1','line2'], {portrait:'texKey', input:inputSystem}) -> Promise<void> */
  say(scene, speaker, lines, opts = {}) {
    const arr = Array.isArray(lines) ? lines : [String(lines)];
    const p = chain.then(() => run(scene, speaker, arr, opts.id || null, opts));
    chain = p.catch(() => {});
    return p;
  },
  /** sayId(scene, speaker, 'professor.intro') -> Promise<void>; lines come from dialogue.json (registry copy preferred). */
  sayId(scene, speaker, id, opts = {}) {
    const data = (scene.registry && scene.registry.get('dialogue')) || dialogueData;
    const lines = data[id];
    if (!Array.isArray(lines)) { console.warn('[DialogueSystem] missing dialogue id', id); return this.say(scene, speaker, ['...'], { ...opts, id }); }
    // Fill {total} from data (ball count, falling back to gift count) so no number is hard-coded in text.
    const cfg = scene.registry && scene.registry.get('config');
    const total = cfg && Array.isArray(cfg.balls) && cfg.balls.length ? cfg.balls.length : CardSystem.getTotal();
    return this.say(scene, speaker, lines.map(l => String(l).replace(/\{total\}/g, total)), { ...opts, id });
  },
};
export const say = (...a) => DialogueSystem.say(...a);
export const sayId = (...a) => DialogueSystem.sayId(...a);
