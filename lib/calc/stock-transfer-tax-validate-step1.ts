/**
 * 주식 양도소득세 — Step 1 **국내주식 본체** Validation (800줄 정책 분리)
 *
 * `stock-transfer-tax-validate.ts`에서 `validateStep1`의 국내 본문을 추출했다.
 * 해외주식(`foreign_stock`)은 `-foreign.ts`, 국외전출세(`exit_tax`)는 `-exit.ts`가 갖는다 —
 * Step 2가 이미 `-step2.ts`로 같은 규약을 쓰고 있어 그것을 그대로 따랐다.
 *
 * 🔑 **호출 조건**: 본 파일은 `marketType`이 `foreign_stock`·`exit_tax`가 **아닐 때만** 불린다.
 *    종목명·시장 분류 같은 전 시장 공통 검증은 분리 전과 같이 디스패처가 먼저 수행한다.
 *
 * 🔑 작은 헬퍼(`parseF`·`parseI`·`isEmpty`)는 이 저장소의 분리 규약대로 **로컬 사본**이다
 *    (`-step2.ts`도 같다). 타입만 본 파일에서 가져온다 — 순환 import가 되지 않는 방향이다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { BONUS_UNTAXED_BLOCK_MESSAGE } from "./stock-acquisition-cause";
import { effectiveSingleAcquisitionCause } from "./stock-acquisition-cause";
import { toEngineAcquisitionCause } from "./stock-acquisition-cause";
import { isSection94_4Form } from "./stock-transfer-section94-4-form";
import { isCarryoverExcludedBy94_2Form } from "./stock-transfer-section94-4-form";
import { isPreDeemedLotBeforePpiSeries, PRE_DEEMED_LOT_BEFORE_PPI_MESSAGE } from "@/lib/tax-engine/stock-transfer/stock-pre-deemed-acquisition";
import {
  judgeBlockShareholderGate,
  BLOCK_SHAREHOLDER_REQUIREMENT_LABEL,
} from "@/lib/tax-engine/stock-transfer/block-shareholder-gate";
import { isKotcExclusionForm } from "./stock-kotc-exclusion-form";
import { requiresAggregatedHolding } from "@/lib/tax-engine/stock-transfer/aggregated-holding-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  missingAcquisitionCauseKeys,
  missingLotCauseKeys,
  lotCauseMessage,
  misorderedCauseDate,
  DONOR_CONVERSION_STD_PRICE_REQUIRED_MESSAGE,
} from "./stock-transfer-required-inputs";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { earliestSaleDate } from "@/lib/calc/stock-effective-transfer-date";
import { isBlockShareholderCrossingDateMissing } from "@/lib/calc/stock-effective-transfer-date";
import { BLOCK_SHAREHOLDER_CROSSING_DATE_REQUIRED } from "@/lib/calc/stock-effective-transfer-date";
import { BLOCK_SHAREHOLDER_CROSSING_GATE_FAILED } from "@/lib/tax-engine/stock-transfer/block-shareholder-gate";
import { validateStockFamilyBusinessLots } from "./stock-transfer-tax-validate-family-business";
import { validateSplitAcquisitionLots } from "./stock-transfer-tax-validate-split-acq";
import { checkHeldSharesForm } from "./stock-held-shares-check";
import { capitalAdjustmentRowErrors } from "./stock-capital-adjustment-check";
import { hasUnknownSaleAllocation } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { UNKNOWN_SALE_ALLOCATION_MESSAGE } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { invalidAllocationMessages } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { splitOverAllocationMessage } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { splitShortfallMessage } from "@/lib/tax-engine/stock-transfer/lot-held-shares";
import { isSplitLotsMode } from "./stock-transfer-input-mode";
import { isSplitAcqLotOn } from "./stock-split-acquisition-form";
import { judgeSplitSalePeriods, splitSalePeriodMessage, splitSalePeriodFacts } from "./stock-split-sale-period-gate";

function parseF(s: string): number {
  const n = parseFloat(s.replace(/,/g, ""));
  return isNaN(n) ? 0 : n;
}

function parseI(s: string): number {
  const n = parseInt(s.replace(/,/g, ""), 10);
  return isNaN(n) ? 0 : n;
}

function isEmpty(s: string | undefined): boolean {
  return !s || s.trim() === "";
}

const KOTC_COMBINED_RATIO_REQUIRED_MESSAGE =
  "K-OTC 과세 제외 판정에 합산 지분율이 필요합니다 (영 §157③). 합산할 사람이 없으면 본인 값을 입력하세요";
const KOTC_COMBINED_CAP_REQUIRED_MESSAGE =
  "K-OTC 과세 제외 판정에 합산 시가총액이 필요합니다 (영 §157③). 합산할 사람이 없으면 본인 값을 입력하세요";
const AGGREGATED_RATIO_REQUIRED_MESSAGE =
  "비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 지분율(본인 포함)을 입력하세요.";
const AGGREGATED_CAP_REQUIRED_MESSAGE =
  "비상장·2022.12.31. 이전 상장 양도는 특수관계인을 합산해 판정합니다. 합산 시가총액(본인 포함)을 입력하세요.";

/**
 * 분할 모드 시계열 검증 — **매도일 현재 보유하지 않은 주식은 그 매도의 원가가 될 수 없다**.
 *
 * 종전에는 총수량만 봤다(`totalTrn > totalAcq`). 그래서 매도일보다 **나중에** 취득한 lot이
 * 소진돼 보유일수가 음수가 되고, `isShortTerm`이 참이 되어 세율까지 갈리는데 경고조차 없었다.
 * 단건 모드는 이미 「양도일이 취득일보다 이전」을 막고 있어 두 모드가 갈려 있었다.
 * 형제 경로(부동산 `transfer-tax-validate-asset.ts`)도 같은 규칙을 갖고 있다.
 *
 * 두 검사로 나눈 이유 — **자본조정(무상증자) 때문이다**:
 *  · 존재 검사는 희석과 무관하므로 **항상** 건다(그 매도 이전에 취득한 lot이 아예 없다).
 *  · 누적 수량 검사는 매수 수량이 희석 **전** 단위라 무상증자 시 정당하게 초과할 수 있어
 *    기존 총수량 검사와 같은 기준으로 면제한다(엔진 `allocateLots`의 경고가 백스톱).
 */
