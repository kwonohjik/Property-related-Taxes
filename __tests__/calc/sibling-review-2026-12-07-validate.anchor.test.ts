/**
 * anchor: 상속·증여 12-07 형제 리뷰 — 검증 2건 (IB-2·IA-3)
 *
 * IB-2 상속 1단계(재산) 진행 게이트가 주식 검사만 불러, 최종 ⑧(`validateInheritanceTaxInput`)이 막는 정기금·채권·신탁·예금·가상자산·
 *      공실 오류가 마지막 단계에서야 나왔다(1단계 «완료» 배지가 거짓). 증여 1단계 게이트와 같은 leaf를 부른다.
 * IA-3 청산금 수령분 단독 신고 묶음 ⑧(`receiveOnlyFilingDateIssue`)이 역상 기한과 비교해 국세기본법 §5① 연장 기한 안의 신고를 막았다.
 */
import { describe, it, expect } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { receiveOnlyFilingDateIssue } from "@/lib/calc/receive-only-filing-date";
import { isFilingOverdue } from "@/lib/calc/filing-deadline";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const asItem = (x: Record<string, unknown>) => x as unknown as EstateItem;
const periodic = asItem({ id: "p1", name: "연금", category: "periodic_payment", periodicAnnuityType: "lifetime" });
const receivable = asItem({ id: "r1", name: "대여금", category: "receivable", receivableMode: "discounted", receivablePrincipal: 100_000_000, receivableSchedule: [] });
const form = (deathDate: string, estateItems: EstateItem[]) =>
  ({ ...INITIAL_FORM, deathDate, heirs: [{ id: "h1", name: "자녀", relation: "child" }], estateItems, stockItems: [] }) as unknown as FormState;

describe("IB-2 상속 1단계 게이트 — 최종 ⑧과 같은 자산 종류별 검사", () => {
  it("정기금 1년분 금액 누락 — 1단계에서 최종 ⑧과 같은 문구로 막는다 (종전 [])", () => {
    const msg = validatePeriodicItem(periodic, "2025-03-01");
    expect(msg).toContain("1년분 정기금액");
    expect(collectStepErrors(1, form("2025-03-01", [periodic]))).toContain(msg);
  });

  it("1999 상속개시 현가할인 채권·정기금 — 시기 오류 2건 (종전 [])", () => {
    const errs = collectStepErrors(1, form("1999-03-01", [periodic, receivable]));
    expect(errs.some((e) => e.includes("2003.12.31. 이전"))).toBe(true);
    expect(errs.some((e) => e.includes("2000.12.31. 이전"))).toBe(true);
  });

  it("짝 — 예금만 정상 입력이면 1단계 오류 없음", () => {
    const dep = asItem({ id: "f", name: "예금", category: "financial", marketValue: 100_000_000 });
    expect(collectStepErrors(1, form("2025-03-01", [dep]))).toEqual([]);
  });
});

describe("IA-3 청산금 수령분 단독 신고 묶음 — §5① 연장 기한과 비교", () => {
  // 청산금 수령 자산 양도일 2026-08-20 → 기한 10-31(토) → 연장 11-02(월) · 함께 파는 자산 09-10 → 11-30
  const assets = [{ receiveOnly: false, saleDate: "2026-09-10" }, { receiveOnly: true, saleDate: "2026-08-20" }];
  const issue = (filingDate: string) => receiveOnlyFilingDateIssue({ transferDate: "2026-09-10", filingDate, isBurdenedGift: false, assets });

  it("11-02(월) 신고 — 기한 내라 막지 않는다 (종전 차단) · 정본 isFilingOverdue와 같은 판정", () => {
    expect(issue("2026-11-02")).toBeNull();
    expect(isFilingOverdue("2026-08-20", "2026-11-02")).toBe(false);
  });

  it("짝 — 11-03 신고는 가장 이른 기한(연장 후)을 넘겨 막는다", () => {
    expect(issue("2026-11-03")).toContain("가장 이른 기한이 지났습니다");
    expect(isFilingOverdue("2026-08-20", "2026-11-03")).toBe(true);
  });
});
