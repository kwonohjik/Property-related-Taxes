/**
 * 건물 기준시가 폼 **검증** — `building-std-price-form.ts`에서 분리(800줄 정책).
 *
 * 그 파일은 **폼 타입·초기값·엔진 input 변환**을 맡고, 이 파일은 **검증**만 맡는다.
 * 방향은 한쪽뿐이다 — 이 파일이 `toEngineInput`을 쓰고, 그쪽은 여기를 참조하지 않는다.
 *
 * 종전 import 경로 호환을 위해 `building-std-price-form.ts`가 재export한다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import {
  hasUsageIndexYear,
  hasLocationIndexYear,
  resolveMechParkingFormula,
  normalUseRatioError,
  remodelYearError,
  builtYearOrderError,
} from "@/lib/tax-engine/data/building-standard-price";
import {
  isSecondFormulaRequirementViolated,
  usesPriorStdPriceSubstitute,
} from "@/lib/tax-engine/same-adjustment-period-std-price";
import { isSec1648Applied } from "@/lib/calc/building-std-price-sec1648";
import { priorUsageChoiceOf } from "@/lib/calc/building-std-prior-usage";
import { effectivePrevUsageNo } from "@/lib/calc/building-std-prior-usage";
import {
  MAX_YEAR,
  buildAncillary,
  intOrUndef,
  transferYearVisible,
  acquisitionEventDateVisible,
  deriveYearFromEventDate,
  parseNos,
  type BuildingStdPriceFormState,
} from "./building-std-price-form";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";

/** 복합 부분 + 부속시설 검증(상증·양도 공용). forTransfer=양도(취득시 용도 필수·조정률 금지). 통과 = null. */
function validateCompositeParts(f: BuildingStdPriceFormState, forTransfer: boolean): string | null {
  const parts = f.compositeParts;
  if (parts.length === 0) return "복합구조: 부분을 1개 이상 입력하세요.";
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const n = i + 1;
    if (!p.structureKey) return `복합 부분 ${n}: 구조를 선택하세요.`;
    if (intOrUndef(p.usageNo) === undefined) return `복합 부분 ${n}: ${forTransfer ? "양도시 " : ""}용도를 선택하세요.`;
    if (forTransfer && intOrUndef(p.acqUsageNo) === undefined) return `복합 부분 ${n}: 취득시 용도를 선택하세요.`;
    if (!(parseDecimal(p.floorArea) > 0)) return `복합 부분 ${n}: 면적(㎡)을 입력하세요.`;
    if (!forTransfer) {
      if (p.adjustmentRate && parseDecimal(p.adjustmentRate) < 0) return `복합 부분 ${n}: 조정률은 0 이상이어야 합니다.`;
      if (p.sharedAdjustmentRate && parseDecimal(p.sharedAdjustmentRate) < 0)
        return `복합 부분 ${n}: 공용 조정률은 0 이상이어야 합니다.`;
      for (const no of parseNos(p.adjustmentNos) ?? [])
        if (no < 1 || no > 36) return `복합 부분 ${n}: 조정률 번호는 1~36입니다.`;
      for (const no of parseNos(p.sharedAdjustmentNos) ?? [])
        if (no < 1 || no > 36) return `복합 부분 ${n}: 공용 조정률 번호는 1~36입니다.`;
    }
  }
  // 부속시설 — 종류별·단일 합계 동시 입력 차단
  const hasList = buildAncillary(f.ancillaryAreas).length > 0;
  const hasLegacy = parseDecimal(f.sharedFacilityArea) > 0;
  if (hasList && hasLegacy) return "부속시설: 종류별 면적과 단일 합계를 동시에 입력할 수 없습니다.";
  // 상증: 부속 면적 있으면 1개 이상 부분에 공용 조정률(또는 번호) 지정
  if (!forTransfer && (hasList || hasLegacy)) {
    const anyShared = parts.some((p) => p.sharedAdjustmentRate !== "" || p.sharedAdjustmentNos !== "");
    if (!anyShared) return "공용시설 면적을 입력하면 1개 이상 부분에 공용 조정률을 지정하세요.";
  }
  return null;
}

