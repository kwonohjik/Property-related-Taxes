/**
 * MHS2612-MS-12 (P-05-f) — D6 전환(`swap-selling-house.ts`)이 §155⑳ 카드의 임대 호를 보유 주택 목록의 「장기임대」 행으로 옮기는 대응.
 *
 * 전환은 양도 주택 자산을 새로 만들어 카드를 비운다. 그러면 전환 전 표 ⑤ 행 k의 간이 판정(엔진이 카드 호를 중과 주택 집합에 더한다 —
 * `transfer-tax-surcharge-house-set.ts` R2·R4)은 카드 호를 세었는데, 전환 뒤 headline은 카드가 없어 세지 않는다(p05sync-02). 카드 호를 명부 행으로
 * 옮기면 두 결론이 같아진다.
 *
 * 🔑 옮기는 것은 **카드가 입력한 사실뿐**이다 — 값을 지어내지 않는다.
 *   - 취득일은 카드에 칸이 없다 → 빈칸. 명부 ④는 취득일 없는 행을 싣지 않으므로(`buildOtherHousesPayload`) 사용자가 채워야 센다.
 *   - 임대기간은 카드가 개월·기간 목록, 명부는 개시일·종료일(연수는 ④가 싣지 않는다 — Q-3)이라 모양이 다르다 → 옮기지 않는다(고지로 채우게 한다).
 *   - 「임대 유형(가~자목)」은 엔진이 목을 등록 시기로 정하지 않고 대 보는 판정이라(`rental-card-surcharge-rows.ts`) 클라이언트가 정하지 않는다 →
 *     비워 두면 명부의 등록 사실(legacy 경로)로 판정되고, 사용자가 유형을 고르면 아래 옮긴 9유형 사실이 그대로 쓰인다.
 *
 * 🔴 `swapSellingHouse`의 자산 칸 `rentalHousingException`은 처분 표(`ROW_FIELD_DISPOSITION`·`SELLING_EXCLUSION_DISPOSITION`) 밖이다 — 컴파일 가드가 잡지
 *    않는다. P-08-a(전환 대응표 완전성 가드)가 이 대응을 parity anchor로 옮길 수 있게 이 파일이 그 처리를 한 곳에 모은다(00-main S-12).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

type RentalUnitForm = AssetForm["rentalHousingException"]["rentalUnits"][number];

/** 옮긴 행 id — 카드 호 식별자(`unitId`)에서 만든다. 명부의 다른 행 id와 겹치지 않는다. */
export const rentalCardRowId = (unitId: string) => `rental-card-${unitId}`;

/**
 * 카드 임대 호 하나 → 명부 「장기임대」 행. 카드에 없는 칸(취득일·임대기간·유형)은 비워 둔다.
 * 상속 승계 호는 피상속인 등록 사실까지 옮기고, 증여·포괄양수 승계는 명부에 같은 칸이 없어 옮기지 않는다.
 */
export function rentalUnitToRosterRow(u: RentalUnitForm): HouseEntry {
  const inheritedRental = u.rentalSuccession === "inheritance" || u.isInheritedRental === true;
  return {
    ...createHouseEntry(rentalCardRowId(u.unitId)),
    region: u.region === "seoul-metro" ? "capital" : "non_capital",
    regionCode: u.regionCode || undefined,
    officialPrice: u.officialPriceAtResidenceTransfer ?? "",
    isLongTermRental: true,
    isRegisteredRental: true,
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

export function rentalUnitsToRosterRows(units: readonly RentalUnitForm[]): HouseEntry[] {
  return units.map(rentalUnitToRosterRow);
}
