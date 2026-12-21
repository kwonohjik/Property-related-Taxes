/**
 * 사전증여 특례 행 한도 초과 — ⑧·⑫ 같은 술어로 차단 (RO2612 확인 필요 2 · 사용자 결정 2-1 ①)
 *
 * 법령(2026-12-09 KoreanLaw MCP 원문):
 *   - 조특법 §30의5①(현행) 「…창업자금[증여세 과세가액 50억원(창업을 통하여 10명 이상을 신규 고용한 경우에는 100억원)을
 *     한도로 하며…]」 · 후단 「창업자금을 2회 이상 증여받거나 부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을
 *     합산하여 적용한다」.
 *   - 조특법 §30의6①(현행) 「…가업자산상당액에 대한 증여세 과세가액(다음 각 호의 구분에 따른 금액을 한도로 한다)…」
 *     1호 300억원·2호 400억원·3호 600억원. 증여일 시행본 한도는 연혁표(special-treatment-eras.ts).
 *   한도를 넘는 부분은 특례가 아니라 일반 증여다(재산세과-1066, 2009.12.21. — 조사 verdict 인용, 본문 재확인은 하지 않음).
 *
 * 판정: 같은 수증자·같은 유형 특례 증여를 증여일 순으로 더한 금액 > 그 회차 증여일 구간 한도
 *   (창업 2016.1.1. 이후 — 그 행의 「10명 이상 신규 고용」(PriorGift.startupNewHiresAtLeast10) 한도, 꺼져 있으면 낮은 한도
 *   (2026-12-22 — 그 전에는 가장 큰 한도로 검사해 두 한도 사이를 막지 않았다). 가업 2023.1.1. 이후 — 그 행의 「부모 가업
 *   영위기간」(PriorGift.familyBusinessYears) 한도, 비우면 10년 300억(사용자 결정 2026-12-21), 10년 미만은 특례 없음으로 차단).
 * 수정 전(origin/master 36eed82c4): 아래 차단 사례가 모두 ⑧ null·⑫ 통과 — 넘는 부분까지 특례(§13 기간 무관 가산·§24 3호
 *   제외·§28② 배제)로 계산됐다.
 */
import { describe, expect, it } from "vitest";

import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { checkSpecialTreatmentLimitRule } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentMaxLimit } from "@/lib/calc/special-treatment-era-rule";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type Kind = "startup" | "family_business";
const EOK = 100_000_000;

describe("가장 큰 한도 — 연혁표", () => {
  it.each([
    ["startup", "2010-06-01", 30 * EOK],
    ["startup", "2016-06-01", 50 * EOK],
    ["startup", "2023-06-01", 100 * EOK],
    ["family_business", "2012-06-01", 30 * EOK],
    ["family_business", "2016-06-01", 100 * EOK],
    ["family_business", "2023-06-01", 600 * EOK],
  ] as [Kind, string, number][])("%s %s → %d", (kind, date, limit) => {
    expect(specialTreatmentMaxLimit(kind, date)).toBe(limit);
  });
});

