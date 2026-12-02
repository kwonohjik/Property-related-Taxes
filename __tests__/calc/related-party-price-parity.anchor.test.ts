/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — ⑧↔⑫ 격자 전수 대조 (계획서 §7.4 · 메모리 feedback_fe8_vs_12_parity_grid)
 *
 * 같은 **폼**을 세 층에 넣어 결론이 같은지 본다:
 *   ⑧ `validateRelatedPartyPrice`(폼 → ④ 본문 → `evaluateRelatedPartyPrice`) · ⑫ Zod(`propertySchema` — ④ 본문 그대로) · route(POST).
 * 「⑧은 통과, ⑫는 차단」(또는 반대) 모순이 없다는 증거. rp 칸에 대한 판정만 비교한다(다른 필수 입력 오류는 이 격자의 대상이 아니다).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { relatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";
import { RELATED_PARTY_PRICE_BODY_KEYS } from "@/lib/calc/related-party-price-scope";
import { validateRelatedPartyPrice } from "@/lib/calc/transfer-tax-validate-related-party-price";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE } from "@/lib/calc/related-party-price-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const rpKeys = new Set<string>(RELATED_PARTY_PRICE_BODY_KEYS);

function base(asset: Partial<AssetForm> = {}, form: Partial<TransferFormData> = {}): TransferFormData {
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2018-06-01",
    fixedAcquisitionPrice: "100000000",
    actualSalePrice: "1000000000",
    ...asset,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: "1000000000", assets: [a], ...form } as TransferFormData;
}

