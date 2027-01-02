/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 H 묶음 — 화면 (설계서 docs/02-design/features/stock-review-medium-H.design.md)
 *
 * ST-28·35·37 비교 카드 · ST-30·32 로트 매칭·신고서·사이드바 · ST-26 필수 표시 · ST-33 문구 · ST-36 과세 구분 · ⑧ 오류가 나오는 단계
 * 결과 값은 화면과 같은 경로(④ → route)로 만들고, 기대값은 설계서의 손계산이다.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { BurdenedStockTransferTaxResultCard } from "@/components/calc/results/BurdenedStockTransferTaxResultCard";
import { ForeignStockResultCard } from "@/components/calc/results/ForeignStockResultCard";
import { LotMatchingDetailCard } from "@/components/calc/results/LotMatchingDetailCard";
import { StockCarryoverComparisonCard } from "@/components/calc/results/StockCarryoverComparisonCard";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { validateStep1, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { majorForm, post } from "../../../tax-engine/stock-transfer/carryover-route-fixture";
import { FOREIGN_CARRYOVER } from "../../../tax-engine/stock-transfer/foreign-carryover-97-2-fixtures";

type F = Partial<StockTransferFormData>;

beforeEach(() => act(() => useStockTransferStore.getState().reset()));
afterEach(cleanup);

const calc = (f: StockTransferFormData): Promise<StockTransferResult> => post(buildStockTransferApiBody(f));
const buy = (id: string, acquisitionDate: string, shares: number, price: number, o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
  ...o,
});
const gift = (id: string, shares: number, donor: string, valuation: number, o: Partial<AcquisitionLotForm> = {}) =>
  buy(id, "2025-08-04", shares, valuation, {
    acquisitionCause: "carryover_gift",
    donorAcquisitionDate: "2015-03-02",
    donorAcquisitionPrice: donor,
    donorRelation: "spouse",
    ...o,
  });
const lotsForm = (acquisitionLots: AcquisitionLotForm[], o: F = {}) =>
  majorForm({
    acquisitionActualInputMode: "lots",
    costAllocationMethod: "fifo",
    acquisitionDate: acquisitionLots[0].acquisitionDate,
    transferDate: "2026-04-20",
    shareCount: String(acquisitionLots.reduce((s, l) => s + Number(l.shareCount), 0)),
    acquisitionLots,
    ...o,
  });
