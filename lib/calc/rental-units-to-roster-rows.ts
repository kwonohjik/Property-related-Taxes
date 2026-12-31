/**
 * MHS2612-MS-12 (P-05-f) — D6 전환(`swap-selling-house.ts`)이 §155⑳ 카드의 임대 호를 보유 주택 목록의 「장기임대」 행으로 옮기는 대응.
 *
 * 전환은 양도 주택 자산을 새로 만들어 카드를 비운다. 그러면 전환 전 표 ⑤ 행 k의 간이 판정(엔진이 카드 호를 중과 주택 집합에 더한다 —
 * `transfer-tax-surcharge-house-set.ts` R2·R4)은 카드 호를 세었는데, 전환 뒤 headline은 카드가 없어 세지 않는다(p05sync-02). 카드 호를 명부 행으로
 * 옮기면 두 결론이 같아진다.
 *
 * 🔑 옮기는 것은 **카드가 입력한 사실뿐**이다 — 값을 지어내지 않는다.
 *   - 취득일은 카드에 칸이 없다 → 빈칸. 명부 ④는 취득일 없는 행을 싣지 않으므로(`buildOtherHousesPayload`) 사용자가 채워야 센다.
 *   - 임대 유형(가~자목)·임대기간(P-05-f2 · 사용자 결정 (b)): 엔진이 같은 카드 호에 고르는 유형(`rentalCardRentalType` — `rentalCardSurchargeRows`와
 *     같은 결정 하나)과 임대개월을 이동 행에 싣는다. 유형이 비면 명부는 legacy 2호 경로(등록 + 5년만 · 가격 상한 미적용)로 판정해 엔진의 카드 판정과
 *     갈린다(1호 불산입 옛 주택 + 가격 상한 초과 카드 호 — 10호 갈래). 카드는 임대기간을 개월로, 명부는 개시일·종료일로만 싣는다(연수는 ④가 싣지 않는다 — Q-3) →
 *     양도일에서 임대개월을 거슬러 올라간 날을 임대개시일로 싣고 종료일은 비운다(양도일까지 임대). 정수 개월만 옮긴다 — 소수 개월·양도일 없음·카드가
 *     엔진 입력으로 읽히지 않는 호(등록일 비어 있음 등)는 비워 둔다(⑧이 막는다).
 *   - 증여 승계 호는 유형·기간도 옮기지 않는다 — 엔진은 증여자 등록일로 목을 고르는데(`registrationBasis`) 명부 행에는 그 칸이 없어 같은 결정을 재현할 수 없다.
 *     (MHS2612-MS-71 P-08-g · 사용자 결정 「나」: 유형이 빈 증여 승계 이동 행은 ⑧이 막는다 — `houseRentalTypeIssue`가 행 id 접두사(`rental-card-gift-`)로 식별한다.)
 *   - 포괄양수 호는 증여자 등록이 없어 엔진도 본인 등록일로 목을 고른다 → 유형을 싣는다. 명부는 전 사업자 개월을 따로 더하지 않으므로 그 개월이 있으면 개시일은 비운다.
 *   - 2020.8.18. 전 멸실 답이 「예」인 말소 호는 유형을 싣지 않는다 — 명부 행에 그 칸이 없어(`rental-cancellation-deeming.ts`) 유형이 있으면 2호로 판정돼 엔진과 갈린다.
 *     말소 호의 임대개시일은 양도일이 아니라 말소일에서 거슬러 올라간다(임대는 말소일까지).
 *   - 9유형 사실(아파트·도시형·연장·말소)은 ④와 같은 범위 술어를 거친 값만 싣는다 — 화면이 묻지 않는 구분에 남은 값은 엔진도 보내지 않는다.
 *
 * 🔴 `swapSellingHouse`의 자산 칸 `rentalHousingException`은 처분 표(`ROW_FIELD_DISPOSITION`·`SELLING_EXCLUSION_DISPOSITION`) 밖이다 — 컴파일 가드가 잡지
 *    않는다. P-08-a(전환 대응표 완전성 가드)가 이 대응을 parity anchor로 옮길 수 있게 이 파일이 그 처리를 한 곳에 모은다(00-main S-12).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { toRentalHousingExceptionApi } from "./transfer-tax-api-rental-housing";
import { rentalSuccessionOf } from "@/lib/stores/calc-wizard-asset-rental-period";
import { rentalUnitSchema } from "@/lib/api/transfer-tax-schema-rental-exception";
import { toRentalHousingExceptionEngineInput } from "@/app/api/calc/transfer/_rental-engine-input";
import { rentalCardRowId } from "./rental-card-row-id";
import { rentalCardRentalType } from "@/lib/tax-engine/rental-card-surcharge-rows";
import { rentalUnitAptDeadlineInScope } from "./apt-deadline-extension-scope";
import { rentalUnitUrbanLifeQuestionInScope } from "./apt-deadline-extension-scope";
import { rentalUnitTerminationInScope } from "./rental-unit-termination-scope";
import { rentalUnitApartmentInScope } from "./rental-unit-apartment-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { format } from "@/lib/tax-engine/utc-date";
import { subMonths } from "@/lib/tax-engine/utc-date";

type RentalUnitForm = AssetForm["rentalHousingException"]["rentalUnits"][number];

export { rentalCardRowId };

/** 이동 행의 유형·기간을 정하는 맥락 — 양도 주택 자산(카드가 속한 자산)과 양도일. */
export interface RentalMoveContext {
  asset: AssetForm;
  transferDate: string;
}

