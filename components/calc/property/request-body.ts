/**
 * 재산세 폼 상태 → API 요청 본문 변환 (④ — 순수 함수, 테스트 anchor 대상).
 * `shared.ts` 800줄 분리(PSA-E4)로 이동 — `shared.ts`가 재수출하므로 import 경로는 그대로다.
 */
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { getZoneAreaMultiplier } from "@/lib/tax-engine/local-tax-zone-multiplier";
import { buildingWireFields } from "@/lib/calc/property-separate-requirements";
import { demolishedWireFields } from "@/lib/calc/property-separate-requirements";
import { lowValueWireFields } from "@/lib/calc/property-separate-requirements";
import {
  landSplitBodyFields,
  landSplitRequiredFromForm,
} from "@/lib/calc/property-land-split-inputs";
import { sendsPriorNonHousingUrbanTaxFor } from "@/lib/calc/property-required-inputs";
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { jeonseFraudPropertyArticle } from "@/lib/tax-engine/legal-codes";
import { resolvePropertyTaxBaseDate } from "@/lib/tax-engine/property-separate-requirements";
import { needsUrbanLandCategoryAnswer } from "@/lib/calc/property-required-inputs";
import type { FormState } from "./shared";

/** 이 폼이 연 합산 칸 — 별도합산 필지·분리과세(공장·목장) 필지는 ④와 같은 객체로 분류 면적을 미리 판정한다. */
export function landSplitRequired(form: FormState) {
  return landSplitRequiredFromForm({
    landTaxType: form.landTaxType,
    separateAggregateItem: form.landTaxType === "separate_aggregate" ? buildSeparateAggregateItem(form) : undefined,
    separateTaxationItem: form.landTaxType === "separated" ? buildSeparateTaxationItem(form) : undefined,
    publishedPrice: parseAmount(form.publishedPrice) ?? 0,
  });
}

/** 별도합산 단일 필지 — 와이어 `separateAggregateItem`. ⑧의 합산 칸 요구 판정(미리보기)도 같은 객체를 쓴다. */
function buildSeparateAggregateItem(form: FormState) {
  const landArea = parseDecimal(form.saLandArea);
  const publishedTotal = parseAmount(form.publishedPrice) ?? 0;
  const officialLandPrice = landArea > 0 ? Math.floor(publishedTotal / landArea) : 0;

  return {
    id: "parcel-1",
    jurisdictionCode: "000000",
    landArea,
    officialLandPrice,
    // 공장용지도 기준면적은 바닥면적 × 배율(§101①1호)이라 바닥면적을 함께 싣는다 — ⑧(위)이 요구하는
    // 값이다. 종전엔 공장용지일 때 이 값을 빼서 엔진이 「건축물 없음」으로 종합합산 처리했다.
    ...(form.saDemolished
      ? {
          // 철거 — 요구된 칸만 싣는다(주택·2024.6.1. 전은 바닥면적·용도지역 요구 0 · 숨은 stale 값 미전송). ⑧·⑫와 같은 엔진 술어.
          ...(form.saIsFactory ? { isFactory: true } : {}),
          ...demolishedWireFields(demolishedFormValues(form)),
        }
      : {
          ...(form.saIsFactory ? { isFactory: true } : {}),
          // 비철거 — 허가(영 §101① 단서 · PSA-E3)는 시행본이 요건을 둘 때만, 용도지역·바닥면적은 사슬이 읽을 때(허가 «예» 또는 허가 칸 없는 시행본)만 싣는다(PSA-S2 · 숨은 stale 값 미전송).
          // 철거 경로는 위 분기의 `demolishedPermit`이 허가를 맡는다.
          ...buildingWireFields({
            permit: form.saBuildingPermit,
            zoningDistrict: form.saZoningDistrict,
            buildingFloorArea: parseDecimal(form.saBuildingFloorArea) || undefined,
          }),
          // 영 §101①2호 나·다목 — 엔진 걷기가 읽는 칸만
          ...lowValueWireFields(lowValueFormValues(form)),
        }),
  };
}

