/**
 * §45의3 섹션 3 노드 순수 함수 anchor — 행 삭제·주주 변경 시 «행 + 참조»가 **같은 반환값**에서 정리된다(useEffect 미러링 없음).
 * 계획: gift-related-corp-45-3-sec14-2-4.ui-plan.md §3.4 · T-4.
 */
import { describe, it, expect } from "vitest";
import {
  candidateHolders,
  holderSumPct,
  isRcGraphVisible,
  onShareholdersChange,
  pruneRefs,
  removeIntermediaryRow,
} from "@/components/calc/deemed-gift/related-corp-node-ops";
import type { RcIntermediaryRow, RcSalesRow, RcShareholderRow } from "@/components/calc/deemed-gift/deemed-form-rows";

const sh = (id: string, isCorporate = false): RcShareholderRow =>
  ({ id, name: id, relation: "other", directRatioPctStr: "10", isCorporate, dividendFromBeneficiaryStr: "" }) as RcShareholderRow;
const direct = (id: string, corpShareholderId: string, extra: Partial<RcIntermediaryRow> = {}): RcIntermediaryRow =>
  ({ id, corpShareholderId, stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [], ...extra }) as RcIntermediaryRow;
const upper = (id: string, extra: Partial<RcIntermediaryRow> = {}): RcIntermediaryRow =>
  ({ id, corpShareholderId: id, stakeInBeneficiaryPctStr: "", distributableProfitStr: "", owners: [], upperOnly: true, name: id, ...extra }) as RcIntermediaryRow;
const sales = (extra: Partial<RcSalesRow> = {}): RcSalesRow =>
  ({ id: "s", name: "B", salesAmountStr: "1", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [], ...extra }) as RcSalesRow;
const facts2 = { holdingCompany: true };

describe("candidateHolders — 자기·후손 제외(UI로 순환 불가)", () => {
  // H(상위 전용) → C(직접 주주) → D(직접 주주): C는 H가 보유, D는 C가 보유
  const rows = [
    upper("H"),
    direct("C", "cC", { corpOwners: [{ upperRowId: "H", ratioPctStr: "100" }] }),
    direct("D", "cD", { corpOwners: [{ upperRowId: "C", ratioPctStr: "100" }] }),
  ];
  it("H의 보유자 후보에는 자기·C·D(자기가 보유한 후손)가 없다", () => {
    expect(candidateHolders(rows, "H").map((r) => r.id)).toEqual([]);
  });
  it("C의 보유자 후보 = H(상위)뿐 — 자기·후손 D 제외", () => {
    expect(candidateHolders(rows, "C").map((r) => r.id)).toEqual(["H"]);
  });
  it("D의 보유자 후보 = H·C", () => {
    expect(candidateHolders(rows, "D").map((r) => r.id)).toEqual(["H", "C"]);
  });
  it("법인주주를 아직 고르지 않은 빈 행은 후보가 아니다", () => {
    expect(candidateHolders([...rows, direct("E", "")], "D").map((r) => r.id)).toEqual(["H", "C"]);
  });
});

describe("pruneRefs·removeIntermediaryRow — 한 반환값에서 참조까지 정리", () => {
  const rows = [upper("H"), direct("C", "cC", { corpOwners: [{ upperRowId: "H", ratioPctStr: "100" }] })];
  const salesRows = [
    sales({ id: "s1", sec14n2: { viaRowId: "H", stakePctStr: "40", facts: facts2 } }),
    sales({ id: "s2", sec14n4: { viaRowId: "C", stakePctStr: "30", facts: {} }, intermediaryCorpShareholderId: "cC" }),
  ];
  const form = { rcShareholders: [sh("cC", true)], rcIntermediaryCorps: rows, rcSalesPartners: salesRows };

  it("H 삭제 → C의 상위 법인 보유자 행·s1의 ⑭2호가 사라지고 s2는 그대로", () => {
    const out = removeIntermediaryRow(form, 0);
    expect(out.rcIntermediaryCorps.map((r) => r.id)).toEqual(["C"]);
    expect(out.rcIntermediaryCorps[0].corpOwners).toEqual([]);
    expect(out.rcSalesPartners[0]).not.toHaveProperty("sec14n2");
    expect(out.rcSalesPartners[1].sec14n4?.viaRowId).toBe("C");
    expect(out.rcSalesPartners[1].intermediaryCorpShareholderId).toBe("cC");
  });
  it("C 삭제 → s2의 ⑭4호 해제 + ⑭1호 참조(corpShareholderId 키)도 비움", () => {
    const out = removeIntermediaryRow(form, 1);
    expect(out.rcSalesPartners[1]).not.toHaveProperty("sec14n4");
    expect(out.rcSalesPartners[1].intermediaryCorpShareholderId).toBe("");
    expect(out.rcSalesPartners[0].sec14n2?.viaRowId).toBe("H");
  });
  it("바뀐 게 없으면 같은 배열 참조를 돌려준다(불필요한 리렌더 방지)", () => {
    const out = pruneRefs(rows, salesRows);
    expect(out.rcIntermediaryCorps).toBe(rows);
    expect(out.rcSalesPartners).toBe(salesRows);
  });
  it("방금 추가해 아직 법인을 고르지 않은 상위 법인 보유자 행(upperRowId \"\")은 지우지 않는다", () => {
    const pending = [upper("H"), direct("C", "cC", { corpOwners: [{ upperRowId: "", ratioPctStr: "" }] })];
    const out = pruneRefs(pending, []);
    expect(out.rcIntermediaryCorps).toBe(pending);
    expect(out.rcIntermediaryCorps[1].corpOwners).toHaveLength(1);
  });
  it("직접 주주 노드의 corpShareholderId가 바뀌어도 row.id 키 참조(상위 법인 보유자·⑭2·4호)는 유지된다", () => {
    const changed = rows.map((r) => (r.id === "C" ? { ...r, corpShareholderId: "other" } : r));
    const out = pruneRefs(changed, salesRows);
    expect(out.rcSalesPartners[1].sec14n4?.viaRowId).toBe("C"); // row.id 키
    expect(out.rcSalesPartners[1].intermediaryCorpShareholderId).toBe(""); // ⑭1호는 corpShareholderId 키 → 고아 정리
  });
});

