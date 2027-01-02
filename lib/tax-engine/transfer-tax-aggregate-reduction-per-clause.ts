/**
 * 다건 감면의 **§90① 입력** — 감면대상소득 버킷(B) · 기본공제 흡수(C) · 호별 산정(재산세과-3820).
 *
 * `transfer-tax-aggregate-reduction-step.ts` 800줄 정책 분리(2026-11-01). 감면 3단계가 이 값을 읽는다.
 */

import { reducedPartKindsOf } from "./reduction-part-wise";
import { PUBLIC_RENTAL_LAND, PUBLIC_RENTAL_LAND_PRIOR } from "./public-rental-land-reduction";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import type { TransferTaxResult } from "./transfer-tax";
import type { SplitPartKey } from "./transfer-tax-split-part-key";
import type { ReductionPartWise } from "./public-expropriation-reduction";
import { reductionPartWiseOf } from "./reduction-part-wise";
import type { ReducibleIncomeBucket } from "./types/transfer-result.types";
import type { ReductionClauseRow, TransferTaxItemInput } from "./types/transfer-aggregate.types";
import type { ClauseTaxEcho } from "./transfer-tax-aggregate-group-tax";
import type { ReducibleAfterLoss } from "./transfer-tax-aggregate-reducible-loss-share";

/** 집계가 자산별로 들고 있는 최소 정보 — 본 모듈이 읽는 부분만 좁혀 받는다. */
export interface AggregateAssetRecord {
  item: TransferTaxItemInput;
  result: TransferTaxResult;
  /** 자산 순서 키(`AssetRecord.sortId`) — 없으면 propertyId. */
  sortId?: string;
  /** 영 §167의2② 반영 후 B′ — 없으면 통산 전 B(`bucketsOfRecord`). */
  reducibleAfterLoss?: ReducibleAfterLoss;
}

/**
 * 자산 결과에서 §90①의 감면대상소득 버킷을 꺼낸다 — 없으면 단일 버킷으로 합성한다.
 *
 * 합성이 정확한 유형은 `reducibleIncome`이 **감면율 前 B**인 것들이다(§97 계열·legacy 장기임대·
 * legacy 신축·하이브리드 — 율은 `aggregateReductionRate`). 율이 이미 박혀 있는 §77 계열은
 * 합성으로는 복원되지 않아 스스로 버킷을 싣는다.
 */
export function bucketsOf(result: TransferTaxResult): ReducibleIncomeBucket[] {
  const declared = result.reducibleIncomeBuckets;
  if (declared && declared.length > 0) return declared;
  const income = result.reducibleIncome ?? 0;
  return income > 0 ? [{ income, rate: result.aggregateReductionRate ?? 1 }] : [];
}

export function sumBucketIncome(buckets: ReducibleIncomeBucket[]): number {
  return buckets.reduce((s, b) => s + b.income, 0);
}

/**
 * §90①의 **B — 감면대상 양도소득금액**(세액감면형, 자산 1건).
 *
 * §103② 1단계(「감면소득금액 **외**의 양도소득금액에서 먼저 공제」)를 **자산별 배분**에서도
 * 적용하려면 같은 B가 필요하다. 이 모듈이 이미 `nonReducibleIncome` 총액으로 쓰고 있던 값이라
 * **여기서 내보내 단일 소스로 삼는다** — 배분 쪽에서 따로 유도하면 표시와 감면액이 갈린다.
 */
export function reducibleIncomeOf(record: AggregateAssetRecord): number {
  if (record.result.isExempt) return 0;
  return sumBucketIncome(bucketsOfRecord(record));
}

/**
 * 감면액 산식·§103② 배분·자산별 표시가 읽는 B — 영 §167의2② 반영 후(B′, `transfer-tax-aggregate-reducible-loss-share.ts`).
 * ⚠️ 감면 재계산 경로의 **진입 판정**은 통산 전 값(`result.reducibleIncome`)으로 한다 —
 *    B′가 0이라고 빠지면 레거시 합산이 단건 감면액을 그대로 더한다(계획서 §4.4 C-1).
 */
