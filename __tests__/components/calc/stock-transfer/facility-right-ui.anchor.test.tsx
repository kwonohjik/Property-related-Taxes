/**
 * @vitest-environment jsdom
 *
 * 회원권(시설물이용권 §94①4호 나목) 화면 — 단계별 입력 칸, 결과 산식, 이력 제목.
 * 계획서: docs/00-pm/stock-facility-membership.plan.md §4.4·§4.5
 */
import "fake-indexeddb/auto";
import React, { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { generateTitle } from "@/lib/storage/title-generator";
import { facilitySummaryRows } from "@/lib/calc/stock-facility-right-form";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { Step4 } from "@/app/calc/stock-transfer-tax/steps/Step4";
import { Step3 } from "@/app/calc/stock-transfer-tax/steps/Step3";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/calc/stock-transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  latest.form = createInitialStockFormData();
});

type F = Partial<StockTransferFormData>;
const base: F = {
  marketType: "other_asset",
  otherAssetKind: "facility_right",
  securityName: "서울CC(일반회원)",
  acquisitionDate: "2012-09-17",
  transferDate: "2026-02-16",
  acquisitionCause: "purchase",
  transferActualInputMode: "total",
  transferTotalPrice: "520,000,000",
  acquisitionMode: "estimated",
  facilityStdPriceAtAcquisition: "270,000,000",
  facilityStdPriceAtTransfer: "390,000,000",
  filingDate: "2026-04-30",
};
const carry: F = {
  acquisitionMode: "actual",
  acquisitionTotalPrice: "300,000,000",
  acquisitionCause: "gift",
  acquisitionDate: "2024-05-01",
  donorRelation: "lineal",
  donorAcquisitionDate: "2012-09-17",
  donorAcquisitionMethod: "actual",
  donorAcquisitionPrice: "200,000,000",
};
const form = (o: F = {}): StockTransferFormData => ({ ...createInitialStockFormData(), ...base, ...o });

function run(f: StockTransferFormData) {
  const p = addStockRefines(stockTransferInputSchema).safeParse(JSON.parse(JSON.stringify(buildStockTransferApiBody(f))));
  if (!p.success) throw new Error(JSON.stringify(p.error.issues));
  return calculateStockTransferTax(buildEngineInput(coerceDates(p.data as Record<string, unknown>, [...STOCK_DATE_FIELDS])));
}

const latest: { form: StockTransferFormData } = { form: createInitialStockFormData() };
/** 화면이 바꾼 폼 — 변경은 이벤트에서만 기록한다 */
function Harness({ step: Step, initial }: { step: typeof Step1; initial: StockTransferFormData }) {
  const [f, setF] = useState(initial);
  const onChange = (p: F) => {
    const nextForm = { ...f, ...p };
    latest.form = nextForm;
    setF(nextForm);
  };
  return <Step form={f} onChange={onChange} />;
}
const radio = (value: string) => document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);
const text = () => document.body.textContent ?? "";

function renderResult(f: StockTransferFormData) {
  const result = run(f);
  render(
    <StockTransferTaxResultView
      result={result}
      shareCount={0}
      transferActualInputMode="total"
      securityName={f.securityName}
      transferDate={f.transferDate}
    />,
  );
  return result;
}

describe("1단계", () => {
  it("U-1 회원권 카드를 고르면 저장 형태는 기타자산 + 종류이고, 주식 섹션이 사라진다", () => {
    render(<Harness step={Step1} initial={createInitialStockFormData()} />);
    fireEvent.click(radio("facility_right")!);
    expect(latest.form.marketType).toBe("other_asset");
    expect(latest.form.otherAssetKind).toBe("facility_right");
    expect(latest.form.transferActualInputMode).toBe("total");
    expect(screen.getByTestId("membership-name")).toBeTruthy();
    expect(text()).not.toContain("종목코드");
  });

  it("U-2 다른 시장으로 바꾸면 회원권 표시가 풀린다", () => {
    render(<Harness step={Step1} initial={form()} />);
    fireEvent.click(radio("unlisted")!);
    expect(latest.form.marketType).toBe("unlisted");
    expect(latest.form.otherAssetKind).toBe("");
  });

  it("U-3 매수·매도 건이 있으면 확인을 받은 뒤에만 비운다", () => {
    const lot = { id: "a" } as unknown as StockTransferFormData["transferLots"][number];
    render(<Harness step={Step1} initial={{ ...createInitialStockFormData(), marketType: "unlisted", transferLots: [lot] }} />);
    fireEvent.click(radio("facility_right")!);
    expect(latest.form.otherAssetKind).not.toBe("facility_right"); // 확인 전 — 아직 바뀌지 않았다
    fireEvent.click(screen.getByRole("button", { name: "삭제하고 회원권으로" }));
    expect(latest.form.transferLots).toHaveLength(0);
    expect(latest.form.otherAssetKind).toBe("facility_right");
  });

  it("U-4 증여 — 10년 이내 직계존비속이면 증여자 취득일을 묻고, 그 밖의 관계면 묻지 않는다", () => {
    const { unmount } = render(<Harness step={Step1} initial={form(carry)} />);
    expect(text()).toContain("10년 이내에 양도하여 이월과세");
    expect(text()).toContain("증여자의 취득일");
    unmount();
    render(<Harness step={Step1} initial={form({ ...carry, donorRelation: "other" })} />);
    expect(text()).not.toContain("증여자의 취득일");
  });
});

