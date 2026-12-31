/**
 * 2004~2018 명의신탁 증여의제 §47② 합산 — UI anchor (UA-1~4 · UA-8 · UA-9 · 부표1 A24)
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.ui.design.md §6.2
 */
import { afterEach } from "vitest";
import { describe } from "vitest";
import { expect } from "vitest";
import { it } from "vitest";
import { vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
// 서식의 개별 PDF 다운로드 버튼(next/dynamic → react-pdf web 전용)은 jsdom에서 throw
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { Step0 } from "@/components/calc/gift-tax-form-shared";
import { Step2 } from "@/components/calc/gift-tax-form-shared";
import { Step3 } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import { NomineeAggregationBasisCard } from "@/components/calc/results/NomineeAggregationBasisCard";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const nominee = (marketValue: number): EstateItem => ({
  id: "nt",
  category: "other",
  name: "명의신탁 주식",
  marketValue,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "nominee_trust",
});
const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };

const other = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount,
  giftTaxPaid: 0,
  donor: "other",
  giftTaxBase,
  computedTax,
});

/** 서울고법 2016누33027 — 엔진 anchor NA-1과 같은 입력 */
const JUDGMENT_PRIORS: PriorGift[] = [
  other("1998-12-31", 3_060_828_000, 3_060_828_000, 1_070_414_000),
  other("2000-12-31", 210_340_000, 3_271_168_000, 1_175_584_000),
  other("2001-12-31", 5_654_220_000, 8_925_388_000, 4_002_694_000),
  other("2003-12-31", 2_779_608_000, 11_704_996_000, 5_392_498_000),
];

const engineInput = (giftDate: string, value: number, priors: PriorGift[] = [], over: Partial<GiftTaxInput> = {}): GiftTaxInput => ({
  giftDate,
  donorRelation: "none",
  donor: "other",
  giftItems: [nominee(value)],
  priorGiftsWithin10Years: priors,
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "none" },
  creditInput: { isFiledOnTime: false },
  ...over,
});

function Editor({ initial, mode, nomineeAggregation, onSeen }: {
  initial: Partial<PriorGift>;
  mode: "gift" | "inheritance";
  nomineeAggregation?: boolean;
  onSeen?: (g: PriorGift) => void;
}) {
  const [gift, setGift] = useState<PriorGift>({ ...makeEmptyGift(), ...initial });
  return (
    <GiftRowEditor
      gift={gift}
      index={0}
      showIsHeir={mode === "inheritance"}
      showGiftPhaseA={mode === "gift"}
      nomineeAggregation={nomineeAggregation}
      onUpdate={(g) => {
        setGift(g);
        onSeen?.(g);
      }}
      onRemove={() => {}}
    />
  );
}

const typeDonorAndAmount = () => {
  fireEvent.change(screen.getByTestId("gift-prior-donor-select"), { target: { value: "father" } });
  const amount = screen.getByLabelText("증여재산가액");
  fireEvent.focus(amount);
  fireEvent.change(amount, { target: { value: "100000000" } });
};

describe("[UA-1] 사전증여 행 ⑤·⑦ 자동 추정", () => {
  it("명의신탁 일반 스트림 — 증여자·가액을 넣어도 ⑤·⑦을 쓰지 않는다", () => {
    let seen: PriorGift | undefined;
    render(<Editor initial={{ giftDate: "2012-05-01" }} mode="gift" nomineeAggregation onSeen={(g) => (seen = g)} />);
    typeDonorAndAmount();
    expect(seen?.giftAmount).toBe(100_000_000);
    expect(seen?.giftTaxBase).toBeUndefined();
    expect(seen?.computedTax).toBeUndefined();
  });

  it("이미 든 ⑤·⑦은 지우지도 덮지도 않는다", () => {
    let seen: PriorGift | undefined;
    render(
      <Editor initial={{ giftDate: "2012-05-01", giftTaxBase: 7, computedTax: 3 }} mode="gift" nomineeAggregation onSeen={(g) => (seen = g)} />,
    );
    typeDonorAndAmount();
    expect([seen?.giftTaxBase, seen?.computedTax]).toEqual([7, 3]);
  });

  // 2012.5.1. 부 → 성년 자녀 공제 3천만(§53, 2014.1.1. 전): ⑤ 1억 − 3천만 = 7천만 · ⑦ 700만
  it("긍정 짝: 일반 증여는 증여일 기준 추정(2012년 부 1억 → ⑤ 7천만 · ⑦ 7백만)", () => {
    let seen: PriorGift | undefined;
    render(<Editor initial={{ giftDate: "2012-05-01" }} mode="gift" onSeen={(g) => (seen = g)} />);
    typeDonorAndAmount();
    expect([seen?.giftTaxBase, seen?.computedTax]).toEqual([70_000_000, 7_000_000]);
  });
});

