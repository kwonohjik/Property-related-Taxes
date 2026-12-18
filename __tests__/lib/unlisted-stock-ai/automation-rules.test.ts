/**
 * 질문 자동화 확대(계획 `docs/00-pm/unlisted-stock-pdf-net-asset-automation.plan.md` · 사용자 결정 Q-A~Q-F (a)) — 규칙별 경계.
 * AR-1 ③ 유보 J-1(R-1~R-5) · AR-2 ⑬ J-17 · AR-3 순손익 P-1~P-6 · AR-4 검산 문구 N-1·N-2.
 */
import { describe, it, expect } from "vitest";
import { mapNetAsset } from "@/lib/unlisted-stock-ai/map-net-asset";
import { mapFiscalYears } from "@/lib/unlisted-stock-ai/map-fiscal-years";
import { judgeReserved } from "@/lib/unlisted-stock-ai/reserved-rules";
import { checkForm50eul, checkIdentity } from "@/lib/unlisted-stock-ai/cross-check";
import type { ExtractedDocument, Form50eulDoc } from "@/lib/unlisted-stock-ai/document-schemas";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import { a, form3, form15 } from "./_case-k-income.fixture";

type LineIn = { section: "asset" | "liability" | "equity"; account: string; amount: number; isContra?: boolean };
const bsDoc = (lines: LineIn[]) =>
  ({
    docKey: "bs", fileIndex: 0, pages: [1], kind: "bs_valuation",
    data: { baseDate: "2025-03-20", corpName: "", totals: {}, lines: lines.map((l) => ({ isContra: false, isSubtotal: false, ...l, amount: a(l.amount, 1) })) },
  }) as ExtractedDocument;
const f50 = (accounts: string[]) =>
  ({
    docKey: "f50", fileIndex: 0, pages: [2], kind: "form50eul",
    data: { periodStart: "", baseDate: "", bizNo: "", totals: {}, rows: accounts.map((account) => ({ account, opening: a(0, 2, "0"), decrease: a(0, 2, "0"), increase: a(10, 2), ending: a(10, 2) })) },
  }) as ExtractedDocument;
const none = { valuedAssets: new Set<string>(), revaluedLiabilities: new Set<string>() };
const j1 = (docs: ExtractedDocument[], ctx = none) => judgeReserved(mapNetAsset(docs).pending, docs, ctx).filter((p) => p.code === "J-1");
const autoOf = (items: PendingItem[], account: string) => {
  const p = items.find((x) => x.account === account);
  return p?.auto?.answer.code === "J-1" ? p.auto.answer.treatment : undefined;
};

