/**
 * 부담부증여 — **수증자 증여세 요약** (Phase 2 · calcGiftTax 호출).
 *
 * `buildBurdenedGiftBreakdown`(`burdened-gift-apportionment.ts`)의 STEP 7을 **무변경 추출**한 함수다 — 겸용주택 부담부증여
 * (`mixed-use-burdened-gift.ts`)가 같은 증여세 계산을 두 벌로 쓰지 않도록 단일 소스로 만들었다(PR-1, 800줄 정책 겸).
 * 증여세 = 무상이전분(C − B)에 대해 수증자가 납부. 양도자(증여자)와 별도 납세의무자.
 * 증여일은 양도일(= `giftDate`)이며 `giftDate`가 없거나 무상이전분이 0 이하면 `undefined`. 부르는 화면이 증여세를 따로
 * 계산하면(`giftTaxCalculatedByCaller` — 증여세 마법사) 계산하지 않는다.
 */
import { format } from "./utc-date";
import { calcGiftTax } from "./gift-tax";
import type {
  BurdenedGiftInfo,
  TransferBurdenedGiftBreakdown,
} from "./types/transfer-burdened-gift.types";
import { withEarlierMinorRows } from "./gift-prior-round-rules";
import type { GiftDonorRelation, PriorGift } from "./types/inheritance-gift.types";

/**
 * 부담부증여 증여자 — 수증자 관점 관계(§53, 미입력 = 직계존속 성년) → §47② 동일인 그룹 대표값.
 * 직계존속 → "father"(그룹 A 대표, 양친 구분 없음) · 세대생략이면 "grandparent" · 직계비속(자녀가 부모에게) → "lineal_descendant".
 * 엔진(`buildBurdenedGiftGiftTax`)과 ⑧·⑫ R-6 게이트(`lib/calc/transfer-bg-r6-gate.ts`)가 같이 쓴다.
 */
export function burdenedGiftDonor(info: Pick<BurdenedGiftInfo, "donorRelation" | "isGenerationSkip">): GiftDonorRelation {
  const donorRelation = info.donorRelation ?? "lineal_ascendant_adult";
  if (info.isGenerationSkip) return "grandparent";
  if (donorRelation === "spouse") return "spouse";
  if (donorRelation === "other_relative") return "other_relative";
  if (donorRelation === "lineal_ascendant_adult" || donorRelation === "lineal_ascendant_minor") return "father";
  return "lineal_descendant";
}

/**
 * 다른 사람의 증여(`fromOtherDonor`) — §47② 합산에서 빠지고 §53 같은 호에는 드는 증여자 값. 부·모는 한 사람으로 합산하므로 조부모로,
 * 그 밖은 같은 관계의 다른 사람으로 싣는다(증여세 마법사의 「이번 증여자와 다른 사람」과 같은 행).
 */
function otherDonorOf(donor: GiftDonorRelation): Pick<PriorGift, "donor" | "sameDonorAsCurrent"> {
  return donor === "father" ? { donor: "grandparent" } : { donor, sameDonorAsCurrent: false };
}

/**
 * 부담부증여 사전증여 행 → 증여세 엔진 PriorGift. `fromOtherDonor` 행을 빼고는 모두 이번 증여자(`burdenedGiftDonor`)의
 * 회차로 본다. ⑤ 과세표준·⑦ 산출세액은 §58 한도·공제 대상(⑧이 합산 회차에 필수로 요구).
 */
export function burdenedGiftPriorGifts(
  info: Pick<BurdenedGiftInfo, "donorRelation" | "isGenerationSkip" | "priorGiftsWithin10Years">,
): PriorGift[] {
  const donor = burdenedGiftDonor(info);
  const minorNow = info.donorRelation === "lineal_ascendant_minor"; // 지금도 미성년이면 앞 증여 때도 미성년
  const rows: PriorGift[] = (info.priorGiftsWithin10Years ?? []).map((p) => ({
    giftDate: p.giftDate,
    isHeir: false, // 증여세 §47 합산에서는 isHeir 무관 (상속세 §13 전용 필드)
    giftAmount: p.giftAmount,
    giftTaxPaid: p.giftTaxPaid,
    ...(p.fromOtherDonor ? otherDonorOf(donor) : { donor }),
    doneeWasMinorAtGift: minorNow || p.doneeWasMinorAtGift, // 그 증여 때 수증자가 미성년 — §53 2호 단서 한도
    computedTax: p.computedTax, // §58① 증여 당시 산출세액 (한도 분자·공제 대상)
    giftTaxBase: p.giftTaxBase, // §58 한도 분자 = 가산 증여재산 과세표준
    roundMarriageBirthDeduction: p.roundMarriageBirthDeduction, // 부표 3 ⑨ — §53의2 앞 회차 혼인·출산 공제 재차감
    donorDeceasedDate: p.donorDeceasedDate, // 이번 증여일 전 사망한 증여자의 회차 — §47② 합산 제외·§58 곱셈 안분
    giftTaxTimeBarred: p.giftTaxTimeBarred, // 부과제척기간 만료 회차 — §58① 단서(공제 제외·합산 유지)
    roundPriorTaxCredit: p.roundPriorTaxCredit, // 그 회차 납부세액공제 — 겹쳐 쌓이지 않는 합산 ⑭(재산세과-602)
    roundGiftTaxableValue: p.roundGiftTaxableValue, // 그 회차 증여세 과세가액 — ⑧·⑫ 빠진 더 이른 증여 확인(세액 불변)
    additionalGenerationSkipSurcharge: p.additionalGenerationSkipSurcharge, // §57 — 종전 납부 할증과세액(상증령 §46의3②)
  }));
  return withEarlierMinorRows(rows);
}

