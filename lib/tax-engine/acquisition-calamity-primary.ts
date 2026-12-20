/**
 * 천재지변 피해(§92) 1차 감면 조정 — 지방세특례제한법 §180 단서
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md D-5)
 *
 * 「제66조제1항, 제73조, 제74조의2제1항 및 제92조 간에 중복되는 경우에는 그 중 감면되는 세액이 큰 것 하나만을 적용한다」 —
 * §73과 §92가 함께 성립하면 감면액이 큰 쪽 하나만 1차 감면으로 쓴다(같으면 §73). 2022.12.31. 이전 취득 등에서 종전 §74 단서도
 * 성립하면 §73·§74·§92 간 큰 1건(이 시기 문언은 「감면율이 높은 것」이나 율 비교 방식은 해석례가 없어 감면액으로 비교 — 확인 필요).
 * 진 쪽은 불성립 사유를 달아 결과에 남긴다(카드가 「적용 안 함」으로 읽는다).
 */
import { ACQUISITION_REPLACEMENT } from "./legal-codes";
import type { CalamityDetail } from "./types/acquisition-veteran-calamity.types";
import type { ReplacementDetail } from "./types/acquisition-replacement.types";
import type { UrbanRedevDetail } from "./types/acquisition-urban-redev.types";

const LOSS_BASIS = `${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서`;

function lost<T extends { isEligible: boolean; amount: number; localEducationTaxReduction?: number; ruralSpecialTaxReduction?: number; ineligibleReasons: string[]; warnings: string[] }>(d: T, reason: string): T {
  // 진 쪽의 「적용」 고지는 비운다 — 호출부가 상세 고지를 결과 경고에 합치므로 결과에서도 빠진다(AR-08 후속)
  return { ...d, isEligible: false, amount: 0, localEducationTaxReduction: 0, ruralSpecialTaxReduction: 0, warnings: [], ineligibleReasons: [...d.ineligibleReasons, reason] };
}

/** §73 vs §92 — 감면액이 큰 쪽만(동액은 §73). 둘 다 성립이 아니면 그대로 */
export function resolveReplacementVsCalamity(
  replacement: ReplacementDetail | undefined,
  calamity: CalamityDetail | undefined,
): { replacement: ReplacementDetail | undefined; calamity: CalamityDetail | undefined } {
  if (!replacement?.isEligible || !calamity?.isEligible) return { replacement, calamity };
  if (calamity.amount > replacement.amount) {
    return {
      replacement: lost(replacement, `${LOSS_BASIS}에 따라 §73·§92가 겹치면 감면되는 세액이 큰 것 하나만 적용합니다 — 감면세액이 더 큰 천재지변 피해 감면(${calamity.amount.toLocaleString("ko-KR")}원)을 적용했습니다.`),
      calamity,
    };
  }
  return {
    replacement,
    calamity: lost(calamity, `${LOSS_BASIS}에 따라 §73·§92가 겹치면 감면되는 세액이 큰 것 하나만 적용합니다 — 감면세액이 같거나 더 큰 토지수용 대체취득 감면(${replacement.amount.toLocaleString("ko-KR")}원)을 적용했습니다.`),
  };
}

/** 종전 §74(단서 적용 시기)와 §92 — 감면액이 큰 쪽만(동액은 §74). true면 §74가 이긴다 */
export function urbanBeatsCalamity(urban: UrbanRedevDetail, calamity: CalamityDetail): boolean {
  return urban.amount >= calamity.amount;
}

export function lostToCalamity<T extends Parameters<typeof lost>[0]>(d: T, calamityAmount: number): T {
  return lost(d, `${LOSS_BASIS}에 따라 §73·§74·§92가 겹치면 감면되는 세액이 큰 것 하나만 적용합니다 — 감면세액이 더 큰 천재지변 피해 감면(${calamityAmount.toLocaleString("ko-KR")}원)을 적용했습니다(종전 문언은 「감면율이 높은 것」 — 비교 방식 확인 필요).`);
}

export function calamityLostToUrban<T extends Parameters<typeof lost>[0]>(d: T, urbanAmount: number): T {
  return lost(d, `${LOSS_BASIS}에 따라 §73·§74·§92가 겹치면 감면되는 세액이 큰 것 하나만 적용합니다 — 감면세액이 같거나 더 큰 주거환경개선·재개발 감면(${urbanAmount.toLocaleString("ko-KR")}원)을 적용했습니다(종전 문언은 「감면율이 높은 것」 — 비교 방식 확인 필요).`);
}
