/**
 * SR1225-58 — 위기 취득 주택의 개인지방소득세 병기(사용자 결정 Q-35 (가)).
 *
 * 소득세는 소득세법 부칙(2008.12.26.) 제14조①(기획재정부 재산세제과-1422)로 다주택 중과 가산율을 적용하지 않고, 지방소득세도 같은 판정으로 계산한다
 * (`data/local-surcharge-rate-history.ts`). 그런데 지방세법 부칙(2014.3.24.) 제6조는 이 특례를 §103의3①8호 · 9호 자산에만 두고 ⑩의 주택에는 두지 않았다.
 * 계산은 그대로 두고, 같은 계산을 지방세법 §103의3⑩(완화 대상으로 답한 주택은 ⑪) 가산율로 한 번 더 돌려 **지방소득세만** 가져와 다르면 고지에 병기한다.
 *
 * - 방아쇠는 결과의 `rateSurchargeStatutoryExcluded`가 아니다 — 재개발 완공 아파트 · 명부 없는 겸용 결과에는 그 값이 없다(계획서 E §3.2).
 *   입력 어딘가(취득일 · 토지 · 건물 · 종전주택 · 명부 행)에 위기 취득 창 안 날짜가 있을 때만 다시 계산하고, 지방소득세가 갈릴 때만 싣는다.
 * - 플래그(`assumeLocalCrisisSurcharge`)는 다주택 중과에만 건다. 비사업용 토지는 위 부칙 제6조가 지방세에도 명문으로 두므로 건드리지 않는다.
 * - 부르는 곳: 단건 진입부(`calculateTransferTax` — 집계의 자산 단위 호출은 건너뛴다), 겸용 진입부, 집계(신고 전체로 한 번).
 */
import { CRISIS_ACQ_SOURCES, isCrisisAcqExempt, LOCAL_CRISIS_HOUSE } from "./legal-codes";

/** 입력 안에 위기 취득 창(2009.3.16.~2012.12.31.) 날짜가 있는가 — 다시 계산할지 가르는 거름이다(판정은 다시 계산한 결과가 한다). */
export function hasCrisisWindowDate(value: unknown, depth = 0): boolean {
  if (value instanceof Date) return isCrisisAcqExempt(value);
  if (depth > 6 || value === null || typeof value !== "object") return false;
  return Object.values(value).some((v) => hasCrisisWindowDate(v, depth + 1));
}

export const localCrisisSurchargeNotice = (localIncomeTax: number): string =>
  `위기 취득 주택(${CRISIS_ACQ_SOURCES.ADDENDUM})이라 소득세에 다주택 중과 가산율을 적용하지 않았고, 개인지방소득세도 같은 판정으로 계산했습니다. ` +
  `${LOCAL_CRISIS_HOUSE.ADDENDUM}는 2009.3.16.~2012.12.31. 취득 자산의 특례를 같은 법 §103의3①8호 · 9호 자산에만 두고, 같은 조 ⑩의 주택에는 두지 않았습니다. ` +
  `${LOCAL_CRISIS_HOUSE.RATE}의 가산율을 적용하면 지방소득세는 ${localIncomeTax.toLocaleString("ko-KR")}원입니다(완화 대상으로 답한 주택은 같은 조 ⑪의 가산율) — 확인 필요.`;

/**
 * 결과에 병기 고지를 싣는다. `input`은 창 안 날짜를 찾는 데만 쓰고, `recompute`가 플래그를 켠 같은 계산을 돌린다.
 * `skip` — 플래그를 이미 켠 계산 · 집계의 자산 단위 호출. 지방소득세가 같으면 결과를 그대로 돌려준다.
 */
export function withLocalCrisisNotice<R extends { warnings?: string[] }>(
  r: R,
  input: unknown,
  recompute: () => R,
  localOf: (x: R) => number,
  skip: boolean,
): R {
  if (skip || !hasCrisisWindowDate(input)) return r;
  const assumed = localOf(recompute());
  if (assumed === localOf(r)) return r;
  const text = localCrisisSurchargeNotice(assumed);
  return r.warnings?.includes(text) ? r : { ...r, warnings: [...(r.warnings ?? []), text] };
}
