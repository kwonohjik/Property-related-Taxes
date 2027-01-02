import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { GiftRowMarriageBirthBlock } from "@/components/calc/prior-gift/GiftRowMarriageBirthBlock";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { burdenedDescendantRecheckNotice } from "@/lib/calc/gift-deduction-era-notes";
import { formatDeductionLimit } from "@/lib/calc/gift-deduction-era-notes";
import { linealAscendantDeductionText } from "@/lib/calc/gift-deduction-era-notes";
import { priorUsedClauseHint } from "@/lib/calc/gift-deduction-era-notes";
import { BurdenedGiftDonorTaxBlock } from "@/components/calc/transfer/BurdenedGiftDonorTaxBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const cash = [{ id: "c1", category: "cash", name: "현금", marketValue: 1_000_000_000 }] as unknown as FormState["giftItems"];
const SPOUSE_LABEL = "2002.12.31. 이전 배우자 증여에서 공제받은 금액";

function renderChecklist(overrides: Partial<FormState>) {
  const set = vi.fn();
  return { set, ...render(<GiftCreditChecklist form={{ ...INITIAL_FORM, ...overrides }} set={set} />) };
}

function renderSub(sub: Partial<GiftSubFormState>, mainGiftDate: string) {
  const onChange = vi.fn();
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  void _omit;
  render(
    <SimultaneousGiftCard
      earlierSubs={[]}
      index={0}
      mainDonor="father"
      mainGiftDate={mainGiftDate}
      donee={INITIAL_FORM}
      onDoneeChange={() => {}}
      specialExclusionPriors={[]}
      sub={{ ...base, ...sub } as GiftSubFormState}
      onChange={onChange}
      onDelete={() => {}}
    />,
  );
  return { onChange };
}

describe("⑤ 부칙 §10 칸 — 배우자 · 2003~2007", () => {
  it("칩을 누르지 않아도 보인다", () => {
    renderChecklist({ donor: "spouse", giftDate: "2005-03-02", giftItems: cash });
    expect(screen.getByTestId("gift-spouse-before-2003")).toBeTruthy();
    expect(screen.getByText(SPOUSE_LABEL)).toBeTruthy();
  });

  it.each([
    ["2002-12-31", "spouse"],
    ["2008-01-01", "spouse"],
    ["2005-03-02", "father"],
  ] as const)("%s · %s 은 칸이 없다", (giftDate, donor) => {
    renderChecklist({ donor, giftDate, giftItems: cash });
    expect(screen.queryByTestId("gift-spouse-before-2003")).toBeNull();
  });

  it("추가 건은 저장된 증여일이 아니라 첫 건의 증여일로 판정하고 표시한다", () => {
    renderSub({ donor: "spouse", giftDate: "2025-01-01", giftItems: cash }, "2005-03-02");
    expect(screen.getByTestId("sim-card-0-gift-date").textContent).toContain("2005-03-02");
    // 접힌 「④ 공제·세액공제 설정」을 열지 않아도 한 번만 보인다
    expect(screen.getAllByTestId("gift-spouse-before-2003")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /공제·세액공제 설정/ }));
    expect(screen.getAllByTestId("gift-spouse-before-2003")).toHaveLength(1);
  });
});

describe("⑤ 2024.1.1. 전 증여일의 혼인·출산 공제", () => {
  it("값이 없으면 칩도 블록도 없다", () => {
    renderChecklist({ donor: "father", giftDate: "2023-05-01" });
    expect(screen.queryByText("혼인·출산 공제 (§53의2)")).toBeNull();
    expect(screen.queryByTestId("gift-marriage-birth-block")).toBeNull();
  });

  it("값이 남아 있으면 칸을 유지하고, 지우기는 세 칸을 비운다", () => {
    const { set } = renderChecklist({ donor: "father", giftDate: "2023-05-01", marriageExemption: "50000000" });
    expect(screen.getByTestId("gift-marriage-birth-before-era")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "혼인·출산 공제 입력 지우기" }));
    expect(set).toHaveBeenCalledWith({
      marriageExemption: "",
      birthExemption: "",
      priorUsedMarriageBirthDeduction: "",
    });
  });

  it("추가 건 — 증여자를 배우자로 바꾸면 남은 donorRelation 과 무관하게 칩이 사라진다", () => {
    renderSub({ donor: "spouse", donorRelation: "lineal_ascendant_adult" }, "2025-05-01");
    fireEvent.click(screen.getByRole("button", { name: /공제·세액공제 설정/ }));
    expect(screen.queryByText("혼인·출산 공제 (§53의2)")).toBeNull();
  });

  it("추가 건 — 시행 전 잔존값 블록은 접힘 섹션 밖에 한 번만 보인다", () => {
    renderSub({ donor: "mother", marriageExemption: "1000000" }, "2023-05-01");
    expect(screen.getAllByTestId("gift-marriage-birth-block")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /공제·세액공제 설정/ }));
    expect(screen.getAllByTestId("gift-marriage-birth-block")).toHaveLength(1);
  });
});

