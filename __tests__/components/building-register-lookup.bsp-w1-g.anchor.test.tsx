/**
 * Pre-Do anchor(리뷰 2026-11-30 F-33) — 집합건물 세대 조회가 전유+공용 연면적을 못 얻으면
 * 직전 조회가 채운 동 전체 연면적(표제부 totArea)이 그대로 남는다.
 *
 * 경로: 지번만 고른 상태(동·호 없음)에서 조회 → 동 전체 totArea가 floorArea에 들어감 →
 *   동·호 선택 후 재조회 → route floorArea=null → 종전 `if (d.floorArea !== null)`만 있어 큰 값이 남는다.
 * 처방(좁게): 이 버튼이 직전에 채운 값이 칸에 그대로 있을 때만 비운다. 사용자가 고친 값과
 *   처음 조회의 null(미채움, building-register-lookup-gate.anchor.test.tsx)은 건드리지 않는다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { BuildingRegisterLookupField } from "../../components/calc/building-std-price/BuildingRegisterLookupField";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PNU = "1168010600103160000";
const data = (floorArea: number | null) => ({
  json: async () => ({
    success: true,
    data: {
      structureKey: null,
      usageNo: null,
      confidence: null,
      floorArea,
      builtYear: 1979,
      floorsAbove: 14,
      floorsBelow: 0,
    },
  }),
});

async function lookupTwice(currentAfterFirst: string) {
  const fetchMock = vi.fn().mockResolvedValueOnce(data(12345.6)).mockResolvedValueOnce(data(null));
  vi.stubGlobal("fetch", fetchMock);
  const onAutoFill = vi.fn();
  const props = { pnu: PNU, year: "2026", taxType: "transfer" as const, disabled: false, onAutoFill };
  const { rerender } = render(<BuildingRegisterLookupField {...props} currentFloorArea="" />);
  fireEvent.click(screen.getByRole("button", { name: "건축물대장 조회" }));
  await waitFor(() => expect(onAutoFill).toHaveBeenCalledTimes(1));
  expect(onAutoFill.mock.calls[0][0].floorArea).toBe("12345.6"); // 동 전체(동·호 고르기 전)

  rerender(
    <BuildingRegisterLookupField
      {...props}
      isCollectiveUnit
      dong="1동"
      ho="1410"
      currentFloorArea={currentAfterFirst}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "건축물대장 조회" }));
  await waitFor(() => expect(onAutoFill).toHaveBeenCalledTimes(2));
  return onAutoFill.mock.calls[1][0];
}

describe("F-33 — 집합건물 재조회 실패 시 직전 동 전체 연면적", () => {
  it("직전 조회가 채운 값이 그대로면 비운다", async () => {
    const patch = await lookupTwice("12345.6");
    expect(patch.floorArea).toBe("");
    expect(screen.getByText(/전유\+공용 연면적 직접 입력/)).toBeTruthy();
  });

  it("사용자가 고친 값(102.5)은 건드리지 않는다", async () => {
    const patch = await lookupTwice("102.5");
    expect(patch.floorArea).toBeUndefined();
  });
});
