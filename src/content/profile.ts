import { profileSchema } from "./profile.schema";

export const profile = profileSchema.parse({
  name: "Hein Thant",
  title: "Full-Stack & DevOps Engineer",
  tagline: "From the interface to the infrastructure.",
  bio: [
    "Full-stack engineer who likes the hard parts: data models that stay correct, permissions that stay tight, apps that keep working offline, and services that stay fast under load.",
    "Since 2020 I have built products at Digit House, mostly the backend: travel booking, school management, wellbeing and exam practice. I also build web screens, and I run the containers, clusters and pipelines behind them.",
  ],
  pullQuote: "From the interface to the infrastructure: I build and ship every layer.",
  location: "Thailand (UTC+7)",
  availability: {
    label: "Open to full-stack and platform roles.",
    open: true,
  },
  contact: {
    email: "heinthantx@gmail.com",
    github: {
      label: "github.com/heinthantX",
      href: "https://github.com/heinthantX",
    },
    linkedin: {
      label: "linkedin.com/in/hein-thantx",
      href: "https://www.linkedin.com/in/hein-thantx/",
    },
  },
  capabilities: [
    {
      id: "frontend",
      title: "Front end",
      stack: ["React", "Next.js", "TypeScript", "Tailwind"],
      pitch: "Fast, accessible interfaces that feel finished",
    },
    {
      id: "mobile",
      title: "Mobile & offline",
      stack: ["React Native", "offline-first sync"],
      pitch: "Apps that keep working without a network",
    },
    {
      id: "backend",
      title: "Back-end & APIs",
      stack: ["Node.js", "NestJS", "Go", "REST", "GraphQL"],
      pitch: "Typed, well-tested APIs with clear contracts",
    },
    {
      id: "data",
      title: "Data",
      stack: ["Postgres", "MySQL", "MongoDB", "Redis", "Drizzle", "Prisma"],
      pitch: "Relational and NoSQL data models that are safe to evolve",
    },
    {
      id: "security",
      title: "Security & access",
      stack: ["Auth", "RBAC", "scoped queries", "step-up auth", "signed links", "audit trails"],
      pitch: "Permission models that are hard to get wrong",
    },
    {
      id: "devops",
      title: "DevOps & cloud",
      stack: ["Docker", "Kubernetes", "AWS", "Azure", "DigitalOcean", "IaC", "GitHub Actions"],
      pitch: "Shipping and running services reliably",
    },
    {
      id: "observability",
      title: "Observability & performance",
      stack: ["Prometheus", "logging", "k6", "Locust", "caching"],
      pitch: "Finding the real limit, then raising it",
    },
  ],
  experience: [
    {
      role: "Senior Software Engineer",
      company: "Digit House · full-time, remote",
      years: "Sep 2020 – now",
      bullets: [
        "Build and run NestJS backends for travel, education, wellbeing and exam products, from the data model to production.",
        "Build web screens too, in React and Next.js, for the JustYM shop and the CGC Learn admin app.",
        "Look after the platform: Docker, Kubernetes and CI pipelines on AWS, Azure and DigitalOcean.",
      ],
      projects: [
        {
          name: "Class Map",
          slug: "class-map",
          years: "May 2026 – now",
          text: "Backend of a school management system: offline sync for teachers, access rules, messaging, and the platform it runs on.",
          result: "Attendance list: a test query went from 309 ms to 27 ms.",
        },
        {
          name: "MM Fonts Hub",
          slug: "mm-fonts-hub",
          years: "Jul – Oct 2025",
          text: "Backend of a font marketplace: card and bank payments, designer payouts and guest accounts.",
        },
        {
          name: "CGC Learn",
          slug: "cgc-learn",
          years: "Aug 2024 – now",
          text: "Backend of a wellbeing and career app with CV tools, job search and offline data. Also worked on the admin app and the learning site.",
          result:
            "Course pages: from 22 database queries to 5, and about 4 times faster in a local test.",
        },
        {
          name: "JustYM",
          slug: "justym",
          years: "Apr 2024 – now",
          text: "Booking backend for tickets and hotels, the payment service, and much of the web shop and the admin app. Personalization, search and layered security, all built in-house.",
          result: "Hotel search: the stored answer for a big city went from 60 MB to 15 MB.",
        },
        {
          name: "Epic Uni",
          slug: "epic-uni",
          years: "Dec 2023 – now",
          text: "Backend of an English exam practice platform: AI scoring, mock tests and paid plans.",
          result: "Learners go on to the next task while the last one is being scored.",
        },
        {
          name: "Earlier backends",
          years: "Mar – Oct 2023",
          text: "A booking prototype with real-time chat, and a service that turns comments on Facebook Live sales into orders.",
        },
      ],
    },
  ],
  stackLayers: [
    {
      id: "interface",
      label: "INTERFACE",
      tech: ["React", "Next.js", "React Native", "TypeScript", "Tailwind"],
    },
    {
      id: "api",
      label: "API",
      tech: ["NestJS", "Go", "Node.js", "REST", "GraphQL"],
    },
    {
      id: "data",
      label: "DATA",
      tech: ["Postgres", "MySQL", "MongoDB", "Redis", "Drizzle", "Prisma"],
    },
    {
      id: "infra",
      label: "INFRASTRUCTURE",
      tech: ["Docker", "Kubernetes", "GitHub Actions", "Terraform", "AWS", "Azure", "DigitalOcean"],
    },
    {
      id: "tools",
      label: "TOOLS",
      tech: ["Prometheus", "k6", "Locust", "Biome", "Playwright"],
    },
  ],
  principles: [
    {
      title: "Correctness before cleverness",
      body: "Code is read and debugged far more often than it is written, so clarity is the primary feature. Systems should fail explicitly and handle edge cases at the boundaries rather than masking subtle bugs.",
    },
    {
      title: "Tight contracts and typed boundaries",
      body: "Rigid type systems and schema validations prevent entire classes of runtime defects before deployment. When APIs, databases, and clients share explicit contracts, teams can refactor with confidence.",
    },
    {
      title: "Automate every gate",
      body: "Manual verification degrades over time and creates friction in the release cycle. Deterministic CI pipelines, container builds, and end-to-end assertions ensure every release meets the quality floor.",
    },
    {
      title: "Measure real ceilings",
      body: "Premature optimization wastes effort, while unmeasured bottlenecks surprise production systems under load. Profiling with realistic workloads and synthetic traffic exposes actual limits before users encounter them.",
    },
  ],
  uses: [
    {
      group: "Editor & terminal",
      items: [
        {
          name: "VS Code / Cursor",
          note: "Primary editing environment with strict formatting and linting extensions.",
        },
        {
          name: "Ghostty & zsh",
          note: "GPU-accelerated terminal paired with minimal prompt and tmux sessions.",
        },
      ],
    },
    {
      group: "Languages & runtimes",
      items: [
        {
          name: "TypeScript & Node.js",
          note: "Primary language across frontend, server runtimes, and build scripts.",
        },
        {
          name: "Go",
          note: "Preferred runtime for high-throughput network services and single-binary tools.",
        },
      ],
    },
    {
      group: "AI-assisted workflow",
      items: [
        {
          name: "Multi-agent orchestration",
          note: "A planning agent scopes and reviews, implementation agents build spec’d units, every gate human-verified.",
        },
      ],
    },
    {
      group: "Hardware",
      items: [
        {
          name: "MacBook Air, M1, 8 GB",
          note: "A small machine for full-stack work, so heavy jobs run one at a time.",
        },
      ],
    },
  ],
});
