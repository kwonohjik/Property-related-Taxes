/**
 * 재개발/재건축 — **결과 변환 · steps emit** 헬퍼
 *
 * `transfer-tax-redevelopment.ts` 800줄 정책 분리 (2026-08-25 · 811줄에서 분리).
 * 오케스트레이터(`calculateRedevelopmentTax`)가 순서대로 호출하는 순수 변환 함수들이다:
 *
 *   A.5 `applyHighValueAllocation`  — §95③ 12억 초과 안분
 *   A.6 `applySettlementExemption`  — 청산금 수령분 1세대1주택 비과세·고가 안분 (`…-settlement.ts`)
 *   A.7 `applyOneRightExemption`    — §89①4호 가목 1세대1입주권 비과세
 *   A.8 `applyLthdExclusion`        — §95② 다주택 중과 시 장특공제 배제
 *   B   `emitRedevelopmentSteps`    — 분기별 양도차익·LTHD steps
 *
 * ⚠️ **호출 순서가 계약이다** — A.5의 안분 결과 위에 A.6·A.7이 얹히고, A.8은 그 전부를 0으로
 *    덮는다. 순서를 바꾸면 안분 비율이 배제 후 값에 적용된다.
 */

import { isWithinDeadline } from "./civil-period";
import { resolveNaDisposalDelay } from "./data/temporary-two-house-delay-era";
import { REDEVELOPMENT } from "./legal-codes";
import { preApprovalNecessaryExpense } from "./redevelopment-split";
import { oneRightOtherHouseCount } from "./one-house/right-sale-marriage-merge";
import { nonResidentExcludesOneRight } from "./data/non-resident-exclusion-era";
import type {
  TransferTaxInput,
  RedevelopmentResult,
  CalculationStep,
  TemporaryTwoHouseDelayReason,
} from "./types/transfer.types";


/**
 * §95② 배제 — 분기 3개와 합계의 LTHD를 **함께** 0으로 만든다.
 *
 * 양도소득금액(`taxableIncome = gain − lthd`)도 다시 계산해야 한다 — 그러지 않으면
 * 「공제는 0인데 소득금액은 공제 후 값」이라는 모순이 과세표준까지 흘러간다.
 * 보유분/거주분(`lthdHoldingPart`·`lthdResidencePart`)은 값이 있을 때만 0으로 덮는다
 * (undefined를 0으로 바꾸면 「분해 없음」이 「분해했는데 0」으로 뜻이 바뀐다).
 */
/**
 * LTHD 분해 필드(보유분·거주분)를 **0으로 덮는다** — 값이 정의돼 있을 때만.
 *
 * undefined를 0으로 바꾸면 「분해 없음」(§95② 표1 등)이 「분해했는데 0」으로 뜻이 바뀌어
 * 신고서가 없는 구분을 인쇄한다.
 */

/**
 * 800줄 분리 — LTHD 변형은 `transfer-tax-redevelopment-lthd.ts` 로 이동했다.
 *
 * ⚠️ `export … from` 만으로는 스코프에 이름이 안 들어온다 — 아래 함수들이 직접 호출하므로
 *    `import` 도 함께 둔다(재export는 외부 import 사이트 보존용).
 */
import {
  prorateBranchGains,
  scaleLthdParts,
  zeroLthdParts,
} from "./transfer-tax-redevelopment-lthd";
export {
  applyLthdExclusion,
  applyRental97LthdSpecial,
  applyHighValueAllocation,
} from "./transfer-tax-redevelopment-lthd";
import { resolveOneRightHighValueThreshold } from "./data/one-right-high-value-era";
import { applyFairMarketRatio } from "./tax-utils";
import {
  oneRightClauseNaYears,
  oneRightPresaleRightBlocks,
} from "./data/one-right-requirement-era";

// ──────────────────────────────────────────────────────────────────────────────
// Step A.6 — 청산금 수령분 비과세·고가 안분 (L-12 · 800줄 정책으로 분리)
// ──────────────────────────────────────────────────────────────────────────────
export { applySettlementExemption } from "./transfer-tax-redevelopment-settlement";

// ──────────────────────────────────────────────────────────────────────────────
// 내부 헬퍼 — Step A.7 사례 36 1세대1입주권 비과세 (§89①4호 가목)
// ──────────────────────────────────────────────────────────────────────────────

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
 * 두 운반 상자 중 실린 쪽에서 판정 사실을 꺼낸다 — 어느 화면에서 왔는지는 규칙이 알 필요가 없다.
 *
 * ⚠️ `redevelopment`가 있어도 **`subject === "right"`일 때만** 쓴다. 완공 APT(`"apt"`)는
 *    §89①**3호** 경로이고 `checkExemption`이 담당한다.
 */
export function pickOneRightExemptionFacts(
  input: TransferTaxInput,
): OneRightExemptionFacts | null {
  if (input.redevelopment?.subject === "right") return input.redevelopment;
  const facts = input.oneRightExemptionFacts;
  if (!facts) return null;
  return {
    exemptionEligibleAtApproval: facts.eligibleAtApproval,
    otherHouseAcquisitionDate: facts.otherHouseAcquisitionDate,
    otherHouseDisposalDelayReason: facts.otherHouseDisposalDelayReason,
    otherHouseDisposalDelayDisposedByThatMethod: facts.otherHouseDisposalDelayDisposedByThatMethod,
    approvalDate: facts.approvalDate,
    originalAssetType: facts.originalAssetType,
    landHouseholdOwnedBuilding: facts.landHouseholdOwnedBuilding,
  };
}

