/**
 * 「소득세법」 제104조 **각 호** 축 — 타입 · 판정 헬퍼 · §104⑤ 합산 단위 키.
 *
 * `transfer-tax-rate-calc.ts`에서 분리(800줄 정책 — 776줄 위험구간 도달).
 * 세액을 계산하지 않는 **순수 분류 축**이라 `calcTax` 본체와 응집도가 다르고,
 * §104⑤ 프로젝트(`transfer-rate-clause-candidates.plan.md` Q1~Q3)가 반복해서 여는 구역이다.
 *
 * ⚠️ 종전 import 경로(`./transfer-tax-rate-calc`)를 깨지 않도록 그쪽에서 **재수출**한다
 *   (memory `feedback_800line_split_export_preservation`).
 */

import { isSec104_5_2ProvisoInForce } from "./data/sec104-5-2-proviso-era";
import { isLocalSec103_3_6_2ProvisoInForce } from "./data/sec104-5-2-proviso-era";

/**
 * 「소득세법」 제104조 중 **실제로 적용된 호**.
 *
 * §104⑤2호 **단서**("둘 이상의 자산에 대하여 동일한 호의 세율이 적용되고, 그 적용세율이
 * 둘 이상인 경우 … 과세표준을 합산한 것에 대하여 … 호별 세율을 적용")를 판정하려면
 * "호 동일성"이 필요한데, 출력 세율로는 역추론할 수 없다 — 단기 40%와 누진 40% 구간이
 * `appliedRate`로 구분되지 않고, 같은 호라도 브래킷이 다르면 `appliedRate`가 달라진다.
 * ⇒ `calcTax`가 **자기가 탄 분기를 직접 싣는다**(단일 소스).
 */
export type RateClause =
  | "104-1-1"   // 일반 누진(§55①)
  | "104-1-2"   // 1~2년 보유 40%(주택 등 60%)
  | "104-1-3"   // 1년 미만 50%(주택 등 70%)
  | "104-1-4"   // 【2018-01-01~2021-05-31 한정】 조정대상지역 주택분양권 50% — 2020.8.18 삭제
  | "104-1-8"   // 비사업용 토지 누진 + 10%p
  | "104-1-10"  // 미등기 70%
  | "104-7-1"   // 조정지역 1세대 2주택 중과 +20%p
  | "104-7-3";  // 조정지역 1세대 3주택 이상 중과 +30%p

/**
 * §104 **밖**에서 세율을 정한 특례 — 신고서 ③ 세율구분 코드 표시 전용 표지.
 *
 * `RateClause`는 §104 호 축이라 조특법 특칙을 담지 않는다(§104⑤·§102②의 그룹핑 키가 읽는다 — 값을 늘리면 키가 오염된다).
 * 그래서 별도 echo로 싣는다. 세액·그룹핑에는 쓰지 않는다.
 *   · `unsold_98` — 조특법 §98①1호 「제104조제1항에도 불구하고 100분의 20」 (별지 제84호서식 작성방법 국내자산 6. → 코드 1-92)
 */
export type SpecialRateBasis = "unsold_98";

/**
 * 누진세율 호 — 과세표준을 합치면 세액이 달라지므로 §104⑤2호 단서의 합산 대상이다.
 * 단일세율 호(2·3·10호)는 세율이 같으면 합산·개별이 (floor 외) 동일하다.
 *
 * ⚠️ **`"104-1-1"`은 예외가 하나 있다 — 분양권은 1호인데 누진이 아니다.**
 *   §104①1호 본문이 「제55조제1항에 따른 세율(**분양권의 경우에는 양도소득 과세표준의 100분의 60**)」
 *   이라 분양권 2년 이상은 **호는 1호, 세율은 단일 60%**다(`transfer-tax-rate-calc.ts:440·452`).
 *   여기 1호가 들어 있으므로 `clauseBucketKey`가 세율을 키에서 빼고, 그 결과 **분양권 2년+와
 *   사업용 토지 2년+가 같은 버킷 키를 낸다**. 두 자산이 한 버킷에 들어오면 합산
 *   과세표준 전체에 대표의 규칙이 적용돼 순서 의존 + 대형 오차가 된다.
 *   막고 있는 것은 다건 합산(`transfer-tax-aggregate-group-tax.ts` `bucketIdOf`)이 분양권의 누진 호
 *   키에 붙이는 **구분자**다 — **load-bearing**이다(2026-07-29 #591 감사 R7이 고친 63,940,000 ·
 *   2026-10-16 D1 해소 전에는 `classifyRateGroup`이 분양권을 `short_term` 세율군으로 보내 막았다).
 *   ⇒ 가드 anchor `presale-clause-1-bucket-guard.anchor.test.ts`.
 *   ❌ 여기서 1호를 「누진/단일」로 쪼개려면 **법령 검토가 선행**이다(가드 파일 헤더 참조) —
 *      현재 세액 영향은 0이므로 근거 없이 키 규약을 바꾸지 않는다.
 */
