import { randomBytes } from "node:crypto";
import type { PublicBoardEntryDto } from "@carebasket/contracts/pharmacy";
import type { IClock, ISseBroker, ISseClientSink } from "../../application/ports/runtime-ports.ts";
import { RateLimitExceededError } from "../../domain/errors/domain-error.ts";

interface BufferedFrame { seq: number; createdAtMs: number; wire: string; }
export interface SseBrokerOptions {
  clock?: IClock; streamEpoch?: string; maxRingFrames?: number; ringTtlMs?: number;
  maxPerIp?: number; maxGlobal?: number; maxBufferedBytes?: number; heartbeatIntervalMs?: number;
  loadSnapshot?: () => Promise<PublicBoardEntryDto[]>;
}

export class SingleNodeSseBroker implements ISseBroker {
  readonly streamEpoch: string;
  private readonly cfg: { clock: IClock; maxRingFrames: number; ringTtlMs: number; maxPerIp: number; maxGlobal: number; maxBufferedBytes: number; loadSnapshot?: () => Promise<PublicBoardEntryDto[]> };
  private seqCounter = 0;
  private ringBuffer: BufferedFrame[] = [];
  private readonly clients = new Map<ISseClientSink, string>();
  private readonly perIpCounts = new Map<string, number>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(opts: SseBrokerOptions = {}) {
    this.streamEpoch = opts.streamEpoch ?? `ep${randomBytes(4).toString("hex")}`;
    this.cfg = {
      clock: opts.clock ?? { now: () => new Date(), nowMs: () => Date.now() },
      maxRingFrames: opts.maxRingFrames ?? 500, ringTtlMs: opts.ringTtlMs ?? 300_000,
      maxPerIp: opts.maxPerIp ?? 5, maxGlobal: opts.maxGlobal ?? 200,
      maxBufferedBytes: opts.maxBufferedBytes ?? 65_536, loadSnapshot: opts.loadSnapshot,
    };
    const hbMs = opts.heartbeatIntervalMs ?? 15_000;
    if (hbMs > 0) {
      this.heartbeatTimer = setInterval(() => { for (const sink of [...this.clients.keys()]) this.writeOrEvict(sink, ": heartbeat\n\n"); }, hbMs);
      this.heartbeatTimer.unref?.();
    }
  }

  assertCanSubscribe(callerIpHmac: string): void {
    if (this.clients.size >= this.cfg.maxGlobal) throw new RateLimitExceededError("Pharmacy event stream capacity reached", 60);
    if ((this.perIpCounts.get(callerIpHmac) ?? 0) >= this.cfg.maxPerIp) throw new RateLimitExceededError("Too many active SSE streams for this network", 60);
  }

  private pruneRing(nowMs: number): void {
    const cutoff = nowMs - this.cfg.ringTtlMs;
    while (this.ringBuffer.length > 0 && (this.ringBuffer.length > this.cfg.maxRingFrames || this.ringBuffer[0]!.createdAtMs < cutoff)) this.ringBuffer.shift();
  }

  private removeClient(sink: ISseClientSink): void {
    const ip = this.clients.get(sink);
    if (ip === undefined) return;
    this.clients.delete(sink);
    const next = (this.perIpCounts.get(ip) ?? 1) - 1;
    if (next <= 0) this.perIpCounts.delete(ip); else this.perIpCounts.set(ip, next);
  }

  private writeOrEvict(sink: ISseClientSink, chunk: string): void {
    if (sink.getBufferedBytes() > this.cfg.maxBufferedBytes) { this.removeClient(sink); sink.end(); return; }
    sink.writeFrame(chunk);
  }

  subscribe(sink: ISseClientSink, callerIpHmac: string, lastEventId: string | null): void {
    this.assertCanSubscribe(callerIpHmac);
    this.clients.set(sink, callerIpHmac);
    this.perIpCounts.set(callerIpHmac, (this.perIpCounts.get(callerIpHmac) ?? 0) + 1);
    sink.onClientDisconnect(() => { this.removeClient(sink); });
    this.pruneRing(this.cfg.clock.nowMs());
    const match = lastEventId ? /^([a-z0-9_-]{4,32})-(\d+)$/i.exec(lastEventId.trim()) : null;
    if (match && match[1] === this.streamEpoch) {
      const reqSeq = Number(match[2]);
      const oldestSeq = this.ringBuffer.length > 0 ? this.ringBuffer[0]!.seq : this.seqCounter + 1;
      if (reqSeq === this.seqCounter || (reqSeq >= oldestSeq - 1 && reqSeq <= this.seqCounter)) {
        for (const frame of this.ringBuffer) { if (frame.seq > reqSeq) this.writeOrEvict(sink, frame.wire); }
        return;
      }
    }
    if (this.cfg.loadSnapshot) {
      void this.cfg.loadSnapshot().then((entries) => {
        if (!this.clients.has(sink)) return;
        const id = `${this.streamEpoch}-${this.seqCounter}`;
        this.writeOrEvict(sink, `id: ${id}\nevent: snapshot\ndata: ${JSON.stringify({ type: "snapshot", id, entries, ts: this.cfg.clock.now().toISOString() })}\n\n`);
      }).catch(() => {});
    }
  }

  publish(eventName: string, payload: unknown): void {
    const now = this.cfg.clock.now();
    this.seqCounter += 1;
    const id = `${this.streamEpoch}-${this.seqCounter}`;
    const body = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : { value: payload };
    const wire = `id: ${id}\nevent: ${eventName}\ndata: ${JSON.stringify({ type: eventName, id, ...body, ts: now.toISOString() })}\n\n`;
    this.ringBuffer.push({ seq: this.seqCounter, createdAtMs: now.getTime(), wire });
    this.pruneRing(now.getTime());
    for (const sink of [...this.clients.keys()]) this.writeOrEvict(sink, wire);
  }

  getActiveClientCount(): number { return this.clients.size; }
  closeAll(): void {
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    for (const sink of [...this.clients.keys()]) { this.removeClient(sink); sink.end(); }
  }
}
