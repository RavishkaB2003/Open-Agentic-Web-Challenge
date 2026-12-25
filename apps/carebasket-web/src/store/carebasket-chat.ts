import type { LlmChatCompletionRequest } from "@carebasket/contracts/llm";
import { evaluateEgressPayload } from "@carebasket/privacy-firewall";
import { readOpenAiSseStream } from "@carebasket/runtime-bridge/sse-reader";
import { careBasketStore, selectCareBasketSlyData } from "./carebasket.store.ts";
import { getCareBasketApiBase } from "./carebasket-live.ts";

export type ChatTurnOutcome =
  | { ok: true; text: string }
  | { ok: false; blockedByFirewall?: boolean; cancelled?: boolean; message: string };

const LLM_MODEL: LlmChatCompletionRequest["model"] = "alibaba/qwen3.8-flash";
const SYSTEM_PROMPT =
  "You are CareBasket Savings Helper. Answer prescription savings, FDA-approved generics, and co-pay assistance questions in plain English. Never ask for SSNs, phone numbers, exact income, or pickup PINs.";

export async function askSavingsHelper(
  rawPrompt: string,
  opts: { apiBase?: string; signal?: AbortSignal; onDelta?: (text: string) => void; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<ChatTurnOutcome> {
  const prompt = rawPrompt.trim();
  if (!prompt) return { ok: false, message: "Type a medication or savings question first." };

  const decision = evaluateEgressPayload(prompt, selectCareBasketSlyData(careBasketStore.getState()), { enforceLengthCap: false });
  if (!decision.allowed) {
    return {
      ok: false,
      blockedByFirewall: true,
      message: "We stopped your question because it contained personal info. Remove names, phone numbers, emails, household size, exact income, or allergies and try again.",
    };
  }

  const apiBase = opts.apiBase ?? getCareBasketApiBase();
  if (!apiBase) return { ok: false, message: "Live Savings Helper is offline right now. Your verified generic price list is still ready." };

  const body = JSON.stringify({
    model: LLM_MODEL,
    stream: true,
    max_tokens: 450,
    messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: prompt }],
  });

  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/llm/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream" },
      body,
      signal: opts.signal,
    });
    if (!res.ok) return { ok: false, message: "Savings Helper is temporarily busy. Please try again in a moment." };
    if (!res.body) return { ok: false, message: "Savings Helper returned an empty response. Please try again." };

    const { text, interrupted } = await readOpenAiSseStream(res.body, opts.onDelta);
    if (interrupted) {
      return { ok: false, message: text ? `${text} (Connection interrupted — try asking again.)` : "Connection interrupted — please try asking again." };
    }
    return text ? { ok: true, text } : { ok: false, message: "No answer returned — please try rephrasing your question." };
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return { ok: false, cancelled: true, message: "Stopped waiting for an answer." };
    return { ok: false, message: "Unable to reach Savings Helper right now. Check your connection and try again." };
  }
}