export function pushLotTimelineErrors(
  form: StockTransferFormData,
  errors: StockValidationError[],
): void {
  const buys = (form.acquisitionLots || [])
    .filter((l) => !isEmpty(l.acquisitionDate) && parseI(l.shareCount) > 0)
    .map((l) => ({ time: new Date(l.acquisitionDate).getTime(), shares: parseI(l.shareCount) }));
  // 일자별 다건(매수 다건 · 매도 단건)은 폼-전역 양도일 1건뿐이다 — 분할에서 남은 매도 행은 읽지 않는다.
  const isSynthSingleSale = !isSplitLotsMode(form);
  const saleForms = !isSynthSingleSale
    ? (form.transferLots || []).map((l) => ({ date: l.transferDate, shareCount: l.shareCount }))
    : [{ date: form.transferDate, shareCount: form.shareCount }];
  const sales = saleForms
    .map((l, i) => ({
      index: i,
      time: isEmpty(l.date) ? NaN : new Date(l.date).getTime(),
      shares: parseI(l.shareCount),
    }))
    .filter((s) => Number.isFinite(s.time) && s.shares > 0);
  if (buys.length === 0 || sales.length === 0) return;

  const hasCapitalAdj = !!(form.capitalAdjustments && form.capitalAdjustments.length > 0);
  let cumulativeSold = 0;
  for (const sale of [...sales].sort((a, b) => a.time - b.time)) {
    const availableShares = buys
      .filter((b) => b.time <= sale.time)
      .reduce((s, b) => s + b.shares, 0);
    cumulativeSold += sale.shares;
    const label = isSynthSingleSale ? "양도일" : `매도 lot #${sale.index + 1}`;
    if (availableShares === 0) {
      errors.push({
        field: isSynthSingleSale ? "transferDate" : `transferLots[${sale.index}].transferDate`,
        message: `${label}: 이 양도일 이전에 취득한 매수 lot이 없습니다. 일자를 확인하세요`,
        severity: "error",
      });
      continue;
    }
    if (!hasCapitalAdj && cumulativeSold > availableShares) {
      errors.push({
        field: isSynthSingleSale ? "shareCount" : `transferLots[${sale.index}].shareCount`,
        message: `${label}: 이 양도일까지 누적 매도(${cumulativeSold})가 그 시점 보유 수량(${availableShares})을 초과합니다. 매도일 이후 취득한 주식은 그 매도의 취득원가가 될 수 없습니다`,
        severity: "error",
      });
    }
  }
}

