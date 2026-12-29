/**
 * §89①4호(1세대1조합원입주권) **판정 게이트** — 결론(목)과 미충족 게이트를 한 함수가 낸다 (2026-11 리뷰 I-04).
 *
 * 계산기(`applyOneRightExemption`)·표2 게이트·판정 메뉴(`one-right-verdict.ts`)가 같은 값을 쓴다. 판정 메뉴의 사유 문장은
 * 여기 `failures`를 옮긴 것이다 — 게이트를 손으로 다시 따라가면 「결론은 미성립인데 사유가 없다·틀리다」가 된다(S05-7 · D-22).
 * 화면 문구는 이 파일에 두지 않는다.
 */
import { isWithinDeadline } from "./civil-period";
import { resolveNaDisposalDelay } from "./data/temporary-two-house-delay-era";
import { nonResidentExcludesOneRight } from "./data/non-resident-exclusion-era";
import { oneRightClauseNaYears, oneRightPresaleRightBlocks } from "./data/one-right-requirement-era";
import { oneRightOtherHouseCount } from "./one-house/right-sale-marriage-merge";
import type { TransferTaxInput, TemporaryTwoHouseDelayReason } from "./types/transfer.types";

/**
 * 세대 보유 분양권이 가·나목 「분양권을 보유하지 아니할 것」에 **걸리는가** — §89①4호 **가·나목 공용 leaf**.
 *
 * 두 목이 같은 사실을 요구한다:
 *   · 가목 — 「양도일 현재 다른 주택 **또는 분양권**을 보유하지 아니할 것」
 *   · 나목 — 「… 1주택을 보유한 경우(**분양권을 보유하지 아니하는 경우로 한정한다**)로서 …」
 *
 * 🔑 **연혁(E-3 후속)** — 이 문언은 법률 제18578호(2022-01-01 시행)가 넣었고 부칙 제7조②·③이
 *    **입주권 취득일**(원조합원 = 관리처분계획인가일)과 **분양권 취득일** 두 축으로 적용 범위를 정한다.
 *    규칙은 `data/one-right-requirement-era.ts` `oneRightPresaleRightBlocks` 하나다. 종전 술어
 *    (`householdHoldsPresaleRight` — 보유 여부만)는 2022년 전 입주권에도 분양권 요건을 걸었다.
 *
 * ⚠️ **`presaleRights.length`를 세면 안 된다.** 이 배열은 「분양권」과 「조합원입주권」을 함께
 *    담는 목록(`PresaleRight.type`)이고, 조문이 배제하는 것은 **분양권**뿐이다. 조합원입주권
 *    개수는 본문과 `householdRightCount`가 이미 본다 — 길이로 세면 양도 대상 입주권 자신을
 *    목록에 적어 넣은 사용자가 근거 없이 비과세를 잃는다.
 *
 * 🔴 **빈 목록(또는 미제공)을 더는 「보유하지 않음」으로 보지 않는다**(2026-10-06 정정 —
 *    계획서 `roster-required-other-assets.plan.md` §4-6 남은 별건 3). 종전 문구는 "미제공은
 *    보유하지 않음으로 본다"였다 — 분양권 보유를 **모르는 것**이 「없음」으로 읽혀 비과세를
 *    주는 방향(유리)으로 단정한 것인데, 이는 memory `feedback_unknown_fact_applies_unfavorably`
 *    (「모름」=혜택 불성립+확인 필요)와 정반대다. 계산기 ⑧이 「보유한 분양권·조합원입주권이
 *    없습니다」확인을 강제하고서야 `householdNoPresaleRightsConfirmed`를 `true`로 echo하므로,
 *    목록이 비어 있을 때는 **그 확인 여부**로 가른다 — API 직접 호출이 확인 없이 빈 목록만
 *    보내면 "undetermined"다(계산기는 ⑧이 이 경로 자체를 막는다).
 *
 * ⚠️ 목록에 **항목이 있으면** 이 함수는 여전히 각 항목을 개별 판정한다 — 확인 플래그는
 *    목록이 빈 경우에만 쓰고, 조합원입주권만 적어 둔 목록(분양권 0건)도 "clear"로 본다
 *    (사용자가 사실을 이미 제공했다).
 *
 * - `"blocks"` — 걸리는 분양권이 있다.
 * - `"undetermined"` — 2022-01-01 이후 취득 분양권이 있는데 입주권 인가일을 모른다(판정 메뉴
 *   미입력), 또는 목록이 비어 있는데 「없음」 확인이 없다(API 직접 호출).
 *   호출부는 나목 취득일 미입력과 같이 불성립으로 두고 사유를 안내한다.
 * - `"clear"` — 걸리는 분양권이 없다(목록에 분양권이 없거나, 목록이 비어 있고 「없음」이 확인됨).
 */
