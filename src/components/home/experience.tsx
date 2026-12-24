import Link from "next/link";
import { Fragment } from "react";
import { profile } from "@/content/profile";
import { Sheet } from "./sheet";

interface ExperienceProps {
  index?: string;
  total?: number;
}

export function Experience({ index = "02", total = 7 }: ExperienceProps) {
  return (
    <Sheet index={index} slug="experience" total={total} title="Experience" id="experience">
      <div className="relative">
        {/* Vertical 1px amber line connecting entries like a pipeline (data-draw="y" scales vertically from origin-top) */}
        <div
          data-draw="y"
          className="absolute top-3 bottom-6 left-[11px] w-px origin-top bg-signal md:left-[180px] lg:left-[220px]"
          aria-hidden="true"
        />

        <ol className="space-y-9 sm:space-y-10">
          {profile.experience.map((entry) => (
            <Fragment key={`${entry.role}-${entry.company}-${entry.years}`}>
              <li
                className="relative flex flex-col md:flex-row md:items-start"
                data-block="stagger"
              >
                {/* Dot per entry on the pipeline line. Centred with a margin, not translate: the
                  reveal animates `translate` and would drop a -50% shift. */}
                <span
                  data-part
                  className="absolute top-2 left-[11px] -ml-[4.5px] size-2.5 rounded-full bg-signal ring-4 ring-bg md:left-[180px] lg:left-[220px]"
                  aria-hidden="true"
                />

                {/* Mobile years display */}
                <div
                  data-part
                  className="mb-1 pl-8 font-mono text-xs text-muted-foreground md:hidden"
                >
                  {entry.years}
                </div>

                {/* Desktop left column: years in mono */}
                <div
                  data-part
                  className="hidden shrink-0 pt-0.5 font-mono text-xs text-muted-foreground md:block md:w-[180px] md:pr-8 md:text-right lg:w-[220px] lg:pr-10 sm:text-sm"
                >
                  {entry.years}
                </div>

                {/* Right column: role, company, 2–3 bullets */}
                <div className="flex-1 min-w-0 pl-8 md:pl-8 lg:pl-10">
                  <h3 data-part className="text-xl font-semibold tracking-[-0.03em] text-text">
                    {entry.role}
                  </h3>
                  <p data-part className="mt-1 font-mono text-xs text-muted-foreground sm:text-sm">
                    {entry.company}
                  </p>

                  <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {entry.bullets.map((bullet) => (
                      <li key={bullet} data-part className="flex items-start gap-2.5">
                        <span
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>

              {/* The projects of this job, on the same line with smaller, hollow dots */}
              {entry.projects.map((project) => (
                <li
                  key={project.name}
                  className="relative flex flex-col md:flex-row md:items-start"
                  data-block="stagger"
                >
                  <span
                    data-part
                    className="absolute top-1.5 left-[11px] -ml-[3.5px] size-2 rounded-full border border-signal bg-bg ring-4 ring-bg md:left-[180px] lg:left-[220px]"
                    aria-hidden="true"
                  />
                  <div
                    data-part
                    className="mb-1 shrink-0 pl-8 font-mono text-xs text-muted-foreground md:mb-0 md:w-[180px] md:pt-1 md:pr-8 md:pl-0 md:text-right lg:w-[220px] lg:pr-10"
                  >
                    {project.years}
                  </div>
                  <div className="min-w-0 flex-1 pl-8 lg:pl-10">
                    <h4 data-part className="text-base font-medium text-text">
                      {project.slug ? (
                        <Link
                          href={`/work/${project.slug}`}
                          className="link-underline transition-colors hover:text-signal"
                          data-cursor="View"
                        >
                          {project.name}
                        </Link>
                      ) : (
                        project.name
                      )}
                    </h4>
                    <p
                      data-part
                      className="mt-1 max-w-[62ch] text-sm leading-relaxed text-muted-foreground"
                    >
                      {project.text}
                    </p>
                  </div>
                </li>
              ))}
            </Fragment>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
