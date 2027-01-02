/**
 * 다건 엔진 — 단건 결과에서 상세를 추리는 **picker** 6종 + 세율군 1-pass 집계.
 *
 * transfer-tax-aggregate.ts 800줄 정책에 따라 분리(2026-08-04, Phase A-0).
 * 전부 순수 함수이며 단건 결과(`SingleResult`)만 읽는다.
 *
 * ⚠️ `pickValuationDetails` · `pickReductionDetails`는 **엔진 result echo의 전파 관문**이다 —
 *    타입만 넓히고 여기를 빠뜨리면 일괄 경로에서 값이 조용히 비어 화면에 안 뜬다.
 *    회귀 가드: `__tests__/api/transfer.route.bundled-swallows-special.test.ts`
 */
import type { calculateTransferTax } from "./transfer-tax";
import { TRANSFER } from "./legal-codes";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import { PUBLIC_RENTAL_LAND_PRIOR } from "./public-rental-land-reduction";
import { REDUCTION_METADATA } from "./transfer-reductions/metadata";
import type { TransferReductionId } from "./transfer-reductions/types";
import { applyGeneralProgressive } from "./transfer-tax-aggregate-helpers";
import { aggregateByGroup } from "./transfer-tax-aggregate-group-tax";
import type { SeparateFlat20 } from "./transfer-tax-aggregate-reduction-step";
import type { AssetRecord } from "./transfer-tax-aggregate-helpers";
import { parsedRatesOnce } from "./transfer-tax-aggregate-helpers";
import type { GeneralComparisonCalc } from "./transfer-tax-aggregate-applied-rate";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { activeIncomeDeductionHybrid } from "./income-deduction-hybrid-pick";
import { SEPARATE_LAND_TAX_REDUCTION_IDS } from "./transfer-reductions/new-housing-appurtenant-land-2x";
import type {
  TransferReductionDetailSource,
  TransferValuationDetailSource,
} from "./types/transfer-result.types";

/** 단건 엔진 결과 타입 (import 순환 회피용 별칭) */
export type SingleResult = ReturnType<typeof calculateTransferTax>;

/**
 * 단건 결과 → 자산별 breakdown으로 옮길 **평가·판정 상세 22종** (R1-a·R1-b).
 *
 * `pickReductionDetails()`(감면 24종)와 같은 목적·같은 유지 규칙이다.
 * 목록은 `TransferValuationDetailSource`(transfer-result.types.ts)와 **1:1로 맞춘다** —
 * 타입만 넓히고 여기를 빠뜨리면 일괄 경로에서 값이 조용히 비어 화면에 안 뜬다.
 * 회귀 가드: `__tests__/api/transfer.route.bundled-swallows-special.test.ts`
 */
export function pickValuationDetails(r: SingleResult): TransferValuationDetailSource {
  return {
    commercialBuildingValuationDetail: r.commercialBuildingValuationDetail,
    commercialNblPart: r.commercialNblPart,
    nonBusinessLandJudgmentDetail: r.nonBusinessLandJudgmentDetail,
    nblSurchargeExcluded: r.nblSurchargeExcluded,
    nblSurchargeExcludedBy: r.nblSurchargeExcludedBy,
    multiHouseSurchargeDetail: r.multiHouseSurchargeDetail,
    // MHS2612-MS-16·MS-24 — 12의2·구 12호 보유기간 기산일 근거(holdingStart echo) — 다건·일괄 카드의 기산일 줄이 읽는다.
    multiHouseSurchargeEvaluation: r.multiHouseSurchargeEvaluation,
    // SR1225-130 — 결과 PDF 판정 근거 줄의 게이트(다건 · 일괄 자산 라벨 줄)
    surchargeJudgmentShown: r.surchargeJudgmentShown,
    // MHS2612-MS-20 — 재개발 토지 출자 기산일 줄의 둘째 문장이 「따로 센다」와 「장특 배제」를 가르는 사유(다건·일괄 카드도 같은 줄을 그린다).
    lthdExclusionReason: r.lthdExclusionReason,
    expropriationValuationDetail: r.expropriationValuationDetail,
    housingExpropriationValuationDetail: r.housingExpropriationValuationDetail,
    auctionValuationDetail: r.auctionValuationDetail,
    preHousingDisclosureDetail: r.preHousingDisclosureDetail,
    rentalHousingExceptionDetail: r.rentalHousingExceptionDetail,
    familyBusinessDetail: r.familyBusinessDetail,
    // §95④ 후단 부분별 장특 표 — 번들 자산 카드에도 보인다(transfer-fb-share 최종 결정 E-3)
    fbLthdDetail: r.fbLthdDetail,
    carryoverTaxationDetail: r.carryoverTaxationDetail,
    splitDetail: r.splitDetail,
    pre1990LandValuationDetail: r.pre1990LandValuationDetail,
    // 의제취득일 전 매수 영 §176조의2④ ①·② 비교 — 컴패니언도 카드별로 실린다
    preDeemedPurchaseDetail: r.preDeemedPurchaseDetail,
    // 일체 주택 본인 신축의 §114조의2 base 를 건물분으로 구한 산정 내역(Q-12) — 컴패니언·다건 카드별로 따로 실린다(없으면 undefined).
    selfBuiltHousingPenalty: r.selfBuiltHousingPenalty,
    // 다필지 필지별 내역 — 함께 양도 명세서가 필지마다 산정방식을 적는다(없으면 환산 필지가 「실지거래가액」으로 읽힌다).
    parcelDetails: r.parcelDetails,
  };
}