export function bucketsOfRecord(record: AggregateAssetRecord): ReducibleIncomeBucket[] {
  return record.reducibleAfterLoss?.buckets ?? bucketsOf(record.result);
}

/** 자산 결과 `reducibleIncome`의 B′ 판(§77 계열은 감면율이 박힌 값) — 자산별 배분 가중치·표시용. */
export function reducibleIncomeOfRecord(record: AggregateAssetRecord): number {
  if (record.result.isExempt) return 0;
  return record.reducibleAfterLoss?.reducibleIncome ?? record.result.reducibleIncome ?? 0;
}

/**
 * §90①의 `(B − C) × E` — 기본공제 C를 **감면율이 낮은 버킷부터** 흡수시키고 율을 곱한다.
 *
 * 「소득세법」 §103②은 감면소득 **내부의** 흡수 순서를 정하지 않는다. 낮은 율부터 태우는 것은
 * 국세청 해석(부동산거래관리과-0893, 2011.10.20. — 감면율이 다른 자산을 같은 날 양도하면 감면율이 낮은
 * 양도소득금액에서 먼저 공제)과 §77(현금·채권)·§77의2(현금·대토) 단건 산식이 같은 방향이다. 다건의 자산 간
 * 배분(`allocateBasicDeduction` 2단계)도 같은 순서를 쓴다.
 *
 * ⚠️ 절사는 버킷 **안에서** 한다 — 조문이 `(B − C)`를 먼저 만들고 그 뒤에 E를 곱하기 때문이다.
 */
export function absorbBasicDeduction(buckets: ReducibleIncomeBucket[], basicDeduction: number): number {
  return bucketsAfterBasic(buckets, basicDeduction).reduce((rated, b) => rated + applyRate(b.income, b.rate), 0);
}

/** 감면율의 정수 눈금(100만분) — 원 미만을 버리지 않은 감면대상금액을 정수로 센다. */
export const REDUCTION_RATE_SCALE = 1_000_000;

/** `absorbBasicDeduction`의 절사 전 값 × `REDUCTION_RATE_SCALE` — §104⑤ 감면 후 비교가 절사 잔액을 빼는 데 쓴다. */
export function exactAbsorbed(buckets: ReducibleIncomeBucket[], basicDeduction: number): bigint {
  return bucketsAfterBasic(buckets, basicDeduction).reduce(
    (sum, b) => sum + BigInt(b.income) * BigInt((b.rate * REDUCTION_RATE_SCALE).toFixed(0)),
    BigInt(0),
  );
}

/**
 * 버킷에 남은 `B − C` — 감면율이 낮은 버킷부터 뺀다(감면율 오름차순). 율이 같은 버킷 사이는 법이 순서를 정하지 않고 결과는
 * 조각마다의 원 미만 절사만 다르다 — 목록 순서를 따르지 않도록 작은 조각부터 빼되, 어느 한 조각을 먼저 빼는 쪽이 절사 뒤
 * 감면대상금액이 더 크면 그쪽을 쓴다.
 */
function bucketsAfterBasic(buckets: ReducibleIncomeBucket[], basicDeduction: number): ReducibleIncomeBucket[] {
  const sorted = [...buckets].sort((x, y) => x.rate - y.rate || x.income - y.income);
  const absorb = (order: ReducibleIncomeBucket[]) => {
    let remaining = Math.max(0, basicDeduction);
    return order.map((b) => {
      const absorbed = Math.min(remaining, b.income);
      remaining -= absorbed;
      return { ...b, income: b.income - absorbed };
    });
  };
  // 먼저 빼는 조각이 결과를 바꾸는 곳은 공제가 일부만 닿는 감면율 묶음 하나다 — 그 묶음만 견준다(조각마다 전체를 다시 정렬하면
  // 후보 탐색 한 번에 조각 수의 제곱만큼 배열을 만든다).
  let available = Math.max(0, basicDeduction);
  for (let from = 0, to = 0; from < sorted.length && available > 0; from = to) {
    let total = 0;
    for (; to < sorted.length && sorted[to].rate === sorted[from].rate; to++) total += sorted[to].income;
    if (total <= available) {
      available -= total;
      continue;
    }
    const group = sorted.slice(from, to);
    const full = group.map((b) => applyRate(b.income, b.rate));
    const ratedWith = (first: number) => {
      let remaining = available;
      const left = (k: number) => {
        const absorbed = Math.min(remaining, group[k].income);
        remaining -= absorbed;
        return absorbed === 0 ? full[k] : applyRate(group[k].income - absorbed, group[k].rate);
      };
      let sum = left(first);
      for (let k = 0; k < group.length; k++) if (k !== first) sum += left(k);
      return sum;
    };
    let [first, best] = [0, ratedWith(0)];
    for (let k = 1; k < group.length; k++) {
      const value = ratedWith(k);
      if (value > best) [first, best] = [k, value];
    }
    return absorb([...sorted.slice(0, from), group[first], ...group.filter((_, k) => k !== first), ...sorted.slice(to)]);
  }
  return absorb(sorted);
}