describe("[UA-2] 사전증여 행 안내", () => {
  it("증여세 모드 — ⑤·⑦에 누적 안내, 명의신탁이면 가액에 「누적 금액이 아닙니다」", () => {
    render(<Editor initial={{ giftDate: "2012-05-01" }} mode="gift" nomineeAggregation />);
    expect(screen.getByTestId("gift-prior-tax-base")).toBeTruthy();
    expect(screen.getByText(/그 회차 신고서·결정 내역의 과세표준입니다/)).toBeTruthy();
    expect(screen.getByText(/납부한 세액이 아닙니다/)).toBeTruthy();
    expect(screen.getByText(/증여\(의제\)받은 가액만 입력합니다/)).toBeTruthy();
  });

  it("일반 증여는 ⑤·⑦ 안내만 있고 가액 안내는 없다", () => {
    render(<Editor initial={{ giftDate: "2012-05-01" }} mode="gift" />);
    expect(screen.getByText(/납부한 세액이 아닙니다/)).toBeTruthy();
    expect(screen.queryByText(/증여\(의제\)받은 가액만 입력합니다/)).toBeNull();
  });

  it("상속세 모드 — ⑤·⑦ 칸·안내·1999 안내 없음", () => {
    render(<Editor initial={{ giftDate: "1998-12-31" }} mode="inheritance" />);
    expect(screen.queryByTestId("gift-prior-tax-base")).toBeNull();
    expect(screen.queryByText(/납부한 세액이 아닙니다/)).toBeNull();
    expect(screen.queryByTestId("gift-prior-pre1999-notice")).toBeNull();
  });

  it.each([
    ["1998-12-31", true],
    ["1999-01-01", false],
    ["", false],
  ])("1999 전 안내 — 증여일 %s → %s", (giftDate, shown) => {
    render(<Editor initial={{ giftDate }} mode="gift" />);
    expect(screen.queryByTestId("gift-prior-pre1999-notice") !== null).toBe(shown);
  });
});

describe("[UA-3] PriorGiftInput 안내", () => {
  it.each([
    ["gift", false, true, false],
    ["gift", true, true, true],
    ["inheritance", true, false, false],
  ] as const)("%s · nomineeAggregation %s → 범위 hint %s · 입력 방법 %s", (mode, flag, hint, guide) => {
    render(<PriorGiftInput gifts={[]} onChange={() => {}} mode={mode} nomineeAggregation={flag} />);
    expect(screen.queryByTestId("gift-prior-nominee-scope-hint") !== null).toBe(hint);
    if (hint) {
      const text = screen.getByTestId("gift-prior-nominee-scope-hint").textContent;
      expect(text).toContain("2019.1.1. 이후 의제분은 합산배제증여재산이라 입력하지 않습니다"); // C9
      expect(text).toContain("사전증여로 입력합니다(§47②"); // C5
    }
    expect(screen.queryByTestId("gift-nominee-prior-guide") !== null).toBe(guide);
  });
});

describe("[UA-4] 마법사 단계 안내 — 명의신탁 일반 스트림만", () => {
  const form = (giftDate: string, over: Partial<FormState> = {}): FormState => ({
    ...INITIAL_FORM,
    giftDate,
    donor: "other",
    giftItems: [nominee(275_625_000)],
    ...over,
  });
  const cases: [string, FormState, boolean][] = [
    ["2004-01-01", form("2004-01-01"), true],
    ["2018-12-31", form("2018-12-31"), true],
    ["2003-12-31", form("2003-12-31"), false],
    ["2019-01-01", form("2019-01-01"), false],
    ["주식 칸에 다른 재산 혼합", form("2015-12-01", { stockItems: [cash] }), false],
  ];

  it.each(cases)("%s", (_name, f, shown) => {
    render(<Step0 form={f} set={() => {}} />);
    expect(screen.queryByTestId("gift-nominee-donor-notice") !== null).toBe(shown);
    cleanup();
    render(<Step2 form={f} set={() => {}} activeClientId={null} />);
    expect(screen.queryByTestId("gift-nominee-prior-guide") !== null).toBe(shown);
    cleanup();
    render(<Step3 form={f} set={() => {}} />);
    expect(screen.queryByTestId("gift-nominee-deduction-notice") !== null).toBe(shown);
  });
});

