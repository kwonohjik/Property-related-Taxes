/**
 * 보유 주택 명부 행의 **중과 축 필수 칸**(장기임대 9유형·부득이 사유) — 계산기 ⑧과 판정 메뉴 ⑧이 쓰는 단일 소스(S09-1).
 *
 * ⑫ refine(`transfer-tax-schema-household-refines.ts` `refineRentalRows`·`transfer-tax-schema-required-refines.ts`
 * `refineHouseExclusionInputs`)의 거울이다. 판정 메뉴는 이 칸들을 명부 편집기에 **조건 없이** 렌더하는데(`HouseEntryEditor`),
 * 판정 ⑧이 거울을 갖지 않아 ⑧ 통과 → route 400 → 화면에는 「입력값이 올바르지 않습니다」만 남았다(VD-1 규약 「Zod가 400을 내기
 * 전에 ⑧이 잡는다」 위반). 두 ⑧이 손으로 적은 사본을 따로 두면 한쪽만 갈라진다 — 한 곳에 둔다.
 *
 * 메시지에는 **행 라벨을 붙이지 않는다**. 호출부가 「보유 주택 N: 」을 붙인다.
 * `field`는 비어 있는 칸의 이름이다(판정 ⑧의 오류 `field`로 쓴다).
 */
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { unavoidableOutsideCapitalStatusIssue } from "./two-house-exclusion-status";
import { dayCareUsageStatusIssue } from "./daycare-usage-status";
import { employeeHousingEndAfterTransferIssue } from "./employee-housing-usage-status";
import { employeeHousingUsageStatusIssue } from "./employee-housing-usage-status";
import { housesOwnedAtTransfer, isOwnedAtTransfer } from "./household-house-count";
import { parseAmount } from "./number-parse";
import { isGiftRentalCardRowId } from "./rental-card-row-id";
import { rentalTerminatedTypeInScope } from "./rental-terminated-type-scope";
import { rosterRentalTerminatedTypeInScope } from "./rental-terminated-type-scope";
import { TERMINATED_REGISTRATION_TYPE_REQUIRED_MESSAGE } from "./rental-terminated-type-scope";
import { RENTAL_TYPE_REQUIRED_MESSAGE } from "./rental-type-required-scope";
import { rentalTypeRequiredMissing } from "./rental-type-required-scope";

export interface HouseRowIssue {
  field: string;
  message: string;
}

type RentalFields = Partial<Pick<
  HouseEntry,
  | "id"
  | "isLongTermRental"
  | "rentalType"
  | "rentalStartOfficialPrice"
  | "acquisitionOfficialPrice"
  | "rentalLandArea"
  | "rentalTotalFloorArea"
  | "firstSaleContractDate"
  | "rentalCancellationDate"
  | "saMokBaseArticle"
  | "isApartment"
  | "isUrbanLifeHousingApartment"
  | "rentalCancellationReason"
  | "rentalCancelledDate"
  | "rentalRegistrationDate"
  | "rentalRegisteredDate"
  | "terminatedRegistrationType"
  | "isTaxIncentiveRental"
>>;

type RentalRegistrationFields = Partial<
  Pick<HouseEntry, "isRegisteredRental" | "rentalRegistrationDate" | "rentalRegisteredDate" | "businessRegistrationDate" | "rentalStartDate">
>;

/**
 * MHS2612-MS-07 — 장기임대 정식 등록 경로(등록사업자) 필수 칸 첫 오류 **문구**(라벨 없음) 또는 null.
 * 명부 행(`houseRowSurchargeAxisIssue`)과 양도 주택 2호 선언(`collectSellingHouseSurchargeIssues`)이 같이 부른다 — 호출부가 라벨을 붙인다.
 * V-3 — 2018.3.31. 등록 기한·임대기간 기산은 등록일(서면-2021-법규재산-3280)이라 신청일로 간주하지 않는다.
 * 정식 등록 토글이 꺼져 있으면 묻지 않는다(미완비 경고만 — 엔진은 침묵 미적용).
 */