/**
 * 단건 결과 → 자산별 breakdown으로 옮길 **감면·취득가액 상세 24종**을 추린다.
 *
 * ## 왜 필요한가
 *
 * 일괄(bundled) 모드는 자산별로 `calculateTransferTax`를 완전히 호출하므로 **계산은 정상**인데,
 * `PerPropertyBreakdown` 조립 시 결과의 Detail을 버려서 **산출근거 카드가 화면에 안 나왔다**.
 * 감면은 금액이 크고 근거 제시 요구가 강해 우선 복구한다.
 *
 * ## 유지 규칙
 *
 * 필드 목록은 `TransferReductionDetailSource`(transfer-result.types.ts)와 **1:1로 맞춘다**.
 * 타입만 넓히고 여기를 빠뜨리면 일괄 경로에서 값이 조용히 비어 화면에 안 뜬다(침묵 누락).
 * 회귀 가드: `__tests__/api/transfer.route.bundled-swallows-special.test.ts`가 두 목록의
 * 동기화를 소스 수준에서 검증한다.
 */
export function pickReductionDetails(r: SingleResult): TransferReductionDetailSource {
  return {
    selfFarmingReductionDetail: r.selfFarmingReductionDetail,
    inheritedAcquisitionDetail: r.inheritedAcquisitionDetail,
    inheritedHouseValuationDetail: r.inheritedHouseValuationDetail,
    newHousingReductionDetail: r.newHousingReductionDetail,
    rental97LthdDetail: r.rental97LthdDetail,
    usageConversionDetail: r.usageConversionDetail,
    lthdName: r.lthdName,
    rental97TaxDetail: r.rental97TaxDetail,
    new994Detail: r.new994Detail,
    unsold989Detail: r.unsold989Detail,
    houseCountExclusionDetails: r.houseCountExclusionDetails,
    new99Detail: r.new99Detail,
    unsold988Detail: r.unsold988Detail,
    unsold987Detail: r.unsold987Detail,
    unsold992Detail: r.unsold992Detail,
    unsold983Detail: r.unsold983Detail,
    unsold985Detail: r.unsold985Detail,
    unsold986Detail: r.unsold986Detail,
    unsold982Detail: r.unsold982Detail,
    unsold984Detail: r.unsold984Detail,
    unsold98Detail: r.unsold98Detail,
    new993Detail: r.new993Detail,
    publicExpropriationDetail: r.publicExpropriationDetail,
    replacementLandDetail: r.replacementLandDetail,
    gbDesignatedLandDetail: r.gbDesignatedLandDetail,
    publicRentalLandDetail: r.publicRentalLandDetail,
    specialHouseExclusionDetail: r.specialHouseExclusionDetail,
  };
}


// 하이브리드 detail 고르기는 서버 의존 없는 leaf로 옮겼다(결과 카드가 직접 import — NH-64). 종전 소비자를 위해 재수출한다.
export { activeIncomeDeductionHybrid } from "./income-deduction-hybrid-pick";

