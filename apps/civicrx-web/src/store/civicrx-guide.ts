import type { DrugCatalogItemDto } from "@carebasket/contracts/drugs";
import { CANONICAL_LLM_MODEL } from "@carebasket/contracts/llm";
import { getCivicRxApiBase } from "./civicrx-live.ts";

export interface CivicRxGuideInfo {
  alternatives: string[];
  summary: string;
}

export async function fetchCivicRxEquivalenceLive(
  id: string,
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<CivicRxGuideInfo> {
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  if (!apiBase || !/^\d{2,12}$/.test(id)) {
    return { alternatives: [], summary: "Showing verified public generic guidance for this medication." };
  }
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/civicrx/drugs/${encodeURIComponent(id)}/generics`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return { alternatives: [], summary: "Unable to load live generic alternatives right now." };
    const data = (await res.json()) as { alternatives?: DrugCatalogItemDto[] };
    const alts = Array.isArray(data.alternatives)
      ? data.alternatives.map((a) => `${a.displayName} — $${((a.nadacUnitPriceCents * a.defaultQty) / 100).toFixed(2)}/${a.defaultQty}d`)
      : [];
    return {
      alternatives: alts,
      summary: alts.length > 0 ? `Found ${alts.length} therapeutically equivalent option(s) in the public catalog.` : "No additional generic alternatives listed.",
    };
  } catch {
    return { alternatives: [], summary: "Unable to reach CivicRx catalog right now." };
  }
}

export async function askCivicRxGuideLive(
  drugName: string,
  question: string,
  opts: { apiBase?: string; signal?: AbortSignal; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<string> {
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  const q = question.trim();
  if (!q) return "Type a question about this medication first.";
  if (!apiBase) return "Live CivicRx Guide is offline — verified public pricing is shown above.";
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/llm/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream" },
      signal: opts.signal,
      body: JSON.stringify({
        model: CANONICAL_LLM_MODEL,
        stream: true,
        max_tokens: 350,
        messages: [
          { role: "system", content: "You are CivicRx Guide. Explain FDA-approved generics, public pricing, and co-pay assistance clearly in plain English. Never request personal info." },
          { role: "user", content: `Medication: ${drugName}. Question: ${q}` },
        ],
      }),
    });
    if (!res.ok || !res.body) return "CivicRx Guide is temporarily busy. Please try again shortly.";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = ""; let out = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const p = line.slice(5).trim();
        if (!p || p === "[DONE]") continue;
        try {
          const d = (JSON.parse(p) as { choices?: Array<{ delta?: { content?: string } }> }).choices?.[0]?.delta?.content;
          if (typeof d === "string") out += d;
        } catch { /* ignore */ }
      }
    }
    return out.trim() || "No guidance returned — try rephrasing your question.";
  } catch { return "Unable to reach CivicRx Guide right now."; }
}