/**
 * 상속·증여 경로 B 부수토지 평가액(§61①1호) = 대지면적 × ㎡당 개별공시지가.
 * 모달에서 위치지수 산정용으로 이미 입력한 토지 정보로 산출 → 호출부가 부수토지 필드에 자동 전달(중복 입력 제거).
 * 양도이거나 면적·단가 미입력이면 0(전달 안 함). 라운딩은 StandardPriceInput(단가×면적 floor)과 일치.
 */
export function computeValuationLandTotal(f: BuildingStdPriceFormState): number {
  if (f.taxType !== "inheritance_gift") return 0;
  if (f.landParcelMode) {
    return f.landParcels.reduce((sum, p) => {
      const area = parseDecimal(p.areaM2);
      const price = parseAmount(p.pricePerM2);
      return area > 0 && price > 0 ? sum + multiplyByArea(price, area) : sum;
    }, 0);
  }
  const area = parseDecimal(f.landAreaM2);
  const price = parseAmount(f.valLandPrice);
  return area > 0 && price > 0 ? multiplyByArea(price, area) : 0;
}

/**
 * 계산서 일자(완성형 YYYY-MM-DD)의 연도와 연도 Select 가 다르면 사유를 돌려준다. 미완성·미입력 일자는 판정하지 않는다.
 * 연도 도출은 상증 평가연도와 같은 `deriveYearFromEventDate` 다.
 */
function eventDateYearError(
  date: string,
  year: number | undefined,
  dateLabel: string,
  yearLabel: string,
): string | null {
  const dy = intOrUndef(deriveYearFromEventDate(date));
  if (dy === undefined || year === undefined || dy === year) return null;
  return `${dateLabel}(${date})의 연도(${dy})가 ${yearLabel}(${year})와 다릅니다. ${dateLabel} 또는 ${yearLabel}를 맞추세요.`;
}

