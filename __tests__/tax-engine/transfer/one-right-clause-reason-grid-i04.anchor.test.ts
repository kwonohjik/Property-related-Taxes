/**
 * I-04 — §89①4호 목 판정과 미성립 사유는 `evaluateOneRightExemptionGates` 한 곳에서 나온다.
 * 격자 전 칸에서 「목이 없다 ⇔ 탈락이 1건 이상」이고, `resolveOneRightExemptionClause`는 같은 값이다.
 */
import { describe, it, expect } from "vitest";
import {
  evaluateOneRightExemptionGates,
  resolveOneRightExemptionClause,
  type OneRightExemptionFacts,
} from "@/lib/tax-engine/one-right-clause-gates";

type Input = Parameters<typeof evaluateOneRightExemptionGates>[1];
const D = (s: string) => new Date(s);

describe("I-04 §89①4호 결론 ↔ 탈락 목록", () => {
  it("clause === undefined ⇔ failures.length > 0", () => {
    const seen = new Set<string>();
    const bad: unknown[] = [];
    for (const approved of [true, false, undefined]) for (const oneHouse of [true, false]) for (const rights of [1, 2])
    for (const nonResident of [true, false]) for (const houses of [0, 1, 2]) for (const transfer of ["2005-06-01", "2026-06-01"])
    for (const acq of [undefined, "2015-01-01", "2025-01-01"]) for (const landOnly of [true, false]) {
      const facts = {
        exemptionEligibleAtApproval: approved,
        originalAssetType: landOnly ? "land" : "housing",
        otherHouseAcquisitionDate: acq ? D(acq) : undefined,
      } as OneRightExemptionFacts;
      const input = {
        isOneHousehold: oneHouse,
        householdRightCount: rights,
        householdNoPresaleRightsConfirmed: true,
        transferorNonResidentAtTransfer: nonResident,
        householdHousingCount: houses,
        transferDate: D(transfer),
      } as unknown as Input;
      const { clause, failures } = evaluateOneRightExemptionGates(facts, input);
      if ((clause === undefined) !== failures.length > 0 || resolveOneRightExemptionClause(facts, input) !== clause) {
        bad.push({ facts, input, clause, failures });
      }
      seen.add(String(clause));
    }
    expect(bad).toEqual([]);
    expect([...seen]).toEqual(expect.arrayContaining(["ga", "na", "undefined"]));
  });
});