describe("⑤ 상속 사전증여 행 §53의2", () => {
  const row = (p: Partial<PriorGift>) =>
    ({ giftDate: "2023-05-01", doneeRelation: "lineal_descendant", giftAmount: 0, ...p }) as PriorGift;

  it("시행 전 증여일 · 값 없음 → 블록 없음", () => {
    const { container } = render(<GiftRowMarriageBirthBlock gift={row({})} set={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it("시행 전 증여일 · 값 있음 → 과세표준 직접 입력 건도 칸을 유지하고 지울 수 있다", () => {
    const set = vi.fn();
    render(<GiftRowMarriageBirthBlock gift={row({ marriageBirthDeduction: 10_000_000, giftTaxBase: 1 })} set={set} />);
    expect(screen.getByTestId("prior-gift-marriage-birth-before-era")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "혼인·출산 공제 입력 지우기" }));
    expect(set).toHaveBeenCalledWith({ marriageBirthDeduction: undefined });
  });

  it("2024 증여일 · 직계비속 수증 → 입력칸", () => {
    render(<GiftRowMarriageBirthBlock gift={row({ giftDate: "2024-01-01" })} set={() => {}} />);
    expect(screen.getByText("§53의2 적용액 (혼인·출산 합산 최대 1억)")).toBeTruthy();
    expect(screen.queryByTestId("prior-gift-marriage-birth-before-era")).toBeNull();
  });
});

describe("증여일 기준 문구", () => {
  it("한도 표기", () => {
    expect([600_000_000, 30_000_000, 15_000_000, 5_000_000].map(formatDeductionLimit)).toEqual([
      "6억", "3천만", "1,500만", "500만",
    ]);
  });

  it("직계존속 한도·성년 연령 — 증여일이 없으면 금액을 적지 않는다", () => {
    expect(linealAscendantDeductionText("2012-05-01")).toContain("성년 3천만 원 / 미성년(만 20세 미만) 1,500만 원");
    expect(linealAscendantDeductionText("2024-05-01")).toContain("성년 5천만 원 / 미성년(만 19세 미만) 2천만 원");
    expect(linealAscendantDeductionText("")).not.toMatch(/\d천만|\d만 원/);
  });

  it("기사용 공제 안내 — 2014.1.1.을 걸치는 구간만", () => {
    expect(priorUsedClauseHint("2013-12-31", "lineal_ascendant_adult")).toContain("같은 호");
    expect(priorUsedClauseHint("2014-01-01", "lineal_ascendant_adult")).toContain("직계비속에게서 받은 공제는 넣지 않습니다");
    expect(priorUsedClauseHint("2023-12-31", "lineal_descendant")).toContain("직계존속에게서 받은 공제는 넣지 않습니다");
    expect(priorUsedClauseHint("2024-01-01", "lineal_descendant")).toBeUndefined();
    expect(priorUsedClauseHint("2012-05-01", "spouse")).toBeUndefined();
    expect(priorUsedClauseHint("", "lineal_descendant")).toBeUndefined();
  });

  it("부담부 재확인 — 2014.1.1.~2015.12.31. 의 lineal_descendant 만", () => {
    expect(burdenedDescendantRecheckNotice("lineal_descendant", "2013-12-31")).toBeUndefined();
    expect(burdenedDescendantRecheckNotice("lineal_descendant", "2014-01-01")).toContain("직계비속 3천만 원");
    expect(burdenedDescendantRecheckNotice("lineal_descendant", "2015-12-31")).toBeDefined();
    expect(burdenedDescendantRecheckNotice("lineal_descendant", "2016-01-01")).toBeUndefined();
    expect(burdenedDescendantRecheckNotice("lineal_ascendant_adult", "2015-01-01")).toBeUndefined();
    expect(burdenedDescendantRecheckNotice("lineal_descendant", "")).toBeUndefined();
  });
});

describe("⑤ 부담부증여 — 직계비속 재확인 안내", () => {
  const asset = { ...makeDefaultAsset(1), bgDonorRelation: "lineal_descendant" as const };

  it("양도일 2015 — 안내가 보인다", () => {
    render(<BurdenedGiftDonorTaxBlock asset={asset} onChange={() => {}} transferDate="2015-03-01" />);
    expect(screen.getByTestId("bg-descendant-recheck")).toBeTruthy();
    expect(screen.getByText("직계비속 (자녀→부모 증여)")).toBeTruthy();
  });

  it.each(["2016-03-01", "2013-03-01", ""])("양도일 %s — 안내가 없다", (transferDate) => {
    render(<BurdenedGiftDonorTaxBlock asset={asset} onChange={() => {}} transferDate={transferDate} />);
    expect(screen.queryByTestId("bg-descendant-recheck")).toBeNull();
  });
});
