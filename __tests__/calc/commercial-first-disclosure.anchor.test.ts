/**
 * 상가·오피스텔 자산별 최초고시일(`cbFirstDisclosureDate`) — 단일 소스 leaf · ⑧ validate · ④ payload · ③ migrate 호환 anchor (리뷰 2026-11 G-12 (b)).
 *
 * 3중 패턴: 화면·④·⑧이 같은 함수(`lib/calc/commercial-first-disclosure.ts` ← 엔진 leaf)를 읽는다. 비면 **미입력**이다 — 2005-01-01로 대신 채우지 않는다.
 * 호환: 필드 신설 전 저장분(키 없음)은 취득 < 2005-01-01이면 「2005-01-01」(종전 C와 같다), 아니면 「」(⑧이 묻는다). phd 선례 `inhHouseValFirstDisclosureDate` migrate와 같은 계열.
 */
import { describe, it, expect } from "vitest";
import {
  COMMERCIAL_FIRST_DISCLOSURE_FLOOR,
  commercialFirstDisclosureBoundary,
  commercialFirstDisclosureDateInRange,
  isCommercialFirstDisclosureIsoDate,
  isCommercialPreFirstDisclosure,
} from "@/lib/tax-engine/commercial-first-disclosure";
import {
  commercialFirstDisclosureBoundaryOf,
  commercialFirstDisclosureDateOf,
  commercialFirstDisclosureIssue,
  commercialFirstDisclosureMessage,
  commercialFirstTag,
  commercialFirstYear,
  commercialInheritanceFirstDisclosureIssue,
  legacyCommercialFirstDisclosureDate,
} from "@/lib/calc/commercial-first-disclosure";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import { migrateFormAssets } from "@/lib/stores/calc-wizard-asset-migrate";
import { migratePersistedTransferForm } from "@/lib/stores/calc-wizard-store";
import { mergePrimaryBasic } from "@/lib/calc/transfer-tax-api-helpers";
import { refineCommercialFirstDisclosureDate } from "@/lib/api/transfer-tax-schema-commercial-refines";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildCommercialBuildingValuation } from "@/lib/calc/transfer-tax-api-commercial";
import { buildCommercialInheritanceValuationPayload } from "@/lib/calc/transfer-tax-api-inheritance";
import { validateCommercialEstimatedAsset } from "@/lib/calc/transfer-tax-validate-commercial-asset";
import { sec164CommercialStatus } from "@/lib/calc/sec164-required-fields";
import { previewCommercialBuildingEstimated } from "@/lib/calc/transfer-estimated-preview";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const TD = "2026-05-01";

