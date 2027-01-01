/**
 * 양도세 마법사 부담부증여 사전증여 행의 「그 회차 혼인·출산 공제액」(`bgPriorGifts[].roundMarriageBirthDeduction`) — 표시·필수·⑧ 단일 소스.
 *
 * 엔진(`burdened-gift-gift-tax.ts` → `calcGiftTax`)은 이번 증여(= 양도일)가 2024.1.1. 이후이고 증여자-수증자 관계가 직계존속일 때,
 * §47② 합산 대상 앞 회차의 값을 이번 증여재산공제에 다시 넣는다(별지 제10호서식 부표 3 ⑨). 이 모듈은 그 게이트를 화면·⑧이 똑같이 읽게 한다.
 *
 * - 이번 증여일 = 양도일(`transferDate`) — 엔진 `giftDate: rawInput.transferDate`.
 * - 관계 = `bgDonorRelation`, 미선택은 엔진 기본값 `lineal_ascendant_adult`(④가 undefined로 보내 엔진이 같은 기본값을 쓴다).
 *   엔진의 §53의2 게이트는 `deductionInput.donorRelation`이다 — 세대생략(`bgIsGenerationSkip`)은 증여자 donor를 조부모로 바꾸지만 이 게이트를 바꾸지 않는다.
 * - 행 술어(2024.1.1. 이후·§47② 합산기간·이번 증여일 이전)는 증여 화면의 `roundMarriageBirthRequired`를 그대로 재사용한다(재구현 금지).
 *
 * ⚠️ 한계 — 합산되는 앞 회차의 증여자가 이번 증여자 본인인지 그 배우자(부↔모)인지 가리지 못한다(엔진 `crossDonor` 판정 불가).
 * 「다른 사람의 증여」(`fromOtherDonor`) 행은 합산하지 않아 이 칸을 쓰지 않는다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { ROUND_MARRIAGE_BIRTH_LIMIT } from "@/lib/calc/gift-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthRequired } from "@/lib/calc/gift-round-marriage-birth";
import { isMarriageBirthEligibleRelation } from "@/lib/tax-engine/deductions/gift-deductions";
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { isOtherDonorRow } from "@/lib/calc/transfer-bg-prior-gifts";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

type BgRow = AssetForm["bgPriorGifts"][number];
/** 화면 `bgDonorRelation`(미선택 "")·API `donorRelation`(미입력 undefined) 공용 — 둘 다 엔진 기본값 직계존속(성년) */
type BgRelation = DonorRelation | "" | undefined;
type BgRowKeys = Pick<BgRow, "giftDate" | "giftAmount" | "roundMarriageBirthDeduction" | "donorDeceasedDate" | "fromOtherDonor">;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 관계가 직계존속(미선택 = 엔진 기본값 직계존속 성년) — ④가 사망일을 싣는 조건(`bgPriorRowContext`)과 같다 */
function donorRelationIsAscendant(donorRelation: BgRelation): boolean {
  return !donorRelation || donorRelation.startsWith("lineal_ascendant");
}

/** 칸이 비었는가(미입력) — 「0」은 비지 않았다 */
function isBgRoundMarriageBirthBlank(row: Pick<BgRow, "roundMarriageBirthDeduction">): boolean {
  return (row.roundMarriageBirthDeduction ?? "").trim() === "";
}

/** 이번 증여(양도일)·관계가 앞 회차 재차감을 읽는 조건인가 — 엔진 `appliedPriorMarriageBirth` 게이트 */
function currentGiftReappliesMarriageBirth(
  transferDate: string | undefined,
  donorRelation: BgRelation,
): boolean {
  if (!transferDate || !ISO_DATE.test(transferDate)) return false;
  const relation: DonorRelation = donorRelation || "lineal_ascendant_adult";
  return isMarriageBirthEraDate(transferDate) && isMarriageBirthEligibleRelation(relation);
}

/**
 * 이 행의 칸이 필수인가(공란 차단·0 통과) — ④가 엔진에 싣는 행(증여일 + 증여재산가액 > 0)이면서
 * 이번 증여의 §47② 합산 대상이고 2024.1.1. 이후 회차인 행.
 */
