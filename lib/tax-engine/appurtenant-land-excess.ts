/**
 * 건축물(비주택) 부속토지 기준면적 초과분 판정 — **전 경로 공용**.
 *
 * ## 근거 체인
 *
 * ```
 * 「소득세법」 §104의3①4호나목
 *   → 「지방세법」 §106①2호 (별도합산과세대상)
 *     → 「지방세법 시행령」 §101①2호 (건축물 바닥면적 × §101② 적용배율)
 *     → 「지방세법 시행령」 §101②   (용도지역별 적용배율 표)
 * ```
 *
 * 기준면적을 초과하는 부속토지는 재산세 별도합산에서 빠져 종합합산이 되고,
 * 그 결과 「소득세법」 §104의3①4호나목의 제외 대상에서 벗어나 **비사업용 토지**가 된다.
 * 초과분만 중과하므로(§104의3) 면적 비율을 함께 돌려준다.
 *
 * ## §101① 단서 — 전량 비사업용
 *
 * 「건축법」 등에 따라 **허가 등을 받아야 할 건축물로서 허가를 받지 않은 건축물**,
 * **사용승인을 받아야 할 건축물로서 사용승인(임시사용승인 포함)을 받지 않고 사용 중인
 * 건축물**의 부속토지는 별도합산에서 제외된다 → 배율과 무관하게 부속토지 전량이 비사업용.
 *
 * ⚠️ **범위는 "무허가 신축"보다 넓다** — 법제처 법령해석례 **25-0823**(2026.02.03)은
 * 단서의 "허가 등"·"사용승인"이 「건축법」 §11 건축허가·§22 사용승인으로 한정되지 않으며,
 * **§19②1호 용도변경 허가**를 받지 않거나 **§19⑤ 본문·§22 사용승인**을 받지 않고 용도를
 * 변경해 사용 중인 경우도 포함된다고 회답했다(용도변경 이후 도래하는 과세기준일 기점).
 * ⇒ 그래서 플래그 이름이 `unapprovedBuilding`이다. **§104③ 미등기양도자산과 무관하다** —
 *   종전 이름 `isUnregistered`가 그 혼동을 실제로 만들었다(2026-08-11 개명).
 *
 * ## 미구현 (입력 부재)
 *
 * §101①2호 **가목**(법 §106①3호다목 토지 안의 건축물 부속토지)은 이 헬퍼가 다루지 않는다.
 * **나목**(건축물 시가표준액이 부속토지 시가표준액의 100분의 2 미달 시 바닥면적을 제외한 부속토지)은
 * 미달 **판정 결과**만 `footprintOnly`로 받는다(배율 1 — 바닥면적까지만). 미달 여부는 호출부가 정한다:
 * 겸용 상가 부수토지(`transfer-tax-mixed-use-commercial-site.ts`)만 넘기고, GB/CB 폼에는 입력이 없다.
 * `land` 자산은 별도 경로(`non-business-land/other-land.ts` `isBareLand`)가 처리한다.
 *
 * ## 배율 정본
 *
 * `local-tax-zone-multiplier.ts`(§101② 표)가 단일 정본이다. 여기서 재선언·추정 금지 —
 * 표에 없는 용도지역은 배율 결정 불가로 보고 차단한다.
 */

import { areaTimes, judgeAreaLimit } from "./area-limit";
import { getZoneAreaMultiplier } from "./local-tax-zone-multiplier";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type { PublicExpropriationDeemResult } from "./non-business-land/public-expropriation-deeming";

/** §101① 단서 해당 시 표시 문구 — 배율 없이 전량 비사업용. */
const UNAPPROVED_DETAIL = "허가·사용승인 미이행 건축물 — 전체 비사업용 (「지방세법 시행령」 제101조 제1항 단서)";
/** §101①2호 나목 미달 시 표시 문구 — 배율 없이 바닥면적까지만. */
const FOOTPRINT_ONLY_DETAIL = "건축물 시가표준액이 부속토지 시가표준액의 100분의 2 미달 — 바닥면적까지만 (「지방세법 시행령」 제101조 제1항 제2호 나목)";