describe("AR-1 ③ 유보 — 작성방법 3 문언이 정하는 행만 자동", () => {
  it("R-1 충당금·충당부채·준비금 → ㉡ · R-1x 일시상각·압축기장충당금·국고보조금은 묻는다", () => {
    const items = j1([f50(["대손충당금", "판매보증충당부채", "고유목적사업준비금", "일시상각충당금", "압축기장충당금", "국고보조금"])]);
    expect(["대손충당금", "판매보증충당부채", "고유목적사업준비금"].map((x) => autoOf(items, x))).toEqual(["excluded_allowance", "excluded_allowance", "excluded_allowance"]);
    expect(["일시상각충당금", "압축기장충당금", "국고보조금"].map((x) => autoOf(items, x))).toEqual([undefined, undefined, undefined]);
  });
  it("R-2 퇴직연금·단체퇴직 → ㉡", () => {
    expect(autoOf(j1([f50(["퇴직연금운용자산", "단체퇴직보험"])]), "퇴직연금운용자산")).toBe("excluded_allowance");
  });
  it("R-3 상증법으로 평가한 자산(「건물 1」·「구축물(…)」 이름 꼴 포함) → ㉢ · 평가하지 않은 자산은 묻는다", () => {
    const ctx = { valuedAssets: new Set(["토지"]), revaluedLiabilities: new Set<string>() };
    expect(autoOf(j1([f50(["토지", "선급비용"])], ctx), "토지")).toBe("excluded_valued_asset");
    expect(autoOf(j1([f50(["토지", "선급비용"])], ctx), "선급비용")).toBeUndefined();
  });
  it("R-4 재무상태표 부채 계정(미확정비용 → 미지급비용) → 포함 · 그 부채를 다시 평가했거나 재무상태표에 없으면 묻는다", () => {
    const bs = bsDoc([{ section: "liability", account: "미지급비용", amount: 100 }]);
    expect(autoOf(j1([bs, f50(["미확정비용", "미지급비용"])]), "미확정비용")).toBe("included");
    expect(autoOf(j1([bs, f50(["미확정비용"])]), "미확정비용")).toBe("included");
    expect(autoOf(j1([bs, f50(["미확정비용"])], { valuedAssets: new Set(), revaluedLiabilities: new Set(["미지급비용"]) }), "미확정비용")).toBeUndefined();
    expect(autoOf(j1([f50(["미확정비용"])]), "미확정비용")).toBeUndefined();
  });
  it("R-5 감가상각비 — 상각자산 전부 평가면 ㉢, 일부면 평가·장부 유지 목록을 붙여 묻는다(Q-D)", () => {
    const bs = bsDoc([
      { section: "asset", account: "토지", amount: 500 },
      { section: "asset", account: "건물", amount: 300 },
      { section: "asset", account: "감가상각누계액", amount: 100, isContra: true },
      { section: "asset", account: "기계장치", amount: 200 },
      { section: "asset", account: "감가상각누계액", amount: 50, isContra: true },
    ]);
    const part = j1([bs, f50(["감가상각비"])], { valuedAssets: new Set(["토지", "건물"]), revaluedLiabilities: new Set() })[0];
    expect(part.auto).toBeUndefined();
    expect(part.related).toEqual([{ label: "상증법 평가 — 건물(장부 순액)", amount: 200 }, { label: "장부 유지 — 기계장치(장부 순액)", amount: 150 }]);
    expect(autoOf(j1([bs, f50(["감가상각비"])], { valuedAssets: new Set(["건물", "기계장치"]), revaluedLiabilities: new Set() }), "감가상각비")).toBe("excluded_valued_asset");
  });
});

describe("AR-2 ⑬ J-17 — 작성방법 11 조건이 문서로 설 때만 자동", () => {
  const misc = (items: { key: string; amount: number }[], date = "") =>
    ({ docKey: "m", fileIndex: 0, pages: [3], kind: "misc_notes", data: { items: items.map((x) => ({ key: x.key, amount: a(x.amount, 3) })), payableResolutionDate: date, yearlyLocalTaxes: [] } }) as ExtractedDocument;
  const j17 = (docs: ExtractedDocument[]) => mapNetAsset(docs, "2025-03-20").pending.find((p) => p.code === "J-17")!;
  it("확정 배당·상여 · 결의일 없음 또는 평가기준일 이전 · 재무상태표 미계상 → 합계 자동", () => {
    expect(j17([misc([{ key: "dividend", amount: 100 }, { key: "officerBonus", amount: 20 }])]).auto?.answer).toEqual({ code: "J-17", amount: 120 });
    expect(j17([misc([{ key: "dividend", amount: 100 }], "2025-03-01")]).auto?.answer).toEqual({ code: "J-17", amount: 100 });
  });
  it("결의일이 평가기준일 뒤 · 재무상태표에 미지급배당금 · 그 밖의 확정 지급의무 → 묻는다", () => {
    expect(j17([misc([{ key: "dividend", amount: 100 }], "2025-04-01")]).auto).toBeUndefined();
    expect(j17([misc([{ key: "dividend", amount: 100 }]), bsDoc([{ section: "liability", account: "미지급배당금", amount: 100 }])]).auto).toBeUndefined();
    expect(j17([misc([{ key: "dividend", amount: 100 }, { key: "otherConfirmedPayable", amount: 5 }])]).auto).toBeUndefined();
  });
});

