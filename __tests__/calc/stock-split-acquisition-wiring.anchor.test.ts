/**
 * anchor: 분할로 취득한 주식의 1주당 취득원가(소득세법 시행령 §163①5호 · 집행기준 97-163-9) — 폼 ①②③ → ④ body → ⑧ → ⑫⑩ Zod → ⑭ → 엔진 배선
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-5
 *
 * ⑫⑬⑭는 TypeScript가 잡지 못한다 — 「값이 취득가액까지 도달했는가」를 **세액 입력인 취득가액으로** 단언한다.
 * 🔑 폼 필드에서 출발한다. 집행기준 사례 7,800원 × 1,000,000주 = 7,800,000,000.
 *
 *   A ①②③ 초기값·normalize(단건·lot)
 *   B ④ body — 술어·토글·inert·합계 모드 정리·빈칸 처리
 *   C ⑧ — 필수 4종 빈칸 차단 · 값 관계 · inert
 *   D ⑧↔⑫ 패리티 격자 (단건·lot)
 *   E 폼 → body → Zod → ⑭ → 엔진 (단건·lot, 분할·다건)
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { createInitialStockFormData, createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-store";
import type { AcquisitionLotForm, StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { stockTransferInputSchema as baseSchema, addStockRefines } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { validateStep1Domestic } from "@/lib/calc/stock-transfer-tax-validate-step1";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { validateSplitAcquisition, validateSplitAcquisitionLots } from "@/lib/calc/stock-transfer-tax-validate-split-acq";
import { allowsSplitAcquisition, isSplitAcqLotOn, isSplitAcqOn } from "@/lib/calc/stock-split-acquisition-form";

const stockSchema = addStockRefines(baseSchema);

const SPLIT_FIELDS = {
  splitAcqOn: true,
  splitAcqPreSplitTotalCost: "13000000000",
  splitAcqPreSplitShares: "5000000",
  splitAcqReducedShares: "3000000",
  splitAcqDeliveredShares: "1000000",
  splitAcqDeemedDividendAmount: "",
  splitAcqCashReceived: "",
} as const;

/** 단건 — 비상장 · 취득원인 합병·분할 · 실가 · 양도 1,000,000주 @2만 */
function singleForm(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "B법인",
    marketType: "unlisted",
    isMajorShareholder: true,
    selfShareRatio: "60",
    selfMarketCap: "2000000000",
    totalIssuedShares: "10000000",
    priorYearEndDate: "2024-12-31",
    lotsMode: "single",
    acquisitionCause: "merger_split",
    acquisitionDate: "2002-01-01",
    preMergerAcquisitionDate: "2000-01-01",
    transferDate: "2025-07-01",
    shareCount: "1000000",
    transferPriceMode: "actual",
    transferActualInputMode: "per_share",
    perShareTransferPrice: "20000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "per_share",
    perShareAcquisitionPrice: "",
    expenseMode: "estimated",
    filingType: "preliminary",
    filingDate: "2025-08-31",
    ...SPLIT_FIELDS,
    ...o,
  };
}

