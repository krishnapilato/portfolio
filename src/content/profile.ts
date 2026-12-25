import { z } from "astro/zod";

const plain = z.string().trim().min(1).max(500).regex(/^[^<>]*$/, "Copy must be plain text.");
const slug = z.string().regex(/^[a-z][a-z-]{1,23}$/);
const hosts = new Set(["github.com", "www.linkedin.com", "www.instagram.com", "krishnapilato.github.io"]);
const safeUrl = z.url().refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && hosts.has(url.hostname) && !url.username && !url.password;
}, "Links must use HTTPS and an allowed host.");
const link = z.strictObject({ label: plain.max(40), href: safeUrl });
// Each act is a law of motion. The light rises once, from the deep night of zero to full day.
const tone = z.enum(["deep", "night", "glass", "dawn", "morning", "day"]);
const entry = { id: slug, label: plain.max(40), title: plain.max(80) };
const chapter = z.strictObject({
  ...entry, question: plain.max(120), tone,
  text: z.array(plain).min(1).max(3), note: plain.max(120),
});
const stack = z.array(plain.max(40)).nonempty()
  .refine(items => new Set(items).size === items.length, "Technologies must be unique.")
  .refine(items => items.join(", ").length <= 100, "The stack must fit on the project page.");
const project = z.strictObject({
  ...entry, context: plain.max(100),
  text: plain, outcome: plain.max(160), stack, links: z.array(link).max(2).optional(),
});
const content = z.strictObject({
  person: z.strictObject({ name: plain.max(60), role: plain.max(80), email: z.email(), linkedin: safeUrl, github: safeUrl, instagram: safeUrl }),
  scenes: z.array(chapter).length(6), projects: z.array(project).min(1).max(10),
}).refine(({ scenes, projects }) => new Set([...scenes, ...projects].map(item => item.id)).size === scenes.length + projects.length, "Ids must be unique.");
export type Scene = z.infer<typeof chapter>;
export type Project = z.infer<typeof project>;

