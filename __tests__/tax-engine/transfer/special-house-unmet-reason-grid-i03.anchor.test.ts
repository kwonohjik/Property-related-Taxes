/**
 * I-03 — §155⑥⑦⑧을 선언했는데 과세면 「불성립 사유 · 기한 안내」 중 하나는 반드시 나온다.
 *
 * 판정(`qualifies*`)과 사유(`collect*Unmet`)가 `transfer-tax-special-house-gates.ts`의 같은 탈락 목록을 쓴다.
 * 이 격자는 그 목록 밖의 축(주택 수·보유기간·이미 빠진 행)까지 무사유 과세가 없는지 본다.
 */
import { describe, it, expect } from "vitest";
import { checkExemption } from "@/lib/tax-engine/transfer-tax-exemption";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { OneHouseJudgeInput } from "@/lib/tax-engine/one-house/types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";
import { RETURN_TO_FARM_OK } from "../../_helpers/rural-return-to-farm-facts";

const rules = parseRatesFromMap(makeMockRates()).oneHouseSpecialRules;
const D = (s: string) => new Date(s);

type Over = Partial<TransferTaxInput>;
const rural: Over[] = (["inherited", "farm_exit", "return_to_farm"] as const).flatMap((kind) =>
  [true, false].flatMap((isOutsideCapitalEupMyeon) =>
    [3, 6].flatMap((years) =>
      [false, true].flatMap((flag) =>
        [undefined, 500, 700].map((landAreaSqm) => ({
          ruralHouse: {
            ...(flag ? {} : RETURN_TO_FARM_OK),
            houseId: "x", kind, isOutsideCapitalEupMyeon,
            decedentResidenceYears: years, ownerResidenceYears: years, decedentSameHouseholdAtInheritance: flag,
            returnedToFarmExitHouse: flag, isHighPriceAtAcquisition: flag, wholeHouseholdMoved: !flag,
            landAreaSqm, acquisitionDate: landAreaSqm === 700 ? D("2015-03-01") : D("2024-01-01"),
          },
        })),
      ),
    ),
  ),
);
const unavoidable: Over[] = [undefined, "1168010100", "4711025000"].flatMap((regionCode) =>
  [undefined, "2020-01-01", "2025-01-01"].flatMap((resolved) =>
    [false, true].map((unresolvedAtTransfer) => ({
      unavoidableOutsideCapitalHouse: {
        houseId: "x", reason: "work" as const, regionCode, unresolvedAtTransfer,
        resolvedDate: resolved ? D(resolved) : undefined,
      },
    })),
  ),
);
const heritage: Over[] = [{ culturalHeritageHouse: true, culturalHeritageHouseId: "x" }];

describe.each([["⑥", heritage], ["⑦", rural], ["⑧", unavoidable]] as const)("I-03 §155%s 무사유 과세 없음", (_no, declared) => {
  it("과세 ⇒ 불성립 사유 또는 기한 안내", () => {
    const silent: unknown[] = [];
    let taxed = 0;
    let exempt = 0;
    for (const count of [1, 2, 3]) for (const excluded of [false, true]) for (const acq of ["2015-01-01", "2025-06-01"]) for (const d of declared) {
      const over: Over = {
        transferDate: D("2026-06-01"), acquisitionDate: D(acq), transferPrice: 900_000_000,
        householdHousingCount: count, knownHouseExclusionHouseIds: excluded ? ["x"] : [], ...d,
      };
      const r = checkExemption(baseTransferInput(over) as OneHouseJudgeInput, rules, D("2021-01-01"));
      if (r.isExempt) { exempt++; continue; }
      taxed++;
      if (r.unmetExceptions.length === 0 && r.pending.length === 0) silent.push(over);
    }
    expect(silent).toEqual([]);
    expect(taxed).toBeGreaterThan(0);
    expect(exempt).toBeGreaterThan(0);
  });
});
