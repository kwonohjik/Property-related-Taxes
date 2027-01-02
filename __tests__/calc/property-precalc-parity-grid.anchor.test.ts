/**
 * PSA-E4 후속 M3 — 계산 직전 재검증(⑧ `firstInvalidStep`) ↔ ⑫(Zod) 격자 전수 대조.
 *
 * 대상 4종(주택·건축물·선박·항공기 + 토지 3분류) × 단계별 결함 축을 자동 생성해 각 셀마다
 *   ⑧ 통과/차단  vs  ⑫(`buildPropertyTaxRequestBody` → `propertyTaxInputSchema`) 200/400  vs  엔진 던짐(422)
 * 을 짝지어 단언한다.
 *  - 「⑧ 통과 ∧ ⑫ 400」 = 화면은 통과시키는데 서버가 일반 문구로 막는 막다른 길 → 0건이어야 한다.
 *  - 「⑧ 통과 ∧ ⑫ 통과 ∧ 엔진 던짐」 = 같은 막다른 길 → 0건이어야 한다.
 *  - 「⑧ 차단 ∧ ⑫ 통과」 = 화면 전용 상태(토글·단계 선택)를 읽는 규칙 — ⑫가 볼 수 없는 값이라 허용하되
 *    **허용 사유를 이름 붙여 닫아 둔다**(ALLOWED_UI_ONLY). 새 사유가 생기면 이 목록을 보고 판단한다.
 */
import { describe, it, expect } from "vitest";
import {
  INITIAL_FORM,
  buildPropertyTaxRequestBody,
  firstInvalidStep,
  type FormState,
} from "@/components/calc/property/shared";
import { propertyTaxInputSchema } from "@/lib/validators/property-input";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

type Axis = Partial<FormState>[];
const product = (base: Partial<FormState>, axes: Axis[]): Partial<FormState>[] =>
  axes.reduce<Partial<FormState>[]>(
    (acc, axis) => acc.flatMap((a) => axis.map((x) => ({ ...a, ...x }))),
    [base],
  );

const PRICE: Axis = [{ publishedPrice: "300,000,000" }, { publishedPrice: "" }];
const STALE_ONE_HOUSEHOLD: Axis = [{ isOneHousehold: false }, { isOneHousehold: true }];
const STALE_LAND: Axis = [{ landTaxType: "" }, { landTaxType: "separate_aggregate" }];
const CAP_NONLAND: Axis = [
  { taxCapMode: "direct", previousYearTax: "" },
  { taxCapMode: "direct", previousYearTax: "100,000" },
  { taxCapMode: "recompute", previousYearTaxBase: "" },
  { taxCapMode: "recompute", previousYearTaxBase: "100,000,000" },
];
const OTHER_VALUE: Axis = [
  { otherComprehensiveValue: "" },
  { otherComprehensiveValue: "0" },
  { otherComprehensiveValue: "100,000,000" },
];
const OTHER_SEP: Axis = [
  { otherSeparateAggregateValue: "" },
  { otherSeparateAggregateValue: "0" },
  { otherSeparateAggregateValue: "100,000,000" },
];
const YEAR = new Date().getFullYear();

