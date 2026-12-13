/**
 * 차분 스냅샷 — 구(2단계 `intermediaryCorps`) 입력 격자 1,500건.
 *
 * 2026-12-11 이전에는 «신 엔진 출력이 구 엔진과 byte 동일»을 증명했다. 출자관계별 ⑭ 전환(영 §34의3⑭ 본문 「출자관계별로」)은
 * **의도적으로 일부 결과를 바꾸므로** 이 테스트는 «어느 입력이 왜 바뀌는가»를 규칙으로 단언한다 — 무분별한 재기록 금지:
 *
 *   · era 차단(311건) · ⑭1호 후보 매출처가 없고 간접 경로가 ≤1인 입력 = 구 스냅샷과 **byte 동일**(제외 키: 알림·echo 계열)
 *   · digest가 달라지는 294건은 두 사유뿐이다 —
 *       A) ⑭1호가 «그 간접출자법인을 경유하는 출자관계에만» 적용(248건: 값이 바뀐 123건 + 값은 같고 수증자 행의 «대표값»
 *          (`additionalExclusion`·`totalExclusion`·`pretaxProfit`·`tradeRatioOver` = 직접 출자관계 기준)만 달라진 125건)
 *       B) 간접 경로 ≥2일 때 출자관계(경로)마다 floor(46건: 값이 바뀐 27건(항상 감소, 수증자당 ≤ 경로수−1원) + 영업손실이라
 *          subtotal은 0 그대로이고 «음수 간접이익 표시값»만 ±1원 달라진 19건)
 *     값(`deemedGiftValue`)이 바뀌는 입력은 합계 150건(A 123 + B 27)이다.
 *   · 신 엔진의 전체 결과는 `snapshot.v2.json`(제외 키 없음)으로 다시 고정한다.
 *     (2026-12-11 재기록: ⑭1호 미적용 사유 문구에 법령해석과-3700 인용을 붙여 248건 digest 변경 — 문구 치환 probe로
 *      나머지 필드 byte 동일 실측, 값·구조 변경 0건)
 *     (2026-12-13 재기록 — 별지 제10호의3 부표4 echo `relations[].salesRows` 추가: 이 키만 뺀 1,500건 digest가 기존 v2와 byte 동일함을
 *      probe로 실측(DIFF 0 · 부표4 행이 붙은 관계 2,823건 · ⑨ 음수 0건)한 뒤 새 키를 반영)
 *     (2026-12-13 재기록 — 별지 제10호의3 부표1·2·3 echo `relatedCorpForm.shared.controller`·`ownership` 추가: 이 두 키만 뺀 1,500건 digest가
 *      기존 v2와 byte 동일함을 probe로 실측(DIFF 0 · echo가 붙은 결과 432건 · 그중 ownership이 붙은 334건)한 뒤 새 키를 반영 — v2 digest가 바뀐 것도 정확히 그 432건)
 *     (2026-12-14 재기록 — 별지 제10호의3 부표5 마 V-11 echo `relations[].hop`(간접 관계의 첫 단계 묶음 키, 표시 전용) 추가: 이 키만 뺀 1,500건 digest가
 *      기존 v2와 byte 동일함을 probe로 실측(DIFF 0)한 뒤 새 키를 반영 — v2 digest가 바뀐 것은 간접 관계가 있는 574건)
 *
 * 구 스냅샷(`snapshot.json`)은 마스터 85590b0c9의 구 엔진 digest이고, `values.json`은 같은 격자를 변경 직전 엔진(2606702f6)으로
 * 계산한 값(`[총합, ...수증자별 subtotal]`, 차단은 "ERA")이다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { classifySec18, enumerateOwnershipPaths } from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import { isSec18Partner } from "@/lib/tax-engine/gift-deemed/related-corp-sec14";
import { isRcSec14Candidate } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { buildLegacyGrid, fullDigest, legacyDigest } from "./_fixtures/related-corp-legacy-grid";

const DIR = join(__dirname, "_fixtures");
const SNAPSHOT = join(DIR, "related-corp-legacy-grid.snapshot.json");
const SNAPSHOT_V2 = join(DIR, "related-corp-legacy-grid.snapshot.v2.json");
const VALUES = join(DIR, "related-corp-legacy-grid.values.json");
const COUNT = 1500;

type OldValue = "ERA" | "THROW" | number[];

describe("§45의3 구 입력 격자 — 출자관계별 ⑭ 전환 후 차분", () => {
  const grid = buildLegacyGrid(COUNT);
  const legacy: string[] = JSON.parse(readFileSync(SNAPSHOT, "utf-8"));
  const oldValues: OldValue[] = JSON.parse(readFileSync(VALUES, "utf-8"));
  const digests = grid.map((input) => legacyDigest(() => calcRelatedCorpGift(input)));
  const fulls = grid.map((input) => fullDigest(() => calcRelatedCorpGift(input)));
  const results = grid.map((input) => {
    try {
      return calcRelatedCorpGift(input);
    } catch {
      return undefined;
    }
  });

  if (process.env.UPDATE_LEGACY_GRID_V2 === "1") writeFileSync(SNAPSHOT_V2, JSON.stringify(fulls));

  /** ⑭1호 후보 = ⑩ 미해당(⑩3호만 포함)·⑱ 간접출자법인으로 지정된 특수관계 매출처가 있는가 */
  const has14n1 = (input: RelatedCorpInput): boolean => {
    const rulingIds = input.shareholders.filter((s) => !s.isCorporate && (s.relation === "self" || s.relation === "relative")).map((s) => s.id);
    const cls = classifySec18(input.intermediaryCorps, rulingIds);
    return input.salesPartners.some((p) => isRcSec14Candidate(p) && isSec18Partner(p, input.intermediaryCorps, cls));
  };
  /** 수증자(지배주주등) 중 recipient 간접 경로가 2개 이상인 사람이 있는가 */
  const maxPaths = (input: RelatedCorpInput): number => {
    const rulingIds = input.shareholders.filter((s) => !s.isCorporate && (s.relation === "self" || s.relation === "relative")).map((s) => s.id);
    return Math.max(0, ...rulingIds.map((id) => enumerateOwnershipPaths(id, input.intermediaryCorps, "recipient", rulingIds).length));
  };

  const changed = digests.map((d, i) => (d === legacy[i] ? -1 : i)).filter((i) => i >= 0);

  const isEra = (i: number) => oldValues[i] === "ERA";
  const nowOf = (i: number): number[] => {
    const res = results[i]!;
    return [res.deemedGiftValue, ...(res.recipientBreakdown ?? []).map((x) => x.subtotal)];
  };
  const valueChanged = grid.keys().toArray().filter((i) => !isEra(i) && JSON.stringify(nowOf(i)) !== JSON.stringify(oldValues[i]));

  it("digest 변동 294건은 전부 두 사유 중 하나로 분류된다 — A) ⑭1호 관계 분리 248 · B) 경로별 floor 46", () => {
    const a: number[] = [];
    const bs: number[] = [];
    const unexplained: number[] = [];
    for (const i of changed) {
      if (has14n1(grid[i])) a.push(i);
      else if (maxPaths(grid[i]) >= 2) bs.push(i);
      else unexplained.push(i);
    }
    expect(unexplained).toEqual([]);
    expect(a.length).toBe(248);
    expect(bs.length).toBe(46);
    expect(changed.length).toBe(294);
    // B 중 값이 안 바뀐 19건은 전부 영업손실(세후영업이익 ≤ 0)이다 — 음수 이익은 0으로 자르므로 표시 raw만 달라진다
    const valueSame = bs.filter((i) => !valueChanged.includes(i));
    expect(valueSame.length).toBe(19);
    for (const i of valueSame) expect(results[i]!.baseAfterTaxProfit).toBeLessThanOrEqual(0);
  });

  it("값이 바뀌는 입력은 150건 — A) 123(⑭1호) + B) 27(경로별 floor)", () => {
    expect(valueChanged.length).toBe(150);
    expect(valueChanged.filter((i) => has14n1(grid[i])).length).toBe(123);
    expect(valueChanged.filter((i) => !has14n1(grid[i])).length).toBe(27);
  });

  it("B) 경로별 floor만 사유인 27건은 값이 항상 «감소»하고 수증자당 ≤ 경로수−1원이다", () => {
    for (const i of valueChanged.filter((k) => !has14n1(grid[k]))) {
      const old = oldValues[i] as number[];
      const now = nowOf(i);
      expect(now.length).toBe(old.length);
      const paths = maxPaths(grid[i]);
      for (let k = 1; k < old.length; k++) {
        const delta = now[k] - old[k];
        expect(delta).toBeLessThanOrEqual(0);
        expect(delta).toBeGreaterThanOrEqual(-(paths - 1));
      }
    }
  });

  it("불변군 — era 차단 311건 + ⑭1호 후보가 없고 간접 경로 ≤1인 입력은 구 스냅샷과 byte 동일", () => {
    expect(oldValues.filter((v) => v === "ERA").length).toBe(311);
    expect(digests.filter((d, i) => d === legacy[i]).length).toBe(COUNT - 294);
    for (const i of grid.keys()) {
      if (isEra(i)) continue;
      if (!has14n1(grid[i]) && maxPaths(grid[i]) <= 1) expect(digests[i]).toBe(legacy[i]);
    }
  });

  it("신 엔진 전체 결과 고정(snapshot.v2) — 제외 키 없이 byte 동일", () => {
    const v2: string[] = JSON.parse(readFileSync(SNAPSHOT_V2, "utf-8"));
    expect(v2.length).toBe(COUNT);
    expect(fulls.map((d, i) => (d === v2[i] ? -1 : i)).filter((i) => i >= 0)).toEqual([]);
  });

  it("Σ relations.net === subtotal — 불변식(격자 전수)", () => {
    for (const res of results) {
      for (const row of res?.recipientBreakdown ?? []) {
        if (!row.relations) continue;
        expect(row.relations.reduce((a, x) => a + x.net, 0)).toBe(row.subtotal);
      }
    }
  });

  it("격자가 구별력이 있다(과세·비과세·차단이 모두 섞여 있다)", () => {
    const applied = results.filter((r) => r?.applied).length;
    const blocked = results.filter((r) => r?.eraBlocked).length;
    const zero = results.filter((r) => r && !r.applied && !r.eraBlocked).length;
    expect(applied).toBeGreaterThan(200);
    expect(blocked).toBeGreaterThan(50);
    expect(zero).toBeGreaterThan(50);
    // 간접출자법인이 실제로 계산에 들어간 건
    const withIndirect = results.filter((r) => r?.recipientBreakdown?.some((x) => x.indirectGain > 0)).length;
    expect(withIndirect).toBeGreaterThan(100);
  });
});
