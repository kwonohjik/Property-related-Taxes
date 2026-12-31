/**
 * 가업·영농상속공제 조문 — 상속개시일에 시행 중이던 번호 (화면·엔진·사유 문구의 단일 소스).
 *
 * 2023.1.1. 전 상속은 법률 제19195호 부칙 §2·§7①·§8①에 따라 종전 §18이 적용된다.
 * 가업 사후관리(§18의2⑤)와 조세포탈·회계부정(§18의2⑧)은 같은 부칙 §7②가 현행을 적용하므로 번호를 바꾸지 않는다.
 * 상속개시일이 비어 있으면 현행 번호.
 */
import { INH } from "../legal-codes/inheritance-gift";

export interface InheritanceDeductionArticles {
  /** 가업상속공제 */
  familyBusiness: string;
  /** 가업 정의 */
  familyDefinition: string;
  /** 중견기업 200% 배제 */
  mediumGuard: string;
  /** 가업 조세포탈·회계부정 공제 배제 — 부칙 §7②로 상속개시일과 무관하게 현행 */
  familyFraud: string;
  /** 가업 상속 자산 양도 시 양도세 상당액 공제 */
  familyCgtCredit: string;
  /** 영농상속공제 */
  farming: string;
  /** 영농상속공제 금액·한도 */
  farmingAmount: string;
  /** 가업·영농 동시 적용 배제 */
  dualExclusion: string;
  /** 영농 사후관리 추징 */
  farmingPostMgmt: string;
  farmingDisposal: string;
  farmingCeased: string;
  /** 영농 사후관리 신고·납부 — 사유발생일까지 보려면 `farmingReportArticle` */
  farmingReport: string;
}

const CURRENT: InheritanceDeductionArticles = {
  familyBusiness: INH.FAMILY_BUSINESS_DEDUCTION,
  familyDefinition: `${INH.FAMILY_BUSINESS_DEDUCTION}①`,
  mediumGuard: `${INH.FAMILY_BUSINESS_DEDUCTION}②`,
  familyFraud: `${INH.FAMILY_BUSINESS_DEDUCTION}⑧1호`,
  familyCgtCredit: INH.FAMILY_BUSINESS_CGT_CREDIT,
  farming: INH.FARMING_DEDUCTION,
  farmingAmount: `${INH.FARMING_DEDUCTION}①`,
  dualExclusion: INH.FARMING_FAMILY_EXCLUSION,
  farmingPostMgmt: INH.FARMING_POSTMGMT_RECAPTURE,
  farmingDisposal: `${INH.FARMING_POSTMGMT_RECAPTURE}1호`,
  farmingCeased: `${INH.FARMING_POSTMGMT_RECAPTURE}2호`,
  farmingReport: `${INH.FARMING_DEDUCTION}⑦`,
};

export function inheritanceDeductionArticles(deathDate: string | undefined): InheritanceDeductionArticles {
  if (!deathDate || deathDate >= "2023-01-01") return CURRENT;
  const postMgmt = deathDate < "2018-01-01" ? INH.FARMING_POSTMGMT_PRE2018 : INH.FARMING_POSTMGMT_2018_2022;
  return {
    familyBusiness: INH.FAMILY_BUSINESS_DEDUCTION_PRE2023,
    familyDefinition: INH.FAMILY_BUSINESS_DEDUCTION_PRE2023,
    mediumGuard: INH.FAMILY_BUSINESS_MEDIUM_GUARD_PRE2023,
    familyFraud: CURRENT.familyFraud,
    familyCgtCredit:
      deathDate < "2018-01-01"
        ? INH.FAMILY_BUSINESS_CGT_CREDIT_PRE2018
        : deathDate < "2020-01-01"
          ? INH.FAMILY_BUSINESS_CGT_CREDIT_2018_2019
          : INH.FAMILY_BUSINESS_CGT_CREDIT_2020_2022,
    farming: INH.FARMING_DEDUCTION_PRE2023,
    farmingAmount: INH.FARMING_DEDUCTION_PRE2023,
    dualExclusion: INH.FARMING_FAMILY_EXCLUSION_PRE2023,
    farmingPostMgmt: postMgmt,
    farmingDisposal: `${postMgmt}2호`,
    farmingCeased: `${postMgmt}2호`,
    farmingReport: deathDate < "2020-01-01" ? INH.FARMING_POSTMGMT_REPORT_2018_2019 : INH.FARMING_POSTMGMT_REPORT_2020_2022,
  };
}

/**
 * 영농 사후관리 신고 조항. 2016~2017 상속의 구 §18⑧은 2018.1.1. 이후에 생긴 사유부터 적용한다
 * (법률 제15224호 부칙 §3). 그 전 사유에는 신고 조항이 없어 undefined.
 */
export function farmingReportArticle(deathDate: string | undefined, violationDate: string | undefined): string | undefined {
  if (deathDate && deathDate < "2018-01-01" && violationDate && violationDate < "2018-01-01") return undefined;
  return inheritanceDeductionArticles(deathDate).farmingReport;
}

/**
 * 가업 사후관리 신고·납부 조항. 2023.1.1. 전 상속의 구 §18 신고 조항은 가업·영농이 같은 항이다.
 * 부칙 §7②가 현행 §18의2⑤를 적용하는 상속에도 신고는 구 조항으로 적는다 — 해석례는 확인하지 못했다(확인 필요).
 */
export function familyBusinessReportArticle(deathDate: string | undefined, violationDate: string | undefined): string | undefined {
  if (!deathDate || deathDate >= "2023-01-01") return `${INH.FAMILY_BUSINESS_DEDUCTION}⑨`;
  return farmingReportArticle(deathDate, violationDate);
}

/** 영농·가업 분류를 동시에 켤 수 없는 근거 — 분류 카드의 비활성 사유 */
export function dualExclusionNote(deathDate: string | undefined): string {
  const { dualExclusion } = inheritanceDeductionArticles(deathDate);
  if (dualExclusion !== INH.FARMING_FAMILY_EXCLUSION) return dualExclusion;
  return `${dualExclusion} · 2022년까지의 상속은 ${shortArticle(INH.FARMING_FAMILY_EXCLUSION_PRE2023)}`;
}

/** 「상증법 §18의2」 → 「§18의2」 · 「구 상증법 §18②1호」 → 「구 §18②1호」 */
export function shortArticle(article: string): string {
  return article.replace("상증법 ", "");
}

/** 조문 팝업에 넘기는 근거 — 「구 」로 시작하면 팝업이 현행 조문을 열지 않는다 */
export function articleModalBasis(article: string): string {
  return article.replace("상증법", "상속세및증여세법");
}