/**
 * 자산 하나의 §90① `B − C`(전체 누진 경로, 감면율을 곱하기 전). 파트마다 감면율이 정해진 자산(§77의3 — 필지 · 토지·건물)은 세액 계산이 **그 감면율의
 * 파트에 준** 기본공제를 뺀다 — 합쳐서 낮은 율부터 빼면, 높은 율에 먼저 준 순서 후보에서 과세표준과 감면이 서로 다른 순서를 쓴다.
 */
export function reducibleAfterBasicOf(record: AggregateAssetRecord, basic: number, basicByKind: Partial<Record<PartKind, number>> | undefined): ReducibleIncomeBucket[] {
  const buckets = bucketsOfRecord(record);
  const tiers = appliedPartWiseOf(record.result)?.parcels?.tiers;
  if (!tiers || !basicByKind || Object.keys(basicByKind).length === 0) return bucketsAfterBasic(buckets, basic);
  return buckets.flatMap((b) => {
    const keys = tiers.find((t) => t.rate === b.rate)?.keys ?? [];
    return bucketsAfterBasic([b], keys.reduce((t, k) => t + (basicByKind[k] ?? 0), 0));
  });
}

/**
 * F-9 — 호별 산정 입력. `aggregateByGroup`의 호 버킷 echo + 자산별 기본공제 배분.
 * §104⑤에서 「전체 누진」이 채택되면 호출측이 넘기지 않는다(Q-2 — 합산 유지).
 */
export interface PerClauseContext {
  clauseTaxes: Map<string, ClauseTaxEcho>;
  assetClauseKeys: string[][];
  /** 자산별 파트 종류 → 호 버킷 식별자(`aggregateByGroup` echo). 없으면 귀속하지 않는다. */
  assetPartClauseKeys?: Partial<Record<PartKind, string[]>>[];
  /** 자산별 파트 종류 → 세액 계산에서 그 파트가 받은 기본공제(`aggregateByGroup` echo). */
  assetPartBasic?: Partial<Record<PartKind, number>>[];
  /** 자산별 파트 종류 → 파트 소득(`aggregateByGroup` echo). */
  assetPartIncome?: Partial<Record<PartKind, number>>[];
  allocatedBasic: number[];
  /** 자산별 장기거주주택 초과분 — 과세표준(D)에서만 빠져, 호마다 감면대상소득(B − C)의 합이 D를 넘는 만큼만 그 자산의 C로 본다(계획서 Q-10). */
  longResidenceExcess?: readonly number[];
}

/** 파트 식별자 — 토지·건물 파트는 종류, 다필지 필지별 세율 파트는 종류 + 필지 이름(`splitPartKeyOf`). */
export type PartKind = SplitPartKey;

/**
 * 감면 자산이 §90① A·D를 읽을 **호 버킷**.
 *
 * 파트가 한 호에만 있으면 그 호다. 파트가 둘 이상의 호에 걸쳐도, 「조세특례제한법」 §77에서 **한 파트만**
 * 「소급 2년 이전 취득」 요건을 채우면(5B — `partWise`) 감면소득은 그 파트의 양도소득금액이라 **그 파트의
 * 호**로 귀속한다 — 안분이 아니라 귀속이 확정돼 있다(Q-F2a, `transfer-104-5-split-nonhouse-followups.plan.md` §2).
 * 감면 파트 자체가 둘 이상의 호에 걸치면(주택 토지 + 배율 초과분) 귀속할 수 없어 종전 키 그대로 둔다(합산 + 안내).
 */