export const PROGRESSIVE_RATE_CLAUSES: ReadonlySet<RateClause> = new Set<RateClause>([
  "104-1-1",
  "104-1-8",
  "104-7-1",
  "104-7-3",
]);

/** 단기 단일세율 호 — 1년 미만은 3호, 1~2년은 2호(§104①). */
export const shortTermClause = (holdingMonths: number): RateClause =>
  holdingMonths < 12 ? "104-1-3" : "104-1-2";

/**
 * 부수토지 일체과세 단일세율 → 호. 주택 단기세율만 나오므로 70%=3호·60%=2호다.
 * 40%는 2014.1.1.~2021.5.31. 양도분의 주택 1년 미만(3호 괄호 «주택 및 조합원 입주권의 경우에는 100분의 40»)이다 — 그 구간 주택 1~2년은 2호가 주택을 제외해 누진세율이라 40%가 2호로 나오지 않는다.
 * 그 밖의 값은 호를 단정할 수 없어 undefined(묶지 않음 = 안전측).
 */
export const unifiedShortTermClause = (rate: number): RateClause | undefined =>
  rate === 0.70 || rate === 0.40 ? "104-1-3" : rate === 0.60 ? "104-1-2" : undefined;

/** 다주택 중과 호 — §104⑦1호(2주택) / 3호(3주택 이상). 정본 R7 감사와 같은 구분. */
export const surchargeClause = (surchargeType: string): RateClause =>
  surchargeType === "multi_house_3plus" ? "104-7-3" : "104-7-1";

/**
 * 「해당 호 후보」 배열 — 중복 제거 + **문자열 오름차순 정렬**.
 * 정렬이 결정적이어야 그룹핑 키가 흔들리지 않는다(계획서 R-3).
 * 후보가 하나도 없으면 `undefined` — 「호 불명」은 묶지 않는 것이 안전측이다.
 */
export const clauseSet = (...cs: (RateClause | undefined)[]): RateClause[] | undefined => {
  const out = [...new Set(cs.filter((c): c is RateClause => c !== undefined))].sort();
  return out.length > 0 ? out : undefined;
};

/**
 * §104⑤2호 **합산 단위** 키 — 「해당 호 집합」이 같은 자산·파트를 한 버킷으로 묶는다.
 *
 * 예규가 본문의 「자산별」을 **「제104조 각 호별로 합산한 자산」**으로 확정했다
 * (「기획재정부 재산세제과-536」 2018.6.19. · 국세청 「기준-2018-법령해석재산-0098」
 * [법령해석과-1715] 2018.6.21.) ⇒ **합산 단위는 「호」다.**
 *
 * 규약 3가지:
 *   · 후보 없음(호 불명) → `solo-{id}` — **묶지 않는다**(안전측). 조특법 특칙 등이 여기다.
 *   · **누진 호 포함**   → 후보 조인만. **세율을 키에 넣지 않는다** — 합산액에 각 해당 호별
 *     세율을 다시 적용해 큰 것을 취하는 것이 §104⑤2호 단서이므로, 개별 자산의 **승자 세율**은
 *     묶음 판정에 아무 의미가 없다(교재 사례2 = D-11의 핵심).
 *   · **단일세율 호만**  → `후보|세율`. 세율이 같아야 합산 1회가 성립하고, 그때 자산별 합과의
 *     차이는 floor 횟수뿐이다.
 *   · **1호 + 단일세율 호**(`bucketFlatRate` 있음) → `후보|그 단일세율`. 1~2년 40% 자산은 1호에도
 *     해당하므로 후보에 1호가 늘 있지만, 세율을 빼면 60% 주택 단기와 섞인다. 승패와 무관하게 같은
 *     키여야 1원 절벽이 없다(Q-F1 α — `transfer-104-5-split-nonhouse-followups.plan.md` §1).
 *
 * ⚠️ 후보 배열은 `clauseSet`이 **정렬**해 둔 것이어야 한다 — 순서가 흔들리면 키가 갈려
 *   입력 순서 의존이 재발한다(계획서 R-3).
 * ⚠️ 단서는 **2019.1.1. 이후 양도분**부터다(법률 제16104호 부칙 제2조②). 이 키는 시점을 보지 않는다 —
 *   그 전 양도의 복수 호 단위를 합산에서 빼는 것은 합산 식별자 `provisoMergeId`(아래)가 한다.
 */