export function rentalRegistrationChainIssue(d: RentalRegistrationFields): string | null {
  if (!d.isRegisteredRental) return null;
  if (!d.rentalRegistrationDate) return "임대사업자 등록 신청일을 입력하세요.";
  if (!d.rentalRegisteredDate) return "임대사업자 등록일(등록증의 등록일)을 입력하세요.";
  if (d.rentalRegisteredDate < d.rentalRegistrationDate)
    return `임대사업자 등록일은 등록 신청일(${d.rentalRegistrationDate}) 이후여야 합니다.`;
  if (!d.businessRegistrationDate) return "사업자 등록일을 입력하세요.";
  if (!d.rentalStartDate) return "임대개시일을 입력하세요.";
  return null;
}

/**
 * 장기임대 9유형(§167의3①2호 가~자목) 유형별 필수 입력 — 미입력이면 엔진이 현재 공시가격·규모 미확인으로 오판정한다(H-3).
 * @param roster 명부 행이면 그 화면에서 3호 칸이 본문에 실리는지(④ `omitSurchargeOnlyRowFacts`의 반대) — 말소 전 등록 유형 범위를
 *   ④가 싣는 도시형 사실로 본다(V-C1-03 `rosterRentalTerminatedTypeInScope`). 양도 주택(3호 칸과 합친 보기)은 생략한다.
 * @param typeRequired 중과를 계산하는 화면(계산기 · 다주택 중과 판정 메뉴)이면 장기임대 선언에 유형을 요구한다(SR1225-12 · 결정 Q-8 —
 *   ⑫ route 가드 `rentalTypeRequiredFieldErrors`의 거울). 1세대1주택 판정 메뉴는 유형을 결론에 쓰지 않아 넘기지 않는다.
 * @param transferDate 양도일 — 유형 필수의 카드 이동 행 예외가 양도일 2020.8.18. 이후에만 선다(C2-V1 · ⑫와 같은 인자).
 */