/** 분리과세 유형 축 — 공장(이내·초과·면적 미입력·시지역; 허가 미이행은 «종합합산 재입력» 422가 이미 anchor — `property.route.separated-factory-unpermitted-422`)·목장(이내·초과·마릿수 미입력)·한도 없는 유형(농지·골프장) */
const FACTORY_OK = { stSeparatedType: "factory", stFactoryLocation: "industrial_zone", stFactoryFloorArea: "1200", stFactoryAreaRatePercent: "12" };
const PASTURE_OK = { stSeparatedType: "livestock", stPastureLivestockType: "hanwoo_breeding", stPastureLivestockCount: "50", stPastureHasFacility: true };
const SEPARATED_LIMIT_TYPES: Axis = [
  { ...FACTORY_OK, stFactoryTotalLandArea: "8000" },
  { ...FACTORY_OK, stFactoryTotalLandArea: "12000" },
  { ...FACTORY_OK, stFactoryTotalLandArea: "15000" },
  { ...FACTORY_OK, stFactoryTotalLandArea: "" },
  { ...FACTORY_OK, stFactoryTotalLandArea: "15000", stFactoryLocation: "urban" },
  { ...PASTURE_OK, stPastureTotalLandArea: "600" },
  { ...PASTURE_OK, stPastureTotalLandArea: "2000" },
  { ...PASTURE_OK, stPastureTotalLandArea: "2000", stPastureLivestockCount: "" },
  { stSeparatedType: "farmland", stFactoryTotalLandArea: "15000" },
  { stSeparatedType: "golf_member", stPastureTotalLandArea: "2000" },
];

/** 소유 형태 축 — house_split은 주택 전용이라 다른 물건에서 남은 값(stale)이 ⑫ 400을 만들던 막다른 길(sync-checker M-3). */
const OWNERSHIP: Axis = [
  { ownershipType: undefined },
  { ownershipType: "sole" },
  { ownershipType: "house_split", buildingOwner: "갑", landOwner: "을", housingBuildingValue: "100,000,000", landStdValue: "200,000,000" },
  { ownershipType: "house_split", buildingOwner: "", landOwner: "", housingBuildingValue: "", landStdValue: "" },
  { ownershipType: "co", registeredOwner: "갑", coOwners: [{ id: "갑", ratio: "0.5" }, { id: "을", ratio: "0.5" }] },
  { ownershipType: "co", registeredOwner: "", coOwners: [{ id: "갑", ratio: "0.5" }] },
  { ownershipType: "trust", registeredOwner: "갑", settlor: "" },
];
/**
 * RO2612 prop-122-urban-cap — 비주택 도시지역분 §122 각각 상한 축. 도시지역(isUrbanArea) × 물건(상한 대상·비대상·이관분 유무) ×
 * 상한 모드 × 직전 도시지역분 칸. 종전 격자는 비주택에 도시지역 축이 없어 새 필수 칸의 막다른 길을 잴 수 없었다.
 */
const URBAN_OBJECTS: Axis = [
  { objectType: "building" },
  { objectType: "vessel" },
  { objectType: "aircraft" },
  { objectType: "land", landTaxType: "comprehensive_aggregate", otherComprehensiveValue: "0" },
  { objectType: "land", landTaxType: "separated", ...FACTORY_OK, stFactoryTotalLandArea: "8000" },
  { objectType: "land", landTaxType: "separated", ...FACTORY_OK, stFactoryTotalLandArea: "15000", otherComprehensiveValue: "0" },
  { objectType: "land", landTaxType: "separated", stSeparatedType: "farmland" },
  {
    objectType: "land", landTaxType: "separate_aggregate", saZoningDistrict: "commercial", saLandArea: "300", saBuildingFloorArea: "100",
    saBuildingPermit: "yes", saBuildingStdValue: "500,000,000", otherSeparateAggregateValue: "0",
  },
  {
    objectType: "land", landTaxType: "separate_aggregate", saZoningDistrict: "industrial", saLandArea: "1000", saBuildingFloorArea: "100",
    saBuildingPermit: "yes", saBuildingStdValue: "500,000,000", otherSeparateAggregateValue: "0", otherComprehensiveValue: "0",
  },
];
// "0" = 직전 연도 도시지역분 없음(⑧·⑫가 받는 입력 — 엔진은 상한 없이 확인 필요 안내)
const PRIOR_URBAN: Axis = [{ previousYearUrbanTax: "" }, { previousYearUrbanTax: "0" }, { previousYearUrbanTax: "50,000" }];
/**
 * RO2612 별건 3 — 도시지역 종합합산·별도합산 지목 질문(시행령 §111 1호). 미선택 `""`은 ⑧(Step 1)·⑫ 400, 「예」면 상한 대상이 아니라
 * 직전 도시지역분 칸이 사라진다. 다른 물건·분리과세·도시지역 아님에 남은 답(stale)은 ④가 보내지 않고 ⑫도 거부하지 않는다.
 */