describe("1단계 날짜 변경", () => {
  it("U-22 취득일을 바꾸면 취득 당시 국세청장 고시가액이 비워진다", () => {
    render(
      <Harness
        step={Step1}
        initial={form({ acquisitionDate: "2005-03-02", facilityStdPriceMode: "formula", facilityIsGolf: "yes", facilityHasNtsAtAcquisition: "yes", facilityNtsAtAcquisition: "120,000,000" })}
      />,
    );
    fireEvent.change(screen.getAllByLabelText("연도")[0], { target: { value: "2004" } });
    expect(latest.form.acquisitionDate).toBe("2004-03-02");
    expect(latest.form).toMatchObject({ facilityNtsAtAcquisition: "", facilityHasNtsAtAcquisition: "", facilityIsGolf: "yes" });
  });
});

describe("2·3단계", () => {
  it("U-5 방식별 입력 칸", () => {
    render(<Harness step={Step2 as typeof Step1} initial={form()} />);
    expect(screen.getByLabelText("취득 당시 시가표준액")).toBeTruthy();
    expect(screen.getByLabelText("양도 당시 시가표준액")).toBeTruthy();
    fireEvent.click(radio("appraisal")!);
    expect(latest.form.acquisitionMode).toBe("sale_case");
    expect(latest.form.facilityEstimateBasis).toBe("appraisal");
    expect(screen.getByLabelText("감정가액")).toBeTruthy();
    expect(screen.queryByLabelText("양도 당시 시가표준액")).toBeNull();
    fireEvent.click(radio("actual")!);
    expect(screen.getByLabelText("취득가액")).toBeTruthy();
    expect(screen.queryByLabelText("취득 당시 시가표준액")).toBeNull();
  });

  it("U-13 산식으로 구하기 — 교재 사례를 화면에서 입력해 합계 15,732,660", () => {
    render(
      <Harness
        step={Step2 as typeof Step1}
        initial={form({ acquisitionDate: "2009-06-01", transferTotalPrice: "300,000,000", facilityStdPriceAtAcquisition: "", facilityStdPriceAtTransfer: "250,000,000", facilityFirstNoticeDate: "2009-09-01" })}
      />,
    );
    expect(radio("direct")!.checked).toBe(true);
    fireEvent.click(radio("formula")!);
    expect(screen.queryByLabelText("취득 당시 시가표준액")).toBeNull();
    expect(screen.queryByTestId("facility-std-price-preview")).toBeNull();
    fireEvent.click(document.querySelector('input[name="facilityHasTransferStd"][value="yes"]')!);
    fireEvent.change(screen.getByLabelText("최초 고시 시가표준액"), { target: { value: "180,000,000" } });
    expect(screen.getByTestId("facility-std-price-preview").textContent).toBe(
      "취득 당시 시가표준액 = 최초 고시 시가표준액 180,000,000 × 취득월(2009.6.) 생산자물가지수 91.75최초 고시월(2009.9.) 생산자물가지수 93.42 = 176,782,273",
    );
    const r = run(latest.form);
    expect(r.finalTax + r.localIncomeTax).toBe(15_732_660);
  });

  it("U-15 양도 당시 시가표준액이 없으면 그 칸 대신 산정값을 보인다", () => {
    render(
      <Harness
        step={Step2 as typeof Step1}
        initial={form({ acquisitionDate: "2015-03-10", facilityStdPriceMode: "formula", facilityHasTransferStd: "no", facilitySalePrice: "100,000,000", facilitySaleDate: "2010-06-15" })}
      />,
    );
    expect(screen.queryByLabelText("양도 당시 시가표준액")).toBeNull();
    const preview = screen.getByTestId("facility-std-price-preview").textContent;
    expect(preview).toContain("101,873,633");
    expect(preview).toContain("128,323,097");
  });

  it("U-16 2009.2.4. 전 취득은 「기준시가」라 부르고 골프회원권 여부를 묻는다", () => {
    render(<Harness step={Step2 as typeof Step1} initial={form({ acquisitionDate: "2005-03-02" })} />);
    expect(screen.getByLabelText("취득 당시 기준시가")).toBeTruthy();
    fireEvent.click(radio("formula")!);
    expect(text()).toContain("골프회원권입니까");
    expect(text()).not.toContain("양도 당시 시가표준액이 있습니까");
    expect(text()).not.toContain("국세청장이 고시한 가액이 있습니까");
    fireEvent.click(document.querySelector('input[name="facilityIsGolf"][value="yes"]')!);
    expect(text()).toContain("취득 당시 국세청장이 고시한 가액이 있습니까");
    fireEvent.click(document.querySelector('input[name="facilityHasNtsAtAcquisition"][value="yes"]')!);
    expect(screen.getByLabelText("2009.2.4. 당시 국세청장 고시가액")).toBeTruthy();
  });

  it("U-17 지수 표에 없는 달이면 필요한 지수 칸을 모두 보인다", () => {
    render(
      <Harness
        step={Step2 as typeof Step1}
        initial={form({ acquisitionDate: "2015-03-10", transferDate: "2026-12-10", facilityStdPriceMode: "formula", facilityHasTransferStd: "no", facilitySalePrice: "100,000,000", facilitySaleDate: "2010-06-15" })}
      />,
    );
    for (const m of ["분양월", "취득월", "양도월"]) expect(screen.getByLabelText(`${m} 생산자물가지수`)).toBeTruthy();
  });

  it("U-6 주주회원권은 산정 방식을 묻지 않는다", () => {
    render(<Harness step={Step2 as typeof Step1} initial={form({ otherAssetKind: "facility_right_share" })} />);
    expect(radio("estimated")).toBeNull();
    expect(screen.getByLabelText("취득가액")).toBeTruthy();
  });

  it("U-7 이월과세 — 2단계에 증여자 취득가액, 3단계에 증여세 칸", () => {
    const { unmount } = render(<Harness step={Step2 as typeof Step1} initial={form(carry)} />);
    expect(screen.getByLabelText("증여일 현재 평가액")).toBeTruthy();
    expect(screen.getByLabelText("증여자의 취득가액")).toBeTruthy();
    unmount();
    render(<Harness step={Step3 as typeof Step1} initial={form(carry)} />);
    expect(screen.getByLabelText("증여자의 자본적지출액")).toBeTruthy();
    expect(text()).not.toContain("증권거래세");
  });
});

