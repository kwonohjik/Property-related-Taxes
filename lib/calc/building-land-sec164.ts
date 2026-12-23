/**
 * 「건물(토지 제외)」 두 칸 경로의 1990.8.30. 전 취득 토지분 — 「§164④ 환산 계산」 버튼의 단일 소스.
 *
 * 「소득세법 시행령」 §164④는 1990.8.30. 개별공시지가 고시 **전에 취득한 토지의 취득당시 기준시가**(법 §99①1호 가목)를
 * 토지등급으로 환산한다. 자산 종류 제한이 없다 — 건물 자산의 토지분도 가목이다(components/calc/transfer/CLAUDE.md
 * 「1990 환산 표시 조건」). 두 칸 경로의 토지 칸은 ㎡당 값을 받으므로 버튼은 **㎡당 가액 하나**만 돌려준다.
 *
 * - 등급 입력값은 저장하지 않는다(사용자 결정 Q-1 a) — 「적용」이 쓰는 것은 `standardPricePerSqmAtAcq` 하나다.
 * - ㎡당 값은 엔진 `calculatePre1990LandValuation`의 `pricePerSqmAtAcquisition`(원 미만 절사) 그대로다.
 *   칸의 토지분(`calcLandStdPriceAtAcq` = ㎡당 × 면적 절사)은 엔진 `standardPriceAtAcquisition`과 같다(probe 180건 차이 0).
 *
 * 계획서: docs/00-pm/building-land-sec164-button.plan.md
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { toDate } from "@/lib/api/date-coerce";
import { parseAmount } from "@/lib/calc/number-parse";
import { calculatePre1990LandValuation, type LandGradeInput } from "@/lib/tax-engine/pre-1990-land-valuation";
import { buildingStdTwoPartsApplies } from "./building-std-two-parts";
import { LAND_PRICE_NOTICE_START } from "./transfer-pre1990-commercial-bridge";
import { isSeparateAcquisition } from "./transfer-tax-split-acq-mode";
import { isLandCauseHost } from "./transfer-land-part-cause";
import { landCauseDisplay } from "./transfer-land-part-cause";

/** 버튼 노출 — 두 칸 경로 ∧ 취득일 < 1990-08-30. */
export function buildingLandSec164ButtonShown(
  asset: Parameters<typeof buildingStdTwoPartsApplies>[0] & Pick<AssetForm, "acquisitionDate">,
): boolean {
  return buildingStdTwoPartsApplies(asset) && !!asset.acquisitionDate && asset.acquisitionDate < LAND_PRICE_NOTICE_START;
}

/**
 * 별개 취득 토지 파트 카드의 버튼 노출(계획서 building-std-land-only-other-paths PR-4 · P6) — 건물(토지 제외) ∧ 별개 취득 ∧
 * 토지도 호스트 원인(매매·신축의 토지 = 매매)으로 취득 ∧ **토지 취득일** < 1990-08-30.
 *
 * - 토지가 상속·증여(D1)·이월과세(P3 A)면 그 카드(`LandSec164Card` 등)가 따로 있다 — 여기서 뺀다.
 * - 건물 상속·증여 + 토지 매매(D2)는 범위 밖(한계 — 계획서 §11).
 * - 주택은 범위 밖 — 부수토지는 §164⑦ 3-시점 경로와 맞물린다(확인 필요, 계획서 §11).
 * - 토지 비소유·토지 실거래가(계산 미사용) 카드는 호출부가 거른다(그 카드의 안내 prop으로 판정).
 */
export function splitLandSec164ButtonShown(asset: Parameters<typeof isSeparateAcquisition>[0] & Parameters<typeof landCauseDisplay>[0]): boolean {
  return (
    asset.assetKind === "building" &&
    isLandCauseHost(asset.acquisitionCause) &&
    isSeparateAcquisition(asset) &&
    landCauseDisplay(asset) === "" &&
    !!asset.landAcquisitionDate &&
    asset.landAcquisitionDate < LAND_PRICE_NOTICE_START
  );
}

/** 모달 안 계산기의 입력 조각 — `Pre1990LandValuationInput`의 `Pre1990FormSlice`와 같은 키. */
export interface Sec164Slice {
  pre1990PricePerSqm_1990: string;
  pre1990Grade_current: string;
  pre1990Grade_prev: string;
  pre1990Grade_atAcq: string;
  pre1990GradeMode: "number" | "value";
}

/**
 * §164④ ㎡당 가액(원, 정수). 입력이 모자라거나 등급이 범위 밖이면 null.
 * 등급 파싱은 `Pre1990LandValuationInput`·`transfer-pre1990-housing-land-bridge.ts`와 같은 규칙(등급번호=정수부 · 등급가액=그대로).
 * `areaSqm`은 엔진 입력 검증용이다 — ㎡당 값은 면적과 무관하다.
 */
export function sec164PerSqmFromSlice(
  slice: Sec164Slice,
  acquisitionDate: string | undefined,
  transferDate: string | undefined,
  areaSqm: number,
): number | null {
  if (!acquisitionDate || !transferDate || !(areaSqm > 0)) return null;
  const grade = (raw: string): LandGradeInput | undefined => {
    const n = parseFloat((raw ?? "").replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return slice.pre1990GradeMode === "number" ? Math.trunc(n) : { gradeValue: n };
  };
  const gCur = grade(slice.pre1990Grade_current);
  const gPrev = grade(slice.pre1990Grade_prev);
  const gAcq = grade(slice.pre1990Grade_atAcq);
  const p1990 = parseAmount(slice.pre1990PricePerSqm_1990 ?? "");
  if (!gCur || !gPrev || !gAcq || p1990 <= 0) return null;
  try {
    const r = calculatePre1990LandValuation({
      acquisitionDate: toDate(acquisitionDate, "acquisitionDate"),
      transferDate: toDate(transferDate, "transferDate"),
      areaSqm,
      pricePerSqm_1990: p1990,
      grade_1990_0830: gCur,
      gradePrev_1990_0830: gPrev,
      gradeAtAcquisition: gAcq,
    });
    return r.pricePerSqmAtAcquisition > 0 ? r.pricePerSqmAtAcquisition : null;
  } catch {
    return null; // 등급 범위 밖 등 — 「적용」 비활성
  }
}
