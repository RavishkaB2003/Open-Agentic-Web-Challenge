import type { PickupReservationAggregate } from "../entities/pickup-reservation-aggregate.ts";
import { DomainError, PinInvalidError, PinLockedOutError } from "../errors/domain-error.ts";

export interface PinAttemptOutcome {
  ipFailedAttempts: number;
  ipLockedUntil: Date | null;
  globalFailedAttempts: number;
  globalLockedUntil: Date | null;
}

export class PinVerificationPolicy {
  readonly maxIpFailures = 5;
  readonly ipLockoutMs = 15 * 60 * 1000;
  readonly maxGlobalFailures = 20;
  readonly maxLockoutEntries = 100;

  assertNotLockedOut(aggregate: PickupReservationAggregate, callerIpHmac: string, now: Date): void {
    const p = aggregate.props;
    if (p.globalFailedPinCount >= this.maxGlobalFailures || (p.pinGlobalLockedUntil && p.pinGlobalLockedUntil.getTime() > now.getTime())) {
      throw new PinLockedOutError("PIN verification locked pending pharmacist override", 900);
    }
    const ipEntry = p.pinLockoutsByIp.find((e) => e.callerIpHmac === callerIpHmac);
    if (ipEntry?.lockedUntil && ipEntry.lockedUntil.getTime() > now.getTime()) {
      const retrySec = Math.max(1, Math.ceil((ipEntry.lockedUntil.getTime() - now.getTime()) / 1000));
      throw new PinLockedOutError("Too many failed PIN attempts from this network", retrySec);
    }
  }

  evaluatePostAttemptOutcome(outcome: PinAttemptOutcome, now: Date): DomainError {
    if (outcome.globalFailedAttempts >= this.maxGlobalFailures || (outcome.globalLockedUntil && outcome.globalLockedUntil.getTime() > now.getTime())) {
      return new PinLockedOutError("PIN verification locked pending pharmacist override", 900);
    }
    if (outcome.ipLockedUntil && outcome.ipLockedUntil.getTime() > now.getTime()) {
      const retrySec = Math.max(1, Math.ceil((outcome.ipLockedUntil.getTime() - now.getTime()) / 1000));
      return new PinLockedOutError("Too many failed PIN attempts from this network", retrySec);
    }
    return new PinInvalidError("Pickup PIN is invalid");
  }
}
