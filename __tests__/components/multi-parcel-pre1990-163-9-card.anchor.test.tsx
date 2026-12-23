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
import { ParcelDisclosure } from "@/components/calc/results/transfer/ParcelDisclosure";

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
  it("상속 1995 · 매매 1988 · 매매 환산 필지 — 카드 없음", () => {
    for (const [cause, p] of [["inheritance", { acquisitionDate: "1995-01-01" }], ["purchase", {}], ["purchase", { acquisitionMethod: "estimated" }]] as const) {
      const v = view(cause, p as Partial<ParcelFormItem>);
      expect([v.card, v.button], `${cause} ${JSON.stringify(p)}`).toEqual([false, false]);
    }
  });
  it("「환산」으로 저장된 상속 1988 필지 — 실가로 그려 카드가 나온다(후속 계획 multi-parcel-inherit-estimated-method Q-1 a)", () => {
    expect(view("inheritance", { acquisitionMethod: "estimated" }).card).toBe(true);
  });
});

describe("MP90-9b ⑦ 결과 필지 내역 — §163⑨ 단서 1호 비교 행", () => {
  const pr = {
    id: "p1", allocatedTransferPrice: 500_000_000, acquisitionPrice: 5_972_000, estimatedDeduction: 143_328, expenses: 0, transferGain: 1,
    holdingYears: 30, longTermHoldingRate: 0.3, longTermHoldingDeduction: 0, transferIncome: 1, didUseReplotting: false,
    effectiveAcquisitionDate: new Date("1980-01-01"),
  };
  const rows = (d: Record<string, unknown>) => {
    const { container } = render(<ParcelDisclosure pr={{ ...pr, sec163_9Proviso1: d } as never} idx={0} />);
    return Array.from(container.querySelectorAll("tr")).map((t) => (t.textContent ?? "").replace(/\s+/g, " ").trim()).filter((t) => /^[①②③+]|부대비용/.test(t));
  };
  it("③ 채택 · 부대비용 미가산 표시", () => {
    expect(rows({ reported: 1_000_000, sec164: 4_777_600, converted: 5_972_000, selected: "converted", incidental: { amount: 200_000, added: false }, acquisitionPrice: 5_972_000, formula: "", legalBasis: "x" }))
      .toEqual(["① 평가액1,000,000", "② 영 §164④ 가액4,777,600", "③ 환산취득가액 ← 큰 금액5,972,000", "취득세 등 부대비용 — 환산취득가액 채택이라 더하지 않음200,000"]);
  });
  it("0인 후보는 숨긴다 — §164④ 없이 부대비용만", () => {
    expect(rows({ reported: 1_000_000, sec164: 0, selected: "reported", incidental: { amount: 200_000, added: true }, acquisitionPrice: 1_200_000, formula: "", legalBasis: "x" }))
      .toEqual(["① 평가액 ← 큰 금액1,000,000", "+ 취득세 등 부대비용 (소득세법 시행령 §89①3호)200,000"]);
  });
});

describe("ME-9 상속·증여 다필지 — 필지 방식 선택지 숨김(계획서 multi-parcel-inherit-estimated-method Q-1 a)", () => {
  const methodUi = (cause: AssetForm["acquisitionCause"], method: ParcelFormItem["acquisitionMethod"]) => {
    const asset = { ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: cause, acquisitionDate: "2015-01-01", parcelMode: true,
      parcels: [{ ...PARCEL, acquisitionDate: "2015-01-01", acquisitionMethod: method, standardPricePerSqmAtAcq: "1000000" }] } as AssetForm;
    const { container } = render(
      <AssetSectionAcquisition asset={asset} onChange={() => {}} transferDate="2023-02-16" isNewConstruction={false} isPrimary
        splitMode="none" onFractionalToggle={() => {}} isFirst hasSiblings={false} />,
    );
    const labels = Array.from(container.querySelectorAll("label")).map((l) => (l.textContent ?? "").trim());
    return {
      fixed: !!container.querySelector('[data-testid="parcel-0-method-fixed"]'),
      selector: labels.includes("취득가액 산정 방식"),
      priceField: labels.some((t) => t === "취득가액 (원)"),
      estimatedField: labels.includes("취득시 ㎡당 기준시가 (원)"),
    };
  };
  it("상속·증여 — 고정 문구 · 환산으로 저장돼 있어도 실가 칸만", () => {
    for (const cause of ["inheritance", "gift"] as const) {
      expect(methodUi(cause, "estimated"), cause).toEqual({ fixed: true, selector: false, priceField: true, estimatedField: false });
    }
  });
  it("매매 — 선택지(라벨 「취득가액 산정 방식」) · 환산 칸", () => {
    expect(methodUi("purchase", "estimated")).toEqual({ fixed: false, selector: true, priceField: false, estimatedField: true });
  });
});