describe("AR-3 순손익 — 제15호 대사(P-1~P-6)", () => {
  type Row = { side: "addback" | "deduction"; account: string; amount: ReturnType<typeof a>; disposition: string; code: string };
  const row = (side: Row["side"], account: string, amount: number, disposition: string): Row => ({ side, account, amount: a(amount, 2), disposition, code: "" });
  const run = (rows: Row[], codes: Record<string, ReturnType<typeof a>> = {}) =>
    mapFiscalYears([form3("2024-01-01", "2024-12-31", 1, { "06": a(1_000, 1), "21": a(100, 1), ...codes }), form15("2024-01-01", "2024-12-31", 2, rows)], "2025-03-20");
  const j4 = (m: ReturnType<typeof run>, account: string) => m.pending.find((p) => p.code === "J-4" && p.account === account);

  it("P-1 충당금·평가 손금불산입은 처분과 무관하게 「빼지 않음」 — 유보가 아니면 「처분 확인」 · 「퇴직급여」 상여는 계속 묻는다", () => {
    const m = run([row("addback", "재고자산평가충당금", 10, "기타사외유출"), row("addback", "대손충당금", 5, "유보"), row("addback", "퇴직급여", 7, "상여")]);
    expect(j4(m, "재고자산평가충당금")?.auto).toMatchObject({ answer: { code: "J-4", target: "none" }, check: expect.stringContaining("기타사외유출") });
    expect(j4(m, "대손충당금")).toBeUndefined();
    expect(j4(m, "퇴직급여")?.auto).toBeUndefined();
  });
  it("P-2 익금산입 항목(인정이자·간주임대료·의제배당) → 「빼지 않음」", () => {
    const m = run([row("addback", "가지급금인정이자", 10, "상여"), row("addback", "간주임대료", 3, "기타사외유출"), row("addback", "의제배당", 2, "유보")]);
    expect(["가지급금인정이자", "간주임대료", "의제배당"].map((x) => j4(m, x)?.auto?.answer)).toEqual(Array(3).fill({ code: "J-4", target: "none" }));
  });
  it("P-3 기부금 한도초과 행 = 제3호 05면 이중 차감 없이 자동 제외 · 다르면 묻는다 · 비지정기부금은 ⑮ 자동", () => {
    const same = run([row("addback", "기부금한도초과", 9_000_000, "기타사외유출"), row("addback", "비지정기부금", 5, "기타사외유출")], { "05": a(9_000_000, 1) });
    expect(j4(same, "기부금한도초과")?.auto?.answer).toEqual({ code: "J-4", target: "none" });
    expect(same.years[0]!.values.subDonationExcess).toBe(9_000_005);
    expect(j4(run([row("addback", "기부금한도초과", 8_000_000, "기타사외유출")], { "05": a(9_000_000, 1) }), "기부금한도초과")?.auto).toBeUndefined();
  });
  it("P-4 손금산입 측 업무용승용차 — 한도초과·이월·처분손실만 ⑤ 자동 · 의무 상각 신고조정 등은 ⑤로 넣지 않고 묻는다", () => {
    const m = run([row("deduction", "업무용승용차감가상각비", 3_000, "유보"), row("deduction", "업무용승용차한도초과액", 4_265_934, "유보")]);
    expect(m.years[0]!.values.addCarriedCarPayment).toBe(4_265_934);
    expect(j4(m, "업무용승용차감가상각비")).toMatchObject({ field: "addCarriedCarPayment" });
    expect(j4(m, "업무용승용차감가상각비")?.auto).toBeUndefined();
  });
  it("P-5 외국법인세 — 제3호 17·19가 0이고 수입배당금 행이 없으면 묻지 않는다 · 있으면 묻고 수입배당금 행을 참고로", () => {
    expect(run([]).pending.some((p) => p.code === "J-15")).toBe(false);
    expect(run([], { "19": a(5, 1) }).pending.some((p) => p.code === "J-15")).toBe(true);
    expect(run([], { "17": a(5, 1) }).pending.some((p) => p.code === "J-15")).toBe(true);
    const div = run([row("deduction", "수입배당금", 10, "기타")]).pending.find((p) => p.code === "J-15");
    expect(div?.related).toEqual([{ label: "2024 제15호 수입배당금", amount: 10 }]);
  });
  it("P-6 외화환산 행은 J-9 참고 금액 · 손금불산입 외화환산손실은 J-4로 빼지 않는다(㉑은 J-9)", () => {
    const m = run([row("deduction", "외화환산이익", 30, "유보"), row("addback", "외화환산손실", 20, "유보")]);
    expect(m.pending.find((p) => p.code === "J-9")?.related).toEqual([
      { label: "2024 제15호 외화환산이익(손금산입·익금불산입)", amount: 30 },
      { label: "2024 제15호 외화환산손실(익금산입·손금불산입)", amount: 20 },
    ]);
    expect(j4(m, "외화환산손실")?.auto?.answer).toEqual({ code: "J-4", target: "none" });
  });
});