const SALE: Partial<AssetForm> = { rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" };
const ACQ: Partial<AssetForm> = { rpAcqCounterparty: "related_person", rpAcqMarketValue: "500000000", rpAcqGiftTaxed: "yes" };

interface Layers {
  /** ⑧ 차단 메시지(없으면 null) */
  v8: string | null;
  /** ⑧이 낸 첫 평가 이슈 */
  firstPath: string | undefined;
  /** ⑫ Zod의 rp 이슈 경로 */
  zodRpPaths: string[];
  /** route 400의 rp fieldErrors 경로 */
  routeRpPaths: string[];
  body: Record<string, unknown> | null;
}

async function layers(form: TransferFormData): Promise<Layers> {
  const scope = relatedPartyFormScope(form);
  const v8 = validateRelatedPartyPrice(form, "자산 1");
  if (!scope.body) return { v8, firstPath: undefined, zodRpPaths: [], routeRpPaths: [], body: null };
  const body = JSON.parse(JSON.stringify(scope.body)) as Record<string, unknown>;
  const zod = propertySchema.safeParse(body);
  const zodRpPaths = zod.success ? [] : zod.error.issues.map((i) => i.path.join(".")).filter((p) => rpKeys.has(p.split(".")[0]) || p.includes(".rp"));
  const res = await POST(new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const j: J = await res.json();
  const routeRpPaths = res.status === 400 ? Object.keys(j.error?.fieldErrors ?? {}).filter((p) => rpKeys.has(p.split(".")[0]) || p.includes(".rp")) : [];
  return { v8, firstPath: scope.evaluation?.issues[0]?.path, zodRpPaths, routeRpPaths, body };
}

/** [이름, 폼] — 차단 여부는 기대하지 않고 세 층의 일치만 본다(차단 격자는 아래 개별 단언) */
const GRID: Array<[string, () => TransferFormData]> = [
  ["정상 양도측 특수관계인", () => base(SALE)],
  ["정상 양도측 법인(처분 있음·대가>시가)", () => base({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: "500000000", rpSaleCorpDisposition: "yes" })],
  ["법인에 대가 ≤ 시가(반대 방향)", () => base({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: "1000000000", rpSaleCorpDisposition: "yes" })],
  ["시가 미입력", () => base({ rpSaleCounterparty: "related_person" })],
  ["비특수 정당한 사유 미선택", () => base({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "500000000" })],
  ["법인 소득처분 미선택", () => base({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: "500000000" })],
  ["정상 취득측", () => base(ACQ, { transferDate: "2026-06-01" })],
  ["취득측 증여세 과세 여부 미선택", () => base({ rpAcqCounterparty: "related_person", rpAcqMarketValue: "500000000" })],
  ["취득측 법인 처분금액 필수", () => base({ rpAcqCounterparty: "related_corp", rpAcqMarketValue: "500000000", rpAcqCorpDisposition: "yes" })],
  ["취득측 법인 처분금액 입력", () => base({ rpAcqCounterparty: "related_corp", rpAcqMarketValue: "500000000", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: "20000000" })],
  ["양도 2016-12-31(양도측 하한 전)", () => base(SALE, { transferDate: "2016-12-31" })],
  ["양도 2017-01-01(양도측 하한 당일)", () => base(SALE, { transferDate: "2017-01-01" })],
  ["취득 2015-12-31(취득측 하한 전)", () => base({ ...ACQ, acquisitionDate: "2015-12-31" })],
  ["취득 2016-01-01(취득측 하한 당일)", () => base({ ...ACQ, acquisitionDate: "2016-01-01" })],
  // 후속 PR-A — 특수관계 없는 법인(양도측 나목 2026.1.1. 시행 · 취득측 비특수 경로) · 취득측 특수관계법인 시가 선택
  ["법인(비특수) 2026 양도 · 처분 없음", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "no" })],
  ["법인(비특수) 2026 양도 · 처분 있음(v1 미지원)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes" })],
  ["법인(비특수) 2026 양도 · 처분 모름(확인 필요)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "unknown" })],
  ["법인(비특수) 2026 양도 · 처분 미선택", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" })],
  ["법인(비특수) 2025-12-31 양도 · 처분 미선택(나목 시행 전)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" }, { transferDate: "2025-12-31" })],
  ["법인(비특수) 2025-12-31 양도 · 남은 처분 있음 값 무시", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes" }, { transferDate: "2025-12-31" })],
  ["법인(비특수) 2026-01-01 양도 · 처분 미선택(나목 시행 당일)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" }, { transferDate: "2026-01-01" })],
  ["법인(비특수) 양도 · 정당한 사유 미선택", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleCorpDisposition: "no" })],
  ["개인(비특수) 2026 양도 · 처분 질문 없음", () => base({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" })],
  ["법인(비특수) 양도 2016-12-31(양도측 하한 전)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" }, { transferDate: "2016-12-31" })],
  ["취득측 법인(비특수) 정상", () => base({ rpAcqCounterparty: "unrelated_corp", rpAcqMarketValue: "500000000", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" })],
  ["취득측 법인(비특수) 증여세 과세 여부 미선택", () => base({ rpAcqCounterparty: "unrelated_corp", rpAcqMarketValue: "500000000", rpAcqJustifiableReason: "none" })],
  ["취득측 법인(비특수) 시가 미입력(필수)", () => base({ rpAcqCounterparty: "unrelated_corp", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" })],
  ["취득측 특수관계법인 시가 미입력 + 처분금액", () => base({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: "20000000" })],
  ["취득측 특수관계법인 시가 미입력 + 처분금액 미입력", () => base({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes" })],
  ["취득측 특수관계법인 시가 미입력 + 처분 없음", () => base({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "no" })],
  // 구조 차단 — 양도측
  ["건물(상업용) 자산", () => base({ ...SALE, assetKind: "commercial_building" })],
  ["일반건물 자산", () => base({ ...SALE, assetKind: "general_building" })],
  ["입주권(재개발)", () => base({ ...SALE, assetKind: "right_to_move_in" })],
  ["완공 재개발 APT", () => base({ ...SALE, assetKind: "redevelopment_apt" })],
  ["함께 양도(자산 2건)", () => base(SALE, { assets: [base(SALE).assets[0], { ...makeDefaultAsset(2), assetKind: "land" }], assetSplitMode: "companion" })],
  ["다필지", () => base({ ...SALE, parcelMode: true, parcels: [{ id: "p1", acquisitionDate: "2018-06-01", acquisitionMethod: "actual", acquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0", useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "", compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same" }] })],
  ["부담부증여", () => base({ ...SALE, transferType: "burdened_gift" })],
  ["지분 50%(나머지 타인)", () => base({ ...SALE, ownershipNumerator: "50", ownershipDenominator: "100", ownershipRemainderThirdParty: "yes" })],
  ["공익수용", () => base({ ...SALE, transferCause: "public_expropriation" })],
  ["경매·공매", () => base({ ...SALE, isAuctionTransfer: true })],
  ["겸용주택", () => base({ ...SALE, assetKind: "housing", isMixedUseHouse: true })],
  ["별개 취득(토지·건물)", () => base({ ...SALE, assetKind: "housing", hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2018-01-01" })],
  ["이월과세 취득", () => base({ ...SALE, acquisitionCause: "carryover_gift" })],
  // 취득측 전용 차단
  ["취득원인 상속", () => base({ ...ACQ, acquisitionCause: "inheritance", inheritanceStartDate: "2018-06-01" })],
  ["취득원인 증여", () => base({ ...ACQ, acquisitionCause: "gift" })],
  ["환산 취득", () => base({ ...ACQ, useEstimatedAcquisition: true, standardPriceAtAcq: "50000000", standardPriceAtTransfer: "200000000" })],
  ["감정 취득", () => base({ ...ACQ, isAppraisalAcquisition: true })],
  ["매매사례 취득", () => base({ ...ACQ, isSalesCaseAcquisition: true, similarSalesValue: "100000000" })],
  ["취득가액 미입력", () => base({ ...ACQ, fixedAcquisitionPrice: "" })],
  // 양도측은 취득 방식과 무관(허용)
  ["양도측 + 환산 취득", () => base({ ...SALE, useEstimatedAcquisition: true, standardPriceAtAcq: "50000000", standardPriceAtTransfer: "200000000" })],
  ["양도측 + 상속 취득", () => base({ ...SALE, acquisitionCause: "inheritance", inheritanceStartDate: "2018-06-01" })],
  // 양쪽
  ["양쪽 모두", () => base({ ...SALE, ...ACQ })],
];

describe("⑧ ↔ ⑫ ↔ route 격자 — 폼 단위 전수 대조", () => {
  it.each(GRID)("%s", async (_name, make) => {
    const l = await layers(make());
    expect(l.body, "④ 본문을 만들 수 있어야 격자가 의미 있다").not.toBeNull();
    const blocked8 = l.v8 !== null;
    const blocked12 = l.zodRpPaths.length > 0;
    expect(blocked8, `⑧=${l.v8} / ⑫ rp 경로=${l.zodRpPaths.join(",")}`).toBe(blocked12);
    // route는 ⑫와 같은 스키마 — rp 이슈가 있으면 400에 그 칸이 실린다
    expect(l.routeRpPaths.length > 0).toBe(blocked12);
    if (blocked8) {
      // ⑧의 첫 이슈 칸이 ⑫ 이슈 목록에 있고 ⑧ 메시지가 ⑫와 같은 문구를 쓴다
      expect(l.zodRpPaths).toContain(l.firstPath);
    }
  });

  it("격자가 차단·통과를 모두 담는다 (구별력 바닥)", async () => {
    const outcomes = await Promise.all(GRID.map(async ([, make]) => (await layers(make())).v8 !== null));
    expect(outcomes.filter(Boolean).length).toBeGreaterThanOrEqual(22);
    expect(outcomes.filter((b) => !b).length).toBeGreaterThanOrEqual(15);
  });

  it("상대방 해당 없음이면 같은 구조에서도 ⑧이 막지 않는다 — 종전 경로 그대로(회귀 0)", async () => {
    for (const [name, make] of GRID) {
      const f = make();
      const a0 = { ...f.assets[0], rpSaleCounterparty: "none" as const, rpAcqCounterparty: "none" as const };
      expect(validateRelatedPartyPrice({ ...f, assets: [a0, ...f.assets.slice(1)] }, "자산 1"), name).toBeNull();
    }
  });
});

describe("차단 사유 — 대표 코드와 문구", () => {
  const codeOf = (f: TransferFormData) => relatedPartyFormScope(f).evaluation?.issues[0]?.code;
  it.each([
    ["상업용 건물", () => base({ ...SALE, assetKind: "commercial_building" }), "asset_type"],
    ["부담부증여", () => base({ ...SALE, transferType: "burdened_gift" }), "burdened_gift"],
    ["지분", () => base({ ...SALE, ownershipNumerator: "50", ownershipDenominator: "100", ownershipRemainderThirdParty: "yes" }), "share"],
    ["공익수용", () => base({ ...SALE, transferCause: "public_expropriation" }), "expropriation_auction"],
    ["취득원인 증여(취득측)", () => base({ ...ACQ, acquisitionCause: "gift" }), "acq_cause"],
    ["환산 취득(취득측)", () => base({ ...ACQ, useEstimatedAcquisition: true, standardPriceAtAcq: "50000000", standardPriceAtTransfer: "200000000" }), "acq_mode"],
    ["양도 하한 전", () => base(SALE, { transferDate: "2016-12-31" }), "before_effective_date"],
    ["시가 미입력", () => base({ rpSaleCounterparty: "related_person" }), "market_value_required"],
    ["법인 대가 ≤ 시가", () => base({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: "1000000000", rpSaleCorpDisposition: "yes" }), "related_corp_not_above_market"],
    ["특수관계 없는 법인 처분 있음(나목)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "yes" }), "unrelated_corp_disposition_unsupported"],
    ["특수관계 없는 법인 처분 미선택(2026)", () => base({ rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "500000000", rpSaleJustifiableReason: "none" }), "corp_disposition_required"],
    ["취득측 비특수 법인 시가 미입력", () => base({ rpAcqCounterparty: "unrelated_corp", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" }), "market_value_required"],
  ] as Array<[string, () => TransferFormData, string]>)("%s → %s", (_n, make, code) => {
    expect(codeOf(make())).toBe(code);
  });
});

describe("⑧ 연결 — validateStep(0) · 다건", () => {
  it("범위 밖 + 상대방 선택 → 단계 검증이 이유와 함께 막는다 · 입력칸은 rp 상대방 칸 · 첫 자산 카드", () => {
    const f = base({ ...SALE, acquisitionDate: "2010-01-01", addressJibun: "서울특별시 종로구 청운동 1-1" }, { transferDate: "2016-12-31" });
    const issues = collectStepIssues(0, f);
    const rp = issues.find((i) => i.field === "rpSaleCounterparty");
    expect(rp, JSON.stringify(issues.map((i) => [i.field, i.message]))).toBeDefined();
    expect(rp?.message).toContain("2017");
    expect(rp?.assetIndex).toBe(0);
  });

  it("같은 폼에서 상대방을 「해당 없음」으로 되돌리면 막힘이 풀린다(막다른 길 아님)", () => {
    const f = base({ ...SALE, rpSaleCounterparty: "none", acquisitionDate: "2010-01-01", addressJibun: "서울특별시 종로구 청운동 1-1" }, { transferDate: "2016-12-31" });
    expect(collectStepIssues(0, f).find((i) => i.field === "rpSaleCounterparty")).toBeUndefined();
  });

  it("다건(연간 합산)에서는 상대방을 골랐다면 막는다 — ⑫ MULTI_REJECT_RULES와 같은 문구", () => {
    expect(validateMultiSupportedMode(base(SALE) as never)).toBe(MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE);
    expect(validateMultiSupportedMode(base(ACQ) as never)).toBe(MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE);
    expect(validateMultiSupportedMode(base() as never)).toBeNull();
  });
});
