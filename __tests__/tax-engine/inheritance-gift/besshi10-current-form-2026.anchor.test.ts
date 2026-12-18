/**
 * Anchor — 별지 제10호서식 현행(<개정 2026. 3. 20.>) 칸 번호·행 구성 (RO2612 pdf-besshi-gift-stock-03)
 *
 * 원문: KoreanLaw MCP get_annexes(상속세 및 증여세법 시행규칙, bylSeq 001000) — 「[별지 제10호서식] <개정 2026. 3. 20.>」
 *   좌: ⑰~㉔ · 증여재산공제 ㉕ 배우자 · ㉖ 직계존속 · ㉗ 직계비속 · ㉘ 그 밖의 친족 · ㉙ 혼인 · ㉚ 출산
 *       · ㉛ 재해손실공제 · ㉜ 합산배제증여재산공제 · ㉝ 감정평가수수료 · ㉞ 과세표준 · ㉟ 세율 · ㊱ 산출세액
 *       · ㊲ 세대생략가산액 · ㊳ 산출세액 계(㊱ + ㊲) · ㊴ 이자상당액
 *   우: ㊵ 박물관자료 등 징수유예세액 · ㊶ 세액공제 합계(㊷ + ㊸ + ㊹ + ㊺) · ㊷~㊺ · ㊻ 가업승계 납부유예 세액
 *       · ㊼ 신고불성실 · ㊽ 납부지연 · ㊾ 공익법인 등 관련 가산세
 *       · ㊿ 자진납부할 세액(합계액)(㊳ + ㊴ - ㊵ - ㊶ - ㊻ + ㊼ + ㊽ + ㊾) · 납부방법 (51) 연부연납 · (52) 분납 · (53) 신고납부
 *   작성방법 7: ㉕~㉘은 증여자 기준(부모 → 자녀 = ㉖ 직계존속). 작성방법 8·9: ㉙ = 부표3 ⑯ · ㉚ = 부표3 ⑰.
 *
 * 종전 빌더는 구 서식([2020.03.13. 개정]) 번호로 ㉖ 「직계존비속」에 혼인·출산 공제까지 합산하고
 * ㉚ 과세표준 · ㊺ 자진납부 · ㊻ 연부연납 · ㊼ 현금 분납으로 인쇄했다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { besshi10FormEditionLabel } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type {
  GiftTaxInput,
  FilingFormRow,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const row = (rows: FilingFormRow[], n: string) => rows.find((r) => r.number === n);
const amt = (rows: FilingFormRow[], n: string) => row(rows, n)?.amount ?? null;

function cashGift(over: Partial<GiftTaxInput> & { amount: number }): GiftTaxInput {
  const { amount, ...rest } = over;
  return {
    giftDate: "2025-06-01",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: amount }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
    ...rest,
  };
}

describe("별지10호 현행 서식 — 칸 번호 순서", () => {
  const rows = calcGiftTax(cashGift({ amount: 300_000_000 })).besshi10Rows;

  it("[Q1-ORDER-L] 좌측 칸 = ⑰~㊴ (23칸)", () => {
    expect(rows.filter((r) => r.column === "left").map((r) => r.number)).toEqual([
      "⑰", "⑱", "⑲", "⑳", "㉑", "㉒", "㉓", "㉔",
      "㉕", "㉖", "㉗", "㉘", "㉙", "㉚",
      "㉛", "㉜", "㉝", "㉞", "㉟", "㊱", "㊲", "㊳", "㊴",
    ]);
  });

  it("[Q1-ORDER-R] 우측 칸 = ㊵~㊿ + 납부방법 + (51)(52)(53)", () => {
    expect(rows.filter((r) => r.column === "right").map((r) => r.number)).toEqual([
      "㊵", "㊶", "㊷", "㊸", "㊹", "㊺", "㊻", "㊼", "㊽", "㊾", "㊿",
      "", "(51)", "(52)", "(53)",
    ]);
  });

  it("[Q1-LABEL] 현행 서식 칸 이름", () => {
    expect(row(rows, "㉖")?.label).toBe("증여재산공제 — 직계존속");
    expect(row(rows, "㉗")?.label).toBe("증여재산공제 — 직계비속");
    expect(row(rows, "㉘")?.label).toBe("증여재산공제 — 그 밖의 친족");
    expect(row(rows, "㉙")?.label).toBe("증여재산공제 — 혼인");
    expect(row(rows, "㉚")?.label).toBe("증여재산공제 — 출산");
    expect(row(rows, "㉜")?.label).toBe("합산배제증여재산공제");
    expect(row(rows, "㉞")?.label).toBe("과세표준");
    expect(row(rows, "㊻")?.label).toBe("가업승계 납부유예 세액");
    expect(row(rows, "㊿")?.label).toBe("자진납부할 세액(합계액)");
    expect(row(rows, "(52)")?.label).toBe("분납");
    expect(row(rows, "(53)")?.label).toBe("신고납부");
  });

  it("[Q1-FORMULA] 서식 원문 산식", () => {
    expect(row(rows, "㉞")?.formula).toBe("㉔−㉕−㉖−㉗−㉘−㉙−㉚−㉛−㉜−㉝");
    expect(row(rows, "㊳")?.formula).toBe("㊱+㊲");
    expect(row(rows, "㊶")?.formula).toBe("㊷+㊸+㊹+㊺");
    expect(row(rows, "㊿")?.formula).toBe("㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾");
    expect(row(rows, "(53)")?.formula).toBe("㊿−(51)−(52)");
  });

  it("[Q1-LAWREF] ㉕~㉘ 증여재산공제 근거 = 상증법 §53 상수(㉙·㉚ §53의2와 같은 표기)", () => {
    for (const n of ["㉕", "㉖", "㉗", "㉘"]) expect(row(rows, n)?.lawRef).toBe(GIFT.GIFT_DEDUCTION);
    expect(GIFT.GIFT_DEDUCTION).toBe("상증법 §53");
  });

  it("[Q1-UNCOMPUTED] ㊻ 가업승계 납부유예(조특법 §30의7)는 산출하지 않으므로 「—」", () => {
    expect(row(rows, "㊻")?.display).toBe("dash");
  });

  it("[Q1-EDITION] 현행 번호 행이면 판본 라벨은 개정 2026. 3. 20.", () => {
    expect(besshi10FormEditionLabel(rows)).toBe("개정 2026. 3. 20.");
  });
});

const CAPPED_NOTE = "공제받을 수 있는 금액으로 줄어 혼인부터 채움 — 구분은 신고인이 정함";

describe("별지10호 현행 서식 — 증여재산공제 칸 배분(작성방법 7·8·9)", () => {
  it("[Q1-FS] 부 → 자녀 3억 + 혼인 1억: ㉖ 5천만 · ㉙ 1억 · ㉞ 1.5억 · ㊿ = 결정세액", () => {
    const r = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: { donorRelation: "lineal_ascendant_adult", marriageExemption: 100_000_000 },
      }),
    );
    const rows = r.besshi10Rows;
    expect(amt(rows, "㉖")).toBe(50_000_000);
    expect(amt(rows, "㉙")).toBe(100_000_000);
    expect(amt(rows, "㉚")).toBe(0);
    expect(amt(rows, "㉞")).toBe(150_000_000);
    expect(amt(rows, "㉞")).toBe(r.taxBase);
    expect(amt(rows, "㊿")).toBe(r.finalTax);
  });

  it("[Q1-BIRTH] 출산만 → ㉚", () => {
    const rows = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: { donorRelation: "lineal_ascendant_adult", birthExemption: 70_000_000 },
      }),
    ).besshi10Rows;
    expect(amt(rows, "㉙")).toBe(0);
    expect(amt(rows, "㉚")).toBe(70_000_000);
  });

  it("[Q1-BOTH] 혼인·출산 둘 다 한도 안 → 각 칸에 그대로", () => {
    const rows = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: {
          donorRelation: "lineal_ascendant_adult",
          marriageExemption: 60_000_000,
          birthExemption: 40_000_000,
        },
      }),
    ).besshi10Rows;
    expect(amt(rows, "㉙")).toBe(60_000_000);
    expect(amt(rows, "㉚")).toBe(40_000_000);
  });

  it("[Q1-CAP] 합계 1억 한도로 줄면 혼인부터 채우고 나머지를 출산에 — 합계 = 엔진 공제액", () => {
    const r = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: {
          donorRelation: "lineal_ascendant_adult",
          marriageExemption: 80_000_000,
          birthExemption: 50_000_000,
        },
      }),
    );
    const rows = r.besshi10Rows;
    expect(amt(rows, "㉙")).toBe(80_000_000);
    expect(amt(rows, "㉚")).toBe(20_000_000);
    expect(amt(rows, "㉙")! + amt(rows, "㉚")!).toBe(r.deductionDetail.marriageBirthDeduction);
    expect(row(rows, "㉙")?.note).toBe(CAPPED_NOTE); // 서식 밖 설명은 `formula`가 아니라 `note`(결과 「신고서 항목 주석」) — 2026-12-18 신고서 양식은 항목명·금액만
  });

  // 엔진값이 줄어드는 원인은 §53의2③ 1억 한도만이 아니다(10년 내 기공제 차감·동시증여 안분도 있다) —
  // ㉙ 산식 칸 안내는 원인을 단정하지 않는다(RO2612 Q1 리뷰).
  it("[Q1-CAP-PRIOR] 10년 내 기공제로 줄어도 같은 원인 중립 안내 — 「합계 한도」라 적지 않는다", () => {
    const r = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: {
          donorRelation: "lineal_ascendant_adult",
          marriageExemption: 80_000_000,
          birthExemption: 10_000_000,
          priorUsedMarriageBirthDeduction: 30_000_000,
        },
      }),
    );
    const rows = r.besshi10Rows;
    expect(amt(rows, "㉙")! + amt(rows, "㉚")!).toBe(r.deductionDetail.marriageBirthDeduction);
    expect(amt(rows, "㉙")).toBe(70_000_000);
    expect(row(rows, "㉙")?.note).toBe(CAPPED_NOTE);
    expect(row(rows, "㉙")?.note).not.toContain("합계 한도");
  });

  it("[Q1-DESC] 직계비속(자녀 → 부모) 증여 → ㉗ 직계비속, ㉖ 0", () => {
    const rows = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        donor: "lineal_descendant",
        donorRelation: "lineal_descendant",
        deductionInput: { donorRelation: "lineal_descendant" },
      }),
    ).besshi10Rows;
    expect(amt(rows, "㉖")).toBe(0);
    expect(amt(rows, "㉗")).toBe(50_000_000);
  });

  it("[Q1-OTHER] 형제자매 → ㉘ 그 밖의 친족", () => {
    const rows = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        donor: "sibling",
        donorRelation: "other_relative",
        deductionInput: { donorRelation: "other_relative" },
      }),
    ).besshi10Rows;
    expect(amt(rows, "㉘")).toBe(10_000_000);
  });

  it("[Q1-SC] ㉞ = ㉔ − (㉕~㉝) 자기정합", () => {
    const rows = calcGiftTax(
      cashGift({
        amount: 300_000_000,
        deductionInput: { donorRelation: "lineal_ascendant_adult", marriageExemption: 100_000_000 },
      }),
    ).besshi10Rows;
    const deductions = ["㉕", "㉖", "㉗", "㉘", "㉙", "㉚", "㉛", "㉜", "㉝"].reduce(
      (s, n) => s + amt(rows, n)!,
      0,
    );
    expect(amt(rows, "㉞")).toBe(amt(rows, "㉔")! - deductions);
  });
});

describe("판본 라벨 — 저장된 옛 결과(구 번호)는 구 판본으로", () => {
  it("[Q1-EDITION-OLD] ㊿ 행이 없는 옛 배열 → 2020. 3. 13. 개정", () => {
    const oldRows: FilingFormRow[] = [
      { number: "㊺", column: "right", label: "자진납부할 세액(합계액)", amount: 1, display: "amount" },
    ];
    expect(besshi10FormEditionLabel(oldRows)).toBe("개정 2020. 3. 13.");
  });
});