describe("AR-4 검산 안내 문구", () => {
  const row = (account: string, o: number, d: number, i: number) => ({ account, opening: a(o, 1), decrease: a(d, 1), increase: a(i, 1), ending: a(o - d + i, 1) });
  const doc = (totals: Form50eulDoc["totals"], rows = [row("감가상각비", 100, 30, 50), row("미수수익", 40, 10, 5)]): Form50eulDoc => ({ periodStart: "", baseDate: "", bizNo: "", rows, totals });
  it("N-1 행 등식이 다 맞고 한 열 합계만 어긋나며 행 합으로 바꾸면 합계 줄 검산이 맞으면 → 원문 합계 인쇄 오류 안내", () => {
    const f = checkForm50eul("f50", doc({ opening: a(140, 1), decrease: a(40, 1), increase: a(5_515, 1, "55,15"), ending: a(155, 1) }));
    expect(f).toHaveLength(1);
    expect(f[0].message).toContain("원문 합계 인쇄 오류로 보입니다");
    expect(f[0].message).toContain("행 합 55");
  });
  it("진짜 행 누락(여러 열이 어긋남)은 종전 문구", () => {
    const f = checkForm50eul("f50", doc({ opening: a(140, 1), decrease: a(40, 1), increase: a(55, 1), ending: a(155, 1) }, [row("감가상각비", 100, 30, 50)]));
    expect(f.length).toBeGreaterThan(1);
    expect(f.every((x) => !x.message.includes("인쇄 오류"))).toBe(true);
  });
  it("한 열만 어긋나도 합계 줄 검산이 안 맞으면 종전 문구", () => {
    const f = checkForm50eul("f50", doc({ opening: a(140, 1), decrease: a(40, 1), increase: a(56, 1), ending: a(156, 1) }));
    expect(f.map((x) => x.message.includes("인쇄 오류"))).toEqual([false, false]);
  });
  it("N-2 사업자등록번호 — 맞는 번호끼리 묶어 한 줄 · 쪽 번호를 붙인다", () => {
    const d = (docKey: string, page: number, bizNo: string) =>
      ({ docKey, fileIndex: 0, pages: [page], kind: "form3", data: { fiscalYearStart: "", fiscalYearEnd: "", corpName: "", bizNo, codes: {} } }) as ExtractedDocument;
    const f = checkIdentity([d("a", 4, "312-81-******"), d("b", 5, "312-81-******"), d("c", 6, "312-81-******"), d("e", 8, "312-81-******"), d("f", 7, "312-81-******"), d("g", 9, "105-86-****"), d("h", 11, "105-86-*****")]);
    expect(f).toHaveLength(1);
    expect(f[0].message).toContain("312-81-******(4~8쪽) · 105-86-****(9·11쪽)");
    expect(f[0].message).toContain("숫자 계산에는 쓰지 않습니다");
  });
});
