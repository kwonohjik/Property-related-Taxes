/**
 * 무체재산권 본체 — 수입모드 선택지 값 축(fixed_yearly 포함) · 연도별 표 행 수 = 잔존연수(엔진 헬퍼 도출)
 * 특허 출원 2015-07-01 · 평가기준일 2022-06-30 → 13년 (IP-T1 동일 계열)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { EstateBodyIntangibleIp } from "@/components/calc/inheritance/estate-card/variants/EstateBodyIntangibleIp";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const item = (p: Partial<EstateItem> = {}): EstateItem => ({
  id: "i1",
  category: "intangible_ip",
  name: "특허권",
  intangibleIpType: "patent",
  intangibleIncomeMode: "fixed_yearly",
  intangibleOriginDate: "2015-07-01",
  ...p,
});

const renderBody = (it: EstateItem, onUpdate = vi.fn()) =>
  render(
    <EstateBodyIntangibleIp
      item={it}
      onUpdate={onUpdate}
      valuationDate="2022-06-30"
      showCollateralDeductToggle={false}
      mode="inheritance"
    />,
  );

const yearlyRows = (c: HTMLElement) => c.querySelectorAll('[data-testid^="intangible-ip-yearly-income-i1-"]');

describe("EstateBodyIntangibleIp — 연도별 확정 수입", () => {
  it("수입모드 선택지 값 축: fixed · fixed_yearly · avg3y · appraisal", () => {
    const { container } = renderBody(item());
    expect(radioValues(container, "intangible-ip-income-mode")).toEqual(["fixed", "fixed_yearly", "avg3y", "appraisal"]);
    expect(checkedRadioValue(container, "intangible-ip-income-mode")).toBe("fixed_yearly");
  });

  it("fixed_yearly: 표 행 수 = 자동 산정 잔존연수(13), 단일 수입 칸은 숨김", () => {
    const { container } = renderBody(item());
    expect(yearlyRows(container)).toHaveLength(13);
    expect(container.querySelector('[data-testid="intangible-ip-annual-income-i1"]')).toBeNull();
  });

  it("잔존연수 직접 입력(override 3) → 표 3행, 저장 배열은 건드리지 않는다", () => {
    const onUpdate = vi.fn();
    const { container } = renderBody(
      item({ intangibleRemainingYearsOverride: 3, intangibleYearlyIncomes: Array(13).fill(1_000_000) }),
      onUpdate,
    );
    expect(yearlyRows(container)).toHaveLength(3);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="intangible-ip-yearly-excess-clear-i1"]')).not.toBeNull();
  });

  it("행 입력 → onUpdate에 연도별 배열이 실린다", () => {
    const onUpdate = vi.fn();
    const { container } = renderBody(item({ intangibleRemainingYearsOverride: 2 }), onUpdate);
    fireEvent.change(container.querySelector('[data-testid="intangible-ip-yearly-income-i1-2"]')!, {
      target: { value: "9000000" },
    });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0].intangibleYearlyIncomes).toEqual([null, 9_000_000]);
  });

  it("fixed 모드는 종전대로 단일 칸 — 연도별 표 없음", () => {
    const { container } = renderBody(item({ intangibleIncomeMode: "fixed" }));
    expect(container.querySelector('[data-testid="intangible-ip-annual-income-i1"]')).not.toBeNull();
    expect(yearlyRows(container)).toHaveLength(0);
  });

  it("기산일이 없으면 표 대신 안내 (행 수를 알 수 없다)", () => {
    const { container } = renderBody(item({ intangibleOriginDate: undefined }));
    expect(yearlyRows(container)).toHaveLength(0);
  });
});
