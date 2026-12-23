/**
 * anchor A-A2 / A-A3 / A-A5 — 재개발·재건축 APT × 부담부증여(소령 §159 × §166).
 *
 * 설계: `docs/02-design/features/burdened-gift-redevelopment-assets.{plan,engine.design}.md`
 *
 * ## β — §166 산식의 절대 금액항을 채무비율로 안분한다
 *
 * §159①은 **취득가액·양도가액 두 항만** 안분한다. §166 산식의 평가액·청산금·필요경비는
 * 물건 전체 값 그대로라, 그대로 결합하면 **스케일이 다른 값끼리 더하고 뺀다**.
 *
 * ### 🔴 뮤테이션 실측 (2026-09-08 · 이 파일의 `BASE` 사실관계 · `debtRatio` 배선 제거)
 *
 * | | α (β 미적용) | β (현행) |
 * |---|---|---|
 * | 인가전 양도차익 | 370,000,000 | **76,000,000** |
 * | 인가후 기존주택분 | **−75,000,000** | 227,142,857 |
 * | 청산금분 | **−30,000,000** | 90,857,143 |
 * | 총 양도차익 | 265,000,000 | **394,000,000** |
 * | 산출세액 | 40,442,000 | **93,123,029** |
 *
 * 🔄 2026-10-22 — 이 사실관계는 기준시가 모드라 인가전 필요경비가 실비(1천만 × r = 4,000,000)가 아니라 개산공제
 *    (취득가 1.2억 × 3% = 3,600,000)로 바뀌어 β 열의 인가전·총 양도차익이 각각 400,000 커졌다(76,400,000 · 394,400,000).
 *    α·β 비교의 요지(인가후 두 분기 부호)는 그대로다. 계획서 `bg-redev-apt-pre-approval-lump-deduction.plan.md`.
 * 🔄 표의 산출세액은 A1a(보유기간 초일 산입) **이전** 실측이다. 현행 β 산출세액은 **90,819,143** —
 *    기존건물분(2009-03-01 → 2024-03-01)이 §95④ 초일 산입으로 14년 → 15년(28% → 30%)이 된
 *    차이뿐이고 양도차익 행은 그대로다(정본 anchor `holding-period-first-day-inclusion.anchor.test.ts`).
 *
 * α에서 인가후 두 분기가 음수가 되는 이유는 명확하다 — 양도가액은 채무분(6억)으로 줄었는데
 * 분양가(평가액 5억 + 청산금 2억 = 7억)와 필요경비는 **물건 전체** 값이라, 전체 물건의 원가를
 * 채무분 양도가액에서 빼고 있다. 그 음수 분기는 장기보유특별공제가 0이 되고
 * (`redevelopment.ts`의 `splitLthdAmount`), 결과적으로 **청산금·필요경비를 전액 공제받은**
 * 과소 산정이 된다.
 *
 * ⚠️ **β의 방향은 사실관계에 종속된다 — 「항상 납세자에게 유리」가 아니다.**
 *    설계 P0 사례에서는 반대로 α가 인가전 분을 음수로 만들어 장기보유공제를 소멸시켜
 *    **세액을 높였다**. 여기서는 β가 세액을 높인다. 어느 쪽이든 **α는 스케일이 어긋난
 *    산식**이고, β를 택한 근거는 「유리·불리」가 아니라 **산식 정합성**과 **안분 비율 보존**이다
 *    (§166②1호의 `평가액 : 청산금` 비율은 분자·분모에 같은 `r`이 걸려 불변).
 *    법적 불확실성은 결과 화면 고지로 노출한다(`detectRedevelopmentBurdenedGiftNotice`).
 *
 * ⚠️ 수치는 mock 세율표(`makeMockRates`) 실측값이지 「정본 세액」이 아니다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import type { TransferTaxInput, TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

const rates = makeMockRates();

/**
 * 재개발 APT · 청산금 **납부** · 부담부증여.
 *
 *   증여가액 C = 증여일 기준시가 15억 (상증법 §61①4호)
 *   인수 채무 B = 6억  ⇒ r = B/C = 0.4
 *   §159 양도가액 = 15억 × 0.4 = 6억 · 취득가액 = 3억 × 0.4 = 1.2억
 *   §166④1호 평가액 5억 · 납부 청산금 2억 (둘 다 물건 전체 → β가 0.4배로 줄인다)
 */