/** 폼 상태 → 저가 건축물 부속토지 어댑터 입력(④·⑤·⑧ 공용) */
export function lowValueFormValues(form: FormState) {
  return {
    demolished: form.saDemolished,
    isFactory: form.saIsFactory,
    zoningDistrict: form.saZoningDistrict,
    permit: form.saBuildingPermit,
    landArea: parseDecimal(form.saLandArea) || undefined,
    buildingFloorArea: parseDecimal(form.saBuildingFloorArea) || undefined,
    buildingStandardValue: parseAmount(form.saBuildingStdValue) || undefined,
    landStandardValue: parseAmount(form.publishedPrice) || undefined,
    corporateOwned: form.saCorporateOwned,
    usedAsWorkplace: form.saUsedAsWorkplace,
  };
}

/** 폼 상태 → 철거 요건 어댑터 입력(`lib/calc/property-separate-requirements.ts`) */
export function demolishedFormValues(form: FormState) {
  return {
    date: form.saDemolishedDate,
    kind: form.saDemolishedKind,
    permit: form.saDemolishedPermit,
    otherUse: form.saDemolishedOtherUse,
    vacantHouse: form.saDemolishedVacantHouse,
    publicUse: form.saDemolishedPublicUse,
    publicUsePaid: form.saDemolishedPublicUsePaid,
    isFactory: form.saIsFactory,
    buildingFloorArea: parseDecimal(form.saBuildingFloorArea) || undefined,
    zoningDistrict: form.saZoningDistrict,
  };
}

/**
 * 소유 형태 라디오의 «유효한 값». `house_split`(주택 건물·부속토지 분리 §107①2호)은 주택에만 있는 선택지다 —
 * 다른 물건으로 바꾼 뒤 남은 값(stale)은 없는 것으로 본다. 그대로 보내면 `housingBuildingValue`가 주택 전용이라 ⑫가 400이 되고,
 * ⑧은 화면에 없는 칸(건물·토지 소유자·시가표준액)을 요구한다. ④·⑧이 같은 함수를 쓴다(`isOneHousehold`와 같은 패턴 — 미러링·초기화 없음).
 */
export function effectiveOwnershipType(form: FormState): FormState["ownershipType"] {
  return form.ownershipType === "house_split" && form.objectType !== "housing" ? undefined : form.ownershipType;
}

/**
 * recompute(§118 본문 — 직전 과세표준 재산정) 선택지를 여는 대상: 건축물·선박·항공기·토지(종합합산·별도합산·종합합산 이관분이 있는 분리과세).
 * 선박·항공기는 시행령 §118에 계산방법 명문이 없어(1호 토지·2호 주택 및 건축물만) 건축물 방법을 따른다(엔진 상한 적용 시 고지).
 * Step 3 위젯·④ 변환·⑧(`validateStep(3)`)이 같은 술어를 쓴다(UI 통과↔변환 누락 모순 방지).
 * 별도합산·분리과세 이관은 엔진이 분류별(별도합산분 또는 분리과세분 · 종합합산 이관분) 직전 세율로 재산정한다(`property-land-split-tax.ts`).
 */
export function isRecomputeTarget(form: FormState): boolean {
  return (
    form.objectType === "building" ||
    form.objectType === "vessel" ||
    form.objectType === "aircraft" ||
    (form.objectType === "land" &&
      (form.landTaxType === "comprehensive_aggregate" ||
        form.landTaxType === "separate_aggregate" ||
        // 분리과세는 면적 한도 초과(공장·목장)로 종합합산 이관분이 생길 때만 — 요구 술어 파생이라 ⑧·④·위젯이 같이 따라온다
        (form.landTaxType === "separated" && landSplitRequired(form).otherComprehensive)))
  );
}