const LAND_CATEGORY: Axis = [
  { urbanExcludedLandCategory: "" },
  { urbanExcludedLandCategory: "yes" },
  { urbanExcludedLandCategory: "no" },
  { urbanExcludedLandCategory: "unknown" },
];

/** 격자: [그룹 이름, 셀 목록] — 모든 셀은 INITIAL_FORM 위에 얹는다. */
const GRID: [string, Partial<FormState>[]][] = [
  ["건축물", product({ objectType: "building" }, [PRICE, STALE_ONE_HOUSEHOLD, STALE_LAND, CAP_NONLAND])],
  ["건축물-소유형태", product({ objectType: "building", publishedPrice: "300,000,000" }, [OWNERSHIP, STALE_ONE_HOUSEHOLD])],
  ["선박-소유형태", product({ objectType: "vessel", publishedPrice: "300,000,000" }, [OWNERSHIP])],
  ["항공기-소유형태", product({ objectType: "aircraft", publishedPrice: "300,000,000" }, [OWNERSHIP])],
  [
    "토지-소유형태",
    product({ objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: "300,000,000", otherComprehensiveValue: "0" }, [
      OWNERSHIP,
    ]),
  ],
  ["주택-소유형태", product({ objectType: "housing", publishedPrice: "300,000,000" }, [OWNERSHIP])],
  ["선박", product({ objectType: "vessel" }, [PRICE, STALE_ONE_HOUSEHOLD, CAP_NONLAND])],
  ["항공기", product({ objectType: "aircraft" }, [PRICE, STALE_ONE_HOUSEHOLD, CAP_NONLAND])],
  [
    "주택",
    product({ objectType: "housing" }, [
      PRICE,
      [{ taxCapMode: "direct" }, { taxCapMode: "recompute", previousYearTaxBase: "100,000,000" }],
      [
        { housingTaxCapEnabled: false },
        { housingTaxCapEnabled: true, housingPreviousYearTax: "" },
        { housingTaxCapEnabled: true, housingPreviousYearTax: "100,000" },
      ],
      [{ isUrbanArea: false }, { isUrbanArea: true }],
      [{ housingPreviousUrbanTax: "" }, { housingPreviousUrbanTax: "50,000" }],
    ]),
  ],
  [
    "토지-종합합산",
    product({ objectType: "land", landTaxType: "comprehensive_aggregate" }, [PRICE, OTHER_VALUE, CAP_NONLAND]),
  ],
  [
    "토지-별도합산-전량인정",
    product(
      { objectType: "land", landTaxType: "separate_aggregate", saZoningDistrict: "commercial", saLandArea: "300", saBuildingStdValue: "500,000,000" },
      [
        PRICE,
        [{ saBuildingFloorArea: "100" }, { saBuildingFloorArea: "" }],
        [{ saBuildingPermit: "" }, { saBuildingPermit: "yes" }, { saBuildingPermit: "no" }],
        OTHER_SEP,
        OTHER_VALUE,
        CAP_NONLAND,
      ],
    ),
  ],
  [
    "토지-별도합산-면적초과이관",
    product(
      {
        objectType: "land",
        landTaxType: "separate_aggregate",
        saZoningDistrict: "industrial",
        saLandArea: "1000",
        saBuildingFloorArea: "100",
        saBuildingPermit: "yes",
        saBuildingStdValue: "500,000,000",
      },
      [PRICE, OTHER_SEP, OTHER_VALUE, CAP_NONLAND],
    ),
  ],
  [
    "토지-별도합산-철거",
    product(
      {
        objectType: "land",
        landTaxType: "separate_aggregate",
        saZoningDistrict: "commercial",
        saLandArea: "300",
        saBuildingFloorArea: "100",
        saDemolished: true,
      },
      [
        [{ saDemolishedDate: "" }, { saDemolishedDate: `${YEAR - 2}-01-01` }, { saDemolishedDate: `${YEAR}-03-01` }],
        OTHER_SEP,
        OTHER_VALUE,
        [{ taxCapMode: "direct" }, { taxCapMode: "recompute", previousYearTaxBase: "100,000,000" }],
      ],
    ),
  ],
  [
    "토지-별도합산-필수칸결함",
    product({ objectType: "land", landTaxType: "separate_aggregate", otherSeparateAggregateValue: "0" }, [
      [{ saZoningDistrict: "" }, { saZoningDistrict: "commercial" }],
      [{ saLandArea: "" }, { saLandArea: "0" }, { saLandArea: "300" }],
      [{ saBuildingFloorArea: "" }, { saBuildingFloorArea: "100" }],
      [{ saBuildingPermit: "" }, { saBuildingPermit: "yes" }, { saBuildingPermit: "unknown" }],
      // A-5 — 건축물 시가표준액 비율(2% 미달 · 2~5% · 5% 이상 · 빈칸) × 법인 × 사업장(영 §101①2호 나·다목)
      [{ saBuildingStdValue: "" }, { saBuildingStdValue: "1,000,000" }, { saBuildingStdValue: "30,000,000" }, { saBuildingStdValue: "500,000,000" }],
      [{ saCorporateOwned: "" }, { saCorporateOwned: "yes" }, { saCorporateOwned: "no" }],
      [{ saUsedAsWorkplace: "" }, { saUsedAsWorkplace: "no" }],
    ]),
  ],
  ["토지-유형미선택", product({ objectType: "land", landTaxType: "" }, [PRICE])],
  ["비주택-도시지역분", product({ publishedPrice: "300,000,000", isUrbanArea: true }, [URBAN_OBJECTS, CAP_NONLAND, PRIOR_URBAN, LAND_CATEGORY])],
  [
    // 지목 답이 남은 채 도시지역을 끄거나 분리과세로 바꾼 경우 — ④ 미전송 · ⑫ 무시(400 회귀 금지)
    "토지-지목질문-stale",
    product({ objectType: "land", publishedPrice: "300,000,000", previousYearTax: "100,000", previousYearUrbanTax: "50,000" }, [
      [
        { landTaxType: "comprehensive_aggregate", otherComprehensiveValue: "0" },
        { landTaxType: "separated", stSeparatedType: "farmland" },
        { landTaxType: "separated", ...FACTORY_OK, stFactoryTotalLandArea: "8000" },
      ],
      [{ isUrbanArea: false }, { isUrbanArea: true }],
      LAND_CATEGORY,
    ]),
  ],
  [
    // PSE-E3 — 분리과세 공장·목장 면적 한도: 초과 > 0이면 종합합산 칸 요구(⑧·⑫ 같은 술어), 초과 0·판정 불가는 요구 없음
    "토지-분리과세-면적한도",
    product({ objectType: "land", landTaxType: "separated" }, [
      PRICE,
      SEPARATED_LIMIT_TYPES,
      [{ otherComprehensiveValue: "" }, { otherComprehensiveValue: "0" }, { otherComprehensiveValue: "100,000,000" }],
      [{ taxCapMode: "direct" }, { taxCapMode: "recompute", previousYearTaxBase: "100,000,000" }],
    ]),
  ],
  [
    "토지-분리과세",
    product({ objectType: "land", landTaxType: "separated" }, [
      PRICE,
      [{ stSeparatedType: "" }, { stSeparatedType: "farmland" }],
      [{ taxCapMode: "direct" }, { taxCapMode: "recompute", previousYearTaxBase: "100,000,000" }],
    ]),
  ],
];

