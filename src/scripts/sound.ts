import { loadPhysics } from "./physics";
import { SHAPES, type Gesture, type Play, type Ring, type Thread } from "./thread";

export interface Sound {
  on: (on: boolean) => void;
  /** Lets the law of an act be heard, while the thread arrives at its shape or once it is there. */
  scene: (id: string, arriving?: boolean) => void;
  /** Plays the next note of the act and returns its place along the thread, or 0 when nothing sounds. */
  pluck: () => number;
  /** The hand and the thread itself, at every frame. */
  hand: Play;
}

// The Disciple (2020) inspired the space between phrases. One original phrase per
// chapter, then silence until the reader plays or moves on.
const ROOT = 165;
// The melody is written as places along the thread, and the thread gives the notes: a hand finds them where they are heard.
const MELODY = [.08, .38, .48, .18, .28, .58];
const STEPS = [.18, .28, .38, .48, .58, .38, .08];
const VOLUME = .78;
// Seconds from the first attack. Leave a breath between the two halves.
const STEP = [0, .92, 1.58, 2.95, 3.78, 4.96];
const RATE = 48_000;
// The thread is heard from this much movement on; below it, it only breathes.
const FLOOR = .004;
const LOUD = 3;
// However far it swings, it never drowns the instruments. This is settled by the widest swing after each release, so that
// from there on sound and movement fade in the same proportion.
const CEILING = .14;
// The corners of a 5.1 system among its six channels: front left, front right, back left, back right.
const CORNERS = [0, 1, 4, 5];

/** A point in front of the listener. What enters it is heard from there, and it can move while it sounds. */
interface Place {
  input: AudioNode;
  output: AudioNode;
  move: (x: number, y: number, near: number) => void;
}

