/**
 * ④ 전송 · ⑧ 검증 · ⑫ Zod/refine · ⑭ 매퍼 → 엔진 — §168의8③7호 «해당기간» 임대 기간 (nblFarmlandSickRentalPeriods)
 *
 * 세 게이트(⑤ 렌더 · ⑧ 검증 · ⑫ refine · ④ 전송)가 **같은 술어(농지 ∧ 토글)** 를 쓰는지, 값이 폼에서 엔진까지 닿는지, ⑫ 스키마에 키가 빠지면 잡히는지 고정한다.
 * ⑫ 키가 없으면 z.object가 침묵 strip해 엔진에 닿지 않는다(TypeScript 미감지).
 */
import { describe, it, expect } from "vitest";
import { buildNonBusinessLandRaw, buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { validateNblDetailedJudgment } from "@/lib/calc/transfer-tax-validate-nbl";
import { nonBusinessLandRawSchema } from "@/lib/api/transfer-tax-schema-nbl";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const TRANSFER = "2024-01-01";
const row = (startDate: string, endDate: string) => ({ startDate, endDate });

function farm(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2010-01-01",
    acquisitionArea: "800",
    nblUseDetailedJudgment: true,
    nblLandType: "farmland",
    nblZoneType: "agriculture_forest",
    nblFarmingSelf: true,
    nblBusinessUsePeriods: [{ startDate: "2012-01-02", endDate: "2016-12-31", usageType: "자경" }],
    nblResidenceHistories: [
      { sigunguCode: "11680", sigunguName: "강남구", startDate: "2010-01-01", endDate: "2024-01-01", hasResidentRegistration: true },
    ],
    nblLandSigunguCode: "11680",
    nblLandSigunguName: "강남구",
    nblFarmlandIsSickElderlyRental: true,
    nblFarmlandSickRentalPeriods: [row("2017-01-01", "2024-01-01")],
    ...over,
  } as AssetForm;
}
const wire = (a: AssetForm) => buildNonBusinessLandRaw(a, TRANSFER) as Record<string, unknown>;
const msg = (a: AssetForm) => validateNblDetailedJudgment(a, "토지", TRANSFER) ?? "";
const judge = (a: AssetForm) => judgeNonBusinessLand(buildNblEngineInput(wire(a) as never)!, DEFAULT_NON_BUSINESS_LAND_RULES);

describe("④ 전송 — 농지 ∧ 토글일 때만 행을 싣고, 아니면 [] (stale 행 방지)", () => {
  it("농지 ∧ 토글 → 행을 그대로 싣는다", () => {
    expect(wire(farm()).nblFarmlandSickRentalPeriods).toEqual([{ startDate: "2017-01-01", endDate: "2024-01-01" }]);
  });
  it("토글 OFF → [] (숨은 stale 행이 ⑫ 400을 만들지 않는다)", () => {
    expect(wire(farm({ nblFarmlandIsSickElderlyRental: false })).nblFarmlandSickRentalPeriods).toEqual([]);
  });
  it("농지가 아닌 지목 → []", () => {
    expect(wire(farm({ nblLandType: "forest" })).nblFarmlandSickRentalPeriods).toEqual([]);
  });
});