export function oneRightPresaleGate(
  input: TransferTaxInput,
  facts: OneRightExemptionFacts,
): "blocks" | "undetermined" | "clear" {
  const rights = input.presaleRights ?? [];
  if (rights.length === 0) {
    return input.householdNoPresaleRightsConfirmed === true ? "clear" : "undetermined";
  }
  let undetermined = false;
  for (const p of rights) {
    if (p.type !== "presale_right") continue;
    const r = oneRightPresaleRightBlocks(p.acquisitionDate, facts.approvalDate);
    if (r === true) return "blocks";
    if (r === "undetermined") undetermined = true;
  }
  return undetermined ? "undetermined" : "clear";
}

/**
 * §89①4호 판정에 **실제로 필요한 두 사실** — 운반 상자와 무관한 최소 형상 (P4-3b).
 *
 * 🔑 `redevelopment` 블록(계산기)과 `oneRightExemptionFacts` 블록(판정 메뉴)이 **둘 다**
 *    구조적으로 이 모양을 만족한다. 규칙은 아래 함수 하나뿐이고, 상자만 둘이다.
 */
export type OneRightExemptionFacts = {
  exemptionEligibleAtApproval?: boolean;
  /** 출자 자산 — 계산기는 §166 입력(`redevelopment`), 판정 메뉴는 §89①4호 카드(`oneRightExemptionFacts`)에서 온다(#13). */
  originalAssetType?: "land" | "housing";
  /** 토지 출자일 때만 읽는다 — 인가일·양도일 두 시점 모두 같은 세대가 철거 대상 건물을 소유 (#13). */
  landHouseholdOwnedBuilding?: boolean;
  otherHouseAcquisitionDate?: Date;
  /** 나목 괄호 「대통령령으로 정하는 사유」(시행령 §155⑱ 1~5호) — 「3년이 되는 날 현재」 해당하면 3년을 넘겨도 나목이 성립한다. */
  otherHouseDisposalDelayReason?: TemporaryTwoHouseDelayReason;
  /** 나목 ⑱ 사유의 「그 방법으로 양도」 선언(D-06) */
  otherHouseDisposalDelayDisposedByThatMethod?: boolean;
  /**
   * 양도하는 입주권의 관리처분계획인가일(= 원조합원의 입주권 취득일) — 분양권 요건 부칙 제7조②·③과
   * 재건축 기준일 고지에 쓴다(E-3 후속). 계산기는 `redevelopment.approvalDate`(필수), 판정 메뉴는 선택 입력.
   */
  approvalDate?: Date;
};

/**
 * 토지만 출자한 입주권이 §89①4호 본문(기존주택 소유 세대)을 **채우지 못하는가** — 세대원 건물 소유 선언이 「예」가 아니면 참.
 * 토지 출자가 아니면(주택 출자 · 출자 자산 미제공) 거짓이다. 계산기·판정 메뉴 두 상자 모두 같은 술어다.
 */
export function landContributionBlocksOneRight(
  facts: Pick<OneRightExemptionFacts, "originalAssetType" | "landHouseholdOwnedBuilding">,
): boolean {
  return facts.originalAssetType === "land" && facts.landHouseholdOwnedBuilding !== true;
}

/** 채우지 못한 게이트 — 순서는 판정 메뉴가 사유를 적는 순서다. */
export type OneRightGateFailure =
  | { code: "approval_undeclared" }
  | { code: "acquired_after_approval"; acquired: Date; approval: Date }
  | { code: "not_one_household" }
  | { code: "right_count" }
  | { code: "non_resident" }
  | { code: "land_contribution" }
  | { code: "presale"; gate: "blocks" | "undetermined" }
  | { code: "other_houses_many"; count: number; naYears: number | null }
  | { code: "na_absent_era" }
  | { code: "na_acq_missing"; naYears: number }
  | { code: "na_deadline"; naYears: number };

/**
 * 게이트를 **끝까지 모두** 평가한다(사유를 전부 모으려고). `clause`는 `failures`가 없을 때만 있다.
 * 나목 하위 게이트(연혁·취득일·기한·⑱ 사유)는 다른 주택이 1채일 때만 본다.
 */
