/**
 * 조특법 §133 감면 종합한도 Pure Engine
 *
 * 유형별 연간 한도를 단일 소스로 관리하고 `applyAnnualLimits(...)` 순수 함수로
 * 금액 Map을 입력받아 한도 적용 후 Map을 반환한다.
 * 5년 누적 한도는 `applyFiveYearLimits(...)` 로 연간 한도 적용 후 추가 capping한다.
 *
 * Layer 2 원칙: DB 직접 호출 없음. 순수 함수.
 *
 * 근거 조문:
 *   - 조세특례제한법 §133 — 감면 종합한도
 *     · ① 자경농지(§69) + 축산업(§69의2) + 어업(§69의3) 등: 1년 1억원, 5년 2억원 종합한도
 *     · ② 공익사업용 토지 수용(§77·§77의2·§77의3): 1년 2억원, 5년 3억원 누적
 *       — 법률 제20778호(공포·시행 2025-03-14)로 **신설**. 같은 법 부칙 §15①이
 *         「이 법 시행일이 속하는 **과세연도**에 양도하는 경우부터」로 정해
 *         **2025-01-01 양도분부터** 적용된다. 2024년 이전 양도분은 ①의 1억을 공유한다.
 *   - 조특법 §127⑦ — 감면 중복배제 (자산 내, 본 모듈과 별개)
 */

import { PUBLIC_RENTAL_LAND } from "./public-rental-land-reduction";
import { safeMultiplyThenDivide } from "./tax-utils";

/** 감면 유형별 한도 그룹 정의 */
export interface LimitGroup {
  /** 같은 한도를 공유하는 감면 유형 식별자 집합 */
  types: readonly string[];
  /** 연간 한도 (원). 0·Infinity면 무한 */
  annualLimit: number;
  /** 5년 누적 한도 (원). 미설정 시 무한 */
  fiveYearLimit?: number;
  /**
   * 5년 누적 한도를 **실제로 받는** 유형 (미설정 시 `types` 전체).
   *
   * 연간 한도군과 5년 한도군의 열거가 조문에서 다르기 때문에 필요하다 — 개정 전
   * §133①1호(연간)는 §77의3을 포함하지만 ①2호나목(5년)은 **§77의3을 열거하지 않는다**.
   * 한 그룹에 뭉뚱그리면 §77의3에 법 근거 없는 5년 한도를 씌우게 된다(D7-03).
   */
  fiveYearTypes?: readonly string[];
  /**
   * 그룹 한도 **앞에** 먼저 걸리는 하위 한도 — §133①이 «가목/나목 중 **큰 금액**은 감면하지 아니한다»로 정한 구조의 구현이다.
   * 허용 = min(비하위분 + min(하위분, 하위 한도), 그룹 한도). 하위분은 `types`의 감면세액 중 **저율 몫**(`lowRateShare`, 기본 1)이다
   * (조특법 §133① 가목의 «§77(저율 감면율을 적용받는 경우에 한한다)»). 계획서 `self-farming-history-rows.plan.md` §9.
   * `scope`가 "annual"이면 연 1호 가목, "fiveYear"이면 5개 과세기간 2호 나목이다.
   */
  subCaps?: readonly SubCap[];
  /** 법적 근거 (표시용) */
  legalBasis: string;
}

/** `LimitGroup.subCaps`의 한 항목 */
export interface SubCap {
  scope: "annual" | "fiveYear";
  types: readonly string[];
  limit: number;
  /** true면 감면율 등급과 무관하게 `types` 전부가 하위 한도 대상이다(2009: 가목이 «제77조» 전체). 기본은 저율 몫만. */
  allRates?: boolean;
  legalBasis: string;
}

/**
 * 하위 한도 초과분을 유형별 **저율 몫 비례**로 뺀다(원 미만 절사, 말단 보정).
 * @returns 조정된 Map(원본 불변) — 초과가 없으면 같은 값을 복사해 돌려준다.
 */