describe("엔진 leaf — 하한·경계·범위·엄격 <", () => {
  it("하한은 2005-01-01", () => expect(COMMERCIAL_FIRST_DISCLOSURE_FLOOR).toBe("2005-01-01"));
  it("달력 검증 — 존재하지 않는 날 차단", () => {
    expect(isCommercialFirstDisclosureIsoDate("2023-02-28")).toBe(true);
    expect(isCommercialFirstDisclosureIsoDate("2023-02-30")).toBe(false);
    expect(isCommercialFirstDisclosureIsoDate("2023-2-3")).toBe(false);
    expect(isCommercialFirstDisclosureIsoDate("")).toBe(false);
    expect(isCommercialFirstDisclosureIsoDate(undefined)).toBe(false);
  });
  it("경계 — 하한 이상 유효 날짜는 그 날짜, 아니면 2005-01-01(엔진 레거시 해석)", () => {
    expect(commercialFirstDisclosureBoundary("2023-01-01")).toBe("2023-01-01");
    expect(commercialFirstDisclosureBoundary("2005-01-01")).toBe("2005-01-01");
    expect(commercialFirstDisclosureBoundary("2004-12-31")).toBe("2005-01-01");
    expect(commercialFirstDisclosureBoundary("2023-02-30")).toBe("2005-01-01");
    expect(commercialFirstDisclosureBoundary("")).toBe("2005-01-01");
    expect(commercialFirstDisclosureBoundary(undefined)).toBe("2005-01-01");
  });
  it("범위 — 하한 ≤ 날짜 ≤ 양도일(양도일 당일 통과 · 빈 값은 통과)", () => {
    expect(commercialFirstDisclosureDateInRange("2004-12-31", TD)).toBe(false);
    expect(commercialFirstDisclosureDateInRange("2005-01-01", TD)).toBe(true);
    expect(commercialFirstDisclosureDateInRange(TD, TD)).toBe(true);
    expect(commercialFirstDisclosureDateInRange("2026-05-02", TD)).toBe(false);
    expect(commercialFirstDisclosureDateInRange("", TD)).toBe(true);
    expect(commercialFirstDisclosureDateInRange("2023-02-30", TD)).toBe(false);
  });
  it("고시 전 취득 — 엄격 `취득일 < 최초고시일` (당일 취득은 고시 후)", () => {
    expect(isCommercialPreFirstDisclosure("2022-12-31", "2023-01-01")).toBe(true);
    expect(isCommercialPreFirstDisclosure("2023-01-01", "2023-01-01")).toBe(false);
    expect(isCommercialPreFirstDisclosure("2023-01-02", "2023-01-01")).toBe(false);
    expect(isCommercialPreFirstDisclosure("", "2023-01-01")).toBe(true); // 판정 불능 → 별도 필수 규칙이 막는다
  });
});

describe("화면·④·⑧ 공용 — 사유 판정(⑫와 같은 leaf)", () => {
  const a = (cbFirstDisclosureDate: string, acquisitionDate = "2015-06-01") => ({ cbFirstDisclosureDate, acquisitionDate });
  it("missing · invalid · range · ineligible · 통과", () => {
    expect(commercialFirstDisclosureIssue(a(""), TD)).toBe("missing");
    expect(commercialFirstDisclosureIssue(a("2023-02-30"), TD)).toBe("invalid");
    expect(commercialFirstDisclosureIssue(a("2004-12-31", "2003-01-01"), TD)).toBe("range");
    expect(commercialFirstDisclosureIssue(a("2026-05-02"), TD)).toBe("range");
    expect(commercialFirstDisclosureIssue(a("2015-06-01"), TD)).toBe("ineligible");
    expect(commercialFirstDisclosureIssue(a("2014-01-01"), TD)).toBe("ineligible");
    expect(commercialFirstDisclosureIssue(a("2023-01-01"), TD)).toBeNull();
    expect(commercialFirstDisclosureIssue(a("2026-05-01"), TD)).toBeNull(); // 양도일 당일
  });
  it("상속·증여 — 입력된 날짜의 형식·범위만(미입력 통과 · 기준일과의 순서는 오류 아님)", () => {
    expect(commercialInheritanceFirstDisclosureIssue({ cbFirstDisclosureDate: "" }, TD)).toBeNull();
    expect(commercialInheritanceFirstDisclosureIssue({ cbFirstDisclosureDate: "2000-01-01" }, TD)).toBe("range");
    expect(commercialInheritanceFirstDisclosureIssue({ cbFirstDisclosureDate: "2023-13-01" }, TD)).toBe("invalid");
    expect(commercialInheritanceFirstDisclosureIssue({ cbFirstDisclosureDate: "2010-01-01" }, TD)).toBeNull();
  });
  it("라벨 꼬리표 — 빈 값은 비움 · 2005-01-01은 종전 「(2005)」 · 그 밖은 날짜", () => {
    expect(commercialFirstTag("")).toBe("");
    expect(commercialFirstTag("2005-01-01")).toBe("(2005)");
    expect(commercialFirstTag("2023-01-01")).toBe("(2023-01-01)");
    expect(commercialFirstYear("")).toBeUndefined();
    expect(commercialFirstYear("2023-01-01")).toBe(2023);
  });
  it("유효하지 않은 값은 ④·화면이 읽지 않는다(commercialFirstDisclosureDateOf)", () => {
    expect(commercialFirstDisclosureDateOf({ cbFirstDisclosureDate: "2023-02-30" })).toBe("");
    expect(commercialFirstDisclosureDateOf({ cbFirstDisclosureDate: "2023-02-28" })).toBe("2023-02-28");
    expect(commercialFirstDisclosureBoundaryOf({ cbFirstDisclosureDate: "2023-02-28" })).toBe("2023-02-28");
    expect(commercialFirstDisclosureBoundaryOf({ cbFirstDisclosureDate: "" })).toBe("2005-01-01");
  });
});