export function evaluateOneRightExemptionGates(
  facts: OneRightExemptionFacts,
  input: TransferTaxInput,
): { clause: "ga" | "na" | undefined; failures: OneRightGateFailure[] } {
  const failures: OneRightGateFailure[] = [];
  // ── 각 목 공통(본문) ──
  if (facts.exemptionEligibleAtApproval !== true) failures.push({ code: "approval_undeclared" });
  // 본문 「인가일 현재 … 기존주택을 소유하는 세대」 — 인가일 뒤에 취득했으면 조합원으로부터 취득한 승계 입주권이라 선언만으로 성립하지 않는다.
  //   같은 날은 모순이 아니다(⑧·⑫ `redevOriginalMemberAcquiredAfterApproval`와 같은 비교). 인가일을 모르면 판정하지 않는다.
  if (facts.approvalDate && input.acquisitionDate > facts.approvalDate) {
    failures.push({ code: "acquired_after_approval", acquired: input.acquisitionDate, approval: facts.approvalDate });
  }
  if (input.isOneHousehold !== true) failures.push({ code: "not_one_household" });
  if (input.householdRightCount !== 1) failures.push({ code: "right_count" }); // 「조합원입주권을 1개 보유한 1세대」
  // 양도일 현재 비거주자 — 2020.1.1. 이후 양도분은 §89①4호 배제(소득세법 §121② 단서, `one-house/non-resident.ts`).
  if (nonResidentExcludesOneRight(input)) failures.push({ code: "non_resident" });
  // 본문 「인가일 … 현재 제3호가목에 해당하는 기존주택을 소유하는 세대」 — **토지만 출자**했으면 같은 세대가 그 건물을 소유한 경우에만
  // 성립한다(#13 · 재산세과-1748). 선언이 없거나 「아니오」면 불성립(모름 = 혜택 불성립).
  if (landContributionBlocksOneRight(facts)) failures.push({ code: "land_contribution" });
  // 가·나목 **양쪽**이 분양권 미보유를 요구한다.
  // 연혁(E-3 후속): 2022-01-01 전 취득 입주권·분양권은 대상이 아니다(법률 제18578호 부칙 제7조②·③).
  // 인가일을 몰라 갈리지 않으면 나목 취득일 미입력과 같이 불성립으로 두고 화면이 사유를 안내한다.
  const presale = oneRightPresaleGate(input, facts);
  if (presale !== "clear") failures.push({ code: "presale", gate: presale });

  // 혼인합가(§155⑤) 후 양도면 혼인 전 배우자 쪽 1채를 「다른 주택」에서 뺀다(M9 — 서면-2015-부동산-1200).
  const otherHouses = oneRightOtherHouseCount(input);
  // 연혁(E-3 후속): 2005-12-31 이전 양도분은 나목이 없고(영 §155 제16항 — 「다른 주택이 없는 경우」뿐),
  // 기한은 양도일 기준 1년(2006-01-01) → 2년(2008-11-28) → 3년(2012-06-29).
  const naYears = oneRightClauseNaYears(input.transferDate);
  if (otherHouses > 1) {
    failures.push({ code: "other_houses_many", count: otherHouses, naYears });
  } else if (otherHouses === 1) {
    // ── 나목: 1주택 + 그 주택 취득일부터 N년 이내 양도 ──
    const acquired = facts.otherHouseAcquisitionDate;
    if (naYears === null) failures.push({ code: "na_absent_era" });
    // 취득일 미입력이면 기한 요건을 **판정할 수 없다**. 「모르니까 준다」도, 「모르니까 뺏는다」도
    // 하지 않는다 — 나목 불성립으로 두고(비과세·안분 모두 미적용) 화면이 사유를 안내한다.
    else if (!acquired) failures.push({ code: "na_acq_missing", naYears });
    // 「취득한 날부터 N년 이내」 — 초일불산입(민법 §157·§160). `setFullYear`는 2/29 취득을 3/1로 넘겨
    //   하루 길었고, 평년 2/28 취득은 윤년 2/29 만료를 하루 짧게 봤다.
    //   말일이 토요일·공휴일이면 익일(국세기본법 §4 → 민법 §161 — L-1).
    //   🔴 법 §89①4호나목 괄호 「3년 이내에 양도하지 못하는 경우로서 대통령령으로 정하는 사유에 해당하는 경우를
    //   포함한다」 = 시행령 §155⑱ — 「다른 주택을 취득한 날부터 3년이 되는 날 현재」 1~5호(자산관리공사 매각 의뢰 ·
    //   경매 신청 · 공매 진행 · 현금청산금 소송 · 수용재결·매도청구소송)에 해당하면 기한을 넘겨도 나목이 성립한다.
    //   일시적 2주택(§155①)의 `judgeTemporaryTwoHouseTiming`(`threeYearMet = 사유 ∨ 기한 내`)과 같은 규칙이다.
    //   종전에는 이 입력 칸이 어느 층에도 없어(⑤·④·⑫·타입) 사유가 있어도 조용히 불성립했다(S05-4).
    //   사유는 「3년이 되는 날」을 기준으로 하므로 기산일(취득일)이 있어야 의미가 있다 — 위 `!acquired` 가드 뒤다.
    //   사유의 연혁(호별 신설 · 2022.2.15. 전 「그 방법으로 양도」)은 §155①과 같은 정본으로 가린다(2026-11 리뷰 D-06).
    else if (!naDisposalDelay(facts, input.transferDate).applied && !isWithinDeadline(acquired, naYears, input.transferDate)) {
      failures.push({ code: "na_deadline", naYears });
    }
  }
  return { clause: failures.length > 0 ? undefined : otherHouses === 0 ? "ga" : "na", failures };
}