/**
 * MHS2612-MS-12 (P-05-f2) — 엔진이 이 카드 호에 고르는 유형과, 그 유형 판정이 읽는 임대개시일.
 * 폼 → 엔진 입력은 계산 화면과 같은 변환 하나(`toRentalHousingExceptionApi` → `rentalUnitSchema` → `toRentalHousingExceptionEngineInput`)를 거친다.
 */
function engineChosenRentalFacts(u: RentalUnitForm, ctx: RentalMoveContext): Pick<HouseEntry, "rentalType" | "rentalStartDate"> {
  const kind = rentalSuccessionOf(u);
  if (kind === "household_gift") return {};
  const transferDate = toOptionalDate(ctx.transferDate);
  if (!transferDate) return {};
  const rh = ctx.asset.rentalHousingException;
  const wire = toRentalHousingExceptionApi({ ...ctx.asset, rentalHousingException: { ...rh, applyException: true, scenario: "A", rentalUnits: [u] } }) as
    | { rentalUnits: unknown[] }
    | undefined;
  const parsed = rentalUnitSchema.safeParse(wire?.rentalUnits[0]);
  if (!parsed.success) return {};
  const engineUnit = toRentalHousingExceptionEngineInput({ applyException: true, scenario: "A", rentalUnits: [parsed.data] })?.rentalUnits[0];
  if (!engineUnit) return {};
  // 2020.8.18. 전 멸실 「예」 — 명부 행에 그 칸이 없다(유형을 실으면 명부가 2호로 판정해 엔진 not_deemed와 갈린다).
  if (engineUnit.rentalAutoTermination && engineUnit.preAddendaDemolished === true) return {};
  const predecessor = parseFloat(u.decedentRentalMonths ?? "") || 0;
  // 상속 승계는 명부가 피상속인 개월(`decedentRentalMonths`)을 따로 더한다 — 엔진 개월은 이미 합산돼 있어 본인 개월만 날짜로 옮긴다.
  // 포괄양수는 명부가 전 사업자 개월을 더하지 않아 합산분을 날짜로 옮길 수 없다 → 그 개월이 있으면 개시일을 비운다.
  const ownMonths = engineUnit.rentalMonths - (kind === "inheritance" ? predecessor : 0);
  const movable = Number.isInteger(ownMonths) && ownMonths > 0 && !(kind === "assumption" && predecessor > 0);
  // 말소 호의 임대는 말소일까지 — 양도일에서 거슬러 오르면 개시일이 말소일보다 뒤가 된다.
  const end = engineUnit.rentalAutoTermination && engineUnit.registrationCancellationDate ? engineUnit.registrationCancellationDate : transferDate;
  return {
    rentalType: rentalCardRentalType(engineUnit, transferDate),
    ...(movable ? { rentalStartDate: format(subMonths(end, ownMonths), "yyyy-MM-dd") } : {}),
  };
}

