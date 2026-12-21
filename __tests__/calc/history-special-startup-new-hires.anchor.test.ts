/**
 * 증여세 이력 불러오기 — 2016.1.1. 이후 창업자금 특례 이력의 「10명 이상 신규 고용」을 특례 행 토글로 옮긴다 (2026-12-22)
 *
 * 사전증여 창업자금 행 한도 검사(⑧·⑫ checkSpecialTreatmentLimitRule)는 2016.1.1. 이후 행의 신규 고용 표시
 * (PriorGift.startupNewHiresAtLeast10, 꺼져 있으면 낮은 한도 — 조특법 §30의5① 괄호)로 한도를 정한다. 그 이력이 엔진에 보낸
 * 표시(④ gift-api: startup일 때 form 값)를 옮기지 않으면 10명 이상 고용으로 50억을 넘게 특례를 받은 이력이 꺼진 토글로 들어와
 * ⑧·⑫에 막힌다(막다른 길). 이력은 운영 경로로 만든다 — 폼 → ④ → POST /api/calc/gift → 응답 result.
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

const cash = (v: number): EstateItem =>
  ({ id: "c", category: "cash", name: "창업자금", marketValue: v, isSpecialTreatmentAsset: true }) as EstateItem;

const startupForm = (giftDate: string, value: number, hires: boolean): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  specialTreatment: "startup",
  startupInvestmentCompleted: true,
  startupNewHiresAtLeast10: hires,
  specialTreatmentDoneeAge: "35",
  specialTreatmentDonorAge: "65",
  giftItems: [cash(value)],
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

describe("이력 → 사전증여 창업자금 행 10명 이상 신규 고용", () => {
  it("2023 창업 80억 · 10명 이상 고용 이력(엔진 한도 100억 — 특례 80억 전부) → 특례 행 토글 켜짐 · ⑧·⑫ 한도 통과", async () => {
    const rec = await historyRecord("h80", startupForm("2023-06-01", 80 * EOK, true));
    expect((rec.resultData as unknown as GiftTaxResult).specialStreamEligibleValue).toBe(80 * EOK);
    const rows = await giftModeRows(startupForm("2023-06-01", 80 * EOK, true));
    const special = rows.find((r) => r.specialTreatmentType === "startup")!;
    expect(special.startupNewHiresAtLeast10).toBe(true);
    expect(giftPriorSpecialLimitIssue(rows, rows.indexOf(special))).toBeNull();
    // 옮기지 않으면(꺼짐 = 50억) 막히는 행이다 — 이 테스트가 막다른 길을 지킨다
    expect(giftPriorSpecialLimitIssue([{ ...special, startupNewHiresAtLeast10: undefined }], 0)).toContain(
      "10명 이상 신규 고용 표시 없음 기준",
    );
  });

  it("고용 꺼진 이력 → 특례 행도 꺼짐(키 없음)", async () => {
    const rows = await giftModeRows(startupForm("2023-06-01", 40 * EOK, false));
    expect(rows.find((r) => r.specialTreatmentType)).not.toHaveProperty("startupNewHiresAtLeast10");
  });

  it("2016.1.1. 전 이력(한도가 고용과 무관) → 옮기지 않는다", async () => {
    const rows = await giftModeRows(startupForm("2015-06-01", 20 * EOK, true));
    expect(rows.find((r) => r.specialTreatmentType)).not.toHaveProperty("startupNewHiresAtLeast10");
  });

  it("상속 모드로 불러와도 같은 토글 · 상속 ⑧·⑫ 한도 통과", async () => {
    const { candidates } = filterInheritancePriorGiftCandidates(
      [await historyRecord("hi", startupForm("2023-06-01", 80 * EOK, true))],
      "2026-06-01",
      [],
    );
    const rows = candidateToPriorGifts(candidates[0], { forInheritance: true });
    const i = rows.findIndex((r) => r.specialTreatmentType === "startup");
    expect(rows[i].startupNewHiresAtLeast10).toBe(true);
    expect(checkSpecialTreatmentLimitRule(rows.map((r) => ({ ...r, doneeId: "c1" })), i)).toBeNull();
  });
});
