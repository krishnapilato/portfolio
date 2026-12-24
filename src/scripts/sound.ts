import { loadPhysics } from "./physics";
import { SHAPES, type Play, type Ring } from "./thread";

export interface Sound {
  on: (on: boolean) => void;
  /** Lets the law of the new act be heard. */
  scene: (id: string) => void;
  /** The next note of the melody, at a place between 0 and 1 across the page; a gesture away from the thread is softer. */
  pluck: (place: number, soft?: boolean) => void;
  /** The hand and the thread itself, at every frame. */
  hand: Play;
}

// Two instruments that made the same journey as the story, in opposite directions: the piano was born in Italy, and the
// violin left Europe to become a voice of South Indian music. The piano is what the reader does; the violin is what answers.
// One melody runs through the acts like the thread. Each act adds a note, and only the last one hears it whole. Its scale,
// five notes, belongs to both traditions, and each note is a whole-number part of the string.
const [A3, E4, F4, A4, B4, C5] = [220, 330, 366.67, 440, 495, 550];
const MELODY = [A3, E4, F4, B4, C5, A4];
// Projects climb the same scale, one step each.
const STEPS = [247.5, 275, E4, F4, A4, B4, C5];
const VOLUME = .95;
// When each note comes, in beats: a walking step, with some notes a little early.
const STEP = [0, 1, 1.5, 2.5, 3, 4];
const BEAT = .46;
// Seconds between the phrases that keep an act company once it has been heard.
const BREATH = 6;
const RATE = 48_000;
// The thread is heard from this much movement on; below it, it only breathes.
const FLOOR = .004;
const LOUD = 3;
// However far it swings, it never drowns the instruments. This is settled by the widest swing after each release, so that
// from there on sound and movement fade in the same proportion.
const CEILING = .35;
// The corners of a 5.1 system among its six channels: front left, front right, back left, back right.
const CORNERS = [0, 1, 4, 5];

/** A point in front of the listener. What enters it is heard from there, and it can move while it sounds. */
interface Place {
  input: AudioNode;
  output: AudioNode;
  move: (x: number, y: number, near: number) => void;
}

