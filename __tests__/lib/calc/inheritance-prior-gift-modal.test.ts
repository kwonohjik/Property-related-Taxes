/**
 * ANCHOR-M1~M4 — PR 1 상속세 모드 모달 활성화 (옵션 B 전수 조회).
 *
 * 계획서: docs/00-pm/inheritance-prior-gift-modal-activation.plan.md
 */

import { describe, it, expect } from "vitest";
import {
  filterInheritancePriorGiftCandidates,
  filterPriorGiftCandidates,
} from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";

function buildRecord(overrides: Partial<CalculationRecord>): CalculationRecord {
  return {
    id: "calc_default",
    userId: "user_1",
    taxType: "gift",
    title: "샘플 증여",
    clientId: null,
    createdAt: "2022-05-21T00:00:00Z",
    updatedAt: "2022-05-21T00:00:00Z",
    taxLawVersion: "2022-05-21",
    inputData: {
      giftDate: "2022-05-21",
      donor: "father",
      donorRelation: "lineal_descendant",
    },
    resultData: {
      result: {
        grossGiftValue: 500_000_000,
        exemptAmount: 0,
        taxBase: 450_000_000,
        computedTax: 80_000_000,
        finalTax: 75_000_000,
        additionalGenerationSkipSurcharge: 0,
      },
    },
    ...overrides,
  } as CalculationRecord;
}

describe("ANCHOR-M — 상속세 모드 후보 추출 (옵션 B 전수 조회)", () => {
  it("ANCHOR-M1: 10년 이내 모든 사전증여 후보 반환 (clientId 격리 없음)", () => {
    const records: CalculationRecord[] = [
      buildRecord({ id: "calc_1", clientId: null }),
      buildRecord({ id: "calc_2", clientId: "client_A" }),
      buildRecord({ id: "calc_3", clientId: "client_B" }),
    ];
    const { candidates } = filterInheritancePriorGiftCandidates(
      records,
      "2026-05-21",
      [],
    );
    // 옵션 B — clientId 무관 모두 노출
    expect(candidates.length).toBe(3);
  });

  it("ANCHOR-M2: excludeCalculationIds 차단", () => {
    const records = [
      buildRecord({ id: "calc_1" }),
      buildRecord({ id: "calc_2" }),
    ];
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      records,
      "2026-05-21",
      ["calc_1"],
    );
    expect(candidates.find((c) => c.calculationId === "calc_1")).toBeUndefined();
    expect(warnings.find((w) => w.reason === "excluded")).toBeDefined();
  });

  it("ANCHOR-M3: 10년 도과 cutoff (모달 검색 폭 최대)", () => {
    const records = [
      buildRecord({
        id: "calc_old",
        inputData: { giftDate: "2015-05-20", donor: "father" }, // 11년 전
      }),
    ];
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      records,
      "2026-05-21",
      [],
    );
    expect(candidates.length).toBe(0);
    expect(warnings.find((w) => w.reason === "exceed_10y")).toBeDefined();
  });

  it("ANCHOR-M4 (회귀): 증여세 모드 filterPriorGiftCandidates 무변화", () => {
    const records = [
      buildRecord({ id: "calc_1", clientId: null }),
      buildRecord({ id: "calc_2", clientId: "client_A" }),
    ];
    const { candidates } = filterPriorGiftCandidates(
      records,
      "2026-05-21",
      null, // 의뢰인 본인
      [],
    );
    // 증여세 모드 — clientId 격리 작동 (null인 calc_1만 통과)
    expect(candidates.length).toBe(1);
    expect(candidates[0].calculationId).toBe("calc_1");
  });

  it("ANCHOR-M5: 미래 증여일 (sanity 차단)", () => {
    const records = [
      buildRecord({
        id: "calc_future",
        inputData: { giftDate: "2027-01-01", donor: "father" },
      }),
    ];
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      records,
      "2026-05-21",
      [],
    );
    expect(candidates.length).toBe(0);
    expect(warnings.find((w) => w.reason === "future_date")).toBeDefined();
  });
});

