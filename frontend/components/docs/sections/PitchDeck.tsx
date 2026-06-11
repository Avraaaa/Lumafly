export type PitchData = {
  problem: string;
  solution: string;
  why_now: string;
  market: string;
  business_model: string;
  traction: string;
  competition: string;
  advantage: string;
  gtm: string;
  vision: string;
};

function DocSection({
  id,
  eyebrow,
  title,
  children,
  accent,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <section id={id} className="scroll-mt-24 py-16 border-b border-[#EDE7DE] last:border-0">
      <div className="max-w-3xl">
        <p
          className="mb-3 text-xs font-bold uppercase tracking-[0.18em]"
          style={{ color: accent ?? "#9A9080" }}
        >
          {eyebrow}
        </p>
        <h2 className="mb-6 text-3xl font-semibold leading-tight text-[#172033]">{title}</h2>
        <div className="text-base leading-8 text-[#524A3E]">{children}</div>
      </div>
    </section>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="mt-4 space-y-3">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A8683A]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

const PRICING_TIERS = [
  { name: "Free", price: "$0", features: ["1 shop", "50 products", "Basic analytics", "Manual price checks"] },
  { name: "Growth", price: "$29/mo", features: ["3 shops", "Unlimited products", "Full AI recommendations", "Competitor tracking", "Price alerts"], highlight: true },
  { name: "Enterprise", price: "Custom", features: ["Unlimited shops", "White-label", "API access", "Priority support", "Custom integrations"] },
];

export function PitchDeck({ data }: { data: PitchData }) {
  const advantageItems = data.advantage
    .split(/\d+\.\s+/)
    .filter(Boolean)
    .map((s) => s.trim().replace(/\.$/, ""));

  const gtmlLines = data.gtm.split(/Phase \d+/g).filter(Boolean).map((s) => s.trim().replace(/^\s*[:(]\s*/, ""));

  return (
    <>
      {/* Problem */}
      <DocSection id="problem" eyebrow="01 / Problem" title="SMEs are flying blind" accent="#A0443E">
        <p>{data.problem}</p>
        <div className="mt-8 grid grid-cols-3 gap-4">
          {[
            { stat: "7.8M", label: "Bangladeshi SMEs" },
            { stat: "15–30%", label: "Revenue lost to guesswork" },
            { stat: "$0", label: "Affordable intelligence tools" },
          ].map(({ stat, label }) => (
            <div key={label} className="rounded-lg border border-[#EDE7DE] bg-[#FAF7F2] p-4 text-center">
              <div className="text-2xl font-bold text-[#172033]">{stat}</div>
              <div className="mt-1 text-xs text-[#9A9080]">{label}</div>
            </div>
          ))}
        </div>
      </DocSection>

      {/* Solution */}
      <DocSection id="solution" eyebrow="02 / Solution" title="Retail intelligence, finally democratized" accent="#2D6B4F">
        <p>{data.solution}</p>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: "📊", label: "Live competitor pricing" },
            { icon: "🤖", label: "Bengali AI assistant" },
            { icon: "📈", label: "Trend & demand signals" },
            { icon: "⚡", label: "Real-time price alerts" },
          ].map(({ icon, label }) => (
            <div key={label} className="flex flex-col items-center gap-2 rounded-lg border border-[#EDE7DE] bg-white p-4 text-center text-sm font-medium text-[#524A3E]">
              <span className="text-2xl">{icon}</span>
              {label}
            </div>
          ))}
        </div>
      </DocSection>

      {/* Why Now */}
      <DocSection id="why-now" eyebrow="03 / Why Now" title="The timing is perfect" accent="#355C63">
        <p>{data.why_now}</p>
      </DocSection>

      {/* Market */}
      <DocSection id="market" eyebrow="04 / Market Opportunity" title="A large, underserved market" accent="#6B5E7A">
        <p>{data.market}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          {[
            { label: "TAM", value: "$2.4B", sub: "Bangladesh SME digital tools" },
            { label: "SAM", value: "$340M", sub: "Tech-enabled SME retailers" },
            { label: "Target", value: "50,000", sub: "Digitally active SMEs" },
          ].map(({ label, value, sub }) => (
            <div key={label} className="flex-1 rounded-lg border border-[#D8C8F0] bg-[#F5F0FC] p-5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#6B5E7A]">{label}</div>
              <div className="mt-2 text-3xl font-bold text-[#172033]">{value}</div>
              <div className="mt-1 text-sm text-[#7A6E90]">{sub}</div>
            </div>
          ))}
        </div>
      </DocSection>

      {/* Product — business model */}
      <DocSection id="product" eyebrow="05 / Business Model" title="Simple, scalable SaaS" accent="#A8683A">
        <p>{data.business_model}</p>
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {PRICING_TIERS.map(({ name, price, features, highlight }) => (
            <div
              key={name}
              className={`rounded-lg border p-5 ${
                highlight
                  ? "border-[#A8683A] bg-[#FAF3E8]"
                  : "border-[#EDE7DE] bg-white"
              }`}
            >
              {highlight && (
                <span className="mb-3 inline-block rounded-full bg-[#A8683A] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  Most Popular
                </span>
              )}
              <div className="text-sm font-semibold text-[#524A3E]">{name}</div>
              <div className="mt-1 text-2xl font-bold text-[#172033]">{price}</div>
              <ul className="mt-4 space-y-2">
                {features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-[#7A7060]">
                    <span className="text-[#3F7A5B]">✓</span> {f}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </DocSection>

      {/* Traction */}
      <DocSection id="traction" eyebrow="06 / Traction" title="Built and shipped in 72 hours" accent="#3F7A5B">
        <p>{data.traction}</p>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { stat: "16", label: "Microservices" },
            { stat: "384", label: "Vector dimensions" },
            { stat: "7", label: "Product phases" },
            { stat: "72h", label: "Build time" },
          ].map(({ stat, label }) => (
            <div key={label} className="rounded-lg border border-[#B8D8C8] bg-[#EEF6F1] p-4 text-center">
              <div className="text-2xl font-bold text-[#172033]">{stat}</div>
              <div className="mt-1 text-xs text-[#5E7862]">{label}</div>
            </div>
          ))}
        </div>
      </DocSection>

      {/* Competition + Advantage */}
      <DocSection id="competition" eyebrow="07 / Competition & Moat" title="No Bengali-first competitor exists" accent="#66725F">
        <p className="mb-6">{data.competition}</p>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#9A9080]">Our Unique Advantages</h3>
        {advantageItems.length > 1 ? (
          <BulletList items={advantageItems} />
        ) : (
          <p>{data.advantage}</p>
        )}
      </DocSection>

      {/* GTM */}
      <DocSection id="gtm" eyebrow="08 / Go-To-Market" title="Three-phase distribution strategy" accent="#4A7A8A">
        {gtmlLines.length > 1 ? (
          <BulletList items={[data.gtm]} />
        ) : (
          <p>{data.gtm}</p>
        )}
      </DocSection>

      {/* Vision */}
      <DocSection id="vision" eyebrow="09 / Vision" title="The Bloomberg Terminal for SMEs" accent="#172033">
        <p className="text-lg font-medium leading-8 text-[#172033]">
          &ldquo;{data.vision}&rdquo;
        </p>
      </DocSection>
    </>
  );
}
