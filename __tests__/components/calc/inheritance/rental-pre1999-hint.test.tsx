/**
 * 월 임대료 칸 안내 — 1999.5.6. 이전 상속·증여는 시기별 확정 문구(「확인 필요」 없음).
 *   1998.12.31. 이전: 상증법 §61에 임대 평가 규정 없음(§61⑦은 1999.1.1. 이후 상속·증여분부터)
 *   1999.1.1.~5.6.: 율을 정한 상증칙 §15의2가 1999.5.7. 시행 · 소급 부칙 없음
 * 엔진 경고와 같은 단일 소스(`rentalConversionNoRateNotice`)를 쓰는지 고정한다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { EstateBodyRealEstate } from "@/components/calc/inheritance/estate-card/variants/EstateBodyRealEstate";
import {
  RENTAL_CONVERSION_NO_PROVISION_NOTICE,
  RENTAL_CONVERSION_NO_RATE_NOTICE,
} from "@/lib/tax-engine/valuation/rental-conversion-rate";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const LAND = {
  id: "land-pre1999",
  category: "real_estate_land",
  name: "임대 토지",
  standardPrice: 300_000_000,
  leaseDeposit: 200_000_000,
  monthlyRent: 3_000_000,
} as EstateItem;

function renderAt(valuationDate: string) {
  render(
    <EstateBodyRealEstate
      item={LAND}
      onUpdate={vi.fn()}
      showCollateralDeductToggle={false}
      mode="inheritance"
      valuationDate={valuationDate}
    />,
  );
}

describe("월 임대료 칸 — 1999.5.6. 이전 확정 안내", () => {
  it("1998.12.31. 상속 → 규정 없음 문구", () => {
    renderAt("1998-12-31");
    expect(screen.getByText(RENTAL_CONVERSION_NO_PROVISION_NOTICE)).toBeTruthy();
    expect(screen.queryByText(RENTAL_CONVERSION_NO_RATE_NOTICE)).toBeNull();
  });

  it("1999.3.1. 상속 → 율 미시행 문구", () => {
    renderAt("1999-03-01");
    expect(screen.getByText(RENTAL_CONVERSION_NO_RATE_NOTICE)).toBeTruthy();
    expect(screen.queryByText(RENTAL_CONVERSION_NO_PROVISION_NOTICE)).toBeNull();
  });

  it("어느 시기든 「확인 필요」를 띄우지 않는다", () => {
    renderAt("1999-03-01");
    expect(screen.queryByText(/확인 필요/)).toBeNull();
  });

  it("1999.5.7. 이후 → 18% 산식 안내(확정 문구 없음)", () => {
    renderAt("2008-06-01");
    expect(screen.queryByText(RENTAL_CONVERSION_NO_RATE_NOTICE)).toBeNull();
    expect(screen.getByText(/2009\.4\.22\. 이전 상속·증여 — 18%/)).toBeTruthy();
  });
});
