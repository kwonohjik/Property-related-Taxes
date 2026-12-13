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
import type { Sec18ClassificationItem } from "./related-corp-sec14-types";

/** 비율 echo — 안전정수 범위의 정확 분수. 범위를 넘으면 그 필드를 생략한다(근사 금지) */
export type RcRatio = { numer: number; denom: number };

/** 부표1 ㉠·다 후보 1명 — 수혜법인 직접 주주 전원(입력 순서). 법인주주는 간접·수증자 칸이 없다 */
export interface RcControllerCandidate {
  /** 입력 행 id — join 전용. **화면·PDF에 그리지 않는다** */
  key: string;
  /** 표시명 — `name.trim() || "지배주주등"` */
  name: string;
  isCorporate: boolean;
  /** 엔진 입력의 관계(self=지배주주 후보 · relative=친족 · other) — «최대주주등 포함»이 아니다 */
  relationRaw: "self" | "relative" | "other";
  /** ⑨·⑳ 직접지분율 */
  direct: RcRatio;
  /** ㉡ ⑯ — 개인만. ruling 모드(⑱ 불문 모든 간접출자관계) 합 = 영 §34의3② · 지배주주(㉢) 판정용 */
  rulingIndirect?: RcRatio;
  /** 다 ㉑ — 지배주주·친족(self/relative)만. recipient 모드(⑱ 간접출자법인만) 합 — 수증자 판정과 같은 값 */
  recipientIndirect?: RcRatio;
  /** 다 ㉒ = 직접 + recipient 간접(self/relative만) */
  total?: RcRatio;
  /** 다 ㉓ — 엔진 수증자 술어(`recipients` 필터)의 결과 그대로. self/relative가 아니면 false */
  isDonee: boolean;
  /** ⑩ 최대주주 ○ — 직접지분율이 가장 큰 주주(동률이면 전부) */
  isMax: boolean;
}

/** 영 §34의3①(지배주주) 판정 경로 — 1호(최고 직접보유자가 개인) · 2호(법인) · 동률 · 판정 대상 없음 */
export type RcControllerRoute = "clause1" | "clause2" | "tie" | "none";

export interface RcControllerEcho {
  candidates: RcControllerCandidate[];
  /** `DeemedGiftResult.rulingShareholder`와 같은 값(동률이면 판정 불가 문구) */
  statutoryName: string;
  /** 판정된 개인의 `key`(동률·대상 없음이면 없음) */
  statutoryKey?: string;
  statutoryRoute: RcControllerRoute;
}

/** 소유 그래프 노드 1개 = `intermediaryCorps[i]`(인덱스가 `sec18Classification[i]`와 같다) */
export interface RcGraphNodeEcho {
  /** 이 법인인 법인주주의 입력 행 id(`RcShareholder.id`) — 부표1 후보(`RcControllerCandidate.key`)와의 join 전용. **렌더 금지** */
  key: string;
  /** 법인 표시명 */
  name: string;
  /** 수혜법인에 대한 직접 지분 — 상위 전용 법인(지분 0)이면 없음 */
  stake?: RcRatio;
  /** 이 법인을 보유한 개인 */
  owners: { key: string; name: string; relationRaw: "self" | "relative" | "other"; ratio: RcRatio }[];
  /** 이 법인을 보유한 상위 법인(노드 인덱스) — 가리키는 법인이 목록에 없으면 제외 */
  corpOwners: { nodeIndex: number; ratio: RcRatio }[];
}

/** 부표2·3 재료 — 간접출자법인 소유 그래프 + recipient 모드 경로 합(㉓㉔㉕ 엔진 값) */
export interface RcOwnershipEcho {
  nodes: RcGraphNodeEcho[];
  /** 지배주주·친족(self/relative) 1명 × 수혜법인에 직접 출자한 법인(`nodeIndex`) 1곳의 recipient 모드 경로 합 — 합이 0이면 행 없음 */
  recipientSums: { personKey: string; nodeIndex: number; ratio?: RcRatio }[];
}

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
  /** 부표1 나·다 — 지배주주 판정 후보(주주 전원)와 영 §34의3① 판정 결과 */
  controller?: RcControllerEcho;
  /** 부표2·3 — 간접출자법인이 없으면 없음 */
  ownership?: RcOwnershipEcho;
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
  /** 부표3 ⑲~㉒ — `relatedCorpForm.shared.ownership.nodes`와 같은 인덱스. 옛 슬림에는 없다 */
  sec18Classification?: Sec18ClassificationItem[];
}
