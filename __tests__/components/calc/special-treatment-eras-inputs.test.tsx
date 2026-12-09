/**
 * @vitest-environment jsdom
 *
 * ⑤·⑦ 조특법 §30의5·§30의6 증여일 연혁표 — 입력 화면과 결과 카드가 엔진과 같은 표(special-treatment-eras.ts)를 쓴다.
 *   - 창업자금 10명 이상 신규 고용 칸: 2016.1.1. 이후 증여일에만(그 전은 한도 안내 한 줄)
 *   - 가업자산상당액 칸: 2014.1.1. 이후 증여일에만(그 전은 안내 한 줄 — ⑧·⑫도 총자산을 요구하지 않는다)
 *   - 가업 영위기간 안내: 2023.1.1. 전이면 영위기간과 무관한 한도
 *   - 결과 카드 특례 스트림 세액 줄: 증여일 구간의 공제·세율
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { familyBusinessYearsHint } from "@/lib/calc/special-treatment-era-rule";
import { startupLimitNotice } from "@/lib/calc/special-treatment-era-rule";

afterEach(cleanup);
const noop = () => {};
const stock = { id: "a", category: "unlisted_stock", name: "가업주식", marketValue: 1_000_000_000 } as EstateItem;

const checklist = (giftDate: string, specialTreatment: FormState["specialTreatment"]) =>
  render(
    <GiftCreditChecklist
      form={{ ...INITIAL_FORM, giftDate, specialTreatment, giftItems: [stock] } as FormState}
      set={noop}
    />,
  );

describe("창업자금 — 10명 이상 신규 고용 칸", () => {
  it("2015-12-31: 칸 없음 · 한도 30억원 안내", () => {
    checklist("2015-12-31", "startup");
    expect(screen.queryByText("창업을 통하여 10명 이상 신규 고용 (§30의5①)")).toBeNull();
    expect(screen.getByTestId("gift-startup-limit-era").textContent).toContain("고용 인원과 관계없이 30억원");
  });
  it("2016-01-01: 칸 있음 · 50억원/30억원 · 2023-01-01: 100억원/50억원", () => {
    checklist("2016-01-01", "startup");
    expect(screen.getByText("창업을 통하여 10명 이상 신규 고용 (§30의5①)")).toBeTruthy();
    expect(screen.queryByTestId("gift-startup-limit-era")).toBeNull();
    expect(startupLimitNotice("2016-01-01")).toContain("10명 이상 신규 고용 시 50억원, 그 외 30억원");
    expect(startupLimitNotice("2023-01-01")).toContain("10명 이상 신규 고용 시 100억원, 그 외 50억원");
  });
});

describe("가업승계 — 가업자산상당액 칸 · 영위기간 안내", () => {
  it("2013-12-31: 총자산 칸 대신 안내 · 2014-01-01: 총자산 칸", () => {
    checklist("2013-12-31", "family_business");
    expect(screen.getByTestId("gift-fb-asset-equivalent-pre2014")).toBeTruthy();
    expect(screen.queryByTestId("gift-fb-asset-equivalent")).toBeNull();
    cleanup();
    checklist("2014-01-01", "family_business");
    expect(screen.queryByTestId("gift-fb-asset-equivalent-pre2014")).toBeNull();
    expect(screen.getByTestId("gift-fb-asset-equivalent")).toBeTruthy();
  });
  it("영위기간 안내: 2014 30억원 · 2022 100억원(영위기간 무관) · 2023 300/400/600억원", () => {
    expect(familyBusinessYearsHint("2014-06-01")).toContain("영위기간과 관계없이 30억원");
    expect(familyBusinessYearsHint("2022-12-31")).toContain("영위기간과 관계없이 100억원");
    expect(familyBusinessYearsHint("2023-01-01")).toContain("10년 이상 300억원 / 20년 이상 400억원 / 30년 이상 600억원");
  });
});

describe("⑦ 결과 카드 — 특례 스트림 세액 줄", () => {
  const result = (type: "startup" | "family_business", echo = true) =>
    ({
      specialStreamTax: 150_000_000,
      ordinaryStreamTax: 0,
      finalTax: 150_000_000,
      specialTreatmentType: type,
      ...(echo ? { specialStreamEligibleValue: 2_000_000_000 } : {}),
    }) as GiftTaxResult;
  it.each([
    ["family_business", "2020-06-01", "(가업승계 한도 안 과세가액 − 공제 5억원) × 10%, 과세표준 30억원 초과분은 20%"],
    ["family_business", "2012-06-01", "(가업승계 한도 안 과세가액 − 공제 5억원) × 10%"],
    ["family_business", "2023-06-01", "(가업승계 한도 안 과세가액 − 공제 10억원) × 10%, 과세표준 60억원 초과분은 20%"],
    ["family_business", "2024-06-01", "(가업승계 한도 안 과세가액 − 공제 10억원) × 10%, 과세표준 120억원 초과분은 20%"],
    ["startup", "2010-06-01", "(창업자금 한도 안 과세가액 − 공제 5억원) × 10%"],
  ] as const)("%s %s → %s", (type, giftDate, label) => {
    const { container } = render(<GiftTwoStreamDetailSection result={result(type)} giftDate={giftDate} />);
    expect(container.textContent).toContain(`특례 스트림 세액 = ${label}`);
    if (!label.includes("초과분")) expect(container.textContent).not.toContain(`${label}, 과세표준`);
  });
  it("증여일 모르면 종전 표기", () => {
    const { container } = render(<GiftTwoStreamDetailSection result={result("startup")} />);
    expect(container.textContent).toContain("특례 스트림 세액 (10% 또는 20%)");
  });
  it("한도 안 과세가액 echo가 없는 이전 저장 결과도 종전 표기(손계산이 안 맞는 산식을 보이지 않는다)", () => {
    const { container } = render(<GiftTwoStreamDetailSection result={result("startup", false)} giftDate="2010-06-01" />);
    expect(container.textContent).toContain("특례 스트림 세액 (10% 또는 20%)");
  });
});