function applySubCap(
  amounts: Map<string, number>,
  sub: SubCap,
  limit: number,
  lowRateShare: ReadonlyMap<string, number> | undefined,
): Map<string, number> {
  const out = new Map(amounts);
  const lowParts: [string, number][] = [];
  for (const t of sub.types) {
    const v = amounts.get(t);
    if (v === undefined || v <= 0) continue;
    const share = sub.allRates ? 1 : (lowRateShare?.get(t) ?? 1);
    lowParts.push([t, share >= 1 ? v : share <= 0 ? 0 : Math.floor(v * share)]);
  }
  const lowTotal = lowParts.reduce((a, [, v]) => a + v, 0);
  const excess = Math.max(0, lowTotal - Math.max(0, limit));
  if (excess <= 0) return out;
  let cut = 0;
  const live = lowParts.filter(([, v]) => v > 0);
  live.forEach(([t, v], i) => {
    const c = i === live.length - 1 ? excess - cut : safeMultiplyThenDivide(excess, v, lowTotal);
    cut += c;
    out.set(t, (amounts.get(t) ?? 0) - c);
  });
  return out;
}

/** 개정 전·후 공통 — §133① 자경 계열(§69·§69의2~§69의4·§70). 연도와 무관하게 이 집합 하나를 쓴다. */
const SELF_FARMING_TYPES = [
  "self_farming",
  "self_farming_inherited",
  "self_farming_incorp",
  "livestock",
  "fishing",
  /**
   * 아래 둘은 **과거 감면 이력 전용** 유형이다 — 당해연도 감면 계산기는 아직 §70·§69의4를
   * 구현하지 않지만, §133①1호·2호나목이 이들을 자경 계열과 **같은 한도군**으로 열거하므로
   * 5년 누적 합산에서 빠지면 `priorGroupSum`이 과소 계상돼 한도가 늦게 걸린다
   * (= 감면 과다 인정 · 코드리뷰 CA-04 실측 50,000,000 과다).
   *
   * ⚠️ §133①2호는 「**가목**(5개 과세기간 §70 단독 1억)과 **나목**(§66~§70 합산 2억) 중
   *    큰 금액」이라는 중첩 서브그룹 구조인데, 현재 `LimitGroup`은 그룹당 `fiveYearLimit`
   *    단일 값만 지원해 가목을 표현하지 못한다. 나목만 반영한 상태다 — 가목 모델링과
   *    §70 evaluator 신설은 별도 과제.
   */
  "farmland_substitute_70",
  "self_cultivated_forest_69_4",
] as const;

/**
 * 현물출자 감면 이력(종전 조특법 §66④·§67④·§68②) — **과거 감면 이력 전용**. 당해연도 감면으로는 계산하지 않는다.
 *
 * - 2015.7.1.~2026.12.31. 시행본 §133①은 「제66조부터 제69조까지」를 1호와 2호(2017년까지 다목, 2018년부터 나목)에 열거한다.
 *   그룹은 양도연도로만 가르므로 2016년 양도분부터 넣는다(2015년 하반기 양도분은 빠진다 — 한계).
 * - 2027.1.1. 시행본은 §66~§68을 열거에서 뺐지만, 부칙(법률 제22152호) §35②가 시행 전 현물출자로 감면받은 세액을 **2호나목(5개 과세기간 2억)에 합산**하게 한다
 *   ⇒ 2027년 이후 양도는 5년 합산(`fiveYearTypes`)에만 넣는다.
 */
const IN_KIND_CONTRIBUTION = "in_kind_contribution_66_68";

/**
 * §133 한도 그룹 **기본값** — 2025 이후(개정 후) 구조다.
 *
 * ⚠️ 주석이 「2024년 기준」이라 적혀 있었으나 두 번째 그룹은 §133②(연 2억·5년 3억)로
 *   **2025 이후 구조**다 — 주석↔값 드리프트였다. 2024년 이전 양도의 정본은
 *   `buildLimitGroups(2024)`가 내는 **단일 그룹**(자경 + §77 계열이 §133①의 1억을 공유)이다.
 *
 * 🔴 이 상수를 **기본값으로 받는 경로에 의존하지 말 것.** `applyAnnualLimits`·
 *   `applyFiveYearLimits`·`lookupLimit`은 `groups` 인자를 생략하면 이 값을 쓰는데,
 *   그러면 양도연도와 무관하게 2025 구조가 적용된다. 실사용 경로 3곳
 *   (`transfer-tax-reduction-cap.ts` · `transfer-tax-aggregate-reduction-step.ts` ×2)은
 *   전부 `buildLimitGroups(transferYear)`를 명시적으로 넘긴다 — 새 호출부도 그렇게 할 것.
 */
