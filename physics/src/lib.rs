//! One thread, never cut. It takes the shape of every act, carries waves along its length, and can be plucked and heard.
//! Screen space: y runs from -1 (bottom) to 1 (top), x from -aspect to aspect; depth comes out of the screen.

use std::cell::RefCell;
use std::f32::consts::{PI, TAU};

type Point = [f32; 2];

const POINTS: usize = 512;
const SEGMENTS: usize = POINTS - 1;
/// Fixed steps per second: enough for the fastest wave the tension allows (4 * tension + 16 * rigidity stays below 4 * RATE squared).
const RATE: f32 = 480.0;
/// Friction between neighbours: it takes away the shiver and leaves the wave.
const FRICTION: f32 = 40.0;
/// How close the pointer must come to catch the thread, how far it can pull, and how many points it bends.
const REACH: f32 = 0.03;
const FINGER: usize = 26;
/// A held point follows the finger at once, as something solid does, and a bow makes it shiver, this many times a second.
const GRIP: f32 = 2600.0;
const SHIVER: f32 = 24.0;
/// A real string also swings towards you and away. What moves one plane slowly turns into the other, and back.
const WHIRL: f32 = 6.0;
/// How near the eye is: a point at this depth would touch it.
const EYE: f32 = 1.6;
/// Notes are the open string divided by whole numbers: the five steps of the pentatonic scale.
const OPEN: f32 = 220.0;
const STEPS: [f32; 5] = [1.0, 9.0 / 8.0, 5.0 / 4.0, 3.0 / 2.0, 5.0 / 3.0];
const OCTAVES: usize = 2;

/// How many waves the shape of the thread is taken apart into; each one is a harmonic of what is heard.
const WAVES: usize = 12;
/// How much a stretched thread rises in pitch: about a full tone in the act of balance, just before it slips away.
const STRETCH: f32 = 2.0;

const WORK: u32 = 4;
const RESONANCE: u32 = 5;

struct Thread {
    viewport: [u32; 2],
    target: [Point; POINTS],
    position: [Point; POINTS],
    velocity: [Point; POINTS],
    depth: [f32; POINTS],
    sinking: [f32; POINTS],
    /// For the painters: both ends of every segment; how thick it looks, and how far it stands out from the page.
    segments: [[f32; 4]; SEGMENTS],
    swell: [[f32; 2]; SEGMENTS],
    surface: [f32; 6],
    shape: u32,
    /// Seconds since the first act and since this one.
    time: f32,
    age: f32,
    /// How far to the side a drawing stands.
    shift: f32,
    /// Time not yet simulated, shorter than one step.
    rest: f32,
    /// What it is made of now, on the way from one act to the next.
    matter: Matter,
    origin: Matter,
    /// The shape itself moves, too: how fast, so that only what the thread does on its own is heard.
    drift: [Point; POINTS],
    held: Option<usize>,
    pause: f32,
    pointer: Point,
    /// Speed of the pointer: the bow on the string.
    pace: f32,
    /// How much the finger pinches the thread, from 0 to 1, and where.
    pinch: f32,
    pinched: Point,
    /// What the hand is doing, for the sound: holding (0 or 1), place along the thread, pull, pace.
    hand: [f32; 4],
    /// What is heard of it: how much its stretch raises the note, how much its rigidity spreads the harmonics, where it
    /// moves (x from -1 to 1, y, depth), and how loud each wave is.
    voice: [f32; 5 + WAVES],
}

thread_local! {
    static THREAD: RefCell<Thread> = const {
        RefCell::new(Thread {
            viewport: [0; 2], target: [[0.0; 2]; POINTS], position: [[0.0; 2]; POINTS], velocity: [[0.0; 2]; POINTS], depth: [0.0; POINTS], sinking: [0.0; POINTS], segments: [[0.0; 4]; SEGMENTS], swell: [[1.0, 0.0]; SEGMENTS], surface: [0.0; 6],
            shape: 0, time: 0.0, age: 0.0, shift: 0.0, rest: 0.0, matter: matter(0), origin: matter(0), drift: [[0.0; 2]; POINTS], held: None, pause: 0.0, pointer: [99.0; 2], pace: 0.0, pinch: 0.0, pinched: [99.0; 2], hand: [0.0; 4], voice: [0.0; 5 + WAVES],
        })
    };
    static SPEAKERS: RefCell<[f32; 4]> = const { RefCell::new([0.0; 4]) };
    static TONE: RefCell<[f32; TONE_LENGTH]> = const { RefCell::new([0.0; TONE_LENGTH]) };
}

/// Draws a figure without lifting the pen.
struct Pen {
    path: [Point; 256],
    length: usize,
}

impl Pen {
    fn line(&mut self, points: &[Point]) {
        for &point in points {
            self.path[self.length] = point;
            self.length += 1;
        }
    }

    /// Part of an ellipse; angles in turns, counterclockwise from the right.
    fn arc(&mut self, [x, y]: Point, [width, height]: Point, from: f32, to: f32, steps: usize) {
        for i in 0..=steps {
            let angle = (from + (to - from) * i as f32 / steps as f32) * TAU;
            self.line(&[[x + width * angle.cos(), y + height * angle.sin()]]);
        }
    }
}

