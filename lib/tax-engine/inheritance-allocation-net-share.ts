/**
 * 상속인별 배부 — 상증령 §3①1호 다목(상속인별 과세가액 상당액 − 가산 증여재산)과 간접배부 분모.
 *
 * 법령(KoreanLaw MCP 2026-12-25 재확인, 2026.10.1. 시행본): §3①1호 「…상속인별 증여재산의 과세표준에 다목의 금액이 나목의
 *   금액에서 차지하는 비율을 가목의 금액에 곱하여 계산한 금액을 가산한 금액」. 다목이 음수일 때를 정한 규정·직접 해석례는
 *   찾지 못했다. 재삼46014-434(1997.2.25., 구 상속세법 §18① 회신)는 「순재산의 점유비율」이라고 하지만 순재산이 0인 사례다.
 *
 * 사용자 결정(2026-12-25, 세액공제 리뷰 Q-5): 채무·장례비 등 분담이 받은 재산보다 큰 사람의 다목은 0으로 보고, 넘는 금액은
 *   나머지 사람(영리법인 유증 포함)에게 다목 비율로 나눈다 → 분모 = 나목 + Σ넘는 금액. 음수가 없으면 분모 = 나목.
 *   나목이 0 이하이면 나눌 비율이 없어 분모를 건드리지 않는다(간접배부 0 — 종전과 같다).
 *
 * Pure Engine.
 */

import { EXEMPTION, INH } from "./legal-codes";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import type { HeirAllocationResult } from "./types/inheritance-allocation-result.types";

/**
 * 다목의 조문 — 상속개시일 시행본(KoreanLaw MCP 2026-12-25 실독). 고지와 결과 경고가 함께 쓴다.
 *   2016.2.5.~ 상증령 §3①1호 다목 · 2001.1.1.~2016.2.4. 구 상증령 §2의2①1호 다목(같은 문언, 대통령령 제17039호 신설·부칙 §2).
 *   그 전에는 구 상증법 §3①의 「재산의 비율」뿐이고 다목이 없다 → null.
 */
export function netShareClause(deathDate: string): string | null {
  if (deathDate < "2001-01-01") return null;
  return `${deathDate < "2016-02-05" ? EXEMPTION.CORPORATE_RATIO_LEGACY : INH.TAXPAYER_SHARE_RATIO}1호 다목`;
}

export interface NetSharesInput {
  /** 다목을 가진 사람 — §3의2① 납부의무자 + 영리법인(유증 몫) */
  ids: string[];
  /** 받은 재산(본래·추정) 상속인별 맵 */
  received: ReadonlyMap<string, number>[];
  /** 채무·공과금·장례비 분담과 비과세·과세가액 불산입 상속인별 맵 */
  deducted: ReadonlyMap<string, number>[];
  /** 나목 = 상속세 과세가액 − 가산 증여재산가액 */
  netEstateBase: number;
}

export interface NetShares {
  /** 다목 (0 하한) */
  shareOf: (id: string) => number;
  /** 간접배부 분모 = 나목 + Σ넘는 금액(나목 > 0일 때만) */
  indirectDenominator: number;
  /** 0으로 본 사람들의 넘는 금액 합. 없거나 나목 ≤ 0이면 0 */
  shortfallTotal: number;
  /** 결과 echo — 넘는 금액 합과 사람별 금액(양수). 없거나 나목 ≤ 0이면 빈 객체 */
  echo: Pick<HeirAllocationResult, "negativeNetShareTotal" | "negativeNetShareByHeir">;
  /**
   * Σ다목 − 분모 > 0 — 누구에게도 배분되지 않은 차감액(법정상속인이 없는데 협의분할하지 않은 채무·장례비 등).
   * 이때만 배부 합이 총액을 넘는다. 반올림 ±N원과 가르는 기준이다.
   */
  undistributedDeduction: number;
}

export function resolveNetShares(i: NetSharesInput): NetShares {
  const sum = (maps: ReadonlyMap<string, number>[], id: string) =>
    maps.reduce((s, m) => s + (m.get(id) ?? 0), 0);
  const netOf = (id: string) => sum(i.received, id) - sum(i.deducted, id);
  const shareOf = (id: string) => Math.max(0, netOf(id));

  const shortfalls = i.netEstateBase > 0 ? i.ids.filter((id) => netOf(id) < 0) : [];
  const shortfallTotal = shortfalls.reduce((s, id) => s - netOf(id), 0);
  const indirectDenominator = i.netEstateBase + shortfallTotal;
  return {
    shareOf,
    indirectDenominator,
    shortfallTotal,
    echo:
      shortfallTotal > 0
        ? {
            negativeNetShareTotal: shortfallTotal,
            negativeNetShareByHeir: Object.fromEntries(shortfalls.map((id) => [id, -netOf(id)])),
          }
        : {},
    undistributedDeduction: Math.max(0, i.ids.reduce((s, id) => s + shareOf(id), 0) - indirectDenominator),
  };
}

