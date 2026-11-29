/**
 * 비상장주식 V2 입력의 Date 필드 복원 — JSON 왕복(sessionStorage·이력 재개) 뒤 단일 헬퍼 (U-07·U-08)
 *
 * JSON.stringify → JSON.parse를 거치면 V2 안의 Date가 ISO 문자열로 돌아온다. 화면 칸(CorporateInfoSection·
 * PreIpoListingToggle·FiscalYearAdjustmentTable 등)은 Date를 기대하고 `getTime()`·`getUTCFullYear()`를 바로
 * 부르므로, 복원 경로는 모두 이 헬퍼로 로드 시점에 되돌린다.
 *
 * 필드 목록은 `UNLISTED_V2_DATE_FIELDS` 한 곳이다. 그 상수는 `satisfies DateFieldSpec<UnlistedStockValuationInput>`
 * 로 타입에서 뽑은 «Date 전용 필드»(중첩 포함) 전부를 **필수 키**로 요구한다 — V2 타입에 Date 필드가 추가되면
 * 이 상수가 tsc 오류를 내고, 헬퍼는 상수를 그대로 순회하므로 목록에 넣는 것만으로 복원된다.
 *
 * 범위: 타입이 `Date`만 허용하는 필드. `Date | string`(예: `section53_8_2.saleContractDate`)은 문자열이 이미
 * 타입 계약 안이라(화면·엔진 게이트가 문자열을 받는다) 목록에 들지 않는다.
 */

import { toOptionalDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Elem<T> = T extends readonly (infer E)[] ? E : T;

/** 값 타입이 `Date`만인(undefined 제외) 키. `Date | string`은 들지 않는다. */
type DateOnlyKeys<T> = {
  [K in keyof T]-?: [NonNullable<T[K]>] extends [Date] ? K : never;
}[keyof T];

/** 하위(배열이면 요소)에 Date 전용 필드가 있는가 — 비분배 조건으로 `Date | string`·원시 타입을 거른다. */
type HasDateDeep<T> = [T] extends [Date]
  ? true
  : [T] extends [object]
    ? true extends { [K in keyof T]-?: HasDateDeep<Elem<NonNullable<T[K]>>> }[keyof T]
      ? true
      : false
    : false;

/** Date 전용 필드가 안에 있는 객체·배열 키 */
type DateContainerKeys<T> = {
  [K in keyof T]-?: [NonNullable<T[K]>] extends [Date]
    ? never
    : HasDateDeep<Elem<NonNullable<T[K]>>> extends true
      ? K
      : never;
}[keyof T];

/** T의 Date 전용 필드·컨테이너를 **전부 필수 키**로 요구하는 명세 */
export type DateFieldSpec<T> = {
  [K in DateOnlyKeys<T> | DateContainerKeys<T>]-?: [NonNullable<T[K]>] extends [Date]
    ? "date"
    : DateFieldSpec<Elem<NonNullable<T[K]>>>;
};

/** V2 Date 필드 목록 — 단일 소스. 빠지면 `satisfies`가 «Property … is missing»으로 막는다. */
export const UNLISTED_V2_DATE_FIELDS = {
  businessStartDate: "date",
  evaluationDate: "date",
  fiscalYears: { fiscalYearEndDate: "date", fiscalYearStartDate: "date" },
  capitalChanges: { changeDate: "date" },
  preIpoListing: { securitiesFilingDate: "date", listingDate: "date" },
  mergerContext: {
    mergerRegistrationDate: "date",
    acquirer: { startDate: "date", endDate: "date" },
    targetFiscalYears: { startDate: "date", endDate: "date" },
  },
} as const satisfies DateFieldSpec<UnlistedStockValuationInput>;

type Spec = "date" | { readonly [key: string]: Spec };

/** 문자열만 Date로 되돌린다(빈·잘못된 문자열은 undefined — ⑧이 미입력으로 막는다). Date·null·undefined는 그대로. */
function reviveBySpec(value: unknown, spec: Spec): unknown {
  if (spec === "date") return typeof value === "string" ? toOptionalDate(value) : value;
  if (Array.isArray(value)) return value.map((v) => reviveBySpec(v, spec));
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const [key, sub] of Object.entries(spec)) {
    if (key in out) out[key] = reviveBySpec(out[key], sub);
  }
  return out;
}

/** V2 입력 하나의 Date 필드 복원 (원본 불변) */
export function reviveUnlistedV2Dates(v2: UnlistedStockValuationInput): UnlistedStockValuationInput {
  return reviveBySpec(v2, UNLISTED_V2_DATE_FIELDS) as UnlistedStockValuationInput;
}

/** EstateItem의 `unlistedStockValuationV2` Date 복원 — V2가 없으면 같은 항목을 돌려준다. */
export function reviveEstateItemUnlistedV2Dates(item: EstateItem): EstateItem {
  const v2 = item.unlistedStockValuationV2;
  return v2 ? { ...item, unlistedStockValuationV2: reviveUnlistedV2Dates(v2) } : item;
}