const MINOR: F = { isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000" };
/** 행 머리글 → 나머지 칸 글자 */
const cells = (root: HTMLElement, label: string) =>
  [...within(root).getByText(label, { exact: false, selector: "td" }).closest("tr")!.querySelectorAll("td")].slice(1).map((td) => td.textContent);
const text = () => document.body.textContent ?? "";

describe("ST-37 — 배제돼도 「적용」 열이 그 세액을 설명한다", () => {
  const form = () =>
    majorForm({
      marketType: "kospi",
      acquisitionCause: "carryover_gift",
      acquisitionDate: "2025-08-04",
      donorAcquisitionDate: "2015-03-02",
      donorRelation: "spouse",
      donorAcquisitionPrice: "15000",
      donorCapitalExpenditure: "30000000",
      giftTaxAmount: "40000000",
      transferredAssetValue: "200000000",
      giftTaxableValue: "200000000",
      transferDate: "2026-04-20",
      shareCount: "10000",
      perShareTransferPrice: "50000",
      perShareAcquisitionPrice: "20000",
    });

  it("적용 30,000,000 · 40,000,000 · 20% · 55,500,000 / 미적용(채택) 0 · 0 · 30% · 89,250,000", async () => {
    const r = await calc(form());
    const { container } = render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(r.carryoverDetail!.outcome).toBe("excluded");
    expect(cells(container, "증여자 자본적지출 산입 (①2호)")).toEqual(["30,000,000원", "0원"]);
    expect(cells(container, "증여세 상당액 산입 (①3호)")).toEqual(["40,000,000원", "0원"]);
    expect(cells(container, "적용세율")).toEqual(["20%", "30%"]);
    expect(cells(container, "전체 결정세액")).toEqual(["55,500,000원", "89,250,000원"]);
    expect(text()).toContain("미적용 ← 채택");
    expect(screen.queryByTestId("carryover-multi-unit-note")).toBeNull();
  });

  it("비교값이 없는 옛 결과는 종전 표 — 세율 행 없음, 문구도 종전 그대로", async () => {
    const { figures: _f, filingUnitCount: _n, priceInherited: _p, units: _u, ...old } = (await calc(form())).carryoverDetail!;
    render(<StockCarryoverComparisonCard detail={{ ...old, outcome: "applied", donorCapexIncluded: 7_000_000 }} />);
    expect(screen.queryByTestId("carryover-rate-row")).toBeNull();
    expect(cells(document.body, "증여자 자본적지출 산입 (①2호)")).toEqual(["7,000,000원", "0원"]);
    expect(text()).toContain("취득가액을 증여자가 취득할 당시의 금액으로 승계");
  });

  it("국외 단건 결과 카드도 배제된 쪽의 자본적지출을 보인다", () => {
    const r = calculateStockTransferTax({
      ...FOREIGN_CARRYOVER,
      donorPerShareAcquisitionPriceForeign: 700,
      donorCapitalExpenditureForeign: 100_000,
      donorCapitalExpenditureExchangeRate: 1_250,
    });
    expect(r.carryoverOutcome).toBe("excluded");
    render(<ForeignStockResultCard result={r as never} />);
    expect(cells(document.body, "증여자 자본적지출 산입 (①2호)")).toEqual(["125,000,000", "0"]);
    expect(cells(document.body, "적용세율")).toEqual(["20%", "20%"]);
  });
});

describe("ST-28 — 증여 건마다 비교표를 그린다", () => {
  const form = () =>
    lotsForm([gift("a", 500, "10000", 40_000), gift("b", 500, "65000", 40_000)], { ...MINOR, perShareTransferPrice: "100000" });

  it("첫 건 적용 · 둘째 건 미적용 → 14,500,000", async () => {
    const r = await calc(form());
    expect(r.finalTax).toBe(14_500_000);
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(text()).toContain("증여 건 2건 중 1건에 이월과세를 적용했습니다.");
    const [a, b] = screen.getAllByTestId("carryover-unit");
    expect(a.textContent).toContain("매수 건 #1 — 2025-08-04 증여 500주");
    expect(a.textContent).toContain("적용(①) ← 채택");
    expect(cells(a, "1주당 취득가액")).toEqual(["10,000원", "40,000원"]);
    expect(cells(a, "전체 결정세액")).toEqual(["14,500,000원", "11,500,000원"]);
    expect(b.textContent).toContain("매수 건 #2");
    expect(b.textContent).toContain("미적용 ← 채택");
    expect(cells(b, "전체 결정세액")).toEqual(["12,000,000원", "14,500,000원"]);
    expect(screen.getByTestId("carryover-multi-unit-note").textContent).toContain("확인 필요");
  });

  it("두 종목으로 나눠 넣어도 「확인 필요」 문구가 나온다", async () => {
    const one = (l: AcquisitionLotForm) => lotsForm([l], { ...MINOR, perShareTransferPrice: "100000" });
    const r = await post({
      items: [gift("a", 500, "10000", 40_000), gift("b", 500, "65000", 40_000)].map((l) => buildStockTransferApiBody(one(l))),
      deductionMode: "aggregate",
    });
    expect(r.totalFinalTax).toBe(14_500_000);
    render(<StockCarryoverComparisonCard detail={r.items[1].carryoverDetail} />);
    expect(screen.queryAllByTestId("carryover-unit")).toHaveLength(0);
    expect(screen.getByTestId("carryover-multi-unit-note")).toBeTruthy();
  });

  it("일부만 판 건은 이번 양도 주식수를 함께 적고, 증여자 단가가 빈 건은 평가액이라고 적는다", async () => {
    const r = await calc(
      lotsForm([gift("a", 500, "10000", 40_000), gift("b", 500, "", 40_000)], { ...MINOR, perShareTransferPrice: "100000", shareCount: "700" }),
    );
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    const b = screen.getAllByTestId("carryover-unit")[1];
    expect(b.textContent).toContain("증여 500주 (이번 양도 200주)");
    expect(b.textContent).toContain("증여자 취득가액이 입력되지 않아");
    expect(cells(b, "1주당 취득가액")).toEqual(["40,000원", "40,000원"]);
  });

  // 선입선출은 건마다 한도를 구해 음수가 생기지 않는다(결정 Q-23) — 평균단가가 바뀌는 이동평균 시료로 본다
  it("이동평균 — 이 건을 적용해 다른 증여 건의 증여세 한도가 줄면 그 행을 보인다", async () => {
    const r = await calc(
      lotsForm([gift("a", 1_000, "10000", 40_000, { donorGiftTaxAmount: "30000000", donorGiftTaxableValue: "40000000" }), gift("b", 1_000, "70000", 40_000)], { ...MINOR, perShareTransferPrice: "50000", costAllocationMethod: "moving_avg" }),
    );
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    const [a, b] = screen.getAllByTestId("carryover-unit");
    expect(cells(a, "증여세 상당액 산입 (①3호)")).toEqual(["25,000,000원", "0원"]); // 50,000,000 − 평균 25,000 × 1,000주
    expect(cells(b, "다른 증여 건의 증여세 상당액 한도가 줄어듦")).toEqual(["-15,000,000원", "0원"]);
    expect(within(a).getByTestId("carryover-gift-tax-cap").textContent).toContain("취득가액(이동평균 단가) 25,000,000 = 25,000,000");
    expect(b.textContent).not.toContain("증여세 상당액 산입");
  });

  it("무상증자가 있으면 표제와 1주당 취득가액이 모두 자본조정 뒤 기준이다", async () => {
    const r = await calc(
      lotsForm([gift("a", 500, "10000", 40_000), gift("b", 500, "20000", 40_000)], {
        ...MINOR,
        perShareTransferPrice: "50000",
        shareCount: "1500",
        capitalAdjustments: [{ id: "c", type: "bonus_capital_reserve", eventDate: "2025-12-01", ratio: "1" }] as never,
      }),
    );
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    const [a, b] = screen.getAllByTestId("carryover-unit");
    expect(a.textContent).toContain("증여 1,000주(자본조정 뒤 기준)");
    expect(a.textContent).not.toContain("이번 양도");
    expect(b.textContent).toContain("증여 1,000주(자본조정 뒤 기준) (이번 양도 500주)");
    expect(cells(b, "1주당 취득가액")).toEqual(["10,000원", "20,000원"]);
  });
});

describe("Q-23 — 증여 건별 증여세 상당액 한도", () => {
  const TAX = { donorGiftTaxAmount: "8000000", donorGiftTaxableValue: "60000000" };
  const form = (donor: string, actualExpenses = "0", valuation = 60_000, tax: Partial<AcquisitionLotForm> = TAX) =>
    lotsForm([gift("g", 1_000, donor, valuation, tax), buy("b", "2024-01-02", 1_000, 20_000)], { ...MINOR, perShareTransferPrice: "50000", actualExpenses });
  const formula = () => screen.getByTestId("carryover-gift-tax-cap").textContent;
  const note = () => screen.queryByTestId("carryover-gift-tax-cap-note");

  it("한도에 걸리고 공통 필요경비를 나눴으면 산식과 「확인 필요」를 보인다 — 5,100,000", async () => {
    const r = await calc(form("45000", "4000000"));
    expect(r.finalTax).toBe(5_100_000);
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(formula()).toContain("증여세 상당액 한도 = 양도가액 50,000,000 − 취득가액 45,000,000 − 나눈 공통 필요경비 2,000,000 = 3,000,000");
    expect(formula()).toContain("증여 건의 증여세 상당액 8,000,000원 중 3,000,000원을 필요경비에 넣었습니다.");
    expect(formula()).not.toContain("자본적지출");
    expect(note()!.textContent).toContain("확인 필요: 증여세 상당액의 한도를 증여 건마다 구하면서");
    expect(note()!.textContent).toContain("소득세법 시행령 §163의2②");
  });
  it("한도에 여유가 있으면 둘 다 없다 — 9,100,000", async () => {
    const r = await calc(form("20000", "4000000"));
    expect(r.finalTax).toBe(9_100_000);
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(screen.queryByTestId("carryover-gift-tax-cap")).toBeNull();
    expect(note()).toBeNull();
  });
  it("양도차익이 없으면 넣지 않았다고 적는다", async () => {
    const r = await calc(form("55000"));
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(formula()).toContain("= -5,000,000 (0보다 작으므로 한도는 0)");
    expect(formula()).toContain("양도차익이 없어 증여세 상당액을 필요경비에 넣지 않았습니다.");
    expect(note()).toBeNull();
  });
  it("적용하지 않은 건은 「적용하면」으로 적는다", async () => {
    const r = await calc(form("41000", "4000000", 40_000, { ...TAX, donorGiftTaxableValue: "40000000" }));
    expect(r.carryoverDetail!.outcome).toBe("excluded");
    render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
    expect(formula()).toContain("이월과세를 적용하면 증여 건의 증여세 상당액 8,000,000원 중 7,000,000원을 필요경비에 넣습니다.");
    expect(note()).toBeTruthy();
  });
  describe("이동평균 · 증여 두 건 — 표의 산입액은 그 건의 산입액이다", () => {
    const INCREASED = "다른 증여 건의 한도가 늘어 더 산입한 증여세 상당액 (①3호)";
    const two = (b: Partial<AcquisitionLotForm> = { donorGiftTaxAmount: "5000000", donorGiftTaxableValue: "60000000" }) =>
      calc(
        lotsForm([gift("a", 1_000, "20000", 60_000, { donorGiftTaxAmount: "25000000", donorGiftTaxableValue: "60000000" }), gift("b", 1_000, "40000", 60_000, b)], {
          ...MINOR,
          perShareTransferPrice: "50000",
          costAllocationMethod: "moving_avg",
        }),
      );
    it("20,000,000 + 5,000,000 = 25,000,000 — 다른 건이 움직인 금액은 따로 보인다", async () => {
      const r = await two();
      expect(r.finalTax).toBe(2_500_000);
      expect(r.carryoverDetail!.giftTaxIncluded).toBe(25_000_000);
      render(<StockCarryoverComparisonCard detail={r.carryoverDetail!} />);
      const [a, b] = screen.getAllByTestId("carryover-unit");
      expect(cells(a, "증여세 상당액 산입 (①3호)")).toEqual(["20,000,000원", "0원"]);
      expect(cells(a, INCREASED)).toEqual(["5,000,000원", "0원"]);
      expect(within(a).getByTestId("carryover-gift-tax-cap").textContent).toContain("25,000,000원 중 20,000,000원을 필요경비에 넣었습니다.");
      expect(cells(b, "증여세 상당액 산입 (①3호)")).toEqual(["5,000,000원", "0원"]);
      expect(cells(b, INCREASED)).toEqual(["10,000,000원", "0원"]);
    });
    it("증여세가 없는 건은 다른 건이 움직인 금액만 보인다", async () => {
      render(<StockCarryoverComparisonCard detail={(await two({})).carryoverDetail!} />);
      const b = screen.getAllByTestId("carryover-unit")[1];
      expect(b.textContent).not.toContain("증여세 상당액 산입 (①3호)");
      expect(cells(b, INCREASED)).toEqual(["10,000,000원", "0원"]);
    });
    it("한도 값이 없는 옛 결과는 종전 값 그대로다", async () => {
      const { giftTaxCaps: _c, units, ...old } = (await two()).carryoverDetail!;
      render(<StockCarryoverComparisonCard detail={{ ...old, units: units!.map(({ giftTaxCap: _g, ...u }) => u) }} />);
      expect(screen.getAllByTestId("carryover-unit").map((u) => cells(u, "증여세 상당액 산입 (①3호)")[0])).toEqual(["25,000,000원", "15,000,000원"]);
      expect(text()).not.toContain(INCREASED);
    });
  });
  it.each([
    ["shares", "필요경비를 양도 주식수 비율로 나눴습니다"],
    ["shares_and_sale", "의제취득일 전 매수 건의 몫은 양도 주식수 비율로, 증여 건의 몫은 양도가액 비율로 나눴습니다"],
    [undefined, "필요경비를 양도가액 비율로 나눴습니다"],
  ] as const)("「확인 필요」에 나눈 기준을 적는다 — %s", async (apportionBasis, expected) => {
    const d = (await calc(form("45000", "4000000"))).carryoverDetail!;
    const units = d.units!.map((u) => ({ ...u, giftTaxCap: { ...u.giftTaxCap!, apportionBasis } }));
    render(<StockCarryoverComparisonCard detail={{ ...d, units }} />);
    expect(note()!.textContent).toContain(expected);
  });
  it("한도 값이 없는 옛 결과는 종전 표만 그린다", async () => {
    const { giftTaxCaps: _c, units, ...old } = (await calc(form("45000", "4000000"))).carryoverDetail!;
    render(<StockCarryoverComparisonCard detail={{ ...old, units: units!.map(({ giftTaxCap: _g, ...u }) => u) }} />);
    expect(cells(document.body, "증여세 상당액 산입 (①3호)")).toEqual(["3,000,000원", "0원"]);
    expect(screen.queryByTestId("carryover-gift-tax-cap")).toBeNull();
    expect(note()).toBeNull();
  });
});

describe("ST-35 — 승계하지 않았으면 승계했다고 쓰지 않는다", () => {
  const detail = { outcome: "applied", appliedTotalTax: 39_500_000, excludedTotalTax: 39_500_000, donorCapexIncluded: 0, giftTaxIncluded: 0, priceInherited: false } as const;
  it("국내 — 평가액으로 계산했다는 문구", () => {
    render(<StockCarryoverComparisonCard detail={detail} />);
    expect(text()).toContain("취득가액은 증여받은 날의 평가액으로 계산했고, 세율 보유기간은 증여자 취득일부터 계산합니다(§104②2호)");
    expect(text()).not.toContain("승계");
  });
  it("취득시점 장부분실이면 평가액이 아니라 환산취득가액이라고 적는다", () => {
    render(<StockCarryoverComparisonCard detail={{ ...detail, acquisitionEstimated: true }} />);
    expect(text()).toContain("취득가액은 환산취득가액으로 계산했고");
    expect(text()).not.toContain("평가액");
    cleanup();
    render(<StockCarryoverComparisonCard detail={{ ...detail, outcome: "excluded", acquisitionEstimated: true }} />);
    expect(text()).toContain("취득가액은 환산취득가액이고");
    expect(text()).not.toContain("평가액");
  });
  it("회원권 — 세율 보유기간 문장이 없다", () => {
    render(<StockCarryoverComparisonCard detail={detail} variant="facility" />);
    expect(text()).toContain("평가액으로 계산했습니다.");
    expect(text()).not.toContain("세율 보유기간");
  });
});

describe("ST-32 · ST-30 — 합계·교환 총액이 양도가액이다", () => {
  const lots = [buy("a", "2020-01-02", 100_000, 300), buy("b", "2025-08-04", 200_000, 300)];
  const header = () => [...document.querySelectorAll("th")].map((t) => t.textContent);

  it("나누어떨어지지 않는 합계 1,000,100,000 — 양도가액 열 합계 = 합계 행, 매도단가는 「약」", async () => {
    const r = await calc(lotsForm(lots, { transferActualInputMode: "total", transferTotalPrice: "1000100000", totalIssuedShares: "3000000" }));
    expect(r.transferPrice).toBe(1_000_100_000);
    expect(r.finalTax).toBe(242_111_660);
    render(<LotMatchingDetailCard detail={r.lotMatchingDetail!} />);
    expect(screen.getAllByTestId("lot-detail-row-sale").map((c) => c.textContent)).toEqual(["333,366,666", "666,733,334"]);
    expect(text()).toContain("약 3,333");
    expect(text()).toContain("1,000,100,000 − 90,000,000");
    expect(screen.getByTestId("lot-detail-sale-price-note").textContent).toContain("계산에는 합계를 썼습니다");
    // 합계 행이 머리글 열 수와 맞는다
    const total = [...document.querySelectorAll("tbody tr:last-child td")].reduce((n, td) => n + (td as HTMLTableCellElement).colSpan, 0);
    expect(total).toBe(header().length);
  });

  it("1주당 단가 입력은 종전 표 — 양도가액 열 없음", async () => {
    const r = await calc(lotsForm(lots, { perShareTransferPrice: "3000", totalIssuedShares: "3000000" }));
    render(<LotMatchingDetailCard detail={r.lotMatchingDetail!} />);
    expect(header()).not.toContain("양도가액");
    expect(text()).not.toContain("약 ");
  });

  const exchange = lotsForm([buy("a", "2020-01-02", 1_000, 100_000)], {
    transferPriceMode: "exchange",
    exchangePropertyValue: "100000000",
    exchangeDebtRelief: "50000000",
    exchangeCash: "30000000",
  });
  it("교환 180,000,000 — 세액 15,500,000 · 신고서 08~10행", async () => {
    expect([...validateStep1(exchange), ...validateStep2(exchange)].filter((e) => e.severity === "error")).toEqual([]);
    const r = await calc(exchange);
    expect(r).toMatchObject({ transferPrice: 180_000_000, finalTax: 15_500_000 });
    const rows = buildRows(r, deriveColumns(r).columns);
    const value = (p: string) => rows.find((x) => x.label.startsWith(p))!.values.total;
    expect([value("07."), value("08."), value("09."), value("10.")]).toEqual([180_000_000, 100_000_000, 50_000_000, 30_000_000]);
    render(<LotMatchingDetailCard detail={r.lotMatchingDetail!} />);
    expect(screen.getAllByTestId("lot-detail-row-sale").map((c) => c.textContent)).toEqual(["180,000,000"]);
    expect(screen.queryByTestId("lot-detail-sale-price-note")).toBeNull();
  });
  it("교환 — 계산 전 사이드바에 양도가액·취득가액이 나온다", () => {
    act(() => useStockTransferStore.getState().updateFormData(exchange));
    render(<StockSidebar currentStep={1} onStepClick={() => {}} />);
    expect(text()).toContain("180,000,000");
    expect(text()).toContain("100,000,000");
  });
  it("2단계에 반올림 역산 안내가 없다", () => {
    render(<Step2 form={lotsForm(lots, { transferActualInputMode: "total", transferTotalPrice: "1000100000" })} onChange={() => {}} />);
    expect(text()).not.toContain("역산합니다");
    expect(text()).not.toContain("잔돈 오차");
    expect(text()).toContain("총액 그대로 사용합니다");
  });
});

describe("입력 화면 문구·필수 표시", () => {
  it("ST-33 환산 안내 — 실비를 무시한다고 쓰지 않고 §97②2호 단서를 적는다", () => {
    render(<Step2 form={majorForm({ marketType: "kospi", acquisitionMode: "estimated", acquisitionDate: "2021-03-02", transferDate: "2026-04-20" })} onChange={() => {}} />);
    expect(text()).not.toContain("무시됩니다");
    expect(text()).toContain("환산취득가액과 개산공제는 빼지 않습니다(소득세법 §97②2호 단서)");
  });
  it.each([["estimated", true], ["sale_case", false]] as const)("ST-26 증여자 %s 방식 — 기준시가 필수 표시 %s", (donorAcquisitionMethod, required) => {
    render(<Step1 form={majorForm({ acquisitionCause: "carryover_gift", acquisitionDate: "2025-08-04", transferDate: "2026-04-20", donorAcquisitionMethod })} onChange={() => {}} />);
    const card = screen.getByText(/증여자 취득 당시 기준시가/, { selector: "label, label *" }).closest('[data-slot="field-card"]')!;
    expect(/필수|\*/.test(card.querySelector("label")!.parentElement!.textContent ?? "")).toBe(required);
  });
});

describe("⑧ — 매수 건 오류는 매수 건 칸이 있는 단계에서 막는다", () => {
  const errors = (es: { severity: string; field: string }[]) => es.filter((e) => e.severity === "error").map((e) => e.field);
  const short = { shareCount: "2000", perShareTransferPrice: "1000" };
  const eleven = Array.from({ length: 11 }, (_, i) => gift(`g${i}`, 100, "10000", 40_000));

  it("일자별 다건 — 1단계는 통과하고 2단계에서 막는다. 그 단계에 매수 행 추가가 있다", () => {
    const f = lotsForm([buy("a", "2021-03-02", 1_000, 300)], short);
    expect(errors(validateStep1(f))).toEqual([]);
    expect(errors(validateStep2(f))).toContain("shareCount");
    const many = lotsForm(eleven, short);
    expect(errors(validateStep1(many))).toEqual([]);
    expect(errors(validateStep2(many))).toContain("acquisitionLots");
    render(<Step2 form={f} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /매수 행 추가/ })).toBeTruthy();
  });
  it("분할 — 매수 건 칸이 1단계에 있어 1단계에서 막는다", () => {
    const f = lotsForm(eleven, {
      lotsMode: "split",
      transferLots: [{ id: "t", transferDate: "2026-04-20", shareCount: "2000", perShareTransferPrice: "1000" }],
    });
    expect(errors(validateStep1(f))).toEqual(expect.arrayContaining(["transferLots[0].shareCount", "acquisitionLots"]));
    expect(errors(validateStep2(f))).not.toContain("acquisitionLots");
  });
});

