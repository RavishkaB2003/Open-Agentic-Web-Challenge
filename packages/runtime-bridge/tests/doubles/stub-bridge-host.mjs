export function createStubBridgeHost(opts = {}) {
  const fetchCalls = [];
  const postedMessages = [];
  let currentFetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetchCalls.push({ url, method: init.method ?? "GET", body: init.body });
    const delayMs = opts.delayByUrl?.(url) ?? 0;
    if (delayMs > 0) {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, delayMs);
        init.signal?.addEventListener("abort", () => { clearTimeout(t); reject(init.signal.reason ?? new Error("Aborted")); }, { once: true });
      });
    }
    return new Response(JSON.stringify({ ok: true, url }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const host = { get fetch() { return currentFetch; }, setFetch: (fn) => { currentFetch = fn; } };
  const iframe = { contentWindow: { postMessage: (msg, origin) => postedMessages.push({ msg, origin }) } };
  return { host, iframe, fetchCalls, postedMessages };
}
