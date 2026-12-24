import { HomeSections } from "@/components/home/sections";
import { Container, Eyebrow } from "@/components/site/primitives";
import { ScrollWords } from "@/components/site/scroll-words";
import { profile } from "@/content/profile";
import { LiveSystem } from "@/features/live-system";

const poster = { dark: "/media/hero-poster-dark.avif", light: "/media/hero-poster-light.avif" };

export default function Home() {
  const about = (
    <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
      <div className="lg:col-span-7">
        <div data-reveal>
          <Eyebrow>SHEET 01 · about</Eyebrow>
        </div>
        <ScrollWords
          as="blockquote"
          text={profile.pullQuote}
          accent={["every", "layer"]}
          className="mt-4 text-3xl leading-tight text-balance sm:text-4xl"
        />
      </div>
      <div className="space-y-4 text-muted-foreground lg:col-span-4 lg:col-start-9">
        {profile.bio.map((p) => (
          <ScrollWords key={p} text={p} />
        ))}
      </div>
    </div>
  );

  return (
    <>
      <LiveSystem
        name={profile.name}
        job="full-stack & devops engineer"
        tagline={profile.tagline}
        availability={profile.availability}
        poster={poster}
      />
      {/* the third stop of a swipe, and the part the stream runs behind */}
      <div data-stop data-stream>
        <section id="about" aria-label="About" className="py-[clamp(5rem,10vw,8rem)]">
          <Container>{about}</Container>
        </section>
        <HomeSections />
      </div>
    </>
  );
}
