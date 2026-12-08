/**
 * anchor: 기한·가산세 형제 리뷰 A-1 · A-2 (2026-12-08)
 *
 * A-1 지방세기본법 §24① — 지방세 기한이 토·일·공휴일 **또는 근로자의 날**이면 다음 날(2014.1.1. 시행본 실독).
 *     종전 `localDeadlineOf`는 민법 §161(토요일·공휴일)만 반영해 4.30.(일) → 5.1.(근로자의 날)에서 멈췄다.
 * A-2 양도세 ⑧·⑫ — 「무신고」인데 신고일이 연장된 예정신고기한(국세기본법 §5①) 이내면 막는다.
 *     막지 않으면 기한을 지킨 6.2. 신고가 감면 없는 20%를 받고, 6.4. 기한후신고는 50% 감면을 받는다.
 */
import { describe, it, expect } from "vitest";
import { computeLocalDelayedPenalty, localDeadlineOf } from "@/lib/tax-engine/transfer-tax-local-income-penalty";
import { deadlineEnd, localTaxDeadlineEnd } from "@/lib/tax-engine/civil-period";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
// 진입 모듈을 먼저 로드해야 schema-sub ↔ schema-reductions 순환(TDZ)이 풀린다
import "@/lib/api/transfer-tax-schema";
import { filingPenaltyDetailsSchema } from "@/lib/api/transfer-tax-schema-sub";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("A-1 지방 기한 — 근로자의 날도 건너뛴다", () => {
  it("2023 국세 2.28. → 지방 4.30.(일) → 5.1.(근로자의 날) → 5.2.", () => {
    expect(iso(localDeadlineOf(D("2023-02-28")).end)).toBe("2023-05-02");
  });
  it("2017 국세 기한 4.30.(일, 2020 전 = 같은 날) → 5.2.", () => {
    expect(iso(localDeadlineOf(D("2017-04-30")).end)).toBe("2017-05-02");
  });
  it("5.2. 납부 → 납부지연 0일 (종전 1일)", () => {
    const r = computeLocalDelayedPenalty({ unpaidLocalTax: 1_000_000, nationalDeadline: D("2023-02-28"), paymentDate: D("2023-05-02") });
    expect(r.localDeadline).toBe("2023-05-02");
    expect(r.penalty).toBe(0);
  });
  it("짝 — 민법 §161 `deadlineEnd`(감면 「기간」 끝)는 5.1.에서 멈춘다 · 지방 기한 함수만 5.2.", () => {
    expect(iso(deadlineEnd(D("2023-04-30")).end)).toBe("2023-05-01");
    expect(iso(localTaxDeadlineEnd(D("2023-04-30")).end)).toBe("2023-05-02");
  });
});

describe("A-2 양도세 무신고 × 연장 기한 안 신고일 — ⑧·⑫ 차단", () => {
  // 2025-03-15 양도 → 예정신고기한 5.31.(토) → §5① 6.2.(월)
  const form = (filingDate: string) => ({
    ...createDefaultTransferFormData(),
    transferDate: "2025-03-15",
    filingDate,
    enablePenalty: true,
    filingType: "none" as const,
  });
  const lateFiling = (actualFilingDate: string) => ({
    determinedTax: 0, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0,
    filingType: "none" as const, penaltyReason: "normal" as const,
    lateFiling: { statutoryDeadline: "2025-05-31", actualFilingDate, finalReturnDeadline: "2026-05-31" },
  });

  it("⑧ 6.2. 신고 + 무신고 → 차단(정상신고 선택 안내)", () => {
    const msgs = collectStepIssues(3, form("2025-06-02")).filter((i) => i.field === "filingType").map((i) => i.message);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain("2025-06-02");
    expect(msgs[0]).toContain("「정상신고」");
  });
  it("⑧ 짝 — 6.4. 신고 + 무신고는 통과", () => {
    expect(collectStepIssues(3, form("2025-06-04")).filter((i) => i.field === "filingType")).toEqual([]);
  });
  it("⑫ 6.2. → 400 · 6.4. → 통과", () => {
    const bad = filingPenaltyDetailsSchema.safeParse(lateFiling("2025-06-02"));
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].path).toEqual(["lateFiling", "actualFilingDate"]);
    expect(filingPenaltyDetailsSchema.safeParse(lateFiling("2025-06-04")).success).toBe(true);
  });
});