/** Step 1 국내주식 본체 — 대주주·기타자산·취득원인·일자·수량·lot 시계열. */
export function validateStep1Domestic(form: StockTransferFormData): StockValidationError[] {
  const errors: StockValidationError[] = [];

  // 기타자산: 과점주주 or 부동산과다보유 최소 1개 필수
  if (form.marketType === "other_asset") {
    if (!form.isQualifyingBlockShareholder && !form.isHeavyRealEstateForRate) {
      errors.push({
        field: "otherAsset",
        message: "기타자산은 §94①4 다목(과점주주) 또는 라목(부동산과다보유법인) 중 하나 이상 해당해야 합니다",
        severity: "error",
      });
    }
  }

  // 대주주 판정 기준일 — 판정 대상 시장에서 필수 (시행령 §157①·§167의8①2호 "직전 사업연도 종료일 현재")
  // FieldCard는 이미 required로 표시하고 있었으나 검증이 없어 표시/검증이 어긋나 있었다.
  // 미입력을 통과시키면 API가 오늘 날짜로 채워 과거 양도 건에 현재 임계를 적용한다.
  if (
    form.marketType === "kospi" ||
    form.marketType === "kosdaq" ||
    form.marketType === "konex" ||
    form.marketType === "unlisted"
  ) {
    if (isEmpty(form.priorYearEndDate)) {
      errors.push({
        field: "priorYearEndDate",
        message: "대주주 판정 기준일(직전 사업연도 종료일)을 입력하세요 (시행령 §157①·§167의8①2호)",
        severity: "error",
      });
    }
  }

  // 대주주 판정 — 지분·시총 최소 1개 입력 필요
  if (form.isMajorShareholder) {
    const hasAny =
      parseF(form.selfShareRatio) > 0 ||
      parseI(form.selfMarketCap) > 0 ||
      parseF(form.combinedShareRatio) > 0 ||
      parseI(form.combinedMarketCap) > 0;
    if (!hasAny) {
      errors.push({
        field: "majorShareholder",
        message: "대주주인 경우 지분율 또는 시가총액을 1개 이상 입력하세요 (시행령 §157)",
        severity: "error",
      });
    }
  }

  // F-15·F-16 (2026-05-19) — 대차/사모펀드 자동 가산 입력 검증 (비음수 정수)
  const lentRaw = form.lentSharesCount?.trim();
  if (lentRaw && lentRaw !== "" && lentRaw !== "0") {
    const lent = parseI(form.lentSharesCount);
    if (!Number.isFinite(lent) || lent < 0) {
      errors.push({
        field: "lentSharesCount",
        message: "대차주식 수는 0 이상 정수여야 합니다 (시행령 §157 2013.2.15.~)",
        severity: "error",
      });
    }
  }
  const pefRaw = form.pefIndirectSharesCount?.trim();
  if (pefRaw && pefRaw !== "" && pefRaw !== "0") {
    const pef = parseI(form.pefIndirectSharesCount);
    if (!Number.isFinite(pef) || pef < 0) {
      errors.push({
        field: "pefIndirectSharesCount",
        message: "사모펀드 간접소유 주식 수는 0 이상 정수여야 합니다 (시행령 §157 2013.2.15.~)",
        severity: "error",
      });
    }
  }

  // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 검증
  // basis 가 default 가 아니면 override 일자 필수
  if (form.judgmentBasis && form.judgmentBasis !== "default") {
    if (!form.judgmentDateOverride || !/^\d{4}-\d{2}-\d{2}$/.test(form.judgmentDateOverride)) {
      errors.push({
        field: "judgmentDateOverride",
        message:
          "특수 판정 사유(합병/분할/신설법인)를 선택한 경우 기준일자가 필요합니다 " +
          "(합병등기일·분할등기일·설립등기일 등)",
        severity: "error",
      });
    }
  }
  // override 일자만 입력하고 basis 가 default 이면 효과 없음 — 경고
  if (form.judgmentDateOverride && (!form.judgmentBasis || form.judgmentBasis === "default")) {
    errors.push({
      field: "judgmentBasis",
      message: "판정 기준일을 직접 지정하려면 사유(합병/분할/신설법인)를 선택하세요",
      severity: "warning",
    });
  }

  // 분할 매수·분할 양도 모드 분기 (Plan v2.2) — 폼-전역 acquisitionDate/transferDate는 single 한정
  const lotsMode = form.lotsMode || "single";

  if (lotsMode === "single") {
    // 취득일 필수
    if (isEmpty(form.acquisitionDate)) {
      errors.push({ field: "acquisitionDate", message: "취득일을 입력하세요", severity: "error" });
    }
    // 양도일 필수
    if (isEmpty(form.transferDate)) {
      errors.push({ field: "transferDate", message: "양도일을 입력하세요", severity: "error" });
    }
    // 양도일 < 취득일 — 음수 보유기간
    if (!isEmpty(form.acquisitionDate) && !isEmpty(form.transferDate)) {
      const acqDate = new Date(form.acquisitionDate);
      const trnDate = new Date(form.transferDate);
      if (trnDate < acqDate) {
        errors.push({
          field: "transferDate",
          message: "양도일이 취득일보다 이전입니다. 일자를 확인하세요",
          severity: "error",
        });
      }
    }
  }

  // 주식수 필수 검증 — single 모드 한정 (split 모드는 lot 배열로 대체)
  if (lotsMode === "single") {
    if (isEmpty(form.shareCount) || parseI(form.shareCount) <= 0) {
      errors.push({ field: "shareCount", message: "양도 주식수를 입력하세요", severity: "error" });
    }
  } else {
    // split 모드 검증
    if (!form.acquisitionLots || form.acquisitionLots.length === 0) {
      errors.push({ field: "acquisitionLots", message: "매수 lot을 1행 이상 입력하세요", severity: "error" });
    }
    if (!form.transferLots || form.transferLots.length === 0) {
      errors.push({ field: "transferLots", message: "매도 lot을 1행 이상 입력하세요", severity: "error" });
    }
    // lot별 검증
    (form.acquisitionLots || []).forEach((lot, i) => {
      if (isEmpty(lot.acquisitionDate)) {
        errors.push({ field: `acquisitionLots[${i}].acquisitionDate`, message: `매수 lot #${i + 1}의 취득일을 입력하세요`, severity: "error" });
      }
      if (parseI(lot.shareCount) <= 0) {
        errors.push({ field: `acquisitionLots[${i}].shareCount`, message: `매수 lot #${i + 1}의 주식수는 0보다 커야 합니다`, severity: "error" });
      }
      // 분할 취득(영 §163①5호) lot은 폼 단가 칸이 아니라 산출값을 본다 — `validateSplitAcquisitionLots`
      if (!isSplitAcqLotOn(form, lot) && parseI(lot.perShareAcquisitionPrice) <= 0) {
        errors.push({ field: `acquisitionLots[${i}].perShareAcquisitionPrice`, message: `매수 lot #${i + 1}의 1주당 단가는 0보다 커야 합니다 (C-22)`, severity: "error" });
      }
      /**
       * 취득원인 보조 입력 — ⑫ lot 루프·step2 일자별 다건과 **공용 술어**.
       * - 상속 피상속인 취득일(§104②1) · 합병 종전 취득일(§104②3) · 이월과세 증여자 취득일(§104②2)
       * - §97의2① 본문 관계 — 미선택이면 엔진이 「배제하지 않음」으로 흘려보낸다(단건과 같은 규약)
       * - ①3호 증여세는 **산출세액과 과세가액이 짝**이다 — 영 §163의2②가 둘의 비율로 안분하므로
       *   한쪽만 있으면 계산되지 않고 조용히 0이 된다. 분자는 엔진이 lot에서 구한다.
       */
      // 의제배당 비과세 무상주는 매수 건이 아니다 — 자본조정 비율로 입력(⑫는 enum 에서 거부)
      if (lot.acquisitionCause === "bonus_untaxed") {
        errors.push({ field: `acquisitionLots[${i}].acquisitionCause`, message: `매수 lot #${i + 1}: ${BONUS_UNTAXED_BLOCK_MESSAGE}`, severity: "error" });
      }
      // 의제취득일 전 매수 lot 의 ②(영 §176의2④2호)는 PPI 계열(1965.01~) 밖이면 산정할 수 없다 — ⑫·엔진과 공용 술어
      if (isPreDeemedLotBeforePpiSeries({ acquisitionCause: toEngineAcquisitionCause(lot.acquisitionCause), acquisitionDate: lot.acquisitionDate }, form.marketType, isSection94_4Form(form))) {
        errors.push({ field: `acquisitionLots[${i}].acquisitionDate`, message: `매수 lot #${i + 1}: ${PRE_DEEMED_LOT_BEFORE_PPI_MESSAGE}`, severity: "error" });
      }
      // §94② 제4호 자산은 §97의2① 대상이 아니라 증여자 칸이 없다 — 필수·경고를 걸지 않는다(④·⑫와 같은 술어)
      const donorInputCause = lot.acquisitionCause === "carryover_gift" && isCarryoverExcludedBy94_2Form(form) ? "purchase" : lot.acquisitionCause;
      for (const key of missingLotCauseKeys(
        donorInputCause,
        (k) => !isEmpty(lot[k]),
        (k) => parseI(lot[k] ?? "") > 0,
      )) {
        errors.push({ field: `acquisitionLots[${i}].${key}`, message: lotCauseMessage(key, i), severity: "error" });
      }
      const late = misorderedCauseDate(donorInputCause, lot);
      if (late) {
        errors.push({ field: `acquisitionLots[${i}].${late.key}`, message: `매수 lot #${i + 1}: ${late.message}`, severity: "error" });
      }
      // 승계 효과가 0이면 ②3호로 배제된다 — 차단이 아니라 경고다.
      if (donorInputCause === "carryover_gift" && isEmpty(lot.donorAcquisitionPrice)) {
        errors.push({ field: `acquisitionLots[${i}].donorAcquisitionPrice`, message: `매수 lot #${i + 1} (이월과세): 증여자 취득가액이 없으면 취득가액이 승계되지 않습니다 (§97의2①1호)`, severity: "warning" });
      }
    });
    (form.transferLots || []).forEach((lot, i) => {
      if (isEmpty(lot.transferDate)) {
        errors.push({ field: `transferLots[${i}].transferDate`, message: `매도 lot #${i + 1}의 양도일을 입력하세요`, severity: "error" });
      }
      if (parseI(lot.shareCount) <= 0) {
        errors.push({ field: `transferLots[${i}].shareCount`, message: `매도 lot #${i + 1}의 주식수는 0보다 커야 합니다`, severity: "error" });
      }
      if (parseI(lot.perShareTransferPrice) <= 0) {
        errors.push({ field: `transferLots[${i}].perShareTransferPrice`, message: `매도 lot #${i + 1}의 1주당 단가는 0보다 커야 합니다 (C-23)`, severity: "error" });
      }
    });
    // §97의2④ 가업상속 lot — 술어를 통과한 상속 lot만(일자별 다건은 같은 검사를 Step2가 부른다)
    errors.push(...validateStockFamilyBusinessLots(form));
    // 분할로 취득한 주식의 1주당 취득원가(영 §163①5호) lot — 술어를 통과한 합병·분할 lot만(일자별 다건은 같은 검사를 Step2가 부른다)
    errors.push(...validateSplitAcquisitionLots(form));
    // 매도 건이 한 계산에 담길 수 없는 기간에 걸쳤는가 — 연도·대주주 기준 변경일은 이 칸에서 고친다
    //   (예정신고 기간은 신고 유형으로도 풀리므로 Step3 — ⑫와 같은 leaf)
    //   그래서 §105①의 호를 넘기지 않는다(예정신고 기간 축이 나오지 않는다)
    //   과점주주(다목)의 50% 도달일이 비었으면 보지 않는다 — 그 날을 알아야 어느 해의 양도인지 정해진다
    const periods = isBlockShareholderCrossingDateMissing(form) ? [] : judgeSplitSalePeriods(splitSalePeriodFacts(form, undefined));
    for (const v of periods) {
      errors.push({ field: "transferLots", message: splitSalePeriodMessage(v), severity: "error" });
    }
    // 자본조정 행이 덜 차면 아래 수량 검사도 그 행을 빼고 센다 — 원인을 먼저 알린다
    (form.capitalAdjustments || []).forEach((adj, i) => errors.push(...capitalAdjustmentRowErrors(adj, i)));
    // 매도 ≤ 매수 — 자본조정이 있으면 증자분까지 파는 것이 정상이라 날짜별 보유 수량(엔진과 같은 커서)으로 본다
    const totalAcq = (form.acquisitionLots || []).reduce((s, l) => s + parseI(l.shareCount), 0);
    const totalTrn = (form.transferLots || []).reduce((s, l) => s + parseI(l.shareCount), 0);
    const check = checkHeldSharesForm(form);
    const held = (form.capitalAdjustments || []).length > 0 ? check : undefined;
    if (held) {
      const first = held.shortfalls[0];
      if (first) {
        errors.push({ field: "transferLots", message: splitShortfallMessage(totalTrn, first), severity: "error" });
      }
    } else if (totalTrn > totalAcq) {
      errors.push({ field: "transferLots", message: `총 매도 수량(${totalTrn})이 총 매수 수량(${totalAcq})을 초과합니다`, severity: "error" });
    }
    // specific 매칭 검증
    const costMethod = form.costAllocationMethod || "fifo";
    if (costMethod === "specific") {
      // 수량이 빈 배정은 ④가 싣지 않는다
      const allocated = (form.specificMatchings || []).filter((m) => parseI(m.shareCount) > 0);
      if (hasUnknownSaleAllocation(allocated, form.transferLots || [])) {
        errors.push({ field: "specificMatchings", message: UNKNOWN_SALE_ALLOCATION_MESSAGE, severity: "error" });
      }
      (form.transferLots || []).forEach((trn, i) => {
        const matchedSum = (form.specificMatchings || [])
          .filter((m) => m.transferLotId === trn.id)
          .reduce((s, m) => s + parseI(m.shareCount), 0);
        if (matchedSum !== parseI(trn.shareCount)) {
          errors.push({
            field: `specificMatchings`,
            message: `매도 lot #${i + 1}의 매칭 합계(${matchedSum})가 매도 수량(${trn.shareCount})과 다릅니다 (C-20)`,
            severity: "error",
          });
        }
      });
      // 매도일 뒤에 취득했거나 목록에 없는 매수 건 — 그 배정은 매칭에서 빠져 양도가액 일부만 과세된다
      for (const message of invalidAllocationMessages(check.invalidAllocations, form.acquisitionLots || [], true)) {
        errors.push({ field: "specificMatchings", message, severity: "error" });
      }
      // 자본조정이 있으면 배정 수량은 매도 시점 주식수다 — 그 시점 잔여와 매도 건별로 대조한다
      for (const over of held?.overAllocations ?? []) {
        const i = (form.acquisitionLots || []).findIndex((l) => l.id === over.acquisitionLotId);
        errors.push({ field: "specificMatchings", message: splitOverAllocationMessage(i, over), severity: "error" });
      }
      (held ? [] : form.acquisitionLots || []).forEach((acq, i) => {
        const matchedSum = (form.specificMatchings || [])
          .filter((m) => m.acquisitionLotId === acq.id)
          .reduce((s, m) => s + parseI(m.shareCount), 0);
        if (matchedSum > parseI(acq.shareCount)) {
          errors.push({
            field: `specificMatchings`,
            message: `매수 lot #${i + 1}에 매칭된 합계(${matchedSum})가 lot 수량(${acq.shareCount})을 초과합니다 (C-20b)`,
            severity: "error",
          });
        }
      });
    }
  }

  // 매수 lot 시계열 — 분할만. 일자별 다건은 매수 건 칸이 2단계에 있어 `validateStep2`가 부른다
  if (isSplitLotsMode(form)) pushLotTimelineErrors(form, errors);

  // 발행주식총수 필수
  if (isEmpty(form.totalIssuedShares) || parseI(form.totalIssuedShares) <= 0) {
    errors.push({ field: "totalIssuedShares", message: "발행주식 총수를 입력하세요", severity: "error" });
  }

  // 지분율 입력 모드 — shares 모드 시 분자 필수 + 분자 ≤ 분모 (3중 패턴: mode || "direct")
  const selfMode = form.selfShareRatioMode || "direct";
  if (selfMode === "shares") {
    if (isEmpty(form.selfOwnedShares) || parseI(form.selfOwnedShares) < 0) {
      errors.push({
        field: "selfOwnedShares",
        message: "본인 보유 주식수를 입력하세요",
        severity: "error",
      });
    } else if (
      !isEmpty(form.totalIssuedShares) &&
      parseI(form.selfOwnedShares) > parseI(form.totalIssuedShares)
    ) {
      errors.push({
        field: "selfOwnedShares",
        message: "본인 보유 주식수가 총 발행주식수를 초과합니다",
        severity: "error",
      });
    }
  }
  const combinedMode = form.combinedShareRatioMode || "direct";
  /*
    K-OTC 중소·중견 과세 제외(§94①3 나목 단서)는 영 §157③ — 최대주주가 아니어도 합산 지분율·시가총액으로 본다.
    0은 입력값이고 빈칸만 막는다(빈칸은 ④가 0으로 보내 «대주주 아님»으로 조용히 통과한다 — ST-01).
  */
  /*
    ST-03 — 비상장·2022.12.31. 이전 상장은 최대주주가 아니어도 합산해 대주주를 판정하므로 토글 없이 묻는다(0 허용).
    제4호(기타자산) 주식은 대주주 판정을 쓰지 않아 묻지 않는다.
  */
  const kotcContext = isKotcExclusionForm(form);
  const aggregationRequired =
    requiresAggregatedHolding(form.marketType, toOptionalDate(effectiveTransferDate(form))) && !isSection94_4Form(form);
  const combinedRequired = kotcContext || aggregationRequired;
  if (combinedRequired) {
    if (combinedMode === "direct" && isEmpty(form.combinedShareRatio)) {
      errors.push({
        field: "combinedShareRatio",
        message: kotcContext ? KOTC_COMBINED_RATIO_REQUIRED_MESSAGE : AGGREGATED_RATIO_REQUIRED_MESSAGE,
        severity: "error",
      });
    }
    if (isEmpty(form.combinedMarketCap)) {
      errors.push({
        field: "combinedMarketCap",
        message: kotcContext ? KOTC_COMBINED_CAP_REQUIRED_MESSAGE : AGGREGATED_CAP_REQUIRED_MESSAGE,
        severity: "error",
      });
    }
  }
  if ((form.isLargestShareholderGroup || combinedRequired) && combinedMode === "shares") {
    if (isEmpty(form.combinedOwnedShares) || parseI(form.combinedOwnedShares) < 0) {
      errors.push({
        field: "combinedOwnedShares",
        message: "본인+특수관계인 합산 보유 주식수를 입력하세요",
        severity: "error",
      });
    } else if (
      !isEmpty(form.totalIssuedShares) &&
      parseI(form.combinedOwnedShares) > parseI(form.totalIssuedShares)
    ) {
      errors.push({
        field: "combinedOwnedShares",
        message: "합산 보유 주식수가 총 발행주식수를 초과합니다",
        severity: "error",
      });
    }
  }

  // 취득원인 보조 일자 검증 (3중 패턴: acquisitionCause || "purchase").
  // 분할 모드는 단건 원인·보조 칸이 화면에 없다(lot 원인이 정본) → 「매매」로 파생해 화면 밖 칸으로 막지 않는다.
  const acquisitionCause = effectiveSingleAcquisitionCause(form);
  // 의제배당 비과세 무상주는 취득 건이 아니다 — 원주로 입력하고 자본조정 비율로 반영(⑫는 enum 에서 거부)
  if (acquisitionCause === "bonus_untaxed") {
    errors.push({ field: "acquisitionCause", message: BONUS_UNTAXED_BLOCK_MESSAGE, severity: "error" });
  }
  /**
   * 필수 키 집합은 ⑫(`stock-transfer-tax-refines.ts`)와 **공용 술어**다 — 한쪽만 고치면
   * 「UI 통과 → API 400」 또는 「API 200 + 조용한 세율·필요경비 변경」이 된다.
   * - §97의2① **본문 요건**(관계)은 필수다 — 배우자·직계존비속이 아니면 애초에 대상이 아니고,
   *   사망 여부에 따라 적용이 갈린다. 미선택이면 엔진이 「배제하지 않음」으로 흘려보내므로
   *   여기서 막지 않으면 사용자가 모른 채 적용받는다.
   * - 증여세 산출세액을 넣었으면 영 §163의2② 안분 분자·분모가 함께 있어야 계산된다.
   */
  // §94② 제4호 자산의 이월과세는 증여자 칸이 화면에 없다 — 보조 입력을 「매매」로 읽는다(④·⑫와 같은 술어)
  const donorInputCause =
    acquisitionCause === "carryover_gift" && isCarryoverExcludedBy94_2Form(form) ? "purchase" : acquisitionCause;
  const missingCause = missingAcquisitionCauseKeys(donorInputCause, (k) => !isEmpty(form[k]));
  const lateCauseDate = misorderedCauseDate(donorInputCause, form);
  if (lateCauseDate) errors.push({ field: lateCauseDate.key, message: lateCauseDate.message, severity: "error" });
  if (missingCause.includes("decedentAcquisitionDate")) {
    errors.push({
      field: "decedentAcquisitionDate",
      message: "상속의 경우 피상속인 취득일을 입력하세요 (§104②1 — 단기 30% 기산점)",
      severity: "error",
    });
  }
  if (donorInputCause === "carryover_gift") {
    if (missingCause.includes("donorAcquisitionDate")) {
      errors.push({
        field: "donorAcquisitionDate",
        message: "이월과세(증여)의 경우 증여자 취득일을 입력하세요 (§104②2 — 단기 30% 기산점)",
        severity: "error",
      });
    }
    if (missingCause.includes("donorRelation")) {
      errors.push({
        field: "donorRelation",
        message: "이월과세(증여)의 경우 증여자와의 관계를 선택하세요 (§97의2① 본문)",
        severity: "error",
      });
    }
    /**
     * ⚠️ **취득가액·증여세는 필수가 아니다** — 증여자 실지거래가액을 확인할 수 없으면
     * §97①1호 **나목**(환산)으로 가고, 증여세가 없을 수도 있다. API zod도 전부 optional이라
     * 두 계층 기준이 같다(⑧⑩ 정합 — 한쪽만 조이면 「UI 통과 → API 400」이 된다).
     *
     * 다만 **둘 다 비면 승계 효과가 0**이라 §97의2②3호로 배제되는 것이 보통이다.
     * 그 사실은 결과 카드가 알린다(사전 차단하지 않는다 — 법 근거 없이 입력을 막지 않는다).
     */
    /**
     * 증여자 취득가액 **산정 방식**별 입력(§97의2①1호 → §97①1호 가목/나목) — 2026-10-03 방식 축 신설.
     * 비어 있으면 **경고**만 한다(승계 효과가 줄 뿐 계산은 성립한다). 환산의 분자만 오류다(Q-8).
     */
    const donorMethod = form.donorAcquisitionMethod || "actual";
    if (donorMethod === "actual" && isEmpty(form.donorAcquisitionPrice)) {
      errors.push({
        field: "donorAcquisitionPrice",
        message:
          "증여자 취득가액(1주당)을 입력하세요 — 확인할 수 없으면 산정 방식을 매매사례가액·환산취득가로 " +
          "바꾸세요 (§97의2①1호 · §97①1호 — 없으면 취득가액이 승계되지 않아 이월과세가 배제되는 것이 보통입니다)",
        severity: "warning",
      });
    }
    if (donorMethod === "sale_case") {
      // 영 §176의2③1호 본문 괄호 — 주권상장법인 주식등은 매매사례가액 대상이 아니다(수증자 측과 같은 게이트).
      if (["kospi", "kosdaq", "konex"].includes(form.marketType)) {
        errors.push({
          field: "donorAcquisitionMethod",
          message: "상장주식은 매매사례가액을 쓸 수 없습니다 (소득세법 시행령 §176의2③1호 — 주권상장법인 주식등 제외)",
          severity: "error",
        });
      }
      if (isEmpty(form.donorAcquisitionMarketSamplePrice)) {
        errors.push({
          field: "donorAcquisitionMarketSamplePrice",
          message:
            "증여자 취득일 전후 3개월 이내 매매사례가액(1주당)을 입력하세요 (소득세법 시행령 §176의2③1호 — " +
            "없으면 취득가액이 승계되지 않습니다)",
          severity: "warning",
        });
      }
    }
    if (donorMethod === "sale_case" && isEmpty(form.donorAcquisitionStdPrice)) {
      errors.push({
        field: "donorAcquisitionStdPrice",
        message:
          "증여자 취득 당시 기준시가(1주당)를 입력하세요 — 개산공제(소득세법 시행령 §163⑥4) 기준이며 없으면 개산공제를 적용하지 않습니다",
        severity: "warning",
      });
    }
    // 분자가 없으면 취득가액을 정할 수 없어 이월과세가 조용히 빠진다 — 오류로 막는다(결정 Q-8, ⑫와 같은 조건)
    if (donorMethod === "estimated" && parseI(form.donorAcquisitionStdPrice) <= 0) {
      errors.push({ field: "donorAcquisitionStdPrice", message: DONOR_CONVERSION_STD_PRICE_REQUIRED_MESSAGE, severity: "error" });
    }
    // 영 §163의2② 안분 — 증여세를 넣었으면 분자·분모가 함께 있어야 계산된다.
    if (missingCause.includes("transferredAssetValue") || missingCause.includes("giftTaxableValue")) {
      errors.push({
        field: "giftTaxableValue",
        message:
          "증여세 산출세액을 입력했다면 양도한 해당 자산가액과 증여세 과세가액도 입력하세요 " +
          "(영 §163의2② 안분 분자·분모)",
        severity: "error",
      });
    }
  }
  if (missingCause.includes("preMergerAcquisitionDate")) {
    errors.push({
      field: "preMergerAcquisitionDate",
      message: "합병·분할의 경우 종전 주식 취득일을 입력하세요 (§104②3)",
      severity: "error",
    });
  }

  // 3년 누적 양도 비율 > 100 금지 (UI는 % 단위, "100" = 100%)
  const cumRatio = parseF(form.cumulativeTransferRatio);
  if (form.cumulativeTransferRatio && cumRatio > 100) {
    errors.push({
      field: "cumulativeTransferRatio",
      message: "3년 누적 양도 비율은 100%를 초과할 수 없습니다",
      severity: "error",
    });
  }

  // ── §94①4 다목 요건 4칸 (영 §158①②) — ⑫ Zod 와 3중 패턴 ──────────────
  //
  // 🔑 **미입력은 차단한다.** 다목 토글 ON 은 적극적 선언이므로 요건 수치를 요구한다.
  //    (형제 `nblRatioOfCorpAssets` 는 «미입력 = 미해당» — 그쪽은 적용이 **불리**해서다.)
  if (form.isQualifyingBlockShareholder) {
    const ratioFields: Array<[keyof StockTransferFormData, string]> = [
      ["blockShareholderRealEstateRatio", "법인 자산총액 중 부동산등 비율"],
      ["blockShareholderOwnershipRatio", "과점주주 소유비율"],
      ["cumulativeTransferRatio", "소급 3년 누적 양도비율"],
    ];
    for (const [key, label] of ratioFields) {
      const raw = form[key];
      if (isEmpty(typeof raw === "string" ? raw : "")) {
        errors.push({
          field: key as string,
          message: `§94①4 다목(과점주주)을 선택하면 «${label}»을 입력하세요 (영 §158①②)`,
          severity: "error",
        });
      } else if (parseF(typeof raw === "string" ? raw : "") > 100) {
        errors.push({
          field: key as string,
          message: `«${label}»은 100%를 초과할 수 없습니다`,
          severity: "error",
        });
      }
    }
    if (isEmpty(form.aggregationFirstTransferDate)) {
      errors.push({
        field: "aggregationFirstTransferDate",
        message:
          "§94①4 다목(과점주주)을 선택하면 «합산기간 최초 양도일»을 입력하세요 " +
          "(영 §158② — 소급 3년 창 판정 + 요건①② 기준일)",
        severity: "error",
      });
    }

    if (isBlockShareholderCrossingDateMissing(form)) {
      errors.push({ field: "blockShareholderCrossingDate", message: BLOCK_SHAREHOLDER_CROSSING_DATE_REQUIRED, severity: "error" });
    }

    /**
     * 영 §158② 기신고분 합산 축 — **음수·비수치 차단**.
     *
     * 🔑 **미입력은 오류가 아니다** — 여러 번에 걸쳐 양도한 경우에만 값이 생긴다.
     *    (다목 토글 ON 이어도 1회 양도만으로 요건③을 채울 수 있다.)
     *    ④ API 는 `> 0` 일 때만 body 에 싣고 엔진은 `Math.max(0, …)` 로 받는다 —
     *    **세 층이 같은 규약**이다([[feedback_mirror_pattern]]).
     */
    const priorAmountFields: Array<[keyof StockTransferFormData, string]> = [
      ["priorTransferPrice", "기신고분 양도가액"],
      ["priorAcquisitionPrice", "기신고분 취득가액"],
      ["priorExpenses", "기신고분 필요경비"],
      ["priorShareCount", "기신고분 주식수"],
    ];
    for (const [key, label] of priorAmountFields) {
      const raw = form[key];
      const str = typeof raw === "string" ? raw : "";
      if (isEmpty(str)) continue;
      const n = parseF(str);
      if (!Number.isFinite(n) || n < 0) {
        errors.push({
          field: key as string,
          message: `«${label}»은 0 이상의 숫자여야 합니다 (영 §158②)`,
          severity: "error",
        });
      }
    }

    // 요건 판정은 **엔진 leaf 단일 소스**에 위임한다 — 임계(양도일 종속 「초과/이상」)를
    // 여기서 다시 쓰면 판정이 두 벌이 된다.
    const transferDateStr = effectiveTransferDate(form);
    const transferDate = transferDateStr ? new Date(transferDateStr) : undefined;
    const firstDate = form.aggregationFirstTransferDate
      ? new Date(form.aggregationFirstTransferDate)
      : undefined;
    if (transferDate && !Number.isNaN(transferDate.getTime()) && firstDate) {
      const gate = judgeBlockShareholderGate({
        realEstateRatio: parseF(form.blockShareholderRealEstateRatio) * 0.01,
        ownershipRatio: parseF(form.blockShareholderOwnershipRatio) * 0.01,
        cumulativeTransferRatio: parseF(form.cumulativeTransferRatio) * 0.01,
        firstTransferDate: firstDate,
        transferDate,
      });
      if (!gate.passed) {
        const labels = gate.failed
          .map((r) => BLOCK_SHAREHOLDER_REQUIREMENT_LABEL[r])
          .join(" · ");
        if (form.marketType === "other_asset" && !form.isHeavyRealEstateForRate) {
          // 돌아갈 곳이 없다 — 시장·대주주 정보가 애초에 입력되지 않는다(Step1 이 숨긴다).
          errors.push({
            field: "marketType",
            message:
              `§94①4 다목 요건 미충족(${labels}) — ` +
              "시장 유형에서 상장·비상장을 선택해 §94①3호(주식) 세율로 계산하세요.",
            severity: "error",
          });
        } else if (form.lotsMode === "split" && transferDateStr > earliestSaleDate(form.transferLots)) {
          errors.push({
            field: "blockShareholderCrossingDate",
            message: `${BLOCK_SHAREHOLDER_CROSSING_GATE_FAILED} (${labels})`,
            severity: "error",
          });
        } else {
          // §94①3호 시장이면 **폴백 가능**하다 — 차단하지 않고 안내만 한다.
          errors.push({
            field: "isQualifyingBlockShareholder",
            message:
              `§94①4 다목 요건 미충족(${labels}) — 기타자산이 아니라 §94①3호(주식) 세율로 계산됩니다.`,
            severity: "warning",
          });
        }
      }
    }
  }

  // §104①9호 비사업용토지 가액 비율 > 100 금지 (Zod가 0~1 소수로 max(1)을 걸므로 UI에서도 동일 상한)
  // ⚠️ **미입력은 오류가 아니다** — 9호 미해당으로 흐른다(법 근거 없이 불리 적용 금지).
  //    API·엔진도 같은 fallback이라 3중이 일치한다(memory `mirror-pattern`).
  // ⚠️ `parseF`는 `s.replace`를 부르므로 **가드를 먼저** 건다 — 이 필드는 신규라
  //   normalize를 거치지 않은 폼(레거시 sessionStorage·테스트 픽스처)에서 `undefined`일 수 있다.
  //   (형제 `cumulativeTransferRatio`는 선행 필드라 항상 존재해 가드 순서가 문제되지 않았다.)
  if (form.nblRatioOfCorpAssets && parseF(form.nblRatioOfCorpAssets) > 100) {
    errors.push({
      field: "nblRatioOfCorpAssets",
      message: "비사업용토지 가액 비율은 100%를 초과할 수 없습니다",
      severity: "error",
    });
  }

  return errors;
}
