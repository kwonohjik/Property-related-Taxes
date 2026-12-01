/**
 * 증여이익(§35 저가양수·고가양도) 이력 → 양도세·주식 양도세 «특수관계인 가격 조정» prefill 후보 선별 (PR-8)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.6 · Q-5 · V-29
 * 패턴: skill `history-lookup-modal` (mediator + 순수 필터 + Dialog + 출처 메타 + 수정 시 배지 제거)
 *
 * ## 무엇을 채우나 (prefill만)
 * 시가 · 상대방 유형 · 정당한 사유. **증여재산가액·거래대가는 승계하지 않는다** — 그 값은 양도세 쪽 거래대가·시가가
 * 바뀌면 stale이 되므로 엔진이 항상 다시 계산한다(계획서 §4.6). 거래대가·증여이익은 후보 카드에 참고로만 보인다.
 *
 * ## 후보 조건 (V-29 실측 — `DeemedGiftCalculator`는 폼 전체(`DeemedFormState`)를 `inputData`로, 엔진 결과를 `resultData`로 저장한다)
 * | 조건 | 결과 | 사유 |
 * |---|---|---|
 * | `taxType !== "gift_deemed"` | 제외(조용히) | — |
 * | `inputData.type`·`resultData.type`이 `bargain_transfer`가 아님(다른 의제 유형·결과 없음) | 제외(조용히) | — |
 * | `bargType`이 요청 방향과 다름 | 제외 + 건수 고지 | `other_direction` |
 * | `bargExcluded === true`(§35③ 과세제외 거래) | 제외 + 고지 | `excluded_transaction` |
 * | 시가가 0 이하·숫자 아님·15자리 초과, 특수관계 여부(비특수관계면 정당한 사유)가 boolean이 아님 | 제외 + 고지 | `invalid_input` |
 *
 * 방향: 양도측(`sale`) = 고가양도 · 취득측(`purchase`) = 저가양수 — 증여이익 계산기 `bargType`과 같은 말이다.
 *
 * ## 한계(고지로 알린다)
 * - 증여이익 계산기는 «특수관계인 간 거래» 여부만 묻는다 — 상대방이 법인인지 구분하지 않으므로 특수관계는
 *   `related_person`(개인)으로 채운다. 법인이면 사용자가 바꾼다.
 * - 정당한 사유는 비특수관계인(`bargRelated === false`)일 때만 의미가 있어 그때만 채운다.
 */
