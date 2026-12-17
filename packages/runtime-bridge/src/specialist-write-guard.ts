export type ActionEffectKind = "read" | "write" | "irreversible";

export type GuardCheckResult =
  | { ok: true }
  | { ok: false; errorCode: "SPECIALIST_WRITE_FORBIDDEN"; message: string };

export class SpecialistWriteGuard {
  private readonly frontAgentName: string;

  constructor(frontAgentName: string) {
    if (typeof frontAgentName !== "string" || !frontAgentName.trim()) {
      throw new Error("frontAgentName must be a non-empty string");
    }
    this.frontAgentName = frontAgentName.trim();
  }

  checkWriteAllowed(actionName: string, effect: ActionEffectKind, invocationAgentName: unknown): GuardCheckResult {
    if (effect === "read") return { ok: true };
    if (typeof invocationAgentName !== "string" || invocationAgentName !== this.frontAgentName) {
      return {
        ok: false,
        errorCode: "SPECIALIST_WRITE_FORBIDDEN",
        message: `Agent "${typeof invocationAgentName === "string" ? invocationAgentName : "unknown"}" cannot invoke ${effect} action "${actionName}". Only "${this.frontAgentName}" may mutate state.`,
      };
    }
    return { ok: true };
  }
}