/**
 * **§89①4호 전용 술어** — 어느 목으로 비과세가 성립하는가 (2026-08-25 신설 · C1-03 · E3-03).
 *
 * ## 왜 별도 술어인가
 *
 * 종전에는 두 판정이 **서로 다른 값**을 보고 있었다:
 *   · 전액 비과세  → `applyOneRightExemption`의 4조건(가목만)
 *   · 12억 안분    → `isOneHouseSingle`(= 세대 주택수 1) — **요건을 하나도 보지 않는다**
 *
 * 그래서 12억 **이하**에서는 나목 충족자에게 줄 비과세가 없어 과대과세가 나고(C1-03),
 * 12억 **초과**에서는 요건 미검증 안분이 걸려 과소과세가 났다(E3-03 · 실측 Δ 409,152,700).
 * 한 조문의 요건이므로 **하나의 술어**가 두 효과를 함께 가른다.
 *
 * ## 조문 (법제처 실독 — 소득세법 [시행 2026-07-01] §89①4호)
 *
 * > 조합원입주권을 **1개** 보유한 1세대[관리처분계획의 인가일 … 현재 제3호가목에 해당하는
 * > 기존주택을 소유하는 세대]가 다음 각 목의 **어느 하나**의 요건을 충족하여 양도하는 경우 …
 * > 가. 양도일 현재 다른 주택 또는 분양권을 보유하지 아니할 것
 * > 나. 양도일 현재 1조합원입주권 외에 1주택을 보유한 경우(분양권을 보유하지 아니하는 경우로
 * >     한정한다)로서 해당 1주택을 취득한 날부터 3년 이내에 해당 조합원입주권을 양도할 것
 *
 * 본문 요건(인가일 현재 §89①3호가목 기존주택 소유)은 `exemptionEligibleAtApproval` 자기선언으로
 * 받는다 — 기존 설계를 그대로 승계한다(이중 판정 금지).
 *
 * ⚠️ 호출부가 `subject === "right"` 가드를 이미 걸었다고 가정한다. 완공 신축주택(subject="apt")은
 *    §89①**3호**이고 `checkExemption`이 담당한다.
 */
export function resolveOneRightExemptionClause(
  redevInfo: OneRightExemptionFacts,
  input: TransferTaxInput,
): "ga" | "na" | undefined {
  return evaluateOneRightExemptionGates(redevInfo, input).clause;
}

/**
 * 나목이 **2016.3.16. 전 양도분의 ⑱ 사유로만** 성립했을 때의 확인 필요 고지(결정 Q-2 (b)) — 판정 메뉴 `buildOneRightVerdict`·계산기 경고가 같이 쓴다.
 * 기한 안이면 사유가 결론을 가르지 않아 내지 않는다.
 */
export function naDisposalDelayEraNotice(facts: OneRightExemptionFacts, input: TransferTaxInput): string | undefined {
  if (resolveOneRightExemptionClause(facts, input) !== "na") return undefined;
  const naYears = oneRightClauseNaYears(input.transferDate);
  const acquired = facts.otherHouseAcquisitionDate;
  if (naYears === null || !acquired || isWithinDeadline(acquired, naYears, input.transferDate)) return undefined;
  const delay = naDisposalDelay(facts, input.transferDate);
  return delay.eraUnverified ? delay.note : undefined;
}

/** 나목 ⑱ 사유 판정 — 판정(`resolveOneRightExemptionClause`)·사유 문장(`one-right-verdict.ts`)·연혁 고지가 같은 값을 쓴다(D-06·D-22). */
export function naDisposalDelay(
  facts: Pick<OneRightExemptionFacts, "otherHouseDisposalDelayReason" | "otherHouseDisposalDelayDisposedByThatMethod">,
  transferDate: Date,
) {
  return resolveNaDisposalDelay({
    reason: facts.otherHouseDisposalDelayReason,
    disposedByThatMethod: facts.otherHouseDisposalDelayDisposedByThatMethod,
    transferDate,
  });
}