/** 분리과세 — 와이어 `separateTaxationItem`. ⑧의 합산 칸 요구 판정(미리보기: 공장·목장 면적 한도 초과)도 같은 객체를 쓴다(④와 ⑧이 어긋나지 않게). */
export function buildSeparateTaxationItem(form: FormState): Record<string, unknown> {
  const st: Record<string, unknown> = {};
  switch (form.stSeparatedType) {
    case "farmland":      st.isFarmland = true; break;
    case "livestock":
      st.isLivestockFarm = true;
      // §102①3호 면적 한도 — 미입력은 엔진이 던진다(추정 금지). validate가 먼저 막는다.
      st.pastureTotalLandArea = parseDecimal(form.stPastureTotalLandArea) ?? undefined;
      st.pastureLivestockType = form.stPastureLivestockType || undefined;
      st.pastureLivestockCount = parseDecimal(form.stPastureLivestockCount) ?? undefined;
      st.pastureHasFacility = form.stPastureHasFacility;
      st.pastureHasGrassland = form.stPastureHasGrassland;
      st.pastureHasFodder = form.stPastureHasFodder;
      st.pastureIsUrbanArea = form.stPastureIsUrbanArea;
      st.pastureOwnedBefore1990 = form.stPastureOwnedBefore1990;
      break;
    case "forest":        st.isProtectedForest = true; break;
    case "factory": {
      st.isFactoryLand = true;
      if (form.stFactoryLocation) st.factoryLocation = form.stFactoryLocation;
      // §102①1호 면적 한도 — 미입력은 엔진이 던진다(추정 금지). validate가 먼저 막는다.
      st.factoryTotalLandArea = parseDecimal(form.stFactoryTotalLandArea) ?? undefined;
      st.factoryFloorArea = parseDecimal(form.stFactoryFloorArea) ?? undefined;
      st.factoryAreaRatePercent = parseDecimal(form.stFactoryAreaRatePercent) ?? undefined;
      st.factoryIsRestrictedZone = form.stFactoryIsRestrictedZone;
      st.factoryAdditionalRecognizedArea =
        parseDecimal(form.stFactoryAdditionalRecognizedArea) ?? undefined;
      // 별표6 3호바 — 표(비고 2-나·다·라)와 10% 상한은 엔진이 산출한다 (E4-06).
      st.factoryEmployeeSportsFacility = {
        employeeCount: parseDecimal(form.stFactorySportsEmployeeCount) ?? undefined,
        entityType:
          form.stFactorySportsEntityType === "corporation" ||
          form.stFactorySportsEntityType === "individual"
            ? form.stFactorySportsEntityType
            : undefined,
        playgroundArea: parseDecimal(form.stFactorySportsPlaygroundArea) ?? undefined,
        tennisCourtArea: parseDecimal(form.stFactorySportsCourtArea) ?? undefined,
        indoorFloorArea: parseDecimal(form.stFactorySportsIndoorFloorArea) ?? undefined,
        indoorZoneMultiplier: form.stFactorySportsZoningDistrict
          ? getZoneAreaMultiplier(form.stFactorySportsZoningDistrict)?.multiplier
          : undefined,
      };
      st.factoryIsUnpermitted = form.stFactoryIsUnpermitted;
      break;
    }
    case "saltfield":     st.isSaltField = true; break;
    case "terminal":      st.isTerminalOrParking = true; break;
    case "golf_member":   st.isGolfCourse = true; st.golfCourseType = "member"; break;
    case "entertainment": st.isHighClassEntertainment = true; break;
  }
  return st;
}

/**
 * 전세사기피해주택 경감(지방세특례제한법 §36의4②) 칸이 **화면에 보이는가** — 주택일 때만(Step0 위젯 노출 조건과 같은 술어).
 * ④ 변환·⑧(`validateStep(0)`)·위젯이 이것을 쓴다 — 다른 물건으로 바꾼 뒤 숨은 토글 값(stale)이 계산을 막거나(⑧) body에 실려
 * ⑫가 400이 되는(④) 막다른 길을 만들지 않는다(3중 패턴).
 */
export function isJeonseFraudInputVisible(form: FormState): boolean {
  return form.objectType === "housing";
}

/** 최초 납세의무 성립 연도 칸 파싱 — 4자리 연도이고 ⑫와 같은 범위(`PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEAR_MIN~MAX`)일 때만 인정 */
export function parseLiabilityYear(raw: string): number | undefined {
  if (!/^\d{4}$/.test(raw.trim())) return undefined;
  const year = Number(raw.trim());
  return year >= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEAR_MIN && year <= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_YEAR_MAX
    ? year
    : undefined;
}

