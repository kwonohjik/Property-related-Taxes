/**
 * 감면받은 취득세의 부가세 — 지방교육세 감면 · 감면분 농어촌특별세 (계획: docs/00-pm/acquisition-reduction-surtax.plan.md)
 *
 * - 지방교육세: 지방세법 §151①1호 다목1) — 지방세감면법령이 취득세 **감면율**을 정하면 지방교육세도 같은
 *   감면율로 감면. 정액 공제(현행 §36의3① 한도 초과분)는 다목 1)~3) 어디에도 해당하지 않아 감면하지 않는다.
 * - 감면분 농특세: 농어촌특별세법 §5①1호 — 감면세액 × 100분의 20. 비과세: 자경농지 §6①(§4 10호),
 *   서민주택(§4 9호 · 영 §4⑤ 국민주택 규모 이하). 주거환경개선·재개발은 판정이 정한 비과세 근거가 비면(2024.2.29. 이후 종전 §74① · Q-1) 과세.
 * - 농특세 부과분(§5①6호) 감면: 생애최초·출산·양육·전세사기(같은 정액 공제 — 결정 Q-2 (가)) — 2% 치환 산출세액에 §36의3① 규칙을 다시 적용한 금액이 6호 과세표준
 *   (계획: docs/00-pm/acquisition-rural-6ho-after-reduction.plan.md · 결정 Q-6 (가)). 자경농지는 6호가 이미 0(§4 10호).
 * - 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·빈집 정비(§75의6): 25% 경감형 — 지방교육세는 법정 감면율(조례 포함 시 합산율)로 감면(Q-3 (a)),
 *   6호는 2% 치환 세액에 같은 한도 규칙을 다시 적용(`calcLimited25`). §16 농어촌 주택개량: 면제 구간만 교육세 연동 · 감면분 농특세 비과세(영 §4⑦5호) · 6호는 280만원 규칙 재적용.
 *   (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md D-4·D-5)
 *
 * 원 미만: 교육세 감면액을 절사하고 남은 금액 = 교육세 − 감면액 — 본세 감면(§6① 50% 경감액 절사)과 같은 방식.
 */
import { ACQUISITION, ACQUISITION_AGRI, ACQUISITION_CONST, ACQUISITION_RENTAL, ACQUISITION_REPLACEMENT } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV } from "./legal-codes";
import { ACQUISITION_REGIONAL } from "./legal-codes";
import { ACQUISITION_BUSINESS, ACQUISITION_BUSINESS_CONST } from "./legal-codes";
import { calcLimited25 } from "./acquisition-limited-25";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import type { Limited25Params } from "./acquisition-limited-25";
import { ACQUISITION_VETERAN_CALAMITY } from "./legal-codes";
import { applyRate } from "./tax-utils";
import { safeMultiplyThenDivide } from "./tax-utils";
import { isNationalHousingScale } from "./acquisition-tax-rate";
import { calcFirstHomeReductionAmount } from "./acquisition-first-home-era";
import type { FirstHomeRegime } from "./acquisition-first-home-era";
import { calcFixedDeductionAmount } from "./acquisition-fixed-deduction-reductions";
import { natHousingShare, natRuralReduction, type NatHousingScope } from "./acquisition-nat-housing-scope";
import type { AcquisitionReductionType } from "./types/acquisition.types";

export interface ReductionSurtaxResult {
  /** 지방교육세 감면액 (0이면 감면율 없음 · 감면 없음) */
  localEducationTaxReduction: number;
  /** 적용한 취득세 감면율 (산식 표시용) */
  reductionRate?: number;
  /** 자경농지 면적 한도 초과 시 경감대상 지방교육세(산식 표시용) — 전부 경감대상이면 undefined */
  eligibleEducationTax?: number;
  /** 감면분 농어촌특별세 (0이면 비과세 또는 감면 없음) */
  ruralSpecialTaxOnReduction: number;
  /** 농어촌특별세 부과분(§5①6호) 감면액 = 감면 전 6호 − 감면 후 6호 (생애최초만) */
  ruralSpecialTaxReduction: number;
  /** 서민주택 부분 과세(partial) 비율을 감면분 농특세(9호)·6호 감면에 적용했는가 — 결과 echo `reductionShareApplied` */
  natHousingShareApplied?: boolean;
  warnings: string[];
  legalBasis: string[];
}

