/**
 * §155⑳ 장기임대주택 보유자 거주주택 특례 — **판정 메뉴용 결론** (P4-3a)
 *
 * 계획서 Q-7. 「판정 사실은 판정 메뉴 · 세액 산식 입력은 계산기」의 판정 쪽 절반이다.
 *
 * ## 🔴 이것이 없으면 판정 메뉴가 **오답을 낸다**
 *
 * §155⑳은 계산기에서 **STEP 2.5**(`checkExemption` 이후)에 돈다. 판정 route는
 * `judgeOneHouseExemptionFromInput`까지만 가므로 그 단계에 **닿지 않는다**.
 * 그래서 장기임대주택 보유자가 임대주택을 명부에서 빼고 판정하면, 요건을 **하나도 보지 않은 채**
 * 「1주택 → 비과세」가 나왔다. 임대 요건을 못 갖춘 세대에게 비과세라고 답하는 것이다.
 *
 * ## 🔑 판정은 **계산기와 같은 leaf**가 한다
 *
 * `judgeRentalHousingEligibility`(`transfer-tax-rental-housing-step.ts`)가 유일한 소스다.
 * 보유·거주 연수 도출과 §155의3 거주기간 면제까지 그 안에 있다 — 여기서 다시 세지 않는다.
 * §161 안분 입력(`standardPriceAt*`)은 **보지 않는다**(Q-7 분할선). 단 `priorResidenceTransferDate`는 §154⑩ 표준 경로
 * (B · 임대주택 0호)에서 **본다** — 그 경로의 2호 요건(직전거주주택보유주택)을 이 날짜로 확인하고, 미입력이면
 * 불충족으로 본다(`checkPhrp154_10Eligibility`). ⑧이 그 경로에서 이 날짜를 요구한다(S06-10).
 */
import { judgeRentalHousingEligibility } from "../transfer-tax-rental-housing-step";
import { rentalHousingBasisOf } from "../transfer-tax/rental-housing-exception/display-labels";
import type { TransferTaxInput } from "../types/transfer.types";
import type { OneHouseJudgment } from "./types";
import { revokeOneHouseExemption } from "./revoke-exemption";
import type { CancellationWindow, RentalUnitVerdict } from "../transfer-tax/rental-housing-exception/types";
import type { RentalResidenceComposition } from "../transfer-tax-rental-residence-composition";

/** 판정 메뉴 ④가 읽는 §155⑳ 결론. 금액·안분은 담지 않는다(세액은 계산기의 몫). */
export type OneHouseRentalHousingVerdict = {
  /** A: 거주주택 양도 · B: 임대주택→거주주택 전환 후 양도(§161① 안분) */
  scenario: "A" | "B";
  /** 요건 충족 여부 — 입력한 임대주택 전 호 통과(OH-14) + 거주주택 요건 */
  passed: boolean;
  /** 거주주택 요건 미충족 사유(보유 2년·거주 2년) */
  residenceFailReasons: string[];
  /** 임대주택 호별 미충족 사유 */
  unitFailReasons: { unitIndex: number; message: string }[];
  /**
   * 세대 구성(「장기임대주택과 그 밖의 1주택」) 불성립 사유 — 다른 특례를 둘 이상 겹쳐야 하는 경우 등(D12).
   * 계산기 STEP 2.5와 같은 판정(`resolveRentalResidenceComposition`)이다.
   */
  compositionFailReason?: string;
  /** §155㉑로 통과한 호(0-based) — ㉒ 사후 추징 대상임을 알린다 */
  periodPendingUnitIndexes: number[];
  /**
   * 요건은 충족했지만 최종 판정이 과세라(비거주자 §121② 단서 · 잔금 전 멸실 · §154① 보유·거주 미달 등) 이 특례를 적용받지 않은 경우의 안내
   * (2026-11 리뷰 D-60 — `settleRentalVerdictForFinalTaxation`). 있으면 카드가 「요건 충족」(초록) 대신 「적용하지 않습니다」로 그린다.
   */
  notAppliedReason?: string;
  /** 결론을 바꾸지 않는 판정 보류·확인 필요 고지(OH-40 생애 1회 이력 미입력 · 계획서 §7-5) */
  notices: string[];
  /** §155㉓ 최초 말소일부터 5년 기한(I-4) — 말소일을 입력한 말소 호가 있을 때만 */
  cancellationWindow?: CancellationWindow;
  /** 임대사업 승계 echo(G-3·G-5 · Q-6) — 승계를 입력한 호만(0-based `unitIndex`). 증여면 증여자 등록 날짜 3필드 포함 */
  unitSuccessions?: Array<NonNullable<RentalUnitVerdict["succession"]> & { unitIndex: number }>;
  legalBasis: string;
};

