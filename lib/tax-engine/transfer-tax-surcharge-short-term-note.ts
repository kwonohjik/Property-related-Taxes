/**
 * 다주택 중과 주택의 보유 2년 미만 비교(소득세법 §104⑦ 후단 · 2027.1.1. 이후 양도는 §104⑨) — 산출세액 산식·신고서 주석 문구.
 *
 * 두 세액 중 큰 쪽을 산출세액으로 한다. 어느 쪽이 이겼는지 결과에 적는다.
 * - SR1225-131 중과세율이 이기면 「보유기간 2년 미만 특례세율 적용」이라고 적지 않는다.
 * - SR1225-134 단기세율이 이기면 중과세율과 비교했다는 설명을 덧붙인다.
 * 숫자는 적어 두지 않는다 — 비교에 쓴 단기세율(1년 미만 70% 등)과 가산율(2주택 20%p · 옛 양도일 10%p · §104⑧ 완화 값)로 만든다.
 */
import { shortTermCompareCitation } from "./multi-house-surcharge-rate-facts";

const pct = (r: number) => `${Math.round(r * 100)}%`;
const pctPoint = (r: number) => `${Math.round(r * 100)}%p`;

/** 중과세율로 계산한 세액이 단기세율 세액보다 커서 중과세율을 적용한 경우 — 단기 문구를 대신한다. */
export function surchargeWinsShortTermNote(shortTermRate: number, transferDate: Date): string {
  return `단기세율 ${pct(shortTermRate)}로 계산한 세액보다 커서 중과세율 적용(${shortTermCompareCitation(transferDate)})`;
}

/** 단기세율 세액이 중과세율 세액 이상이라 단기세율을 적용한 경우 — 기존 단기 문구 뒤에 붙인다. 같으면 「같아」라고 적는다. */
export function shortTermWinsOverSurchargeNote(additionalRate: number, tie: boolean, transferDate: Date): string {
  const compare = tie ? "과 같아" : "보다 커서";
  return ` — 중과세율(기본세율+${pctPoint(additionalRate)})로 계산한 세액${compare} 단기세율 적용(${shortTermCompareCitation(transferDate)})`;
}