describe("⑥ 사이드바", () => {
  it("U-8 실가는 취득가액·필요경비, 환산은 결과 전 표시 없음", () => {
    expect(facilitySummaryRows(form())).toEqual([]);
    expect(facilitySummaryRows(form({ acquisitionMode: "actual", acquisitionTotalPrice: "300,000,000", actualExpenses: "1,000,000" }))).toEqual([
      { label: "취득가액", value: 300_000_000 },
      { label: "필요경비", value: 1_000_000 },
    ]);
  });
});

describe("결과·이력", () => {
  it("U-9 환산 산식과 합계 — 주식 문구가 없다", () => {
    renderResult(form());
    const card = within(screen.getByTestId("facility-valuation"));
    const formula = screen.getByTestId("facility-valuation").textContent;
    expect(formula).toContain("양도가액 520,000,000 × 취득 당시 시가표준액 270,000,000양도 당시 시가표준액 390,000,000 = 360,000,000");
    expect(card.getByText(/개산공제/).textContent).toContain("2,700,000");
    expect(text()).toContain("42,772,400");
    for (const w of ["1주당", "종목명", "주식 양도소득세 신고서", "순자산가치", "증권거래세 —", "환산취득가 산식 분해"]) {
      expect(text(), w).not.toContain(w);
    }
  });

  it("U-14 주식에서 바꾼 폼에 남은 주식수·장부분실 값이 결과에 나오지 않는다", () => {
    const f = form({ shareCount: "1000", acqFaceValueOnly: true, unlistedValuationMode: "full", securityCode: "005930" });
    render(<Step4 result={run(f)} form={f} error={null} isLoading={false} onCalculate={() => {}} />);
    expect(text()).toContain("42,772,400");
    for (const w of ["1주당", "취득 액면가", "행-수준", "005930"]) expect(text(), w).not.toContain(w);
  });

  it("U-10 감정가액은 「매매사례가액」이라 부르지 않는다", () => {
    renderResult(form({ acquisitionMode: "sale_case", facilityEstimateBasis: "appraisal", acquisitionMarketSamplePrice: "350,000,000", acquisitionMarketSampleDate: "2012-09-01" }));
    expect(screen.getByTestId("facility-valuation").textContent).toContain("감정가액 350,000,000");
    expect(text()).toContain("산정 방식감정가액");
    expect(text()).not.toContain("매매사례");
    expect(text()).not.toContain("1주당");
  });

  it("U-11 이월과세 비교 카드 — 세율 보유기간·1주당 문구 없음", () => {
    const r = renderResult(form(carry));
    expect(r.carryoverDetail).toBeDefined();
    expect(text()).toContain("이월과세를 적용");
    expect(text()).not.toContain("세율 보유기간도");
    expect(text()).not.toContain("1주당");
  });

  const formula: F = { acquisitionDate: "2009-06-01", transferTotalPrice: "300,000,000", facilityStdPriceAtAcquisition: "", facilityStdPriceAtTransfer: "250,000,000", facilityStdPriceMode: "formula", facilityHasTransferStd: "yes", facilityFirstNoticePrice: "180,000,000", facilityFirstNoticeDate: "2009-09-01" };

  it("U-18 결과 — 산정 산식 카드와 신고서 주석", () => {
    const r = renderResult(form(formula));
    expect(screen.getByTestId("facility-std-price").textContent).toContain("= 176,782,273");
    const note = stockFilingAnnotationLines(r).find((l) => l.startsWith("12-1."));
    expect(note).toContain("최초 고시 시가표준액 180,000,000 × (취득월(2009.6.) 생산자물가지수 91.75 / 최초 고시월(2009.9.) 생산자물가지수 93.42) = 176,782,273 (소득세법 시행규칙 §81③ 1호)");
    expect(stockFilingAnnotationLines(r).some((l) => l.startsWith("12-2."))).toBe(false);
  });

  it("U-19 이월과세를 적용하지 않아도 증여자 산식을 비교용으로 보인다", () => {
    const r = renderResult(form({ ...carry, ...formula, acquisitionDate: "2024-05-01", donorAcquisitionDate: "2009-06-01", donorAcquisitionMethod: "estimated", acquisitionTotalPrice: "150,000,000", acquisitionMode: "actual" }));
    expect(r.carryoverDetail?.outcome).toBe("excluded");
    expect(screen.getByTestId("facility-std-price").textContent).toContain("결정세액 비교에만 썼습니다");
    expect(stockFilingAnnotationLines(r).some((l) => l.startsWith("12-1."))).toBe(false);
  });

  it("U-20 다건이면 산식을 쓴 종목마다 카드가 나온다", () => {
    const input = (f: F) => {
      const p = addStockRefines(stockTransferInputSchema).safeParse(JSON.parse(JSON.stringify(buildStockTransferApiBody(form(f)))));
      if (!p.success) throw new Error(JSON.stringify(p.error.issues));
      return buildEngineInput(coerceDates(p.data as Record<string, unknown>, [...STOCK_DATE_FIELDS]));
    };
    const aggregated = calculateStockTransferTaxAggregate([input(formula), input({})]);
    const aggregate = { items: aggregated.items, aggregated };
    render(
      <StockTransferTaxResultView result={aggregate.items[1]} aggregate={aggregate} shareCount={0} transferActualInputMode="total" securityName="회원권" transferDate="2026-02-16" />,
    );
    expect(screen.getAllByTestId("facility-std-price")).toHaveLength(1);
    expect(text()).toContain("종목 1 — 취득 당시 시가표준액 산식");
  });

  it("U-21 2009.2.4. 전 취득 — 직접 입력해도 결과와 신고서에서 「기준시가」라 부른다", () => {
    const r = renderResult(form({ acquisitionDate: "2005-03-02", facilityStdPriceAtAcquisition: "195,000,000" }));
    const card = screen.getByTestId("facility-valuation").textContent;
    expect(card).toContain("취득 당시 기준시가 195,000,000");
    expect(card).toContain("양도 당시 시가표준액 390,000,000");
    expect(card).not.toContain("취득 당시 시가표준액");
    expect(r.facilityStdPriceDetail).toBeUndefined();
    expect(text()).toContain("취득 당시 기준시가");
  });

  it("U-12 이력 제목", () => {
    expect(generateTitle("stock_transfer", form() as unknown as Record<string, unknown>, "2026-04-30")).toMatch(
      /^회원권 양도세 — 서울CC\(일반회원\) \(양도 /,
    );
  });
});
