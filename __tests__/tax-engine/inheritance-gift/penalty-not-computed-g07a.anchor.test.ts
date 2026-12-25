/**
 * anchor: 🔴 G-07 A안 — 상속·증여 「가산세 미포함」이 화면에 남는다
 *
 * ## 종전 결함
 *
 * 마법사는 「무신고 / 기한후신고」를 **입력받는데**(`Step4Deductions.tsx` 3-state ·
 * `GiftCreditChecklist.tsx` 토글) 엔진은 그 선택으로 §69 신고세액공제만 제거할 뿐
 * 「국세기본법」 §47의2·§47의4 가산세를 산출하지 않는다. 그 상태에서 별지 제10호서식은
 * ㊼㊽㊾ 칸에 **「—」가 아니라 「0」**을 인쇄했다 — 계산 결과처럼 읽힌다.
 *
 * 별지9호는 같은 상태를 dash 로 인쇄한다(`filing-form-9-data.ts:79` `amtRow`).
 * **같은 제품의 두 서식이 같은 상태를 다르게 인쇄**하고 있었다.
 *
 * ## 조문
 *
 * 「상속세 및 증여세법」 §78①②는 **삭제**됐다(KoreanLaw MST 276123 실측) — 상속·증여의
 * 신고불성실·납부지연은 「국세기본법」 §47의2·§47의3·§47의4가 유일 근거다. 현행 §78③~⑮는
 * 공익법인 축(㊾)이라 별개다.
 *
 * ## 범위
 *
 * A안은 **세액을 바꾸지 않는다.** 가산세를 산출하는 것은 B1이다
 * (`docs/00-pm/inheritance-gift-penalty-g07.plan.md` §8.3).
 */

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildBesshi10Rows } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { DEFAULT_INHERITANCE_GIFT_BRACKETS } from "@/lib/tax-engine/inheritance-gift-common";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf-8");

/** 직계비속 부동산 10억 — 리뷰 §G-07 재현 격자 (기존 besshi10 픽스처와 같은 형태) */
function giftInput(isFiledOnTime: boolean): GiftTaxInput {
  return {
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "mother",
    giftItems: [
      { id: "g1", category: "real_estate_apartment", name: "재산", marketValue: 1_000_000_000 },
    ],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime },
  } as GiftTaxInput;
}

describe("G-07 A-1 별지10호 가산세 3칸 — 0이면 「—」 (별지9호와 통일)", () => {
  const r = calcGiftTax(giftInput(false));
  const rows = r.besshi10Rows;

  it.each(["㊼", "㊽", "㊾"])("A1-1: %s 은 산출하지 않으므로 dash 다", (num) => {
    const row = rows.find((x) => x.number === num);
    expect(row, `${num} 행이 없다`).toBeDefined();
    expect(row!.amount).toBe(0);
    // 종전: display "amount" 하드코딩 → 화면에 「0」이 찍혔다
    expect(row!.display, `${num} 이 「0」을 인쇄한다`).toBe("dash");
  });

  it("A1-2: 🔑 값이 실리면 금액 표시로 돌아간다 (B1 대비 — 규칙이지 상수가 아니다)", () => {
    const withPenalty = buildBesshi10Rows(
      giftInput(false),
      { ...r, underreportPenalty: 45_000_000 },
      DEFAULT_INHERITANCE_GIFT_BRACKETS,
    );
    const row = withPenalty.find((x) => x.number === "㊼")!;
    expect(row.amount).toBe(45_000_000);
    expect(row.display).toBe("amount");
  });

  it("A1-3: ⛔ ㊿ 항등식은 그대로 성립한다 (amount 는 건드리지 않았다)", () => {
    const get = (n: string) => rows.find((x) => x.number === n)!.amount;
    expect(get("㊿")).toBe(
      get("㊳") + get("㊴") - get("㊵") - get("㊶") - get("㊻") + get("㊼") + get("㊽") + get("㊾"),
    );
  });

  it("A1-4: 별지9호와 같은 규칙이다 (dash 판정이 두 서식에서 일치)", () => {
    expect(read("lib/calc/filing-form-9-data.ts")).toContain(
      'display: opts?.forceAmount || amount > 0 ? "amount" : "dash"',
    );
    expect(read("lib/tax-engine/gift-tax-filing-form-besshi10.ts")).toContain(
      'display: amount > 0 ? "amount" : "dash"',
    );
  });
});