export function reductionClauseKeysOf(i: number, record: AggregateAssetRecord, ctx: PerClauseContext): string[] {
  return reductionAttributionOf(i, record, ctx)?.keys ?? ctx.assetClauseKeys[i];
}

/**
 * 귀속이 성립하면 그 호와 **감면 파트가 세액 계산에서 받은 기본공제**(§90①의 C).
 * C를 그 값으로 잡아야 분모 D(그 호 버킷의 과세표준 — 파트 내부 기본공제 배분 후)와 축이 같다. 자산 단위 식
 * `배분 기본공제 − (통산 후 소득 − 통산 전 감면소득)`은 차손이 감면 제외 파트에 닿으면 C를 과대로 잡는다(리뷰 #3).
 */
function reductionAttributionOf(
  i: number,
  record: AggregateAssetRecord,
  ctx: PerClauseContext,
): { keys: string[]; basic: number } | undefined {
  if (ctx.assetClauseKeys[i].length <= 1) return undefined;
  const partWise = appliedPartWiseOf(record.result);
  if (!partWise) return undefined;
  const byKind = ctx.assetPartClauseKeys?.[i] ?? {};
  // §155⑳ 특례 자산은 파트가 주택분·배율 초과분이라 토지·건물 귀속이 성립하지 않는다.
  if (byKind.housing) return undefined;
  const kinds = reducedPartKindsOf(partWise);
  const own = [...new Set(kinds.flatMap((k) => byKind[k] ?? []))];
  if (own.length !== 1) return undefined;
  return { keys: own, basic: basicOnReducibleParts(record, kinds, ctx.assetPartBasic?.[i] ?? {}) };
}

/** 현금·채권 보상이 섞이거나 일부만 감면될 수 있는 유형 — 나뉘지 않았을 때의 안내 사유가 다르다(`PART_DIVIDED_TYPES`). */
// `self_farming_inherited`는 경작기간만 피상속인 것을 더한(영 §66⑪) 같은 §69 감면이다 — 본인 경작과 똑같이 나눈다.
const CASH_OR_PARTIAL_TYPES = ["public_expropriation", "self_farming", "self_farming_inherited"];
/** 파트별 귀속을 실측으로 확인한 감면 유형(계획서 Q-2 · §97의10은 T27-35) — 다른 유형은 재기 전까지 합산 + 안내로 둔다. */
const WHOLE_ASSET_PART_TYPES: ReadonlySet<string> = new Set([...CASH_OR_PARTIAL_TYPES, PUBLIC_RENTAL_LAND, PUBLIC_RENTAL_LAND_PRIOR]);
/**
 * 파트 · 필지마다 호별로 나누는 감면 중, 나뉘지 않았으면 현금·채권 보상이 섞였거나 일부만 감면돼서인 것.
 * §97의10은 보상 구성 · 부분 감면이 없어 넣지 않는다(T27-35).
 */
export const PART_DIVIDED_TYPES: ReadonlySet<string> = new Set([...CASH_OR_PARTIAL_TYPES, "self_farming_incorp", "replacement_land_comp", "gb_designated_land"]);

/**
 * 자산의 양도소득금액 **전부**가 하나의 감면율로 감면되는 자산은 각 파트의 감면소득이 그 파트의 소득과 같다 —
 * 비율을 가정해 나누는 것이 아니라 값이 이미 정해져 있다. 그래서 파트별로 그 호에 귀속해 각호별로 산정한다
 * (재산세과-3820 · 서면5팀-57 · 서면4팀-4036. 한 자산의 파트를 다룬 정면 해석은 없다 — 계획서
 * `transfer-split-both-parts-reduction-per-clause.plan.md` §1.2).
 *
 * 버킷이 둘(현금·채권 혼합)이면 파트 몫을 입력이 정하지 않으므로 `undefined`(합산 + 안내)다.
 * C는 그 파트가 세액 계산에서 받은 기본공제 — 분모 D와 축이 같다. 파트 순서는 종류명으로 고정한다.
 */
