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
const SNAP: f32 = 0.16;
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
    target: [Point; POINTS],
    position: [Point; POINTS],
    velocity: [Point; POINTS],
    depth: [f32; POINTS],
    sinking: [f32; POINTS],
    /// For the painters: both ends of every segment; how thick it looks, and how far it stands out from the page.
    segments: [[f32; 4]; SEGMENTS],
    swell: [[f32; 2]; SEGMENTS],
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
            target: [[0.0; 2]; POINTS], position: [[0.0; 2]; POINTS], velocity: [[0.0; 2]; POINTS], depth: [0.0; POINTS], sinking: [0.0; POINTS], segments: [[0.0; 4]; SEGMENTS], swell: [[1.0, 0.0]; SEGMENTS],
            shape: 0, time: 0.0, age: 0.0, shift: 0.0, rest: 0.0, matter: matter(0), drift: [[0.0; 2]; POINTS], held: None, pause: 0.0, pointer: [99.0; 2], pace: 0.0, pinch: 0.0, pinched: [99.0; 2], hand: [0.0; 4], voice: [0.0; 5 + WAVES],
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
            let radius = 0.66_f32.min(aspect * 0.8);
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

/// What the thread is made of. Everything is divided by its mass, so a heavy thread has small numbers and answers slowly.
#[derive(Clone, Copy)]
struct Matter {
    /// How strongly it is drawn to the shape of the act.
    pull: f32,
    /// How fast the air takes its movement away.
    drag: f32,
    /// Tension: how fast a wave runs along it.
    tension: f32,
    /// Resistance to bending: a cord has none, a wire keeps a wide curve and sends its short waves ahead of the long ones.
    rigidity: f32,
}

/// The thread is tuned by the story: slack and heavy at zero, taut and clear at the end.
const fn matter(shape: u32) -> Matter {
    let (pull, drag, tension, rigidity) = match shape {
        // Zero: a heavy cord that nobody has tightened yet.
        0 => (9.0, 1.7, 26_000.0, 0.0),
        // Inertia: the same weight, and almost nothing that stops it.
        1 => (7.0, 0.55, 36_000.0, 0.0),
        // Refraction: a rod of glass. It hardly bends, and it is still at once.
        2 => (34.0, 3.6, 52_000.0, 30_000.0),
        // Equilibrium: a spring, that goes past its place before it finds it.
        3 => (17.0, 1.1, 66_000.0, 3_000.0),
        // Resonance: a string in tune, that rings for a long time.
        RESONANCE => (60.0, 0.6, 120_000.0, 1_000.0),
        // Work: a rope under load, firm and short.
        _ => (30.0, 3.0, 90_000.0, 6_000.0),
    };
    Matter { pull, drag, tension, rigidity }
}

