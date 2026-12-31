/**
 * §155의2·§155의3 FLAT → nested **페이로드 빌더 정본** (P5-a에서 분리)
 *
 * ## 왜 leaf로 뺐는가 — 소비자가 **둘**이 됐다
 *
 * P4-2b-0이 이 규칙을 `one-house-exemption-api.ts` 안에 썼을 때 소비자는 판정 메뉴뿐이었다.
 * P5-a가 두 번째 소비자를 만든다 — 계산기(`transfer-tax-api.ts`)가 **넘겨받은 사실**을
 * 같은 모양으로 펴서 보내야 한다(`TransferFormData.importedOneHouseFacts`).
 *
 * 🔴 규칙을 복제하면 두 화면이 **같은 사실에 다른 본문**을 보낸다. 판정 메뉴는 「비과세」인데
 *    계산기는 특례를 못 받아 과세로 나오는 식이다 — D-1 「화면은 나누고 엔진은 하나」가
 *    배관에서 깨지는 자리다. ⇒ 두 어댑터가 **이 함수 하나**를 부른다.
 *
 * 🔑 입력 타입을 `OneHouseJudgmentExtraFields`로 좁혔다(종전엔 폼 전체를 받았다).
 *    빌더가 읽는 것이 그 13필드뿐이므로, 좁혀 두면 계산기 폼도 **운반 상자를 그대로** 넘길 수 있고
 *    「폼 전체를 받는데 일부만 읽는다」는 오해도 사라진다.
 */
import type { OneHouseJudgmentExtraFields } from "@/lib/stores/one-house-extra-fields.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import {
  isWinWinLeaseEndDateRequired,
  qualifiesWinWinRental,
  winWinContractNotAfterAcquisition,
  winWinLeaseExceedsElapsed,
  winWinLeasesExceedHolding,
} from "@/lib/tax-engine/transfer-tax-exemption-residence-waivers";

/**
 * §155의2 FLAT → nested. 토글 OFF이거나 계약체결일 미입력이면 **아예 보내지 않는다**
 * (Zod optional 계약 — 형제 빌더 `buildReplacementHousePayload`와 같은 규약).
 */
function buildLongTermMortgagePayload(f: OneHouseJudgmentExtraFields): object {
  if (!f.longTermMortgageSpecial || !f.longTermMortgageContractDate) return {};
  return {
    longTermMortgageHouse: {
      contractDate: f.longTermMortgageContractDate,
      borrowerAgeAtContract: parseInt(f.longTermMortgageBorrowerAge || "0", 10),
      contractYears: parseInt(f.longTermMortgageContractYears || "0", 10),
      maturityLumpSumRepayment: f.longTermMortgageMaturityLumpSum,
      transferredBeforeMaturity: f.longTermMortgageTransferredBeforeMaturity,
      isTransferredHouseMortgaged: f.longTermMortgageIsTransferredHouseMortgaged,
      ...(f.longTermMortgageParentalCareMerge ? { parentalCareMerge: true } : {}),
    },
  };
}

/**
 * §155의3 입력 5필드 — 판정 메뉴 운반 상자와 증여세 부담부증여 폼(`BurdenedGiftTransferTaxInput`)이
 * **같은 이름**으로 갖는다(E-1 한계 G2). 위젯·빌더·검증을 이 모양으로 좁혀 두 폼이 같은 leaf를 쓴다.
 */
export type WinWinRentalFields = Pick<
  OneHouseJudgmentExtraFields,
  | "winWinRentalSpecial"
  | "winWinRentalContractDate"
  | "winWinRentalIncreaseRatePct"
  | "winWinRentalPriorLeaseMonths"
  | "winWinRentalLeaseMonths"
  | "winWinRentalLeaseEndDate"
>;

/**
 * §155의3 FLAT → nested.
 *
 * ⚠️ `increaseRatePct`는 **인하(음수)도 유효**하다 — 「5% 이하」 요건이라 인하는 당연히 충족이다.
 *    `parseAmount`류로 음수를 잘라내면 정당한 상생임대인이 탈락한다.
 * 🔑 `winWinLeaseEndDate`(2026 개정 양도기한용) — 미입력이면 키를 **싣지 않는다**(Zod optional 규약).
 *    2026-10-01 전 양도는 애초에 쓰이지 않고(엔진 게이트), 2027-12-31까지의 양도는 종료일 없이 성립하며,
 *    2028-01-01 이후 양도인데 미입력이면 엔진이 불성립으로 판정한다(자동 안분 fallback 금지 — `qualifiesWinWinRental`).
 */
