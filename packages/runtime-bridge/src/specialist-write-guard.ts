export type ActionEffectKind = "read" | "write" | "irreversible";

export type GuardCheckResult =
  | { ok: true }
  | { ok: false; errorCode: "SPECIALIST_WRITE_FORBIDDEN"; message: string };

export class SpecialistWriteGuard {
  private readonly frontAgentName: string;

  constructor(frontAgentName: string) {
    if (!frontAgentName.trim()) throw new TypeError("frontAgentName must be non-empty");
    this.frontAgentName = frontAgentName.trim();
  }

  checkWriteAllowed(
    actionName: string,
    effect: ActionEffectKind,
    invocationAgentName: string
  ): GuardCheckResult {
    if (effect === "read") return { ok: true };
    const caller = invocationAgentName.trim();
    if (!caller || caller !== this.frontAgentName) {
      return {
        ok: false,
        errorCode: "SPECIALIST_WRITE_FORBIDDEN",
        message: `Agent "${caller || "unknown"}" is not permitted to run ${effect} action "${actionName}"`,
      };
    }
    return { ok: true };
  }
}