function wholeAssetPartSlicesOf(
  i: number,
  record: AggregateAssetRecord,
  ctx: PerClauseContext,
): { key: string; buckets: ReducibleIncomeBucket[]; basic: number }[] | undefined {
  if (ctx.assetClauseKeys[i].length <= 1) return undefined;
  const { result } = record;
  const partWise = appliedPartWiseOf(result);
  if (!WHOLE_ASSET_PART_TYPES.has(result.reductionTypeApplied ?? "") && !partWise?.parcels) return undefined;
  // 다필지는 요건을 채운 필지마다 소득 전부가 감면대상이라 그 필지들만 같은 방식으로 나눈다.
  if (partWise && !partWise.parcels) return undefined;
  const byKind = ctx.assetPartClauseKeys?.[i] ?? {};
  // §155⑳ 특례 자산의 주택분·배율 초과분 파트는 재지 않았다.
  if (byKind.housing) return undefined;
  const kinds = (Object.keys(byKind) as PartKind[]).filter((k) => !partWise?.parcels || partWise.parcels.eligibleKeys.includes(k)).sort();
  if (kinds.some((k) => byKind[k]?.length !== 1)) return undefined;
  const buckets = bucketsOfRecord(record);
  const incomeOf = (k: PartKind) => ctx.assetPartIncome?.[i]?.[k] ?? 0;
  // §77의3 다필지는 필지마다 감면율이 정해져 있어 조각이 둘이어도 파트 몫을 안다.
  const tiers = partWise?.parcels?.tiers;
  const bucketOf = (k: PartKind) => (tiers ? buckets.find((b) => b.rate === tiers.find((t) => t.keys.includes(k))?.rate) : buckets[0]);
  if (!tiers && buckets.length !== 1) return undefined;
  if (buckets.some((b) => b.income !== kinds.reduce((t, k) => t + (bucketOf(k) === b ? incomeOf(k) : 0), 0))) return undefined;
  // 파트 안 차손으로 소득이 0인 파트는 감면소득이 없다 — 호별 표에 0원 행을 만들지 않는다.
  return kinds.filter((k) => incomeOf(k) > 0).map((k) => ({
    key: byKind[k]![0],
    buckets: [{ ...bucketOf(k)!, income: incomeOf(k) }],
    basic: ctx.assetPartBasic?.[i]?.[k] ?? 0,
  }));
}

/** 감면 자산을 호 하나(또는 파트별 호)에 귀속할 수 없는가 — 그런 자산이 있으면 신고 전체가 합산 산식이다. */
export function reductionSpansClauses(i: number, record: AggregateAssetRecord, ctx: PerClauseContext): boolean {
  return reductionClauseKeysOf(i, record, ctx).length !== 1 && !wholeAssetPartSlicesOf(i, record, ctx);
}

/** 적용한 감면이 자산의 일부로 한정됐을 때의 근거 — §77(토지·건물 파트 · 필지) · §77의2·§77의3(필지). */
export const appliedPartWiseOf = (result: TransferTaxResult): ReductionPartWise | undefined => reductionPartWiseOf(result.reductionTypeApplied, result);
export { reducedPartKindsOf };
/**
 * 감면 파트가 받은 기본공제 중 감면소득 몫(C). §77의2는 감면 필지 안에도 감면이 없는 현금보상분이 있어 그쪽이 먼저 흡수한다(§103②).
 * 현금보상분은 단건 엔진의 비율(감면 필지 소득 : 그중 대토보상분)로 통산 뒤 소득에서 다시 구한다.
 */