describe("onShareholdersChange — 상위 전용 행 보존 + 게이트 일치", () => {
  const rows = [upper("H"), direct("C", "cC", { corpOwners: [{ upperRowId: "H", ratioPctStr: "100" }] }), direct("blank", "")];
  const form = { rcShareholders: [sh("cC", true), sh("p")], rcIntermediaryCorps: rows, rcSalesPartners: [] as RcSalesRow[] };

  it("개인 주주만 바뀌면 행·매출처 키를 patch에 넣지 않는다(변경 없음 — IG-021 R-2 규약)", () => {
    const out = onShareholdersChange(form, [sh("cC", true), sh("p"), sh("q")]);
    expect(out).not.toHaveProperty("rcIntermediaryCorps");
    expect(out).not.toHaveProperty("rcSalesPartners");
  });
  it("법인주주를 모두 개인으로 되돌리면 게이트가 닫혀 직접 노드·상위 전용 노드가 함께 비워지고 빈 행만 남는다", () => {
    const next = [sh("cC", false), sh("p")];
    expect(isRcGraphVisible({ rcShareholders: next })).toBe(false);
    const out = onShareholdersChange(form, next);
    // 법인주주 0 → 섹션 3 게이트 닫힘 → 상위 전용 행·완성된 직접 행 모두 제거, 빈 행(corpShareholderId "")만 남는다
    expect((out.rcIntermediaryCorps ?? []).map((r) => r.id)).toEqual(["blank"]);
  });
  it("법인주주가 다른 하나 남아 있으면 상위 전용 H는 보존된다(종전 필터는 H를 지웠다)", () => {
    const next = [sh("cC", false), sh("cX", true), sh("p")];
    const out = onShareholdersChange(form, next);
    expect((out.rcIntermediaryCorps ?? []).map((r) => r.id)).toEqual(["H", "blank"]);
    // C가 사라졌으므로 C를 가리키던 참조는 없다 — H에는 원래 없음
    expect(out.rcIntermediaryCorps?.[0]?.corpOwners ?? []).toEqual([]);
  });
  it("법인주주 삭제로 직접 노드 C가 사라지면 C를 via로 건 ⑭4호도 같은 반환값에서 해제된다", () => {
    const f = { ...form, rcSalesPartners: [sales({ sec14n4: { viaRowId: "C", stakePctStr: "30", facts: {} } })] };
    const out = onShareholdersChange(f, [sh("cX", true), sh("p")]);
    expect(out.rcSalesPartners).toBeDefined();
    expect(out.rcSalesPartners?.[0]).not.toHaveProperty("sec14n4");
  });
});

describe("holderSumPct — 파생 표시", () => {
  it("개인 + 상위 법인 합", () => {
    const row = direct("C", "cC", { owners: [{ individualId: "a", ratioPctStr: "30", dividendIncomeStr: "" }], corpOwners: [{ upperRowId: "H", ratioPctStr: "75.5" }] });
    const r = holderSumPct(row, (s) => Number(s));
    expect(r).toEqual({ individual: 30, corp: 75.5, total: 105.5 });
  });
});