/**
 * 카드 임대 호 하나 → 명부 「장기임대」 행. 카드에 없는 칸(취득일)은 비워 둔다. 임대 유형·임대개시일은 엔진이 고른 값을 싣는다(위 머리말).
 * 상속 승계 호는 피상속인 등록 사실까지 옮기고, 증여·포괄양수 승계는 명부에 같은 칸이 없어 옮기지 않는다.
 */
export function rentalUnitToRosterRow(u: RentalUnitForm, ctx: RentalMoveContext): HouseEntry {
  const inheritedRental = u.rentalSuccession === "inheritance" || u.isInheritedRental === true;
  return {
    ...createHouseEntry(rentalCardRowId(u.unitId, rentalSuccessionOf(u) === "household_gift")),
    region: u.region === "seoul-metro" ? "capital" : "non_capital",
    regionCode: u.regionCode || undefined,
    officialPrice: u.officialPriceAtResidenceTransfer ?? "",
    isLongTermRental: true,
    isRegisteredRental: true,
    ...engineChosenRentalFacts(u, ctx),
    // ④와 같은 범위 술어 — 화면이 묻지 않는 구분에 남은 값은 엔진도 보내지 않는다(SYNC-3).
    isApartment: rentalUnitApartmentInScope(u) ? u.isApartment : false,
    isUrbanLifeHousingApartment: rentalUnitUrbanLifeQuestionInScope(u) && u.isUrbanLifeHousingApartment === true ? true : undefined,
    businessRegistrationDate: u.businessRegistrationDate,
    rentalRegistrationDate: u.rentalRegistrationDate,
    rentalRegisteredDate: u.rentalRegisteredDate,
    // 9유형 사실 — 카드 `requirementsConfirmed`(임대료 5% 이내 증액 등 요건 자기확인)는 엔진 `rowFor`가 `rentIncreaseUnder5Pct`로 싣는 같은 칸이다.
    rentIncreaseUnder5Pct: u.requirementsConfirmed,
    isNationalSizeHousing: u.isNationalSizeHousing,
    hasMinimum2Units: u.hasMinimum2Units,
    hasMinimum5UnitsInCity: u.hasMinimum5UnitsInCity,
    rentalLandArea: u.rentalLandArea,
    rentalTotalFloorArea: u.rentalTotalFloorArea,
    firstSaleContractDate: u.firstSaleContractDate || undefined,
    rentalStartOfficialPrice: u.standardPriceAtRentalStart,
    acquisitionOfficialPrice: u.acquisitionOfficialPrice,
    isExcluded918Rule: u.isExcluded918Rule,
    hasContractDepositProof: u.hasContractDepositProof,
    isExcludedShortToLongChange: u.isExcludedShortToLongChange,
    rentalAptDeadlineExtension: rentalUnitAptDeadlineInScope(u) ? u.aptDeadlineExtension : undefined,
    ...(rentalUnitTerminationInScope(u)
      ? {
          rentalCancelledDate: u.registrationCancellationDate || undefined,
          rentalCancellationReason: u.terminationReason || undefined,
          terminatedRegistrationType: u.terminatedRegistrationType || undefined, // SR1225-18
        }
      : {}),
    ...(inheritedRental
      ? {
          isInheritedRental: true,
          decedentRentalMonths: u.decedentRentalMonths || undefined,
          decedentBusinessRegistrationDate: u.donorBusinessRegistrationDate || undefined,
          decedentRentalRegistrationDate: u.donorRentalRegistrationDate || undefined,
          decedentRentalRegisteredDate: u.donorRentalRegisteredDate || undefined,
        }
      : {}),
  };
}

export function rentalUnitsToRosterRows(units: readonly RentalUnitForm[], ctx: RentalMoveContext): HouseEntry[] {
  return units.map((u) => rentalUnitToRosterRow(u, ctx));
}
