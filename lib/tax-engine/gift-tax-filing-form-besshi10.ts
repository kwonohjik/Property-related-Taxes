/**
 * 별지 제10호서식 <개정 2026. 3. 20.> 행 빌더.
 * "증여세과세표준신고 및 자진납부계산서 (기본세율 적용 증여재산 신고용)"
 *
 * 칸 번호·행 구성은 KoreanLaw MCP get_annexes(상속세 및 증여세법 시행규칙, bylSeq 001000) 원문 기준.
 * 좌측 23행 (⑰~㊴) + 우측 15행 (㊵~㊿ 11 + 납부방법 헤더 1 + (51)(52)(53) 3) = 총 38행.
 * (종전 [2020.03.13. 개정] 서식은 ㉖ 「직계존비속」 하나에 혼인·출산 공제까지 담고 ㉚ 과세표준·㊺ 자진납부였다 — RO2612 pdf-besshi-gift-stock-03)
 *
 * 호출처: gift-tax.ts 의 calcGiftTax() 마지막 단계 (엔진 attach).
 * UI 는 result.besshi10Rows 만 읽는다.
 *
 * 디자인 문서: docs/02-design/features/gift-tax-filing-form-besshi-10.engine.design.md
 */

import { eraBasisNote } from "@/lib/tax-engine/inheritance-gift-penalty-era";
import type {
  FilingFormRow,
  GiftDeductionResult,
  GiftDonorRelation,
  GiftTaxInput,
  GiftTaxResult,
} from "./types/inheritance-gift.types";
import type { TaxBracket } from "./types";
import { GIFT } from "./legal-codes";
import { TAX_CREDIT } from "./legal-codes";

// ============================================================
// donor 그룹 (GiftDonorRelation 실측 8값 — lineal_ascendant 는 enum 에 없음)
// ============================================================

const LINEAL_ASCENDANT_DONORS: GiftDonorRelation[] = [
  "father",
  "mother",
  "grandparent",
];
const LINEAL_DESCENDANT_DONORS: GiftDonorRelation[] = ["lineal_descendant"];
const OTHER_RELATIVE_DONORS: GiftDonorRelation[] = ["sibling", "other_relative"];

// ============================================================
// 도출 헬퍼
// ============================================================

/**
 * 증여재산공제 (㉕~㉚) 분기 — 작성방법 7: ㉕~㉘은 증여자 기준.
 * - 배우자 → ㉕ (relationDeduction)
 * - 직계존속(부·모·조부모) → ㉖ (relationDeduction) · 혼인 ㉙ · 출산 ㉚ (§53의2 — marriageBirthDeduction)
 * - 직계비속 → ㉗ (relationDeduction, §53의2 미적용)
 * - 기타 친족(형제자매·기타) → ㉘ (relationDeduction)
 * - 기타(other) → 모두 0
 */
function deriveRelationDeductionSplit(
  donor: GiftDonorRelation,
  d: GiftDeductionResult,
): { spouse: number; ascendant: number; descendant: number; other: number } {
  const rel = d.relationDeduction;
  const zero = { spouse: 0, ascendant: 0, descendant: 0, other: 0 };
  if (donor === "spouse") return { ...zero, spouse: rel };
  if (LINEAL_ASCENDANT_DONORS.includes(donor)) return { ...zero, ascendant: rel };
  if (LINEAL_DESCENDANT_DONORS.includes(donor)) return { ...zero, descendant: rel };
  if (OTHER_RELATIVE_DONORS.includes(donor)) return { ...zero, other: rel };
  return zero;
}