/**
 * 자산의 income-deduction 감면(§99의3·§99·§98의8·하이브리드 5년후)이 소득금액에서 차감한 금액.
 * §127⑦ 택일이라 자산당 최대 1건 → `??` 체인(합산 아님). 단건 엔진이 이미 적용한 값을 집계로 승계.
 */
export function incomeDeductionReducibleOf(r: SingleResult): number {
  if (r.isExempt) return 0;
  return Math.max(0,
    r.new993Detail?.reducibleTransferIncome ??
    r.new99Detail?.reducibleTransferIncome ??
    r.unsold988Detail?.reducibleTransferIncome ??
    activeIncomeDeductionHybrid(r)?.reducibleTransferIncome ?? 0);
}

/**
 * `incomeDeductionReducibleOf`가 읽는 detail의 조문 id — 같은 `??` 체인이라 그 값이 어느 조문 것인지를 가리킨다(고지 문구가 조문별로 갈린다).
 * 차감 detail이 없으면 undefined.
 */
export function incomeDeductionSourceIdOf(r: SingleResult): string | undefined {
  if (r.isExempt) return undefined;
  if (r.new993Detail?.reducibleTransferIncome !== undefined) return "new_99_3";
  if (r.new99Detail?.reducibleTransferIncome !== undefined) return "new_99";
  if (r.unsold988Detail?.reducibleTransferIncome !== undefined) return "unsold_98_8";
  return activeIncomeDeductionHybrid(r)?.id;
}

/**
 * 5년 이내 **세액감면**으로 이 카드에 적용된 주택 감면의 조문 id(`SEPARATE_LAND_TAX_REDUCTION_IDS`) — 별도 토지 카드 고지용. 없으면 undefined.
 * 소득금액 차감형은 `incomeDeductionSourceIdOf`가 맡는다(둘은 §127⑦ 택일이라 한 카드에 하나).
 */
export function housingTaxReductionIdOf(r: SingleResult): string | undefined {
  if (r.isExempt || !(r.reductionAmount > 0)) return undefined;
  const id = r.reductionTypeApplied;
  return id !== undefined && SEPARATE_LAND_TAX_REDUCTION_IDS.has(id) ? id : undefined;
}

/** 농특세 비과세(§98의3·§98의5 — ruralSurtaxExempt) income-deduction 차감분. 해당분은 농특세 baseline에서 제외. */
export function ruralSurtaxExemptReducibleOf(r: SingleResult): number {
  if (r.isExempt) return 0;
  const h = activeIncomeDeductionHybrid(r);
  return h?.ruralSurtaxExempt === true ? Math.max(0, h.reducibleTransferIncome) : 0;
}

