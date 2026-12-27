/**
 * 다주택 중과세 — 영 §167의3①12호 가~라목 주택 판정 (Layer 2 내부 모듈)
 *
 * 12호는 주택 수 불산입(①본문 괄호)이면서 중과 배제 각 호의 하나다. 2주택 §167의10①12호, 주택+권리
 * §167의11①11호·②2호·§167의4②2호·③6호가 「제167조의3제1항제12호에 해당하는 주택」을 그대로 받는다.
 * 그래서 주택 수 산정(`countEffectiveHouses`)과 양도 주택 자체의 배제(`determineSurchargeExclusion`)가
 * 이 파일의 같은 술어를 쓴다.
 *
 * multi-house-surcharge-count.ts 800줄 정책 분리(2026-10-20).
 * 의존: 단방향(-count·-exclusion → 본 파일). 본 파일은 둘을 import하지 않는다.
 */

import { MULTI_HOUSE } from "./legal-codes";
import { classifyPopulationDeclineArea, populationDeclineLocationExcluded, populationDeclineLocationOf, toSigunguCode } from "./data/population-decline-areas";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { regionCriteriaOf } from "./multi-house-surcharge-region-criteria";
import { houseLabel } from "./rental-cancellation-deeming";
import type { HouseInfo, PresaleRight } from "./types/multi-house-surcharge.types";

/**
 * 주택이 「수도권정비계획법」 §2 1호 **수도권**(서울·인천·경기 전역)에 있는가 — 12호 가·나·다목 · 2호 각 목의
 * 「수도권 밖」 가액 한도가 이것을 본다.
 *
 * 🔴 `region`(capital/non_capital)은 §167의3①1호 **지역기준 여부**다(`deriveHouseRegionFromCode`). 수도권과 다르다 —
 *    광역시·세종은 지역기준이지만 수도권 밖이고, 수도권의 군·읍·면은 가액기준이지만 수도권이다. 종전에는
 *    `region`을 수도권 대용으로 써서 부산 주택에 수도권 한도를, 양평군 주택에 수도권 밖 한도를 적용했다.
 *    API는 `isCapitalArea`를 보내지 않으므로 법정동코드 시도로 판정하고, 코드가 없을 때만 `region`으로 떨어진다.
 */
export function isCapitalAreaHouse(house: Pick<HouseInfo, "isCapitalArea" | "regionCode" | "region">): boolean {
  return house.isCapitalArea ?? isCapitalAreaByRegionCode(house.regionCode) ?? house.region === "capital";
}

// ============================================================
// 소형 신축/미분양 주택 판정 (⑬)
// ============================================================

/**
 * ⑬ 소형 신축주택 또는 비수도권 준공 후 미분양 특례 해당 여부.
 * 해당 시 주택 수 산정 배제 AND 중과세 배제 동시 적용.
 */
/**
 * §167의3①12호 가·나목의 **양도일** 경계 — 2024.2.29 개정(대통령령 제34265호) 부칙 §11①
 * 「제167조의3제1항 각 호 외의 부분 및 같은 항 제12호의 개정규정은 이 영 시행 이후 주택을 양도하는
 * 경우부터 적용한다」. 그 전 시행본의 12호는 「삭제<2023.2.28>」이고 괄호도 「제1호」뿐이다(F-11).
 */
export const SMALL_NEW_HOUSE_TRANSFER_FROM_YMD = "2024-02-29"; // 화면·④ 범위 술어(MHS2612-MS-05)와 같은 값
const SMALL_NEW_HOUSE_TRANSFER_FROM = new Date(SMALL_NEW_HOUSE_TRANSFER_FROM_YMD);
/** §167의3①12호 다·라목(인구감소지역·관심지역 세컨드홈) — 2026.2.27 시행본 신설 · 2026.1.1 이후 취득분 */
const SECOND_HOME_TRANSFER_FROM = new Date("2026-02-27");
export const SECOND_HOME_ACQ_FROM_YMD = "2026-01-01"; // 화면 노출 술어(MHS2612-MS-06)와 같은 값
const SECOND_HOME_ACQ_FROM = new Date(SECOND_HOME_ACQ_FROM_YMD);
/**
 * §167의3①12호 나목2) 취득가액 6억 → 7억 — 2026.2.27 개정 부칙 §11 「이 영 시행 이후 준공 후
 * 미분양주택을 **취득**하는 경우부터 적용」. 그 전 취득분은 6억이다(F-11).
 */