function basicOnReducibleParts(record: AggregateAssetRecord, kinds: readonly PartKind[], basicByKind: Partial<Record<PartKind, number>>): number {
  const basic = kinds.reduce((s, k) => s + (basicByKind[k] ?? 0), 0);
  const { reductionTypeApplied, replacementLandDetail: d } = record.result;
  if (reductionTypeApplied !== "replacement_land_comp" || !d?.partWise || !d.eligibleTransferIncome) return basic;
  const cash = safeMultiplyThenDivide(sumBucketIncome(bucketsOfRecord(record)), d.partWise.eligibleIncome - d.eligibleTransferIncome, d.eligibleTransferIncome);
  return Math.max(0, basic - cash);
}

/**
 * F-A — 감면 파트가 확정된 split·다필지 자산(`partWise`)의 C를 **감면 파트가 세액 계산에서 받은 기본공제**로 읽는다.
 * 전체 누진 경로(`perClause` 없음)용이다. 호별 경로는 `reductionAttributionOf`가 같은 값을 쓴다.
 *
 * 자산 단위 식 `배분 기본공제 − (통산 후 소득 − B)`는 받은 차손이 감면 파트에 닿아 통산 후 소득이 B보다 작아지면
 * 감면 외 소득을 0으로 보아 C를 과대로 잡는다(실측 30셀, 최대 92,760 — 계획서
 * `transfer-split-basic-deduction-units-and-order-rounding.plan.md` §2). 파트가 없거나 주택 파트면 `undefined`(자산 단위 식).
 */
export function reducedPartBasicOf(
  record: AggregateAssetRecord,
  basicByKind: Partial<Record<PartKind, number>> | undefined,
): number | undefined {
  const partWise = appliedPartWiseOf(record.result);
  if (!partWise) return undefined;
  if (!basicByKind || Object.keys(basicByKind).length === 0 || basicByKind.housing !== undefined) return undefined;
  return basicOnReducibleParts(record, reducedPartKindsOf(partWise), basicByKind);
}

/**
 * `104-1-10|0.7` → 「§104①10호 (70%)」. 호 불명(`solo-*`)은 「호 미상」.
 * SR1225-83 — §104⑦ 호 표지(`104-7-1` · `104-7-3`)는 가산율만 보므로 권리를 센 세대(버킷 식별자의 `right:`)는 2호 · 4호로 적는다.
 * 알 수 없는 코드는 내부 코드 대신 「호 미상」이다. 가산율로 갈린 버킷(`relief:` 완화 · `era:` 2021.5.31. 이전)은 같은 호의 다른 버킷과
 * 라벨이 겹치지 않게 가산율 구분을 붙인다(화면이 라벨을 React key로도 쓴다).
 * @param bucketId 버킷 식별자(`ctx.clauseTaxes`의 키) — 호 키(`echo.key`)에는 권리 · 가산율 구분자가 없다.
 */
export function clauseLabelOf(echo: ClauseTaxEcho, bucketId: string): string {
  const [candidates, rate] = echo.key.split("|");
  if (candidates.startsWith("solo-")) return "호 미상";
  const prefixes = bucketId.split(":").slice(0, -1);
  const withRight = prefixes.includes("right");
  const label = candidates
    .split("+")
    .map((c) => {
      const m = /^104-1-(\d+)$/.exec(c);
      if (m) return `§104①${m[1]}호`;
      if (c === "104-7-1") return withRight ? "§104⑦2호" : "§104⑦1호";
      if (c === "104-7-3") return withRight ? "§104⑦4호" : "§104⑦3호";
      return "호 미상";
    })
    .join("·");
  const era = prefixes.includes("relief") ? " · 완화 가산율" : prefixes.includes("era") ? " · 2021.5.31. 이전 가산율" : "";
  return `${rate ? `${label} (${+(Number(rate) * 100).toFixed(2)}%)` : label}${era}`;
}

/**
 * 한 감면 유형의 **호별** §90① — 재산세과-3820 · 서면5팀-57(「각호별로 산출세액과 감면세액을 산정」).
 *
 * A·D는 감면 자산이 속한 **호 버킷**의 산출세액·과세표준이다. C는 자산마다
 * `max(0, 배분 기본공제 − 비감면소득)` — §103② 1단계(감면 외 소득에서 먼저 공제)는
 * `allocateBasicDeduction`이 신고서 전체에서 이미 수행했으므로 그 결과의 **감면소득 몫**만 읽는다.
 * 미등기 자산은 기본공제를 받지 못하므로(§103①) 여기서 C를 흡수하지 않는다 —
 * 종전 합산 산식의 `C = 총 기본공제 − 비감면소득 합`은 미등기 소득까지 더해 C를 0으로 만들었다.
 */