function lot(id: string, o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm {
  return {
    ...createEmptyAcquisitionLot(),
    id,
    acquisitionDate: "2002-01-01",
    shareCount: "1000000",
    perShareAcquisitionPrice: "",
    acquisitionCause: "merger_split",
    preMergerAcquisitionDate: "2000-01-01",
    ...SPLIT_FIELDS,
    ...o,
  };
}

/** 일자별 다건(lots-only) — 분할 lot 1건 + 양도 단건 */
function lotsForm(o: Partial<StockTransferFormData> = {}, lots: AcquisitionLotForm[] = [lot("a")]): StockTransferFormData {
  return singleForm({
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionCause: "purchase",
    splitAcqOn: false, // 단건 토글은 lots 모드에서 inert
    acquisitionLots: lots,
    ...o,
  });
}

/** 분할 양도(split) — 매도 lot 1건 */
function splitForm(o: Partial<StockTransferFormData> = {}, lots: AcquisitionLotForm[] = [lot("a")]): StockTransferFormData {
  return lotsForm(
    {
      lotsMode: "split",
      acquisitionDate: "",
      transferDate: "",
      shareCount: "",
      perShareTransferPrice: "",
      transferLots: [{ id: "t1", transferDate: "2025-07-01", shareCount: "1000000", perShareTransferPrice: "20000" }],
      ...o,
    },
    lots,
  );
}

function runPipeline(f: StockTransferFormData) {
  const body = buildStockTransferApiBody(f);
  const parsed = stockSchema.safeParse(body);
  if (!parsed.success) throw new Error(`zod 실패: ${JSON.stringify(parsed.error.issues.slice(0, 3))}`);
  const coerced = coerceDates(parsed.data as Record<string, unknown>, [...STOCK_DATE_FIELDS]);
  return { body, parsed: parsed.data as Record<string, unknown>, input: buildEngineInput(coerced), result: calculateStockTransferTax(buildEngineInput(coerced)) };
}

const zodIssuePaths = (f: StockTransferFormData) => {
  const r = stockSchema.safeParse(buildStockTransferApiBody(f));
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};
const bodyLots = (f: StockTransferFormData) => buildStockTransferApiBody(f).acquisitionLots as Record<string, unknown>[];

describe("A. ①②③ 폼 상태", () => {
  it("A-1 ② 초기값 — 단건·lot 모두 꺼짐 · 6칸 빈칸", () => {
    const empty = {
      splitAcqOn: false,
      splitAcqPreSplitTotalCost: "",
      splitAcqPreSplitShares: "",
      splitAcqReducedShares: "",
      splitAcqDeliveredShares: "",
      splitAcqDeemedDividendAmount: "",
      splitAcqCashReceived: "",
    };
    expect(createInitialStockFormData()).toMatchObject(empty);
    expect(createEmptyAcquisitionLot()).toMatchObject(empty);
  });

  it("A-2 ③ normalize — 구 저장본(키 없음)은 꺼짐 · 오염된 문자열은 빈칸 · 값은 보존", () => {
    const legacy = normalizeStockFormData({});
    expect(legacy.splitAcqOn).toBe(false);
    expect(legacy.splitAcqPreSplitTotalCost).toBe("");
    const n = normalizeStockFormData({ splitAcqOn: true, splitAcqPreSplitTotalCost: "13,000,000,000", splitAcqReducedShares: "-3", splitAcqCashReceived: 5 });
    expect(n.splitAcqOn).toBe(true);
    expect(n.splitAcqPreSplitTotalCost).toBe("13,000,000,000");
    expect(n.splitAcqReducedShares).toBe(""); // 음수·문자 → 빈칸
    expect(n.splitAcqCashReceived).toBe("");  // 문자열 아님 → 빈칸
  });

  it("A-3 ③ normalize — lot 축(구 이력은 꺼짐 · 새 이력은 보존)", () => {
    const n = normalizeStockFormData({
      acquisitionLots: [
        { id: "old", acquisitionDate: "2020-01-01", shareCount: "1", perShareAcquisitionPrice: "1", acquisitionCause: "purchase" },
        { id: "new", acquisitionDate: "2002-01-01", shareCount: "1", perShareAcquisitionPrice: "1", acquisitionCause: "merger_split", ...SPLIT_FIELDS },
      ],
    });
    expect(n.acquisitionLots[0].splitAcqOn).toBe(false);
    expect(n.acquisitionLots[0].splitAcqPreSplitTotalCost).toBe("");
    expect(n.acquisitionLots[1]).toMatchObject(SPLIT_FIELDS);
  });
});

describe("B. ④ body — 술어 통과 + 토글 ON일 때만", () => {
  it("B-1 단건 ON: 6필드 · per_share 고정 · 합계 미전송 · 1주당 산출값(파생)", () => {
    const body = buildStockTransferApiBody(singleForm({ acquisitionActualInputMode: "total", acquisitionTotalPrice: "999" }));
    expect(body.splitAcquisition).toEqual({
      preSplitTotalCost: 13_000_000_000,
      preSplitShares: 5_000_000,
      reducedShares: 3_000_000,
      deliveredShares: 1_000_000,
    });
    expect(body.acquisitionActualInputMode).toBe("per_share");
    expect(body).not.toHaveProperty("acquisitionTotalPrice");
    expect(body.perShareAcquisitionPrice).toBe(7_800);
  });

  it("B-2 가산·차감 칸은 입력했을 때만 키를 싣는다(빈칸 = 해당 없음)", () => {
    const b = buildStockTransferApiBody(singleForm({ splitAcqDeemedDividendAmount: "1,200,000,000", splitAcqCashReceived: "300000000" }));
    expect(b.splitAcquisition).toMatchObject({ deemedDividendAmount: 1_200_000_000, cashReceived: 300_000_000 });
    expect(b.perShareAcquisitionPrice).toBe(8_700);
  });

  it("B-3 토글 OFF · 취득원인 매매 · 환산·매매사례 모드 · lots 모드의 단건 토글 — 미전송(inert)", () => {
    expect(buildStockTransferApiBody(singleForm({ splitAcqOn: false }))).not.toHaveProperty("splitAcquisition");
    expect(buildStockTransferApiBody(singleForm({ acquisitionCause: "purchase" }))).not.toHaveProperty("splitAcquisition");
    expect(buildStockTransferApiBody(singleForm({ acquisitionMode: "estimated" }))).not.toHaveProperty("splitAcquisition");
    expect(buildStockTransferApiBody(singleForm({ acquisitionMode: "sale_case" }))).not.toHaveProperty("splitAcquisition");
    expect(buildStockTransferApiBody(singleForm({ marketType: "foreign" as StockTransferFormData["marketType"] }))).not.toHaveProperty("splitAcquisition");
    expect(isSplitAcqOn(lotsForm({ acquisitionCause: "merger_split", splitAcqOn: true }))).toBe(false);
    // 분할 모드는 단건 원인이 「매매」로 파생된다
    expect(allowsSplitAcquisition(singleForm({ lotsMode: "split" }))).toBe(false);
  });

  it("B-4 lot(lots-only): ON lot에만 실린다 · 산출 단가 파생 · 다른 원인 lot은 미전송", () => {
    const f = lotsForm({}, [lot("a"), lot("p", { acquisitionCause: "purchase", perShareAcquisitionPrice: "10000", shareCount: "5" })]);
    const lots = bodyLots(f);
    expect(lots[0].splitAcquisition).toMatchObject({ deliveredShares: 1_000_000 });
    expect(lots[0].perShareAcquisitionPrice).toBe(7_800);
    expect(lots[1]).not.toHaveProperty("splitAcquisition");
    expect(lots[1].perShareAcquisitionPrice).toBe(10_000);
  });

  it("B-5 lot: 토글 OFF · 환산 모드 · 3중 패턴 default(acquisitionMode 빈값 = actual)", () => {
    expect(bodyLots(lotsForm({}, [lot("a", { splitAcqOn: false, perShareAcquisitionPrice: "5" })]))[0]).not.toHaveProperty("splitAcquisition");
    expect(isSplitAcqLotOn(lotsForm({ acquisitionMode: "estimated" }), lot("a"))).toBe(false);
    expect(isSplitAcqLotOn(lotsForm({ acquisitionMode: "" as StockTransferFormData["acquisitionMode"] }), lot("a"))).toBe(true);
    expect(isSplitAcqOn(singleForm({ acquisitionMode: "" as StockTransferFormData["acquisitionMode"] }))).toBe(true);
  });

  it("B-6 split(분할 양도)도 같은 매퍼 — lot에 실린다", () => {
    expect(bodyLots(splitForm())[0].splitAcquisition).toMatchObject({ preSplitShares: 5_000_000 });
  });
});

describe("C. ⑧ validate", () => {
  const s2 = (f: StockTransferFormData) => validateStep2Domestic(f);

  it("C-1 정상 입력 — 분할 취득 오류 없음 · 1주당/합계 칸 요구 없음", () => {
    const errs = s2(singleForm());
    expect(errs.filter((e) => e.field.startsWith("splitAcq") || e.field === "perShareAcquisitionPrice" || e.field === "acquisitionTotalPrice")).toEqual([]);
    expect(validateSplitAcquisition(singleForm({ acquisitionActualInputMode: "total", acquisitionTotalPrice: "" }))).toEqual([]);
  });

  it.each([
    ["splitAcqPreSplitTotalCost"],
    ["splitAcqPreSplitShares"],
    ["splitAcqReducedShares"],
    ["splitAcqDeliveredShares"],
  ] as const)("C-2 필수 %s 빈칸 → 차단(자동 0 금지)", (field) => {
    const errs = s2(singleForm({ [field]: "" }));
    expect(errs.some((e) => e.field === field && e.severity === "error")).toBe(true);
  });

  it("C-3 값 관계 — 감소 > 보유 · 총금액 < 0 · 교부주식수 0", () => {
    expect(validateSplitAcquisition(singleForm({ splitAcqReducedShares: "5000001" }))[0]?.field).toBe("splitAcqReducedShares");
    expect(validateSplitAcquisition(singleForm({ splitAcqCashReceived: "9000000000" }))[0]?.field).toBe("splitAcqCashReceived");
    expect(validateSplitAcquisition(singleForm({ splitAcqDeliveredShares: "0" }))[0]?.field).toBe("splitAcqDeliveredShares");
  });

  it("C-4 inert — 토글 OFF·환산 모드·취득원인 매매에서는 잘못된 값이 남아 있어도 막지 않는다", () => {
    const bad = { splitAcqReducedShares: "9999999999" };
    expect(validateSplitAcquisition(singleForm({ ...bad, splitAcqOn: false }))).toEqual([]);
    expect(validateSplitAcquisition(singleForm({ ...bad, acquisitionMode: "estimated" }))).toEqual([]);
    expect(validateSplitAcquisition(singleForm({ ...bad, acquisitionCause: "purchase" }))).toEqual([]);
  });

  it("C-5 토글 OFF면 종전처럼 1주당 취득가액 빈칸을 막는다(기존 동작 불변)", () => {
    const errs = s2(singleForm({ splitAcqOn: false, perShareAcquisitionPrice: "" }));
    expect(errs.some((e) => e.field === "perShareAcquisitionPrice")).toBe(true);
  });

  it("C-6 lot — 정상은 lot 단가 칸(0) 오류 없음(step1 분할·step2 다건 양쪽)", () => {
    expect(validateStep1Domestic(splitForm()).filter((e) => /perShareAcquisitionPrice|splitAcq/.test(e.field))).toEqual([]);
    expect(validateStep2Domestic(lotsForm()).filter((e) => /perShareAcquisitionPrice|splitAcq/.test(e.field))).toEqual([]);
  });

  it("C-7 lot — 필수 빈칸 · lot 주식수 > 교부주식수 · 산출 단가 0 → 차단 (잔량 lot ≤ 교부는 통과)", () => {
    const blank = validateSplitAcquisitionLots(lotsForm({}, [lot("a", { splitAcqReducedShares: "" })]));
    expect(blank.map((e) => e.field)).toEqual(["acquisitionLots[0].splitAcqReducedShares"]);
    const exceeds = validateSplitAcquisitionLots(lotsForm({}, [lot("a", { shareCount: "1000001" })]));
    expect(exceeds.map((e) => e.field)).toEqual(["acquisitionLots[0].splitAcqDeliveredShares"]);
    // 경계 = 교부주식수 · 잔량 lot(교부 1,000,000 중 400,000) 허용
    expect(validateSplitAcquisitionLots(lotsForm({}, [lot("a", { shareCount: "1000000" })]))).toEqual([]);
    expect(validateSplitAcquisitionLots(lotsForm({}, [lot("a", { shareCount: "400000" })]))).toEqual([]);
    const zero = validateSplitAcquisitionLots(lotsForm({}, [lot("a", { splitAcqPreSplitTotalCost: "0" })]));
    expect(zero).toHaveLength(1);
    // step1·step2가 같은 검사를 부른다
    expect(validateStep1Domestic(splitForm({}, [lot("a", { splitAcqReducedShares: "" })])).some((e) => e.field === "acquisitionLots[0].splitAcqReducedShares")).toBe(true);
    expect(validateStep2Domestic(lotsForm({}, [lot("a", { splitAcqReducedShares: "" })])).some((e) => e.field === "acquisitionLots[0].splitAcqReducedShares")).toBe(true);
  });

  it("C-8 lot — 다른 원인 lot·토글 OFF lot은 검사하지 않고 종전 단가 검사가 그대로다", () => {
    const f = lotsForm({}, [lot("p", { acquisitionCause: "purchase", splitAcqReducedShares: "", perShareAcquisitionPrice: "" })]);
    expect(validateSplitAcquisitionLots(f)).toEqual([]);
    expect(validateStep2Domestic(f).some((e) => e.field === "acquisitionLots[0].perShareAcquisitionPrice")).toBe(true);
  });
});

describe("D. ⑧↔⑫ 패리티 격자 — UI 통과 ↔ 서버 차단 모순 금지", () => {
  const mutations: Array<[string, Record<string, string>]> = [
    ["정상", {}],
    ["취득비용 0(허용)", { splitAcqPreSplitTotalCost: "0" }],
    ["보유 빈칸", { splitAcqPreSplitShares: "" }],
    ["감소 빈칸", { splitAcqReducedShares: "" }],
    ["교부 빈칸", { splitAcqDeliveredShares: "" }],
    ["감소 0", { splitAcqReducedShares: "0" }],
    ["감소 = 보유(경계)", { splitAcqReducedShares: "5000000" }],
    ["감소 > 보유", { splitAcqReducedShares: "5000001" }],
    ["금전 > 감소분+배당(음수)", { splitAcqCashReceived: "7800000001" }],
    ["금전 = 감소분(총액 0)", { splitAcqCashReceived: "7800000000" }],
    ["의제배당 가산", { splitAcqDeemedDividendAmount: "1200000000" }],
  ];

  it.each(mutations)("D-1 단건 — %s", (_label, m) => {
    const f = singleForm(m as Partial<StockTransferFormData>);
    const ui8 = validateSplitAcquisition(f).length > 0;
    const zod = zodIssuePaths(f).some((p) => p.startsWith("splitAcquisition"));
    // 빈칸 필수는 ④가 키를 싣지 않아 Zod가 required 위반으로 막는다 — 어느 쪽이든 「⑧ 차단 ⇔ ⑫ 차단」
    expect(zod, `⑧=${ui8} ⑫=${zod}`).toBe(ui8);
  });

  it.each(mutations)("D-2 lot — %s", (_label, m) => {
    const f = lotsForm({}, [lot("a", m as Partial<AcquisitionLotForm>)]);
    const ui8 = validateSplitAcquisitionLots(f).some((e) => !e.message.includes("(C-22)"));
    const zod = zodIssuePaths(f).some((p) => p.includes("splitAcquisition"));
    expect(zod, `⑧=${ui8} ⑫=${zod}`).toBe(ui8);
  });

  it("D-3 lot 주식수 > 교부주식수 — ⑧·⑫ 모두 차단 · 잔량 lot(≤ 교부)은 ⑧·⑫ 모두 통과", () => {
    const f = lotsForm({}, [lot("a", { shareCount: "1000001" })]);
    expect(validateSplitAcquisitionLots(f).length).toBeGreaterThan(0);
    expect(zodIssuePaths(f).some((p) => p.includes("splitAcquisition.deliveredShares"))).toBe(true);
    for (const n of ["1000000", "400000"]) {
      const ok = lotsForm({}, [lot("a", { shareCount: n })]);
      expect(validateSplitAcquisitionLots(ok)).toEqual([]);
      expect(zodIssuePaths(ok).some((p) => p.includes("splitAcquisition"))).toBe(false);
    }
  });

  it("D-4 ⑫ lot 실가 모드 게이트 — API 직호출로 환산·매매사례 모드에 splitAcquisition이 남아도 값을 보지 않는다(inert)", () => {
    const bad = lotsForm({}, [lot("a", { splitAcqReducedShares: "5000001", shareCount: "1100000" })]);
    const body = buildStockTransferApiBody(bad); // actual 모드 — ④가 싣는다
    const paths = (b: Record<string, unknown>) => {
      const r = stockSchema.safeParse(b);
      return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
    };
    expect(paths(body).some((p) => p.includes("splitAcquisition"))).toBe(true); // 대조: actual이면 막는다
    for (const mode of ["estimated", "sale_case"]) {
      expect(paths({ ...body, acquisitionMode: mode }).some((p) => p.includes("acquisitionLots") && p.includes("splitAcquisition"))).toBe(false);
    }
  });
});

describe("E. 폼 → body → Zod(⑫⑩) → ⑭ → 엔진 — 값이 취득가액까지 도달", () => {
  it("E-1 단건 — Zod가 strip하지 않고(⑫) ⑭가 엔진 input까지 싣고 7,800,000,000", () => {
    const { parsed, input, result } = runPipeline(singleForm());
    expect(parsed.splitAcquisition).toBeDefined();   // ⑫
    expect(input.splitAcquisition).toBeDefined();    // ⑭
    expect(result.acquisitionPrice).toBe(7_800_000_000);
    expect(result.splitAcquisitionDetail?.perShareCost).toBe(7_800);
  });

  it("E-2 단건 — 부분 양도·가산·차감", () => {
    expect(runPipeline(singleForm({ shareCount: "400000", totalIssuedShares: "10000000" })).result.acquisitionPrice).toBe(3_120_000_000);
    const withAdj = runPipeline(singleForm({ splitAcqDeemedDividendAmount: "1200000000", splitAcqCashReceived: "300000000" }));
    expect(withAdj.result.acquisitionPrice).toBe(8_700_000_000);
  });

  it("E-3 lot(lots-only) — acquisitionLots 통째 전달로 도달(⑫ lot 스키마 · ⑭)", () => {
    const { parsed, input, result } = runPipeline(lotsForm());
    expect((parsed.acquisitionLots as Record<string, unknown>[])[0].splitAcquisition).toBeDefined();
    expect(input.acquisitionLots?.[0].splitAcquisition).toBeDefined();
    expect(result.acquisitionPrice).toBe(7_800_000_000);
    expect(result.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", perShareCost: 7_800 });
  });

  it("E-3b 잔량 lot — 교부 1,000,000주 중 400,000주 lot: 1주당 7,800(교부 전체 기준) × 400,000 = 3,120,000,000", () => {
    const f = lotsForm({ shareCount: "400000" }, [lot("a", { shareCount: "400000" })]);
    const { result } = runPipeline(f);
    expect(result.acquisitionPrice).toBe(3_120_000_000);
    expect(result.lotSplitAcquisitionDetails?.[0]).toMatchObject({ lotId: "a", lotIndex: 0, perShareCost: 7_800 });
  });

  it("E-4 lot(분할 양도) — 같은 결과", () => {
    expect(runPipeline(splitForm()).result.acquisitionPrice).toBe(7_800_000_000);
  });

  it("E-5 토글 OFF 단건 — 종전과 같다(1주당 입력 그대로, echo 없음)", () => {
    const { result } = runPipeline(singleForm({ splitAcqOn: false, perShareAcquisitionPrice: "5000" }));
    expect(result.acquisitionPrice).toBe(5_000_000_000);
    expect(result.splitAcquisitionDetail).toBeUndefined();
  });
});
