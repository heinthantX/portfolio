import Link from "next/link";
import { Eyebrow, StatusDot } from "@/components/site/primitives";
import { Button } from "@/components/ui/button";
import { VIEWS } from "./views";

export interface HeroCopy {
  name: string;
  job: string;
  tagline: string;
  availability: { open: boolean; label: string };
  poster: { dark: string; light: string };
}

const ALT =
  "Rings, cubes and a disc of dots made of particles: an API, a cluster and a database in one stack.";

/** The hero without WebGL: a picture of the system and everything its tabs say. */
export function StaticHero({ name, job, tagline, availability, poster }: HeroCopy) {
  return (
    <section data-live-hero="static" aria-label="Introduction">
      <div className="mx-auto grid min-h-[100svh] max-w-[1280px] items-center gap-10 px-4 pt-24 pb-12 sm:px-6 lg:grid-cols-2 lg:px-10">
        <div>
          <Eyebrow>{job}</Eyebrow>
          <h1 className="mt-4 text-[length:var(--text-display)] leading-[0.95]">{name}</h1>
          <p className="mt-6 max-w-[34ch] text-xl">{tagline}</p>
          <p className="mt-4 max-w-[52ch] text-muted-foreground">
            I build and run web and mobile products end to end.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild className="h-11">
              <Link href="/work">View work</Link>
            </Button>
            <Button asChild variant="secondary" className="h-11">
              <Link href="/contact">Get in touch</Link>
            </Button>
          </div>
          <div className="mt-8">
            <StatusDot ok={availability.open} label={availability.label} />
          </div>
        </div>
        <div>
          {/* biome-ignore lint/performance/noImgElement: theme-swapped poster pair */}
          <img src={poster.light} alt={ALT} className="hidden w-full light:block" />
          {/* biome-ignore lint/performance/noImgElement: theme-swapped poster pair */}
          <img src={poster.dark} alt={ALT} className="w-full light:hidden" />
        </div>
      </div>
      <div className="mx-auto grid max-w-[1280px] gap-x-10 gap-y-12 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:px-10">
        {VIEWS.slice(1).map(({ tab, title, text, points }) => (
          <div key={tab}>
            <Eyebrow>{tab}</Eyebrow>
            <h2 className="mt-3 text-2xl">{title}</h2>
            <p className="mt-3 max-w-[46ch] text-muted-foreground">{text}</p>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
              {points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