export function perClauseRowsOf(
  idxList: number[],
  assetRecords: AggregateAssetRecord[],
  taxableAfterReduction: number[],
  ctx: PerClauseContext,
  /** {@link longResidenceExcessByClause} — 신고 전체의 감면 자산으로 한 번 구한 값 */
  excessByClause: ReadonlyMap<string, ReadonlyMap<number, number>>,
): { rows: ReductionClauseRow[]; weights: number[]; exactNumerators: bigint[] } {
  const byClause = clauseSlicesOf(idxList, assetRecords, taxableAfterReduction, ctx);
  const rows: ReductionClauseRow[] = [];
  const weights = idxList.map(() => 0);
  /** 행별 {@link exactAbsorbed} — `rows`와 같은 순서(결과에는 싣지 않는다) */
  const exactNumerators: bigint[] = [];
  for (const [key, members] of byClause) {
    const echo = ctx.clauseTaxes.get(key)!;
    const ratio = (numerator: number) =>
      echo.taxBase > 0 ? safeMultiplyThenDivide(echo.tax, numerator, echo.taxBase) : 0;
    let gross = 0;
    let basic = 0;
    const buckets: ReducibleIncomeBucket[] = [];
    for (const m of members) {
      gross += sumBucketIncome(m.buckets);
      basic += m.basic;
      buckets.push(...m.buckets);
      weights[idxList.indexOf(m.i)] += ratio(absorbBasicDeduction(m.buckets, m.basic));
    }
    for (const i of new Set(members.map((m) => m.i))) basic += excessByClause.get(key)?.get(i) ?? 0;
    const numerator = absorbBasicDeduction(buckets, basic);
    exactNumerators.push(exactAbsorbed(buckets, basic));
    rows.push({
      clauseLabel: clauseLabelOf(echo, key),
      calculatedTax: echo.tax,
      taxBase: echo.taxBase,
      eligibleIncomeBeforeRate: gross,
      basicDeductionApplied: Math.min(basic, gross),
      numerator,
      raw: ratio(numerator),
    });
  }
  return { rows, weights, exactNumerators };
}

/**
 * 전액 감면인데 원 미만 절사로 남은 원 — 세액의 크고 작음을 법이 가르는 곳(§104⑤ 감면 후 비교 · §97의2②3호)에서만 뺀다(감면 · 결정세액 금액은 그대로).
 * 한 과세표준 D를 감면대상소득이 전부 채우면 감면세액의 합은 산출세액 A다(소득세법 §90① — (B − C) ÷ D = 1). 유형 · 호 행마다 원 미만을
 * 따로 버리면 1~2원이 남아, 정확히는 같은 1호 · 2호를 그 잔액이 골랐다(산출 · 감면세액이 수백만 원 달라진다).
 * 조특법 §133 한도에 잘리는 유형이 끼면 세액이 실제로 남으므로 세지 않는다.
 */
export function truncatedFullCoverageWon(args: {
  rawByType: ReadonlyMap<string, number>;
  cappedByType: ReadonlyMap<string, number>;
  /** 유형별 (B − C) × E — 합산 산식일 때의 분자 */
  numeratorOf: (type: string) => number;
  clauseByType: ReadonlyMap<string, { rows: ReductionClauseRow[] }>;
  calculatedTax: number;
  taxBase: number;
}): number {
  const sharedBase = new Map<string, { tax: number; taxBase: number; numerator: number; raw: number; capped: boolean }>();
  for (const [type, raw] of args.rawByType) {
    const capped = (args.cappedByType.get(type) ?? 0) < raw;
    const rows = args.clauseByType.get(type)?.rows ?? [
      { clauseLabel: "", calculatedTax: args.calculatedTax, taxBase: args.taxBase, numerator: args.numeratorOf(type), raw },
    ];
    for (const row of rows) {
      const key = `${row.clauseLabel}|${row.calculatedTax}|${row.taxBase}`;
      const group = sharedBase.get(key) ?? { tax: row.calculatedTax, taxBase: row.taxBase, numerator: 0, raw: 0, capped: false };
      group.numerator += row.numerator;
      group.raw += row.raw;
      group.capped ||= capped;
      sharedBase.set(key, group);
    }
  }
  return [...sharedBase.values()].reduce(
    (sum, g) => (g.capped || g.taxBase <= 0 || g.numerator < g.taxBase ? sum : sum + Math.max(0, g.tax - g.raw)),
    0,
  );
}

