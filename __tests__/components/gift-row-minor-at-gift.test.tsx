/**
 * @vitest-environment jsdom
 *
 * 증여세 계산기 사전증여 행 「그 증여 때 수증자가 미성년」 칸 — 노출·자동 채움 재계산·판정 안내 (2027-01-02).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { GiftUnderReportedFields } from "@/components/calc/gift/GiftUnderReportedFields";
import { BurdenedGiftPriorGiftsBlock } from "@/components/calc/transfer/BurdenedGiftPriorGiftsBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const row = (extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2020-01-01", donor: "father", giftAmount: 30_000_000, giftTaxPaid: 0, isHeir: false, giftTaxBase: 0, computedTax: 0, baseTaxPrefilled: true, ...extra,
});
let current: PriorGift[] = [];
function Gift({ initial, ...props }: { initial: PriorGift[]; isMinorDonee?: boolean; doneeResidentNumber?: string; nomineeAggregation?: boolean }) {
  const [gifts, setGifts] = useState(initial);
  return (
    <PriorGiftInput gifts={gifts} onChange={(next) => { current = next; setGifts(next); }} mode="gift" currentGiftDate="2025-06-01" currentDonor="father" nomineeAggregation={props.nomineeAggregation}
      donee={{ isMinorDonee: props.isMinorDonee ?? false, doneeResidentNumber: props.doneeResidentNumber }} />
  );
}
const open = (index: number) => fireEvent.click(screen.getByTestId(`prior-gift-table-row-${index}`));
const toggle = () => screen.queryByTestId("gift-prior-donee-minor-toggle");
const press = () => fireEvent.click(screen.getByRole("switch", { name: /^그 증여 때 수증자가 미성년/ }));

describe("증여세 계산기", () => {
  it("켜면 자동 채움 ⑤·⑦이 미성년 한도로 바뀌고, 끄면 돌아온다", () => {
    render(<Gift initial={[row()]} />);
    open(0);
    press();
    expect(current[0]).toMatchObject({ doneeWasMinorAtGift: true, giftTaxBase: 10_000_000, computedTax: 1_000_000 });
    press();
    expect(current[0]).toMatchObject({ doneeWasMinorAtGift: undefined, giftTaxBase: 0, computedTax: 0 });
  });

  it("직접 입력한 ⑤·⑦은 덮지 않는다", () => {
    render(<Gift initial={[row({ giftTaxBase: 7_000_000, computedTax: 700_000, baseTaxPrefilled: undefined })]} />);
    open(0);
    press();
    expect(current[0]).toMatchObject({ doneeWasMinorAtGift: true, giftTaxBase: 7_000_000, computedTax: 700_000 });
  });

  it("직계존속이 아닌 증여자로 바꾸면 칸이 사라지고 표시도 지운다 · 조부모로 바꾸면 남는다", () => {
    render(<Gift initial={[row({ doneeWasMinorAtGift: true })]} />);
    open(0);
    const donor = () => screen.getByTestId("gift-prior-donor-select");
    fireEvent.change(donor(), { target: { value: "grandparent" } });
    expect(current[0].doneeWasMinorAtGift).toBe(true);
    expect(toggle()).not.toBeNull();
    fireEvent.change(donor(), { target: { value: "sibling" } });
    expect(current[0].doneeWasMinorAtGift).toBeUndefined();
    expect(toggle()).toBeNull();
  });

  it("주민등록번호 · 이번 증여일의 미성년 · 더 늦은 증여의 표시로 정해지면 칸 대신 결과를 알린다", () => {
    const decided = () => screen.getByTestId("gift-prior-donee-age-decided").textContent;
    const show = (ui: React.ReactElement) => { cleanup(); render(ui); open(0); expect(toggle()).toBeNull(); };
    show(<Gift initial={[row()]} doneeResidentNumber="050301-3000000" />);
    expect(decided()).toContain("만 14세(미성년)");
    show(<Gift initial={[row()]} isMinorDonee />);
    expect(decided()).toContain("이번 증여일에 미성년");
    show(<Gift initial={[row(), row({ giftDate: "2021-01-01", doneeWasMinorAtGift: true })]} />);
    expect(decided()).toContain("2021-01-01 증여 때 미성년");
  });

  it("신고서에서 옮긴 값이 미성년 한도 추정값과 같아도 자동 채움으로 바꾸지 않는다", () => {
    render(<Gift initial={[row({ giftAmount: 100_000_000, giftTaxBase: 80_000_000, computedTax: 8_000_000, baseTaxPrefilled: undefined })]} />);
    open(0);
    press();
    expect([current[0].giftTaxBase, current[0].baseTaxPrefilled]).toEqual([80_000_000, undefined]);
    fireEvent.change(screen.getByTestId("gift-prior-donor-select"), { target: { value: "mother" } });
    expect([current[0].giftTaxBase, current[0].computedTax]).toEqual([80_000_000, 8_000_000]);
  });

  it("이력에서 불러온 표시를 바꾸면 이력 연결을 푼다", () => {
    render(<Gift initial={[row({ doneeWasMinorAtGift: true, sourceCalculationId: "h", baseTaxPrefilled: undefined })]} />);
    open(0);
    press();
    expect([current[0].doneeWasMinorAtGift, current[0].sourceCalculationId]).toEqual([undefined, undefined]);
  });

  it("공제가 없는 명의신탁 일반 스트림에는 보이지 않는다", () => {
    render(<Gift initial={[row()]} nomineeAggregation />);
    open(0);
    expect(toggle()).toBeNull();
  });
});

describe("과소신고 「신고서에 합산하지 않은 앞 증여」", () => {
  it("더 늦은 표시로 미성년이 정해진 행도 토글이 저장된다", () => {
    let saved: PriorGift[] = [];
    function Under() {
      const [form, setForm] = useState({
        ...INITIAL_FORM, giftDate: "2025-06-01", isUnderReported: true,
        priorGifts: [row({ giftDate: "2016-03-01", giftAmount: 50_000_000 }), row({ giftDate: "2018-03-01", giftAmount: 50_000_000, doneeWasMinorAtGift: true })],
      } as FormState);
      return <GiftUnderReportedFields form={form} set={(p) => { const next = { ...form, ...p }; saved = next.priorGifts; setForm(next); }} />;
    }
    render(<Under />);
    for (const date of ["2016-03-01", "2018-03-01"]) fireEvent.click(screen.getByRole("switch", { name: new RegExp(date) }));
    expect(saved.map((g) => g.filedGiftTaxBase)).toEqual([0, 0]);
    expect(saved[0].doneeWasMinorAtGift).toBeUndefined(); // 판정 결과를 저장하지 않는다
  });
});

describe("양도세 계산기 부담부증여", () => {
  const own = (giftDate: string, extra: object = {}) => ({ giftDate, giftAmount: "30000000", giftTaxPaid: "0", giftTaxBase: "0", computedTax: "0", ...extra });
  const show = (bgDonorRelation: AssetForm["bgDonorRelation"]) =>
    render(
      <BurdenedGiftPriorGiftsBlock transferDate="2025-06-01" onChange={() => {}}
        asset={{ ...makeDefaultAsset(1), bgDonorRelation, bgPriorGifts: [own("2014-03-01"), own("2016-03-01", { doneeWasMinorAtGift: true }), own("2020-03-01")] } as AssetForm} />,
    );
  it("이번 증여자 본인의 앞 증여 행에도 보이고, 더 늦은 표시로 정해진 행은 결과를 알린다", () => {
    show("lineal_ascendant_adult");
    expect([0, 1, 2].map((i) => screen.queryByTestId(`bg-prior-minor-toggle-${i}`) !== null)).toEqual([false, true, true]);
    expect(screen.getByTestId("bg-prior-minor-decided-0").textContent).toContain("2016-03-01 증여 때 미성년");
  });
  it("직계존속이 아닌 관계에는 없다", () => {
    show("other_relative");
    expect(screen.queryByTestId("bg-prior-minor-toggle-1")).toBeNull();
    expect(screen.queryByTestId("bg-prior-minor-decided-0")).toBeNull();
  });
});
