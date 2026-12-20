/**
 * §25② 과세최저한 — 영농상속 사후관리 시뮬레이터 링크의 baseTaxable은 최저한 적용 전 과세표준(raw).
 * 산입액을 더할 과세표준이 raw이고, 최저한은 calcFarmingPostMgmt가 재계산 전·후 세액에 적용한다
 * (__tests__/tax-engine/inheritance/inheritance-25-2-postmgmt-recapture.anchor.test.ts TBM-PM-5).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

function stub(taxBase: number, below?: { rawTaxBase: number; minimum: number }): InheritanceTaxResult {
  return {
    taxBase,
    ...(below ? { belowTaxBaseMinimum: below } : {}),
    deductionDetail: { spouseDeduction: 0, farmingDeduction: 100_000_000 },
  } as unknown as InheritanceTaxResult;
}

const linkHref = () => screen.getByText(/사후관리 추징 시뮬레이터 진입/).getAttribute("href") ?? "";

describe("영농 사후관리 링크 baseTaxable — §25② 과세최저한", () => {
  afterEach(cleanup);

  it("TBM-LINK-1 최저한 미만(taxBase 0 · raw 499,999) → baseTaxable=499999", () => {
    render(<InheritancePostMgmtNotices result={stub(0, { rawTaxBase: 499_999, minimum: 500_000 })} />);
    expect(linkHref()).toContain("baseTaxable=499999");
  });

  it("TBM-LINK-2 최저한 이상 → baseTaxable=taxBase 그대로", () => {
    render(<InheritancePostMgmtNotices result={stub(700_000)} />);
    expect(linkHref()).toContain("baseTaxable=700000");
  });
});
