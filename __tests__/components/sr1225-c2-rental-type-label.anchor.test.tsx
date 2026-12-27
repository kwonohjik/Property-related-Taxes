/**
 * C2-V1 — 유형 칸 라벨 「(유형을 골라야 계산할 수 있습니다)」가 ⑧ · ⑫와 같은 술어(`rentalCardPreAddendaAutoCancelRow` · 양도일 인자)를 따른다.
 * 카드에서 옮긴 2020.8.18. 전 자동말소 행은 양도일이 2020.8.18. 이후일 때만 유형 없이 둔다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HouseEntryRentalTypeSection } from "@/components/calc/transfer/HouseEntryRentalTypeSection";
import type { RentalDeclaration } from "@/lib/stores/calc-wizard-store";

afterEach(() => cleanup());

const REQUIRED = "(유형을 골라야 계산할 수 있습니다)";
const MOVED: RentalDeclaration = { isLongTermRental: true, isRegisteredRental: true, rentalCancellationReason: "auto", rentalCancelledDate: "2019-03-01" };
const labelShown = (transferDate: string | undefined) => {
  render(<HouseEntryRentalTypeSection house={MOVED} idPrefix="rental-card-u1" onUpdate={vi.fn()} rentalTypeRequired transferDate={transferDate} />);
  const on = screen.queryByText(REQUIRED) !== null;
  cleanup();
  return on;
};

describe("C2-V1 유형 칸 라벨", () => {
  it("양도일 2020-08-17 · 양도일 없음 → 필수 라벨이 뜬다", () => {
    expect(labelShown("2020-08-17")).toBe(true);
    expect(labelShown(undefined)).toBe(true);
  });
  it("짝: 양도일 2020-08-18 → 예외 행이라 뜨지 않는다", () => {
    expect(labelShown("2020-08-18")).toBe(false);
  });
});
