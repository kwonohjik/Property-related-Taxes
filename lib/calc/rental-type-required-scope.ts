/**
 * SR1225-12 (결정 Q-8 (나)) — 장기임대(영 §167의3①2호) 선언 행에 유형(가~자목)을 요구하는가.
 * ⑧(`houseRentalTypeIssue` — 중과를 계산하는 화면)과 ⑫ route 가드(`rental-type-required-guard.ts`)가 같은 술어를 쓴다.
 *
 * 유형이 없으면 엔진은 「등록 완비 + 임대 5년」만으로 배제한다(`multi-house-surcharge-count.ts` 폴백) — 목별 가격 · 아파트 · 5% 요건을 보지 않는다.
 *
 * 예외: §155⑳ 카드에서 옮긴 행(`isRentalCardRowId`, 증여 승계 행 제외) 가운데 말소 사유가 자동말소이고 말소일이 2020.8.18. 이전이며
 *   **양도일이 2020.8.18. 이후**인 행(P-08-g).
 *   2020.8.18. 전 멸실 「예」 호는 이동할 때 유형을 싣지 않는다 — 명부에 멸실 답 칸이 없어 유형을 고르면 2호로 읽혀 카드 판정과 갈린다
 *   (`rental-units-to-roster-rows.ts`). 엔진은 그 말소를 2020.8.18. 말소로 보고(법률 제17482호 부칙 제7조 — `effectiveRentalCancelledTs`)
 *   양도일이 그날 이후면 유형 없는 자동말소 행을 단서 대상으로 보지 않아(`provisoAddenda5Target`) `not_deemed`로 빼므로 이 예외가 배제를 열지 않는다.
 *   양도일이 2020.8.18. 전이면 엔진은 그 행을 양도일에 아직 등록 중(`none`)으로 읽어 유형 없는 「등록 + 5년」 폴백으로 배제하므로 예외로 두지 않는다
 *   (C2-V1 — 그때는 등록이 살아 있어 유형을 골라도 카드 판정과 갈리지 않는다). 양도일을 모르면 예외로 두지 않는다.
 *   멸실 「아니오」 호는 이동할 때 유형이 실려 오므로 이 조건에서 유형이 빈 채로 닿는 것은 멸실 「예」 호다.
 */
import { isGiftRentalCardRowId } from "./rental-card-row-id";
import { isRentalCardRowId } from "./rental-card-row-id";

type RentalTypeFacts = {
  id?: string;
  isLongTermRental?: boolean;
  rentalType?: string;
  rentalCancellationReason?: string;
  rentalCancelledDate?: string;
};

export const RENTAL_TYPE_REQUIRED_MESSAGE = "장기임대주택 유형(가~자목)을 고르세요 — 유형별 요건으로 판정하므로 유형을 골라야 계산할 수 있습니다.";

/** 카드에서 옮긴 2020.8.18. 이전 자동말소 행 · 양도일 2020.8.18. 이후 — 유형 없이 둔다(위 머리말). */
export function rentalCardPreAddendaAutoCancelRow(h: RentalTypeFacts, transferDate: string | undefined): boolean {
  if (!isRentalCardRowId(h.id) || isGiftRentalCardRowId(h.id)) return false;
  if (!transferDate || transferDate.slice(0, 10) < "2020-08-18") return false; // C2-V1 — 엔진이 양도일 현재 등록 중으로 읽는다
  return h.rentalCancellationReason === "auto" && !!h.rentalCancelledDate && h.rentalCancelledDate.slice(0, 10) <= "2020-08-18";
}

/** 장기임대를 선언했는데 유형이 비어 있고 예외 행도 아닌가. */
export function rentalTypeRequiredMissing(h: RentalTypeFacts, transferDate: string | undefined): boolean {
  return h.isLongTermRental === true && !h.rentalType && !rentalCardPreAddendaAutoCancelRow(h, transferDate);
}