/**
 * ㉙ 혼인 · ㉚ 출산 (작성방법 8·9 — 부표3 ⑯·⑰) 칸 배분.
 * 엔진은 §53의2③ 통합한도(1억)를 적용한 **합계**(marriageBirthDeduction)만 낸다. 입력한 혼인·출산 금액이
 * 그 합계와 같으면 각 칸에 그대로 싣는다. 합계가 입력보다 줄었으면(통합한도·10년 내 기공제 차감·동시증여 안분 등
 * 원인을 가리지 않는다) 혼인 칸부터 채우고 나머지를 출산 칸에 싣는다
 * (부표3 작성방법 3: 공제받을 수 있는 금액을 한도로 「각각 구분하여」 적는다 — 구분은 신고인이 정한다).
 * 두 칸의 합은 항상 엔진 공제액이다(㉞ 자기정합).
 *
 * 앞 회차 혼인·출산 공제 재차감(부표3 ⑨, `priorMarriageBirthReapplied`)이 있으면 ⑯ = ⑨ + ⑭이므로 ㉙+㉚에 함께 싣는다.
 * 실제 적용 몫 = 앞 회차 R + Min(이번 ⑭, 증여재산공제 합계 − 관계공제 − R) — 과세가액 한도로 합계가 잘리면 이번 몫이 먼저 줄어든다.
 * 앞 회차 몫은 혼인·출산 구분 입력이 없어 혼인 칸에 싣는다(이번 몫은 현행대로 혼인부터).
 */
function deriveMarriageBirthSplit(
  input: GiftTaxInput,
  d: GiftDeductionResult,
): { marriage: number; birth: number; capped: boolean; reapplied: number } {
  // 합계 − 관계공제 안에서 앞 회차 몫 → 이번 몫 순으로 채운다 (㉞ 자기정합 — 합계를 넘겨 싣지 않는다)
  const room = Math.max(0, d.totalDeduction - d.relationDeduction);
  const reapplied = Math.min(Math.max(0, d.priorMarriageBirthReapplied ?? 0), room);
  const total = Math.min(Math.max(0, d.marriageBirthDeduction), room - reapplied);
  if (total <= 0 && reapplied <= 0) return { marriage: 0, birth: 0, capped: false, reapplied: 0 };
  const marriageIn = Math.max(0, input.deductionInput?.marriageExemption ?? 0);
  const birthIn = Math.max(0, input.deductionInput?.birthExemption ?? 0);
  const marriage = Math.min(marriageIn, total);
  const birth = total - marriage;
  return {
    marriage: reapplied + marriage,
    birth,
    capped: marriageIn > 0 && birthIn > 0 && marriageIn + birthIn > total,
    reapplied,
  };
}

/** 현행 서식 판본 — 화면·PDF 헤더 표기 단일 소스 */
export const BESSHI10_CURRENT_EDITION = "개정 2026. 3. 20.";
/** 종전 서식 판본 — 이 빌더 전환 전에 저장된 결과(구 번호 행 배열)용 */
const BESSHI10_LEGACY_EDITION = "개정 2020. 3. 13.";

/**
 * 행 배열이 어느 판본의 칸 번호로 만들어졌는지 — 현행 서식에만 있는 「㊿ 자진납부할 세액」 칸으로 판별한다.
 * 이력(IndexedDB)에 저장된 옛 결과는 구 번호 그대로 렌더되므로 헤더도 그 판본을 적어야 한다.
 */
export function besshi10FormEditionLabel(rows: readonly FilingFormRow[]): string {
  return rows.some((r) => r.number === "㊿") ? BESSHI10_CURRENT_EDITION : BESSHI10_LEGACY_EDITION;
}

/**
 * ㉓ 증여재산가산액 = 사전증여 합산분 (현재 증여 본체·대납가산분 제외).
 * aggregatedGiftValue = netCurrent + priorGiftSum + donorPaidTaxAddition
 *   netCurrent = grossGiftValue − exemptAmount − debtAssumed
 *   priorGiftSum = aggregatedGiftValue − netCurrent − donorPaidTaxAddition
 *
 * §36 대납분(donorPaidTaxGrossUp.donorPaidTax)은 사전증여가 아니라 재차증여 fold-back.
 * 별지10호 ㉓에 산입하면 과세표준 이중계산 → 명시 차감 필수.
 */
/**
 * 사전증여 가산액(㉓·부표1 ⑭) 단일 산식 — 별지10호·부표1 공유 SSOT(dual-truth 방지, H-48).
 *   netCurrent = max(0, grossGiftValue − exemptAmount − debtAssumed)  (§47① 채무인수 차감)
 *   ㉓/⑭ = max(0, aggregatedGiftValue − netCurrent − donorPaidTax)   (§36 대납가산 제거)
 */