describe("[UA-8] 근거 카드", () => {
  const text = (testId: string) => screen.getByTestId(testId).textContent ?? "";

  it("echo 없음(일반증여) → 렌더 안 함", () => {
    const r = calcGiftTax({ ...engineInput("2015-12-01", 0), giftItems: [cash] });
    const { container } = render(<NomineeAggregationBasisCard result={r} />);
    expect(container.innerHTML).toBe("");
  });

  it("무합산 — 과세표준 = 명의신탁재산, 합산 없음, 공제 산식 없음", () => {
    render(<NomineeAggregationBasisCard result={calcGiftTax(engineInput("2015-12-01", 275_625_000))} />);
    expect(text("nominee-basis-taxbase")).toBe("과세표준 = 명의신탁재산의 금액= 275,625,000원");
    expect(text("nominee-basis-no-deduction")).toContain("0원 — 명의신탁재산의 금액이 과세표준입니다(§55①1호)");
    expect(text("nominee-basis-aggregated")).toContain("합산 대상 사전증여가 없습니다.");
    expect(screen.queryByTestId("nominee-basis-credit")).toBeNull();
    expect(screen.queryByTestId("nominee-basis-five-year")).toBeNull();
  });

  it("50만원 미만 — 과세표준 0을 식과 함께 밝힌다", () => {
    render(<NomineeAggregationBasisCard result={calcGiftTax(engineInput("2015-12-01", 400_000))} />);
    expect(text("nominee-basis-taxbase")).toContain("50만원 미만이라 과세표준은 0원입니다");
  });

  it("합산 + 부칙 ④ 제외 + 탈락 회차 차감 — 판결 수치", () => {
    render(<NomineeAggregationBasisCard result={calcGiftTax(engineInput("2004-12-31", 2_035_688_512, JUDGMENT_PRIORS))} />);
    expect(text("nominee-basis-taxbase")).toBe(
      "과세표준 = 명의신탁재산의 금액 + 가산한 증여재산가액= 2,035,688,512원 + 8,644,168,000원 = 10,679,856,512원",
    );
    expect(text("nominee-basis-aggregated")).toContain("증여 3건 8,644,168,000원을 가산했습니다(§47②)");
    expect(text("nominee-basis-five-year")).toContain("1998-12-31 3,060,828,000원");
    expect(text("nominee-basis-five-year")).toContain("법률 제5582호 부칙 ④");
    const credit = text("nominee-basis-credit");
    expect(credit).toContain("= 5,392,498,000원 − 1,070,414,000원 = 4,322,084,000원");
    expect(credit).toContain("= 4,322,084,000원과 3,949,764,645원 중 작은 금액 = 3,949,764,645원");
    expect(credit).toContain("= 4,879,928,256원 × ");
    expect(text("nominee-basis-authority")).toContain("2018두47974");
    expect(text("nominee-basis-authority")).toContain("조문 링크는 현행 본문입니다.");
  });

  it("사망 증여자 안분 — 공제 대상 산출세액 식이 안분식이다", () => {
    const priors: PriorGift[] = [
      { ...other("2010-05-01", 500_000_000, 500_000_000, 90_000_000), donor: "father", donorDeceasedDate: "2013-01-01" },
      { ...other("2012-05-01", 300_000_000, 800_000_000, 180_000_000), donor: "mother" },
    ];
    render(<NomineeAggregationBasisCard result={calcGiftTax(engineInput("2015-12-01", 1_000_000_000, priors, { donor: "mother" }))} />);
    expect(text("nominee-basis-credit")).toContain("= 180,000,000원 × 300,000,000원800,000,000원 = 67,500,000원");
  });
});

