/**
 * 개인사업 → 법인전환 기간 합산 안내 (2026-12-30).
 * 지분 10년: 서면-2017-법령해석재산-0561 · 영위기간: 재산세제과-725.
 * 법인 가업에만, 해당 입력 칸 앞에 보인다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";

afterEach(cleanup);

const eligibility = (businessType: "corporate" | "individual", deathDate: string) =>
  render(
    <FamilyBusinessEligibilitySection
      deathDate={deathDate}
      familyBusiness={{ businessType, enterpriseSize: "sme", operatingYears: 20 } as never}
      onChange={() => {}}
      estateItems={[]}
      heirs={[]}
    />,
  );

const PERIOD = "fb-incorporation-period-notice";
const SHARE = "fb-incorporation-share-notice";
const OLD_DECREE = "2017.2.7. 시행 시행령을 전제";
const BEFORE_725 = "725가 적용되는지는 확인하지 못했습니다";

const precedes = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const text = (testId: string) => screen.getByTestId(testId).textContent ?? "";

describe("법인전환 합산 안내", () => {
  it("법인 가업 — 영위기간·지분 안내와 회신 번호", () => {
    eligibility("corporate", "2026-06-30");
    expect(text(PERIOD)).toContain("재산세제과-725");
    expect(text(PERIOD)).toContain("서면-2015-상속증여-0611");
    expect(text(PERIOD)).toContain("사전-2016-법령해석재산-0600");
    expect(text(PERIOD)).toContain("별지 제1호서식에도 인쇄");
    expect(text(SHARE)).toContain("서면-2017-법령해석재산-0561");
    expect(text(SHARE)).toContain("그날을 넣지");
    expect(text(PERIOD)).not.toContain(BEFORE_725);
    expect(text(SHARE)).not.toContain(OLD_DECREE);
  });

  it("배치 — 영위기간 안내는 개업연월일 앞, 지분 안내는 보유시작일 칸 앞", () => {
    eligibility("corporate", "2026-06-30");
    const period = screen.getByTestId(PERIOD);
    const share = screen.getByTestId(SHARE);
    expect(precedes(period, screen.getByTestId("fb-opening-date"))).toBe(true);
    expect(precedes(screen.getByTestId("fb-opening-date"), share)).toBe(true);
    expect(precedes(share, screen.getByText("지분 취득(보유 시작)일"))).toBe(true);
    expect(precedes(share, screen.getByTestId("fb-preview-decedent-share"))).toBe(true);
  });

  it("개인사업 — 안내 없음", () => {
    eligibility("individual", "2026-06-30");
    expect(screen.queryByTestId(PERIOD)).toBeNull();
    expect(screen.queryByTestId(SHARE)).toBeNull();
  });

  it.each([
    ["2017-02-06", true],
    ["2017-02-07", false],
  ])("상속개시 %s — 시행령 전제 고지 %s", (deathDate, shown) => {
    eligibility("corporate", deathDate);
    expect(text(SHARE).includes(OLD_DECREE)).toBe(shown);
  });

  it.each([
    ["2019-10-27", true],
    ["2019-10-28", false],
    ["", false],
  ])("상속개시 %s — 725 전 회신 고지 %s", (deathDate, shown) => {
    eligibility("corporate", deathDate);
    expect(text(PERIOD).includes(BEFORE_725)).toBe(shown);
  });
});
