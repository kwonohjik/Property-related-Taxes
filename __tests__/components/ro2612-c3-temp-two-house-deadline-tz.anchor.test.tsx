/**
 * anchor: RO2612 view-acq-prop-comp-17 — 일시적 2주택 처분기한 날짜는 브라우저 시간대와 무관하다.
 *
 * 결함: 처분기한을 parseISO(UTC 자정)로 만든 뒤 로컬 시간대 toLocaleDateString으로 그려,
 * UTC 서쪽(미주) 브라우저에서 2027-06-02가 「2027. 6. 1.」로 하루 앞당겨 보였다(D-day는 UTC 기준이라 서로 어긋남).
 * 이 파일은 `process.env.TZ`를 바꾼다 → node-isolated로 분류된다.
 */
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput, AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

const ORIGINAL_TZ = process.env.TZ;
afterEach(cleanup);
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const base = calcAcquisitionTax({
  propertyType: "housing",
  acquiredBy: "individual",
  acquisitionCause: "purchase",
  reportedPrice: 500_000_000,
  standardValue: 400_000_000,
  balancePaymentDate: "2025-03-01",
  areaSqm: 100,
  houseCountAfter: 1,
} as AcquisitionTaxInput);

const result = {
  ...base,
  surchargeDetail: { ...base.surchargeDetail, temporaryTwoHouseDeadlineDate: "2027-06-02", temporaryTwoHouseDeadlineYears: 2 },
} as AcquisitionTaxResult;

describe("일시적 2주택 처분기한 카드 — UTC 달력 날짜 그대로", () => {
  for (const tz of ["Asia/Seoul", "UTC", "America/New_York", "America/Los_Angeles"]) {
    it(`[${tz}] 2027-06-02 → 「2027. 6. 2.까지」`, () => {
      process.env.TZ = tz;
      const t = render(<AcquisitionTaxResultView result={result} />).container.textContent ?? "";
      expect(t).toContain("2027. 6. 2.까지");
    });
  }
});