export function bgRoundMarriageBirthRequired(
  row: Pick<BgRow, "giftDate" | "giftAmount" | "donorDeceasedDate" | "fromOtherDonor">,
  transferDate: string | undefined,
  donorRelation: BgRelation,
): boolean {
  if (isOtherDonorRow(row, { otherDonor: donorRelation !== "spouse" })) return false;
  return requiredForRow(row.giftDate, parseAmount(row.giftAmount), transferDate, donorRelation, row.donorDeceasedDate);
}

/** 필수 판정 본체 — 화면(문자열 행)·⑫(숫자 행) 공용 */
function requiredForRow(
  giftDate: string,
  giftAmount: number,
  transferDate: string | undefined,
  donorRelation: BgRelation,
  donorDeceasedDate?: string,
): boolean {
  if (!giftDate || giftAmount <= 0) return false;
  if (!currentGiftReappliesMarriageBirth(transferDate, donorRelation)) return false;
  // 여기 오는 행은 이번 증여자(또는 그 배우자)의 것이다(다른 사람의 증여는 앞에서 거른다). 이번 증여 전 사망한 배우자 회차는 합산에서 빠져
  // 엔진이 값을 읽지 않는다(재산-58) — 증여세 마법사와 같이 필수에서 뺀다(관계가 직계존속일 때만 ④가 사망일을 싣는다 — 위 게이트와 같다)
  const deceased = donorDeceasedDate ? { donorDeceasedDate } : {};
  return roundMarriageBirthRequired({ giftDate, donor: "father", ...deceased }, "father", transferDate as string, false);
}

/** 칸 값이 쓰이지 않는 행에 값(> 0)이 남았을 때의 사유 문구 */
function notUsedReason(
  row: { giftDate: string; donorDeceasedDate?: string },
  transferDate: string | undefined,
  donorRelation: BgRelation,
): string {
  const tail = "입력한 혼인·출산 공제액을 지워 주세요.";
  if (!transferDate || !ISO_DATE.test(transferDate)) return `양도일(증여일)이 입력되지 않아 이 회차가 이번 증여에 합산되는지 판정할 수 없습니다. ${tail}`;
  if (!isMarriageBirthEraDate(transferDate)) {
    return `이번 증여(양도일)가 2024.1.1. 전이라 혼인·출산 증여재산공제가 없어 앞 회차 공제를 다시 빼지 않습니다 (${GIFT.MARRIAGE_BIRTH_ERA_ADDENDA}). ${tail}`;
  }
  if (!currentGiftReappliesMarriageBirth(transferDate, donorRelation)) {
    return `혼인·출산 증여재산공제는 직계존속으로부터 받은 증여에만 있어, 이번 증여의 증여자-수증자 관계가 직계존속이 아니면 앞 회차 공제를 다시 빼지 않습니다 (${GIFT.MARRIAGE_DEDUCTION}). ${tail}`;
  }
  if (ISO_DATE.test(row.giftDate) && !isMarriageBirthEraDate(row.giftDate)) {
    return `2024.1.1. 전 증여에는 혼인·출산 증여재산공제가 없습니다 (${GIFT.MARRIAGE_BIRTH_ERA_ADDENDA}). ${tail}`;
  }
  if (row.donorDeceasedDate && transferDate && row.donorDeceasedDate < transferDate) {
    return `이 회차 증여자가 이번 증여 전에 사망해 합산에서 빠지므로 그 회차 공제를 다시 빼지 않습니다 (${GIFT.AGGREGATION_SAME_PERSON}). ${tail}`;
  }
  return `이 회차는 이번 증여(양도일)의 10년 합산 기간 안에 들지 않아 앞 회차 공제를 다시 빼지 않습니다 (${GIFT.MARRIAGE_CUMULATIVE_LIMIT}). ${tail}`;
}

