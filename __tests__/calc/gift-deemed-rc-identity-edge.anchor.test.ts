/**
 * §45의3 별지 제10호의3서식(PR-4) 표시 전용 입력 — 경계(동명 수증자·동액 대표증여자·옛 결과·형식 오류·전부 「포함 안 함」).
 * 주 anchor: `gift-deemed-rc-identity.anchor.test.ts`.
 */
import { describe, it, expect } from "vitest";

import { deriveRcBesshi } from "@/lib/calc/gift-deemed-rc-besshi";
import { rcActiveIdentity, rcAmountOf, rcStatement } from "@/lib/calc/gift-deemed-rc-identity";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;
const P = { idNo: "", relationLabel: "", maxHolder: "" as const, email: "", address: "", phone: "" };

describe("RE-1 옛 결과·재료 없음 — throw 없이 PR-3와 같다", () => {
  it("echo 없는 옛 결과 + identity → available false", () => {
    const { relatedCorpForm: _drop, ...old } = res1();
    void _drop;
    const m = deriveRcBesshi(old as never, 0, rcIdentityOf({ beneficiaryName: "㈜서울" }));
    expect(m.available).toBe(false);
    expect(m.identity).toBeUndefined();
  });
  it("수증자 인덱스 범위 밖", () => {
    expect(deriveRcBesshi(res1(), 9, rcIdentityOf({ beneficiaryName: "㈜서울" })).available).toBe(false);
  });
  it("salesRows 없는 옛 관계(부표4 없음)에도 대표증여자 입력이 있어도 throw 없음", () => {
    const r = JSON.parse(JSON.stringify(res1())) as DeemedGiftResult;
    for (const b of r.recipientBreakdown ?? []) for (const rel of b.relations ?? []) delete (rel as { salesRows?: unknown }).salesRows;
    const m = deriveRcBesshi(r, 0, rcIdentityOf({ partners: { b: { bizNo: "1", address: "", phone: "", specialRelation: "6" } } }));
    expect(m.available).toBe(true);
    expect(m.identity?.provider).toEqual([]);
    expect(m.schedule1?.missingInputs).toContain("donor_type");
  });
});

describe("RE-2 본표 수증자 매칭 — 이름으로 찾되 같은 이름이 둘이면 비운다(다른 사람의 주민번호를 싣지 않는다)", () => {
  it("정상: 이름이 유일하면 key 해석", () => {
    expect(deriveRcBesshi(res1(), 0, rcIdentityOf({ parties: { ki: { ...P, idNo: "A" } } })).identity?.donee.key).toBe("ki");
  });
  it("동명 수증자 둘 → ambiguous · 칸 비움", () => {
    const r = JSON.parse(JSON.stringify(res1())) as DeemedGiftResult;
    const cands = r.relatedCorpForm?.shared.controller?.candidates ?? [];
    const jb = cands.find((c) => c.key === "jb")!;
    jb.name = "김일감";
    const m = deriveRcBesshi(r, 0, rcIdentityOf({ parties: { ki: { ...P, idNo: "A" }, jb: { ...P, idNo: "B" } } }));
    expect(m.identity?.donee).toEqual({ ambiguous: true });
  });
});

describe("RE-3 동액 대표증여자 — 이름·번호·유형이 같은 순서로 나온다(신고인이 선택)", () => {
  it("매출처 ⑨가 같은 두 법인", () => {
    const r = JSON.parse(JSON.stringify(res1())) as DeemedGiftResult;
    for (const rel of r.recipientBreakdown?.[0].relations ?? []) {
      for (const row of rel.salesRows ?? []) if (row.key === "c") row.adjusted = (rel.salesRows ?? []).find((x) => x.key === "b")!.adjusted;
    }
    const id = rcIdentityOf({ partners: { b: { bizNo: "B", address: "", phone: "", specialRelation: "6" }, c: { bizNo: "C", address: "", phone: "", specialRelation: "7" } } });
    const m = deriveRcBesshi(r, 0, id);
    expect(m.donor?.tied).toBe(true);
    expect(m.donor?.representativeNames).toEqual(["강동", "강서"]);
    expect(m.schedule1?.donor.partners).toEqual([
      { name: "강동", bizNo: "B", specialRelation: "6" },
      { name: "강서", bizNo: "C", specialRelation: "7" },
    ]);
    expect(m.identity?.provider.map((p) => [p.name, p.bizNo])).toEqual([["강동", "B"], ["강서", "C"]]);
    expect(m.sheets[0].schedule4?.representative.bizNos).toEqual(["B", "C"]);
  });
});

