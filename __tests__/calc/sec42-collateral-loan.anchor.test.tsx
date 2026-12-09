/**
 * §42 재산사용·용역제공 — 영 §32①1호 가목(무상담보 금전 차입) + §42①1호 괄호·§42② 안내.
 * 집행기준 42-32-1 「무상담보제공 금전 차입: (차입금 × 적정이자율) − 지급이자 ≥ 1천만원」.
 *
 * 기대값은 손계산이다(엔진 값을 복사하지 않는다):
 *   5억 × 4.6%(2016.3.21.~) = 23,000,000 / 2억 × 8.5%(2010.11.5.~2016.3.20.) = 17,000,000 / 2억 × 4.6% = 9,200,000
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { calcPropertyServiceUseGift } from "@/lib/tax-engine/gift-deemed/property-service-use";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { PropertyServiceUseFields } from "@/components/calc/deemed-gift/other-forms";
import { PSU_NOTICE_PERIOD, PSU_NOTICE_SCOPE } from "@/lib/calc/gift-deemed-psu";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

const B: DeemedFormState = { ...INITIAL_DEEMED, giftDate: "2026-03-02" };
const COL: DeemedFormState = {
  ...B,
  type: "property_service_use",
  psuSubType: "free_use",
  psuFreeKind: "collateral",
  psuLoanAmount: "500,000,000",
  psuActualInterest: "6,000,000",
};
const bodyOf = (form: DeemedFormState) => JSON.parse(JSON.stringify(buildDeemedGiftInput(form))) as Record<string, unknown>;
function endToEnd(form: DeemedFormState) {
  const parsed = deemedGiftInputSchema.safeParse(bodyOf(form));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return calcDeemedGift(parsed.data as DeemedGiftInput)!;
}

describe("영 §32①1호 가목 — 폼 → ④ → ⑫ → 엔진", () => {
  it("[C-1] 🔴 차입금 5억 × 4.6% − 이자 600만 = 17,000,000 (≥ 1천만 → 과세)", () => {
    const r = endToEnd(COL);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(17_000_000);
  });
  it("[C-2] 경계 — 이익 정확히 1천만원이면 과세(≥), 1원 모자라면 제외", () => {
    expect(endToEnd({ ...COL, psuActualInterest: "13,000,000" }).deemedGiftValue).toBe(10_000_000);
    const r = endToEnd({ ...COL, psuActualInterest: "13,000,001" });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
  it("[C-3] 이자가 적정이자 이상이면 이익이 음수 → 과세 제외(음수 증여가액 없음)", () => {
    const r = endToEnd({ ...COL, psuActualInterest: "30,000,000" });
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
  it("[C-4] 적정이자율은 증여일(차입일) 기준 — 2016.3.20.=8.5%(17,000,000) / 2016.3.21.=4.6%(9,200,000 → 제외)", () => {
    const base = { ...COL, psuLoanAmount: "200,000,000", psuActualInterest: "0" };
    expect(endToEnd({ ...base, giftDate: "2016-03-20" }).deemedGiftValue).toBe(17_000_000);
    const r = endToEnd({ ...base, giftDate: "2016-03-21" });
    expect(r.deemedGiftValue).toBe(0);
    expect(r.applied).toBe(false);
  });
  it("[C-5] 시가 상당액 칸은 읽지 않는다 — 가목이면 marketValue 입력이 남아 있어도 결과 불변", () => {
    expect(endToEnd({ ...COL, psuMarketValue: "999,000,000" }).deemedGiftValue).toBe(17_000_000);
    expect(bodyOf({ ...COL, psuMarketValue: "999,000,000" }).marketValue).toBe(0);
  });
  it("[C-6] 산출근거에 차입금·적정이자율 적용액·실제 이자가 실린다", () => {
    const labels = endToEnd(COL).breakdown.map((s) => s.label);
    expect(labels).toEqual(expect.arrayContaining(["차입금", "적정이자율 4.6% 적용액", "실제 지급하였거나 지급할 이자", "증여재산가액"]));
  });
});

describe("나목(시가 상당액)·옛 저장본 — 회귀 0", () => {
  it("[R-1] psuFreeKind 기본(market)이면 collateralLoan 키가 body에 없고 시가 상당액 그대로", () => {
    const f: DeemedFormState = { ...B, type: "property_service_use", psuSubType: "free_use", psuMarketValue: "20,000,000" };
    expect("collateralLoan" in bodyOf(f)).toBe(false);
    expect(endToEnd(f).deemedGiftValue).toBe(20_000_000);
  });
  it("[R-2] 옛 저장본(psuFreeKind 없음)은 나목으로 본다", () => {
    const old = { ...B, type: "property_service_use", psuSubType: "free_use", psuMarketValue: "20,000,000", psuFreeKind: undefined } as unknown as DeemedFormState;
    expect(endToEnd(old).deemedGiftValue).toBe(20_000_000);
  });
  it("[R-3] 저가·고가에서는 psuFreeKind가 collateral로 남아 있어도 가목이 아니다", () => {
    const f: DeemedFormState = { ...B, type: "property_service_use", psuSubType: "low_price", psuFreeKind: "collateral", psuMarketValue: "100,000,000", psuConsideration: "50,000,000" };
    expect("collateralLoan" in bodyOf(f)).toBe(false);
    expect(endToEnd(f).deemedGiftValue).toBe(50_000_000);
  });
});

describe("⑧ validate ↔ ⑫ Zod ↔ 엔진 — 같은 요건", () => {
  it("[V-1] ⑧ 차입금 빈칸 차단", () => {
    expect(validateDeemedInput({ ...COL, psuLoanAmount: "" })).toBe("차입금을 입력하세요");
  });
  it("[V-2] ⑧ 이자 빈칸 차단 — 0을 직접 입력하면 통과(빈칸을 0으로 보지 않는다)", () => {
    expect(validateDeemedInput({ ...COL, psuActualInterest: "" })).toBe("실제 지급하였거나 지급할 이자를 입력하세요 (없으면 0)");
    expect(validateDeemedInput({ ...COL, psuActualInterest: "0" })).toBeNull();
  });
  it("[V-3] ⑧ 가목은 시가 상당액을 요구하지 않는다", () => {
    expect(validateDeemedInput({ ...COL, psuMarketValue: "" })).toBeNull();
  });
  it("[V-4] ⑧ 증여일 빈칸이면 공통 검사가 막는다(자동 현행율 fallback 없음)", () => {
    expect(validateDeemedInput({ ...COL, giftDate: "" })).toBe("증여일을 입력하세요");
  });
  it("[V-5] ⑫ 증여일 없는 body는 Zod가 거부한다", () => {
    const body = bodyOf(COL);
    delete body.giftDate;
    const parsed = deemedGiftInputSchema.safeParse(body);
    expect(parsed.success).toBe(false);
  });
  it("[V-6] 엔진 직접 호출도 증여일 없으면 막는다 — 현행 율로 대신하지 않는다", () => {
    expect(() => calcPropertyServiceUseGift({ subType: "free_use", marketValue: 0, collateralLoan: { loanAmount: 500_000_000, actualInterest: 0 } })).toThrow(/적정 이자율/);
  });
  it("[V-7] ⑫ 저가·고가에 collateralLoan을 실으면 거부", () => {
    const body = { ...bodyOf({ ...B, type: "property_service_use", psuSubType: "low_price", psuMarketValue: "100,000,000", psuConsideration: "50,000,000" }), collateralLoan: { loanAmount: 1, actualInterest: 0 } };
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(false);
  });
});

describe("⑤ 위젯 — 안내와 가목 칸", () => {
  const noop = () => {};
  it("[W-1] 금전·부동산 제외(§42①1호 괄호)·기간 의제(§42②) 안내가 항상 보인다", () => {
    render(<PropertyServiceUseFields form={{ ...B, type: "property_service_use" }} set={noop} />);
    expect(screen.getByTestId("psu-notice-scope").textContent).toBe(PSU_NOTICE_SCOPE);
    expect(screen.getByTestId("psu-notice-period").textContent).toBe(PSU_NOTICE_PERIOD);
  });
  it("[W-2] 무상에서만 가목 선택지가 있고, 고르면 시가 상당액 칸 대신 차입금·이자 칸", () => {
    const { rerender } = render(<PropertyServiceUseFields form={{ ...B, type: "property_service_use" }} set={noop} />);
    expect(screen.getByTestId("psu-free-kind-collateral")).toBeTruthy();
    expect(screen.queryByText("차입금")).toBeNull();
    rerender(<PropertyServiceUseFields form={COL} set={noop} />);
    expect(screen.getByText("차입금")).toBeTruthy();
    expect(screen.getByText("실제 지급하였거나 지급할 이자")).toBeTruthy();
    expect(screen.queryByText("재산사용·용역 시가 상당액")).toBeNull();
    rerender(<PropertyServiceUseFields form={{ ...COL, psuSubType: "low_price" }} set={noop} />);
    expect(screen.queryByTestId("psu-free-kind-collateral")).toBeNull();
    expect(screen.queryByText("차입금")).toBeNull();
  });
  it("[W-3] 가목 선택지를 누르면 psuFreeKind가 collateral로 간다", () => {
    const calls: Partial<DeemedFormState>[] = [];
    render(<PropertyServiceUseFields form={{ ...B, type: "property_service_use" }} set={(p) => calls.push(p)} />);
    fireEvent.click(screen.getByTestId("psu-free-kind-collateral"));
    expect(calls).toContainEqual({ psuFreeKind: "collateral" });
  });
});
