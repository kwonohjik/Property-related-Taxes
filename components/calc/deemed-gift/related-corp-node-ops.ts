/**
 * §45의3 일감몰아주기 — 섹션 3(간접출자법인·상위 법인 노드) **순수 변환 함수**.
 *
 * 컴포넌트는 이 함수가 돌려준 patch 를 `set()` 한 번에 적용한다. «행 목록 + 그 행을 가리키던 모든 참조»를
 * 같은 patch 에서 바꾸는 것이 목적이다 — `useEffect` 로 store 를 사후 동기화하지 않는다(무한 루프 정책).
 *
 * 참조 키 규칙:
 *   · 노드 간 보유(`corpOwners[].upperRowId`)와 ⑭2·4호 via(`viaRowId`) = **폼 행 `RcIntermediaryRow.id`**.
 *     법인주주 select 를 바꿔도 `corpShareholderId` 와 달리 깨지지 않는다. ④가 `corpShareholderId` 로 번역한다.
 *   · ⑭1호(`intermediaryCorpShareholderId`)는 기존대로 `corpShareholderId` 키 — 상위 전용 노드는 `corpShareholderId = row.id`.
 */
import type { DeemedFormState } from "./shared";
import type { RcIntermediaryRow, RcSalesRow, RcShareholderRow } from "./deemed-form-rows";
import { rcNodeLabel } from "@/lib/calc/gift-deemed-rc-graph-gate";

// 렌더·전송·검증이 **같은 술어**를 쓰도록 엔진 쪽 게이트를 그대로 내보낸다(3중 패턴).
export { isRcGraphVisible, isRcSec14Visible } from "@/lib/calc/gift-deemed-rc-graph-gate";

/** 노드 상한(엔진 `RC_GRAPH_MAX_NODES`와 같은 값 — 추가 버튼 비활성 기준. 관문은 ⑧ G-7) */
export const RC_NODE_ADD_LIMIT = 20;

type NodeForm = Pick<DeemedFormState, "rcShareholders" | "rcIntermediaryCorps" | "rcSalesPartners">;

/** 노드 표시명 — 내부 id 비노출. (엔진 게이트 모듈의 함수를 그대로 쓴다) */
export const intermediaryLabel = (row: RcIntermediaryRow, form: Pick<DeemedFormState, "rcShareholders">): string =>
  rcNodeLabel(row, form);

/** 노드 행이 «완성»됐는가 — via·보유자 후보에는 `corpShareholderId`가 있는 행만 오른다 */
export const isCompleteNode = (row: RcIntermediaryRow): boolean => row.corpShareholderId !== "";

/** `rowId` 가 (직접·간접으로) 보유하고 있는 모든 노드 행 id — 순환을 막는 후보 제외용 */
function descendantsOf(rows: RcIntermediaryRow[], rowId: string): Set<string> {
  const out = new Set<string>();
  const stack = [rowId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const r of rows) {
      if (out.has(r.id)) continue;
      if ((r.corpOwners ?? []).some((co) => co.upperRowId === cur)) {
        out.add(r.id);
        stack.push(r.id);
      }
    }
  }
  return out;
}

/**
 * `selfRowId` 행의 「상위 법인 보유자」 select 후보 = 완성된 다른 노드에서 **자기 자신과 자기가 보유한 후손**을 뺀 것.
 * 후손을 뺐으므로 UI 로는 순환(G-1)을 만들 수 없다(이력·API 로 들어온 순환은 ⑧·⑫ 가 막는다).
 */
export function candidateHolders(rows: RcIntermediaryRow[], selfRowId: string): RcIntermediaryRow[] {
  const banned = descendantsOf(rows, selfRowId);
  banned.add(selfRowId);
  return rows.filter((r) => isCompleteNode(r) && !banned.has(r.id));
}

/** 노드별 보유자 합계(%) — 개인 + 상위 법인. 파생 표시용(비차단, 관문은 ⑧ G-3) */
export function holderSumPct(row: RcIntermediaryRow, parse: (s: string) => number): { individual: number; corp: number; total: number } {
  const individual = row.owners.reduce((s, o) => s + parse(o.ratioPctStr), 0);
  const corp = (row.corpOwners ?? []).reduce((s, c) => s + parse(c.ratioPctStr), 0);
  return { individual, corp, total: individual + corp };
}

/**
 * `nextRows` 에 없는 행 id 를 가리키는 **모든 참조**를 걷어낸 `{rcIntermediaryCorps, rcSalesPartners}`.
 *   ① 다른 행의 `corpOwners[].upperRowId` (아직 고르지 않은 `""` 행은 보존)
 *   ② 매출처 `sec14n2`/`sec14n4` 의 `viaRowId` (호 객체 통째 해제 — 법인이 없으면 비율·선언도 의미가 없다)
 *   ③ 매출처 ⑭1호 `intermediaryCorpShareholderId` 가 더 이상 어떤 행의 `corpShareholderId` 도 아닐 때 `""`
 * 바뀐 것이 없으면 같은 배열 참조를 돌려준다(불필요한 리렌더 방지).
 */