export function buildBurdenedGiftGiftTax(params: {
  /** 지분 축소가 끝난 info(단건) 또는 겸용 info */
  info: BurdenedGiftInfo;
  giftDate?: Date;
  /** 증여재산 총 평가액 C */
  giftValuationMax: number;
  /** 인수 채무 B */
  assumedDebtAmount: number;
  /** C − B */
  gratuitousPortion: number;
}): TransferBurdenedGiftBreakdown["giftTax"] {
  const { info, giftDate, giftValuationMax, assumedDebtAmount, gratuitousPortion } = params;
  if (info.giftTaxCalculatedByCaller || !(giftDate && gratuitousPortion > 0)) return undefined;

  // 관계의 뜻은 §53 그대로 — 「증여자」가 수증자의 무엇인가. 미입력 기본값은 직계존속(성년 수증자).
  const donorRelation = info.donorRelation ?? "lineal_ascendant_adult";
  // G-M9 수정: toISOString()은 UTC 변환으로 KST 자정 → 전날로 롤백.
  // date-fns format()은 로컬 시간 기준 포맷 → 로컬 날짜 보존.
  const giftDateStr = format(giftDate, "yyyy-MM-dd");
  const giftDonor = burdenedGiftDonor(info);
  const giftResult = calcGiftTax({
    giftDate: giftDateStr,
    donorRelation,
    donor: giftDonor,
    /**
     * 증여재산을 **총 평가액(C)** 으로 넣고 인수채무(B)를 §47① 차감 항목으로 넘긴다.
     *
     * ⚠️ 종전에는 `marketValue: gratuitousPortion`(= C − B)을 넣고 채무를 전달하지 않았다.
     * 과세가액 ㉔는 같게 나오지만 **별지 제10호서식의 의미가 틀린다** — ⑰ 증여재산가액에
     * 이미 채무를 뺀 값이 들어가고 ㉒ 채무액이 0으로 표시됐다(2026-08-12 사용자 지적).
     * 상증법 §47①은 "증여재산가액에서 수증자가 인수한 채무를 뺀 금액"이므로 두 값이
     * 서식에 각각 드러나야 한다. 과세가액·세액은 이 변경으로 달라지지 않는다.
     */
    giftItems: [
      {
        id: "burdened-gift",
        category: "real_estate_building",
        name: "부담부증여 증여재산",
        marketValue: giftValuationMax, // C = §60~§66 Max 평가액 (gratuitousPortion = C − B)
        assumedDebtForGift: assumedDebtAmount, // B
      },
    ],
    // 10년 이내 사전증여 합산(상증법 §47②·§58) — ⑧·⑫ R-6 게이트와 같은 매핑(`burdenedGiftPriorGifts`)
    priorGiftsWithin10Years: burdenedGiftPriorGifts(info),
    isGenerationSkip: info.isGenerationSkip ?? false,
    isMinorDonee: info.isMinorDonee ?? false,
    deductionInput: {
      donorRelation,
      // §53 후단 — 합산되지 않는 증여에서 받은 공제. 종전에는 칸이 없어 한도 전액을 다시 공제했다(2026-12-06 리뷰 F-1).
      priorUsedDeduction: info.priorUsedDeduction,
    },
    creditInput: {
      isFiledOnTime: info.isFiledOnTime ?? true,
    },
  });
  return {
    grossGiftValue: giftResult.grossGiftValue,
    deduction: giftResult.totalDeduction,
    priorUsedDeduction: info.priorUsedDeduction || undefined,
    taxBase: giftResult.taxBase,
    computedTax: giftResult.computedTax,
    // §57 할증과세액 echo — 결과 행이 산출세액 + 할증 − 공제 = 결정세액으로 맞도록(R-c04-01). 산식 불변.
    generationSkipSurcharge: giftResult.generationSkipSurcharge,
    filingCredit: giftResult.creditDetail.filingCredit,
    // §69 연도율 echo — 결과 표 「신고세액공제 (N%)」 표시용(산식 불변).
    filingCreditRate: giftResult.creditDetail.filingCreditRate,
    // §58 기납부세액공제 — calcGiftTaxCredits 결과의 giftTaxCredit(= priorPaidCredit) (PR3)
    priorGiftCredit: giftResult.creditDetail.giftTaxCredit,
    finalTax: giftResult.finalTax,
    donorRelation,
    // 별지 제10호서식 행 — 재계산 없이 그대로 전달(양도세 결과탭 서식이 이 배열만 읽는다).
    besshi10Rows: giftResult.besshi10Rows,
  };
}