/**
 * ⑧ — 사전증여 행의 혼인·출산 공제액 검증. 첫 문제의 행 번호(0부터)와 문구, 없으면 undefined.
 * 행 단위 필수 입력(증여일·가액·산출세액·과세표준)은 호출처가 먼저 막은 뒤 부른다.
 *   - 필수 행의 공란 → 차단(0은 통과)
 *   - 쓰이지 않는 행의 값 > 0 → 차단(0은 통과 — 엔진이 읽지 않는다)
 *   - 쓰이는 행 값의 합 > 1억원 → 차단 (§53의2③ 통산 한도)
 */
export function bgRoundMarriageBirthIssue(
  rows: readonly BgRowKeys[],
  transferDate: string | undefined,
  donorRelation: BgRelation,
): { index: number; message: string } | undefined {
  return roundMarriageBirthRowsIssue(
    rows.map((row) => ({
      giftDate: row.giftDate,
      // 다른 사람의 증여는 합산하지 않아 이 칸을 쓰지 않는다 — 가액 0 행과 같이 건너뛴다(행 번호는 유지)
      giftAmount: isOtherDonorRow(row, { otherDonor: donorRelation !== "spouse" }) ? 0 : parseAmount(row.giftAmount),
      value: isBgRoundMarriageBirthBlank(row) ? undefined : parseAmount(row.roundMarriageBirthDeduction),
      donorDeceasedDate: donorRelationIsAscendant(donorRelation) ? row.donorDeceasedDate : undefined,
    })),
    transferDate,
    donorRelation,
    true,
  );
}

/**
 * ⑫ — 양도 API로 들어온 부담부증여 사전증여 행(숫자) 검증. ⑧과 같은 술어로 「쓰이지 않는 행의 값 > 0」·「합계 > 1억원」을 막는다.
 * 필수 행의 공란은 막지 않는다 — 공란은 엔진이 0으로 읽는다(종전 동작).
 * 사망일 `donorDeceasedDate`가 이번 증여일 전이면 그 행은 필수가 아니고 값 > 0은 「쓰이지 않는 값」으로 막는다.
 */
export function bgRoundMarriageBirthApiIssue(
  rows: ReadonlyArray<{ giftDate: string; giftAmount?: number; roundMarriageBirthDeduction?: number; donorDeceasedDate?: string; fromOtherDonor?: boolean }>,
  transferDate: string | undefined,
  donorRelation: BgRelation,
): { index: number; message: string } | undefined {
  return roundMarriageBirthRowsIssue(
    rows.map((r) => ({
      giftDate: r.giftDate,
      giftAmount: r.fromOtherDonor ? 0 : (r.giftAmount ?? 0),
      value: r.roundMarriageBirthDeduction,
      donorDeceasedDate: r.donorDeceasedDate,
    })),
    transferDate,
    donorRelation,
    false,
  );
}

function roundMarriageBirthRowsIssue(
  rows: ReadonlyArray<{ giftDate: string; giftAmount: number; value: number | undefined; donorDeceasedDate?: string }>,
  transferDate: string | undefined,
  donorRelation: BgRelation,
  blockBlankRequired: boolean,
): { index: number; message: string } | undefined {
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.giftDate || row.giftAmount <= 0) continue; // ④가 싣지 않는 행
    const required = requiredForRow(row.giftDate, row.giftAmount, transferDate, donorRelation, row.donorDeceasedDate);
    if (required && row.value === undefined && blockBlankRequired) {
      return { index: i, message: ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE };
    }
    const value = row.value ?? 0;
    if (!required && value > 0) return { index: i, message: notUsedReason(row, transferDate, donorRelation) };
    sum += value;
    if (sum > ROUND_MARRIAGE_BIRTH_LIMIT) {
      return {
        index: i,
        message: `사전증여 행의 그 회차 혼인·출산 공제액 합계 ${sum.toLocaleString("ko-KR")}원이 통산 한도 1억원을 넘습니다 (${GIFT.MARRIAGE_CUMULATIVE_LIMIT}). 각 회차 입력값을 확인하세요.`,
      };
    }
  }
  return undefined;
}
