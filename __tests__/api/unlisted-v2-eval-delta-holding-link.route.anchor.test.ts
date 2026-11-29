/**
 * U-13 후속 — 평가차액 행 «보유주식 연결» ⑫ 차단을 실제 route로 잰다(상속·증여).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」 후속(이중 가산 실측)
 * 시나리오: 현금 30억 + A법인 비상장주식 10,000주(자산 10억·부채 2억, B법인 50%·장부 1억·상대 입력),
 *   평가차액 행 「B법인 주식」 평가 6억·장부 1억, 자녀 1인, 상속개시 2024-01-20.
 * 종전: 같은 주식 행을 넣어도 200 · 결정세액 868,732,000(주입만 853,212,000 — 15,520,000 과다).
 * 수정: 행이 주입 대상 B에 연결되면 400(path …evaluationDeltaRows.0.linkedHoldingId). 연결 없음은 종전대로 200.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import { POST as GIFT } from "@/app/api/calc/gift/route";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Handler = (req: NextRequest) => Promise<Response>;

async function post(h: Handler, url: string, body: unknown) {
  const res = await h(
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };

const B_TARGET = {
  rowId: "b", issuerCorpName: "B법인", holdingShares: 50_000, totalShares: 100_000, bookValue: 100_000_000,
  counterparty: {
    netAssetExStock: 2_000_000_000, totalLiabilities: 500_000_000, issuedShares: 100_000,
    netIncomePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false, crossHeldOfTarget: 0,
  },
};
const B_NO_CP = { ...B_TARGET, counterparty: undefined };

const ROW = { rowId: "r1", category: "asset", accountName: "B법인 주식", evaluationAmount: 600_000_000, bookAmount: 100_000_000 };

function stock(rows: unknown[] | undefined, holdings: unknown[]) {
  return {
    id: "s1",
    category: "unlisted_stock",
    name: "A법인 주식",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: {
      corpName: "A법인",
      businessStartDate: "2000-01-01",
      evaluationDate: "2024-01-20",
      faceValuePerShare: 5_000,
      totalShares: 100_000,
      ownedShares: 10_000,
      isRealEstateHeavy: false,
      fiscalYears: [
        { fiscalYearLabel: "2023", fiscalYearEndDate: "2023-12-31", taxableIncome: 0 },
        { fiscalYearLabel: "2022", fiscalYearEndDate: "2022-12-31", taxableIncome: 0 },
        { fiscalYearLabel: "2021", fiscalYearEndDate: "2021-12-31", taxableIncome: 0 },
      ],
      capitalChanges: [],
      netAssetValueRaw: {
        bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
        corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
        prepaidExpenses: 0, preGiftRetainedEarnings: 0,
        bsTotalLiabilities: 200_000_000, corporateTaxPayable: 0,
        farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
        retirementProvision: 0, otherProvision: 0,
        reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
        ...(rows ? { evaluationDeltaRows: rows } : {}),
      },
      isContinuousLossLastThreeYears: false,
      capitalizationRate: 0.1,
      isMaxShareholder: false,
      companySize: "small",
      otherUnlistedHoldings: holdings,
    },
  };
}

const inhBody = (s: unknown) => ({
  decedentType: "resident",
  deathDate: "2024-01-20",
  estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 }, s],
  preGiftsWithin10Years: [],
  heirs: [H],
  deductionInput: { heirs: [H] },
  creditInput: { isFiledOnTime: true },
});

const LINK_PATH = "estateItems.1.unlistedStockValuationV2.netAssetValueRaw.evaluationDeltaRows.0.linkedHoldingId";

describe("상속세 route ⑫", () => {
  it("전제(종전 동작 유지): 연결 없는 같은 주식 행 = 200 · 결정세액 868,732,000(이중 가산 — 안내만, 남은 한계)", async () => {
    const r = await post(INH, "/api/calc/inheritance", inhBody(stock([ROW], [B_TARGET])));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.json.result.finalTax).toBe(868_732_000);
  });

  it("🔑 주입 대상 B에 연결 = 400 · path …evaluationDeltaRows.0.linkedHoldingId · 문구", async () => {
    const r = await post(INH, "/api/calc/inheritance", inhBody(stock([{ ...ROW, linkedHoldingId: "b" }], [B_TARGET])));
    expect(r.status).toBe(400);
    const issue = (r.json.issues ?? []).find((i: { path: string[] }) => i.path.join(".") === LINK_PATH);
    expect(issue?.message).toContain("연결한 「B법인」 주식은 「다른 비상장법인 주식 보유」에 상호출자·10% 초과 보유주식으로");
    expect(issue?.message).toContain("상증령 §55 ①");
  });

  it("행을 지우면(주입만) 200 · 결정세액 853,212,000", async () => {
    const r = await post(INH, "/api/calc/inheritance", inhBody(stock(undefined, [B_TARGET])));
    expect(r.status).toBe(200);
    expect(r.json.result.finalTax).toBe(853_212_000);
  });

  it("비대상(10% 초과·상대 미입력)에 연결 = 200 · 사용자 행만 반영 — 결정세액 853,212,000(마 1,300,000,000)", async () => {
    const r = await post(INH, "/api/calc/inheritance", inhBody(stock([{ ...ROW, linkedHoldingId: "b" }], [B_NO_CP])));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.json.result.finalTax).toBe(853_212_000);
  });

  it("삭제된 보유주식 id에 연결 = 연결 없음 → 200 · 868,732,000(연결 없음과 같다)", async () => {
    const r = await post(INH, "/api/calc/inheritance", inhBody(stock([{ ...ROW, linkedHoldingId: "gone" }], [B_TARGET])));
    expect(r.status).toBe(200);
    expect(r.json.result.finalTax).toBe(868_732_000);
  });
});

describe("증여세 route ⑫", () => {
  // 화면 ④ 변환 그대로(buildGiftTaxInput) — 날짜는 JSON 왕복 문자열
  const giftBody = (s: unknown) =>
    buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems: [s as EstateItem] });

  it("🔑 주입 대상 B에 연결 = 400 · 같은 path", async () => {
    const r = await post(GIFT, "/api/calc/gift", giftBody(stock([{ ...ROW, linkedHoldingId: "b" }], [B_TARGET])));
    expect(r.status).toBe(400);
    const paths = (r.json.issues ?? []).map((i: { path: string[] }) => i.path.join("."));
    expect(paths).toHaveLength(1);
    expect(paths).toContain("giftItems.0.unlistedStockValuationV2.netAssetValueRaw.evaluationDeltaRows.0.linkedHoldingId");
  });

  it("전제(구별력): 연결 없음 = 200(종전 동작)", async () => {
    const r = await post(GIFT, "/api/calc/gift", giftBody(stock([ROW], [B_TARGET])));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  });
});