describe("G-07 A-2·A-3 결과 화면 고지 — 법정기한 내 신고가 아니면 뜬다", () => {
  it("A2-1: 🔴 엔진이 신고 여부를 echo 한다 (고지 게이트)", () => {
    expect(calcGiftTax(giftInput(false)).creditDetail.isFiledOnTime).toBe(false);
    expect(calcGiftTax(giftInput(true)).creditDetail.isFiledOnTime).toBe(true);
  });

  it("A2-2: ⛔ echo 는 세액을 바꾸지 않는다 (표시 전용)", () => {
    const off = calcGiftTax(giftInput(false));
    // 무신고면 §69 신고세액공제만 0이 된다 — 가산세는 여전히 산출하지 않는다
    expect(off.creditDetail.filingCredit).toBe(0);
    expect(off.underreportPenalty).toBe(0);
    expect(off.latePaymentPenalty).toBe(0);
  });

  /**
   * 🔴 **B3 에서 배너를 제거했다.** B1(일반율) → B2(부정행위 40·60%) → B3(납부지연 §47의4)로
   * 남은 축이 사라졌다. 「아직 포함되지 않은 가산세가 있습니다」를 남겨두면 **계산해 놓고
   * 안 했다고 말하는** 반대 방향의 거짓이 된다.
   *
   * ⇒ 삭제만 하면 누군가 다시 붙일 수 있으므로, **없어야 한다는 사실 자체를 고정**한다.
   */
  it.each([
    ["components/calc/results/GiftTaxResultView.tsx"],
    ["components/calc/results/InheritanceTaxResultView.tsx"],
    // 상속세 과세 요약은 800줄 분리로 이 파일로 옮겼다
    ["components/calc/results/inheritance/InheritanceTaxSummaryCard.tsx"],
  ])("A2-3: ⛔ %s 에 「미포함」 배너가 없다 (B3 이후)", (rel) => {
    const src = read(rel);
    expect(src).not.toContain("PenaltyNotIncludedNotice");
    expect(src).not.toContain("아직 포함되지 않은 가산세가 있습니다");
  });

  it("A2-3b: ⛔ 배너 컴포넌트 파일 자체가 없다", () => {
    expect(
      existsSync(join(ROOT, "components/calc/results/shared/PenaltyNotIncludedNotice.tsx")),
    ).toBe(false);
  });

  /**
   * 배너 자리를 **산출근거 카드 두 장**이 대신한다 — 「왜 이 금액인가」를 말하는 쪽이
   * 「아직 없다」보다 강한 고지다.
   */
  it.each([
    ["components/calc/results/GiftTaxResultView.tsx"],
    // 상속세 과세 요약(가산세 카드 포함)은 800줄 분리로 이 파일로 옮겼다
    ["components/calc/results/inheritance/InheritanceTaxSummaryCard.tsx"],
  ])("A2-4: 🔴 %s 가 신고불성실·납부지연 산출근거 카드를 모두 배선한다", (rel) => {
    const src = read(rel);
    expect(src).toContain("<FilingPenaltyDetailCard detail={result.filingPenaltyDetail} />");
    expect(src).toContain(
      "<LatePaymentPenaltyDetailCard detail={result.latePaymentPenaltyDetail} />",
    );
  });
});

describe("G-07 A-4·A-5 입력 위젯 — 고르는 자리에서 밝힌다", () => {
  /**
   * 🔴 B1 이후 증여 화면은 「미포함」이 아니라 **적용 세율**을 밝힌다 — 실제로 산출하기
   * 때문이다. 「미포함」 문구를 그대로 두면 계산해 놓고 안 했다고 말하는 셈이 된다.
   */
  it("A4-1: 증여 신고 상태 라디오가 적용 세율·감면을 밝힌다", () => {
    const src = read("components/calc/gift/GiftCreditChecklist.tsx");
    expect(src).toContain("무신고가산세 20% (국세기본법 §47의2①2호)");
    // 감면 구간 문구는 두 세목 공용 상수다 — 문구 자체는 step4-filing-penalty-g07b1(U-I-7)이 화면에서 본다
    expect(src).toContain("${LATE_FILING_REDUCTION_SUMMARY}");
    expect(src).toContain("기한후신고가 아니므로 §48②2호 감면 대상이 아닙니다");
  });

  /**
   * 🔴 B1(상속) 이후 — 증여와 **대칭**이다. 상속도 §47의2·§47의3을 실제로 산출하므로
   * 라디오 설명은 「미포함」이 아니라 **적용 세율·감면**을 밝힌다.
   */
  it("A5-1: 상속 3-state late·none 이 적용 세율·감면을 밝힌다", () => {
    const src = read("components/calc/inheritance/Step4Deductions.tsx");
    expect(src).toContain("무신고가산세 20% (국세기본법 §47의2①2호)");
    // 감면 구간 문구는 두 세목 공용 상수다 — 문구 자체는 step4-filing-penalty-g07b1(U-I-7)이 화면에서 본다
    expect(src).toContain("${LATE_FILING_REDUCTION_SUMMARY}");
    expect(src).toContain("기한후신고가 아니므로 §48②2호 감면 대상이 아닙니다");
    // ⛔ 산출해 놓고 「안 했다」고 말하면 안 된다
    expect(src.match(/이 계산에 포함되지 않습니다/g) ?? []).toHaveLength(0);
  });
});