export function buildWinWinRentalPayload(f: WinWinRentalFields): object {
  if (!f.winWinRentalSpecial || !f.winWinRentalContractDate) return {};
  return {
    winWinRentalHouse: {
      winWinContractDate: f.winWinRentalContractDate,
      increaseRatePct: parseFloat(f.winWinRentalIncreaseRatePct || "0") || 0,
      priorLeaseMonths: parseInt(f.winWinRentalPriorLeaseMonths || "0", 10),
      winWinLeaseMonths: parseInt(f.winWinRentalLeaseMonths || "0", 10),
      ...(f.winWinRentalLeaseEndDate ? { winWinLeaseEndDate: f.winWinRentalLeaseEndDate } : {}),
    },
  };
}

/**
 * §155의2·§155의3 두 블록을 한 번에 편다.
 *
 * @param extra `undefined`면 `{}` — 「판정 메뉴를 거치지 않았다」는 뜻이고, 그때 계산기는
 *              종전과 **완전히 같은 본문**을 보낸다(회귀 0).
 */
export function buildOneHouseExtraFactsPayload(
  extra: OneHouseJudgmentExtraFields | undefined,
): object {
  if (!extra) return {};
  return { ...buildLongTermMortgagePayload(extra), ...buildWinWinRentalPayload(extra) };
}

/**
 * §155의3 사실을 **엔진 입력 모양**(`TransferTaxInput.winWinRentalHouse`, 계약일 `Date`)으로 편다.
 *
 * 화면 쪽 판정(⑧ `validateRentalHousingException` — OH-42 · Step4 거주요건 안내 — OH-58)이 엔진과
 * **같은 술어** `qualifiesWinWinRental`에 넣기 위한 것이다. 페이로드 규칙은 위 `buildWinWinRentalPayload`
 * 하나를 그대로 쓴다(두 벌 금지) — 날짜만 route와 같은 `toDate`로 바꾼다.
 */
export function toWinWinRentalHouseFact(
  extra: WinWinRentalFields | undefined,
): TransferTaxInput["winWinRentalHouse"] {
  if (!extra) return undefined;
  const w = (buildWinWinRentalPayload(extra) as {
    winWinRentalHouse?: Omit<
      NonNullable<TransferTaxInput["winWinRentalHouse"]>,
      "winWinContractDate" | "winWinLeaseEndDate"
    > & {
      winWinContractDate: string;
      winWinLeaseEndDate?: string;
    };
  }).winWinRentalHouse;
  if (!w) return undefined;
  const { winWinLeaseEndDate, ...rest } = w;
  return {
    ...rest,
    winWinContractDate: toDate(w.winWinContractDate, "winWinContractDate"),
    ...(toOptionalDate(winWinLeaseEndDate) ? { winWinLeaseEndDate: toOptionalDate(winWinLeaseEndDate) } : {}),
  };
}

/**
 * §155⑳1호 거주요건 면제(상생임대주택 §155의3① — OH-42)를 판정 메뉴 **화면 쪽**(⑤ ⑳ 카드 · ⑧)에서 판정한다.
 *
 * 엔진(`judgeRentalHousingEligibility`)과 **같은 술어** `qualifiesWinWinRental`에 ④가 싣는 것과 같은 사실
 * (상생임대 5필드 · 양도일 · 취득일 · 동일세대 상속)을 넣는다. 종전에는 이 값을 넘기지 않아 엔진은 ⑳ 성립·비과세인데
 * 카드는 「✗ 미충족」을 띄웠다(V-8). 계산기는 `calcRentalResidenceFacts`가 같은 술어로 만든다.
 */
export function winWinResidenceExemptForJudgment(
  f: WinWinRentalFields,
  transferDate: string | undefined,
  acquisition: { acquisitionDate?: string; sameHouseholdInheritance: boolean },
): boolean {
  return qualifiesWinWinRental({
    winWinRentalHouse: toWinWinRentalHouseFact(f),
    transferDate: toOptionalDate(transferDate),
    acquisitionDate: toOptionalDate(acquisition.acquisitionDate),
    decedentSameHouseholdBeforeInheritance: acquisition.sameHouseholdInheritance,
  });
}

/**
 * §155의3 ⑧ 필수값 — 판정 메뉴(`one-house-exemption-validate.ts`)와 증여세 부담부증여 경로(E-1 한계 G2)가
 * **같은 규칙·문구**를 쓴다. 임대기간 0개월은 「미입력」과 구별되지 않으므로 빈 값만 막는다.
 *
 * @param transferDate 양도(예정)일 — 2028-01-01 이후 양도분부터만 ①3호 임대기간 종료일을 필수로
 *   요구한다(2026 개정 양도기한 — 종료일이 언제든 기한이 2027-12-31 이후라 그 날까지는 종료일이 결론을 바꾸지
 *   못한다. `isWinWinLeaseEndDateRequired`와 같은 게이트, 결정 #45). 미입력(호출부가
 *   아직 넘기지 않음)이면 요구하지 않는다 — 영구 차단 방지(기존 동작 유지).
 * @param acquisition 취득일(문자열)·동일세대 상속 여부 — ①1호 「취득한 후 체결」 날짜 하한(엔진과 같은
 *   `winWinContractNotAfterAcquisition`). 취득일 미입력이면 막지 않는다(다른 필수 검증이 먼저 잡는다).
 */
