/**
 * 별지 제10호의3서식 부표5 마 ㉙~㉟(간접출자법인 배당 시 공제) — «수증자가 직접 보유한 법인(첫 단계)» 묶음에 간접 관계가 둘 이상일 때의 배치. **표시 전용**.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md V-11.
 *
 * 엔진은 영 §34의3⑮2호 공제를 묶음 전체 이익으로 한 번 계산해 **묶음의 첫 관계 행에만** 귀속한다(합계 불변). 그런데 서식의 ㉟ 산식 ㉚×[㉓/{(㉛+㉜×㉝)×㉞}]은
 * 시트의 ㉓(그 시트의 간접보유분 이익)를 쓰고, 법문도 «제13항에 따라 계산한 **간접 출자관계의** 증여의제이익»·«**해당 출자관계의** 증여의제이익에서 공제»라
 * 출자관계별이다. 그래서 첫 시트에 전액을 두면 ㉟가 그 시트의 ㉓로 낸 산식 값과 다르고(사례: 2,311,111 ≠ 2,133,333), 첫 관계의 이익이 묶음 공제보다 작으면 ㊳이 음수가 된다.
 * 이 함수는 묶음 공제액을 **관계 이익(gain) 비율로 나눠** 각 관계 행의 ㉟에 두고 ㊳(= ㉓ − ㉟)을 다시 낸다. 나눗셈 나머지는 큰 소수부 순(같으면 앞 행)으로 1원씩 준다 —
 * 공제 합계는 엔진 값 그대로고(Σ = 묶음 공제), ㉟는 서식 산식을 그 시트의 ㉓로 낸 값과 1원 안에서 같다. 엔진 값·세액·본표 ㉒·부표5 ㊴는 바뀌지 않는다.
 * `hop` echo가 없는 옛 결과(묶음을 알 수 없음)는 그대로 둔다.
 */
import type { RcRelationRow } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";

/** 이 함수가 읽고 다시 쓰는 부표5 행의 부분 — `RcSchedule5Row`가 만족한다(순환 import 방지용 구조 타입) */
export interface HopSplittable {
  gainIndirect?: number;
  netIndirect?: number;
  dividend2?: { deduction: number };
}

export function splitHopDividends<T extends HopSplittable>(rels: RcRelationRow[], rows: T[]): T[] {
  const groups = new Map<number, number[]>();
  rels.forEach((r, i) => {
    if (r.kind !== "indirect" || r.sec13Excluded || r.hop === undefined) return;
    groups.set(r.hop, [...(groups.get(r.hop) ?? []), i]);
  });
  const out = rows.map((r) => ({ ...r }));
  for (const idx of groups.values()) {
    const head = idx[0];
    const clause2 = rows[head].dividend2;
    // 묶음 안 이익이 있는 관계(㉓가 있는 행)가 둘 이상일 때만 나눈다 — 하나면 지금 배치가 이미 서식 산식과 같다
    const members = idx.filter((i) => rows[i].gainIndirect !== undefined && (rels[i].gain ?? 0) > 0);
    if (!clause2 || clause2.deduction <= 0 || members.length < 2) continue;
    const total = BigInt(clause2.deduction);
    const sum = members.reduce((a, i) => a + BigInt(rels[i].gain), 0n);
    const parts = members.map((i) => {
      const num = total * BigInt(rels[i].gain);
      return { i, floor: num / sum, rem: num % sum };
    });
    let left = total - parts.reduce((a, p) => a + p.floor, 0n);
    const order = [...parts].sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
    const extra = new Map<number, bigint>();
    for (const p of order) {
      if (left <= 0n) break;
      extra.set(p.i, 1n);
      left -= 1n;
    }
    for (const p of parts) {
      const share = Number(p.floor + (extra.get(p.i) ?? 0n));
      out[p.i].dividend2 = { ...clause2, deduction: share };
      out[p.i].netIndirect = (rows[p.i].gainIndirect ?? 0) - share;
    }
  }
  return out;
}
