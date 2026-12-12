/**
 * §45의4 주주 명부(별지 제10호의4서식 부표1·2) — 폼 → 엔진 입력(④), 화면 검증(⑧), 화면 표시값.
 *
 * 명부 행은 §45의3 주주·간접출자법인 행(`RcShareholderRow`·`RcIntermediaryRow`)과 같은 모양이라 노드 변환은 §45의3과
 * **같은 함수**(`buildRcIntermediaryCorps`)다 — 폼 상태 이름만 `boRoster*`로 갈아 끼운 뷰를 넘긴다.
 * 비율 계산·값 정합 판정은 엔진(`business-opportunity-roster.ts`) 한 곳이고, ⑫ 서버 refine도 같은 `boRosterIssue`를 쓴다.
 */
import { parseDecimal } from "@/lib/calc/number-parse";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { BoRoster } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";
import { analyzeBoRoster } from "@/lib/tax-engine/gift-deemed/business-opportunity-roster";
import { boRosterIssue } from "@/lib/tax-engine/gift-deemed/business-opportunity-roster";
import { buildRcIntermediaryCorps } from "./gift-deemed-rc-graph-gate";
import { rcNodeLabel } from "./gift-deemed-rc-graph-gate";
import { rcParseRatio } from "./gift-deemed-rc-graph-gate";

/** 명부 입력 방법을 「주주 명부로 계산」으로 골랐다 — 렌더·전송·검증이 같은 술어(3중 패턴). 옛 저장분은 필드가 없어 직접 입력이다 */
export const isBoRosterMode = (form: Pick<DeemedFormState, "boRatioInputMode">): boolean => form.boRatioInputMode === "roster";

/** §45의3 노드 편집기·변환 함수가 읽는 `rc*` 이름으로 갈아 끼운 뷰 — 매출처·배당 공제는 쓰지 않는다 */
export function boRosterAsRcView(form: DeemedFormState): DeemedFormState {
  return { ...form, rcShareholders: form.boRosterHolders, rcIntermediaryCorps: form.boRosterCorps, rcSalesPartners: [], rcShowDividendDeduction: false };
}

export function buildBoRoster(form: DeemedFormState): BoRoster {
  const view = boRosterAsRcView(form);
  return {
    doneeId: form.boRosterDoneeId,
    shareholders: form.boRosterHolders.map((row) => ({
      id: row.id,
      name: row.name,
      // 법인주주의 관계는 의미가 없다 — 지배주주등은 개인만 센다
      relation: row.isCorporate ? "other" : (row.relation as "self" | "relative" | "other") || "other",
      directRatio: rcParseRatio(row.directRatioPctStr),
      isCorporate: row.isCorporate,
    })),
    intermediaryCorps: buildRcIntermediaryCorps(view, false).map((n) => ({
      corpShareholderId: n.corpShareholderId,
      stakeInBeneficiary: n.stakeInBeneficiary,
      ...(n.name !== undefined ? { name: n.name } : {}),
      ...(n.corpOwners ? { corpOwners: n.corpOwners } : {}),
      owners: n.owners.map((o) => ({ individualId: o.individualId, ratio: o.ratio })),
    })),
  };
}

/** 명부에서 계산한 비율 3종 — 명부에 오류가 있으면 null(④는 자리표시자를 보내고 ⑧·⑫가 막는다) */
export function boRosterRatios(form: DeemedFormState) {
  const roster = buildBoRoster(form);
  return boRosterIssue(roster) ? null : analyzeBoRoster(roster);
}

/**
 * ⑧ — 폼에서만 보이는 빈 칸·미선택을 먼저 막고, 값 정합은 엔진 `boRosterIssue`(⑫와 같은 함수)에 맡긴다.
 * 빈 칸은 ④가 0으로 보내 ⑫가 구분할 수 없으므로 ⑧만 막는다(「명시 0」과 「미입력」 — §45의3 RC-F와 같은 이유).
 */
export function boRosterFormError(form: DeemedFormState): string | null {
  const holders = form.boRosterHolders;
  if (holders.length === 0) return "주주 명부에 수혜법인의 주주를 입력하세요";
  for (const [i, row] of holders.entries()) {
    const n = i + 1;
    if (!row.name.trim()) return `${n}번째 주주 이름을 입력하세요`;
    if (row.directRatioPctStr.trim() === "") return `${n}번째 주주의 직접지분율을 입력하세요 (직접 보유하지 않으면 0)`;
    if (parseDecimal(row.directRatioPctStr) < 0) return `${n}번째 주주의 직접지분율은 0 이상이어야 합니다`;
    if (!row.isCorporate && !row.relation) return `${n}번째 주주의 관계를 선택하세요 (지배주주·친족·해당 없음)`;
  }
  const view = boRosterAsRcView(form);
  const rowIds = new Set(form.boRosterCorps.map((r) => r.id));
  const individualIds = new Set(holders.filter((s) => !s.isCorporate).map((s) => s.id));
  for (const [i, row] of form.boRosterCorps.entries()) {
    const n = i + 1;
    const label = `${n}번째 간접출자법인 「${rcNodeLabel(row, view)}」`;
    if (!row.corpShareholderId) return `${n}번째 간접출자법인의 법인주주를 선택하세요`;
    if (row.upperOnly) {
      if (!(row.name ?? "").trim()) return `${label}의 이름을 입력하세요`;
    } else if (row.stakeInBeneficiaryPctStr.trim() === "") return `${label}의 수혜법인 지분율을 입력하세요`;
    for (const [j, o] of row.owners.entries()) {
      if (!o.individualId || !individualIds.has(o.individualId)) return `${label}의 ${j + 1}번 소유주를 명부의 개인 주주 중에서 선택하세요`;
      if (o.ratioPctStr.trim() === "") return `${label}의 ${j + 1}번 소유주 지분율을 입력하세요`;
    }
    for (const [m, co] of (row.corpOwners ?? []).entries()) {
      if (!co.upperRowId || !rowIds.has(co.upperRowId)) return `${label}의 ${m + 1}번째 상위 법인 보유자를 선택하세요`;
      if (co.ratioPctStr.trim() === "") return `${label}의 ${m + 1}번째 상위 법인 보유자 지분율을 입력하세요`;
    }
  }
  if (!form.boRosterDoneeId) return "수증자를 선택하세요 (지배주주 또는 친족인 개인 주주)";
  const issue = boRosterIssue(buildBoRoster(form));
  return issue ? `주주 명부: ${issue}` : null;
}
