import { z } from "zod";

export const profileSchema = z.object({
  name: z.string(),
  title: z.string(),
  tagline: z.string(),
  bio: z.array(z.string()),
  pullQuote: z.string(),
  location: z.string(),
  availability: z.object({
    label: z.string(),
    open: z.boolean(),
  }),
  contact: z.object({
    email: z.string(),
    github: z.object({
      label: z.string(),
      href: z.string(),
    }),
    linkedin: z.object({
      label: z.string(),
      href: z.string(),
    }),
  }),
  capabilities: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      stack: z.array(z.string()),
      pitch: z.string(),
    }),
  ),
  experience: z.array(
    z.object({
      role: z.string(),
      company: z.string(),
      years: z.string(),
      bullets: z.array(z.string()),
      /** What the job was made of. A `slug` links to the case study of that name. */
      projects: z
        .array(
          z.object({
            name: z.string(),
            slug: z.string().optional(),
            years: z.string(),
            text: z.string(),
            /** one result, shown on the résumé only */
            result: z.string().optional(),
          }),
        )
        .default([]),
    }),
  ),
  stackLayers: z.array(
    z.object({
      id: z.enum(["interface", "api", "data", "infra", "tools"]),
      label: z.string(),
      tech: z.array(z.string()),
    }),
  ),
  principles: z.array(
    z.object({
      title: z.string(),
      body: z.string(),
    }),
  ),
  uses: z.array(
    z.object({
      group: z.string(),
      items: z.array(
        z.object({
          name: z.string(),
          note: z.string(),
        }),
      ),
    }),
  ),
});

export type Profile = z.infer<typeof profileSchema>;