/**
 * 특례를 선언하지 않았으면 `null` — 「판정할 것이 없다」이지 「미충족」이 아니다.
 * 이 둘을 한 값으로 합치면 화면이 선언하지도 않은 특례를 「미충족」이라 표시한다.
 */
export function buildRentalHousingVerdict(
  input: TransferTaxInput,
  /**
   * D12 — 계산기 STEP 2.5와 같은 세대 구성 판정. `exceeded`면 호별·거주 요건을 모두 갖춰도 불충족이다
   * (§155⑳+③+① 3중첩 불가 — 사전-2016-법령해석재산-0584 · 조심-2021-중-5977). 종전에는 판정 메뉴가 이 판정을
   * 부르지 않아 3중첩에도 비과세가 났다. 「확인 필요」 고지는 나머지 요건을 충족해 결론을 가를 때만 싣는다.
   */
  composition?: RentalResidenceComposition,
): OneHouseRentalHousingVerdict | null {
  const eligibility = judgeRentalHousingEligibility(input);
  if (!eligibility) return null;
  const exceeded = composition?.status === "exceeded" ? composition : undefined;
  const confirmNotice = composition && composition.status !== "undetermined" ? composition.confirmNotice : undefined;
  const compositionNotice = confirmNotice && eligibility.passed ? [confirmNotice] : [];
  const unitSuccessions = (eligibility.perUnitVerdict ?? []).flatMap((v) =>
    v.succession ? [{ unitIndex: v.unitIndex, ...v.succession }] : [],
  );
  return {
    scenario: input.rentalHousingException?.scenario ?? "A",
    passed: eligibility.passed && !exceeded,
    residenceFailReasons: eligibility.residenceFailReasons,
    unitFailReasons: eligibility.failReasons.map((f) => ({
      unitIndex: f.unitIndex,
      message: f.message,
    })),
    ...(exceeded ? { compositionFailReason: exceeded.reason } : {}),
    periodPendingUnitIndexes: eligibility.periodPendingUnitIndexes ?? [],
    notices: [...(eligibility.notices ?? []), ...compositionNotice],
    ...(eligibility.cancellationWindow ? { cancellationWindow: eligibility.cancellationWindow } : {}),
    ...(unitSuccessions.length > 0 ? { unitSuccessions } : {}),
    // 근거 조문은 판정이 정한 값 — §154⑩ 표준 경로(B · 0호)는 §154⑩, 그 밖에는 §155⑳ (S06-13).
    legalBasis: rentalHousingBasisOf(eligibility.laws),
  };
}

/**
 * 판정에 §155⑳ 결론을 **반영**한다.
 *
 * 🔴 **미충족이면 비과세를 끈다** — 단 아래 예외. 판정 메뉴에서 임대주택은 명부에 넣지 않는 것이 전제라
 *    (특례가 주택 수에서 빼 주므로) 요건을 못 갖추면 그 주택들이 **다시 주택 수에 들어온다**.
 *    그대로 두면 계산기는 과세인데 판정 메뉴만 비과세라고 답한다 — 계산기의 STEP 0.96
 *    (`restoreRentalUnitsToHouseCount` — 판정 전에 임대 호수를 되돌림)이 막고 있는 것과 **같은 over-exemption**이다.
 *
 * 🔑 **예외 — 명부에 「장기임대」 행이 있으면 불성립이어도 거두지 않는다**(F-1 Q-3 · `rental-155-20-unmet-blocks-155-1.plan.md` D-4).
 *    그 행은 판정 엔진의 주택 수에 이미 들어 있어, 엔진이 낸 비과세는 임대주택을 센 결과다 — 임대주택이 일시적 2주택(영 §155①)의
 *    신규 주택이면 정당하다(영 §155⑳은 불성립이면 「…보아」가 없을 뿐 다른 특례를 배제하지 않는다). 계산기 STEP 0.96과 같은 술어
 *    (`rosterCountsRentalUnits`)다. **세대 구성 불성립(3중첩 등)도 같다**(`rental-155-20-composition-revoke.plan.md` Q-2 (a)) —
 *    계산기도 그 회수(종전 D12)를 없앴다. 0584형 4주택처럼 3중첩이 결론을 가르는 구성은 판정 엔진이 임대주택을 센 채 과세로 낸다.
 *
 * 🔑 **충족이면 손대지 않는다.** §155⑳은 거주주택을 1주택으로 «보아» §154①을 적용하라는
 *    조문이고, 그 §154① 판정은 이미 `checkExemption`이 했다. 여기서 비과세를 «주면»
 *    거주·보유요건을 두 번째 경로로 우회시키는 셈이 된다. 명부에 「장기임대」 행이 있어 그 판정이 임대주택을 센 것이면
 *    판정 메뉴 파이프라인이 이 함수보다 **먼저** 그 행을 빼고 판정 엔진을 다시 부른다(`judgment-pipeline.ts` 단계 6.55 ·
 *    `menu-roster-rental-155-20-met.plan.md` D-1) — 요건은 여전히 판정 엔진이 본다.
 *
 * 🔑 새 객체를 돌려준다 — 입력 judgment를 제자리에서 고치면 호출부가 원본을 로그에 남겼을 때
 *    이미 바뀐 값이 찍힌다.
 */
