/**
 * 다건 집계 **M-5 세율군·호 버킷 산출세액** — `transfer-tax-aggregate-helpers.ts`에서 분리
 * (2026-09-19 F-9 · 800줄 정책). 로직 변경 없이 옮긴 뒤 호 버킷 echo(`clauseTaxes`·`assetClauseKeys`)를
 * 더했다 — 다건 감면 M-8이 §90①을 **호별로** 산정하는 데 쓴다(재산세과-3820).
 *
 * 2026-10-16 **D1 해소**(계획서 `transfer-104-5-clause-bucket-return-wide.plan.md` — **세액 변경**):
 *   호 버킷을 세율군(`rateGroup`) 안에서만 합산하던 경계를 걷고 **신고 전체**에서 합산한다.
 *   세율군은 자산 단독 계산의 **승자**로 정해지므로, 같은 호가 적용되는 파트·자산이 세율군만 달라
 *   합산되지 않았다(배율 초과분 8호 × 다른 세율군의 비사업용 토지 · 부분 비사업용 토지의 1호 파트 ×
 *   사업용 토지). 세율군은 이제 **표시 분류**이고, 그룹 카드 세액은 버킷 세액을 나눠 싣는다.
 */

import { splitPartRateClauses, type SplitPartRateClause } from "./transfer-tax-split-part-rate-clause";
import { calcTax, parseRatesFromMap, type TransferTaxInput } from "./transfer-tax";
import { toLocalRates } from "./transfer-tax-rate-calc";
import { hasPartialNonBusinessLand, resolveSplitAwareTax } from "./transfer-tax-split-rate";
import type { SplitRatePart, SplitPartRateContext } from "./transfer-tax-split-rate";
import { splitPartKeyOf } from "./transfer-tax-split-part-key";
import type { SplitPartKey } from "./transfer-tax-split-part-key";
import { splitReductionTiers } from "./transfer-tax-split-reduction-parts";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import { clauseBucketKey } from "./transfer-tax-rate-calc";
import { provisoMergeId } from "./transfer-tax-rate-clause";
import { filingRateEcho } from "./transfer-tax-rate-clause";
import { surchargeEraSplitRate } from "./data/multi-house-surcharge-rate-history";
import { bucketSharesWhenWinnerDiffers, type AppliedUnit } from "./transfer-tax-aggregate-applied-rate";
import { surchargeHouseholdHasCountedRight } from "./transfer-tax-rate-clause";
import { PROGRESSIVE_RATE_CLAUSES } from "./transfer-tax-rate-clause";
import { safeMultiplyThenDivide } from "./tax-utils";
import { applyRate } from "./tax-utils";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { RateGroup, GroupTaxResult } from "./types/transfer-aggregate.types";
import type { AssetRecord } from "./transfer-tax-aggregate-helpers";
import { parsedRatesOnce } from "./transfer-tax-aggregate-helpers";

/** 호 버킷 1개의 산출세액·과세표준 — `aggregateByGroup`의 F-9 echo. */
/** 합산 재계산(`assetTaxOf`)이 그 자산에 실제로 적용한 세율·세액 — 자산 행 표시의 정본(세액 무영향) */
type AssetAppliedTax = {
  tax: number;
  appliedRate: number;
  progressiveDeduction: number;
  surchargeRate?: number;
  rateEcho: ReturnType<typeof filingRateEcho>;
  note?: string;
  /** 파트(토지·건물 분리취득 · 한 필지 중 일부만 비사업용)로 계산한 자산 — 신고서 ③은 `partRateClauses`로 적는다 */
  hasParts: boolean;
  partRateClauses?: SplitPartRateClause[];
  /** 합산이 이 자산(파트)에 실제로 적용한 세율과, 승자가 갈린 버킷의 몫 — 과세표준이 있는 것만 */
  units: AppliedUnit[];
};

export interface ClauseTaxEcho {
  /** `clauseBucketKey` 원문 — 예: `104-1-1` · `104-1-10|0.7` · `104-1-2+104-1-8|0.4` */
  key: string;
  tax: number;
  taxBase: number;
}

// ============================================================
// M-5: 세율군별 집계 + 세율 적용
// ============================================================

/**
 * 군 표시용 최고세율 — **과세표준 > 0인 몫**만 후보로 한다.
 *
 * 통산(§102②)·기본공제로 과세표준이 0원이 된 호의 세율은 군 산출세액에 한 푼도 기여하지 않는데,
 * 그 세율이 최고값이면 군 세율로 표시됐다(40% 자산 + 통산으로 0원이 된 70% 자산 → 「70%」).
 * 전부 0원이면 종전대로 전체의 최고세율을 쓴다 — 0원 군도 자기 세율은 보여야 한다.
 * 표시 echo 전용이다: 세액·비교과세 판정은 이 값을 읽지 않는다.
 */
function pickDisplayRate(parts: { taxBase: number; rate: number }[]): number {
  const positive = parts.filter((p) => p.taxBase > 0);
  const pool = positive.length > 0 ? positive : parts;
  return Math.max(0, ...pool.map((p) => p.rate));
}

/** 버킷 세액 안분의 단수를 받을 세율군을 고르는 동률 순서 — 입력 순서와 무관하게 같은 카드 값을 낸다. */
const RATE_GROUP_ORDER: readonly RateGroup[] = [
  "progressive",
  "short_term",
  "multi_house_surcharge",
  "non_business_land",
  "unregistered",
];

/** 필지별 세율 파트의 세율군 — 파트에 적용된 §104① 호 그대로다(토지 전용이라 단기 · 비사업용 · 기본세율뿐). */
const parcelClauseGroup = (clause: NonNullable<SplitRatePart["rateClause"]>): RateGroup =>
  clause === "104-1-2" || clause === "104-1-3" ? "short_term" : clause === "104-1-8" ? "non_business_land" : "progressive";

/**
 * 세율군을 넘는 버킷의 세액을 **세율군별 과세표준 비율**로 나눈다(표시 전용 — 계획서 D-3).
 * 단수(나머지)는 버킷 안 과세표준이 가장 큰 세율군이 받는다(같으면 `RATE_GROUP_ORDER`).
 * 몫의 합은 항상 버킷 세액이다 ⇒ `Σ 그룹 세액 = calculatedTaxByGroups`.
 */