export const DEFAULT_LIMIT_GROUPS: readonly LimitGroup[] = [
  {
    // 자경농지·축산업·어업 1년 1억원, 5년 2억원 종합한도 (§133① — 2018 이후 값. 그 전 시행본은 `preAmendmentLimitAmounts`)
    types: SELF_FARMING_TYPES,
    annualLimit: 100_000_000,
    fiveYearLimit: 200_000_000,
    legalBasis: "조특법 §133 ①",
  },
  {
    // 공익사업용 토지 수용 1년 2억원, 5년 3억원 별도 한도 (§133② — **2025 과세연도부터**)
    types: ["public_expropriation"],
    annualLimit: 200_000_000,
    fiveYearLimit: 300_000_000,
    legalBasis: "조특법 §133 ②",
  },
] as const;

/** §77·§77의2·§77의3 (비자발적 양도) 유형 */
const INVOLUNTARY_TYPES = [
  "public_expropriation",
  "gb_designated_land",
  "replacement_land_comp",
] as const;

/**
 * 2027.1.1. 시행 §133② — §97의10(개정규정 15% 적용분)이 더해진다. 2026년 양도도 부칙 §59②로 개정규정을 적용받으면 들어온다(부칙 §35①).
 * 종전 규정(10%) 적용분은 유형 id가 달라(`public_rental_land_prior`) 어느 한도군에도 들지 않는다(부칙 §35③).
 */
const INVOLUNTARY_TYPES_2026 = [...INVOLUNTARY_TYPES, PUBLIC_RENTAL_LAND] as const;

/**
 * 2025 개정 **전** §133① 한도 금액 — 양도일(연도) 기준이다(조특법 부칙 제13560호·제15227호 제2조③ «시행 이후 양도하는 경우부터 적용»).
 * 자경농지(§69) 단독 기준이며, §77 계열 100% 감면분도 같은 나목·다목에 열거돼 같다(계획서 `docs/00-pm/self-farming-history-rows.plan.md` §2).
 *
 * | 양도연도 | 연(과세기간별) | 5개 과세기간 | 조문 |
 * |---|---|---|---|
 * | ~2015 | 2억 | 3억 | §133①1호 나목 · 2호 다목 (2009-03-16 이후 시행본 조회) |
 * | 2016~2017 | 1억 | 3억 | §133①1호(단일 열거) · 2호 다목 (제13560호) |
 * | 2018~2024 | 1억 | 2억 | §133①1호 · 2호(다목 삭제) (제15227호) |
 *
 * ⚠️ 한계: (1) §77 중 감면율 15%·20%분(2015.1.1. 시행본 §133①1호 가목 문언 — 2009~2013 시행본 가목 문언은 미조회)과 §77의3은 2015 이전에 가목(1억)이라 «가목/나목 중 큰 초과금액» 구조인데 `LimitGroup`이 표현하지 못한다
 *    — 이 함수는 자경·§77 100%분 기준이다(§77의3·§77의2의 자산별 연 한도는 `getInvoluntaryTransferLimits`가 따로 1억으로 유지). (2) 2015-07-01
 *    전에는 §133 열거가 «제69조·제69조의2·제70조·제77조 …»였고(제66조~제68조 제외) 같은 날부터 «제66조부터 제69조까지»다 — 유형 집합은 연도로 안 쪼갠다(현물출자 이력만 2016년부터 — `IN_KIND_CONTRIBUTION`).
 *    (3) 공익사업 수용 경과특례(사업인정고시 2016.1.1. 전 → 연 2억 ~2017-12-31 양도, 5개 과세기간 3억 ~2019-12-31 양도)는 미구현.
 */
function preAmendmentLimitAmounts(transferYear: number): { annualLimit: number; fiveYearLimit: number } {
  if (transferYear <= 2015) return { annualLimit: 200_000_000, fiveYearLimit: 300_000_000 };
  if (transferYear <= 2017) return { annualLimit: 100_000_000, fiveYearLimit: 300_000_000 };
  return { annualLimit: 100_000_000, fiveYearLimit: 200_000_000 };
}

