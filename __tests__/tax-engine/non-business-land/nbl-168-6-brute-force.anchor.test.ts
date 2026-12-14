/**
 * 영 §168의6 기간기준 — 양도일 산입(말일산입) **독립 오라클** 대조.
 *
 * `meetsPeriodCriteria`와 코드를 공유하지 않는 일 단위 brute-force(달력일 집합 · 날짜 하나씩 세기)로 같은 판정을 만들어 시드 고정 난수 입력 전수와 대조한다.
 * 규약(집행기준 104의3-168의6-2 · 국기법 §4 → 민법 §157·§160): 소유기간 = 취득일 다음날 ~ 양도일(양 끝 포함) · 직전 N년 = 양도일 다음날의 N년 전 응당일 ~ 양도일 ·
 * 호출자가 `end === 양도일`로 넘긴 구간은 양도일 당일까지 사용한 것으로 읽는다 · 그 밖의 `[start, end)`는 반열린.
 * 소유기간 버킷 경계(5년=1,825일 · 3년=1,095일)와 2년(730일)·1년(365일) 환산은 종전 엔진 결정을 그대로 둔다(달력연 대안과의 ±1일 차이는 별건 — 확인 필요).
 */

import { describe, it, expect } from "vitest";
import { meetsPeriodCriteria } from "@/lib/tax-engine/non-business-land/period-criteria";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import type { DateInterval } from "@/lib/tax-engine/non-business-land/types";

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

/** 양도일 다음날 `p`의 N년 전 응당일(없는 날이면 그 달 말일) — 민법 §160. */
function yearsBefore(p: number, n: number): number {
  const d = new Date(p);
  const y = d.getUTCFullYear() - n;
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(day, last));
}

function oracle(acq: number, transfer: number, biz: DateInterval[]) {
  const isBiz = new Set<number>();
  for (const p of biz) {
    const end = p.end.getTime();
    // [start, end) + 「양도일까지」(end === 양도일)면 양도일 당일 포함
    for (let t = p.start.getTime(); t < end; t += DAY) isBiz.add(t);
    if (end === transfer) isBiz.add(transfer);
  }
  const own: number[] = [];
  for (let t = acq + DAY; t <= transfer; t += DAY) own.push(t);
  const total = own.length;
  const startOf = (n: number) => yearsBefore(transfer + DAY, n);
  const win3 = own.filter((t) => t >= startOf(3));
  const win5 = own.filter((t) => t >= startOf(5));
  const nonBiz = (days: number[]) => days.filter((t) => !isBiz.has(t)).length;
  const nbTotal = nonBiz(own);
  const nb3 = nonBiz(win3);
  const nb5 = nonBiz(win5);
  // 다목·3호 나목: 소유기간의 100분의 40을 초과 (2015.2.3. 이후 양도 — 이 테스트는 그 이후 날짜만 쓴다)
  const overRatio = nbTotal * 100 > total * 40;
  let nonBusiness: boolean;
  if (total === 0) nonBusiness = true; // 0일 보유 — 종전 엔진의 보수 처리
  else if (total >= 5 * 365) nonBusiness = nb5 > 2 * 365 && nb3 > 365 && overRatio;
  else if (total >= 3 * 365) nonBusiness = nbTotal > total - 3 * 365 && nb3 > 365 && overRatio;
  else nonBusiness = total >= 2 * 365 ? nbTotal > total - 2 * 365 && overRatio : overRatio;
  return { meets: !nonBusiness, total, eff: total - nbTotal, nb3, nb5, nbTotal };
}

