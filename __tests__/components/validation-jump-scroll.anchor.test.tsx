/**
 * @vitest-environment jsdom
 *
 * 검증 오류 → 입력칸 이동은 **커서가 가는 요소**를 화면 가운데에 둔다. `data-field` 루트를 가운데에 두면, 루트가 화면보다 큰 카드
 * (켜진 ToggleCard — 자식 입력까지 감싼다)에서 커서가 간 스위치가 화면 위로 벗어난다(E2E 1차 시도 실패 — 겸용 × 부담부증여 케이스).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { jumpToIssueField } from "@/components/calc/transfer/validation-jump";

afterEach(cleanup);

/** scrollIntoView를 부른 요소의 testid */
function jumpAndRecord(field: string): string[] {
  const scrolled: string[] = [];
  HTMLElement.prototype.scrollIntoView = vi.fn(function (this: HTMLElement) {
    scrolled.push(this.dataset.testid ?? "");
  });
  HTMLElement.prototype.checkVisibility = () => true;
  jumpToIssueField({ field, message: "" } as never);
  return scrolled;
}

describe("입력칸 이동 — 스크롤 대상", () => {
  it("data-field 루트 안의 첫 조작 요소를 가운데에 두고 커서를 둔다", () => {
    const { getByTestId } = render(
      <div data-field="usePreHousingDisclosure" data-testid="card">
        <button data-testid="switch">켜기</button>
        <input data-testid="child" />
      </div>,
    );
    expect(jumpAndRecord("usePreHousingDisclosure")).toEqual(["switch"]);
    expect(document.activeElement).toBe(getByTestId("switch"));
  });

  it("대조 — 조작 요소가 없으면 루트를 가운데에 둔다", () => {
    render(<div data-field="x" data-testid="plain">안내</div>);
    expect(jumpAndRecord("x")).toEqual(["plain"]);
  });
});
