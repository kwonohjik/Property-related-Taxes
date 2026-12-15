/**
 * anchor — (B) 양도세 마법사 부담부증여 사전증여 행의 「그 회차 혼인·출산 공제액」(부표 3 ⑨): ④ 왕복 · ⑫ 통과 · ⑧ 격자 · route 도달.
 *
 * 필수 조건은 엔진 게이트와 같다 — 이번 증여(= 양도일) 2024.1.1. 이후 · 증여자-수증자 관계 직계존속(미선택 기본 lineal_ascendant_adult) ·
 * 행 증여일 2024.1.1. 이후 · 행이 이번 증여의 §47② 합산기간 안(증여 화면 `roundMarriageBirthRequired` 재사용).
 * 필수 행은 공란 차단·0 통과, 쓰이지 않는 행은 값 > 0 차단, 행 값 합 > 1억 차단.
 * ⚠️ 양도세 화면 수치는 mock 세율표 실측값이다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { captureBody } from "./_one-house-pr3a-calc-route";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { bgRoundMarriageBirthRequired } from "@/lib/calc/transfer-bg-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE } from "@/lib/calc/gift-round-marriage-birth";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const FIELD = "bgPriorGifts.0.roundMarriageBirthDeduction";
type Row = AssetForm["bgPriorGifts"][number];

const row = (over: Partial<Row> = {}): Row => ({
  giftDate: "2024-03-01",
  giftAmount: "150000000",
  giftTaxPaid: "0",
  // 실제 혼인 공제 회차: 1.5억 − §53 5천만 − 혼인 1억 → 당시 과세표준·산출세액 0 (2026-12-15 반박 검토 — 종전 픽스처 1백만/1천만은 ⑧의 0 차단을 가렸다)
  computedTax: "0",
  giftTaxBase: "0",
  ...over,
});
const bgAsset = (rows: Row[], over: Record<string, unknown> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2009-03-01",
    ownershipNumerator: "100", ownershipDenominator: "100",
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "200000000", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000",
    bgPriorGifts: rows,
    ...over,
  }) as AssetForm;
const bgForm = (asset: AssetForm, transferDate = "2025-06-01"): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate, filingDate: "2026-05-31", assets: [asset], houses: [], presaleRights: [], contractTotalPrice: "1000000000", totalTransferExpense: "0",
    householdHousingCount: "2", isOneHousehold: false,
  }) as TransferFormData;
const v8 = (f: TransferFormData) => {
  const out: { field?: string; message: string }[] = [];
  for (let s = 0; s <= 5; s++) for (const i of collectStepIssues(s, f)) out.push({ field: i.field as string | undefined, message: i.message });
  return out.filter((i) => i.field === FIELD || i.message.includes("혼인·출산"));
};
const infoRows = async (f: TransferFormData) => {
  const body = await captureBody(f);
  return { body, rows: (body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years };
};
async function finalTax(f: TransferFormData) {
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
  const j = (await res.json()) as { data?: { result?: { transferBurdenedGiftBreakdown?: { giftTax?: { taxBase: number } } } } };
  return { status: res.status, taxBase: j.data?.result?.transferBurdenedGiftBreakdown?.giftTax?.taxBase };
}

describe("④ 왕복 — 공란 → 생략 · 0 → 0 보존 · 콤마 문자열 → 숫자", () => {
  it("공란·미정의는 키를 싣지 않고, 0은 0으로, '100,000,000'은 1억으로 실린다 · ⑫ safeParse 뒤에도 같다", async () => {
    const f = bgForm(bgAsset([
      row({ giftDate: "2024-02-01", roundMarriageBirthDeduction: "" }),
      row({ giftDate: "2024-03-01", roundMarriageBirthDeduction: "0" }),
      row({ giftDate: "2024-04-01", roundMarriageBirthDeduction: "100,000,000" }),
      row({ giftDate: "2024-05-01" }),
    ]));
    const { body, rows } = await infoRows(f);
    expect("roundMarriageBirthDeduction" in rows[0]).toBe(false);
    expect(rows[1].roundMarriageBirthDeduction).toBe(0);
    expect(rows[2].roundMarriageBirthDeduction).toBe(100_000_000);
    expect("roundMarriageBirthDeduction" in rows[3]).toBe(false);

    const parsed = burdenedGiftInfoSchema.safeParse(body.burdenedGiftInfo);
    expect(parsed.success).toBe(true);
    const p = (parsed.success ? parsed.data.priorGiftsWithin10Years : []) ?? [];
    expect("roundMarriageBirthDeduction" in p[0]).toBe(false);
    expect(p[1].roundMarriageBirthDeduction).toBe(0);
    expect(p[2].roundMarriageBirthDeduction).toBe(100_000_000);
  });

  it("route(⑭)까지 닿는다 — 칸 1억이면 칸 0보다 증여세 과세표준이 작다", async () => {
    const zero = await finalTax(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "0" })])));
    const hundred = await finalTax(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])));
    expect(zero.status).toBe(200);
    expect(hundred.status).toBe(200);
    expect(zero.taxBase! - hundred.taxBase!).toBe(100_000_000);
  });
});

describe("⑧ 격자 — 엔진 게이트와 같은 필수·차단", () => {
  it("필수 행(이번 증여 2025 · 직계존속 · 2024 회차 · 합산기간 안): 공란 차단 · 0·양수 통과", () => {
    const blank = v8(bgForm(bgAsset([row()])));
    expect(blank).toHaveLength(1);
    expect(blank[0].field).toBe(FIELD);
    expect(blank[0].message).toBe(`자산: 사전증여 #1 — ${ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE}`);
    expect(v8(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "0" })])))).toEqual([]);
    expect(v8(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])))).toEqual([]);
  });

  it("2023 행: 칸 불필요(공란 통과) · 값 > 0이면 차단 · 0 통과", () => {
    const old = (v?: string) => bgForm(bgAsset([row({ giftDate: "2023-03-01", ...(v === undefined ? {} : { roundMarriageBirthDeduction: v }) })]));
    expect(v8(old())).toEqual([]);
    expect(v8(old("0"))).toEqual([]);
    const bad = v8(old("5000000"));
    expect(bad).toHaveLength(1);
    expect(bad[0].field).toBe(FIELD);
    expect(bad[0].message).toContain("2024.1.1. 전 증여");
  });

  it("직계존속이 아닌 관계(배우자): 공란 통과 · 값 > 0 차단", () => {
    const f = (v?: string) => bgForm(bgAsset([row(v === undefined ? {} : { roundMarriageBirthDeduction: v })], { bgDonorRelation: "spouse" }));
    expect(v8(f())).toEqual([]);
    expect(v8(f("0"))).toEqual([]);
    expect(v8(f("1000000"))[0].message).toContain("직계존속");
  });

  it("이번 증여(양도일)가 2024.1.1. 전이면: 공란 통과 · 값 > 0 차단", () => {
    const f = (v?: string) => bgForm(bgAsset([row({ giftDate: "2022-03-01", ...(v === undefined ? {} : { roundMarriageBirthDeduction: v }) })]), "2023-06-01");
    expect(v8(f())).toEqual([]);
    expect(v8(f("1000000"))[0].message).toContain("이번 증여(양도일)가 2024.1.1. 전");
  });

  it("행이 이번 증여의 10년 합산기간 밖이면: 공란 통과 · 값 > 0 차단", () => {
    const f = (v?: string) => bgForm(bgAsset([row(v === undefined ? {} : { roundMarriageBirthDeduction: v })]), "2034-06-01");
    expect(v8(f())).toEqual([]);
    expect(v8(f("1000000"))[0].message).toContain("10년 합산 기간");
  });

  it("행 값 합이 1억을 넘으면 차단 · 정확히 1억은 통과", () => {
    const two = (a: string, b: string) => bgForm(bgAsset([
      row({ giftDate: "2024-02-01", roundMarriageBirthDeduction: a }),
      row({ giftDate: "2024-03-01", roundMarriageBirthDeduction: b }),
    ]));
    expect(v8(two("60000000", "40000000"))).toEqual([]);
    const over = v8(two("60000000", "40000001"));
    expect(over).toHaveLength(1);
    expect(over[0].message).toContain("통산 한도 1억원");
  });

  it("엔진이 읽지 않는 행(증여재산가액 0·증여일 없음)은 요구하지 않는다", () => {
    expect(bgRoundMarriageBirthRequired({ giftDate: "", giftAmount: "150000000" }, "2025-06-01", "lineal_ascendant_adult")).toBe(false);
    expect(bgRoundMarriageBirthRequired({ giftDate: "2024-03-01", giftAmount: "" }, "2025-06-01", "lineal_ascendant_adult")).toBe(false);
  });

  it("관계 미선택은 엔진 기본값(직계존속)과 같게 읽는다 · 직계비속(자녀→부모)은 아니다", () => {
    const r = { giftDate: "2024-03-01", giftAmount: "150000000" };
    expect(bgRoundMarriageBirthRequired(r, "2025-06-01", "")).toBe(true);
    expect(bgRoundMarriageBirthRequired(r, "2025-06-01", "lineal_ascendant_minor")).toBe(true);
    expect(bgRoundMarriageBirthRequired(r, "2025-06-01", "lineal_descendant")).toBe(false);
    expect(bgRoundMarriageBirthRequired(r, undefined, "lineal_ascendant_adult")).toBe(false);
  });
});

describe("⑧ 당시 산출세액·과세표준 — 공란만 차단, 0 통과 (혼인 공제로 0이던 회차)", () => {
  const field = (f: TransferFormData) => {
    const out: string[] = [];
    for (let s = 0; s <= 5; s++) for (const i of collectStepIssues(s, f)) if (i.field) out.push(i.field as string);
    return out;
  };
  it("⑤·⑦ 0 + 칸 1억 → 막지 않는다 · 공란은 그 칸을 가리킨다", () => {
    expect(field(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])))).not.toContain("bgPriorGifts.0.computedTax");
    expect(field(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])))).not.toContain("bgPriorGifts.0.giftTaxBase");
    expect(field(bgForm(bgAsset([row({ computedTax: "", roundMarriageBirthDeduction: "100000000" })])))).toContain("bgPriorGifts.0.computedTax");
    expect(field(bgForm(bgAsset([row({ giftTaxBase: "", roundMarriageBirthDeduction: "100000000" })])))).toContain("bgPriorGifts.0.giftTaxBase");
  });
  it("⑤·⑦ 0 회차가 route까지 — 칸 1억이면 칸 0보다 증여세 과세표준이 정확히 1억 작다", async () => {
    const withMb = await finalTax(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])));
    const without = await finalTax(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "0" })])));
    expect(withMb.status).toBe(200);
    expect(without.status).toBe(200);
    expect((without.taxBase ?? 0) - (withMb.taxBase ?? 0)).toBe(100_000_000);
  });
});

describe("⑫ 양도 API 직접 호출 — ⑧과 같은 술어로 쓰이지 않는 행의 값·합계 1억 초과 차단", () => {
  async function post(mutate: (rows: Array<Record<string, unknown>>) => void) {
    const body = await captureBody(bgForm(bgAsset([row({ roundMarriageBirthDeduction: "100000000" })])));
    mutate((body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years);
    const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }));
    return { status: res.status, text: JSON.stringify(await res.json()) };
  }
  it("2023 회차에 값 1억 → 400 (엔진은 행 증여일을 보지 않아 그대로 두면 과세표준이 조용히 1억 줄었다)", async () => {
    const r = await post((rows) => { rows[0].giftDate = "2023-03-01"; });
    expect(r.status).toBe(400);
    expect(r.text).toContain("2024.1.1. 전 증여에는 혼인·출산 증여재산공제가 없습니다");
  });
  it("행 합 1억 초과 → 400", async () => {
    const r = await post((rows) => { rows.push({ ...rows[0], giftDate: "2024-09-01", roundMarriageBirthDeduction: 1 }); });
    expect(r.status).toBe(400);
    expect(r.text).toContain("통산 한도 1억원을 넘습니다");
  });
  it("필수 회차 공란은 ⑫에서 막지 않는다(증여 마법사 경로는 행 증여자·사망일을 이 입력에서 못 본다) — 엔진은 0으로 읽는다", async () => {
    const r = await post((rows) => { delete rows[0].roundMarriageBirthDeduction; });
    expect(r.status).toBe(200);
  });
});
