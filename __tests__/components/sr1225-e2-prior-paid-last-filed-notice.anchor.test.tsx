/**
 * anchor: SR1225-57 — 다건 예정신고 기납부세액 자동값에서 빠진 「신고일이 가장 늦은 건」을 알린다(사용자 결정 Q-34 · 계획서 E §3.4 E2-57 · 57b).
 *
 * 자동값(`computeAutoPriorPaid`)은 신고일이 가장 늦은 건을 확정신고분으로 보고 빼며 그대로 둔다. 그 건도 예정신고를 했으면
 * 사용자가 더해 입력해야 하므로, 자동값을 쓰는 동안 빠진 건의 이름 · 신고일 · 세액을 패널에 보인다(소득세법 §111③).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AggregateSettingsPanel } from "@/components/calc/transfer/AggregateSettingsPanel";
import { useMultiTransferStore, type MultiTransferFormData, type PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { computeAutoPriorPaid, lastFiledExcludedNotice } from "@/lib/calc/multi-prior-filed";

afterEach(() => cleanup());

const prop = (label: string, filing: string, national: number, over: Partial<PropertyItem["form"]> = {}): PropertyItem => ({
  propertyId: label, propertyLabel: label, completionPercent: 100, priorPaidNational: national, priorPaidLocal: national / 10,
  form: { filingDate: filing, ...over } as PropertyItem["form"],
});
const panel = (properties: PropertyItem[], over: Partial<MultiTransferFormData> = {}) => {
  render(<AggregateSettingsPanel form={{ ...useMultiTransferStore.getState().form, properties, ...over }} onChange={() => {}} />);
  return screen.queryByTestId("prior-paid-last-filed-notice")?.textContent ?? null;
};

describe("SR1225-57 자동 합계에서 빠진 마지막 신고분 고지", () => {
  it("E2-57 A 2026-08-31(272,560,000) · B 2026-11-30(260,000,000) — 자동값 272,560,000 그대로 + B 고지", () => {
    const ps = [prop("A", "2026-08-31", 272_560_000), prop("B", "2026-11-30", 260_000_000)];
    expect(computeAutoPriorPaid(ps).national).toBe(272_560_000);
    const text = panel(ps);
    expect(text).toBe(
      "신고일이 가장 늦은 B(신고일 2026-11-30)은 확정신고분으로 보아 자동 합계에 넣지 않았습니다(빠진 세액 양도소득세 260,000,000원 · 지방소득세 26,000,000원). " +
        "그 건도 예정신고를 했으면 그 세액을 더해 입력하세요(소득세법 §111③).",
    );
  });

  it("E2-57b 신고일이 가장 늦은 건이 둘(같은 날) — 두 건 모두 이름과 세액 합계", () => {
    const ps = [prop("A", "2026-05-31", 100_000_000), prop("B", "2026-11-30", 50_000_000), prop("C", "2026-11-30", 30_000_000)];
    expect(computeAutoPriorPaid(ps).national).toBe(100_000_000);
    expect(panel(ps)).toContain("신고일이 가장 늦은 B(신고일 2026-11-30) · C(신고일 2026-11-30)은");
    expect(lastFiledExcludedNotice(ps)).toContain("빠진 세액 양도소득세 80,000,000원 · 지방소득세 8,000,000원");
  });

  it("신고일이 비어 법정신고기한으로 읽힌 건은 「법정신고기한」으로 적는다", () => {
    const ps = [prop("A", "2026-08-31", 1_000_000), prop("B", "", 2_000_000, { statutoryFilingDeadline: "2027-05-31" })];
    expect(lastFiledExcludedNotice(ps)).toContain("B(법정신고기한 2027-05-31)");
  });

  it("짝: 한 건 · 빠진 세액 0 · 두 칸 모두 직접 입력 — 고지 없음", () => {
    expect(panel([prop("A", "2026-08-31", 272_560_000)])).toBeNull();
    cleanup();
    expect(panel([prop("A", "2026-08-31", 272_560_000), prop("B", "2026-11-30", 0)])).toBeNull();
    cleanup();
    expect(panel([prop("A", "2026-08-31", 1), prop("B", "2026-11-30", 2)], { priorPaidTaxEdited: true, priorPaidLocalTaxEdited: true })).toBeNull();
  });
});
