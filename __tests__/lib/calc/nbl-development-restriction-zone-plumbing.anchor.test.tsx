// @vitest-environment jsdom
/**
 * anchor: 「개발제한구역 안」(`nblIsDevelopmentRestrictionZone`)이 폼 → ④ → ⑫ Zod → ⑭ 매퍼 → 엔진까지 살아서 도달한다
 *
 * 영 §168의8④(농지)·§168의10④(목장)·§168의14③1의2호 단서(농지·임야·목장용지). 신규 입력 축이라 14 동기화 지점을 탄다 —
 * ⑫Zod·⑭엔진 매핑은 TypeScript가 잡지 못해 누락 시 침묵 stripping이 된다.
 * 칸이 보이는 조합(`consumesDevelopmentRestrictionZone`)은 ⑤ 렌더·④ 전송·⑧ 검증·⑭ 매퍼가 같은 술어로 읽는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NblSectionContainer } from "@/components/calc/transfer/nbl/NblSectionContainer";
import { buildNblEngineInput, buildNonBusinessLandRaw } from "@/lib/calc/non-business-land-request";
import { validateNblDetailedJudgment } from "@/lib/calc/transfer-tax-validate-nbl";
import { evaluateUnconditionalExemption, jongjoongLegalBadge } from "@/lib/calc/nbl-unconditional-exemption-status";
import { computeNblJudgmentSummary } from "@/lib/calc/nbl-judgment-summary";
import { checkUnconditionalExemption } from "@/lib/tax-engine/non-business-land/unconditional-exemption";
import { getLandCategoryGroup } from "@/lib/tax-engine/non-business-land/land-category";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { nonBusinessLandRawBaseSchema } from "@/lib/api/transfer-tax-schema-nbl";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const TRANSFER = "2024-01-01";

/** 충주시(43130 · 도농복합시) 일반주거 농지 — 읍·면 구분과 편입일이 판정을 가르는 입력 */
function land(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(0),
    assetId: "asset-fixed-0",
    assetKind: "land",
    nblUseDetailedJudgment: true,
    isNonBusinessLand: true,
    nblLandType: "farmland",
    nblZoneType: "general_residential",
    acquisitionArea: "1000",
    acquisitionDate: "2014-01-01",
    nblLandSigunguCode: "43130",
    nblFarmingSelf: true,
    ...over,
  } as AssetForm;
}

const fieldPresent = (asset: AssetForm) => {
  const { container } = render(<NblSectionContainer asset={asset} onAssetChange={() => {}} transferDate={TRANSFER} />);
  return container.querySelector('[data-field="nblIsDevelopmentRestrictionZone"]') !== null;
};

describe("[GB-⑤] 칸이 보이는 조합 — 엔진 술어 한 곳", () => {
  it.each(["farmland", "pasture"] as const)("%s + 일반주거 → 보인다", (nblLandType) => {
    expect(fieldPresent(land({ nblLandType }))).toBe(true);
  });
  it.each(["green", "conservation_green", "management", "agriculture_forest", "natural_env", "undesignated"])(
    "농지 + %s → 안 보인다 (이미 도시지역이 아니다)",
    (nblZoneType) => {
      expect(fieldPresent(land({ nblZoneType }))).toBe(false);
    },
  );
  it("임야 + 일반주거 — ③1의2호 선언이 없으면 안 보이고, 선언하면 보인다", () => {
    expect(fieldPresent(land({ nblLandType: "forest" }))).toBe(false);
    expect(fieldPresent(land({ nblLandType: "forest", nblExemptAncestor8YearFarming: true }))).toBe(true);
  });
  it("주택부수·별장·기타토지는 안 보인다", () => {
    for (const nblLandType of ["housing_site", "villa_land", "other_land"] as const) {
      expect(fieldPresent(land({ nblLandType }))).toBe(false);
    }
  });
});

describe("[GB-④] 전송 — 안 보이는 조합의 stale true는 false로 덮는다", () => {
  const sent = (a: AssetForm) => buildNonBusinessLandRaw(a, TRANSFER)?.nblIsDevelopmentRestrictionZone;
  it("농지 + 일반주거 + 켬 → true / 끔 → false", () => {
    expect(sent(land({ nblIsDevelopmentRestrictionZone: true }))).toBe(true);
    expect(sent(land({ nblIsDevelopmentRestrictionZone: false }))).toBe(false);
  });
  it("🔴 녹지·주택부수·선언 없는 임야에 남은 true는 보내지 않는다", () => {
    expect(sent(land({ nblZoneType: "green", nblIsDevelopmentRestrictionZone: true }))).toBe(false);
    expect(sent(land({ nblLandType: "housing_site", nblIsDevelopmentRestrictionZone: true }))).toBe(false);
    expect(sent(land({ nblLandType: "forest", nblIsDevelopmentRestrictionZone: true }))).toBe(false);
  });
});