export function clauseBucketKey(
  candidates: readonly RateClause[] | undefined,
  appliedRate: number,
  id: string | number,
  bucketFlatRate?: number,
): string {
  if (!candidates || candidates.length === 0) return `solo-${id}`;
  const joined = candidates.join("+");
  if (bucketFlatRate !== undefined) return `${joined}|${bucketFlatRate}`;
  return candidates.some((c) => PROGRESSIVE_RATE_CLAUSES.has(c))
    ? joined
    : `${joined}|${appliedRate}`;
}

/**
 * §104⑤2호 **합산 식별자** — `clauseBucketKey`(호 키)는 그대로 두고, **단서 시행 전**(2019.1.1. 전 양도)의
 * **둘 이상의 호에 해당하는** 단위만 단위 번호를 붙여 합산에서 뺀다.
 *
 * 단서(「…동일한 호의 세율이 적용되고, 그 적용세율이 둘 이상인 경우 … 합산한 것에 대하여 … 큰 산출세액」)는
 * 법률 제16104호 부칙 제2조②로 **2019.1.1. 이후 양도분**부터다(`data/sec104-5-2-proviso-era.ts`). 그 전에는 그런 자산을
 * 합산하지 않고 자산마다 §104① 후단·⑦ 후단의 큰 세액을 더한다(β — 2026-10-18 사용자 결정). 단일 호 단위의 호별 합산
 * (본문 · 기획재정부 재산세제과-536)은 시점과 무관하게 키 그대로 묶는다.
 *
 * 🔑 키가 아니라 **식별자**만 가른다 — 다건 감면의 호 라벨(`clauseLabelOf`)이 키를 읽는다. `solo-*`로 바꾸면 「호 미상」이 된다.
 * ⚠️ 다건 버킷(`transfer-tax-aggregate-group-tax.ts`) · 단건 파트 묶음(`transfer-tax-split-rate.ts`) · 감면 파트 호
 *   (`public-expropriation-reduction.ts` `partClauseBasisOf`) **세 곳이 같은 식**이어야 한다 — 어긋나면 묶음과 감면 호가 갈린다.
 *   다건 버킷만 이 식별자 앞에 `presale:`·`right:`(§104⑦2·4호 — 권리를 센 세대) 구분자를 더 붙인다. 둘 다 자산 단위 사실이라
 *   한 자산 안 파트끼리만 비교하는 나머지 두 곳에서는 묶음이 달라지지 않는다.
 */
export function provisoMergeId(
  key: string,
  candidates: readonly RateClause[] | undefined,
  transferDate: Date,
  unit: string | number,
  /** SR1225-86 — 지방 기준은 지방세법 §103의3⑥2호 단서의 시행일(2020.1.1.)로 가른다. 국세 감면액(`public-expropriation-reduction.ts`)은 국세 그대로. */
  basis: "national" | "local" = "national",
): string {
  const provisoInForce = basis === "local" ? isLocalSec103_3_6_2ProvisoInForce(transferDate) : isSec104_5_2ProvisoInForce(transferDate);
  return (candidates?.length ?? 0) >= 2 && !provisoInForce ? `${key}#${unit}` : key;
}

/** §104⑦ 다주택 중과 호 — 신고서 ③ 세율구분 «중과 대상 단기» 코드 표지(`surchargeShortTermClause`)의 값 */
export type SurchargeRateClause = Extract<RateClause, "104-7-1" | "104-7-3">;

/**
 * §104⑦ 후단 비교에서 **단기세율(§104①2·3호)이 이긴** 다주택 중과 후보 호 — 신고서 ③ 세율구분 코드 표시 전용 echo.
 *
 * 승자가 단기 호이면 `rateClause`만으로는 중과 대상 주택인지 알 수 없다. 그런데 별지 제84호서식 작성방법은
 * 그 경우를 «1년 미만 / 1년 이상 2년 미만 보유 조정대상지역 내 주택으로서 1세대2주택(3주택)에 해당하는 주택» 코드로
 * 따로 적는다. 비교 대상이었던 호는 `calcTax`의 `candidateClauses`가 이미 들고 있으므로 **재판정하지 않고** 거기서 꺼낸다.
 * 승자가 단기 호가 아니거나 중과 후보가 없으면 `undefined`. 세액·그룹핑에는 쓰지 않는다.
 */
