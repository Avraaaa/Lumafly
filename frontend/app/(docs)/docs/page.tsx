import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { checkDocsAccess, getDocsSection } from "@/lib/docs-access";
import { DocsUnavailable } from "@/components/docs/DocsUnavailable";
import { DocsNav } from "@/components/docs/DocsNav";
import { PitchDeck, type PitchData } from "@/components/docs/sections/PitchDeck";
import { TeamSection, type TeamData } from "@/components/docs/sections/TeamSection";
import { TechDocs, type TechData } from "@/components/docs/sections/TechDocs";
import { RoadmapSection, type RoadmapData } from "@/components/docs/sections/RoadmapSection";
import { LiveStats } from "@/components/docs/sections/LiveStats";

export const metadata = {
  title: "Lumafly — CloudCamp Market Intelligence",
  description: "Live pitch deck, technical documentation, and team overview for Lumafly — AI-powered retail intelligence for Bangladeshi SMEs.",
};

export default async function DocsPage() {
  const access = await checkDocsAccess();

  if (!access.allowed) {
    return <DocsUnavailable reason={access.reason} />;
  }

  const [pitch, team, tech, roadmap] = await Promise.all([
    getDocsSection<Record<string, string>>("pitch"),
    getDocsSection<TeamData>("team"),
    getDocsSection<TechData>("tech"),
    getDocsSection<RoadmapData>("roadmap"),
  ]);

  return (
    <div className="min-h-screen bg-white">
      {/* Hero header */}
      <header className="relative overflow-hidden bg-[#172033] px-6 pb-16 pt-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% -20%, rgba(74,122,138,0.25) 0%, transparent 70%)",
          }}
        />
        <div className="relative mx-auto max-w-5xl">
          <div className="mb-8 flex items-center justify-between">
            <Link href="/" className="block">
              <div className="text-2xl font-semibold text-white">Lumafly</div>
              <div className="text-xs font-semibold tracking-[0.12em] text-white/50">
                Retail Intelligence
              </div>
            </Link>

            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/15"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              GitHub
            </a>
          </div>

          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#3F7A5B]/40 bg-[#3F7A5B]/15 px-3.5 py-1.5">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#6EBD96]" />
            <span className="text-xs font-semibold text-[#6EBD96]">
              CloudCamp Buildathon 2026
            </span>
          </div>

          <h1 className="text-5xl font-bold leading-tight text-white sm:text-6xl">
            AI-powered retail intelligence
            <br />
            <span className="text-[#6EBD96]">for Bangladeshi SMEs</span>
          </h1>

          <p className="mt-6 max-w-2xl text-lg leading-8 text-white/65">
            Lumafly gives every shop owner the same competitive data advantages as large
            enterprises — competitor pricing, demand signals, and AI-driven recommendations
            in real time.
          </p>

          <LiveStats />
        </div>
      </header>

      <DocsNav />

      {/* Main content */}
      <main className="mx-auto max-w-5xl px-6 py-4">
        {pitch && (
          <PitchDeck data={pitch as PitchData} />
        )}

        {team && <TeamSection data={team} />}

        {tech && <TechDocs data={tech} />}

        {roadmap && <RoadmapSection data={roadmap} />}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#EDE7DE] bg-[#F9F6F1] px-6 py-10 text-center">
        <div className="mx-auto max-w-5xl">
          <div className="mb-2 text-sm font-semibold text-[#172033]">Lumafly · CloudCamp Market Intelligence</div>
          <p className="text-xs text-[#B0A898]">
            Built at CloudCamp Buildathon 2026 · For judging inquiries contact{" "}
            <a href="mailto:kabitaoffice2022@gmail.com" className="underline hover:text-[#7A7060]">
              kabitaoffice2022@gmail.com
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
