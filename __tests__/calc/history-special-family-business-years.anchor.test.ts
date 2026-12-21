/**
 * 증여세 이력 불러오기 — 2023.1.1. 이후 가업승계 특례 이력의 「부모 가업 영위기간」을 특례 행 칸으로 옮긴다 (2026-12-21)
 *
 * 사전증여 가업승계 행 한도 검사(⑧·⑫ checkSpecialTreatmentLimitRule)는 2023.1.1. 이후 행의 영위기간(PriorGift.familyBusinessYears,
 * 비우면 10년 300억 — 사용자 결정)으로 한도를 정한다. 그 이력이 엔진에 보낸 영위기간(④ buildSpecialTreatmentFacts)을 옮기지 않으면
 * 영위 20년 이상으로 300억을 넘게 특례를 받은 이력이 빈칸(10년 기준)으로 들어와 ⑧·⑫에 막힌다(막다른 길).
 * 이력은 운영 경로로 만든다 — 폼 → ④ → POST /api/calc/gift → 응답 result(GiftTaxForm 자동 저장과 같은 모양).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { checkSpecialTreatmentLimitRule } from "@/lib/calc/special-treatment-era-rule";
import { giftPriorSpecialLimitIssue } from "@/lib/calc/special-treatment-era-rule";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;

const fbStock = (v: number): EstateItem =>
  ({
    id: "s",
    category: "unlisted_stock",
    name: "가업주식",
    marketValue: v,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: v },
    corporateTotalAssets: v,
    isSpecialTreatmentAsset: true,
  }) as EstateItem;

const fbForm = (giftDate: string, value: number, years: string): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: years,
  specialTreatmentDoneeAge: "35",
  specialTreatmentDonorAge: "65",
  giftItems: [fbStock(value)],
});

async function historyRecord(id: string, form: FormState): Promise<CalculationRecord> {
  const inputs = buildSimultaneousGiftInputs(form);
  const res = await GIFT(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(inputs[0]),
    }),
  );
  const json = await res.json();
  if (!json.success) throw new Error(JSON.stringify(json));
  return {
    id,
    taxType: "gift",
    clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(json.result as GiftTaxResult)),
    createdAt: "2026-01-01T00:00:00Z",
    title: id,
  } as unknown as CalculationRecord;
}

const giftModeRows = async (form: FormState) => {
  const { candidates } = filterPriorGiftCandidates([await historyRecord("h", form)], "2025-06-01", null, []);
  return candidateToPriorGifts(candidates[0]);
};

describe("이력 → 사전증여 가업승계 행 영위기간", () => {
  it("2023 가업 350억 · 영위 25년 이력(엔진 한도 400억 — 특례 350억 전부) → 특례 행 영위 25 · ⑧·⑫ 한도 통과", async () => {
    const rec = await historyRecord("h25", fbForm("2023-06-01", 350 * EOK, "25"));
    expect((rec.resultData as unknown as GiftTaxResult).specialStreamEligibleValue).toBe(350 * EOK);
    const rows = await giftModeRows(fbForm("2023-06-01", 350 * EOK, "25"));
    const special = rows.find((r) => r.specialTreatmentType === "family_business")!;
    expect(special.familyBusinessYears).toBe(25);
    expect(giftPriorSpecialLimitIssue(rows, rows.indexOf(special))).toBeNull();
    // 옮기지 않으면(빈칸 = 10년) 막히는 행이다 — 이 테스트가 막다른 길을 지킨다
    expect(giftPriorSpecialLimitIssue([{ ...special, familyBusinessYears: undefined }], 0)).toContain("영위기간을 비워 10년 기준");
  });

  it("소수 영위기간 25.7 → 완성된 햇수 25(⑫ int)", async () => {
    const rows = await giftModeRows(fbForm("2023-06-01", 350 * EOK, "25.7"));
    expect(rows.find((r) => r.specialTreatmentType)?.familyBusinessYears).toBe(25);
  });

  it("영위기간을 비운 이력 → 특례 행도 빈칸", async () => {
    const rows = await giftModeRows(fbForm("2024-06-01", 200 * EOK, ""));
    const special = rows.find((r) => r.specialTreatmentType)!;
    expect(special).not.toHaveProperty("familyBusinessYears");
  });

  it("2023.1.1. 전 이력(한도가 영위기간과 무관) → 옮기지 않는다", async () => {
    const rows = await giftModeRows(fbForm("2020-06-01", 50 * EOK, "30"));
    expect(rows.find((r) => r.specialTreatmentType)).not.toHaveProperty("familyBusinessYears");
  });

  it("상속 모드로 불러와도 같은 칸 · 상속 ⑧·⑫ 한도 통과", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates(
      [await historyRecord("hi", fbForm("2023-06-01", 350 * EOK, "25"))],
      "2026-06-01",
      [],
    );
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true });
    const i = rows.findIndex((r) => r.specialTreatmentType === "family_business");
    expect(rows[i].familyBusinessYears).toBe(25);
    expect(checkSpecialTreatmentLimitRule(rows.map((r) => ({ ...r, doneeId: "c1" })), i)).toBeNull();
  });
});
