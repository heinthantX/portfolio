import type { Metadata } from "next";
import { Suspense } from "react";
import { Container, SectionHeading } from "@/components/site/primitives";
import { ScrollWords } from "@/components/site/scroll-words";
import { work } from "@/lib/content";
import { WorkFilter } from "./work-filter";

export const metadata: Metadata = {
  title: "Work",
  description:
    "Products I build at Digit House: travel booking, education, wellbeing, exam practice and a font marketplace.",
};

function WorkFilterFallback() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="flex gap-2">
        {["All", "Front end", "Back end", "DevOps"].map((label) => (
          <div key={label} className="h-8 w-20 rounded-md border border-line bg-surface" />
        ))}
      </div>
      <div className="h-64 rounded-md border border-line bg-surface" />
    </div>
  );
}

export default function WorkPage() {
  return (
    <Container className="pt-32 pb-24" data-paras>
      <div className="mb-12">
        <SectionHeading
          index="01"
          slug="work"
          title={<ScrollWords as="span" mode="load" text="Selected Projects & Systems" />}
          as="h1"
        />
        <p className="mt-4 max-w-[68ch] text-muted-foreground leading-relaxed">
          Products I build at Digit House, mostly the backend and sometimes the screens too: what
          each one does, which part is mine, and the problems that were hard to solve.
        </p>
      </div>

      <Suspense fallback={<WorkFilterFallback />}>
        <WorkFilter items={work} />
      </Suspense>
    </Container>
  );
}