/// The drawings of the work act, one unit tall, standing on the horizon at y = 0.
fn figure(shape: u32, age: f32, half_width: f32) -> Pen {
    let mut pen = Pen { path: [[0.0; 2]; 256], length: 0 };
    match shape {
        // Work: a weight that the force moves, until it rests.
        WORK => {
            let x = half_width * (-0.12 - 1.1 * (-0.5 * age).exp());
            pen.line(&[[x - 0.4, 0.0], [x - 0.4, 0.8], [x + 0.4, 0.8], [x + 0.4, 0.0]]);
        }
        // ATM: twenty, then two.
        6 => {
            for i in (0..20).chain(23..25) {
                pen.arc([-1.5 + 0.125 * i as f32, 0.0], [0.0625, 0.36], 0.5, 0.0, 8);
            }
        }
        // Plico: a page with a folded corner.
        7 => pen.line(&[[-0.36, 0.0], [-0.36, 1.0], [0.14, 1.0], [0.14, 0.78], [0.36, 0.78], [0.14, 1.0], [0.36, 0.78], [0.36, 0.0]]),
        // Bookshelf: spines, and one book that leans.
        8 => {
            let mut x = -0.85;
            for (width, height) in [(0.16, 0.8), (0.22, 0.95), (0.12, 0.7), (0.2, 1.0), (0.16, 0.84), (0.24, 0.9)] {
                pen.line(&[[x, 0.0], [x, height], [x + width, height], [x + width, 0.0]]);
                x += width;
            }
            pen.line(&[[x + 0.28, 0.0], [x + 0.02, 0.78], [x + 0.16, 0.83], [x + 0.43, 0.04], [x + 0.28, 0.0]]);
        }
        // BiMap: a place on the map.
        9 => {
            pen.line(&[[0.0, 0.0]]);
            pen.arc([0.0, 0.68], [0.32, 0.32], 0.55, -0.05, 40);
            pen.line(&[[0.0, 0.0]]);
        }
        // Cherubini: an open book.
        10 => {
            pen.line(&[[-0.8, 0.0]]);
            pen.arc([-0.4, 0.68], [0.4, 0.1], 0.5, 0.0, 24);
            pen.line(&[[0.0, 0.0], [0.0, 0.68]]);
            pen.arc([0.4, 0.68], [0.4, 0.1], 0.5, 0.0, 24);
            pen.line(&[[0.8, 0.0]]);
        }
        // Earlier systems: the trace of a machine that never stopped.
        11 => pen.line(&[
            [-1.3, 0.0],
            [-1.2, 0.12],
            [-1.1, 0.0],
            [-0.95, 0.0],
            [-0.88, 0.95],
            [-0.78, -0.2],
            [-0.7, 0.0],
            [-0.4, 0.0],
            [-0.3, 0.12],
            [-0.2, 0.0],
            [-0.05, 0.0],
            [0.02, 0.95],
            [0.12, -0.2],
            [0.2, 0.0],
            [0.5, 0.0],
            [0.6, 0.12],
            [0.7, 0.0],
            [0.85, 0.0],
            [0.92, 0.95],
            [1.02, -0.2],
            [1.1, 0.0],
        ]),
        // An address that leads nowhere: 404 in one stroke, and its zero is the ring of the first act.
        13 => {
            pen.line(&[[-1.15, 0.0], [-1.15, 1.2], [-1.75, 0.4], [-0.95, 0.4], [-1.15, 0.4], [-1.15, 0.0]]);
            pen.arc([0.0, 0.6], [0.6, 0.6], -0.25, 0.75, 64);
            pen.line(&[[1.55, 0.0], [1.55, 1.2], [0.95, 0.4], [1.75, 0.4], [1.55, 0.4], [1.55, 0.0]]);
        }
        // This portfolio: the thread itself, turning once around zero.
        _ => pen.arc([0.0, 0.5], [0.5, 0.5], -0.25, 0.75, 64),
    }
    pen
}

/// Spreads the points of the thread along a drawing; a tenth of them on each side leads in and out of the screen.
fn trace(pen: &Pen, target: &mut [Point; POINTS], scale: f32, edge: f32, horizon: f32, shift: f32) {
    let path = &pen.path[..pen.length];
    let gap = |i: usize| (path[i][0] - path[i - 1][0]).hypot(path[i][1] - path[i - 1][1]);
    let total: f32 = (1..path.len()).map(gap).sum();
    let place = |[x, y]: Point| [shift + x * scale, horizon + y * scale];
    let (first, last) = (place(path[0]), place(path[path.len() - 1]));
    let (mut segment, mut walked) = (1, 0.0);
    for (i, point) in target.iter_mut().enumerate() {
        let s = (i as f32 / (POINTS - 1) as f32 - 0.1) / 0.8;
        *point = if s < 0.0 {
            [first[0] + (first[0] + edge) * s * 8.0, first[1]]
        } else if s > 1.0 {
            [last[0] + (edge - last[0]) * (s - 1.0) * 8.0, last[1]]
        } else {
            while segment < path.len() - 1 && walked + gap(segment) < s * total {
                walked += gap(segment);
                segment += 1;
            }
            let part = ((s * total - walked) / gap(segment).max(1e-6)).clamp(0.0, 1.0);
            let (from, to) = (path[segment - 1], path[segment]);
            place([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part])
        };
    }
}

