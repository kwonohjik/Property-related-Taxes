// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 + 엔진 사유문구 anchor — 집행기준 104의3-168의8-7 부득이한 사유 임대 (입력 칸 없음 · 2026-12-14 사용자 결정)
 *
 * 소령 §168의8③7호는 가목(사유 발생일부터 소급 5년 이상 계속 재촌·자경 + 사유 후 재촌)·나목(농지법 §23 임대·사용대)을 모두 요구하고
 * ⑦항은 신고기한 내 서류 제출을 요구하나, 계산기는 불리언 하나로 켠 대로 적용한다. 안내가 사라지거나 결과 사유문구가
 * 「5년 자경 후」로 확인된 것처럼 적히면 사용자는 요건이 검증된 것으로 오인한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { FarmlandDetailSection } from "@/components/calc/transfer/nbl/FarmlandDetailSection";
import { checkFarmlandDeeming } from "@/lib/tax-engine/non-business-land/farmland";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { NonBusinessLandInput } from "@/lib/tax-engine/non-business-land/types";

afterEach(cleanup);

describe("부득이한 사유 임대 토글 안내 (집행기준 104의3-168의8-7)", () => {
  it("사유 종류·요건(5년 재촌·자경, 농지법 §23)·서류·확인 필요를 알린다", () => {
    const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    const text = container.textContent ?? "";
    for (const must of [
      "부득이한 사유로 자경할 수 없어 임대 (의제자경)",
      "징집·취학·선거에 의한 공직취임",
      "5년 이상 계속 재촌하면서 자경",
      "「농지법」 §23에 따라 임대하거나 사용대",
      "두 요건을 확인하지 않고 켠 대로 적용",
      "신고기한 내에",
      "§83의3④",
      "의제 범위는 확인 필요",
    ]) {
      expect(text, must).toContain(must);
    }
    expect(text).not.toContain("질병·고령으로 인한 임대");
  });
});

describe("부득이한 사유 임대 — 결과 사유문구", () => {
  const input = {
    landType: "farmland",
    landArea: 800,
    acquisitionDate: new Date("2010-01-01"),
    transferDate: new Date("2024-01-01"),
    farmlandDeeming: { isSickElderlyRental: true },
  } as unknown as NonBusinessLandInput;

  it("요건을 확인한 것처럼 「5년 자경 후」로 적지 않는다", () => {
    const r = checkFarmlandDeeming(input);
    expect(r.applies).toBe(true);
    expect(r.reasons.join(" ")).not.toContain("5년 자경 후");
    expect(r.reasons.join(" ")).toContain("입력한 대로 적용");
  });
});
