/**
 * 가드 — 용도번호 연도 간 대응표(`PRIOR_USAGE_LINKS`) 커버리지·정합.
 *
 * 전년 표에 「표시명이 정확히 같은 행」이 없는 용도는 §164⑧ 취득전기 용도를 이름으로 찾지 못한다.
 * 그런 행이 대응표에 없으면 같은 번호 fallback 으로 떨어져 다른 용도의 지수가 조용히 적용되거나 계산이 막힌다.
 * 새 연도·새 용도·라벨 개정으로 무매칭 행이 생기면 이 가드가 실패해 대응 등재를 강제한다.
 *   근거 문서: docs/00-pm/building-std-usage-crosswalk-2026-12.md
 */
import { describe, it, expect } from "vitest";
import {
  PRIOR_USAGE_LINKS,
  getPriorUsageLink,
  resolveDeterminatePriorUsageNo,
  listUsageOptions,
  findUsageNoByLabel,
  resolveUsageIndex,
  type PriorUsageLink,
} from "@/lib/tax-engine/data/building-standard-price";

const YEARS = Array.from({ length: 25 }, (_, i) => 2002 + i); // 2002~2026

function unmatchedRows(): Array<{ year: number; no: number }> {
  const out: Array<{ year: number; no: number }> = [];
  for (const year of YEARS) {
    for (const o of listUsageOptions(year)) {
      if (findUsageNoByLabel(year - 1, o.label) === undefined) out.push({ year, no: o.no });
    }
  }
  return out;
}

describe("PRIOR_USAGE_LINKS — 무매칭 행 등재 가드", () => {
  it("전년 표에 동명 행이 없는 모든 용도가 대응표에 있다", () => {
    const rows = unmatchedRows();
    expect(rows.length).toBeGreaterThan(0); // 비공허 — 무매칭 행이 실제로 존재하는 동안만 가드가 의미 있다
    const missing = rows.filter((r) => getPriorUsageLink(r.year, r.no) === undefined).map((r) => `${r.year}#${r.no}`);
    expect(missing).toEqual([]);
  });

  it("대응표의 모든 항목이 실재하는 용도와 전년 번호를 가리킨다", () => {
    const bad: string[] = [];
    for (const [y, rows] of Object.entries(PRIOR_USAGE_LINKS)) {
      const year = Number(y);
      const thisNos = new Set(listUsageOptions(year).map((o) => o.no));
      const prevNos = new Set(listUsageOptions(year - 1).map((o) => o.no));
      for (const [n, link] of Object.entries(rows)) {
        if (!thisNos.has(Number(n))) bad.push(`${y}#${n}: 올해 표에 없는 번호`);
        for (const p of link.prev) if (!prevNos.has(p)) bad.push(`${y}#${n}: 전년 #${p} 없음`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("관계와 prev 개수가 일치한다(new=0개 · merge=2개 이상 · 그 밖=1개)", () => {
    const bad: string[] = [];
    for (const [y, rows] of Object.entries(PRIOR_USAGE_LINKS)) {
      for (const [n, link] of Object.entries(rows) as Array<[string, PriorUsageLink]>) {
        const k = link.prev.length;
        const ok = link.relation === "new" ? k === 0 : link.relation === "merge" ? k >= 2 : k === 1;
        if (!ok) bad.push(`${y}#${n}: ${link.relation} 인데 prev ${k}개`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("전년 번호가 중복되지 않고 근거 문구가 있다", () => {
    for (const [y, rows] of Object.entries(PRIOR_USAGE_LINKS)) {
      for (const [n, link] of Object.entries(rows) as Array<[string, PriorUsageLink]>) {
        expect(new Set(link.prev).size, `${y}#${n}`).toBe(link.prev.length);
        expect(link.basis.length, `${y}#${n}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("하나로 정해지지 않는 행 — 변경은 의도적이어야 한다", () => {
  /**
   * 전년이 여러 행(통합)이고 그 지수가 서로 다르거나(건물의 실제 용도에 따라 전년 행이 갈린다), 전년에 대응 행이
   * 없는(신설) 행 — 무매칭 16행 + 동명이지만 대응 범위가 바뀐 11행(전 연도 쌍 점검). 엔진은 이를 자동으로 고르지 않고
   * 종전 경로(동명 또는 같은 번호 + 경고)에 둔다.
   * 이 목록이 바뀌면(고시 대조 정정·입력 위젯 도입) 의도를 확인하고 갱신한다.
   */
  const AMBIGUOUS = [
    "2002-15", "2006-11", "2006-33", "2010-7", "2010-40", "2011-11", "2011-17", "2012-7", "2012-18", "2013-18",
    "2014-5", "2014-13", "2014-25", "2014-26", "2014-31", "2015-11", "2015-15", "2015-21", "2015-41", "2015-42",
    "2015-50", "2015-51", "2015-53", "2016-10", "2016-12", "2018-43", "2018-45",
  ];

  it("정해지지 않는 행 목록이 고정돼 있다", () => {
    const now: string[] = [];
    for (const [y, rows] of Object.entries(PRIOR_USAGE_LINKS)) {
      for (const [n, link] of Object.entries(rows) as Array<[string, PriorUsageLink]>) {
        if (resolveDeterminatePriorUsageNo(Number(y), link) === undefined) now.push(`${y}-${n}`);
      }
    }
    expect(now).toEqual(AMBIGUOUS);
  });

  it("통합 행이라도 전년 지수가 같으면 정해진 것으로 본다(2014 #2 = 전년 #2·#3 둘 다 지수 100)", () => {
    const link = getPriorUsageLink(2014, 2)!;
    expect(link.relation).toBe("merge");
    expect(resolveUsageIndex(2013, link.prev[0])).toBe(resolveUsageIndex(2013, link.prev[1]));
    expect(resolveDeterminatePriorUsageNo(2014, link)).toBe(link.prev[0]);
  });

  it("지수가 다른 통합 행은 정해지지 않는다(2012 #18 = 전년 #17 지수 110 · #18 지수 100)", () => {
    const link = getPriorUsageLink(2012, 18)!;
    expect(link.prev.map((p) => resolveUsageIndex(2011, p))).toEqual([110, 100]);
    expect(resolveDeterminatePriorUsageNo(2012, link)).toBeUndefined();
  });
});
