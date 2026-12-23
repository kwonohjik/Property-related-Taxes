/**
 * 다필지(§114⑦ 필지별 독립 계산) — API 페이로드의 `parcels[]` 조립.
 *
 * `transfer-tax-api.ts`에서 분리 (2026-08-23, 800줄 정책). 조립 규칙(지분 스케일 대상·
 * 감환지 면적 정정·환산 단가 게이트)이 한 덩어리로 응집돼 있어 그대로 옮겼다 — 로직 무변경.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { applyRatio, resolveAcqAreaForStdPrice } from "./transfer-tax-api-helpers";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { LAND_PRICE_NOTICE_START } from "./transfer-pre1990-commercial-bridge";

/**
 * @param parcels 자산-수준 필지 배열 (`primary.parcels`)
 * @param primaryFractional 대표 자산이 지분 양도인가 — 금액 필드에만 지분율을 곱한다
 * @param primaryRatio 대표 자산 지분율
 */
/**
 * 필지의 **실효 취득일**(문자열) — 환지처분 의제(「소득세법 시행령」 §162①9호)면 확정일.
 *
 * 익일 가산은 엔진이 한다(`multi-parcel-transfer.ts:222` `addDays(replottingConfirmDate, 1)`).
 * 이 함수는 「어느 날짜를 취득일로 볼 것인가」만 정한다.
 *
 * A15(2026-09-02): 종전에는 이 규약이 필지 payload에만 있고 자산-수준 취득일을 정하는
 * `transfer-tax-api.ts`의 `firstParcelAcqDate`에는 없어서, 환지 토글을 켠 첫 필지가
 * `acquisitionDate: ""` → `|| form.transferDate` fallback을 타 **취득일 = 양도일**이 되고
 * 서버 Zod refine에 걸려 400이 났다. 화면의 취득일 칸을 올바르게 채워도 ④가 그 값을 버렸다.
 * ⇒ 두 지점이 같은 함수를 경유한다.
 */
export function parcelEffectiveAcquisitionDate(p: {
  useDayAfterReplotting?: boolean;
  replottingConfirmDate?: string;
  acquisitionDate?: string;
}): string {
  return (
    (p.useDayAfterReplotting && p.replottingConfirmDate
      ? p.replottingConfirmDate
      : p.acquisitionDate) || ""
  );
}

/**
 * 필지 단위 「소득세법 시행령」 §163⑨ 단서 1호 창 — 실가 필지 ∧ 실효 취득일 < 1990-08-30(엄격).
 * 엔진(`lib/tax-engine/multi-parcel-sec163-9.ts`)은 ④가 보낸 필지 취득일(= 이 실효 취득일)로 같은 비교를 한다.
 * 자산 조건(상속·증여 다필지)은 `lib/calc/multi-parcel-sec163-9.ts`가 더한다.
 */
export function parcelInLandFirstDisclosureWindow(p: {
  acquisitionMethod?: string;
  useDayAfterReplotting?: boolean;
  replottingConfirmDate?: string;
  acquisitionDate?: string;
}): boolean {
  const d = parcelEffectiveAcquisitionDate(p);
  return p.acquisitionMethod === "actual" && d !== "" && d < LAND_PRICE_NOTICE_START;
}

/** 의제취득일(1985.1.1.) 전 필지 — §163⑨ 단서 1호 창 안에서 ③ 환산까지 3자 max(계획서 Q-3 a) · 분모 「양도시 ㎡당 기준시가」가 필요하다. */
export function parcelBeforeDeemedDate(p: Parameters<typeof parcelEffectiveAcquisitionDate>[0]): boolean {
  const d = parcelEffectiveAcquisitionDate(p);
  return d !== "" && d < "1985-01-01";
}

/**
 * 다필지 자산의 **대표 취득일** — 세율 기산일(§104②)로 쓰인다.
 *
 * 🔴 **A10(2026-09-03) — 종전에는 `parcels[0]`이었다.** 같은 필지 집합이라도 카드 나열
 * 순서를 바꾸면 보유기간이 달라져 단기/일반 세율군이 뒤집혔다(실측 84,722,000원 편차).
 * 입력 순서는 과세요건이 아니므로 그 의존을 제거한다.
 *
 * **가장 이른 실효 취득일**을 쓴다:
 * - 「소득세법」 §104②은 보유기간을 「**해당 자산의** 취득일부터 양도일까지」로 정한다.
 *   여러 필지를 한 자산으로 신고하는 경우 그 자산을 **처음 취득한 날**이 자연스러운 독법이다.
 * - 늦은 날을 쓰면 보유기간이 짧아져 납세자에게 불리해지는데, 그렇게 볼 **명문이 없다**
 *   (저장소 원칙: 법 근거 없이 불리 적용 금지).
 *
 * ⚠️ **필지별로 세율군을 나누는 것은 이 함수의 범위가 아니다.** 「한 자산 내 여러 필지」에
 * 관한 명문은 없고(§104⑤ 후단은 「한 필지가 비사업용/그 외로 구분되는 경우」만 별개 자산으로
 * 본다), 예규는 방향만 시사한다(재일46014-2353 · 법인46012-2439 — 둘 다 구법·타법 유추).
 * 장기보유특별공제는 이미 엔진이 **필지별로** 계산한다(`multi-parcel-transfer.ts`) —
 * 이 값이 좌우하는 것은 **세율군(단기/일반)뿐**이다.
 *
 * fallback을 두지 않는다 — 확정 불가 조합은 ⑧이 차단한다(`validateParcelMode`).
 */