export function houseRentalTypeIssue(
  h: RentalFields,
  roster?: { taxIncentiveSent: boolean },
  typeRequired = false,
  transferDate?: string,
): HouseRowIssue | null {
  // MHS2612-MS-71 (P-08-g · 사용자 결정): D6 전환으로 옮긴 **증여 승계** 카드 임대 호 행은 유형이 비면 막는다 — 엔진은 증여자 등록일로 목을 고르는데 명부 행에는
  // 그 칸이 없어 이동 때 유형을 싣지 못한다. 행의 「편집」 ③ 장기임대 정보에 유형 선택 칸이 있다. 이동하지 않은 행과 멸실 「예」 말소 호(유형을 고르면 명부가
  // 2호로 읽어 엔진 판정과 갈린다 — 명부에 멸실 답 칸이 없다)는 1세대1주택 판정 메뉴에서 비워 둘 수 있다. 중과를 계산하는 화면은 아래 SR1225-12가
  // 이동하지 않은 행도 막고, 멸실 「예」 말소 호만 비워 둔다 — 양도일 2020.8.18. 이후일 때만(`rentalCardPreAddendaAutoCancelRow`).
  if (h.isLongTermRental && !h.rentalType && isGiftRentalCardRowId(h.id))
    return {
      field: "rentalType",
      message: "장기임대주택 유형(가~자목)을 고르세요 — 양도 주택을 바꾸며 옮긴 임대 호라 유형을 알 수 없습니다(행의 「편집」 ③ 장기임대 정보).",
    };
  if (typeRequired && rentalTypeRequiredMissing(h, transferDate)) return { field: "rentalType", message: RENTAL_TYPE_REQUIRED_MESSAGE }; // SR1225-12
  if (!(h.isLongTermRental && h.rentalType)) return null;
  const t = h.rentalType;
  // exact 비교(.includes(t)=정확매칭).
  // SR1225-66 — 공시가격 「0」도 빈 값으로 본다(엔진이 0원을 한도 안으로 읽는다 · ⑫ 같은 판정)
  if (["A", "C", "E", "F", "H", "I"].includes(t) && acquisitionOfficialPriceMissing(h.rentalStartOfficialPrice))
    return { field: "rentalStartOfficialPrice", message: "임대개시 당시 공시가격을 입력하세요." };
  if (["B", "D"].includes(t) && acquisitionOfficialPriceMissing(h.acquisitionOfficialPrice))
    return { field: "acquisitionOfficialPrice", message: "취득 당시 공시가격을 입력하세요." };
  if (["C", "D", "F", "I"].includes(t) && (!h.rentalLandArea || !h.rentalTotalFloorArea))
    return {
      field: !h.rentalLandArea ? "rentalLandArea" : "rentalTotalFloorArea",
      message: "대지면적·연면적(㎡)을 입력하세요.",
    };
  if (t === "D" && !h.firstSaleContractDate)
    return { field: "firstSaleContractDate", message: "최초 분양계약일을 입력하세요." };
  // SR1225-18 — 단서 · 사목 대상(법률 제17482호 부칙 제5조①)을 목 · 아파트 여부로 정할 수 없는 행은 말소 전 등록 유형을 묻는다(⑫ 같은 술어)
  const terminatedTypeAsked = roster ? rosterRentalTerminatedTypeInScope(h, roster.taxIncentiveSent) : rentalTerminatedTypeInScope(h);
  if (terminatedTypeAsked && !h.terminatedRegistrationType)
    return { field: "terminatedRegistrationType", message: TERMINATED_REGISTRATION_TYPE_REQUIRED_MESSAGE };
  if (t === "G") {
    if (!h.rentalCancellationDate)
      return { field: "rentalCancellationDate", message: "자진말소일을 입력하세요." }; // SR1225-19
    // 사목 base 목(가·다·라·마) + 그 목의 "해당 목의 다른 요건"(임대기간요건 외) — 엔진 SAMOK_BASE_REQUIRED·base 게이트와 동기화
    const base = h.saMokBaseArticle;
    if (!base) return { field: "saMokBaseArticle", message: "사목 — 말소 전에 해당하던 목(가·다·라·마)을 선택하세요." };
    if ((base === "가" || base === "다" || base === "마") && acquisitionOfficialPriceMissing(h.rentalStartOfficialPrice)) // SR1225-66
      return { field: "rentalStartOfficialPrice", message: "사목에서 말소 전에 해당하던 목의 임대개시 당시 공시가격을 입력하세요." };
    if (base === "라" && acquisitionOfficialPriceMissing(h.acquisitionOfficialPrice)) // SR1225-66
      return { field: "acquisitionOfficialPrice", message: "사목에서 말소 전에 해당하던 라목의 취득 당시 공시가격을 입력하세요." };
    if ((base === "다" || base === "라") && (!h.rentalLandArea || !h.rentalTotalFloorArea))
      return {
        field: !h.rentalLandArea ? "rentalLandArea" : "rentalTotalFloorArea",
        message: "사목에서 말소 전에 해당하던 목의 대지면적·연면적(㎡)을 입력하세요.",
      };
    if (base === "라" && !h.firstSaleContractDate)
      return { field: "firstSaleContractDate", message: "사목에서 말소 전에 해당하던 라목의 최초 분양계약일을 입력하세요." };
  }
  return null;
}

/**
 * MHS2612-MS-57 — 부득이 사유(§167의10①3호) 취득 당시 기준시가가 미입력·0원인가.
 * ⑫ `refineHouseExclusionInputs`의 `positive()`(> 0)와 같은 판정 — 문자열 「0」을 `!v`로 통과시키지 않는다. ⑧ 두 곳(명부 행·양도 주택)이 함께 쓴다.
 * SR1225-66 — 장기임대 유형별 공시가격 칸(임대개시 당시 · 취득 당시)도 같은 판정이다(⑫ `refineRentalRows`의 거울).
 */
