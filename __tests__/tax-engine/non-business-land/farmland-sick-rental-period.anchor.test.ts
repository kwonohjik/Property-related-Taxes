/**
 * anchor — §168의8③7호(부득이한 사유로 자경할 수 없어 임대) 의제 범위 = 「해당기간」만 (집행기준 104의3-168의8-7 · 사용자 확정 2026-12-14)
 *
 * 종전에는 토글만 켜면 보유 **전 기간**을 사업용으로 의제했다. 사유가 발생해 자경하지 못한 임대 기간만 사업용으로 세고,
 * 입력하지 않은 기간(임대가 끝난 뒤 방치 등)은 의제하지 않는다. 구간 없는 토글은 7호를 적용하지 않는다(자동 fallback 금지).
 */
import { describe, it, expect } from "vitest";
import { judgeFarmland } from "@/lib/tax-engine/non-business-land/farmland";
import type { NonBusinessLandInput } from "@/lib/tax-engine/non-business-land/types";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { NBL } from "@/lib/tax-engine/legal-codes";

const d = (iso: string) => new Date(iso);

function input(partial: Partial<NonBusinessLandInput> = {}): NonBusinessLandInput {
  return {
    landType: "farmland",
    landArea: 800,
    zoneType: "agriculture_forest",
    acquisitionDate: d("2010-01-01"),
    transferDate: d("2024-01-01"),
    farmingSelf: true,
    landLocation: { sigunguCode: "11680" },
    ownerLocation: { sigunguCode: "11680" },
    ownerProfile: {
      residenceHistories: [
        { sidoName: "서울", sigunguName: "강남구", sigunguCode: "11680", startDate: d("2010-01-01"), endDate: d("2024-01-01"), hasResidentRegistration: true },
      ],
    },
    // 사유 발생일(2017-01-01) 직전 5년 자경
    businessUsePeriods: [{ startDate: d("2012-01-02"), endDate: d("2016-12-31"), usageType: "자경" }],
    gracePeriods: [],
    ...partial,
  };
}
const iv = (a: string, b: string) => ({ start: d(a), end: d(b) });
const judge = (i: NonBusinessLandInput) => judgeFarmland(i, DEFAULT_NON_BUSINESS_LAND_RULES);
const deemStep = (r: ReturnType<typeof judge>) => r.steps.find((s) => s.id === "farmland_deeming");

describe("§168의8③7호 — 해당기간만 의제", () => {
  it("임대가 양도까지 이어지면 사업용 (사유 직전 5년 자경 + 임대 기간 입력)", () => {
    const r = judge(input({ farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2017-01-01", "2024-01-01")] } }));
    expect(r.isBusiness).toBe(true);
    expect(deemStep(r)?.status).toBe("PASS");
    // 엔진 입력은 반열린 [시작, 끝) — 단계 문구는 마지막 날(끝 − 1일)을 쓴다(화면 입력 종료일 = 마지막 날 · 2026-12-20 당일 포함 결정)
    expect(deemStep(r)?.detail).toContain("부득이한 사유 임대 기간 2017-01-01~2023-12-31");
    expect(r.appliedLaws).toContain(NBL.FARMLAND_SICK_RENTAL);
  });

  it("🔑 임대가 2019-01-01에 끝나고 방치된 기간은 의제하지 않는다 → 비사업용 (종전 전 기간 의제는 사업용)", () => {
    const r = judge(input({ farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2017-01-01", "2019-01-01")] } }));
    expect(r.isBusiness).toBe(false);
    expect(deemStep(r)?.status).toBe("FAIL");
  });

  it("임대 기간 여러 개 — 합집합으로 센다", () => {
    const r = judge(input({
      farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2017-01-01", "2019-01-01"), iv("2019-01-01", "2024-01-01")] },
    }));
    expect(r.isBusiness).toBe(true);
  });

  it("🔑 토글만 켜고 임대 기간이 없으면 7호를 적용하지 않는다(전 기간 fallback 없음) + 경고", () => {
    const r = judge(input({ farmlandDeeming: { isSickElderlyRental: true } }));
    expect(r.isBusiness).toBe(false);
    expect(deemStep(r)?.status).toBe("NOT_APPLICABLE");
    expect((r.warnings ?? []).join(" ")).toContain("임대 기간이 없어 적용하지 않았습니다");
  });

  it("토글이 꺼져 있으면 임대 기간이 있어도 읽지 않는다", () => {
    const r = judge(input({ farmlandDeeming: { isSickElderlyRental: false, sickElderlyRentalPeriods: [iv("2017-01-01", "2024-01-01")] } }));
    expect(r.isBusiness).toBe(false);
  });

  it("다른 의제 토글(매립농지)이 함께 켜져 있으면 그쪽 전 기간 의제가 우선한다(상위집합)", () => {
    const r = judge(input({
      farmlandDeeming: { isReclaimed: true, isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2017-01-01", "2019-01-01")] },
    }));
    expect(r.isBusiness).toBe(true);
  });

  it("농지법 §7 소유 상한(1만㎡) 고지는 7호에 붙지 않는다 — 상속·이농 3년 의제에만 해당", () => {
    const r = judge(input({
      landArea: 20_000,
      farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2017-01-01", "2024-01-01")] },
    }));
    expect(r.isBusiness).toBe(true);
    expect((r.warnings ?? []).join(" ")).not.toContain("농지법」 §7");
  });

  it("🔑 취득일 이전에서 시작하거나 양도일 이후까지 가는 임대 구간은 소유기간으로 잘려 과대 계상되지 않는다 (잘린 구간과 판정·사유가 같다)", () => {
    const common = { acquisitionDate: d("2015-01-01"), businessUsePeriods: [{ startDate: d("2015-01-02"), endDate: d("2016-12-31"), usageType: "자경" }] };
    const raw = judge(input({ ...common, farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2010-01-01", "2019-01-01"), iv("2023-06-01", "2030-01-01")] } }));
    const clipped = judge(input({ ...common, farmlandDeeming: { isSickElderlyRental: true, sickElderlyRentalPeriods: [iv("2015-01-01", "2019-01-01"), iv("2023-06-01", "2024-01-01")] } }));
    expect(raw.isBusiness).toBe(clipped.isBusiness);
    expect(raw.reason).toBe(clipped.reason);
  });
});
