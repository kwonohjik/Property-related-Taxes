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
 *   - 증여·포괄양수 승계 호는 유형·기간도 옮기지 않는다 — 엔진은 증여자 등록일로 목을 고르는데(`registrationBasis`) 명부 행에는 그 칸이 없어 같은 결정을 재현할 수 없다.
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
import { rentalCardRentalType } from "@/lib/tax-engine/rental-card-surcharge-rows";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { format } from "@/lib/tax-engine/utc-date";
import { subMonths } from "@/lib/tax-engine/utc-date";

type RentalUnitForm = AssetForm["rentalHousingException"]["rentalUnits"][number];

/** 옮긴 행 id — 카드 호 식별자(`unitId`)에서 만든다. 명부의 다른 행 id와 겹치지 않는다. */
export const rentalCardRowId = (unitId: string) => `rental-card-${unitId}`;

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
  if (kind === "household_gift" || kind === "assumption") return {};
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
  // 상속 승계는 명부가 피상속인 개월(`decedentRentalMonths`)을 따로 더한다 — 엔진 개월은 이미 합산돼 있어 본인 개월만 날짜로 옮긴다.
  const ownMonths = engineUnit.rentalMonths - (kind === "inheritance" ? parseFloat(u.decedentRentalMonths ?? "") || 0 : 0);
  return {
    rentalType: rentalCardRentalType(engineUnit, transferDate),
    ...(Number.isInteger(ownMonths) && ownMonths > 0 ? { rentalStartDate: format(subMonths(transferDate, ownMonths), "yyyy-MM-dd") } : {}),
  };
}

/**
 * 카드 임대 호 하나 → 명부 「장기임대」 행. 카드에 없는 칸(취득일)은 비워 둔다. 임대 유형·임대개시일은 엔진이 고른 값을 싣는다(위 머리말).
 * 상속 승계 호는 피상속인 등록 사실까지 옮기고, 증여·포괄양수 승계는 명부에 같은 칸이 없어 옮기지 않는다.
 */
export function rentalUnitToRosterRow(u: RentalUnitForm, ctx: RentalMoveContext): HouseEntry {
  const inheritedRental = u.rentalSuccession === "inheritance" || u.isInheritedRental === true;
  return {
    ...createHouseEntry(rentalCardRowId(u.unitId)),
    region: u.region === "seoul-metro" ? "capital" : "non_capital",
    regionCode: u.regionCode || undefined,
    officialPrice: u.officialPriceAtResidenceTransfer ?? "",
    isLongTermRental: true,
    isRegisteredRental: true,
    ...engineChosenRentalFacts(u, ctx),
    isApartment: u.isApartment,
    isUrbanLifeHousingApartment: u.isUrbanLifeHousingApartment,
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
    rentalAptDeadlineExtension: u.aptDeadlineExtension,
    ...(u.rentalAutoTermination
      ? { rentalCancelledDate: u.registrationCancellationDate || undefined, rentalCancellationReason: u.terminationReason || undefined }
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
