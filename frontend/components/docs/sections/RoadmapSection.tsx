export type RoadmapData = {
  short_term: string[];
  mid_term: string[];
  long_term: string[];
};

const PHASES = [
  {
    key: "short_term" as const,
    label: "Now → 3 months",
    title: "Launch",
    color: "#2D6B4F",
    bg: "#EEF6F1",
    border: "#B8D8C8",
    dot: "#3F7A5B",
  },
  {
    key: "mid_term" as const,
    label: "3 → 12 months",
    title: "Scale",
    color: "#A8683A",
    bg: "#FAF3E8",
    border: "#CCAA7E",
    dot: "#A8683A",
  },
  {
    key: "long_term" as const,
    label: "12 → 36 months",
    title: "Expand",
    color: "#4A7A8A",
    bg: "#EDF4F6",
    border: "#A8C8D0",
    dot: "#4A7A8A",
  },
];

export function RoadmapSection({ data }: { data: RoadmapData }) {
  return (
    <section id="roadmap" className="scroll-mt-24 py-16">
      <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#9A9080]">12 / Roadmap</p>
      <h2 className="mb-2 text-3xl font-semibold text-[#172033]">What&apos;s next</h2>
      <p className="mb-10 text-base leading-7 text-[#524A3E]">
        Three phases of growth — from launch to regional expansion.
      </p>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {PHASES.map(({ key, label, title, color, bg, border, dot }) => (
          <div
            key={key}
            className="rounded-xl border p-6"
            style={{ background: bg, borderColor: border }}
          >
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider" style={{ color }}>
              {label}
            </div>
            <h3 className="mb-5 text-xl font-bold text-[#172033]">{title}</h3>

            <ul className="space-y-3">
              {(data[key] ?? []).map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: dot }}
                  />
                  <span className="text-sm leading-6 text-[#524A3E]">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