/** 세율군 집계 + 전체누진 + §104⑤ 비교과세를 income 배열로 1-pass 산출(농특세 2-pass 공용). */
export function computeGroupsAndComparison(
  records: AssetRecord[],
  incomeArray: number[],
  allocatedBasic: number[],
  /** 신고 단위(과세기간) 세율 — §104⑤1호 §55① 누진표 전용. 자산 세액은 `records[i].rates`(E-14n). */
  rates: TaxRatesMap,
  /** split 자산의 파트별 기본공제(§103② 배분을 파트 단위로 마친 것 — F-B). 없으면 파트 내부 배분. */
  partBasic?: (number[] | undefined)[],
  /** `"local"` — 같은 소득 · 기본공제 배분에 지방 가산율(지방세법 §103의3)을 적용한다 */
  basis: "national" | "local" = "national",
  /** 자산별 장기거주주택 초과분(`allocatedBasic`에 들어 있다) */
  longResidenceBasic?: readonly number[],
  /** 그 초과분의 파트별 몫(`partBasic`에 들어 있다) */
  partLongResidence?: readonly (readonly number[] | undefined)[],
) {
  const {
    groupTaxes, assetApplied, clause8TaxBase, clause8Tax, clause1BucketTaxBase, clause1BucketTax,
    clauseTaxes, assetLocalDelta, assetClauseKeys, assetPartClauseKeys, assetPartBasic: assetPartBasicAll, assetPartIncome, assetPartLongResidence, surchargeClause3And4OverlapSplit,
    surchargeSplitSharesShortTerm, surchargeReliefRateSplit, surchargeEraRateSplit,
  } = aggregateByGroup(records, incomeArray, allocatedBasic, partBasic, basis, longResidenceBasic, partLongResidence);
  // 감면세액 산식의 C에는 장기거주주택 초과분을 넣지 않는다(계획서 Q-10) — 없으면 종전 값 그대로다.
  const assetPartBasic = assetPartBasicAll.map((byKind, i) =>
    Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, (v ?? 0) - (assetPartLongResidence[i][k as keyof typeof byKind] ?? 0)])) as typeof byKind,
  );
  const calculatedTaxByGroups = groupTaxes.reduce((s, g) => s + g.groupCalculatedTax, 0);
  /**
   * §98①1호 20% 자산은 §104⑤ 비교과세의 「전체 누진」 쪽에서 뺀다 — 사용자 결정 Q-9 (b)(2026-11-08, 리뷰 US-39):
   * 「제104조제1항에도 불구하고 100분의 20」을 적용받는 자산은 §104⑤ 비교과세가 미치지 않는 것으로 보아 20%로 따로 계산한다.
   * 20% 자산의 세액은 호 버킷(solo)에 이미 실려 `calculatedTaxByGroups`에 들어 있다. 전체 누진 쪽에는 같은 20% 세액을 더하고
   * 과세표준 합계에서는 그 자산 몫을 뺀다 ⇒ MAX가 20% 자산을 누진으로 되돌리지 못한다.
   */
  const flatIdx = records.flatMap((r, i) => (!r.result.isExempt && r.result.rateSpecialInjected?.kind === "flat_rate_20" ? [i] : []));
  const flat20Tax = flatIdx.reduce(
    (s, i) => s + assetClauseKeys[i].reduce((t, id) => t + (clauseTaxes.get(id)?.tax ?? 0), 0),
    0,
  );
  const isFlat = (i: number) => flatIdx.includes(i);
  const totalIncome = incomeArray.reduce((s, v, i) => s + (isFlat(i) ? 0 : v), 0);
  const totalBasic = allocatedBasic.reduce((s, v, i) => s + (isFlat(i) ? 0 : v), 0);
  const generalTaxBase = Math.max(0, totalIncome - totalBasic);
  const generalTax = applyGeneralProgressive(generalTaxBase, rates);
  const calculatedTaxByGeneral = generalTax + flat20Tax;
  // 감면세액의 합산 산식도 같은 분리를 쓴다 — 20% 자산의 세액 · 과세표준을 산출세액 · 분모에서 뺀다({@link SeparateFlat20}).
  const flat20: SeparateFlat20 | undefined =
    flatIdx.length > 0 ? { tax: flat20Tax, taxBase: flatIdx.reduce((s, i) => s + incomeArray[i] - allocatedBasic[i], 0) } : undefined;
  // 1호를 채택한 신고의 자산 열이 읽는다 — 누진표의 구간 선택은 `calculateProgressiveTax`와 같다.
  const { brackets } = parsedRatesOnce(rates);
  const bracket = brackets.find((b) => generalTaxBase <= (b.max ?? Infinity)) ?? brackets[brackets.length - 1];
  const general: GeneralComparisonCalc = {
    taxBase: generalTaxBase, tax: generalTax, appliedRate: bracket.rate, progressiveDeduction: bracket.deduction, flatAssetIdx: flatIdx,
  };
  /**
   * ⚠️ **`hasSurchargeGroup`은 §104⑤의 적용 요건이 아니라 「표시」 판정이다.**
   *
   * 법문은 「해당 과세기간에 §94①1호·2호 및 4호에서 규정한 자산을 **둘 이상 양도하는 경우**
   * … 다음 각 호의 금액 중 **큰 것**으로 한다」이다 — 중과·단기 자산의 존재는 요건에 없다.
   * 종전에는 그 그룹이 없으면 **비교 자체를 건너뛰고** 2호를 그대로 채택했다. 그래서
   * `progressive` 그룹 안에서 버킷이 갈리면(파트 자산·수동 세율 오버라이드 등) 1호가 더 커도
   * 반영되지 않는 경로가 남아 있었다. ⇒ **MAX를 무조건으로** 돌린다.
   *
   * 📌 **현재 세액은 변하지 않는다**(전체 13,083건 불변으로 확인). 구조적 이유가 있다:
   *   1호는 §55① 누진이라 **최고 한계세율이 45%**인데, 2호에서 따로 떨어져 나갈 수 있는
   *   단일세율 호는 **40%(①2호 비주택)·50%(①3호 비주택)·60%(①2호 주택·분양권)·70%(①3호 주택,
   *   ⑩호 미등기)** 뿐이라 대부분 45%를 웃돈다. 실측해도 1호가 이기는 조합이 나오지 않았다
   *   (H-70%·B-50% 등 6종). 유일한 후보인 40% 구간도 재현하지 못했다.
   *   ⇒ 세액 정정이 아니라 **문언 정합 + 잠복 경로 제거**다.
   *
   * `comparedTaxApplied`는 **표시 전용**이라 종전 의미를 그대로 둔다(UI 배지·PDF가 `"none"`을
   * 「중과·단기 없음」으로 읽는다 — `MultiTransferTaxSummaryCard.tsx:119·147` · `ResultPdfDocument.tsx:304`).
   * 1호가 이기는 순간에만 `"general"`로 바뀌는데, 그 경우는 종전에 **틀린 값을 내던** 경로다.
   *
   * ## ✅ 단일 자산에도 MAX를 무조건 도는 것이 **맞다** (2026-09-02 종결 — 종전 「미판정」 정정)
   *
   * 종전 주석은 「§104⑤은 「둘 이상」이 요건이라 문언상 미적용이 맞지만, `calcTax`가 §104① **후단**을
   * 수행하지 않아 이 MAX가 그 비교를 대신 공급하고 있다 — 어느 쪽이 정답인지 미판정」이었다.
   * **그 서술의 전제가 stale하다.** §104① 후단은 `compareWithClause1`로 **구현됐다**
   * (2026-08-11 `f58f29df` — 주석은 그보다 앞선다). 그런데 **결론(건드리지 않는다)은 옳고,
   * 이유가 둘 다 바뀐다**:
   *
   * ### ① 파트로 갈리는 자산은 「둘 이상」이 **의제로 충족**된다
   * §104⑤ 본문 **후단**: 「이 경우 제2호의 금액을 계산할 때 … **한 필지의 토지**가 제104조의3에
   * 따른 비사업용 토지와 그 외의 토지로 구분되는 경우에는 **각각을 별개의 자산으로 보아** 양도소득
   * 산출세액을 계산한다」(법제처 MST 267581 실측 · 2018.1.1. 양도분~). 겸용주택·토지건물 분리취득도
   * 같은 층위다(§94①1호상 토지+건물). ⇒ 「자산 1건이라 §104⑤ 미적용」은 **이미 기각된 독법**이고
   * **재제안 금지 항목**이다(계획서 `transfer-104-5-proviso-mixed-use-rate-gaps.plan.md` D-8).
   *
   * 실측(부분 비사토 1필지 · 수도권 일반주거 · 대지 400㎡ · 양도차익 6억): 세율군별 151,670,000 vs
   * 전체누진 **161,260,000** — 전체누진이 이긴다. 파트가 낮은 누진 구간을 두 번 타기 때문이다.
   * ⇒ 여기서 MAX를 끄면 **9,590,000원 과소과세**다.
   *
   * ### ② 파트가 없는 진짜 단일 자산에서는 MAX가 **구조적 no-op**이다
   * 그룹 세액은 전부 `assetTaxOf` → `resolveSplitAwareTax` → `calcTax`를 거치고, `calcTax`의
   * 모든 분기가 §55① 누진 이상을 낸다: 누진 호는 동일 · 8호·§104⑦은 「누진 + 가산」(항등식) ·
   * 2·3호·10호는 `compareWithClause1`이 1호와 비교해 큰 것을 취한다. 기록 1건이면
   * `groupTaxBase == generalTaxBase`이므로 `byGroups >= byGeneral`이 **항상** 성립한다.
   *
   * 🔬 인과 확인(뮤테이션): 단기 경로의 `compareWithClause1` 호출을 끄면 단일 비주택 토지
   * 19개월(40%)에서 divergence가 살아나고, 그 경계가 **정확히 과세표준 1,318,800,000**이다
   * (`0.45T − 65,940,000 > 0.4T ⟺ 0.05T > 65,940,000`). 경계값에서 차이 0.
   * ⇒ **후단이 no-op의 원인**임이 확정된다 — 주석이 쓰인 시점에는 그 서술이 사실이었다.
   *
   * ⇒ `properties.length === 1` 가드를 넣지 말 것. ①에서 과소과세가 되고, ②에서는 아무 효과가 없다.
   * anchor `aggregate-single-asset-104-5-max.anchor.test.ts`가 둘 다 잠근다.
   */
  const hasSurchargeGroup = groupTaxes.some((g) =>
    g.group === "multi_house_surcharge" || g.group === "non_business_land" ||
    g.group === "unregistered" || g.group === "short_term");
  const calculatedTax = Math.max(calculatedTaxByGroups, calculatedTaxByGeneral);
  const comparedTaxApplied: "groups" | "general" | "none" =
    calculatedTaxByGeneral > calculatedTaxByGroups
      ? "general"
      : hasSurchargeGroup
        ? "groups"
        : "none";
  return { general, flat20, groupTaxes, assetApplied, assetLocalDelta, calculatedTaxByGroups, calculatedTaxByGeneral, calculatedTax, comparedTaxApplied, clause8TaxBase, clause8Tax, clause1BucketTaxBase, clause1BucketTax, clauseTaxes, assetClauseKeys, assetPartClauseKeys, assetPartBasic, assetPartIncome, surchargeClause3And4OverlapSplit, surchargeSplitSharesShortTerm, surchargeReliefRateSplit, surchargeEraRateSplit };
}