impl Thread {
    fn aim(&mut self, aspect: f32, horizon: f32) {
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
        // One matter turns into the next while the thread travels.
        let goal = matter(self.shape);
        let turn = 1.0 - (-dt * 3.0_f32).exp();
        for (now, goal) in
            [(&mut self.matter.pull, goal.pull), (&mut self.matter.drag, goal.drag), (&mut self.matter.tension, goal.tension), (&mut self.matter.rigidity, goal.rigidity)]
        {
            *now += (goal - *now) * turn;
        }
        let Matter { pull, drag, tension, rigidity } = self.matter;
        // On the way the thread is calmer and more willing, so it arrives before it starts to play.
        let travel = (1.0 - self.age / 1.5).max(0.0);
        let (pull, drag) = (pull + 22.0 * travel, drag + 9.0 * travel);
        let mut offset = [[0.0; 2]; POINTS];
        for i in 0..POINTS {
            offset[i] = [self.position[i][0] - self.target[i][0], self.position[i][1] - self.target[i][1]];
        }
        let (before, sinking, deep) = (self.velocity, self.sinking, self.depth);
        let press = (self.pace * 0.06).min(0.22);
        // Zero is tied: once the ring has closed, each end pulls on what follows the other, and the two move as one.
        let knot = if self.shape == 0 { tension * ((self.age - 1.0) / 2.0).clamp(0.0, 1.0) } else { 0.0 };
        let shiver = 220.0 * (self.pace / 4.0).min(1.0) * ((self.time + self.rest) * SHIVER * TAU).sin();
        for i in 0..POINTS {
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
            let force = 1.01 * tension * bend + FRICTION * shear - pull * self.depth[i] - drag * sinking[i] + WHIRL * offset[i][1] + GRIP * grip * grip * (press - self.depth[i])
                - 70.0 * grip * sinking[i];
            self.sinking[i] += (force + beyond.map_or(0.0, |beyond| knot * (deep[beyond] - deep[i]))) * dt;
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
                if self.shape == RESONANCE {
                    // What moves one string moves the other, a little.
                    force += 15.0 * offset[POINTS - 1 - i][axis];
                }
                force += GRIP * grip * grip * (self.pointer[axis] - self.position[i][axis]) - 70.0 * grip * before[i][axis];
                if axis == 1 {
                    force += WHIRL * self.depth[i] + shiver * grip * grip;
                }
                self.velocity[i][axis] += force * dt;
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
            self.hand = [1.0, near as f32 / (POINTS - 1) as f32, pull(near).min(SNAP), self.pace];
            if down && pull(near) < SNAP {
                self.held = Some(near);
                return None;
            }
            self.hand[0] = 0.0;
            self.held = None;
            self.pause = 0.35;
            if !down {
                self.strike(held, 1.2);
            }
            return Some(held);
        }
        if !down {
            self.pointer = [99.0; 2];
        } else if self.pause <= 0.0 {
            let (dx, dy) = (pointer[0] - from[0], pointer[1] - from[1]);
            let length = (dx * dx + dy * dy).max(1e-9);
            let mut nearest = REACH;
            for (i, [x, y]) in self.position.iter().enumerate() {
                let along = (((x - from[0]) * dx + (y - from[1]) * dy) / length).clamp(0.0, 1.0);
                let distance = (from[0] + dx * along - x).hypot(from[1] + dy * along - y);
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
        for (i, velocity) in self.velocity.iter_mut().enumerate() {
            let near = (1.0 - at.abs_diff(i) as f32 / (FINGER * 2) as f32).max(0.0);
            velocity[1] += speed * near * near;
            self.sinking[i] += speed * 0.7 * near * near;
        }
    }

    fn weave(&mut self) {
        for i in 0..SEGMENTS {
            // Seen in perspective: what comes closer grows, and moves away from the centre.
            let closer = |i: usize| EYE / (EYE - self.depth[i].clamp(-0.6, 0.6));
            let ([x0, y0], [x1, y1], near, next) = (self.position[i], self.position[i + 1], closer(i), closer(i + 1));
            self.segments[i] = [x0 * near, y0 * near, x1 * next, y1 * next];
            let [vx, vy] = self.velocity[i];
            // Under the finger it gives way, and the thickness it loses there gathers on both sides.
            let far = (x0.midpoint(x1) - self.pinched[0]).hypot(y0.midpoint(y1) - self.pinched[1]) / 0.022;
            let dent = self.pinch * (0.14 * (-(far - 2.0).powi(2)).exp() - 0.26 * (-far * far).exp());
            self.swell[i] = [((1.0 + vx.hypot(vy) * 0.25) * near.powi(4)).clamp(0.6, 2.4) * (1.0 + dent), self.depth[i]];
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
pub extern "C" fn swell() -> *const f32 {
    THREAD.with_borrow(|thread| thread.swell.as_ptr().cast())
}

/// Asks for a new shape. The thread travels to it by itself, unless `still` puts it there at once.
#[unsafe(no_mangle)]
pub extern "C" fn shape(shape: u32, aspect: f32, horizon: f32, shift: f32, still: bool) {
    THREAD.with_borrow_mut(|thread| {
        thread.shape = shape;
        thread.shift = shift;
        thread.age = if still { 99.0 } else { 0.0 };
        thread.held = None;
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
pub extern "C" fn step(dt: f32, aspect: f32, horizon: f32, x: f32, y: f32, down: bool) -> usize {
    THREAD.with_borrow_mut(|thread| {
        thread.time += dt;
        thread.age += dt;
        thread.pause -= dt;
        thread.rest += dt;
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
        thread.listen(aspect);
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

/// A piano with felt between hammer and strings. Every key has two strings a hair apart, partials slightly sharper than
/// whole multiples because real wire is stiff, and a sound that falls quickly at first and then lingers. `force`, from 0 to 1,
/// packs the felt: a harder blow is also a brighter one.
#[unsafe(no_mangle)]
pub extern "C" fn piano(frequency: f32, force: f32) -> *const f32 {
    record(|tone| {
        for partial in 1..=10 {
            let n = partial as f32;
            // The hammer strikes an eighth of the way along; felt takes away what is high.
            let level = (n * PI / 8.0).sin().abs() / n * (-n * frequency / (1100.0 + 1500.0 * force)).exp();
            for detune in [0.9998, 1.0002] {
                let pitch = n * frequency * detune * (1.0 + 0.0003 * (n * n - 1.0)).sqrt();
                let (sin, cos) = (pitch * TAU / TONE_RATE).sin_cos();
                let (mut x, mut y) = (1.0_f32, 0.0_f32);
                let fall = (-(0.7 + 0.45 * n + frequency / 700.0) / TONE_RATE).exp();
                let (mut quick, quicker) = (1.0_f32, (-6.0 / TONE_RATE).exp());
                let mut loud = level;
                for sample in tone.iter_mut() {
                    *sample += y * loud * (0.55 + 0.45 * quick);
                    (x, y) = (x * cos - y * sin, x * sin + y * cos);
                    loud *= fall;
                    quick *= quicker;
                }
            }
        }
        // The soft knock of the key, and an attack without a click.
        let (mut state, mut soft) = (2_463_534_242, 0.0);
        for (i, sample) in tone.iter_mut().enumerate().take(4800) {
            let time = i as f32 / TONE_RATE;
            soft += (noise(&mut state) - soft) * 0.03;
            *sample = (*sample + soft * 0.35 * (-time * 60.0).exp()) * (time / 0.006).min(1.0);
        }
    })
}

/// A muted violin that slides from one note to another, as a voice does. The bow arrives slowly, the vibrato later still.
#[unsafe(no_mangle)]
pub extern "C" fn violin(from: f32, to: f32) -> *const f32 {
    record(|tone| {
        // The wooden body answers more to some heights than to others; the mute takes the edge off the top.
        let body = |hz: f32| {
            let peak = |centre: f32, width: f32| (-((hz - centre) / width).powi(2)).exp();
            (0.35 + peak(290.0, 90.0) + 0.9 * peak(480.0, 130.0) + 0.6 * peak(1050.0, 350.0)) * (-hz / 1700.0).exp()
        };
        let mut levels = [0.0; 14];
        for (i, level) in levels.iter_mut().enumerate() {
            let n = (i + 1) as f32;
            *level = body(n * to) / n;
        }
        let (mut phase, mut state, mut breath) = (0.0_f64, 88_172_645, 0.0);
        for (i, sample) in tone.iter_mut().enumerate() {
            let time = i as f32 / TONE_RATE;
            let slide = ((time - 0.35) / 0.9).clamp(0.0, 1.0);
            let slide = slide * slide * (3.0 - 2.0 * slide);
            let vibrato = 0.004 * ((time - 1.1) / 0.8).clamp(0.0, 1.0) * (5.3 * time * TAU).sin();
            phase = (phase + f64::from(from * (to / from).powf(slide) * (1.0 + vibrato) / TONE_RATE)).fract();
            // Each harmonic from the two before it, so only one sine is computed for all of them.
            let (sin, cos) = (phase as f32 * TAU).sin_cos();
            let (mut before, mut now, mut sum) = (0.0, sin, 0.0);
            for level in levels {
                sum += level * now;
                (before, now) = (now, 2.0 * cos * now - before);
            }
            breath += (noise(&mut state) - breath) * 0.12;
            let bow = (time / 0.55).min(1.0);
            // One stroke of the bow, not a held note.
            let lift = (-(time - 1.7).max(0.0) * 2.6).exp();
            *sample = (sum + breath * 0.02) * bow * bow * (3.0 - 2.0 * bow) * lift;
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
        for (i, sample) in tone.iter_mut().enumerate() {
            let time = i as f32 / TONE_RATE;
            // Walls give back less and less of what is high.
            soft += (noise(&mut state) - soft) * (0.35 * (-time * 1.6).exp() + 0.04);
            *sample = soft * (-time * 7.5).exp() * (time / 0.02).min(1.0);
        }
    })
}
