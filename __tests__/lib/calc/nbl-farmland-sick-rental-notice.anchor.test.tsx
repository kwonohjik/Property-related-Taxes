// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 + 엔진 사유문구 anchor — 집행기준 104의3-168의8-7 부득이한 사유 임대 (입력 칸 없음 · 2026-12-14 사용자 결정)
 *
 * 소령 §168의8③7호는 가목(사유 발생일부터 소급 5년 이상 계속 재촌·자경 + 사유 후 재촌)·나목(농지법 §23 임대·사용대)을 모두 요구하고
 * ⑦항은 신고기한 내 서류 제출을 요구하나, 계산기는 불리언 하나로 켠 대로 적용한다. 안내가 사라지거나 결과 사유문구가
 * 「5년 자경 후」로 확인된 것처럼 적히면 사용자는 요건이 검증된 것으로 오인한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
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
      "위에 입력한 기간만 사업용으로 보고",
      "입력하지 않은 기간",
      "기간의 시작일은 사유 발생일",
      "사유 발생일 전 5년의 재촌·자경은 확인하지 않습니다",
      // 2026-12-14 대조: 「그 밖의 부득이한 사유」 = 소칙 §83의3③ → 농지법 시행령 §24①2호(2006 시행본 §25①2호부터 현행까지 같은 호 — 교도소·구치소·보호감호시설 수용)
      "교도소·구치소 또는 보호감호시설에 수용 중인 경우",
      // 가목 5년 재촌·자경은 소유자 본인 — 국세청 부동산거래관리과-218(2010.2.10.) · 대구고법 2016누4998(2016.10.28.)
      "소유자 본인이 해야 하고",
      "부동산거래관리과-218",
    ]) {
      expect(text, must).toContain(must);
    }
    expect(text).not.toContain("질병·고령으로 인한 임대");
    expect(text).not.toContain("현행 호수와 맞는지"); // 호수는 대조로 해소됨 — 확인 필요로 되돌리지 않는다
  });
});

describe("부득이한 사유 임대 — 전 기간 의제 사유가 아니다 (2026-12-14 · 「해당기간」만)", () => {
  const input = {
    landType: "farmland",
    landArea: 800,
    acquisitionDate: new Date("2010-01-01"),
    transferDate: new Date("2024-01-01"),
    farmlandDeeming: { isSickElderlyRental: true },
  } as unknown as NonBusinessLandInput;

  it("`checkFarmlandDeeming`(보유 전 기간 의제)에 7호를 넣지 않는다 — 임대 기간만 세는 경로(farmland-sick-rental-period.anchor)가 맡는다", () => {
    const r = checkFarmlandDeeming(input);
    expect(r.applies).toBe(false);
    expect(r.reasons).toEqual([]);
  });
});

describe("부득이한 사유 임대 — 임대 기간 입력 (켰을 때만 노출 · ⑧·⑫·④와 같은 술어)", () => {
  it("토글 OFF → 기간 입력이 DOM에 없다", () => {
    const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    expect(container.querySelector('[data-field="nblFarmlandSickRentalPeriods"]')).toBeNull();
  });

  it("토글 ON → 기간 입력 + 행마다 시작일·종료일 앵커(⑧ 필드 키와 같다) · 「사용 형태」 칸은 없다", () => {
    const asset = { ...makeDefaultAsset(1), nblFarmlandIsSickElderlyRental: true, nblFarmlandSickRentalPeriods: [{ startDate: "2017-01-01", endDate: "2019-01-01" }] };
    const { container } = render(<FarmlandDetailSection asset={asset} onAssetChange={() => {}} />);
    expect(container.querySelector('[data-field="nblFarmlandSickRentalPeriods"]')).not.toBeNull();
    expect(container.querySelector('[data-field="nblFarmlandSickRentalPeriods.0.startDate"]')).not.toBeNull();
    expect(container.querySelector('[data-field="nblFarmlandSickRentalPeriods.0.endDate"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="nbl-farmland-sick-rental-0-summary"]')?.textContent).toContain("2017-01-01 ~ 2019-01-01 (종료일 당일은 빼고, 종료일이 양도일이면 양도일까지 셉니다)");
    expect(container.textContent).not.toContain("사용 형태");
    expect(container.textContent).toContain("사유 발생일"); // 행의 시작일 = 사유 발생일(사용자 입력 · 2026-12-14 확정)
    expect(container.textContent).not.toContain("임대를 시작한 날");
  });

  it("「+ 임대 기간 추가」는 빈 행(시작일·종료일 모두 빈칸)을 더한다 — 빈칸을 양도일로 채우지 않는다", () => {
    const calls: Array<Record<string, unknown>> = [];
    const asset = { ...makeDefaultAsset(1), nblFarmlandIsSickElderlyRental: true, nblFarmlandSickRentalPeriods: [] };
    const { container } = render(<FarmlandDetailSection asset={asset} onAssetChange={(p) => calls.push(p)} />);
    fireEvent.click(container.querySelector('[data-testid="nbl-farmland-sick-rental-add"]')!);
    expect(calls).toEqual([{ nblFarmlandSickRentalPeriods: [{ startDate: "", endDate: "" }] }]);
  });
});
