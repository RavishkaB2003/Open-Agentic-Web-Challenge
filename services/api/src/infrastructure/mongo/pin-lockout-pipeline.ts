import type { Collection, Document } from "mongodb";
import type { PinAttemptOutcome } from "../../domain/policies/pin-verification-policy.ts";

const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const GLOBAL_LOCK_SENTINEL = new Date("9999-12-31T23:59:59.000Z");

export function buildPinLockoutPipeline(callerIpHmac: string, now: Date): Document[] {
  const windowCutoff = new Date(now.getTime() - FIFTEEN_MIN_MS);
  const lockUntilTs = new Date(now.getTime() + FIFTEEN_MIN_MS);
  return [
    {
      $set: {
        _prevIpEntry: { $first: { $filter: { input: "$pinLockoutsByIp", as: "e", cond: { $eq: ["$$e.callerIpHmac", callerIpHmac] } } } },
        _otherEntries: {
          $filter: {
            input: "$pinLockoutsByIp", as: "e",
            cond: { $and: [{ $ne: ["$$e.callerIpHmac", callerIpHmac] }, { $or: [{ $gt: ["$$e.lockedUntil", now] }, { $gt: ["$$e.windowStartedAt", windowCutoff] }] }] },
          },
        },
        globalFailedPinAttempts: { $min: [20, { $add: ["$globalFailedPinAttempts", 1] }] },
      },
    },
    {
      $set: {
        _prevIsObj: { $eq: [{ $type: "$_prevIpEntry" }, "object"] },
        _prevIsLocked: { $and: [{ $eq: [{ $type: "$_prevIpEntry" }, "object"] }, { $ne: ["$_prevIpEntry.lockedUntil", null] }, { $gt: ["$_prevIpEntry.lockedUntil", now] }] },
        _prevInWindow: { $and: [{ $eq: [{ $type: "$_prevIpEntry" }, "object"] }, { $gt: ["$_prevIpEntry.windowStartedAt", windowCutoff] }] },
      },
    },
    {
      $set: {
        _nextFailuresForIp: { $cond: ["$_prevIsLocked", "$_prevIpEntry.failedAttempts", { $cond: ["$_prevInWindow", { $min: [5, { $add: ["$_prevIpEntry.failedAttempts", 1] }] }, 1] }] },
        _nextWindowStart: { $cond: [{ $or: ["$_prevIsLocked", "$_prevInWindow"] }, "$_prevIpEntry.windowStartedAt", now] },
        _nextLockedUntil: {
          $cond: [
            "$_prevIsLocked", "$_prevIpEntry.lockedUntil",
            { $cond: [{ $and: ["$_prevInWindow", { $gte: [{ $add: ["$_prevIpEntry.failedAttempts", 1] }, 5] }] }, lockUntilTs, null] },
          ],
        },
      },
    },
    {
      $set: {
        pinLockoutsByIp: {
          $slice: [
            { $concatArrays: ["$_otherEntries", [{ callerIpHmac, failedAttempts: "$_nextFailuresForIp", windowStartedAt: "$_nextWindowStart", lockedUntil: "$_nextLockedUntil" }]] },
            -100,
          ],
        },
        pinGlobalLockedUntil: { $cond: [{ $gte: ["$globalFailedPinAttempts", 20] }, GLOBAL_LOCK_SENTINEL, "$pinGlobalLockedUntil"] },
        updatedAt: now,
      },
    },
    { $unset: ["_prevIpEntry", "_otherEntries", "_prevIsObj", "_prevIsLocked", "_prevInWindow", "_nextFailuresForIp", "_nextWindowStart", "_nextLockedUntil"] },
  ];
}

export async function runPinLockoutPipeline(col: Collection<Document>, fullCode: string, callerIpHmac: string, attemptedAt: Date): Promise<PinAttemptOutcome | null> {
  const updated = await col.findOneAndUpdate(
    { reservationCode: fullCode },
    buildPinLockoutPipeline(callerIpHmac, attemptedAt),
    { returnDocument: "after", projection: { pinLockoutsByIp: 1, globalFailedPinAttempts: 1, pinGlobalLockedUntil: 1 } },
  );
  if (!updated) return null;
  const entries = (updated.pinLockoutsByIp ?? []) as Array<{ callerIpHmac: string; failedAttempts: number; lockedUntil: Date | null }>;
  const ipEntry = entries.find((e) => e.callerIpHmac === callerIpHmac);
  return {
    ipFailedAttempts: ipEntry?.failedAttempts ?? 0,
    ipLockedUntil: ipEntry?.lockedUntil ?? null,
    globalFailedAttempts: Number(updated.globalFailedPinAttempts ?? 0),
    globalLockedUntil: (updated.pinGlobalLockedUntil as Date | null) ?? null,
  };
}
