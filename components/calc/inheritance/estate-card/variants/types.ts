/**
 * variants/types.ts — 자산 카드 본체 variant 공통 타입
 *
 * Plan estate-card-followup-phase2 §3.1·Design §4.1 D2-1
 */

import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { SupportedCategory } from "@/lib/calc/deemed-category-policy";

export type { SupportedCategory };

/**
 * 부담부증여 양도소득세 카드의 자리 — 증여세 화면이 위에서 내려준다.
 * `extra` = 동시증여 추가 건(양도소득세를 함께 계산하지 않는다) · `doneeIsSpouse` = 증여자와 받는 사람이 부부.
 */
export interface BurdenedTransferContext {
  scope: "main" | "extra";
  doneeIsSpouse: boolean;
}

export interface VariantBodyProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  valuationDate?: string;
  /** §14 자동공제 토글 노출 조건 — 부모(ItemEditor)에서 mode·카테고리·담보채권액 합산 후 전달 */
  showCollateralDeductToggle: boolean;
  mode: "inheritance" | "gift";
  /**
   * §23의2 동거주택 체크박스 활성 조건 — 동거(isCohabitant) 표시된 자녀 상속인 존재 여부.
   * 부모(ItemEditor)에서 heirs로부터 도출해 전달(EstateItem엔 heirs 없음).
   */
  hasCohabitantChild?: boolean;
  /**
   * 같은 마법사 내 다른 자산 중 burdenedGiftTransferTax가 이미 ON인 자산이 있는지.
   * 부모(PropertyValuationForm)에서 items 배열 전수를 참고해 계산 후 전달.
   * gift 모드 + 부동산 카테고리에서 BurdenedGiftTransferSection에 전달됨.
   */
  hasOtherBurdenedGiftTransfer?: boolean;
  /** 부담부증여 양도소득세 카드가 놓인 증여 건 — gift 모드에서만 의미 */
  burdenedTransferContext?: BurdenedTransferContext;
  /**
   * 같은 필지의 상대 카드(토지 ↔ 건물) 카테고리 라벨 — 그 묶음에 월 임대료가 있을 때만(상증령 §50⑧1호 안분 안내).
   * 부모(PropertyValuationForm)가 `rentalSplitPeerCards`로 계산해 전달. 빈 배열·미전달이면 안내 없음.
   */
  rentalSplitPeerLabels?: string[];
}