// ============================================================
// RO2612 별건 4 (2026-12-10, 사용자 결정 4-1 B안) — 피상속인 성별로 반대편 부모 이력 제외
//
// 상증법 §13①은 「피상속인이」 증여한 재산만 가산한다. 증여 이력의 donor(수증자 기준 부·모)가 피상속인 성별과
// 반대(남성 피상속인 ↔ 모, 여성 피상속인 ↔ 부)이면 그 이력은 피상속인이 증여한 것일 수 없다 → 제외 목록(not_decedent_parent).
// 성별이 같다고 피상속인이라는 뜻은 아니고(다른 사람의 부일 수 있다), 조부모·배우자·형제 등은 관계 값만으로 판정할 수 없어
// 거르지 않는다. 성별 모름(주민등록번호 없음·읽을 수 없음) = 현행(거르지 않음) — 위 ANCHOR-M1(인자 없음)은 그대로 둔다.
// ============================================================

import { isOppositeParentOfDecedent } from "@/lib/calc/prior-gift-lookup";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const ALL_DONORS: GiftDonorRelation[] = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

function donorRecord(id: string, donor: GiftDonorRelation): CalculationRecord {
  return buildRecord({ id, title: id, inputData: { giftDate: "2022-05-21", donor, donorRelation: "lineal_ascendant_adult" } });
}

