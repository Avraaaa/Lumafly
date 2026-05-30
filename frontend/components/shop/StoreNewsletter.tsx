"use client";

import { useState } from "react";

export function StoreNewsletter() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit() {
    if (!email.trim()) return;
    setSubmitted(true);
    setEmail("");
  }

  return (
    <section className="mx-auto max-w-container px-6 pb-16">
      <div className="flex flex-col items-center justify-between gap-10 rounded-2xl bg-primary px-10 py-14 md:flex-row">
        <div className="max-w-sm">
          <h2 className="font-heading text-3xl font-bold leading-tight text-white">
            Join the Inner Circle
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/70">
            Get early access to new drops, curated promotions, and product
            updates from MultiMart sellers.
          </p>
        </div>

        <div className="w-full md:min-w-[380px] md:w-auto">
          {submitted ? (
            <div className="flex items-center gap-3 rounded-xl bg-white/10 px-6 py-4">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path
                    d="M2 6l3 3 5-5"
                    stroke="white"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <p className="text-sm font-medium text-white">
                You&apos;re in. Welcome to the MultiMart circle.
              </p>
            </div>
          ) : (
            <div className="flex gap-3">
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && handleSubmit()}
                placeholder="Enter your email"
                className="min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-white transition-all duration-200 placeholder:text-white/50 focus:border-white/50 focus:bg-white/15 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSubmit}
                className="shrink-0 rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition-all duration-200 hover:bg-accent-hover active:scale-[0.98]"
              >
                Subscribe
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-white/40">
            Storefront demo signup. No spam, no backend subscription in this batch.
          </p>
        </div>
      </div>
    </section>
  );
}
