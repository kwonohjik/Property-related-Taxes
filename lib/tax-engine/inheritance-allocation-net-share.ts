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