export function representativeParcelAcquisitionDate(
  parcels: readonly {
    useDayAfterReplotting?: boolean;
    replottingConfirmDate?: string;
    acquisitionDate?: string;
  }[] | undefined,
): string {
  const dates = (parcels ?? [])
    .map(parcelEffectiveAcquisitionDate)
    .filter((d) => d !== "");
  // YYYY-MM-DD는 사전순 = 시간순이라 문자열 비교로 충분하다.
  return dates.length > 0 ? dates.reduce((a, b) => (a <= b ? a : b)) : "";
}

/**
 * 필지의 취득 기준시가 산정용 면적 — 감환지는 의제취득면적, 그 밖은 `resolveAcqAreaForStdPrice`(일부양도면 양도분).
 * ④ 페이로드와 필지 카드의 「§164④ 환산 계산」 버튼(⑤)이 같은 면적을 쓴다.
 */
export function parcelAcqAreaForStdPrice(p: AssetForm["parcels"][number]): number {
  const scenario = p.areaScenario ?? "partial";
  return scenario === "reduction"
    ? (parseFloat(p.priorLandArea) * parseFloat(p.allocatedArea)) / parseFloat(p.entitlementArea)
    // ⚠️ `scenario`를 명시 주입한다 — 필지 기본값은 `"partial"`이지만 헬퍼 기본값은 `"same"`이다.
    //    `p`를 그대로 넘기면 `areaScenario`가 undefined인 구 세션 필지에서 정정이 조용히 미적용된다.
    : resolveAcqAreaForStdPrice({ ...p, areaScenario: scenario }) ?? 0;
}

