import url from "./physics.wasm?url&no-inline";

/** The Rust module in /physics. Lengths are counted in values, and every pointer is an offset into `memory`. */
interface Physics {
  memory: WebAssembly.Memory;
  points: () => number;
  segments: () => number;
  swell: () => number;
  surface: () => number;
  shape: (shape: number, aspect: number, horizon: number, shift: number, still: boolean) => void;
  step: (dt: number, aspect: number, horizon: number, x: number, y: number, down: boolean, muted: boolean) => number;
  strike: (point: number, speed: number) => void;
  /** Every sound is this long, at 48 kHz, and is overwritten by the next one. */
  tone_length: () => number;
  hand: () => number;
  /** Five values and then one for each of the `waves`: see `Thread::voice` in Rust. */
  voice: () => number;
  waves: () => number;
  pitch: (place: number) => number;
  tanpura: (frequency: number, force: number) => number;
  pluck: (frequency: number, along: number, speed: number, pull: number) => number;
  bansuri: (from: number, to: number) => number;
  /** Four gains, one for each corner of a 5.1 system. */
  surround: (x: number, y: number, z: number) => number;
  room: (side: number) => number;
}

let loading: Promise<Physics> | undefined;

/** One instance for the picture and the sound. */
export const loadPhysics = (): Promise<Physics> => loading ??=
  WebAssembly.instantiateStreaming(fetch(url)).then(({ instance }) => instance.exports as unknown as Physics);
