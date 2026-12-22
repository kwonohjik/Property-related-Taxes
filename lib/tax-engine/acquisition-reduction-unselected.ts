/**
 * §180 본문 「큰 것 하나」에서 진 감면의 상세를 「미적용」으로 표시 — 취득세 감면 코드 리뷰 2026-12 AR-08
 *
 * 엔진은 감면액이 큰 1건만 차감하지만(세액 정상), 진 감면의 상세(`privateRentalDetail` 등)는 `isEligible: true`·감면액을 그대로 실어
 * 화면 카드·PDF가 「감면 취득세 X원」으로 그렸다. §73·§74·§92 1차 감면 경쟁의 진 쪽(`acquisition-calamity-primary.ts` `lost`)과 같이
 * 감면액을 0으로 두고 사유를 단다. 카드·PDF는 `isUnselectedReason`으로 머리말을 「요건 미충족」 대신 「중복 감면 배제」로 쓴다.
 *
 * 2022.12.31. 이전 납세의무 성립분은 §180 문언이 「감면율이 높은 것」(법률 제19232호 개정 전) — 엔진은 감면액으로 비교하므로
 * 후보가 둘 이상 겨루면 선택 단계가 `legacy180Notice`를 결과 경고에 싣는다(리뷰 Q-3 결정: 계산 유지 + 고지).
 */
import { ACQUISITION_REPLACEMENT, ACQUISITION_URBAN_REDEV_CONST } from "./legal-codes";
import { ACQUISITION } from "./legal-codes";
import { ACQUISITION_REDUCTION_NAMES } from "./acquisition-reduction-names";
import type { AcquisitionReductionType } from "./types/acquisition.types";

const UNSELECTED_LEAD = "요건은 충족하지만";
/** 성립했지만 감면액이 0원이라 적용하지 않은 상세의 사유 머리(AF-09) */
const ZERO_AMOUNT_LEAD = "감면액 0원 —";

/** 「중복 감면 배제」로 미적용된 상세인가 — 카드·PDF 머리말 분기 */
export function isUnselectedReason(reason: string): boolean {
  return reason.startsWith(UNSELECTED_LEAD);
}

/** 종전 §180(2022.12.31. 이전 성립) 「감면율이 높은 것」 문언 고지 — Q-3 */
export function legacy180Notice(acquisitionDate: string): string | undefined {
  return acquisitionDate.slice(0, 10) <= ACQUISITION_URBAN_REDEV_CONST.LEGACY_180_UNTIL
    ? `2022.12.31. 이전 납세의무 성립분의 ${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180}는 「감면율이 높은 것 하나만을 적용한다」고 정했습니다 — 감면되는 세액으로 비교했으며, 일부만 면제하는 감면(대부금 범위 등)의 감면율을 어떻게 보는지에 따라 결과가 달라질 수 있습니다(확인 필요).`
    : undefined;
}

type Detail = {
  isEligible: boolean;
  ineligibleReasons: string[];
  warnings?: string[];
  amount?: number;
  reductionAmount?: number;
  localEducationTaxReduction?: number;
  ruralSpecialTaxReduction?: number;
};

export interface AppliedReduction {
  /** 차감된 감면 — 단독이면 `reductionType`, 순차 적용이면 1차 감면과 남은 세액에 건 감면 */
  types: ReadonlyArray<AcquisitionReductionType | undefined>;
  /** 진 감면과 비교된 감면(단독이면 그 감면 · 순차 적용이면 남은 세액에 건 감면) */
  winner?: { type: AcquisitionReductionType; amount: number };
  /** 생애최초 감면으로 §13의2 중과를 걷은 계산 — 다른 감면은 중과세율로 다시 계산한 시나리오와 견주었다(AF-04) */
  firstHomeLift?: boolean;
  /** 먼저 적용한 감면(§73·§92·종전 §74 — §180 단서 순차 적용) · 남은 세액에 다른 감면을 건 경우 */
  primary?: AcquisitionReductionType;
  /** 먼저 적용한 감면 뒤 남은 세액 — 남은 세액이 있는데 0원이면 원인은 그 감면 자신의 초과액이다(AF-09 보완) */
  primaryRemaining?: number;
}

/** 감면액 0원 성립 상세의 사유 — 먼저 적용한 감면 뒤 남은 세액 0 · 초과액(초과분) 세액을 빼면 0 · 그 밖 */
function zeroAmountReason(d: Detail & { excess?: number }, applied: AppliedReduction): string {
  const why = applied.primary && applied.primaryRemaining === 0
    ? `먼저 적용한 ${ACQUISITION_REDUCTION_NAMES[applied.primary]} 감면 뒤 남은 세액이 없어(${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서 순차 적용)`
    : (d.excess ?? 0) > 0
      ? `초과액(${(d.excess ?? 0).toLocaleString("ko-KR")}원)에 부과하는 세액을 빼면 면제 대상 세액이 남지 않아`
      : "감면할 세액이 없어";
  return `${ZERO_AMOUNT_LEAD} 요건은 충족했지만 ${why} 감면액이 0원이라 이 감면은 적용하지 않았습니다(적용을 전제로 한 추징 안내는 싣지 않습니다).`;
}

/**
 * 진 감면의 상세 — 감면액 0 · 사유 추가(요건 미충족 상세와 적용된 상세는 그대로).
 * 성립했지만 감면액 0원인 상세(§80 초과액이 과세표준 전부 · 먼저 적용한 감면 뒤 남은 세액 0)도 「감면액 0원 — 미적용」으로 둔다(AF-09).
 */
