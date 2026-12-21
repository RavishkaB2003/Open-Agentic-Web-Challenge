import type { IReservationRepository } from "../../ports/repositories.ts";
import type { IClock, IPinHasher } from "../../ports/runtime-ports.ts";
import type { PickupReservationAggregate } from "../../../domain/entities/pickup-reservation-aggregate.ts";
import { PharmacistAuthMissingError, PinInvalidError } from "../../../domain/errors/domain-error.ts";
import { PinVerificationPolicy } from "../../../domain/policies/pin-verification-policy.ts";

export class PinLockoutService {
  private readonly reservationRepo: IReservationRepository;
  private readonly pinHasher: IPinHasher;
  private readonly pinPolicy: PinVerificationPolicy;
  private readonly clock: IClock;

  constructor(deps: { reservationRepo: IReservationRepository; pinHasher: IPinHasher; clock: IClock; pinPolicy?: PinVerificationPolicy }) {
    this.reservationRepo = deps.reservationRepo;
    this.pinHasher = deps.pinHasher;
    this.clock = deps.clock;
    this.pinPolicy = deps.pinPolicy ?? new PinVerificationPolicy();
  }

  async verifyPinOrThrow(aggregate: PickupReservationAggregate, pin: string, callerIpHmac: string, now = this.clock.now()): Promise<void> {
    this.pinPolicy.assertNotLockedOut(aggregate, callerIpHmac, now);
    const valid = await this.pinHasher.verifyPin(pin, aggregate.props.pinSaltHex, aggregate.props.pinHashHex);
    if (valid) return;
    const outcome = await this.reservationRepo.recordFailedPinAttemptNonTx(aggregate.props.claimCode.fullCode, callerIpHmac, now);
    if (!outcome) throw new PinInvalidError("Pickup PIN is invalid");
    throw this.pinPolicy.evaluatePostAttemptOutcome(outcome, now);
  }

  async resetLockoutByOperator(aggregate: PickupReservationAggregate, operatorVerified: boolean, now = this.clock.now()): Promise<void> {
    if (!operatorVerified) throw new PharmacistAuthMissingError("Verified X-Pharmacist-Token is required to unlock PIN lockout");
    await this.reservationRepo.resetPinLockoutNonTx(aggregate.props.claimCode.fullCode, now);
  }
}
