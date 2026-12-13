/**
 * anchor(render) — 주택 ↔ 재개발/재건축 APT 전환 시 **취득 경위 답**(`sellingHouseRebuildKind`·날짜 2칸)을 같은 onChange에 비운다.
 *
 * 두 자산 종류가 한 필드를 나눠 쓴다(집행기준 104-0-9 — 재개발 APT는 「상가 출자」 토글, 주택은 3갈래 라디오).
 * 전환해도 값이 남으면 상대 화면이 **사용자가 그 화면에서 고르지 않은 답**을 이미 고른 상태로 보여 주고 계산에도 싣는다:
 *   · 재개발 APT 토글 ON → 주택 : 라디오 「원조합원 — 상가·토지 출자」가 선택돼 있고 요청 본문에 표지(인가일 없음 → 모름 → 배제)가 실린다
 *   · 주택 「원조합원 — 상가·토지 출자」 → 재개발 APT : 토글이 ON으로 열린다
 * 다른 종류(토지 등)로 나갈 때는 건드리지 않는다 — 두 화면이 아니면 읽는 곳이 없고, 되돌리면 복원된다(`housingFlagResetPatchForAssetKind`와 같은 방침).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AssetSectionBasic } from "@/components/calc/transfer/asset-sections/AssetSectionBasic";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function clickKind(over: Partial<AssetForm>, label: RegExp): Partial<AssetForm> {
  const onChange = vi.fn();
  const asset = { ...makeDefaultAsset(1), acquisitionDate: "2015-01-01", ...over } as AssetForm;
  render(
    <AssetSectionBasic
      asset={asset}
      onChange={onChange}
      isMultiBundled={false}
      onAddAsset={vi.fn()}
      showFormDates={false}
      transferDate="2023-02-16"
      filingDate=""
      filingOverdue={false}
      filingDeadline=""
      onFormChange={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: label }));
  expect(onChange).toHaveBeenCalledTimes(1);
  return onChange.mock.calls[0][0] as Partial<AssetForm>;
}

const ANSWERED = {
  sellingHouseRebuildKind: "original_member_non_house",
  sellingHouseExistingAcquisitionDate: "2001-01-01",
  sellingHouseApprovalDate: "2008-05-01",
} as const;
const CLEARED = { sellingHouseRebuildKind: undefined, sellingHouseExistingAcquisitionDate: undefined, sellingHouseApprovalDate: undefined };

describe("자산 종류 전환 — 취득 경위 답(주택 ↔ 재개발/재건축 APT)", () => {
  it("[K-1] 재개발/재건축 APT → 주택: 답 3칸을 같은 onChange에 비운다", () => {
    const patch = clickKind({ assetKind: "redevelopment_apt", ...ANSWERED }, /^주택$/);
    expect(patch).toMatchObject({ assetKind: "housing", ...CLEARED });
    expect("sellingHouseRebuildKind" in patch).toBe(true);
  });

  it("[K-2] 주택 → 재개발/재건축 APT: 답 3칸을 같은 onChange에 비운다", () => {
    const patch = clickKind({ assetKind: "housing", ...ANSWERED }, /재개발\/재건축 APT/);
    expect(patch).toMatchObject({ assetKind: "redevelopment_apt", ...CLEARED });
    expect("sellingHouseRebuildKind" in patch).toBe(true);
  });

  it("[K-3] 주택의 다른 갈래(자가 재건축)도 재개발 APT로 넘어갈 때 비운다", () => {
    const patch = clickKind({ assetKind: "housing", sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2001-01-01" }, /재개발\/재건축 APT/);
    expect(patch).toMatchObject(CLEARED);
  });

  it("[K-4] 답이 없으면 패치에 이 3칸을 싣지 않는다(불필요한 쓰기 없음)", () => {
    const patch = clickKind({ assetKind: "redevelopment_apt" }, /^주택$/);
    expect("sellingHouseRebuildKind" in patch).toBe(false);
    expect("sellingHouseExistingAcquisitionDate" in patch).toBe(false);
    expect("sellingHouseApprovalDate" in patch).toBe(false);
  });

  it("[K-5] 토지 등 두 화면이 아닌 종류로 나갈 때는 건드리지 않는다", () => {
    const patch = clickKind({ assetKind: "housing", ...ANSWERED }, /단순토지/);
    expect("sellingHouseRebuildKind" in patch).toBe(false);
  });

  it("[K-6] 토지 등에서 두 화면 중 하나로 들어올 때는 남은 옛 답을 비운다(sessionStorage·이력 복원분)", () => {
    const patch = clickKind({ assetKind: "land", ...ANSWERED }, /^주택$/);
    expect(patch).toMatchObject(CLEARED);
  });

  it("[K-7] 같은 종류를 다시 누르면 답을 지우지 않는다", () => {
    const patch = clickKind({ assetKind: "housing", ...ANSWERED }, /^주택$/);
    expect("sellingHouseRebuildKind" in patch).toBe(false);
  });
});
