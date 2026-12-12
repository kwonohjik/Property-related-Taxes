/**
 * anchor(⑤⑧) — 위기 취득 특례 취득 경위 배제(집행기준 104-0-10)의 「증여받을 당시 증여자와 같은 세대」 3택 노출 술어와 ⑧ 필수 검증.
 *
 * 한 술어(`giftCrisisOriginAsked`)를 ⑤ 위젯 · ⑧ 판정 메뉴(`validateStep3`) · ⑧ 계산기(`validateAssetEntry`)가 같이 쓴다 — 격자는 술어를 직접 전수하고,
 * 두 ⑧ 입구는 같은 칸에서 같은 결론(차단/통과)을 내는지 대조한다.
 *
 * 격자: 취득일 {2009-03-15 · 2009-03-16 · 2012-12-31 · 2013-01-01} × 계속 같은 세대 {예 · 아니오 · 재결합 · 미답} × 증여자 사망 {아니오 · 예}
 * 노출 = 창 안 AND (계속 같은 세대 ≠ 예 OR 사망). 취득 원인이 증여가 아니거나 주택이 아니면 항상 미노출.
 */
import { describe, it, expect } from "vitest";
import { giftCrisisOriginAsked, giftCrisisOriginErrors } from "@/lib/calc/gift-household-payload";
import { validateStep3 } from "@/lib/calc/one-house-exemption-validate-step3";
import { validateAssetEntry } from "@/lib/calc/transfer-tax-validate-asset";
import { collectWithFields } from "@/lib/calc/transfer-tax-validate-field";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const DATES = [
  { date: "2009-03-15", inWindow: false },
  { date: "2009-03-16", inWindow: true },
  { date: "2012-12-31", inWindow: true },
  { date: "2013-01-01", inWindow: false },
] as const;
const SAME: AssetForm["giftSameHousehold"][] = ["yes", "no", "rejoined", ""];

const gift = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "gift",
    acquisitionDate: "2010-06-01",
    donorAcquisitionDate: "2000-01-01",
    giftDonorRelation: "lineal",
    giftSameHousehold: "no",
    giftDonorDeceased: false,
    // 계산기 ⑧이 증여 세대 질문에 닿기 전의 필수 칸(소재지·증여 신고가액)
    addressJibun: "서울특별시 마포구 공덕동 1",
    fixedAcquisitionPrice: "100000000",
    ...over,
  }) as AssetForm;

describe("[노출 술어] giftCrisisOriginAsked — 창 경계 × 계속 같은 세대 × 사망 격자", () => {
  for (const { date, inWindow } of DATES) {
    for (const sh of SAME) {
      for (const deceased of [false, true]) {
        const expected = inWindow && (sh !== "yes" || deceased);
        it(`취득일 ${date} · 계속 같은 세대 ${sh || "미답"} · 사망 ${deceased} → ${expected ? "묻는다" : "묻지 않는다"}`, () => {
          expect(giftCrisisOriginAsked(gift({ acquisitionDate: date, giftSameHousehold: sh, giftDonorDeceased: deceased }))).toBe(expected);
        });
      }
    }
  }

  it("증여가 아니거나 주택이 아니거나 취득일이 비면 묻지 않는다(부정 짝)", () => {
    expect(giftCrisisOriginAsked(gift({ acquisitionCause: "purchase" }))).toBe(false);
    expect(giftCrisisOriginAsked(gift({ acquisitionCause: "inheritance" }))).toBe(false);
    expect(giftCrisisOriginAsked(gift({ acquisitionCause: "carryover_gift" }))).toBe(false);
    expect(giftCrisisOriginAsked(gift({ assetKind: "land" }))).toBe(false);
    expect(giftCrisisOriginAsked(gift({ acquisitionDate: "" }))).toBe(false);
    expect(giftCrisisOriginAsked(undefined)).toBe(false);
  });
});

