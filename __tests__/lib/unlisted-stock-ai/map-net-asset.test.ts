/**
 * PR-3b — 순자산·제1쪽 기계 매핑(map-net-asset.ts) · 서식 칸값 → 매핑 → 칸별 anchor.
 * 입력 = 사례 K 추출 결과 모양(`_case-k-net-asset.fixture`) · 기대 = 사례 K 해답 칸값(`unlisted-case-k.fixture` — PR-0a·0b·0c 기준선).
 */
import { describe, it, expect } from "vitest";
import { mapNetAsset } from "@/lib/unlisted-stock-ai/map-net-asset";
import type { ExtractedDocument } from "@/lib/unlisted-stock-ai/document-schemas";
import { caseKNetAssetBundle } from "./_case-k-net-asset.fixture";
import { a } from "./_case-k-income.fixture";
import { caseK, caseKReservedRows } from "@/__tests__/tax-engine/_helpers/unlisted-case-k.fixture";

const m = mapNetAsset(caseKNetAssetBundle());
const K = caseK().netAssetValueRaw;
const kRow = (name: string) => K.evaluationDeltaRows!.find((r) => r.accountName === name)!;
const codes = (code: string) => m.pending.filter((p) => p.code === code);

describe("MN-1 사례 K — 자동 칸", () => {
  it("① ⑨ = 평가기준일 재무상태표 총계 · ④ = 0(D-12)", () => {
    expect(m.values).toMatchObject({ bsTotalAssets: K.bsTotalAssets, bsTotalLiabilities: K.bsTotalLiabilities, paidInCapitalIncrease: 0 });
  });
  it("⑭ = 기타사항 퇴직급여추계액 · ⑰ = 재무상태표 퇴직급여충당부채 · ⑥ = 개발비 — 해답의 평가차액 행 표현과 순자산 효과가 같다", () => {
    expect(m.values.retirementProvision).toBe(K.retirementProvision);
    expect(m.values.allowanceExcluded).toBe(131_243_260);
    expect(m.values.prepaidExpenses).toBe(50_000);
    // 해답: 개발비 자산 행(0 − 50,000) · 퇴직급여충당부채 부채 행(0 − 131,243,260) → 순자산 = 자산 차액 − 부채 차액
    const answerEffect = (kRow("개발비").evaluationAmount - kRow("개발비").bookAmount) - (kRow("퇴직급여충당부채").evaluationAmount - kRow("퇴직급여충당부채").bookAmount);
    expect(-m.values.prepaidExpenses! + m.values.allowanceExcluded!).toBe(answerEffect);
    expect(codes("J-19")).toEqual([]);
  });
  it("⑯ — 자본의 「이익준비금」은 준비금 부채가 아니다", () => {
    expect(m.values.reserveExcluded).toBeUndefined();
  });
  it("이연법인세자산 → 평가차액 행 평가액 0(V-13)", () => {
    const row = m.deltaRows.find((r) => r.accountName === "이연법인세자산")!;
    expect([row.evaluationAmount, row.bookAmount]).toEqual([kRow("이연법인세자산").evaluationAmount, kRow("이연법인세자산").bookAmount]);
  });
});