export interface NegativeShareInput {
  /** 다목을 가진 사람 — 직접배부 과세표준(영리법인은 0 — 사전증여분은 배부 분모 밖) */
  rows: { id: string; direct: number; corporate?: boolean }[];
  /** 가목 */
  indirectNumerator: number;
  netShares: NetShares;
  /** 상증령 §3①2호 분모. 0 이하면 음수를 0으로만 하고 나누지 않는다 */
  computedTaxShareDenominator: number;
  /** true면 나목 ≤ 0일 때도 직접배부를 줄이지 않는다 */
  keepDirectShares?: boolean;
}

/**
 * 가목이 음수이고 조특법 특례 증여가 없을 때(호출부 판정) — 과세표준 상당액(직접 + 간접)이 음수인 사람을 0으로 보고
 * 넘는 금액을 나머지 사람에게 과세표준 상당액 비율로 나눠 뺀다(사용자 결정 2026-12-26). 특례 증여가 있으면 부르지 않는다
 * (문언 계산). 음수 처리 규정·직접 해석례는 찾지 못했다(확인 필요 — 결과 고지).
 *
 * 간접배부 분모(나목)가 0 이하면 나눌 순재산이 없다 — 직접배부 합이 2호 분모를 넘을 때(Σ⑪ > 배부대상)는 직접배부를
 * 2호 분모에 맞춰 비율로 줄인다. 영리법인 직접배부가 있으면 법인 몫이 바뀌어 결정세액이 달라지므로 손대지 않는다.
 *
 * @returns 바꿀 것이 없으면 null(종전 계산). 있으면 바꿔 쓸 간접배부와 0으로 본 사람별 넘는 금액.
 */
export function redistributeNegativeTaxBaseShares(
  i: NegativeShareInput,
): { indirectOf: Map<string, number>; clamped: Record<string, number>; directSharesScaled?: true } | null {
  const denom = i.netShares.indirectDenominator;
  if (denom <= 0) return scaleDirectShares(i);
  const values = i.rows.map(({ id, direct }) => ({
    id,
    direct,
    value: direct + bigIntRoundDiv(BigInt(i.indirectNumerator) * BigInt(i.netShares.shareOf(id)), BigInt(denom)),
  }));
  const negatives = values.filter((v) => v.value < 0);
  if (negatives.length === 0) return null;

  const d = i.computedTaxShareDenominator;
  const positiveSum = values.reduce((s, v) => s + Math.max(0, v.value), 0);
  const indirectOf = new Map(
    values.map(({ id, direct, value }) => {
      const next =
        value <= 0 ? 0 : d > 0 ? bigIntRoundDiv(BigInt(value) * BigInt(d), BigInt(positiveSum)) : value;
      return [id, next - direct];
    }),
  );
  return { indirectOf, clamped: Object.fromEntries(negatives.map((v) => [v.id, -v.value])) };
}

/**
 * 위 0 처리로 결정세액이 늘어나는 입력은 문언 계산을 쓴다(사용자 결정 2026-12-26). §28②의 상속인별 한도 때문에
 * 음수를 옮기면 증여세를 낸 사람의 ⑪이 줄어 공제하지 못하는 금액이 생긴다. 상속인별 값만으로는 알 수 없어
 * 계산 전체를 두 번 돌려 결정세액을 비교한다(0 처리가 일어난 입력만).
 */
export function keepLiteralWhenTaxIncreases<
  R extends { finalTax: number; heirAllocationResult?: HeirAllocationResult; corporateExemption?: { amount: number } },
>(run: (keepNegativeShares: boolean) => R): R {
  const redistributed = run(false);
  if (!redistributed.heirAllocationResult?.clampedTaxBaseShareByHeir) return redistributed;
  const literal = run(true);
  // 유증도 받은 영리법인의 사전증여가 배부에 있으면 문언 계산에서 법인 몫(아무도 내지 않는 세액)이 커져 결정세액이 줄 수 있다.
  //   그것은 상속인의 공제가 줄어든 것이 아니므로 법인 몫을 더한 값으로도 비교한다.
  const withCorporate = (r: R) => r.finalTax + (r.corporateExemption?.amount ?? 0);
  const corporateInAllocation = Object.values(redistributed.heirAllocationResult.perHeir).some(
    (p) => p.corporateLegateeGiftTaxShare !== undefined,
  );
  if (corporateInAllocation && withCorporate(redistributed) <= withCorporate(literal)) return redistributed;
  if (redistributed.finalTax <= literal.finalTax || !literal.heirAllocationResult) return redistributed;
  return {
    ...literal,
    heirAllocationResult: { ...literal.heirAllocationResult, negativeShareKeptLiteral: true },
  };
}

function scaleDirectShares(i: NegativeShareInput) {
  const sum = i.rows.reduce((s, r) => s + r.direct, 0);
  const d = i.computedTaxShareDenominator;
  if (i.keepDirectShares || i.indirectNumerator >= 0 || d <= 0 || sum <= d || i.rows.some((r) => r.corporate && r.direct > 0)) return null;
  const indirectOf = new Map(
    i.rows.map(({ id, direct }) => [id, bigIntRoundDiv(BigInt(direct) * BigInt(d), BigInt(sum)) - direct]),
  );
  return { indirectOf, clamped: {} as Record<string, number>, directSharesScaled: true as const };
}
