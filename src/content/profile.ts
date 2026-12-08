import { z } from "astro/zod";

const plain = z.string().trim().min(1).max(500).regex(/^[^<>]*$/, "Copy must be plain text.");
const slug = z.string().regex(/^[a-z][a-z-]{1,23}$/);
const hosts = new Set(["github.com", "www.linkedin.com", "www.instagram.com", "krishnapilato.github.io"]);
const safeUrl = z.url().refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && hosts.has(url.hostname) && !url.username && !url.password;
}, "Links must use HTTPS and an allowed host.");
const link = z.object({ label: plain.max(40), href: safeUrl }).strict();
// Each act opens with a question and is lit by a time of day; the light carries the story from day into night and back.
const tone = z.enum(["day", "dusk", "night", "deep", "dawn"]);
const chapter = z.object({
  id: slug, label: plain.max(40), title: plain.max(80), question: plain.max(120), tone,
  text: z.array(plain).min(1).max(3), note: plain.max(120),
}).strict();
const project = z.object({
  id: slug, label: plain.max(40), title: plain.max(80), context: plain.max(100),
  text: plain, outcome: plain.max(160), stack: plain.max(100), links: z.array(link).max(2).optional(),
}).strict();
const content = z.object({
  person: z.object({ name: plain.max(60), role: plain.max(80), email: z.email(), linkedin: safeUrl, github: safeUrl, instagram: safeUrl }).strict(),
  scenes: z.array(chapter).length(6), projects: z.array(project).min(1).max(10),
}).strict().refine(({ scenes, projects }) => new Set([...scenes, ...projects].map(item => item.id)).size === scenes.length + projects.length, "Ids must be unique.");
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
      id: "start", label: "Threshold", tone: "day", title: "Khova Krishna Pilato",
      question: "What does a piece of software owe the person who uses it?",
      text: ["I build software that becomes part of someone’s working day.", "Most of it will never be noticed. That is the hope: that it disappears into the work it makes possible, and asks for nothing in return."],
      note: "Full stack software engineer in Pavia, Italy.",
    },
    {
      id: "latitudes", label: "Two latitudes", tone: "dusk", title: "More than one way to see.",
      question: "Can you belong to two places and be explained by neither?",
      text: ["I was born in Bengaluru and raised in Italy. Two places, neither a complete explanation of who I am.", "Living between them taught me that every certainty has an address. What is obvious in one place is a question in another, and software is always used somewhere its author has never stood."],
      note: "Born in Bengaluru. Raised in Italy.",
    },
    {
      id: "restraint", label: "The architecture of restraint", tone: "night", title: "Leave less to work around.",
      question: "What would remain if everything unnecessary were taken away?",
      text: ["Complexity rarely arrives as a decision. It arrives as an extra step, a duplicated field, a workaround nobody questions anymore, until it becomes somebody’s daily work.", "I start there. Understand the constraint, keep what earns its place, remove what makes a simple task heavy. Taking away is harder than adding: it asks you to know what everything is for."],
      note: "Read the existing system before proposing the next one.",
    },
    {
      id: "judgment", label: "Human in the loop", tone: "deep", title: "The judgment is still yours.",
      question: "When a machine can write the code, what is left that is ours?",
      text: ["Flight simulation taught me to respect the work that happens before anything moves: preparation, checks, and knowing what to do when the expected sequence breaks.", "AI changes how quickly code appears. It does not change who decides what should exist, tests it against reality, and answers for it when it fails. That part cannot be generated."],
      note: "Automation can help with the task. It cannot own the decision.",
    },
    {
      id: "work", label: "Systems in service", tone: "dawn", title: "What that looks like in practice.",
      question: "What does a person need, beneath what they ask for?",
      text: ["Different industries, the same question at the centre: who uses this, and what does it cost them when it is wrong?"], note: "Selected work, 2022 to 2026.",
    },
    {
      id: "contact", label: "Final approach", tone: "day", title: "Something worth working on?",
      question: "What will the next person find when they open what you built?",
      text: ["I care about the details that remain after delivery: a clear name, a useful test, a decision the next developer can understand.", "I’m open to full stack and Java backend opportunities in Italy and internationally. If that sounds like your kind of work, let’s talk."],
      note: "A conversation is a good place to start.",
    },
  ],
  projects: [
    {
      id: "plico", label: "Plico", title: "Every page, on one table.", context: "Android app, personal project, 2026",
      text: "An Android app for people who photograph pages. Photographs and documents lie together on one table; a document is a list of photographs, and every crop, light change or mark is a recipe drawn by one GPU program, never written over the original.",
      outcome: "No account, no cloud, no internet permission. What you redact never leaves the device.", stack: "Kotlin, Jetpack Compose, Android 16+",
      links: [{ label: "Plico on GitHub", href: "https://github.com/krishnapilato/plico" }, { label: "Try the interactive guide on the web", href: "https://krishnapilato.github.io/plico/" }],
    },
    {
      id: "cherubini", label: "Cherubini edition", title: "A dictionary, carried forward.", context: "Digital humanities, personal project, 2026",
      text: "The technical entries of Francesco Cherubini’s Milanese–Italian dictionary (1839–1856): 2,307 headwords about trades, tools and materials, searchable inside their definitions. It carries Voci tecniche, a Microsoft Access 2000 program, into two modern editions that share one source of data.",
      outcome: "A web edition with nothing to install, and an offline desktop app for Windows.", stack: "React, TypeScript, Vite, Java, JavaFX",
      links: [{ label: "Source on GitHub", href: "https://github.com/krishnapilato/cherubini-digital-edition" }, { label: "Open the edition", href: "https://krishnapilato.github.io/cherubini-digital-edition/" }],
    },
    {
      id: "atm", label: "ATM Milano", title: "Twenty minutes became two.", context: "Public transport, ComunicatiNET, 2026",
      text: "One application for drafting, reviewing and publishing service notices, including weekly bulletins and their PDF and TXT files. Alongside it, SQL analysis of punctuality and operational performance.",
      outcome: "Notice processing time reduced from 20 minutes to 2.", stack: "C#, .NET 10, Blazor Server, SQL Server",
    },
    {
      id: "sea", label: "SEA Vision", title: "Make the machine legible.", context: "Pharmaceutical packaging, 2025 to 2026",
      text: "Machine configuration screens and real-time sensor views for pharmaceutical packaging equipment. Reusable components kept the interface consistent across a compliance-driven product.",
      outcome: "Configuration and monitoring brought into a consistent interface.", stack: "Angular 18, Angular Material, Angular CDK",
    },
    {
      id: "intesa", label: "Intesa Sanpaolo", title: "Change a system people rely on.", context: "Banking, 2024 to 2025",
      text: "CRM features for operator tickets and backend logic for a B2B application. I contributed to the move from a monolith to microservices, integrating APIs as the application evolved.",
      outcome: "New services connected to existing banking workflows.", stack: "Java, Spring Boot, MongoDB, Angular",
    },
    {
      id: "capgemini", label: "Capgemini", title: "Start with what is happening.", context: "Energy and Bosch R&D, 2022 to 2024",
      text: "A read-only dashboard for a Bosch R&D project made machine sensor data, operating statistics and locations visible. In energy, I maintained billing functionality and investigated defects.",
      outcome: "Industrial telemetry made readable; billing behaviour maintained.", stack: "Java, Spring Boot, Angular, Oracle, GWT",
    },
    {
      id: "independent", label: "Independent", title: "An idea, all the way through.", context: "BiMap and PixelPaper, personal projects",
      text: "BiMap gives Italian cadastral and heritage assets a place on a map. PixelPaper is an offline-first Android scanner with edge detection and OCR. Both let me follow a problem from architecture to delivery.",
      outcome: "Location gives records context. Local processing keeps documents on the device.", stack: "Angular, Spring Boot, Flutter, Google ML Kit",
      links: [{ label: "BiMap", href: "https://github.com/krishnapilato/bimap" }, { label: "PixelPaper", href: "https://github.com/krishnapilato/pixelpaper" }],
    },
    {
      id: "portfolio", label: "This portfolio", title: "The page you are reading.", context: "Personal project, 2024 to 2026",
      text: "Static HTML, one local font, no remote scripts and nothing measured. A strict Content Security Policy, content validated at build time, and every release held to size, accessibility and performance checks before it is published.",
      outcome: "Each release passes Playwright, Axe and Lighthouse first.", stack: "Astro, TypeScript, GSAP",
      links: [{ label: "Source on GitHub", href: "https://github.com/krishnapilato/portfolio" }],
    },
  ],
});
