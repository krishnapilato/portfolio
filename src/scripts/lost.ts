import { startThread, type Thread } from "./thread";
import { setupTouch } from "./touch";

// The page for an address that leads nowhere: the same thread, which here writes 404 without being cut. Words and links are
// in the document already, so if anything fails only the drawing is missing.
const stage = document.querySelector<HTMLElement>("[data-lost]"), scene = stage?.querySelector<HTMLElement>(".scene");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let thread: Thread | undefined;
if (stage && scene) {
  const settle = (): void => {
    stage.toggleAttribute("data-still", calm.matches);
    thread?.still(calm.matches);
  };
  settle();
  calm.addEventListener("change", settle);
  setupTouch(stage, () => calm.matches, (x, speed) => { thread?.touch(x, speed); });
  startThread(stage, () => undefined).then(ready => {
    thread = ready;
    settle();
    ready.shape(scene);
  }).catch(() => undefined);
}
