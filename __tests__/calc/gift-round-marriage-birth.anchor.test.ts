/**
 * 증여세 합산 신고 — 앞 회차 §53의2 혼인·출산 공제 재차감의 UI 쪽 14지점 anchor (별지 제10호서식 부표 3 ⑨).
 *
 * ⑧(`validateStep`) ↔ ⑫(`giftTaxInputSchema`) 격자 · ④ 0 보존 왕복 · 이력 불러오기 운반 · 칸 값 → 엔진 세액.
 * 엔진 쪽 anchor는 `__tests__/tax-engine/inheritance-gift/gift-prior-marriage-birth-reapply.anchor.test.ts`.
 * 케이스 번호(C1·C2·C7·R1)는 설계 케이스 매트릭스(design-53-2-reapply)와 같다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { roundMarriageBirthShouldClear } from "@/lib/calc/gift-round-marriage-birth";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const MISSING = "그 회차에서 공제받은 혼인·출산 증여재산공제액을 입력하세요";

const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v }) as EstateItem;
const prior = (giftDate: string, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate, isHeir: false, giftAmount: 1.5 * EOK, giftTaxBase: 0, computedTax: 0, giftTaxPaid: 0, donor: "father", ...extra,
});
const form = (priorGifts: PriorGift[], extra: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", giftItems: [cash(1 * EOK)], priorGifts, priorUsedDeduction: "0", ...extra,
});

type Issue = { path: string; message: string };
function layers(f: FormState) {
  const v8 = [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z: Issue[] = parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  return { v8, z, input, parsed };
}
const rowIssues = (z: Issue[]) => z.filter((i) => i.path.endsWith("roundMarriageBirthDeduction"));

describe("⑧ ↔ ⑫ — 합산 대상 행의 칸: 공란 차단 · 0 통과", () => {
  it("C1 칸 1억(누계 1억) → ⑧·⑫ 통과 · 과세표준 100,000,000 · 산출 10,000,000", () => {
    const f = form([prior("2024-03-01", { roundMarriageBirthDeduction: EOK })], { priorUsedMarriageBirthDeduction: "100,000,000" });
    const { v8, z, input } = layers(f);
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    const r = calcGiftTax(input);
    expect([r.taxBase, r.computedTax]).toEqual([100_000_000, 10_000_000]);
  });

  it("C2 칸 0 → 통과(그 회차에 공제 없음) · 과세표준 200,000,000 · 산출 30,000,000", () => {
    const f = form([prior("2024-03-01", { roundMarriageBirthDeduction: 0 })]);
    const { v8, z, input } = layers(f);
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    const r = calcGiftTax(input);
    expect([r.taxBase, r.computedTax]).toEqual([200_000_000, 30_000_000]);
  });

  it("공란 → ⑧ 「사전증여 1: …」 · ⑫ roundMarriageBirthDeduction 경로 — 같은 문구", () => {
    const { v8, z } = layers(form([prior("2024-03-01")]));
    expect(v8).toMatch(new RegExp(`^사전증여 1: ${MISSING}`));
    expect(rowIssues(z)).toHaveLength(1);
    expect(rowIssues(z)[0].path).toBe("priorGiftsWithin10Years.0.roundMarriageBirthDeduction");
    expect(v8).toBe(`사전증여 1: ${rowIssues(z)[0].message}`);
  });

  it.each([
    ["모(증여자 부와 §47② 동일인 그룹)", prior("2024-03-01", { donor: "mother" }), true],
    ["이번 증여일 2025-06-01 기준 10년 밖(2014-05-31)", prior("2014-05-31"), false],
    ["2024.1.1. 전(2023-12-31)", prior("2023-12-31"), false],
    ["특례 행", prior("2024-03-01", { specialTreatmentType: "startup", giftAmount: 3 * EOK, priorSpecialTaxPaid: 0, giftTaxBase: undefined, computedTax: undefined }), false],
    ["증여자 사망(이번 증여일 전)", prior("2024-03-01", { donorDeceasedDate: "2025-01-01" }), false],
    ["배우자 증여자(합산 그룹 다름·직계존속 아님)", prior("2024-03-01", { donor: "spouse" }), false],
  ] as const)("%s — 공란이면 %s 차단", (_label, row, blocked) => {
    const { v8, z } = layers(form([row], { priorUsedDeduction: "0" }));
    const mine = v8?.includes(MISSING) ?? false;
    expect(mine).toBe(blocked);
    expect(rowIssues(z).length > 0).toBe(blocked);
  });

  it("④ 왕복 — 0은 undefined로 뭉개지 않고 JSON을 건너 ⑫ 출력에도 남는다 · 양수도 strip되지 않는다", () => {
    for (const v of [0, 70_000_000]) {
      const f = form([prior("2024-03-01", { roundMarriageBirthDeduction: v })], { priorUsedMarriageBirthDeduction: "70,000,000" });
      const { input, parsed } = layers(f);
      expect(input.priorGiftsWithin10Years?.[0].roundMarriageBirthDeduction).toBe(v);
      expect(JSON.parse(JSON.stringify(input)).priorGiftsWithin10Years[0].roundMarriageBirthDeduction).toBe(v);
      expect(parsed.success && parsed.data.priorGiftsWithin10Years?.[0].roundMarriageBirthDeduction).toBe(v);
    }
  });
});

describe("⑧ ↔ ⑫ — 칸 > 0 이면 안 되는 행", () => {
  it.each([
    ["2024.1.1. 전 증여일", prior("2023-12-31", { roundMarriageBirthDeduction: 10_000_000 }), "2024.1.1. 전 증여"],
    ["배우자 증여자", prior("2024-03-01", { donor: "spouse", roundMarriageBirthDeduction: 10_000_000 }), "직계존속"],
    ["특례 행", prior("2024-03-01", { specialTreatmentType: "startup", giftAmount: 3 * EOK, priorSpecialTaxPaid: 0, giftTaxBase: undefined, computedTax: undefined, roundMarriageBirthDeduction: 10_000_000 }), "특례"],
    ["§71 감면농지 회차", prior("2024-03-01", { farmlandReductionApplied: true, farmlandReductionAmount: 1_000_000, roundMarriageBirthDeduction: 10_000_000 }), "확인 필요"],
  ] as const)("%s → ⑧·⑫ 같은 문구로 차단", (_label, row, fragment) => {
    const { v8, z } = layers(form([row], { priorUsedMarriageBirthDeduction: "10,000,000" }));
    expect(rowIssues(z)).toHaveLength(1);
    expect(rowIssues(z)[0].message).toContain(fragment);
    expect(v8).toBe(`사전증여 1: ${rowIssues(z)[0].message}`);
  });

  it("칸 0은 같은 행에서도 막지 않는다(0은 「공제 없음」)", () => {
    const { v8, z } = layers(form([prior("2023-12-31", { roundMarriageBirthDeduction: 0 })]));
    expect(v8).toBeNull();
    expect(rowIssues(z)).toEqual([]);
  });
});

describe("⑧ ↔ ⑫ — 3단계 누계 규칙(이미 공제받은 혼인·출산 공제액)", () => {
  const rowMb = (v: number, date = "2024-03-01", extra: Partial<PriorGift> = {}) => prior(date, { roundMarriageBirthDeduction: v, ...extra });
  const cumIssues = (z: Issue[]) => z.filter((i) => i.path === "deductionInput.priorUsedMarriageBirthDeduction");

  it("C7 이번 혼인 요청 > 0 + 누계 < 행 합 → 차단(⑧ = ⑫ 문구)", () => {
    const f = form([rowMb(5_000_000 * 10)], { marriageExemption: "50,000,000", priorUsedMarriageBirthDeduction: "" });
    const { v8, z } = layers(f);
    expect(cumIssues(z)).toHaveLength(1);
    expect(v8).toBe(cumIssues(z)[0].message);
  });

  it("C7 누계 = 행 합이면 통과 · 요청 0이면 누계가 작아도 이 규칙은 걸지 않는다", () => {
    const ok = layers(form([rowMb(50_000_000)], { marriageExemption: "50,000,000", priorUsedMarriageBirthDeduction: "50,000,000" }));
    expect(ok.v8).toBeNull();
    expect(cumIssues(ok.z)).toEqual([]);
    const noRequest = layers(form([rowMb(50_000_000)], { priorUsedMarriageBirthDeduction: "" }));
    expect(cumIssues(noRequest.z)).toEqual([]);
  });

  it("다른 증여자·10년 밖 행도 합에 든다(평생 통산) — 10년 밖 행 7천만 + 누계 3천만 → 차단", () => {
    const f = form([rowMb(70_000_000, "2024-01-02", { donor: "mother" })], {
      giftDate: "2034-03-02",
      marriageExemption: "10,000,000",
      priorUsedMarriageBirthDeduction: "30,000,000",
    });
    const { z, v8 } = layers(f);
    expect(cumIssues(z)).toHaveLength(1);
    expect(v8).toBe(cumIssues(z)[0].message);
  });

  it("행 합 > 1억 → 요청과 무관하게 차단", () => {
    const f = form([rowMb(70_000_000), rowMb(70_000_000, "2024-09-01")], { priorUsedMarriageBirthDeduction: "140,000,000" });
    const { z, v8 } = layers(f);
    expect(cumIssues(z)).toHaveLength(1);
    expect(cumIssues(z)[0].message).toContain("통산 한도 1억원");
    expect(v8).toBe(cumIssues(z)[0].message);
  });
});

describe("이력 불러오기 — 증여 모드 후보에 그 회차 혼인·출산 공제를 0도 포함해 운반", () => {
  function rec(id: string, f: FormState): CalculationRecord {
    return {
      id, taxType: "gift", clientId: null,
      inputData: JSON.parse(JSON.stringify(f)),
      resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(f)))),
      createdAt: "2026-01-01T00:00:00Z", title: id,
    } as unknown as CalculationRecord;
  }
  const hist = (date: string, donor: GiftDonorRelation, items: EstateItem[], extra: Partial<FormState> = {}): FormState =>
    ({ ...INITIAL_FORM, giftDate: date, donor, donorRelation: "lineal_ascendant_adult", giftItems: items, priorGifts: [], priorUsedDeduction: "0", ...extra }) as FormState;
  const rows = (records: CalculationRecord[], date: string, donor: GiftDonorRelation, id: string): PriorGift[] => {
    const { candidates, warnings } = filterPriorGiftCandidates(records, date, null, [], donor);
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`후보 없음 ${id} ${JSON.stringify(warnings)}`);
    return candidateToPriorGifts(c);
  };

  it("혼인 5천 이력 → 칸 5천 · 공제 없는 이력 → 칸 0(공란 아님) · 2024.1.1. 전 이력 → 칸 없음", () => {
    const withMb = rec("mb", hist("2024-03-01", "father", [cash(1 * EOK)], { marriageExemption: "50,000,000" }));
    const noMb = rec("none", hist("2024-04-01", "father", [cash(1 * EOK)]));
    const old = rec("old", hist("2023-06-01", "father", [cash(1 * EOK)]));
    const all = [withMb, noMb, old];
    expect(rows(all, "2025-06-01", "father", "mb")[0].roundMarriageBirthDeduction).toBe(50_000_000);
    expect(rows(all, "2025-06-01", "father", "none")[0].roundMarriageBirthDeduction).toBe(0);
    expect(rows(all, "2025-06-01", "father", "old")[0].roundMarriageBirthDeduction).toBeUndefined();
  });

  it("R1 합계가 가액으로 잘린 이력 — 이력 자동값 = 그 회차 실제 몫(1천만), 앞 회차 재차감은 그 몫이 아니다", () => {
    const first = rec("r1", hist("2024-03-01", "father", [cash(1 * EOK)], { marriageExemption: "50,000,000" }));
    const firstRows = rows([first], "2024-09-01", "father", "r1");
    expect(firstRows[0].roundMarriageBirthDeduction).toBe(50_000_000);
    const second = rec(
      "r2",
      hist("2024-09-01", "father", [cash(0.1 * EOK)], {
        birthExemption: "50,000,000",
        priorGifts: firstRows,
        priorUsedMarriageBirthDeduction: "50,000,000",
      }),
    );
    expect(rows([second], "2025-06-01", "father", "r2")[0].roundMarriageBirthDeduction).toBe(10_000_000);
  });

  it("후보를 그대로 불러온 뒤 ⑧·⑫ 통과(칸 공란 차단에 걸리지 않는다)", () => {
    const first = rec("c1", hist("2024-03-01", "father", [cash(1.5 * EOK)], { marriageExemption: "100,000,000" }));
    const priorRows = rows([first], "2025-06-01", "father", "c1");
    const { v8, z, input } = layers(form(priorRows, { priorUsedMarriageBirthDeduction: "100,000,000" }));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    const r = calcGiftTax(input);
    expect([r.taxBase, r.computedTax]).toEqual([100_000_000, 10_000_000]);
  });
});

describe("값 정리 판정(편집기 onChange 공용 술어)", () => {
  const base = { giftDate: "2025-06-01", donor: "father", roundMarriageBirthDeduction: 0 } as const;
  it.each([
    ["값 없음", { roundMarriageBirthDeduction: undefined }, false],
    ["적격(부·2025)", {}, false],
    ["증여일 입력 중(ISO 아님)", { giftDate: "2025-0" }, false],
    ["증여일 2023", { giftDate: "2023-06-01" }, true],
    ["증여자 배우자", { donor: "spouse" }, true],
    ["증여자 미선택", { donor: undefined }, false],
    ["특례 행", { specialTreatmentType: "startup" }, true],
  ] as const)("%s → 비움 %s", (_l, patch, clear) => {
    expect(roundMarriageBirthShouldClear({ ...base, ...patch } as Parameters<typeof roundMarriageBirthShouldClear>[0])).toBe(clear);
  });
});
