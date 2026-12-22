/**
 * 기준시가 「공시가격 조회」 연도 칸 — 1985년 이전 기준일 연도 표시(Q-1 a) · 1990.8.30. 전 취득 주택의 1990 고정 해제(Q-2 a)
 *
 * 계획서: docs/00-pm/std-price-year-pre1985.plan.md (§1.1 R1~R4 · §1.2 표 반전)
 * 짝 E2E: e2e/std-price-year-pre1985.spec.ts
 *
 * 수정 전 실측: 목록 하한 1985 고정이라 기준일 연도 1984가 목록에 없어 화면은 「2026」(첫 항목)·조회는 1984로 어긋났고(R1·R3),
 * 1990.8.30. 전 취득 주택·건물의 취득시 칸은 1990으로 고정됐다(건물: std-price-year-building-pre1990.plan.md).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup); // RTL 자동 cleanup 미설정 — 수동

const CURRENT_YEAR = String(new Date().getFullYear());

function yearSelect(props: Partial<Parameters<typeof StandardPriceInput>[0]>) {
  const { container } = render(
    <StandardPriceInput totalPrice="" onTotalPriceChange={() => {}} jibun="서울 강남구 테스트동 1" propertyKind="house_apart" {...props} />,
  );
  const sel = container.querySelector("select") as HTMLSelectElement;
  const opts = Array.from(sel.options).map((o) => o.value);
  return { shown: sel.options[sel.selectedIndex]?.value, opts };
}

describe("Q-1 a — 목록이 기준일 연도까지 넓어진다(보이는 연도 = 조회 연도)", () => {
  it("R1 공동주택 · 기준일 1985-01-01 → 1984 표시 (수정 전: 2026 표시)", () => {
    const { shown, opts } = yearSelect({ propertyKind: "house_apart", referenceDate: "1985-01-01" });
    expect(shown).toBe("1984");
    expect(opts[0]).toBe(CURRENT_YEAR);
    expect(opts[opts.length - 1]).toBe("1984");
  });

  it("R3 토지 · 기준일 1984-06-01(토지 경계 5/31 이후 = 당해) → 1984 표시 (수정 전: 2026 표시)", () => {
    const { shown, opts } = yearSelect({ propertyKind: "land", referenceDate: "1984-06-01" });
    expect(shown).toBe("1984");
    expect(opts).toContain("1984");
  });

  it("R5 기준일 1979-03-01 → 1978까지 넓어진다", () => {
    const { shown, opts } = yearSelect({ propertyKind: "house_individual", referenceDate: "1979-03-01" });
    expect(shown).toBe("1978");
    expect(opts[opts.length - 1]).toBe("1978");
  });

  it("R4 기준일 1986-03-01 → 1985 · 하한 1985 그대로(긍정 짝 — 목록 불변)", () => {
    const { shown, opts } = yearSelect({ propertyKind: "house_apart", referenceDate: "1986-03-01" });
    expect(shown).toBe("1985");
    expect(opts[opts.length - 1]).toBe("1985");
    expect(opts).toHaveLength(Number(CURRENT_YEAR) - 1985 + 1);
  });
});

function acqYearShown(over: Partial<AssetForm>) {
  const a = {
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1",
    acquisitionCause: "purchase",
    useEstimatedAcquisition: true,
    usePreHousingDisclosure: false,
    phdAutoOnApplied: true,
    ...over,
  } as AssetForm;
  const { container } = render(
    <CompanionAcquisitionCauseSection asset={a} onChange={() => {}} transferDate="2026-02-19" isNewConstruction={false} />,
  );
  // 취득시 기준시가 위젯의 연도 칸 — `data-field`는 금액 입력에 붙는다. 그 입력에서 올라가 처음 만나는 `<select>`가 같은 위젯의 연도 칸이다.
  let node: HTMLElement | null = container.querySelector('[data-field="standardPriceAtAcq"]');
  expect(node).not.toBeNull();
  let sel: HTMLSelectElement | null = null;
  while (node && !(sel = node.querySelector("select"))) node = node.parentElement;
  expect(sel).not.toBeNull();
  return sel!.options[sel!.selectedIndex]?.value;
}

describe("Q-2 a — 1990.8.30. 전 취득 주택은 1990으로 고정하지 않는다(건물은 그대로)", () => {
  it("H1 주택 · 1985-01-01(강남 교재 모양) → 취득시 칸 1984 (수정 전: 1990)", () => {
    expect(acqYearShown({ assetKind: "housing", acquisitionDate: "1985-01-01" })).toBe("1984");
  });

  it("H2 주택 · 1986-03-01 → 1985 (수정 전: 1990)", () => {
    expect(acqYearShown({ assetKind: "housing", acquisitionDate: "1986-03-01" })).toBe("1985");
  });

});

/**
 * 건물(토지 제외) · 매매 · 같은 날 취득은 취득시 칸이 「토지분(LandPriceLookupField) + 건물분」 두 칸이다
 * (계획서 building-std-total-land-only Q-1 a). 연도는 토지분 칸의 연도 표시(SelectTrigger)에서 읽는다.
 */
function bundledLandYearShown(over: Partial<AssetForm>) {
  const a = {
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1",
    acquisitionCause: "purchase",
    useEstimatedAcquisition: true,
    ...over,
  } as AssetForm;
  const { container } = render(
    <CompanionAcquisitionCauseSection asset={a} onChange={() => {}} transferDate="2026-02-19" isNewConstruction={false} />,
  );
  let node: HTMLElement | null = container.querySelector('[data-testid="bundled-land-std-acq-persqm"]');
  expect(node).not.toBeNull();
  let m: RegExpMatchArray | null = null;
  while (node && !(m = (node.querySelector("button")?.closest("div")?.textContent ?? "").match(/(\d{4})년/))) node = node.parentElement;
  return m?.[1];
}

// 계획서: docs/00-pm/std-price-year-building-pre1990.plan.md (Q-1 a) — 건물도 1990으로 고정하지 않는다.
// 수정 전 실측: 1985-01-01 건물 → 1990 고정 · 조회하면 1990년 개별공시지가 × 면적이 환산 전 값 그대로 총액에 채워졌다.
describe("건물 — 1990.8.30. 전 취득도 기준일 연도", () => {
  it("H3 건물 · 1985-01-01 → 1984 (수정 전: 1990)", () => {
    expect(bundledLandYearShown({ assetKind: "building", acquisitionDate: "1985-01-01" })).toBe("1984");
  });

  it("H4 건물 · 1990-07-01 → 1990 (토지 경계 5/31 이후 — 기준일 연도 자체가 1990 · 긍정 짝)", () => {
    expect(bundledLandYearShown({ assetKind: "building", acquisitionDate: "1990-07-01" })).toBe("1990");
  });
});