export function surchargeClauseBeatenByShortTerm(r: {
  rateClause?: RateClause;
  candidateClauses?: readonly RateClause[];
}): SurchargeRateClause | undefined {
  if (r.rateClause !== "104-1-2" && r.rateClause !== "104-1-3") return undefined;
  return r.candidateClauses?.find((c): c is SurchargeRateClause => c === "104-7-1" || c === "104-7-3");
}

/** §104⑧ 완화 가산율 echo — 완화가 적용된 주택에만 키를 만든다. */
export const surchargeReliefEcho = (t: { surchargeReliefRate?: number }): { surchargeReliefRate?: number } =>
  t.surchargeReliefRate === undefined ? {} : { surchargeReliefRate: t.surchargeReliefRate };

/**
 * 신고서 ③ 세율구분 코드가 읽는 세율 echo 묶음 — 엔진이 적용한 호(`rateClause`)·§98 특례 표지·비사업용 단기 표지·중과 후보 단기 호.
 * 일반 경로(`transfer-tax-normal-return.ts`)와 같은 키 규약이다(값이 있을 때만 싣는다 · `rateClause`는 그대로). 세액 무영향.
 *
 * 재개발·다필지 분기는 `calcTax` 결과를 받으면서 `appliedRate`만 실어 신고서 ③이 「-」로 비었다(2026-11-23 실측 — 다필지 40%·70%·50% ·
 * 재개발 35%·70% 모두 `rateClause` undefined).
 */
export function filingRateEcho(t: {
  rateClause?: RateClause;
  candidateClauses?: readonly RateClause[];
  specialRateBasis?: SpecialRateBasis;
  nonBusinessLandShortTerm?: boolean;
  surchargeReliefRate?: number;
}): {
  rateClause?: RateClause;
  specialRateBasis?: SpecialRateBasis;
  nonBusinessLandShortTerm?: true;
  surchargeShortTermClause?: SurchargeRateClause;
  surchargeReliefRate?: number;
} {
  const st = surchargeClauseBeatenByShortTerm(t);
  return {
    rateClause: t.rateClause,
    ...(t.specialRateBasis ? { specialRateBasis: t.specialRateBasis } : {}),
    ...(t.nonBusinessLandShortTerm ? { nonBusinessLandShortTerm: true as const } : {}),
    ...(st ? { surchargeShortTermClause: st } : {}),
    ...surchargeReliefEcho(t),
  };
}

/**
 * 다주택 중과 판정에서 주택 수에 조합원입주권·분양권이 산입된 세대인가 — §104⑦2·4호(«주택과 조합원입주권 또는 분양권») 축.
 *
 * ⚠️ **세액 축이다.** 다건 §104⑤2호 버킷 식별자(`transfer-tax-aggregate-group-tax.ts` `bucketIdOf`의 `right:`)가 이 술어로 ⑦1호와 2호·3호와 4호를 가른다 —
 * 바꾸면 «동일한 호» 합산이 바뀌어 세액이 달라진다(`surcharge-clause-right-bucket.anchor.test.ts`). 신고서 ③ 세율구분 코드(R-c10-04)도 같은 술어를 읽는다.
 *
 * 별지 제84호서식은 «1세대가 주택과 조합원입주권 또는 분양권을 보유한 경우»의 중과 대상 주택을 «1세대N주택»과 다른 코드로 적는다.
 * 엔진이 같은 호(104-7-1·104-7-3)를 내므로 호만으로는 가를 수 없어, 정밀 판정이 센 권리 수(`countedRightCount`)를 **재판정 없이** 읽는다.
 * 정밀 판정이 그 결과에 없으면(부수토지 카드) 짝 주택에서 받은 판정 echo(`surchargeEcho`)를 보고, 그것도 없는 차손 조기 반환은
 * `surchargeCountedRightCount`(같은 판정의 산입 수만 실은 echo)를 본다.
 */
export function surchargeHouseholdHasCountedRight(r: {
  multiHouseSurchargeEvaluation?: { countedRightCount?: number };
  surchargeEcho?: { countedRightCount?: number };
  surchargeCountedRightCount?: number;
}): boolean {
  return ((r.multiHouseSurchargeEvaluation ?? r.surchargeEcho)?.countedRightCount ?? r.surchargeCountedRightCount ?? 0) > 0;
}