const UNSOLD_NEW_HOUSE_7EOK_ACQ_FROM = new Date("2026-02-27");

/**
 * SR1225-41 (결정 Q-21 (다)) — 가·나목으로 주택 수에서 뺀 행이 있을 때 결과 확인 필요 1건. 시행규칙 §82①·②의 요건(최초 매매계약 ·
 * 그 전 입주 사실 없음 · 미분양 확인)은 화면이 묻지 않는다. 판정은 바꾸지 않는다.
 */
export const SMALL_NEW_HOUSE_RULE_NOTICE = `소형 신축 또는 준공 후 미분양으로 주택 수에서 뺀 주택이 있습니다. 사업주체와 맺은 최초 매매계약인지 등 ${MULTI_HOUSE.SMALL_NEW_HOUSE_RULE_REQUIREMENTS} 요건을 확인하세요.`;

export function isSmallNewHouseSpecial(house: HouseInfo, transferDate: Date): boolean {
  if (!house.acquisitionDate || !house.acquisitionPrice) return false;
  // MHS2612-P11D — 전용면적 미입력(없음·0)은 0㎡가 아니라 「모름」이다. 혜택 불성립 + 확인 필요(`isSmallNewHouseAreaMissing`).
  const area = house.exclusiveArea;
  if (area === undefined || !(area > 0)) return false;
  if (transferDate < SMALL_NEW_HOUSE_TRANSFER_FROM) return false;

  const acqDate = house.acquisitionDate;
  const isCapital = isCapitalAreaHouse(house);

  // 소형 신축주택 (소령 §167의3①12가목: 취득·준공 모두 2024.1.10~2027.12.31, 전용 60㎡ 이하, 아파트 제외, 취득가 수도권 6억/비수도권 3억 이하)
  // 가목 3호 준공일 검증 — completionDate 미제공 시 미발동(보수적)
  if (
    acqDate >= new Date("2024-01-10") &&
    acqDate <= new Date("2027-12-31") &&
    !!house.completionDate &&
    house.completionDate >= new Date("2024-01-10") &&
    house.completionDate <= new Date("2027-12-31") &&
    area <= 60 &&
    !(house.isApartment && house.isUrbanLifeHousingApartment !== true) && // 가목 4) 괄호 — 도시형 생활주택인 아파트는 아파트에서 제외(MHS2612-MS-05)
    house.acquisitionPrice <= (isCapital ? 600_000_000 : 300_000_000)
  ) {
    return true;
  }

  // 비수도권 준공 후 미분양 (소령 §167의3①12나목: 2024.1.10 ~ 2027.12.31, 전용 85㎡ 이하,
  // 취득가 6억 이하 — 2026.2.27 이후 취득분은 7억 이하). 취득기간 끝은 대통령령 제36737호
  // (2026.10.1. 시행)로 2026.12.31. → 2027.12.31. 연장(별도 적용례 없음).
  const unsoldNewPriceCap = acqDate >= UNSOLD_NEW_HOUSE_7EOK_ACQ_FROM ? 700_000_000 : 600_000_000;
  if (
    acqDate >= new Date("2024-01-10") &&
    acqDate <= new Date("2027-12-31") &&
    !isCapital &&
    area <= 85 &&
    house.acquisitionPrice <= unsoldNewPriceCap &&
    house.isUnsoldNewHouse
  ) {
    return true;
  }

  return false;
}