import type { CalculationRecord } from "@/lib/storage/types";
import type { DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { parseAmount } from "./number-parse";

export type BargainGiftSide = "sale" | "purchase";

/** `DeemedFormState` 필드명 — 이름이 바뀌면 컴파일이 깨져 이력 해석이 조용히 어긋나지 않는다(V-29) */
const F = {
  type: "type",
  marketValue: "bargMarketValue",
  price: "bargPrice",
  related: "bargRelated",
  direction: "bargType",
  justifiable: "bargJustifiable",
  excluded: "bargExcluded",
  giftDate: "giftDate",
} as const satisfies Record<string, keyof DeemedFormState>;

/** 자동 채움한 출처 — 폼에는 메타로만 남고 엔진·API로 가지 않는다(④가 키를 골라 싣는다) */
export interface BargainGiftHistorySource {
  /** 출처 `CalculationRecord.id` */
  id: string;
  /** 배지에 보이는 이력 제목 */
  title: string;
}

export interface BargainGiftCandidate {
  calculationId: string;
  title: string;
  createdAt: string;
  /** 증여일(없으면 null) — 모달 카드에 «증여일»로 표시 */
  giftDate: string | null;
  side: BargainGiftSide;
  /** 시가(원, 양의 정수) */
  marketValue: number;
  /** 거래대가(원) — 참고 표시용, 채우지 않는다 */
  transactionPrice: number;
  /** 특수관계인 간 거래였는가 */
  isRelatedParty: boolean;
  /** 비특수관계인일 때만 의미 — 정당한 사유 여부 */
  hasJustifiableReason: boolean;
  /** 그 계산의 증여재산가액(원) — 참고 표시용, 채우지 않는다 */
  deemedGiftValue: number;
  /** 그 계산에서 증여세 과세요건이 충족됐는가 */
  applied: boolean;
}

export type BargainGiftWarningReason = "other_direction" | "excluded_transaction" | "invalid_input";

export interface BargainGiftWarning {
  reason: BargainGiftWarningReason;
  count: number;
}

export interface BargainGiftLookupResult {
  candidates: BargainGiftCandidate[];
  warnings: BargainGiftWarning[];
}

/** 모달 문구 정본 — 사유별 한 줄(건수는 앞에 붙는다) */
export const BARGAIN_GIFT_WARNING_TEXT: Record<BargainGiftWarningReason, string> = {
  other_direction: "반대 방향(고가양도 ↔ 저가양수) 이력은 제외했습니다",
  excluded_transaction: "상속세 및 증여세법 §35③ 과세제외 거래로 저장된 이력은 제외했습니다",
  invalid_input: "시가·특수관계 여부를 읽을 수 없는 이력은 제외했습니다",
};

const MAX_DIGITS = 15; // CurrencyInput 상한과 같다(API 안전 정수 범위)

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * 후보 선별 — 순수 함수(네트워크·저장 없음). 손상 레코드는 던지지 않고 제외한다.
 * 의뢰인 격리는 호출처(`calculationRepository.list({ clientId })`)가 맡는다 — `GiftResaleHistoryModal`과 같은 규약.
 */
export function filterBargainGiftCandidates(
  records: readonly CalculationRecord[],
  side: BargainGiftSide,
): BargainGiftLookupResult {
  const candidates: BargainGiftCandidate[] = [];
  const counts: Record<BargainGiftWarningReason, number> = { other_direction: 0, excluded_transaction: 0, invalid_input: 0 };

  for (const r of records) {
    if (r.taxType !== "gift_deemed") continue;
    const input = r.inputData;
    const result = r.resultData;
    if (input === null || typeof input !== "object" || result === null || typeof result !== "object") continue;
    if (input[F.type] !== "bargain_transfer" || result.type !== "bargain_transfer") continue;

    if (input[F.direction] !== side) {
      counts.other_direction += 1;
      continue;
    }
    if (input[F.excluded] === true) {
      counts.excluded_transaction += 1;
      continue;
    }
    const digits = str(input[F.marketValue]).replace(/,/g, "");
    const marketValue = parseAmount(digits);
    const related = input[F.related];
    const justifiable = input[F.justifiable];
    if (
      !/^\d+$/.test(digits) ||
      marketValue <= 0 ||
      digits.replace(/^0+/, "").length > MAX_DIGITS ||
      typeof related !== "boolean" ||
      (related === false && typeof justifiable !== "boolean")
    ) {
      counts.invalid_input += 1;
      continue;
    }

    const gift = result.deemedGiftValue;
    candidates.push({
      calculationId: r.id,
      title: r.title,
      createdAt: r.createdAt,
      giftDate: str(input[F.giftDate]) || null,
      side,
      marketValue,
      transactionPrice: parseAmount(str(input[F.price])),
      isRelatedParty: related,
      hasJustifiableReason: justifiable === true,
      deemedGiftValue: typeof gift === "number" && Number.isFinite(gift) ? gift : 0,
      applied: result.applied === true,
    });
  }

  candidates.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const warnings = (Object.keys(counts) as BargainGiftWarningReason[])
    .filter((k) => counts[k] > 0)
    .map((reason) => ({ reason, count: counts[reason] }));
  return { candidates, warnings };
}

/** 폼에 채울 값 — 부동산(`rp*`)·주식(`transfer*`/`acq*`) 폼이 각자 이름으로 옮긴다 */
export interface RelatedPartyPrefill {
  counterparty: "related_person" | "unrelated";
  /** 원 단위 정수 문자열(콤마 없음) — CurrencyInput 값과 같은 모양 */
  marketValue: string;
  /** 비특수관계인(`unrelated`)일 때만 값이 있다 — 특수관계인이면 undefined(기존 칸을 건드리지 않는다) */
  justifiableReason?: "none" | "exists";
  source: BargainGiftHistorySource;
}

export function candidateToRelatedPartyPrefill(c: BargainGiftCandidate): RelatedPartyPrefill {
  const source = { id: c.calculationId, title: c.title };
  return c.isRelatedParty
    ? { counterparty: "related_person", marketValue: String(c.marketValue), source }
    : {
        counterparty: "unrelated",
        marketValue: String(c.marketValue),
        justifiableReason: c.hasJustifiableReason ? "exists" : "none",
        source,
      };
}

/** ③ normalize — sessionStorage·이력에서 온 출처 메타가 `{id,title}` 문자열 쌍이 아니면 버린다 */
export function normalizeBargainGiftHistorySource(v: unknown): BargainGiftHistorySource | undefined {
  if (v === null || typeof v !== "object") return undefined;
  const { id, title } = v as Record<string, unknown>;
  return typeof id === "string" && id !== "" && typeof title === "string" ? { id, title } : undefined;
}