// ── 상속 ─────────────────────────────────────────────
const cash = (v: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: v });
const child = { id: "c1", name: "자녀", relation: "child", residentNumber: "6001011234567" } as Heir;
const child2 = { id: "c2", name: "자녀2", relation: "child", residentNumber: "6201011234567" } as Heir;
const heirGift = (giftDate: string, giftAmount: number, kind: Kind, doneeId = "c1", extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId,
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxPaid: 0,
  specialTreatmentType: kind,
  ...extra,
});
const years = (n: number): Partial<PriorGift> => ({ familyBusinessYears: n });
const hires: Partial<PriorGift> = { startupNewHiresAtLeast10: true };
const input = (gifts: PriorGift[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: [cash(3_000_000_000)],
    heirs: [child, child2],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [child, child2], deathDate: "2026-01-01" },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const zodIssuesInh = (i: InheritanceTaxInput) => {
  const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
  return z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
};

// [설명, 사전증여, 차단 회차(없으면 null)]
const INH: [string, PriorGift[], number | null][] = [
  ["가업 2012 50억 — 한도 30억 초과", [heirGift("2012-06-01", 50 * EOK, "family_business")], 0],
  // 2026-12-22 — 2016.1.1. 이후 창업자금 행은 그 행 「10명 이상 신규 고용」 한도(§30의5① 괄호). 수정 전: 고용 꺼진 아래 차단 2건 통과(가장 큰 한도로만 검사)
  ["창업 2016 40억 · 고용 꺼짐 — 30억 초과", [heirGift("2016-06-01", 40 * EOK, "startup")], 0],
  ["창업 2016 40억 · 10명 이상 신규 고용 — 50억 안 통과", [heirGift("2016-06-01", 40 * EOK, "startup", "c1", hires)], null],
  ["창업 2023 50억+1 · 고용 꺼짐 — 50억 초과", [heirGift("2023-06-01", 50 * EOK + 1, "startup")], 0],
  ["창업 2023 50억 · 고용 꺼짐 — 50억과 같으면 통과", [heirGift("2023-06-01", 50 * EOK, "startup")], null],
  ["창업 2023 100억 · 10명 이상 신규 고용 — 통과", [heirGift("2023-06-01", 100 * EOK, "startup", "c1", hires)], null],
  ["창업 2023 100억+1 · 10명 이상 신규 고용 — 100억 초과", [heirGift("2023-06-01", 100 * EOK + 1, "startup", "c1", hires)], 0],
  ["창업 2015 30억 · 고용 켜짐 — 2016 전은 고용을 보지 않는다(한도 30억)", [heirGift("2015-06-01", 30 * EOK, "startup", "c1", hires)], null],
  ["창업 2015 30억+1 · 고용 켜짐 — 2016 전 한도 30억 초과", [heirGift("2015-06-01", 30 * EOK + 1, "startup", "c1", hires)], 0],
  [
    "창업 2016 25억(고용) + 2023 60억(고용 꺼짐) — 2회차 누적 85억 > 2023 낮은 한도 50억",
    [heirGift("2016-06-01", 25 * EOK, "startup", "c1", hires), heirGift("2023-06-01", 60 * EOK, "startup")],
    1,
  ],
  [
    "창업 2016 25억(고용) + 2023 60억(고용) — 누적 85억 ≤ 100억 통과",
    [heirGift("2016-06-01", 25 * EOK, "startup", "c1", hires), heirGift("2023-06-01", 60 * EOK, "startup", "c1", hires)],
    null,
  ],
  ["가업 2023 500억 · 영위 30년 — 600억 이하 통과", [heirGift("2023-06-01", 500 * EOK, "family_business", "c1", years(30))], null],
  // 2026-12-21 — 2023.1.1. 이후 가업승계 행은 그 행 영위기간 한도(§30의6① 각 호). 수정 전: 아래 차단 3건 모두 통과(600억으로만 검사)
  ["가업 2023 500억 · 영위기간 빈칸 — 10년 기준 300억 초과", [heirGift("2023-06-01", 500 * EOK, "family_business")], 0],
  ["가업 2023 300억 · 영위기간 빈칸 — 300억과 같으면 통과", [heirGift("2023-06-01", 300 * EOK, "family_business")], null],
  ["가업 2024 400억 · 영위 20년 — 통과", [heirGift("2024-06-01", 400 * EOK, "family_business", "c1", years(20))], null],
  ["가업 2024 400억+1 · 영위 29년 — 400억 초과", [heirGift("2024-06-01", 400 * EOK + 1, "family_business", "c1", years(29))], 0],
  ["가업 2022 50억 · 영위 5년 — 2023 전은 영위기간을 보지 않는다(한도 100억)", [heirGift("2022-06-01", 50 * EOK, "family_business", "c1", years(5))], null],
  ["창업 2010 30억 — 한도와 같으면 통과", [heirGift("2010-06-01", 30 * EOK, "startup")], null],
  [
    "가업 2012 30억 + 2013 20억 — 2회차 누적 50억 초과",
    [heirGift("2012-06-01", 30 * EOK, "family_business"), heirGift("2013-06-01", 20 * EOK, "family_business")],
    1,
  ],
  [
    "가업 2012 30억 + 2016 70억 — 2016 한도 100억 안",
    [heirGift("2012-06-01", 30 * EOK, "family_business"), heirGift("2016-06-01", 70 * EOK, "family_business")],
    null,
  ],
  [
    "가업 2012 50억 + 2016 10억 — 1회차에서 이미 초과",
    [heirGift("2012-06-01", 50 * EOK, "family_business"), heirGift("2016-06-01", 10 * EOK, "family_business")],
    0,
  ],
  [
    "다른 수증자는 더하지 않는다 — 창업 2012 30억(c1) + 2013 20억(c2)",
    [heirGift("2012-06-01", 30 * EOK, "startup"), heirGift("2013-06-01", 20 * EOK, "startup", "c2")],
    null,
  ],
  [
    "입력 순서가 아니라 증여일 순 — 2013 20억을 먼저 입력해도 2013 회차가 초과",
    [heirGift("2013-06-01", 20 * EOK, "startup"), heirGift("2012-06-01", 30 * EOK, "startup")],
    0,
  ],
];

describe("상속 사전증여 — ⑧ validateInheritanceTaxInput = ⑫ preGiftsWithin10Years·creditInput.priorGifts", () => {
  it.each(INH)("%s", (_d, gifts, blockedAt) => {
    const i = input(gifts);
    if (blockedAt === null) {
      expect(validateInheritanceTaxInput(i) ?? "").not.toContain("한도를 넘는 부분은 일반 증여");
      expect(zodIssuesInh(i).map((x) => x.message).join()).not.toContain("한도를 넘는 부분은 일반 증여");
      return;
    }
    const msg = checkSpecialTreatmentLimitRule(gifts, blockedAt)!;
    expect(msg).toContain("「일반 증여」 행으로 나눠 입력하세요");
    expect(validateInheritanceTaxInput(i)).toBe(`사전증여 ${blockedAt + 1}: ${msg}`);
    const issues = zodIssuesInh(i);
    expect(issues).toContainEqual({ path: `preGiftsWithin10Years.${blockedAt}.specialTreatmentType`, message: msg });
    expect(issues).toContainEqual({ path: `creditInput.priorGifts.${blockedAt}.specialTreatmentType`, message: msg });
  });

  it("2023 이후 가업 행 문구 — 영위기간 기준과 칸 안내를 보여 준다", () => {
    const blank = checkSpecialTreatmentLimitRule([heirGift("2023-06-01", 500 * EOK, "family_business")], 0)!;
    expect(blank).toContain("이 증여일의 한도 300억원(영위기간을 비워 10년 기준)");
    expect(blank).toContain("「부모 가업 영위기간」을 그 증여일 기준으로 입력하세요");
    expect(blank).toContain("20년 이상 400억원 · 30년 이상 600억원");
    const y25 = checkSpecialTreatmentLimitRule([heirGift("2023-06-01", 500 * EOK, "family_business", "c1", years(25))], 0)!;
    expect(y25).toContain("이 증여일의 한도 400억원(영위기간 25년 기준)");
    expect(y25).toContain("맞는지 확인하세요");
    expect(y25).toContain("30년 이상 600억원");
    expect(y25).not.toContain("20년 이상 400억원");
    const y30 = checkSpecialTreatmentLimitRule([heirGift("2023-06-01", 700 * EOK, "family_business", "c1", years(30))], 0)!;
    expect(y30).toContain("600억원(영위기간 30년 기준)");
    expect(y30).not.toContain("부모 가업 영위기간");
  });

  // 수증자 2명 이상은 과세표준 직접 입력 검사가 먼저 막으므로(전체 ⑧ 문구가 다르다) 한도 술어만 본다
  it("1인 의제 — 한도는 검사하는 행(뒤 증여)의 영위기간: c1 200억(30년) + c2 200억(빈칸) 차단 · c2 20년이면 통과", () => {
    const a = heirGift("2023-06-01", 200 * EOK, "family_business", "c1", years(30));
    const blank = checkSpecialTreatmentLimitRule([a, heirGift("2024-06-01", 200 * EOK, "family_business", "c2")], 1)!;
    expect(blank).toContain("40,000,000,000원으로, 이 증여일의 한도 300억원(영위기간을 비워 10년 기준)");
    expect(blank).toContain("1인이 모두 받은 것으로");
    expect(checkSpecialTreatmentLimitRule([a, heirGift("2024-06-01", 200 * EOK, "family_business", "c2", years(20))], 1)).toBeNull();
    expect(checkSpecialTreatmentLimitRule([a, heirGift("2024-06-01", 200 * EOK, "family_business", "c2")], 0)).toBeNull();
  });

  it("같은 날 같은 수증자 행의 영위기간이 다르면 입력 순서와 관계없이 가장 작은 한도로 막힌다(C 250억·30년 + D 100억·빈칸)", () => {
    const c = heirGift("2023-06-01", 250 * EOK, "family_business", "c1", years(30));
    const d = heirGift("2023-06-01", 100 * EOK, "family_business");
    // 수정 전(행마다 자기 한도): [C, D]는 D가 막히고 [D, C]는 둘 다 통과
    for (const rows of [[c, d], [d, c]]) {
      const msgs = rows.map((_, i) => checkSpecialTreatmentLimitRule(rows, i));
      expect(msgs[0]).toBeNull();
      expect(msgs[1]).toContain("35,000,000,000원");
      expect(msgs[1]).toContain("300억원");
    }
    // 뒤 행이 30년(C)이면 한도 기준이 앞 빈칸 행(D)임을 문구로 알린다
    const m = checkSpecialTreatmentLimitRule([d, c], 1)!;
    expect(m).toContain("같은 날 사전증여 1의 영위기간을 비워 10년 기준");
    expect(m).toContain("영위기간」이 서로 달라 가장 작은 한도로 검사합니다");
    // 영위기간이 같으면 종전과 같다(둘 다 30년 → 600억 안)
    expect(checkSpecialTreatmentLimitRule([c, { ...d, familyBusinessYears: 30 }], 1)).toBeNull();
  });

  it("2023 이후 가업 행 영위 10년 미만 — 특례 없음 문구로 ⑧ = ⑫ 차단(금액과 무관)", () => {
    const gifts = [heirGift("2023-06-01", 10 * EOK, "family_business", "c1", years(9))];
    const msg = checkSpecialTreatmentLimitRule(gifts, 0)!;
    expect(msg).toContain("10년 이상 계속하여 경영한 가업에만 적용");
    expect(msg).toContain("영위기간 9년");
    expect(validateInheritanceTaxInput(input(gifts))).toBe(`사전증여 1: ${msg}`);
    const issues = zodIssuesInh(input(gifts));
    expect(issues).toContainEqual({ path: "preGiftsWithin10Years.0.specialTreatmentType", message: msg });
    expect(issues).toContainEqual({ path: "creditInput.priorGifts.0.specialTreatmentType", message: msg });
  });

  it("⑫ Zod는 영위기간을 지우지 않는다 — 영위 20년 400억 통과(지우면 10년 기준으로 막힌다)", () => {
    const i = input([heirGift("2023-06-01", 400 * EOK, "family_business", "c1", years(20))]);
    const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
    expect(z.success).toBe(true);
    if (z.success) expect((z.data.preGiftsWithin10Years as PriorGift[])[0].familyBusinessYears).toBe(20);
  });

  it("문구는 증여일 시행본의 가장 큰 한도와 누적 금액을 보여 준다", () => {
    const m = checkSpecialTreatmentLimitRule([heirGift("2012-06-01", 50 * EOK, "family_business")], 0)!;
    expect(m).toContain("조특법 §30의6①");
    expect(m).toContain("5,000,000,000원");
    expect(m).toContain("30억원");
    const s = checkSpecialTreatmentLimitRule([heirGift("2016-06-01", 60 * EOK, "startup", "c1", hires)], 0)!;
    expect(s).toContain("조특법 §30의5①");
    expect(s).toContain("이 증여일의 한도 50억원(10명 이상 신규 고용 기준)");
    expect(s).not.toContain("을 켜세요");
  });

  it("2016 이후 창업 행 문구 — 고용 꺼짐이면 낮은 한도 기준과 토글 안내", () => {
    const off = checkSpecialTreatmentLimitRule([heirGift("2023-06-01", 60 * EOK, "startup")], 0)!;
    expect(off).toContain("6,000,000,000원으로, 이 증여일의 한도 50억원(10명 이상 신규 고용 표시 없음 기준)");
    expect(off).toContain("이 행의 「10명 이상 신규 고용」을 켜세요(조특법 §30의5① — 한도 100억원)");
    const pre = checkSpecialTreatmentLimitRule([heirGift("2012-06-01", 40 * EOK, "startup")], 0)!;
    expect(pre).toContain("이 증여일의 한도 30억원을 넘습니다");
    expect(pre).not.toContain("신규 고용");
  });

  it("같은 날 같은 수증자 창업 행의 고용 표시가 다르면 입력 순서와 관계없이 낮은 한도로 막힌다(E 40억·고용 + F 20억·꺼짐)", () => {
    const e = heirGift("2023-06-01", 40 * EOK, "startup", "c1", hires);
    const f = heirGift("2023-06-01", 20 * EOK, "startup");
    for (const rows of [[e, f], [f, e]]) {
      const msgs = rows.map((_, i) => checkSpecialTreatmentLimitRule(rows, i));
      expect(msgs[0]).toBeNull();
      expect(msgs[1]).toContain("6,000,000,000원");
      expect(msgs[1]).toContain("50억원");
    }
    const m = checkSpecialTreatmentLimitRule([f, e], 1)!;
    expect(m).toContain("같은 날 사전증여 1의 10명 이상 신규 고용 표시 없음 기준");
    expect(m).toContain("「10명 이상 신규 고용」 표시가 서로 달라 가장 작은 한도로 검사합니다");
    expect(checkSpecialTreatmentLimitRule([e, { ...f, ...hires }], 1)).toBeNull();
  });

  it("⑫ Zod는 신규 고용 표시를 지우지 않는다 — 2023 창업 80억·고용 통과(지우면 50억으로 막힌다)", () => {
    const i = input([heirGift("2023-06-01", 80 * EOK, "startup", "c1", hires)]);
    const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));
    expect(z.success).toBe(true);
    if (z.success) expect((z.data.preGiftsWithin10Years as PriorGift[])[0].startupNewHiresAtLeast10).toBe(true);
    expect(validateInheritanceTaxInput(i) ?? "").not.toContain("한도를 넘는 부분은 일반 증여");
  });
});

// 증여세 계산기 사전증여 행에는 이 차단을 걸지 않는다 — 사용자 결정 2-1 ①의 범위는 상속 사전증여 특례 행이다
// (증여세 계산기 사전증여 행까지 막을지는 확인 필요).
