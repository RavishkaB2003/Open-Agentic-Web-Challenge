export type FplBracket =
  | "FPL_UNDER_135"
  | "FPL_135_150"
  | "FPL_150_250"
  | "FPL_250_400"
  | "FPL_OVER_400";

const FPL_BASE_USD = 15_650;
const FPL_INCREMENT_USD = 5_500;

export function computeFplBaselineUsd(householdSize: number): number {
  if (!Number.isInteger(householdSize) || householdSize < 1 || householdSize > 8) {
    throw new RangeError("householdSize must be an integer between 1 and 8");
  }
  return FPL_BASE_USD + (householdSize - 1) * FPL_INCREMENT_USD;
}

export function computeFplBracket(householdIncomeUsd: number, householdSize: number): FplBracket {
  if (!Number.isFinite(householdIncomeUsd) || householdIncomeUsd < 0) {
    throw new RangeError("householdIncomeUsd must be a finite non-negative number");
  }
  const fpl100 = computeFplBaselineUsd(householdSize);
  const pct = (householdIncomeUsd / fpl100) * 100;
  if (pct < 135) return "FPL_UNDER_135";
  if (pct < 150) return "FPL_135_150";
  if (pct < 250) return "FPL_150_250";
  if (pct < 400) return "FPL_250_400";
  return "FPL_OVER_400";
}