function allocateBucketTax(
  bucketTax: number,
  bucketBase: number,
  baseByGroup: Map<RateGroup, number>,
): Map<RateGroup, number> {
  if (baseByGroup.size === 1) return new Map([[[...baseByGroup.keys()][0], bucketTax]]);
  const groups = [...baseByGroup.keys()];
  const residual = groups.reduce((best, g) => {
    const d = baseByGroup.get(g)! - baseByGroup.get(best)!;
    return d > 0 || (d === 0 && RATE_GROUP_ORDER.indexOf(g) < RATE_GROUP_ORDER.indexOf(best)) ? g : best;
  });
  const shares = new Map<RateGroup, number>();
  let allocated = 0;
  for (const g of groups) {
    if (g === residual) continue;
    const share = bucketBase > 0 ? safeMultiplyThenDivide(bucketTax, baseByGroup.get(g)!, bucketBase) : 0;
    shares.set(g, share);
    allocated += share;
  }
  shares.set(residual, bucketTax - allocated);
  return shares;
}

/**
 * 다건에서 자산 1건의 split 세액 컨텍스트 — 세액 계산(`aggregateByGroup`)과 §103② 파트 배분 단위(F-B,
 * `splitPartBasicUnits`)가 **같은 컨텍스트**를 쓴다. 따로 만들면 파트 소득 안분(차손 통산 후 가중치 등)이 갈린다.
 */
export function aggregateSplitContextOf(
  record: AssetRecord,
  income: number,
  basic: number,
  parsedRates: ReturnType<typeof parseRatesFromMap>,
): SplitPartRateContext {
  return {
    taxBase: Math.max(0, income - basic),
    transferIncome: income,
    basicDeduction: basic,
    splitDetail: record.result.splitDetail,
    ...(record.result.parcelRateParts ? { parcelRateParts: record.result.parcelRateParts } : {}),
    parsedRates,
    taxRateInput: record.correctedSingleInput,
    // houses[] 정밀 중과 판정 — 단건 엔진이 낸 **그 판정**을 그대로 넘긴다 (2026-08-13 F01).
    // 빠뜨리면 `calcTax`가 원시 플래그(householdHousingCount·isRegulatedArea)로 중과를
    // **재판정**해 단건이 배제한 중과가 다건에서 되살아난다(optional이라 TS가 못 잡는다).
    multiHouseSurchargeResult: record.result.multiHouseSurchargeEvaluation,
    // §103② — 단건과 같은 술어로 감면 제외 파트에 기본공제를 먼저 준다.
    partReductionTiers: splitReductionTiers(record.correctedSingleInput, record.result.splitDetail),
    // 차손을 파트 단위로 통산했으면(Q-F3a) 파트 소득 안분을 통산 후 파트 소득으로 한다.
    ...(record.lossPartIncomeAfterOffset ? { partIncomeWeights: record.lossPartIncomeAfterOffset } : {}),
    // §155⑳ 특례 적용 자산은 단건 특례 경로와 같은 모델로 계산한다 — 엔진이 슬롯(`income`)에 싣는 과세대상 소득금액을 그대로 넘긴다.
    ...(record.result.rentalHousingExceptionDetail?.applied === true
      ? { rentalHousingTaxableIncome: record.income }
      : {}),
    aggregateFiling: true,
  };
}

/**
 * 자산 기록 → 세액 입력(소득 · 기본공제 배분) → split 세액 판정. 순서 후보 탐색(§103②)은 신고 전체를 후보마다 다시 계산하는데
 * 한 자산의 입력은 몇 가지뿐이다. 국세 · 지방 계산도 같은 판정을 읽는다(`resolveSplitAwareTax`가 둘 다 낸다).
 * 기록은 집계 1회마다 새로 만들고, 첫 판정 뒤에는 고치지 않는다.
 */
const splitTaxOfRecord = new WeakMap<AssetRecord, Map<string, ReturnType<typeof resolveSplitAwareTax>>>();

