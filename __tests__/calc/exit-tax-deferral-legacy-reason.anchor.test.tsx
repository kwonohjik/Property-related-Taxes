/**
 * @vitest-environment jsdom
 *
 * ST-68 — 국외전출세 납부유예 10년 사유는 「국외유학에 관한 규정」 §2 1호의 유학뿐이다 (소득세법 시행령 §178의12②)
 *
 * 설계: docs/02-design/features/stock-review-medium-K.design.md §1
 * 옛 값 `other_10yr`(「기타 10년 연장 사유」)은 조용히 5년으로 바꾸지 않는다 — 값을 남겨 두고 다시 고르게 한다(Q-17).
 */
import "fake-indexeddb/auto";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExitTaxSettlementBlock } from "@/components/calc/stock-transfer/ExitTaxSettlementBlock";
import { buildExitTaxApiBody } from "@/lib/calc/stock-transfer-tax-api-foreign-exit";
import { validateStep3ExitTax } from "@/lib/calc/stock-transfer-tax-validate-exit";
import { buildStockResumeState } from "@/lib/calc/stock-resume-entry";
import { exitTaxInputSchema } from "@/lib/api/stock-transfer-exit-tax-schema";
import { buildExitTaxEngineInput } from "@/lib/api/stock-transfer-exit-tax-engine-input";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import { exitForm, H1 } from "../_helpers/exit-tax-2027-form";

afterEach(cleanup);

/** 2026-09-01 출국 · H1 차익 4억 → 과세표준 397,500,000 → 25% − 15,000,000 = 84,375,000 */
const form = (o: Partial<StockTransferFormData> = {}) =>
  exitForm({ etDepartureDate: "2026-09-01", etHoldings: [H1()], etDeferralRequested: true, ...o });
const LEGACY = { etDeferralReason: "other_10yr" } as const;
const NOTICE = "이전에 고른 「기타 10년 연장 사유」";

const reasonErrors = (f: StockTransferFormData) => validateStep3ExitTax(f).filter((e) => e.field === "etDeferralReason");
const calc = (f: StockTransferFormData) => {
  const parsed = exitTaxInputSchema.parse(buildExitTaxApiBody(f));
  return calculateExitTax(buildExitTaxEngineInput(parsed));
};

function Host({ initial, onForm }: { initial: StockTransferFormData; onForm?: (f: StockTransferFormData) => void }) {
  const [f, setF] = useState(initial);
  const change = (d: Partial<StockTransferFormData>) => {
    const next = { ...f, ...d };
    setF(next);
    onForm?.(next);
  };
  return <ExitTaxSettlementBlock form={f} onChange={change} />;
}
const reasonRadios = () =>
  [...document.querySelectorAll<HTMLInputElement>('[data-field="etDeferralReason"] input[type="radio"]')];

describe("엔진 — 유학만 10년", () => {
  it("유학 10년 · 그 밖 5년이고 세액은 같다", () => {
    const study = calc(form({ etDeferralReason: "study_abroad" }));
    const other = calc(form());
    expect([study.deferralYears, other.deferralYears]).toEqual([10, 5]);
    expect([study.incomeTax, other.incomeTax]).toEqual([84_375_000, 84_375_000]);
  });

  it("경고 — 납세담보와 납세관리인 신고를 모두 요구하고(영 §178의12①), 10년에는 유학 근거를 적는다", () => {
    const study = calc(form({ etDeferralReason: "study_abroad" })).warnings.join("\n");
    expect(study).toContain("납부유예 10년 신청 — 납세담보 제공과 납세관리인 신고를 모두 갖추어야 합니다 (소득세법 시행령 §178의12①)");
    expect(study).toContain("「국외유학에 관한 규정」에 따른 유학에만 적용됩니다 (소득세법 시행령 §178의12②)");
    const other = calc(form()).warnings.join("\n");
    expect(other).toContain("납부유예 5년 신청 — 납세담보 제공과 납세관리인 신고를 모두");
    expect(other).not.toContain("국외유학에 관한 규정");
  });
});

describe("③ normalize — 옛 값을 지우지 않는다", () => {
  it("other_10yr는 그대로, 모르는 값은 none", () => {
    expect(normalizeStockFormData(form(LEGACY)).etDeferralReason).toBe("other_10yr");
    expect(normalizeStockFormData({ ...form(), etDeferralReason: "zzz" }).etDeferralReason).toBe("none");
  });
});

describe("⑧·④ — 유예가 켜져 있을 때만 막는다", () => {
  it("켜짐 + 옛 값 → 사유 칸 오류 1건, 새 값은 통과", () => {
    const errs = reasonErrors(form(LEGACY));
    expect(errs).toHaveLength(1);
    expect(errs[0].severity).toBe("error");
    expect(errs[0].message).toContain("10년 유예는 유학만 해당합니다");
    expect(reasonErrors(form({ etDeferralReason: "study_abroad" }))).toEqual([]);
    expect(reasonErrors(form())).toEqual([]);
  });

  it("꺼짐 + 옛 값 → 막지 않고 body는 none(보이지 않는 칸으로 막으면 풀 수 없다)", () => {
    const off = form({ ...LEGACY, etDeferralRequested: false });
    expect(validateStep3ExitTax(off).filter((e) => e.severity === "error")).toEqual([]);
    expect(buildExitTaxApiBody(off).deferralReason).toBe("none");
    expect(calc(off).deferralYears).toBe(0);
  });

  it("켜짐이면 옛 값을 바꾸지 않고 보낸다(⑫가 거부한다)", () => {
    expect(buildExitTaxApiBody(form(LEGACY)).deferralReason).toBe("other_10yr");
  });
});

describe("⑤ 화면", () => {
  it("선택지 2개 — 취업·사업은 해당하지 않는다고 적고 5년 근거는 §118의16②다", () => {
    render(<Host initial={form()} />);
    const t = document.body.textContent ?? "";
    expect(reasonRadios()).toHaveLength(2);
    expect(t).toContain("유학 (10년 유예)");
    expect(t).toContain("그 밖의 경우 (5년 유예)");
    expect(t).toContain("취업·사업은 해당하지 않습니다");
    expect(t).toContain("출국일부터 5년(유학이면 10년)");
    expect(t).not.toContain("비거주자가 된 날로부터");
    expect(t).not.toContain(NOTICE);
    expect(reasonRadios().filter((r) => r.checked)).toHaveLength(1);
  });

  it("옛 이력 — 고른 것 없음 + 안내 → 「그 밖의 경우」를 고르면 안내가 사라지고 5년으로 계산한다", () => {
    const resumed = buildStockResumeState(form(LEGACY) as unknown as Record<string, unknown>).formData;
    let current = resumed;
    render(<Host initial={resumed} onForm={(f) => { current = f; }} />);
    expect(reasonRadios().filter((r) => r.checked)).toHaveLength(0);
    expect(document.body.textContent).toContain(NOTICE);
    expect(reasonErrors(current)).toHaveLength(1);

    fireEvent.click(screen.getByRole("radio", { name: /그 밖의 경우 \(5년 유예\)/ }));
    expect(current.etDeferralReason).toBe("none");
    expect(document.body.textContent).not.toContain(NOTICE);
    expect(reasonErrors(current)).toEqual([]);
    expect(calc(current).deferralYears).toBe(5);
  });
});