/**
 * 양도연도별 §133 한도 그룹.
 *
 * 🔴 **그룹 «구성» 자체가 연도로 갈린다** — 금액만 갈리는 게 아니다(코드리뷰 D7-03).
 *
 * | 시점 | 조문 구조 | 그룹 |
 * |---|---|---|
 * | 개정 전 | §133①1호가 자경(§66~§69 등)과 **§77·§77의2·§77의3을 같은 열거·같은 합계액**으로 묶는다(금액은 양도연도별 `preAmendmentLimitAmounts` — 2018~2024는 연 1억, 그 전은 연 2억·1억). §133②는 **토지분할 의제**(한도 아님). | **1개 그룹** (2018~2024: 연 1억 / 5년 2억) |
 * | 2025 개정 | §133①에서 §77 계열이 **삭제**되고 §133②가 신설(연 2억·5년 3억), 종전 ②는 ③으로 밀림. | **2개 그룹** |
 *
 * 개정 전 5년(①2호나목)의 열거는 「제66조부터 제69조까지, 제69조의2부터 제69조의4까지,
 * 제70조, **제77조 또는 제77조의2**」로 **§77의3이 빠져 있다** → `fiveYearTypes`로 제외한다.
 *
 * 경계는 감면율(§77①)·한도와 **같은 개정 패키지**라 `>= 2025`를 공유한다
 * (부칙 「시행일이 속하는 과세연도부터」 — `docs/00-pm/transfer-expropriation-77-133-2025-amendment.plan.md:7`).
 * 조문 실측: KoreanLaw MST 267555 `efYd=20250101`(개정 전) vs `efYd=20250401`(개정 후).
 *
 * anchor: `__tests__/tax-engine/transfer/aggregate-limit-groups-by-year.anchor.test.ts`
 */
export function buildLimitGroups(transferYear: number): readonly LimitGroup[] {
  if (transferYear >= 2025) {
    return [
      {
        ...DEFAULT_LIMIT_GROUPS[0], // 자경 계열 (§133① — 1억/2억, 2018 이후와 같은 값)
        types: transferYear >= 2027 ? SELF_FARMING_TYPES : [...SELF_FARMING_TYPES, IN_KIND_CONTRIBUTION],
        fiveYearTypes: [...SELF_FARMING_TYPES, IN_KIND_CONTRIBUTION],
      },
      {
        types: transferYear >= 2026 ? INVOLUNTARY_TYPES_2026 : INVOLUNTARY_TYPES,
        annualLimit: 200_000_000,
        fiveYearLimit: 300_000_000,
        legalBasis: "조특법 §133②",
      },
    ] as const;
  }
  // 개정 전 — 자경과 §77 계열이 §133①의 **하나의 한도**를 공유한다. 금액은 시행본별로 갈린다(`preAmendmentLimitAmounts`).
  const { annualLimit, fiveYearLimit } = preAmendmentLimitAmounts(transferYear);
  const selfFarmingTypes = transferYear >= 2016 ? [...SELF_FARMING_TYPES, IN_KIND_CONTRIBUTION] : SELF_FARMING_TYPES;
  return [
    {
      types: [...selfFarmingTypes, ...INVOLUNTARY_TYPES],
      annualLimit,
      fiveYearLimit,
      // ①2호나목에 §77의3(gb_designated_land)이 없다 — 5년 한도 대상에서 제외.
      fiveYearTypes:
        transferYear <= 2010
          ? [...SELF_FARMING_TYPES] // 2009~2010 ①2호나목: «제69조와 제70조» / «제69조, 제70조 또는 제77조(고율만)» — 저율 §77은 5년 열거에 없다
          : [...selfFarmingTypes, "public_expropriation", "replacement_land_comp"],
      subCaps: preAmendmentSubCaps(transferYear),
      legalBasis: "조특법 §133 ①",
    },
  ] as const;
}

/**
 * §133①의 가목/나목 «큰 금액» 구조 — §77 저율분 하위 한도 (계획서 §9). 조문은 시행본별로 직접 대조했다(KoreanLaw MCP).
 *
 * | 양도연도 | 연(1호) | 5개 과세기간(2호) |
 * |---|---|---|
 * | 2011~2015 | 가목 1억: §77(저율분)·§77의3 | 나목 2억: §70 + §77(저율분) — MST 109448·120467·131389·153922·165311 |
 * | 2016~2017 | 단일 열거 1억(하위 한도 없음) | 나목 2억: §70 + §77(저율분) + §77의2 — MST 177204 |
 * | 2010 | 가목 1억: §77(저율 20·25%)·§77의3 (MST 98336·109448) | 나목 3억: §69·§70·§77(**고율 40·50%만**) — 저율 §77은 5년 열거에 없다 |
 * | 2009-03-16~2009-12-31 | 가목 1억: §77(**감면율 한정 없음**)·§77의3 (MST 91272·92377) | 나목 3억: «제69조와 제70조» — §77 없음 |
 *
 * 2009~2010의 5년 열거에서 §77을 뺀 것은 `fiveYearTypes`(buildLimitGroups)다 — 2010의 고율 §77(채권 3·5년 보유 특약)만 열거에 있으나,
 * 몫을 가를 수 없어 5년 한도 밖으로 둔다(저율 몫이 지배적이고 고율은 드물다 — 근사).
 *
 * 저율 = 현금·채권(만기 특약 없음) 감면율, 고율 = 채권 3·5년 보유 특약(30·40%)분 — 가목에 없다(`lowRateShare`).
 * 고율 몫을 모르는 호출부(단건 이력 경로)는 기본 1(저율)로 본다.
 */
