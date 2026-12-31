/**
 * 1세대 1주택자로 보는 특례주택의 유형 — 종합부동산세법 §8④(2027 귀속부터 §8⑤)와 조세특례제한법 의제 2종
 */

/** 조세특례제한법의 1세대 1주택 의제 — 요건·효과는 `comprehensive-special-act-house.ts` */
export type SpecialActHouseType =
  | "population_decline_71_2" // §71의2② 인구감소지역(등)주택
  | "unsold_98_9"; // §98의9② 수도권 밖 준공후미분양주택

/**
 * §8④ 1세대1주택자 의제 특례 유형 (per-property 지정)
 *
 * - none:                  특례 없음 (기본)
 * - appurtenant_land_only: §8④1호 — 다른 주택의 부속토지(건물·토지 소유자 상이). 신청 불요.
 *                          ★ 세율 주택 수에는 포함 (시행령 §4의3③3호 다목은 "무허가·무권원 부속토지" 전용 — R-8)
 * - temporary_two_house:   §8④2호 — 일시적 2주택 (신규주택 취득 3년 이내, 령 §4의2①). §4의3③3호 라목 주택 수 제외(의제 성립 시).
 * - inherited_house:       §8④3호 — 상속주택 (5년 미경과·지분 40%·지분공시 6억/3억 중 하나, 령 §4의2②).
 *                          §4의3③3호 나목 주택 수 제외(의제 성립 무관 — 전제 없음).
 * - regional_low_price:    §8④4호 — 지방 저가주택 (공시 4억 이하 + 수도권·광역시·세종 외 소재, 령 §4의2③).
 *                          §4의3③3호 마목 주택 수 제외(의제 성립 시).
 * - SpecialActHouseType:   조세특례제한법 의제. 세율 주택 수에서는 빠지지 않는다(바목 제외는 `rateCountExclusionType`으로 따로 지정).
 */
export type Section8Para4Type =
  | "none"
  | "appurtenant_land_only"
  | "temporary_two_house"
  | "inherited_house"
  | "regional_low_price"
  | SpecialActHouseType;