function makeInput(overrides: Record<string, unknown> = {}): TransferTaxInput {
  return {
    ...baseTransferInput(),
    propertyType: "redevelopment_apt",
    transferType: "burdened_gift",
    acquisitionDate: new Date("2009-03-01"),
    transferDate: new Date("2024-03-01"),
    transferPrice: 0,
    acquisitionPrice: 0,
    isOneHousehold: false,
    householdHousingCount: 2,
    reductions: [],
    redevelopment: {
      subject: "apt",
      approvalLawBasis: "urban_renovation_art_74",
      approvalDate: new Date("2018-06-01"),
      rightsValue: 500_000_000,
      settlementDirection: "pay",
      settlementAmount: 200_000_000,
      preApprovalExpenses: 10_000_000,
      postApprovalExpenses: 5_000_000,
      completionDate: new Date("2021-09-01"),
    },
    burdenedGiftInfo: {
      valuationMode: "sangjeungbeop_standard",
      lendingDepositTotal: 0,
      mortgageDebtAmount: 600_000_000,
      annualRentTotal: 0,
      donorRelation: "lineal_descendant",
      landStdPriceAtTransfer: 0,
      buildingStdPriceAtTransfer: 1_500_000_000,
      landStdPriceAtAcquisition: 0,
      buildingStdPriceAtAcquisition: 300_000_000,
    },
    ...overrides,
  } as unknown as TransferTaxInput;
}

const run = (o: Record<string, unknown> = {}) =>
  calculateTransferTax(makeInput(o), rates) as TransferTaxResult;

describe("A-A2 · 재개발 APT × 부담부증여 — 게이트가 열려 있다", () => {
  it("🔴 계산이 차단되지 않는다 (엔진 게이트 편입)", () => {
    expect(() => run()).not.toThrow();
  });

  it("채무비율 r = B/C = 0.4 로 산정된다", () => {
    expect(run().transferBurdenedGiftBreakdown?.debtRatio).toBeCloseTo(0.4, 10);
  });

  it("🔴 §159 명세가 결과에 실린다 (D-4 — 종전에는 이 분기가 버렸다)", () => {
    const bg = run().transferBurdenedGiftBreakdown;
    expect(bg).toBeDefined();
    // 양도가액 = C × r = 15억 × 0.4
    expect(bg!.perAsset.land.transferPrice + bg!.perAsset.building.transferPrice).toBe(600_000_000);
  });
});

