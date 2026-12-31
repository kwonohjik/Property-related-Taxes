/**
 * 교재 「서식의 작성」 예제 3 (상속개시일 2026.12.31.) — 부표 4(갑)(을) 칸 재현.
 * 유가증권 처분일은 교재 2026.12.31.이지만 앱은 상속개시일 당일을 「상속개시일 전」으로 보지 않아 12.30.으로 넣는다.
 */
import { describe, it, expect } from "vitest";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { evaluatePresumedInheritance, presumedItemIssue } from "@/lib/tax-engine/presumed-inheritance";
import { presumedInheritanceItemSchema } from "@/lib/validators/property-valuation-input";
import { bp4EulAssetRows } from "@/components/calc/inheritance/besshi-buppyo-4/besshi-buppyo-4-table";
import type { PresumedInheritanceItem, PresumedUse } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-12-31";
const usage = (purpose: string, date: string, amount: number, evidence: string, payeeName: string): PresumedUse => ({
  id: purpose, purpose, date, amount, evidence, payeeId: "XXXXX", payeeName, payeeRelation: "무관계",
});
const row = (name: string, receivedDate: string, amount: number, uses?: PresumedUse[]) => ({
  id: name + receivedDate, name, receivedDate, amount,
  verifiedUseAmount: uses?.reduce((s, u) => s + u.amount, 0) ?? 0,
  ...(uses ? { uses } : {}),
});

const items: PresumedInheritanceItem[] = [
  {
    id: "dep", category: "deposit", amountWithin1Y: 120_000_000, amountWithin2Y: 0, verifiedUseAmount: 0,
    lumpDetail: { name: "XX은행 XXX-XXXXX-X", date: "2026-12-31" },
    rows: [row("XX증권 XXX-XXXXX-X", "2026-12-30", 60_000_000)],
  },
  {
    id: "re", category: "real_estate", amountWithin1Y: 0, amountWithin2Y: 0, verifiedUseAmount: 0,
    rows: [
      row("고양시", "2026-09-06", 180_000_000, [usage("전세금상환", "2026-09-06", 150_000_000, "임대차계약서", "정")]),
      row("인천시", "2026-05-10", 140_000_000, [usage("양도세납부", "2026-07-31", 10_000_000, "납부영수증", "종로세무서장")]),
      row("서울시", "2026-01-10", 70_000_000, [usage("부채상환", "2026-01-10", 20_000_000, "상환내역서", "A은행")]),
      row("서울시 계약금", "2025-10-10", 10_000_000),
      row("서울시 중도금", "2025-12-10", 80_000_000),
    ],
  },
];

const parsed = () => items.map((i) => presumedInheritanceItemSchema.parse(i));
const eulText = (cells: { text: string }[]) => cells.map((c) => c.text);

describe("부표 4 — 교재 예제 3", () => {
  const data = buildBuppyo4Data({ presumedInheritanceDetail: evaluatePresumedInheritance(parsed(), DEATH) })!;

  it("(갑) 01 기준 미달, 02 ②390 ④180 ⑤210 ⑥78 ⑧132", () => {
    const [cash, estate] = data.assets;
    expect(cash).toMatchObject({ amount: 180_000_000, threshold: false, unverified: null, added: null });
    expect(estate).toMatchObject({
      amount: 390_000_000, threshold: true, verified: 180_000_000, unverified: 210_000_000,
      deduction: 78_000_000, presumed: true, added: 132_000_000,
    });
    expect(data.total).toBe(132_000_000);
  });

  it("(을) 5줄 — Zod를 지나도 사용처 칸이 남고 교재 순서·금액과 같다", () => {
    const rows = bp4EulAssetRows(data).map((r) => eulText(r.cells));
    expect(rows.slice(0, 5)).toEqual([
      ["01", "XX은행 XXX-XXXXX-X", "2026-12-31", "120,000,000", "", "", "", "", "", "", "", "120,000,000"],
      ["01", "XX증권 XXX-XXXXX-X", "2026-12-30", "60,000,000", "", "", "", "", "", "", "", "60,000,000"],
      ["02", "고양시", "2026-09-06", "180,000,000", "전세금상환", "2026-09-06", "150,000,000", "임대차계약서", "XXXXX", "정", "무관계", "30,000,000"],
      ["02", "인천시", "2026-05-10", "140,000,000", "양도세납부", "2026-07-31", "10,000,000", "납부영수증", "XXXXX", "종로세무서장", "무관계", "130,000,000"],
      ["02", "서울시", "2026-01-10", "70,000,000", "부채상환", "2026-01-10", "20,000,000", "상환내역서", "XXXXX", "A은행", "무관계", "50,000,000"],
    ]);
    expect(rows[5].every((t) => t === "")).toBe(true);
  });

  it("사용처가 둘이면 둘째 줄은 재산·미소명 칸을 비운다", () => {
    const two = row("고양시", "2026-09-06", 300_000_000, [
      usage("a", "2026-09-06", 100_000_000, "", ""),
      usage("b", "2026-09-07", 50_000_000, "", ""),
    ]);
    const d = buildBuppyo4Data({
      presumedInheritanceDetail: evaluatePresumedInheritance([{ ...items[1], rows: [two] }], DEATH),
    })!;
    const [first, second] = bp4EulAssetRows(d).map((r) => eulText(r.cells));
    expect(first[11]).toBe("150,000,000");
    expect(second).toEqual(["", "", "", "", "b", "2026-09-07", "50,000,000", "", "XXXXX", "", "무관계", ""]);
  });

  it("사용처 합계와 확인 금액이 다르면 입력 오류", () => {
    const bad = { ...items[1], rows: [{ ...items[1].rows![0], verifiedUseAmount: 1 }] };
    expect(presumedItemIssue(bad, DEATH)).toContain("다릅니다");
    expect(presumedItemIssue(items[1], DEATH)).toBeNull();
  });
});