export function acquisitionOfficialPriceMissing(v: string | undefined): boolean {
  return parseAmount(v ?? "") <= 0;
}

/** §167의10①3호 부득이한 사유 주택 — 거주기간(년)·취득 당시 기준시가 필수(엔진 ≥1년 판정 · 비우면 0으로 읽혀 배제 미발동). */
export function houseUnavoidableIssue(
  h: Pick<HouseEntry, "isUnavoidableReason" | "unavoidableResidenceYears" | "acquisitionOfficialPrice">,
): HouseRowIssue | null {
  if (!h.isUnavoidableReason) return null;
  if (!h.unavoidableResidenceYears || parseFloat(h.unavoidableResidenceYears) <= 0)
    return { field: "unavoidableResidenceYears", message: "부득이한 사유 주택의 거주기간(년)을 입력하세요." };
  // 3호의 기준시가는 「취득 당시」다 — 미입력이면 엔진이 판정 불가로 두고 배제하지 않는다(F-16).
  if (acquisitionOfficialPriceMissing(h.acquisitionOfficialPrice))
    return { field: "acquisitionOfficialPrice", message: "부득이한 사유 주택의 취득 당시 기준시가를 입력하세요." };
  return null;
}

/**
 * D7 §167의3①4호 사원용 주택·8호의2 어린이집 — 무상 제공 기간·사용 기간(년)과 어린이집 사용 상태(종료일 또는 「사용 중」).
 * ⑫ `refineHouseExclusionInputs`의 거울이다 — 비우면 엔진이 0년·「모름」으로 읽어 배제가 조용히 빠진다.
 * MHS2612-MS-23 — 10년 미만 사원용 주택은 제공 상태(「제공 중」 또는 그만둔 날)도 묻는다. `transferDate`가 있으면 종료일 > 양도일도 막는다.
 */
export function houseSpecialUseIssue(
  h: Pick<
    HouseEntry,
    | "isEmployeeHousing"
    | "freeProvisionYears"
    | "employeeHousingInUse"
    | "employeeHousingEndDate"
    | "isDayCareCenter"
    | "dayCareOperationYears"
    | "dayCareEndDate"
    | "dayCareInUse"
  >,
  transferDate?: string,
): HouseRowIssue | null {
  if (h.isEmployeeHousing && (!h.freeProvisionYears || parseFloat(h.freeProvisionYears) <= 0))
    return { field: "freeProvisionYears", message: "사원용 주택의 무상 제공 기간(년)을 입력하세요." };
  const employeeIssue = employeeHousingUsageStatusIssue(h) ?? employeeHousingEndAfterTransferIssue(h, transferDate);
  if (employeeIssue) return employeeIssue;
  if (h.isDayCareCenter && (!h.dayCareOperationYears || parseFloat(h.dayCareOperationYears) <= 0))
    return { field: "dayCareOperationYears", message: "어린이집 사용 기간(년)을 입력하세요." };
  return dayCareUsageStatusIssue(h);
}

/**
 * §155⑧ 수도권 밖 부득이 주택(영 §167의10①4호 겸용) — 사유 해소일 또는 「사유가 양도일 현재 해소되지 않음」 택일(#31).
 * ⑫ `unavoidableOutsideCapitalHouseSchema`의 거울이다 — 빈 값은 「모름」이라 엔진이 특례를 적용하지 않는다.
 *
 * 양도일 당일·뒤 취득 행(`uocRowAcquiredAfterTransfer`)은 ④가 명부에 싣지 않아 ⑫가 보지 않는 행이고, ⑤ 카드가 「반영되지 않음」이라
 * 밝히는 행이다 — 그 행에 해소일·미해소 택일을 요구하면 화면이 모순이므로 묻지 않는다(⑫ 거울). 양도일을 모르면 거르지 않는다.
 */
