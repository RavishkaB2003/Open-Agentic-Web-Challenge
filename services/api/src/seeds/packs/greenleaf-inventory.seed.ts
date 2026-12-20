export interface GreenLeafStockSeed {
  readonly rxcui: string;
  readonly initialAvailableUnits: number;
}

export const GREENLEAF_PHARMACY_ID = "greenleaf-001" as const;

export const GREENLEAF_INVENTORY_SEEDS: ReadonlyArray<GreenLeafStockSeed> = [
  { rxcui: "861007", initialAvailableUnits: 600 },
  { rxcui: "310488", initialAvailableUnits: 240 },
  { rxcui: "1545664", initialAvailableUnits: 180 },
  { rxcui: "1488569", initialAvailableUnits: 180 },
  { rxcui: "2709603", initialAvailableUnits: 180 },
  { rxcui: "617310", initialAvailableUnits: 360 },
  { rxcui: "314076", initialAvailableUnits: 450 },
  { rxcui: "197361", initialAvailableUnits: 420 },
  { rxcui: "979492", initialAvailableUnits: 330 },
  { rxcui: "200032", initialAvailableUnits: 240 },
  { rxcui: "866436", initialAvailableUnits: 270 },
  { rxcui: "859747", initialAvailableUnits: 210 },
  { rxcui: "1364447", initialAvailableUnits: 180 },
  { rxcui: "309362", initialAvailableUnits: 180 },
  { rxcui: "200224", initialAvailableUnits: 270 },
  { rxcui: "1014678", initialAvailableUnits: 300 },
  { rxcui: "997420", initialAvailableUnits: 240 },
  { rxcui: "198145", initialAvailableUnits: 240 },
  { rxcui: "1091839", initialAvailableUnits: 180 },
  { rxcui: "892246", initialAvailableUnits: 300 },
  { rxcui: "198051", initialAvailableUnits: 360 },
  { rxcui: "310429", initialAvailableUnits: 240 },
  { rxcui: "308191", initialAvailableUnits: 240 },
];