function preAmendmentSubCaps(transferYear: number): readonly SubCap[] {
  if (transferYear === 2009 || transferYear === 2010) {
    // 연 1호 가목만 — 5년은 §77 저율이 열거에 없어 하위 한도 대신 `fiveYearTypes`에서 뺀다(buildLimitGroups).
    return [
      {
        scope: "annual",
        types: ["public_expropriation", "gb_designated_land"],
        limit: 100_000_000,
        allRates: transferYear === 2009,
        legalBasis: "조특법 §133 ①1호 가목",
      },
    ];
  }
  if (transferYear >= 2011 && transferYear <= 2015) {
    return [
      { scope: "annual", types: ["public_expropriation", "gb_designated_land"], limit: 100_000_000, legalBasis: "조특법 §133 ①1호 가목" },
      { scope: "fiveYear", types: ["public_expropriation"], limit: 200_000_000, legalBasis: "조특법 §133 ①2호 나목" },
    ];
  }
  if (transferYear >= 2016 && transferYear <= 2017) {
    return [
      { scope: "fiveYear", types: ["public_expropriation", "replacement_land_comp"], limit: 200_000_000, legalBasis: "조특법 §133 ①2호 나목" },
    ];
  }
  return [];
}

/**
 * §77 감면세액 중 **저율 몫**의 소득 기준 상한 — 가목(연)·나목(5년)의 «§77(저율 감면율을 적용받는 경우에 한한다)».
 * 2011~2015는 20·25%(2014~ 15·20%), 2016~2017은 10·15%. 엔진이 쓰는 감면율 집합에서 현금·채권(특약 없음)은 모두 이 값 이하,
 * 채권 3·5년 보유 특약분(30·40%)은 초과한다.
 */
export function lowRateCeiling(transferYear: number): number {
  return transferYear <= 2015 ? 0.25 : 0.15;
}

/**
 * §133 한도군에 등장하는 **모든** 감면 유형 (연도 변형 합집합).
 *
 * 과거 감면 이력(⑤ UI 드롭다운·⑫ Zod enum)이 이 집합을 **전부 담아야** 한다 —
 * 하나라도 빠지면 그 조문 이력을 입력할 경로가 없어 5년 누적 한도가 과소 적용된다
 * (코드리뷰 D8-03 §77의2·§77의3 · CA-04 §70·§69의4).
 * anchor가 포함관계를 강제한다:
 * `__tests__/tax-engine/transfer/prior-reduction-usage-coverage.anchor.test.ts`
 */
export const ALL_LIMIT_GROUP_TYPES: readonly string[] = [
  ...new Set([...buildLimitGroups(2024), ...buildLimitGroups(2025), ...buildLimitGroups(2027)].flatMap((g) => g.types)),
];

/** 유형별 한도 조회 결과 */
export interface LimitLookup {
  annualLimit: number;
  legalBasis: string;
  groupTypes: readonly string[];
}

/**
 * 감면 유형의 한도 그룹을 조회한다. 정의되지 않은 유형은 한도 없음(Infinity)으로 처리.
 */
export function lookupLimit(
  type: string,
  groups: readonly LimitGroup[] = DEFAULT_LIMIT_GROUPS,
): LimitLookup {
  for (const g of groups) {
    if (g.types.includes(type)) {
      return { annualLimit: g.annualLimit, legalBasis: g.legalBasis, groupTypes: g.types };
    }
  }
  return { annualLimit: Number.POSITIVE_INFINITY, legalBasis: "", groupTypes: [] };
}

/** 한도를 쓰는 순서대로 늘어놓은 자산별 감면세액 — §133①·② 후단 「자산양도의 순서에 따라 합산한다」. */
export type ReductionSequence = readonly { type: string; amount: number }[];

/**
 * 그룹 한도 `total`을 유형별로 나눈다. `sequence`가 있으면 앞선 자산부터 채우고(유형마다 `amounts`를 넘지 않는다), 없으면 감면세액 비율로 나눈다.
 * 비율로 나누면 먼저 양도한 자경 감면이 1억을 다 쓴 신고에도 수용 몫이 남아 농어촌특별세가 붙는다.
 */