/**
 * 「⑧ 차단 ∧ ⑫ 통과」를 허용하는 사유 — ⑫가 볼 수 없는 화면 상태를 읽는 규칙. (이름 붙여 닫는다)
 *  - blank-price: 공시가격 빈칸은 ④가 0으로 보낸다 — 화면은 입력을 요구한다.
 *  - housing-cap-toggle: 부칙 제15조 토글 ON인데 직전 본세 빈칸 — 토글은 UI 전용 상태라 ⑫에는 «상한 없음» 입력으로 보인다.
 *  - separated-type: 분리과세 유형 라디오 미선택 — 유형은 와이어에 `separateTaxationItem`이 없는 것으로만 보인다.
 *  - separated-limit-input: 분리과세 공장·목장 면적 한도 판정 입력 미충족(총면적·마릿수 미입력·시지역 공장) — ⑫는 선택 입력이라 통과시키고 엔진이 같은 판정에서 던진다(422 — 침묵 0원 아님). 아래 별도 테스트가 엔진 throw를 고정한다.
 *  - ownership-detail: 소유 형태 선택 + 공부상 소유자·공유자 목록 미입력 — ④가 taxpayerInfo를 보내지 않아 ⑫에는 «소유 형태 없음»으로 보인다.
 */
function isSeparatedLimitInputGap(form: FormState): boolean {
  if (form.stSeparatedType === "factory") return form.stFactoryLocation === "urban" || !form.stFactoryTotalLandArea;
  if (form.stSeparatedType === "livestock") return !form.stPastureTotalLandArea || !form.stPastureLivestockCount;
  return false;
}