describe("RO2612 별건 4 — 피상속인 성별로 반대편 부모 이력 제외 (decedentGender)", () => {
  const GENDERS = ["male", "female", undefined] as const;

  // 8값 × 3 격자 — 제외되는 칸은 (male, mother)·(female, father) 둘뿐
  for (const gender of GENDERS) {
    for (const donor of ALL_DONORS) {
      const opposite = (gender === "male" && donor === "mother") || (gender === "female" && donor === "father");
      it(`성별 ${gender ?? "모름"} × 증여자 ${donor} → ${opposite ? "제외(not_decedent_parent)" : "후보"}`, () => {
        const { candidates, warnings } = filterInheritancePriorGiftCandidates(
          [donorRecord("r1", donor)],
          "2026-05-21",
          [],
          gender,
        );
        expect(isOppositeParentOfDecedent(donor, gender)).toBe(opposite);
        if (opposite) {
          expect(candidates).toHaveLength(0);
          expect(warnings.map((w) => w.reason)).toEqual(["not_decedent_parent"]);
        } else {
          expect(candidates.map((c) => c.calculationId)).toEqual(["r1"]);
          expect(warnings).toEqual([]);
        }
      });
    }
  }

  it("제외 사유 문구 — 근거(이력의 증여자 관계·주민등록번호상 성별)와 탈출 경로(직접 입력하기)", () => {
    const male = filterInheritancePriorGiftCandidates([donorRecord("모 이력", "mother")], "2026-05-21", [], "male");
    expect(male.warnings).toEqual([
      {
        calculationId: "모 이력",
        reason: "not_decedent_parent",
        message:
          "모 이력: 모 증여 이력 — 이력의 증여자 관계(모)가 피상속인 성별(주민등록번호상 남성)과 맞지 않아 제외했습니다. 실제로 피상속인이 증여했다면 「직접 입력하기」로 넣으세요.",
      },
    ]);
    const female = filterInheritancePriorGiftCandidates([donorRecord("부 이력", "father")], "2026-05-21", [], "female");
    expect(female.warnings[0].message).toBe(
      "부 이력: 부 증여 이력 — 이력의 증여자 관계(부)가 피상속인 성별(주민등록번호상 여성)과 맞지 않아 제외했습니다. 실제로 피상속인이 증여했다면 「직접 입력하기」로 넣으세요.",
    );
  });

  it("순서 — 반대편 부모 이력이라도 10년 초과·상속개시일 뒤면 그 사유가 먼저(필터 요약 건수에 넣지 않음)", () => {
    const old = buildRecord({ id: "rOld", title: "rOld", inputData: { giftDate: "2014-01-01", donor: "mother", donorRelation: "lineal_ascendant_adult" } });
    const late = buildRecord({ id: "rLate", title: "rLate", inputData: { giftDate: "2026-06-01", donor: "mother", donorRelation: "lineal_ascendant_adult" } });
    const { warnings } = filterInheritancePriorGiftCandidates([old, late], "2026-05-21", [], "male");
    expect(warnings.map((w) => [w.calculationId, w.reason])).toEqual([
      ["rOld", "exceed_10y"],
      ["rLate", "future_date"],
    ]);
  });

  it("남성 피상속인 — 부 이력은 후보에 남고 모 이력만 제외", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      [donorRecord("rF", "father"), donorRecord("rM", "mother")],
      "2026-05-21",
      [],
      "male",
    );
    expect(candidates.map((c) => c.calculationId)).toEqual(["rF"]);
    expect(warnings.map((w) => [w.calculationId, w.reason])).toEqual([["rM", "not_decedent_parent"]]);
  });

  it("순서 — 이미 추가된 반대편 부모 이력은 「이미 추가」(excluded) 사유를 유지한다 (성별 검사는 excluded 검사 뒤)", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      [donorRecord("rM", "mother")],
      "2026-05-21",
      ["rM"],
      "male",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings.map((w) => [w.calculationId, w.reason])).toEqual([["rM", "excluded"]]);
  });

  // 리뷰 지적(2026-12-10): 동시증여 이력은 주 건 donor로만 판정해 레코드째 제외된다. 그러면 후보 카드의
  // 「동시증여 추가 건은 옮기지 않습니다 — 직접 입력」 안내도 함께 사라져, 같은 날 피상속인이 직접 한 추가 건(§13① 가산 대상)을
  // 알릴 곳이 없어진다 → 제외 사유 문구에 같은 안내를 덧붙인다. 추가 건이 없는 이력의 문구는 위 verbatim 단언 그대로.
  const SIMULTANEOUS_TAIL =
    " 이 이력의 동시증여 추가 건은 옮기지 않습니다 — 피상속인이 증여한 추가 건이 있으면 「직접 입력하기」로 넣으세요.";

  function simultaneousRecord(id: string, mainDonor: GiftDonorRelation, subDonor: GiftDonorRelation): CalculationRecord {
    return buildRecord({
      id,
      title: id,
      inputData: {
        giftDate: "2022-03-01",
        donor: mainDonor,
        donorRelation: "lineal_ascendant_adult",
        simultaneousGiftForms: [{ donor: subDonor, donorRelation: "lineal_ascendant_adult" }],
      },
    });
  }

  it("동시증여 이력(주 건 모 + 추가 건 부) × 남성 피상속인 — 제외 문구에 추가 건 안내를 덧붙인다", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      [simultaneousRecord("SIM", "mother", "father")],
      "2025-06-01",
      [],
      "male",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings).toEqual([
      {
        calculationId: "SIM",
        reason: "not_decedent_parent",
        message:
          "SIM: 모 증여 이력 — 이력의 증여자 관계(모)가 피상속인 성별(주민등록번호상 남성)과 맞지 않아 제외했습니다. 실제로 피상속인이 증여했다면 「직접 입력하기」로 넣으세요." +
          SIMULTANEOUS_TAIL,
      },
    ]);
  });

  it("동시증여 이력(주 건 부 + 추가 건 모) × 여성 피상속인 — 같은 안내", () => {
    const { warnings } = filterInheritancePriorGiftCandidates(
      [simultaneousRecord("SIM", "father", "mother")],
      "2025-06-01",
      [],
      "female",
    );
    expect(warnings.map((w) => w.reason)).toEqual(["not_decedent_parent"]);
    expect(warnings[0].message.endsWith(SIMULTANEOUS_TAIL)).toBe(true);
  });

  it("동시증여 이력 × 성별 모름 — 현행대로 후보에 남고 카드 안내 플래그(hasSimultaneousGifts)를 유지", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(
      [simultaneousRecord("SIM", "mother", "father")],
      "2025-06-01",
      [],
    );
    expect(warnings).toEqual([]);
    expect(candidates.map((c) => [c.calculationId, c.hasSimultaneousGifts])).toEqual([["SIM", true]]);
  });
});