function shareGroupLimit(types: readonly string[], amounts: ReadonlyMap<string, number>, total: number, sequence?: ReductionSequence): Map<string, number> {
  const sum = types.reduce((s, t) => s + (amounts.get(t) ?? 0), 0);
  if (sequence && total < sum) {
    const out = new Map(types.map((t) => [t, 0]));
    let left = total;
    for (const { type, amount } of sequence) {
      const used = out.get(type);
      if (used === undefined) continue;
      const take = Math.min(amount, left, (amounts.get(type) ?? 0) - used);
      out.set(type, used + take);
      left -= take;
    }
    return out;
  }
  const out = new Map<string, number>();
  let accumulated = 0;
  types.forEach((t, i) => {
    // 원 미만 절사, 말단 보정. 한도 3억 × 원시감면 10억 = 3e17 > 2^53이라 `safeMultiplyThenDivide`가 BigInt로 우회한다(D8-09).
    const v = i === types.length - 1 ? total - accumulated : safeMultiplyThenDivide(total, amounts.get(t) ?? 0, sum);
    accumulated += v;
    out.set(t, v);
  });
  return out;
}

/**
 * 유형별 감면액 Map에 §133 연간 한도를 적용하여 capping된 Map을 반환한다.
 *
 * 주의: 그룹 내 여러 유형이 동시에 존재하면 **그룹 전체 합계가 한도를 공유**한다.
 * 예: self_farming + self_farming_incorp 동시 존재 시 두 값의 합이 1억원을 넘으면
 *     `sequence`(양도 순서)대로 채워 capping한다. 순서를 주지 않으면 비율대로 안분한다.
 *
 * @param rawByType - 재계산된 원시 감면세액 Map (유형 → 금액)
 * @param groups - 한도 그룹 정의. 기본값은 DEFAULT_LIMIT_GROUPS.
 * @param usage - 감면 이력. `earlierInSamePeriod` 행만 연간 한도에서 먼저 뺀다(그 밖의 행은 5년 한도 몫).
 * @returns {cappedByType, capInfoByType} — 한도 적용된 금액 Map + 유형별 한도 정보
 */
export function applyAnnualLimits(
  rawByType: Map<string, number>,
  groups: readonly LimitGroup[] = DEFAULT_LIMIT_GROUPS,
  lowRateShare?: ReadonlyMap<string, number>,
  usage: readonly PriorReductionRecord[] = [],
  sequence?: ReductionSequence,
): {
  cappedByType: Map<string, number>;
  capInfoByType: Map<string, { annualLimit: number; legalBasis: string; cappedByLimit: boolean }>;
} {
  const cappedByType = new Map<string, number>();
  const capInfoByType = new Map<
    string,
    { annualLimit: number; legalBasis: string; cappedByLimit: boolean }
  >();

  // 그룹 단위로 처리
  const processedTypes = new Set<string>();
  for (const group of groups) {
    // 이 그룹에 속하는 유형 중 rawByType에 존재하는 것만 추출
    const typesInGroup = group.types.filter((t) => rawByType.has(t));
    if (typesInGroup.length === 0) continue;

    // §133①1호 가목 — 저율 몫 하위 한도를 그룹 한도보다 먼저 적용한다(`LimitGroup.subCaps`).
    let workRaw = rawByType;
    for (const sub of group.subCaps ?? []) {
      if (sub.scope === "annual") workRaw = applySubCap(workRaw, sub, sub.limit - earlierInSamePeriodSum(usage, sub.types), lowRateShare);
    }

    const totalRawOriginal = typesInGroup.reduce((s, t) => s + (rawByType.get(t) ?? 0), 0);
    const totalRaw = typesInGroup.reduce((s, t) => s + (workRaw.get(t) ?? 0), 0);
    const totalCapped = Math.min(totalRaw, Math.max(0, group.annualLimit - earlierInSamePeriodSum(usage, group.types)));
    const cappedByLimit = totalCapped < totalRawOriginal;

    if (totalRaw <= 0) {
      for (const t of typesInGroup) {
        cappedByType.set(t, 0);
        capInfoByType.set(t, {
          annualLimit: group.annualLimit,
          legalBasis: group.legalBasis,
          cappedByLimit: false,
        });
        processedTypes.add(t);
      }
      continue;
    }

    for (const [t, capped] of shareGroupLimit(typesInGroup, workRaw, totalCapped, sequence)) {
      cappedByType.set(t, capped);
      capInfoByType.set(t, {
        annualLimit: group.annualLimit,
        legalBasis: group.legalBasis,
        cappedByLimit,
      });
      processedTypes.add(t);
    }
  }

  // 그룹에 속하지 않는 유형은 한도 없음 — 원시값 그대로
  for (const [t, v] of rawByType.entries()) {
    if (processedTypes.has(t)) continue;
    cappedByType.set(t, v);
    capInfoByType.set(t, {
      annualLimit: Number.POSITIVE_INFINITY,
      legalBasis: "",
      cappedByLimit: false,
    });
  }

  return { cappedByType, capInfoByType };
}

