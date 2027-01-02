/**
 * 양도세 계산 단계(`CalculationStep`)의 **안정 식별자** — 2027 개정 PR-9.
 *
 * 2028.1.1. 이후 양도분은 「장기보유특별공제」가 「장기거주·장기보유 소득공제」로 바뀐다(소득세법 §95, 법률 제22151호).
 * 결과 화면·신고서·다건이 라벨 문자열로 단계를 찾으면 명칭을 바꾸는 순간 조용히 못 찾으므로 `stepKey`로 찾는다.
 *
 * 저장 이력(IndexedDB `resultData`)의 단계에는 `stepKey`가 없다 — 그때만 **옛 라벨**로 읽는다.
 * 아래 옛 라벨은 **고정값**이다. 엔진이 내는 라벨이 바뀌어도 고치지 않는다.
 */
import type { CalculationStep } from "./types/transfer.types";

const LEGACY_LABEL = {
  lthd: (l: string) => l === "장기보유특별공제",
  lthd_holding: (l: string) => l === "보유 기간분 장특",
  lthd_residence: (l: string) => l === "거주 기간분 장특",
  /** 다필지 「장기보유특별공제 합계」 */
  lthd_parcels_total: (l: string) => l.startsWith("장기보유특별공제 합계"),
  lthd_excluded: (l: string) => l.startsWith("장기보유특별공제 배제"),
  /** 재개발 조특법 §97의3 특례 **적용** 단계 */
  lthd_rental_97_3: (l: string) => l.includes("장기보유특별공제 특례 — 장기일반민간임대주택"),
  /** 재개발 조특법 §97의4 추가공제율 **적용** 단계 */
  lthd_rental_97_4: (l: string) => l.includes("장기보유특별공제 특례 — 장기임대주택 추가공제율"),
  /** §97의3·§97의4 특례 미적용·미가산 안내 */
  lthd_rental_skipped: (l: string) => /장기보유특별공제 특례 — (미적용|미가산)/.test(l),
  /** 장특 적용 여부를 알리는 그 밖의 단계(§99의4⑤ 허용 · 조특법 특례 미반영) */
  lthd_note: (l: string) => l.includes("장기보유특별공제"),
  /** 재개발·재건축 분기별 공제(「인가전 분 장기보유공제」 등) */
  lthd_branch: (l: string) => l.includes("장기보유공제"),
  basic_deduction: (l: string) => l.includes("기본공제"),
};

export type TransferStepKey = keyof typeof LEGACY_LABEL;

/** 이름에 「장기보유특별공제」를 쓰는 단계들 */
export const LTHD_NAMED_KEYS = [
  "lthd",
  "lthd_parcels_total",
  "lthd_excluded",
  "lthd_rental_97_3",
  "lthd_rental_97_4",
  "lthd_rental_skipped",
  "lthd_note",
] as const satisfies readonly TransferStepKey[];

/** 위에 더해 재개발 분기 공제까지 — 장특을 다루는 모든 단계(보유·거주 기간분 sub-step 제외) */
export const LTHD_ANY_KEYS = [...LTHD_NAMED_KEYS, "lthd_branch"] as const satisfies readonly TransferStepKey[];

/**
 * `keys` 중 하나인 첫 단계(단계 순서). 식별자가 없는 단계만 옛 라벨로 판정한다 —
 * 식별자가 있는 단계는 라벨이 무엇이든 식별자가 정본이다.
 */
export function findTransferStep<S extends Pick<CalculationStep, "label" | "stepKey">>(
  steps: S[] | undefined,
  keys: TransferStepKey | readonly TransferStepKey[],
): S | undefined {
  const wanted: readonly TransferStepKey[] = typeof keys === "string" ? [keys] : keys;
  return steps?.find((s) => (s.stepKey ? wanted.includes(s.stepKey) : wanted.some((k) => LEGACY_LABEL[k](s.label))));
}
