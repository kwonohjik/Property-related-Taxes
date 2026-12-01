/**
 * 사전증여 수증자 파생 헬퍼 — anchor (A1·A2)
 *
 * Plan/Design: inheritance-prior-gift-donee-redesign
 */

import { describe, it, expect } from "vitest";
import {
  deriveDoneeRelationFromHeir,
  deriveBeneficiaryTypeFromHeir,
  deriveIsHeirFromHeir,
  isNonHeirRelation,
} from "@/lib/calc/prior-gift-donee-derive";
import type { Heir, HeirRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

function makeHeir(relation: HeirRelation, overrides: Partial<Heir> = {}): Heir {
  return { id: "h1", relation, ...overrides };
}

describe("A1 — deriveDoneeRelationFromHeir (Heir.relation → DonorRelation)", () => {
  it("spouse → spouse", () => {
    expect(deriveDoneeRelationFromHeir("spouse")).toBe("spouse");
  });
  it("child → lineal_descendant", () => {
    expect(deriveDoneeRelationFromHeir("child")).toBe("lineal_descendant");
  });
  it("lineal_ascendant → lineal_ascendant_adult", () => {
    expect(deriveDoneeRelationFromHeir("lineal_ascendant")).toBe("lineal_ascendant_adult");
  });
  it("sibling → other_relative", () => {
    expect(deriveDoneeRelationFromHeir("sibling")).toBe("other_relative");
  });
  it("other → other_relative", () => {
    expect(deriveDoneeRelationFromHeir("other")).toBe("other_relative");
  });
  it("legatee → undefined (§53 공제 대상 아님)", () => {
    expect(deriveDoneeRelationFromHeir("legatee")).toBeUndefined();
  });
  it("corporate → undefined", () => {
    expect(deriveDoneeRelationFromHeir("corporate")).toBeUndefined();
  });
});

describe("A2 — deriveBeneficiaryTypeFromHeir (Heir → beneficiaryType, isHeir 일관)", () => {
  it("corporate (isForProfit 미설정) → corporate (영리법인 기본)", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("corporate"))).toBe("corporate");
  });
  it("corporate + isForProfit=true → corporate (영리법인)", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("corporate", { isForProfit: true }))).toBe("corporate");
  });
  it("corporate + isForProfit=false → legatee (비영리법인 §3의2② 미적용) [phase2]", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("corporate", { isForProfit: false }))).toBe("legatee");
  });
  it("legatee → legatee", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("legatee"))).toBe("legatee");
  });
  it("spouse → heir", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("spouse"))).toBe("heir");
  });
  it("child → heir", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("child"))).toBe("heir");
  });
  it("sibling → heir", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("sibling"))).toBe("heir");
  });
  // ★ K 정정: isHeir prop과 분류 일관. 단 자녀·직계존속 isHeir=false는 상속포기자 = 상속인(상증법 §2 4호,
  //   2026-12-01) → heir(10년). 「기타」 isHeir=false(며느리 등)만 legatee.
  it("child + isHeir=false(상속포기) → heir (§2 4호 · §13①1호 10년)", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("child", { isHeir: false }))).toBe("heir");
  });
  it("other + isHeir=false(며느리 등) → legatee (cutoff·분류 일관)", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("other", { isHeir: false }))).toBe("legatee");
  });
  it("spouse + isHeir=true → heir", () => {
    expect(deriveBeneficiaryTypeFromHeir(makeHeir("spouse", { isHeir: true }))).toBe("heir");
  });
});

describe("deriveIsHeirFromHeir / isNonHeirRelation — 일관성 보조", () => {
  it("isNonHeirRelation: legatee·corporate true, 그 외 false", () => {
    expect(isNonHeirRelation("legatee")).toBe(true);
    expect(isNonHeirRelation("corporate")).toBe(true);
    expect(isNonHeirRelation("spouse")).toBe(false);
    expect(isNonHeirRelation("child")).toBe(false);
  });
  it("deriveIsHeirFromHeir: isHeir prop 우선", () => {
    expect(deriveIsHeirFromHeir(makeHeir("child"))).toBe(true);
    expect(deriveIsHeirFromHeir(makeHeir("legatee"))).toBe(false);
    expect(deriveIsHeirFromHeir(makeHeir("other", { isHeir: false }))).toBe(false);
    expect(deriveIsHeirFromHeir(makeHeir("legatee", { isHeir: true }))).toBe(true);
    // 상속포기자(자녀·직계존속 isHeir=false)는 예외 — 상속인(§2 4호)
    expect(deriveIsHeirFromHeir(makeHeir("child", { isHeir: false }))).toBe(true);
    expect(deriveIsHeirFromHeir(makeHeir("lineal_ascendant", { isHeir: false }))).toBe(true);
  });
  // beneficiaryType ↔ isHeir 항상 일관 (모순 방지 — 6차 검토 K)
  it("beneficiaryType·isHeir 일관: other+isHeir=false → 둘 다 비상속인 / child+isHeir=false(포기) → 둘 다 상속인", () => {
    const other = makeHeir("other", { isHeir: false });
    expect(deriveIsHeirFromHeir(other)).toBe(false);
    expect(deriveBeneficiaryTypeFromHeir(other)).toBe("legatee");
    const renounced = makeHeir("child", { isHeir: false });
    expect(deriveIsHeirFromHeir(renounced)).toBe(true);
    expect(deriveBeneficiaryTypeFromHeir(renounced)).toBe("heir");
  });
});