describe("[UA-9] 증여의제 이관 → ④ → ⑫ → 엔진 → 결과뷰", () => {
  it("2015 의제분 — 합산배제 카드·인쇄 항목이 없고 근거 카드가 core-result에 뜬다", () => {
    const deemed = {
      ...INITIAL_DEEMED,
      type: "nominee_trust" as const,
      giftDate: "2015-12-01",
      ntValuationMode: "per_share" as const,
      ntPerSharePrice: "15000",
      ntNewShares: "18375",
    };
    const prefill = buildGiftWizardPrefill(deemed, calcDeemedGift(buildDeemedGiftInput(deemed)));
    const form: FormState = { ...INITIAL_FORM, ...JSON.parse(JSON.stringify(prefill)), donor: "other", filingStatus: "none" };
    const wire = giftTaxInputSchema.parse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    const result = calcGiftTax(wire as unknown as GiftTaxInput);
    expect(result.finalTax).toBe(45_125_000);

    const ids = buildGiftAvailablePrintIds({
      result,
      estateItems: form.giftItems,
      priorGifts: [],
      transferTaxResults: [],
      stockTransferTaxResults: [],
    });
    expect(ids.has("aggregation-excluded")).toBe(false);

    const { container } = render(
      <GiftTaxResultView result={result} estateItems={form.giftItems} giftDate={form.giftDate} onReset={() => {}} onBack={() => {}} />,
    );
    expect(screen.queryByTestId("aggregation-excluded-card")).toBeNull();
    const card = screen.getByTestId("nominee-aggregation-basis");
    expect(card.closest('[data-print-id="core-result"]')).not.toBeNull();
    expect(container.textContent).toContain("45,125,000");
  });
});

describe("부표1 A24 — 부칙 ④로 빠진 1998 회차는 본문 행에 없다", () => {
  it("판결 입력: 2000·2001·2003만", () => {
    const r = calcGiftTax(engineInput("2004-12-31", 2_035_688_512, JUDGMENT_PRIORS));
    const { container } = render(
      <GiftTaxValuationFormTable
        valuationResults={r.valuationResults}
        estateItems={[nominee(2_035_688_512)]}
        grossGiftValue={r.grossGiftValue}
        exemptAmount={0}
        aggregatedGiftValue={r.aggregatedGiftValue}
        priorGifts={JUDGMENT_PRIORS}
        giftDate="2004-12-31"
        currentDonor="other"
      />,
    );
    const body = container.textContent ?? "";
    for (const d of ["2000-12-31", "2001-12-31", "2003-12-31"]) expect(body).toContain(`사전증여 (${d})`);
    expect(body).not.toContain("1998-12-31");
  });
});

describe("[UA-10] 겹쳐 쌓이지 않는 합산 — 근거 카드는 회차별 합을 보여 준다", () => {
  const mom = (giftDate: string, giftTaxBase: number, computedTax: number, extra: Partial<PriorGift>): PriorGift => ({
    ...other(giftDate, 100_000_000, giftTaxBase, computedTax),
    donor: "mother",
    ...extra,
  });
  const result = calcGiftTax({
    giftDate: "2018-06-01",
    donorRelation: "lineal_ascendant_adult",
    donor: "mother",
    giftItems: [nominee(100_000_000)],
    priorGiftsWithin10Years: [
      mom("2003-03-01", 0, 0, { giftAmount: 20_000_000, roundPriorTaxCredit: 0 }),
      mom("2008-03-01", 90_000_000, 9_000_000, { roundPriorTaxCredit: 0, roundGiftTaxableValue: 120_000_000 }),
      mom("2013-12-01", 170_000_000, 24_000_000, { roundPriorTaxCredit: 9_000_000, roundGiftTaxableValue: 200_000_000 }),
    ],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: false },
  });

  it("「최근 − 지난」 뺄셈 식 대신 회차별 (산출세액 − 납부세액공제)", () => {
    render(<NomineeAggregationBasisCard result={result} />);
    const text = screen.getByTestId("nominee-basis-credit").textContent ?? "";
    expect(text).not.toContain("합산기간이 지난 회차 산출세액");
    expect(text).toContain("2013-12-01: 24,000,000");
    expect(text).toContain("재산세과-602");
  });
});