describe("⑧ 검증 — 토글 ON ∧ 0행 / 결함 행을 막고, 토글 OFF·타 지목은 막지 않는다", () => {
  it("🔑 토글 ON · 0행 → 임대 기간 입력을 요구한다(보유 전 기간으로 채우지 않는다)", () => {
    expect(msg(farm({ nblFarmlandSickRentalPeriods: [] }))).toMatch(/자경하지 못하고 임대한 기간을 입력하세요\. 시작일은 사유 발생일/);
  });
  it.each([
    ["빈 행", row("", ""), /부득이한 사유 임대 기간\(시작일은 사유 발생일\) 1번째 행/],
    ["종료일 빈칸", row("2017-01-01", ""), /부득이한 사유 임대 기간\(시작일은 사유 발생일\) 1번째 행/],
    ["역순", row("2019-01-01", "2018-01-01"), /부득이한 사유 임대 기간\(시작일은 사유 발생일\) 1번째 행/],
  ])("🔑 %s → 막는다", (_n, r, re) => {
    expect(msg(farm({ nblFarmlandSickRentalPeriods: [r] }))).toMatch(re);
  });
  it("🔑 같은 날 = 하루 → 막지 않는다(종료일 당일 포함 · 2026-12-20 사용자 결정)", () => {
    expect(msg(farm({ nblFarmlandSickRentalPeriods: [row("2019-01-01", "2019-01-01")] }))).not.toMatch(/부득이한 사유 임대 기간/);
  });
  it("정상 행 → 이 규칙은 막지 않는다 (긍정 짝)", () => {
    expect(msg(farm())).not.toMatch(/부득이한 사유 임대|임대한 기간을 입력하세요/);
  });
  it("🔑 토글 OFF + 결함 행 → 막지 않는다 (칸이 화면에 없다)", () => {
    expect(msg(farm({ nblFarmlandIsSickElderlyRental: false, nblFarmlandSickRentalPeriods: [row("", "")] }))).not.toMatch(/부득이한 사유 임대/);
  });
  it("🔑 농지가 아닌 지목 + 토글 ON · 결함 행 → 막지 않는다", () => {
    expect(msg(farm({ nblLandType: "forest", nblFarmlandSickRentalPeriods: [row("", "")] }))).not.toMatch(/부득이한 사유 임대/);
  });
});

describe("⑫ Zod — 키가 스키마에 있어 침묵 strip되지 않고, ⑧ 거울 refine이 같은 게이트로 막는다", () => {
  it("🔑 정상 행은 파싱 후에도 남는다 (키 누락 시 strip되어 이 단언이 깨진다)", () => {
    const r = nonBusinessLandRawSchema.safeParse(wire(farm()));
    expect(r.success).toBe(true);
    if (r.success) expect((r.data as Record<string, unknown>).nblFarmlandSickRentalPeriods).toEqual([{ startDate: "2017-01-01", endDate: "2024-01-01" }]);
  });
  it("결함 행(역순)은 400 — 필드 경로가 행 칸을 가리킨다", () => {
    const r = nonBusinessLandRawSchema.safeParse(wire(farm({ nblFarmlandSickRentalPeriods: [row("2019-01-01", "2018-01-01")] })));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.path.join(".").startsWith("nblFarmlandSickRentalPeriods.0"))).toBe(true);
  });
  it("0행은 ⑫가 막지 않는다 — 직접 API는 7호 미적용 + 경고로 접는다", () => {
    expect(nonBusinessLandRawSchema.safeParse(wire(farm({ nblFarmlandSickRentalPeriods: [] }))).success).toBe(true);
  });
  it("토글 OFF + stale 결함 행은 ④가 [] 로 덮어 400이 없다", () => {
    expect(nonBusinessLandRawSchema.safeParse(wire(farm({ nblFarmlandIsSickElderlyRental: false, nblFarmlandSickRentalPeriods: [row("", "")] }))).success).toBe(true);
  });
});

describe("⑭ 매퍼 → 엔진 — 폼의 임대 기간이 판정에 닿는다", () => {
  it("🔑 임대가 양도까지 이어지면 사업용, 2019-01-01에 끝나고 방치되면 비사업용 (같은 폼, 임대 기간만 다르다)", () => {
    expect(judge(farm()).isNonBusinessLand).toBe(false);
    expect(judge(farm({ nblFarmlandSickRentalPeriods: [row("2017-01-01", "2019-01-01")] })).isNonBusinessLand).toBe(true);
  });
  it("토글 OFF → 임대 기간이 있어도 의제하지 않는다", () => {
    expect(judge(farm({ nblFarmlandIsSickElderlyRental: false })).isNonBusinessLand).toBe(true);
  });
});
