/** §42 재산사용·용역제공 — 영 §32①1호 가목(무상담보 금전 차입) 화면 술어. ⑤ 위젯·④ API 변환·⑧ validate가 같은 술어를 쓴다 */
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";

/** 무상(§32①1호)이면서 가목(무상담보 차입)을 고른 경우 — 그 밖의 값(옛 저장본의 undefined 포함)은 나목(시가 상당액) */
export function psuIsCollateral(form: Pick<DeemedFormState, "psuSubType" | "psuFreeKind">): boolean {
  return form.psuSubType === "free_use" && form.psuFreeKind === "collateral";
}

/** §42①1호 괄호 — 재산에서 금전·부동산은 제외(집행기준 42-32-1 각주). 그 거래가 갈 곳을 함께 알린다 */
export const PSU_NOTICE_SCOPE =
  "이 유형의 «재산»에는 금전과 부동산이 포함되지 않습니다(§42①1호 괄호) — 부동산 무상사용·무상담보는 «부동산 무상사용»(§37), 금전의 무상·저리 대출은 «금전 무상대출»(§41의4) 유형에서 계산하세요.";

/** §42② — 사용·제공기간이 없거나 1년 이상일 때의 기간 의제(집행기준 42-0-2). 이 화면이 하는 일과 안 하는 일을 구분해 알린다 */
export const PSU_NOTICE_PERIOD =
  "사용·제공기간이 정해지지 않았으면 1년으로 보고, 1년 이상이면 1년이 되는 날의 다음 날에 매년 새로 사용·제공한 것으로 봅니다(§42②). 이 화면은 위 증여일 한 번분의 이익만 계산하며, 다음 해분은 그 해 증여일로 따로 계산합니다.";