/// The place of a point in the acts that are a law of motion rather than a drawing.
fn curve(shape: u32, s: f32, time: f32, aspect: f32, horizon: f32) -> Point {
    let edge = aspect * 1.1;
    let x = (s * 2.0 - 1.0) * edge;
    match shape {
        // Zero: closed on itself, breathing.
        0 => {
            // Leave the chapter rail clear on square and narrow landscape screens.
            let radius = 0.66_f32.min(aspect * if aspect > 1.0 { 0.39 } else { 0.78 });
            // Beside the name, or around it on an upright screen, where the page leaves 7% above the ring.
            let [cx, cy] = if aspect > 1.0 { [aspect * 0.48, 0.04] } else { [0.0, 0.86 - aspect * 0.82] };
            let breath = radius * (1.0 + 0.012 * (time * 0.8).sin());
            let angle = s * TAU + PI / 2.0;
            [cx + breath * angle.cos(), cy + breath * angle.sin()]
        }
        // Inertia: a wave that nothing pushes and nothing stops.
        1 => [x, horizon + 0.08 * (s * 3.0 * TAU - time * 1.5).sin()],
        // Refraction: one line, bent where it enters the glass.
        2 if aspect > 1.0 => [x, x / aspect * if x < 0.0 { 0.85 } else { 0.22 }],
        2 => [x, -0.62 + x / aspect * if x < 0.0 { 0.2 } else { 0.05 }],
        // Resonance: the same thread, there and back: two strings with one tuning.
        RESONANCE => {
            let there = (s / 0.48).min(1.0) - ((s - 0.52) / 0.48).max(0.0);
            // On an upright screen they stand closer, below the links.
            let gap = if aspect < 1.0 { 0.08 } else { 0.14 };
            [(there * 2.0 - 1.0) * edge, horizon + gap - gap * ((s - 0.48) / 0.04).clamp(0.0, 1.0)]
        }
        // Equilibrium: the horizon.
        _ => [x, horizon],
    }
}

/// Internal spring and damping coefficients are per unit mass. External
/// impulses and finger forces still need the inverse mass (mobility).
#[derive(Clone, Copy)]
struct Matter {
    pull: f32,
    drag: f32,
    tension: f32,
    rigidity: f32,
    mobility: f32,
    slip: f32,
    gauge: f32,
    glass: f32,
    coupling: f32,
    finish: [f32; 4],
}

const fn matter(shape: u32) -> Matter {
    // Restore, air drag, wave speed squared, bending stiffness, mobility, release distance, diameter.
    // Keep 4*tension + 16*rigidity + 8*FRICTION*RATE below 4*RATE² throughout the blend, with 20 000 to spare for the air and the hand.
    let (pull, drag, tension, rigidity, mobility, slip, gauge) = match shape {
        0 => (9.0, 1.85, 23_000.0, 0.0, 0.72, 0.21, 1.06),               // heavy loop
        1 => (7.5, 0.5, 32_000.0, 0.0, 0.83, 0.20, 0.96),                // travelling wave
        2 => (42.0, 4.8, 63_000.0, 29_000.0, 0.85, 0.145, 0.79),         // glass
        3 => (23.0, 1.15, 58_000.0, 2_500.0, 1.30, 0.225, 0.92),         // spring
        WORK => (34.0, 3.2, 95_000.0, 6_000.0, 0.60, 0.135, 1.23),       // loaded rope
        RESONANCE => (60.0, 0.65, 118_000.0, 1_000.0, 1.25, 0.18, 0.83), // paired strings
        6 => (46.0, 3.0, 112_000.0, 9_000.0, 0.9, 0.14, 1.0),            // ATM, taut cable
        7 => (21.0, 3.8, 38_000.0, 3_000.0, 1.4, 0.205, 0.76),           // Plico, paper
        8 => (36.0, 4.1, 76_000.0, 21_000.0, 0.65, 0.13, 1.18),          // Bookshelf, wood
        9 => (28.0, 1.7, 73_000.0, 1_500.0, 1.16, 0.19, 0.86),           // BiMap, elastic loop
        10 => (18.0, 2.6, 43_000.0, 8_000.0, 0.82, 0.17, 1.09),          // Cherubini, binding
        11 => (52.0, 2.3, 104_000.0, 16_000.0, 0.74, 0.12, 0.94),        // machinery
        12 => (26.0, 1.25, 85_000.0, 2_000.0, 1.18, 0.20, 1.0),          // portfolio
        _ => (30.0, 3.0, 90_000.0, 6_000.0, 1.0, 0.16, 1.0),
    };
    // Braid relief, gloss, opacity, grain. Both painters use the same finish.
    let finish = match shape {
        0 => [0.85, 0.62, 1.0, 0.14],
        1 => [0.22, 0.48, 0.76, 0.08],
        2 => [0.0, 1.0, 0.36, 0.0],
        3 => [0.08, 0.92, 0.97, 0.03],
        WORK => [1.0, 0.2, 1.0, 0.44],
        RESONANCE => [0.05, 0.95, 0.85, 0.0],
        6 => [0.58, 0.78, 1.0, 0.06],
        7 => [0.0, 0.06, 0.84, 0.72],
        8 => [0.0, 0.22, 1.0, 1.0],
        9 => [0.1, 0.35, 0.8, 0.12],
        10 => [0.76, 0.24, 0.96, 0.65],
        11 => [0.0, 0.98, 1.0, 0.18],
        _ => [0.5, 0.65, 0.93, 0.14],
    };
    Matter { pull, drag, tension, rigidity, mobility, slip, gauge, finish, glass: if shape == 2 { 0.44 } else { 0.0 }, coupling: if shape == RESONANCE { 18.0 } else { 0.0 } }
}

