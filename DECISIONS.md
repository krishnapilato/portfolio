# Decisions

Why the site is the way it is. Each entry says what was chosen, why, and what it costs. There is always a cost.

One rule settled most of them: **if a detail cannot say what it is doing in the story, it goes.**

## The story

### One thread, instead of many effects

The first idea was dust floating in light. It would have been pretty, and it said nothing. A single thread can be a zero, a wave, a horizon, a book or a string, and people recognise it every time it returns. It gives the eye one thing to follow and the story one thing to say.

*Cost:* everything depends on that one object, so it had to be good enough to look at for five minutes.

### A gesture for each project

Touch a project title and the drawing responds. A pulse runs through the twenty arches of ATM and lands on the final two. The corner of Plico folds back. The books on the shelf move one after another. Each gesture applies a short sequence of forces to the same thread the reader can pull. The words of every project arrive the same way, from the side, so the thread is the only thing that sets one project apart from the next.

The drawings come to rest after seven seconds of simulation without input. The weight gets twelve seconds to travel. The opening ring keeps breathing at a lower frame rate, and the wave of Inertia travels at the full rate of the screen. A hidden tab suspends the simulation.

*Cost:* the points where the forces land depend on the length of each drawing. A new drawing needs a new gesture.

### Laws of motion, instead of a biography

A timeline of jobs says where someone has been. A law of motion says how they move. It also keeps a line: the page tells how a person thinks, and leaves private life private.

*Cost:* the facts arrive later. The first and the last act say plainly who this is, for anyone in a hurry.

### A question before every answer

Each act opens with a question, set small, above a large title that answers it. The question is what makes people read the second line.

### Night becomes day

There is one light. It starts below the horizon and climbs a little in every act. No second gradient, no glow for decoration: two lights would mean two stories. The colours are quiet, as if seen through some air, and text keeps a contrast of at least 4.5 to 1 in every one of them.

## The experience

### Straight into the story

An entrance that asked “with sound or in silence?” was built, and then removed. It put a step before the first word, and its answer was already in the corner of the screen: sound is off, and one touch turns it on.

Instead, the page arrives. It fades in out of the colour of its act, whichever act that is, so a reload never flashes. The address remembers the act, so a link or the back button leads to the same place, and nothing is saved on the device.

*Cost:* some people will never hear it. The first act tells them that the thread sings.

### The sound is the thread

The Disciple (2020) inspired the pauses in the original music. Each chapter plays its phrase once and leaves room to read. A short pluck inspired by the tanpura carries the melody between 165 and 330 Hz. The melody is written as places along the thread, not as notes: the thread gives each note and moves as it sounds. A low bansuri joins in Refraction and Resonance. Both timbres are synthesized in Rust.

Sliding chooses a note in silence. On release the simulation uses the current material, tension, position, speed and displacement to shape the attack and decay. Pulling sideways can raise the attack by up to 25 cents. It returns toward the selected note in a fraction of a second. The remaining vibration can bend it by up to seven cents.

*Cost:* it does not sound like a recording. It sounds like something you are touching.

### No sound can stay on

A sound that will not stop is the fastest way to lose someone, above all on a phone in a quiet place. So sound is lent, never given. The page renews it many times a second, and if it stops asking, for whatever reason, the thread stops ringing in about half a second. Plucked notes and the melody end by themselves.

### The pointer belongs to the story

It is an exact point, drawn by the system so that it is never late, with a loop of thread that follows it. An open loop means there is nothing to do here. A closed one means there is.

*Cost:* people who have adapted the pointer of their own system lose it while motion is on. Turning **Motion** off gives it back, and high-contrast modes never lose it.

### Focus without boxes

The frame that browsers draw around the selected link looked foreign here. A short line of thread takes its place, so somebody using only the keyboard still knows where they are, and nobody else sees a box.

### Nothing is needed to read it

Motion, sound, graphics card, JavaScript: each can be missing and the story is still complete. The effects are an addition to a document, never the document.

*Cost:* every idea is built at least twice.

## The making

### Rust for one thing only

The movement and the sound of the thread come from the same small simulation, so they cannot drift apart. Each frame needs thousands of calculations. It is the only part that is not ordinary web code.

*Cost:* a second language in a small project. It is kept in one file, and the site can be built without it.

### 3D without a 3D scene

Three.js draws light and shadow on the thread, so it feels like something that could be picked up. There is no camera to move and no model to admire. It is downloaded after the words, and only where it can run well.

### Closed by default

The page allows only what it uses. The browser refuses scripts, images and connections from anywhere else, text is never read as code, and whatever is typed into the address is compared with a short list and then thrown away. Everything that builds the site is pinned to an exact version, and new releases wait three days before they are accepted.

*Cost:* GitHub Pages does not let a site send its own security headers. One protection is therefore missing: another site could show this one inside a frame. There is nothing to sign in to and no form, so there is nothing to steal that way.

### Strict checks, small numbers

A budget is only useful when it is close to the truth, so the limits sit just above the real sizes. Every warning counts as an error. If a check becomes a nuisance, the code changes, not the check.

## Left out on purpose

| Idea | Why not |
| --- | --- |
| Dolby Atmos | It is made for finished recordings, and this is played live. The sound is still placed around the listener. |
| Python in the browser | Several megabytes before the first note, for something Rust does in a few kilobytes. |
| A sound library | The browser already has everything needed. |
| Recorded samples | They would always sound the same, whatever the thread does. |
| Moving backgrounds, particles, tilting cards | Nothing to say. |
| Words going out of focus between acts | It looked good, and it held the page still for more than half a second at the first passage. Smooth comes first. |
| Glass panels behind the controls | The one around the chapters cut the thread in two, and the thread is never cut. |
| Analytics and cookies | The page does not need to know who is reading. |