describe("[⑧ 술어] giftCrisisOriginErrors — 열려 있고 미답이면 막고, 세 답(모름 포함)은 통과", () => {
  it("열린 상태 미답 → 1건 · 같은 세대·별도·모름 → 0건", () => {
    expect(giftCrisisOriginErrors(gift({ giftDonorHouseholdAtGift: "" }))).toEqual([
      expect.objectContaining({ field: "giftDonorHouseholdAtGift" }),
    ]);
    for (const v of ["same", "separate", "unknown"] as const) expect(giftCrisisOriginErrors(gift({ giftDonorHouseholdAtGift: v }))).toEqual([]);
  });
  it("닫힌 상태(「계속 같은 세대 = 예」 · 창 밖)는 미답이어도 막지 않는다 — 화면에 없는 질문을 요구하지 않는다", () => {
    expect(giftCrisisOriginErrors(gift({ giftSameHousehold: "yes" }))).toEqual([]);
    expect(giftCrisisOriginErrors(gift({ acquisitionDate: "2013-01-01" }))).toEqual([]);
    expect(giftCrisisOriginErrors(gift({ acquisitionDate: "2009-03-15" }))).toEqual([]);
  });
  it("증여자 사망이면 「계속 같은 세대」가 예로 남아 있어도 이 칸이 유일한 답이라 묻는다", () => {
    expect(giftCrisisOriginErrors(gift({ giftSameHousehold: "yes", giftDonorDeceased: true })).length).toBe(1);
  });
});

describe("[⑧ 판정 메뉴] validateStep3 — 다주택 중과 메뉴만 막는다", () => {
  const form = (asset: AssetForm): OneHouseJudgmentFormData =>
    ({ ...createInitialOneHouseJudgmentForm(), assets: [asset], transferDate: "2026-06-01", contractTotalPrice: "900000000", isOneHousehold: true }) as unknown as OneHouseJudgmentFormData;
  const crisisErrors = (f: OneHouseJudgmentFormData, menu: "surcharge" | "one_house") =>
    validateStep3(f, menu).filter((e) => e.field === "giftDonorHouseholdAtGift");

  it("중과 메뉴 · 열린 상태 미답 → 차단 · 답하면 통과", () => {
    expect(crisisErrors(form(gift()), "surcharge").length).toBe(1);
    for (const v of ["same", "separate", "unknown"] as const) expect(crisisErrors(form(gift({ giftDonorHouseholdAtGift: v })), "surcharge")).toEqual([]);
  });
  it("1주택 메뉴는 이 특례를 읽지 않아 같은 입력도 막지 않는다(부정 짝)", () => {
    expect(crisisErrors(form(gift()), "one_house")).toEqual([]);
  });
});

describe("[⑧ 계산기] validateAssetEntry — 같은 칸에서 같은 결론", () => {
  const msg = (a: AssetForm) => {
    const f = { ...createDefaultTransferFormData(), assets: [a], transferDate: "2026-06-01" };
    return collectWithFields(() => validateAssetEntry(a, 0, f));
  };
  const hasCrisisBlock = (a: AssetForm) => {
    const r = msg(a);
    return r.result === null ? false : /증여받을 당시 증여자와 같은 세대/.test(r.result);
  };
  it("열린 상태 미답이면 차단하고, 답(모름 포함)이 있거나 칸이 닫히면 이 사유로는 막지 않는다", () => {
    expect(hasCrisisBlock(gift())).toBe(true);
    for (const v of ["same", "separate", "unknown"] as const) expect(hasCrisisBlock(gift({ giftDonorHouseholdAtGift: v }))).toBe(false);
    expect(hasCrisisBlock(gift({ acquisitionDate: "2013-01-01" }))).toBe(false);
  });
  it("두 입구 대조 — 같은 자산이면 판정 메뉴(중과)와 계산기가 같은 차단 여부를 낸다", () => {
    for (const { date } of DATES) {
      // 미답(「계속 같은 세대」 자체)은 제외 — 계산기 ⑧은 첫 오류만 돌려주고 판정 메뉴는 누적하므로 그 칸이 먼저 막는다. 배우자 관계라 「재결합」도 유효한 답이다.
      for (const sh of SAME.filter((v) => v !== "")) {
        const a = gift({ acquisitionDate: date, giftSameHousehold: sh, giftDonorRelation: "spouse" });
        const menu = validateStep3({ ...createInitialOneHouseJudgmentForm(), assets: [a], transferDate: "2026-06-01" } as unknown as OneHouseJudgmentFormData, "surcharge").some((e) => e.field === "giftDonorHouseholdAtGift");
        expect(hasCrisisBlock(a), `${date} sh=${sh || "미답"}`).toBe(menu);
      }
    }
  });
});
