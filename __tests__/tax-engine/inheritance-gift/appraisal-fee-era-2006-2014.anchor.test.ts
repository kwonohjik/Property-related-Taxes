/**
 * 증여세 감정평가수수료 옛 한도 — 신청일·감정일 (사용자 결정 16번=a)
 *
 * 근거(상증령 §20의3, 증여는 §46의2가 준용):
 *   - 대통령령 제19333호(2006.2.9. 시행) 부칙 제2항: 2호(비상장 신용평가) 개정 한도는 2006.2.9. 이후 평가 신청분부터.
 *     그 전 신청분은 1호·2호 수수료 합계 1천만원(1호는 500만원).
 *   - 대통령령 제25195호(2014.2.21. 시행) 부칙 §6: 3호(유형재산)는 2014.2.21. 이후 감정평가분부터.
 *
 * 공통: 부 → 성년 자녀, 기한 내 신고(2005~2014 신고세액공제 10%). 증여재산공제 3천만(2014.1.1.부터 5천만).
 *   F1 6억 − 3천만 − 1천만 = 5.6억 → (1천만 + 8천만 + 1,800만) × 0.9 = 97,200,000
 *   F5 3억 − 5천만 = 2.5억 → 4천만 × 0.9 = 36,000,000 / 수수료 500만 차감 2.45억 → 35,100,000
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift/route";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput, buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateStep, INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import {
  giftSimultaneousRequestSchema,
  giftTaxInputSchema,
} from "@/lib/validators/property-valuation-input";
import { appraisalFeeSchema } from "@/lib/validators/gift-aux-schemas";
import type { AppraisalFeeInput, EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const LAND = {
  id: "l", category: "real_estate_land", name: "토지", marketValue: 300_000_000,
  valuationMethod: "appraisal", appraisedValue: 300_000_000,
} as unknown as EstateItem;
const OTHER = { id: "o", category: "other", name: "기타재산", marketValue: 300_000_000 } as unknown as EstateItem;

const FEE_12: AppraisalFeeInput = {
  realEstateAppraisalFee: 5_000_000,
  unlistedStockAppraisalFees: [10_000_000, 10_000_000, 10_000_000],
};
const FEE_2: AppraisalFeeInput = { unlistedStockAppraisalFees: [10_000_000, 10_000_000, 10_000_000] };
const FEE_3: AppraisalFeeInput = { tangibleAppraisalFee: 5_000_000 };

const run = (giftDate: string, giftItems: EstateItem[], appraisalFee: AppraisalFeeInput) =>
  calcGiftTax({
    giftDate, donorRelation: "lineal_ascendant_adult", donor: "father",
    giftItems, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
    appraisalFee,
  } as unknown as GiftTaxInput);
const triple = (r: ReturnType<typeof calcGiftTax>) => [r.appraisalFeeDeduction ?? 0, r.taxBase, r.finalTax];
const has = (r: ReturnType<typeof calcGiftTax>, part: string) => r.warnings.filter((w) => w.includes(part)).length;

/** 2호 옛 합산 한도 안내 · 3호 미공제 안내의 식별 문구 */
const OLD_UNLISTED = "제19333호";
const OLD_TANGIBLE = "제25195호";

