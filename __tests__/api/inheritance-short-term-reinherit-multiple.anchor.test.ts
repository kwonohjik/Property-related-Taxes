/**
 * 단기재상속 §30 — 1차 상속이 둘 이상 (세액공제 리뷰 N-25, 사용자 결정 2026-12-29)
 *
 * 상증령 §22 「재상속된 각각의 상속재산별로 구분하여 계산」 · 사전-2025-법규재산-0416(모가 딸과 남편에게서 각각 상속받고 사망).
 * 2024-09-10 상속: ① 2020-11-02 산출 6천만(3년 10개월 → 70%) ② 2024-01-15 산출 2억(1년 이내 → 100%).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, remaining: 29, retryAfter: 0 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { shortTermReinheritExtraPriorsInput } from "@/lib/calc/short-term-reinherit-input";
import { WHOLE_REINHERIT_NOTICE } from "@/lib/tax-engine/credits/short-term-reinheritance";
import type { InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const SON = { id: "son", relation: "child", name: "아들", birthDate: "1970-04-04" };
const body = (credit: object, cash = 4e9, death = "2024-09-10") => ({
  decedentType: "resident",
  deathDate: death,
  estateItems: [{ id: "c", category: "cash", name: "예금", marketValue: cash, heirAllocations: [{ heirId: "son", amount: cash }] }],
  preGiftsWithin10Years: [],
  heirs: [SON],
  deductionInput: { heirs: [SON] },
  creditInput: { priorGifts: [], isFiledOnTime: true, ...credit },
});
async function run(b: object) {
  const v8 = validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }),
  );
  const json = await res.json();
  return { v8, status: res.status, json, r: json.result as InheritanceTaxResult };
}
const FIRST = { shortTermReinheritPriorDeathDate: "2020-11-02", shortTermReinheritTaxPaid: 6e7 };
const SECOND = { priorDeathDate: "2024-01-15", taxPaid: 2e8 };
const both = (extra: object = {}, first: object = {}) => ({ ...FIRST, ...first, shortTermReinheritExtraPriors: [{ ...SECOND, ...extra }] });

describe("건별 계산 후 합산 · 한도는 합계에 한 번", () => {
  it("🔴 42,000,000 + 200,000,000 = 242,000,000 — 건별 echo와 신고세액공제 반영", async () => {
    const one = await run(body(FIRST));
    const two = await run(body({ shortTermReinheritPriorDeathDate: SECOND.priorDeathDate, shortTermReinheritTaxPaid: SECOND.taxPaid }));
    const all = await run(body(both()));
    expect([one.r.creditDetail.shortTermReinheritCredit, two.r.creditDetail.shortTermReinheritCredit]).toEqual([42_000_000, 200_000_000]);
    expect(all.v8).toBeNull();
    expect(all.r.creditDetail.shortTermReinheritCredit).toBe(242_000_000);
    const d = all.r.creditDetail.shortTermReinheritDetail!;
    expect(d.creditAmount).toBe(242_000_000);
    expect(d.priors!.map((p) => [p.priorDeathDate, p.creditRate, p.creditAmount])).toEqual([
      ["2020-11-02", 0.7, 42_000_000],
      ["2024-01-15", 1, 200_000_000],
    ]);
    // 신고세액공제 3%는 §30을 뺀 뒤 — 결정세액 차이 = 추가 공제 × 0.97
    expect(one.r.finalTax - all.r.finalTax).toBe(194_000_000);
    expect(one.r.creditDetail.shortTermReinheritDetail!.priors).toBeUndefined();
    expect(all.r.creditDetail.breakdown.some((s) => s.label.startsWith("1차 상속 ②(2024-01-15) — "))).toBe(true);
  });

  it("합계가 §30③ 한도를 넘으면 한도까지만 — 건별이 아니라 합계에 한 번", async () => {
    const { r } = await run(body(both(), 1.3e9));
    const d = r.creditDetail.shortTermReinheritDetail!;
    expect(d.creditAmount).toBe(242_000_000);
    expect(d.limit).toBe(r.computedTax);
    expect(d.limit).toBeLessThan(242_000_000);
    expect(r.creditDetail.shortTermReinheritCredit).toBe(d.limit);
  });

  it("한 건의 공제가 산출세액을 넘어도 건별로 자르지 않는다 — 합계에 한 번, 한도 단계도 하나", async () => {
    const { r } = await run(body(both({ taxPaid: 1e9 }), 1.3e9));
    const d = r.creditDetail.shortTermReinheritDetail!;
    expect(d.priors!.map((p) => p.creditAmount)).toEqual([42_000_000, 1_000_000_000]);
    expect(d.creditAmount).toBe(1_042_000_000);
    expect(r.creditDetail.shortTermReinheritCredit).toBe(d.limit);
    expect(d.limit).toBe(r.computedTax);
    expect(r.creditDetail.creditCutByCap).toBeUndefined(); // 산출세액을 넘는 몫은 한 건일 때처럼 「상한에서 잘린 금액」으로 세지 않는다
    expect(r.creditDetail.breakdown.filter((s) => s.label.includes("한도"))).toHaveLength(1);
  });

  it("첫 건이 10년 초과여도 둘째 건은 공제한다", async () => {
    const { r } = await run(body(both({}, { shortTermReinheritPriorDeathDate: "2010-01-01" })));
    expect(r.creditDetail.shortTermReinheritCredit).toBe(200_000_000);
    expect(r.creditDetail.shortTermReinheritDetail!.priors!.map((p) => p.creditAmount)).toEqual([0, 200_000_000]);
  });

  it("건마다 재산별 안분 — 둘째 건 재산 절반", async () => {
    const { v8, r } = await run(body(both({ priorEstateValue: 1.5e9, assets: [{ name: "토지", priorValue: 7.5e8 }] })));
    expect(v8).toBeNull();
    expect(r.creditDetail.shortTermReinheritCredit).toBe(142_000_000);
    // 첫 건만 전부 재상속 — 어느 건인지 적는다
    expect(r.warnings.filter((w) => w.startsWith("단기재상속세액공제(§30) 1차 상속 ①: "))).toHaveLength(1);
    expect(r.warnings).not.toContain(WHOLE_REINHERIT_NOTICE);
  });

  it("구 §30③(2019년 상속) — 건마다 상당액을 뺀다", async () => {
    const credit = {
      shortTermReinheritPriorDeathDate: "2018-09-01", shortTermReinheritTaxPaid: 1e8,
      shortTermReinheritPriorEstateValue: 1e9, shortTermReinheritPriorTaxEquivalent: 1e8, shortTermReinheritAssets: [{ name: "주택", priorValue: 1e9 }],
      shortTermReinheritExtraPriors: [{ priorDeathDate: "2019-03-01", taxPaid: 2e8, priorEstateValue: 2e9, priorTaxEquivalent: 2e8, assets: [{ name: "토지", priorValue: 2e9 }] }],
    };
    const { v8, r } = await run(body(credit, 4e9, "2019-06-01"));
    expect(v8).toBeNull();
    // ① 1억 × 9억/10억 × 100% = 90,000,000 ② 2억 × 18억/20억 × 100% = 180,000,000
    expect(r.creditDetail.shortTermReinheritCredit).toBe(270_000_000);
  });
});

describe("⑧·⑫ 같은 문구·경로", () => {
  it.each([
    ["빈 추가 건", { ...FIRST, shortTermReinheritExtraPriors: [{}] }, /1차 상속 ②\): 추가한 1차 상속이 비어 있습니다/, ["0", "priorDeathDate"]],
    ["추가 건 날짜 없음", both({ priorDeathDate: undefined }), /1차 상속 ②\): 1차\(전의\) 상속개시일을 입력하세요/, ["0", "priorDeathDate"]],
    ["추가 건 세액 없음", both({ taxPaid: undefined }), /1차 상속 ②\): 전의 상속세 산출세액을 입력하세요/, ["0", "taxPaid"]],
    ["추가 건 재산 > 분모", both({ priorEstateValue: 1e8, assets: [{ name: "토지", priorValue: 2e8 }] }), /1차 상속 ②\): 재상속분 재산 "토지" 가액이/, ["0", "assets", "0", "priorValue"]],
    ["추가 건 가액 빈 행", both({ priorEstateValue: 1e9, assets: [{ name: "임야", priorValue: 0 }] }), /1차 상속 ②\): 재상속분 재산 「임야」의 가액/, ["0", "assets", "0", "priorValue"]],
    ["추가 건 분모만 입력", both({ priorEstateValue: 1e9 }), /1차 상속 ②\): 전의 상속재산가액을 입력한 경우 재상속분 재산가액도/, ["0", "assets"]],
    ["추가 건 날짜가 상속개시일 뒤", both({ priorDeathDate: "2025-01-01" }), /1차 상속 ②\): 1차\(전의\) 상속개시일은 상속개시일보다/, ["0", "priorDeathDate"]],
  ])("%s", async (_n, credit, message, path) => {
    const { v8, status, json } = await run(body(credit));
    expect(v8).toMatch(message);
    expect(status).toBe(400);
    expect(json.issues).toContainEqual(expect.objectContaining({ message: v8, path: ["creditInput", "shortTermReinheritExtraPriors", ...path] }));
  });

  it("상당액만 적은 추가 건은 「비어 있음」이 아니라 날짜를 묻는다(구 §30③ 구간)", async () => {
    const first = { shortTermReinheritPriorDeathDate: "2018-09-01", shortTermReinheritTaxPaid: 1e8, shortTermReinheritPriorEstateValue: 1e9, shortTermReinheritPriorTaxEquivalent: 1e8, shortTermReinheritAssets: [{ name: "주택", priorValue: 1e9 }] };
    const { v8 } = await run(body({ ...first, shortTermReinheritExtraPriors: [{ priorTaxEquivalent: 1e8 }] }, 4e9, "2019-06-01"));
    expect(v8).toMatch(/1차 상속 ②\): 1차\(전의\) 상속개시일을 입력하세요/);
  });

  it("추가 건이 있으면 첫 건도 날짜·산출세액이 있어야 한다", async () => {
    const { v8, status, json } = await run(body({ shortTermReinheritPriorDeathDate: "2020-11-02", shortTermReinheritExtraPriors: [SECOND] }));
    expect(v8).toMatch(/1차 상속 ①\): 전의 상속세 산출세액을 입력하세요/);
    expect(status).toBe(400);
    expect(json.issues).toContainEqual(expect.objectContaining({ message: v8, path: ["creditInput", "shortTermReinheritTaxPaid"] }));
  });
});

describe("④ 화면 입력 → 엔진 입력", () => {
  const row = { priorDeathDate: "2024-01-15", taxPaid: "200,000,000", priorEstateValue: "", priorTaxEquivalent: "0", assets: [{ name: "", value: "" }] };
  it("빈 값은 빼고, 상당액은 구 §30③ 구간에서만 보낸다 · 빈 건은 남긴다", () => {
    expect(shortTermReinheritExtraPriorsInput([row], "2024-09-10")).toEqual([
      { priorDeathDate: "2024-01-15", taxPaid: 2e8, priorEstateValue: undefined, priorTaxEquivalent: undefined, assets: undefined },
    ]);
    expect(shortTermReinheritExtraPriorsInput([row], "2019-06-01")![0].priorTaxEquivalent).toBe(0);
    expect(shortTermReinheritExtraPriorsInput([], "2024-09-10")).toBeUndefined();
    expect(shortTermReinheritExtraPriorsInput([{ priorDeathDate: "", taxPaid: "", priorEstateValue: "", priorTaxEquivalent: "", assets: [] }], "2024-09-10")).toHaveLength(1);
  });
});