/** ④ — 토글 ON ∧ 칸이 보일 때만 3필드를 싣는다(값이 비면 그 필드는 생략 → 엔진·⑫가 «필수» 처리) */
export function jeonseFraudWireFields(form: FormState): Record<string, unknown> {
  if (!isJeonseFraudInputVisible(form) || !form.isJeonseFraudVictimHouse) return {};
  const area = parseDecimal(form.jeonseFraudExclusiveArea);
  const year = parseLiabilityYear(form.jeonseFraudFirstLiabilityYear);
  return {
    isJeonseFraudVictimHouse: true,
    ...(area > 0 && area <= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_AREA_MAX && { jeonseFraudExclusiveArea: area }),
    ...(year !== undefined && { jeonseFraudFirstLiabilityYear: year }),
  };
}

/** 화면은 `targetDate`를 보내지 않으므로 올해 과세기준일의 항 번호 */
const currentArticle = () => jeonseFraudPropertyArticle(resolvePropertyTaxBaseDate().getUTCFullYear());

/** ⑧ — 토글 ON ∧ 칸이 보일 때 전용면적·최초 성립 연도 필수(자동 추정 금지) */
export function jeonseFraudInputError(form: FormState): string | null {
  if (!isJeonseFraudInputVisible(form) || !form.isJeonseFraudVictimHouse) return null;
  const area = parseDecimal(form.jeonseFraudExclusiveArea);
  if (!(area > 0 && area <= PROPERTY_CONST.JEONSE_FRAUD_PROPERTY_AREA_MAX))
    return `전세사기피해주택 재산세 경감(${currentArticle()})은 전용면적이 필요합니다 — 60㎡ 이하 50%·초과 25%라서 추정하지 않습니다.`;
  if (parseLiabilityYear(form.jeonseFraudFirstLiabilityYear) === undefined)
    return `전세사기피해주택 재산세 경감(${currentArticle()})은 재산세 납세의무가 최초로 성립한 과세기준일(6월 1일)의 연도 4자리가 필요합니다(2000~2100).`;
  return null;
}