/**
 * §89①4호 고가 판정·안분의 **분모** — 이전방식 무관 전체가액 (P4-3b 추출).
 *
 * 우선순위: 부담부증여 증여가액 > **물건 전체 양도가액(지분 모드 `totalPropertyTransferPrice`)** > 양도가액.
 *
 * 🔴 **공유지분 입주권은 물건 전체 가액으로 잰다** (#11 · 2026-10-11 사용자 결정 A).
 *    종전에는 지분 모드에서도 `transferPrice`(= 지분 양도가액)로 12억을 재서, 부부가 반씩 가진 20억 입주권이
 *    10억 ≤ 12억이라 전액 비과세(세액 0)였다 — 혼자 가졌다면 과세비율 0.4다. 「소득세법 시행령」 §156①(타인 소유부분을
 *    포함한 물건 전체 가액으로 고가주택 판정)·§160①(양도하는 부분의 비율을 곱해 안분)을 4호 단서에 **유추**한 것이고,
 *    현행 4호 체계에서 공유 입주권을 다룬 해석례는 없어 결과에 「확인 필요」를 싣는다(`oneRightSharedOwnershipNotice`).
 *    완공APT(§89①3호)의 `resolveHighValuePriceCheck`와 같은 순서다.
 *
 * 🔑 비교와 안분이 **반드시 같은 값**이어야 한다(아래 `applyOneRightExemption` 주석 참조).
 *    판정 메뉴가 이 식을 베껴 쓰면 그 불변식이 두 파일에 걸쳐 깨질 수 있어 leaf로 뺐다.
 * ⚠️ `??`가 아니라 `> 0` 판정이다 — `??`는 0을 걸러내지 못한다.
 */
export function oneRightHighValueBase(input: TransferTaxInput): number {
  if ((input.burdenedGiftDenominator ?? 0) > 0) return input.burdenedGiftDenominator!;
  if ((input.totalPropertyTransferPrice ?? 0) > 0) return input.totalPropertyTransferPrice!;
  return input.transferPrice;
}

/**
 * 토지만 출자한 입주권이 §89①4호 본문(기존주택 소유 세대)을 **채우지 못하는가** — 세대원 건물 소유 선언이 「예」가 아니면 참.
 * 토지 출자가 아니면(주택 출자 · 출자 자산 미제공) 거짓이다. 계산기·판정 메뉴 두 상자 모두 같은 술어다.
 */
export function landContributionBlocksOneRight(
  facts: Pick<OneRightExemptionFacts, "originalAssetType" | "landHouseholdOwnedBuilding">,
): boolean {
  return facts.originalAssetType === "land" && facts.landHouseholdOwnedBuilding !== true;
}