export function computeReductionSurtax(args: {
  reductionType?: AcquisitionReductionType;
  /** 취득세 감면세액 */
  reductionAmount: number;
  /** 감면법령이 정한 취득세 감면율 (1 = 면제 · 0.5 = 50% 경감) — 정액 공제면 undefined */
  reductionRate?: number;
  /** 자경농지 면적 한도 초과 — 경감대상 비율(한도 면적/취득 면적). 지방교육세도 그 부분만 감면한다(지특령 §3②3호) */
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
  /** 감면 전 지방교육세 (§151①1호 본문 계산액) */
  localEducationTax: number;
  propertyType: string;
  areaSqm?: number;
  isRuralRegion?: boolean;
  /** 감면 전 §5①6호 농특세 (비과세면 0) */
  ruralSpecialTax?: number;
  /** §5①6호 과세표준 — 2% 치환 산출세액(감면 전) */
  ruralSpecialTaxBase?: number;
  /** 생애최초 구간 — §36의3① 규칙을 6호 과세표준에 다시 적용 */
  firstHome?: { regime: FirstHomeRegime; acquisitionValue: number; maxReductionAmount?: number };
  /** 출산·양육(§36의5)·전세사기(§36의4) — 같은 정액 공제 규칙(한도)을 6호 과세표준에 다시 적용 (결정 Q-2 (가)) */
  fixedDeductionCap?: number;
  /** 토지수용 대체취득(§73) — 후보가 초과액 재계산으로 구한 교육세·6호 감면. 감면율이 없고 감면분 농특세는 비과세 */
  replacementSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number; isRepurchase: boolean };
  /** 주거환경개선·재개발(§74) 종전 소유자 면제분·과세분 — 감면율이 둘로 갈려 판정이 면제분·과세분별로 구한 교육세·6호 감면. 감면분 농특세는 `urbanRedevRuralBasis`대로 */
  urbanRedevSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number };
  /**
   * 주거환경개선·재개발 감면분 농특세 비과세 근거 — 판정이 적용 조문(종전 §74① 12호 목록 · 그 밖 8호 목록)과 취득일로 정한다(`urbanRedevRuralBasis`).
   * 없으면(직접 호출) 8호 목록 · 빈 배열이면 비과세 근거 없음 → §5①1호 과세(2024.2.29. 이후 부칙 §11① 밖 종전 §74① · 국민주택 규모 초과·비주택 — Q-1)
   */
  urbanRedevRuralBasis?: readonly string[];
  /** 국가유공자 대부금(§29①)·천재지변(§92) — 후보가 초과분 재계산으로 구한 교육세·6호 감면(감면율 없음). 감면분 농특세는 비과세 */
  excessSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number };
  /** 25% 경감형 — 6호 과세표준에 같은 한도·조례 규칙을 다시 적용 */
  limited25?: Limited25Params;
  /** 취득일(YYYY-MM-DD) — 창업중소기업(§58의3)의 감면분 농특세 비과세 근거(2024.1.1. 전 §4 3호 · 이후 4의2호) */
  acquisitionDate?: string;
  /**
   * 서민주택 부분 과세 scope(`partial`일 때만 의미) — 감면분 농특세(§4 9호 근거인 경로)와 6호 감면(R 재감면)에 같은 과세표준 비율을 건다.
   * 비율은 감면액 × 서민주택 아닌 부분 ÷ 전체 과세표준 — 나누는 방법은 법령에 없다(확인 필요 · 사용자 확정 결정)
   */
  natHousingScope?: NatHousingScope;
}): ReductionSurtaxResult {
  const none: ReductionSurtaxResult = {
    localEducationTaxReduction: 0, ruralSpecialTaxOnReduction: 0, ruralSpecialTaxReduction: 0, warnings: [], legalBasis: [],
  };
  if (!args.reductionType || args.reductionAmount <= 0) return none;

  const warnings: string[] = [];
  const legalBasis: string[] = [];
  const partial = args.natHousingScope?.mode === "partial";
  // 초과액으로 다시 계산한 6호 감면 후보(§73·§29①·§92·§80)는 초과액 몫으로 나눈 scope를 이미 물려받았다 — 6호 감면이 있으면 비율을 적용한 것
  const sharedBy = (ruralReduction: number) => partial && ruralReduction > 0;

  // 토지수용 대체취득 — 초과액으로 다시 계산한 교육세·6호 차이를 그대로 쓴다(D-5). 영 §4⑦5호(§73①) · ④(§73③) 비과세(2022.12.31. 이전 취득은 ⑥5호 · ③)
  if (args.reductionType === "replacement" && args.replacementSurtax) {
    const r = args.replacementSurtax;
    legalBasis.push(r.isRepurchase
      ? ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPURCHASE, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPURCHASE_4_3)
      : ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPLACEMENT, ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPLACEMENT_4_6_5));
    return {
      localEducationTaxReduction: r.localEducationTaxReduction, ruralSpecialTaxOnReduction: 0,
      ruralSpecialTaxReduction: r.ruralSpecialTaxReduction, natHousingShareApplied: sharedBy(r.ruralSpecialTaxReduction), warnings, legalBasis,
    };
  }

  // 공장 지방 이전(§80 · 농특세령 §4⑦5호 — 2022.12.31. 이전 취득은 ⑥5호) 초과액이 있으면 — 초과액으로 다시 계산한 교육세·6호 차이(감면분 농특세 비과세)
  // 순차 적용이면 후보가 이미 「남은 값과 면제 대상 몫 중 작은 것 × 감면율」로 구했다(AF-05) — 아래 상한은 방어용
  if (args.reductionType === "factory_relocation" && args.excessSurtax) {
    legalBasis.push(ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_BUSINESS.RURAL_EXEMPT_DECREE_4_7_5_58_2_80, ACQUISITION_BUSINESS.RURAL_EXEMPT_DECREE_4_6_5_58_2_80));
    return {
      localEducationTaxReduction: Math.min(args.localEducationTax, args.excessSurtax.localEducationTaxReduction),
      ruralSpecialTaxOnReduction: 0,
      ruralSpecialTaxReduction: Math.min(args.ruralSpecialTax ?? 0, args.excessSurtax.ruralSpecialTaxReduction),
      natHousingShareApplied: sharedBy(args.excessSurtax.ruralSpecialTaxReduction), warnings, legalBasis,
    };
  }

  // 국가유공자 대부금(§29① · 농특세령 §4⑦5호)·천재지변(§92 · 농특세령 §4④) — 2022.12.31. 이전 취득은 ⑥5호·③ · 초과분으로 다시 계산한 교육세·6호 차이(순차 적용이면 남은 세액으로 상한)
  if ((args.reductionType === "veteran_loan" || args.reductionType === "calamity") && args.excessSurtax) {
    legalBasis.push(args.reductionType === "veteran_loan"
      ? ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_VETERAN_CALAMITY.RURAL_EXEMPT_DECREE_4_7_5, ACQUISITION_VETERAN_CALAMITY.RURAL_EXEMPT_DECREE_4_6_5)
      : ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_VETERAN_CALAMITY.RURAL_EXEMPT_DECREE_4_4, ACQUISITION_VETERAN_CALAMITY.RURAL_EXEMPT_DECREE_4_3));
    return {
      localEducationTaxReduction: Math.min(args.localEducationTax, args.excessSurtax.localEducationTaxReduction),
      ruralSpecialTaxOnReduction: 0,
      ruralSpecialTaxReduction: Math.min(args.ruralSpecialTax ?? 0, args.excessSurtax.ruralSpecialTaxReduction),
      natHousingShareApplied: sharedBy(args.excessSurtax.ruralSpecialTaxReduction), warnings, legalBasis,
    };
  }

  // 주거환경개선·재개발 — 면제분·과세분이 갈리는 종전 소유자 경로(감면율 하나로 못 쓴다). 감면분 농특세 — 근거는 판정(urbanRedevRuralBasis)이 정함(비면 과세)
  if (args.reductionType === "urban_redev" && args.urbanRedevSurtax) {
    const basis = urbanRedevRuralBasisOf(args);
    legalBasis.push(...basis);
    const seominOnly = partial && isSeominOnlyBasis(basis);
    return {
      localEducationTaxReduction: args.urbanRedevSurtax.localEducationTaxReduction,
      ruralSpecialTaxOnReduction: seominOnly ? ruralOnReductionPartial(args, warnings, legalBasis) : basis.length === 0 ? ruralOnReductionTaxed(args, warnings, legalBasis) : 0,
      ruralSpecialTaxReduction: args.urbanRedevSurtax.ruralSpecialTaxReduction,
      natHousingShareApplied: seominOnly || sharedBy(args.urbanRedevSurtax.ruralSpecialTaxReduction), warnings, legalBasis,
    };
  }

  // 경감대상 지방교육세 — 본세(`acquisition-self-cultivation-reduction.ts` eligibleBaseTax)와 같은 한도 면적 비율·절사
  const share = args.eligibleAreaShare;
  const eligibleEducationTax = share
    ? safeMultiplyThenDivide(args.localEducationTax, share.eligibleArea, share.totalArea)
    : args.localEducationTax;
  const localEducationTaxReduction =
    args.reductionRate !== undefined ? applyRate(eligibleEducationTax, args.reductionRate) : 0;
  if (localEducationTaxReduction > 0) legalBasis.push(ACQUISITION.LOCAL_EDU_REDUCTION_LINK);

  let ruralSpecialTaxOnReduction = 0;
  let shareApplied = false;
  if (args.reductionType === "self_cultivation") {
    legalBasis.push(ACQUISITION.RURAL_EXEMPT_FARMLAND);
  } else if (args.reductionType === "private_rental") {
    // 농특세령 §4⑦5호 — §31①②(2011.1.1.(당시 ⑥5호)·2018.3.27.·2024.2.29. 시행본 등재 확인) · §31의3①②(영 제35360호 추가).
    // 영 제35360호 부칙 제2조③: 법률 제20632호(2025.1.1. 시행) 시행 이후 감면분부터 적용 → 공백 없음(계획서 V-3 해소)
    legalBasis.push(ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_RENTAL.RURAL_EXEMPT_RENTAL, ACQUISITION_RENTAL.RURAL_EXEMPT_RENTAL_4_6_5));
  } else if (args.reductionType === "urban_redev" && urbanRedevRuralBasisOf(args).length > 0) {
    // 감면분 농특세 비과세 — 근거는 판정(urbanRedevRuralBasis)이 정함: 종전 §74① 12호 목록(⑥5호/⑦5호)·§4 9호 · 현행 ④⑤·종전 ③ 8호 목록(③/④).
    // 근거가 비면(Q-1) 아래 국민주택 규모 판정 → 과세로 내려간다(판정이 같은 isNationalHousingScale로 이미 규모 초과·비주택을 확인)
    legalBasis.push(...urbanRedevRuralBasisOf(args));
    // 서민주택(9호)만이 근거이고 일부만 서민주택이면 감면분은 서민주택이 아닌 부분 비율로 과세 — 12호·8호 목록 근거는 규모와 무관(변경 없음)
    if (partial && isSeominOnlyBasis(urbanRedevRuralBasisOf(args))) {
      ruralSpecialTaxOnReduction = ruralOnReductionPartial(args, warnings, legalBasis);
      shareApplied = true;
    }
  } else if (args.reductionType === "agri_facility" || args.reductionType === "return_farmer") {
    // 농특세령 §4①3호 — 「지방세특례제한법」 제6조제1항ㆍ제2항 및 제4항 감면분 비과세(법 §4 2호 위임)
    legalBasis.push(ACQUISITION_AGRI.RURAL_EXEMPT_AGRI);
  } else if (args.reductionType === "seomin_house") {
    // 농특세령 §4⑦5호(2022.12.31. 이전 취득은 ⑥5호) — 「지방세특례제한법」 제33조제1항ㆍ제2항 감면분 비과세(법 §4 12호 위임)
    legalBasis.push(ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_AGRI.RURAL_EXEMPT_SEOMIN_33, ACQUISITION_AGRI.RURAL_EXEMPT_SEOMIN_33_4_6_5));
  } else if (args.reductionType === "rural_housing") {
    // 농특세령 §4⑦5호(2022.12.31. 이전 취득은 ⑥5호) — 「지방세특례제한법」 제16조제1항 감면분 비과세(법 §4 12호 위임)
    legalBasis.push(ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_REGIONAL.RURAL_EXEMPT_DECREE_4_7_5_16, ACQUISITION_REGIONAL.RURAL_EXEMPT_DECREE_4_6_5_16));
  } else if (args.reductionType === "knowledge_center" || args.reductionType === "factory_relocation") {
    // 농특세령 §4⑦5호(2022.12.31. 이전 취득은 ⑥5호) — 「지방세특례제한법」 제58조의2·제80조 감면분 비과세(법 §4 12호 위임) — 명시 분기(else로 떨어지면 20% 부과)
    legalBasis.push(ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_BUSINESS.RURAL_EXEMPT_DECREE_4_7_5_58_2_80, ACQUISITION_BUSINESS.RURAL_EXEMPT_DECREE_4_6_5_58_2_80));
  } else if (args.reductionType === "startup") {
    // 농특세법 §4 4의2호(2024.1.1. 이후 신고·결정·경정분 — 부칙 제19929호 제2조) · 그 전 §4 3호 — 「제58조의3」 감면분 비과세.
    // 신고·결정·경정 시점을 받지 않아 취득일로 라벨만 가른다 — 2023.12.31. 이전 취득분 고지는 창업 상세 경고(후속 리뷰 AF-15)
    legalBasis.push(args.acquisitionDate !== undefined && args.acquisitionDate.slice(0, 10) < ACQUISITION_BUSINESS_CONST.SU_VENTURE_ACQ_FROM
      ? ACQUISITION_BUSINESS.RURAL_EXEMPT_LAW_4_3
      : ACQUISITION_BUSINESS.RURAL_EXEMPT_LAW_4_4_2);
  } else if (partial) {
    // 목록 근거 감면(자경·민간임대·§33② 등)은 위 분기가 먼저 비과세로 잡는다 — 여기는 서민주택(§4 9호)만이 근거인 감면
    ruralSpecialTaxOnReduction = ruralOnReductionPartial(args, warnings, legalBasis);
    shareApplied = true;
  } else if (isNationalHousingScale(args)) {
    legalBasis.push(ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION);
  } else {
    ruralSpecialTaxOnReduction = ruralOnReductionTaxed(args, warnings, legalBasis);
  }

  // §5①6호 — 「지방세특례제한법」에 따라 산출한 취득세액: 2% 치환 세액 R에 §36의3①(면제·50%·한도 공제)을 다시 적용
  let ruralSpecialTaxReduction = 0;
  const ruralBefore = args.ruralSpecialTax ?? 0;
  if (args.reductionType === "first_home" && args.firstHome && ruralBefore > 0 && args.ruralSpecialTaxBase !== undefined) {
    const R = args.ruralSpecialTaxBase;
    const cut = calcFirstHomeReductionAmount({ ...args.firstHome, acquisitionTax: R }).amount;
    const ruralAfter = applyRate(R - cut, ACQUISITION_CONST.RURAL_SURCHARGE_RATE);
    ruralSpecialTaxReduction = natRuralReduction({ ruralBefore, baseR: R, ruralAfter, scope: args.natHousingScope });
    if (ruralSpecialTaxReduction > 0) legalBasis.push(ACQUISITION.RURAL_BASE_AFTER_REDUCTION);
  } else if (
    (args.reductionType === "private_rental" || args.reductionType === "urban_redev" || args.reductionType === "agri_facility" ||
      args.reductionType === "return_farmer" || args.reductionType === "seomin_house" ||
      args.reductionType === "knowledge_center" || args.reductionType === "startup" || args.reductionType === "factory_relocation") &&
    args.reductionRate !== undefined && ruralBefore > 0 && args.ruralSpecialTaxBase !== undefined
  ) {
    // 민간임대사업자 — 2% 치환 세액 R에 같은 감면율(면제 1 · 85% · 50% · 25%)을 다시 적용(기존 정액 감면과 같은 방식 · 계획서 V-4)
    // 농업용 시설·귀농인·서민주택도 같은 방식 — 귀농인 농지·임야는 면적 한도 초과 시 경감대상 비율만(`eligibleAreaShare` · 본세와 같은 절사)
    const R = args.ruralSpecialTaxBase;
    const eligibleR = share ? safeMultiplyThenDivide(R, share.eligibleArea, share.totalArea) : R;
    const ruralAfter = applyRate(R - applyRate(eligibleR, args.reductionRate), ACQUISITION_CONST.RURAL_SURCHARGE_RATE);
    ruralSpecialTaxReduction = natRuralReduction({ ruralBefore, baseR: R, ruralAfter, scope: args.natHousingScope });
    if (ruralSpecialTaxReduction > 0) legalBasis.push(ACQUISITION.RURAL_BASE_AFTER_REDUCTION);
  } else if (
    (args.reductionType === "birth_childcare" || args.reductionType === "jeonse_fraud" || args.reductionType === "rural_housing") &&
    args.fixedDeductionCap !== undefined && ruralBefore > 0 && args.ruralSpecialTaxBase !== undefined
  ) {
    const R = args.ruralSpecialTaxBase;
    const cut = calcFixedDeductionAmount({ assessedTax: R, acquisitionTax: R, cap: args.fixedDeductionCap }).amount;
    const ruralAfter = applyRate(R - cut, ACQUISITION_CONST.RURAL_SURCHARGE_RATE);
    ruralSpecialTaxReduction = natRuralReduction({ ruralBefore, baseR: R, ruralAfter, scope: args.natHousingScope });
    if (ruralSpecialTaxReduction > 0) legalBasis.push(ACQUISITION.RURAL_BASE_AFTER_REDUCTION);
  } else if (
    (args.reductionType === "population_decline" || args.reductionType === "unsold_apt" || args.reductionType === "vacant_house") &&
    args.limited25 && ruralBefore > 0 && args.ruralSpecialTaxBase !== undefined
  ) {
    // 25% 경감형 — 2% 치환 세액 R에 같은 한도(75만원·150만원)·조례 규칙을 다시 적용(계획서 V-4: 해석례 없음 — 기존 정액 감면과 같은 방식 유추)
    const R = args.ruralSpecialTaxBase;
    const ruralAfter = applyRate(R - calcLimited25(R, args.limited25).amount, ACQUISITION_CONST.RURAL_SURCHARGE_RATE);
    ruralSpecialTaxReduction = natRuralReduction({ ruralBefore, baseR: R, ruralAfter, scope: args.natHousingScope });
    if (ruralSpecialTaxReduction > 0) legalBasis.push(ACQUISITION.RURAL_BASE_AFTER_REDUCTION);
  }
  return {
    localEducationTaxReduction, reductionRate: args.reductionRate, eligibleEducationTax: share ? eligibleEducationTax : undefined, ruralSpecialTaxOnReduction, ruralSpecialTaxReduction,
    natHousingShareApplied: shareApplied || sharedBy(ruralSpecialTaxReduction), warnings, legalBasis,
  };
}