impl Matter {
    // Start from the current blend even if the previous transition was interrupted.
    fn towards(self, goal: Self, age: f32) -> Self {
        let t = (age / 1.4).min(1.0);
        let mix = |a: f32, b: f32| a + (b - a) * t * t * (3.0 - 2.0 * t);
        Self {
            pull: mix(self.pull, goal.pull),
            drag: mix(self.drag, goal.drag),
            tension: mix(self.tension, goal.tension),
            rigidity: mix(self.rigidity, goal.rigidity),
            mobility: mix(self.mobility, goal.mobility),
            slip: mix(self.slip, goal.slip),
            gauge: mix(self.gauge, goal.gauge),
            glass: mix(self.glass, goal.glass),
            coupling: mix(self.coupling, goal.coupling),
            finish: std::array::from_fn(|i| mix(self.finish[i], goal.finish[i])),
        }
    }

    // A denser second medium slows the transmitted wave and reflects part of it.
    fn response(self, i: usize) -> f32 {
        if i >= POINTS / 2 { 1.0 - self.glass } else { 1.0 }
    }
}

impl Thread {
    fn aim(&mut self, aspect: f32, horizon: f32) {
        self.viewport = [aspect.to_bits(), horizon.to_bits()];
        if self.shape == WORK || self.shape > RESONANCE {
            let scale = 0.42 * (aspect / 1.2).min(1.0);
            trace(&figure(self.shape, self.age, aspect / scale), &mut self.target, scale, aspect * 1.1, horizon, self.shift);
        } else {
            for (i, point) in self.target.iter_mut().enumerate() {
                *point = curve(self.shape, i as f32 / (POINTS - 1) as f32, self.time, aspect, horizon);
            }
        }
    }

    fn advance(&mut self) {
        let dt = 1.0 / RATE;
        let Matter { pull, drag, tension, rigidity, mobility, coupling, .. } = self.matter;
        let grip_force = GRIP * mobility;
        let grip_drag = 70.0 * mobility.sqrt();
        // On the way the thread is calmer and more willing, so it arrives before it starts to play.
        let travel = (1.0 - self.age / 1.5).max(0.0);
        // A fast string folding into the opening ring carries extra momentum.
        let brake = if self.shape == 0 { 14.0 } else { 9.0 };
        let (pull, drag) = (pull + 22.0 * travel, drag + brake * travel);
        let mut offset = [[0.0; 2]; POINTS];
        for i in 0..POINTS {
            offset[i] = [self.position[i][0] - self.target[i][0], self.position[i][1] - self.target[i][1]];
        }
        let (before, sinking) = (self.velocity, self.sinking);
        let press = (self.pace * 0.06).min(0.22) * mobility.min(1.0);
        // Zero is tied: once the ring has closed, each end pulls on what follows the other, and the two move as one.
        let knot = if self.shape == 0 { tension * ((self.age - 1.0) / 2.0).clamp(0.0, 1.0) } else { 0.0 };
        let shiver = 220.0 * (self.pace / 4.0).min(1.0) * ((self.time + self.rest) * SHIVER * TAU).sin();
        for i in 0..POINTS {
            let response = self.matter.response(i);
            let (left, right) = (i.saturating_sub(1), (i + 1).min(POINTS - 1));
            let beyond = match i {
                0 => Some(POINTS - 2),
                _ if i == POINTS - 1 => Some(1),
                _ => None,
            };
            // The second plane is a hair stiffer than the first, as in any real string, so the two never beat together.
            let grip = self.held.map_or(0.0, |held| (1.0 - held.abs_diff(i) as f32 / FINGER as f32).max(0.0));
            let bend = self.depth[left] + self.depth[right] - 2.0 * self.depth[i];
            let shear = sinking[left] + sinking[right] - 2.0 * sinking[i];
            let force =
                1.01 * tension * bend + FRICTION * shear - pull * self.depth[i] - drag * sinking[i] + WHIRL * offset[i][1] + grip_force * grip * grip * (press - self.depth[i])
                    - grip_drag * grip * sinking[i];
            let exchange = coupling * (self.depth[POINTS - 1 - i] - self.depth[i]);
            self.sinking[i] += (force + exchange + beyond.map_or(0.0, |beyond| knot * (self.depth[beyond] - self.depth[i]))) * response * dt;
            let (further, beside) = (i.saturating_sub(2), (i + 2).min(POINTS - 1));
            for axis in 0..2 {
                // A rod resists the change of its curve, not only its slope.
                let curve = offset[further][axis] - 4.0 * offset[left][axis] + 6.0 * offset[i][axis] - 4.0 * offset[right][axis] + offset[beside][axis];
                let bend = offset[left][axis] + offset[right][axis] - 2.0 * offset[i][axis];
                let shear = before[left][axis] + before[right][axis] - 2.0 * before[i][axis];
                // The air travels with a wave that travels by itself, and only slows what is added to it.
                let mut force = tension * bend - rigidity * curve + FRICTION * shear - pull * offset[i][axis] - drag * (before[i][axis] - self.drift[i][axis]);
                if let Some(beyond) = beyond {
                    force += knot * (offset[beyond][axis] - offset[i][axis]);
                }
                if coupling > 0.0 {
                    // What moves one string moves the other, a little.
                    force += coupling * (offset[POINTS - 1 - i][axis] - offset[i][axis]);
                }
                force += grip_force * grip * grip * (self.pointer[axis] - self.position[i][axis]);
                if axis == 1 {
                    force += WHIRL * self.depth[i] + shiver * grip * grip;
                }
                // The finger brakes what the step has already moved, so it can only calm it. As one more force it took glass,
                // the stiffest thread, past the limit above: held for a second, it flew apart and never came back.
                self.velocity[i][axis] = (before[i][axis] + force * response * dt) / (1.0 + grip_drag * grip * response * dt);
            }
        }
        for i in 0..POINTS {
            for axis in 0..2 {
                self.position[i][axis] += self.velocity[i][axis] * dt;
            }
            self.depth[i] += self.sinking[i] * dt;
        }
    }

