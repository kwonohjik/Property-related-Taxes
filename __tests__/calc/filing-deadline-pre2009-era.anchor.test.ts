/**
 * Anchor — RO2612 r2-misc-output-03: 2009.1.1. 전 상속개시·증여분의 신고기한·분납기한 (상증법 §67·§68·§70②)
 *
 * KoreanLaw MCP 원문:
 * - 2008.12.31.까지 시행본(MST 84177): §67① 「상속개시일부터 6월이내」 · §67④ 「9월」 ·
 *   §68① 「증여받은 날부터 3월이내」 · §70② 「납부기한 경과후 45일 이내에 분납」 <신설 2000.12.29>.
 * - 2009.1.1. 시행본(MST 90469, 법률 제9269호): §67① 「상속개시일이 속하는 달의 말일부터 6월이내」 ·
 *   §68① 「증여받은 날이 속하는 달의 말일부터 3월이내」 · §70② 「납부기한 경과후 2개월 이내」.
 *   부칙 제2조 「이 법 시행 후 최초로 상속이 개시되거나 증여받는 분부터 적용」.
 * - §70② 분납은 법률 제6301호(2001.1.1. 시행)로 신설 — 부칙 제6조 「이 법 시행후 최초로 분납 …을
 *   신청하는 분부터 적용」. 2000.7.1. 시행본(MST 52168) §70에는 분납 항이 없다.
 *
 * 「날부터 N월」 = 초일불산입(민법 §157) → 다음날부터 기산, 응당일 전날 만료(§160②).
 * 「납부기한 경과후 45일」 = 납부기한 다음날부터 45일째(신고기한 + 45일).
 */
import { describe, it, expect } from "vitest";
import {
  getGiftFilingDueDates,
  getInheritanceFilingDueDates,
  filingDeadlineFrom,
} from "@/lib/calc/inheritance-gift-filing-deadline";
import { resolveGiftStatutoryDeadline } from "@/lib/calc/gift-api";
import { format, parseISO } from "@/lib/tax-engine/utc-date";
import type { FormState } from "@/components/calc/gift-tax-form-shared";

describe("증여 §68① — 2009.1.1. 전 증여는 「증여받은 날부터 3월」·분납 45일", () => {
  it("[G-2008] 2008-06-10 증여 → 신고 2008-09-10 · 분납 2008-10-25", () => {
    expect(getGiftFilingDueDates("2008-06-10")).toEqual({ filing: "2008-09-10", installment: "2008-10-25" });
  });

  it("[G-BOUNDARY-PRE] 2008-12-31 증여(경계 전날) → 신고 2009-03-31 · 분납 45일 2009-05-15", () => {
    expect(getGiftFilingDueDates("2008-12-31")).toEqual({ filing: "2009-03-31", installment: "2009-05-15" });
  });

  it("[G-BOUNDARY-POST] 2009-01-01 증여(개정법 첫날) → 말일부터 3개월 2009-04-30 · 분납 2개월 2009-06-30", () => {
    expect(getGiftFilingDueDates("2009-01-01")).toEqual({ filing: "2009-04-30", installment: "2009-06-30" });
  });

  it("[G-PENALTY] 가산세 법정신고기한(④ resolveGiftStatutoryDeadline)도 같은 기한 — 2008-06-10 증여 → 2008-09-10", () => {
    expect(resolveGiftStatutoryDeadline({ giftDate: "2008-06-10" } as FormState)).toBe("2008-09-10");
  });
});

describe("상속 §67① — 2009.1.1. 전 개시는 「상속개시일부터 6월」(§67④ 9월)·분납 45일", () => {
  it("[I-2008] 2008-06-10 개시·거주자 → 신고 2008-12-10 · 분납 2009-01-24", () => {
    expect(getInheritanceFilingDueDates("2008-06-10", { decedentType: "resident", foreignAddressHeir: undefined })).toEqual({
      filing: "2008-12-10",
      installment: "2009-01-24",
    });
  });

  it("[I-2008-NR] 2008-06-10 개시·비거주자 → 9월 2009-03-10 · 분납 2009-04-24", () => {
    expect(getInheritanceFilingDueDates("2008-06-10", { decedentType: "non_resident", foreignAddressHeir: undefined })).toEqual({
      filing: "2009-03-10",
      installment: "2009-04-24",
    });
  });

  it("[I-BOUNDARY-PRE] 2008-12-31 개시 → 신고 2009-06-30 · 분납 45일 2009-08-14", () => {
    expect(getInheritanceFilingDueDates("2008-12-31")).toEqual({ filing: "2009-06-30", installment: "2009-08-14" });
  });

  it("[I-BOUNDARY-POST] 2009-01-01 개시 → 말일부터 6개월 2009-07-31 · 분납 2개월 2009-09-30", () => {
    expect(getInheritanceFilingDueDates("2009-01-01")).toEqual({ filing: "2009-07-31", installment: "2009-09-30" });
  });
});

describe("§70② 분납 신설(2001.1.1.) 전 — §5①로 늘어난 신고기한이 2001.1.1. 전이면 분납기한 없음", () => {
  it("[S-NONE-GIFT] 2000-06-10 증여 → 신고 2000-09-10 · 분납 없음", () => {
    expect(getGiftFilingDueDates("2000-06-10")).toEqual({ filing: "2000-09-10", installment: "" });
  });

  it("[S-NONE-EDGE] 2000-09-30 증여 → 신고 2000-12-31(일) — §5① 연장 기한이 2001년이라 신청 가능 · 분납 45일 2001-02-14", () => {
    // 부칙 제6301호 제6조는 「시행후 최초로 분납 …을 신청하는 분부터」(신청 시점) — 연장된 신청 시한과 비교한다
    expect(getGiftFilingDueDates("2000-09-30")).toEqual({ filing: "2000-12-31", installment: "2001-02-14" });
  });

  it("[S-NONE-EDGE-PRE] 2000-09-29 증여 → 신고 2000-12-29(금) · 분납 없음", () => {
    expect(getGiftFilingDueDates("2000-09-29")).toEqual({ filing: "2000-12-29", installment: "" });
  });

  it("[S-FIRST] 2000-10-01 증여 → 신고 2001-01-01(신청 가능 시기) · 분납 45일 2001-02-15", () => {
    expect(getGiftFilingDueDates("2000-10-01")).toEqual({ filing: "2001-01-01", installment: "2001-02-15" });
  });

  it("[S-NONE-INH] 1999-03-15 상속개시 → 신고 1999-09-15 · 분납 없음", () => {
    expect(getInheritanceFilingDueDates("1999-03-15")).toEqual({ filing: "1999-09-15", installment: "" });
  });
});

describe("filingDeadlineFrom — 연부연납 일정표 카드가 쓰는 Date 판 (같은 시기 구분)", () => {
  const iso = (d: Date) => format(d, "yyyy-MM-dd");
  it("2008-06-10 + 6 → 2008-12-10 · 2009-01-01 + 6 → 2009-07-31", () => {
    expect(iso(filingDeadlineFrom(parseISO("2008-06-10"), 6))).toBe("2008-12-10");
    expect(iso(filingDeadlineFrom(parseISO("2009-01-01"), 6))).toBe("2009-07-31");
  });
});