export function houseUnavoidableOutsideCapitalIssue(
  h: Pick<
    HouseEntry,
    | "oneHouseUnavoidableOutsideCapital"
    | "unavoidableOutsideCapitalResolvedDate"
    | "unavoidableOutsideCapitalUnresolved"
    | "acquisitionDate"
    | "regionCode"
  >,
  transferDate: string | undefined,
): HouseRowIssue | null {
  if (!h.oneHouseUnavoidableOutsideCapital) return null;
  if (uocRowAcquiredAfterTransfer(h, transferDate)) return null;
  const inCapital = isCapitalAreaByRegionCode(h.regionCode || undefined);
  if (inCapital !== false) {
    return {
      field: "addressRoad",
      message:
        inCapital === true
          ? "§155⑧은 수도권 밖 주택에만 적용됩니다 — 주소를 확인하거나 이 표시를 해제하세요."
          : "§155⑧ 「수도권 밖」 요건을 확인하려면 이 주택의 주소를 검색해 입력하세요.",
    };
  }
  const issue = unavoidableOutsideCapitalStatusIssue({
    resolvedDate: h.unavoidableOutsideCapitalResolvedDate,
    unresolved: h.unavoidableOutsideCapitalUnresolved,
  });
  return issue ? { field: "unavoidableOutsideCapitalResolvedDate", message: issue.message } : null;
}

/**
 * §155⑧ 「각각 1개씩」 — ⑧ 표시 행이 둘 이상이면 **첫 ⑧ 행 다음** 행마다 `{ index, firstIndex }`를 돌려준다.
 *
 * 법문(실독 2026-10-13 · MST 290841): ⑧은 「부득이한 사유로 취득한 수도권 밖에 소재하는 주택과 그 밖의 주택(일반주택)을
 * 국내에 **각각 1개씩** 소유하고 있는 1세대」에만 적용되고, 영 §167의10①4호는 「제155조제8항에 따른 수도권 밖에 소재하는
 * 주택」을 그대로 인용한다 ⇒ ⑧ 주택은 **한 채**다.
 *
 * 세대 판정(`findUnavoidableOutsideCapitalRow`)과 중과 4호 분기(`multi-house-surcharge-exclusion.ts`)는 모두 **첫 ⑧ 행**을 본다.
 * 둘째 행을 허용하면 사유·해소일은 첫 행에서, 「중과 주택 수 2채 안인가」는 다른 행에서 읽는 모순이 생겼다(PR #2155 후속).
 * ⑫ refine이 이 leaf를, 계산기 ⑧·판정 메뉴 ⑧은 양도일 보유 행으로 거른 `duplicateOwnedUnavoidableOutsideCapitalRows`를 쓴다. 행 키 이름이 층마다 달라(폼 `oneHouseUnavoidableOutsideCapital` ·
 * API `isUnavoidableOutsideCapital`) 표시 여부 배열을 받는다.
 */
export function duplicateUnavoidableOutsideCapitalRows(
  flags: ReadonlyArray<boolean | undefined>,
): { index: number; firstIndex: number }[] {
  const firstIndex = flags.findIndex((f) => f === true);
  if (firstIndex < 0) return [];
  return flags.flatMap((f, index) => (f === true && index > firstIndex ? [{ index, firstIndex }] : []));
}

/**
 * ⑧ 계산기·판정 메뉴 — **양도일 현재 보유 행만** 세어 `duplicateUnavoidableOutsideCapitalRows`를 돌린다(색인은 명부 원래 순번).
 *
 * 세대 판정(`deriveOneHouseFactsFromHouses`)과 ④ 엔진 명부(`buildHousesPayload`)가 `housesOwnedAtTransfer`로 거른 행만 보므로,
 * 양도일 당일·이후 취득 행이나 §154⑨ 「먼저 양도」 선택 행의 ⑧ 표시는 어느 판정에도 실리지 않는다 — 그 행과 겹쳐도 막지 않는다.
 * 양도일이 없으면 leaf가 거르지 않으므로 전체 행을 센다(차단 유지). ⑫는 ④가 이미 거른 명부를 받아 같은 결과가 된다.
 */
