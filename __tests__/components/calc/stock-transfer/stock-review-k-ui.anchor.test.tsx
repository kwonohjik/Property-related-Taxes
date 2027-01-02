/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 K 묶음 — 화면 (설계서 docs/02-design/features/stock-review-medium-K.design.md §2·§3·§5·§7)
 *
 * ST-69 외화차입 환차익 고지 · ST-70 다종목 마지막이 국외주식일 때 환율 환산 카드
 * ST-72·73 실제 양도 공제 문구와 2년 기한 · ST-75 세율 근거 가목·나목
 */
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { Step3 } from "@/app/calc/stock-transfer-tax/steps/Step3";
import { ExitTaxResultCard } from "@/components/calc/results/ExitTaxResultCard";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { MarketTypeBlock } from "@/components/calc/stock-transfer/MarketTypeBlock";
import { FOREIGN_UNSUPPORTED_ITEMS } from "@/lib/calc/transfer-foreign-messages";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { ExitTaxInput } from "@/lib/tax-engine/stock-transfer/types/exit-tax.types";
import type { ForeignStockInput, ForeignStockResult } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import type { StockTransferInput, StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { F1, F1_SOLD, H1, exitForm } from "../../../_helpers/exit-tax-2027-form";
import { dom } from "../../../tax-engine/stock-transfer/_helpers/filing-unit-inputs";
import { FOREIGN_BASE, FOREIGN_CARRYOVER } from "../../../tax-engine/stock-transfer/foreign-carryover-97-2-fixtures";

vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const text = () => document.body.textContent ?? "";
const count = (needle: string) => text().split(needle).length - 1;
const noop = () => {};

/** 500주 × 200 USD × 1,350 = 135,000,000 · 취득 500주 × 100 USD × 1,200 = 60,000,000 */
const F: ForeignStockInput = {
  ...FOREIGN_BASE,
  shareCount: 500,
  perShareTransferPriceForeign: 200,
  transferExchangeRate: 1_350,
  perShareAcquisitionPriceForeign: 100,
  acquisitionExchangeRate: 1_200,
};
const D = dom({ acquisitionDate: new Date("2022-01-03"), transferDate: new Date("2026-02-20") });
/** 회원권 — 차익 1억 */
const MEMBERSHIP = dom({
  marketType: "other_asset",
  isMajorShareholder: false,
  otherAssetKind: "facility_right",
  shareCount: 1,
  perShareTransferPrice: 200_000_000,
  perShareAcquisitionPrice: 100_000_000,
} as Partial<StockTransferInput>);

const single = (i: ForeignStockInput) => {
  const r = calculateStockTransferTax(i) as ForeignStockResult;
  render(<ForeignStockResultCard result={r} stockName="Example Corp" />);
  return r;
};
const multi = (
  items: Parameters<typeof calculateStockTransferTaxAggregate>[0],
  patchLast: (r: StockTransferResult) => StockTransferResult = (r) => r,
) => {
  const agg = calculateStockTransferTaxAggregate(items);
  const all = [...(agg.items as StockTransferResult[])];
  all[all.length - 1] = patchLast(all[all.length - 1]);
  render(
    <StockTransferTaxResultView
      result={all[all.length - 1]}
      shareCount={500}
      transferActualInputMode="total"
      aggregate={{ items: all, aggregated: { ...agg, items: all } }}
    />,
  );
  return agg;
};

const FX = "국외에서 외화를 차입해 취득한 자산의 환차익";

describe("ST-69 외화차입 환차익 고지", () => {
  const stockForm = (o: Partial<StockTransferFormData> = {}) => ({ ...createInitialStockFormData(), marketType: "foreign_stock", ...o }) as StockTransferFormData;

  it("국외주식 2단계 — 1번, 준용 근거와 빼지 않는 이유를 적는다", () => {
    render(<Step2 form={stockForm()} onChange={noop} />);
    expect(count(FX)).toBe(1);
    expect(text()).toContain("소득세법 §118②1호 (§118의2~§118의4·§118의6 준용)");
    expect(text()).toContain("차입금 잔액과 환율을 입력받지 않아 이 금액을 빼지 않습니다");
  });

  it("단건 결과 — 과세면 1번, 거주 5년 미만이면 0번", () => {
    single(F);
    expect(count(FX)).toBe(1);
    cleanup();
    single({ ...F, yearsResidentInKorea: 4 });
    expect(count(FX)).toBe(0);
  });

  it.each([
    ["국외 · 국내", [F, D], 1],
    ["국내 · 국외", [D, F], 1],
    ["국외 · 회원권 (마지막이 회원권이어도 고지한다)", [F, MEMBERSHIP], 1],
    ["국내 · 회원권", [D, MEMBERSHIP], 0],
    ["국내 · 국내", [D, D], 0],
  ])("다종목 결과 — %s", (_, items, n) => {
    multi(items as Parameters<typeof multi>[0]);
    expect(count(FX)).toBe(n as number);
  });

  it("국내 · 회원권이면 「현재 지원하지 않는 항목」 카드가 없다(지금과 같음)", () => {
    multi([D, MEMBERSHIP]);
    expect(text()).not.toContain("현재 지원하지 않는 항목");
  });

  it("국외전출세 2·3단계와 결과에는 없다(§118의18 준용 목록에 §118의2가 없다)", () => {
    render(<Step2 form={exitForm()} onChange={noop} />);
    render(<Step3 form={exitForm()} onChange={noop} />);
    render(<ExitTaxResultCard result={exit()} />);
    expect(text()).not.toContain("환차익");
  });

  it("국외 부동산도 같은 이유를 적는다", () => {
    const t = FOREIGN_UNSUPPORTED_ITEMS.find((i) => i.key === "fxBorrow")!.text;
    expect(t).toContain("차입금 잔액과 환율을 입력받지 않아 이 금액을 빼지 않습니다");
    expect(t).not.toContain("계산식을 법령에서 찾지 못해");
  });
});

describe("ST-70 다종목 — 마지막 종목이 국외주식", () => {
  const WRONG = ["합계 직접 입력 =", "역산 1주당 단가"];

  it("환율 환산 카드에 외화·환율이 보이고 국내용 산식은 없다", () => {
    multi([D, F]);
    expect(text()).toContain("USD 100,000 × 1,350 = 135,000,000");
    expect(text()).toContain("USD 50,000 × 1,200 = 60,000,000");
    for (const w of WRONG) expect(text()).not.toContain(w);
  });

  it("마지막이 국내면 국내 산식 그대로", () => {
    multi([F, D]);
    expect(text()).toContain("합계 직접 입력 = 210,000,000");
    expect(text()).not.toContain("환율 환산 (§178의5)");
  });

  it("분할 수령 — 회차 표와 합계", () => {
    multi([
      D,
      {
        ...F,
        transferReceiptMode: "installments",
        transferInstallmentReceipts: [
          { receiptDate: new Date("2026-06-01"), amountForeign: 40_000, exchangeRate: 1_400 },
          { receiptDate: new Date("2026-12-02"), amountForeign: 60_000, exchangeRate: 1_500 },
        ],
      },
    ]);
    expect(text()).toContain("40,000 × 1,400 = 56,000,000");
    expect(text()).toContain("양도가액 합계 (원화)146,000,000");
    for (const w of WRONG) expect(text()).not.toContain(w);
  });

  it("이월과세 적용 — 취득 외화는 증여자 통화", () => {
    const agg = multi([D, { ...FOREIGN_CARRYOVER, donorAcquisitionCurrencyCode: "EUR" }]);
    expect(agg.items[1].carryoverDetail?.outcome).toBe("applied");
    expect(text()).toContain("EUR 40,000 × 1,250 = 50,000,000");
    expect(text()).toContain("USD 200,000 × 1,500 = 300,000,000");
  });

  it("외화 echo가 없는 옛 결과 — 「—」로 보이고 오류가 없다", () => {
    multi([D, F], (r) => ({
      ...r,
      foreignDetail: {
        ...r.foreignDetail!,
        transferPriceForeign: undefined,
        acquisitionPriceForeign: undefined,
        transferCurrencyCode: undefined,
        acquisitionCurrencyCode: undefined,
      },
    }));
    expect(text()).toContain("— × 1,350 = 135,000,000");
  });

  it("마지막이 납세의무 없는 국외주식이면 국내용 산식도 환산 카드도 없다", () => {
    multi([D, { ...F, yearsResidentInKorea: 4 }]);
    for (const w of WRONG) expect(text()).not.toContain(w);
    expect(text()).not.toContain("환율 환산 (§178의5)");
  });
});

/** 산출 84,375,000(차익 4억) — 2026-09-01 출국 */
function exit(over: Partial<ExitTaxInput> = {}) {
  return calculateExitTax({
    marketType: "exit_tax",
    yearsResidentLast10: 10,
    departureDate: new Date("2026-09-01"),
    isMajorShareholder: true,
    holdings: [
      {
        id: "h1", stockName: "A", marketType: "kosdaq", shareCount: 10_000, acquisitionDate: new Date("2015-01-01"),
        perShareAcquisitionPrice: 10_000, departureDayValuationMode: "market_price", departureDayMarketPrice: 50_000,
      },
    ],
    deferralRequested: false,
    deferralReason: "none",
    foreignTaxExclusionReason: "none",
    hasFiledHoldingsReport: true,
    reenteredWithin5Years: false,
    ...over,
  } as ExitTaxInput);
}

const CLAIM = "실제 양도한 날부터 2년 이내에 경정을 청구해야 받을 수 있습니다(소득세법 §118의15⑤)";
const noFalseRequirement = () => {
  for (const w of ["납부유예 후", "해외에서", "환급청구"]) expect(text(), w).not.toContain(w);
};

describe("ST-72·73 실제 양도 공제 — 요건과 2년 기한", () => {
  it("3단계 전역 입력 — 출국 후 실제 양도만 요건으로 적고 기한은 1번", () => {
    render(<Step3 form={exitForm({ etDepartureDate: "2026-09-01", etHoldings: [H1()], etHasForeignTax: true })} onChange={noop} />);
    noFalseRequirement();
    expect(text()).toContain("출국한 뒤 실제로 양도");
    expect(text()).toContain("세액공제신청서를 붙입니다(소득세법 시행령 §178의11④)");
    expect(count(CLAIM)).toBe(1);
  });

  it("3단계 종목별 입력 — 같음", () => {
    render(<Step3 form={exitForm({ etHoldings: [F1({ actualTransfer: F1_SOLD })] })} onChange={noop} />);
    noFalseRequirement();
    expect(text()).toContain("출국한 뒤 실제로 양도한 종목만 켜세요");
    expect(count(CLAIM)).toBe(1);
  });

  const SOLD = { actualTransferDate: new Date("2027-03-01") };
  it.each<[string, Partial<ExitTaxInput>, number]>([
    ["공제 없음", {}, 0],
    ["조정공제", { ...SOLD, actualTransferPricePerShare: 45_000 }, 1],
    ["외국납부세액공제만", { ...SOLD, actualTransferPricePerShare: 50_000, foreignTaxPaid: 1_000_000 }, 1],
    ["비거주자 세액공제만", { ...SOLD, actualTransferPricePerShare: 50_000, domesticSourceTaxWithheld: 1_000_000 }, 1],
  ])("결과 — %s", (_, over, n) => {
    render(<ExitTaxResultCard result={exit(over)} />);
    expect(count(CLAIM)).toBe(n);
  });
});

describe("ST-75 세율 근거 — 10%는 가목, 20%는 나목", () => {
  const SME = { isListedForeignCorp: false, isSmallMediumEnterprise: true } as const;
  const card = () => text().split("적용 세율:")[0];

  it("단건 — 내국법인 해외상장 중소기업 10%", () => {
    expect(single({ ...F, ...SME }).appliedRate).toBe(0.1);
    expect(card()).toContain("세율 적용 (§104①12호가목)");
    expect(text()).not.toContain("§104①12호나목");
  });

  it("단건 — 차손으로 과세표준이 0이어도 중소기업은 가목", () => {
    const r = single({ ...F, ...SME, perShareTransferPriceForeign: 1 });
    expect(r.taxBase).toBe(0);
    expect(text()).toContain("세율 적용 (§104①12호가목)");
    expect(text()).not.toContain("§104①12호나목");
  });

  it.each([
    ["외국법인 발행", {}],
    ["내국법인 해외상장 비중소", { isListedForeignCorp: false }],
  ])("단건 — %s 20%%", (_, over) => {
    expect(single({ ...F, ...over }).appliedRate).toBe(0.2);
    expect(card()).toContain("세율 적용 (§104①12호나목)");
  });

  it("다종목 마지막이 10% — 분류 배지는 목을 적지 않는다", () => {
    multi([D, { ...F, ...SME }]);
    expect(text()).toContain("해외주식 (§118② 준용 · 세율 §104①12호)");
    expect(text()).not.toContain("§104①12호나목");
  });

  it("시장 선택 설명 — 내국법인 해외상장과 10%를 함께 적는다", () => {
    render(<MarketTypeBlock marketType="foreign_stock" isFacilityRight={false} onChange={noop} onSelectFacilityRight={noop} />);
    expect(text()).toContain("외국법인 발행 주식, 내국법인 발행 해외상장 주식 (§94①3 다목 · 세율 §104①12호 — 20%, 내국 중소기업 10%)");
  });
});
