/**
 * 집행기준 104의3-168의14-26 — 20년 이상 소유 농지·임야·목장용지는 지목이 변경돼도 소유기간을 합산한다.
 * ③2호 토글의 요건 안내가 이를 말해야 한다(엔진은 소유기간을 계산하지 않고 토글만 받는다).
 */
import { describe, it, expect } from "vitest";
import { evaluateUnconditionalExemption } from "@/lib/calc/nbl-unconditional-exemption-status";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

describe("[168의14-26] 20년 이상 소유 토글 안내", () => {
  it("토글을 켜면 요건 안내에 지목 변경 시 소유기간 합산 문장이 나온다", () => {
    const asset = { ...makeDefaultAsset(1), nblLandType: "farmland" as const, nblExemptLongOwned20y: true };
    const ev = evaluateUnconditionalExemption(asset, "2008-06-01");
    const hint = ev.perToggle.longOwned20y?.requirementHint ?? "";
    expect(hint).toContain("지목이 농지·임야·목장용지로 변경된 경우에도 그 소유기간을 합산합니다");
    expect(hint).toContain("2006.12.31. 이전 20년 이상 소유");
  });

  it("판정(qualifies)은 바뀌지 않는다 — 2009.12.31.까지 양도 + 농지면 충족", () => {
    const asset = { ...makeDefaultAsset(1), nblLandType: "farmland" as const, nblExemptLongOwned20y: true };
    expect(evaluateUnconditionalExemption(asset, "2008-06-01").perToggle.longOwned20y?.qualifies).toBe(true);
    expect(evaluateUnconditionalExemption(asset, "2010-06-01").perToggle.longOwned20y?.qualifies).toBe(false);
  });
});
