import { randomUUID } from "node:crypto";

export function createStubCareBasketReceipt() {
  return {
    reservationCode: "GL-7K4M9P2X",
    maskedCode: "GL-****2X",
    boardEntryId: randomUUID(),
    clientAttemptId: randomUUID(),
    pharmacyId: "greenleaf-001",
    status: "RESERVED",
    counterInitials: "AB",
    lineItems: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 3, dispensingFeeCents: 400, lineTotalCents: 490 }],
    lockedTotalCents: 490,
    version: 1,
    createdAt: "2026-05-01T12:00:00.000Z",
    expiresAt: "2026-05-02T12:00:00.000Z",
  };
}