export function winWinRentalFieldErrors(
  f: WinWinRentalFields,
  transferDate?: string,
  acquisition?: { acquisitionDate?: string; sameHouseholdInheritance?: boolean },
): { field: keyof WinWinRentalFields; message: string }[] {
  if (!f.winWinRentalSpecial) return [];
  const errors: { field: keyof WinWinRentalFields; message: string }[] = [];
  if (!f.winWinRentalContractDate) {
    errors.push({ field: "winWinRentalContractDate", message: "상생임대주택: 상생임대차계약 체결일을 입력하세요." });
  } else if (
    winWinContractNotAfterAcquisition(
      toDate(f.winWinRentalContractDate, "winWinRentalContractDate"),
      toOptionalDate(acquisition?.acquisitionDate),
      { sameHouseholdInheritance: acquisition?.sameHouseholdInheritance },
    )
  ) {
    // 엔진 `qualifiesWinWinRental`이 같은 leaf로 불성립 처리한다 — 막지 않으면 판정만 「특례 불성립」으로 조용히 바뀐다.
    errors.push({
      field: "winWinRentalContractDate",
      message:
        "상생임대주택: 상생임대차계약 체결일이 취득일과 같거나 그 이전입니다. 「소득세법 시행령」 제155조의3제1항제1호는 1세대가 주택을 취득한 후 체결한 직전 임대차계약을 요건으로 하므로 이 특례는 적용되지 않습니다. 체결일을 확인하거나 상생임대주택 선언을 해제하세요.",
    });
  }
  if (!f.winWinRentalIncreaseRatePct) {
    errors.push({ field: "winWinRentalIncreaseRatePct", message: "상생임대주택: 임대료 증가율(%)을 입력하세요." });
  }
  if (!f.winWinRentalPriorLeaseMonths) {
    errors.push({ field: "winWinRentalPriorLeaseMonths", message: "상생임대주택: 직전임대차 임대기간(개월)을 입력하세요." });
  }
  if (!f.winWinRentalLeaseMonths) {
    errors.push({ field: "winWinRentalLeaseMonths", message: "상생임대주택: 상생임대차 임대기간(개월)을 입력하세요." });
  }
  const contract = toOptionalDate(f.winWinRentalContractDate);
  const transfer = toOptionalDate(transferDate);
  if (contract && transfer && winWinLeaseExceedsElapsed(contract, transfer, parseInt(f.winWinRentalLeaseMonths || "0", 10))) {
    errors.push({
      field: "winWinRentalLeaseMonths",
      message:
        "상생임대주택: 상생임대차 임대기간이 계약 체결일부터 양도일까지의 기간보다 깁니다(「소득세법 시행령」 제155조의3제1항제3호 · 제3항). 체결일·양도일·개월 수를 확인하세요.",
    });
  }
  const acquired = toOptionalDate(acquisition?.acquisitionDate);
  const months = { prior: parseInt(f.winWinRentalPriorLeaseMonths || "0", 10), winWin: parseInt(f.winWinRentalLeaseMonths || "0", 10) };
  if (transfer && winWinLeasesExceedHolding(acquired, transfer, months, { sameHouseholdInheritance: acquisition?.sameHouseholdInheritance })) {
    errors.push({
      field: "winWinRentalPriorLeaseMonths",
      message:
        "상생임대주택: 직전임대차와 상생임대차 임대기간의 합이 취득일부터 양도일까지의 기간보다 깁니다(「소득세법 시행령」 제155조의3제1항제1호 — 취득한 후 체결). 취득일·양도일·개월 수를 확인하세요.",
    });
  }
  if (
    !f.winWinRentalLeaseEndDate &&
    transferDate &&
    isWinWinLeaseEndDateRequired(toOptionalDate(transferDate))
  ) {
    errors.push({
      field: "winWinRentalLeaseEndDate",
      message:
        "상생임대주택: 상생임대차계약 임대기간이 종료된 날을 입력하세요(2028.1.1. 이후 양도분은 양도기한 판정에 필요합니다 — 2027.12.31.까지의 양도는 입력하지 않아도 됩니다).",
    });
  }
  return errors;
}
