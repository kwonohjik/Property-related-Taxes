/**
 * 사전증여 수증자 파생 헬퍼 — anchor (A1·A2)
 *
 * Plan/Design: inheritance-prior-gift-donee-redesign
 */

import { describe, it, expect } from "vitest";
import {
  deriveDoneeRelationFromHeir,
  deriveBeneficiaryTypeFromHeir as deriveBeneficiaryType,
  deriveIsHeirFromHeir as deriveIsHeir,
  isNonHeirRelation,
} from "@/lib/calc/prior-gift-donee-derive";
import type { Heir, HeirRelation } from "@/lib/tax-engine/types/inheritance-gift.types";


/** 상속인 목록을 따로 주지 않으면 그 사람 혼자인 목록으로 본다 */
const deriveIsHeirFromHeir = (h: Heir, heirs: Heir[] = [h]) => deriveIsHeir(h, heirs);
const deriveBeneficiaryTypeFromHeir = (h: Heir, heirs: Heir[] = [h]) => deriveBeneficiaryType(h, heirs);
function makeHeir(relation: HeirRelation, overrides: Partial<Heir> = {}): Heir {
  return { id: "h1", relation, ...overrides };
}

describe("A1 — deriveDoneeRelationFromHeir (Heir → DonorRelation, 피상속인 관점)", () => {
  it("spouse → spouse", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("spouse"))).toBe("spouse");
  });
  it("child → lineal_descendant", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("child"))).toBe("lineal_descendant");
  });
  it("lineal_ascendant → lineal_ascendant_adult", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("lineal_ascendant"))).toBe("lineal_ascendant_adult");
  });
  it("sibling → other_relative", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("sibling"))).toBe("other_relative");
  });
  it("other → other_relative", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("other"))).toBe("other_relative");
  });
  it("legatee 관계 미입력 → undefined (⑧·⑫가 막는다)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee"))).toBeUndefined();
  });
  it("corporate → undefined", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("corporate"))).toBeUndefined();
  });
});

// §53은 증여자·수증자 관계만 묻는다 — 수유자 여부는 요건이 아니다(사용자 결정 2026-12-16)
describe("A1b — 수유자·대습 손자녀의 §53 관계", () => {
  it("세대생략 수유자(손자녀) → lineal_descendant(§53 2호)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { isGenerationSkipBeneficiary: true }))).toBe("lineal_descendant");
  });
  it("세대생략 ON이면 관계 칸 값이 남아 있어도 무시", () => {
    expect(
      deriveDoneeRelationFromHeir(makeHeir("legatee", { isGenerationSkipBeneficiary: true, legateeKinship: "none" })),
    ).toBe("lineal_descendant");
  });
  it("수유자 직계존속 → lineal_ascendant_adult(수증자 관점 §53 3호)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { legateeKinship: "lineal_ascendant" }))).toBe(
      "lineal_ascendant_adult",
    );
  });
  it("수유자 계부·계모 → lineal_ascendant_adult(§53 3호 괄호 — 수증자와 혼인 중인 배우자의 직계비속)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { legateeKinship: "stepparent" }))).toBe("lineal_ascendant_adult");
  });
  it("수유자 의붓자녀 → lineal_descendant(§53 2호 괄호 — 수증자의 직계존속과 혼인 중인 배우자)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { legateeKinship: "stepchild" }))).toBe("lineal_descendant");
  });
  it("수유자 기타 친족 → other_relative(§53 4호)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { legateeKinship: "other_relative" }))).toBe("other_relative");
  });
  it("수유자 친족 아님 → none(공제 없음)", () => {
    expect(deriveDoneeRelationFromHeir(makeHeir("legatee", { legateeKinship: "none" }))).toBe("none");
  });
  it("대습상속 손자녀(자녀를 갈음한 직계비속) → lineal_descendant(§53 2호 — 종전 other_relative 1천만)", () => {
    expect(
      deriveDoneeRelationFromHeir(makeHeir("other", { substituteRole: "descendant", substituteForRelation: "child" })),
    ).toBe("lineal_descendant");
  });
  it("대습 조카(형제를 갈음한 직계비속) → other_relative", () => {
    expect(
      deriveDoneeRelationFromHeir(makeHeir("other", { substituteRole: "descendant", substituteForRelation: "sibling" })),
    ).toBe("other_relative");
  });
  it("대습 배우자(며느리 등) → other_relative", () => {
    expect(
      deriveDoneeRelationFromHeir(makeHeir("other", { substituteRole: "spouse", substituteForRelation: "child" })),
    ).toBe("other_relative");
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