describe("A-A2 · β 스케일 — §166 절대 금액항이 채무비율로 줄어든다", () => {
  const redev = run().redevelopmentDetail!;

  it("평가액(§166④1호) 5억 → 2억", () => {
    expect(redev.preApproval.apportionedTransfer).toBe(200_000_000);
  });

  it("분양가 = (평가액 + 납부청산금) × r = (5억 + 2억) × 0.4", () => {
    expect(redev.salePriceTotal).toBe(280_000_000);
  });

  it("🔴 인가후 두 분기가 «음수가 아니다» — α의 스케일 불일치 회귀", () => {
    // α에서는 −75,000,000 / −30,000,000 이었다(파일 헤더 표).
    expect(redev.postApprovalExistingHouse.gain).toBeGreaterThan(0);
    expect(redev.settlement.gain).toBeGreaterThan(0);
  });

  it("분기별 양도차익 실측값", () => {
    // 인가전 = 평가액·r 2억 − 취득가 1.2억 − 개산공제 3,600,000 (기준시가 모드 — 취득시 기준시가 3억 × r × 3%,
    // 「소득세법 시행령」 §166①1호 「또는 §163⑥」 · 계획서 bg-redev-apt-pre-approval-lump-deduction.plan.md).
    // 종전 76,000,000은 인가전 실비 1천만 × r = 4,000,000을 뺀 값이었다.
    // 2026-12-23 B안: 기준시가 모드는 취득가액이 실지거래가액이 아니라 인가후 필요경비(5백만 × r)도 빼지 않는다(「소득세법」 §97②2호 본문).
    //   인가후 = 6억 − 분양가 2.8억 = 3.2억 → 기존건물분 3.2억 × 5/7 = 228,571,428 · 청산금분 잔액 91,428,572 (종전 227,142,857 · 90,857,143).
    expect(redev.preApproval.gain).toBe(76_400_000);
    expect(redev.postApprovalExistingHouse.gain).toBe(228_571_428);
    expect(redev.settlement.gain).toBe(91_428_572);
  });

  it("β 항등식 — Σ분기 = 양도가액 − 취득가액 − 청산금·r − 인가전 개산공제 (인가후 필요경비는 B안으로 빼지 않는다)", () => {
    const r = 0.4;
    const expected =
      600_000_000 - // §159 양도가액
      120_000_000 - // §159 취득가액 (3억 × r)
      Math.floor(200_000_000 * r) - // 납부 청산금 × r
      Math.floor((120_000_000 * 3) / 100); // 인가전 개산공제(취득가 1.2억 × 3%) — 종전에는 인가후 필요경비 × r(2,000,000)도 뺐다
    expect(redev.total.gain).toBe(expected);
    expect(redev.total.gain).toBe(396_400_000);
  });

  it("🔑 안분 비율은 β에 불변이다 — 기존건물분 : 청산금분 = 평가액 : 청산금 = 5 : 2", () => {
    const existing = redev.postApprovalExistingHouse.gain;
    const settlement = redev.settlement.gain;
    expect(existing / (existing + settlement)).toBeCloseTo(500 / 700, 6);
  });

  it("세액 실측값 (mock 세율)", () => {
    // 손 도출 — §166⑤2호나목 기존건물분은 2009-03-01 → 2024-03-01 = 초일 산입 15년(표1 30%),
    // 청산금분은 인가일 2018-06-01 → 2024-03-01 = 5년(10%):
    //   장특 = 76,400,000×30% + floor(228,571,428×30%) + floor(91,428,572×10%)
    //        = 22,920,000 + 68,571,428 + 9,142,857 = 100,634,285
    //   과표 = 396,400,000 − 100,634,285 − 2,500,000 = 293,265,715
    //   산출 = floor(293,265,715 × 38%) − 19,940,000 = 91,500,971 · 지방 9,150,097 → 합계 100,651,068
    // (2026-12-23 B안 전 — 인가후 필요경비 2,000,000을 빼던 값: 90,925,543 / 100,018,097)
    // (인가전 필요경비가 실비 4,000,000이던 종전 값은 90,819,143 / 99,901,057 — 기준시가 모드는 개산공제 3,600,000.
    //  그 전 초일·말일 불산입 구현은 기존건물분 14년·28%로 93,123,029 / 102,435,331이었다)
    const r = run();
    expect(r.calculatedTax).toBe(91_500_971);
    expect(r.totalTax).toBe(100_651_068);
  });
});

describe("A-A2 · β 적용 고지", () => {
  it("결과 warnings에 §159 × §166 결합의 근거 상태가 실린다", () => {
    const w = run().warnings ?? [];
    expect(w.some((x) => x.includes("제159조와 제166조의 결합"))).toBe(true);
  });

  it("🔴 유리·불리·절감 표현을 쓰지 않는다", () => {
    const notice = (run().warnings ?? []).find((x) => x.includes("제166조"))!;
    for (const banned of ["유리", "불리", "절감", "절세", "줄어듭니다", "늘어납니다"]) {
      expect(notice).not.toContain(banned);
    }
  });

  it("🔴 대조군 — 일반 양도(부담부증여 아님)에서는 고지가 없다", () => {
    const r = calculateTransferTax(
      makeInput({
        transferType: "regular",
        transferPrice: 1_500_000_000,
        acquisitionPrice: 300_000_000,
        burdenedGiftInfo: undefined,
      }) as TransferTaxInput,
      rates,
    ) as TransferTaxResult;
    expect((r.warnings ?? []).some((x) => x.includes("제166조의 결합"))).toBe(false);
  });
});

