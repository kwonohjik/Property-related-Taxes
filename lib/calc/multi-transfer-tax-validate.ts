/**
 * 다건 양도소득세 폼 검증
 */

import { maxAnnualBasicDeductionUsed } from "@/lib/tax-engine/long-residence-basic-deduction";
import { parseAmount } from "@/lib/calc/number-parse";
import type { MultiTransferFormData, PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { validateStep } from "./transfer-tax-validate";
import { isFullFractionalBundle } from "./transfer-tax-api-helpers";
import { MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_RIGHT_TO_MOVE_IN_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_MIXED_USE_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_PARCELS_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_COMPANION_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { MULTI_NEW_HOUSING_PRE_2016_UNSUPPORTED_MESSAGE } from "./multi-transfer-support-messages";
import { isMultiBlockedNewHousingReduction } from "./multi-transfer-support-messages";
import { MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE, flat20WithTaxReductionIndexes } from "./multi-flat20-reduction-scope";
import { multiRosterBlockMessage } from "./multi-roster-parity";
import { isForeignRealEstateForm } from "./transfer-foreign-scope";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { MULTI_FOREIGN_UNSUPPORTED_MESSAGE } from "./transfer-foreign-messages";
import { MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE } from "./related-party-price-scope";
import { rpCounterpartyOf } from "@/lib/stores/calc-wizard-asset-related-party-price";
import { MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "./buyer-paid-tax-scope";
import { buyerPaidTaxOn } from "@/lib/stores/calc-wizard-asset-buyer-paid-tax";
import { foreignCompletionPercent } from "./transfer-tax-validate-foreign";

/** 단건 자산의 필수 입력 완성도 검사 (0~100 정수) */
export function calcPropertyCompletion(form: PropertyItem["form"]): number {
  if (isForeignRealEstateForm(form)) return foreignCompletionPercent(form);
  const primary = form.assets?.[0];
  const checks = [
    !!primary?.assetKind,
    !!(form.contractTotalPrice && parseAmount(form.contractTotalPrice) > 0),
    !!form.transferDate,
    !!primaryAcquisitionDateOf(primary), // SR1225-31 — 이월과세는 증여 등기접수일(④와 같은 값). 취득일 칸이 없어 83%에서 멈췄다.
    !!(
      primary?.useEstimatedAcquisition
        ? primary.standardPriceAtAcq && primary.standardPriceAtTransfer
        : true
    ),
    !!form.householdHousingCount,
  ];
  const done = checks.filter(Boolean).length;
  return Math.round((done / checks.length) * 100);
}

/**
 * 다건(연간 합산) 경로가 정확히 계산할 수 없는 고급 모드를 명시 차단.
 *
 * 합산 엔진(`calculateTransferTaxAggregate`)은 자산별로 단건 엔진(`calculateTransferTax`)을
 * 그대로 호출한다. 그러나 다음 모드는 단건 API route(`/api/calc/transfer`)가 **별도 dispatch**
 * (겸용주택·일반건물·부담부증여 §159 등)로 처리하거나 전용 sub-object를 요구하는데,
 * 다건 변환(`buildPropertyPayload`)이 그 sub-object를 구성하지 않아 일반 양도로 잘못 계산된다.
 * 침묵 오산보다 명시 차단이 안전하다(법령 정확성 최우선).
 *
 * @returns 차단 사유 문자열, 지원 모드면 null
 */
export function validateMultiSupportedMode(form: PropertyItem["form"]): string | null {
  // 국외자산 부동산 건 — 국내 합산 엔진으로는 계산할 수 없다. 국외 자산 여러 개는 한 건의 계산 안(`foreignAssets[]`)에서 받는다(사용자 결정 D-M).
  if (isForeignRealEstateForm(form)) return MULTI_FOREIGN_UNSUPPORTED_MESSAGE;
  const a = form.assets?.[0];
  if (!a) return null;

  if (a.assetKind === "redevelopment_apt") {
    return MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE;
  }
  // 특수관계인 가격 조정(§96③·영 §163⑩) — 다건 ④·⑭는 이 입력을 옮기지 않는다(⑫ `MULTI_REJECT_RULES`와 같은 문구). 값을 두고 계산하면 조정 없이 거래대가로 계산된다.
  if (rpCounterpartyOf(a.rpSaleCounterparty) !== "none" || rpCounterpartyOf(a.rpAcqCounterparty) !== "none") {
    return MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE;
  }
  // 매수자 부담 양도소득세 합산 — 다건 ④는 이 입력을 옮기지 않는다(⑫와 같은 문구). 두면 매매대금만으로 계산된다.
  if (buyerPaidTaxOn(form)) return MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE;
  // 의제취득일 전 매수 §176조의2④ — 막지 않는다. ④·⑭가 단건과 같은 leaf로 옮긴다(분리 파트·일반건물 포함 · 계획서 multi-pre-deemed-purchase-no-compare-allow §9).
  /**
   * 조합원입주권 — `redevelopment_apt`와 **같은 이유**로 차단한다 (2026-08-23).
   *
   * 종전에는 이 가드에 빠져 있었다. 다건 화면은 단건 마법사를 그대로 임베드하므로
   * (`app/calc/transfer-tax/multi/MultiTransferTaxCalculator.tsx`) 입주권 자산을 만들 수 있는데,
   * 다건 변환(`multi-transfer-tax-api.ts`)은 §166 sub-object도 승계취득 필드도 만들지 않고
   * `fixedAcquisitionPrice`를 취득가액으로 쓴다 ⇒ **일반 양도로 조용히 오산**됐다.
   * 상단 축 A를 제거하면서 그 칸마저 사라지므로(취득가액 0 + 입력칸 없음) 명시 차단으로 바꾼다.
   */
  if (a.assetKind === "right_to_move_in") {
    return MULTI_RIGHT_TO_MOVE_IN_UNSUPPORTED_MESSAGE;
  }
  if (a.assetKind === "housing" && a.isMixedUseHouse) {
    return MULTI_MIXED_USE_UNSUPPORTED_MESSAGE;
  }
  // 상업용건물·오피스텔·일반건물은 막지 않는다(계획서 multi-building-valuation-support 트랙 C·G).
  //   상업용은 단건 엔진이 서브객체를 직접 읽고, 일반건물은 ⑭가 단건과 같은 토지·건물 카드로 펼친다(`multi-gb-expansion.ts`).
  //   일반건물 지분 분할 취득은 자산 2건 이상이라 아래 「한 건 내 다자산」 차단이 막는다(⑫는 `generalBuildingShares` 거부).
  // 배우자등 이월과세(§97의2) — 자산 단위 사건(`carryoverTaxation`)은 ④⑭가 단건과 같은 leaf로 옮긴다
  //   (계획서 multi-carryover-bg-gb-shares 트랙 CO). 연간 합산은 확정신고 1건이라 §97의2②3호 비교가 그 해 전체 결정세액으로 한다.
  //   당초 증여 때 인수한 채무 부분(매입분)은 연다(트랙 CO-DEBT) — 집계가 조각으로 나누고, 예정신고 세액은 카드 1장짜리 집계로 한다.
  //   파트 이월과세(P3 A 토지만 · P4 B 건물만 · C 증여자 분리)도 연다(트랙 CO-PART · Q-4 b) — ⑭가 단건과 같은 합성기로 옮기고, 엔진이 파트 A/B를
  //   그 자산의 결정세액으로 정한다. 다른 자산과 함께 신고하면 route가 «확인 필요»를 싣는다(`MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE`).
  // 부담부증여(소령 §159) — 자산 단위 info·`transferType`은 ④⑭가 단건과 같은 leaf로 옮긴다(트랙 BG · 자산별 §159 명세 echo).
  //   일반건물 부담부증여 × 이월과세는 단건처럼 카드 세트 A·B를 비교 단위로 펼친다 — 연간 합산은 그 해 전체 결정세액으로 비교한다(§97의2②3호).
  //   당초 증여자 신축·증축 가산세(§114조의2)도 연다(트랙 GB-BG-CO-DNB) — 펼침 카드 함수가 A 카드에만 신호를 싣고, 자산별 echo를 단건과 같은 사유로 싣는다.
  // 상속·증여 §163⑨ 취득가액(① 평가액 · ② §164 기준시가 · 의제 전 ③ 환산)은 다건도 단건과 같은 빌더로 싣는다
  //   (`buildPropertyPayload` — 계획서 multi-sec163-9-support.plan.md Q-1 a). ① 공란·② 부분 입력은 건별 ⑧(`validateStep` —
  //   `postDeemedClauseARequiredError` 등)이 단건과 같이 짚는다(Q-2 a). 종전 다건 전용 「상속 ① 공란」 가드와 #2888의 ② 입력 차단은 지웠다.
  // 비주택 → 주택 용도변경(§95⑤·⑥ · 영 §154⑤ 단서)은 **차단하지 않는다** (G2-4, 2026-10-11).
  //    종전 차단(Q26)의 사유는 다건 ④⑬이 `nonHousingToHousingConversion` 키와 §95⑤2호 거주월수 클램프를
  //    만들지 않는다는 배관 미비뿐이었다. 지금은 ④⑬(`multi-transfer-tax-api.ts`)이 단건과 같은 두 leaf
  //    (`isUsageConversionActive`·`clampResidenceToHousingPeriod`)로 싣고, ⑭(`multi/route.ts`)가 Date로 옮기며,
  //    ⑫ `MULTI_REJECT_RULES`도 이 키를 거부하지 않는다. 합산 엔진은 자산마다 단건 엔진을 그대로 부르고
  //    두 규칙 모두 자산 1건 단위(장특공제 기간 분할·보유기간 기산)라 단건 = 다건이다.
  //    고정: `__tests__/calc/multi-usage-conversion-block.anchor.test.ts`(차단하지 않음 + 단건 parity).
  // 개별주택가격 미공시 취득 3시점 환산(영 §164⑦)은 **차단하지 않는다** (2026-12-21 · 계획서 multi-phd-164-7-support).
  //    종전 차단의 사유는 다건 ④·⑭가 `preHousingDisclosure`를 옮기지 않는다는 배관 미비뿐이었다(F-12).
  //    지금은 ④가 단건과 같은 빌더(`buildPreHousingDisclosurePayload`)로 싣고 ⑭가 같은 leaf로 옮기며, ⑫도 거부하지 않는다.
  //    이월과세 × 증여자 3시점 환산(`carryoverPhdMode`)도 같은 빌더로 함께 풀린다(종전에는 ⑧ 통과 뒤 ⑫ 400 — 막다른 길).
  //    고정: `__tests__/calc/multi-phd-164-7.anchor.test.ts`(단건 parity M-1~M-13).
  if (a.parcelMode && a.assetKind === "land") {
    return MULTI_PARCELS_UNSUPPORTED_MESSAGE;
  }
  if (a.familyBusinessInheritance !== undefined) {
    return MULTI_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE;
  }
  // 토지·건물 취득일 분리·소유자 분리(§166⑥)는 차단하지 않는다 — ⑬·⑭가 단건과 같은 leaf로
  // 분리 축을 옮기고, 합산 엔진은 파트 단위로 §104⑤를 판정한다(F-12, 2026-09-19).
  // 미분양주택 감면(§98·§98의2~§98의8·§99의2)은 **막지 않는다**(2027-01-01). 종전 차단의 사유였던 세율 특칙 소실은 집계 엔진이 고쳤고(US-39 · Q-9 b),
  //    차감·세액감면·농특세까지 단건 = 다건을 조문·연도·보유기간 격자로 확인했다(anchor `transfer.route.multi-unsold-98-series`).
  //    §98 20% 주택 + 다른 건의 세액감면 조합만 신고 단위로 막는다(`multiPropertyBlockMessages`).
  // §99·§99의3은 2016.1.1. 이후 양도분만 연다(NH-72 · Q-16).
  if ((a.reductions ?? []).some((r) => isMultiBlockedNewHousingReduction(r.type, form.transferDate))) {
    return MULTI_NEW_HOUSING_PRE_2016_UNSUPPORTED_MESSAGE;
  }
  // 모드 2 — 보유 감면주택 주택수 제외(§89①3호 의제)는 **막지 않는다**(Q4, 2026-10-04).
  //    종전 차단(`transfer-calc-count-exclusion-row-link.plan.md` Q-4)의 사유는 다건 ⑬이 싣지 않는다는 것뿐이었다.
  //    지금은 ⑬(`specialHouseExclusionsPayload`)·⑭(`mapSpecialHouseExclusionsToEngine`)가 단건과 같은 leaf로
  //    건별 전송하고, 건별 ⑧(`validateStep` — 옛 선언·행 필수값)도 단건과 같다. 단건 = 다건은
  //    `transfer.route.multi-special-act-exclusion.anchor.test.ts`가 고정한다.
  if ((form.assets?.length ?? 0) > 1) {
    // 일반건물 지분 분할 취득(같은 물건의 전 지분)만 연다 — ④가 단건과 같은 빌더(`buildGeneralBuildingShares`)로 지분 배열을 만들고 ⑭가 지분 카드로 펼친다(트랙 GS).
    //   그 밖의 한 건 내 다자산(함께 양도)은 계속 막는다.
    if (!isMultiGbSharesForm(form)) return MULTI_COMPANION_UNSUPPORTED_MESSAGE;
    // 지분 × 부담부증여(× 이월과세)는 단건 축 B와 같은 지분 §159 카드·지분별 A·B 비교 단위로 펼친다(`buildShareScenarioPieces`).
    // 위 차단은 첫 자산만 봤다 — 둘째 지분부터도 같은 규칙을 지분마다 적용한다(지분마다 취득원인·감면이 다를 수 있다).
    for (const share of form.assets.slice(1)) {
      const reason = validateMultiSupportedMode({ ...form, assets: [share] });
      if (reason) return reason;
    }
  }
  return null;
}

/** 일반건물 전 지분 묶음 — ④ `buildGeneralBuildingShares`가 지분 배열을 만드는 조건과 같은 술어(첫 자산 일반건물 + 전 자산 같은 물건 지분). */
function isMultiGbSharesForm(form: PropertyItem["form"]): boolean {
  return form.assets[0]?.assetKind === "general_building" && isFullFractionalBundle(form.assets, form.assetSplitMode);
}

/**
 * 건별 «연간 합산이 계산하지 않는» 사유 — 없으면 null. 「세액 계산」(`validateMultiSettings`)과 자산 목록·편집 화면 안내가 같은 판정을 쓴다.
 * 건 하나의 모드({@link validateMultiSupportedMode})와 다른 건과의 조합(§98 20% + 세액감면)을 함께 본다.
 */
export function multiPropertyBlockMessages(forms: readonly PropertyItem["form"][]): (string | null)[] {
  const flat20 = flat20WithTaxReductionIndexes(
    forms.map((f) => ({
      reductionTypes: (f.assets ?? []).flatMap((a) => (a.reductions ?? []).map((r) => r.type)),
      acquisitionDate: primaryAcquisitionDateOf(f.assets?.[0]),
      transferDate: f.transferDate,
    })),
  );
  return forms.map((f, i) => validateMultiSupportedMode(f) ?? (flat20.includes(i) ? MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE : null));
}

/** 건별 편집이 최소 조건을 충족하는지 (다음 단계 이동 가능 여부) */
export function isPropertyReady(item: PropertyItem): boolean {
  return firstBlockingMessage(item) === null;
}

/** 건별 첫 차단 사유 — 없으면 null */
function firstBlockingMessage(item: PropertyItem): string | null {
  // Step1↔Step3 통합 후 4단계 구조: Step 0(자산·취득) ~ Step 2(감면) 검증.
  // Step 3(가산세)은 선택이므로 제외.
  for (let step = 0; step <= 2; step++) {
    const message = validateStep(step, item.form);
    if (message !== null) return message;
  }
  return null;
}

/** 전체 다건 공통 설정 검증 */
export function validateMultiSettings(form: MultiTransferFormData): string | null {
  if (form.properties.length === 0) return "양도 건을 1건 이상 추가하세요.";
  if (form.properties.length > 20) return "최대 20건까지 동시 양도 계산을 지원합니다.";
  if (!form.taxYear || form.taxYear < 2000) return "과세연도를 확인하세요.";

  // 모든 건의 양도일이 taxYear 내에 있어야 함
  for (const p of form.properties) {
    if (!p.form.transferDate) continue;
    const year = new Date(p.form.transferDate).getUTCFullYear();
    if (year !== form.taxYear) {
      return `"${p.propertyLabel}"의 양도일(${p.form.transferDate})이 과세연도(${form.taxYear})와 다릅니다.`;
    }
  }

  // 다건 합산이 정확히 계산할 수 없는 고급 모드 명시 차단 (침묵 오산 방지)
  const blocked = multiPropertyBlockMessages(form.properties.map((p) => p.form));
  const blockedAt = blocked.findIndex((m) => m !== null);
  if (blockedAt >= 0) return `"${form.properties[blockedAt].propertyLabel}": ${blocked[blockedAt]}`;

  // 같은 신고의 다른 건과 명부가 명백히 모순되면 막는다 — 같은 날 양도하는 주택이 모두 1채로 계산되는 경우(§154⑨),
  // 명부가 비고 「없음」까지 확인했는데 그날 보유 중인 다른 주택 건이 있는 경우(§154①). 나머지 어긋남은 비차단 고지다(`multi-roster-parity.ts`).
  const rosterBlock = multiRosterBlockMessage(form.properties);
  if (rosterBlock) return rosterBlock;

  const used = parseAmount(form.annualBasicDeductionUsed);
  const usedCap = maxAnnualBasicDeductionUsed(form.taxYear);
  if (used > usedCap) return `연간 기사용 기본공제는 ${(usedCap / 10_000).toLocaleString("ko-KR")}만원을 초과할 수 없습니다.`;

  // [B8] 신고서 단위 수정신고·경정청구 검증 (단건 transfer-tax-validate step3 amendment 블록 이식)
  if (form.amendmentMode) {
    if (parseAmount(form.originalDeterminedTax) <= 0) return "당초 결정세액을 입력하세요.";
    // 경정청구 후발적 사유 → 사유 안 날 필수 (§45의2② 3개월 기산)
    if (
      form.correctionKind === "refund_claim" &&
      form.claimReasonType === "posterior" &&
      !form.posteriorEventDate
    ) {
      return "후발적 사유를 안 날을 입력하세요.";
    }
    if (form.applyUnderReportingPenalty && form.underReductionMode === "auto_48_2") {
      if (!form.statutoryFilingDeadline) return "§48② 자동감면 산정을 위해 법정신고기한을 입력하세요.";
      if (!form.amendedFilingDate) return "§48② 자동감면 산정을 위해 수정신고일을 입력하세요.";
    }
    if (form.applyLatePaymentPenalty) {
      if (!form.statutoryFilingDeadline) return "납부지연가산세 산정을 위해 법정신고기한을 입력하세요.";
      if (!form.amendedPaymentDate)
        return "납부지연가산세 산정을 위해 수정신고 납부(예정)일을 입력하세요.";
    }
  }

  return null;
}

/** 모든 건의 최소 조건 충족 여부 */
export function areAllPropertiesReady(properties: PropertyItem[]): boolean {
  return properties.every(isPropertyReady);
}

/**
 * 필수 정보가 남은 건이 있으면 그 이름을 담은 차단 문구, 없으면 null — 「세액 계산」의 최종 관문.
 *
 * 목록의 「공통 설정으로」만 `areAllPropertiesReady`로 막고 있어서, 단계 표시 「공통 설정」 탭과
 * 편집 화면의 「공통 설정으로 →」로 들어오면 소재지·동·호 같은 클라이언트 필수 입력 없이 계산됐다(실측 200).
 * 단건 `handleSubmit`의 「최종 제출 가드」와 같은 자리다.
 * 계획서 `docs/00-pm/address-dongho-other-calcs-and-multi-gate.plan.md` M1
 */
export function notReadyPropertiesMessage(properties: PropertyItem[]): string | null {
  const lines = properties.flatMap((p) => {
    const message = firstBlockingMessage(p);
    return message === null ? [] : [`• 「${p.propertyLabel}」 ${message}`];
  });
  if (lines.length === 0) return null;
  return `필수 정보가 입력되지 않은 양도 건이 있습니다. 자산 목록에서 편집해 완성하세요.\n${lines.join("\n")}`;
}