describe("F1~F3 2호 — 평가심의위원회 신청일 2006.2.9. 경계", () => {
  it("F1 2005-06-01: 1호 500만 + 2호 3,000만 → 합산 1,000만 · 97,200,000", () => {
    const r = run("2005-06-01", [LAND, OTHER], { ...FEE_12, unlistedStockAppraisalApplicationDate: "2005-07-01" });
    expect(triple(r)).toEqual([10_000_000, 560_000_000, 97_200_000]);
    expect(r.appraisalFeeDetail?.breakdown.map((b) => b.amount)).toEqual([5_000_000, 5_000_000]);
    expect(has(r, OLD_UNLISTED)).toBe(1);
    expect(has(r, "확인 필요")).toBe(1);
  });

  it("F2 2006-01-20: 신청 2006-02-08 → 1,000만 / 2006-02-09 → 3,500만", () => {
    const pre = run("2006-01-20", [LAND, OTHER], { ...FEE_12, unlistedStockAppraisalApplicationDate: "2006-02-08" });
    expect(pre.finalTax).toBe(97_200_000);
    const post = run("2006-01-20", [LAND, OTHER], { ...FEE_12, unlistedStockAppraisalApplicationDate: "2006-02-09" });
    expect(triple(post)).toEqual([35_000_000, 535_000_000, 90_450_000]);
    expect(has(post, OLD_UNLISTED)).toBe(0);
  });

  it("F3 2호만: 02-08 → 1,000만 · 37,800,000 / 02-09 → 3,000만 · 34,200,000", () => {
    expect(triple(run("2006-01-20", [OTHER], { ...FEE_2, unlistedStockAppraisalApplicationDate: "2006-02-08" })))
      .toEqual([10_000_000, 260_000_000, 37_800_000]);
    expect(triple(run("2006-01-20", [OTHER], { ...FEE_2, unlistedStockAppraisalApplicationDate: "2006-02-09" })))
      .toEqual([30_000_000, 240_000_000, 34_200_000]);
  });

  it("감정가액 신고 재산이 없으면 1호는 합산 한도를 차지하지 않는다 (2호 1,000만)", () => {
    const r = run("2006-01-20", [OTHER], { ...FEE_12, unlistedStockAppraisalApplicationDate: "2006-02-08" });
    expect(r.appraisalFeeDeduction).toBe(10_000_000);
  });
});

describe("F4·F5 3호 — 감정일 2014.2.21. 경계", () => {
  it("F4 2010-06-01 · 감정 2010-05-01: 공제 0 · 39,600,000 · 안내 1건", () => {
    const r = run("2010-06-01", [OTHER], { ...FEE_3, tangibleAppraisalDate: "2010-05-01" });
    expect(triple(r)).toEqual([0, 270_000_000, 39_600_000]);
    expect(has(r, OLD_TANGIBLE)).toBe(1);
    expect(has(r, "입증서류")).toBe(0);
  });

  it("F5 2014-01-15: 감정 02-20 → 36,000,000 / 02-21 → 500만 공제 · 35,100,000", () => {
    const pre = run("2014-01-15", [OTHER], { ...FEE_3, tangibleAppraisalDate: "2014-02-20" });
    expect(triple(pre)).toEqual([0, 250_000_000, 36_000_000]);
    const post = run("2014-01-15", [OTHER], { ...FEE_3, tangibleAppraisalDate: "2014-02-21" });
    expect(triple(post)).toEqual([5_000_000, 245_000_000, 35_100_000]);
    expect(has(post, OLD_TANGIBLE)).toBe(0);
  });
});

// ── ④·⑧·⑫·⑭ ──