/** 환산 배치 — §164⑥ pre_disclosure 입력 일체(합계 동일 → §164⑧ 준용) */
function cbAsset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(),
    assetKind: "commercial_building", acquisitionCause: "purchase", useEstimatedAcquisition: true, cbEra: "pre_disclosure", acquisitionDate: "2015-06-01",
    cbExclusiveArea: "60", cbSharedArea: "20", cbLandArea: "20", cbUnitPriceAtTransfer: "3000000", cbUnitPriceAtFirstOrAcq: "2500000",
    cbLandPricePerSqmAtTransfer: "3000000", cbLandPricePerSqmAtAcq: "2000000", cbLandPricePerSqmAtFirst: "2000000",
    cbBuildingStdPriceAtAcq: "60000000", cbBuildingStdPriceAtFirst: "60000000", cbBuildingStdPriceAtTransfer: "70000000", cbPrevStdPriceSum: "90000000",
    ...over,
  } as AssetForm;
}

describe("3중 패턴 — ④ payload · ⑧ validate가 같은 판정(비면 ④ undefined ∧ ⑧ 차단)", () => {
  it("날짜 있음 → ④가 payload에 싣는다", () => {
    const p = buildCommercialBuildingValuation(cbAsset({ cbFirstDisclosureDate: "2023-01-01" }), TD) as { firstDisclosureDate?: string } | undefined;
    expect(p?.firstDisclosureDate).toBe("2023-01-01");
    expect(validateCommercialEstimatedAsset(cbAsset({ cbFirstDisclosureDate: "2023-01-01" }), "자산", TD)).toBeNull();
  });
  it("날짜 비움 → ④ undefined(엔진 미도달) · ⑧ 「최초 고시일을 입력하세요」", () => {
    expect(buildCommercialBuildingValuation(cbAsset({ cbFirstDisclosureDate: "" }), TD)).toBeUndefined();
    expect(validateCommercialEstimatedAsset(cbAsset({ cbFirstDisclosureDate: "" }), "자산", TD)).toMatch(/최초 고시일.*입력하세요/);
  });
  it("형식 오류 → ④ undefined · ⑧ 유효하지 않습니다", () => {
    const a = cbAsset({ cbFirstDisclosureDate: "2023-02-30" });
    expect(buildCommercialBuildingValuation(a, TD)).toBeUndefined();
    expect(validateCommercialEstimatedAsset(a, "자산", TD)).toMatch(/유효하지 않습니다/);
  });
  it("범위 밖·취득일 이후 → ⑧ 차단(④는 payload를 만들고 ⑫가 400으로 같은 판정)", () => {
    expect(validateCommercialEstimatedAsset(cbAsset({ cbFirstDisclosureDate: "2026-05-02" }), "자산", TD)).toMatch(/양도일까지/);
    expect(validateCommercialEstimatedAsset(cbAsset({ cbFirstDisclosureDate: "2015-06-01" }), "자산", TD)).toMatch(/같거나 그 뒤/);
  });
  it("post_disclosure에서는 날짜를 보지 않는다(잔재가 무관한 계산을 막지 않는다)", () => {
    const post = cbAsset({ cbEra: "post_disclosure", cbFirstDisclosureDate: "2026-05-02" });
    expect(validateCommercialEstimatedAsset(post, "자산", TD)).toBeNull();
    const p = buildCommercialBuildingValuation(post, TD) as Record<string, unknown> | undefined;
    expect(p && "firstDisclosureDate" in p).toBe(false);
  });
  it("메시지 라벨이 날짜를 따른다 — 2005-01-01은 종전 「최초고시(2005)」 · 그 밖은 「최초고시(날짜)」", () => {
    expect(validateCommercialEstimatedAsset(cbAsset({ cbFirstDisclosureDate: "2023-01-01", cbUnitPriceAtFirstOrAcq: "" }), "자산", TD)).toMatch(/최초고시\(2023-01-01\) ㎡당 호별고시가/);
    expect(validateCommercialEstimatedAsset(cbAsset({ acquisitionDate: "2003-01-01", cbFirstDisclosureDate: "2005-01-01", cbUnitPriceAtFirstOrAcq: "" }), "자산", TD)).toMatch(/최초고시\(2005\) ㎡당 호별고시가/);
  });
});

