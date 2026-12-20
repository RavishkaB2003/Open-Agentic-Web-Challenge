import { ValidationError } from "../errors/domain-error.ts";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CLAIM_CODE_RE = /^GL-[0-9A-HJKMNP-TV-Z]{8}$/;

export class ClaimCode {
  readonly fullCode: string;
  readonly maskedCode: string;

  private constructor(fullCode: string) {
    this.fullCode = fullCode;
    this.maskedCode = `GL-****${fullCode.slice(-2)}`;
  }

  static parse(raw: string): ClaimCode {
    if (typeof raw !== "string" || !CLAIM_CODE_RE.test(raw)) {
      throw new ValidationError("Invalid GreenLeaf claim code format");
    }
    return new ClaimCode(raw);
  }

  static mask(fullCode: string): string { return ClaimCode.parse(fullCode).maskedCode; }

  static mint(randomBytes: Uint8Array): ClaimCode {
    if (!(randomBytes instanceof Uint8Array) || randomBytes.length < 5) {
      throw new ValidationError("ClaimCode.mint requires at least 5 random bytes (40 bits)");
    }
    let bits = 0n;
    for (let i = 0; i < 5; i += 1) bits = (bits << 8n) | BigInt(randomBytes[i]!);
    let body = "";
    for (let shift = 35n; shift >= 0n; shift -= 5n) {
      body += CROCKFORD[Number((bits >> shift) & 31n)];
    }
    return new ClaimCode(`GL-${body}`);
  }
}
