/**
 * anchor: 2027.1.1. 시행 증여·평가 개정의 미반영 고지 (C-3) — 계산 불변
 *
 * KoreanLaw MCP(MST 292827, 2027-01-01 시행본·법률 제22150호):
 *  - §39③ 자기주식등 처분에 ①·② 준용(부칙 §4: 시행 이후 처분분), §39의2② 자기주식등 취득에 ① 준용(증여일 대금지급일, 부칙 §5)
 *  - §63②4호 해외 시장 상장신청 법인의 주식(부칙 §8) — 계산방법·시장·기간은 대통령령(미공포, 상증령 MST 290845)
 *  - §18의2⑩은 2027.1.1. 시행 → 검증 목록의 announced 표지를 푼다
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CapitalIncreaseFields, CapitalIncreaseAllocationFields, CapitalDecreaseFields } from "@/components/calc/deemed-gift/capital-forms";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { PreIpoListingToggle } from "@/components/calc/inheritance/unlisted-stock-v2/PreIpoListingToggle";
import { VERIFICATION_MANIFEST } from "@/lib/legal-verification/verifier-manifest";

const form = (giftDate: string) => ({ ...INITIAL_DEEMED, giftDate });
const set = () => {};
afterEach(cleanup);

describe("NT-1·NT-2 자기주식 처분·취득 고지", () => {
  it.each([
    ["증자", CapitalIncreaseFields, "treasury-disposal-notice", "§39③"],
    ["주주별 증자", CapitalIncreaseAllocationFields, "treasury-disposal-notice", "§39③"],
    ["감자", CapitalDecreaseFields, "treasury-acquisition-notice", "§39의2②"],
  ] as const)("%s — 2026-12-31 없음 / 2027-01-01 한 건", (_n, Comp, id, article) => {
    const before = render(<Comp form={form("2026-12-31")} set={set} />);
    expect(screen.queryByTestId(id)).toBeNull();
    before.unmount();
    render(<Comp form={form("2027-01-01")} set={set} />);
    const notices = screen.getAllByTestId(id);
    expect(notices).toHaveLength(1);
    expect(notices[0].textContent).toContain(article);
    expect(notices[0].textContent).toContain("확인 필요");
  });
});

describe("NT-3 해외 상장신청 법인 고지", () => {
  it("평가기준일 2026-12-31 없음 / 2027-01-01 있음", () => {
    const view = (d: string) => (
      <PreIpoListingToggle value={undefined} onChange={() => {}} taxKind="gift" evaluationDate={new Date(d)} />
    );
    const r = render(view("2026-12-31"));
    expect(screen.queryByTestId("overseas-listing-application-notice")).toBeNull();
    r.rerender(view("2027-01-01"));
    expect(screen.getByTestId("overseas-listing-application-notice").textContent).toContain("§63②4호");
  });
});

describe("검증 목록", () => {
  const rule = (id: string) => VERIFICATION_MANIFEST.find((r) => r.id === id);
  it("2027.1.1. 시행분은 시행본 대조로 환원, 2027.7.1. 분은 공포본 대조 유지", () => {
    expect(rule("INH.FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_2027")?.basis).toBeUndefined();
    expect(rule("INH.FAMILY_BUSINESS_CGT_INCOME_TAX_17_5_2")?.basis).toBeUndefined();
    expect(rule("INH.FAMILY_BUSINESS_AMENDMENT_2027")?.basis).toBe("announced");
  });
  it("§39③·§39의2②·§63②4호 등록", () => {
    for (const c of ["상증법 §39③", "상증법 §39의2②", "상증법 §63②4호"]) {
      expect(VERIFICATION_MANIFEST.some((r) => r.citation === c), c).toBe(true);
    }
  });
});
