import { startStory } from "./story";

// The page offers no context menu; text selection is switched off in CSS.
addEventListener("contextmenu", event => event.preventDefault());
startStory(document.querySelector<HTMLElement>("[data-story]"));
