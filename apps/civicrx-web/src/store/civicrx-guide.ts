import type { DrugCatalogItemDto } from "@carebasket/contracts/drugs";
import type { LlmChatCompletionRequest } from "@carebasket/contracts/llm";
import { evaluateEgressPayload } from "@carebasket/privacy-firewall";
import { readOpenAiSseStream } from "@carebasket/runtime-bridge/sse-reader";
import { getCivicRxApiBase } from "./civicrx-live.ts";

const LLM_MODEL: LlmChatCompletionRequest["model"] = "alibaba/qwen3.8-flash";

export interface CivicRxGuideInfo {
  alternatives: string[];
  summary: string;
}

export async function fetchCivicRxEquivalenceLive(
  id: string,
  opts: { apiBase?: string; signal?: AbortSignal; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<CivicRxGuideInfo | null> {
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  if (!apiBase || !/^\d{2,12}$/.test(id)) {
    return { alternatives: [], summary: "Showing verified public generic guidance for this medication." };
  }
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(
      `${apiBase}/api/civicrx/drugs/${encodeURIComponent(id)}/equivalence`,
      { headers: { accept: "application/json" }, signal: opts.signal },
    );
    if (!res.ok) return { alternatives: [], summary: "Unable to load live generic alternatives right now." };
    const data = (await res.json()) as { alternatives?: DrugCatalogItemDto[] };
    const alts = Array.isArray(data.alternatives)
      ? data.alternatives.map((a) => `${a.displayName} — $${((a.nadacUnitPriceCents * a.defaultQty) / 100).toFixed(2)}/${a.defaultQty}d`)
      : [];
    return {
      alternatives: alts,
      summary: alts.length > 0 ? `Found ${alts.length} therapeutically equivalent option(s) in the public catalog.` : "No additional generic alternatives listed.",
    };
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return null;
    return { alternatives: [], summary: "Unable to reach CivicRx catalog right now." };
  }
}

export async function askCivicRxGuideLive(
  drugName: string,
  question: string,
  opts: { apiBase?: string; signal?: AbortSignal; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<string | null> {
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  const q = question.trim();
  if (!q) return "Type a question about this medication first.";
  const decision = evaluateEgressPayload(q, {}, { enforceLengthCap: false });
  if (!decision.allowed) {
    return "Personal Info Protected: remove phone numbers, emails, names, exact income, or household details before asking the public guide.";
  }
  if (!apiBase) return "Live CivicRx Guide is offline — verified public pricing is shown above.";
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/llm/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream" },
      signal: opts.signal,
      body: JSON.stringify({
        model: LLM_MODEL,
        stream: true,
        max_tokens: 350,
        messages: [
          { role: "system", content: "You are CivicRx Guide. Explain FDA-approved generics, public pricing, and co-pay assistance clearly in plain English. Never request personal info." },
          { role: "user", content: `Medication: ${drugName}. Question: ${q}` },
        ],
      }),
    });
    if (!res.ok || !res.body) return "CivicRx Guide is temporarily busy. Please try again shortly.";
    const { text, interrupted } = await readOpenAiSseStream(res.body);
    if (interrupted) return text ? `${text} (Connection interrupted — try asking again.)` : "Connection interrupted — please try asking again.";
    return text || "No guidance returned — try rephrasing your question.";
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return null;
    return "Unable to reach CivicRx Guide right now.";
  }
}