/**
 * 불성립인데 판정이 다른 특례로 비과세·부분 비과세를 낸 경우의 verdict 정리 — 계산기와 같은 규칙(composition-revoke D-2 · Q-3 (a)).
 *  · ㉑ 통과 호(`periodPendingUnitIndexes`)를 비운다 — ⑳을 적용하지 않았으므로 ㉒ 사후 추징 안내가 사실이 아니다.
 *  · 세대 구성 「확인 필요」(⑳ 겹침 해석 미확보)를 뺀다 — 다른 특례로 비과세가 서서 결론을 가르지 않는다.
 * 판정 보류·확인 필요 고지(`eligibility.notices`)는 남긴다(F-1 정정 — 「모름」이 불성립 원인일 수 있다).
 */
export function settleRentalVerdictForOtherExemption(
  verdict: OneHouseRentalHousingVerdict | null,
  judgment: Pick<OneHouseJudgment, "isExempt" | "isPartialExempt">,
  compositionConfirmNotice: string | undefined,
): OneHouseRentalHousingVerdict | null {
  if (!verdict || verdict.passed || (!judgment.isExempt && !judgment.isPartialExempt)) return verdict;
  return {
    ...verdict,
    periodPendingUnitIndexes: [],
    notices: compositionConfirmNotice ? verdict.notices.filter((n) => n !== compositionConfirmNotice) : verdict.notices,
  };
}

/**
 * D-60 — 최종 판정(비거주자 6.7 · 잔금 전 멸실 6.8 뒤)이 과세면 ⑳을 적용받지 않았다. 「1세대가 제21항을 적용받은 후에」(§155㉒)라 추징 차액도 없다 —
 * ㉑ 통과 호를 비우고, 요건을 충족한 경우에는 「적용하지 않습니다」 안내를 단다(계산기는 ⑳ 미적용이면 ㉒ 안내를 내지 않는다 — CR-7).
 */
export const RENTAL_NOT_APPLIED_TAXABLE_REASON =
  "요건은 충족했지만 이 판정은 과세(비과세 요건 미충족 또는 비거주자·잔금 전 멸실 등)라 이 특례를 적용받지 않습니다 — 적용받지 않았으므로 §155㉒ 사후 추징 대상도 아닙니다.";

export function settleRentalVerdictForFinalTaxation(
  verdict: OneHouseRentalHousingVerdict | null,
  judgment: Pick<OneHouseJudgment, "isExempt" | "isPartialExempt">,
): OneHouseRentalHousingVerdict | null {
  if (!verdict || judgment.isExempt || judgment.isPartialExempt) return verdict;
  return {
    ...verdict,
    periodPendingUnitIndexes: [],
    ...(verdict.passed ? { notAppliedReason: RENTAL_NOT_APPLIED_TAXABLE_REASON } : {}),
  };
}

export function applyRentalHousingVerdict(
  judgment: OneHouseJudgment,
  verdict: OneHouseRentalHousingVerdict | null,
  /** 명부에 「장기임대」 행이 있는가(`rosterCountsRentalUnits`) */
  rosterCountsRental = false,
): OneHouseJudgment {
  if (!verdict || verdict.passed) return judgment;
  if (rosterCountsRental) return judgment;
  return revokeOneHouseExemption(judgment);
}