export function computePriorGiftAddition(
  aggregatedGiftValue: number,
  grossGiftValue: number,
  exemptAmount: number,
  debtAssumed: number,
  donorPaidTax: number,
): number {
  const netCurrent = Math.max(0, grossGiftValue - exemptAmount - debtAssumed);
  return Math.max(0, aggregatedGiftValue - netCurrent - donorPaidTax);
}

function derivePriorGiftAddition(
  r: Omit<GiftTaxResult, "besshi10Rows">,
): number {
  return computePriorGiftAddition(
    r.aggregatedGiftValue,
    r.grossGiftValue,
    r.exemptAmount,
    r.debtAssumed ?? 0, // §47① 채무인수 echo
    r.donorPaidTaxGrossUp?.donorPaidTax ?? 0, // §36 대납가산분
  );
}

/**
 * ㉟ 적용 세율 라벨 (예: "40%").
 * brackets: { min, max: number | null, rate, deduction }.
 */
function resolveBracketLabel(
  taxBase: number,
  brackets: TaxBracket[],
): string {
  const b = brackets.find(
    (br) =>
      taxBase >= br.min && (br.max === null || taxBase <= br.max),
  );
  return `${Math.round((b?.rate ?? 0) * 100)}%`;
}

// ============================================================
// 메인 빌더
// ============================================================

/**
 * 🔴 G-07: 가산세 3칸(㊼㊽㊾)·㊻ 가업승계 납부유예 공용 빌더 — **0이면 「—」**.
 *
 * 별지9호의 `amtRow`(`lib/calc/filing-form-9-data.ts:79`)와 같은 규칙이다:
 * `display: amount > 0 ? "amount" : "dash"`. 계산하지 않은 칸에 0을 적으면
 * 「0원으로 확정됐다」는 뜻이 되어 같은 제품의 두 서식이 같은 상태를 다르게 인쇄한다.
 */
function penaltyRow(
  number: string,
  label: string,
  amount: number,
  lawRef: string,
): FilingFormRow {
  return {
    number,
    column: "right",
    label,
    amount,
    display: amount > 0 ? "amount" : "dash",
    lawRef,
  };
}

/** 병존(일반분 + 합산배제·명의신탁·특례분) 시 (52) 칸 안내 — 신고서 양식 밖 「신고서 항목 주석」(`note`)으로 보인다 */
export const BESSHI10_SPLIT_COEXIST_NOTE = "분납은 합계 기준 — 결과 화면 분납 카드 참고";