export function markUnselected<T extends Detail>(d: T | undefined, type: AcquisitionReductionType, applied: AppliedReduction): T | undefined {
  if (!d?.isEligible || applied.types.includes(type)) return d;
  const own = d.amount ?? d.reductionAmount ?? 0;
  if (!(own > 0)) {
    return {
      ...d,
      isEligible: false,
      ...(d.localEducationTaxReduction !== undefined ? { localEducationTaxReduction: 0 } : {}),
      ...(d.ruralSpecialTaxReduction !== undefined ? { ruralSpecialTaxReduction: 0 } : {}),
      ...(d.warnings !== undefined ? { warnings: [] } : {}),
      ineligibleReasons: [...d.ineligibleReasons, zeroAmountReason(d, applied)],
    };
  }
  const w = applied.winner;
  const winnerText = w && w.amount > 0
    ? `감면되는 세액이 ${w.amount >= own ? "같거나 더 큰" : "더 큰"} ${ACQUISITION_REDUCTION_NAMES[w.type]} 감면(${w.amount.toLocaleString("ko-KR")}원)을 적용했습니다`
    : "다른 감면을 적용했습니다";
  // 생애최초 lift 계산의 판정액은 중과를 걷은 세액 기준이라 이 감면의 실제 감면액이 아니다 — 금액 대신 비교 방식을 적는다(AF-04)
  const reason = applied.firstHomeLift
    ? `${UNSELECTED_LEAD} 생애최초 감면을 적용해 「지방세법」 제13조의2의 세율을 적용하지 않은 계산(${ACQUISITION.FIRST_HOME_REDUCTION}①)이라 차감하지 않았습니다 — 이 감면은 중과세율로 산출한 세액에서 감면하므로 두 경우의 감면 뒤 취득세를 견주어 생애최초 감면을 적용했습니다(${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 본문 · 비교 금액은 결과 안내 참고).`
    : `${UNSELECTED_LEAD} ${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 본문에 따라 감면이 겹치면 하나만 적용합니다 — ${winnerText}(이 감면 판정액 ${own.toLocaleString("ko-KR")}원은 차감하지 않음).`;
  return {
    ...d,
    isEligible: false,
    ...(d.amount !== undefined ? { amount: 0 } : {}),
    ...(d.reductionAmount !== undefined ? { reductionAmount: 0 } : {}),
    ...(d.localEducationTaxReduction !== undefined ? { localEducationTaxReduction: 0 } : {}),
    ...(d.ruralSpecialTaxReduction !== undefined ? { ruralSpecialTaxReduction: 0 } : {}),
    // 「○○ 적용 — … 추징」 등 적용을 전제로 한 고지는 미적용 머리말과 어긋난다(AR-08 후속) — 사유 1줄만 남긴다
    ...(d.warnings !== undefined ? { warnings: [] } : {}),
    ineligibleReasons: [...d.ineligibleReasons, reason],
  };
}

/** 감면 1건의 판정 고지 — 선택 전에 결과 경고에 합쳐진다. §180에서 지면 결과 경고에서 뺀다 */
export interface ReductionWarningSource {
  type: AcquisitionReductionType;
  isEligible: boolean;
  amount: number;
  warnings: readonly string[];
}

type DetailWarnings = { isEligible: boolean; amount?: number; reductionAmount?: number; warnings?: readonly string[] };

/**
 * 결과 경고에서 §180으로 진 감면(성립·감면액 > 0·미적용)의 판정 고지를 뺀다 — 「○○ 적용 — … 추징」·「감면했습니다」가
 * 적용된 감면과 어긋나지 않게(AR-08 후속). 적용된 감면의 고지와 같은 문구는 남긴다. 진 감면의 상세는 `markUnselected`가 비운다.
 */
export function dropUnselectedWarnings(
  warnings: readonly string[],
  applied: AppliedReduction,
  sources: readonly ReductionWarningSource[],
  details: Partial<Record<AcquisitionReductionType, DetailWarnings | undefined>>,
): string[] {
  const all = [
    ...sources,
    ...Object.entries(details).flatMap(([type, d]) => d
      ? [{ type: type as AcquisitionReductionType, isEligible: d.isEligible, amount: d.amount ?? d.reductionAmount ?? 0, warnings: d.warnings ?? [] }]
      : []),
  ];
  const keep = new Set(all.filter((s) => applied.types.includes(s.type)).flatMap((s) => s.warnings));
  // 성립했지만 적용되지 않은 감면 — §180에서 진 것과 감면액 0원(AF-09) 모두
  const drop = new Set(all.filter((s) => s.isEligible && !applied.types.includes(s.type)).flatMap((s) => s.warnings));
  return warnings.filter((w) => keep.has(w) || !drop.has(w));
}

/** 미적용 상세 카드·PDF 머리말 — §180에서 진 감면(본문 큰 1건·단서 §73·§74·§92 간 큰 1건)은 「중복 감면 배제」 · 감면액 0원은 그대로 */
export function notAppliedHeading(reasons: readonly string[] | undefined): string {
  if ((reasons ?? []).some((r) => r.startsWith(ZERO_AMOUNT_LEAD))) return "감면액 0원 — 감면 미적용";
  const lost180 = (reasons ?? []).some((r) => isUnselectedReason(r) || r.startsWith(`${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서`));
  return lost180 ? "중복 감면 배제 — 감면 미적용" : "요건 미충족 — 감면 미적용";
}