describe("A-A3 · 청산금 «수령» 분기에도 β가 걸린다", () => {
  const receive = () =>
    run({
      redevelopment: {
        subject: "apt",
        approvalLawBasis: "urban_renovation_art_74",
        approvalDate: new Date("2018-06-01"),
        rightsValue: 500_000_000,
        settlementDirection: "receive",
        settlementAmount: 100_000_000,
        preApprovalExpenses: 10_000_000,
        postApprovalExpenses: 5_000_000,
        completionDate: new Date("2021-09-01"),
      },
    });

  it("분양가 = (평가액 − 수령청산금) × r = (5억 − 1억) × 0.4", () => {
    expect(receive().redevelopmentDetail!.salePriceTotal).toBe(160_000_000);
  });

  it("수령 청산금 양도가액 = 1억 × 0.4", () => {
    expect(receive().redevelopmentDetail!.settlement.apportionedTransfer).toBe(40_000_000);
  });

  it("계산이 완료된다 (분기 도달성)", () => {
    expect(receive().totalTax).toBeGreaterThanOrEqual(0);
  });
});

describe("A-A5 · 12억 비교·안분 분모는 «증여가액 C»다 (D-2)", () => {
  /**
   * 🔴 종전에는 재개발 경로가 `input.transferPrice`(= 채무액 B)로 12억을 쟀다. 부담부증여에서
   *    그 값은 물건 값이 아니라 **채무분**이라, 24억 물건을 채무 6억으로 부담부증여하면
   *    6억 ≤ 12억이 되어 **고가주택 안분이 통째로 빠진다**.
   *
   * 일반 경로(`transfer-tax-exemption.ts` 7곳)는 이미 `burdenedGiftDenominator`를 쓴다 —
   * 재개발 경로만 배선이 없었다.
   *
   * 🔴 **뮤테이션 실측(2026-09-08)에서 증상이 「안분 누락」보다 나빴다.** 비과세 판정이
   *    `isPartialExempt`로 안분을 켠 뒤 분모만 채무액 6억이면
   *    `taxableRatio = (6억 − 12억) / 6억 = −1`이 되어 **과세대상 양도차익이 −471,250,000**,
   *    비과세분이 942,500,000으로 찍혔다(전체 양도차익 471,250,000의 두 배).
   *    비교와 안분이 같은 값을 써야 하는 이유가 여기 있다.
   */
  const oneHouse = () =>
    run({
      isOneHousehold: true,
      householdHousingCount: 1,
      residencePeriodMonths: 36,
      burdenedGiftInfo: {
        valuationMode: "sangjeungbeop_standard",
        lendingDepositTotal: 0,
        mortgageDebtAmount: 600_000_000,
        annualRentTotal: 0,
        donorRelation: "lineal_descendant",
        landStdPriceAtTransfer: 0,
        // C = 24억 > 12억 · B = 6억 ⇒ B로 재면 안분이 빠진다
        buildingStdPriceAtTransfer: 2_400_000_000,
        landStdPriceAtAcquisition: 0,
        buildingStdPriceAtAcquisition: 300_000_000,
      },
    });

  it("증여가액 C = 24억이 분모다", () => {
    expect(oneHouse().transferBurdenedGiftBreakdown?.sangjeungbeopValuation.max).toBe(
      2_400_000_000,
    );
  });

  it("🔴 12억 초과 안분이 «발동한다» — 채무액 6억으로 쟀다면 발동하지 않는다", () => {
    const step = oneHouse().steps.find((s) =>
      s.label.includes("12억 초과 과세대상 양도차익 안분"),
    );
    expect(step).toBeDefined();
    // 분모 라벨·값이 증여가액 24억이어야 한다 (비교와 안분이 같은 값)
    expect(step!.formula).toContain("증여가액 2,400,000,000");
    expect(step!.formula).not.toContain("양도가액 600,000,000");
  });

  it("🔴 과세대상 양도차익이 음수가 아니다 — 분모가 채무액이면 −471,250,000이 된다", () => {
    const r = oneHouse();
    expect(r.transferGain).toBeGreaterThanOrEqual(0);
    expect(r.taxableGain).toBeGreaterThanOrEqual(0);
  });

  it("안분 비율 = (24억 − 12억) / 24억 = 0.5 — 전체 양도차익의 절반이 과세대상", () => {
    const r = oneHouse();
    const alloc = r.redevelopmentDetail!.highValueAllocation!;
    expect(alloc.taxableGain).toBe(Math.floor((alloc.taxableGain + alloc.nontaxableGain) * 0.5));
  });
});