/** 감면 유형별 주 법령 조문 매핑 (한도 조문과 별개) */
export function resolveTypeLegalBasis(type: string): string {
  switch (type) {
    case "self_farming":
      return TRANSFER.REDUCTION_SELF_FARMING;
    case "self_farming_inherited":
      return `${TRANSFER.REDUCTION_SELF_FARMING} + ${TRANSFER.REDUCTION_SELF_FARMING_INHERITED}`;
    case "self_farming_incorp":
      return `${TRANSFER.REDUCTION_SELF_FARMING} + ${TRANSFER.REDUCTION_SELF_FARMING_INCORP}`;
    case "public_expropriation":
      return TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION;
    case "long_term_rental":
      return TRANSFER.REDUCTION_LONG_RENTAL;
    case "new_housing":
      return TRANSFER.REDUCTION_NEW_HOUSING;
    case "unsold_housing":
      return TRANSFER.REDUCTION_UNSOLD_HOUSING;
    /**
     * 🔴 종전에는 이 둘이 default로 떨어져 **중복배제 조항(§127⑦)** 이 감면 근거로 인쇄됐다.
     *   다건 「감면세액 합산 재계산」 카드에서 §77의3 개발제한구역 매수토지 감면의 근거가
     *   「조특법 §127⑦ + 조특법 §133②」로 나오고, 실제 근거인 §77의3은 그 화면 어디에도
     *   인용되지 않았다. 대조군인 `public_expropriation`은 정상이라 **같은 표 안에서 규칙이
     *   갈렸다**. 상수는 이미 있었다 (결과탭 코드리뷰 #048).
     */
    case "gb_designated_land":
      return TRANSFER.REDUCTION_GB_DESIGNATED_LAND;
    case "replacement_land_comp":
      return TRANSFER.REDUCTION_REPLACEMENT_LAND;
    case PUBLIC_RENTAL_LAND_PRIOR: // 결과 전용 id — metadata에 없다(`public_rental_land`는 아래 metadata가 답한다)
      return TRANSFER_AMENDMENT_2027.PUBLIC_RENTAL_LAND;
    default: {
      /**
       * 🔴 위 switch는 **legacy id만** 열거해 신규 조문 id가 전부 여기로 떨어졌다 —
       *   §97 시리즈(`rental_97_main` 등 6종)·§99 시리즈·§98 하이브리드 10종이
       *   감면 근거 자리에 **중복배제 조항(§127⑦)** 을 인쇄했다(코드리뷰 D8-02).
       *   #048이 §77의2·§77의3 두 개만 case로 덮은 것이 원인이다 — 열거 방식이라
       *   조문이 늘 때마다 같은 결함이 재발한다.
       *
       * ⇒ `REDUCTION_METADATA`(24 조문 단일 소스)를 조회한다. 새 조문을 추가해도
       *   metadata에 등록하는 것만으로 근거가 따라온다.
       *   anchor가 `ALL_REDUCTION_IDS` 전수를 돌아 누락을 막는다.
       */
      const meta = REDUCTION_METADATA[type as TransferReductionId];
      return meta?.article ?? TRANSFER.REDUCTION_OVERLAP_EXCLUSION;
    }
  }
}