export interface AppurtenantLandExcessInput {
  /** 부속토지 전체 면적 (㎡) */
  landArea: number;
  /** 건축물 바닥면적 — 건축물 외 시설은 수평투영면적 (㎡) */
  buildingFootprintArea: number;
  /** 용도지역 (§101② 표 키). 미입력·표 미등재는 차단한다. */
  zoneType?: string;
  /**
   * §101① 단서 해당 여부 — 허가·사용승인 미이행(불법 용도변경 포함, 해석례 25-0823).
   * true면 배율과 무관하게 부속토지 전량이 비사업용이다.
   */
  unapprovedBuilding?: boolean;
  /**
   * 「지방세법 시행령」 §101①2호 나목 미달 — 건축물 시가표준액이 부속토지 시가표준액의 100분의 2에 미달한다(호출부가 판정).
   * true면 «그 건축물의 바닥면적을 제외한 부속토지»가 빠져 기준면적이 바닥면적 × 1이다 — 용도지역(배율)을 읽지 않는다.
   * `unapprovedBuilding`(단서 — 전량)이 우선한다.
   */
  footprintOnly?: boolean;
  /**
   * NBL2611-C4(R16) — 영 §168의14③3호 공익수용 무조건 의제가 **성립**했다는 판정(`judgePublicExpropriationDeemed`). 있으면 초과면적이 있어도
   * 비사업용으로 보지 않는다(기간·지역·면적 기준과 무관한 강행 의제 — Q-3b). 입구가 자기 취득 경위(소급 취득일)로 판정해 넘긴다.
   * 유예기간(①)은 영 §168의12 주택 배율 축이라 이 건물 부속토지 판정에는 넣지 않는다.
   */
  expropriationDeem?: PublicExpropriationDeemResult;
  /**
   * 오류 메시지 접두사 — 어느 입력 경로에서 났는지 사용자가 알 수 있게 한다.
   * 예: `"일반건물"`, `"일반건물(증축)"`, `"일반건물(실거래가)"`, `"상업용건물"`.
   */
  context: string;
}

export interface AppurtenantLandExcessResult {
  /** 적용배율 (§101② 표). §101① 단서 해당 시 0 · §101①2호 나목 미달(`footprintOnly`) 시 1. */
  multiplier: number;
  /** 배율 산정 근거 표시 문구 */
  multiplierDetail: string;
  /** 기준면적 = 바닥면적 × 배율 (㎡). §101① 단서 해당 시 0. */
  allowedLandArea: number;
  /** 부속토지가 기준면적 이내인지 */
  isWithinLimit: boolean;
  /** 기준면적 초과분 = 비사업용 면적 (㎡) */
  nonBusinessArea: number;
  /** 초과분 비율 (0~1) — 표시·안분용 정밀값(반올림하지 않는다) */
  nonBusinessRatio: number;
  /** NBL2611-C4 — 수용 의제로 비사업용에서 뺀 면적(㎡)과 그 판정. 의제가 없거나 초과분이 없었으면 `undefined`. */
  expropriationDeemed?: { suppressedArea: number; deem: PublicExpropriationDeemResult };
}

/**
 * 부속토지 기준면적 초과분을 판정한다.
 *
 * @throws 용도지역 미입력 / §101② 표 미등재 용도지역(세분 전 `residential` 등).
 *   추정 배율로 대체하면 초과분 면적이 조용히 틀어져 중과 세액이 어긋난다.
 */
export function judgeAppurtenantLandExcess(
  input: AppurtenantLandExcessInput,
): AppurtenantLandExcessResult {
  const { landArea, buildingFootprintArea, zoneType, unapprovedBuilding, footprintOnly, context } = input;

  let multiplier: number;
  let multiplierDetail: string;
  let allowedLandArea: number;

  if (unapprovedBuilding) {
    // §101① 단서 — 배율 계산 없이 전량 비사업용
    multiplier = 0;
    multiplierDetail = UNAPPROVED_DETAIL;
    allowedLandArea = 0;
  } else if (footprintOnly) {
    // §101①2호 나목 — 바닥면적을 넘는 부속토지가 빠진다(배율 없음).
    multiplier = 1;
    multiplierDetail = FOOTPRINT_ONLY_DETAIL;
    allowedLandArea = areaTimes(buildingFootprintArea, 1);
  } else {
    if (!zoneType) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `${context} 비사업용토지 판정: zoneType(용도지역)이 입력되지 않았습니다. 계산 전 용도지역을 선택하세요.`,
      );
    }
    const resolved = getZoneAreaMultiplier(zoneType);
    if (!resolved) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `${context} 비사업용토지 판정: 용도지역 "${zoneType}"은 「지방세법 시행령」 제101조 제2항 ` +
          `적용배율표에 대응 항목이 없습니다. 세분된 용도지역(전용주거·일반주거·준주거 등)을 선택하세요.`,
      );
    }
    multiplier = resolved.multiplier;
    multiplierDetail = resolved.detail;
    // NBL2611-V9-I — 바닥면적 × 배율을 부동소수로 곱하면 한도와 정확히 같은 토지가 뒤집힌다(100.1 × 3 = 300.29999999999995). 정수 정확 곱·비교.
    allowedLandArea = areaTimes(buildingFootprintArea, multiplier);
  }

  const { within, excess, ratio } = judgeAreaLimit(landArea, allowedLandArea);

  // NBL2611-C4(R16) — 수용 무조건 의제가 성립하면 초과면적(§101① 단서 전량 포함)을 비사업용으로 보지 않는다. 배율·기준면적 표시값은 그대로 둔다.
  if (input.expropriationDeem?.deemed && !within) {
    return {
      multiplier,
      multiplierDetail,
      allowedLandArea,
      isWithinLimit: true,
      nonBusinessArea: 0,
      nonBusinessRatio: 0,
      expropriationDeemed: { suppressedArea: excess, deem: input.expropriationDeem },
    };
  }

  return {
    multiplier,
    multiplierDetail,
    allowedLandArea,
    isWithinLimit: within,
    nonBusinessArea: excess,
    nonBusinessRatio: ratio,
  };
}