export function duplicateOwnedUnavoidableOutsideCapitalRows(
  houses: readonly HouseEntry[] | undefined,
  transferDate: string | undefined,
  primaryKind: string | undefined,
): { index: number; firstIndex: number }[] {
  const owned = new Set(housesOwnedAtTransfer(houses, transferDate, primaryKind));
  return duplicateUnavoidableOutsideCapitalRows(
    (houses ?? []).map((h) => (owned.has(h) ? h.oneHouseUnavoidableOutsideCapital : undefined)),
  );
}

/** ⑧·⑫ 공용 문구 — `firstLabel`은 먼저 표시한 행(「보유 주택 N」 등). */
export function duplicateUnavoidableOutsideCapitalMessage(firstLabel: string): string {
  return (
    `§155⑧ 수도권 밖 부득이 주택은 한 채만 표시할 수 있습니다 — ${firstLabel}에도 표시돼 있습니다. ` +
    `이 특례는 그 주택과 일반주택을 「각각 1개씩」 소유한 세대에만 적용되므로(소득세법 시행령 §155⑧) 해당하는 한 행에만 켜세요.`
  );
}

/**
 * ⑤ — 편집 중인 행 말고 §155⑧ 표시가 있는 첫 행의 번호(1부터). 없으면 `undefined`.
 * ⑧과 같은 범위(`housesOwnedAtTransfer`)다 — 편집 중인 행이나 상대 행이 양도일 현재 보유 행이 아니면 겹침이 아니다.
 */
export function otherUocRowNumberOf(
  houses: readonly HouseEntry[],
  editingId: string,
  transferDate: string | undefined,
  primaryKind: string | undefined,
): number | undefined {
  const owned = new Set(housesOwnedAtTransfer(houses, transferDate, primaryKind));
  if (!houses.some((h) => h.id === editingId && owned.has(h))) return undefined;
  const i = houses.findIndex((h) => h.id !== editingId && owned.has(h) && h.oneHouseUnavoidableOutsideCapital === true);
  return i < 0 ? undefined : i + 1;
}

/**
 * ⑤ 「반영 안 됨」 안내 — §155⑧ 표시가 켜진 행이 **양도일 당일 또는 그 뒤에 취득한 행**인가 (사용자 결정 2026-10-13).
 *
 * 그 행은 세대 판정(`deriveOneHouseFactsFromHouses`)·④ 엔진 명부(`buildHousesPayload`)가 거르는 `housesOwnedAtTransfer`의
 * 같은 leaf(`isOwnedAtTransfer` — 같은 날 취득 = 양도 후 취득)에서 빠지므로 ⑧ 표시를 켜도 어느 판정에도 실리지 않는다.
 * ⑧ 중복 차단(`duplicateOwnedUnavoidableOutsideCapitalRows`)이 그 행을 세지 않게 된 짝이다 — 막지는 않되 화면이 사실을 밝힌다.
 *
 * 취득일·양도일을 모르면 `isOwnedAtTransfer`가 「보유」로 보므로 false다(모름을 「뒤 취득」으로 단정하지 않는다).
 * 저장하지 않고 카드의 취득일·양도일에서 렌더 때마다 도출한다. §154⑨ 「먼저 양도」 선택 행은 취득일 축이 아니라 여기서 다루지 않는다.
 */
export function uocRowAcquiredAfterTransfer(
  house: Pick<HouseEntry, "oneHouseUnavoidableOutsideCapital" | "acquisitionDate">,
  transferDate: string | undefined,
): boolean {
  return house.oneHouseUnavoidableOutsideCapital === true && !isOwnedAtTransfer(house.acquisitionDate, transferDate);
}
