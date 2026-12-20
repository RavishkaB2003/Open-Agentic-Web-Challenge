export type ParsedSseLine =
  | { kind: "done" }
  | { kind: "data"; rawData: string; payload: Record<string, unknown> | null };

function parseSseLine(rawLine: string): ParsedSseLine | null {
  const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
  if (!line || line.startsWith(":") || !line.startsWith("data:")) return null;
  const rawData = (line.slice(5).startsWith(" ") ? line.slice(6) : line.slice(5)).trim();
  if (!rawData) return null;
  if (rawData === "[DONE]") return { kind: "done" };
  try {
    const parsed: unknown = JSON.parse(rawData);
    const payload = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    return { kind: "data", rawData, payload };
  } catch {
    return { kind: "data", rawData, payload: null };
  }
}

export class SseLineFramer {
  async *readLines(bodyStream: AsyncIterable<Uint8Array>): AsyncIterable<ParsedSseLine> {
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    for await (const chunk of bodyStream) {
      buffer += decoder.decode(chunk, { stream: true });
      let idx = buffer.indexOf("\n");
      while (idx !== -1) {
        const parsed = parseSseLine(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
        if (parsed) yield parsed;
        idx = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.length > 0) {
      const parsed = parseSseLine(buffer);
      if (parsed) yield parsed;
    }
  }

  hasValidDelta(jsonData: string | Record<string, unknown> | null): boolean {
    let obj: Record<string, unknown> | null = typeof jsonData === "string" ? null : jsonData;
    if (typeof jsonData === "string") {
      try {
        const parsed: unknown = JSON.parse(jsonData);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) obj = parsed as Record<string, unknown>;
      } catch { return false; }
    }
    if (!obj || !Array.isArray(obj.choices) || obj.choices.length === 0) return false;
    const first = obj.choices[0] as Record<string, unknown> | null;
    const delta = first && typeof first === "object" ? (first.delta as Record<string, unknown> | null) : null;
    if (!delta || typeof delta !== "object") return false;
    return (typeof delta.content === "string" && delta.content.length > 0)
      || (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0);
  }
}
