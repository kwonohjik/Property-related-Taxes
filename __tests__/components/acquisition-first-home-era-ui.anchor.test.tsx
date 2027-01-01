/**
 * PR-2 화면 anchor — 생애최초 §36의3 취득일 연혁 (계획: docs/00-pm/acquisition-first-home-era.plan.md)
 * ⑤ Step5 소득 토글·소형주택 토글 비활성·고지 · ④ API body · 결과 「감면 가능성」 패널
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { within } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { ReductionPossibilityPanel } from "@/components/calc/results/acquisition/ReductionPossibilityPanel";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: "350,000,000",
  isRegulatedArea: false,
  houseCountAfter: "1",
  isFirstHome: true,
  ...over,
});

const step5 = (f: FormState) =>
  render(<Step5 form={f} set={() => {}} isHousing isIndividual isGiftLike={false} />).container;

describe("⑤ Step5 — 취득일별 생애최초 칸", () => {
  it("잔금 2021-03-01 → 「부부 합산소득 7천만원 이하」 토글 · 소형주택 토글 비활성", () => {
    const c = step5(form({ balancePaymentDate: "2021-03-01" }));
    expect(c.textContent).toContain("부부 합산소득 7천만원 이하");
    expect(c.textContent).toContain("1억5천만원 이하 면제");
    expect(c.textContent).toContain("2025.1.1. 이후 취득분부터");
  });

  it("잔금 2024-06-01 → 소득 토글 없음 · 소형주택 비활성", () => {
    const c = step5(form({ balancePaymentDate: "2024-06-01" }));
    expect(c.textContent).not.toContain("부부 합산소득 7천만원 이하");
    expect(c.textContent).toContain("2025.1.1. 이후 취득분부터");
  });

  it("잔금 2026-03-01 → 소형주택 활성 · 인구감소지역 설명", () => {
    const c = step5(form({ balancePaymentDate: "2026-03-01" }));
    expect(c.textContent).toContain("인구감소지역 주택");
    expect(c.textContent).not.toContain("이 취득일은 해당하지 않습니다");
  });

  it("잔금 2019-06-01 → 적용 전 고지 · 2029-03-01 → 일몰 고지", () => {
    expect(step5(form({ balancePaymentDate: "2019-06-01" })).textContent).toContain("§36의3 감면이 적용되지 않습니다");
    expect(step5(form({ balancePaymentDate: "2029-03-01" })).textContent).toContain("2028.12.31.까지");
  });
});

describe("④ API body", () => {
  it("소득 토글 ON → firstHomeIncomeWithin70M: true · OFF → 보내지 않음", () => {
    expect(buildAcquisitionTaxBody(form({ firstHomeIncomeWithin70M: true })).firstHomeIncomeWithin70M).toBe(true);
    expect(buildAcquisitionTaxBody(form({})).firstHomeIncomeWithin70M).toBeUndefined();
  });
});

describe("⑦ 결과 「감면 가능성」 패널", () => {
  const result = (acquisitionDate: string) =>
    ({
      propertyType: "housing",
      acquisitionCause: "purchase",
      acquisitionValue: 300_000_000,
      reductionAmount: 0,
      reductionType: undefined,
      isSurcharged: false,
      acquisitionDate,
    }) as unknown as AcquisitionTaxResult;
  const panel = (d: string) =>
    render(<ReductionPossibilityPanel result={result(d)} onGoToStep={() => {}} />).container.textContent ?? "";

  it("2019 취득 → 생애최초 제안 없음 · 2021 → 면제·50% · 2024 → 최대 200만원", () => {
    expect(panel("2019-06-01")).not.toContain("생애최초 주택 감면");
    expect(panel("2021-03-01")).toContain("면제·50%");
    expect(panel("2024-06-01")).toContain("최대 200만원");
  });
});

describe("⑤ 리뷰 Low-1 — 구간 밖에서 켜 둔 소형주택 토글은 끌 수 있다", () => {
  it("잔금 2024-06-01 · 소형주택 ON → 토글 활성 + 안내", () => {
    const c = step5(form({ balancePaymentDate: "2024-06-01", isSmallHouseFirstHome: true }));
    const sw = within(c).getByRole("switch", { name: /^소형주택/ });
    expect(c.textContent).toContain("끄면 이 안내가 사라집니다");
    // Base UI Switch는 비활성을 data-disabled로 표시한다
    expect(sw.hasAttribute("data-disabled")).toBe(false);
    const off = step5(form({ balancePaymentDate: "2024-06-01" }));
    expect(within(off).getByRole("switch", { name: /^소형주택/ }).hasAttribute("data-disabled")).toBe(true);
  });
});

describe("⑤ 인구감소지역 주택(§36의3①1호 라목) 토글 — 2026.1.1. 이후 취득만", () => {
  const depopSwitch = (c: HTMLElement) => within(c).getByRole("switch", { name: /^인구감소지역 주택 \(감면 한도/ });

  it("잔금 2025-06-01 → 비활성 · 2026-03-01 → 활성", () => {
    expect(depopSwitch(step5(form({ balancePaymentDate: "2025-06-01" }))).hasAttribute("data-disabled")).toBe(true);
    expect(depopSwitch(step5(form({ balancePaymentDate: "2026-03-01" }))).hasAttribute("data-disabled")).toBe(false);
  });

  it("잔금 2025-06-01에 켜 둔 값 → 끌 수 있게 활성 + 안내", () => {
    const c = step5(form({ balancePaymentDate: "2025-06-01", isDepopulationAreaFirstHome: true }));
    expect(depopSwitch(c).hasAttribute("data-disabled")).toBe(false);
    expect(c.textContent).toContain("2026.1.1. 이후 취득분부터입니다");
  });

  it("소형주택 토글 설명은 가~다목만(라목 문구 분리)", () => {
    const c = step5(form({ balancePaymentDate: "2026-03-01" }));
    const smallCard = within(c).getByRole("switch", { name: /^소형주택/ }).closest("[class]")?.parentElement?.textContent ?? "";
    expect(c.textContent).toContain("가~다목");
    expect(smallCard).not.toContain("또는 인구감소지역 주택");
  });
});

describe("⑤ 40세 미만(§36의3①1호 바목) 토글 — 2027.1.1. 이후 취득만", () => {
  const under40 = (c: HTMLElement) => within(c).queryByRole("switch", { name: /^40세 미만/ });

  it("잔금 2026-12-31 → 없음 · 2027-01-01 → 있음 · 인구감소지역은 마목", () => {
    const before = step5(form({ balancePaymentDate: "2026-12-31" }));
    expect(under40(before)).toBeNull();
    expect(before.textContent).toContain("§36의3①1호 라목");
    const after = step5(form({ balancePaymentDate: "2027-01-01" }));
    expect(under40(after)).not.toBeNull();
    expect(after.textContent).toContain("§36의3①1호 마목");
  });

  it("구간 밖에서 켜 둔 값 → 토글 + 안내", () => {
    const c = step5(form({ balancePaymentDate: "2026-12-31", isUnder40FirstHome: true }));
    expect(under40(c)).not.toBeNull();
    expect(c.textContent).toContain("2027.1.1. 이후 취득분부터입니다");
  });
});

describe("⑤ 생애최초 오피스텔 카드 — 건물·개인·2027.1.1. 이후 취득", () => {
  const office = (over: Partial<FormState>) =>
    render(<Step5 form={form({ propertyType: "building", isFirstHome: false, ...over })} set={() => {}} isHousing={false} isIndividual isGiftLike={false} />).container;
  const card = (c: HTMLElement) => within(c).queryByRole("switch", { name: /^생애최초 오피스텔/ });

  it("잔금 2026-12-31 → 없음 · 2027-01-01 → 있음 · 켜면 전용면적·40세 미만 칸", () => {
    expect(card(office({ balancePaymentDate: "2026-12-31" }))).toBeNull();
    expect(card(office({ balancePaymentDate: "2027-01-01" }))).not.toBeNull();
    const on = office({ balancePaymentDate: "2027-01-01", isFirstHome: true, isOfficetelFirstHome: true });
    expect(on.textContent).toContain("오피스텔 전용면적");
    expect(on.textContent).toContain("40세 미만");
  });

  it("2026 취득에 켜 둔 값 → 카드 + 안내", () => {
    const c = office({ balancePaymentDate: "2026-12-31", isFirstHome: true, isOfficetelFirstHome: true });
    expect(c.textContent).toContain("2027.1.1. 이후 취득분부터입니다");
  });
});

describe("⑤ 2027 소유 요건 — 주택·오피스텔 (§36의3①·③)", () => {
  const openHelp = (f: FormState) => {
    const view = render(
      <Step5 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual isGiftLike={false} />,
    );
    fireEvent.click(within(view.container).getByRole("button", { name: /생애최초.*도움말|도움말.*생애최초/ }));
    const text = document.body.textContent ?? "";
    view.unmount();
    return { card: view, text };
  };

  it("오피스텔 카드 — 「주택·오피스텔을 소유한 사실이 없음」 + §36의3③ 도움말", () => {
    const f = form({ propertyType: "building", balancePaymentDate: "2027-03-02" });
    const c = render(<Step5 form={f} set={() => {}} isHousing={false} isIndividual isGiftLike={false} />);
    expect(c.container.textContent).toContain("주택·오피스텔을 소유한 사실이 없음");
    expect(c.container.textContent).not.toContain("본인·배우자 무주택");
    c.unmount();
    const { text } = openHelp(f);
    expect(text).toContain("2027.1.1. 전에 취득한");
    expect(text).toContain("전용 40㎡ 이하");
  });

  it("주택 카드 — 2027 구간은 2027년 이후 취득 오피스텔도 소유 사실임을 적는다 · 2026은 종전", () => {
    expect(step5(form({ balancePaymentDate: "2027-03-02" })).textContent).toContain("2027.1.1. 이후 취득한 오피스텔 포함");
    expect(step5(form({ balancePaymentDate: "2026-03-01" })).textContent).not.toContain("오피스텔 포함");
  });
});
