/**
 * anchor: 상속세 입력·결과 화면의 조특법 특례 조문 인용 — 상속개시일 시행본 항 번호
 * (헬퍼·엔진 anchor: __tests__/tax-engine/inheritance/special-treatment-citation-era.anchor.test.ts).
 *
 * 종전: GiftRowSpecialNotices·GiftRowSpecialTypeCard는 「§30의5⑩」「§30의6⑤」를, §24 종합한도 카드는 현행 ⑨·⑤를
 * 상속개시일과 관계없이 그렸다. 2022.12.31.까지 개시분은 가산 ⑧·공제 ⑨, §30의6 준용 항은 2019까지 ③·2020~2023 ④.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { GiftRowSpecialTypeCard } from "@/components/calc/prior-gift/GiftRowSpecialTypeCard";
import { DeductionLimitDetailCard } from "@/components/calc/results/deduction-breakdown/DeductionLimitDetailCard";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { DeductionLimitCeilingDetail } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

afterEach(cleanup);

const gift = (type: "startup" | "family_business"): PriorGift => ({
  giftDate: "2015-01-01",
  isHeir: true,
  giftAmount: 300_000_000,
  giftTaxPaid: 10_000_000,
  specialTreatmentType: type,
});

const renderCard = (type: "startup" | "family_business", deathDate?: string) =>
  render(
    <GiftRowSpecialTypeCard
      gift={gift(type)}
      index={0}
      heirs={[]}
      showGiftPhaseA={false}
      showSpecialType
      specialDirectTaxReason={null}
      pre2020OtherDoneeNotice={null}
      displayGiftTaxPaid={10_000_000}
      deathDate={deathDate}
      onTypeChange={() => {}}
      onSpecialTaxChange={() => {}}
      onFamilyBusinessYearsChange={() => {}}
      onStartupNewHiresChange={() => {}}
    />,
  ).container.textContent ?? "";

describe("상속세 모드 사전증여 행 — 특례 카드", () => {
  it("창업자금 · 2022.12.31. 개시 → 가산 ⑧ · 공제 ⑨ · 준용 ④ (현행 ⑨·⑩·⑤ 없음)", () => {
    const t = renderCard("startup", "2022-12-31");
    expect(t).toContain("조특법 §30의5⑧ — 창업자금은 §13 10년/5년 기간과 관계없이 상속세 과세가액에 가산됩니다.");
    expect(t).toContain("기납부 증여세 (조특법 §30의5⑨ — 자동·수정 가능)");
    expect(t).toContain("ⓘ 조특법 §30의5⑨, 가업승계는 조특법 §30의6④ 준용 — 창업자금·가업승계 특례 증여세액은");
    expect(t).not.toContain("§30의5⑩");
    expect(t).not.toContain("§30의6⑤");
  });

  it("가업승계 · 2019.12.31. 개시 → 준용 ③ · 가산 ⑧", () => {
    const t = renderCard("family_business", "2019-12-31");
    expect(t).toContain("조특법 §30의6③ — 가업승계 주식은 창업자금 규정(조특법 §30의5⑧ 등)을 준용합니다.");
  });

  it("가업승계 · 2026.6.1. 개시 → 현행 ⑤ · ⑨ · ⑩", () => {
    const t = renderCard("family_business", "2026-06-01");
    expect(t).toContain("조특법 §30의6⑤ — 가업승계 주식은 창업자금 규정(조특법 §30의5⑨ 등)을 준용합니다.");
    expect(t).toContain("기납부 증여세 (조특법 §30의5⑩ — 자동·수정 가능)");
  });

  it("상속개시일 미입력 → 현행 번호", () => {
    const t = renderCard("startup");
    expect(t).toContain("조특법 §30의5⑨ — 창업자금은");
    expect(t).toContain("기납부 증여세 (조특법 §30의5⑩ — 자동·수정 가능)");
  });
});

describe("증여세 모드 사전증여 행 — 과거 특례분 합산·기납부 안내 인용", () => {
  const renderGift = (type: "startup" | "family_business") =>
    render(
      <GiftRowSpecialTypeCard
        gift={{ ...gift(type), priorSpecialTaxPaid: 5_000_000 }}
        index={0}
        heirs={[]}
        showGiftPhaseA
        showSpecialType
        specialDirectTaxReason={null}
        pre2020OtherDoneeNotice={null}
        displayGiftTaxPaid={0}
        onTypeChange={() => {}}
        onSpecialTaxChange={() => {}}
        onFamilyBusinessYearsChange={() => {}}
        onStartupNewHiresChange={() => {}}
      />,
    ).container.textContent ?? "";

  it("가업승계 — §30의6⑤ 준용·기간무관을 합산 근거로 적지 않고 부표 2 ⑦ · 기납부는 상증법 §58", () => {
    const t = renderGift("family_business");
    expect(t).toContain("앞서 같은 특례를 적용받은 가업승계 주식의 과세가액과 합산합니다(증여세 신고서 부표 2 ⑦ 「기 과세특례적용분」");
    expect(t).toContain("상증법 §58 납부세액공제");
    expect(t).not.toContain("제8항~제13항 준용");
    expect(t).not.toContain("§30의5①후단");
  });

  it("창업자금 — 합산은 조특법 §30의5① 후단 · 기납부는 상증법 §58", () => {
    const t = renderGift("startup");
    expect(t).toContain("조특법 §30의5① 후단 — 창업자금은 증여 시기와 무관하게 현재 신고분과 합산됩니다.");
    expect(t).toContain("상증법 §58 납부세액공제");
    expect(t).not.toContain("§30의5①후단 합산 시");
  });
});

describe("결과 화면 §24 종합한도 카드 — 특례 증여 제외 행", () => {
  const detail: DeductionLimitCeilingDetail = {
    taxableEstateValue: 5_000_000_000, legateeAmountNonHeir: 0, heirWaiverAmount: 0, totalPriorGiftAmount: 0,
    priorGiftDeductionTotal: 0, disasterLossDeduction: 0, netPriorGiftDeducted: 0,
    ceiling: 5_000_000_000, rawTotalDeduction: 1_000_000_000, limitedDeduction: 1_000_000_000, wasCapped: false,
    specialPriorGiftExcluded: 3_000_000_000,
  };
  const text = (deathDate: string) =>
    render(<DeductionLimitDetailCard detail={detail} deathDate={deathDate} standalone />).container.textContent ?? "";

  it("2021 개시 → (조특법 §30의5⑧, 가업승계는 조특법 §30의6④ 준용)", () => {
    expect(text("2021-03-01")).toContain("(조특법 §30의5⑧, 가업승계는 조특법 §30의6④ 준용)");
  });

  it("2026 개시 → (조특법 §30의5⑨, 가업승계는 조특법 §30의6⑤ 준용)", () => {
    expect(text("2026-03-01")).toContain("(조특법 §30의5⑨, 가업승계는 조특법 §30의6⑤ 준용)");
  });
});