/** 폼 상태 → API 요청 본문 변환 (순수 함수 — 테스트 anchor 대상) */
export function buildPropertyTaxRequestBody(form: FormState): Record<string, unknown> {
  const body: Record<string, unknown> = {
    objectType: form.objectType,
    publishedPrice: parseAmount(form.publishedPrice) ?? 0,
    // 1세대1주택 토글은 주택 화면에만 있다 — 다른 물건으로 바꾼 뒤 남은 값(stale)을 보내면 ⑫가 400이 된다(막다른 길)
    isOneHousehold: form.objectType === "housing" && form.isOneHousehold,
    // 도시지역분은 §112① 「토지등」만 — 선박·항공기는 토글이 숨으므로 다른 물건에서 남은 값(stale)을 보내지 않는다
    isUrbanArea: form.isUrbanArea && form.objectType !== "vessel" && form.objectType !== "aircraft",
    // 전세사기피해주택 재산세 경감(§36의4) — 주택 ∧ 토글 ON일 때만(stale 미전송)
    ...jeonseFraudWireFields(form),
  };

  // 주택 과세표준상한제(§110③) — 직전연도 공시가격 (주택 + 값>0 시에만 전송)
  if (form.objectType === "housing") {
    const priorPrice = parseAmount(form.priorYearPublishedPrice);
    if (priorPrice !== null && priorPrice > 0) {
      body.priorYearPublishedPrice = priorPrice;
    }
    // 주택 건물분 소방분(§146④ 단서) — 건축물 부분 시가표준액 (값>0 시에만 전송)
    const bldgValue = parseAmount(form.housingBuildingValue);
    if (bldgValue !== null && bldgValue > 0) {
      body.housingBuildingValue = bldgValue;
    }
    // 주택 세부담상한 경과조치(부칙 제15조) — 토글 ON + 직전본세 값>0 시에만 전송 (게이트=필드 존재 → 종부세 호출 불변)
    if (form.housingTaxCapEnabled) {
      const prevHousingTax = parseAmount(form.housingPreviousYearTax);
      if (prevHousingTax !== null && prevHousingTax > 0) {
        body.previousYearHousingBaseTax = prevHousingTax;
      }
      // v2 도시지역분 세부담상한(§118 본문) — 도시지역 + 직전 도시지역분 값>0 시에만 전송
      if (form.isUrbanArea) {
        const prevUrban = parseAmount(form.housingPreviousUrbanTax);
        if (prevUrban !== null && prevUrban > 0) {
          body.previousYearHousingUrbanTax = prevUrban;
        }
      }
    }
  }

  if (form.objectType === "building") {
    body.buildingType = form.buildingType;
    // 화재위험 중과 (§146③2호·2의2호) — building + ≠none 만 전송
    if (form.fireHazardClass && form.fireHazardClass !== "none") {
      body.fireHazardClass = form.fireHazardClass;
    }
  }

  // 선박 유형 — §111①4호 가목 고급선박(5%) / 나목 일반선박(0.3%)
  if (form.objectType === "vessel") {
    body.vesselType = form.vesselType;
  }

  if (form.objectType === "land" && form.landTaxType) {
    body.landTaxType = form.landTaxType;
    // 지목 질문(시행령 §111 1호) — 도시지역 종합합산·별도합산일 때만 전송(⑧·⑫와 같은 술어). 도시지역을 끄거나 분리과세로 바꾼 뒤 남은 답(stale)은 보내지 않는다.
    // 직전 도시지역분 전송(아래 `sendsPriorNonHousingUrbanTaxFor`)보다 앞에 있어야 「예」면 직전 도시지역분도 보내지 않는다.
    if (needsUrbanLandCategoryAnswer(form) && form.urbanExcludedLandCategory !== "") {
      body.urbanExcludedLandCategory = form.urbanExcludedLandCategory;
    }

    if (form.landTaxType === "separate_aggregate") {
      body.separateAggregateItem = buildSeparateAggregateItem(form);
    }

    if (form.landTaxType === "separated") {
      body.separateTaxationItem = buildSeparateTaxationItem(form);
    }
  }

  // 같은 관할구역 합산 입력(§113①) — 이 필지가 그 분류 면적을 가질 때만 전송(요구 술어 = ⑫ Zod와 동일)
  if (form.objectType === "land") Object.assign(body, landSplitBodyFields(landSplitRequired(form), form));

  // 주택은 세부담상한 미적용 (지방세법 §122 단서) — 전년도 세액 미전송 (엔진·UI 동기화)
  if (form.objectType !== "housing") {
    if (form.taxCapMode === "recompute" && isRecomputeTarget(form)) {
      const prevBase = parseAmount(form.previousYearTaxBase);
      if (prevBase !== null && prevBase > 0) {
        body.taxCapMode = "recompute";
        body.previousYearTaxBase = prevBase;
      }
    } else {
      const prevTax = parseAmount(form.previousYearTax);
      if (prevTax !== null && prevTax > 0) {
        body.previousYearTax = prevTax;
      }
      // 직전 도시지역분(§122 괄호 「각각의 세액」) — 엔진이 읽는 경우(Step3 칸이 보이는 조건)면 직전 본세 유무와 관계없이 전송.
      // 0원 = 직전 연도 도시지역분 없음(⑧·⑫가 받는 입력) — 그대로 보내 엔진이 확인 필요 안내를 낸다.
      const prevUrban = parseAmount(form.previousYearUrbanTax);
      if (
        form.previousYearUrbanTax.trim() !== "" &&
        prevUrban >= 0 &&
        sendsPriorNonHousingUrbanTaxFor(body as Parameters<typeof sendsPriorNonHousingUrbanTaxFor>[0])
      ) {
        body.previousYearUrbanTax = prevUrban;
      }
    }
  }

  // ── 납세의무자(§107) — ownershipType 입력 시에만 전송 ──
  // 미입력(undefined / "sole") → taxpayerInfo 미포함 → 엔진 납세의무자 판정 생략
  const ownershipType = effectiveOwnershipType(form);
  if (ownershipType && ownershipType !== "sole") {
    // ── §107①2호: 건물·부속토지 소유자 분리 (house_split 전용 분기) ──
    if (ownershipType === "house_split") {
      const buildingOwner = form.buildingOwner.trim();
      const landOwner = form.landOwner.trim();
      if (buildingOwner || landOwner) {
        body.taxpayerInfo = {
          registeredOwner: buildingOwner || landOwner, // 형식 충족 (대표는 엔진이 시가표준액으로 판정)
          isHouseSplit: true,
          buildingOwner: buildingOwner || undefined,
          landOwner: landOwner || undefined,
          landStdValue: parseAmount(form.landStdValue) ?? undefined,
        };
        // 건축물 시가표준액 — 기존 housingBuildingValue 재사용 (§146④와 동일 필드)
        const bldgValue = parseAmount(form.housingBuildingValue);
        if (bldgValue !== null && bldgValue > 0) {
          body.housingBuildingValue = bldgValue;
        }
      }
    } else {
    const registeredOwner = form.registeredOwner.trim();
    if (registeredOwner) {
      const info: Record<string, unknown> = { registeredOwner };

      if (ownershipType === "co" && form.coOwners && form.coOwners.length > 0) {
        info.coOwnershipShares = form.coOwners
          .filter((c) => c.id.trim() && !isNaN(parseFloat(c.ratio)) && parseFloat(c.ratio) > 0)
          .map((c) => ({ ownerId: c.id.trim(), shareRatio: parseFloat(c.ratio) }));
      }

      if (ownershipType === "trust") {
        info.isTrust = true;
        const settlor = form.settlor.trim();
        if (settlor) info.settlor = settlor;
      }

      if (ownershipType === "inherit") {
        info.isInheritanceUnregistered = true;
        // 행 기반 → {name, shareRatio?, birthDate?}[] (빈 필드 생략). 엔진 selectMainHeir가 §53 판정.
        const heirs = form.heirs
          .filter((h) => h.name.trim())
          .map((h) => {
            const heir: { name: string; shareRatio?: number; birthDate?: string } = {
              name: h.name.trim(),
            };
            const share = parseFloat(h.shareRatio);
            if (!isNaN(share) && share > 0) heir.shareRatio = share;
            if (h.birthDate.trim()) heir.birthDate = h.birthDate.trim();
            return heir;
          });
        if (heirs.length > 0) info.heirs = heirs;
      }

      // ── 기타 6종 §107 ──
      if (ownershipType === "clan") {
        // 종중재산 미신고 §107②3호 — 공부상 소유자가 납세의무자 (isClanProperty=true)
        info.isClanProperty = true;
      }

      if (ownershipType === "installment") {
        // 연부 매수계약자 §107②4호
        const buyer = form.installmentBuyer.trim();
        if (buyer) info.installmentBuyer = buyer;
      }

      if (ownershipType === "project") {
        // 환지 체비지·보류지 사업시행자 §107②6호
        const operator = form.projectOperator.trim();
        if (operator) info.projectOperator = operator;
      }

      if (ownershipType === "import") {
        // 외국인 항공기·선박 수입자 §107②7호
        const imp = form.importer.trim();
        if (imp) info.importer = imp;
      }

      if (ownershipType === "bankruptcy") {
        // 파산재단 §107②8호 — 공부상 소유자가 납세의무자 (isBankruptcyEstate=true)
        info.isBankruptcyEstate = true;
      }

      if (ownershipType === "unclear") {
        // 소유권 귀속 불명 시 사용자 §107③
        const unclear = form.unclearUser.trim();
        if (unclear) info.ownershipUnclearUser = unclear;
      }

      // 사실상 소유자 불일치
      const actualOwner = form.actualOwner.trim();
      if (actualOwner && actualOwner !== registeredOwner) {
        info.actualOwner = actualOwner;
      }

      body.taxpayerInfo = info;
    }
    } // end else (house_split 이외)
  }

  return body;
}