describe("RE-4 ㉠ 전원 「포함 안 함」·단일 응답", () => {
  it("전원 no → complete · 행 없음 · 계 0.00", () => {
    const all = Object.fromEntries(["ki", "jb", "pk", "gn", "dj"].map((k) => [k, { ...P, maxHolder: "no" as const }]));
    const s1 = deriveRcBesshi(res1(), 0, rcIdentityOf({ parties: all })).schedule1!;
    expect(s1.maxHolders).toMatchObject({ status: "complete", undecided: 0, rows: [] });
    expect(s1.maxHolders?.total?.pct2).toBe("0.00");
  });
  it("계는 포함 행의 정확 분수 합 — 30%+10%+35%+... 가 아니라 yes만", () => {
    const all = { ki: "yes", jb: "no", pk: "no", gn: "yes", dj: "no" } as const;
    const s1 = deriveRcBesshi(res1(), 0, rcIdentityOf({ parties: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { ...P, maxHolder: v }])) })).schedule1!;
    expect(s1.maxHolders?.total?.pct2).toBe("65.00");
    expect(s1.maxHolders?.total?.frac).toEqual({ numer: 13, denom: 20 });
  });
});

describe("RE-5 입력 형식·금액", () => {
  it("rcAmountOf — 빈칸 undefined · 0 보존 · 콤마·음수", () => {
    expect(rcAmountOf("")).toBeUndefined();
    expect(rcAmountOf("  ")).toBeUndefined();
    expect(rcAmountOf("0")).toBe(0);
    expect(rcAmountOf("1,234")).toBe(1234);
    expect(rcAmountOf("-1,000")).toBe(-1000);
  });
  it("rcStatement — 일치하면 mismatch 없음, 빈 입력이면 undefined", () => {
    expect(rcStatement(rcIdentityOf({}), 100, 10)).toBeUndefined();
    const st = rcStatement(rcIdentityOf({ statement: { operatingIncome: "90", adjustPlus: "20", adjustMinus: "10", taxComputed: "12", taxCredits: "2" } }), 100, 10);
    expect(st).toEqual({ operatingIncome: 90, adjustPlus: 20, adjustMinus: 10, taxComputed: 12, taxCredits: 2 });
  });
  it("rcActiveIdentity — 비었으면 undefined", () => {
    expect(rcActiveIdentity(undefined)).toBeUndefined();
    expect(rcActiveIdentity({ beneficiaryName: " " })).toBeUndefined();
    expect(rcActiveIdentity({ beneficiaryName: "a" })?.beneficiaryName).toBe("a");
  });
  it("개시일 형식 — 2025-01-01만 인정", () => {
    const f = (v: string) => deriveRcBesshi(res2(), 0, rcIdentityOf({ fiscalYearStart: v })).schedule1!.fiscalYearStart;
    expect(f("2025-01-01")).toBe("2025-01-01");
    expect(f("20250101")).toBeUndefined();
    expect(f("")).toBeUndefined();
  });
});

describe("RE-6 사례 2 다중 시트 — 부표2·3 번호가 key로 대응", () => {
  it("군산(gs)·남원(nw) 사업자번호가 해당 1차 법인 장에 붙는다 · 2차 법인(목포)은 입력 키가 달라 비어 있다", () => {
    const m = deriveRcBesshi(res2(), 0, rcIdentityOf({ parties: { gs: { ...P, idNo: "GS-1" }, nw: { ...P, idNo: "NW-1" }, kn: { ...P, idNo: "KN-1" } } }));
    expect(m.schedule3?.sheets.map((s) => [s.corpName, s.corpBizNo])).toEqual([["군산", "GS-1"], ["남원", "NW-1"]]);
    expect(m.schedule2?.sheets.map((s) => s.corpBizNo)).toEqual(["GS-1", "NW-1"]);
    const gsRows = m.schedule3!.sheets[0].blocks.flatMap((b) => b.rows.map((r) => [r.name, r.idNo]));
    expect(gsRows.find(([n]) => n === "김납세")?.[1]).toBe("KN-1");
    expect(m.schedule3!.sheets[0].blocks.find((b) => b.tier === 2)?.corpBizNo).toBeUndefined();
  });
});
