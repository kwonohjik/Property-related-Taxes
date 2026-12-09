/**
 * 사전증여 §53 증여재산공제 자동 도출 — 상속인별 배부(STEP 13) 직접배부 정정.
 *
 * 상속세 모드 UI(GiftRowEditor)는 giftTaxBase(증여 과세표준) 입력란이 없어
 * (증여세 모드 전용) priorGift.giftTaxBase가 항상 undefined. 그 결과
 * inheritance-allocation.ts:sumPriorGiftsByDonee의 `giftTaxBase ?? giftAmount`
 * fallback이 항상 작동 → 직접배부에 §53 공제 미반영(이미지 53: 배우자 760M, 정답 160M).
 *
 * 본 헬퍼는 doneeId 단위로 §53 관계공제를 자동 차감하여 giftTaxBase를 도출한다.
 * 한도는 **각 사전증여일**의 규칙이며 날짜순으로 순차 공제한다(`sequentialRelationDeductions`).
 *
 * 법령 (KoreanLaw 상증법 mst 276123 §53, 2026-06-01 검증):
 *   상증법 §53 — "수증자를 기준으로" 10년 통산 공제. 현행: 배우자 6억·직계존속 5천(미성년 2천)·
 *   직계비속 5천·6촌이내 혈족·4촌이내 인척 1천·그 외 0. → doneeId(수증자) 단위 통산.
 *
 * 도출 우선순위:
 *   ① giftTaxBase 명시 → 그대로 (수동 override·증여세 이력 보존)
 *   ② doneeRelation → §53 관계공제
 *   ③ doneeId → heirs.relation 매핑 → §53 관계공제
 *   ④ 도출 불가(legatee·corporate·orphan·doneeId 無) → giftAmount 유지 (§53 대상 아님)
 *
 * 풀린 공제 보정(`freedDeductionTaxBase`): 합산기간 밖으로 빠진 더 앞 증여가 쓰던 공제가 그 증여의
 * 합산에서 다시 생기면, 순차 공제는 그 공제를 전부 이 증여에 배정해 과세표준이 0(음수)이 된다.
 * 이때만 이 증여의 과세표준 = 그 합산의 과세표준 − 앞 회차 과세표준(재산세과-289 방식)으로 둔다.
 * (조심2018서4769: 과세표준이 음수가 돼 기납부 증여세를 공제하지 못하는 해석은 §28② 개정취지에 반함.)
 *
 * 조특법 특례 증여(specialTreatmentType — 창업자금 §30의5·가업승계 §30의6)는 §53 묶음에서 뺀다.
 * 「「상속세 및 증여세법」 제53조, 제53조의2 및 제56조에도 불구하고 … 증여세 과세가액에서 5억원[가업승계 2023.1.1.
 * 이후 증여분 10억원]을 공제」하므로 과세표준 = 가액 − 특례 공제(같은 수증자·같은 특례의 여러 회차는 「각각의 증여세
 * 과세가액을 합산하여 적용」 — 날짜순으로 공제 잔여를 쓴다). 일반 증여의 §53 공제는 특례 증여가 쓰지 않는다
 * (§30의5⑪ — 창업자금 외 증여재산은 창업자금 과세가액에 합산하지 않음). §53의2(혼인·출산)도 특례 증여에는 없다.
 *
 * Pure Engine. mutate 금지 — 새 배열 반환.
 */

