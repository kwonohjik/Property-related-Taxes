/**
 * 다건 합산(/multi) 미지원 모드 안내 — ⑧(`multi-transfer-tax-validate.ts`)과 ⑫(`lib/api/transfer-tax-schema.ts`)가
 * **같은 문구**를 쓰도록 모은 곳. 서버 스키마가 import하므로 이 파일은 **의존성이 없어야** 한다
 * (validate 파일은 클라이언트 컴포넌트·스토어를 끌고 온다).
 */

/**
 * 배우자등 이월과세(§97의2) — 자산 단위 사건·채무 인수분·토지·건물 파트 이월과세 모두 다건도 계산한다
 * (계획서 `docs/00-pm/multi-carryover-bg-gb-shares.plan.md` 트랙 CO·CO-DEBT·CO-PART).
 */
/**
 * 파트 이월과세(토지만·건물만·증여자 분리) 고지(Q-4 b) — 엔진(STEP 0.476)은 파트 A/B를 **그 자산의 결정세액**으로 정한다. 연간 합산의 다른 이월과세는
 * 그 해 전체 결정세액으로 비교한다(§97의2②3호 「양도소득 결정세액」 = §92③2호 · 기본공제는 인별·과세기간). 다른 자산과 함께 신고할 때만 싣는다.
 */
export const MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE =
  "확인 필요: 토지·건물을 나눈 이월과세(소득세법 §97의2)는 그 자산의 결정세액만으로 적용 여부(§97의2 ② 3호)를 비교했습니다. 이 신고의 다른 이월과세는 그 해 전체 결정세액으로 비교하므로, 함께 신고한 자산에 따라 결론이 달라질 수 있습니다.";
/**
 * F-12 — 합산 경로가 처리하지 못하는 서브객체 모드. ⑧(`validateMultiSupportedMode`)은 화면 폼으로,
 * ⑫(`transfer-tax-schema-multi-refines.ts`)는 API 본문으로 같은 모드를 막는다.
 */
/** API 전용 — 연간 합산 자산은 각자 다른 증여다. 물건·증여계약 전체 §159 명세는 단건(축 B·함께 양도)에서만 받는다(트랙 BG). */
export const MULTI_BURDENED_GIFT_WHOLE_UNSUPPORTED_MESSAGE =
  "부담부증여 물건 전체 명세(지분 묶음·함께 양도)는 단건 계산기에서만 지원됩니다.";
/** API 전용 — 화면(④)은 재개발·입주권 건에 §166 입력을 늘 싣는다. 자산 종류만 보내면 일반 양도로 계산되므로 거부한다(G2-2). */
export const MULTI_REDEVELOPMENT_INPUT_REQUIRED_MESSAGE =
  "재개발·재건축 완공주택과 원조합원 입주권은 재개발 입력(소득세법 시행령 §166 — 관리처분계획 인가일·권리가액 등)이 필요합니다.";
/** API 전용 — 화면(④)은 겸용주택 건에 자산 종류와 겸용 입력을 늘 함께 싣는다. 한쪽만 오면 일반 주택으로 계산되므로 거부한다. */
export const MULTI_MIXED_USE_INPUT_REQUIRED_MESSAGE = "겸용주택은 자산 종류와 겸용주택 입력(면적·기준시가 등)을 함께 보내야 합니다.";
/** API 전용 — 일반건물은 토지·건물 카드로 펼쳐져 의제 취득가액이 카드마다 덮인다. 화면은 일반건물에 가업상속공제 칸을 띄우지 않고 ④도 싣지 않는다(`transfer-fb-gate.ts`). */
export const MULTI_GB_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE = "일반건물은 가업상속공제 의제취득가액(소득세법 §97의2 ④)을 지원하지 않습니다.";
export const MULTI_COMPANION_UNSUPPORTED_MESSAGE = "한 건 내 다자산 일괄양도는 단건 계산기에서만 지원됩니다.";
/** API 전용 — 비거주자 사실은 1세대1주택 판정 메뉴만 받는다(화면은 계산기로 넘기지 않는다). */
export const MULTI_NON_HOUSING_USE_UNSUPPORTED_MESSAGE = "주택 외 용도 사용 기간은 1세대1주택 비과세 판정 메뉴에서만 지원됩니다.";
export const MULTI_NON_RESIDENT_UNSUPPORTED_MESSAGE = "비거주자 입력은 1세대1주택 비과세 판정 메뉴에서만 지원됩니다.";
export const MULTI_DEMOLISHED_UNSUPPORTED_MESSAGE = "잔금 전 멸실 특약 입력은 1세대1주택 비과세 판정 메뉴에서만 지원됩니다.";
export const MULTI_USAGE_CHANGED_UNSUPPORTED_MESSAGE = "잔금 전 용도변경 특약 입력은 1세대1주택 비과세 판정 메뉴에서만 지원됩니다.";
/**
 * NH-72(Q-16) — 신축주택 감면(조특법 §99·§99의3)은 **2016.1.1. 이후 양도분만** 다건 합산이 단건과 같은 세액을 낸다.
 * 미분양주택 감면(§98·§98의2~§98의8·§99의2)은 막지 않는다 — 연간 합산도 단건과 같은 세액이다(anchor `multi-unsold-98-series`).
 * 2016.1.1. 전 양도분은 단건과 합산의 세액이 갈릴 수 있어(리뷰 NH-72: −8,602,567) 계속 막는다.
 * ⑧(`multi-transfer-tax-validate.ts`)과 ⑫(`transfer-tax-schema-multi-refines.ts`)가 같은 술어를 쓴다.
 */
export const MULTI_NEW_HOUSING_ERA_START = "2016-01-01";
export const MULTI_NEW_HOUSING_PRE_2016_UNSUPPORTED_MESSAGE =
  "신축주택 감면(조특법 §99·§99의3)은 양도일이 2016.1.1. 이후인 건만 합산 계산을 지원합니다. " +
  "2016.1.1. 전 양도분은 단건 계산기에서 계산하세요.";

/** 다건에서 막는 신축주택 감면인가 — §99·§99의3이고 양도일(`YYYY-MM-DD`)이 2016.1.1. 전. 양도일이 비었거나 형식이 다르면 막는다(보수적). */
export function isMultiBlockedNewHousingReduction(type: string, transferDate: unknown): boolean {
  if (type !== "new_99" && type !== "new_99_3") return false;
  if (typeof transferDate !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(transferDate)) return true;
  return transferDate.slice(0, 10) < MULTI_NEW_HOUSING_ERA_START;
}