/** 감면분 농특세 비과세 근거가 서민주택(§4 9호)뿐인가 — 12호·8호 목록 근거가 함께 있으면 규모와 무관하게 비과세 */
function isSeominOnlyBasis(basis: readonly string[]): boolean {
  return basis.length === 1 && basis[0] === ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION;
}

/**
 * 일부만 서민주택일 때 감면분 농특세(§4 9호 근거 감면) — 감면세액 × (서민주택이 아닌 부분 ÷ 전체 과세표준) × 100분의 20.
 * 감면액을 과세표준 비율로 나누는 방법은 법령에 없다(사용자 확정 결정 · 확인 필요).
 */
function ruralOnReductionPartial(args: { reductionAmount: number; natHousingScope?: NatHousingScope }, warnings: string[], legalBasis: string[]): number {
  legalBasis.push(ACQUISITION.RURAL_ON_REDUCTION, ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION);
  warnings.push(
    "서민주택이 아닌 부분에만 감면분 농어촌특별세를 매겼습니다 — 감면세액 × (서민주택이 아닌 부분 과세표준의 전체 과세표준 대비 비율) × 100분의 20이며, 감면액을 과세표준 비율로 나누는 방법은 법령에 없습니다(확인 필요). " +
    "농어촌특별세 부과분(6호) 감면도 같은 비율로 나눴습니다.",
  );
  return applyRate(natHousingShare(args.reductionAmount, args.natHousingScope), ACQUISITION_CONST.RURAL_ON_REDUCTION_RATE);
}

