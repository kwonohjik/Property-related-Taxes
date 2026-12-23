/** @vitest-environment jsdom */
/**
 * anchor MP90-9 — 다필지 필지 카드의 「평가액 vs 영 §164④ 가액」 칸(⑤ · 소득세법 시행령 §163⑨ 단서 1호).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md §7.
 *
 * 마법사 자산 카드(`AssetSectionAcquisition`)부터 렌더한다 — 중간 계층이 `sec163_9Cause`를 떨어뜨리면 카드가 사라진다.
 * | 사안 | 주장 |
 * |---|---|
 * | 상속 1988 실가 필지 | 카드 · 라벨 「상속개시일 평가액」 · §164④ 빈칸 안내 · 양도시 ㎡당 칸 없음 |
 * | 증여 1980 실가 필지 | 카드 · 라벨 「증여일 평가액」 · 양도시 ㎡당 칸(③ 분모) |
 * | 상속 1995 · 매매 1988 · 환산 필지 1988 | 카드 없음 · 라벨 「취득가액」 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AssetSectionAcquisition } from "@/components/calc/transfer/asset-sections/AssetSectionAcquisition";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { ParcelFormItem } from "@/lib/stores/calc-wizard-parcel";

afterEach(cleanup);

const PARCEL: ParcelFormItem = {
  id: "p1", acquisitionDate: "1988-06-01", acquisitionMethod: "actual", acquisitionPrice: "1000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "", standardPricePerSqmAtTransfer: "", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
};

function view(cause: AssetForm["acquisitionCause"], parcel: Partial<ParcelFormItem>) {
  const asset: AssetForm = {
    ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: cause, acquisitionDate: parcel.acquisitionDate ?? "1988-06-01",
    parcelMode: true, parcels: [{ ...PARCEL, ...parcel }],
  } as AssetForm;
  const { container } = render(
    <AssetSectionAcquisition
      asset={asset} onChange={() => {}} transferDate="2023-02-16" isNewConstruction={false} isPrimary
      splitMode="none" onFractionalToggle={() => {}} isFirst hasSiblings={false}
    />,
  );
  const card = container.querySelector('[data-testid="parcel-0-sec163-9"]');
  const label = Array.from(container.querySelectorAll("label")).map((l) => (l.textContent ?? "").trim()).find((t) => /평가액 \(원\)|^취득가액 \(원\)/.test(t));
  return {
    card: !!card, label,
    blank: !!container.querySelector('[data-testid="parcel-0-sec164-blank"]'),
    stdAtTransfer: !!container.querySelector('[data-testid="parcel-0-sec164-std-at-transfer"]'),
    button: !!container.querySelector('[data-testid="parcel-0-sec164-open"]'),
  };
}

describe("MP90-9 다필지 필지 카드 — §163⑨ 단서 1호", () => {
  it("상속 1988 — 카드 · 평가액 라벨 · 빈칸 안내 · ㎡당 칸 없음", () => {
    expect(view("inheritance", {})).toEqual({ card: true, label: "상속개시일 평가액 (원)", blank: true, stdAtTransfer: false, button: true });
    expect(view("inheritance", { inheritedSec164Value: "4777600" }).blank).toBe(false);
  });
  it("증여 1980 — 증여일 평가액 · 양도시 ㎡당 칸", () => {
    expect(view("gift", { acquisitionDate: "1980-01-01" })).toEqual({ card: true, label: "증여일 평가액 (원)", blank: true, stdAtTransfer: true, button: true });
  });
  it("상속 1995 · 매매 1988 · 환산 필지 — 카드 없음", () => {
    for (const [cause, p] of [["inheritance", { acquisitionDate: "1995-01-01" }], ["purchase", {}], ["inheritance", { acquisitionMethod: "estimated" }]] as const) {
      const v = view(cause, p as Partial<ParcelFormItem>);
      expect([v.card, v.button], `${cause} ${JSON.stringify(p)}`).toEqual([false, false]);
    }
  });
});