describe("MN-2 사례 K — 행과 질문", () => {
  it("③ 유보 행 = 제50호(을) 0원 아닌 기말잔액 행 · 행마다 J-1", () => {
    expect(m.reservedRows.map((r) => [r.accountName, r.endingBalance])).toEqual(caseKReservedRows().map((r) => [r.accountName, r.endingBalance]));
    expect(codes("J-1")).toHaveLength(6);
  });
  it("부동산 필지·건물별 행(합치지 않는다 — PR-0b) · J-2 「없음」(장부 하한) 적용 시 해답의 토지·건물 평가액", () => {
    const re = m.deltaRows.filter((r) => r.rowId.startsWith("re-"));
    expect(re.map((r) => r.accountName)).toEqual(["토지 1", "토지 2", "건물 1", "건물 2"]);
    expect(re.every((r) => r.assetValuationBasis === "supplementary")).toBe(true);
    const floored = (prefix: string) => re.filter((r) => r.accountName.startsWith(prefix)).reduce((n, r) => n + Math.max(r.evaluationAmount!, r.bookAmount), 0);
    expect(floored("토지")).toBe(kRow("토지").evaluationAmount);
    expect(floored("건물")).toBe(kRow("건물").evaluationAmount);
    expect(re.filter((r) => r.accountName.startsWith("토지")).reduce((n, r) => n + r.bookAmount, 0)).toBe(kRow("토지").bookAmount);
    // J-2: 문서에 취득가액이 없으면 §55① 장부가액을 문서로 정할 수 없어 전부 묻는다 · J-8은 채권액이 적힌 행만(없음) · J-7은 하단 묶음 1회
    expect(codes("J-2").map((p) => p.account)).toEqual(["토지 1", "토지 2", "건물 1", "건물 2"]);
    expect(codes("J-8")).toEqual([]);
    expect(codes("J-7")).toMatchObject([{ outsideDocuments: true }]);
  });
  it("주식 — 지분 27% → J-3b · 3.9% → J-3 · 평가액은 답(null) · 장부 합 = 해답 매도가능증권 장부", () => {
    const sec = m.deltaRows.filter((r) => r.rowId.startsWith("sec-"));
    expect(sec.map((r) => r.evaluationAmount)).toEqual([null, null]);
    expect(sec.reduce((n, r) => n + r.bookAmount, 0)).toBe(kRow("매도가능증권").bookAmount);
    expect(codes("J-3b").map((p) => p.note)).toEqual(["27%"]);
    expect(codes("J-3").map((p) => p.note)).toEqual(["3.9%"]);
    // 해답 평가액 1,800,000,000 = 27% 법인 보충적 평가액 + 3.9% 법인 취득가액(J-3)
    expect(codes("J-3b")[0].amount! + codes("J-3")[0].related!.find((x) => x.label === "취득원가")!.amount).toBe(kRow("매도가능증권").evaluationAmount);
  });
  it("충당금 J-5 — 한 질문(Q-C)에 자산 차감 대손·재고평가 6 + 부채 판매보증 1 · 감가상각누계액·국고보조금·퇴직급여충당부채는 아니다", () => {
    expect(codes("J-5")).toHaveLength(1);
    const rows = codes("J-5")[0].rows!;
    expect(rows.map((r) => r.account)).toEqual(["대손충당금", "대손충당금", "대손충당금", "대손충당금", "재고자산평가충당금", "재고자산평가충당금", "판매보증충당금부채"]);
    // 첫 대손충당금의 본 계정 = 매출채권 → 「아님」이면 해답 평가차액 행(매출채권 2,986,106,372 / 2,956,245,314)
    expect(rows[0].parent).toEqual({ label: "매출채권", amount: kRow("매출채권").evaluationAmount });
    expect(kRow("매출채권").evaluationAmount - rows[0].amount!).toBe(kRow("매출채권").bookAmount);
    expect(rows[6].parent).toBeUndefined();
  });
  it("그 밖의 행으로 잘못 추출된 「평가기준일까지의 법인세」는 평가차액 행이 아니다(이중 차감) — J-18 참고 금액 한 번", () => {
    expect(m.deltaRows.some((r) => r.rowId.startsWith("oth-"))).toBe(false);
    expect(codes("J-18")[0].related).toEqual([{ label: "corporateTax", amount: K.corporateTaxPayable }]);
  });
  it("⑤ J-6 · ⑬ J-17 참고 금액 = 기타사항", () => {
    expect(codes("J-6")[0].related).toEqual([{ label: "confirmedRights", amount: 500_000_000 }]);
    expect(codes("J-17")[0].related).toEqual([{ label: "dividend", amount: K.dividendPayable }]);
  });
  it("제1쪽 — 발행주식총수·액면가·자본금 변동·사업개시일 = 해답 · 질문 없음(회사 기본정보 입력란 — 계획 v3 Q-5 (a))", () => {
    const k = caseK();
    expect(m.page1).toMatchObject({ totalShares: k.totalShares, faceValuePerShare: k.faceValuePerShare, capital: 1_100_000_000, evaluationDate: "2025-03-20" });
    expect(m.page1.capitalChanges).toEqual([{ changeType: "paid_in", changeDate: "2024-03-27", sharesIssued: 10_000, pricePerShare: 10_000 }]);
    expect(m.page1.businessStartDate).toBe("1991-04-19");
    expect(m.pending.filter((p) => ["F-7", "F-8", "J-22"].includes(p.code))).toEqual([]);
  });
});

