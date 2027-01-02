/**
 * 주식 양도세 리뷰 L 묶음 — 숨은 대주주 칸과 입력 검사 (설계서 docs/02-design/features/stock-review-medium-L.design.md §1·§9)
 *
 * ST-76 대주주 칸이 보이지 않는 시장에서는 그 칸을 검사하지도 보내지도 않는다
 * ST-84 지분율 100% 상한 · 화면에 없는 칸 때문에 나던 서버 400
 * §13 다목·라목을 끈 뒤 남은 비율 네 칸
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps, validateStep1 } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

type Form = Partial<StockTransferFormData>;

/** 과세표준 400,000,000 — 라목 기타자산이면 누진 40% − 25,940,000 = 134,060,000 */
const form = (o: Form): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "시료",
  marketType: "other_asset",
  isHeavyRealEstateForRate: true,
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-03-10",
  transferDate: "2026-05-20",
  shareCount: "10000",
  totalIssuedShares: "500000",
  transferActualInputMode: "total",
  transferTotalPrice: "500000000",
  acquisitionActualInputMode: "total",
  acquisitionTotalPrice: "97500000",
  filingDate: "2026-07-31",
  ...o,
});
const kospi = (o: Form = {}) =>
  form({ marketType: "kospi", isHeavyRealEstateForRate: false, selfShareRatio: "2", selfMarketCap: "6000000000", isMajorShareholder: true, ...o });
const unlisted = (o: Form = {}) =>
  form({ marketType: "unlisted", isHeavyRealEstateForRate: false, selfShareRatio: "0.1", selfMarketCap: "0", combinedShareRatio: "0", combinedMarketCap: "0", ...o });

let ip = 0;
async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `10.76.0.${ip++}` },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  return { status: res.status, result: json.result, messages: ((json.issues ?? []) as { message: string }[]).map((i) => i.message) };
}
const run = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));
const errors = (f: StockTransferFormData) => validateAllSteps(f).filter((e) => e.severity === "error").map((e) => e.message);
const step1 = (f: StockTransferFormData) => validateStep1(f).filter((e) => e.severity === "error").map((e) => e.message);

const SELF_EMPTY: Form = { selfShareRatioMode: "shares", selfOwnedShares: "" };
/** 대주주 구역에 남은 값 네 가지 */
const LEFTOVERS: [string, Form, RegExp][] = [
  ["본인 주식수 모드 빈칸", SELF_EMPTY, /본인 보유 주식수를 입력하세요/],
  ["합산 주식수 모드 빈칸", { isLargestShareholderGroup: true, combinedShareRatioMode: "shares", combinedOwnedShares: "" }, /합산 보유 주식수를 입력하세요/],
  ["특수 판정 사유 + 기준일자 빈칸", { judgmentBasis: "merger", judgmentDateOverride: "" }, /기준일자가 필요합니다/],
  ["대주주 + 지분율·시가총액 빈칸", { isMajorShareholder: true, selfShareRatio: "", selfMarketCap: "" }, /대주주인 경우 지분율 또는 시가총액/],
];

describe("ST-76 숨은 대주주 칸", () => {
  it.each(LEFTOVERS)("M-1 기타자산 — %s이 남아도 막지 않고 계산이 같다", async (_n, o) => {
    const f = form(o);
    expect(errors(f)).toEqual([]);
    const r = await run(f);
    expect(r.status).toBe(200);
    expect(r.result.calculatedTax).toBe(134_060_000);
  });

  it.each(LEFTOVERS)("M-2 코스피 — %s은 그대로 막는다", (_n, o, message) => {
    expect(step1(kospi(o)).join("\n")).toMatch(message);
  });

  it("M-3 비상장 + 본인 주식수 모드 빈칸은 막는다", () => {
    expect(step1(unlisted(SELF_EMPTY))).toContain("본인 보유 주식수를 입력하세요");
  });

  it("M-4 비상장 + 다목(§94②) — 칸이 보이므로 막는다", () => {
    expect(step1(unlisted({ isQualifyingBlockShareholder: true, ...SELF_EMPTY }))).toContain("본인 보유 주식수를 입력하세요");
  });

  it("M-5 기타자산의 발행주식 총수는 화면에 있는 칸이라 그대로 묻는다", () => {
    expect(step1(form({ totalIssuedShares: "" }))).toEqual(["발행주식 총수를 입력하세요"]);
  });

  it("기타자산으로 바꾼 폼에 남은 대주주 값은 결과를 바꾸지 않는다", async () => {
    const left = await run(
      form({
        isMajorShareholder: true, selfShareRatio: "30", selfMarketCap: "9000000000", isLargestShareholderGroup: true,
        combinedShareRatio: "40", combinedMarketCap: "9000000000", lentSharesCount: "100", pefIndirectSharesCount: "100",
        judgmentBasis: "merger", judgmentDateOverride: "2024-05-01",
      }),
    );
    expect(left.result).toEqual((await run(form({}))).result);
  });
});

