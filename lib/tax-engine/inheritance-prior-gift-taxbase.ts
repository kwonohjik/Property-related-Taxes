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
 *   직계비속 5천·4촌 이내 혈족·3촌 이내 인척 1천(2025.3.14. 전 증여는 6촌 이내 혈족·4촌 이내 인척 — 법률 제20777호
 *   부칙 제4조)·그 외 0. → doneeId(수증자) 단위 통산.
 *
 * 도출 우선순위:
 *   ① giftTaxBase 명시 → 그대로 (수동 override·증여세 이력 보존)
 *   ② doneeRelation → §53 관계공제
 *   ③ doneeId → heirs.relation 매핑 → §53 관계공제
 *   ④ 도출 불가(관계 미입력 수유자·corporate·orphan·doneeId 無) → giftAmount 유지 (관계 미입력 수유자는 ⑧·⑫가 막는다)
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
import { resolveExplicitRows } from "./deductions/prior-gift-window-caps";
import type { ResolvedExplicitRows } from "./deductions/prior-gift-window-caps";
import { isWithinSec47Window } from "./gift-prior-aggregation";
import { safeMultiplyThenDivide } from "./tax-utils";
import { parseISO } from "./utc-date";
// 엔진→lib/calc import (선례: inheritance-farming-deduction.ts:20). derive는 types만 의존 → 순환 없음.
import { deriveDoneeRelationFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { priorGiftDoneeKey } from "./inheritance-prior-gift-donee-key";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import { recordedGiftDeduction } from "@/lib/calc/prior-gift-tax-base-rule";
import {
  toGiftDeductionDonorRelation,
  isDoneeMinorAtGift,
} from "@/lib/calc/prior-gift-deduction-perspective";
import type {
  PriorGift,
  Heir,
  DonorRelation,
} from "./types/inheritance-gift.types";
// 조특법 §30의5①·§30의6① 특례 공제 — 증여세 특례 스트림과 같은 증여일 연혁표(창업 5억 · 가업 2022년까지 5억, 2023년부터 10억)
import { specialTreatmentDeductionAt } from "./special-treatment-eras";

/**
 * 특례 증여(과세표준 미입력)의 공제액 — 수증자·특례 종류별로 날짜순 합산, 각 회차 증여일의 공제 한도에서 앞 회차가
 * 쓴 공제(과세표준 명시 회차 포함)를 뺀 잔여를 이 회차에 쓴다(합산 과세표준 − 앞 회차 과세표준과 같다).
 */
function specialDeductionByIndex(gifts: PriorGift[]): Map<number, number> {
  const groups = new Map<string, number[]>();
  gifts.forEach((g, i) => {
    if (g.specialTreatmentType === undefined) return;
    // 수증자 미선택 행은 회차마다 따로 — 화면·API는 「상속인에게 증여」 켜진 미선택 특례 행을 막는다(special-treatment-era-rule.ts
    // `checkSpecialTreatmentDoneeRule`). 토글 꺼진 행·엔진 직접 호출을 위해 남긴다.
    const key = `${g.doneeId ?? `__sp_${i}__`}|${g.specialTreatmentType}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const out = new Map<number, number>();
  for (const indexes of groups.values()) {
    // 같은 날은 과세표준 명시 행(받은 공제가 정해진 행)을 먼저 — 남은 한도를 자동 행이 쓴다(입력 순서 무관)
    const explicitFirst = (i: number) => (gifts[i].giftTaxBase !== undefined ? 0 : 1);
    const ordered = [...indexes].sort((a, b) =>
      gifts[a].giftDate < gifts[b].giftDate
        ? -1
        : gifts[a].giftDate > gifts[b].giftDate
          ? 1
          : explicitFirst(a) - explicitFirst(b) || a - b,
    );
    let used = 0;
    for (const i of ordered) {
      const g = gifts[i];
      const remaining = Math.max(0, specialTreatmentDeductionAt(g.specialTreatmentType!, g.giftDate) - used);
      // 과세표준 명시 행(직접 입력 모드)도 한도를 쓴다 — 그 회차가 실제로 받은 공제(가액 − 과세표준)까지만. 빼면 뒤 회차가 같은
      // 특례 공제를 다시 받는다(2026-12-14 사전증여 리뷰 4번 별건 ① — §53 묶음 확정 4번과 같은 Min 규칙). 명시 행 값은 그대로 둔다.
      const ded = Math.min(g.giftAmount, remaining, g.giftTaxBase !== undefined ? Math.max(0, g.giftAmount - g.giftTaxBase) : Infinity);
      used += ded;
      if (g.giftTaxBase === undefined) out.set(i, ded);
    }
  }
  return out;
}

interface DeductionRow {
  giftDate: string;
  giftAmount: number;
  /** 과세표준 명시 행의 실제 공제 합계(가액 − 과세표준) — §53 공제 상한(`SequentialDeductionRow.deductionCap`). 있으면 명시 행 */
  deductionCap?: number;
  /** 그 행의 §53 관계(그 증여일의 미성년 여부) — 행마다 정한다(재산상속46014-1664: 미성년 때 공제받고 성년이 된 뒤 증여는 성년 한도 − 이미 공제받은 금액) */
  rel: DonorRelation;
  /** 명시 행에 적은 §53의2 공제 — 기록된 §53(가액 − 과세표준 − 이 값)이 입력으로 설명되는지 판정할 때 쓴다(별건 ③) */
  marriageBirth?: number;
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
 * @param resolved 명시 행 판정(`resolveExplicitRows`) — 설명되는 명시 행은 자동 행과 같이 창 안에서 공제가 풀리고 안분된다(별건 ③)
 * @param original 각 행이 증여 당시 받은 §53 공제 (전체 순차)
 * @param k 계산할 행
 */
function freedDeductionTaxBase(
  rows: DeductionRow[],
  resolved: ResolvedExplicitRows,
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

  // 설명되는 명시 행은 창 안에서 상한을 지운다 — 입력된 창 밖 앞 증여가 쓰던 몫을 자동 행과 같이 받는다(별건 ③ — 재산세과-289 사례를
  // 명시 행으로 넣어도 같은 값). 설명되지 않는 명시 행은 Min(규칙값, 가액 − 과세표준) 상한 그대로(확정 4번).
  const windowDeductions = sequentialRelationDeductions(windowPos.map((p) => resolved.windowRows[p]));
  const windowDeduction = windowDeductions.reduce((s, d) => s + d, 0);
  const originalDeduction = windowPos.reduce((s, p) => s + original[p], 0);
  if (windowDeduction <= originalDeduction) return undefined; // 풀린 공제 없음

  const windowAmount = windowPos.reduce((s, p) => s + rows[p].giftAmount, 0);
  const windowTaxBase = windowAmount - windowDeduction;
  const priorTaxBase = windowPos
    .filter((p) => p !== k)
    .reduce((s, p) => {
      const amount = rows[p].giftAmount;
      // 명시 행은 그 회차가 받은 §53(original — 전체 순서 값)으로. 합산 과세표준이 §53만 뺀 값이라 앞 회차 과세표준도 §53만 뺀
      // 값으로 맞춘다(§53의2는 끝에서 행마다 뺀다) — 명시 과세표준(§53의2·감정평가 수수료가 섞인 값)을 쓰면 「풀린 공제」 보정이
      // 뒤 회차 공제를 빼앗는다(2026-12-14 검증 3차 반례). 공제 0인 명시 행은 입력된 앞 증여로 그 0이 설명될 때만 자동 행과 같이
      // 안분한다(별건 ③) — 설명하지 못하면 입력에 없는 증여가 공제를 쓴 것이라 추정하지 않는다.
      const deduction =
        original[p] > 0 || !resolved.explained[p]
          ? original[p]
          : safeMultiplyThenDivide(windowDeduction, amount, windowAmount);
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

  const heirById = new Map<string, Heir>(heirs.map((h) => [h.id, h]));
  // [C] 미성년 도출용 birthDate 맵 — §53 직계존속 미성년 2천 분기.
  const birthDateById = new Map<string, string | undefined>(
    heirs.map((h) => [h.id, h.birthDate]),
  );

  // 관계 도출 (피상속인 관점): ② doneeRelation 우선, ③ doneeId→상속인. 관계 미입력 수유자·corporate·orphan → undefined.
  const resolveRel = (g: PriorGift): DonorRelation | undefined => {
    if (g.doneeRelation) return g.doneeRelation;
    if (!g.doneeId) return undefined;
    const h = heirById.get(g.doneeId);
    return h ? deriveDoneeRelationFromHeir(h) : undefined;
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

  // 수증자 단위 묶음 — 관계 도출 가능 건 (§53 통산 대상). doneeId, 없으면 수동 행의 「수증자 이름」(priorGiftDoneeKey).
  // 둘 다 없는 건: 인덱스를 가상 키로 사용(단건 처리 — 2개 이상이면 ⑧·⑫가 이름을 요구한다).
  const resolveKey = (g: PriorGift, idx: number): string | undefined => {
    if (!resolveRel(g)) return undefined; // ④ 관계 도출 불가
    return priorGiftDoneeKey(g) ?? `__rel_${idx}__`;
  };

  // giftTaxBase 명시 건(① — 이력 행·직접 입력 모드)도 묶음에 넣는다: 자기 과세표준은 아래에서 그대로 두지만, 그 회차가 받은 공제는
  // 같은 수증자 뒤 회차의 §53 한도에서 빠져야 한다(§53 후단 「그 증여를 받기 전 10년 이내에 공제받은 금액」). 빼면 뒤 회차가
  // 같은 공제를 다시 받아, 두 회차를 모두 직접 입력한 결과와 달라진다(2026-12-14 사전증여 리뷰 확정 4번).
  const indexesByDonee = new Map<string, number[]>();
  gifts.forEach((g, i) => {
    if (g.specialTreatmentType !== undefined) return; // 특례 증여 — §53 대신 특례 공제(아래)
    const key = resolveKey(g, i);
    if (!key) return; // ④ 도출 불가 제외
    indexesByDonee.set(key, [...(indexesByDonee.get(key) ?? []), i]);
  });

  // 키 단위 §53 공제 — 각 사전증여일의 한도로 날짜순 순차 공제.
  const deductionByIndex = new Map<number, number>();
  for (const indexes of indexesByDonee.values()) {
    // [C] 수증자 관점 + 미성년 변환된 관계로 §53 한도 적용 (피상속인 관점 직접 사용 금지).
    //   미성년 여부는 행마다 그 증여일 기준이다(§53 2호 단서 「미성년자가 … 증여를 받은 경우」 · 서일46014-10069 「증여일 현재」).
    //   직계존속 성년·미성년은 같은 호라 순차 공제가 10년 안 앞 공제를 뺀다(재산상속46014-1664). 종전에는 첫 자동 행의 관계
    //   하나를 묶음 전체에 써 미성년→성년 혼합에서 과세표준이 입력 순서에 따라 갈렸다(사용자 결정 2026-12-16).
    if (indexes.every((i) => gifts[i].giftTaxBase !== undefined)) continue; // 모두 명시 건 — 도출할 것이 없다
    // 명시 건이 쓰는 §53 한도 = Min(규칙값, 실제 공제 합계 = 가액 − 과세표준 − 감정평가 수수료). 규칙값만 쓰면 당시 공제를 덜 받은
    // 회차가 뒤 회차 한도를 빼앗고(§53 후단 「공제받은 금액」), 합계만 쓰면 거기 섞인 §53의2 공제까지 §53으로 센다.
    // 한계: 입력에 없는 다른 증여(다른 직계존속 등)가 §53을 쓴 회차에 §53의2가 섞이거나 수수료 칸이 비면 여전히 과다 소비할 수 있다.
    const rows: DeductionRow[] = indexes.map((i) => {
      const g = gifts[i];
      return {
        giftDate: g.giftDate,
        giftAmount: g.giftAmount,
        rel: resolveDeductionRel(g)!, // 묶음 키가 resolveRel로 정해져 같은 행에서 undefined일 수 없다
        ...(g.giftTaxBase !== undefined
          ? {
              deductionCap: recordedGiftDeduction({ ...g, giftTaxBase: g.giftTaxBase }),
              marriageBirth: g.marriageBirthDeduction,
            }
          : {}),
      };
    });
    // 명시 행 판정(별건 ③) — 전체 순차 공제는 상한 그대로(종전 값), 합산 창에서만 설명되는 명시 행의 상한을 지운다
    const resolved = resolveExplicitRows(
      rows.map((r) => ({
        giftDate: r.giftDate,
        giftAmount: r.giftAmount,
        deductionCap: r.deductionCap,
        donorRelation: r.rel,
        marriageBirth: r.marriageBirth,
      })),
    );
    const deductions = sequentialRelationDeductions(resolved.rows);
    indexes.forEach((i, k) => {
      // 풀린 공제 보정 — 합산 과세표준 − 앞 회차 과세표준 (없으면 순차 공제 그대로)
      const freedBase = freedDeductionTaxBase(rows, resolved, deductions, k);
      deductionByIndex.set(i, freedBase === undefined ? deductions[k] : gifts[i].giftAmount - freedBase);
    });
  }

  const specialDeduction = specialDeductionByIndex(gifts);
  // §53의2③ 수증자별 합산 1억 캡 — branch 2(자동 도출) 건만, 증여일 순으로.
  const mbDeductions = marriageBirthDeductionsByDate(
    gifts,
    (g, i) => g.giftTaxBase === undefined && !specialDeduction.has(i) && deductionByIndex.has(i),
  );

  return gifts.map((g, i) => {
    if (g.giftTaxBase !== undefined) return g; // ① 보존
    // 도출한 과세표준에는 감정평가수수료가 반영되지 않는다 — 행에 남은 값을 두면 §24 3호가 한 번 더 뺀다
    const { giftAppraisalFee: _fee, giftPriorAppraisalFee: _priorFee, ...row } = g;
    const special = specialDeduction.get(i);
    if (special !== undefined) return { ...row, giftTaxBase: g.giftAmount - special }; // 조특법 특례 공제
    const deduction = deductionByIndex.get(i);
    if (deduction === undefined) return g; // ④ 도출 불가 — giftAmount 유지

    // §53의2(혼인·출산) — branch 2(giftTaxBase 미설정) 자동 도출 시 추가 차감(수증자별 합산 1억 캡 §53의2③).
    return { ...row, giftTaxBase: Math.max(0, g.giftAmount - deduction - mbDeductions[i]) };
  });
}
