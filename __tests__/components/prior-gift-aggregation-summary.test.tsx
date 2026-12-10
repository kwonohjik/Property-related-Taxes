/**
 * @vitest-environment jsdom
 *
 * AggregationSummary — 사전증여 합산 요약 패널의 §13 합산 기간 컷오프 anchor (2026-12-01)
 *
 * 상속개시일 2023-03-05: 상속인 10년 경계 2013-03-05 · 비상속인 5년 경계 2018-03-05 (경계일 포함).
 * 사이드바(computeInheritanceSummary)와 같은 isWithin13Cutoff를 쓰므로 두 화면의 합계가 어긋나지 않는다.
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { AggregationSummary } from "@/components/calc/prior-gift/AggregationSummary";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2023-03-05";

const gift = (
  giftDate: string,
  isHeir: boolean,
  giftAmount: number,
  giftTaxPaid = 0,
): PriorGift => ({ giftDate, isHeir, giftAmount, giftTaxBase: giftAmount, giftTaxPaid });

/** «라벨 → 값» 행의 값 텍스트 */
function valueOf(label: RegExp | string): string {
  const row = screen.getByText(label).parentElement as HTMLElement;
  return row.lastElementChild?.textContent ?? "";
}

describe("AggregationSummary — §13 합산 기간 컷오프", () => {
  it("상속세 모드: 합산 기간 밖 증여는 합계에서 빼고 «합산 기간 밖»으로만 안내한다", () => {
    render(
      <AggregationSummary
        mode="inheritance"
        deathDate={DEATH}
        gifts={[
          gift("2013-03-05", true, 100_000_000), // 상속인 경계일 → 포함
          gift("2013-03-04", true, 200_000_000), // 상속인 10년 초과 → 제외
          gift("2018-03-05", false, 400_000_000), // 비상속인 경계일 → 포함
          gift("2018-03-04", false, 800_000_000), // 비상속인 5년 초과 → 제외
        ]}
      />,
    );
    expect(valueOf("상속인 증여 합계 (10년 합산)")).toBe("100,000,000");
    expect(valueOf("비상속인 증여 합계 (5년 합산)")).toBe("400,000,000");
    expect(valueOf("증여가액 총합")).toBe("500,000,000");
    expect(valueOf("합산 기간 밖 2건 (가산 제외)")).toBe("1,000,000,000");
  });

  it("합산 기간 밖 증여의 기납부 증여세는 §28 공제 대상에서도 뺀다", () => {
    render(
      <AggregationSummary
        mode="inheritance"
        deathDate={DEATH}
        gifts={[gift("2020-01-01", true, 100_000_000, 7_000_000), gift("2010-01-01", true, 200_000_000, 30_000_000)]}
      />,
    );
    expect(valueOf("기납부 증여세 합계 (§28 공제 대상)")).toBe("7,000,000");
  });

  // RO2612 별건 1 — 증여세 모드는 기납부 칸을 엔진이 쓰지 않는다(§58 공제는 앞 회차 산출세액 ⑦ 기준, gift-prior-aggregation.ts
  // totalTaxPaid 정보용). 불러온 이력 행의 값은 그 회차 산출세액이라 「§28 공제 대상」(상속세 조문) 라벨은 맞지 않았다.
  it("증여세 모드 합계 라벨은 「회차별 증여세 산출세액 합계 (참고)」 — §28 라벨 없음", () => {
    render(<AggregationSummary mode="gift" gifts={[gift("2020-01-01", true, 300_000_000, 35_000_000)]} />);
    expect(valueOf("회차별 증여세 산출세액 합계 (참고)")).toBe("35,000,000");
    expect(screen.queryByText("기납부 증여세 합계 (§28 공제 대상)")).toBeNull();
  });

  it("전부 합산 기간 밖이어도 패널은 사라지지 않고 총합 0과 제외 안내를 보인다", () => {
    render(<AggregationSummary mode="inheritance" deathDate={DEATH} gifts={[gift("2000-01-01", true, 300_000_000)]} />);
    expect(valueOf("증여가액 총합")).toBe("0");
    expect(valueOf("합산 기간 밖 1건 (가산 제외)")).toBe("300,000,000");
  });

  it("상속개시일이 없으면 기간을 가릴 수 없어 전부 합산하고 제외 안내는 없다", () => {
    render(<AggregationSummary mode="inheritance" gifts={[gift("2000-01-01", true, 300_000_000)]} />);
    expect(valueOf("증여가액 총합")).toBe("300,000,000");
    expect(screen.queryByTestId("prior-gift-out-of-window")).toBeNull();
  });

  it("증여세 모드는 컷오프를 적용하지 않는다", () => {
    render(<AggregationSummary mode="gift" deathDate={DEATH} gifts={[gift("2000-01-01", true, 300_000_000)]} />);
    expect(valueOf("증여가액 총합")).toBe("300,000,000");
    expect(screen.queryByTestId("prior-gift-out-of-window")).toBeNull();
  });
});

describe("AggregationSummary — 특례 행 예전 일반 산식 자동값(결정 2-2 ② — ④ buildInput과 같은 헬퍼)", () => {
  const legacySpecial: PriorGift = {
    giftDate: "2012-06-01",
    isHeir: true,
    beneficiaryType: "heir",
    doneeId: "c1",
    doneeRelation: "lineal_descendant",
    giftAmount: 2_000_000_000,
    giftTaxPaid: 628_000_000, // 예전 일반 산식 자동값
    specialTreatmentType: "family_business",
  };

  it("상속세 모드 기납부 증여세 합계는 특례 자동값(150,000,000)이다 — store 값(628,000,000)이 아니다", () => {
    render(<AggregationSummary mode="inheritance" deathDate="2020-06-01" gifts={[legacySpecial]} />);
    expect(valueOf("기납부 증여세 합계 (§28 공제 대상)")).toBe("150,000,000");
  });
});