export function pruneRefs(
  nextRows: RcIntermediaryRow[],
  sales: RcSalesRow[],
): Pick<DeemedFormState, "rcIntermediaryCorps" | "rcSalesPartners"> {
  const rowIds = new Set(nextRows.map((r) => r.id));
  const corpIds = new Set(nextRows.filter(isCompleteNode).map((r) => r.corpShareholderId));
  let rowsChanged = false;
  const rows = nextRows.map((r) => {
    const co = r.corpOwners;
    // `upperRowId === ""` 는 «방금 추가해 아직 법인을 고르지 않은 행» — 보존한다(⑧이 「선택하세요」로 막는다).
    const alive = (c: { upperRowId: string }) => c.upperRowId === "" || rowIds.has(c.upperRowId);
    if (!co || co.every(alive)) return r;
    rowsChanged = true;
    return { ...r, corpOwners: co.filter(alive) };
  });
  let salesChanged = false;
  const nextSales = sales.map((s) => {
    let cur = s;
    if (cur.sec14n2 && !rowIds.has(cur.sec14n2.viaRowId)) {
      const { sec14n2: _drop2, ...rest } = cur;
      cur = rest;
    }
    if (cur.sec14n4 && !rowIds.has(cur.sec14n4.viaRowId)) {
      const { sec14n4: _drop4, ...rest } = cur;
      cur = rest;
    }
    if (cur.intermediaryCorpShareholderId && !corpIds.has(cur.intermediaryCorpShareholderId)) {
      cur = { ...cur, intermediaryCorpShareholderId: "" };
    }
    if (cur !== s) salesChanged = true;
    return cur;
  });
  return {
    rcIntermediaryCorps: rowsChanged ? rows : nextRows,
    rcSalesPartners: salesChanged ? nextSales : sales,
  };
}

/** 행 삭제 + 참조 정리 — 한 번의 patch */
export function removeIntermediaryRow(form: NodeForm, idx: number): Pick<DeemedFormState, "rcIntermediaryCorps" | "rcSalesPartners"> {
  return pruneRefs(
    form.rcIntermediaryCorps.filter((_, i) => i !== idx),
    form.rcSalesPartners,
  );
}

/**
 * 주주 roster 변경 + 그 주주를 가리키던 간접출자법인 행 정리 + 참조 정리 — 한 번의 patch.
 *
 * 기존 `setShareholders` 로직(법인주주를 개인으로 되돌리거나 삭제하면 그 주주를 가리키던 «완성된» 행을 같은 patch 에서
 * 제거, 아직 법인주주를 고르지 않은 빈 행 `corpShareholderId === ""` 은 보존)에 두 가지를 더했다.
 *   1. **상위 전용 행(`upperOnly`)은 주주 행이 없으므로 이 필터 대상이 아니다** — 종전 필터를 그대로 두면
 *      `corpShareholderId = row.id` 인 상위 전용 행이 «주주 id 가 아니다»로 판정돼 통째로 사라진다.
 *   2. 법인주주가 **하나도 남지 않으면**(섹션 3 렌더 게이트 `isRcGraphVisible` 가 닫히면) 상위 전용 행도 비운다 —
 *      화면에 없는 노드가 ④로 가지 않게(렌더·전송·검증 술어 일치). 이 때 완성된 직접 주주 행은 이미 위 필터가 제거했다.
 */
export function onShareholdersChange(
  form: NodeForm,
  nextShareholders: RcShareholderRow[],
): Pick<DeemedFormState, "rcShareholders"> & Partial<Pick<DeemedFormState, "rcIntermediaryCorps" | "rcSalesPartners">> {
  const corpIds = new Set(nextShareholders.filter((s) => s.isCorporate).map((s) => s.id));
  const graphOpen = corpIds.size > 0;
  const kept = form.rcIntermediaryCorps.filter((r) => {
    if (r.upperOnly) return graphOpen;
    return r.corpShareholderId === "" || corpIds.has(r.corpShareholderId);
  });
  const pruned = pruneRefs(kept, form.rcSalesPartners);
  // 바뀐 키만 patch에 넣는다 — 변경이 없으면 키 자체를 넣지 않는다(IG-021 R-2 규약).
  const rowsChanged =
    kept.length !== form.rcIntermediaryCorps.length || pruned.rcIntermediaryCorps !== kept;
  const salesChanged = pruned.rcSalesPartners !== form.rcSalesPartners;
  return {
    rcShareholders: nextShareholders,
    ...(rowsChanged ? { rcIntermediaryCorps: pruned.rcIntermediaryCorps } : {}),
    ...(salesChanged ? { rcSalesPartners: pruned.rcSalesPartners } : {}),
  };
}