describe("상속·증여 — 경계가 최초고시일을 따른다(④ payload · 게이트가 같은 함수)", () => {
  const inh = (over: Partial<AssetForm>) => ({
    ...makeDefaultAsset(), assetKind: "commercial_building", acquisitionCause: "inheritance", acquisitionDate: "2015-06-01", inheritanceStartDate: "2015-06-01",
    cbExclusiveArea: "50", cbSharedArea: "20", cbLandArea: "100", cbUnitPriceAtFirstOrAcq: "10000000", cbLandPricePerSqmAtAcq: "500000", cbLandPricePerSqmAtFirst: "700000",
    cbBuildingStdPriceAtAcq: "30000000", cbBuildingStdPriceAtFirst: "40000000", ...over,
  }) as AssetForm;
  it("날짜 없음 + 2015 상속 → 게이트 닫힘(null) · payload 없음(종전)", () => {
    expect(sec164CommercialStatus(inh({}))).toBeNull();
    expect(buildCommercialInheritanceValuationPayload(inh({}))).toEqual({});
  });
  it("날짜 2023-01-01 + 2015 상속 → 게이트 열림 · payload에 날짜", () => {
    const a = inh({ cbFirstDisclosureDate: "2023-01-01" });
    expect(sec164CommercialStatus(a)?.total).toBe(8);
    expect((buildCommercialInheritanceValuationPayload(a).commercialInheritanceValuation as { firstDisclosureDate?: string }).firstDisclosureDate).toBe("2023-01-01");
  });
  it("2003 상속은 날짜 없이도 열림 — payload에 날짜 키 없음(종전 payload와 바이트 동일)", () => {
    const a = inh({ acquisitionDate: "2003-06-01", inheritanceStartDate: "2003-06-01" });
    expect(sec164CommercialStatus(a)?.total).toBe(8);
    expect(buildCommercialInheritanceValuationPayload(a).commercialInheritanceValuation).not.toHaveProperty("firstDisclosureDate");
  });
});

