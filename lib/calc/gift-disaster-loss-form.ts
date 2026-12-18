/**
 * 증여세 §54 재해손실공제 — 화면 보조 (재난 종류 라벨·재산 단위 입력 갱신).
 *
 * 입력은 재산별(`EstateItem.giftDisasterLoss`)이라 별도 폼 필드를 만들지 않고 그 재산의 필드를 직접 쓴다
 * (①② = 엔진 타입 그대로 · 미입력 = 키 없음). 적용 대상 판정(`giftDisasterLossApplicable`)과 기한(`giftDisasterLossDeadlineIso`)은
 * 엔진 단일 술어를 부른다 — 화면·④·⑧·⑫·엔진이 같은 판정.
 */

import type { EstateItem, GiftDisasterLossInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type GiftDisasterType = NonNullable<GiftDisasterLossInput["disasterType"]>;

/** 재난 종류 → 한국어 라벨 (입력 라디오·결과 카드 공용). 상증령 §47 → §20① 재난 유형 */
export const GIFT_DISASTER_TYPE_LABELS: Record<GiftDisasterType, string> = {
  fire: "화재",
  collapse: "붕괴",
  explosion: "폭발",
  environmental: "환경오염사고",
  natural: "자연재해",
  other: "기타",
};

/** 재산의 §54 입력 일부를 갱신한 새 재산 — 입력이 없던 재산이면 손실가액 0으로 시작한다(토글 ON 상태) */
export function withGiftDisasterLossPatch(item: EstateItem, patch: Partial<GiftDisasterLossInput>): EstateItem {
  return { ...item, giftDisasterLoss: { lossValue: 0, ...item.giftDisasterLoss, ...patch } };
}

/** 재산에서 §54 입력을 뺀 새 재산 — 토글 OFF·입력 대상이 아닌 재산의 잔존 입력 삭제 */
export function withoutGiftDisasterLoss(item: EstateItem): EstateItem {
  const { giftDisasterLoss: _dropped, ...rest } = item;
  return rest;
}

/** 화면 보조 공제액 = max(0, 손실가액 − 보전 가능액) — 엔진 평가액 상한·기한 판정 전 값 */
export function giftDisasterLossPreview(loss: GiftDisasterLossInput | undefined): number {
  if (!loss) return 0;
  return Math.max(0, loss.lossValue - Math.max(0, loss.compensatedValue ?? 0));
}