/** 검증(⑧). 엔진 silent-fallback 식별표와 동기화. 통과 = null. */
export function validateBuildingStdPriceForm(f: BuildingStdPriceFormState): string | null {
  const builtYear = intOrUndef(f.builtYear);
  if (builtYear === undefined || builtYear < 1900 || builtYear > MAX_YEAR) {
    return "신축연도를 입력하세요.";
  }

  // VII-37 정상사용면적비율 — 엔진(`selectSpecialAdjustment`)과 **같은 술어를 같은 인자로** 부른다.
  // 아래 모드별 early return 들보다 앞에 두어야 전 경로(단일·복합·부분)를 덮는다.
  // normalUseRatio 는 PART_FEATURE_KEYS 라 폼 전역(adjustmentFeatures)과 부분(specialFeatures) 양쪽에 올 수 있다.
  for (const feats of [f.adjustmentFeatures, ...f.compositeParts.map((p) => p.specialFeatures)]) {
    const ratioError = normalUseRatioError(feats?.normalUseRatio);
    if (ratioError) return ratioError;
  }

  // 복합구조(부분별 면적)·공동주택 환산(자체 연면적)은 건물 연면적 불요
  const skipFloorArea =
    f.compositeMode || (f.taxType === "transfer" && f.apartmentConversionMode);

  if (f.isMechanicalParking) {
    const cnt = intOrUndef(f.parkingLotCount);
    if (cnt === undefined || cnt <= 0) return "기계식주차 주차대수를 입력하세요.";
  } else if (!skipFloorArea) {
    if (!(parseDecimal(f.floorArea) > 0)) return "건물 연면적(㎡)을 입력하세요.";
  }

  if (f.taxType === "inheritance_gift") {
    const y = intOrUndef(f.valuationYear);
    if (y === undefined) return "상속·증여일을 입력하세요.";

    // 신축연도 ≤ 평가연도 — 아래 대수선 검증보다 **앞**에 둔다. 둘 다 어긋난 입력에서
    // 「대수선이 신축보다 앞선다」가 아니라 근본 원인인 신축연도를 먼저 알려주기 위해서다.
    const builtErr = builtYearOrderError(builtYear, y, "평가연도");
    if (builtErr) return builtErr;

    // 대수선(리모델링)연도 — 엔진(`calcEffectiveResidualRate`)과 **같은 술어를 같은 인자로** 부른다.
    // 잔가율 할증은 상증에만 적용되므로 이 분기에 둔다.
    const remodelErr = remodelYearError(intOrUndef(f.remodelYear), builtYear, y);
    if (remodelErr) return remodelErr;

    if (f.isMechanicalParking) {
      if (resolveMechParkingFormula(y) === undefined) return `${y}년 기계식주차 단가 자료가 없습니다.`;
      return null;
    }
    if (!hasUsageIndexYear(y) || !hasLocationIndexYear(y)) return `${y}년 지수 자료가 없습니다.`;

    // 구조·용도: 복합구조는 부분별, 그 외 단일
    if (f.compositeMode) {
      const partsErr = validateCompositeParts(f, false);
      if (partsErr) return partsErr;
    } else {
      if (!f.valStructureKey) return "건물 구조를 선택하세요.";
      if (!(intOrUndef(f.valUsageNo) !== undefined)) return "건물 용도를 선택하세요.";
    }

    // 공시지가: 다필지(면적가중평균) 또는 단일
    if (f.landParcelMode) {
      // 한쪽만 입력한 행은 ④·합계·미리보기가 조용히 빼 버린다(부수토지·위치지수 가중평균이 달라진다) — 막는다.
      // 두 칸 모두 빈 행은 입력 없음으로 본다.
      for (let i = 0; i < f.landParcels.length; i++) {
        const p = f.landParcels[i];
        if (parseDecimal(p.areaM2) > 0 !== parseAmount(p.pricePerM2) > 0) {
          return `다필지: 필지 ${i + 1}의 면적과 ㎡당 공시지가를 모두 입력하세요(한쪽만 입력하면 그 필지가 계산에서 빠집니다).`;
        }
      }
      const valid = f.landParcels.filter((p) => parseDecimal(p.areaM2) > 0 && parseAmount(p.pricePerM2) > 0);
      if (valid.length === 0) return "다필지: 면적·㎡당 공시지가를 1개 이상 입력하세요.";
    } else if (!(parseAmount(f.valLandPrice) > 0)) {
      return "㎡당 개별공시지가를 입력하세요.";
    }

    if (!f.compositeMode && f.adjustmentMode === "manual" && f.manualAdjustmentRate && parseDecimal(f.manualAdjustmentRate) < 0) {
      return "조정률은 0 이상이어야 합니다.";
    }
    return null;
  }

  // 양도
  const acqY = intOrUndef(f.acquisitionYear);

  /**
   * **연도 순서** — 취득 전에 양도할 수는 없다.
   *
   * 🔴 종전에는 **어느 경로도** 이것을 보지 않아, 역순 입력(취득 2020 · 양도 2010)이
   *    일반 2시점·복합·단일시점(양도)·기계식 **네 경로 전부에서** 경고 없이 끝까지
   *    계산됐다(실측: 취득 107,800,000 · 양도 95,000,000).
   *    형제 모듈은 이미 같은 규칙을 쓴다 — 양도세 `transfer-tax-validate-asset.ts:69·107`,
   *    주식양도세 `stock-transfer-tax-validate.ts:279`. 이 계산기만 예외였다.
   *
   * ⚠️ **`transferYearVisible` leaf 를 거친다.** 양도연도 칸은 공동주택 환산·취득 전용
   *    모드에서 숨으므로, 그 상태의 stale 값으로 차단하면 화면에 없는 칸 때문에 막히는
   *    dead-end 가 된다(F-16 의 실패모드).
   */
  if (transferYearVisible(f)) {
    const tY = intOrUndef(f.transferYear);
    if (acqY !== undefined && tY !== undefined && tY < acqY) {
      return `양도연도(${tY})가 취득연도(${acqY})보다 빠릅니다. 취득 후에만 양도할 수 있습니다.`;
    }
    // 신축연도 ≤ 양도연도 — 상증 평가연도 축과 **같은 leaf** 를 쓴다.
    // 양도연도 칸이 숨는 모드(공동주택 환산·취득 전용)는 위 가시성 leaf 가 이미 걸러낸다.
    if (tY !== undefined) {
      const builtErr = builtYearOrderError(builtYear, tY, "양도연도");
      if (builtErr) return builtErr;
    }
    // 일자 ↔ 연도 일치(F-30) — 두 입력이 따로 움직여 공시지가 조회 기준연도·계산서 Ⅰ 일자가 엔진 연도와 어긋나는 것을 막는다.
    const tDateErr = eventDateYearError(f.eventDate, tY, f.secondPointFirstNotice ? "최초고시(공시)일" : "양도일", "양도연도");
    if (tDateErr) return tDateErr;
  }
  if (acquisitionEventDateVisible(f)) {
    const aDateErr = eventDateYearError(f.acquisitionEventDate, acqY, "취득일", "취득연도");
    if (aDateErr) return aDateErr;
  }

  // 공동주택 고시 전 취득 환산(양도 전용) — 취득연도 + 환산 필드만 필요(양도연도 불요)
  if (f.apartmentConversionMode && !f.isMechanicalParking) {
    if (acqY === undefined) return "취득연도를 선택하세요.";
    const ac = f.apartmentConversion;
    if (!(parseAmount(ac.firstNoticeApartmentPrice) > 0)) return "최초고시 공동주택기준시가를 입력하세요.";
    const fnY = intOrUndef(ac.firstNoticeYear);
    if (fnY === undefined) return "최초고시 연도를 입력하세요.";
    if (!(parseDecimal(ac.landAreaM2) > 0)) return "대지(지분)면적을 입력하세요.";
    if (!(parseDecimal(ac.totalFloorArea) > 0)) return "건물 연면적(전유+공용)을 입력하세요.";
    if (!ac.structureKey) return "공동주택 건물 구조를 선택하세요.";
    if (intOrUndef(ac.usageNo) === undefined) return "공동주택 건물 용도를 선택하세요.";
    if (!(parseAmount(ac.firstNoticeLandPrice) > 0)) return "최초고시 시점 ㎡당 공시지가를 입력하세요.";
    if (!(parseAmount(ac.acquisitionLandPrice) > 0)) return "취득당시 ㎡당 공시지가를 입력하세요.";
    if (!(parseAmount(ac.building2001LandPrice) > 0)) return "2001년 건물기준시가 산정용 ㎡당 공시지가를 입력하세요.";
    return null;
  }

  // 양도 복합건물 — 시점별 공시지가 + 부분별(취득/양도 용도). 동일연도·기계식 미지원
  if (f.compositeMode && !f.isMechanicalParking) {
    if (acqY === undefined) return "취득연도를 선택하세요.";
    const tY = intOrUndef(f.transferYear);
    if (tY === undefined) return "양도연도를 선택하세요.";
    if (acqY === tY) return "동일연도 양도(§164⑧)는 복합구조를 지원하지 않습니다.";
    if (!hasUsageIndexYear(tY) || !hasLocationIndexYear(tY)) return `${tY}년 양도시 지수 자료가 없습니다.`;
    const partsErr = validateCompositeParts(f, true);
    if (partsErr) return partsErr;
    if (!(parseAmount(f.transLandPrice) > 0)) return "양도당시 ㎡당 개별공시지가를 입력하세요.";
    if (!(parseAmount(f.acqLandPrice) > 0)) return "취득당시 ㎡당 개별공시지가를 입력하세요.";
    return null;
  }

  const transY = intOrUndef(f.transferYear);

  // 단일 시점 모드 — 그 시점 필드만 검증한다(반대 시점은 폼에서도 숨겨져 입력 경로가 없다).
  // 동일연도(§164⑧)는 취득값이 양도값의 소스라 예외 없이 아래 2시점 검증을 그대로 적용한다.
  // (복합·공동주택 환산은 위에서 이미 return — 여기 도달하지 않는다.)
  if (f.singleTimePoint && !isSec1648Applied(f) && !f.isMechanicalParking) {
    if (f.singleTimePoint === "acquisition") {
      if (acqY === undefined) return "취득연도를 선택하세요.";
      // 취득 ≤2000은 2001년 지수표(산정기준율 환산)라 해당연도 지수 자료를 요구하지 않는다.
      if (acqY >= 2001 && (!hasUsageIndexYear(acqY) || !hasLocationIndexYear(acqY))) {
        return `${acqY}년 지수 자료가 없습니다.`;
      }
      if (!f.acqStructureKey) return "취득당시 건물 구조를 선택하세요.";
      if (intOrUndef(f.acqUsageNo) === undefined) return "취득당시 건물 용도를 선택하세요.";
      if (!(parseAmount(f.acqLandPrice) > 0)) return "취득당시 ㎡당 개별공시지가를 입력하세요.";
      return null;
    }
    if (transY === undefined) return "양도연도를 선택하세요.";
    if (!hasUsageIndexYear(transY) || !hasLocationIndexYear(transY)) {
      return `${transY}년 양도시 지수 자료가 없습니다.`;
    }
    if (!f.transStructureKey) return "양도당시 건물 구조를 선택하세요.";
    if (intOrUndef(f.transUsageNo) === undefined) return "양도당시 건물 용도를 선택하세요.";
    if (!(parseAmount(f.transLandPrice) > 0)) return "양도당시 ㎡당 개별공시지가를 입력하세요.";
    return null;
  }

  if (acqY === undefined) return "취득연도를 선택하세요.";
  if (transY === undefined) return "양도연도를 선택하세요.";

  if (f.isMechanicalParking) {
    if (resolveMechParkingFormula(acqY) === undefined) return `${acqY}년 기계식주차 단가 자료가 없습니다.`;
    if (resolveMechParkingFormula(transY) === undefined) return `${transY}년 기계식주차 단가 자료가 없습니다.`;
    return null;
  }

  // 양도시(당해연도) 검증 — 양도년도 ≥ 2001(일반 산식). 취득은 2000이전이면 산정기준율.
  // 동일연도(§164⑧)는 취득 기준시가를 환산하므로 양도당시 구조·용도·공시지가 불요(toEngineInput과 동기).
  /**
   * §164⑧ 환산 축 — 엔진·④변환·UI 와 **같은 leaf 를 같은 인자로** 쓴다.
   *
   * 🔴 종전에는 이 한 곳만 술어를 손으로 다시 적었고 **하한(양도 ≥ 취득)이 빠져** 있었다
   *    (F-16). 실측(취득 2022 · 양도 2021 · 토글 ON): 여기서는 §164⑧ 축으로 보아
   *    보유월수를 요구하는데 ④·엔진·UI 는 leaf 로 **아니라고** 판정해
   *    ④가 빈 양도 필드를 싣고 엔진이 「양도시: 구조 미선택」으로 throw 했다.
   *    요구한 보유월수 칸도 토글도 UI 가 leaf 로 숨기므로 **해소 불가 차단**이 된다.
   *
   * ⚠️ 「양도연도 < 취득연도」 자체의 차단은 **별건**이다 — 이 술어는 역순을 막지 않고
   *    「그때는 §164⑧ 축이 아니라 일반 2시점 축」이라고 네 층이 같은 답을 내게만 한다.
   */
  const sec1648 = isSec1648Applied(f);
  if (!hasUsageIndexYear(transY) || !hasLocationIndexYear(transY)) return `${transY}년 양도시 지수 자료가 없습니다.`;
  if (!sec1648) {
    if (!f.transStructureKey) return "양도당시 건물 구조를 선택하세요.";
    if (intOrUndef(f.transUsageNo) === undefined) return "양도당시 건물 용도를 선택하세요.";
    if (!(parseAmount(f.transLandPrice) > 0)) return "양도당시 ㎡당 개별공시지가를 입력하세요.";
  }

  // 취득시 — 2000 이전은 2001년 지수표(산정기준율), 이후는 해당연도
  if (!f.acqStructureKey) return "취득당시 건물 구조를 선택하세요.";
  if (intOrUndef(f.acqUsageNo) === undefined) return "취득당시 건물 용도를 선택하세요.";
  if (!(parseAmount(f.acqLandPrice) > 0)) return "취득당시 ㎡당 개별공시지가를 입력하세요.";

  // 동일조정기간(§164⑧) 환산 — 동일연도 자동 + 연도교차 opt-in(위 leaf 가 둘 다 판정한다)
  if (sec1648) {
    const hm = intOrUndef(f.holdingMonths);
    if (hm === undefined || hm <= 0) return "동일조정기간 양도는 보유월수를 입력하세요(1개월 미만=1).";
    const am = intOrUndef(f.adjustMonths);
    if (am === undefined || am <= 0) return "기준시가 조정월수를 입력하세요(연 1회 고시=12).";
    if (f.sameYearFormula === "new") {
      if (!(parseAmount(f.newNoticePrice) > 0)) return "새로운 기준시가 ㎡당 금액을 입력하세요.";
      // 나목 요건 — 양도세 경로(transfer-tax-validate-sec164)·엔진과 같은 술어. 위반 입력은 계산하지 않는다.
      if (isSecondFormulaRequirementViolated("new", hm, am)) {
        return (
          `보유월수(${hm})가 기준시가 조정월수(${am})보다 큽니다. 제2산식(소득세법 시행규칙 §80①1호나목)은 ` +
          "「양도일부터 2월이 되는 날이 속하는 월의 말일까지 새로운 기준시가가 고시된 경우」가 전제이므로 " +
          "이 조합은 성립하지 않습니다. 조정월수를 확인하거나 제1산식(가목)을 선택하세요."
        );
      }
    } else if (
      // §80③2호 대체산정 경로에서는 지수표를 쓰지 않으므로 이 입력이 **불요**하다.
      // 엔진(`usesPriorStdPriceSubstitute`)과 **같은 술어·같은 인자**로 물어야 한다 —
      // 한쪽만 바뀌면 「입력했는데 무시」 또는 「없어도 되는데 차단」이 된다.
      !usesPriorStdPriceSubstitute(intOrUndef(f.acquisitionYear)) &&
      !(parseAmount(f.prevLandPrice) > 0)
    ) {
      return "취득전기(취득연도-1) ㎡당 공시지가를 입력하세요.";
    }
    // 취득전기 용도 — 취득연도 용도가 연도 간 대응표에서 하나로 정해지지 않으면 사용자가 고른다.
    // 화면(칸 노출)·④(prevUsageNo 전송)와 **같은 술어**(`priorUsageChoiceOf`/`effectivePrevUsageNo`).
    if (priorUsageChoiceOf(f) && effectivePrevUsageNo(f) === undefined) {
      return (
        `취득전기(${(intOrUndef(f.acquisitionYear) ?? 0) - 1}년) 용도를 선택하세요. ` +
        "취득당시 용도가 전년 고시에서 하나로 정해지지 않아(전년이 여러 용도이거나 신설 용도) 건물의 실제 용도로 골라야 합니다."
      );
    }
  }
  return null;
}