describe("③ migrate 호환 — 필드 신설 전 저장분은 종전 의미(2005-01-01 고정)로 읽힌다", () => {
  const legacy = (over: Record<string, unknown>) => {
    const raw = { ...makeDefaultAsset(), ...over } as Record<string, unknown>;
    delete raw.cbFirstDisclosureDate; // 옛 저장분 — 키 자체가 없다
    return migrateAsset(raw);
  };
  it("상가 · 취득 2004-06-01(옛 계산이 2005 기준 C를 실제로 쓰던 경우) → 2005-01-01", () => {
    expect(legacy({ assetKind: "commercial_building", acquisitionDate: "2004-06-01" }).cbFirstDisclosureDate).toBe("2005-01-01");
  });
  it("상가 · 취득 2005-01-01 이후 수동 pre_disclosure(옛 C가 조용히 빠지던 경로) → 빈 값(⑧이 묻는다)", () => {
    expect(legacy({ assetKind: "commercial_building", acquisitionDate: "2015-06-01", cbEra: "pre_disclosure" }).cbFirstDisclosureDate).toBe("");
    expect(legacy({ assetKind: "commercial_building", acquisitionDate: "2005-01-01" }).cbFirstDisclosureDate).toBe("");
  });
  it("상가가 아니거나 취득일이 없으면 빈 값", () => {
    expect(legacy({ assetKind: "housing", acquisitionDate: "2004-06-01" }).cbFirstDisclosureDate).toBe("");
    expect(legacy({ assetKind: "commercial_building", acquisitionDate: "" }).cbFirstDisclosureDate).toBe("");
  });
  it("이미 값이 있으면(빈 문자열 포함) 보존한다 — 입력한 값을 덮어쓰지 않는다", () => {
    expect(migrateAsset({ ...makeDefaultAsset(), assetKind: "commercial_building", acquisitionDate: "2004-06-01", cbFirstDisclosureDate: "" }).cbFirstDisclosureDate).toBe("");
    expect(migrateAsset({ ...makeDefaultAsset(), assetKind: "commercial_building", acquisitionDate: "2004-06-01", cbFirstDisclosureDate: "2023-01-01" }).cbFirstDisclosureDate).toBe("2023-01-01");
  });
  it("복원한 옛 입력은 ⑧을 통과하고 ④ payload가 종전 의미(2005-01-01)다 — 종전과 같은 C", () => {
    const a = { ...legacy({ assetKind: "commercial_building", acquisitionDate: "2004-06-01", cbEra: "pre_disclosure", useEstimatedAcquisition: true,
      cbExclusiveArea: "60", cbSharedArea: "20", cbLandArea: "20", cbUnitPriceAtTransfer: "3000000", cbUnitPriceAtFirstOrAcq: "2500000",
      cbLandPricePerSqmAtTransfer: "3000000", cbLandPricePerSqmAtAcq: "2000000", cbLandPricePerSqmAtFirst: "2000000",
      cbBuildingStdPriceAtAcq: "60000000", cbBuildingStdPriceAtFirst: "60000000", cbBuildingStdPriceAtTransfer: "70000000", cbPrevStdPriceSum: "90000000" }) };
    expect(validateCommercialEstimatedAsset(a, "자산", TD)).toBeNull();
    expect((buildCommercialBuildingValuation(a, TD) as { firstDisclosureDate?: string }).firstDisclosureDate).toBe("2005-01-01");
  });
  it("legacy 함수 단독", () => {
    expect(legacyCommercialFirstDisclosureDate({ assetKind: "commercial_building", acquisitionDate: "2004-12-31" })).toBe("2005-01-01");
    expect(legacyCommercialFirstDisclosureDate({ assetKind: "commercial_building", acquisitionDate: "2005-01-01" })).toBe("");
  });
});

describe("③ migrate 호환 — 축 B 둘째 이후 지분 카드(저장된 assetKind가 기본값 «주택»)는 자산 1의 종류로 읽는다", () => {
  const rawAsset = (over: Record<string, unknown>) => {
    const raw = { ...makeDefaultAsset(), ...over } as Record<string, unknown>;
    delete raw.cbFirstDisclosureDate;
    return raw;
  };
  const bundle = (cardAcq: string, mode?: "companion" | "fractional") => ({
    assetSplitMode: mode,
    assets: [
      rawAsset({ assetKind: "commercial_building", acquisitionDate: "2003-05-01", ownershipNumerator: "60", ownershipDenominator: "100" }),
      rawAsset({ assetKind: "housing", acquisitionDate: cardAcq, ownershipNumerator: "40", ownershipDenominator: "100" }),
    ],
  });
  it("취득 2003 지분 카드 → 2005-01-01(자산 1은 자산 단위 이관 그대로) · 병합 뒤 ⑧이 막지 않는다", () => {
    const form = migratePersistedTransferForm(bundle("2003-05-01"));
    expect(form.assets[0].cbFirstDisclosureDate).toBe("2005-01-01");
    expect(form.assets[1].cbFirstDisclosureDate).toBe("2005-01-01");
    const merged = mergePrimaryBasic({ ...form.assets[1], cbEra: "pre_disclosure", useEstimatedAcquisition: true }, form.assets[0]);
    expect(commercialFirstDisclosureIssue(merged, TD)).toBeNull();
  });
  it("취득 2015 지분 카드는 빈 값(⑧이 묻는다) · 이미 값이 있으면 보존 · 함께양도(companion) 모드는 건드리지 않는다", () => {
    expect(migratePersistedTransferForm(bundle("2015-05-01")).assets[1].cbFirstDisclosureDate).toBe("");
    const keep = bundle("2003-05-01");
    (keep.assets[1] as Record<string, unknown>).cbFirstDisclosureDate = "";
    expect(migratePersistedTransferForm(keep).assets[1].cbFirstDisclosureDate).toBe("");
    expect(migratePersistedTransferForm(bundle("2003-05-01", "companion")).assets[1].cbFirstDisclosureDate).toBe("");
  });
  it("자산 1이 상가가 아니면 카드를 채우지 않는다(상가 지분이 아니다)", () => {
    const b = bundle("2003-05-01");
    (b.assets[0] as Record<string, unknown>).assetKind = "housing";
    expect(migrateFormAssets(b.assets, "fractional")[1].cbFirstDisclosureDate).toBe("");
  });
});