export function aggregateByGroup(
  records: AssetRecord[],
  incomeAfterOffset: number[],
  allocatedBasic: number[],
  /** split 자산의 파트별 기본공제(`splitPartBasicUnits` 순서 — F-B). 있으면 파트 내부 배분 대신 쓴다. */
  partBasic?: (number[] | undefined)[],
  /**
   * `"local"`이면 「지방세법」 §103의3⑥ — 자산 · 파트 · 호 버킷을 지방 가산율로 다시 만든다(과세표준과 기본공제 배분은 같다).
   * 국세 버킷에 지방 세액만 얹지 않는 이유: 국세가 파트를 버리거나 합친 자산은 지방의 합산 단위가 사라진다.
   */
  basis: "national" | "local" = "national",
  /** 자산별 장기거주주택 초과분(`allocatedBasic`에 들어 있다) — 파트 배분을 넘기지 않은 자산이 비사업용 토지 파트에 배분하지 않게 한다 */
  longResidenceBasic?: readonly number[],
  /** 그 초과분의 파트별 몫 — `partBasic`에 들어 있다 */
  partLongResidence?: readonly (readonly number[] | undefined)[],
): {
  /** 자산별 파트 종류 → 파트가 받은 장기거주주택 초과분 — 감면 귀속의 C에서 뺀다(계획서 Q-10). */
  assetPartLongResidence: Partial<Record<SplitPartKey, number>>[];
  groupTaxes: GroupTaxResult[];
  /**
   * 비과세 아닌 자산마다 재계산이 적용한 **자산 단독** 세율·세액(통산·기본공제 뒤 과세표준). 비과세 자산은 `undefined`.
   *
   * ❌ 이것은 **그룹 세액의 역안분이 아니다.** `refCalculatedTax`는 **자산 단독 참고값**이고
   *   `Σ ref ≠ 그룹 세액`은 원래 그런 값이다 — ref는 그 자산 단독 누진, 그룹 세액은 같은 세율군 과세표준을 더한 누진이라
   *   누진 세율을 쓰는 군(일반 누진·비사업용 중과)에 같은 군 자산이 2건 이상이면 어긋난다(§104⑤1호를 채택한 신고의 자산 열은 이 값이 아니라 1호 산출세액의 몫이라 합이 같다) (소득세법 §104⑤ 2호 — 같은 호·둘 이상 세율 자산은 과세표준을 합산)
   *   (고정 세율군 — 단기 등 — 은 같은 군이 여럿이어도 맞는다. 실측: 후속 2·3 계획서 —
   *   `docs/00-pm/multi-per-asset-display-followup{2,3}.plan.md`). 예정신고는 자산별, §104⑤는 확정신고에서 전체에 적용된다.
   */
  assetApplied: (AssetAppliedTax | undefined)[];
  /**
   * §104⑤ **크로스 조정**(부동산 §104①8호 ↔ 주식 §104①9호)용 echo — 본문 후단
   * 「제1항제8호 및 제9호의 자산은 **동일한 자산으로 보고**」.
   *
   * 🔒 후보 집합이 **정확히 `{104-1-8}`인 버킷**만이다(계획서 §5-B G-2 — 좁은 해석).
   *   단기 비사토(`{104-1-2, 104-1-8}`)는 제외 — 넓히면 세액이 오르고 §104⑤2호 단서와 충돌한다.
   * 버킷이 신고 전체 단위라, 다른 세율군에 있는 배율 초과분 파트도 같은 8호 버킷으로 들어온다.
   * 8호 자산이 없으면 둘 다 0.
   */
  clause8TaxBase: number;
  clause8Tax: number;
  /**
   * §104①**1호**(§55① 일반 누진) 버킷 echo — 8호와 **같은 규약**(버킷 식별자가 정확히 `"104-1-1"`).
   *
   * 🔒 **분양권은 여기 도달하지 않는다.** 분양권 2년+의 해당 호는 1호지만 세율이 단일 60%라
   *   (§104①1호 괄호) 누진 1호 자산과 합산하지 않는다 — 버킷 식별자에 `presale:` 구분자를 붙인다
   *   (아래 `bucketIdOf`). ⇒ 제외 근거는 **새 법령 해석이 아니라 현행 규약 승계**다(계획서 §5-C H-1).
   * ⚠️ 조합원입주권 2년+는 1호 누진이라 **포함되는 것이 맞다**(§104①1호 괄호가 분양권만 지목한다).
   * 1호 버킷이 없으면 둘 다 0.
   */
  clause1BucketTaxBase: number;
  clause1BucketTax: number;
  /**
   * F-9 — **호 버킷별** 산출세액·과세표준 echo. 키는 버킷 식별자(`bucketIdOf` — 분양권 구분자 포함).
   * 다건 감면 M-8이 §90①의 A·D를 **감면 자산이 속한 호**로 잡는 데 쓴다(재산세과-3820).
   */
  clauseTaxes: Map<string, ClauseTaxEcho>;
  /** 자산별 지방 기준 산출세액 − 소득세 산출세액(국세 눈금) — 자산별 참고 지방소득세 표시용 */
  assetLocalDelta: number[];
  /** 자산별로 파트가 속한 호 버킷 식별자(중복 제거). 비과세 자산은 빈 배열. */
  assetClauseKeys: string[][];
  /**
   * 자산별 **파트 종류 → 호 버킷 식별자**(파트가 있는 자산만). 감면소득이 어느 파트 것인지 확정된 자산
   * (§77 한 파트만 요건 충족 — 5B)을 그 파트의 호로 귀속하는 데 쓴다(Q-F2a — 감면 M-8).
   */
  assetPartClauseKeys: Partial<Record<SplitPartKey, string[]>>[];
  /** 자산별 파트 종류 → 세액 계산에서 그 파트가 받은 기본공제(파트 내부 배분 후) — 감면 귀속의 C. */
  assetPartBasic: Partial<Record<SplitPartKey, number>>[];
  /** 자산별 파트 종류 → 파트 소득(과세표준 + 파트 기본공제) — 감면소득을 파트에 귀속하는 데 쓴다. */
  assetPartIncome: Partial<Record<SplitPartKey, number>>[];
  /**
   * §104⑦3호·4호에 모두 해당하는 주택(주택 3채 이상 + 산입 조합원입주권·분양권)을 4호 버킷(`right:`)에 넣은 결과,
   * 3호에만 해당하는 주택과 **합산하지 않게 된** 경우 true — 확인 필요 고지용(`bucketIdOf`). 세액 무영향.
   */
  surchargeClause3And4OverlapSplit: boolean;
  /**
   * 서로 다른 자산의 두 단위가 **다른 버킷**에 있고, 둘 다 §104⑦ 후보를 가지며 **같은 단기 호**(둘 다 §104①2호 또는 둘 다 3호)
   * 후보를 함께 가진 경우 true — 단기 호를 함께 써도 §104⑦의 호가 다르면 합산하지 않는다(현행 유지 · 사용자 결정 2026-11-22,
   * 범위 확대 같은 날). 해석례 미확인 고지용. 세액 무영향.
   */
  surchargeSplitSharesShortTerm: boolean;
  /** 같은 ⑦ 호의 주택이 완화(§104⑧) 여부로 갈려 합산하지 않은 경우 true — 확인 필요 고지용(계획서 Q-9). */
  surchargeReliefRateSplit: boolean;
  /** 같은 ⑦ 호의 주택이 가산율 개정 시행일(2021.6.1.) 전후로 갈려 합산하지 않은 경우 true — 확인 필요 고지용(SR1225-30). 응답에 싣지 않는다. */
  surchargeEraRateSplit: boolean;
} {
  const groupMap = new Map<RateGroup, number[]>();
  const clauseTaxes = new Map<string, ClauseTaxEcho>();
  const assetClauseKeySets = records.map(() => new Set<string>());
  const assetPartClauseKeySets = records.map(() => new Map<SplitPartKey, Set<string>>());
  const assetPartBasic = records.map((): Partial<Record<SplitPartKey, number>> => ({}));
  const assetPartIncome = records.map((): Partial<Record<SplitPartKey, number>> => ({}));
  const assetPartLongResidence = records.map((): Partial<Record<SplitPartKey, number>> => ({}));
  records.forEach((r, i) => {
    if (r.result.isExempt) return;
    const list = groupMap.get(r.rateGroup) ?? [];
    list.push(i);
    groupMap.set(r.rateGroup, list);
  });

  // §104⑤ 크로스 조정용 8호 버킷 누적(위 반환 타입 주석 참조).
  let clause8TaxBase = 0;
  let clause8Tax = 0;
  // §104①1호 버킷(위 반환 타입 주석) — 분양권은 식별자 구분자로 빠진다.
  let clause1BucketTaxBase = 0;
  let clause1BucketTax = 0;
  const assetApplied: (AssetAppliedTax | undefined)[] = [];
  const assetLocalDelta = records.map(() => 0);
  // 자산별 세율(E-14n) — 같은 세율 Map을 공유하는 자산은 한 번만 파싱한다.
  // ⚠️ 신고 단위 세율로 대신하지 말 것 — 연중 시작 행이 있는 해에 자산 세액이 단건과 갈린다.
  const parsedCache = new Map<TaxRatesMap, ReturnType<typeof parseRatesFromMap>>();
  const parsedRatesOf = (assetIdx: number) => {
    const own = records[assetIdx].rates;
    let parsed = parsedCache.get(own);
    if (!parsed) {
      parsed = basis === "local" ? toLocalRates(parsedRatesOnce(own)) : parsedRatesOnce(own);
      parsedCache.set(own, parsed);
    }
    return parsed;
  };
  const splitCtxOf = (i: number): SplitPartRateContext => ({
    ...aggregateSplitContextOf(records[i], incomeAfterOffset[i], allocatedBasic[i], parsedRatesOnce(records[i].rates)),
    ...(partBasic?.[i] ? { partBasicDeduction: partBasic[i] } : {}),
    ...(longResidenceBasic?.[i] ? { longResidenceBasic: longResidenceBasic[i], partLongResidenceBasic: partLongResidence?.[i] } : {}),
  });
  /**
   * 자산 1건의 산출세액 — 토지·건물 취득일이 다른 split 자산은 파트별 세율 + §104⑤ 비교과세.
   * 단건 엔진(`transfer-tax.ts` STEP 7)과 **같은 헬퍼**를 쓴다(이중 진실 방지).
   */
  const assetTaxOf = (i: number) => {
    const assetTaxBase = Math.max(0, incomeAfterOffset[i] - allocatedBasic[i]);
    // 1호가 이겨도 파트(배율 초과 비사업용 토지 · 비주택 토지·건물)를 호별 버킷 합산 단위로 남긴다(§104⑤ — 단건은 넘기지 않는다).
    const memo = splitTaxOfRecord.get(records[i]) ?? new Map<string, ReturnType<typeof resolveSplitAwareTax>>();
    splitTaxOfRecord.set(records[i], memo);
    const key = JSON.stringify([incomeAfterOffset[i], allocatedBasic[i], partBasic?.[i], longResidenceBasic?.[i], partLongResidence?.[i]]);
    const both = memo.get(key) ?? resolveSplitAwareTax(splitCtxOf(i));
    memo.set(key, both);
    const tr = basis === "local" ? both.local : both;
    assetLocalDelta[i] = both.local.calculatedTax - both.calculatedTax;
    // 자산 행의 세율·호·참고 세액 표시 — 다건 세액의 정본은 단건 결과가 아니라 이 판정이다(트랙 B V-5).
    assetApplied[i] = {
      tax: tr.calculatedTax,
      appliedRate: tr.appliedRate,
      progressiveDeduction: tr.progressiveDeduction,
      surchargeRate: tr.surchargeRate,
      rateEcho: filingRateEcho(tr),
      note: tr.shortTermNote,
      hasParts: tr.splitPartDetail !== undefined,
      partRateClauses: splitPartRateClauses(tr.splitPartDetail),
      units: [],
    };
    // 다건 세액은 이 재계산이 정본이다 — 「세율 기산일」 표시 게이트도 이 판정으로 덮는다(D1-3).
    const sd = records[i].result.splitDetail;
    if (sd && basis === "national") sd.partRateBasisApplied = tr.partRateBasisApplied;
    return {
      tax: tr.calculatedTax,
      rate: tr.appliedRate,
      surcharge: tr.surchargeRate,
      rateClause: tr.rateClause,
      reliefRate: tr.surchargeReliefRate,
      /** 자산 단위 과세표준 — 파트가 없는 자산은 이 값이 곧 파트 과세표준이다. */
      taxBase: assetTaxBase,
      /**
       * 자산 단위 「**해당** 호 후보 전부」 — §104⑤ 합산 단위 키(Q2·Q3).
       * `rateClause`(승자)는 그룹핑에 쓰지 않는다 — 「해당 호는 같은데 승자만 갈린」 자산이
       * 나뉘고, 반대로 「해당 호는 다른데 승자만 같은」 자산이 합쳐진다(계획서 E-2).
       */
      candidateClauses: tr.candidateClauses,
      bucketFlatRate: tr.bucketFlatRate,
      /**
       * §104⑤ 합산 단위인 **파트 목록**(있으면).
       * 본문 후단이 「각각을 **별개의 자산**으로 보아」라고 정하므로, 자산 하나가 둘 이상의
       * 호에 걸치면(토지·건물 분리취득 · 한 필지 중 일부만 비사업용) **파트가 곧 합산 단위**다.
       * ⚠️ 파트를 자산 단위 합산 1회로 되돌리면 그 분해가 사라진다 — 특히 부분 비사토는
       *   `calcTax`가 곧바로 폐기된 모델 A를 내므로 P8 정정이 무효화된다(D-12).
       */
      parts: tr.splitPartDetail?.parts,
    };
  };

  // ── §104⑤2호 합산 단위 — 신고 전체(비과세 제외)의 파트, 파트가 없으면 자산 자체 ──────────
  //
  // 합산 단위는 예규가 확정한 **「제104조 각 호별로 합산한 자산」**이다(「기획재정부 재산세제과-536」
  // 2018.6.19. · 국세청 「기준-2018-법령해석재산-0098」[법령해석과-1715] 2018.6.21.).
  // ⇒ **해당 호 집합이 같은 단위끼리** 버킷으로 묶어 합산 1회, 다르면 각자 계산한다.
  //
  // ❌ **재제안 금지 — 「적용세율이 같으면 자산별 합으로 쪼갠다」** (2026-08-02 P11 오류·되돌림)
  //    같은 호 자산의 과세표준 합산은 §104⑤2호 **단서가 아니라 본문**이며 **무조건**이다.
  //    단서는 그 위에서 「그 자산이 **둘 이상의 호**에 해당해 적용세율이 둘 이상이면 합산액에
  //    **각 해당 호별** 세율을 적용해 **큰** 산출세액을 취한다」를 정한 것이다 — 그 MAX는 `calcTax`가
  //    합산 과세표준에 대해 내부에서 수행한다(§104①·⑦ 후단, 교재 사례2 = D-11/P9). 계획서 §D-13.
  //    ⚠️ 단서는 **2019.1.1. 이후 양도분**부터다(법률 제16104호 부칙 제2조②) — 그 전 양도의 복수 호 단위는
  //    `bucketIdOf`가 `provisoMergeId`로 따로 둔다(자산별 큰 세액의 합 · β, 계획서 `transfer-104-5-2-proviso-era.plan.md`).
  //
  // 이력(전부 **세액 변경**):
  //   · 2026-07-29 #591 R7 — 같은 군 안에서 §104⑦1호(+20%p)·3호(+30%p)가 섞이면 첫 자산 세율을
  //     합산 전체에 적용해 입력 순서 의존(324,060,000 ↔ 274,060,000, 도출 280,120,000).
  //   · 2026-08-02 Q2·Q3 — 묶음 키를 승자 세율·`rateClause`가 아니라 **해당 호 집합**(`candidateClauses`)으로
  //     (비사토 3억 + 사업용 2억 224,060,000 ↔ 200,000,000, 도출 204,060,000 · 314,060,000 → 303,620,000).
  //   · 2026-08-02 P12·P13 — 버킷 멤버를 자산이 아니라 **파트**로(D-7 51,000,000 · D-12 23,400,000 ·
  //     `short_term` 432,060,000). 본문 후단이 파트를 「별개의 자산」으로 의제하므로 파트가 합산 단위다.
  //   · 2026-10-16 D1 — 버킷을 세율군 안이 아니라 **신고 전체**에서(배율 초과분 + 다른 세율군의
  //     비사업용 토지 818,960,000 → 826,219,999). 종전 두 분기(`short_term`·그 외)의 복제 규칙을 하나로 합쳤다.
  type ClausePart = Pick<SplitRatePart, "taxBase" | "calculatedTax" | "appliedRate" | "rateClause"> & {
    /** 묶음 키의 **정본** — §104①·⑦ 후단의 승자가 아니라 「해당 호 집합」이다(Q3). */
    candidateClauses: SplitRatePart["candidateClauses"];
    bucketFlatRate: SplitRatePart["bucketFlatRate"];
    /**
     * ⚠️ 파트가 **실어 보낸 입력**을 그대로 쓴다. 재구성하면 dual-truth다 — 토지 파트는
     *   `buildLandRateInput`으로 §104② 기산일을 확정했고, 비사업용 파트는 `nonBusinessLandAreaRatio`를 1로 되돌린 입력이다.
     */
    rateInput: TransferTaxInput;
    surchargeRate?: number;
    surchargeReliefRate?: number;
    /** 파트가 속한 자산의 houses[] 정밀 중과 판정 — 버킷 합산 재계산에 그대로 넘긴다 (F01). */
    mhResult?: MultiHouseSurchargeResult;
    /** 파트가 나온 자산 — 세율군 안분·호 버킷 echo(`assetClauseKeys`)용. */
    assetIdx: number;
    /** 파트(파트가 있는 자산만) — `key`는 `assetPartClauseKeys` echo용, `index`는 `lossParts`와 같은 순서, 소득·기본공제는 세율군 표시용. */
    part?: { kind: SplitRatePart["kind"]; label?: SplitRatePart["label"]; key: SplitPartKey; index: number; income: number; basic: number; perParcelClause?: SplitRatePart["rateClause"] };
  };
  const units: ClausePart[] = [];
  records.forEach((r, i) => {
    if (r.result.isExempt) return;
    const a = assetTaxOf(i);
    const mhResult = r.result.multiHouseSurchargeEvaluation;
    if (a.parts) {
      a.parts.forEach((p, index) => {
        const key = splitPartKeyOf(p);
        assetPartBasic[i][key] = (assetPartBasic[i][key] ?? 0) + p.allocatedBasicDeduction;
        assetPartIncome[i][key] = (assetPartIncome[i][key] ?? 0) + p.taxBase + p.allocatedBasicDeduction;
        if (p.longResidenceBasic) assetPartLongResidence[i][key] = (assetPartLongResidence[i][key] ?? 0) + p.longResidenceBasic;
        units.push({
          taxBase: p.taxBase,
          calculatedTax: p.calculatedTax,
          appliedRate: p.appliedRate,
          rateClause: p.rateClause,
          candidateClauses: p.candidateClauses,
          bucketFlatRate: p.bucketFlatRate,
          rateInput: p.rateInput,
          surchargeRate: p.surchargeRate,
          surchargeReliefRate: p.surchargeReliefRate,
          mhResult,
          assetIdx: i,
          part: {
            kind: p.kind, label: p.label, key, index, income: p.taxBase + p.allocatedBasicDeduction, basic: p.allocatedBasicDeduction,
            ...(p.label ? { perParcelClause: p.rateClause } : {}),
          },
        });
      });
    } else {
      units.push({
        taxBase: a.taxBase,
        calculatedTax: a.tax,
        appliedRate: a.rate,
        rateClause: a.rateClause,
        candidateClauses: a.candidateClauses,
        bucketFlatRate: a.bucketFlatRate,
        // 과세표준이 0인 부분 비사업용 자산(차손 등)이 버킷 대표가 되면 면적 비율이 짝 자산의 과세표준 전체에 10%p × 비율로 묻는다.
        rateInput:
          a.taxBase === 0 && hasPartialNonBusinessLand(r.correctedSingleInput)
            ? { ...r.correctedSingleInput, nonBusinessLandAreaRatio: 1 }
            : r.correctedSingleInput,
        surchargeRate: a.surcharge,
        surchargeReliefRate: a.reliefRate,
        mhResult,
        assetIdx: i,
      });
    }
  });

  /**
   * 세율군 표시 — 부분 비사업용 토지의 사업용 파트는 비사업용 세율군이 아니다(분리 신고와 같은 줄에 싣는다).
   * 다필지 필지별 파트는 파트마다 적용된 호로 정한다 — 자산의 `rateGroup`은 가장 이른 취득일 하나로 정한 값이라 늦게 취득한 필지와 맞지 않는다.
   * 표시 전용이다 — 호 버킷과 세액은 이 분류를 읽지 않고, `rateGroup`(통산·기본공제 축)도 그대로다.
   */
  const unitGroupOf = (u: ClausePart): RateGroup =>
    u.part?.perParcelClause
      ? parcelClauseGroup(u.part.perParcelClause)
      : u.part?.kind === "land" &&
          records[u.assetIdx].rateGroup === "non_business_land" &&
          hasPartialNonBusinessLand(records[u.assetIdx].correctedSingleInput)
        ? "progressive"
        : records[u.assetIdx].rateGroup;
  const splitGroupAssets = new Set(units.filter((u) => unitGroupOf(u) !== records[u.assetIdx].rateGroup).map((u) => u.assetIdx));
  const unitsInGroup = (i: number, group: RateGroup) => units.filter((u) => u.assetIdx === i && unitGroupOf(u) === group);
  for (const i of splitGroupAssets) {
    const own = records[i].rateGroup;
    for (const g of new Set(units.filter((u) => u.assetIdx === i).map(unitGroupOf))) {
      if (g !== own) groupMap.set(g, [...(groupMap.get(g) ?? []), i]);
    }
  }

  /**
   * 버킷 식별자 — `clauseBucketKey`(`short_term` 분기·`computeSplitPartTax`와 **같은 규약**)에
   * **분양권 구분자**를 더한다.
   *
   * 🔒 **load-bearing** — 분양권 2년+의 해당 호는 §104①1호(괄호 60%)라 후보가 `["104-1-1"]`이고,
   *   `clauseBucketKey`는 누진 호가 포함되면 세율을 키에서 빼므로 **사업용 토지와 키가 같다**.
   *   합치면 합산 과세표준 전체에 대표 자산의 규칙이 적용된다(#591 R7이 고친 63,940,000 —
   *   `presale-clause-1-bucket-guard.anchor.test.ts`). 종전에는 `classifyRateGroup`이 분양권을
   *   `short_term` 세율군으로 보내 막았다 — 버킷이 신고 전체 단위가 되며 그 방어선을 여기로 옮겼다.
   *   ❌ 1호를 「누진/단일」로 나눠 합산할지는 **법령 검토가 선행**이다(현행 규약 승계 — 계획서 §2.1).
   * 구분자는 **누진 호가 들어간 키에만** 붙인다 — 세율이 키에 들어가는 단일세율 호(예: 1년 미만 70%,
   *   주택·조합원입주권·분양권 공통)는 같은 호·같은 세율이므로 종전대로 다른 자산과 합산한다.
   *
   * **권리 구분자**(`right:`) — §104⑦은 1호(1세대 2주택)·2호(1주택과 조합원입주권 또는 분양권 1개)·3호(1세대 3주택 이상)·
   *   4호(주택과 조합원입주권 또는 분양권의 수의 합이 3 이상)를 각 호로 따로 두는데, 호 표지(`RateClause`)는 가산율만 보아
   *   `104-7-1`(1·2호)·`104-7-3`(3·4호) 둘뿐이다. 그대로 묶으면 §104⑤2호 단서의 「동일한 호」가 아닌 1호·2호(3호·4호) 주택이
   *   과세표준을 합산한다(실측 1호 + 2호 520,510,000 → 호별 486,620,000 — `surcharge-clause-right-bucket.anchor.test.ts`).
   *   ⇒ 중과 호 후보가 있고 정밀 판정이 권리를 센 세대(`surchargeHouseholdHasCountedRight` — 신고서 ③ 코드의 «주택과 조합원입주권
   *   또는 분양권» 열과 같은 술어)이면 **식별자에만** 구분자를 붙인다. 호 키(`key`)·통산 키·신고서 코드·`RateClause`는 그대로다.
   *   ⚠️ 3호·4호에 모두 해당하는 주택(주택 3채 이상 + 산입 권리)은 해석례를 찾지 못했다 — 신고서 코드(`withRight`)와 같이 4호로
   *   보고, 그 선택으로 3호 주택과 갈릴 때만 확인 필요를 고지한다(`surchargeClause3And4OverlapSplit`).
   *   단건 파트 묶음·감면 파트 호(`provisoMergeId`의 「세 곳」)는 **한 자산 안**의 파트끼리만 비교하고, 권리 산입 여부는 세대
   *   판정이라 한 자산의 파트가 모두 같다 — 그쪽에는 구분자가 필요 없다.
   */
  const surchargeRightOf = (u: ClausePart) =>
    (u.candidateClauses ?? []).some((c) => c === "104-7-1" || c === "104-7-3") &&
    surchargeHouseholdHasCountedRight(records[u.assetIdx].result);
  const bucketIdOf = (u: ClausePart, n: number) => {
    const key = clauseBucketKey(u.candidateClauses, u.appliedRate, n, u.bucketFlatRate);
    // 단일세율(`bucketFlatRate`)이 키에 들어간 버킷은 1호 후보가 있어도 «단일세율 호» 버킷이다(Q-F1 α) —
    // 같은 호·같은 세율이므로 다른 자산과 합산한다(아래 주석의 마지막 문단).
    const presaleProgressiveKey =
      records[u.assetIdx].item.propertyType === "presale_right" &&
      u.bucketFlatRate === undefined &&
      (u.candidateClauses ?? []).some((c) => PROGRESSIVE_RATE_CLAUSES.has(c));
    // §104⑤2호 단서 시행 전(2019.1.1. 전 양도)의 복수 호 단위는 합산하지 않는다 — 식별자만 단위별로(`provisoMergeId`).
    const mergeId = provisoMergeId(key, u.candidateClauses, u.rateInput.transferDate, n, basis); // SR1225-86 — 지방 기준은 지방세법 단서 시행일
    const clauseId = presaleProgressiveKey ? `presale:${mergeId}` : surchargeRightOf(u) ? `right:${mergeId}` : mergeId;
    // §104⑧ 완화 — 같은 ⑦ 호라도 가산율이 다르면 따로 계산해 합한다(2026-12-23 사용자 결정 Q-9: 합산해 높은 세율을 적용할 명문이 없다).
    //   묶으면 첫 자산의 가산율이 합산 전체에 걸려 입력 순서로 세액이 갈린다. 지방 기준도 지방세법 §103의3⑪ 가산율로 같은 축에서 갈린다.
    // SR1225-30 — 가산율 개정 시행일이 낀 과세기간(2021년)의 시행일 전 양도는 같은 ⑦ 호라도 가산율이 달라 따로 계산해 더한다(사용자 결정 Q-16).
    //   채택 호가 아니라 **후보 호**로 판정한다 — 단기세율이 이긴 주택도 ⑦ 호를 후보로 가진다. 완화(`relief:`)는 2026년 이후라 겹치지 않는다.
    const eraId =
      (u.candidateClauses ?? []).some((c) => c === "104-7-1" || c === "104-7-3") &&
      surchargeEraSplitRate(u.rateInput.transferDate, "multi_house_2") !== undefined
        ? `era:${clauseId}`
        : clauseId;
    const id = u.surchargeReliefRate === undefined ? eraId : `relief:${eraId}`;
    return { key, id, mergeId, clauseId, eraId };
  };
  const unitIds = units.map((u, n) => bucketIdOf(u, n));
  const buckets = new Map<string, { key: string; members: ClausePart[] }>();
  units.forEach((u, n) => {
    const { key, id } = unitIds[n];
    const bucket = buckets.get(id);
    if (bucket) bucket.members.push(u);
    else buckets.set(id, { key, members: [u] });
  });
  // 3호·4호 겹침 — 주택 수(권리 제외)는 정밀 판정의 유효 주택 수에서 산입 권리 수를 뺀 값이다(판정이 없으면 고지하지 않는다).
  const isClause3And4Overlap = (u: ClausePart) => {
    if (!(u.candidateClauses ?? []).includes("104-7-3") || !surchargeRightOf(u)) return false;
    const r = records[u.assetIdx].result;
    const ev = r.multiHouseSurchargeEvaluation ?? r.surchargeEcho;
    return ev !== undefined && ev.effectiveHouseCount - (ev.countedRightCount ?? 0) >= 3;
  };
  // 구분자가 없었다면 같은 버킷이었을 단위(식별자 = 겹침 단위의 구분자 앞 식별자)는 같은 호 키·권리 미산입 — 곧 3호에만 해당하는 주택이다.
  const surchargeClause3And4OverlapSplit = units.some(
    (u, n) => isClause3And4Overlap(u) && unitIds.some((v) => v.clauseId === unitIds[n].mergeId),
  );
  const surchargeReliefRateSplit = unitIds.some((u, n) =>
    // 과세표준이 0인 단위(차손)는 나눠 계산한 세액이 없다
    units[n].taxBase > 0 && unitIds.some((v, m) => units[m].taxBase > 0 && v.eraId === u.eraId && v.id !== u.id),
  );
  // SR1225-30 — 가산율 연혁(2021.6.1.)으로 갈린 경우. 완화 고지(`surchargeReliefRateSplit`)와 따로 둔다.
  const surchargeEraRateSplit = unitIds.some((u, n) =>
    units[n].taxBase > 0 && unitIds.some((v, m) => units[m].taxBase > 0 && v.clauseId === u.clauseId && v.eraId !== u.eraId),
  );
  // ⑦의 호가 달라 갈린 두 중과 단위가 같은 단기 호(§104①2호 또는 3호)를 함께 후보로 가진 경우 — 넓게 읽으면(단기 호 공유 =
  // 「동일한 호」) 합산 과세표준에 ⑦ 세율까지 적용해 세액이 커진다(실측 1~2년 ⑦1+⑦2 1,198,500,000 ↔ 1,232,435,000). 현행은 합산하지 않고 고지만.
  // 단서 시행 전(식별자가 단위별 — `mergeId !== key`)·같은 자산의 파트끼리·같은 버킷은 이 쟁점이 아니다.
  // 분양권은 ⑦ 후보가 없어(`SURCHARGE_SUBJECT_PROPERTY_TYPES`에 없다) 아래 ⑦ 요건에서 이미 빠진다.
  const shortClausesOf = (u: ClausePart) =>
    (u.candidateClauses ?? []).some((c) => c === "104-7-1" || c === "104-7-3")
      ? (u.candidateClauses ?? []).filter((c) => c === "104-1-2" || c === "104-1-3")
      : [];
  const provisoInForce = (n: number) => unitIds[n].mergeId === unitIds[n].key;
  const surchargeSplitSharesShortTerm = units.some(
    (u, n) =>
      provisoInForce(n) &&
      units.some(
        (v, m) =>
          // 방어용 — 현행 구조상 도달 불가: 같은 자산의 파트는 세대 판정(⑦ 호·right: 구분)이 같아 같은 단기 호면 같은 버킷이다.
          v.assetIdx !== u.assetIdx &&
          provisoInForce(m) &&
          unitIds[m].clauseId !== unitIds[n].clauseId &&
          shortClausesOf(u).some((c) => shortClausesOf(v).includes(c)),
      ),
  );

  /** 세율군별 표시 재료 — 그 세율군이 걸친 버킷과, 버킷 안 그 세율군 몫의 과세표준. */
  const groupTax = new Map<RateGroup, number>();
  const groupTouched = new Map<RateGroup, { bucketBase: number; bucketRate: number; groupBase: number; rep: ClausePart }[]>();
  for (const [id, { key, members }] of buckets) {
    const bucketBase = members.reduce((s, p) => s + p.taxBase, 0);
    let bucketTax: number;
    let bucketRate: number;
    let bucketCalc: ReturnType<typeof calcTax> | undefined;
    if (members.length === 1) {
      bucketTax = members[0].calculatedTax;
      bucketRate = members[0].appliedRate;
    } else {
      // 같은 호 → 과세표준을 **합산해 1회** 계산한다(§104⑤2호 본문 · 예규). 파트별 floor 합산은 floor 횟수
      // 차이로 ±N원 어긋난다(일괄양도 일체과세 70% 사례 28이 이 경로다).
      // 합산 재계산은 대표 단위(members[0])의 입력·판정을 쓴다 — 같은 호라 세율 규칙이 같고, 세율도 그 자산의 것(E-14n).
      const tr = calcTax(bucketBase, parsedRatesOf(members[0].assetIdx), members[0].rateInput, members[0].mhResult);
      bucketTax = tr.calculatedTax;
      bucketRate = tr.appliedRate;
      bucketCalc = tr;
    }
    // 자산 열의 표시 재료 — 합산이 실제로 적용한 호·세율과, 승자가 갈린 버킷의 몫(세액 무영향).
    const shares = bucketCalc && bucketSharesWhenWinnerDiffers(members, bucketCalc, members.map((p) => records[p.assetIdx].sortId));
    members.forEach((p, n) => {
      if (p.taxBase <= 0) return;
      assetApplied[p.assetIdx]!.units.push({
        ...(p.part ? { partIndex: p.part.index, partName: p.part.label ?? p.part.kind } : {}),
        taxBase: p.taxBase,
        calculatedTax: p.calculatedTax,
        appliedRate: p.appliedRate,
        surchargeRate: p.surchargeRate,
        applied: bucketCalc
          ? { rateClause: bucketCalc.rateClause, appliedRate: bucketCalc.appliedRate, surchargeReliefRate: bucketCalc.surchargeReliefRate }
          : { rateClause: p.rateClause, appliedRate: p.appliedRate, surchargeReliefRate: p.surchargeReliefRate },
        ...(shares?.[n] ? { share: shares[n] } : {}),
      });
    });
    clauseTaxes.set(id, { key, tax: bucketTax, taxBase: bucketBase });
    for (const p of members) {
      assetClauseKeySets[p.assetIdx].add(id);
      if (p.part) {
        const byKey = assetPartClauseKeySets[p.assetIdx];
        byKey.set(p.part.key, (byKey.get(p.part.key) ?? new Set<string>()).add(id));
      }
    }

    // §104⑤ **크로스 조정**(부동산 8호 ↔ 주식 9호)용 echo — 본문 후단이 「제1항제8호 및 제9호의 자산은
    // **동일한 자산으로 보고**」라 정하므로 8호 몫을 분리해 내보낸다.
    // 🔒 **식별자가 정확히 `"104-1-8"`인 버킷만** 잡는다(계획서 §5-B **G-2 — 좁은 해석**). 단기(1~2년)
    //   비사토는 후보가 `{104-1-2, 104-1-8}`이라 키가 `"104-1-2+104-1-8|…"`다. 그것까지 8호로 묶으면 세율이
    //   8호 표로 바뀌어 **세액이 오르고** §104⑤2호 단서와도 충돌 소지가 있다 ⇒ 「법 근거 없이 불리 적용 금지」.
    // ⚠️ 세율군 세액으로 대신할 수 없다 — 세율군은 표시 축이고 호 버킷이 세액 축이다.
    if (id === "104-1-8") {
      clause8TaxBase += bucketBase;
      clause8Tax += bucketTax;
    } else if (id === "104-1-1") {
      // §104①1호(일반 누진) — 크로스 조정 레이어가 기타자산 1호와 한 버킷으로 재합산한다.
      clause1BucketTaxBase += bucketBase;
      clause1BucketTax += bucketTax;
    }

    const baseByGroup = new Map<RateGroup, number>();
    for (const p of members) {
      const g = unitGroupOf(p);
      baseByGroup.set(g, (baseByGroup.get(g) ?? 0) + p.taxBase);
    }
    for (const [g, share] of allocateBucketTax(bucketTax, bucketBase, baseByGroup)) {
      groupTax.set(g, (groupTax.get(g) ?? 0) + share);
      const touched = groupTouched.get(g) ?? [];
      touched.push({
        bucketBase,
        bucketRate,
        groupBase: baseByGroup.get(g)!,
        rep: members.find((p) => unitGroupOf(p) === g)!,
      });
      groupTouched.set(g, touched);
    }
  }

  const out: GroupTaxResult[] = [];
  for (const [group, idxList] of groupMap) {
    /** 자산이 여러 세율군에 걸치면 그 군에 든 파트 몫만, 아니면 자산 전체 값 */
    const sumParts = (i: number, pick: (part: NonNullable<ClausePart["part"]>) => number, whole: number) =>
      splitGroupAssets.has(i) ? unitsInGroup(i, group).reduce((s, u) => s + (u.part ? pick(u.part) : 0), 0) : whole;
    const grossOf = (i: number) => sumParts(i, (p) => records[i].lossParts?.[p.index]?.income ?? 0, records[i].income);
    const incomeOf = (i: number) => sumParts(i, (p) => p.income, incomeAfterOffset[i]);
    const basicOf = (i: number) => sumParts(i, (p) => p.basic, allocatedBasic[i]);
    const groupGrossGain = idxList.reduce((s, i) => s + Math.max(0, grossOf(i)), 0);
    const groupGrossLoss = idxList.reduce((s, i) => s + Math.max(0, -grossOf(i)), 0);
    const groupIncomeAmount = idxList.reduce((s, i) => s + incomeOf(i), 0);
    const groupBasicDeduction = idxList.reduce((s, i) => s + basicOf(i), 0);
    const groupTaxBase = Math.max(0, groupIncomeAmount - groupBasicDeduction);
    const groupCalculatedTax = groupTax.get(group) ?? 0;
    const touched = groupTouched.get(group) ?? [];
    const groupParts = units.filter((p) => unitGroupOf(p) === group);

    let appliedRate: number;
    let surchargeRate: number | undefined;
    let progressiveDeduction: number;
    if (group === "short_term") {
      // 표시용 최고세율 — 과세표준 > 0인 버킷에서만 고른다(`pickDisplayRate`). 통산으로 0원이 된
      // 70% 자산이 40% 자산의 군 세율을 70%로 덮어 쓰던 결함의 수정이다.
      appliedRate = pickDisplayRate(touched.map((t) => ({ taxBase: t.bucketBase, rate: t.bucketRate })));
      surchargeRate = undefined;
      progressiveDeduction = 0;
    } else {
      /**
       * 버킷이 **하나뿐이면** 그 버킷을 만든 계산이 곧 그룹의 세율·누진공제다 — 표시 메타로 승계한다.
       *
       * 🔴 종전에는 `calcTax`의 `.calculatedTax`만 취하고 `appliedRate`·`progressiveDeduction`을
       *    **버렸다**. 그 자리에 파트별 **standalone 최고세율**과 리터럴 `0`을 실어, 같은 호
       *    두 자산을 합산한 화면이 「적용 호가 둘 이상 · 최고세율 38%」로 표시됐다 —
       *    실제로는 호가 **하나**고 합산 과세표준에 **40%**가 적용됐다(제보 2026-09-16:
       *    399,400,000 × 40% − 25,940,000 = 133,820,000).
       * 파트 타입(`SplitRatePart`)에는 누진공제가 없다 — 그 세율군 몫의 과세표준으로 한 번 더 계산해
       * **메타만** 얻는다. 세액은 건드리지 않고, 아래 항등식 검산이 어긋나면 버린다(세율군을 넘는 버킷의
       * 안분 몫은 대개 단일 산식으로 재현되지 않는다 → 「(호별 합계)」 표시).
       */
      let onlyBucketMeta: { appliedRate: number; progressiveDeduction: number } | undefined;
      if (touched.length === 1) {
        const t = touched[0];
        const tr = calcTax(t.groupBase, parsedRatesOf(t.rep.assetIdx), t.rep.rateInput, t.rep.mhResult);
        onlyBucketMeta = { appliedRate: tr.appliedRate, progressiveDeduction: tr.progressiveDeduction };
      }
      /**
       * 승계한 메타로 **그룹 산출세액을 재현할 수 있을 때만** 채택한다.
       * 재현하지 못하면 표시가 거짓 등식이 되므로 종전 규약(최고세율 · 0)으로 남긴다 —
       * 그때는 소비부가 「단일 산식으로 표시할 수 없다」로 분기한다(PR #1640).
       * 검산도 세액과 같은 `applyRate`로 한다 — double 곱 floor는 95,000,000 × 0.35를 33,249,999로 내려
       * 호 하나인 군을 「재현 불가」로 오판했다(결과뷰 리뷰 R-c05-02).
       */
      const metaReproducesTax =
        onlyBucketMeta !== undefined &&
        applyRate(groupTaxBase, onlyBucketMeta.appliedRate) - onlyBucketMeta.progressiveDeduction ===
          groupCalculatedTax;
      // 버킷이 둘 이상이면 호마다 누진공제가 달라 그룹 단위로 합산 표시할 수 없다 — 0을 유지한다.
      appliedRate = metaReproducesTax
        ? onlyBucketMeta!.appliedRate
        : pickDisplayRate(groupParts.map((p) => ({ taxBase: p.taxBase, rate: p.appliedRate }))); // 표시용 최고세율
      // 중과분도 **세율과 같은 후보 집합**에서 고른다 — 다른 호에서 나오면 `+N%p`가 거짓이 된다.
      surchargeRate = pickDisplayRate(groupParts.map((p) => ({ taxBase: p.taxBase, rate: p.surchargeRate ?? 0 })));
      progressiveDeduction = metaReproducesTax ? onlyBucketMeta!.progressiveDeduction : 0;
    }

    out.push({
      group,
      assetIds: idxList.map((i) => records[i].item.propertyId),
      groupGrossGain,
      groupGrossLoss,
      groupIncomeAmount,
      groupBasicDeduction,
      groupTaxBase,
      groupCalculatedTax,
      appliedRate,
      surchargeRate,
      progressiveDeduction,
    });
  }

  return {
    groupTaxes: out,
    assetApplied,
    clause8TaxBase,
    clause8Tax,
    clause1BucketTaxBase,
    clause1BucketTax,
    clauseTaxes,
    assetLocalDelta,
    assetClauseKeys: assetClauseKeySets.map((set) => [...set]),
    assetPartClauseKeys: assetPartClauseKeySets.map((byKind) =>
      Object.fromEntries([...byKind].map(([kind, ids]) => [kind, [...ids]])),
    ),
    assetPartBasic,
    assetPartIncome, assetPartLongResidence,
    surchargeClause3And4OverlapSplit,
    surchargeSplitSharesShortTerm,
    surchargeReliefRateSplit,
    surchargeEraRateSplit,
  };
}

// ============================================================
// M-6: 전체 누진세율 (방법 A)
// ============================================================