describe("[GB-⑫⑭] Zod 생존 + 매퍼 → 엔진 input", () => {
  it("🔴 nblIsDevelopmentRestrictionZone이 스키마를 통과해 살아남는다 (침묵 strip 방지)", () => {
    const parsed = nonBusinessLandRawBaseSchema.partial().safeParse({ nblIsDevelopmentRestrictionZone: true });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.nblIsDevelopmentRestrictionZone).toBe(true);
  });

  const engine = (over: Record<string, unknown>) =>
    buildNblEngineInput({
      nblUseDetailedJudgment: true,
      nblLandType: "farmland",
      nblZoneType: "general_residential",
      acquisitionArea: "1000",
      acquisitionDate: "2014-01-01",
      transferDate: TRANSFER,
      nblBusinessUsePeriods: [],
      nblResidenceHistories: [],
      nblGracePeriods: [],
      ...over,
    } as never);

  it("켠 값은 엔진 input의 isDevelopmentRestrictionZone으로 도달한다", () => {
    expect(engine({ nblIsDevelopmentRestrictionZone: true })?.isDevelopmentRestrictionZone).toBe(true);
    expect(engine({ nblIsDevelopmentRestrictionZone: false })?.isDevelopmentRestrictionZone).toBe(false);
  });
  it("직접 API가 값을 안 보내도 안전하다 — 종전 판정(false)과 같다", () => {
    expect(engine({})?.isDevelopmentRestrictionZone).toBeFalsy();
  });
  it("판정에 안 쓰는 조합은 true를 보내도 매퍼가 읽지 않는다", () => {
    expect(engine({ nblZoneType: "green", nblIsDevelopmentRestrictionZone: true })?.isDevelopmentRestrictionZone).toBeUndefined();
    expect(engine({ nblLandType: "forest", nblIsDevelopmentRestrictionZone: true })?.isDevelopmentRestrictionZone).toBeUndefined();
    expect(
      engine({ nblLandType: "forest", nblExemptAncestor8YearFarming: true, nblIsDevelopmentRestrictionZone: true })?.isDevelopmentRestrictionZone,
    ).toBe(true);
  });
});

describe("[GB-⑧] 검증 — 개발제한구역 안이면 도시지역 판정을 하지 않으므로 묻지 않는다", () => {
  it("긍정 짝: 개발제한구역 아님 → 시(市) 소재 구분을 요구한다", () => {
    expect(validateNblDetailedJudgment(land(), "자산1", TRANSFER)).toContain("행정구역 단위");
  });
  it("개발제한구역 안 → 읍·면 구분을 요구하지 않는다", () => {
    expect(validateNblDetailedJudgment(land({ nblIsDevelopmentRestrictionZone: true }), "자산1", TRANSFER) ?? "").not.toContain("행정구역 단위");
  });
  it("긍정 짝: 구분 선택 + 개발제한구역 아님 + 편입일 없음 → 편입일을 요구한다", () => {
    expect(validateNblDetailedJudgment(land({ nblLandDivision: "dong" }), "자산1", TRANSFER)).toContain("도시지역 편입일");
  });
  it("개발제한구역 안 → 편입일도 요구하지 않는다 (엔진이 도시지역 밖으로 판정)", () => {
    const err = validateNblDetailedJudgment(land({ nblLandDivision: "dong", nblIsDevelopmentRestrictionZone: true }), "자산1", TRANSFER);
    expect(err ?? "").not.toContain("도시지역 편입일");
  });
  it("목장도 같다", () => {
    const pasture = land({ nblLandType: "pasture", nblLandDivision: "dong" });
    expect(validateNblDetailedJudgment(pasture, "자산1", TRANSFER)).toContain("도시지역 편입일");
    expect(validateNblDetailedJudgment({ ...pasture, nblIsDevelopmentRestrictionZone: true }, "자산1", TRANSFER) ?? "").not.toContain("도시지역 편입일");
  });
});

describe("[GB-④′] 클라이언트 미러가 서버 판정과 같다 (buildMinimalInput 누락 방지)", () => {
  const ancestor = (landType: AssetForm["nblLandType"], gb: boolean) =>
    land({
      nblLandType: landType,
      nblExemptAncestor8YearFarming: true,
      acquisitionCause: "inheritance",
      nblIsDevelopmentRestrictionZone: gb,
    });
  it.each(["farmland", "forest", "pasture"] as const)("%s — 직계존속 8년 자경: 개발제한구역 안이면 의제 성립", (lt) => {
    expect(evaluateUnconditionalExemption(ancestor(lt, false), TRANSFER).isExempt).toBe(false);
    expect(evaluateUnconditionalExemption(ancestor(lt, true), TRANSFER).isExempt).toBe(true);
  });
  it.each(["farmland", "forest", "pasture"] as const)("%s — 서버 판정(checkUnconditionalExemption)과 일치", (lt) => {
    for (const gb of [false, true]) {
      const a = ancestor(lt, gb);
      const input = buildNblEngineInput(buildNonBusinessLandRaw(a, TRANSFER) as never);
      const server = checkUnconditionalExemption(input!, getLandCategoryGroup(lt));
      expect(evaluateUnconditionalExemption(a, TRANSFER).isExempt).toBe(server.isExempt);
    }
  });
  it("종중 배지 — 도시지역 농지는 ③4호 가목, 개발제한구역 안이면 §168의8③6호", () => {
    const base = { nblLandType: "farmland", nblZoneType: "general_residential", nblExemptAncestor8YearFarming: false } as const;
    expect(jongjoongLegalBadge({ ...base, nblIsDevelopmentRestrictionZone: false }).label).toBe("소득령 §168의14③4호가목");
    expect(jongjoongLegalBadge({ ...base, nblIsDevelopmentRestrictionZone: true }).label).toBe("소득령 §168의8③6호");
  });
});

describe("[GB-⑥] 판정 메뉴 전제 요약", () => {
  it("켠 경우만 「개발제한구역: 안」을 보인다", () => {
    const labels = (a: AssetForm) =>
      computeNblJudgmentSummary({ assets: [a], transferDate: TRANSFER } as never).map((i) => `${i.label}:${i.value}`);
    expect(labels(land({ nblIsDevelopmentRestrictionZone: true }))).toContain("개발제한구역:안");
    expect(labels(land({ nblIsDevelopmentRestrictionZone: false })).join()).not.toContain("개발제한구역");
    expect(labels(land({ nblZoneType: "green", nblIsDevelopmentRestrictionZone: true })).join()).not.toContain("개발제한구역");
  });
});