/**
 * MHS2612-P11D — 전용면적만 채우면(가목 60㎡·나목 85㎡ 이하 가정) 12호 가·나목이 성립하는 행인가.
 * 참이면 면적 미입력 때문에 특례를 적용하지 않은 것이라 확인 필요 경고를 단다. 판정 술어는 두 벌 두지 않는다.
 */
export function isSmallNewHouseAreaMissing(house: HouseInfo, transferDate: Date): boolean {
  return !((house.exclusiveArea ?? 0) > 0) && isSmallNewHouseSpecial({ ...house, exclusiveArea: 1 }, transferDate);
}

/**
 * MHS2612-MS-53 — 12호 가·나목 성립 행의 detail. 호출 전제: `isSmallNewHouseSpecial` === true(전용면적 있음 — P-11-d).
 * 면적 미입력 갈래는 두지 않는다(미입력은 특례 불성립 + 확인 필요 경고).
 */
export function formatSmallNewHouseDetail(
  house: Pick<HouseInfo, "exclusiveArea" | "acquisitionPrice" | "completionDate" | "isUnsoldNewHouse">,
): string {
  // MHS2612-MS-05 — 양도 주택 칸이 준공일·준공 후 미분양도 받으므로 근거 문구가 두 사실을 함께 보인다(없으면 생략).
  const completion = house.completionDate ? `, 준공일 ${house.completionDate.toISOString().slice(0, 10)}` : "";
  const unsold = house.isUnsoldNewHouse ? ", 준공 후 미분양" : "";
  return `소형 신축/미분양 특례 (전용 ${house.exclusiveArea}㎡, 취득가 ${(house.acquisitionPrice ?? 0).toLocaleString("ko-KR")}${completion}${unsold})`;
}

/** MHS2612-P11D — 면적 미입력으로 12호 가·나목을 적용하지 않은 행의 확인 필요 경고 */
export function smallNewHouseAreaMissingWarning(house: HouseInfo, sellingHouseId: string | undefined, roster: readonly HouseInfo[]): string {
  return `${houseLabel(house, sellingHouseId, roster)}: 전용면적이 없어 소형 신축·준공 후 미분양 특례(소득세법 시행령 §167의3①12호 가·나목)를 적용하지 않고 주택 수에 산입했습니다 — 전용면적을 입력하면 특례 여부를 판정합니다`;
}

/** SR1225-46 — 주소가 없고 지역 유형도 고르지 않아 다·라목 가액 한도를 정하지 못한 행의 확인 필요 경고 */
export function secondHomeAreaTypeUnknownWarning(house: HouseInfo, sellingHouseId: string | undefined, roster: readonly HouseInfo[]): string {
  // SR1225-44 (A3-V8) — 고시 판정은 법정동 코드로 한다: 주소 글자만으로는 안 되고 주소 검색으로 골라야 한다. 양도 주택은 「양도 주택」으로 적는다.
  return `${houseLabel(house, sellingHouseId, roster)}: 인구감소지역인지 인구감소관심지역인지 확인되지 않아 세컨드홈 특례를 적용하지 않았습니다. 주소 검색으로 소재지를 고르거나 지역 유형을 고르세요 (${MULTI_HOUSE.SECOND_HOME_DEPOPULATION}).`;
}

/**
 * 영 §167의3①12호 다·라목(인구감소지역·관심지역 세컨드홈) 판정 — 주택 수 산정(`countEffectiveHouses`)과
 * 양도 주택 자체의 중과 배제(`determineSurchargeExclusion`)가 같은 술어를 쓴다.
 *
 * 가액 한도는 「해당 주택 취득일 현재」 기준시가(`acquisitionOfficialPrice`)로 판정한다(MHS2612-MS-06) —
 * 양도일 현재 공시가격(`officialPrice`)이 아니다. 값이 없거나 0 이하이면 한도를 판정하지 못해 불성립으로
 * 읽고(`acqPriceUndecided`) 주택 수에 산입한다(「모름 = 혜택 불성립」). 확인 필요 경고는 중과가 남는 경로(Step 6)가 낸다.
 *
 * null = 다·라목 대상 아님(소재·시행 시기·취득일·가액 중 하나라도 불충족 — 한도 초과는 일반 산입).
 * `qualifies: false` = 가액까지 맞지만 취득 전 보유주택·권리와 같은 시·군·구(다·라목 2) — 같은 날 취득 · 주소가 없어 모름 포함 · SR1225-98·137).
 * 등록·신청 요건은 없다 — 다·라목 문언은 취득시기·소재·동일 시·군·구·가액만 요구하고, ⑩이 위임한
 * 시행규칙 §82(현행·2027.1.1. 시행예정본)에도 다·라목 확인 절차가 없다. 요건을 갖추면 당연 적용.
 */