describe("MN-3 분기", () => {
  const bs = (lines: { section: "asset" | "liability" | "equity"; account: string; amount: ReturnType<typeof a>; isContra?: boolean }[]): ExtractedDocument =>
    ({ docKey: "bs", fileIndex: 0, pages: [1], kind: "bs_valuation", data: { baseDate: "2025-03-20", corpName: "", totals: { totalAssets: a(100, 1), totalLiabilities: a(40, 1) }, lines: lines.map((l) => ({ isContra: false, isSubtotal: false, ...l })) } }) as ExtractedDocument;

  it("퇴직급여추계액이 없으면 J-19 · 재무상태표 퇴직급여충당부채를 ⑰에 넣지 않는다", () => {
    const r = mapNetAsset([bs([{ section: "liability", account: "퇴직급여충당부채", amount: a(30, 1) }])]);
    expect(r.values.allowanceExcluded).toBeUndefined();
    expect(r.pending.filter((p) => p.code === "J-19")).toHaveLength(1);
  });
  it("부채 준비금 → ⑯ · 이연법인세부채 → ⑱", () => {
    const r = mapNetAsset([bs([{ section: "liability", account: "책임 준비금", amount: a(7, 1) }, { section: "liability", account: "이연법인세부채", amount: a(9, 1) }])]);
    expect([r.values.reserveExcluded, r.values.deferredTaxAdjustment]).toEqual([7, 9]);
  });
  it("제50호(을) 기말잔액이 「0」으로 인쇄된 행은 ③ 행·J-1을 만들지 않는다(③ 영향 없음)", () => {
    const f50 = { docKey: "f50", fileIndex: 0, pages: [1], kind: "form50eul", data: { periodStart: "", baseDate: "", bizNo: "", totals: {}, rows: [
      { account: "선급비용", opening: a(5, 1), decrease: a(5, 1), increase: a(0, 1, "0"), ending: a(0, 1, "0") },
      { account: "미확정비용", opening: a(0, 1, "0"), decrease: a(0, 1, "0"), increase: a(3, 1), ending: a(3, 1) },
    ] } } as ExtractedDocument;
    const r = mapNetAsset([f50]);
    expect(r.reservedRows.map((x) => x.accountName)).toEqual(["미확정비용"]);
    expect(r.pending.filter((p) => p.code === "J-1")).toHaveLength(1);
  });
  it("인쇄 오기 총계 → ① 비우고 J-12(액면가는 질문이 아니라 회사 기본정보 입력란 — 계획 v3 Q-5 (a))", () => {
    const doc = bs([]);
    (doc.data as { totals: Record<string, unknown> }).totals.totalAssets = a(2_236_788_998, 1, "2,236,788998");
    const r = mapNetAsset([doc]);
    expect(r.values.bsTotalAssets).toBeUndefined();
    expect(r.pending.find((p) => p.code === "J-12")?.quote).toBe("2,236,788998");
  });
});

describe("MN-4 D-18 — 문서에 근거가 있을 때만 질문", () => {
  const re = (o: Partial<Record<"bookAmount" | "standardPrice" | "mortgageAmount" | "acquisitionCost" | "accumulatedDepreciation", ReturnType<typeof a>>>) =>
    ({ docKey: "dl", fileIndex: 0, pages: [1], kind: "delta_data", data: { securitiesRows: [], otherRows: [], realEstateRows: [{
      kind: "building", label: "건물", acquisitionDate: "", bookAmount: a(100, 1), standardPrice: a(150, 1),
      mortgageAmount: a(0, 1, ""), acquisitionCost: a(0, 1, ""), accumulatedDepreciation: a(0, 1, ""), ...o,
    }] } }) as ExtractedDocument;
  const codesOf = (docs: ExtractedDocument[], code: string) => mapNetAsset(docs).pending.filter((p) => p.code === code);

  it("J-8 — 담보 채권액이 적힌 행만", () => {
    expect(codesOf([re({})], "J-8")).toEqual([]);
    expect(codesOf([re({ mortgageAmount: a(200, 1) })], "J-8")).toMatchObject([{ amount: 200 }]);
  });
  it("J-2 — 취득가액이 문서에 없으면 평가액 ≥ 장부여도 묻는다 · 있으면 평가액 ≥ 취득가액 − 감가상각누계일 때만 묻지 않고 하한 금액을 넣는다", () => {
    expect(codesOf([re({})], "J-2")).toMatchObject([{ amount: 100 }]);
    expect(codesOf([re({ acquisitionCost: a(300, 1), accumulatedDepreciation: a(100, 1) })], "J-2")).toMatchObject([{ amount: 200 }]);
    const ok = mapNetAsset([re({ acquisitionCost: a(130, 1), accumulatedDepreciation: a(10, 1) })]);
    expect(ok.pending.filter((p) => p.code === "J-2")).toEqual([]);
    expect(ok.deltaRows[0].bookFloor).toEqual({ statutoryBookAmount: 120 });
  });
  it("자본금 변동 기록 없음 → J-22 없음 · 받을 권리·배당·세금 참고 금액 없음 → J-6·J-17·J-18 없음 · 퇴직 계정 없음 → J-19 없음", () => {
    const corp = { docKey: "c", fileIndex: 0, pages: [1], kind: "corp_info", data: { corpName: "", bizNo: "", representative: "", evaluationDate: "", businessStartDate: "", fiscalYearStartMonthDay: "", isSme: "not_stated", amounts: [], capitalChanges: [] } } as ExtractedDocument;
    const r = mapNetAsset([corp]);
    expect(r.pending.map((p) => p.code).filter((c) => ["J-22", "J-6", "J-17", "J-18", "J-19", "J-11"].includes(c))).toEqual([]);
  });
  it("J-20(상속만)·J-7은 하단 묶음 표시", () => {
    const r = mapNetAsset(caseKNetAssetBundle());
    expect(r.pending.filter((p) => p.outsideDocuments).map((p) => p.code)).toEqual(["J-7", "J-20"]);
  });
});