describe("ST-84 지분율 100% 상한 — ⑧·⑫", () => {
  const SELF = "본인 지분율은 100%를 초과할 수 없습니다";

  it.each([["100", 0, 200], ["100.0001", 1, 400], ["130", 1, 400]] as const)("V-1 코스피 본인 %s%%", async (ratio, n, status) => {
    const f = kospi({ selfShareRatio: ratio });
    expect(step1(f)).toEqual(n ? [SELF] : []);
    const r = await run(f);
    expect(r.status).toBe(status);
    if (n) expect(r.messages).toEqual(["지분율은 100%를 초과할 수 없습니다"]);
  });

  it("V-2 비상장 합산 130%", async () => {
    const f = unlisted({ combinedShareRatio: "130" });
    expect(step1(f)).toEqual(["합산 지분율은 100%를 초과할 수 없습니다"]);
    const r = await run(f);
    expect([r.status, r.messages]).toEqual([400, ["지분율은 100%를 초과할 수 없습니다"]]);
  });

  it("V-3 합산하지 않는 상장 양도에 남은 합산 130%는 보지 않는다", async () => {
    const f = kospi({ isLargestShareholderGroup: false, combinedShareRatio: "130" });
    expect(errors(f)).toEqual([]);
    expect((await run(f)).status).toBe(200);
  });

  it("V-9 코스피 + 판정 기준일 빈칸은 그대로 막는다", () => {
    expect(step1(kospi({ priorYearEndDate: "" })).join()).toMatch(/대주주 판정 기준일/);
  });
});

describe("ST-84 화면에 없는 칸", () => {
  it.each([["기준일 빈칸", { priorYearEndDate: "" }], ["지분율 150", { selfShareRatio: "150", combinedShareRatio: "150" }]] as [string, Form][])(
    "V-4 기타자산 + %s",
    async (_n, o) => {
      expect(errors(form(o))).toEqual([]);
      const r = await run(form(o));
      expect([r.status, r.result?.calculatedTax]).toEqual([200, 134_060_000]);
    },
  );

  const LOTS: Form = {
    lotsMode: "split",
    costAllocationMethod: "fifo",
    acquisitionDate: "",
    transferDate: "",
    transferTotalPrice: "",
    acquisitionTotalPrice: "",
    acquisitionLots: [{ id: "a", acquisitionDate: "2020-03-10", acquisitionCause: "purchase", shareCount: "10000", perShareAcquisitionPrice: "20000" }],
    transferLots: [
      { id: "t1", transferDate: "2026-05-20", shareCount: "4000", perShareTransferPrice: "50000" },
      { id: "t2", transferDate: "2026-04-10", shareCount: "6000", perShareTransferPrice: "50000" },
    ],
  };

  it("V-5 기타자산 분할 + 기준일 빈칸 — 가장 이른 매도일을 보낸다", async () => {
    const f = form({ ...LOTS, priorYearEndDate: "", filingType: "final", filingDate: "2027-05-31" });
    expect(errors(f)).toEqual([]);
    expect(buildStockTransferApiBody(f).priorYearEndDate).toBe("2026-04-10");
    expect((await run(f)).status).toBe(200);
  });

  it.each(["0", "", "7"])("V-6 대주주 분할 + 단건 주식수 「%s」 — 매도 건 합계를 보낸다", async (shareCount) => {
    const f = kospi({ ...LOTS, shareCount });
    expect(errors(f)).toEqual([]);
    const r = await run(f);
    expect(r.status).toBe(200);
    expect([r.result.taxBase, r.result.calculatedTax, r.result.shareCount]).toEqual([297_500_000, 59_500_000, 10_000]);
  });

  it("V-7 코스닥 환산 — 취득일 1개월 종가 평균 0은 ⑧이 막는다", () => {
    const f = kospi({ marketType: "kosdaq", acquisitionMode: "estimated", transferDatePriceAvg1Month: "50000", acquisitionDatePriceAvg1Month: "0" });
    expect(errors(f).join("\n")).toMatch(/취득일 이전 1개월/);
  });

  it("V-8 서버 문구에 영문이 없다 — 지분율·주식수·발행주식 총수", async () => {
    const r = await post({ ...buildStockTransferApiBody(kospi()), selfShareRatio: 1.3, shareCount: 0, totalIssuedShares: 0 });
    expect(r.status).toBe(400);
    expect(r.messages).toEqual([
      "지분율은 100%를 초과할 수 없습니다",
      "양도 주식수를 1주 이상 입력하세요",
      "발행주식 총수를 1주 이상 입력하세요",
    ]);
  });
});

