/**
 * 재개발 §166 — **완공APT 청산금 수령분의 1세대1주택 비과세** (Step A.6 · L-12, 2026-09-28)
 *
 * `transfer-tax-redevelopment-transforms.ts`에서 분리했다(그 파일이 677줄이라 이 규칙을 얹으면
 * 700을 넘는다). 원본이 이 파일을 **재export** 한다(import 사이트 무변경).
 *
 * ## 법리 (국세청 회신 원문 실독 — 상수 주석에 원문)
 *
 * 청산금 수령분은 **종전주택 일부의 양도**다(법규재산2012-358 — `calcAptReceiveSettlementGain`).
 * 그 비과세는 신축주택 판정과 **따로** 내린다:
 *
 * | 축 | 기준 | 근거 |
 * |---|---|---|
 * | 1세대1주택(주택 수) | **청산금분 양도일(소유권이전 고시일 다음날) 현재** | `REDEVELOPMENT.REDEV_SETTLEMENT_ONE_HOUSE_RULING` · `…_SALE_DATE_RULING` |
 * | 보유기간 | 종전주택을 **조합에 제공한 때**까지(철거 전 사실상 주거용 사용 기간 합산) | 380 후단 · `exemptionEligibleAtApproval` 자기선언 |
 * | 고가주택 여부 | **권리가격**(§166④1호) > 청산금분 양도일의 기준금액 | `REDEVELOPMENT.REDEV_SETTLEMENT_HIGH_VALUE_RULING` |
 * | 고가면 | 청산금분 양도차익 × (권리가격 − 기준금액) ÷ 권리가격 (§160①) | 같은 해석 |
 *
 * 🔴 **신축주택의 안분 비율을 청산금분에 쓰지 않는다.** 종전에는 신축주택이 고가(§95③)면
 *    Step A.5가 청산금분까지 신축주택 비율로 줄였고, 이 규칙이 불성립해도 그 축소가 남았다
 *    (청산금분 자체 요건 미충족인데 신축주택 비율로 과세분이 줄어드는 과소과세). 호출부가
 *    수령 방향에서는 청산금 분기를 A.5에서 빼고(`applyHighValueAllocation` keepSettlement),
 *    여기서 **원래 값**을 받아 판정한다.
 */
import { resolveHighValueHouseThreshold } from "./one-house/threshold";
import { safeMultiplyThenDivide } from "./tax-utils";
import { applyFairMarketRatio } from "./tax-utils";
import { scaleLthdParts, zeroLthdParts } from "./transfer-tax-redevelopment-lthd";
import { settlementRightsValueBase } from "./transfer-tax-redevelopment-shared-ownership";
import type { TransferTaxInput, RedevelopmentResult } from "./types/transfer.types";
import type { RedevelopmentInfo } from "./types/transfer-redevelopment.types";

/** 청산금분 양도일 — 엔진 입력이 없으면 양도일(조문상 같은 신고 단위)로 본다. */
function settlementSaleDateOf(input: {
  transferDate: Date;
  redevelopment?: Pick<RedevelopmentInfo, "settlementSaleDate">;
}): Date {
  return input.redevelopment?.settlementSaleDate ?? input.transferDate;
}

/** 원조합원 완공APT 양도 + 청산금 **수령** 동시신고인가(수령액이 있고 청산금분 양도일을 안다). 단독신고는 청산금분 자체의 계산이라 대상이 아니다. */
function isAptSettlementSimultaneous(
  redev: Pick<RedevelopmentInfo, "subject" | "settlementDirection" | "settlementAmount" | "settlementSaleDate" | "receiveOnlyMode" | "isSuccessorMember">,
): boolean {
  return (
    redev.subject === "apt" &&
    redev.settlementDirection === "receive" &&
    redev.receiveOnlyMode !== true &&
    redev.isSuccessorMember !== true &&
    redev.settlementAmount > 0 &&
    redev.settlementSaleDate !== undefined
  );
}

/**
 * 동시신고에서 청산금분을 이 계산에서 **뺐는가**와 그 사유(빼지 않으면 undefined).
 *
 * - `other_year`: 청산금분 양도일(소유권이전 고시일 다음날 — 집행기준 98-162-14)이 신축주택 양도일과 **다른 해**다. 청산금분은 종전 부동산의
 *   분할양도(법규재산2012-358)라 그 양도일이 속한 해에 신고한다(2026-12-23 사용자 결정 — 같은 해면 합산 유지).
 * - `separate`: 같은 해지만 「청산금분을 빼고 신축주택분만 계산」을 골랐다(SR1225-33 · 사용자 결정 Q-17). 두 양도일의 다주택 중과 결론이
 *   갈리면 한 세율로 계산할 수 없어 청산금분을 단독신고로 따로 계산한다.
 */