// Professional claims come from the supplied profile; reflections are personal copy, not credentials.
export const { person: profile, scenes, projects } = content.parse({
  person: {
    name: "Khova Krishna Pilato", role: "Full Stack Software Engineer", email: "krishnak.pilato@gmail.com",
    linkedin: "https://www.linkedin.com/in/khovakrishnapilato", github: "https://github.com/krishnapilato",
    instagram: "https://www.instagram.com/khovakrishnapilato/",
  },
  scenes: [
    {
      id: "start", label: "Zero", tone: "deep", title: "Khova Krishna Pilato",
      question: "What is there before a name?",
      text: ["Zero looks like nothing. It is also where every measure starts.", "I build tools for Milan’s transit teams and apps for readers and researchers."],
      note: "Full stack software engineer in Pavia, Italy",
    },
    {
      id: "inertia", label: "Inertia", tone: "night", title: "Keep moving.",
      question: "Why does a thing go on when nothing is pushing it?",
      text: ["A body in motion stays in motion. Physics calls it inertia and asks for no other reason.", "I learned the habit early, long before I learned the word. It was never speed, and it was not courage. Only the next step, and then the one after it."],
      note: "The first law",
    },
    {
      id: "refraction", label: "Refraction", tone: "glass", title: "Bent, not broken.",
      question: "Is it broken, or are you looking at it through something new?",
      text: ["Light changes direction when it enters another substance. A straw in a glass of water looks snapped, and it is whole.", "I was born in Bengaluru and grew up in Italy. Another language, another light, other rules for the same things. What is obvious on one side of the glass is a question on the other, and I learned to ask it."],
      note: "Born in Bengaluru. Raised in Italy.",
    },
    {
      id: "equilibrium", label: "Equilibrium", tone: "dawn", title: "Balance is never still.",
      question: "What does calm look like from the inside?",
      text: ["From a distance, balance looks like rest. Up close it is a thousand small corrections, most of them made before anyone notices.", "I talk to strangers, laugh loudly and feel most things at full volume. Precision is the counterweight: a line that aligns, a rule that holds, a test that passes."],
      note: "Disturb the line. It finds its way back.",
    },
    {
      id: "work", label: "Work", tone: "morning", title: "Force, until something moves.",
      question: "When does effort become work?",
      text: ["In physics, effort that moves nothing is not work, however tired it leaves you. I find that definition severe, and useful.", "So I start from the person: what they are trying to move, and what stands in the way. Often the answer is to take something away."],
      note: "Selected work, 2022 to 2026",
    },
    {
      id: "contact", label: "Resonance", tone: "day", title: "Something may answer.",
      question: "Why does one string move when another is played?",
      text: ["Play one string, and across the room another begins to sound. Nobody touched it. It was only tuned to the same note.", "I’m happily working at ATM, Azienda Trasporti Milanesi, and not looking for a new job. Collaborations and side projects are welcome: if you have one, get in touch."],
      note: "Khova Krishna Pilato, full stack software engineer in Pavia, Italy",
    },
  ],
  projects: [
    {
      id: "atm", label: "ATM Milano", title: "Twenty minutes became two.", context: "Public transport, ComunicatiNET, 2026",
      text: "Processing a service notice used to take transit staff twenty minutes. Now they draft, review and publish it in one place, along with the weekly bulletins and their PDF and TXT files.",
      outcome: "One rule behind every decision: nothing that already works may break.", stack: ["C#", ".NET 10", "Blazor Server", "SQL Server"],
    },
    {
      id: "plico", label: "Plico", title: "Every page, on one table.", context: "Android app, personal project, 2026",
      text: "Photograph a book or a stack of archive papers, then arrange the pages into documents alongside the loose photos. Plico keeps the originals intact.",
      outcome: "No account, no cloud, no internet permission. What you redact never leaves the device.", stack: ["Kotlin", "Jetpack Compose", "Android 16+"],
      links: [{ label: "Plico on GitHub", href: "https://github.com/krishnapilato/plico" }, { label: "Try the interactive guide on the web", href: "https://krishnapilato.github.io/plico/" }],
    },
    {
      id: "bookshelf", label: "Bookshelf", title: "A library you can browse by its spines.", context: "Town library, 2026, in trial",
      text: "Scan a book with a phone to add it to the catalogue. Readers browse a 3D shelf, staff manage loans, and anyone can share a personal collection.",
      outcome: "Readers are never tracked. Data that is not collected cannot leak.", stack: ["SvelteKit", "Three.js", "Rust", "Kotlin", "Go", "Postgres"],
      links: [{ label: "Bookshelf on GitHub", href: "https://github.com/krishnapilato/bookshelf" }, { label: "See the presentation", href: "https://krishnapilato.github.io/bookshelf/" }],
    },
    {
      id: "bimap", label: "BiMap", title: "A map that says what it does not know.", context: "Open data, personal project",
      text: "Explore 124,000 records from Italy’s Ministry of Culture. Each location is labelled exact or approximate, with uncertainties explained beside the record.",
      outcome: "Search in seconds without downloading a 320 MB catalogue.", stack: ["Java", "Spring Boot", "Angular", "SQLite"],
      links: [{ label: "BiMap on GitHub", href: "https://github.com/krishnapilato/bimap" }, { label: "Open the map", href: "https://krishnapilato.github.io/bimap/" }],
    },
    {
      id: "cherubini", label: "Cherubini edition", title: "Find the word you do not know.", context: "Digital humanities, personal project, 2026",
      text: "The technical entries of Francesco Cherubini’s Milanese–Italian dictionary (1839–1856): 2,307 headwords about trades, tools and materials. On paper you must already know the word. Here you describe the thing, and the word comes to you.",
      outcome: "A web edition with nothing to install, and an offline desktop app for Windows.", stack: ["React", "TypeScript", "Vite", "Java", "JavaFX"],
      links: [{ label: "Source on GitHub", href: "https://github.com/krishnapilato/cherubini-digital-edition" }, { label: "Open the edition", href: "https://krishnapilato.github.io/cherubini-digital-edition/" }],
    },
    {
      id: "earlier", label: "Earlier systems", title: "Change what people rely on.", context: "SEA Vision, Intesa Sanpaolo, Capgemini, 2022 to 2026",
      text: "Real-time sensor views for pharmaceutical packaging at SEA Vision. CRM features and the move from a monolith to microservices at Intesa Sanpaolo. Energy billing, and a machine dashboard for Bosch R&D, at Capgemini.",
      outcome: "New parts, connected without stopping the work around them.", stack: ["Java", "Spring Boot", "Angular", "MongoDB", "Oracle"],
    },
    {
      id: "portfolio", label: "This portfolio", title: "The page you are reading.", context: "Personal project, 2024 to 2026",
      text: "Pluck the thread. The same Rust simulation shapes the curve and the note you hear. The quiet moments in The Disciple (2020) inspired the pauses in this page’s original music.",
      outcome: "No recordings, no remote scripts, and nothing about you is measured.", stack: ["Astro", "TypeScript", "GSAP", "Lenis", "Three.js", "Rust"],
      links: [{ label: "How it was decided", href: "https://github.com/krishnapilato/portfolio/blob/main/DECISIONS.md" }, { label: "Source on GitHub", href: "https://github.com/krishnapilato/portfolio" }],
    },
  ],
});
