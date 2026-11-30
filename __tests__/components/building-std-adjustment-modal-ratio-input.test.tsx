/**
 * 건물 기준시가 리뷰(2026-11-30) F-4 — 조정률 모달 VI 무벽·VII 화재 비율 칸 소수 입력.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * 종전: 칸 값을 draft(number)에서 `String()`으로 다시 그려 「0.」이 「0」이 되었다.
 *   한 글자씩 0 → . → 5 를 치면 5 가 저장됐고(무벽비율 5 = 조정률 0.54),
 *   정상 사용 면적비율에 0 을 치면 미리보기가 렌더 중 throw 해 모달이 깨졌다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AdjustmentRateModal } from "@/components/calc/building-std-price/AdjustmentRateModal";

afterEach(cleanup);

function renderModal(onApply = vi.fn()) {
  render(
    <AdjustmentRateModal
      open
      onOpenChange={() => {}}
      structureIndex={100}
      structureKey="rc"
      floorArea={500}
      isResidential={false}
      isApartment={false}
      initial={null}
      onApply={onApply}
    />,
  );
  return onApply;
}

/** 한 글자씩 친다 — 매 입력 뒤 칸에 보이는 값을 이어 붙인다(실제 키 입력과 같은 순서) */
function typeChars(testId: string, chars: string) {
  const el = screen.getByTestId(testId) as HTMLInputElement;
  for (const ch of chars) fireEvent.change(el, { target: { value: el.value + ch } });
  return el;
}

describe("F-4 조정률 모달 비율 칸 소수 입력", () => {
  it("무벽면적비율 0 → . → 5 = 0.5 로 적용된다", () => {
    const onApply = renderModal();
    const el = typeChars("bsp-adj-walless-ratio", "0.5");
    expect(el.value).toBe("0.5");
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toEqual({ wallessRatio: 0.5 });
  });

  it("정상 사용 면적비율 0 → . → 8: 중간(0)에 모달이 깨지지 않고 0.8 로 적용된다", () => {
    const onApply = renderModal();
    const el = screen.getByTestId("bsp-adj-normal-use-ratio") as HTMLInputElement;
    fireEvent.change(el, { target: { value: "0" } });
    // 0 은 범위 밖 — 안내 + 적용 막음(엔진·⑧과 같은 술어)
    expect(screen.getByTestId("bsp-adj-ratio-error").textContent).toContain("0 초과 1 이하");
    expect((screen.getByRole("button", { name: "적용" }) as HTMLButtonElement).disabled).toBe(true);

    typeChars("bsp-adj-normal-use-ratio", ".8");
    expect(el.value).toBe("0.8");
    expect(screen.queryByTestId("bsp-adj-ratio-error")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(onApply.mock.calls[0][0]).toEqual({ normalUseRatio: 0.8 });
  });

  it("다시 열면 저장된 값이 칸에 그대로 보인다", () => {
    render(
      <AdjustmentRateModal
        open
        onOpenChange={() => {}}
        structureIndex={100}
        structureKey="rc"
        floorArea={500}
        isResidential={false}
        isApartment={false}
        initial={{ wallessRatio: 0.35, normalUseRatio: 0.85 }}
        onApply={() => {}}
      />,
    );
    expect((screen.getByTestId("bsp-adj-walless-ratio") as HTMLInputElement).value).toBe("0.35");
    expect((screen.getByTestId("bsp-adj-normal-use-ratio") as HTMLInputElement).value).toBe("0.85");
  });
});
