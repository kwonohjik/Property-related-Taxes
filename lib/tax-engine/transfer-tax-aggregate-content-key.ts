/**
 * 자산 **내용 키** — 목록 순서 · 자산 id와 무관하게 자산을 줄 세울 때 쓴다(원 미만 잔액 · 동순위 후보 집합 · 예정신고 순서 후보).
 * 키 순서를 고정하고 id · 이름 · 카드 묶음 표지는 뺀다. 내용이 완전히 같은 자산끼리는 바꿔도 세액이 같다.
 */
const IDENTITY_KEYS = new Set(["propertyId", "propertyLabel", "orderGroup"]);

export function contentKeyOf(value: unknown): string {
  return JSON.stringify(value, (key, v) => {
    if (IDENTITY_KEYS.has(key)) return undefined;
    if (!v || typeof v !== "object" || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  });
}

export const compareKeys = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** 순서 키를 만들 때 읽는 카드 칸 */
export type OrderCard = {
  transferPrice: number;
  acquisitionPrice: number;
  reductions?: unknown;
  filingPenaltyDetails?: object;
  delayedPaymentDetails?: object;
};

const without = (details: object | undefined, keys: readonly string[]) =>
  details && Object.fromEntries(Object.entries(details).filter(([k]) => !keys.includes(k)));

/**
 * 사용자가 넣은 값만 남긴다 — 다건 route가 2차 계산에서 가산세 입력에 채워 넣는 예정신고 값은 뺀다(1차 · 2차가 같은 순서여야
 * 같은 조합을 고른다). 직접 입력한 미납세액은 두 계산에서 같으므로 남긴다.
 */
function userInputOf(card: OrderCard) {
  const delayed = card.delayedPaymentDetails as { unpaidTaxMode?: string } | undefined;
  return {
    ...card,
    filingPenaltyDetails: without(card.filingPenaltyDetails, ["determinedTax", "reductionAmount", "localPenaltyBasis"]),
    delayedPaymentDetails: without(delayed, ["ruralSurtaxForPenalty", "localPenaltyBasis", ...(delayed?.unpaidTaxMode === "manual" ? [] : ["unpaidTax"])]),
  };
}

/**
 * 함께 양도의 주 자산 카드가 사용자 입력과 무관하게 채우는 칸(또는 함께 양도 자산만 채우는 칸) — 주 자산이 누구냐에 따라 값이 달라진다.
 * 증여자 취득일(이월과세)은 주 자산에는 `carryoverTaxation` 안에만 있다.
 */
const ROLE_DEPENDENT_KEYS = new Set(["acquisitionArea", "acquisitionMethod", "transferType", "donorAcquisitionDate"]);
/** 함께 양도의 주 자산 카드에만 있는 신고 단위 칸 — 일부 카드에만 있으면 함께 양도 묶음이다(다건 항목은 어느 것도 담지 않는다). */
const FILING_UNIT_KEY = "annualBasicDeductionUsed";

/**
 * 물건(카드 묶음)마다의 순서 키 — 목록 위치가 아니라 내용이 정한다. 금액 · 감면을 앞에 두고, 그다음은 **모든 카드에 있는 칸**을 견준다.
 * 함께 양도의 주 자산과 함께 양도 자산은 담는 칸이 달라, 전체 입력만 견주면 같은 두 자산을 맞바꿀 때 순서가 뒤집힌다.
 */
export function pieceOrderKeysOf(pieces: readonly (readonly OrderCard[])[]): string[] {
  const cards = pieces.flat();
  // 값이 `undefined`인 칸은 없는 것으로 본다 — 함께 양도 자산은 안 쓰는 칸을 `undefined`로 싣는다.
  const shared = Object.keys(cards[0] ?? {}).filter((k) => cards.every((c) => (c as Record<string, unknown>)[k] !== undefined));
  // 함께 양도 — 한쪽 자산에만 값이 있는 칸(자본적 지출 등)도 견준다(없으면 null). 모든 카드가 **선언한** 칸만 보므로 주 자산에만 있는
  // 신고 단위 칸은 빠진다. 다건은 항목을 만드는 곳이 하나라 이 단계를 두지 않는다(순서 키가 그대로다).
  const bundled = cards.some((c) => FILING_UNIT_KEY in c) && !cards.every((c) => FILING_UNIT_KEY in c);
  const optional = bundled
    ? Object.keys(cards[0]).filter((k) => !shared.includes(k) && !ROLE_DEPENDENT_KEYS.has(k) && cards.every((c) => k in c))
    : [];
  return pieces.map((piece) => {
    const inputs = piece.map(userInputOf) as Record<string, unknown>[];
    return contentKeyOf([
      piece.map((c) => [c.transferPrice, c.acquisitionPrice, c.reductions]),
      inputs.map((c) => Object.fromEntries(shared.map((k) => [k, c[k]]))),
      ...(bundled ? [inputs.map((c) => Object.fromEntries(optional.map((k) => [k, c[k] ?? null])))] : []),
      inputs,
    ]);
  });
}