import { sequentialRelationDeductions } from "./deductions/gift-deductions";
import { isWithinSec47Window } from "./gift-prior-aggregation";
import { safeMultiplyThenDivide } from "./tax-utils";
import { parseISO } from "./utc-date";
// 엔진→lib/calc import (선례: inheritance-farming-deduction.ts:20). derive는 types만 의존 → 순환 없음.
import { deriveDoneeRelationFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { makeMarriageBirthCapper } from "@/lib/calc/prior-gift-marriage-birth-cap";
import {
  toGiftDeductionDonorRelation,
  isDoneeMinorAtGift,
} from "@/lib/calc/prior-gift-deduction-perspective";
import type {
  PriorGift,
  Heir,
  DonorRelation,
} from "./types/inheritance-gift.types";

/** 조특법 §30의5① 창업자금 특례 공제 — 2006.1.1. 신설본(법률 제7839호)부터 현행까지 5억원 */
const STARTUP_SPECIAL_DEDUCTION = 500_000_000;
/** 조특법 §30의6① 가업승계 특례 공제 — 2008.1.1. 제정본~2022.12.31. 증여분 5억원(법률 제19199호 부칙 §35①) */
const FAMILY_BUSINESS_SPECIAL_DEDUCTION_PRE_2023 = 500_000_000;
/** 조특법 §30의6① 가업승계 특례 공제 — 2023.1.1. 이후 증여분 10억원(법률 제19199호) */
const FAMILY_BUSINESS_SPECIAL_DEDUCTION = 1_000_000_000;

function specialDeductionAt(type: NonNullable<PriorGift["specialTreatmentType"]>, giftDate: string): number {
  if (type === "startup") return STARTUP_SPECIAL_DEDUCTION;
  return giftDate < "2023-01-01" ? FAMILY_BUSINESS_SPECIAL_DEDUCTION_PRE_2023 : FAMILY_BUSINESS_SPECIAL_DEDUCTION;
}

/**
 * 특례 증여(과세표준 미입력)의 공제액 — 수증자·특례 종류별로 날짜순 합산, 각 회차 증여일의 공제 한도에서 앞 회차가
 * 쓴 공제를 뺀 잔여를 이 회차에 쓴다(합산 과세표준 − 앞 회차 과세표준과 같다).
 */
function specialDeductionByIndex(gifts: PriorGift[]): Map<number, number> {
  const groups = new Map<string, number[]>();
  gifts.forEach((g, i) => {
    if (g.specialTreatmentType === undefined || g.giftTaxBase !== undefined) return;
    const key = `${g.doneeId ?? `__sp_${i}__`}|${g.specialTreatmentType}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const out = new Map<number, number>();
  for (const indexes of groups.values()) {
    const ordered = [...indexes].sort((a, b) =>
      gifts[a].giftDate < gifts[b].giftDate ? -1 : gifts[a].giftDate > gifts[b].giftDate ? 1 : a - b,
    );
    let used = 0;
    for (const i of ordered) {
      const g = gifts[i];
      const ded = Math.min(g.giftAmount, Math.max(0, specialDeductionAt(g.specialTreatmentType!, g.giftDate) - used));
      used += ded;
      out.set(i, ded);
    }
  }
  return out;
}

interface DeductionRow {
  giftDate: string;
  giftAmount: number;
}

/**
 * 풀린 공제가 있는 합산에서 이 증여의 과세표준 (상증법 §28② 「가산한 증여재산의 과세표준」).
 *
 * 그 증여일의 §47② 합산(10년, 1999.1.1. 전 증여 5년) 안에서 순차 공제한 합계가, 같은 증여들이
 * 각자 증여 당시 받은 공제(`original`) 합계보다 크면 — 합산기간 밖으로 빠진 더 앞 증여가 쓰던 공제가
 * 이 합산에서 다시 생긴 것이다. 그때만
 *   이 증여의 과세표준 = 그 합산의 과세표준 − Σ 앞 회차 과세표준
 *   앞 회차 과세표준 = 당시 공제를 받았으면 가액 − 그 공제, 못 받았으면 가액 − 이번 합산 공제의 가액 비율 안분
 *   (재산세과-289, 2009.9.23. · 서일46014-10913, 2003.7.11.)
 * 으로 계산한다. 풀린 공제가 없으면 undefined(순차 공제 그대로 — 재산세과-449·법규재산2014-254와 같다).
 *
 * @param rows 같은 수증자의 사전증여 (입력 순서)
 * @param original 각 행이 증여 당시 받은 §53 공제 (전체 순차)
 * @param k 계산할 행
 */
function freedDeductionTaxBase(
  rows: DeductionRow[],
  rel: DonorRelation,
  original: number[],
  k: number,
): number | undefined {
  const target = rows[k];
  if (!target.giftDate) return undefined;
  const ref = parseISO(target.giftDate);
  const windowPos = rows
    .map((_, p) => p)
    .filter(
      (p) =>
        p === k ||
        (Boolean(rows[p].giftDate) &&
          (rows[p].giftDate < target.giftDate || (rows[p].giftDate === target.giftDate && p < k)) &&
          isWithinSec47Window(rows[p].giftDate, ref)),
    );
  if (windowPos.length < 2) return undefined;

  const windowDeductions = sequentialRelationDeductions(
    windowPos.map((p) => ({ giftDate: rows[p].giftDate, donorRelation: rel, giftAmount: rows[p].giftAmount })),
  );
  const windowDeduction = windowDeductions.reduce((s, d) => s + d, 0);
  const originalDeduction = windowPos.reduce((s, p) => s + original[p], 0);
  if (windowDeduction <= originalDeduction) return undefined; // 풀린 공제 없음

  const windowAmount = windowPos.reduce((s, p) => s + rows[p].giftAmount, 0);
  const windowTaxBase = windowAmount - windowDeduction;
  const priorTaxBase = windowPos
    .filter((p) => p !== k)
    .reduce((s, p) => {
      const amount = rows[p].giftAmount;
      const deduction =
        original[p] > 0 ? original[p] : safeMultiplyThenDivide(windowDeduction, amount, windowAmount);
      return s + Math.max(0, amount - deduction);
    }, 0);
  return Math.min(target.giftAmount, Math.max(0, windowTaxBase - priorTaxBase));
}

/**
 * 사전증여 배열의 각 항목에 giftTaxBase(증여 과세표준 = giftAmount − §53 공제)를 도출하여 부여.
 *
 * @param gifts 사전증여 내역 (이미 §13 cutoff 필터된 집합 권장)
 * @param heirs 상속인·수유자·법인 (doneeId → relation 매핑용)
 * @returns giftTaxBase가 채워진 새 PriorGift 배열 (원본 불변)
 */
export function derivePriorGiftTaxBase(
  gifts: PriorGift[],
  heirs: Heir[],
): PriorGift[] {
  if (gifts.length === 0) return gifts;

  const relById = new Map<string, Heir["relation"]>(
    heirs.map((h) => [h.id, h.relation]),
  );
  // [C] 미성년 도출용 birthDate 맵 — §53 직계존속 미성년 2천 분기.
  const birthDateById = new Map<string, string | undefined>(
    heirs.map((h) => [h.id, h.birthDate]),
  );

  // 관계 도출 (피상속인 관점): ② doneeRelation 우선, ③ doneeId→relation. legatee·corporate·orphan → undefined.
  const resolveRel = (g: PriorGift): DonorRelation | undefined => {
    if (g.doneeRelation) return g.doneeRelation;
    if (!g.doneeId) return undefined;
    const r = relById.get(g.doneeId);
    return r ? deriveDoneeRelationFromHeir(r) : undefined;
  };

  // [C] §53/§53의2 공제 관계 (수증자 관점) — doneeRelation(피상속인 관점)을 변환.
  //   doneeRelation 자체는 불변(신고서 표시 보존). 증여 당시 미성년이면 직계존속 2천 분기.
  const resolveDeductionRel = (g: PriorGift): DonorRelation | undefined => {
    const rel = resolveRel(g);
    if (!rel) return undefined;
    const minor = isDoneeMinorAtGift({
      giftDate: g.giftDate,
      birthDate: g.doneeId ? birthDateById.get(g.doneeId) : undefined,
      doneeWasMinorAtGift: g.doneeWasMinorAtGift,
    });
    return toGiftDeductionDonorRelation(rel, minor);
  };

  // doneeId 단위 묶음 — giftTaxBase 미명시 & 관계 도출 가능 건만 (§53 통산 대상).
  // doneeId 없고 doneeRelation만 있는 건: 인덱스를 가상 키로 사용(단건 처리).
  const resolveKey = (g: PriorGift, idx: number): string | undefined => {
    if (!resolveRel(g)) return undefined; // ④ 관계 도출 불가
    return g.doneeId ?? `__rel_${idx}__`; // doneeId 우선, 없으면 인덱스 기반 단건 키
  };

  const indexesByDonee = new Map<string, number[]>();
  gifts.forEach((g, i) => {
    if (g.giftTaxBase !== undefined) return; // ① 명시 보존
    if (g.specialTreatmentType !== undefined) return; // 특례 증여 — §53 대신 특례 공제(아래)
    const key = resolveKey(g, i);
    if (!key) return; // ④ 도출 불가 제외
    indexesByDonee.set(key, [...(indexesByDonee.get(key) ?? []), i]);
  });

  // 키 단위 §53 공제 — 각 사전증여일의 한도로 날짜순 순차 공제.
  const deductionByIndex = new Map<number, number>();
  for (const indexes of indexesByDonee.values()) {
    // [C] 수증자 관점 + 미성년 변환된 관계로 §53 한도 적용 (피상속인 관점 직접 사용 금지).
    //   미성년 여부는 키의 대표 건(첫 입력 건) giftDate 기준 (v1 — 동일 수증자 혼합연령 다건은 후속).
    const rel = resolveDeductionRel(gifts[indexes[0]]);
    if (!rel) continue;
    const rows = indexes.map((i) => ({ giftDate: gifts[i].giftDate, giftAmount: gifts[i].giftAmount }));
    const deductions = sequentialRelationDeductions(rows.map((r) => ({ ...r, donorRelation: rel })));
    indexes.forEach((i, k) => {
      // 풀린 공제 보정 — 합산 과세표준 − 앞 회차 과세표준 (없으면 순차 공제 그대로)
      const freedBase = freedDeductionTaxBase(rows, rel, deductions, k);
      deductionByIndex.set(i, freedBase === undefined ? deductions[k] : gifts[i].giftAmount - freedBase);
    });
  }

  // §53의2③ 수증자별 합산 1억 캡 — branch 2(자동 도출) 건만 take (early-return 건 미호출, 순서 보존).
  const mbCapper = makeMarriageBirthCapper();
  const specialDeduction = specialDeductionByIndex(gifts);

  return gifts.map((g, i) => {
    if (g.giftTaxBase !== undefined) return g; // ① 보존
    const special = specialDeduction.get(i);
    if (special !== undefined) return { ...g, giftTaxBase: g.giftAmount - special }; // 조특법 특례 공제
    const deduction = deductionByIndex.get(i);
    if (deduction === undefined) return g; // ④ 도출 불가 — giftAmount 유지

    // §53의2(혼인·출산) — branch 2(giftTaxBase 미설정) 자동 도출 시 추가 차감.
    // 수증자별 합산 1억 캡: §53의2③ (capper.take — doneeId 기준 누적).
    const mbDed = mbCapper.take(g);
    return { ...g, giftTaxBase: Math.max(0, g.giftAmount - deduction - mbDed) };
  });
}
