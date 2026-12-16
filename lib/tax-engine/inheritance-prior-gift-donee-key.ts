/**
 * 상속세 사전증여 — 같은 수증자를 가리는 묶음 키 (엔진·화면 단일 소스, 사용자 결정 2026-12-16)
 *
 * 상증법 §53은 「수증자가 그 증여를 받기 전 10년 이내에 공제받은 금액」을 합해 한도를 넘으면 공제하지 않는다 — 같은 수증자끼리 통산한다.
 * 수증자(doneeId)를 고른 행은 그 id로 묶는다. 고르지 않은 행(상속인 목록에 없는 수증자 등)은 사용자가 적은 「수증자 이름」
 * (manualDoneeName)이 같은 행끼리 묶는다 — 이름이 없으면 묶지 않는다(자동 추정 없음 · 2개 이상이면 ⑧·⑫가 이름을 요구한다).
 *
 * 계약: 묶을 수 없으면 undefined를 돌려준다. 호출처가 `?? 회차별 키`를 붙여 그 행을 단건으로 다룬다.
 * 범위: §53·§53의2 통산만. 영리법인(§3의2② — 다른 경로)·조특법 특례 행(§30의5·§30의6 공제)은 이름으로 묶지 않는다.
 * 키 접두사 `__name_`은 상속인 id(`heir-…`) 형식과 겹치지 않는다.
 */
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

/** 이름 비교용 정규화 — 유니코드 NFC + 공백 전부 제거(「홍 길동」·「홍길동 」을 같은 사람으로). 빈 값이면 undefined. 대소문자는 구분한다 */
export function normalizeManualDoneeName(name: string | undefined): string | undefined {
  const n = name?.normalize("NFC").replace(/\s+/g, "");
  return n ? n : undefined;
}

/** 수증자 미선택 자연인 일반 행 — 이름 칸이 쓰이는 행 */
export function isManualGeneralPriorGift(
  g: Pick<PriorGift, "doneeId" | "beneficiaryType" | "specialTreatmentType">,
): boolean {
  return !g.doneeId && g.beneficiaryType !== "corporate" && !g.specialTreatmentType;
}

/** 같은 수증자 묶음 키 — doneeId, 없으면 수동 일반 행의 이름 키, 둘 다 없으면 undefined(호출처가 회차별 키) */
export function priorGiftDoneeKey(
  g: Pick<PriorGift, "doneeId" | "beneficiaryType" | "specialTreatmentType" | "manualDoneeName">,
): string | undefined {
  if (g.doneeId) return g.doneeId;
  if (!isManualGeneralPriorGift(g)) return undefined;
  const n = normalizeManualDoneeName(g.manualDoneeName);
  return n ? `__name_${n}__` : undefined;
}
