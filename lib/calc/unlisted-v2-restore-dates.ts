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
 * 범위: 타입이 `Date`(또는 `Date[]`)만 허용하는 필드. `Date | string`(예: `section53_8_2.saleContractDate`)은 문자열이 이미
 * 타입 계약 안이라(화면·엔진 게이트가 문자열을 받는다) 목록에 들지 않는다.
 */

import { toOptionalDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

type Elem<T> = T extends readonly (infer E)[] ? E : T;

/** 유니언이면 멤버마다 키를 모은다 — 일부 변형에만 있는 Date 필드도 놓치지 않는다. */
type KeysOfUnion<T> = T extends unknown ? keyof T : never;

/** 키 K가 있는 유니언 멤버들의 값 타입 */
type ValueAt<T, K extends PropertyKey> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;

/** 값 타입이 `Date`뿐인가 — 비분배 조건이라 `Date | string`은 false. `never`(값 없는 칸)도 false. */
type IsDateOnly<V> = [V] extends [never] ? false : [V] extends [Date] ? true : false;

/** 하위(배열이면 요소)에 Date 전용 값이 있는가 — `Date | string`·원시 타입은 거른다. */
type HasDateDeep<T> = IsDateOnly<T> extends true
  ? true
  : [T] extends [object]
    ? true extends { [K in KeysOfUnion<T>]-?: HasDateDeep<Elem<NonNullable<ValueAt<T, K>>>> }[KeysOfUnion<T>]
      ? true
      : false
    : false;

/** Date 전용 필드(`Date`·`Date[]`)이거나 그런 필드를 안에 둔 객체·배열 키 */
type DateKeys<T> = {
  [K in KeysOfUnion<T>]-?: HasDateDeep<Elem<NonNullable<ValueAt<T, K>>>> extends true ? K : never;
}[KeysOfUnion<T>];

/**
 * T의 Date 전용 필드·컨테이너를 **전부 필수 키**로 요구하는 명세.
 * `Date`와 `Date[]`는 «"date"», 객체·객체 배열은 하위 명세. 유니언 객체는 멤버별 키를 합쳐 본다.
 */
export type DateFieldSpec<T> = {
  [K in DateKeys<T>]-?: IsDateOnly<Elem<NonNullable<ValueAt<T, K>>>> extends true
    ? "date"
    : DateFieldSpec<Elem<NonNullable<ValueAt<T, K>>>>;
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

export type Spec = "date" | { readonly [key: string]: Spec };

/** 배열은 요소마다(`Date[]`도 같은 "date" 명세). 문자열만 Date로 되돌린다(빈·잘못된 문자열은 undefined — ⑧이 미입력으로 막는다). Date·null·undefined는 그대로. */
export function reviveBySpec(value: unknown, spec: Spec): unknown {
  if (Array.isArray(value)) return value.map((v) => reviveBySpec(v, spec));
  if (spec === "date") return typeof value === "string" ? toOptionalDate(value) : value;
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