/**
 * A-A6 — 재개발 APT(원조합원) × 부담부증여 × 시가 모드 × **환산(K-5)** — 「소득세법 시행령」 §166③ (2026-10-16).
 *
 * 취득가액은 종전 부동산(기존건물과 그 부수토지)의 취득가액이고, 확인할 수 없으면 §166③
 * 「평가액 × 취득일 기준시가 ÷ 관리처분계획등 인가일 기준시가」다. 필요경비는 §166①1호 「§97①2·3호 **또는** §163⑥」.
 *
 * 종전(수정 전 실측): §159 명세의 일반 환산(§176의2②2호 — 안분 양도가 6억 × 취득시 3억 ÷ **신축주택** 양도시 15억 = 120,000,000)을
 * 취득가액으로 쓰고, 개산공제는 버리고 입력 실비 × r만 뺐다 — 인가전 양도차익 76,000,000(실비 1천만) / 80,000,000(실비 0).
 *
 * 정답: 평가액 5억 × r 0.4 × 취득일 기준시가 3억 ÷ 인가일 기준시가 4억 = 150,000,000 · 개산공제 3억 × 0.4 × 3% = 3,600,000
 *   → 인가전 양도차익 2억 − 1.5억 − 360만 = 46,400,000 (입력 실비는 택일로 쓰지 않는다)
 */