/** 다목 요건을 채운 값 — 부동산등 60% · 소유 70% · 누적 양도 60% */
const DA_MOK: Form = {
  isQualifyingBlockShareholder: true,
  blockShareholderRealEstateRatio: "60",
  blockShareholderOwnershipRatio: "70",
  cumulativeTransferRatio: "60",
  aggregationFirstTransferDate: "2026-05-20",
};
const DA_KEYS = ["blockShareholderRealEstateRatio", "blockShareholderOwnershipRatio", "cumulativeTransferRatio"] as const;
const RATIO_KEYS = [...DA_KEYS, "nblRatioOfCorpAssets"] as const;

describe("§13 다목·라목의 비율 칸은 보일 때만 보내고 검사한다", () => {
  it.each(RATIO_KEYS)("코스피 — 토글을 끈 뒤 남은 %s 130은 막지 않고 보내지 않는다", async (key) => {
    const f = kospi({ [key]: "130" });
    expect(errors(f)).toEqual([]);
    expect(buildStockTransferApiBody(f)).not.toHaveProperty(key);
    const r = await run(f);
    expect(r.status).toBe(200);
    expect(r.result).toEqual((await run(kospi())).result);
  });

  it.each(DA_KEYS)("라목만 켠 기타자산 — 남은 다목 칸 %s 130도 같다", async (key) => {
    const f = form({ [key]: "130" });
    expect(errors(f)).toEqual([]);
    const r = await run(f);
    expect([r.status, r.result?.calculatedTax]).toEqual([200, 134_060_000]);
  });

  it.each(RATIO_KEYS)("다목을 켜면 %s 130을 ⑧과 ⑫가 모두 한국어로 막는다", async (key) => {
    const f = form({ isHeavyRealEstateForRate: false, ...DA_MOK, [key]: "130" });
    expect(step1(f).join()).toMatch(/100%를 초과할 수 없습니다/);
    const r = await run(f);
    expect(r.status).toBe(400);
    expect(r.messages.length).toBeGreaterThan(0);
    for (const m of r.messages) expect(m).toMatch(/비율은 100%를 초과할 수 없습니다$/);
  });

  it("라목만 켜도 비사업용토지 비율 130은 막는다(칸이 보인다)", async () => {
    const f = form({ nblRatioOfCorpAssets: "130" });
    expect(step1(f)).toEqual(["비사업용토지 가액 비율은 100%를 초과할 수 없습니다"]);
    expect((await run(f)).status).toBe(400);
  });

  it("보이는 칸의 값은 그대로 엔진에 닿는다 — 다목 성립과 §104①9호 세율", async () => {
    const f = unlisted({ ...DA_MOK, nblRatioOfCorpAssets: "60" });
    expect(buildStockTransferApiBody(f)).toMatchObject({
      blockShareholderRealEstateRatio: 0.6,
      blockShareholderOwnershipRatio: 0.7000000000000001,
      cumulativeTransferRatio: 0.6,
      nblRatioOfCorpAssets: 0.6,
    });
    const r = await run(f);
    expect([r.status, r.result.taxCategory]).toEqual([200, "other_asset_block_shareholder_nbl"]);
  });
});