describe("ST-36 — 부담부증여 카드의 과세 구분은 그 종목의 조문이다", () => {
  it.each([
    ["kospi", true, "§94①3 가목 — 상장 대주주"],
    ["kospi", false, "§94①3 가목2) — 상장 비대주주 증권시장 밖 양도"],
    ["unlisted", true, "§94①3 나목 — 비상장 대주주"],
    ["unlisted", false, "§94①3 나목 — 비상장 소액"],
  ] as const)("%s · 대주주 %s", async (marketType, isMajorShareholder, label) => {
    // 증여세 화면과 같은 경로 — 1,000주 · 증여가액 15억 · 채무 5억
    const item = {
      id: "s1",
      name: "가나",
      category: marketType === "unlisted" ? "unlisted_stock" : "listed_stock",
      marketValue: 1_500_000_000,
      listedStockShares: 1000,
      unlistedStockData: { totalShares: 100_000, ownedShares: 1000 },
      assumedDebtForGift: 500_000_000,
      burdenedGiftStockTransferTax: {
        marketType,
        acquisitionDate: "2015-03-02",
        acquisitionMode: "actual",
        actualAcquisitionPrice: 300_000_000,
        isMajorShareholder,
        selfShareRatioPercent: isMajorShareholder ? 50 : 0.1,
      },
    } as unknown as EstateItem;
    const r = await post(buildGiftStockBurdenedTransferBody(item, { giftDate: "2025-06-02" } as unknown as FormState));
    render(<BurdenedStockTransferTaxResultCard stockTransferTaxResults={[r]} />);
    expect(screen.getByTestId("burdened-stock-tax-category").textContent).toBe(`과세 구분: ${label}`);
    expect(text()).toContain("부담부증여는 증권시장 밖에서 양도한 것으로 계산합니다.");
    if (marketType === "unlisted") expect(text()).not.toContain("가목");
  });
});