export function resolveOneRightExemptionClause(
  redevInfo: OneRightExemptionFacts,
  input: TransferTaxInput,
): "ga" | "na" | undefined {
  // ── 각 목 공통(본문) ──
  if (
    redevInfo.exemptionEligibleAtApproval !== true ||
    input.isOneHousehold !== true ||
    input.householdRightCount !== 1 // 「조합원입주권을 1개 보유한 1세대」
  ) {
    return undefined;
  }
  // 본문 「인가일 … 현재 제3호가목에 해당하는 기존주택을 소유하는 세대」 — **토지만 출자**했으면 같은 세대가 그 건물을 소유한 경우에만
  // 성립한다(#13 · 재산세과-1748). 선언이 없거나 「아니오」면 불성립(모름 = 혜택 불성립).
  if (landContributionBlocksOneRight(redevInfo)) return undefined;

  // 가·나목 **양쪽**이 분양권 미보유를 요구한다 — 목을 가르기 전에 한 번 본다.
  // 연혁(E-3 후속): 2022-01-01 전 취득 입주권·분양권은 대상이 아니다(법률 제18578호 부칙 제7조②·③).
  // 인가일을 몰라 갈리지 않으면 나목 취득일 미입력과 같이 불성립으로 두고 화면이 사유를 안내한다.
  if (oneRightPresaleGate(input, redevInfo) !== "clear") return undefined;
  // 양도일 현재 비거주자 — 2020.1.1. 이후 양도분은 §89①4호 배제(소득세법 §121② 단서, `one-house/non-resident.ts`).
  if (nonResidentExcludesOneRight(input)) return undefined;

  // 혼인합가(§155⑤) 후 양도면 혼인 전 배우자 쪽 1채를 「다른 주택」에서 뺀다(M9 — 서면-2015-부동산-1200).
  const otherHouses = oneRightOtherHouseCount(input);

  // ── 가목: 다른 주택 0채 ──
  if (otherHouses === 0) return "ga";

  // ── 나목: 1주택 + 그 주택 취득일부터 N년 이내 양도 ──
  if (otherHouses === 1) {
    // 연혁(E-3 후속): 2005-12-31 이전 양도분은 나목이 없고(영 §155 제16항 — 「다른 주택이 없는 경우」뿐),
    // 기한은 양도일 기준 1년(2006-01-01) → 2년(2008-11-28) → 3년(2012-06-29).
    const naYears = oneRightClauseNaYears(input.transferDate);
    if (naYears === null) return undefined;
    const acquired = redevInfo.otherHouseAcquisitionDate;
    // 취득일 미입력이면 기한 요건을 **판정할 수 없다**. 「모르니까 준다」도, 「모르니까 뺏는다」도
    // 하지 않는다 — 나목 불성립으로 두고(비과세·안분 모두 미적용) 화면이 사유를 안내한다.
    if (!acquired) return undefined;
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
    return naDisposalDelay(redevInfo, input.transferDate).applied || isWithinDeadline(acquired, naYears, input.transferDate)
      ? "na"
      : undefined;
  }

  return undefined;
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

/**
 * 사례 36 — §89①4호 가목 1세대1입주권 비과세 게이트.
 *
 * 트리거 (AND 5조건):
 *   1. subject === "right"  ◀── 사례 45/47 (apt) 경로 완전 격리
 *   2. exemptionEligibleAtApproval === true  ◀── 기존 필드 재사용 (사례 47 도입)
 *      (인가일 기준 종전주택 §89①3호 가목 요건 충족 — 사용자 자기선언)
 *   3. householdHousingCount === 0 AND householdRightCount === 1
 *      (양도일 현재 다른 주택 없음 + 1입주권만 — §89①4호 가목 본문)
 *   4. isOneHousehold === true
 *   5. **세대 보유 분양권 없음** — 가목 「다른 주택 **또는 분양권**을 보유하지 아니할 것」
 *      (2026-08-25 신설 — L1-03. 종전에는 법문의 이 부분이 게이트·주석·UI 안내문에서
 *       모두 지워져 있어, 분양권 보유 세대도 전액 비과세됐다. 실측 Δ 58,910,000)
 *
 * 동작:
 *   (기준금액 H = 양도일 연혁 `resolveOneRightHighValueThreshold` — 6억·9억·12억, E-3)
 *   - transferPrice ≤ H → 3분기 모두 gain/lthd 0 마스킹 → 산출세액 0 (전액 비과세)
 *     → oneRightExemptionApplied = true
 *   - transferPrice > H → §89①4호 각 목 외의 부분 단서 + §95③ 안분
 *     → taxableRatio × 각 분기 gain/lthd 보존, 비과세분 마스킹
 *     → oneRightHighValueApplied = true
 *
 * 법령 근거:
 *   - 소득세법 §89①4호 가목 본문: 1세대1입주권 비과세
 *   - 소득세법 §89①4호 각 목 외의 부분 단서: H 초과 시 안분과세 (2017-02-03 전은 영 §155 1세대1주택 의제 → 영 §156)
 *   - 소득세법 §95③ + 시행령 §160: 안분 산식 (taxableRatio = (양도가 − H) / 양도가)
 *   - 시행령 §154: 1세대 범위
 *
 * 국세청 해석례 근거 — **일반(유상) 양도**에서 분모 = 양도가액 단일 (해석 A):
 *   - 재산세제과-1061 "고가주택에 해당하는 조합원입주권 양도차익 산정방법" (2010.11.01)
 *   - 서면5팀-74 "1세대1주택인 고가주택의 입주권을 양도하는 경우 양도차익 산정방법" (2008.01.10)
 *   (링크: https://taxlaw.nts.go.kr/qt/USEQTA002P.do?ntstDcmId=010000000000144597)
 *   ⚠️ **이 3건은 부담부증여를 다루지 않는다**(본문 실독 2026-09-08 — 법 §96① 「양도자와
 *      양수자간에 실제로 거래한 가액」이 전제다). 부담부증여의 분모는 해석 B가 따로 정한다 —
 *      아래 `highValueBase` 주석.
 *
 * 미적용 케이스에서는 redev 입력 그대로 반환 (회귀 안전).
 * subject="right" 가드로 사례 44~48 (apt) 경로 영향 0.
 */
export function applyOneRightExemption(
  redev: RedevelopmentResult,
  redevInfo: NonNullable<TransferTaxInput["redevelopment"]>,
  input: TransferTaxInput,
): RedevelopmentResult {
  // 트리거 조건 1: subject 가드 — apt 경로 완전 격리
  if (redevInfo.subject !== "right") {
    return redev;
  }

  // 트리거 조건 2~5: 본문 + 가·나목 — 단일 술어(`resolveOneRightExemptionClause`)에 위임한다.
  // 종전에는 여기서 조건을 직접 나열해 **가목만** 구현돼 있었고(나목 부재 = C1-03),
  // 12억 안분은 이 함수 밖에서 요건 없이 발동했다(E3-03).
  const clause = resolveOneRightExemptionClause(redevInfo, input);
  if (!clause) {
    return redev;
  }

  /**
   * ✅ **U-8 해소 (2026-09-08) — 고가 판정·안분 분모는 「이전방식 무관 전체가액」이다.**
   *
   * `input.transferPrice`는 부담부증여에서 소령 §159가 안분한 **채무액 B**다. 그 값으로 12억을
   * 재면 24억 입주권을 채무 6억으로 부담부증여할 때 6억 ≤ 12억이 되어 **전액 비과세**가 된다.
   *
   * ## 해석 A와 충돌하지 않는다 — 두 해석은 «다른 질문»에 답한다
   *
   * 아래 `applyOneRightExemption` 헤더가 인용하는 해석 A 3건(재산세제과-1061 ·
   * 서면5팀-1152 · 서면5팀-74)은 **전부 유상 양도** 사안이고, 「양도자와 양수자간에 실제로
   * 거래한 가액」(법 §96①)을 전제로 **양도차익 산정 방법**(§95③ · 영 §160 · 청산금 미산입)에
   * 답한 것이다 — **부담부증여를 다루지 않는다**(본문 실독, 2026-09-08).
   *
   * 부담부증여에는 「실지거래가액」이 없다. 그 자리를 무엇으로 채우는지는 **국세청이 따로**
   * 답해 두었다 (해석 B · `assertBurdenedGiftEligible`의 D-0-2 5건):
   *
   * > **서면4팀-1692**(2007.05.16) — 「고가주택의 판정은 주택(그 부수 토지 포함)의 전체이전,
   * >   일부이전, **부담부 증여이전 등 이전방식에 관계없이 1주택의 전체가액을 기준으로 판정**
   * >   하는 것이므로 1주택을 부담부 증여 이전하는 경우 고가주택 판정은 **당해 주택의
   * >   증여가액에 의하는 것**입니다.」
   * >   (질의 사실관계가 「양도가액을 채무액 3억으로 보아야 하는지」였고 답은 **아니다**였다.)
   *
   * > **서면4팀-1526**(2004.09.24) — 영 §160①1호 산식에서 「법 §95①의 양도차익」은 **영 §159**로
   * >   산정한 「양도로 보는」 값으로 계산하고, **「양도가액은 〔채무액 × (전체증여가액 ÷ 채무액)〕
   * >   을 적용」** 한다 = **전체 증여가액**.
   *
   * ## 입주권에도 같다
   *
   * 해석 A 자신이 「입주권이 요건을 충족하면 이를 **법 §89①3호에서 규정하는 고가주택으로 보아**
   * §95③ · 영 §160으로 계산한다」고 밝힌다 — 입주권의 고가 판정은 **3호 고가주택 규정을 준용**한다.
   * 현행 §89①**4호 단서**의 문언(「해당 조합원입주권의 **양도 당시 실지거래가액**이 12억원을
   * 초과하는 경우」)도 3호 괄호(「**양도 당시 실지거래가액의 합계액**이 12억원을 초과하는
   * 고가주택은 제외」)와 **같은 구조**다. 3호에서 증여가액을 쓰면서 4호만 채무액을 쓸 근거가 없다.
   *
   * ⚠️ **비교와 안분이 반드시 같은 값**이어야 한다 — 다르면 「12억을 넘는다」고 판정해 놓고 다른
   *    분모로 나눈다. 완공 APT 경로에서 그 어긋남이 `taxableRatio = −1`을 만들어 과세대상
   *    양도차익이 음수가 된 실측이 있다(`transfer-tax-redevelopment-steps.ts`). 그래서 한 상수다.
   * ⚠️ `??`가 아니라 `> 0` 판정이다 — `??`는 0을 걸러내지 못한다.
   */
  const highValueBase = oneRightHighValueBase(input);
  // E-3 — 기준금액은 **양도일** 연혁이다(6억·9억·12억 · `data/one-right-high-value-era.ts`).
  //        비교와 안분이 같은 값을 써야 하므로 한 번만 푼다.
  const highValueThreshold = resolveOneRightHighValueThreshold(input.transferDate);

  if (highValueBase <= highValueThreshold) {
    // ── 전액 비과세 (기준금액 이하) ──
    // 3분기 모두 trace 보존 후 0 마스킹
    const maskBranch = (branch: RedevelopmentResult["preApproval"]) => ({
      ...branch,
      gainAfterAllocation: branch.gain,
      lthdAfterAllocation: branch.lthd,
      gain: 0,
      lthd: 0,
      // 🔴 2026-08-26 신설(E3-05) — 분해 2필드를 남기면 전액 비과세인데도
      //    신고서 보유분 열에 210,000,000이 인쇄된다(실측).
      ...zeroLthdParts(branch),
    });
    return {
      ...redev,
      preApproval: maskBranch(redev.preApproval),
      postApprovalExistingHouse: maskBranch(redev.postApprovalExistingHouse),
      settlement: maskBranch(redev.settlement),
      total: { gain: 0, lthd: 0, taxableIncome: 0 },
      oneRightExemptionApplied: true,
      oneRightExemptionClause: clause,
    };
  } else {
    // ── 기준금액 초과 안분과세 (§89①4호 각 목 외의 부분 단서 + §95③) ──
    // apt 분기 applyHighValueAllocation 과 동일 taxableRatio 로직 적용
    // 단, isOneHouseSingle 조건(householdHousingCount===1)과 별개로 right 전용 처리
    // 분모는 위 비교와 **같은 값**이다 (부담부증여면 증여가액 C, 그 외 양도가액).
    const taxableRatio = (highValueBase - highValueThreshold) / highValueBase;
    // R-c08-12(2026-11-22) — 완공 APT(`applyHighValueAllocation`)와 같은 규약: 정수 비례 + 최대잉여 배분(`prorateBranchGains`).
    // 이익 분기만 배분 대상이다(차손·0 분기는 종전대로 안분하지 않는다) — 이익 분기만 있으면 분기 합 = 아래 합계.
    const branchesIn = [redev.preApproval, redev.postApprovalExistingHouse, redev.settlement];
    const { shares } = prorateBranchGains(
      branchesIn.map((b) => Math.max(0, b.gain)),
      highValueBase - highValueThreshold,
      highValueBase,
    );

    const scaleBranch = (branch: RedevelopmentResult["preApproval"], taxableGain: number) => {
      if (branch.gain <= 0) {
        return { ...branch, gainBeforeAllocation: branch.gain, nontaxableGain: 0 };
      }
      const originalGain = branch.gain;
      const nontaxableGain = originalGain - taxableGain;
      // subject="right": postApprovalExistingHouse.gain=0, settlement LTHD=0 (§94①2호)
      const taxableLthd = branch.lthdRate > 0 ? applyFairMarketRatio(taxableGain, branch.lthdRate) : 0;
      return {
        ...branch,
        gain: taxableGain,
        lthd: taxableLthd,
        gainBeforeAllocation: originalGain,
        nontaxableGain,
        // 🔴 2026-08-26 신설(E3-05) — `applyHighValueAllocation`과 **같은 leaf**를 쓴다.
        //    종전에는 이쪽만 분해를 안 건드려 안분 후 공제 84,000,000 vs 보유분 210,000,000이 됐다.
        ...scaleLthdParts(branch, taxableLthd),
      };
    };

    const preApproval = scaleBranch(redev.preApproval, shares[0]);
    const postApprovalExistingHouse = scaleBranch(redev.postApprovalExistingHouse, shares[1]);
    const settlement = scaleBranch(redev.settlement, shares[2]);

    const totalGain = preApproval.gain + postApprovalExistingHouse.gain + settlement.gain;
    const totalLthd = preApproval.lthd + postApprovalExistingHouse.lthd + settlement.lthd;
    const { total: taxableGainTotal } = prorateBranchGains(
      [redev.total.gain],
      highValueBase - highValueThreshold,
      highValueBase,
    );
    const nontaxableGainTotal = redev.total.gain - taxableGainTotal;

    return {
      ...redev,
      preApproval,
      postApprovalExistingHouse,
      settlement,
      total: {
        gain: totalGain,
        lthd: totalLthd,
        taxableIncome: totalGain - totalLthd,
      },
      oneRightHighValueApplied: true,
      oneRightExemptionClause: clause,
      highValueAllocation: {
        nontaxableGain: nontaxableGainTotal,
        taxableGain: taxableGainTotal,
        taxableRatio,
        nontaxableThreshold: highValueThreshold,
      },
    };
  }
}

/**
 * **완공 신축주택(subject="apt") §89①3호가목 전액 비과세 마스킹** (2026-08-25 — E3-01).
 *
 * ## 왜 필요했나
 * 재개발 분기는 `transfer-tax.ts` STEP 0.65에서 **조기 반환**해 STEP 1(`checkExemption`)을
 * 건너뛴다. 그런데 `calculateRedevelopmentTax`는 §95③ **12억 초과 안분(`applyHighValueAllocation`)만**
 * 구현해 두어, 그 전제인 **§89①3호가목 비과세 자체가 없었다**. 결과:
 *
 * | 양도가액 | 종전 세액 | 법령상 |
 * |---|---|---|
 * | 10억 | 59,785,000 | **0** |
 * | 12억 | 98,241,000 | **0** |
 * | 12억+1원 | 0 (안분으로 과세분≈0) | 0 |
 *
 * 12억 경계에서 **1원 차이로 9,824만원이 사라지는 불연속**이었다. 입주권(subject="right")
 * 경로는 `applyOneRightExemption`이 전액 비과세를 이미 구현해 두어 정반대의 비대칭이었다.
 *
 * ## 판정은 여기서 하지 않는다
 * 요건 판정(§154① 보유·거주, §155 각 특례, §91① 미등기 배제 등)은 **일반 주택 경로와 같은
 * `checkExemption`**이 내리고, 이 함수는 그 결과를 받아 **마스킹만** 한다. 판정을 여기서
 * 재현하면 같은 질문에 두 개의 답이 생긴다(`feedback_ui_engine_dual_truth_avoidance`).
 *
 * ## 12억 초과는 이 함수가 손대지 않는다
 * 부분 비과세(고가주택)는 기존 `applyHighValueAllocation`(Step A.5)이 그대로 담당한다 —
 * 호출부가 `exemptionResult.isPartialExempt`로 그 트리거를 건다.
 *
 * 법령 근거: 소득세법 §89①3호 가목 · §95③ / 시행령 §154① · §160
 *
 * @param redev  3분할 원본 결과
 * @param redevInfo `subject` 가드용 — "apt"가 아니면 그대로 반환한다
 * @param isExempt `checkExemption`의 전액 비과세 판정 결과
 */
export function applyAptOneHouseExemption(
  redev: RedevelopmentResult,
  redevInfo: NonNullable<TransferTaxInput["redevelopment"]>,
  isExempt: boolean,
): RedevelopmentResult {
  // subject 가드 — 입주권(§89①4호) 경로 완전 격리. 두 규정이 겹치면 안 된다.
  if (redevInfo.subject !== "apt" || !isExempt) return redev;

  // 3분기 trace 보존 후 0 마스킹 — `applyOneRightExemption`의 12억 이하 분기와 동형.
  // 합계만 0으로 두면 결과 화면이 「공제 0인데 분기엔 값이 있다」로 어긋난다
  // (memory `feedback_engine_result_display_drift`).
  const maskBranch = (branch: RedevelopmentResult["preApproval"]) => ({
    ...branch,
    gainAfterAllocation: branch.gain,
    lthdAfterAllocation: branch.lthd,
    gain: 0,
    lthd: 0,
    // 🔴 E3-05 규약 — 공제를 0으로 가리면 분해 2필드도 함께 0으로(값이 있을 때만).
    //    빠져 있어 신고서가 「공제 0 · 보유분 N」을 함께 인쇄할 수 있었다. 수령 동시신고가
    //    이 경로를 타게 되면서(OH-19) `lthd-parts-masking-consistency` E3-05-01이 드러냈다.
    ...zeroLthdParts(branch),
  });

  /**
   * 🔴 **청산금 「수령」 방향에서는 청산금 분기를 가리지 않는다** (2026-09-26 · OH-19).
   *
   * 수령 동시신고(사례 47)의 청산금 분기는 신축주택이 아니라 **종전 부동산 일부의 양도**이고,
   * 그 비과세는 **청산금분 양도일(소유권이전 고시일 다음날) 현재** 1세대1주택 + 조합 제공 시까지의
   * 보유 요건으로 `applySettlementExemption`(Step A.6)이 판정한다(부동산거래관리과-380 ·
   * 사전-2022-법규재산-1282). 신축주택 §89①3호가목 판정으로 그 분기까지 지우면
   * 「보유 요건 미충족」을 선언한 청산금분이 조용히 비과세된다.
   * 납부 방향의 청산금 분기는 신축주택 취득대가의 일부라 신축주택과 함께 가린다(종전 동작).
   */
  const settlement =
    redevInfo.settlementDirection === "receive" ? redev.settlement : maskBranch(redev.settlement);
  const totalGain = settlement.gain;
  const totalLthd = settlement.lthd;

  return {
    ...redev,
    preApproval: maskBranch(redev.preApproval),
    postApprovalExistingHouse: maskBranch(redev.postApprovalExistingHouse),
    settlement,
    total: { gain: totalGain, lthd: totalLthd, taxableIncome: totalGain - totalLthd },
    aptOneHouseExemptionApplied: true,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 내부 헬퍼 — 3분할 양도차익·LTHD steps emit
// ──────────────────────────────────────────────────────────────────────────────

export function emitRedevelopmentSteps(
  steps: CalculationStep[],
  redev: RedevelopmentResult,
  redevInfo: NonNullable<TransferTaxInput["redevelopment"]>,
): void {
  // 환산 메타 (UI 배지)
  if (redev.valuationMeta && redev.valuationMeta.method !== "actual") {
    steps.push({
      label: "환산취득가 적용",
      formula: redev.valuationMeta.rationale,
      amount: redev.preApproval.apportionedAcquisition,
      legalBasis: REDEVELOPMENT.CONVERTED_ACQ,
    });
  }

  /**
   * 「평가액 ± 청산금」 도출 — **양도 대상에 따라 이름이 다르다** (P6-c-7).
   *
   * ## 🔴 종전에는 `subject === "apt"`에서만 찍었다
   *
   * 「분양가」는 완공APT의 실무 명칭이다. 입주권 양도자는 분양받은 것이 없다 — 그 값은
   * 「소득세법 시행령」 §166①의 **공제액**이다(1호=납부: 평가액＋납부청산금 /
   * 2호 가목=수령: 평가액－지급받은 청산금). 이름이 맞지 않아 게이트로 막아 두었던 것으로
   * 보이나, 그 결과 **입주권 결과 화면에는 그 값의 도출이 아예 없었다**.
   *
   * 실측(청산금 수령 · 권리가액 3억 · 청산금 1억):
   *
   * | 축 | 200,000,000 등장 | 도출 step |
   * |---|---|---|
   * | 입주권 | 2회(나목·가목 **계산**) | ✗ |
   * | 완공APT | 3회 | ✅ 「분양가」 |
   *
   * 나머지 2회는 중복이 아니라 **역할이 다르다** — 각각 §166①2호 나목·가목의 계산이고,
   * 이 step만이 그 값이 **어디서 나왔는지**를 말한다. 그래서 게이트를 없애고 이름을
   * 축으로 갈랐다(③-b `SalePriceTotalPreviewCard`와 같은 처방 · P6-c-6).
   *
   * 🔑 근거 조문도 함께 갈린다 — 완공APT는 §166④(평가액 정의)를 유지하고, 입주권은
   *    그 값을 **공제항으로 쓰는** 호(§166①1호·2호)를 가리킨다.
   */
  if (redev.salePriceTotal != null) {
    const isPay = redevInfo.settlementDirection === "pay";
    const sign = isPay ? "+" : "-";
    const isRight = redevInfo.subject === "right";
    steps.push({
      label: isRight ? "평가액 ± 청산금 (§166① 공제액)" : "분양가",
      formula: isRight
        ? `기존건물·부수토지 평가액 ${redevInfo.rightsValue.toLocaleString("ko-KR")} ${sign} ${
            isPay ? "납부한" : "지급받은"
          } 청산금 ${redevInfo.settlementAmount.toLocaleString("ko-KR")}`
        : `권리가액 ${redevInfo.rightsValue.toLocaleString("ko-KR")} ${sign} 청산금 ${redevInfo.settlementAmount.toLocaleString("ko-KR")}`,
      amount: redev.salePriceTotal,
      legalBasis: isRight
        ? isPay
          ? REDEVELOPMENT.RIGHT_PAY
          : REDEVELOPMENT.RIGHT_RECEIVE
        : REDEVELOPMENT.EVALUATION,
    });
  }

  // 인가전 분 양도차익
  //
  // 2026-07-29 정정(#591 감사 R7 — 표시 전용, 세액 불변): 환산 모드에서는 필요경비에
  // §163⑥ 개산공제가 함께 차감되는데(`redevelopment.ts:192·516` — expenses = 개산공제 +
  // 인가전필요경비) 산식 문자열이 그 항을 빠뜨려 **표시 산술 결과와 amount가 어긋났다**.
  // 사례 44: 219,218,500 − 141,221,534 − 0 = 77,996,966 ≠ amount 75,445,917 (차 = 개산공제 2,551,049).
  // 실가 모드(개산공제 0)에서는 항을 붙이지 않아 종전 표시가 유지된다.
  // 결과 루트 필드 — 타입 주석이 "인가전 양도차익에서 차감됨. 실가 모드 시 0 또는 undefined"로
  // 이 step 전용임을 명시하고 있다(`transfer-redevelopment.types.ts:577-581`).
  //
  // 🔴 2026-08-25 정정(E1-02): 종전 산식은 **필요경비와 개산공제를 나란히 두 항으로** 보여줬다.
  //    §166①1호 후단·①2호 나목은 「§97①2·3호 **또는** §163⑥」 **택일**이라 실제로 차감되는 항은
  //    언제나 **하나**다. 두 항을 다 보여주면 (a) 신고서 인가전 분 열(택일 값 1개)과 서로 다른
  //    진실이 되고 (b) 산식 산술이 amount와 맞지 않는다.
  //    ⇒ 계산과 같은 헬퍼(`preApprovalNecessaryExpense`)가 고른 **하나만** 근거와 함께 표시한다.
  const preApprovalLumpDeduction = redev.estimatedLumpDeduction ?? 0;
  // 청산금 수령 단독 신고에는 인가전 분 행이 없다 — 필요경비는 청산금 수령분 단계에 적는다.
  const preApprovalExpenseChosen =
    redev.receiveOnlyMode === true
      ? 0
      : redev.preApproval.expenses !== undefined
        // 분기가 실제로 뺀 값 — 입력 칸은 양도비 안분·β 스케일 전이다. 이월과세 증여세 상당액은 아래에 따로 적는다.
        ? redev.preApproval.expenses - (redev.preApproval.carryoverGiftTaxExpense ?? 0)
        : preApprovalNecessaryExpense(preApprovalLumpDeduction, redevInfo.preApprovalExpenses);
  const preApprovalExpenseLabel =
    preApprovalLumpDeduction > 0
      ? "개산공제(시행령 §163⑥)"
      : redev.conversionProvisoComparison?.chosen === "direct"
        ? "자본적지출·양도비 등(법 §97②2호 단서)"
        : "필요경비(법 §97①2·3호)";
  // 이월과세 증여세 상당액(「소득세법」 §97의2①3호)은 택일 밖의 산입항이라 따로 적는다 — 없으면 종전 산식 그대로.
  const preApprovalGiftTax = redev.preApproval.carryoverGiftTaxExpense ?? 0;
  steps.push({
    label: "인가전 분 양도차익",
    formula:
      `의제 양도가액 ${redev.preApproval.apportionedTransfer.toLocaleString("ko-KR")}` +
      ` - 취득가 ${redev.preApproval.apportionedAcquisition.toLocaleString("ko-KR")}` +
      ` - ${preApprovalExpenseLabel} ${preApprovalExpenseChosen.toLocaleString("ko-KR")}` +
      (preApprovalGiftTax > 0 ? ` - 이월과세 증여세 상당액 ${preApprovalGiftTax.toLocaleString("ko-KR")}` : ""),
    amount: redev.preApproval.gain,
    legalBasis: redevInfo.subject === "apt" ? REDEVELOPMENT.APT_PAY : REDEVELOPMENT.RIGHT_PAY,
  });

  // 인가후 기존주택분 양도차익 (apt 만)
  if (redev.postApprovalExistingHouse.gain > 0) {
    steps.push({
      label: "인가후 기존주택분 양도차익",
      formula: `안분 양도가 ${redev.postApprovalExistingHouse.apportionedTransfer.toLocaleString("ko-KR")} - 안분 취득가 ${redev.postApprovalExistingHouse.apportionedAcquisition.toLocaleString("ko-KR")}`,
      amount: redev.postApprovalExistingHouse.gain,
      legalBasis: REDEVELOPMENT.APT_PAY,
    });
  }

  // 청산금 분 양도차익
  if (redev.settlement.gain > 0) {
    steps.push({
      label: redevInfo.settlementDirection === "pay" ? "청산금 납부분 양도차익" : "청산금 수령분 양도차익",
      formula:
        `안분 양도가 ${redev.settlement.apportionedTransfer.toLocaleString("ko-KR")} - 안분 취득가 ${redev.settlement.apportionedAcquisition.toLocaleString("ko-KR")}` +
        ((redev.settlement.expenses ?? 0) > 0 ? ` - 필요경비 ${(redev.settlement.expenses ?? 0).toLocaleString("ko-KR")}` : ""),
      amount: redev.settlement.gain,
      legalBasis: redevInfo.settlementDirection === "pay" ? REDEVELOPMENT.APT_PAY : REDEVELOPMENT.RIGHT_RECEIVE,
    });
  }

  // LTHD 3줄 (finalize emit 매칭 — FilingFormTable 3열)
  // 두 분기 부호가 달라 상계했으면 양수 분기 줄이 상계한 기존건물분양도차익(`lthdBaseGain`)에 공제한다(§166②1호).
  pushLthdStep(steps, "인가전 분 장기보유공제", redev.preApproval.lthdBaseGain ?? redev.preApproval.gain, redev.preApproval.lthdRate, redev.preApproval.lthd, redev.preApproval.holdingMonths, redev.preApproval.lthdRateBasis, redev.preApproval.lthdBaseGain !== undefined);
  // 입주권은 인가 후 분에 공제 대상 차익이 없다(§95② 본문 괄호) — 「보유 0년 0개월」로 쓰면 보유기간이 짧아 0%인 것처럼 읽힌다.
  if (redevInfo.subject === "right") {
    pushRightNoLthdStep(steps, "인가후 기존주택분 장기보유공제", redev.postApprovalExistingHouse.gain);
    pushRightNoLthdStep(steps, "청산금 분 장기보유공제", redev.settlement.gain);
    return;
  }
  pushLthdStep(steps, "인가후 기존주택분 장기보유공제", redev.postApprovalExistingHouse.lthdBaseGain ?? redev.postApprovalExistingHouse.gain, redev.postApprovalExistingHouse.lthdRate, redev.postApprovalExistingHouse.lthd, redev.postApprovalExistingHouse.holdingMonths, redev.postApprovalExistingHouse.lthdRateBasis, redev.postApprovalExistingHouse.lthdBaseGain !== undefined);
  pushLthdStep(steps, "청산금 분 장기보유공제", redev.settlement.gain, redev.settlement.lthdRate, redev.settlement.lthd, redev.settlement.holdingMonths, redev.settlement.lthdRateBasis);
}

function pushRightNoLthdStep(steps: CalculationStep[], label: string, gain: number): void {
  if (gain <= 0) return; // 대상 부존재 분기 skip
  steps.push({
    label,
    formula: `양도차익 ${gain.toLocaleString("ko-KR")} — 장기보유특별공제 대상 아님 (조합원입주권은 관리처분계획 인가 전 토지·건물분 양도차익만 공제)`,
    amount: 0,
    legalBasis: REDEVELOPMENT.LTHD_RIGHT_GAIN_LIMIT,
  });
}

function pushLthdStep(
  steps: CalculationStep[],
  label: string,
  gain: number,
  rate: number,
  amount: number,
  holdingMonths: number,
  /** 공제율 산정 근거(토지 출자 원조합원 표1·표2 선택/합산) — 있으면 산식 뒤에 덧붙인다 */
  rateBasis?: string,
  /** 인가 전 분과 인가 후 기존주택분을 상계한 기존건물분양도차익에 공제했는가 */
  netted = false,
): void {
  if (gain <= 0 && amount === 0) return; // 대상 부존재 분기 skip
  const years = Math.floor(holdingMonths / 12);
  const months = holdingMonths % 12;
  steps.push({
    label,
    formula: `${netted ? "기존건물분 양도차익(인가 전 분과 인가 후 기존주택분을 합한 금액)" : "양도차익"} ${gain.toLocaleString("ko-KR")} × ${Math.round(rate * 100)}% (보유 ${years}년 ${months}개월, ${REDEVELOPMENT.LTHD_PERIOD})${rateBasis ? ` — ${rateBasis}` : ""}`,
    amount,
    legalBasis: REDEVELOPMENT.LTHD_PERIOD,
  });
}