    /// Catches the thread when the pointer crosses it, slides along it like a bow, and lets it go when it is pulled too far
    /// or the finger lifts.
    fn touch(&mut self, pointer: Point, down: bool, dt: f32) -> Option<usize> {
        let from = if self.pointer[0] > 90.0 { pointer } else { self.pointer };
        self.pointer = pointer;
        let pace = if down { (pointer[0] - from[0]).hypot(pointer[1] - from[1]) / dt.max(1e-3) } else { 0.0 };
        // Quick to notice a blow, which lasts a few frames, and slower to forget it.
        let rate = if pace > self.pace { 45.0 } else { 12.0 };
        self.pace += (pace - self.pace) * (1.0 - (-dt * rate).exp());
        self.hand[0] = 0.0;
        if let Some(held) = self.held {
            let pull = |i: usize| (pointer[0] - self.target[i][0]).hypot(pointer[1] - self.target[i][1]);
            let near = (held.saturating_sub(48)..(held + 49).min(POINTS)).min_by(|&a, &b| pull(a).total_cmp(&pull(b))).unwrap_or(held);
            self.hand = [1.0, near as f32 / (POINTS - 1) as f32, pull(near).min(self.matter.slip), self.pace];
            if down && pull(near) < self.matter.slip {
                self.held = Some(near);
                return None;
            }
            self.hand[0] = 0.0;
            self.held = None;
            self.pause = 0.35;
            if !down && self.hand[2] < REACH {
                // A tap needs an impulse. A pulled string already stores its own energy.
                self.strike(held, 1.2);
            }
            return Some(held);
        }
        if !down {
            self.pointer = [99.0; 2];
        } else if self.pause <= 0.0 {
            let (dx, dy) = (pointer[0] - from[0], pointer[1] - from[1]);
            let length = (dx * dx + dy * dy).max(1e-9);
            let mut nearest = REACH * REACH;
            for (i, [x, y]) in self.position.iter().enumerate() {
                let along = (((x - from[0]) * dx + (y - from[1]) * dy) / length).clamp(0.0, 1.0);
                let distance = (from[0] + dx * along - x).powi(2) + (from[1] + dy * along - y).powi(2);
                if distance < nearest {
                    nearest = distance;
                    self.held = Some(i);
                }
            }
        }
        None
    }

    /// Takes the movement of the thread apart into waves, as Fourier did with heat, and says how loud each one is: half for how
    /// far the thread is from rest, half for how fast it goes, so that every swing is heard as well as seen. A finger that
    /// holds the thread silences it.
    fn listen(&mut self, aspect: f32) {
        let Matter { pull, tension, rigidity, .. } = self.matter;
        let free = if self.held.is_some() { 0.0 } else { ((self.age - 0.6) / 0.9).clamp(0.0, 1.0) };
        let mut stretch = 0.0;
        for wave in 0..WAVES {
            let angle = (wave + 1) as f32 * PI / (POINTS - 1) as f32;
            let (sin, cos) = angle.sin_cos();
            let (mut x, mut y) = (1.0_f32, 0.0_f32);
            // Its even and its odd part, for each of the three directions: place, then speed.
            let mut sums = [[0.0_f32; 4]; 3];
            for i in 0..POINTS {
                let [px, py] = self.position[i];
                let ([tx, ty], [vx, vy], [dx, dy]) = (self.target[i], self.velocity[i], self.drift[i]);
                for (sum, (place, speed)) in sums.iter_mut().zip([(px - tx, vx - dx), (py - ty, vy - dy), (self.depth[i], self.sinking[i])]) {
                    sum[0] += place * x;
                    sum[1] += place * y;
                    sum[2] += speed * x;
                    sum[3] += speed * y;
                }
                (x, y) = (x * cos - y * sin, x * sin + y * cos);
            }
            let whole = |part: usize| sums.iter().map(|sum| sum[part].powi(2) + sum[part + 1].powi(2)).sum::<f32>() * (2.0 / POINTS as f32).powi(2);
            let (place, speed) = (whole(0), whole(2));
            // How fast this wave swings, from what the thread is made of.
            let swing = pull + tension * angle * angle + rigidity * angle.powi(4);
            let far = (place + speed / swing).sqrt();
            let n = (wave + 1) as f32;
            stretch += n * n * place;
            self.voice[5 + wave] = free * (0.5 * far + 0.5 * (speed / swing).sqrt());
        }
        self.voice[0] = (1.0 + STRETCH * stretch).sqrt();
        self.voice[1] = rigidity / tension * 0.0008;
        let (mut total, mut centre) = (1e-9_f32, [0.0_f32; 3]);
        for i in 0..POINTS {
            let [x, y] = self.position[i];
            let energy = (self.velocity[i][0] - self.drift[i][0]).powi(2) + (self.velocity[i][1] - self.drift[i][1]).powi(2) + self.sinking[i].powi(2);
            total += energy;
            for (sum, part) in centre.iter_mut().zip([(x / aspect).clamp(-1.0, 1.0), y, self.depth[i]]) {
                *sum += part * energy;
            }
        }
        for (voice, sum) in self.voice[2..5].iter_mut().zip(centre) {
            *voice = sum / total;
        }
    }

