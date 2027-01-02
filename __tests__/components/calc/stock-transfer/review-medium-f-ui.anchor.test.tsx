/**
 * @vitest-environment jsdom
 *
 * 주식 리뷰 묶음 F — 화면(⑤)·결과(⑦)
 * 설계: docs/02-design/features/stock-review-medium-F.design.md
 *
 * 손계산
 *  · ST-10: 10,000주 × (70,250 − 10,000) = 602,500,000 − 기본공제 2,500,000 = 과세표준 600,000,000.
 *    2017.12.31. 이전 대주주(중소 외·1년 이상)는 20% 단일세율 → 120,000,000.
 *  · ST-03: 비상장 2025 — 본인 2% < 4%, 합산 5% ≥ 4% → 대주주.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { MajorShareholderBlock } from "@/components/calc/stock-transfer/MajorShareholderBlock";
import { MajorThresholdTimeline } from "@/components/calc/stock-transfer/MajorThresholdTimeline";
import { CompanyTypeBlock } from "@/components/calc/stock-transfer/CompanyTypeBlock";
import { TradingVenueBlock } from "@/components/calc/stock-transfer/TradingVenueBlock";
import { StockPrelimMultiPeriodNotice } from "@/components/calc/stock-transfer/StockPrelimMultiPeriodNotice";
import { filingDeadlineRow, rateGroupLabel, rateLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { MajorShareholderResultCard } from "@/components/calc/results/StockMajorShareholderResultCard";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { StockTransferPenaltySection } from "@/components/calc/results/StockTransferPenaltySection";
import { MajorFlatRateBasisLines } from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { StockBurdenedDebtSection } from "@/components/calc/gift/StockBurdenedDebtSection";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type {
  StockTransferInput,
  StockTransferResult,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const text = () => document.body.textContent ?? "";
const D = (s: string) => new Date(s);

const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  marketType: "unlisted",
  transferDate: "2025-06-02",
  priorYearEndDate: "2024-12-31",
  selfShareRatio: "2",
  selfMarketCap: "0",
  combinedShareRatio: "5",
  combinedMarketCap: "0",
  ...o,
});

const block = (o: Partial<StockTransferFormData> = {}) =>
  render(<MajorShareholderBlock form={form(o)} onChange={() => {}} />);

describe("ST-03 ⑤ — 합산 카드와 토글", () => {
  const TOGGLE = "본인+특수관계인 합산 최대주주그룹 여부";

  it("비상장 — 토글 없이 합산 칸을 묻고, 합산 5%로 대주주", () => {
    block();
    expect(screen.queryByText(TOGGLE)).toBeNull();
    const card = screen.getByTestId("aggregated-holding-inputs").textContent ?? "";
    expect(card).toContain("특수관계인 합산 (영 §167의8①2호)");
    expect(card).toContain("양도일 당시 시행령을 따릅니다");
    expect(card).toContain("본인 지분을 포함한 합계. 합산할 사람이 없으면 본인 값을 넣습니다.");
    expect(text()).toContain("✓ 대주주");
    expect(text()).not.toContain("✗ 비대주주");
  });

  it("상장 2022-09-15 — 토글 없음 · 2016.3.31. 이전은 특수관계인 전부", () => {
    block({ marketType: "kospi", transferDate: "2022-09-15", priorYearEndDate: "2021-12-31" });
    expect(screen.queryByText(TOGGLE)).toBeNull();
    expect(text()).toContain("특수관계인 합산 — 2022.12.31. 이전 양도는 최대주주가 아니어도 합산합니다");
    cleanup();
    block({ marketType: "kospi", transferDate: "2016-03-31", priorYearEndDate: "2015-12-31" });
    expect(text()).toContain("특수관계인 전부를 합산합니다.");
  });

  it("상장 2023-09-15 — 토글이 있고, 끄면 합산값을 보지 않는다", () => {
    block({
      marketType: "kospi",
      transferDate: "2023-09-15",
      priorYearEndDate: "2022-12-31",
      selfShareRatio: "0.6",
      combinedShareRatio: "1.2",
    });
    expect(screen.getByText(TOGGLE)).toBeTruthy();
    expect(screen.queryByTestId("aggregated-holding-inputs")).toBeNull();
    expect(text()).toContain("✗ 비대주주");
  });

  it("ST-04 — 연도 중 취득 안내가 지분율 칸에 있고 새 입력 칸은 없다", () => {
    block();
    expect(text()).toContain(
      "사업연도 중 취득으로 기준 지분율에 이르렀다면, 취득일 이후 양도분은 취득 후 지분율을 입력합니다(영 §157⑨·§167의8①2호). 시가총액 기준에는 적용되지 않습니다.",
    );
  });
});

describe("ST-03 ⑤ — 부담부증여 합산 칸", () => {
  const renderGift = (marketType: string, giftDate: string, onUpdate: (u: EstateItem) => void = () => {}) =>
    render(
      <StockBurdenedDebtSection
        item={
          {
            id: "s1",
            name: "예제주식",
            category: "listed_stock",
            marketValue: 100_000_000,
            listedStockShares: 1000,
            assumedDebtForGift: 10_000_000,
            burdenedGiftStockTransferTax: { marketType, acquisitionDate: "2015-03-02", acquisitionMode: "actual" },
          } as unknown as EstateItem
        }
        onUpdate={onUpdate}
        mode="gift"
        transferDate={giftDate}
      />,
    );

  it.each([
    ["unlisted", "2025-06-02"],
    ["kospi", "2022-06-02"],
  ])("%s %s — 토글 없이 합산 칸", (market, date) => {
    renderGift(market, date);
    expect(screen.getByTestId("stock-bg-combined-ratio-s1")).toBeTruthy();
    expect(screen.queryByText("본인+특수관계인 지분 합계가 최대주주 (§157①1호 단서)")).toBeNull();
  });

  it("합산 시가총액 0은 0으로 저장한다(빈 칸만 미입력)", () => {
    const onUpdate = vi.fn();
    renderGift("unlisted", "2025-06-02", onUpdate);
    fireEvent.change(screen.getByTestId("stock-bg-combined-cap-s1"), { target: { value: "0" } });
    const patched = onUpdate.mock.calls[0][0] as EstateItem;
    expect(patched.burdenedGiftStockTransferTax?.combinedMarketCap).toBe(0);
  });
});

describe("ST-05 ⑤ — 포괄적 교환·이전", () => {
  const venue = (o: Partial<StockTransferFormData>, onChange = vi.fn()) => {
    render(
      <TradingVenueBlock
        form={form({
          marketType: "kospi",
          transferDate: "2026-05-20",
          priorYearEndDate: "2025-12-31",
          selfShareRatio: "0.1",
          combinedShareRatio: "",
          isOnMarketTransaction: false,
          ...o,
        })}
        onChange={onChange}
      />,
    );
    return onChange;
  };
  const OLD = "주식의 포괄적 교환·이전 또는 그 매수청구권 행사로 양도";
  const NEW = "주식의 포괄적 교환·이전으로 양도";

  it("비대주주 장외 2026 — 토글이 있고 켜면 값이 저장된다", () => {
    const onChange = venue({});
    expect(screen.getByText(OLD)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("switch")[1]);
    expect(onChange).toHaveBeenCalledWith({ isComprehensiveShareExchange: true });
  });

  it("2027-01-05 — 매수청구권을 뺀 제목", () => {
    venue({ transferDate: "2027-01-05", priorYearEndDate: "2026-12-31" });
    expect(screen.getByText(NEW)).toBeTruthy();
    expect(screen.queryByText(OLD)).toBeNull();
  });

  it.each([
    ["2017-06-30(단서 시행 전)", { transferDate: "2017-06-30", priorYearEndDate: "2016-12-31" }],
    ["장내 거래", { isOnMarketTransaction: true }],
  ])("%s — 토글 없음", (_, o) => {
    venue(o);
    expect(screen.queryByText(OLD)).toBeNull();
    expect(screen.queryByTestId("share-exchange-major-note")).toBeNull();
  });

  it("대주주 — 토글 대신 제외가 없다는 안내", () => {
    venue({ selfShareRatio: "3" });
    expect(screen.queryByText(OLD)).toBeNull();
    expect(screen.getByTestId("share-exchange-major-note").textContent).toContain(
      "대주주는 포괄적 교환·이전에도 과세 제외가 없습니다",
    );
  });
});

describe("ST-06·08 ⑤ — 안내 문구", () => {
  it("비상장 이력표에 K-OTC 벤처 구간표가 있고 조특법 §16·추정값 문구는 없다", () => {
    render(<MajorThresholdTimeline marketType="unlisted" />);
    const venture = screen.getByTestId("venture-kotc-threshold-table").textContent ?? "";
    expect(venture).toContain("2014-01-01 ~ 현재4.0%40억");
    expect(venture).toContain("50억");
    expect(venture).toContain("2000년 이전 기준은 확인 필요");
    expect(text()).not.toContain("조특법 §16");
    expect(text()).not.toContain("추정값");
  });

  it("상장 이력표는 §157", () => {
    render(<MajorThresholdTimeline marketType="kospi" />);
    expect(text()).toContain("코스피 (§157)");
    expect(text()).not.toContain("§157④");
  });

  it("회사 규모 — 중소기업 판정 시점", () => {
    render(<CompanyTypeBlock form={form()} onChange={() => {}} />);
    expect(text()).toContain("직전 사업연도 종료일 현재(그 해 신설법인은 양도일)");
    expect(text()).toContain("중견기업: 양도일 현재(영 §157의2)");
  });
});

function input(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.03, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0.03, combinedMarketCap: 0, priorYearEndDate: D("2016-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: D("2015-01-02"),
    transferDate: D("2017-09-15"), shareCount: 10_000, totalIssuedShares: 1_000_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 70_250, acquisitionMode: "actual", perShareAcquisitionPrice: 10_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
    filingType: "preliminary", filingDate: D("2017-11-30"), isElectronicFiling: false, filingViolation: "none", isFraudulent: false,
    isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
    ...o,
  } as StockTransferInput;
}

const BASIS_2017 =
  "소득세법 §104①11호 — 2017.12.31. 이전 양도분은 중소기업 외 대주주(1년 이상 보유) 20% 단일세율";

describe("ST-10 ⑦ — 대주주 단일세율 근거", () => {
  it("결과 화면 산출세액 아래 근거 1줄 · 신고서 세율 라벨 · 대주주 판정 카드에는 부칙 안내 없음", () => {
    const result = calculateStockTransferTax(input());
    expect(result.calculatedTax).toBe(120_000_000);
    expect(rateLabel(result)).toBe(`20% (${BASIS_2017})`);
    expect(rateGroupLabel(result)).toBe("20% 그룹 (대주주 단일세율 포함)");
    render(<StockTransferTaxResultView result={result} shareCount={10_000} />);
    expect(screen.getByTestId("major-flat-rate-basis").textContent).toBe(`적용 세율 20% — ${BASIS_2017}`);
    cleanup();
    render(<MajorShareholderResultCard result={result} />);
    expect(text()).not.toContain("단일세율");
  });

  it("매수 건이 1년 미만·이상으로 섞이면 30%도 함께 적는다", () => {
    const flat = calculateStockTransferTax(input());
    render(<MajorFlatRateBasisLines items={[{ ...flat, lotHoldingMix: "mixed", lotHoldingSplitsRate: true }]} />);
    expect(screen.getByTestId("major-flat-rate-basis").textContent).toBe(
      `적용 세율 20% — ${BASIS_2017} · 1년 미만 보유분은 30%`,
    );
  });

  it("부담부증여 결과 카드에도 근거가 나온다", () => {
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[calculateStockTransferTax(input())]} />);
    expect(screen.getByTestId("major-flat-rate-basis").textContent).toBe(`적용 세율 20% — ${BASIS_2017}`);
  });

  it("중소기업 대주주 1년 미만(2019) — 30% 그룹으로 적지 않는다", () => {
    const result = calculateStockTransferTax(
      input({
        isSmallMediumEnterprise: true,
        acquisitionDate: D("2019-01-02"),
        transferDate: D("2019-06-03"),
        priorYearEndDate: D("2018-12-31"),
        filingDate: D("2019-08-31"),
      }),
    );
    expect(result.calculatedTax).toBe(120_000_000);
    expect(rateGroupLabel(result)).toBe("20% 그룹 (대주주 단일세율 포함)");
  });

  it("합산 표 — 같은 근거는 한 번만, 누진이면 없음", () => {
    const flat = calculateStockTransferTax(input());
    const { container } = render(<MajorFlatRateBasisLines items={[flat, flat]} />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
    cleanup();
    const progressive = calculateStockTransferTax(
      input({ transferDate: D("2024-06-03"), priorYearEndDate: D("2023-12-31"), filingDate: D("2024-08-31") }),
    );
    render(<MajorFlatRateBasisLines items={[progressive]} />);
    expect(screen.queryByTestId("major-flat-rate-basis")).toBeNull();
  });
});

describe("ST-13 ⑦ — 2017.12.31. 이전 예정신고는 분기", () => {
  const q = calculateStockTransferTax(input({ transferDate: D("2017-02-15"), filingDate: D("2017-05-31") }));
  const h = calculateStockTransferTax(
    input({ transferDate: D("2024-06-03"), priorYearEndDate: D("2023-12-31"), filingDate: D("2024-08-31") }),
  );

  it("32행 — 분기만 / 반기만 / 섞임", () => {
    expect(filingDeadlineRow(false, false, [q]).text).toBe("예정신고: 분기 말일 + 2개월 / 확정신고: 다음연도 5월 31일");
    expect(filingDeadlineRow(false, false, [q]).basis).toBe("§105①2호 (양도일 분기 말일 + 2개월)");
    expect(filingDeadlineRow(false, false, [h]).text).toBe("예정신고: 반기 말일 + 2개월 / 확정신고: 다음연도 5월 31일");
    expect(filingDeadlineRow(false, false, [q, h]).text).toBe(
      "예정신고: 2017.12.31. 이전 양도분은 분기 말일, 2018.1.1. 이후는 반기 말일 + 2개월 / 확정신고: 다음연도 5월 31일",
    );
  });

  it("가산세 카드", () => {
    render(<StockTransferPenaltySection result={{ ...q, underReportPenalty: 1_000 }} filingViolation="non_report" />);
    expect(text()).toContain("양도일이 속하는 분기 말일 + 2개월 (2017.12.31. 이전 양도)");
    expect(text()).not.toContain("반기 말일");
  });

  it("여러 신고기간 안내 제목", () => {
    render(<StockPrelimMultiPeriodNotice periods={["2017년 1분기", "2017년 2분기"]} mixedClauses={false} />);
    expect(text()).toContain("예정신고 + 여러 신고기간 종목 합산");
    expect(text()).not.toContain("반기");
  });
});

describe("ST-05·03·11 ⑦ — 결과 표시", () => {
  it("포괄적 교환 — 과세 제외 사유·각주·판정 카드", () => {
    const result = calculateStockTransferTax(
      input({
        isMajorShareholder: false,
        selfShareRatio: 0.001,
        combinedShareRatio: 0.001,
        isOnMarketTransaction: false,
        isComprehensiveShareExchange: true,
        priorYearEndDate: D("2025-12-31"),
        transferDate: D("2026-05-20"),
        filingDate: D("2026-08-31"),
      }),
    );
    expect(result.exemptReason).toBe("share_exchange");
    render(<StockTransferTaxResultView result={result} shareCount={10_000} />);
    expect(text()).toContain("주식의 포괄적 교환·이전 과세 제외 (§94①3 가목 2) 단서)");
    expect(text()).toContain("과세대상이 아니어서 부과되지 않습니다");
    expect(text()).toContain("→ 비과세 (§94①3 가목 2) 단서 — 포괄적 교환·이전)");
    expect(text()).not.toContain("반대해석)에 따라");
  });

  it("합산으로 판정이 달라지면 판정 카드에 적는다", () => {
    const result = calculateStockTransferTax(
      input({
        marketType: "unlisted",
        selfShareRatio: 0.02,
        combinedShareRatio: 0.05,
        priorYearEndDate: D("2024-12-31"),
        transferDate: D("2025-06-02"),
        filingDate: D("2025-08-31"),
      }),
    );
    render(<MajorShareholderResultCard result={result} />);
    expect(screen.getByTestId("major-aggregated-note")).toBeTruthy();
    expect(text()).toContain("K-OTC(자본시장법 시행령 §178①)로 거래되는 벤처기업 주식은 40억원");
  });

  it("2016 이전 안내·벤처 배지 시총", () => {
    const result = {
      taxCategory: "unlisted_major",
      isExempt: false,
      appliedThreshold: {
        marketType: "unlisted",
        priorYearEndDate: "2004-12-31",
        fromDate: "2005-08-05",
        shareRatio: 0.05,
        marketCap: 10_000_000_000,
        isVentureRule: true,
        ruleSource: "§167의8①2호_벤처",
      },
    } as unknown as StockTransferResult;
    render(<MajorShareholderResultCard result={result} />);
    expect(text()).toContain("2016.12.31. 이전 기준은 당시 조문 번호가 다릅니다");
    expect(text()).toContain("비상장 벤처기업 임계 적용 (시총 100억)");
  });
});