/**
 * 두 신고의 결정세액을 「어느 쪽이 적은가」로 가를 때 쓰는 값 — 전액 감면의 절사 잔액을 뺀다. §97의2②3호(「적은 경우」) 판정이 쓴다.
 * 잔액을 둔 채 견주면 둘 다 정확히는 0원인데 1원 차이로 이월과세가 배제된다.
 */
export const comparableDeterminedTaxOf = (r: { determinedTax: number; floorResidueWon?: number }) =>
  Math.max(0, r.determinedTax - (r.floorResidueWon ?? 0));

/** 호에 귀속된 감면소득 한 조각 — 보통 자산 하나, 파트별 귀속이면 파트 하나다. */
type ClauseSlice = { i: number; buckets: ReducibleIncomeBucket[]; basic: number };

/**
 * 호마다 감면대상소득(B − C)의 합이 과세표준을 넘는 만큼을 장기거주주택의 C로 돌린다 — 호 식별자 → 자산 → 더 뺄 금액.
 * 한 호에 감면 유형이 둘 이상이면 유형마다 따로 재서는 합이 과세표준을 넘는 것을 못 본다.
 */
export function longResidenceExcessByClause(
  reducibleIdx: number[],
  assetRecords: AggregateAssetRecord[],
  taxableAfterReduction: number[],
  ctx: PerClauseContext,
): Map<string, Map<number, number>> {
  const out = new Map<string, Map<number, number>>();
  const left = [...(ctx.longResidenceExcess ?? [])];
  if (!left.some((v) => v > 0)) return out;
  for (const [key, slices] of clauseSlicesOf(reducibleIdx, assetRecords, taxableAfterReduction, ctx)) {
    const remaining = slices.map((s) => Math.max(0, sumBucketIncome(s.buckets) - s.basic));
    let over = remaining.reduce((t, v) => t + v, 0) - ctx.clauseTaxes.get(key)!.taxBase;
    slices.forEach(({ i }, k) => {
      const add = Math.min(over, left[i] ?? 0, remaining[k]);
      if (add <= 0) return;
      const byAsset = out.get(key) ?? new Map<number, number>();
      out.set(key, byAsset.set(i, (byAsset.get(i) ?? 0) + add));
      left[i] -= add;
      over -= add;
    });
  }
  return out;
}

function clauseSlicesOf(
  idxList: number[],
  assetRecords: AggregateAssetRecord[],
  taxableAfterReduction: number[],
  ctx: PerClauseContext,
): Map<string, ClauseSlice[]> {
  const byClause = new Map<string, ClauseSlice[]>();
  const addSlice = (key: string, slice: ClauseSlice) => byClause.set(key, [...(byClause.get(key) ?? []), slice]);
  for (const i of idxList) {
    const parts = wholeAssetPartSlicesOf(i, assetRecords[i], ctx);
    if (parts) {
      for (const { key, buckets, basic } of parts) addSlice(key, { i, buckets, basic });
      continue;
    }
    const own = bucketsOfRecord(assetRecords[i]);
    addSlice(reductionClauseKeysOf(i, assetRecords[i], ctx)[0], {
      i,
      buckets: own,
      basic:
        reductionAttributionOf(i, assetRecords[i], ctx)?.basic ??
        Math.max(0, ctx.allocatedBasic[i] - Math.max(0, taxableAfterReduction[i] - sumBucketIncome(own))),
    });
  }
  return byClause;
}
