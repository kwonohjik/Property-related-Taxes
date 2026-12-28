/**
 * 법인의 합병·분할에 따른 부동산 취득 (지방세법 §11⑤) — 엔진·⑧·⑫·화면이 같이 쓰는 판정.
 *
 * 입력은 「매매」(유상취득) + 법인이다. 주택 중과(§13의2①)와 그 제외(§28의2 13호의3)가 유상취득 경로에 있다.
 * 「법인 적격합병」 세율특례(§15①3호)를 고른 경우도 합병 취득이다.
 */
import { ACQUISITION_MERGER } from "./legal-codes/acquisition-merger";
import { isRealtyProperty } from "./acquisition-non-realty-rate";

export interface MergerDivisionFacts {
  propertyType: string;
  acquisitionCause: string;
  acquiredBy: string;
  isMergerOrDivision?: boolean;
  specialRateType?: string;
}

const isCorporation = (acquiredBy: string) => acquiredBy === "corporation" || acquiredBy === "nonprofit";

export function isMergerDivisionAcquisition(f: MergerDivisionFacts): boolean {
  return (
    isCorporation(f.acquiredBy) &&
    f.acquisitionCause === "purchase" &&
    isRealtyProperty(f.propertyType) &&
    (f.isMergerOrDivision === true || f.specialRateType === "corp_merger")
  );
}

/** §11⑤ 적용 시기 — 취득일을 모르면 현행을 적용한다 */
export function isMergerRateInForce(acquisitionDate: string | null | undefined): boolean {
  return !acquisitionDate || acquisitionDate >= ACQUISITION_MERGER.STANDARD_RATE_FROM;
}

/** §11①7호 — 농지 3% · 그 밖 4% (주택도 8호가 아니다) */
export function mergerDivisionStandardRate(propertyType: string): number {
  return propertyType === "land_farmland" ? 0.03 : 0.04;
}

/** 합병·분할 취득이 아니면 undefined. 적용 시기 전이면 rate 없이 고지만 돌려준다 */
export function resolveMergerDivisionRate(f: MergerDivisionFacts, acquisitionDate: string) {
  if (!isMergerDivisionAcquisition(f)) return undefined;
  if (!isMergerRateInForce(acquisitionDate)) {
    return {
      rate: undefined,
      warnings: [
        `취득일(${acquisitionDate})이 2023.3.14. 전입니다 — 합병·분할 취득에 §11①7호 세율을 정한 ${ACQUISITION_MERGER.STANDARD_RATE}은 ${ACQUISITION_MERGER.STANDARD_RATE_APPLICATION}에 따라 그 뒤 취득분부터라 매매 세율로 계산했습니다. 당시 적용 세율은 확인 필요입니다.`,
      ],
      legalBasis: [ACQUISITION_MERGER.STANDARD_RATE_APPLICATION],
    };
  }
  return {
    rate: mergerDivisionStandardRate(f.propertyType),
    warnings: [
      `법인의 합병·분할 취득 — 표준세율은 §11①7호(농지 3% · 그 밖 4%)입니다(${ACQUISITION_MERGER.STANDARD_RATE}). 과세표준은 시가인정액(산정하기 어려우면 시가표준액)이므로 「취득가액」에 그 금액을 입력했는지 확인하세요(${ACQUISITION_MERGER.TAX_BASE}).`,
      "취득일·신고기한은 매매와 같이 잔금지급일·등기일 기준으로 표시했습니다 — 합병·분할의 취득시기를 따로 정한 규정이 없어 확인 필요입니다(지방세법 시행령 §20).",
    ],
    legalBasis: [ACQUISITION_MERGER.STANDARD_RATE],
  };
}

/** 합병·분할의 과세표준 근거는 §10의3이 아니라 영 §18의4①2호 — 입력한 금액을 그 가액으로 쓴다(금액 불변) */
export function withMergerTaxBase<T extends { legalBasis: string; formulaNote?: string }>(
  base: T,
  merger: ReturnType<typeof resolveMergerDivisionRate>,
): T {
  if (merger?.rate === undefined) return base;
  return {
    ...base,
    legalBasis: ACQUISITION_MERGER.TAX_BASE,
    formulaNote: "합병·분할 — 「취득가액」에 입력한 시가인정액(산정하기 어려우면 시가표준액)",
  };
}

/** ⑧·⑫ 공통 — 합병·분할을 다른 원인·취득자·연부로 입력한 경우 */
export function mergerDivisionInputIssue(
  f: MergerDivisionFacts & { acquisitionDate?: string | null; isInstallment?: boolean },
): { path: "specialRateType" | "isMergerOrDivision"; message: string } | null {
  if (!isRealtyProperty(f.propertyType) || !isMergerRateInForce(f.acquisitionDate)) return null;
  // 부담부증여 × 특례는 `burdenedGiftSpecialRateIssue`가 막는다
  if (f.specialRateType === "corp_merger" && f.acquisitionCause !== "burdened_gift"
    && !(f.acquisitionCause === "purchase" && isCorporation(f.acquiredBy))) {
    return {
      path: "specialRateType",
      message: `「법인 적격합병」은 취득자를 「법인」, 취득 원인을 「매매」로 선택해야 합니다. 합병으로 취득한 부동산은 증여 세율이 아니라 §11①7호 세율입니다(${ACQUISITION_MERGER.STANDARD_RATE}).`,
    };
  }
  if (f.isInstallment && isMergerDivisionAcquisition(f)) {
    return { path: "isMergerOrDivision", message: "합병·분할 취득은 연부취득이 아닙니다 — 연부취득을 끄세요." };
  }
  return null;
}
