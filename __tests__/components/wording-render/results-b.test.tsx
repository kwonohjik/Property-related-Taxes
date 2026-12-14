/**
 * 문구 미확인 31건 중 결과 화면 B —
 *  주식 결과(16·17) · 가업 상세 카드(18) · 겸용 4부분(19·20) · 이월과세 비교(21) · 상세명세 빌더(22·23)
 *  · 키움 자동조회(26·27) · 대주주 대차/PEF(28)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput, AcquisitionLot, TransferLot } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-types";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { RuleBadges } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import { MixedUseCalculationSections } from "@/components/calc/results/mixed-use/MixedUseCalculationSections";
import { calcMixedUseTransferTaxIdN } from "../../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { CarryoverComparisonCard } from "@/components/calc/results/transfer/CarryoverComparisonCard";
import type { CarryoverTaxationDetail } from "@/lib/tax-engine/types/transfer-carryover.types";
import { setAggregateProcedureItems } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { buildRedevPerAssetForTransfer } from "@/components/calc/results/transfer/DetailedStatementRedevelopmentBuilders";
import { KiwoomAutoFetchButton } from "@/components/calc/stock-transfer/KiwoomAutoFetchButton";
import { KiwoomPostListingAutoFetchButton } from "@/components/calc/stock-transfer/KiwoomPostListingAutoFetchButton";
import { MajorShareholderBlock } from "@/components/calc/stock-transfer/MajorShareholderBlock";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { expectRendered, bodyText } from "./_helpers";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ───────────────────────── 주식 ─────────────────────────
function stockInput(over: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "unlisted", isMajorShareholder: true, selfShareRatio: 0.6, selfMarketCap: 2_000_000_000,
    isLargestShareholderGroup: false, combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2024-12-31"),
    isSmallMediumEnterprise: true, isMidsizeEnterprise: false, isVentureCompany: false, isKOTCTrading: false,
    isListedSmallShareholder: false, isQualifyingBlockShareholder: false, isHeavyRealEstateForRate: false,
    isHeavyRealEstateForValuation: false, acquisitionDate: new Date("2020-01-01"), transferDate: new Date("2025-07-01"),
    shareCount: 1200, totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual",
    transferActualInputMode: "per_share", perShareTransferPrice: 18_000, acquisitionMode: "actual", acquiredBeforeListing: false,
    tradingHaltAtTransfer: false, bookLost: false, expenseMode: "estimated", filingType: "preliminary",
    filingDate: new Date("2025-08-31"), isElectronicFiling: false, filingViolation: "none", isFraudulent: false,
    isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
    ...over,
  } as StockTransferInput;
}

describe("주식 — 미확인 문구 렌더", () => {
  it("[16] 분할 매수(로트 매칭) 결과 — 보유기간 줄 아래 안내", () => {
    const acquisitionLots: AcquisitionLot[] = [
      { id: "a", acquisitionDate: new Date("2020-01-01"), shareCount: 1000, perShareAcquisitionPrice: 10_000, acquisitionCause: "purchase" },
      { id: "b", acquisitionDate: new Date("2023-01-01"), shareCount: 500, perShareAcquisitionPrice: 20_000, acquisitionCause: "purchase" },
    ];
    const transferLots: TransferLot[] = [
      { id: SYNTH_SINGLE_TRANSFER_ID, transferDate: new Date("2025-07-01"), shareCount: 1200, perShareTransferPrice: 18_000 },
    ];
    const r = calculateStockTransferTax(
      stockInput({
        acquisitionLots, transferLots, costAllocationMethod: "specific",
        specificMatchings: [
          { transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: "a", shareCount: 1000 },
          { transferLotId: SYNTH_SINGLE_TRANSFER_ID, acquisitionLotId: "b", shareCount: 200 },
        ],
      }),
    );
    expect(r.lotMatchingDetail).toBeDefined();
    render(<StockTransferTaxResultView result={r} shareCount={1200} filingViolation="none" isFraudulent={false} isInternationalTransaction={false} />);
    expectRendered("※ 분할 매수 시 매수분별 보유기간 상세는 아래 로트별 매칭 카드 참조");
  });

  it("[17] 주식 결과 배지 — 다목 요건 미충족 규칙 키를 사용자 말로", () => {
    render(<RuleBadges appliedRules={["다목요건미충족폴백"] as never} />);
    expectRendered("다목 요건 미충족 — 일반 규정 적용");
    expect(bodyText()).not.toContain("폴백");
  });
});

// ───────────────────────── 상속 가업 상세 카드 ─────────────────────────
describe("가업상속 상세 카드 — 미확인 문구 렌더", () => {
  it("[18] 중견기업 200% 한도 카드 제목", () => {
    const detail = {
      eligible: true, operatingYears: 25, appliedCap: 30_000_000_000, finalValue: 5_000_000_000, deduction: 5_000_000_000,
      appliedRate: 1, usedDirectInput: false, breakdown: [],
      mediumGuard: { taxIfNoFBD: 100_000_000, cap200pct: 200_000_000, otherEstateNet: 50_000_000, exceeded: false, active: true },
    } as never;
    render(<FamilyBusinessDetailCard detail={detail} triggerLabel="가업" triggerValue="x" deathDate="2025-03-01" />);
    expectRendered("§18의2② 200% 한도 (중견기업)");
  });
});

// ───────────────────────── 겸용 Case A 4부분 ─────────────────────────
describe("겸용 Case A — 미확인 문구 렌더", () => {
  const asset = {
    isMixedUseHouse: true, residentialFloorArea: 37.79, nonResidentialFloorArea: 80.23, buildingFootprintArea: 118.02,
    totalLandArea: 198.3, landAcquisitionDate: new Date("1985-01-01"), buildingAcquisitionDate: new Date("1985-01-01"),
    transferStandardPrice: { housingPrice: 380_000_000, commercialBuildingPrice: 7_461_390, landPricePerSqm: 3_300_000 },
    acquisitionStandardPrice: { housingPrice: undefined, commercialBuildingPrice: 6_890_152, landPricePerSqm: 570_058 },
    isOneHouseExempt: false, isMetropolitanArea: true, zoneType: "residential", residencePeriodYears: 0,
    usePreHousingDisclosure: true,
    preHousingDisclosure: {
      firstDisclosureDate: new Date("2005-01-01"), firstDisclosureHousingPrice: 150_000_000,
      landPricePerSqmAtAcquisition: 570_058, buildingStdPriceAtAcquisition: 3_587_026,
      landPricePerSqmAtFirstDisclosure: 1_700_000, buildingStdPriceAtFirstDisclosure: 3_249_940,
      transferHousingPrice: 380_000_000, landPricePerSqmAtTransfer: 3_300_000, buildingStdPriceAtTransfer: 3_514_470,
      commercialBuildingStdPriceAtAcq: 6_890_152, commercialBuildingStdPriceAtFirstDisclosure: 6_257_940,
      commercialBuildingStdPriceAtTransfer: 7_461_390, totalTransferPriceForFourPart: 1_300_000_000,
    },
    partialUsageChange: { direction: "house_to_commercial", usageChangeDate: new Date("2011-08-05") },
  } as unknown as MixedUseAssetInput;

  it("[19][20] 4부분 안분 모드 — 주택부분 환산취득가·환산 개별주택가격 줄", () => {
    const b = calcMixedUseTransferTaxIdN(1_300_000_000, new Date("2023-02-16"), asset, makeMockRates());
    expect(b.housingPart.phdResult?.fourPartApportionment).toBeDefined();
    const OPEN = { apportion: true, housing: true, commercial: true, nbl: true, total: true };
    render(
      <MixedUseCalculationSections
        breakdown={b} selectedPrintIds={new Set()} openSections={OPEN}
        toggleSection={() => {}} allSectionsOpen setAllSections={() => {}}
      />,
    );
    expectRendered("4부분 안분 — 주택부분 = 주택토지분");
    expectRendered("▸ 환산 개별주택가격 (4부분 안분)");
  });
});

// ───────────────────────── 이월과세 비교 카드 ─────────────────────────
describe("이월과세 — 미확인 문구 렌더", () => {
  it("[21] 1세대1주택 배제 · 출처 echo 없음(옛 결과) → 「사용자 선언 또는 자동 판정」", () => {
    const scenario = { acquisitionPrice: 3e8, transferGain: 2e8, longTermHoldingDeduction: 0, taxBase: 2e8, determinedTax: 5e7 };
    const detail = {
      isEligible: false, applicablePeriodYears: 10, exclusionReason: "one_house_exemption",
      scenarioA: scenario, scenarioB: scenario, adoptedScenario: "B", comparisonExclusion: false,
    } as unknown as CarryoverTaxationDetail;
    render(<CarryoverComparisonCard detail={detail} />);
    expectRendered("사용자 선언 또는 자동 판정");
  });
});

// ───────────────────────── 상세명세 빌더 ─────────────────────────
describe("상세명세 빌더 — 미확인 문구", () => {
  it("[22] 양도차손 통산 — 엔진 단계에 formula가 없을 때(옛 이력)만 대체 문구", () => {
    const items = new Map();
    setAggregateProcedureItems(items, { steps: [{ label: "양도차손 통산 (§102②)", amount: 0 }] } as never);
    expect(items.get("lossOffset").formula).toBe("그룹 내 통산 + 타군 비례 안분 (잔여 차손 소멸, 이월 불인정)");
    // 엔진이 formula를 주면(현행 경로) 엔진 문장이 우선한다 — 대체 문구는 안 뜬다
    const items2 = new Map();
    setAggregateProcedureItems(items2, { steps: [{ label: "양도차손 통산 (§102②)", amount: 0, formula: "엔진 문장" }] } as never);
    expect(items2.get("lossOffset").formula).toBe("엔진 문장");
  });

  it("[23] 입주권(납부) 재개발 — 「인가후분 = 0으로 채움」 행은 명세에서 빠져 화면에 안 뜬다", () => {
    const z = { apportionedTransfer: 0, apportionedAcquisition: 0, gain: 0, lthd: 0 };
    const redev = { preApproval: { ...z }, postApprovalExistingHouse: { ...z }, settlement: { ...z }, salePriceTotal: 0 } as never;
    const rows = buildRedevPerAssetForTransfer(redev, 0, "right", "pay");
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => r.label.includes("인가후분 = 0으로 채움"))).toBe(false);
    expect(rows.some((r) => r.label.includes("§95② 본문 괄호 (장기보유특별공제 공제율 0%)"))).toBe(true);
  });
});

// ───────────────────────── 키움 자동조회 ─────────────────────────
describe("키움 자동조회 — 미확인 문구 렌더", () => {
  const route = (extra: object = {}) =>
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        stockCode: "005930", stockName: "삼성전자", marketType: "KOSPI", transferDate: "2025-02-19",
        slotDates: ["2025-02-17", "2025-02-18", "2025-02-19"], closingPrices: [100_000, 101_000, 102_000],
        weekendLabels: ["", "", ""], tradingDays: 3, sum: 303_000, average: 101_000, tradingHalt: false, adminIssue: false, ...extra,
      }),
    }) as unknown as Response);

  it("[26] 양도일 키움 자동조회 — 일자별 종가 펼침의 평균 산식", async () => {
    vi.stubGlobal("fetch", route());
    render(<KiwoomAutoFetchButton securityCode="005930" transferDate="2025-02-19" marketType="kospi" tradingHalt={false} onFill={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /키움 자동조회/ }));
    await waitFor(() => expect(bodyText()).toContain("일자별 종가"));
    fireEvent.click(screen.getByRole("button", { name: /일자별 종가/ }));
    expectRendered("평균 = 합계를 거래일 수로 나눈 값(원 미만 절사) =");
  });

  it("[27] 상장 후 1개월 키움 자동조회 — 일자별 종가 펼침의 평균 산식", async () => {
    vi.stubGlobal("fetch", route({ listingDate: "2025-02-17" }));
    render(<KiwoomPostListingAutoFetchButton securityCode="005930" listingDate="2025-02-17" marketType="kospi" tradingHalt={false} onFill={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /키움 자동조회/ }));
    await waitFor(() => expect(bodyText()).toContain("일자별 종가"));
    fireEvent.click(screen.getByRole("button", { name: /일자별 종가/ }));
    expectRendered("평균 = 합계를 거래일 수로 나눈 값(원 미만 절사) =");
  });
});

// ───────────────────────── 대주주 대차·PEF ─────────────────────────
describe("대주주 — 미확인 문구 렌더", () => {
  it("[28] 양도일 2013.2.15. 이후 + 대차 주식 입력 → 자동 가산 안내", () => {
    const form = {
      ...createInitialStockFormData(), marketType: "kospi", transferDate: "2025-06-30", lentSharesCount: "1000",
    } as StockTransferFormData;
    render(<MajorShareholderBlock form={form} onChange={() => {}} />);
    expectRendered("✓ 양도일 2013.2.15. 이후 — 지분율에 자동 가산합니다. 시가총액 가산은 사용자 입력 책임 (가격 외부 의존).");
  });
});