export function resolvePopulationDeclineSecondHome(
  house: HouseInfo,
  houses: readonly HouseInfo[],
  presaleRights: readonly PresaleRight[],
  transferDate: Date,
  /** SR1225-44 (A3-V8) — 경고에서 양도 주택을 「양도 주택」으로 적는다(없으면 id 그대로). 판정에는 쓰지 않는다. */
  sellingHouseId?: string,
): { qualifies: boolean; popCap: number; warnings: string[]; acqPriceUndecided?: true } | null {
  // 「취득하는 주택」의 소재 — 취득일 현재 지정으로 판정한다(고시 제2026-61호 · D-43).
  // SR1225-105 — 법정동 코드가 있으면 고시(취득일 현재 인구감소지역·관심지역 목록)가 소재와 유형을 정한다(결정 Q-45 (가) · 추가 결정 2 (나)).
  //   목록에 없으면 대상이 아니다 — ④ 토글 · 유형 라디오는 코드가 없을 때만 입력대로 읽는다. 끈 답(false)은 지금처럼 따른다.
  //   조특법 §71의2 경로와 같은 술어(`populationDeclineLocationOf` · 결정 16).
  const location = populationDeclineLocationOf(house, house.acquisitionDate);
  const isPopDecline = location.inArea;
  // 12호 다·라목은 2026.2.27 시행본에서 신설됐고, 호 본문이 「2026년 1월 1일 이후 취득하는 주택」이다(F-11).
  const secondHomeInForce =
    transferDate >= SECOND_HOME_TRANSFER_FROM && house.acquisitionDate >= SECOND_HOME_ACQ_FROM;
  if (!isPopDecline || !secondHomeInForce) return null;

  // 가액 한도: 다목(수도권 밖 인구감소지역) 9억 / 라목(관심지역)·수도권 접경·그 외 4억.
  // SR1225-105 — 유형도 코드가 있으면 고시 판정이다. 라디오(`populationAreaType`)는 코드가 없을 때만 읽는다.
  const effectiveAreaType = location.kind;
  // SR1225-46 — 코드가 없고 유형도 고르지 않았으면 다목(9억)인지 라목(4억)인지 모른다 → 불성립 + 확인 필요(결정 Q-26 (나)).
  //   취득일 현재 기준시가가 9억을 넘으면 어느 목이든 대상이 아니라 알리지 않는다.
  if (!effectiveAreaType) {
    if ((house.acquisitionOfficialPrice ?? 0) > MULTI_HOUSE.POP_DECLINE_PRICE_CAP_NONCAPITAL) return null;
    return { qualifies: false, popCap: MULTI_HOUSE.POP_DECLINE_PRICE_CAP_DEFAULT, warnings: [secondHomeAreaTypeUnknownWarning(house, sellingHouseId, houses)] };
  }
  // 다목 1) 단서·라목(수도권 밖) — 수도권 비접경·광역시 자치구는 소재지 사실이라 ④ 토글로 덮어도 대상이 아니다(D-50 (b)).
  if (populationDeclineLocationExcluded(house.regionCode, effectiveAreaType, house.acquisitionDate)) return null;
  const popCap =
    !isCapitalAreaHouse(house) && effectiveAreaType === "decline"
      ? MULTI_HOUSE.POP_DECLINE_PRICE_CAP_NONCAPITAL
      : MULTI_HOUSE.POP_DECLINE_PRICE_CAP_DEFAULT;
  // MHS2612-MS-06 — 취득일 현재 기준시가. 미입력(없음·0 이하)이면 한도를 판정하지 못한다.
  //   2호(같은 시·군·구)로 이미 불충족이 확정되면 가액과 무관하므로 미입력 표지를 붙이지 않는다(아래 반환 직전).
  const acqPrice = house.acquisitionOfficialPrice ?? 0;
  const acqPriceKnown = acqPrice > 0;
  if (acqPriceKnown && acqPrice > popCap) return null; // 한도 초과 → 배제 미적용, 일반 산입

  // 다목 2)·라목 2): 해당 주택 취득 전에 보유한 주택(권리 포함)과 동일한 시·군·구에 소재하는 주택이 아닐 것(SR1225-98 · SR1225-137).
  const { kind: prior, codeless } = priorHoldingInSameSigungu(house, houses, presaleRights, sellingHouseId);
  const warnings = prior === "none" ? [] : [priorHoldingWarning(house, prior, codeless, sellingHouseId, houses)];
  const notQualified = prior === "prior" || prior === "same_day" || prior === "no_address";
  // MHS2612-MS-06 — 2)로 불충족이 확정된 행은 가액을 몰라도 결론이 같다 → 미입력 표지 없음(2) 사유 문구만).
  if (!notQualified && !acqPriceKnown) return { qualifies: false, popCap, warnings: [], acqPriceUndecided: true };
  return { qualifies: !notQualified, popCap, warnings };
}

