import { DISPENSING_FEE_CENTS, QuoteRequestSchema, type PharmacyInventoryItemDto } from "@carebasket/contracts/pharmacy";
import type { IInventoryRepository } from "../../ports/repositories.ts";
import type { IClock } from "../../ports/runtime-ports.ts";
import type { PharmacyInventoryStock } from "../../../domain/entities/pharmacy-inventory-stock.ts";
import { ResourceNotFoundError } from "../../../domain/errors/domain-error.ts";
import { RxCui } from "../../../domain/value-objects/rx-cui.ts";

export const DEFAULT_PHARMACY_ID = "greenleaf-001" as const;

export function toInventoryItemDto(stock: PharmacyInventoryStock): PharmacyInventoryItemDto {
  const p = stock.props;
  return {
    pharmacyId: p.pharmacyId, rxcui: p.rxcui.value, displayName: p.displayName,
    availableUnits: p.availableUnits, reservedUnits: p.reservedUnits,
    unitNadacCents: p.unitNadacCents.cents, dispensingFeeCents: DISPENSING_FEE_CENTS,
    version: p.version, updatedAt: p.updatedAt.toISOString(),
  };
}

export interface PharmacyQuoteLine {
  rxcui: string; displayName: string; quantity: 30 | 60 | 90;
  unitNadacCents: number; dispensingFeeCents: typeof DISPENSING_FEE_CENTS;
  lineTotalCents: number; availableUnits: number; inStock: boolean; inventoryVersion: number;
}

export interface PharmacyQuoteResult {
  pharmacyId: string; quotedAt: string; totalCents: number; lines: PharmacyQuoteLine[];
}

export class PharmacyInventoryService {
  private readonly inventoryRepo: IInventoryRepository;
  private readonly clock: IClock;
  private readonly pharmacyId: string;

  constructor(deps: { inventoryRepo: IInventoryRepository; clock: IClock; pharmacyId?: string }) {
    this.inventoryRepo = deps.inventoryRepo;
    this.clock = deps.clock;
    this.pharmacyId = deps.pharmacyId ?? DEFAULT_PHARMACY_ID;
  }

  async listInventory(): Promise<{ pharmacyId: string; items: PharmacyInventoryItemDto[] }> {
    const stocks = await this.inventoryRepo.listAll(this.pharmacyId);
    return { pharmacyId: this.pharmacyId, items: stocks.map(toInventoryItemDto) };
  }

  async computeQuote(rawInput: unknown): Promise<PharmacyQuoteResult> {
    const parsed = QuoteRequestSchema.parse(rawInput);
    const sorted = RxCui.sortAndDeduplicateItems(parsed.items);
    const stocks = await this.inventoryRepo.findByRxcuis(this.pharmacyId, sorted.map((i) => i.rxcui));
    const byRxcui = new Map(stocks.map((s) => [s.props.rxcui.value, s]));
    let totalCents = 0;
    const lines: PharmacyQuoteLine[] = sorted.map((item) => {
      const stock = byRxcui.get(item.rxcui);
      if (!stock) throw new ResourceNotFoundError(`Medication RxCUI "${item.rxcui}" is not stocked at ${this.pharmacyId}`);
      const lineTotalCents = stock.computeLineTotalCents(item.quantity).cents;
      totalCents += lineTotalCents;
      return {
        rxcui: item.rxcui, displayName: stock.props.displayName, quantity: item.quantity,
        unitNadacCents: stock.props.unitNadacCents.cents, dispensingFeeCents: DISPENSING_FEE_CENTS,
        lineTotalCents, availableUnits: stock.props.availableUnits,
        inStock: stock.props.availableUnits >= item.quantity, inventoryVersion: stock.props.version,
      };
    });
    return { pharmacyId: this.pharmacyId, quotedAt: this.clock.now().toISOString(), totalCents, lines };
  }
}
