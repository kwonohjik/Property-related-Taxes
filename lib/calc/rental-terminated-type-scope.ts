/**
 * SR1225-18 — 「말소 전 민간임대주택 등록 유형」(`terminatedRegistrationType`)을 묻는 장기임대주택 선언인가.
 *
 * 소득세법 시행령 §167의3①2호 단서와 사목은 「법률 제17482호 민간임대주택에 관한 특별법 일부개정법률 부칙 제5조제1항이 적용되는
 * 주택으로 한정」한다 — 종전 규정에 따라 등록한 단기민간임대주택 또는 장기일반민간임대주택 중 아파트를 임대하는 민간매입임대주택.
 * 목 · 아파트 여부만으로 정해지지 않는 행만 묻는다(엔진 `provisoAddenda5Target`과 같은 표):
 * - 가 · 라목 아파트(도시형 아님): 단기든 장기일반이든 폐지 유형 — 묻지 않는다
 * - 가 · 라목 비아파트 · 도시형 생활주택인 아파트, 다목: 묻는다
 * - 마목: 아파트면 대상 · 아니면 아님 — 묻지 않는다. 나 · 바 · 아 · 자목은 단서 대상이 아니다
 * - 지자체 등록일(없으면 신청일)이 2020.8.18. 이후면 대상이 아니다 — 묻지 않는다
 * 말소 사유 「자동말소」(말소일 입력)이거나 사목(말소 전 목)일 때만 묻는다. ⑤ 화면 · ④ 전송 · ⑧ 검증 · ⑫ refine이 같은 술어를 쓴다
 * (⑫는 본문 필드 이름 그대로 — 이름이 같다).
 */
import { RENTAL_2HO_C1 } from "@/lib/tax-engine/legal-codes/transfer-rental-housing";

export interface TerminatedTypeScopeFacts {
  isLongTermRental?: boolean;
  rentalType?: string;
  saMokBaseArticle?: string;
  isApartment?: boolean;
  isUrbanLifeHousingApartment?: boolean;
  rentalCancellationReason?: string;
  rentalCancelledDate?: string;
  rentalRegistrationDate?: string;
  rentalRegisteredDate?: string;
}

const SA_MOK_BASE: Record<string, string> = { 가: "A", 다: "C", 라: "D", 마: "E" };

export function rentalTerminatedTypeInScope(d: TerminatedTypeScopeFacts | undefined): boolean {
  if (!d?.isLongTermRental || !d.rentalType) return false;
  const saMok = d.rentalType === "G";
  const type = saMok ? SA_MOK_BASE[d.saMokBaseArticle ?? ""] : d.rentalType;
  if (type !== "A" && type !== "C" && type !== "D") return false;
  if (!saMok && !(d.rentalCancellationReason === "auto" && d.rentalCancelledDate)) return false;
  const registered = d.rentalRegisteredDate || d.rentalRegistrationDate;
  if (registered && registered >= "2020-08-18") return false;
  if (type !== "C" && d.isApartment === true && d.isUrbanLifeHousingApartment !== true) return false;
  return true;
}

/**
 * V-C1-03 — 보유 주택 명부 행(⑤ · ⑧ · ④)의 범위. 사목 행은 2호 칸이 「도시형 생활주택인 아파트」를 묻지 않아
 * (`rentalDeclarationUrbanLifeQuestionInScope`) ④가 그 값을 싣지 않는다 — 3호 칸이 열린 화면(계산기 · 중과 판정 메뉴)에서
 * 3호를 선언했을 때만 같은 행 칸의 답이 실린다(`taxIncentiveRentalPayload`). 화면에 없는 옛 값으로 범위를 정하면 ⑧만 막고
 * ⑫(본문 값으로 위 술어를 부른다)는 통과한다. 양도 주택은 호출부가 3호 칸과 합친 보기를 넘기므로 위 술어를 그대로 쓴다.
 */
export function rosterRentalTerminatedTypeInScope(
  h: (TerminatedTypeScopeFacts & { isTaxIncentiveRental?: boolean }) | undefined,
  taxIncentiveSent: boolean,
): boolean {
  if (!h) return false;
  const urbanSent = h.rentalType !== "G" || (taxIncentiveSent && h.isTaxIncentiveRental === true);
  return rentalTerminatedTypeInScope(urbanSent ? h : { ...h, isUrbanLifeHousingApartment: undefined });
}

export const TERMINATED_REGISTRATION_TYPE_REQUIRED_MESSAGE =
  `말소 전 민간임대주택 등록 유형(단기민간임대 · 장기일반민간임대)을 고르세요 — 자동말소 · 사목 특례는 종전 단기민간임대주택 또는 장기일반민간임대주택 중 아파트 매입임대만 받습니다(${RENTAL_2HO_C1.ADDENDA_17482_ART5}).`;