/**
 * 다목 2)·라목 2) 비교 결과 — 앞의 것이 이긴다.
 * - `prior`: 취득 전부터 보유한 같은 시·군·구 주택(권리)이 있다 → 불성립
 * - `same_day`: 같은 날 취득한 같은 시·군·구 주택이 있다 → 불성립 + 확인 필요(SR1225-98 · 결정 Q-44 (가) — 「취득 전」에 같은 날이 드는지 정한 해석 미확인)
 * - `no_address`: 취득 전 보유 주택(권리)과 같은 시·군·구인지 주소가 없어 모른다 → 불성립 + 확인 필요(SR1225-137 · 결정 Q-53 (가))
 * - `right_date_unknown`: 후보보다 늦게 취득한 같은(또는 모르는) 시·군·구 주택이 권리로 취득했는지 · 권리 취득일을 모른다 → 특례 유지 + 확인 필요(SR1225-44 · 결정 Q-24 (가))
 */
type PriorHolding = "prior" | "same_day" | "no_address" | "right_date_unknown" | "none";

interface SigunguRow {
  regionCode?: string;
  region?: string;
  regionCriteria?: "REGION" | "VALUE";
  regionAssumed?: boolean;
}

/**
 * SR1225-137 — 비교 주택(권리)이 후보와 같은 시·군·구인가. 코드가 둘 다 있으면 시·군·구 코드로 가른다. 하나라도 없으면
 * 다름이 확정되는 두 경우만 `different`다(결정 Q-53의 예외).
 * 1. 두 집의 지역 구분(지역기준 · 가액기준 — 영 §167의3①1호)이 겹치지 않는다. 주소 없이 채운 기본값(`regionAssumed` — 주소 없는
 *    양도 주택 행)은 입력된 사실이 아니라 이 확정에 쓰지 않는다.
 * 2. 후보 주소가 없고, 비교 주택의 시·군·구가 후보 취득일 현재 인구감소지역·관심지역 목록 밖이다 — 후보가 목록 안에 있어야
 *    이 특례를 받으므로 두 곳이 같을 수 없다. 목록 판정은 후보 자신의 판정(SR1225-105 · 추가 결정 2)과 같은 함수다.
 */