const form = (giftDate: string, o: Partial<FormState>): FormState => ({
  ...INITIAL_FORM, giftDate, giftItems: [OTHER] as FormState["giftItems"], ...o,
});
const FORM_2 = { appraisalUnlistedFee: "10,000,000", appraisalUnlistedMoreFees: ["10,000,000", "10,000,000"] };
const FORM_3 = { appraisalTangibleFee: "5,000,000" };
const MSG_2 = "2호 수수료: 평가심의위원회 평가 신청일을 입력하세요.";
const MSG_3 = "3호 수수료: 감정평가를 한 날을 입력하세요.";
const zodPaths = (f: FormState) => {
  const r = giftTaxInputSchema.safeParse(buildGiftTaxInput(f));
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("F6 ⑧·⑫·④ 경계", () => {
  it.each([
    ["2006-02-08", FORM_2, MSG_2, "appraisalFee.unlistedStockAppraisalApplicationDate"],
    ["2014-02-20", FORM_3, MSG_3, "appraisalFee.tangibleAppraisalDate"],
  ])("%s 증여 + 날짜 없음 → ⑧·⑫ 차단", (giftDate, fee, message, path) => {
    expect(validateStep(3, form(giftDate, fee))).toBe(message);
    expect(zodPaths(form(giftDate, fee))).toContain(path);
  });

  it.each([
    ["2006-02-09", FORM_2],
    ["2014-02-21", FORM_3],
    ["2003-12-31", { ...FORM_2, ...FORM_3 }],
  ])("%s 증여는 날짜 없이 통과", (giftDate, fee) => {
    expect(validateStep(3, form(giftDate, fee))).toBeNull();
    expect(zodPaths(form(giftDate, fee))).toEqual([]);
  });

  it("④ 날짜는 구간 안에서만 싣는다 — 증여일을 바꾼 뒤 남은 값은 보내지 않는다", () => {
    const stale = { ...FORM_2, ...FORM_3, appraisalUnlistedApplyDate: "2005-07-01", appraisalTangibleDate: "2005-07-01" };
    const inEra = buildGiftTaxInput(form("2005-06-01", stale)).appraisalFee;
    expect(inEra?.unlistedStockAppraisalApplicationDate).toBe("2005-07-01");
    expect(inEra?.tangibleAppraisalDate).toBe("2005-07-01");
    const mid = buildGiftTaxInput(form("2010-06-01", stale)).appraisalFee;
    expect(mid?.unlistedStockAppraisalApplicationDate).toBeUndefined();
    expect(mid?.tangibleAppraisalDate).toBe("2005-07-01");
    const after = buildGiftTaxInput(form("2024-06-01", stale)).appraisalFee;
    expect(after?.unlistedStockAppraisalApplicationDate).toBeUndefined();
    expect(after?.tangibleAppraisalDate).toBeUndefined();
  });

  it("동시증여 추가 건도 ⑧·⑫가 차단한다 (증여일은 주 건의 것)", () => {
    const sub = { ...form("", FORM_3), donor: "mother" as const, isDifferentDonorFromEarlier: true };
    const f = form("2010-06-01", { simultaneousGiftForms: [{ ...sub, donor: "other_relative" }] as FormState["simultaneousGiftForms"] });
    expect(validateStep(3, f)).toBe(`동시증여 건 1: ${MSG_3}`);
    const [main, ...rest] = buildSimultaneousGiftInputs(f);
    const parsed = giftSimultaneousRequestSchema.safeParse({ ...main, simultaneousGiftForms: rest });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => i.path.join("."))).toContain(
      "simultaneousGiftForms.0.appraisalFee.tangibleAppraisalDate",
    );
  });
});

describe("F7 route 관통 — 날짜 필드가 Zod에서 제거되지 않는다", () => {
  it("2010-06-01 · 3호 500만 · 감정 2010-05-01 → 결정세액 39,600,000", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/gift", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildGiftTaxInput(form("2010-06-01", { ...FORM_3, appraisalTangibleDate: "2010-05-01" }))),
      }),
    );
    const json = (await res.json()) as { result: { finalTax: number; appraisalFeeDeduction?: number } };
    expect(res.status).toBe(200);
    expect(json.result.finalTax).toBe(39_600_000);
    expect(json.result.appraisalFeeDeduction ?? 0).toBe(0);
  });
});

describe("F8 ⑫ 날짜 검사 — API를 직접 부르는 입력", () => {
  it.each(["2010-13-45", "2010-02-30", "2010-6-1"])("달력에 없는 날짜·형식 %s는 막는다", (date) => {
    for (const field of ["unlistedStockAppraisalApplicationDate", "tangibleAppraisalDate"] as const) {
      expect(appraisalFeeSchema.safeParse({ [field]: date }).success).toBe(false);
    }
  });

  const MSG_ORDER = "2호 수수료: 평가심의위원회 평가 신청일이 증여일보다 앞섭니다. 신청일과 증여일을 확인하세요.";

  it("2호 신청일이 증여일보다 앞서면 ⑧·⑫가 막는다 — 당일은 통과", () => {
    const at = (appraisalUnlistedApplyDate: string) =>
      form("2005-06-01", { ...FORM_2, appraisalUnlistedApplyDate });
    expect(validateStep(3, at("2005-05-31"))).toBe(MSG_ORDER);
    expect(zodPaths(at("2005-05-31"))).toContain("appraisalFee.unlistedStockAppraisalApplicationDate");
    expect(validateStep(3, at("2005-06-01"))).toBeNull();
    expect(zodPaths(at("2005-06-01"))).toEqual([]);
  });

  it("2020년 증여에 2005년 신청일을 실어 보내면 옛 한도를 적용하지 않고 거절한다", async () => {
    const body = buildGiftTaxInput(form("2020-06-01", FORM_2));
    const res = await POST(
      new NextRequest("http://localhost/api/calc/gift", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...body,
          appraisalFee: { ...body.appraisalFee, unlistedStockAppraisalApplicationDate: "2005-07-01" },
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("증여일보다 앞섭니다");
  });
});