describe("A-A6 · 재개발 APT × 부담부증여 × 환산(K-5) — §166③", () => {
  const K5 = (pre = 10_000_000, redevExtra: Record<string, unknown> = {}) => ({
    burdenedGiftInfo: {
      valuationMode: "sangjeungbeop_market",
      marketValueAtTransfer: 1_500_000_000,
      acquisitionMethod: "converted",
      lendingDepositTotal: 0,
      mortgageDebtAmount: 600_000_000,
      annualRentTotal: 0,
      donorRelation: "lineal_descendant",
      landStdPriceAtTransfer: 0,
      buildingStdPriceAtTransfer: 1_500_000_000,
      landStdPriceAtAcquisition: 0,
      buildingStdPriceAtAcquisition: 300_000_000,
    },
    redevelopment: {
      ...(makeInput().redevelopment as unknown as Record<string, unknown>),
      preApprovalExpenses: pre,
      managementDisposalHousingPrice: 400_000_000,
      acquisitionHousingPrice: 300_000_000,
      ...redevExtra,
    },
  });

  it("[K5-1] 취득가액 = 평가액 × r × 취득일 기준시가 ÷ 인가일 기준시가 = 150,000,000 (일반 환산 120,000,000이 아니다)", () => {
    const pre = run(K5()).redevelopmentDetail!.preApproval;
    expect(pre.apportionedTransfer).toBe(200_000_000);
    expect(pre.apportionedAcquisition).toBe(150_000_000);
  });

  it("[K5-2] 인가전 필요경비 = 개산공제 3,600,000 (§163⑥ × r) — 입력 실비는 택일로 쓰지 않는다", () => {
    const r10 = run(K5(10_000_000));
    const r0 = run(K5(0));
    expect(r10.redevelopmentDetail!.preApproval.expenses).toBe(3_600_000);
    expect(r0.redevelopmentDetail!.preApproval.expenses).toBe(3_600_000);
    expect(r10.redevelopmentDetail!.preApproval.gain).toBe(46_400_000);
    expect(r10.transferGain).toBe(r0.transferGain);
  });

  // 2026-12-23 B안: 환산(K-5)이면 인가후 필요경비(× r = 2,000,000)도 빼지 않는다 — 종전 364,400,000 · 82,945,543.
  it("[K5-3] 총 양도차익 366,400,000 · 산출세액 83,520,971 (mock 세율표 실측)", () => {
    const r = run(K5());
    expect(r.transferGain).toBe(366_400_000);
    expect(r.calculatedTax).toBe(83_520_971); // 기준시가 모드 A-A2와 같은 차 575,428
  });

  it("[K5-4] 🔴 대조군 — 실지취득가액(K-4)은 §166③을 켜지 않는다(실지 × r)", () => {
    const k4 = K5();
    const r = run({
      ...k4,
      burdenedGiftInfo: { ...k4.burdenedGiftInfo, acquisitionMethod: "actual", actualAcquisitionTotal: 300_000_000 },
    });
    expect(r.redevelopmentDetail!.preApproval.apportionedAcquisition).toBe(120_000_000);
    expect(r.redevelopmentDetail!.preApproval.expenses).toBe(4_000_000);
  });

  it("[K5-1b] 🔴 구별력 — 인가일 기준시가를 5억으로 바꾸면 취득가액도 바뀐다(2억 × 3억 ÷ 5억 = 120,000,000)", () => {
    const k5 = K5(10_000_000, { managementDisposalHousingPrice: 500_000_000 });
    expect(run(k5).redevelopmentDetail!.preApproval.apportionedAcquisition).toBe(120_000_000);
  });

  it("[K5-1c] 공유지분 50% — 개산공제 base = 취득일 기준시가 3억 × 지분 0.5 × r 0.8 = 1.2억 → 3,600,000 (지분 축소가 빠지면 7,200,000)", () => {
    // ④는 평가액을 지분율로 먼저 줄인다(`buildRedevelopmentPayload` — 기준시가는 비율항이라 줄이지 않는다).
    // 지분이면 증여가액 C가 지분분(7.5억)이고 채무는 사용자 입력 6억 그대로라 r = 0.8이다.
    const r = run({ ...K5(10_000_000, { rightsValue: 250_000_000 }), ownershipRatio: 0.5 });
    expect(r.transferBurdenedGiftBreakdown?.debtRatio).toBeCloseTo(0.8, 10);
    const d = r.redevelopmentDetail!;
    expect(d.preApproval.apportionedAcquisition).toBe(150_000_000); // 2.5억 × 0.8 × 3억 ÷ 4억
    expect(d.valuationMeta?.lumpDeductionBase).toBe(120_000_000);
    expect(d.preApproval.expenses).toBe(3_600_000);
  });

  it("[K5-1d] 청산금 수령 — 같은 §166③ 취득가액·개산공제가 인가전 분에 쓰인다", () => {
    const r = run(K5(10_000_000, { settlementDirection: "receive", settlementAmount: 100_000_000, settlementSaleDate: new Date("2021-09-02") }));
    const d = r.redevelopmentDetail!;
    expect(d.valuationMeta?.method).toBe("estimated_post_disclosure_decree_166_3");
    expect(d.estimatedLumpDeduction).toBe(3_600_000);
  });

  it("[K5-5] 인가일 기준시가가 없으면 오류 — 0으로 메우지 않는다", () => {
    expect(() => run(K5(10_000_000, { managementDisposalHousingPrice: undefined }))).toThrow(/§166③ 분모/);
  });

  it("[K5-6] 🔴 대조군 — 일반 양도(부담부증여 아님)의 §166③ 개산공제는 채무비율로 줄이지 않는다(3억 × 3% = 9,000,000)", () => {
    const r = run({
      transferType: "regular",
      burdenedGiftInfo: undefined,
      transferPrice: 1_500_000_000,
      useEstimatedAcquisition: true,
      redevelopment: K5().redevelopment,
    });
    expect(r.redevelopmentDetail!.preApproval.expenses).toBe(9_000_000);
    expect(r.redevelopmentDetail!.preApproval.apportionedAcquisition).toBe(375_000_000);
  });
});
