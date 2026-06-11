export type TechData = {
  overview: string;
  frontend: string;
  backend: string;
  database: string;
  ai: string;
  infrastructure: string;
  architecture: string;
  api_endpoints: string;
};

const STACK_ROWS = [
  { layer: "Frontend", key: "frontend" as const },
  { layer: "Backend", key: "backend" as const },
  { layer: "Database", key: "database" as const },
  { layer: "AI / ML", key: "ai" as const },
  { layer: "Infrastructure", key: "infrastructure" as const },
];

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="mt-4 overflow-x-auto rounded-lg border border-[#E5DDD0] bg-[#F9F6F1] p-5 text-sm leading-7 text-[#2A2218] whitespace-pre-wrap">
      {children}
    </pre>
  );
}

export function TechDocs({ data }: { data: TechData }) {
  return (
    <section id="tech" className="scroll-mt-24 py-16 border-b border-[#EDE7DE]">
      <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#9A9080]">11 / Technical Documentation</p>
      <h2 className="mb-2 text-3xl font-semibold text-[#172033]">Architecture & Stack</h2>
      <p className="mb-10 text-base leading-7 text-[#524A3E]">{data.overview}</p>

      {/* Stack table */}
      <div className="mb-12 overflow-hidden rounded-xl border border-[#EDE7DE]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#EDE7DE] bg-[#F5F1EB]">
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#7A7060]">Layer</th>
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-[#7A7060]">Technologies</th>
            </tr>
          </thead>
          <tbody>
            {STACK_ROWS.map(({ layer, key }, i) => (
              <tr key={key} className={i % 2 === 0 ? "bg-white" : "bg-[#FAF7F2]"}>
                <td className="px-5 py-4 font-semibold text-[#172033] whitespace-nowrap">{layer}</td>
                <td className="px-5 py-4 text-[#524A3E] leading-6">{data[key]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Architecture */}
      <h3 className="mb-4 text-xl font-semibold text-[#172033]">System Architecture</h3>
      <div className="mb-12 rounded-xl border border-[#EDE7DE] bg-[#F9F6F1] p-6">
        <p className="text-sm leading-7 text-[#524A3E]">{data.architecture}</p>

        {/* Visual architecture flow */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-[#524A3E]">
          {[
            "Browser",
            "→",
            "Next.js (Vercel)",
            "→",
            "FastAPI (Railway)",
            "→",
            "16 Services",
            "→",
            "PostgreSQL + pgvector",
          ].map((node, i) => (
            node === "→" ? (
              <span key={i} className="text-[#C0B0A0]">{node}</span>
            ) : (
              <span
                key={i}
                className="rounded-md border border-[#D8D0C4] bg-white px-3 py-1.5 shadow-sm"
              >
                {node}
              </span>
            )
          ))}
        </div>
      </div>

      {/* API endpoints */}
      <h3 className="mb-4 text-xl font-semibold text-[#172033]">API Overview</h3>
      <CodeBlock>{data.api_endpoints}</CodeBlock>

      <p className="mt-4 text-sm text-[#9A9080]">
        Full interactive API spec available at{" "}
        <code className="rounded bg-[#F0EBE3] px-1.5 py-0.5 text-xs">/api/docs</code>{" "}
        when the backend is running (FastAPI native OpenAPI).
      </p>
    </section>
  );
}