export function aptSettlementExclusion(
  redev: Parameters<typeof isAptSettlementSimultaneous>[0] & Pick<RedevelopmentInfo, "settlementSeparate">,
  transferDate: Date,
): "other_year" | "separate" | undefined {
  if (!isAptSettlementSimultaneous(redev)) return undefined;
  if (redev.settlementSaleDate!.getUTCFullYear() !== transferDate.getUTCFullYear()) return "other_year";
  return redev.settlementSeparate === true ? "separate" : undefined;
}

/** 청산금분을 넣고 계산하는 동시신고인데 청산금분 양도일이 신축주택 양도일과 다른가(SR1225-33 — 확인 필요 고지 축) */
export function aptSettlementOnAnotherDay(
  redev: Parameters<typeof aptSettlementExclusion>[0],
  transferDate: Date,
): boolean {
  return (
    isAptSettlementSimultaneous(redev) &&
    aptSettlementExclusion(redev, transferDate) === undefined &&
    redev.settlementSaleDate!.getTime() !== transferDate.getTime()
  );
}

/**
 * 토지만 출자한 원조합원의 청산금 수령 **단독신고**인가(SR1225-34) — 청산금은 종전 토지의 양도라 주택의 양도(「소득세법」 §104⑦)가 아니다.
 * 준공일은 보지 않는다: 단독신고는 신축주택을 양도하지 않아 준공일이 필수가 아니다(`isLandContributedOriginalApt`는 준공일이 있어야 참이라 쓰지 않는다).
 */
export function isLandContributedReceiveOnly(input: {
  propertyType: string;
  redevelopment?: Pick<RedevelopmentInfo, "subject" | "isSuccessorMember" | "originalAssetType" | "receiveOnlyMode">;
}): boolean {
  const redev = input.redevelopment;
  return (
    input.propertyType === "redevelopment_apt" &&
    redev?.subject === "apt" &&
    redev.isSuccessorMember !== true &&
    redev.originalAssetType === "land" &&
    redev.receiveOnlyMode === true
  );
}

/** 청산금분 고가주택 기준금액 — **청산금분 양도일** 시점 값(6억·9억·12억). step 문구와 판정이 같은 값을 본다. */
export function settlementHighValueThreshold(
  input: Pick<TransferTaxInput, "transferDate" | "redevelopment">,
): number {
  return resolveHighValueHouseThreshold(settlementSaleDateOf(input));
}

/** 완공주택과 함께 청산금을 수령한 자산의 완공주택분 소득(통산 전 · 차손이면 음수). 청산금분의 차손은 완공주택의 차손이 아니라 부호를 그대로 두고 뺀다. 그 밖의 자산은 `undefined`. */
export function aptIncomeBesideSettlement(
  info: Pick<RedevelopmentInfo, "subject" | "settlementDirection"> | undefined,
  redev: Pick<RedevelopmentResult, "settlement" | "total"> | undefined,
): number | undefined {
  if (!redev || info?.subject !== "apt" || info.settlementDirection !== "receive") return undefined;
  const { settlement, total } = redev;
  return total.gain - total.lthd - (settlement.gain - settlement.lthd);
}

/**
 * 양도소득금액 중 청산금 **수령**분의 몫 — 종전 주택의 분할 양도라 완공주택의 소득이 아니다(납부한 청산금은 신축주택의 취득대가라 완공주택분이다).
 * 차감형 감면 · 통산으로 소득이 분기 합계와 다르면 비율로 나눈다(`nonHousingIncomeOf`와 같은 방식). 청산금분이 차손이면 이미 완공주택분과 통산돼 0이다.
 */
export function settlementPartIncome(
  info: Pick<RedevelopmentInfo, "subject" | "settlementDirection"> | undefined,
  redev: Pick<RedevelopmentResult, "settlement" | "total"> | undefined,
  income: number,
): number {
  if (!redev || info?.subject !== "apt" || info.settlementDirection !== "receive") return 0;
  const total = redev.total.taxableIncome;
  const part = Math.min(redev.settlement.gain - redev.settlement.lthd, total);
  if (part <= 0) return 0;
  return income === total ? part : safeMultiplyThenDivide(Math.max(0, income), part, total);
}