    fn strike(&mut self, at: usize, speed: f32) {
        // The quadratic impulse is exactly zero outside this interval.
        const RADIUS: usize = FINGER * 2;
        for i in at.saturating_sub(RADIUS - 1)..at.saturating_add(RADIUS).min(POINTS) {
            let near = 1.0 - at.abs_diff(i) as f32 / RADIUS as f32;
            let impulse = speed * self.matter.mobility * self.matter.response(i) * near * near;
            self.velocity[i][1] += impulse;
            self.sinking[i] += impulse * 0.7;
        }
    }

    fn weave(&mut self) {
        self.surface[..4].copy_from_slice(&self.matter.finish);
        // Keep the reflection on the same part of the thread after release.
        self.surface[4] = self.hand[1];
        self.surface[5] = self.pinch * (0.32 + 0.42 * self.hand[2] / self.matter.slip + 0.26 * (self.hand[3] / 4.0).min(1.0));
        for i in 0..SEGMENTS {
            // Seen in perspective: what comes closer grows, and moves away from the centre.
            let closer = |i: usize| EYE / (EYE - self.depth[i].clamp(-0.6, 0.6));
            let ([x0, y0], [x1, y1], near, next) = (self.position[i], self.position[i + 1], closer(i), closer(i + 1));
            self.segments[i] = [x0 * near, y0 * near, x1 * next, y1 * next];
            let [vx, vy] = self.velocity[i];
            // Under the finger it gives way, and the thickness it loses there gathers on both sides.
            let dent = if self.pinch > 0.0001 {
                let far = (x0.midpoint(x1) - self.pinched[0]).hypot(y0.midpoint(y1) - self.pinched[1]) / 0.022;
                self.pinch * (0.14 * (-(far - 2.0).powi(2)).exp() - 0.26 * (-far * far).exp())
            } else {
                0.0
            };
            self.swell[i] = [self.matter.gauge * ((1.0 + (vx * vx + vy * vy).sqrt() * 0.25) * near.powi(4)).clamp(0.6, 2.4) * (1.0 + dent), self.depth[i]];
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn points() -> usize {
    POINTS
}

#[unsafe(no_mangle)]
pub extern "C" fn segments() -> *const f32 {
    THREAD.with_borrow(|thread| thread.segments.as_ptr().cast())
}

#[unsafe(no_mangle)]
pub extern "C" fn surface() -> *const f32 {
    THREAD.with_borrow(|thread| thread.surface.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn swell() -> *const f32 {
    THREAD.with_borrow(|thread| thread.swell.as_ptr().cast())
}

/// Asks for a new shape. The thread travels to it by itself, unless `still` puts it there at once.
#[unsafe(no_mangle)]
pub extern "C" fn shape(shape: u32, aspect: f32, horizon: f32, shift: f32, still: bool) {
    THREAD.with_borrow_mut(|thread| {
        thread.origin = thread.matter;
        thread.shape = shape;
        thread.shift = shift;
        thread.age = if still { 99.0 } else { 0.0 };
        thread.held = None;
        thread.pointer = [99.0; 2];
        thread.pace = 0.0;
        thread.pause = 0.0;
        thread.hand = [0.0; 4];
        thread.pinch = 0.0;
        thread.aim(aspect, horizon);
        if still {
            thread.position = thread.target;
            thread.velocity = [[0.0; 2]; POINTS];
            thread.depth = [0.0; POINTS];
            thread.sinking = [0.0; POINTS];
            thread.matter = matter(shape);
            thread.drift = [[0.0; 2]; POINTS];
        }
        thread.weave();
    });
}

/// Moves the thread by `dt` seconds. Returns 0, or 1 + the point that the pointer has just plucked.
#[unsafe(no_mangle)]
pub extern "C" fn step(dt: f32, aspect: f32, horizon: f32, x: f32, y: f32, down: bool, muted: bool) -> usize {
    THREAD.with_borrow_mut(|thread| {
        thread.time += dt;
        if thread.age < 1.4 {
            thread.matter = thread.origin.towards(matter(thread.shape), thread.age + dt);
        }
        thread.age += dt;
        thread.pause -= dt;
        thread.rest += dt;
        // shape() already draws the target. Only three scenes move without input.
        if matches!(thread.shape, 0 | 1 | WORK) || thread.viewport != [aspect.to_bits(), horizon.to_bits()] {
            let before = thread.target;
            thread.aim(aspect, horizon);
            for (i, drift) in thread.drift.iter_mut().enumerate() {
                let ([x, y], [from_x, from_y]) = (thread.target[i], before[i]);
                let now = [(x - from_x) / dt.max(1e-3), (y - from_y) / dt.max(1e-3)];
                // Inertia: the wave carries the thread, so left alone the thread is the wave, and silent.
                if thread.shape == 1 {
                    thread.velocity[i][0] += now[0] - drift[0];
                    thread.velocity[i][1] += now[1] - drift[1];
                }
                *drift = now;
            }
        } else {
            thread.drift = [[0.0; 2]; POINTS];
        }
        let plucked = thread.touch([x, y], down, dt);
        let holds = thread.held.is_some();
        if holds {
            thread.pinched = [x, y];
        }
        // Quick to give way, slower to fill again.
        thread.pinch += (f32::from(u8::from(holds)) - thread.pinch) * (1.0 - (-dt * if holds { 30.0 } else { 7.0 }).exp());
        while thread.rest >= 1.0 / RATE {
            thread.rest -= 1.0 / RATE;
            thread.advance();
        }
        thread.weave();
        if !muted {
            thread.listen(aspect);
        }
        plucked.map_or(0, |point| point + 1)
    })
}

/// What the hand is doing: holding (0 or 1), place along the thread (0 to 1), pull, pace.
#[unsafe(no_mangle)]
pub extern "C" fn hand() -> *const f32 {
    THREAD.with_borrow(|thread| thread.hand.as_ptr())
}

/// What is heard of the thread: see `Thread::voice`.
#[unsafe(no_mangle)]
pub extern "C" fn voice() -> *const f32 {
    THREAD.with_borrow(|thread| thread.voice.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn waves() -> usize {
    WAVES
}

/// The note of the thread at a place, by Mersenne's law: f = sqrt(tension / mass) / (2 * length). The place stops the string,
/// as a finger does, at a length that is a whole-number part of it. What the pull adds is measured on the thread: `voice`.
/// In the first two acts it is still heavy, and sounds an octave lower.
#[unsafe(no_mangle)]
pub extern "C" fn pitch(place: f32) -> f32 {
    let stop = ((place.clamp(0.0, 1.0) * (STEPS.len() * OCTAVES) as f32) as usize).min(STEPS.len() * OCTAVES - 1);
    let length = 1.0 / (STEPS[stop % STEPS.len()] * (1 << (stop / STEPS.len())) as f32);
    let heavy = THREAD.with_borrow(|thread| thread.shape < 2);
    OPEN * if heavy { 0.5 } else { 1.0 } / length
}

/// Plucks the thread without a pointer.
#[unsafe(no_mangle)]
pub extern "C" fn strike(point: usize, speed: f32) {
    THREAD.with_borrow_mut(|thread| thread.strike(point, speed));
}

/// Four seconds at 48 kHz.
const TONE_LENGTH: usize = 192_000;
const TONE_RATE: f32 = 48_000.0;

#[unsafe(no_mangle)]
pub extern "C" fn tone_length() -> usize {
    TONE_LENGTH
}

/// Fills the shared buffer, brings it to a peak of 0.8 and lets it end without a cut.
fn record(play: impl FnOnce(&mut [f32; TONE_LENGTH])) -> *const f32 {
    TONE.with_borrow_mut(|tone| {
        tone.fill(0.0);
        play(tone);
        let peak = tone.iter().fold(1e-6_f32, |peak, sample| peak.max(sample.abs()));
        for (i, sample) in tone.iter_mut().enumerate() {
            let end = ((TONE_LENGTH - 1 - i) as f32 / (TONE_LENGTH / 4) as f32).min(1.0);
            *sample *= 0.8 / peak * end;
        }
        tone.as_ptr()
    })
}

/// White noise that is the same every time.
fn noise(state: &mut u32) -> f32 {
    *state ^= *state << 13;
    *state ^= *state >> 17;
    *state ^= *state << 5;
    *state as f32 / u32::MAX as f32 * 2.0 - 1.0
}

/// A short pluck inspired by the tanpura. The bridge brings out successive
/// partials after the attack. Keep the high ones brief and the fundamental steady.
#[unsafe(no_mangle)]
pub extern "C" fn tanpura(frequency: f32, force: f32) -> *const f32 {
    string_tone(frequency, force, 1.0 / 5.5, 900.0, 0.89, 0.0, 0.012)
}

/// A snapshot of the material at release, including a partially completed morph.
/// Position selects the modes. A quick release excites the upper modes, while a
/// deep pull stores energy even if the player pauses before letting go.
#[unsafe(no_mangle)]
pub extern "C" fn pluck(frequency: f32, place: f32, speed: f32, pull: f32) -> *const f32 {
    let material = THREAD.with_borrow(|thread| thread.matter);
    let place = place.clamp(0.0, 1.0);
    let speed = speed.clamp(0.0, 1.0);
    let strain = (pull / material.slip).clamp(0.0, 1.0);
    let response = material.response((place * SEGMENTS as f32).round() as usize);
    let taut = (material.tension * response / 120_000.0).sqrt();
    let stiff = material.rigidity / 30_000.0;
    // Thin flexible sheets lose their upper modes quickly. Stiff bodies return
    // them at the attack, and the denser side of the glass absorbs more.
    let cutoff = (160.0 + 470.0 * taut + 1050.0 * stiff) * response.sqrt() / material.gauge;
    let decay = 0.46 + material.drag * 0.58 + (1.0 - response) * 0.8;
    let attack = 0.036 - 0.014 * speed - 0.012 * stiff - 0.004 * strain;
    let spread = material.rigidity / material.tension * 0.0008;
    string_tone(frequency, 0.65 * speed + 0.35 * strain, 0.09 + 0.82 * place, cutoff, decay, spread, attack)
}

fn string_tone(frequency: f32, force: f32, place: f32, cutoff: f32, damping: f32, spread: f32, attack: f32) -> *const f32 {
    record(|tone| {
        let force = force.clamp(0.0, 1.0);
        for partial in 1..=8 {
            let n = partial as f32;
            let pitch = n * frequency * (1.0 + spread * (n * n - 1.0)).sqrt();
            let (sin, cos) = (pitch * TAU / TONE_RATE).sin_cos();
            let (mut x, mut y) = (1.0_f32, 0.0_f32);
            // A pluck at the centre cancels the even modes.
            let level = (n * PI * place).sin() / n.powf(1.65) * (-pitch / (cutoff + 800.0 * force)).exp();
            let rate = damping + 0.26 * n * n;
            let decay = (-rate / TONE_RATE).exp();
            let rise = (-1.0 / ((0.016 + 0.14 / n) * TONE_RATE)).exp();
            let (mut amplitude, mut transient) = (level, 1.0_f32);
            let bloom = if partial == 1 { 0.0 } else { (0.82 - 0.36 * force - 750.0 * spread).clamp(0.18, 0.9) };
            // Stop evaluating partials once their envelope is below -86 dB.
            for sample in tone.iter_mut().take((10.0 * TONE_RATE / rate) as usize) {
                *sample += y * amplitude * (1.0 - bloom * transient);
                (x, y) = (x * cos - y * sin, x * sin + y * cos);
                amplitude *= decay;
                transient *= rise;
            }
        }
        let ramp = (attack * TONE_RATE) as usize;
        for (i, sample) in tone.iter_mut().take(ramp).enumerate() {
            let t = i as f32 / ramp as f32;
            *sample *= t * t * (3.0 - 2.0 * t);
        }
    })
}

/// Low bamboo flute. A soft onset, one small slide, then a thinning tone.
/// Filtered air follows the same envelope as the bore so it never hisses alone.
#[unsafe(no_mangle)]
pub extern "C" fn bansuri(from: f32, to: f32) -> *const f32 {
    record(|tone| {
        let (mut phase, mut state, mut air) = (0.0_f64, 88_172_645, 0.0);
        for (i, sample) in tone.iter_mut().enumerate().take(120_000) {
            let time = i as f32 / TONE_RATE;
            let smooth = |t: f32| {
                let t = t.clamp(0.0, 1.0);
                t * t * (3.0 - 2.0 * t)
            };
            let pressure = smooth(time / 0.31) * (1.0 - smooth((time - 0.96) / 1.54));
            let slide = smooth((time - 0.28) / 0.63);
            let pitch = (from + (to - from) * slide) * (0.997 + 0.003 * pressure);
            phase = (phase + f64::from(pitch / TONE_RATE)).fract();
            let (sin, cos) = (phase as f32 * TAU).sin_cos();
            let second = 2.0 * sin * cos;
            let third = 2.0 * second * cos - sin;
            air += (noise(&mut state) - air) * 0.085;
            let bore = sin + pressure * (0.16 * second + 0.065 * third);
            *sample = pressure * (bore + air * 0.012);
        }
    })
}

/// How loud a sound at this place is in each of the four corners of a 5.1 system: front left, front right, back left, back
/// right. The listener is at the origin and looks towards negative z; x is to the right, y up. The two speakers on either
/// side of the sound share its power, and it fades with distance as in open air.
/// The centre is left out: a sound between the front pair is already there, and stays whole where only two speakers exist.
#[unsafe(no_mangle)]
pub extern "C" fn surround(x: f32, y: f32, z: f32) -> *const f32 {
    // Clockwise from the front left, in degrees, with the channel of each.
    const CORNERS: [(f32, usize); 5] = [(-30.0, 0), (30.0, 1), (110.0, 3), (250.0, 2), (330.0, 0)];
    // The remainder can round up to a whole turn, which is the front left again.
    let angle = (x.atan2(-z).to_degrees() + 30.0).rem_euclid(360.0) % 360.0 - 30.0;
    let fade = 1.0 / (x * x + y * y + z * z).sqrt().max(1.0);
    SPEAKERS.with_borrow_mut(|gains| {
        *gains = [0.0; 4];
        for pair in CORNERS.windows(2) {
            let ((from, left), (to, right)) = (pair[0], pair[1]);
            if (from..to).contains(&angle) {
                let turn = (angle - from) / (to - from) * PI / 2.0;
                gains[left] = turn.cos() * fade;
                gains[right] = turn.sin() * fade;
            }
        }
        gains.as_ptr()
    })
}

/// The room around the instruments, a small studio where a sound is gone within a second: how one wall of it (0 and 1 in front, 2 and 3 behind) gives back a clap.
#[unsafe(no_mangle)]
pub extern "C" fn room(side: u32) -> *const f32 {
    record(|tone| {
        let (mut state, mut soft) = (362_436_069 + side * 77_777, 0.0);
        let (response, tail) = tone.split_at_mut(TONE_RATE as usize);
        tail.fill(0.0);
        for (i, sample) in response.iter_mut().enumerate() {
            let time = i as f32 / TONE_RATE;
            // Walls give back less and less of what is high.
            soft += (noise(&mut state) - soft) * (0.35 * (-time * 1.6).exp() + 0.04);
            *sample = soft * (-time * 7.5).exp() * (time / 0.02).min(1.0);
        }
    })
}