export function buildParcelsPayload(
  parcels: AssetForm["parcels"],
  primaryFractional: boolean,
  primaryRatio: number,
  /** 상속·증여 다필지(§163⑨ 단서 1호 대상 자산) — `multiParcelSec163_9Proviso1Asset`. 아니면 새 칸을 싣지 않는다(숨은 값 미전송). */
  sec163_9Asset = false,
  /**
   * 상속·증여 다필지(`multiParcelIgnoresAssetSec163_9`) — 필지 방식을 실가로 고정한다. 평가액이 실지거래가액으로 의제되므로
   * (소득세법 시행령 §163⑨) 환산취득가액(소득세법 §97①1호 나목)이 들어설 자리가 없다. 숨긴 선택지에 남은 「환산」 값은 싣지 않는다.
   * 계획서: docs/00-pm/multi-parcel-inherit-estimated-method.plan.md Q-1 a.
   */
  forceActual = false,
) {
  return parcels.map((raw) => {
    const p = forceActual && raw.acquisitionMethod !== "actual" ? { ...raw, acquisitionMethod: "actual" as const } : raw;
        const scenario = p.areaScenario ?? "partial";
        const isReduction = scenario === "reduction";

        /**
         * 지분 스케일 — **금액 필드 전용**. 자산-수준 `transferPrice`가 이미
         * `applyRatio(totalContractPrice, primaryRatio)`로 지분분인데(:212) 필지 금액이
         * 물건 전체(100%)로 남으면 **양도가액 지분분 − 취득가액 100%** 혼합 스케일이 된다
         * (실측: 지분 50%에서 양도차익 8,000만 vs 정본 2억 8,000만 — **2억 과소**).
         * §97② 단서 swap 비교(자본적지출+양도비 vs 환산+개산공제)도 같은 이유로 뒤집힌다.
         *
         * ⚠️ **면적·기준시가·보상단가는 스케일하지 않는다** — 면적은 필지 간 안분 비율의
         *    분자·분모로 함께 나타나 상쇄되고, 기준시가·보상단가는 물건의 단가라
         *    환산 산식에서 분자·분모로 상쇄된다. `ratioed`(makeRatioed)와 달리 **0을
         *    undefined로 바꾸지 않아** 기존 필드별 undefined 규약을 보존한다.
         * (P3 PR #843이 split 파트 필드에서 고친 것과 동형 — 계획서 §10 별건 A3)
         */
        const scaleAmt = (n: number) =>
          primaryFractional ? applyRatio(n, primaryRatio) : n;

        /**
         * 취득 기준시가 산정용 면적 (B4-1b, 2026-07-30).
         *
         * 엔진은 `standardAtAcq = floor(acqArea × sqmAtAcq)`로 쓴다
         * (`multi-parcel-transfer.ts:349`). 따라서 **취득 당시 단가에 곱할 면적**이며,
         * 일부양도(`partial`)에서는 취득 전체가 아니라 **양도한 부분의 면적**이다 —
         * 단건 경로와 같은 규약(`resolveAcqAreaForStdPrice`)이다.
         *
         * 근거: 「소득세법 시행령」 제176조의2 제2항 제2호의 "취득당시의 기준시가"는
         * 법 제114조 제7항 문맥상 **양도자산의** 것이고, 조심 2018부0572(2018.05.03,
         * 기각)도 "**각 필지의** 취득 당시 기준시가"를 안분 기준으로 삼았다.
         *
         * 감환지는 **먼저** 처리한다 — UI/여기서 의제취득면적
         * (`priorLandArea × allocatedArea / entitlementArea`)을 계산하므로 그 뒤에
         * 또 양도분을 적용하면 **이중 안분**이 된다(계획서 BR4).
         * 증환지는 `entitlementArea < allocatedArea`라 `partial` 판정에 걸리지 않는다.
         *
         * `effectiveAcquisitionArea`(엔진 결과 echo, `:459`)도 이 값으로 표시되는데,
         * 계산 재사용처가 없는 **표시 전용**이라 정정된 값이 노출되는 것이 맞다.
         */
        const finalAcqArea = parcelAcqAreaForStdPrice(p);

        // 감환지: 양도면적 = 교부면적 (UI에서 transferArea=allocatedArea로 이미 동기화)
        const finalTransferArea = isReduction
          ? parseFloat(p.allocatedArea) || 0
          : parseFloat(p.transferArea) || 0;

        return {
          id: p.id,
          acquisitionDate: parcelEffectiveAcquisitionDate(p),
          acquisitionMethod: p.acquisitionMethod,
          acquisitionPrice:
            p.acquisitionMethod === "actual" ? scaleAmt(parseAmount(p.acquisitionPrice)) : undefined,
          acquisitionArea: finalAcqArea,
          transferArea: finalTransferArea,
          standardPricePerSqmAtAcq:
            p.acquisitionMethod === "estimated"
              ? parseFloat(p.standardPricePerSqmAtAcq) || 0
              : undefined,
          standardPricePerSqmAtTransfer:
            p.acquisitionMethod === "estimated"
              ? parseFloat(p.standardPricePerSqmAtTransfer) || 0
              : undefined,
          // 공익수용 §164⑨ 1호 — 필지별 min[] 특례. 환산 방식일 때만 의미(엔진이 최종 게이트).
          compensationPerSqm:
            p.acquisitionMethod === "estimated"
              ? parseAmount(p.compensationPerSqm) || undefined
              : undefined,
          compensationBasisStdPrice:
            p.acquisitionMethod === "estimated"
              ? parseAmount(p.compensationBasisStdPrice) || undefined
              : undefined,
          expenses:
            p.acquisitionMethod === "actual" ? scaleAmt(parseAmount(p.expenses)) : undefined,
          // §97② 단서 swap — 두 필드 합 > 0이면 분리 전송, 아니면 undefined (swap 비활성)
          capitalExpenditure:
            (parseAmount(p.capitalExpenditure) || parseAmount(p.transferExpense))
              ? scaleAmt(parseAmount(p.capitalExpenditure))
              : undefined,
          transferExpense:
            (parseAmount(p.capitalExpenditure) || parseAmount(p.transferExpense))
              ? scaleAmt(parseAmount(p.transferExpense))
              : undefined,
          // 소득세법 시행령 §163⑨ 단서 1호(필지별) — 대상 필지만. §164④ 가액은 100%(엔진이 지분율로 비교 · 단건 helpers와 같다),
          // 부대비용은 다른 금액 칸과 같이 지분 스케일. 의제취득일 전이면 ③ 환산 분모(양도시 ㎡당 기준시가)도 싣는다.
          ...(sec163_9Asset && parcelInLandFirstDisclosureWindow(p)
            ? {
                inheritedSec164Value: parseAmount(p.inheritedSec164Value ?? "") || undefined,
                inheritedIncidentalCost: scaleAmt(parseAmount(p.inheritedIncidentalCost ?? "")) || undefined,
                ...(parcelBeforeDeemedDate(p) && {
                  standardPricePerSqmAtTransfer: parseFloat(p.standardPricePerSqmAtTransfer) || undefined,
                }),
              }
            : {}),
          useDayAfterReplotting: p.useDayAfterReplotting || undefined,
          replottingConfirmDate:
            p.useDayAfterReplotting && p.replottingConfirmDate
              ? p.replottingConfirmDate
              : undefined,
          entitlementArea: isReduction
            ? parseFloat(p.entitlementArea) || undefined
            : undefined,
          allocatedArea: isReduction
            ? parseFloat(p.allocatedArea) || undefined
            : undefined,
          priorLandArea: isReduction
            ? parseFloat(p.priorLandArea) || undefined
            : undefined,
        };
      });
}