/** Nothing is recorded: both instruments and the room they play in are computed by the Rust module. */
export async function startSound(move: Thread["strike"]): Promise<Sound> {
  // Created before anything is awaited, while the browser still sees the click that asked for sound.
  const context = new AudioContext({ sampleRate: RATE });
  const physics = await loadPhysics();
  const length = physics.tone_length();
  const samples = (pointer: number): Float32Array => new Float32Array(physics.memory.buffer, pointer, length);
  const master = new GainNode(context, { gain: 0 });
  master.connect(context.destination);
  // With 5.1 speakers or more, or a system that offers them virtually to headphones, the sound surrounds the
  // listener for real. Otherwise two channels carry it, shaped as the two ears would hear it.
  const surround = context.destination.maxChannelCount >= CORNERS.length + 2;
  if (surround) context.destination.channelCount = CORNERS.length + 2;
  // The studio response decays by 65 dB in one second. Compensate for the shorter
  // buffer in the convolver's RMS normalization to preserve the wet/dry balance.
  const room = new GainNode(context, { gain: .17 * Math.sqrt(length / RATE) });
  const wall = (sides: [number, number]): ConvolverNode => {
    const buffer = new AudioBuffer({ length: RATE, numberOfChannels: 2, sampleRate: RATE });
    sides.forEach((side, channel) => { buffer.getChannelData(channel).set(samples(physics.room(side)).subarray(0, RATE)); });
    const convolver = new ConvolverNode(context, { buffer });
    room.connect(convolver);
    return convolver;
  };
  wall([0, 1]).connect(master);
  if (surround) {
    const back = new ChannelMergerNode(context, { numberOfInputs: CORNERS.length + 2 });
    const sides = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
    wall([2, 3]).connect(sides);
    sides.connect(back, 0, 4);
    sides.connect(back, 1, 5);
    back.connect(master);
  }

  const notes = new Map<string, AudioBuffer>();
  const renderTone = (pointer: number): AudioBuffer => {
    const buffer = new AudioBuffer({ length, sampleRate: RATE });
    buffer.getChannelData(0).set(samples(pointer));
    return buffer;
  };
  const note = (name: string, render: () => number): AudioBuffer => {
    const known = notes.get(name);
    if (known) return known;
    const buffer = renderTone(render());
    // Four seconds of mono PCM per entry. Keep the cache under 24 MiB.
    if (notes.size >= 32) notes.delete(notes.keys().next().value ?? "");
    notes.set(name, buffer);
    return buffer;
  };
  // What an act plays by itself passes through one gain, so the next act can quiet it.
  let phrase = new GainNode(context);
  const glide = (parameter: AudioParam, value: number, seconds: number): void => { parameter.setTargetAtTime(value, context.currentTime, seconds); };
  // What the hand and the thread drive is lent for a moment and renewed at every frame. If the frames stop, for a call, a
  // notice or a page that hangs, it fades by itself: no touch can leave a sound on.
  const lend = (parameter: AudioParam, value: number, seconds: number): void => {
    const now = context.currentTime;
    parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(value, now, seconds);
    parameter.setTargetAtTime(0, now + .25, .06);
  };
  const ears = (x: number, y: number, near: number): Place => {
    const panner = new PannerNode(context, { panningModel: "HRTF", positionX: x * 1.6, positionY: y, positionZ: near - 1.4 });
    return {
      input: panner,
      output: panner,
      move: (x, y, near) => {
        glide(panner.positionX, x * 1.6, .05);
        glide(panner.positionY, y, .05);
        glide(panner.positionZ, near - 1.4, .08);
      },
    };
  };
  // surround() overwrites a fixed four-float buffer. Consume it before moving the next source.
  const gains = surround ? new Float32Array(physics.memory.buffer, physics.surround(0, 0, -1), CORNERS.length) : undefined;
  const at = (x: number, y = 0, near = 0): Place => {
    if (!gains) return ears(x, y, near);
    physics.surround(x * 1.6, y, near - 1.4);
    const input = new GainNode(context, { channelCount: 1, channelCountMode: "explicit" });
    const output = new ChannelMergerNode(context, { numberOfInputs: CORNERS.length + 2 });
    const corners = CORNERS.map((channel, i) => {
      const corner = new GainNode(context, { gain: gains[i] ?? 0 });
      input.connect(corner).connect(output, 0, channel);
      return corner;
    });
    return { input, output, move: (x, y, near) => {
      physics.surround(x * 1.6, y, near - 1.4);
      corners.forEach((corner, i) => { glide(corner.gain, gains[i] ?? 0, .05); });
    } };
  };
  // Every sound has its moment on the audio clock, or starts at once: a slow phone takes long to compute a phrase, and that must
  // not move its notes away from each other, or from the thread.
  const play = (buffer: AudioBuffer, gain: number, place: Place, when: number, output: AudioNode, bend = 0): void => {
    const source = new AudioBufferSourceNode(context, { buffer }), level = new GainNode(context, { gain });
    source.connect(level).connect(place.input);
    place.output.connect(output);
    const start = Math.max(context.currentTime, when);
    if (bend) {
      source.detune.setValueAtTime(bend, start);
      source.detune.setTargetAtTime(0, start, .105);
    }
    source.start(start);
  };
  const enter = (output: GainNode): void => { output.connect(master); output.connect(room); };
  const hand = new GainNode(context);
  enter(hand);
  const tanpura = (frequency: number, gain: number, pan = -.25, when = 0, output = phrase): void => { play(note(`t${frequency}`, () => physics.tanpura(frequency, .25)), gain, at(pan), when, output); };
  const bansuri = (from: number, to: number, gain: number, pan = .35, when = 0, output = phrase): void => { play(note(`b${from}-${to}`, () => physics.bansuri(from, to)), gain, at(pan), when, output); };

  // Sliding selects a stop silently. Only the release excites the string, so slow
  // drags cannot turn into a continuous pitch sweep.
  const strain = new ConstantSourceNode(context, { offset: 0 });
  strain.start();
  const wood = new BiquadFilterNode(context, { type: "lowpass", frequency: 1100, Q: .3 }), where = at(0);
  wood.connect(where.input);
  where.output.connect(hand);
  const harmonics = Array.from({ length: physics.waves() }, (_, i) => {
    const wave = new OscillatorNode(context, { frequency: ROOT * (i + 1) }), level = new GainNode(context, { gain: 0 });
    strain.connect(wave.detune);
    wave.connect(level).connect(wood);
    wave.start();
    return { wave, level, weight: LOUD * (i + 1) ** -1.65, now: 0 };
  });
  let bend = 0, spread = 0, widest = 0, struckAt = -Infinity;
  const tune = (frequency: number): void => {
    struckAt = context.currentTime;
    widest = 0;
    // In something rigid the high harmonics run a little ahead.
    harmonics.forEach(({ wave }, i) => { glide(wave.frequency, frequency * (i + 1) * Math.sqrt(1 + spread * ((i + 1) ** 2 - 1)), .003); });
  };
  const levels = new Float32Array(harmonics.length);
  const follow = (ring: Ring | undefined): void => {
    if (ring) spread = ring.spread;
    const age = context.currentTime - struckAt;
    if (!ring || age > 1.6) {
      struckAt = -Infinity;
      if (!widest) return;
      ring = undefined;
    }
    let energy = 0;
    for (const [i, harmonic] of harmonics.entries()) {
      const level = Math.max((ring?.waves[i] ?? 0) - FLOOR, 0) * harmonic.weight;
      levels[i] = level;
      energy += level * level;
    }
    if (!energy && !widest) return;
    if (ring && energy) {
      glide(strain.offset, Math.max(bend * Math.exp(-age / .105), Math.min(7, 1200 * Math.log2(ring.stretch))), .012);
      where.move(ring.x * .7, ring.y * .6, ring.near);
    }
    const total = Math.sqrt(energy);
    widest = total > 0 ? Math.max(widest, total) : 0;
    const ease = Math.exp(-age * 2.4) / (1 + widest / CEILING);
    harmonics.forEach((harmonic, i) => {
      const next = (levels[i] ?? 0) * ease;
      if (next <= 0 && harmonic.now <= 0) return;
      lend(harmonic.level.gain, next, next > harmonic.now ? .01 : .04);
      harmonic.now = next;
    });
  };

  // The note that the thread gives at a place, from the root of the melody.
  const tuned = (place: number): number => ROOT * physics.pitch(place) / physics.pitch(0);
  // When the phrase began, and which of its notes is due.
  let begun = 0, due = 0;
  let melody: number[] = [], act = "", wanted = false, turn = 0;
  // What the act plays by itself gives way to the hand and to the next act, and so do the movements still to come.
  const hush = (): void => {
    due = melody.length;
    phrase.gain.setTargetAtTime(0, context.currentTime, .1);
    phrase = new GainNode(context);
    enter(phrase);
  };
  let lastPluck = -Infinity;
  const strike = (pitch: number, { along, force, pull, x, y }: Gesture): boolean => {
    if (context.currentTime - lastPluck < .18) return false;
    lastPluck = context.currentTime;
    hush();
    // Keep the chapter phrases cached. Each physical release has its own spectrum.
    const tone = renderTone(physics.pluck(pitch, along, force, pull));
    const energy = Math.min(1, Math.hypot(force * .7, pull * 5));
    // Lateral displacement lengthens the string quadratically. Let the note
    // settle quickly, always within a quarter of a semitone of its stop.
    bend = Math.min(25, 600 * pull * pull);
    tune(pitch);
    play(tone, .14 + .22 * energy, at(x * .7, y * .6, force * .4), 0, hand, bend);
    // The other string has no attack, since nobody plucked it: the flute swells as the movement reaches it.
    if (act === "contact") bansuri(pitch, pitch, .07, -x / 2, lastPluck + .5);
    return true;
  };
  const apply = (): void => {
    const audible = wanted && !document.hidden;
    if (audible) void context.resume();
    else follow(undefined);
    master.gain.setTargetAtTime(audible ? VOLUME : 0, context.currentTime, audible ? .2 : .08);
    if (!audible) setTimeout(() => { if (!wanted || document.hidden) void context.suspend(); }, 500);
  };
  document.addEventListener("visibilitychange", apply);

  return {
    on: on => { wanted = on; apply(); },
    scene: (id, arriving) => {
      act = id;
      turn = 0;
      const shape = SHAPES.indexOf(id);
      melody = shape < MELODY.length ? MELODY.slice(0, shape + 1) : [.08, STEPS[shape - MELODY.length] ?? .38];
      if (!wanted) return;
      follow(undefined);
      hush();
      // By then the thread is close to its shape. Otherwise the wait lets a press on the string silence the phrase before it starts.
      const now = context.currentTime;
      begun = now + (arriving ? .85 : .38);
      due = 0;
      melody.forEach((place, i) => { tanpura(tuned(place), .27, place - .5, begun + (STEP[i] ?? 0)); });
      // The flute bends its note while the line bends.
      if (arriving && id === "refraction") bansuri(tuned(.38), tuned(.48), .075, .2, now);
      if (id === "contact") bansuri(tuned(.58), tuned(.58), .085, .2, begun + (STEP[5] ?? 0) + .5);
    },
    pluck: () => {
      const place = melody[turn % melody.length] ?? .08;
      if (!wanted || !strike(tuned(place), { along: place, force: .8, pull: .14, x: place * 2 - 1, y: 0 })) return 0;
      turn++;
      return place;
    },
    hand: (gesture, ring) => {
      if (!wanted) return;
      // Each note of the phrase moves the thread as it sounds. One missed while the frames were stopped is let go.
      const late = context.currentTime - begun - (STEP[due] ?? 0);
      if (due < melody.length && late >= 0) {
        if (late < .2) move(melody[due] ?? 0, 1.2);
        due++;
      }
      if (gesture) {
        const pitch = tuned(gesture.along);
        strike(pitch <= ROOT * 2 ? pitch : pitch / 2, gesture);
      }
      follow(ring);
    },
  };
}