/** 감면분 농특세 과세 — 감면세액 × 100분의 20(농특세법 §5①1호 · 원 미만 절사). 면적 미입력이면 서민주택 비과세 가능성 고지 */
function ruralOnReductionTaxed(args: { reductionAmount: number; areaSqm?: number }, warnings: string[], legalBasis: string[]): number {
  legalBasis.push(ACQUISITION.RURAL_ON_REDUCTION);
  if (args.areaSqm === undefined) {
    warnings.push(
      `감면분 농어촌특별세 부과(확인 필요) — 전용면적 미입력. 국민주택 규모(85㎡, 수도권 외 읍·면 100㎡ · 다가구는 가구당) 이하 주택과 주택바닥면적 × 용도지역별 배율 이내 부수토지이면 비과세입니다 (${ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION}).`,
    );
  }
  return applyRate(args.reductionAmount, ACQUISITION_CONST.RURAL_ON_REDUCTION_RATE);
}

/** 판정 결과가 없으면(직접 호출) 8호 목록 「제74조제4항ㆍ제5항」 — 농특세령 §4④(2022.12.31. 이전 취득은 ③) */
function urbanRedevRuralBasisOf(args: { urbanRedevRuralBasis?: readonly string[]; acquisitionDate?: string }): readonly string[] {
  return args.urbanRedevRuralBasis
    ?? [ruralDecreeListBasis(args.acquisitionDate, ACQUISITION_URBAN_REDEV.RURAL_EXEMPT_URBAN_REDEV, ACQUISITION_URBAN_REDEV.RURAL_EXEMPT_URBAN_REDEV_4_3)];
}
