// @vitest-environment jsdom
/** 목장 「사육 두수」 칸 — 축종별 단위와 별표 1의3 원값 힌트. */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { PastureDetailSection } from "@/components/calc/transfer/nbl/PastureDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);
const withType = (t: string) => ({ ...makeDefaultAsset(1), nblLandType: "pasture" as const, nblPastureLivestockType: t });
const countCard = (c: HTMLElement) => {
  const label = Array.from(c.querySelectorAll("label, span, p, div")).find((e) => e.textContent?.trim() === "사육 두수");
  return label?.closest("div")?.parentElement?.textContent ?? "";
};

describe("[PASTURE-UNIT] 사육 두수 칸", () => {
  it("축종 미선택 → 단위 「두」 · 기본 힌트만", () => {
    const { container } = render(<PastureDetailSection asset={withType("")} onAssetChange={() => {}} />);
    const t = countCard(container);
    expect(Array.from(container.querySelectorAll("span")).map((e) => e.textContent?.trim())).toContain("두");
    expect(t).toContain("산정방법 3가지 중 납세자가 선택합니다.");
    expect(t).not.toContain("별표 1의3 기준");
  });

  it("가금 → 단위 「수」 · 100수당 원값", () => {
    const { container } = render(<PastureDetailSection asset={withType("poultry")} onAssetChange={() => {}} />);
    const t = countCard(container);
    expect(t).toContain("별표 1의3 기준: 100수당 — 축사 33㎡ · 부대시설 16㎡ · 초지·사료포 해당 없음");
    const units = Array.from(container.querySelectorAll("span")).map((e) => e.textContent?.trim());
    expect(units).toContain("수");
    expect(units).not.toContain("두");
  });

  it("양 → 단위 「두」 · 10두당 원값", () => {
    const { container } = render(<PastureDetailSection asset={withType("sheep")} onAssetChange={() => {}} />);
    expect(countCard(container)).toContain("10두당 — 축사 8㎡ · 부대시설 3㎡ · 초지 0.5ha · 사료포 0.25ha");
  });
});