/** 같은 날인가 — 엔진 Date는 `YYYY-MM-DD` 문자열에서 온다(`lib/api/date-coerce.ts`)라 날짜 키로 비교한다. */
function sameDay(a: Date, b: Date): boolean {
  return a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

/**
 * 청산금분 양도일 현재 **1세대1주택(주택 수)** 인가 — `true`/`false`/`undefined`(판정 불가).
 *
 * 1. 자기선언 `oneHouseAtSettlementSale`이 있으면 그것.
 * 2. 없고 청산금분 양도일 = 이 신고의 양도일이면(단독신고는 ④가 양도일을 고시일 다음날로 맞춘다)
 *    세대 입력을 그 날의 사실로 쓴다. 호출부가 넘기는 `isOneHouseSingle`은 **표2·§154① 축**
 *    (실제 1주택 ∨ §155 의제 — `resolveRedevAptOneHouseTable2Axis`)이다: 「소득세법 시행령」 제154조제1항을
 *    적용받는 청산금분 비과세는 제155조제1항 의제의 적용을 받는다(부동산거래관리과-631, 2012.11.20.).
 * 3. 없고 두 날이 다르면 **판정 불가** — 세대 입력은 신축주택 양도일의 사실이라 청산금분
 *    양도일의 주택 수를 말해 주지 않는다. 비과세를 주지 않고 경고한다(「모르니까 준다」 금지 ·
 *    §89①4호 나목 미입력과 같은 처리).
 */
export function resolveOneHouseAtSettlementSale(
  input: {
    transferDate: Date;
    redevelopment?: Pick<RedevelopmentInfo, "oneHouseAtSettlementSale" | "settlementSaleDate">;
  },
  isOneHouseSingle: boolean,
): boolean | undefined {
  const declared = input.redevelopment?.oneHouseAtSettlementSale;
  if (declared !== undefined) return declared;
  return sameDay(settlementSaleDateOf(input), input.transferDate) ? isOneHouseSingle : undefined;
}

/** 판정 불가(3번) 경고 문구 — 결과 warnings로 나간다. */
export const SETTLEMENT_ONE_HOUSE_UNDETERMINED_WARNING =
  "청산금 수령분의 1세대1주택 비과세는 청산금분 양도일(소유권이전 고시일 다음날) 현재로 판정합니다" +
  "(부동산거래관리과-380 · 사전-2022-법규재산-1282). 그 날이 신축주택 양도일과 달라 세대 주택 수를 " +
  "확인할 수 없으므로 청산금분 비과세를 적용하지 않았습니다 — 그 날 현재 1세대1주택 여부를 선택하세요.";

/**
 * Step A.6 — 완공APT 청산금 **수령**분 비과세·고가 안분.
 *
 * 트리거 (AND):
 *   1. subject === "apt" · settlementDirection === "receive"
 *      (입주권의 `settlement` 분기는 §166①2호 **가목**(입주권 인가후 분)이지 청산금 수령분이 아니다 —
 *       종전에는 subject 가드가 없어 입주권 가목 양도차익이 이 비과세로 지워졌다.)
 *   2. exemptionEligibleAtApproval === true — 종전주택 보유(거주) 요건(조합 제공 시까지)
 *   3. 청산금분 양도일 현재 1세대1주택 (`resolveOneHouseAtSettlementSale`)
 *   ※ 단독신고(`receiveOnlyMode`)도 대상이다 — 380·1282·2705 모두 청산금 수령분 그 자체를 다룬다.
 *
 * 효과:
 *   · 권리가격 ≤ 기준금액(청산금분 양도일) → 청산금 분기 전액 비과세(마스킹) — `settlementExemptionApplied`
 *   · 권리가격 > 기준금액 → §160① 안분 — `settlementHighValueAllocation`
 *   · 불성립 → 입력 그대로(청산금분 전액 과세)
 */
export function applySettlementExemption(
  redev: RedevelopmentResult,
  redevInfo: NonNullable<TransferTaxInput["redevelopment"]>,
  input: Pick<TransferTaxInput, "transferDate" | "redevelopment">,
  isOneHouseSingle: boolean,
): RedevelopmentResult {
  if (
    redevInfo.subject !== "apt" ||
    redevInfo.settlementDirection !== "receive" ||
    redev.settlementOtherYearExcluded === true || // 다른 해이거나 따로 계산하는 청산금분은 이 계산에 없다
    redevInfo.exemptionEligibleAtApproval !== true ||
    resolveOneHouseAtSettlementSale(input, isOneHouseSingle) !== true
  ) {
    return redev;
  }

  const threshold = settlementHighValueThreshold(input);
  const s = redev.settlement;
  // 🔴 공유지분이면 비교·안분 모두 **물건 전체 권리가격**이다(#11) — 청산금분은 종전주택의 분할양도라 영 §156①(타인 소유부분 포함)·
  //    §160①이 바로 적용되고, 권리가격은 관리처분계획에 공유 물건 단위로 정해진다. 지분가로 재면 물건 전체가 12억을 넘어도
  //    지분가가 12억 이하로 읽혀 청산금분이 전액 비과세가 된다. 이 분기의 양도차익은 이미 지분분이라 비율만 곱한다.
  const rightsBase = settlementRightsValueBase(redevInfo);

  if (rightsBase > threshold) {
    // §160①1호 — 양도차익 × (양도가액 − 기준금액) ÷ 양도가액. 「양도가액」 자리에 권리가격(2705 질의2).
    // 양도차손도 같은 비율로 안분한다(2026-11-16 · V-5) — 비율은 부호와 무관하다(일반 경로 `calcOneHouseProration`·
    // 신축주택 분기 `applyHighValueAllocation`과 같음). 종전에는 손실을 안분하지 않아, 권리가격이 기준금액 이하면 손실 0(비과세)인데
    // 1원만 넘어도 손실 전액이 신축주택 양도차익을 지웠다(권리 15억 · 손실 −60,000,000 → 맞는 값 −12,000,000).
    // 음수는 절댓값을 안분해 부호를 붙인다(양수와 같은 방향으로 절사 — 신축주택 분기 `prorateBranchGains`의 0 방향 절사와 같다).
    if (s.gain === 0) return redev;
    const taxableGain =
      s.gain < 0
        ? -safeMultiplyThenDivide(-s.gain, rightsBase - threshold, rightsBase)
        : safeMultiplyThenDivide(s.gain, rightsBase - threshold, rightsBase);
    // §160①2호 — 형제 경로(`applyHighValueAllocation`)와 같이 안분 후 양도차익 × 그 분기 공제율. 차손이면 공제 0.
    const taxableLthd = taxableGain > 0 && s.lthdRate > 0 ? applyFairMarketRatio(taxableGain, s.lthdRate) : 0;
    const settlement = {
      ...s,
      gain: taxableGain,
      lthd: taxableLthd,
      gainBeforeAllocation: s.gain,
      nontaxableGain: s.gain - taxableGain,
      ...scaleLthdParts(s, taxableLthd),
    };
    const totalGain = redev.preApproval.gain + redev.postApprovalExistingHouse.gain + settlement.gain;
    const totalLthd = redev.preApproval.lthd + redev.postApprovalExistingHouse.lthd + settlement.lthd;
    return {
      ...redev,
      settlement,
      total: { gain: totalGain, lthd: totalLthd, taxableIncome: totalGain - totalLthd },
      settlementHighValueAllocation: {
        rightsValue: rightsBase,
        threshold,
        taxableRatio: (rightsBase - threshold) / rightsBase,
        gainBeforeAllocation: s.gain,
        taxableGain,
        nontaxableGain: s.gain - taxableGain,
      },
    };
  }

  const exemptedGain = s.gain;
  const exemptedLthd = s.lthd;
  const settlement = {
    ...s,
    // 신고서 「전체 양도차익 = 비과세 + 과세대상」 항등식이 이 값을 전체로 읽는다
    // (`FilingFormTableRedevRows` — 비과세 행은 `exemptedGain`). 종전에는 신축주택 안분(A.5)이
    // 우연히 채웠다 — 청산금분을 A.5에서 뺀 뒤로는 여기서 채운다.
    gainBeforeAllocation: s.gainBeforeAllocation ?? s.gain,
    gainAfterAllocation: s.gain,
    lthdAfterAllocation: s.lthd,
    gain: 0,
    lthd: 0,
    // 🔴 E3-05 — 분해 2필드도 함께 0으로(값이 있을 때만).
    ...zeroLthdParts(s),
  };
  const totalGain = redev.preApproval.gain + redev.postApprovalExistingHouse.gain;
  const totalLthd = redev.preApproval.lthd + redev.postApprovalExistingHouse.lthd;
  return {
    ...redev,
    // 3분기 trace 보존 — 종전 동작(결과 화면이 안분 후 값을 읽는다).
    preApproval: {
      ...redev.preApproval,
      gainAfterAllocation: redev.preApproval.gain,
      lthdAfterAllocation: redev.preApproval.lthd,
    },
    postApprovalExistingHouse: {
      ...redev.postApprovalExistingHouse,
      gainAfterAllocation: redev.postApprovalExistingHouse.gain,
      lthdAfterAllocation: redev.postApprovalExistingHouse.lthd,
    },
    settlement,
    total: { gain: totalGain, lthd: totalLthd, taxableIncome: totalGain - totalLthd },
    settlementExemptionApplied: true,
    exemptedGain,
    exemptedLthd,
  };
}