// ─────────────────────────────────────────────────────────────
// §133 5년 누적 한도 (applyFiveYearLimits)
// ─────────────────────────────────────────────────────────────

/** 과거 과세연도 감면 이력 1건 */
export interface PriorReductionRecord {
  /** 과세연도 (YYYY) */
  year: number;
  /** 감면 유형 */
  type: string;
  /** 감면세액 (원, 음수 불가) */
  amount: number;
  /**
   * 같은 과세기간에 **먼저 양도한 자산**의 감면세액 — §133①·② 후단 「자산양도의 순서에 따라 합산한다」.
   * 예정신고 세액 계산(`transfer-tax-preliminary-filing.ts`)만 붙인다. 연간 한도와 5년 한도에서 모두 먼저 뺀다.
   * 사용자가 이력에 적은 같은 해 행에는 이 표시가 없고, 종전대로 한도에 넣지 않는다.
   */
  earlierInSamePeriod?: true;
}

const earlierInSamePeriodSum = (records: readonly PriorReductionRecord[], types: readonly string[]): number =>
  records.reduce((s, r) => (r.earlierInSamePeriod && types.includes(r.type) ? s + r.amount : s), 0);

/** applyFiveYearLimits 반환값의 유형별 정보 */
export interface FiveYearCapInfo {
  /** 연간 한도 적용 후 입력값 */
  annuallyCapped: number;
  /** 5년 누적 한도 적용 후 최종값 */
  fiveYearCapped: number;
  /** 5년 한도에 걸려 추가 차감된 금액 */
  fiveYearCutAmount: number;
  /** 5년 누적 한도 (원). Infinity면 미적용 */
  fiveYearLimit: number;
  /** 과거 4개 연도 그룹 누적액 */
  priorGroupSum: number;
  /** 잔여 허용 한도 (= fiveYearLimit − priorGroupSum). 0 이하면 이미 소진 */
  remaining: number;
  /** 5년 한도 초과 여부 */
  cappedByFiveYear: boolean;
  /** 법적 근거 */
  legalBasis: string;
}

/**
 * 연간 한도 적용 후 금액 Map에 §133 5년 누적 한도를 추가로 적용한다.
 *
 * - 대상 연도: `transferYear - 4` ~ `transferYear - 1` (양도연도 포함 5년 윈도우에서 과거 4년)
 * - 그룹 단위로 과거 누적액을 합산하여 잔여 한도를 계산한다.
 * - 잔여 한도가 당해 연간 capping 금액보다 작으면 잔여 한도로 추가 capping.
 * - 그룹 내 복수 유형은 연간 한도와 같은 방식으로 나눈다(`shareGroupLimit`).
 *
 * @param annuallyCappedByType - `applyAnnualLimits` 결과 (연간 한도 적용 완료 Map)
 * @param priorReductionUsage  - 과거 감면 이력 (사용자 직접 입력)
 * @param transferYear         - 당해 양도 과세연도 (YYYY)
 * @param groups               - 한도 그룹. 기본값 DEFAULT_LIMIT_GROUPS
 */
