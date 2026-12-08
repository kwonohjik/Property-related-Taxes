/**
 * 증여세 가산세·분납 서식별 산정 — 서식별로 나눌 수 없는 입력의 3중 차단 (⑧ · ⑩ · 엔진)
 *
 * 사용자 결정(2026-12-08): 일반분 + 합산배제·명의신탁·특례분이 함께 있을 때 과소신고 기신고세액·부정행위분,
 * 납부지연 미납세액·납부기한·납부일, 분납 희망액은 서식별로 나눌 수 없다 → ⑧에서 차단하고 같은 조건을
 * API Zod에서도 거부한다(UI 통과 ↔ API 거부 모순 금지). 자동 안분 없음.
 *
 * 격자: 병존 × {과소신고 · 납부지연 · 분납 희망액 · 기한후신고+기한이 다른 건} → ⑧ 차단 = Zod 거부 = 엔진 거부,
 *       허용 입력(기한 내·무신고·기한후신고·최대 분납)과 병존이 아닌 쌍둥이는 세 층 모두 통과.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const MSG = "서식(신고)별로 나눠 계산하세요";

const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem => ({
  id,
  category: "cash",
  name: id,
  marketValue: v,
  ...extra,
});
const ordinary = cash("n", 500_000_000);
const aggExcl = cash("x", 650_000_000, { isAggregationExcludedGift: true });
const deemedProfit = cash("d", 650_000_000, {
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "deemed_profit",
});

const form = (items: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2025-01-01",
  donor: "father",
  giftItems: items,
  ...over,
});

const fe8 = (f: FormState) => [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
const zodIssues = (f: FormState) => {
  const [first] = buildSimultaneousGiftInputs(f);
  const r = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify(first)));
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const engineThrows = (f: FormState) => {
  try {
    calcGiftTax(buildGiftTaxInput(f));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

const BLOCKED: [string, Partial<FormState>][] = [
  [
    "과소신고 + 당초 신고세액",
    { filingStatus: "on_time", isUnderReported: true, originalFiledTax: "50000000" },
  ],
  [
    "납부지연 미납세액·기한",
    { applyLatePaymentPenalty: true, unpaidTax: "10000000", paymentDeadline: "2025-04-30" },
  ],
  ["분납 희망액", { splitPaymentEnabled: true, splitPaymentAmount: "10000000" }],
];

describe("병존 + 서식별로 나눌 수 없는 입력 → ⑧ = ⑩ = 엔진", () => {
  for (const [name, over] of BLOCKED) {
    it(`🔴 ${name}: 세 층 모두 거부`, () => {
      const f = form([ordinary, aggExcl], over);
      expect(fe8(f)).toContain(MSG);
      const issues = zodIssues(f);
      expect(issues.length).toBe(1);
      expect(issues[0].message).toContain(MSG);
      expect(engineThrows(f)).toContain(MSG);
    });

    it(`양성 쌍둥이 — ${name}: 병존이 아니면(일반 단독) 세 층 모두 이 사유로는 막지 않는다`, () => {
      const f = form([ordinary], over);
      expect(fe8(f) ?? "").not.toContain(MSG);
      expect(zodIssues(f).map((i) => i.message).join()).not.toContain(MSG);
      expect(engineThrows(f) ?? "").not.toContain(MSG);
    });
  }

  it("🔴 기한후신고 + 신고기한이 다른 건(deemed_profit §45의3) 병존 → 세 층 모두 거부", () => {
    const f = form([ordinary, deemedProfit], {
      filingStatus: "late",
      lateFilingDate: "2025-05-20",
    });
    expect(fe8(f)).toContain(MSG);
    expect(zodIssues(f).map((i) => i.message).join()).toContain(MSG);
    expect(engineThrows(f)).toContain(MSG);
  });

  it("🔴 기한후신고 + 단서 기한(statutoryDeadline이 증여일 본문 기한과 다름) 병존 → 세 층 모두 거부", () => {
    const f = form([ordinary, aggExcl], {
      filingStatus: "late",
      lateFilingDate: "2025-05-20",
      statutoryDeadline: "2025-03-31",
      filingDeadlineBasis: "sec68_1_proviso",
    });
    expect(fe8(f)).toContain(MSG);
    expect(zodIssues(f).map((i) => i.message).join()).toContain(MSG);
    expect(engineThrows(f)).toContain(MSG);
  });
});

describe("병존 + 허용 입력 → 세 층 모두 통과 (스트림 결정세액만으로 계산)", () => {
  const ALLOWED: [string, Partial<FormState>][] = [
    ["기한 내 신고", {}],
    ["무신고", { filingStatus: "none" }],
    ["기한후신고(본문 기한)", { filingStatus: "late", lateFilingDate: "2025-05-20" }],
    ["최대 분납(희망액 없음)", { splitPaymentEnabled: true, splitPaymentAmount: "" }],
    ["분납 OFF + 남은 희망액", { splitPaymentEnabled: false, splitPaymentAmount: "10000000" }],
  ];
  for (const [name, over] of ALLOWED) {
    it(`${name}`, () => {
      const f = form([ordinary, aggExcl], over);
      expect(fe8(f)).toBeNull();
      expect(zodIssues(f)).toEqual([]);
      expect(engineThrows(f)).toBeNull();
    });
  }

  it("deemed_profit 단독 + 기한후신고(단서 기한 입력) — 병존이 아니므로 통과", () => {
    const f = form([deemedProfit], {
      filingStatus: "late",
      lateFilingDate: "2025-05-20",
      statutoryDeadline: "2025-03-31",
      filingDeadlineBasis: "sec68_1_proviso",
    });
    expect(fe8(f) ?? "").not.toContain(MSG);
    expect(zodIssues(f).map((i) => i.message).join()).not.toContain(MSG);
  });
});