describe("⑫ Zod refine — 날짜 없는 pre_disclosure는 취득 2005-01-01 이후면 400(⑧과 대칭), 그 전이면 종전 의미로 통과", () => {
  const run = (cbv: { isPreDisclosure?: boolean; firstDisclosureDate?: string } | null, acq: string | undefined) => {
    const issues: string[] = [];
    const ctx = { addIssue: (i: { message: string }) => issues.push(i.message) } as unknown as Parameters<typeof refineCommercialFirstDisclosureDate>[3];
    refineCommercialFirstDisclosureDate(cbv, acq, TD, ctx);
    return issues;
  };
  it("pre · 날짜 없음 · 취득 2015 → 최초고시일 입력 요구(⑧ missing과 같은 문구)", () => {
    expect(run({ isPreDisclosure: true }, "2015-06-01")).toEqual([commercialFirstDisclosureMessage("missing")]);
    expect(run({ isPreDisclosure: true }, "2005-01-01")).toHaveLength(1);
  });
  it("pre · 날짜 없음 · 취득 2004-12-31 → 통과(옛 API 호출 — 없음 = 2005-01-01, 그 값이 C를 실제로 만들던 구간)", () => {
    expect(run({ isPreDisclosure: true }, "2004-12-31")).toEqual([]);
  });
  it("post_disclosure · 날짜 없음 → 통과 · pre + 유효 날짜 → 통과", () => {
    expect(run({ isPreDisclosure: false }, "2015-06-01")).toEqual([]);
    expect(run({ isPreDisclosure: true, firstDisclosureDate: "2023-01-01" }, "2015-06-01")).toEqual([]);
  });
});

describe("⑥ 사이드바 프리뷰 — ④ 결과(문자열 날짜)를 엔진 타입(Date)으로 바꿔 넣는다(계산 전 = 계산 후)", () => {
  const form = { transferDate: TD, contractTotalPrice: "500000000", isUnregistered: false } as unknown as Parameters<typeof previewCommercialBuildingEstimated>[1];
  const prev = (over: Partial<AssetForm>) => previewCommercialBuildingEstimated(cbAsset({ actualSalePrice: "500000000", ...over }), form);
  it("최초고시일 2023-01-01 — 환산취득가 378,787,877(C=92) → 개산공제 3% = 5,454,545", () => {
    const p = prev({ cbFirstDisclosureDate: "2023-01-01" });
    expect(p?.expense).toBe(5_454_545); // floor(181,818,181 × 3%)
  });
  it("날짜 비움 — 프리뷰를 포기한다(입력 미완 · 「계산 후 표시」)", () => {
    expect(prev({ cbFirstDisclosureDate: "" })).toBeNull();
  });
});