export function buildBesshi10Rows(
  input: GiftTaxInput,
  partialResult: Omit<GiftTaxResult, "besshi10Rows">,
  brackets: TaxBracket[],
): FilingFormRow[] {
  const r = partialResult;
  const split = deriveRelationDeductionSplit(input.donor, r.deductionDetail);
  const mbSplit = deriveMarriageBirthSplit(input, r.deductionDetail);
  const priorAddition = derivePriorGiftAddition(r);
  // §36 대납 gross-up 재차증여분(D). ㉓ 증여재산가산액은 순수 §47② 합산만 유지(대납 오귀속 방지, C-10),
  // ㉔ 증여세과세가액은 D 포함(aggregatedGiftValue)이므로 D>0이면 ㉔ 산식 라벨에 대납분을 명시해 자기정합 유지.
  const donorPaidTaxAddition = r.donorPaidTaxGrossUp?.donorPaidTax ?? 0;
  // §45의5② 한도가 걸리면 ㊱은 한도 후 산출세액이고 ㊲ 할증은 그 금액으로 계산한 값이다(별지 제10호의6 ㊱ → ㊳과 같은 순서)
  const surcharge = r.generationSkipSurcharge;
  const capped = r.appliedLaws.includes(GIFT.SPECIFIC_CORP_LIMIT);
  const computedTaxTotal = r.computedTax + surcharge;
  const rateLabel = resolveBracketLabel(r.taxBase, brackets);

  const installment = r.installmentPayment ?? 0;
  // 한 계산에 신고서가 둘 이상(일반분 + 합산배제·명의신탁·특례분)이면 이 서식은 **일반분 몫만** 담는다:
  //   ㊼·㊽ = 일반분 가산세, ㊿ = 일반분 결정세액 + 일반분 가산세(서식 산식 ㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾와 자기정합).
  //   분납 (52)는 합계 기준(합산배제·특례분 포함 결정세액)이라 이 서식에 싣지 않는다 — 결과 화면 분납 카드.
  const coexisting = r.penaltyStreams !== undefined;
  const ordinaryShare = r.penaltyStreams?.find((s) => s.key === "ordinary");
  const underreport = coexisting ? ordinaryShare?.filingPenalty ?? 0 : r.underreportPenalty ?? 0;
  const latePayment = coexisting ? ordinaryShare?.latePaymentPenalty ?? 0 : r.latePaymentPenalty ?? 0;
  const cashDef = coexisting ? 0 : r.cashDeferred ?? 0;
  // ㊿ 자진납부할 세액(합계액) — 가산세(㊼㊽㊾) 포함. (53) 신고납부도 같은 값에서 뺀다:
  //   납부방법 (51)·(52)·(53)은 ㊿을 나눈 칸이므로 (51)+(52)+(53)=㊿(국기법 §46①③·§47③ 가산세는 함께 납부).
  //   (52) 분납 기준은 가산세를 뺀 결정세액 그대로다(§70①②, gift-penalty-streams.ts).
  const selfPayable = coexisting
    ? r.finalTax + (ordinaryShare?.totalPenalty ?? 0)
    : r.totalPayableWithPenalty ?? r.finalTax;
  const reportPay = Math.max(0, selfPayable - installment - cashDef);

  // §71 영농자녀 농지 감면세액 — finalTax에서 totalTaxCredit과 별도로 차감되므로(gift-tax.ts),
  // 별지10호에서는 "그 밖의 공제·감면세액(㊺)"·"세액공제 합계(㊶)"에 합산해 ㊿=finalTax 자기정합 (M-11).
  const farmlandReduction = r.farmlandReductionDetail?.reductionAmount ?? 0;

  return [
    // ===== LEFT 23행 (⑰~㊴) =====
    { number: "⑰", column: "left", label: "증여재산가액",                    amount: r.grossGiftValue,                          display: "amount", lawRef: "상증법 §60" },
    { number: "⑱", column: "left", label: "비과세재산가액",                  amount: r.exemptAmount,                            display: "amount", lawRef: "§46·§46의2" },
    { number: "⑲", column: "left", label: "공익법인 출연재산가액 (불산입)",  amount: r.publicInterestExclusion ?? 0,            display: "amount", lawRef: "§48" },
    { number: "⑳", column: "left", label: "공익신탁 재산가액 (불산입)",      amount: r.publicTrustExclusion ?? 0,               display: "amount", lawRef: "§52" },
    { number: "㉑", column: "left", label: "장애인 신탁 재산가액 (불산입)",   amount: r.disabledTrustExclusion ?? 0,             display: "amount", lawRef: "§52의2" },
    { number: "㉒", column: "left", label: "채무액",                          amount: r.debtAssumed ?? 0,                        display: "amount", lawRef: "§47" },
    { number: "㉓", column: "left", label: "증여재산가산액",                  amount: priorAddition,                             display: "amount", note: "동일인 10년 합산", lawRef: "§47②" },
    { number: "㉔", column: "left", label: "증여세과세가액",                  amount: r.aggregatedGiftValue,                     display: "amount", formula: donorPaidTaxAddition > 0 ? "⑰−⑱−⑲−⑳−㉑−㉒+㉓+대납 재차증여" : "⑰−⑱−⑲−⑳−㉑−㉒+㉓", ...(donorPaidTaxAddition > 0 ? { note: "대납 재차증여 — 상증법 §36" } : {}), lawRef: "§47" },
    { number: "㉕", column: "left", label: "증여재산공제 — 배우자",           amount: split.spouse,                              display: "amount", lawRef: GIFT.GIFT_DEDUCTION },
    { number: "㉖", column: "left", label: "증여재산공제 — 직계존속",         amount: split.ascendant,                           display: "amount", lawRef: GIFT.GIFT_DEDUCTION },
    { number: "㉗", column: "left", label: "증여재산공제 — 직계비속",         amount: split.descendant,                          display: "amount", lawRef: GIFT.GIFT_DEDUCTION },
    { number: "㉘", column: "left", label: "증여재산공제 — 그 밖의 친족",     amount: split.other,                               display: "amount", lawRef: GIFT.GIFT_DEDUCTION },
    { number: "㉙", column: "left", label: "증여재산공제 — 혼인",             amount: mbSplit.marriage,                          display: "amount", ...(mbSplit.capped || mbSplit.reapplied > 0
      ? { note: [
          ...(mbSplit.reapplied > 0 ? ["앞 회차 몫은 혼인·출산 구분 입력이 없어 혼인 칸에 싣음"] : []),
          ...(mbSplit.capped ? ["공제받을 수 있는 금액으로 줄어 혼인부터 채움 — 구분은 신고인이 정함"] : []),
        ].join(" · ") }
      : {}), lawRef: GIFT.MARRIAGE_DEDUCTION },
    { number: "㉚", column: "left", label: "증여재산공제 — 출산",             amount: mbSplit.birth,                             display: "amount", lawRef: GIFT.MARRIAGE_DEDUCTION },
    { number: "㉛", column: "left", label: "재해손실공제",                    amount: r.disasterLossDeduction ?? 0,              display: "amount", lawRef: GIFT.DISASTER_DEDUCTION },
    // ㉜ §55①3호 합산배제증여재산 3천만원 — 이 서식 행은 일반 스트림만 담는다(H-45·H-46: 합산배제분은 aggregationExcludedDetail 별도 카드).
    { number: "㉜", column: "left", label: "합산배제증여재산공제",            amount: 0,                                         display: "amount", lawRef: GIFT.TAX_BASE },
    { number: "㉝", column: "left", label: "감정평가수수료",                  amount: r.appraisalFeeDeduction ?? 0,              display: "amount" },
    { number: "㉞", column: "left", label: "과세표준",                        amount: r.taxBase,                                 display: "amount", formula: "㉔−㉕−㉖−㉗−㉘−㉙−㉚−㉛−㉜−㉝", lawRef: "§55" },
    { number: "㉟", column: "left", label: "세율",                            amount: 0,                                         display: "rate",   formula: rateLabel, lawRef: "§56" },
    { number: "㊱", column: "left", label: "산출세액",                        amount: r.computedTax,                             display: "amount", lawRef: "§56", ...(capped ? { note: `${GIFT.SPECIFIC_CORP_LIMIT} 한도 초과액을 뺀 금액` } : {}) },
    { number: "㊲", column: "left", label: "세대생략가산액",                  amount: surcharge,                                 display: "amount", lawRef: "§57" },
    { number: "㊳", column: "left", label: "산출세액 계",                     amount: computedTaxTotal,                          display: "amount", formula: "㊱+㊲" },
    { number: "㊴", column: "left", label: "이자상당액",                      amount: r.interestEquivalent ?? 0,                 display: "amount" },

    // ===== RIGHT 15행 (㊵~㊿ 11 + 납부방법 헤더 1 + (51)(52)(53) 3) =====
    { number: "㊵", column: "right", label: "박물관자료 등 징수유예세액",     amount: r.museumDeferredTax ?? 0,                  display: "amount", lawRef: "§75" },
    { number: "㊶", column: "right", label: "세액공제 합계",                  amount: r.totalTaxCredit + farmlandReduction,      display: "amount", formula: "㊷+㊸+㊹+㊺" },
    { number: "㊷", column: "right", label: "기납부세액",                     amount: r.creditDetail.giftTaxCredit,              display: "amount", lawRef: "§58" },
    { number: "㊸", column: "right", label: "외국납부세액공제",               amount: r.creditDetail.foreignTaxCredit,           display: "amount", lawRef: "§59" },
    { number: "㊹", column: "right", label: "신고세액공제",                   amount: r.creditDetail.filingCredit,               display: "amount", lawRef: "§69" },
    { number: "㊺", column: "right", label: "그 밖의 공제·감면세액",          amount: r.creditDetail.specialTreatmentCredit + farmlandReduction + (r.creditDetail.excessDividendIncomeTaxCredit ?? 0), display: "amount", lawRef: r.creditDetail.excessDividendIncomeTaxCredit ? GIFT.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT : "조특법 §30의5·§30의6·§71" },
    // ㊻ 조특법 §30의7 가업승계 납부유예 — 엔진이 산출하지 않는다(납부유예 신청 입력 없음) → 「—」.
    penaltyRow("㊻", "가업승계 납부유예 세액", 0, TAX_CREDIT.PAYMENT_DEFERRAL),
    // 🔴 G-07: 이 세 칸은 **현 엔진이 산출하지 않는다**(placeholder 0). `display: "amount"`로
    //   고정돼 있어 「—」가 아니라 **「0」**을 인쇄했다 — 계산 결과처럼 읽힌다.
    //   별지9호는 같은 상태를 dash로 인쇄한다(`filing-form-9-data.ts:79` `amtRow`) — 그쪽이 옳다.
    //   ⇒ 같은 규칙으로 통일한다. 값이 실리면(B안) 자동으로 금액 표시로 돌아간다.
    //   ㊾는 §78③~⑮ 공익법인 축이라 별개지만, 「산출하지 않는 칸」이라는 점은 같다.
    {
      ...penaltyRow("㊼", "신고불성실가산세", underreport, "국기법 §47의2·§47의3"),
      ...(r.filingPenaltyDetail?.eraBasis
        ? { note: eraBasisNote(r.filingPenaltyDetail.eraBasis, r.filingPenaltyDetail.penaltyBase) }
        : {}),
    },
    penaltyRow("㊽", "납부지연가산세", latePayment, "국기법 §47의4"),
    penaltyRow("㊾", "공익법인 등 관련 가산세", r.publicInterestPenalty ?? 0, "상증법 §78"),
    /**
     * 🔴 G-07 B1: ㊿는 **총 납부세액**이다 — 그 산식(`㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾`)에 가산세가
     * 들어 있으므로 `finalTax`(결정세액)만 실으면 **인쇄된 산식이 인쇄된 금액을 재현하지
     * 못한다**. `totalPayableWithPenalty`가 있으면 그것을, 없으면(가산세 0) `finalTax`를 쓴다.
     * anchor B10-SC4가 이 항등식을 지킨다.
     */
    { number: "㊿", column: "right", label: "자진납부할 세액(합계액)",        amount: selfPayable,                               display: "amount", formula: "㊳+㊴−㊵−㊶−㊻+㊼+㊽+㊾" },
    { number: "",   column: "right", label: "납부방법",                       amount: 0,                                         display: "header" },
    { number: "(51)", column: "right", label: "연부연납",                     amount: installment,                               display: "amount", lawRef: "§71" },
    coexisting
      ? { number: "(52)", column: "right", label: "분납", amount: 0, display: "dash", note: BESSHI10_SPLIT_COEXIST_NOTE, lawRef: "§70②" }
      : { number: "(52)", column: "right", label: "분납",                         amount: cashDef,                                   display: "amount", lawRef: "§70②" },
    { number: "(53)", column: "right", label: "신고납부",                     amount: reportPay,                                 display: "amount", formula: coexisting ? "㊿−(51)" : "㊿−(51)−(52)" },
  ];
}

/** 신고서 양식 밖 「신고서 항목 주석」 줄 — 행 `note`를 「번호 항목 — 주석」으로(2026-12-18 · 신고서 양식은 항목명·금액만) */
export function besshiNoteLines(rows: readonly FilingFormRow[] | undefined): string[] {
  return (rows ?? []).flatMap((r) => (r.note ? [`${r.number ? `${r.number} ` : ""}${r.label} — ${r.note}`] : []));
}
