export interface SseStreamResult {
  text: string;
  interrupted: boolean;
}

const MAX_BUF_CHARS = 65_536;
const MAX_OUT_CHARS = 12_000;

function parseSseLine(line: string): { delta?: string; interrupted?: boolean } {
  if (!line.startsWith("data:")) return {};
  const payload = line.slice(5).trim();
  if (!payload || payload === "[DONE]") return {};
  try {
    const parsed = JSON.parse(payload) as {
      error?: { code?: string };
      choices?: Array<{ delta?: { content?: string } }>;
    };
    if (parsed.error?.code === "LLM_STREAM_INTERRUPTED") return { interrupted: true };
    const delta = parsed.choices?.[0]?.delta?.content;
    return typeof delta === "string" && delta.length > 0 ? { delta } : {};
  } catch {
    return {};
  }
}

export async function readOpenAiSseStream(
  body: ReadableStream<Uint8Array>,
  onDelta?: (text: string) => void,
): Promise<SseStreamResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let out = "";
  let interrupted = false;
  const consume = (line: string) => {
    const { delta, interrupted: isErr } = parseSseLine(line);
    if (isErr) interrupted = true;
    if (delta && out.length < MAX_OUT_CHARS) {
      out += delta.slice(0, MAX_OUT_CHARS - out.length);
      onDelta?.(out);
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      if (buf.length > MAX_BUF_CHARS) buf = buf.slice(-MAX_BUF_CHARS);
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? "";
      for (const line of lines) consume(line);
    }
    const tail = (buf + decoder.decode()).trim();
    if (tail) consume(tail);
    return { text: out.trim(), interrupted };
  } finally {
    reader.releaseLock();
  }
}