export function applyFiveYearLimits(
  annuallyCappedByType: Map<string, number>,
  priorReductionUsage: PriorReductionRecord[],
  transferYear: number,
  groups: readonly LimitGroup[] = DEFAULT_LIMIT_GROUPS,
  lowRateShare?: ReadonlyMap<string, number>,
  sequence?: ReductionSequence,
): {
  fiveYearCappedByType: Map<string, number>;
  fiveYearCapInfoByType: Map<string, FiveYearCapInfo>;
} {
  const fiveYearCappedByType = new Map<string, number>(annuallyCappedByType);
  const fiveYearCapInfoByType = new Map<string, FiveYearCapInfo>();

  // 과거 4개 과세연도(와 같은 과세기간에 먼저 양도한 자산)만 필터
  const minYear = transferYear - 4;
  const maxYear = transferYear - 1;
  const priorFiltered = priorReductionUsage.filter(
    (r) =>
      ((r.year >= minYear && r.year <= maxYear) || r.earlierInSamePeriod === true) &&
      r.amount > 0 &&
      // §97의10 개정규정(15%)은 2026.8.13. 양도분부터다 — 그 전 연도 이력은 모두 종전 규정분이라 합산하지 않는다(부칙 §35③).
      !(r.type === PUBLIC_RENTAL_LAND && r.year < 2026),
  );

  for (const group of groups) {
    if (!group.fiveYearLimit) continue;

    // 이 그룹에 속하는 유형 중 annuallyCappedByType에 존재하는 것
    // 5년 한도군은 연간 한도군과 열거가 다를 수 있다(개정 전 §77의3 — D7-03).
    const fiveYearScope = group.fiveYearTypes ?? group.types;
    const typesInGroup = fiveYearScope.filter((t) => annuallyCappedByType.has(t));
    if (typesInGroup.length === 0) continue;

    // 과거 4년 그룹 누적액 (이 그룹에 속하는 모든 유형의 합)
    const priorGroupSum = priorFiltered
      .filter((r) => fiveYearScope.includes(r.type))
      .reduce((s, r) => s + r.amount, 0);

    const remaining = Math.max(0, group.fiveYearLimit - priorGroupSum);

    // §133①2호 나목 — 5년 합계 기준 저율 몫 하위 한도(과거 4년 사용분을 뺀 잔여)를 그룹 잔여보다 먼저 적용한다.
    let workAnnual = annuallyCappedByType;
    for (const sub of group.subCaps ?? []) {
      if (sub.scope !== "fiveYear") continue;
      const priorSub = priorFiltered.filter((r) => sub.types.includes(r.type)).reduce((s, r) => s + r.amount, 0);
      workAnnual = applySubCap(workAnnual, sub, sub.limit - priorSub, lowRateShare);
    }

    // 당해 연간 한도 후 그룹 합계
    const currentGroupTotal = typesInGroup.reduce(
      (s, t) => s + (workAnnual.get(t) ?? 0),
      0,
    );
    const currentGroupTotalOriginal = typesInGroup.reduce(
      (s, t) => s + (annuallyCappedByType.get(t) ?? 0),
      0,
    );

    const fiveYearGroupCapped = Math.min(currentGroupTotal, remaining);
    const cappedByFiveYear = fiveYearGroupCapped < currentGroupTotalOriginal;

    if (currentGroupTotal <= 0) {
      for (const t of typesInGroup) {
        fiveYearCapInfoByType.set(t, {
          annuallyCapped: annuallyCappedByType.get(t) ?? 0,
          fiveYearCapped: 0,
          fiveYearCutAmount: 0,
          fiveYearLimit: group.fiveYearLimit,
          priorGroupSum,
          remaining,
          cappedByFiveYear: false,
          legalBasis: group.legalBasis,
        });
      }
      continue;
    }

    // `workAnnual` = 저율 몫 하위 한도 반영 후 (없으면 연간 한도 적용분과 같다)
    for (const [t, capped] of shareGroupLimit(typesInGroup, workAnnual, fiveYearGroupCapped, sequence)) {
      const annual = annuallyCappedByType.get(t) ?? 0;
      fiveYearCappedByType.set(t, capped);
      fiveYearCapInfoByType.set(t, {
        annuallyCapped: annual,
        fiveYearCapped: capped,
        fiveYearCutAmount: annual - capped,
        fiveYearLimit: group.fiveYearLimit,
        priorGroupSum,
        remaining,
        cappedByFiveYear,
        legalBasis: group.legalBasis,
      });
    }
  }

  // 5년 한도 그룹에 속하지 않는 유형은 그대로 — capInfo만 채움
  for (const [t, v] of annuallyCappedByType.entries()) {
    if (fiveYearCapInfoByType.has(t)) continue;
    fiveYearCapInfoByType.set(t, {
      annuallyCapped: v,
      fiveYearCapped: v,
      fiveYearCutAmount: 0,
      fiveYearLimit: Number.POSITIVE_INFINITY,
      priorGroupSum: 0,
      remaining: Number.POSITIVE_INFINITY,
      cappedByFiveYear: false,
      legalBasis: "",
    });
  }

  return { fiveYearCappedByType, fiveYearCapInfoByType };
}
