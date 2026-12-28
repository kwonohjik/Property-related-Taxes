/**
 * 취득세 계산 API 호출 함수
 * FormState (~78 필드) → POST /api/calc/acquisition → AcquisitionTaxResult
 *
 * 양도세 lib/calc/transfer-tax-api.ts 패턴 준수.
 * 빈 값은 undefined로 정규화하여 전송. Zod 서버 스키마와 일치.
 */

import { mergerToggleVisible } from "@/lib/calc/acquisition-merger-fields";
import { familySaleBody } from "@/lib/calc/acquisition-family-sale-fields";
import { relatedPartyVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { taxBaseBody } from "@/lib/calc/acquisition-tax-base-fields";
import { usesMarketValueInput } from "@/lib/calc/acquisition-tax-base-fields";
import { parseAmount } from "@/lib/calc/number-parse";
import { formReportedPrice } from "@/lib/calc/acquisition-form-price";
import { formInstallmentPayments } from "@/lib/calc/acquisition-form-price";
import type { FormState, OwnedHouseInfo as FormOwnedHouseInfo } from "@/components/calc/acquisition/shared";
// 간주취득 판별 leaf — ⑤·⑧과 같은 술어를 쓴다(손술어 사본 금지)
import { isDeemedAcquisitionCause } from "@/components/calc/acquisition/shared";
import { isFixedDeductionReductionVisible } from "@/components/calc/acquisition/shared";
import { isFirstHomeReductionVisible } from "@/components/calc/acquisition/shared";
import { rentalReductionBody } from "@/lib/calc/acquisition-tax-api-rental";
import { replacementReductionBody } from "@/lib/calc/acquisition-tax-api-replacement";
import { urbanRedevReductionBody } from "@/lib/calc/acquisition-tax-api-urban-redev";
import { agriReductionBody } from "@/lib/calc/acquisition-tax-api-agri";
import { seominHouseReductionBody } from "@/lib/calc/acquisition-tax-api-seomin";
import { veteranCalamityReductionBody } from "@/lib/calc/acquisition-tax-api-veteran-calamity";
import { localReductionBody } from "@/lib/calc/acquisition-tax-api-local-reduction";
import { natHousingBody } from "@/lib/calc/acquisition-tax-api-nat-housing";
import { businessReductionBody } from "@/lib/calc/acquisition-tax-api-business-reduction";
// 법률 제17473호 부칙 제6조 입력 게이트 leaf — ⑤와 같은 술어
import { effectiveSaleContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { isPre17473ContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { isPre16855ContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
import { isPre2026TempTwoHouseContractDate } from "@/lib/calc/acquisition-sale-contract-transition";
// §28의4③ 동시 취득 순서 입력 게이트 leaf — ⑤와 같은 술어
import { isSameDayOrderCandidate } from "@/lib/calc/acquisition-same-day-order";
// 원인 묶음 leaf — ⑤·⑧과 같은 술어 (V-2)
import { isOnerousCause } from "@/lib/calc/acquisition-cause-group";
import { isInheritanceCause } from "@/lib/calc/acquisition-cause-group";
import { isGiftLikeCause } from "@/lib/calc/acquisition-cause-group";
import { isOriginalCause } from "@/lib/calc/acquisition-cause-group";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { burdenedGiftDebtProofApplies } from "@/lib/tax-engine/acquisition-burdened-family";
import { isLuxuryReductionExcluded } from "@/lib/tax-engine/acquisition-surcharge/luxury";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import type { HouseCountInput, OwnedHouseInfo as EngineOwnedHouseInfo, RightAsset, OfficeAsset, PendingAcquisition } from "@/lib/tax-engine/house-count/types";
import { resolveHouseCount } from "@/lib/tax-engine/house-count/index";
import { matchingNonRealtyKind, nonRealtyKindRequired } from "@/lib/tax-engine/acquisition-non-realty-rate";
import { isAcquiredHouseExclusionCause } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";

// ============================================================
// 헬퍼
// ============================================================

function parseIntOrUndef(v: string): number | undefined {
  const n = parseInt(v);
  return isNaN(n) ? undefined : n;
}

function parseFloatOrUndef(v: string): number | undefined {
  const n = parseFloat(v);
  return isNaN(n) ? undefined : n;
}

function strOrUndef(v: string): string | undefined {
  return v.trim() ? v.trim() : undefined;
}

/** 두 날짜(YYYY-MM-DD) 중 빠른 날 — 한쪽만 있으면 그 값 (지방세법 §20 취득시기) */
function earlierDateStr(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

// ============================================================
// [P3] ownedHouses[] FormState → HouseCountInput 변환
// ============================================================

/**
 * FormState.OwnedHouseInfo → 엔진 OwnedHouseInfo (string → number 변환 포함)
 *
 * 이 함수에 오는 행은 오피스텔·입주권·분양권이 아닌 행, 즉 Step2 선택지 「주택」(`"housing"`)뿐이다.
 * 폼은 아파트·빌라 등 세부 유형을 받지 않으므로 엔진·Zod의 `"housing"`(세부 유형 미구분)으로 보낸다.
 * (종전에는 폼 값을 캐스팅해 넘겨 ⑫ enum에 없는 `"housing"`이 항상 400을 냈다 — OH-02)
 */
function mapToEngineHouseInfo(h: FormOwnedHouseInfo, preMarriageRight: boolean, form: FormState): EngineOwnedHouseInfo {
  const sv = parseAmount(h.standardValue) ?? 0;
  const share = parseFloat(h.ownershipShare);

  const info: EngineOwnedHouseInfo = {
    id: h.id,
    standardValue: sv,
    type: "housing",
    acquisitionDate: h.acquisitionDate,
    isMetropolitan: h.isMetropolitanRegion,
    isUrbanRegenerationArea: h.isUrbanRegenArea,
    // 공유지분 (§28의4④)
    ownershipShare: isNaN(share) ? undefined : share,
    coOwnersAllInHousehold: h.coOwnersAllInHousehold,
    // 한시 특례
    isHansiBenefitNewBuild: h.isHansiBenefit && h.hansiBenefitType === "new_build",
    isHansiBenefitLeaseRegistered: h.isHansiBenefit && h.hansiBenefitType === "lease_registered",
    isHansiBenefitUnsoldApt: h.isHansiBenefit && h.hansiBenefitType === "unsold_apt",
    // §28의4⑥6호 — 「배우자 소유」 칸은 혼인 전 분양권 취득 토글이 켜졌을 때만 보이므로 그때만 보낸다(⑤·⑧과 같은 조건)
    ownedBySpouse: preMarriageRight && h.ownedBySpouse ? true : undefined,
    ...sameDayOrderField(form, h),
  };

  // 공동상속 (§28의4⑤·⑥3호)
  Object.assign(info, jointInheritanceFields(h, true));

  return info;
}

/**
 * §28의4⑤ 공동상속 칸 — 주택·입주권·분양권·오피스텔 공용. 상속 토글 + 상속개시일이 있을 때만 보낸다.
 * 입주권·분양권은 1호(「그 주택 또는 오피스텔에 거주하는 사람」)가 없어 거주 칸을 보내지 않는다(⑤도 숨긴다).
 */
function jointInheritanceFields(h: FormOwnedHouseInfo, hasResidenceTier: boolean) {
  if (!h.isInherited || !h.inheritanceDate) return {};
  const out: {
    inheritanceDate: string;
    shareInInheritance?: number;
    maxShareInInheritors?: number;
    tieInMaxShare: boolean;
    isOldestInheritor: boolean;
    isResidentInInheritedHouse?: boolean;
    isOtherTiedHeirResident?: boolean;
  } = { inheritanceDate: h.inheritanceDate, tieInMaxShare: h.tieInMaxShare, isOldestInheritor: h.isOldest };
  const si = parseFloat(h.shareInInheritance);
  if (!isNaN(si)) out.shareInInheritance = si;
  const ms = parseFloat(h.maxShareInInheritors);
  if (!isNaN(ms)) out.maxShareInInheritors = ms;
  if (hasResidenceTier) {
    out.isResidentInInheritedHouse = h.isResident;
    out.isOtherTiedHeirResident = h.otherTiedHeirResides ?? false;
  }
  return out;
}

/**
 * §28의4③ 동시 취득 순서 — ⑤가 칸을 여는 행(취득일이 산정일 후보와 같은 행)에서 켠 값만 보낸다.
 * 엔진은 확정 산정일과 같은 날인지 다시 본다.
 */
function sameDayOrderField(form: FormState, h: FormOwnedHouseInfo): { sameDayOrderAfterPending?: true } {
  return h.sameDayOrderAfterPending && isSameDayOrderCandidate(form, h) ? { sameDayOrderAfterPending: true } : {};
}

/** FormState.OwnedHouseInfo (오피스텔) → 엔진 OfficeAsset */
function mapToEngineOfficeAsset(h: FormOwnedHouseInfo, form: FormState): OfficeAsset {
  return {
    id: h.id,
    standardValue: parseAmount(h.standardValue) ?? 0,
    // 법률 제17473호 부칙 제3조·제7조 · 소급 기준일 뒤 취득 판정 (OH-03·OH-26)
    acquisitionDate: h.acquisitionDate,
    contractDate: strOrUndef(h.contractDate ?? ""),
    ...officeHansiFields(h),
    ...sameDayOrderField(form, h),
    ...jointInheritanceFields(h, true),
  };
}

/**
 * §28의4⑥8·9호 오피스텔 한시 특례 — 선언(`isHansiBenefit`)이 켜지고 유형이 8호(`new_build`)·9호(`lease_registered`)일 때만 싣는다.
 * 오피스텔 행에 남은 주택용 유형(`unsold_apt`)·빈 유형은 보내지 않는다(⑧이 같은 조건에서 막는다). 호별로 읽는 사실만 싣는다.
 */
function officeHansiFields(h: FormOwnedHouseInfo): Partial<OfficeAsset> {
  if (!h.isHansiBenefit) return {};
  const kind = h.hansiBenefitType;
  if (kind !== "new_build" && kind !== "lease_registered") return {};
  const area = parseFloat(h.officeExclusiveAreaSqm);
  // 🔴 `parseAmount("")`는 0이다 — 빈 칸이 「0원」으로 실려 가격 한도를 통과하지 않게 값이 있을 때만 싣는다.
  const hasValue = strOrUndef(h.officeAcquisitionValue) !== undefined;
  return {
    hansiOfficeKind: kind,
    ...(isNaN(area) ? {} : { exclusiveAreaSqm: area }),
    ...(hasValue ? { acquisitionValue: parseAmount(h.officeAcquisitionValue) } : {}),
    isMetropolitan: h.isMetropolitanRegion,
    ...(kind === "new_build"
      ? strOrUndef(h.officeApprovalDate) ? { buildingApprovalDate: h.officeApprovalDate } : {}
      : {
          ...(strOrUndef(h.officeLeaseRegisteredDate) ? { leaseRegistrationDate: h.officeLeaseRegisteredDate } : {}),
          ...(h.officeLeaseObligationViolated ? { leaseObligationViolated: true } : {}),
        }),
  };
}

/** FormState.OwnedHouseInfo (입주권·분양권) → 엔진 RightAsset */
function mapToEngineRightAsset(h: FormOwnedHouseInfo, form: FormState): RightAsset {
  return {
    id: h.id,
    type: h.propertyType === "subscription_right" ? "subscription_right" : "redevelopment_right",
    rightAcquisitionDate: h.acquisitionDate,
    contractDate: strOrUndef(h.contractDate ?? ""),
    ...sameDayOrderField(form, h),
    // §28의4⑥3호 상속 5년 미경과(OH-24) · §28의4⑤ 공동상속 소유자 판정 — 입주권·분양권은 거주 단계 없음
    ...jointInheritanceFields(h, false),
  };
}

/**
 * 화면 게이트용 취득 후 주택 수 — 보유 주택 목록이 있으면 엔진 자동 산정(`resolveHouseCount`)과 같은 값,
 * 없으면 주택 수 선택값(교재 대조 U4: Step3 카드 게이트가 선택값만 보던 결함).
 * 엔진은 주택 수 기준일을 §20 확정 취득일로 다시 정하므로 잔금일·등기일이 다르면 화면 값과 어긋날 수 있다.
 */
export function resolveFormHouseCount(form: FormState): number {
  const input = buildHouseCountInput(form);
  if (input) return resolveHouseCount(input, undefined).effectiveCount;
  return parseInt(form.houseCountAfter) || 1;
}

/**
 * FormState.ownedHouses[] → HouseCountInput
 * 취득 주택 자체(pendingAcquisition)는 별도 입력 필드에서 구성
 */
function buildHouseCountInput(form: FormState): HouseCountInput | undefined {
  if (!form.ownedHouses || form.ownedHouses.length === 0) return undefined;

  const houses: EngineOwnedHouseInfo[] = [];
  const rights: RightAsset[] = [];
  const offices: OfficeAsset[] = [];
  // §28의4⑥6호 — 혼인 전 분양권 취득은 분양권·입주권 취득(acquiredViaRight) 안의 하위 입력이다
  const preMarriageRight = form.acquiredViaRight && form.acquiredViaPreMarriageRight;

  for (const h of form.ownedHouses) {
    if (h.propertyType === "officetel") {
      offices.push(mapToEngineOfficeAsset(h, form));
    } else if (h.propertyType === "right" || h.propertyType === "subscription_right") {
      rights.push(mapToEngineRightAsset(h, form));
    } else {
      houses.push(mapToEngineHouseInfo(h, preMarriageRight, form));
    }
  }

  // [H9] 취득 대상 주택(주택 취득 시)을 pendingAcquisition으로 전달 → 자동 주택수에 +1 반영.
  // 미전달 시 취득 주택이 누락돼 다주택 중과 임계(2·3주택)를 놓친다.
  const isHousingAcq = form.propertyType === "housing";
  const pendingAcquisition: PendingAcquisition | undefined = isHousingAcq
    ? {
        isMetropolitan: form.isMetropolitanRegion,
        acquisitionValue:
          parseAmount(form.reportedPrice) ?? parseAmount(form.standardValue) ?? 0,
        areaSqm: form.areaSqm ? parseFloat(form.areaSqm) || undefined : undefined,
        acquiredViaRight: form.acquiredViaRight || undefined,
        rightAcquisitionDate: strOrUndef(form.rightAcquisitionDate),
        viaPreMarriageSubscriptionRight: preMarriageRight || undefined,
        marriageDate: preMarriageRight ? strOrUndef(form.marriageDate) : undefined,
        isHansiBenefitNewBuild: form.isHansiBenefitNewBuild || undefined,
        isHansiBenefitLeaseRegistered: form.isHansiBenefitLeaseRegistered || undefined,
        isHansiBenefitUnsoldApt: form.isHansiBenefitUnsoldApt || undefined,
      }
    : undefined;

  // [H10] 주택 수 산정 기준일 = 취득일(잔금일 우선, 없으면 계약일). 미전달 시 엔진이 오늘로 defaulting.
  // ⚠️ E-5 — 취득세 엔진(`acquisition-tax.ts` Step 4.5)은 이 값을 **§20 확정 취득일로 덮어쓴다**
  //    (등기일이 잔금일보다 앞서면 등기일 · 영 §20⑭). 유일한 소비자가 덮어쓰므로 판정에는 쓰이지 않는다.
  const referenceDate = strOrUndef(form.balancePaymentDate) ?? strOrUndef(form.contractDate);

  return {
    houses,
    rights,
    offices,
    // household 멤버 개별 정보는 FormState 미지원 → 빈 배열. 별도 세대원 주택은 목록에서 빼도록 Step2가 안내한다(U3)
    household: { members: [] },
    trustedHouseCount: parseInt(form.trustedHouseCount) || 0,
    pendingAcquisition,
    referenceDate,
  };
}

// ============================================================
// 메인 변환 함수
// ============================================================

/**
 * FormState → API 요청 바디 변환
 * 모든 빈 값 / false 값은 undefined로 정규화
 */
export function buildAcquisitionTaxBody(form: FormState): Record<string, unknown> {
  const isOriginal = isOriginalCause(form.acquisitionCause);
  const isOnerous = isOnerousCause(form.acquisitionCause);
  const isBurdened = form.acquisitionCause === "burdened_gift";
  const isGift = form.acquisitionCause === "gift" || form.acquisitionCause === "burdened_gift";
  const isHousing = form.propertyType === "housing";
  const isCorporation = form.acquiredBy === "corporation";

  // ─── 과세 기본 정보 ───
  const body: Record<string, unknown> = {
    propertyType: form.propertyType,
    acquisitionCause: form.acquisitionCause,
    acquiredBy: form.acquiredBy,
    // 거래금액 칸은 유상 원인에서만 보인다(Step0) — 다른 원인으로 바꾼 뒤 남은 값은 보내지 않는다(V-2).
    // 부담부증여 전체 가액 fallback(`acquisition-tax-base.ts`)이 숨은 거래금액을 과세표준으로 썼다.
    // 연부취득은 회차 합산(Zod 통과 보장) — ⑧ 생애최초 소형주택 대조와 같은 값(`acquisition-form-price.ts`)
    reportedPrice: formReportedPrice(form),
  };

  // 시가인정액
  const mv = parseAmount(form.marketValue);
  if (mv && usesMarketValueInput(form)) body.marketValue = mv;

  // 시가표준액
  const sv = parseAmount(form.standardValue);
  if (sv) body.standardValue = sv;

  // 전체 주택 시가표준액
  const wsv = parseAmount(form.wholeHouseStandardValue);
  if (wsv) body.wholeHouseStandardValue = wsv;

  // 채무액 (부담부증여)
  if (isBurdened) {
    const enc = parseAmount(form.encumbrance);
    if (enc) body.encumbrance = enc;
  }

  // 공사비 (원시취득)
  if (isOriginal) {
    const cc = parseAmount(form.constructionCost);
    if (cc) body.constructionCost = cc;
  }

  // 특수관계인
  // 특수관계인 토글은 유상거래 화면에서만 보인다(Step1) — 증여로 바꾼 뒤 남은 값은 보내지 않는다
  if (form.isRelatedParty && relatedPartyVisible(form)) body.isRelatedParty = true;
  // 차량·기계장비 사실상취득가격 인정 사유(영 §18의3) · 주택의 부속토지만 취득(영 §11의3)
  Object.assign(body, taxBaseBody(form));
  // 배우자·직계존비속 매매(지법 §7⑪) — 매도인 관계·지급 증명 금액 · 주택 외 저가 거래 판정용 지분율
  Object.assign(body, familySaleBody(form));

  // 시행령 §22 비영리사업자(§11①2호 단서 2.8%) — 비영리법인 선택 시만 보인다(Step0). 다른 취득자로 바꾼 뒤 남은 값은 보내지 않는다
  if (form.acquiredBy === "nonprofit" && form.isNonprofitBusinessOperator) body.isNonprofitBusinessOperator = true;
  // 법인 합병·분할(§11⑤) — 토글이 보일 때만 보낸다
  if (mergerToggleVisible(form) && form.isMergerOrDivision) body.isMergerOrDivision = true;
  // 차량·기계장비·선박·항공기 종류(§12①) — 물건을 바꾸거나 간주취득으로 바꾼 뒤 남은 값은 보내지 않는다
  if (nonRealtyKindRequired(form)) body.nonRealtyKind = matchingNonRealtyKind(form.propertyType, form.nonRealtyKind);

  // ─── 주택 관련 ───
  if (isHousing) {
    // 전용면적 (소수점 허용 — areaSqm은 DecimalInput 값)
    const area = parseFloatOrUndef(form.areaSqm);
    if (area) body.areaSqm = area;

    // 취득 후 주택 수
    const hcnt = parseInt(form.houseCountAfter) || 1;
    body.houseCountAfter = hcnt;

    // 조정대상지역
    if (form.isRegulatedArea) body.isRegulatedArea = true;

    // 수도권 여부 (1억/2억 한도) — false도 반드시 전송(mirror-pattern).
    // `if (…) = true`로 false를 drop하면 엔진 기본값으로 반전되어 비수도권 주택이
    // 수도권(1억)으로 오판돼 1~2억 저가주택 중과배제를 상실한다.
    body.isMetropolitanRegion = form.isMetropolitanRegion;

    // 정비구역
    if (form.isUrbanRegenerationArea) body.isUrbanRegenerationArea = true;

    // 일시적 2주택 — 개인만(§28의5①은 §13의2①2호 1세대 2주택). 화면 카드도 개인에게만 보인다(Step3).
    if (form.isTemporaryTwoHouse && form.acquiredBy === "individual") {
      body.isTemporaryTwoHouse = true;
      const pd = strOrUndef(form.previousHouseAcquisitionDate);
      if (pd) body.previousHouseAcquisitionDate = pd;
      const pr = strOrUndef(form.previousHouseRegion);
      if (pr) body.previousHouseRegion = pr;
      const nr = strOrUndef(form.newHouseRegion);
      if (nr) body.newHouseRegion = nr;
      // §28의5① 2026 개정 부칙 제2조② — ⑤가 조정→조정·2026.8.26. 이전 계약일에서만 증빙 칸을 보여 준다.
      if (
        pr === "regulated" && nr === "regulated" &&
        isPre2026TempTwoHouseContractDate(form) && form.hasContractDepositProof
      ) {
        body.hasContractDepositProof = true;
      }
    }

    // §13의2④ 지정 전 계약 보호 — 매매계약만(⑤ 카드도 매매에서만 보인다, U5)
    if (form.contractDateBeforeRegulation && form.acquisitionCause === "purchase") {
      body.contractDateBeforeRegulation = true;
      const rd = strOrUndef(form.regulationDesignationDate);
      if (rd) body.regulationDesignationDate = rd;
      if (form.hasContractDepositProof) body.hasContractDepositProof = true;
    }

    // [E-6] 법률 제17473호 부칙 제6조 — 주택 매매의 매매계약일(연부취득이면 연부 매매계약일).
    //   요건 칸(계약금 증빙·계약 당시 보유)은 ⑤가 2020.7.10. 이전 계약일에서만 보여 주므로 같은 조건에서만 보낸다.
    const scd = effectiveSaleContractDate(form);
    if (scd) body.saleContractDate = scd;
    if (isPre17473ContractDate(form)) {
      if (form.hasContractDepositProof) body.hasContractDepositProof = true;
      if (form.acquiredBy === "individual" && form.ownedHouseAtSaleContract) body.ownedHouseAtSaleContract = true;
    }
    // 법률 제16855호 부칙 제14조 — ⑤가 2020.1.1. 전 계약일에서만 「공동주택 분양계약」 칸을 보여 준다
    if (isPre16855ContractDate(form) && form.isApartmentPresaleContract) body.isApartmentPresaleContract = true;

    // 공유지분
    const share = parseFloatOrUndef(form.acquisitionOwnershipShare);
    if (share && share < 1) {
      body.acquisitionOwnershipShare = share;
      if (form.coOwnersAllInHousehold) body.coOwnersAllInHousehold = true;
    }

    // 분양권·입주권 권리취득일 소급
    if (form.acquiredViaRight) {
      body.acquiredViaRight = true;
      const rad = strOrUndef(form.rightAcquisitionDate);
      if (rad) body.rightAcquisitionDate = rad;
    }

    // 한시 특례 (취득 주택 자체)
    if (form.isHansiBenefitNewBuild) body.isHansiBenefitNewBuild = true;
    if (form.isHansiBenefitLeaseRegistered) body.isHansiBenefitLeaseRegistered = true;
    if (form.isHansiBenefitUnsoldApt) body.isHansiBenefitUnsoldApt = true;
    // §28의2 2~16·18호 — ⑤가 칸을 보여 주는 원인(유상거래·부담부증여)에서만
    if (form.acquiredHouseExclusion && isAcquiredHouseExclusionCause(form.acquisitionCause)) {
      body.acquiredHouseExclusion = form.acquiredHouseExclusion;
    }
    if (form.isMultiHouseholdWithUnitArea) body.isMultiHouseholdWithUnitArea = true;

    // 신탁재산 위탁자 주택 수
    const tc = parseIntOrUndef(form.trustedHouseCount);
    if (tc && tc > 0) body.trustedHouseCount = tc;

    // [P3] 보유 주택 배열 → HouseCountInput 자동 산정 (6차원 매트릭스)
    // ownedHouses[] 가 있으면 엔진 house-count/index.ts의 resolveHouseCount가
    // houseCountAfter를 자동 대체. 없으면 houseCountAfter 직접 입력 그대로 사용.
    const houseCountInput = buildHouseCountInput(form);
    if (houseCountInput) {
      body.houseCountInput = houseCountInput;
    }
  }

  /**
   * ─── 사치성 재산 ───
   *
   * 간주취득에서는 이 플래그가 **§15② 단서**(취득물건이 §13⑤ 해당 → 중과기준세율 ×500%)의
   * 입력이다. §13⑤ 산식(표준세율 + 중과기준세율×400%)이 간주취득에서 대수적으로 같은
   * 10%에 착지하므로 배선은 하나로 족하다 — `acquisition-deemed-proviso.ts` 참조.
   *
   * ⚠️ 과점주주 **물건별 구분 모드**에서는 행마다 `proviso`를 들고 있으므로 최상위 플래그를
   *    **strip** 한다. 안 하면 버킷 세액과 최상위 사치성 중과가 이중 적용된다.
   */
  const deemedMajorBucketMode =
    form.acquisitionCause === "deemed_major_shareholder" &&
    form.deemedMajorUseBuckets === true;

  if (form.isLuxuryProperty && !deemedMajorBucketMode) {
    body.isLuxuryProperty = true;
    const lt = strOrUndef(form.luxuryType);
    if (lt) body.luxuryType = lt;
  }

  /**
   * ─── 법인 중과 §13①②⑦ ───
   *
   * 🔴 **간주취득에서는 통째로 건너뛴다** (2026-09-12 — §15② 단서 작업 재검토에서 실측).
   *
   * 이 플래그들은 **Step 4(법인·특수) 전용 입력**인데, 간주취득은 `computeNextStep`이
   * `Step0 → Step1 → API 호출`로 **2단계에서 끝나** Step 4에 도달하지 못한다
   * (사이드바도 2칸만 그린다). 즉 간주취득에서 이 값들은 **화면에 없는 값**이고,
   * 남아 있다면 **다른 취득 원인으로 입력했다가 남은 stale 값**이다.
   *
   * 실측 — 법인 취득자가 매매 단계에서 과밀억제+본점신축을 켜 두고 간주취득으로 바꾸면
   * 3유형(과점주주·지목변경·개수) **전부** 세율이 `2% → 6%`로 뛰었다
   * (10억 기준 **+4,000만원** · 농특세 200만 → 600만). 끌 칸이 화면에 없으므로
   * 되돌릴 방법도 없었다 — 사치성(§13⑤)에서 막은 「끌 수 없다」 결함의 **나머지 절반**이다.
   *
   * ⚠️ 「§13①은 간주취득에 적용하지 않는다」는 것은 **계획서 U-1의 결정**이기도 하다
   *    (§13①은 「신축·증축」·「공장 신설·증설」이라는 **행위** 요건이라 간주취득 대응이
   *    미확정 — 6%는 2%의 3배라 근거 없이 적용하면 불리 적용).
   *    종전에는 문서가 「제외」라 적고 코드가 stale 경로로 적용하고 있었다.
   *    ⇒ **엔진은 그대로 둔다** — §15② 단서에 §13①이 명문으로 있으므로 U-1이 풀리면
   *    입력 경로만 열면 된다. 막는 자리는 ④(입력 경로)다.
   *
   * §13②·§13⑦·휴면법인은 세액을 바꾸지 않았지만(실측 2% 유지) 같은 이유로 함께 막는다 —
   * `isSurcharged` 표시가 화면에 없는 값으로 흔들린다.
   */
  const isDeemedCauseForCorp = isDeemedAcquisitionCause(form.acquisitionCause);

  if (isCorporation && !isDeemedCauseForCorp && form.isCorpMetroSurcharge) {
    body.isCorpMetroSurcharge = true;
  }

  if (isCorporation && !isDeemedCauseForCorp) {
    if (form.isMetropolitanCongestion) body.isMetropolitanCongestion = true;
    if (form.isHeadquarterNewBuild) body.isHeadquarterNewBuild = true;
    if (form.isNonUrbanFactory) {
      body.isNonUrbanFactory = true;
      const fc = strOrUndef(form.factoryComponent);
      if (fc) body.factoryComponent = fc;
    }
    if (form.isWithin5YearsOfEstablishment) body.isWithin5YearsOfEstablishment = true;
    const ebt = strOrUndef(form.excludedBusinessType);
    if (ebt) body.excludedBusinessType = ebt;
    if (form.isDormantCorpAcquisition) {
      body.isDormantCorpAcquisition = true;
      const dct = strOrUndef(form.dormantCorpType);
      if (dct) body.dormantCorpType = dct;
    }
  }

  // ─── 세율특례 §15 ───
  const srt = strOrUndef(form.specialRateType);
  if (srt) {
    body.specialRateType = srt;
    if (form.isOneHouseHousehold) body.isOneHouseHousehold = true;
    if (form.isSelfCultivatedFarmlandInheritance) body.isSelfCultivatedFarmlandInheritance = true;
  }

  // ─── 민간임대사업자 감면(지특법 §31·§31의3) — 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, rentalReductionBody(form));

  // ─── 무상취득 관계 ───
  if (isGift) {
    const gor = strOrUndef(form.giftorRelation);
    if (gor) body.giftorRelation = gor;
    if (form.giftDebtRepaymentProven && burdenedGiftDebtProofApplies(form)) body.giftDebtRepaymentProven = true;
    if (form.giftorIs1HHHolder) body.giftorIs1HHHolder = true;
  }

  // ─── 생애최초 주택 감면 — 카드가 보이는 경우(주택·개인)만(⑤·⑧과 같은 술어) ───
  if (isFirstHomeReductionVisible(form) && form.isFirstHome) {
    body.isFirstHome = true;
    if (form.isMetropolitan) body.isMetropolitan = true;
    if (form.isSmallHouseFirstHome) body.isSmallHouseFirstHome = true;
    // §36의3①1호 라목 — 2026.1.1. 전 취득이면 엔진이 200만원으로 계산·고지(구간 판정은 엔진 단일 소스)
    if (form.isDepopulationAreaFirstHome) body.isDepopulationAreaFirstHome = true;
    // 종전 §36의3①(2022.6.20. 이전 취득) 소득 요건 — 엔진은 그 구간에서만 읽는다(구간 판정은 엔진 단일 소스)
    if (form.firstHomeIncomeWithin70M) body.firstHomeIncomeWithin70M = true;
  }

  // ─── 출산·양육(지특법 §36의5) · 전세사기피해자(§36의4) 감면 — 칸이 보이는 경우(주택·개인·간주취득 아님)만 ───
  const showFixedDeduction = isFixedDeductionReductionVisible(form);
  if (showFixedDeduction && form.isBirthChildcare) {
    body.isBirthChildcare = true;
    if (form.childBirthDate) body.childBirthDate = form.childBirthDate;
    if (form.birthOneHomeHousehold) body.birthOneHomeHousehold = true;
  }
  if (showFixedDeduction && form.isJeonseFraudVictim) body.isJeonseFraudVictim = true;

  // ─── 농특세 읍·면 지역 ───
  if (form.isRuralRegion) body.isRuralRegion = true;

  // ─── 취득 시기 — 원인 묶음별로 화면(Step0)에 보이는 칸만 보낸다 (V-2) ───
  // 엔진은 빈 칸을 다른 원인의 칸으로 대신 채운다(증여 `contractDate ?? balancePaymentDate`,
  // 상속 `balancePaymentDate ?? contractDate`, 간주 `balancePaymentDate`). 원인을 바꾼 뒤 남은 숨은
  // 날짜가 취득일·신고기한·연혁 게이트를 바꾸지 않도록 막는 자리는 ④다. 간주취득은 아래 간주 블록이
  // 자기 날짜로만 `balancePaymentDate`를 채운다.
  const cause = form.acquisitionCause;
  if (isOnerous) {
    const bp = strOrUndef(form.balancePaymentDate);
    if (bp && !form.isInstallmentAcquisition) body.balancePaymentDate = bp; // 연부 ON이면 잔금일 칸이 숨는다
    const reg = strOrUndef(form.registrationDate);
    if (reg) body.registrationDate = reg;
  } else if (isInheritanceCause(cause)) {
    const bp = strOrUndef(form.balancePaymentDate); // 상속개시일 칸이 같은 필드를 쓴다
    if (bp) body.balancePaymentDate = bp;
  } else if (isGiftLikeCause(cause)) {
    const cd = strOrUndef(form.contractDate);
    if (cd) body.contractDate = cd;
  } else if (isOriginal) {
    const ua = strOrUndef(form.usageApprovalDate);
    if (ua) body.usageApprovalDate = ua;
    // 사실상 사용 개시일 (원시취득 사용승인 이전 실거주)
    const aud = form.actualUsageDate ? strOrUndef(form.actualUsageDate) : undefined;
    if (aud) body.actualUsageDate = aud;
  }

  // ─── P5UI 누락 필드 ───
  // 과점주주 도달일 (휴면법인 인수 시 5년 기산)
  const msd = form.majorShareholderDate ? strOrUndef(form.majorShareholderDate) : undefined;
  if (msd) body.majorShareholderDate = msd;


  // ─── 연부취득 (§10의5) ───
  if (
    form.isInstallmentAcquisition &&
    Array.isArray(form.installments) &&
    form.installments.length > 0
  ) {
    const engineInstallments = formInstallmentPayments(form);
    // reportedPrice는 회차 합산(`formReportedPrice`) — 위 과세 기본 정보에서 이미 실었다
    if (engineInstallments.length > 0) body.installments = engineInstallments;
    // 연부 매매계약일 — 2년 판정 기산일(⑤ InstallmentPaymentsSection·⑧과 같은 칸). 주택 전용 saleContractDate와 달리 물건 종류 무관
    const icd = strOrUndef(form.installmentContractDate ?? "");
    if (icd) body.installmentContractDate = icd;

    // 마지막 회차 지급일 → balancePaymentDate 자동 설정 (취득시기 결정용)
    const lastPayment = [...form.installments]
      .filter((p) => p.paymentDate)
      .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate))
      .at(-1);
    if (lastPayment?.paymentDate) {
      body.balancePaymentDate = lastPayment.paymentDate;
    }
  }

  // ─── §13⑦ 사치성 + 대도시 법인 — 카드가 보일 때만 싣는다(⑤ Step4와 같은 술어 `isLuxuryReductionExcluded`) ───
  // 숨은 카드(2023.3.14. 이후 별장 · 사치성 끔)에 남은 값이 엔진 `effectiveCorpMetro`를 거쳐 §15① 단서 × 3을 켜는 경로를 막는다
  if (
    body.isCorpMetroSurcharge &&
    !isLuxuryReductionExcluded(form, hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : undefined)
  ) {
    delete body.isCorpMetroSurcharge;
  }

  // ─── 토지수용 등 대체취득 감면(지특법 §73) — 취득 시기 칸이 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, replacementReductionBody(form, body));

  // ─── 주거환경개선·재개발 감면(지특법 §74④⑤) — 취득 시기·전용면적·민간임대 합산분이 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, urbanRedevReductionBody(form, body));

  // ─── 자경농지(§6①)·농업용 시설(§6②)·귀농인(§6④)·서민주택(§33②) — 취득 시기·전용면적이 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, agriReductionBody(form, body));
  Object.assign(body, seominHouseReductionBody(form, body));
  // ─── 국가유공자 대부금(§29①)·천재지변 피해(§92①⑤) — 취득 시기가 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, veteranCalamityReductionBody(form, body));
  // ─── 인구감소지역(§75의5)·미분양(§33의3)·농어촌 주택개량(§16)·빈집(§75의6) — 취득 시기가 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, localReductionBody(form, body));
  // ─── 농특세 서민주택 판정(시행령 §4⑤) — 취득 시기·§16 칸이 채워진 뒤 · 칸이 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, natHousingBody(form, body));
  // ─── 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) — 취득 시기가 채워진 뒤 · 카드가 보이는 경우만(⑤·⑧과 같은 술어) ───
  Object.assign(body, businessReductionBody(form, body));

  // ─── 간주취득 ───
  const isDeemedMajor = form.acquisitionCause === "deemed_major_shareholder";
  const isDeemedLand  = form.acquisitionCause === "deemed_land_category";
  const isDeemedReno  = form.acquisitionCause === "deemed_renovation";

  if (isDeemedMajor) {
    /**
     * 물건별 구분 행 → 엔진 `assetBuckets`.
     * 금액이 비어 있는 행은 보내지 않는다(⑧ validate가 이미 차단하지만, 전송 단계에서도
     * 0원 버킷이 섞이지 않게 한다 — 0원 버킷은 세액엔 영향이 없지만 결과 카드에 빈 행을 만든다).
     */
    const bucketRows = deemedMajorBucketMode
      ? (form.deemedMajorAssetBuckets ?? [])
          .map((r) => ({
            ...(r.label.trim() ? { label: r.label.trim() } : {}),
            bookValue: parseAmount(r.bookValue) ?? 0,
            proviso: r.proviso,
            ...(r.proviso === "luxury" && r.luxuryType ? { luxuryType: r.luxuryType } : {}),
          }))
          .filter((r) => r.bookValue > 0)
      : [];

    const corporateAssetValue = parseAmount(form.deemedMajorCorporateAssetValue ?? "");
    const prevRatio = parseFloatOrUndef(form.deemedMajorPrevShareRatio ?? "");
    const newRatio  = parseFloatOrUndef(form.deemedMajorNewShareRatio ?? "");

    body.deemedInput = {
      majorShareholder: {
        corporateAssetValue: corporateAssetValue ?? 0,
        // UI: 0~100 % → 엔진: 0~1
        prevShareRatio: prevRatio !== undefined ? prevRatio / 100 : 0,
        newShareRatio:  newRatio  !== undefined ? newRatio  / 100 : 0,
        isListed: form.deemedMajorIsListed ?? false,
        // 법인 설립 시 발행 주식 취득 (지방세법 §7⑤ 괄호 — 취득으로 보지 아니함)
        ...(form.deemedMajorIsFoundingShare ? { isFoundingShare: true } : {}),
        // §15② 단서 물건별 내역 — 구분 모드에서만. 엔진이 합계를 총가액으로 삼는다.
        ...(bucketRows.length > 0 ? { assetBuckets: bucketRows } : {}),
      },
    };

    // 과점주주 도달일 (취득시기 결정용)
    const dMsd = form.deemedMajorShareholderDate
      ? strOrUndef(form.deemedMajorShareholderDate)
      : undefined;
    if (dMsd) {
      body.majorShareholderDate = dMsd;
      // [L2] 취득시기 = 과점주주 도달일 → balancePaymentDate에 매핑
      // (deemed_land·deemed_reno와 동일. 미설정 시 timing이 오늘로 defaulting해 취득일·신고기한 오표시)
      body.balancePaymentDate = dMsd;
    }
  }

  if (isDeemedLand) {
    const prevSv = parseAmount(form.deemedLandPrevStandardValue ?? "");
    const newSv  = parseAmount(form.deemedLandNewStandardValue ?? "");
    const lcd = strOrUndef(form.deemedLandChangeDate ?? "");        // 사실상 변경 완료일
    const lrd = strOrUndef(form.deemedLandRegistrationDate ?? "");  // 공부 등록일

    /**
     * 과세표준 축 — 본칙(§10의6①1호)과 보충(§10의6②1호·시행령 §18의6 1호)은 **상호배타**.
     *
     * 🔴 **꺼진 쪽은 보내지 않는다.** 두 칸이 한 화면에 있었던 적이 있으므로 토글을 바꾸면
     *    반대편 값이 폼에 남는다. 함께 보내면 엔진이 본칙을 택해도 결과 카드가 남은
     *    시가표준액을 그려 「무엇으로 계산했는가」가 흐려진다
     *    (`feedback_plan_exclusion_decision_needs_a_code_gate` — 막는 자리는 입력 경로다).
     */
    const actualKnown = form.deemedLandActualPriceKnown === true;
    const actualPrice = parseAmount(form.deemedLandActualPrice ?? "");

    body.deemedInput = {
      landCategory: {
        prevCategory:      (form.deemedLandPrevCategory ?? "대") as import("@/lib/tax-engine/types/acquisition.types").LandCategory,
        newCategory:       (form.deemedLandNewCategory ?? "대") as import("@/lib/tax-engine/types/acquisition.types").LandCategory,
        ...(actualKnown
          ? { actualPrice: actualPrice ?? 0 }
          : { prevStandardValue: prevSv ?? 0, newStandardValue: newSv ?? 0 }),
        // 엔진 취득시기 안내 경고 생성용 (acquisition-deemed.ts)
        ...(lcd ? { actualChangeDate: lcd } : {}),
        ...(lrd ? { registrationDate: lrd } : {}),
      },
    };

    // 취득시기 = 사실상 변경 완료일과 공부 등록일 중 빠른 날 (시행령 §20⑩)
    // → balancePaymentDate에 매핑 (엔진 timing이 deemedAcquisitionDate로 사용)
    const earliest = earlierDateStr(lcd, lrd);
    if (earliest) body.balancePaymentDate = earliest;
  }

  if (isDeemedReno) {
    const prevSv = parseAmount(form.deemedRenovationPrevStandardValue ?? "");
    const newSv  = parseAmount(form.deemedRenovationNewStandardValue ?? "");
    const rend = strOrUndef(form.deemedRenovationDate ?? "");                 // 사용승인일(개수 완료일)
    const raud = strOrUndef(form.deemedRenovationActualUsageDate ?? "");      // 사실상 사용개시일

    body.deemedInput = {
      renovation: {
        renovationType:    form.deemedRenovationType ?? "structural_change",
        prevStandardValue: prevSv ?? 0,
        newStandardValue:  newSv  ?? 0,
        // 엔진 취득시기 안내 경고 생성용 (acquisition-deemed.ts)
        ...(rend ? { usageApprovalDate: rend } : {}),
        ...(raud ? { actualUsageDate: raud } : {}),
      },
    };

    // 취득시기 = 사용승인일과 사실상 사용개시일 중 빠른 날 (지방세법 §20)
    const earliest = earlierDateStr(rend, raud);
    if (earliest) body.balancePaymentDate = earliest;
  }

  return body;
}

// ============================================================
// API 호출 함수 (FormState → AcquisitionTaxResult)
// ============================================================

export async function callAcquisitionTaxAPI(form: FormState): Promise<AcquisitionTaxResult> {
  const body = buildAcquisitionTaxBody(form);

  const res = await fetch("/api/calc/acquisition", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const json = await res.json();
  if (!res.ok || !json.data) {
    const errObj = json.error;
    const errMsg = typeof errObj === "object" ? errObj?.message : (errObj as string);
    throw new Error(errMsg ?? "계산 중 오류가 발생했습니다.");
  }
  return json.data as AcquisitionTaxResult;
}
