/**
 * §45의3 일감몰아주기 — 별지 제10호의3서식(본표·부표1~5) 재현용 **입력 echo** 타입 (타입 전용 파일).
 * 계획서: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md 부록 A §B-0.
 *
 * 원칙
 * - 엔진 산식·세액에 쓰지 않는다. 결과에 «입력 사실»을 그대로 싣는 echo다(반올림 필드 금지 — 비율은 `{numer, denom}`).
 * - BigInt 금지(JSON 직렬화 불가). 이름은 표시명만(내부 id 금지).
 * - `applied`이고 수증자 ≥ 1·이익 > 0일 때만 `DeemedGiftResult.relatedCorpForm`에 붙는다. 옛 저장 결과에는 없다.
 * - 수혜법인 단위 공통값은 `shared`. 후속 단계(부표1·2·3의 지배주주 후보·간접출자 경로)가 같은 곳에 optional로 늘어난다.
 * - 수증자·출자관계별 값(관계별 배당공제 구성값 등)은 `RcRecipientBreakdown.relations[]`(`RcRelationRow`)에 있다.
 */

import type { RcRecipientBreakdown } from "./types";

/** 수혜법인 단위 공통 echo — 본표 ⑪·⑰ · 부표5 가(③⑥⑦)·나(⑩⑪) */
export interface RcFormShared {
  /** 본표 ⑪ 법인구분 — small=중소 · medium=중견 · large=일반/상호(엔진은 둘을 구분하지 않는다) */
  enterpriseSize: "small" | "medium" | "large";
  /** 부표5 나 ⑩ 수혜법인 매출액(총매출) */
  totalSales: number;
  /** 부표5 나 ⑪ 특수관계법인 매출액 — 특수관계법인(`isRelated`) 매출 합계 */
  relatedSales: number;
  /** 부표5 가 ③ 세무조정 후 영업손익 */
  preTaxAdjOperatingIncome: number;
  /** 부표5 가 ⑦ 각 사업연도 소득금액 */
  taxableIncome: number;
  /** 부표5 가 ⑥ 차감후세액(법인세 순세액) */
  corporateTaxNet: number;
  /** 부표5 마 ㉖ — 수혜법인 사업연도 말일 배당가능이익(미입력이면 없음) */
  distributableProfit?: number;
  /** 본표 ⑰ 증여일 = 사업연도 종료일(미입력이면 없음 → 서식 빈칸 + 안내) */
  fiscalYearEndDate?: string;
}

export interface RcFormEcho {
  shared: RcFormShared;
}

/**
 * 증여세 마법사로 이관하는 **수증자 1명 슬림 사본** — `EstateItem.relatedCorpForm`(표시 전용)이 싣는다.
 * `DeemedGiftResult`에서 별지 제10호의3 파생 헬퍼(`deriveRcBesshi`)가 읽는 두 필드만 같은 이름으로 둔다
 * (`recipientBreakdown`은 선택 수증자 1명뿐 — 그래서 `deriveRcBesshi(slim, 0)`이 그대로 동작한다).
 */
export interface RcFormSlim {
  relatedCorpForm: RcFormEcho;
  recipientBreakdown: RcRecipientBreakdown[];
}