/** Nothing is recorded: both instruments and the room they play in are computed by the Rust module. */
export async function startSound(): Promise<Sound> {
  // Created before anything is awaited, while the browser still sees the click that asked for sound.
  const context = new AudioContext({ sampleRate: RATE });
  const physics = await loadPhysics();
  const length = physics.tone_length();
  const copy = (pointer: number): Float32Array<ArrayBuffer> => new Float32Array(physics.memory.buffer, pointer, length).slice();
  const master = new GainNode(context, { gain: 0 });
  master.connect(context.destination);
  // With 5.1 speakers or more, or a system that offers them virtually to headphones, the sound surrounds the
  // listener for real. Otherwise two channels carry it, shaped as the two ears would hear it.
  const surround = context.destination.maxChannelCount >= CORNERS.length + 2;
  if (surround) context.destination.channelCount = CORNERS.length + 2;
  const room = new GainNode(context, { gain: .3 });
  const wall = (sides: [number, number]): ConvolverNode => {
    const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: RATE });
    sides.forEach((side, channel) => { buffer.copyToChannel(copy(physics.room(side)), channel); });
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
  const note = (name: string, render: () => number): AudioBuffer => {
    const known = notes.get(name);
    if (known) return known;
    const buffer = new AudioBuffer({ length, sampleRate: RATE });
    buffer.copyToChannel(copy(render()), 0);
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
  const speakers = (x: number, y: number, near: number): Place => {
    const gains = (x: number, y: number, near: number): number[] => [...new Float32Array(physics.memory.buffer, physics.surround(x * 1.6, y, near - 1.4), CORNERS.length)];
    const input = new GainNode(context, { channelCount: 1, channelCountMode: "explicit" });
    const output = new ChannelMergerNode(context, { numberOfInputs: CORNERS.length + 2 });
    const corners = gains(x, y, near).map((gain, i) => {
      const corner = new GainNode(context, { gain });
      input.connect(corner).connect(output, 0, CORNERS[i]);
      return corner;
    });
    return { input, output, move: (x, y, near) => { gains(x, y, near).forEach((gain, i) => { const corner = corners[i]; if (corner) glide(corner.gain, gain, .05); }); } };
  };
  // Every sound has a place in front of the listener: left or right, high or low, near or far.
  const at = (x: number, y = 0, near = 0): Place => (surround ? speakers : ears)(x, y, near);
  const play = (buffer: AudioBuffer, gain: number, place: Place, delay: number, output: AudioNode, touch = false): void => {
    const source = new AudioBufferSourceNode(context, { buffer }), level = new GainNode(context, { gain });
    source.connect(level).connect(place.input);
    place.output.connect(output);
    source.start(context.currentTime + delay);
    // Only the felt as it touches the string: what follows is the thread's own.
    if (touch) level.gain.setTargetAtTime(0, context.currentTime + delay + .03, .07);
  };
  const enter = (output: GainNode): void => { output.connect(master); output.connect(room); };
  const hand = new GainNode(context);
  enter(hand);
  const piano = (frequency: number, gain: number, pan = -.25, delay = 0, output = phrase): void => { play(note(`p${frequency}`, () => physics.piano(frequency, .25)), gain, at(pan), delay, output); };
  const violin = (from: number, to: number, gain: number, pan = .35, delay = 0, output = phrase): void => { play(note(`v${from}-${to}`, () => physics.violin(from, to)), gain, at(pan), delay, output); };

  // The bow. A bowed string moves as a sawtooth (Helmholtz, 1863), so that is what the oscillator does; three resonances
  // are the wooden body, and the lowpass is the mute, which opens as the hand presses.
  const bow = new OscillatorNode(context, { type: "sawtooth", frequency: A3 });
  const vibrato = new OscillatorNode(context, { frequency: 5.3 });
  vibrato.connect(new GainNode(context, { gain: 4 })).connect(bow.detune);
  const mute = new BiquadFilterNode(context, { type: "lowpass", frequency: 700, Q: .3 });
  const arm = new GainNode(context, { gain: 0 });
  const from = at(0);
  [290, 480, 1050].reduce<AudioNode>((node, frequency) => node.connect(new BiquadFilterNode(context, { type: "peaking", frequency, Q: 1.6, gain: 5 })), bow).connect(mute).connect(arm).connect(from.input);
  from.output.connect(hand);
  bow.start();
  vibrato.start();

  // The voice of the thread. Its shape is a sum of waves, and each wave is one harmonic of the note: it sounds exactly as much
  // as it moves, for as long as it moves, higher while it is stretched, and from where it is. Nothing here has a duration.
  const strain = new ConstantSourceNode(context, { offset: 0 });
  strain.start();
  const wood = new BiquadFilterNode(context, { type: "lowpass", frequency: 2600, Q: .3 }), where = at(0);
  wood.connect(where.input);
  where.output.connect(hand);
  const harmonics = Array.from({ length: physics.waves() }, (_, i) => {
    const wave = new OscillatorNode(context, { frequency: A3 * (i + 1) }), level = new GainNode(context, { gain: 0 });
    strain.connect(wave.detune);
    wave.connect(level).connect(wood);
    wave.start();
    return { wave, level, weight: LOUD * (i + 1) ** -.6, now: 0 };
  });
  let spread = 0, widest = 0, moved = -Infinity;
  const tune = (frequency: number): void => {
    // In something rigid the high harmonics run a little ahead.
    harmonics.forEach(({ wave }, i) => { glide(wave.frequency, frequency * (i + 1) * Math.sqrt(1 + spread * (i + 1) ** 2), .003); });
  };
  const follow = (ring: Ring | undefined): void => {
    if (ring) {
      moved = performance.now();
      ({ spread } = ring);
      glide(strain.offset, 1200 * Math.log2(ring.stretch), .012);
      where.move(ring.x, ring.y, ring.near * 2);
    }
    const levels = harmonics.map(({ weight }, i) => Math.max((ring?.waves[i] ?? 0) - FLOOR, 0) * weight);
    const total = Math.hypot(...levels);
    widest = total > 0 ? Math.max(widest, total) : 0;
    const ease = 1 / (1 + widest / CEILING);
    harmonics.forEach((harmonic, i) => {
      const next = (levels[i] ?? 0) * ease;
      if (next <= 0 && harmonic.now <= 0) return;
      lend(harmonic.level.gain, next, next > harmonic.now ? .01 : .04);
      harmonic.now = next;
    });
  };

  // What each law sounds like once its notes have been played; `end` is the moment of the last one.
  const LAWS: Record<string, (end: number) => void> = {
    // Zero: one note, and the same note again: nothing has been added yet.
    start: end => { violin(A3, A3, .16, .35, end + .5); },
    // Inertia: nobody plays it any more, and it goes on.
    inertia: end => { [.24, .17, .11, .07, .04].forEach((gain, i) => { piano(E4, gain, i * .2 - .2, end + BEAT * (i + 1)); }); },
    // Refraction: one note bends into another without a break, the way a voice moves in Indian music.
    refraction: end => { violin(E4, F4, .26, .35, end - .2); },
    // Equilibrium: two violins; the second starts out of tune and corrects itself until they agree.
    equilibrium: end => { violin(E4, E4, .15, -.4, end); violin(480, B4, .15, .4, end); },
    // Work: the note that makes the harmony bright, carried from below.
    work: end => { violin(A3, A3, .2, .35, end - .3); },
    // Resonance: the melody is whole, it ends where it began, and the other instrument answers.
    contact: end => { violin(A4, A4, .22, .45, end + .5); violin(C5, C5, .1, -.45, end + .8); },
  };

  let melody = [A3], act = "", wanted = false, holding = false, turn = 0, quiet = 0;
  const apply = (): void => {
    const audible = wanted && !document.hidden;
    if (audible) void context.resume();
    master.gain.setTargetAtTime(audible ? VOLUME : 0, context.currentTime, audible ? .2 : .08);
    if (!audible) setTimeout(() => { if (!wanted || document.hidden) void context.suspend(); }, 500);
  };
  document.addEventListener("visibilitychange", apply);
  // While somebody reads, somebody else practises: the piano tries the melody again and again, each time one note further, and
  // the violin joins only when it has reached the end. Twice through, and it rests until the reader plays or moves on.
  let attempt = 0;
  const rest = (): void => { attempt = 0; quiet = Math.max(quiet, context.currentTime + BREATH); };
  setInterval(() => {
    if (!wanted || document.hidden || context.state !== "running" || context.currentTime < quiet) return;
    const steps = Math.max(melody.length - 1, 1);
    if (attempt >= 2 * steps) return;
    const reach = 2 + attempt++ % steps;
    for (let i = 0; i < reach; i++) piano(melody[i % melody.length] ?? A3, .17, i * .1 - .4, BEAT * (STEP[i] ?? 0));
    const end = BEAT * (STEP[reach - 1] ?? 0), last = melody.at(-1) ?? A3;
    if (reach >= melody.length) violin(last, last, .1, .35, end);
    quiet = context.currentTime + end + BREATH;
  }, 250);

  return {
    on: on => { wanted = on; apply(); },
    scene: id => {
      act = id;
      turn = 0;
      const place = SHAPES.indexOf(id), acts = MELODY.length;
      const law = LAWS[id];
      melody = law ? MELODY.slice(0, place + 1) : [A3, STEPS[place - acts] ?? E4];
      if (!wanted) return;
      phrase.gain.setTargetAtTime(0, context.currentTime, .25);
      phrase = new GainNode(context);
      enter(phrase);
      melody.forEach((frequency, i) => { piano(frequency, .34, i * .1 - .4, .45 + BEAT * (STEP[i] ?? 0)); });
      const end = .45 + BEAT * (STEP[melody.length - 1] ?? 0);
      law?.(end);
      attempt = 0;
      quiet = context.currentTime + end + BREATH;
    },
    pluck: (place, soft = false) => {
      if (!wanted) return;
      rest();
      // The reader plays the melody of the act, note after note, whatever they touch.
      const frequency = melody[turn++ % melody.length] ?? A3;
      const pan = place * 1.4 - .7;
      // Where the thread moves, the piano is only the touch; where motion is off, it is the whole note.
      const touch = performance.now() - moved < 200;
      tune(frequency);
      play(note(`p${frequency}`, () => physics.piano(frequency, .25)), soft ? .13 : .5, at(pan), 0, hand, touch);
      // In the last act the violin answers from the other side, with the same note.
      if (act === "contact" && !soft) violin(frequency, frequency, .3, -pan, .35, hand);
    },
    hand: (gesture, ring) => {
      if (!wanted) return;
      follow(ring);
      if (!gesture && !holding) return;
      holding = Boolean(gesture);
      rest();
      // A bow that does not move is silent, whatever it presses.
      const stroke = gesture?.kind === "bow" ? gesture.force : 0;
      lend(arm.gain, Math.sqrt(stroke) * .3, stroke > .02 ? .07 : .2);
      if (!gesture) return;
      const { kind, pitch, force, x, y } = gesture;
      from.move(x, y, force * .9);
      if (kind === "bow") {
        // From one note to the next the finger slides, as in Indian music, instead of jumping.
        glide(bow.frequency, pitch, .045);
        glide(mute.frequency, 700 + force * 1500, .08);
        return;
      }
      const felt = Math.round(force * 3) / 3;
      const struck = Math.round(pitch);
      play(note(`h${struck}-${felt}`, () => physics.piano(struck, felt)), .2 + force * .4, at(x, y, force * .9), 0, hand, true);
      tune(pitch);
      if (act === "contact") violin(struck, struck, .26, -x, .35, hand);
    },
  };
}