function uiOnlyReason(form: FormState): string | null {
  if (!form.publishedPrice) return "blank-price";
  if (form.objectType === "housing" && form.housingTaxCapEnabled) return "housing-cap-toggle";
  if (form.objectType === "land" && form.landTaxType === "separated" && !form.stSeparatedType) return "separated-type";
  if (form.objectType === "land" && form.landTaxType === "separated" && isSeparatedLimitInputGap(form)) return "separated-limit-input";
  // 소유 형태 선택 시 필수 보조 입력(공부상 소유자·공유자 등) — ④가 taxpayerInfo를 생략하는 입력은 ⑫에게 «소유 형태 없음»으로 보인다
  if (form.ownershipType && form.ownershipType !== "sole") return "ownership-detail";
  return null;
}

describe("⑧(firstInvalidStep) ↔ ⑫(Zod) 격자", () => {
  const cells = GRID.flatMap(([group, list]) =>
    list.map((p, i) => ({ id: `${group}#${i}`, form: { ...INITIAL_FORM, ...p } as FormState })),
  );

  it("격자 규모 — 셀 수가 줄면 축이 빠진 것", () => {
    expect(cells.length).toBeGreaterThanOrEqual(1358);
  });

  it("⑧ 통과 ∧ ⑫ 400 = 0건 (화면 통과 → 서버 일반 문구 막다른 길 없음)", () => {
    const dead = cells.filter(({ form }) => {
      if (firstInvalidStep(form)) return false;
      return !propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form)).success;
    });
    expect(dead.map((c) => c.id)).toEqual([]);
  });

  it("⑧ 통과 ∧ ⑫ 통과 ∧ 엔진 던짐 = 0건 (화면·Zod 통과 → 422 막다른 길 없음)", () => {
    const thrown: string[] = [];
    for (const { id, form } of cells) {
      if (firstInvalidStep(form)) continue;
      const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
      if (!z.success) continue;
      try {
        calculatePropertyTax(z.data as PropertyTaxInput);
      } catch {
        thrown.push(id);
      }
    }
    expect(thrown).toEqual([]);
  });

  it("⑧ 차단 ∧ ⑫ 통과는 이름 붙인 화면 전용 사유로만 존재한다", () => {
    const unexplained = cells.filter(({ form }) => {
      if (!firstInvalidStep(form)) return false;
      if (propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form)).success === false) return false;
      return uiOnlyReason(form) === null;
    });
    expect(unexplained.map((c) => c.id)).toEqual([]);
  });

  it("⑫ 400이면 ⑧도 차단 — 같은 셀에서 둘이 같은 방향 (⑫ 400 ⇒ ⑧ 차단)", () => {
    const loose = cells.filter(({ form }) => {
      const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
      return !z.success && firstInvalidStep(form) === null;
    });
    expect(loose.map((c) => c.id)).toEqual([]);
  });

  describe("PSE-E3 — 분리과세 면적 한도 셀 (⑧ ≡ ⑫ ≡ 엔진 · M-8)", () => {
    const sepCells = cells.filter((c) => c.id.startsWith("토지-분리과세-면적한도#"));
    const priced = sepCells.filter(({ form }) => form.publishedPrice);

    it("격자 규모 — 10 유형 × 가격 2 × 합산 칸 3 × 상한 2", () => {
      expect(sepCells.length).toBe(120);
    });

    it("초과 > 0(공장 15,000㎡·목장 2,000㎡) — 합산 칸이 비면 ⑧ 차단(Step 3)·⑫ 400, 값(0 포함)이 있으면 둘 다 통과 · 엔진 200", () => {
      const over = priced.filter(({ form }) => form.stFactoryTotalLandArea === "15000" && form.stFactoryLocation === "industrial_zone" && form.stSeparatedType === "factory"
        || (form.stSeparatedType === "livestock" && form.stPastureTotalLandArea === "2000" && form.stPastureLivestockCount === "50"));
      expect(over.length).toBe(12);
      for (const { id, form } of over) {
        const blank = form.otherComprehensiveValue === "";
        const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
        expect(firstInvalidStep(form)?.step ?? null, id).toBe(blank ? 3 : null);
        expect(z.success, id).toBe(!blank);
        if (z.success) expect(() => calculatePropertyTax(z.data as PropertyTaxInput), id).not.toThrow();
      }
    });

    it("초과 0(이내·정확히 기준)·한도 없는 유형 — 합산 칸이 비어도 통과, body에 otherComprehensiveValue를 싣지 않는다(stale 미전송)", () => {
      const within = priced.filter(({ form }) =>
        (form.stSeparatedType === "factory" && ["8000", "12000"].includes(form.stFactoryTotalLandArea))
        || (form.stSeparatedType === "livestock" && form.stPastureTotalLandArea === "600")
        || form.stSeparatedType === "farmland" || form.stSeparatedType === "golf_member");
      expect(within.length).toBe(30);
      for (const { id, form } of within) {
        const body = buildPropertyTaxRequestBody(form);
        expect(firstInvalidStep(form), id).toBeNull();
        expect("otherComprehensiveValue" in body, id).toBe(false);
        expect(propertyTaxInputSchema.safeParse(body).success, id).toBe(true);
      }
    });

    it("판정 입력 미충족(총면적·마릿수 미입력·시지역 공장) — ⑧ 차단, 엔진도 던진다(침묵 0원 없음)", () => {
      const gap = priced.filter(({ form }) => isSeparatedLimitInputGap(form));
      expect(gap.length).toBe(18);
      for (const { id, form } of gap) {
        expect(firstInvalidStep(form), id).not.toBeNull();
        const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
        if (z.success) expect(() => calculatePropertyTax(z.data as PropertyTaxInput), id).toThrow();
      }
    });
  });

  describe("RO2612 prop-122-urban-cap — 비주택 도시지역분 셀 (⑧ ≡ ⑫ ≡ ④)", () => {
    const urbanCells = cells.filter((c) => c.id.startsWith("비주택-도시지역분#"));
    const isAggregate = (f: FormState) =>
      f.objectType === "land" && (f.landTaxType === "comprehensive_aggregate" || f.landTaxType === "separate_aggregate");
    // 지목 질문 「예」 — 시행령 §111 1호 제외 지목이라 상한 대상이 아니다
    const excludedCategory = (f: FormState) => isAggregate(f) && f.urbanExcludedLandCategory === "yes";
    const TARGET_NO_TRANSFER = (f: FormState) =>
      !excludedCategory(f) &&
      (f.objectType === "building" ||
        f.landTaxType === "comprehensive_aggregate" ||
        (f.landTaxType === "separated" && f.stSeparatedType === "factory" && f.stFactoryTotalLandArea === "8000") ||
        (f.landTaxType === "separate_aggregate" && f.saZoningDistrict === "commercial"));

    it("격자 규모 — 물건 9 × 상한 4 × 도시지역분 칸 3 × 지목 답 4", () => {
      expect(urbanCells.length).toBe(432);
    });

    it("상한 대상 ∧ 이관분 없음 ∧ direct 직전 본세 입력 ∧ 도시지역분 빈칸 → ⑧ 차단(Step 3) ∧ ⑫ 400(previousYearUrbanTax) — 0원 포함 그 밖은 둘 다 통과", () => {
      for (const { id, form } of urbanCells) {
        const categoryMissing = isAggregate(form) && form.urbanExcludedLandCategory === "";
        const isDirectWithBase = form.taxCapMode === "direct" && form.previousYearTax === "100,000";
        const required = TARGET_NO_TRANSFER(form) && isDirectWithBase;
        const blocked = required && form.previousYearUrbanTax === "";
        const z = propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(form));
        expect(firstInvalidStep(form)?.step ?? null, id).toBe(categoryMissing ? 1 : blocked ? 3 : null);
        expect(z.success, id).toBe(!categoryMissing && !blocked);
        if (z.success) continue;
        const keys = Object.keys(z.error.flatten().fieldErrors);
        if (categoryMissing) {
          expect(keys, id).toContain("urbanExcludedLandCategory");
          expect(keys.filter((k) => k !== "urbanExcludedLandCategory" && k !== "previousYearUrbanTax"), id).toEqual([]);
        } else {
          expect(keys, id).toEqual(["previousYearUrbanTax"]);
        }
      }
    });

    it("④ 지목 답 — 도시지역 종합합산·별도합산이고 답이 있을 때만 싣는다(다른 물건·분리과세에 남은 답은 미전송)", () => {
      for (const { id, form } of urbanCells) {
        const body = buildPropertyTaxRequestBody(form);
        const sent = isAggregate(form) && form.urbanExcludedLandCategory !== "";
        expect(body.urbanExcludedLandCategory, id).toBe(sent ? form.urbanExcludedLandCategory : undefined);
      }
    });

    it("④ — 직전 도시지역분은 엔진이 읽는 경우(Step3 칸이 보이는 경우)면 직전 본세 유무와 관계없이 싣는다(0원 포함): recompute·이관분·선박·항공기·농지에는 실리지 않는다", () => {
      // 분리과세 단독(한도 안 — 공장 8000)은 recompute 경로가 없어 taxCapMode가 recompute여도 direct 칸이 보이고 실린다
      const directPath = (f: FormState) => f.taxCapMode === "direct" || f.landTaxType === "separated";
      let sentWithoutBase = 0;
      for (const { id, form } of urbanCells) {
        const body = buildPropertyTaxRequestBody(form);
        const sent = TARGET_NO_TRANSFER(form) && directPath(form) && form.previousYearUrbanTax !== "";
        expect(body.previousYearUrbanTax, id).toBe(sent ? (form.previousYearUrbanTax === "0" ? 0 : 50_000) : undefined);
        if (sent && form.previousYearTax === "") sentWithoutBase++;
      }
      // 직전 본세 빈칸 × 도시지역분만 입력 — 리뷰 지적(직전 본세가 비면 조용히 버림) 회귀 가드
      expect(sentWithoutBase).toBeGreaterThan(0);
    });

    it("주택 body에는 비주택 도시지역분 키가 실리지 않는다(Zod 주택 거부 refine과 충돌 없음)", () => {
      const body = buildPropertyTaxRequestBody({
        ...INITIAL_FORM, objectType: "housing", publishedPrice: "300,000,000", isUrbanArea: true,
        previousYearTax: "100,000", previousYearUrbanTax: "50,000",
      });
      expect(body.previousYearUrbanTax).toBeUndefined();
      expect(propertyTaxInputSchema.safeParse(body).success).toBe(true);
    });
  });

  it("M-3: 주택 아닌 물건에 남은 house_split — ④는 주택 전용 키·taxpayerInfo를 보내지 않고 ⑧은 화면에 없는 칸을 요구하지 않는다", () => {
    for (const objectType of ["building", "vessel", "aircraft", "land"] as const) {
      const filled = {
        ...INITIAL_FORM,
        objectType,
        publishedPrice: "300,000,000",
        ...(objectType === "land" ? { landTaxType: "comprehensive_aggregate" as const, otherComprehensiveValue: "0" } : {}),
        ownershipType: "house_split" as const,
        buildingOwner: "갑",
        landOwner: "을",
        housingBuildingValue: "100,000,000",
        landStdValue: "200,000,000",
      };
      const body = buildPropertyTaxRequestBody(filled);
      expect(body.housingBuildingValue, objectType).toBeUndefined();
      expect(body.taxpayerInfo, objectType).toBeUndefined();
      expect(propertyTaxInputSchema.safeParse(body).success, objectType).toBe(true);
      // 값이 비어 있어도 화면에 없는 칸이라 막지 않는다
      expect(firstInvalidStep({ ...filled, buildingOwner: "", landOwner: "", housingBuildingValue: "", landStdValue: "" }), objectType).toBeNull();
    }
  });

  it("주택 전용 키 전수 — Zod가 objectType으로 제한하는 키는 비주택 body에 하나도 실리지 않는다", () => {
    const HOUSING_ONLY = [
      "isOneHousehold",
      "priorYearPublishedPrice",
      "housingBuildingValue",
      "previousYearHousingBaseTax",
      "previousYearHousingUrbanTax",
    ];
    const stale: Partial<FormState> = {
      isOneHousehold: true,
      priorYearPublishedPrice: "100,000,000",
      housingBuildingValue: "50,000,000",
      housingTaxCapEnabled: true,
      housingPreviousYearTax: "100,000",
      housingPreviousUrbanTax: "50,000",
      isUrbanArea: true,
      ownershipType: "house_split",
      buildingOwner: "갑",
      landOwner: "을",
      landStdValue: "1",
      buildingType: "general",
      fireHazardClass: "large_fire_hazard",
      vesselType: "luxury",
    };
    for (const objectType of ["building", "vessel", "aircraft", "land"] as const) {
      const body = buildPropertyTaxRequestBody({
        ...INITIAL_FORM,
        ...stale,
        objectType,
        publishedPrice: "300,000,000",
        // 도시지역 종합합산은 지목 질문(시행령 §111 1호 — RO2612 별건 3)이 필수다 — 이 테스트의 축(주택 전용 키)과 무관하게 답을 채운다
        ...(objectType === "land" ? { landTaxType: "comprehensive_aggregate" as const, otherComprehensiveValue: "0", urbanExcludedLandCategory: "no" as const } : {}),
      });
      for (const k of HOUSING_ONLY) {
        const v = body[k];
        expect(v === undefined || v === false, `${objectType}.${k}`).toBe(true);
      }
      expect(propertyTaxInputSchema.safeParse(body).success, objectType).toBe(true);
    }
  });
});