function sameSigunguRelation(candidate: HouseInfo, other: SigunguRow): "same" | "different" | "unknown" {
  const a = toSigunguCode(candidate.regionCode);
  const b = toSigunguCode(other.regionCode);
  if (a && b) return a === b ? "same" : "different";
  if (!candidate.regionAssumed && !other.regionAssumed && regionCriteriaOf(candidate) !== regionCriteriaOf(other)) return "different";
  if (!a && b && !designatedSecondHomeArea(other.regionCode!, candidate.acquisitionDate)) return "different";
  return "unknown";
}

/** 그 법정동 코드가 기준일 현재 세법 대상 인구감소지역·관심지역인가 — 목록에 있고 소재지 단서(수도권 비접경·광역시 자치구)로 빠지지 않는다 */
function designatedSecondHomeArea(regionCode: string, asOf: Date): boolean {
  const kind = classifyPopulationDeclineArea(regionCode, asOf).kind;
  return kind !== null && populationDeclineLocationExcluded(regionCode, kind, asOf) === null;
}

/** 권리의 이름 — 같은 종류를 같은 날 취득한 것이 둘 이상이면 입력 순서를 붙인다(`houseLabel`과 같은 규칙) */
function rightLabel(right: PresaleRight, rights: readonly PresaleRight[]): string {
  const day = right.acquisitionDate.toISOString().slice(0, 10);
  const sameDay = rights.filter((r) => r.type === right.type && r.acquisitionDate.toISOString().slice(0, 10) === day);
  const order = sameDay.length > 1 ? ` · 같은 날 ${sameDay.indexOf(right) + 1}번째` : "";
  return `${right.type === "presale_right" ? "분양권" : "조합원입주권"}(${day} 취득${order})`;
}

function priorHoldingInSameSigungu(
  house: HouseInfo,
  houses: readonly HouseInfo[],
  presaleRights: readonly PresaleRight[],
  sellingHouseId?: string,
): { kind: PriorHolding; codeless: string[] } {
  const candidateAcq = house.acquisitionDate.getTime();
  const found = new Set<PriorHolding>();
  // SR1225-44 (A3-V8) — `no_address`를 만든 쪽 중 시·군·구 코드가 없는 주택(권리) — 고지가 어느 주택의 주소를 골라야 하는지 밝힌다
  const codeless = new Set<string>();
  const compare = (start: number, other: SigunguRow, label: string, rightDateUnknown = false) => {
    const relation = sameSigunguRelation(house, other);
    if (relation === "different") return;
    if (start > candidateAcq) {
      if (rightDateUnknown) found.add("right_date_unknown");
      return;
    }
    if (relation === "unknown") {
      found.add("no_address");
      if (!toSigunguCode(house.regionCode)) codeless.add(houseLabel(house, sellingHouseId, houses));
      if (!toSigunguCode(other.regionCode)) codeless.add(label);
    } else found.add(start < candidateAcq ? "prior" : "same_day");
  };
  // SR1225-44 — 괄호 「…조합원 입주권 또는 분양권을 보유한 경우에는 해당 … 통해 공급하는 주택」: 권리로 취득한 주택은 권리 취득일부터,
  // 기존주택의 연장인 행(원조합원 기존주택·자가 재건축)은 종전 주택 취득일부터 보유한 것으로 본다. 가장 이른 날이 비교 기준이다.
  // SR1225-44 (A3-V4) — 양도 행은 ④가 경위를 원조합원 사실로 싣는다(`originalMemberHouseAcquisitionDate` · `originalMemberNonHouse` + 인가일). 명부 행
  //   (`supplyingRightRowFacts`)과 같은 규칙으로 읽는다: 주택 출자는 기존주택 취득일(행 취득일 이전일 때만 — 12의2 기산과 같은 술어), 상가·토지 출자는
  //   인가일을 권리 취득일로 보되 인가일을 권리 보유 시작으로 본 해석을 확인하지 못해 「모름」도 함께(인가일이 없어도 「모름」).
  for (const other of houses) {
    if (other.id === house.id) continue;
    const memberHouse =
      other.originalMemberHouseAcquisitionDate && other.originalMemberHouseAcquisitionDate.getTime() <= other.acquisitionDate.getTime()
        ? other.originalMemberHouseAcquisitionDate
        : undefined;
    const memberApproval = other.originalMemberNonHouse === true ? other.originalMemberApprovalDate : undefined;
    // SR1225-44 (A3F-1) — 전용 칸의 답만 읽는 행은 닫힌 §155① 경위 칸에 남은 종전 주택 취득일을 비교 시작일로 쓰지 않는다
    const predecessor = other.secondHomeCompareAnswerOnly === true ? undefined : other.predecessorHouseAcquisitionDate;
    const starts = [other.acquisitionDate, predecessor, other.supplyingRightAcquisitionDate, memberHouse, memberApproval].filter(
      (d): d is Date => d instanceof Date,
    );
    compare(
      Math.min(...starts.map((d) => d.getTime())),
      other,
      houseLabel(other, sellingHouseId, houses),
      other.acquiredViaRightUnconfirmed === true || other.originalMemberNonHouse === true,
    );
  }
  // 괄호: 취득 전에 보유한 입주권·분양권을 통해 공급하는 주택도 비교 대상 — 권리 소재지(공급주택 시·군·구)로 본다. 주택 수 산입 여부와 무관(보유 사실 기준).
  for (const right of presaleRights) compare(right.acquisitionDate.getTime(), right, rightLabel(right, presaleRights));
  const kind = (["prior", "same_day", "no_address", "right_date_unknown"] as const).find((k) => found.has(k)) ?? "none";
  return { kind, codeless: [...codeless] };
}

