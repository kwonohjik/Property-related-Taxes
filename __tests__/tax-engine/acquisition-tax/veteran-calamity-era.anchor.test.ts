/**
 * 국가유공자 대부금(§29①)·천재지변(§92) — 취득일 연혁 단일 소스(era) anchor (계획 D-8 · §2.5)
 */
import { describe, it, expect } from "vitest";
import {
  calamityDeadline, resolveCalamityRegime, resolveVeteranLoanRegime, veteranLoanReceiptDeadline,
} from "../../../lib/tax-engine/acquisition-veteran-calamity-era";
import { ACQUISITION_REDUCTION_NAMES } from "../../../lib/tax-engine/acquisition-reduction-names";

describe("§29① 시점 게이트", () => {
  it("2011-01-01 전 범위 밖 / 일몰 2026-12-31 · 2027-01-01", () => {
    expect(resolveVeteranLoanRegime("2010-12-31").outOfRange).toBe("before_2011");
    expect(resolveVeteranLoanRegime("2011-01-01").outOfRange).toBeUndefined();
    expect(resolveVeteranLoanRegime("2026-12-31").outOfRange).toBeUndefined();
    expect(resolveVeteranLoanRegime("2027-01-01").outOfRange).toBe("sunset");
  });
  it("60일 괄호 2019-01-01", () => {
    expect(resolveVeteranLoanRegime("2018-12-31").within60Days).toBe(false);
    expect(resolveVeteranLoanRegime("2019-01-01").within60Days).toBe(true);
  });
  it("수령 기한 — 2018 이전 취득일 · 2019 이후 +60일(초일 불산입)", () => {
    expect(veteranLoanReceiptDeadline("2018-06-01")).toBe("2018-06-01");
    expect(veteranLoanReceiptDeadline("2026-06-01")).toBe("2026-07-31");
    expect(veteranLoanReceiptDeadline("2026-01-01")).toBe("2026-03-02");
    expect(veteranLoanReceiptDeadline("2024-01-01")).toBe("2024-03-01");
  });
});

describe("§92 시점 게이트", () => {
  it("2011-01-01 전 범위 밖", () => {
    expect(resolveCalamityRegime("2010-12-31").outOfRange).toBe("before_2011");
    expect(resolveCalamityRegime("2011-01-01").outOfRange).toBeUndefined();
  });
  it("원인 문구 — 2019-01-01 전 소실·도괴", () => {
    expect(resolveCalamityRegime("2018-12-31").causeHint).toContain("소실·도괴");
    expect(resolveCalamityRegime("2019-01-01").causeHint).toBe("천재지변·그 밖의 불가항력");
  });
  it("⑤ 2024-01-01", () => {
    expect(resolveCalamityRegime("2023-12-31").bereavedAllowed).toBe(false);
    expect(resolveCalamityRegime("2024-01-01").bereavedAllowed).toBe(true);
  });
  it("2년 응당일 — addMonths 24 · 말일", () => {
    expect(calamityDeadline("2024-06-10")).toBe("2026-06-10");
    expect(calamityDeadline("2024-02-29")).toBe("2026-02-28");
    expect(calamityDeadline("2025-12-31")).toBe("2027-12-31");
  });
});

describe("이름 표 키", () => {
  it("veteran_loan · calamity", () => {
    expect(ACQUISITION_REDUCTION_NAMES.veteran_loan).toBe("국가유공자 대부금");
    expect(ACQUISITION_REDUCTION_NAMES.calamity).toBe("천재지변 피해");
  });
});
