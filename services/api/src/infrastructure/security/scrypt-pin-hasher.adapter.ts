import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { IPinHasher } from "../../application/ports/runtime-ports.ts";
import { ValidationError } from "../../domain/errors/domain-error.ts";
import { BoundedSemaphore } from "../../domain/policies/bounded-semaphore.ts";

const PIN_RE = /^\d{4}$/;
const HEX32_RE = /^[0-9a-f]{32}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const SCRYPT_OPTS = { N: 16_384, r: 8, p: 1 } as const;

const deriveScrypt = (pin: string, saltHex: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(pin, Buffer.from(saltHex, "hex"), 32, SCRYPT_OPTS, (err, key) => { if (err) reject(err); else resolve(key); });
  });

export class ScryptPinHasherAdapter implements IPinHasher {
  private readonly semaphore: BoundedSemaphore;
  constructor(maxConcurrency = 4) { this.semaphore = new BoundedSemaphore(maxConcurrency); }

  async hashPin(pin: string): Promise<{ pinSaltHex: string; pinHashHex: string }> {
    if (!PIN_RE.test(pin)) throw new ValidationError("Expected 4-digit pickup PIN");
    const pinSaltHex = randomBytes(16).toString("hex");
    const derived = await this.semaphore.runWithPermit(() => deriveScrypt(pin, pinSaltHex));
    return { pinSaltHex, pinHashHex: derived.toString("hex") };
  }

  async verifyPin(pin: string, pinSaltHex: string, expectedHashHex: string): Promise<boolean> {
    if (!PIN_RE.test(pin) || !HEX32_RE.test(pinSaltHex) || !HEX64_RE.test(expectedHashHex)) return false;
    const derived = await this.semaphore.runWithPermit(() => deriveScrypt(pin, pinSaltHex));
    return timingSafeEqual(derived, Buffer.from(expectedHashHex, "hex"));
  }
}