function priorHoldingWarning(
  house: HouseInfo,
  prior: Exclude<PriorHolding, "none">,
  codeless: readonly string[],
  sellingHouseId: string | undefined,
  roster: readonly HouseInfo[],
): string {
  const basis = MULTI_HOUSE.SECOND_HOME_PRIOR_HOLDING_BASIS;
  const name = houseLabel(house, sellingHouseId, roster);
  if (prior === "same_day") {
    // SR1225-98 — 「취득 전」 문언에 같은 날이 드는지 정한 해석을 찾지 못했다(결정 Q-44 (가): 불성립 유지 · 문구만 확인 필요로)
    return `${name}: 같은 날 취득한 같은 시·군·구 주택이 있습니다. 취득 전부터 보유했는지 확인이 필요합니다 — 특례를 적용하지 않고 주택 수에 넣었습니다(같은 날 취득이 「취득 전」 보유에 드는지 정한 해석은 찾지 못했습니다 · ${basis}).`;
  }
  if (prior === "right_date_unknown") {
    // SR1225-44 — 결정 Q-24 (가): 특례는 유지하고 확인 필요만
    return `${name}: 다른 보유 주택을 조합원입주권·분양권으로 취득했다면 권리 취득일이 비교 기준입니다. 권리 취득일을 확인하세요 — 같은 시·군·구 주택을 이 주택 취득 전부터 권리로 보유했다면 특례가 적용되지 않습니다(${basis}).`;
  }
  if (prior === "no_address") {
    // SR1225-137 · SR1225-44 (A3-V8) — 비교는 법정동 코드로 한다: 주소 글자만 적은 주택도 코드가 없다. 어느 주택인지 밝히고 주소 검색을 안내한다.
    const which = codeless.length > 0 ? `(소재지 법정동 코드가 없는 주택: ${codeless.join(", ")})` : "";
    return `${name}: 취득 전부터 보유한 주택(조합원입주권·분양권 포함)이 같은 시·군·구에 있는지 주소가 없어 확인하지 못했습니다${which}. 특례를 적용하지 않고 주택 수에 넣었습니다 — 주소 검색으로 소재지를 고르면 다시 판정합니다(${basis}).`;
  }
  return `${name}: 취득 전 보유한 동일 시·군·구 주택이 있어 인구감소지역 세컨드홈 특례를 적용하지 않습니다(소령 §167의3①12 다·라목 2호).`;
}