describe("§168의6 양도일 산입 — 독립 brute-force 오라클 대조", () => {
  it("시드 고정 난수 3,000건 — 판정·소유일수·사업용 일수·직전 3·5년 비사업 일수 전부 일치", () => {
    const rand = rng(20261214);
    const base = Date.UTC(2016, 0, 1); // 2015.2.3. 이후(임계 40%)
    let flips = 0;
    for (let i = 0; i < 3000; i++) {
      const transfer = base + Math.floor(rand() * 3650) * DAY; // 2016 ~ 2025 (윤일 포함)
      const total = Math.floor(rand() * 4200); // 0 ~ 11.5년
      const acq = transfer - total * DAY; // 소유일수 = 양도일 − 취득일 (취득일 다음날 ~ 양도일 양 끝 포함)
      const ownStart = acq + DAY;
      const biz: DateInterval[] = [];
      const n = Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const a = ownStart + Math.floor(rand() * (total + 1)) * DAY;
        const lenDays = Math.floor(rand() * (total + 1));
        let b = a + lenDays * DAY;
        if (rand() < 0.35) b = transfer; // 「양도일까지」
        if (b > a) biz.push({ start: new Date(a), end: new Date(b) });
      }
      const exp = oracle(acq, transfer, biz);
      const r = meetsPeriodCriteria(biz, new Date(acq), new Date(transfer), "other_land", DEFAULT_NON_BUSINESS_LAND_RULES);
      const tag = `#${i} acq=${iso(acq)} transfer=${iso(transfer)} biz=${JSON.stringify(biz.map((p) => [iso(p.start.getTime()), iso(p.end.getTime())]))}`;
      expect(r.totalOwnershipDays, tag).toBe(exp.total);
      if (exp.total === 0) {
        expect(r.meets, tag).toBe(false);
        continue;
      }
      expect(r.effectiveBusinessDays, tag).toBe(exp.eff);
      expect(r.nonBizInWindow3, tag).toBe(exp.nb3);
      expect(r.nonBizInWindow5, tag).toBe(exp.nb5);
      expect(r.nonBizTotal, tag).toBe(exp.nbTotal);
      expect(r.meets, tag).toBe(exp.meets);
      if (!exp.meets) flips++;
    }
    expect(flips).toBeGreaterThan(150); // 비사업용 판정도 충분히 섞여 있다(분포 가드)
  }, 60_000);

  it("경계 격자 — 소유 1,824~1,827일 · 비사업 꼬리 한도 ±2일(양도일까지 이어지는 비사업 · 양도일까지 이어지는 사업)", () => {
    const transfer = Date.UTC(2025, 11, 31);
    for (let total = 1822; total <= 1828; total++) {
      const acq = transfer - total * DAY;
      const ownStart = acq + DAY;
      // 한도 주변만 훑는다 — 730(가목 2년) · 365(나목 1년) · 소유기간 40% · 양 끝
      const near = (c: number) => [c - 3, c - 2, c - 1, c, c + 1, c + 2, c + 3];
      const tails = [...new Set([...near(730), ...near(365), ...near(Math.floor(total * 0.4)), 0, 1, 2, total - 1, total])].filter((t) => t >= 0 && t <= total);
      for (const tail of tails) {
        // (가) 비사업 꼬리 `tail`일(양도일 포함) — 사업 구간 [소유개시, 양도일+1−tail)
        const bizHead: DateInterval[] = [{ start: new Date(ownStart), end: new Date(transfer + DAY - tail * DAY) }];
        // (나) 사업 꼬리 `tail`일(양도일 포함) — 사업 구간 [양도일+1−tail, 양도일] (end === 양도일)
        const bizTail: DateInterval[] = tail > 1 ? [{ start: new Date(transfer + DAY - tail * DAY), end: new Date(transfer) }] : [];
        for (const biz of [bizHead.filter((p) => p.end > p.start), bizTail]) {
          const exp = oracle(acq, transfer, biz);
          const r = meetsPeriodCriteria(biz, new Date(acq), new Date(transfer), "other_land", DEFAULT_NON_BUSINESS_LAND_RULES);
          if (exp.total === 0) continue;
          expect([r.totalOwnershipDays, r.effectiveBusinessDays, r.meets], `total=${total} tail=${tail}`).toEqual([exp.total, exp.eff, exp.meets]);
        }
      }
    }
  }, 60_000);
});
