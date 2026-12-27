/**
 * 토지·건물 별개 취득(split) 결과 표시 — 상세명세서 취득가액·필요경비 행 산식 + 집계 소제목 (Phase C UI).
 *
 * **순수 문자열 파생**(JSX 없음, `mixed-use-separate-acq-text.ts`와 같은 규약). 입력은 엔진 echo
 * (`splitDetail` · `assetCards[].acquisitionMode` · `filingDisplay`)뿐이고 값을 새로 계산하지 않는다 —
 * 합은 엔진 leaf `summarizeSplitGain`이 낸 값을 그대로 쓴다(재도출 금지, 신고서·카드·step 문구와 한 정의).
 *
 * ⚠️ 문구에 `숫자 / 숫자`를 쓰지 않는다 — `FormulaText`가 분수로 치환한다.
 * 설계: docs/02-design/features/transfer-split-acq-result-display.ui.design.md §3
 */
import { baseCardId, isSameShare } from "@/lib/tax-engine/general-building-share-id";
import { isPurchasedPieceId } from "@/lib/tax-engine/general-building-share-id";
import { NECESSARY_EXPENSE } from "@/lib/tax-engine/legal-codes/transfer-necessary-expense";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import {
  splitAcqModeLabel,
  splitAcqBasisFormula,
  splitAcqBasisView,
  splitCauseLabel,
  splitRateBasisNote,
  splitRateBasisDateTitle,
  splitRateHoldingLines,
  SPLIT_CAUSE_VALUE_LABEL,
  summarizeSplitGain,
  type SplitAcqMode,
  type SplitGainPartSummary,
} from "@/lib/tax-engine/transfer-tax-split-display";
import {
  splitCarryoverAcquisitionText,
  splitCarryoverApportionText,
  splitCarryoverEstimatedExpenseText,
  splitCarryoverVerdictText,
  splitCarryoverView,
} from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import type { GeneralBuildingOutput } from "@/lib/tax-engine/types/general-building.types";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { SplitGainResult } from "@/lib/tax-engine/types/transfer-split-gain.types";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { parcelAcqModes } from "./parcel-acq-text";
import { redevAcqMode, redevHeadingMode } from "./redev-aggregate-text";

const fmt = (n: number) => n.toLocaleString("ko-KR");

/**
 * 자산 단위 이월과세 A 채택 × 소유자 분리(토지만·건물만) — 상세명세서가 이월과세 A 분기 대신 분리 합·분리 산식을 쓰는 조건.
 * 양도한 것은 본인 파트뿐이라 A의 자산 전체 값이 아니라 본인 파트 값이 신고 단위다(계획서 `carryover-owner-split-display-gift-tax.plan.md` V-4 · Q-1 (a)).
 */
export function isOwnerSplitCarryoverA(result: TransferTaxResult): boolean {
  const sd = result.splitDetail;
  return result.carryoverTaxationDetail?.adoptedScenario === "A" && !!sd && !result.mixedUseDetail && !!sd.selfOwns && sd.selfOwns !== "both";
}

/**
 * 개산공제율 표기 — `0.03 → "3%"` · `0.003 → "0.3%"` · `0.01 → "1%"`.
 * 율을 문자열로 박지 않는다(미등기 3/1000 · §163⑥4호 1/100에서 등식이 거짓이 된다). 율이 없으면 「개산공제율」.
 */
export function formatLumpRate(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate) || rate <= 0) return "개산공제율";
  return `${Number((rate * 100).toFixed(4))}%`;
}

/**
 * 「토지(실거래가)」 — 모드 echo가 없는 구 이력은 라벨 없이 「토지」.
 * 원인이 다르고(`mixedCause`) 그 파트가 상속·증여면 입력 화면 라벨과 같은 어휘로 「토지(상속개시일 평가액)」(D1-3) ·
 * 건물이 상속·증여면 「건물(상속개시일 평가액)」(D2 — 같은 파트 중립 상수).
 */
function partTag(p: SplitGainPartSummary, mixedCause: boolean, carryover?: { judgment: "applied" | "excluded"; estimated?: unknown }): string {
  // 파트 이월과세(§97의2①) — 적용 파트의 취득가액은 증여자 취득가액(증여자 취득가액을 몰라 환산했으면 증여자 취득 당시 기준시가 환산), 미적용 파트는 증여 신고가액이다(엔진 echo `carryover.judgment`·`estimated`).
  if (carryover)
    return `${p.label}(${carryover.judgment === "applied" ? (carryover.estimated ? "이월과세 — 증여자 취득 당시 기준시가 환산" : "이월과세 — 증여자 취득가액") : SPLIT_CAUSE_VALUE_LABEL.gift})`;
  // D1-4·D2-4 — 영 §163⑨ 단서 1호·2호 비교가 적용된 파트는 **채택된 쪽** 이름을 쓴다(② 채택인데 「평가액」이라 적으면 거짓 라벨).
  const basis = splitAcqBasisView(p);
  if (basis) return `${p.label}(${basis.adoptedLabel})`;
  const cause = p.acquisitionCause;
  if (mixedCause && (cause === "inheritance" || cause === "gift")) return `${p.label}(${SPLIT_CAUSE_VALUE_LABEL[cause]})`;
  return p.mode ? `${p.label}(${splitAcqModeLabel(p.mode)})` : p.label;
}

/**
 * 상세명세서 「취득일자」 행에 붙이는 파트별 원인·취득일·세율 기산일 한 줄(D1-3) — 원인이 같으면 `undefined`(종전 문구 그대로).
 * 예: `토지 상속 2025-02-01 · 세율 기산일 2018-03-02 (피상속인 취득일 …) / 건물 매매 2018-03-02 · 세율 기산일 2018-03-02 (취득일 — …)`
 */
export function splitCauseDateText(sd: SplitGainResult | undefined): string | undefined {
  if (!sd) return undefined;
  const s = summarizeSplitGain(sd);
  if (!s.mixedCause) return undefined;
  return s.parts
    .map((p) => {
      const head = `${p.label} ${splitCauseLabel(p.acquisitionCause!)} ${p.acquisitionDate ?? "-"}`;
      // 세율 기산일은 엔진이 파트별로 판정했을 때만(`rateBasisShown`) — 자산 단위 세율이면 계산과 어긋난다.
      if (!s.rateBasisShown) return head;
      const note = splitRateBasisNote(p, sd.building.acquisitionCause);
      return `${head} · ${splitRateBasisDateTitle(p)} ${p.appliedRateBasisDate ?? "-"}${note ? ` (${note})` : ""}`;
    })
    .join(" / ");
}

/**
 * 구주택 멸실·신축 통산(해석 (5)) 구간 문구 — 취득원인이 같아 `splitCauseDateText`가 비는 경우에도 통산 근거를 밝힌다.
 * 원인이 다르고 파트별 세율 기산일이 표시되는 경우(`splitCauseDateText`가 구간·합산 개월·환산 기산일을 이미 낸다)는 중복이라 `undefined`.
 * 통산이 없으면 `undefined`(종전 문구 그대로).
 */
export function splitRateHoldingNote(sd: SplitGainResult | undefined): string | undefined {
  if (!sd) return undefined;
  const lines = splitRateHoldingLines(sd);
  if (!lines.length) return undefined;
  const s = summarizeSplitGain(sd);
  if (s.mixedCause && s.rateBasisShown) return undefined;
  return `토지 세율 보유기간 통산 — ${lines.join(" · ")}`;
}

/**
 * 상세명세서 「취득가액」 행 산식 — `토지(실거래가) A + 건물(환산취득가) B`.
 *
 * 각 항은 엔진이 **실제로 차감한** 값이다(§97②2호 단서 swap 파트는 0 — 신고서 합계 열과 같은 정의).
 * 글자 그대로 더하면 행 값이 나온다. 소유 파트만 싣는다(소유자 분리).
 */
/**
 * 파트 취득가액에 들어 있는 상속·증여 취득세 등 부대비용(영 §89①3호) 각주 — 소유자 분리 소유 파트 · D2 건물 파트
 * (계획서 inheritance-incidental-closed-paths.plan.md C-2 · C-4). 상세명세서 · 신고서(단건·합산) · PDF가 같은 문장을 쓴다(리뷰 M-1).
 */
export function splitPartIncidentalNote(sd: SplitGainResult, part: { key: "land" | "building"; label: string }): string | undefined {
  const v = sd[part.key].incidentalCost ?? 0;
  return v > 0 ? `${part.label} 취득가액에 취득세 등 부대비용 ${fmt(v)} 포함 (${TRANSFER.INHERITED_INCIDENTAL_COST})` : undefined;
}

/**
 * 일반건물 파트 카드(합산 결과 행) — 그 토지·건물 취득가액(§163⑨ 평가액 · 단서 max 뒤)에 들어 있는 상속·증여 취득세 등 부대비용
 * (계획서 inheritance-incidental-remaining-closed.plan.md C-1). 상세명세서 · 합산 신고서 · PDF가 같은 문장을 쓴다.
 * 사업용·비사업용으로 나뉜 토지 카드의 값은 나누기 전 토지분 전체 금액이다.
 */
export function gbPartIncidentalNote(p: { propertyId: string; inheritanceIncidentalCost?: number }): string | undefined {
  const v = p.inheritanceIncidentalCost ?? 0;
  if (!(v > 0)) return undefined;
  const id = baseCardId(p.propertyId);
  // 겸용 함께 양도 파트 카드(3차 C-2) — 주택분·상가분 부대비용은 토지·건물 합계 몫이라 토지 카드에 한 번 싣는다.
  const label =
    id === "mu-house-land" ? "주택분(토지·건물 합계)"
    : id === "mu-comm-land" ? "상가분(토지·건물 합계)"
    : id === "land" ? "토지분"
    : id.startsWith("land") ? "토지분 전체(사업용·비사업용으로 나누기 전)"
    : "건물분";
  return `${label} 취득가액에 취득세 등 부대비용 ${fmt(v)} 포함 (${TRANSFER.INHERITED_INCIDENTAL_COST})`;
}

export function splitAcqFormulaText(sd: SplitGainResult | undefined): string | undefined {
  if (!sd) return undefined;
  const s = summarizeSplitGain(sd);
  if (s.parts.length === 0) return undefined;
  const body = s.parts.map((p) => `${partTag(p, s.mixedCause, sd[p.key].carryover)} ${fmt(p.acquisitionDeducted)}`).join(" + ");
  const swapped = s.parts.filter((p) => p.swapApplied);
  const swapNote =
    swapped.length > 0
      ? ` ※ ${swapped.map((p) => `${p.label} 취득가액 ${fmt(p.acquisitionPrice)}`).join(" · ")}은(는) 「소득세법」 §97②2호 단서에 따라 차감하지 않고 자본적지출·양도비를 필요경비로 적용합니다`
      : "";
  // D1-4·D2-4 — 평가액 vs ② 비교가 적용된 파트는 두 값과 채택을 한 줄로 밝힌다(카드·신고서·PDF와 같은 문장).
  // `find` 1개로 충분하다 — 단서 1호(토지)는 건물 매매, 2호(건물)는 토지 매매일 때만 서므로 두 파트에 동시에 서지 않는다.
  const basis = s.parts.map((p) => splitAcqBasisView(p)).find((v) => v !== undefined);
  const basisNote = basis ? ` ※ ${splitAcqBasisFormula(basis)} (${basis.legalBasis})` : "";
  const incidentalNote = s.parts.map((p) => splitPartIncidentalNote(sd, p)).filter(Boolean).map((n) => ` ※ ${n}`).join("");
  return `${body} — 토지·건물 파트별 산정 (소득세법 §97①1호 가목·나목)${swapNote}${basisNote}${incidentalNote}${splitCarryoverAcqNote(sd)}`;
}

/** 파트 이월과세 판정·취득가액 분해 — 상세명세서 「취득가액」 행 각주. 이월과세 echo가 없으면 빈 문자열(종전 문구 그대로). */
function splitCarryoverAcqNote(sd: SplitGainResult): string {
  const v = splitCarryoverView(sd);
  if (!v) return "";
  return v.parts.map((p) => ` ※ ${splitCarryoverVerdictText(p)} — ${splitCarryoverAcquisitionText(p)} (소득세법 §97의2①·②3호)`).join("");
}

/**
 * 상세명세서 「취득일자」·「보유기간」 행의 파트 이월과세 문구 — 파트별 **장기보유특별공제** 기산일(적용: 증여자 취득일, 미적용: 증여 등기접수일).
 * 이월과세 echo가 없으면 `undefined`. 예: `토지 증여자 취득일 1995-03-01 / 건물 증여 등기접수일 2023-03-01 (이월과세 미적용)`
 */
export function splitCarryoverDateText(sd: SplitGainResult | undefined): string | undefined {
  const v = splitCarryoverView(sd);
  if (!v) return undefined;
  return v.parts.map((p) => `${p.label} ${p.lthdStartLabel} ${p.lthdStartDate}${p.applied ? "" : " (이월과세 미적용)"}`).join(" / ");
}

/**
 * 파트별 **세율** 기산일 문구 — 엔진이 파트별 기산일로 세율을 판정했을 때(`partRateBasisApplied`)만. 장기보유특별공제 기산일과 다를 수 있다
 * (주택 토지 파트: `max(법정 기산일, 건물 취득일)`). 판정하지 않았으면 `undefined`.
 */
export function splitCarryoverRateDateText(sd: SplitGainResult | undefined): string | undefined {
  const v = splitCarryoverView(sd);
  const parts = v?.parts.filter((p) => p.rateBasisDate) ?? [];
  if (parts.length === 0) return undefined;
  return parts.map((p) => `${p.label} ${p.rateBasisDate}${p.rateBasisNote ? ` (${p.rateBasisNote})` : ""}`).join(" / ");
}

/**
 * 상세명세서 「필요경비」 행 산식 — 파트별 자본적지출·양도비 + 개산공제.
 *
 * 개산공제 파트(환산취득가·감정가액·매매사례가액)도 swap 파트도 없으면 `undefined` — 호출부가 종전 문구(양도비 등)를 유지한다.
 * base·율은 엔진 echo(`lumpDeductionBase`·`lumpDeductionRate`)를 읽는다. 율 echo가 없는 구 이력은 호출부가 폼에서
 * 산출한 `fallbackRate`(엔진 leaf `estimatedDeductionRate`)를 쓴다.
 */
export function splitExpenseText(
  sd: SplitGainResult | undefined,
  fallbackRate?: number,
  /**
   * 자산 단위 이월과세 A × 소유자 분리 — 본인 파트 직접경비에 든 증여세 상당액(엔진 `scenarioA.giftTaxAddedToExpense`). 주면 그 몫을 자본적지출·양도비와
   * 나눠 적고 개산공제 base를 「증여자 취득 당시」로 적는다(소유 파트가 하나라 몫이 그 파트에 있다).
   */
  ownerCarryoverGift?: number,
): string | undefined {
  if (!sd) return undefined;
  const s = summarizeSplitGain(sd);
  const carryover = splitCarryoverView(sd);
  const ownerCarryover = ownerCarryoverGift !== undefined;
  if (!carryover && !ownerCarryover && !s.parts.some((p) => p.appraisalDeduction > 0 || p.swapApplied)) return undefined;
  const items: string[] = [];
  for (const p of s.parts) {
    const raw = sd[p.key];
    // P6 — 증여자 취득가액을 몰라 환산한 이월과세 적용 파트: 직접경비 안의 증여세 상당액(§97의2①3호 별도 산입)은 자본적지출·양도비가 아니다.
    const donorEst = carryover?.parts.find((c) => c.key === p.key && c.applied && c.estimated);
    const gift = donorEst?.giftTaxAdded ?? ownerCarryoverGift ?? 0;
    if (p.directExpenses - gift > 0) {
      items.push(
        `${p.label} 자본적지출·양도비 ${fmt(p.directExpenses - gift)}${p.swapApplied ? " (§97②2호 단서 — 취득가액·개산공제 대신 적용)" : ""}`,
      );
    }
    if (gift > 0) items.push(`${p.label} 증여세 상당액 ${fmt(gift)} (§97의2①3호)`);
    if (p.appraisalDeduction > 0) {
      const base = raw.lumpDeductionBase ?? raw.stdPriceAtAcq;
      const rate = raw.lumpDeductionRate ?? fallbackRate;
      items.push(
        base != null
          ? `${p.label} 개산공제 ${fmt(p.appraisalDeduction)} (${donorEst || ownerCarryover ? "증여자 취득 당시" : "취득시"} 기준시가 ${fmt(base)} × ${formatLumpRate(rate)})`
          : `${p.label} 개산공제 ${fmt(p.appraisalDeduction)}`,
      );
    }
  }
  if (items.length === 0) return undefined;
  // 파트 이월과세 — 직접경비 안에 증여자 자본적지출·증여세 상당액이 섞여 있다. 수증자 입력분과 가산분을 풀어 쓰고 안분 산식을 밝힌다(영 §163의2②).
  const carryoverNote = (carryover?.parts ?? [])
    .map((p) => {
      // P6 — 환산 파트는 필요경비에 실제 들어간 것만 풀어 쓴다(증여자 자본적지출은 단서가 아니면 들어가지 않는다).
      const estimatedNote = splitCarryoverEstimatedExpenseText(p);
      if (estimatedNote) return ` ※ ${estimatedNote} ※ ${splitCarryoverApportionText(carryover!, p)}`;
      const adds = [
        p.donorCapexAdded > 0 ? ` + 증여자 자본적지출 ${fmt(p.donorCapexAdded)}` : "",
        p.giftTaxAdded > 0 ? ` + 증여세 상당액 ${fmt(p.giftTaxAdded)}` : "",
      ].join("");
      const head = p.applied && adds ? ` ※ ${p.label} 자본적지출·양도비 = 수증자 자본적지출·양도비 ${fmt(p.recipientExpense)}${adds}` : "";
      return `${head} ※ ${splitCarryoverApportionText(carryover!, p)}`;
    })
    .join("");
  return `필요경비 ${fmt(s.necessaryExpense)} = ${items.join(" + ")} — 소득세법 §97①·§97②2호·시행령 §163⑥${carryoverNote}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 집계 소제목 (G-4) — 자산별 산정방식 집합
// ─────────────────────────────────────────────────────────────────────────────

const MODE_ORDER: SplitAcqMode[] = ["actual", "estimated", "appraisal", "salesCase"];
/** 부담부증여 기준시가 평가 취득가액의 표기(「소득세법 시행령」 제159조 제1항 제1호 괄호). */
const BG_STANDARD_LABEL = "취득시 기준시가 × 채무비율";

/**
 * 집계 자산들의 취득가액 산정방식 집합 — **응답에 실재하는 echo 세 종**에서 파생한다(우선순위):
 *  1. `p.splitDetail` — 분리 자산의 소유 파트 `acqMode`
 *  1-0-0. `p.redevelopmentDetail` — 재개발·재건축(§166)·승계조합원의 산정방식
 *  1-0. `p.parcelDetails` — 다필지 토지의 필지별 방식(단서 필지는 실가 축)
 *  1-1. 겸용 컴패니언 파트 카드의 `displayAcquisitionMode`(겸용 엔진이 정한 산정방식 — 카드는 실가 item이라 다른 echo가 없다)
 *  2. 일반건물 `assetCards[]` 중 이 자산의 카드 `acquisitionMode`(구 이력은 `usedEstimatedAcquisition`)
 *  3. `p.filingDisplay.estimatedBase` 실재 + swap 아님 — 평범한 추계 자산. 감정·매매사례는 `presumedMethod`, 없으면 환산(`FilingFormTableAggregateHelpers`의 규칙과 같다)
 *  4. 그 밖 → 실거래가
 * 어댑터가 상수로 내리던 `usedEstimatedAcquisition:false`로는 환산 자산을 잡지 못했다.
 */
export function aggregateAcqModes(
  properties: PerPropertyBreakdown[],
  gb: GeneralBuildingOutput | undefined,
): Set<SplitAcqMode> {
  const modes = new Set<SplitAcqMode>();
  for (const p of properties) {
    // 이월과세 × 채무 부분(매입분) 꼬리 카드 — 취득가액이 채무 금액이라 «취득가액 산정 방식»이 따로 없다. 증여분(부모) 카드가 자산의 방식을 말한다(UI 설계서 PR-2 §3.6.2).
    if (isPurchasedPieceId(p.propertyId)) continue;
    if (p.splitDetail) {
      for (const part of summarizeSplitGain(p.splitDetail).parts) modes.add(part.mode ?? "actual");
      continue;
    }
    if (p.redevelopmentDetail) {
      modes.add(redevAcqMode(p.redevelopmentDetail));
      continue;
    }
    if (p.parcelDetails?.length) {
      for (const m of parcelAcqModes(p.parcelDetails)) modes.add(m);
      continue;
    }
    // 겸용 컴패니언 파트 카드 — 겸용 엔진이 정한 산정방식 echo(카드 자체는 환산 플래그를 끈 실가 item이다, #10).
    if (p.displayAcquisitionMode) {
      modes.add(p.displayAcquisitionMode);
      continue;
    }
    const card = gb?.assetCards.find(
      (c) => baseCardId(c.propertyId) === baseCardId(p.propertyId) && isSameShare(c.propertyId, p.propertyId),
    );
    if (card) {
      modes.add(card.acquisitionMode ?? (card.usedEstimatedAcquisition ? "estimated" : "actual"));
      continue;
    }
    const fd = p.filingDisplay;
    modes.add(fd?.estimatedBase !== undefined && !fd.swapApplied ? fd.presumedMethod ?? "estimated" : "actual");
  }
  return modes;
}

/** 집계 소제목 전용 산정방식 — 부담부증여 기준시가 평가의 취득가액(취득시 기준시가 × 채무비율, 「소득세법 시행령」 제159조 제1항 제1호)은 환산도 실거래가도 아니다. */
export type AggHeadingMode = SplitAcqMode | "bgStandard";

const BG_METHOD_TO_HEADING_MODE: Record<NonNullable<PerPropertyBreakdown["transferBurdenedGiftBreakdown"]>["acquisitionMethodUsed"], AggHeadingMode> = {
  actual: "actual",
  converted: "estimated",
  appraisal: "appraisal",
  salesCase: "salesCase",
  standard_price: "bgStandard",
};

/**
 * 집계 소제목(상세 명세서 취득가액·필요경비 머리)용 산정방식 집합. 부담부증여 자산은 §159 명세가 실제로 쓴 방식(`acquisitionMethodUsed`)이 정본이다 —
 * 그 밖의 echo로 읽으면 기준시가 × 채무비율이 분리 파트에서는 「환산」(파트 `acqMode`), 단일 카드에서는 「실거래가」로, 시가 환산은 「실거래가」로 적혔다.
 * 상가 환산은 엔진이 실가처럼 주입해 `estimatedBase`가 없으므로 `commercialEstimatedAcquisition` echo로 가른다(신고서 `aggregateEstimatedDisplay`와 같은 규칙).
 * 일반건물·묶음은 명세가 자산별 echo가 아니라 결과 최상위·일반건물 자산 상세에 있어 `bgOf`(호출부의 `burdenedGiftOfCard`)로 받는다 —
 * 없으면 「실지거래가액 합계」로 적혔다. §166 재개발은 `redevHeadingMode`가 정한다. 아래 둘은 §159 방식이 그 카드의 값을 말하지 않아 종전 경로로 둔다: 겸용 파트(`displayAcquisitionMode`) ·
 * §97②2호 단서로 자본적지출·양도비를 고른 환산(취득가액 0 · 개산공제 미적용).
 * 그 밖의 자산은 `aggregateAcqModes`와 같다. 어댑터의 `usedEstimatedAcquisition`(`allEstimated`)은 이 집합을 쓰지 않는다.
 */
export function aggregateHeadingModes(
  properties: PerPropertyBreakdown[],
  gb: GeneralBuildingOutput | undefined,
  bgOf?: (propertyId: string) => PerPropertyBreakdown["transferBurdenedGiftBreakdown"],
): Set<AggHeadingMode> {
  const modes = new Set<AggHeadingMode>();
  for (const p of properties) {
    if (isPurchasedPieceId(p.propertyId)) continue;
    if (p.redevelopmentDetail && !p.splitDetail) {
      modes.add(redevHeadingMode(p.redevelopmentDetail));
      continue;
    }
    const shared = p.displayAcquisitionMode ? undefined : bgOf?.(p.propertyId);
    const bg = p.transferBurdenedGiftBreakdown ?? (shared?.necessaryExpenseSwap?.chosen === "direct" ? undefined : shared);
    const fd = p.filingDisplay;
    if (bg) modes.add(BG_METHOD_TO_HEADING_MODE[bg.acquisitionMethodUsed]);
    else if (!p.splitDetail && fd?.commercialEstimatedAcquisition !== undefined && !fd.swapApplied) modes.add("estimated");
    else for (const m of aggregateAcqModes([p], gb)) modes.add(m);
  }
  return modes;
}

/** 전부 환산취득가인가 — 집계 어댑터가 단일 `usedEstimatedAcquisition` 플래그를 채울 때만 쓴다(자산이 없으면 false). */
export function allEstimated(modes: Set<SplitAcqMode>): boolean {
  return modes.size === 1 && modes.has("estimated");
}

const MIXED_LAW = "소득세법 §97①1호 가목·나목";

/**
 * 전부 실가인 집계의 소제목 — 다건 상세명세서 정본(`DetailedStatementAcqExpenseFormulas.ts` 후퇴 경로도 이 값을 쓴다).
 * 취득가액: 상속·증여 자산은 평가액이 실지거래가액으로 의제된다(영 §163⑨) — 종전 「실제 거래가액 합계」는 평가액을 담는 사실을 감췄다.
 * 필요경비: 실가 모드의 자본적지출은 필요경비 칸에 있다(`capExInAcquisitionColumn`) — 종전 「양도비 합계」는 자본적지출을 빠뜨렸다
 * (2026-12-22 목동 사례 실측 26,000,000 = 자본적지출 12,000,000 + 양도비 14,000,000 · 계획서 `mokdong-share-followups.plan.md` §3.2).
 */
export const AGG_ACTUAL_ACQ_HEADING = `자산별 실지거래가액 합계 (상속·증여 자산은 평가액 — ${TRANSFER.INHERITED_AFTER_DEEMED} · 자본적지출은 필요경비 — §97① 2호)`;
export const AGG_ACTUAL_EXPENSE_HEADING = `자산별 자본적지출·양도비 합계 — ${NECESSARY_EXPENSE.CAPITAL_EXPENDITURE}·${NECESSARY_EXPENSE.TRANSFER_COST}`;

/** 취득가액 집계 소제목 — 한 방식뿐이면 그 방식 이름, 그 밖은 산정방식을 밝힌다. 자산이 없으면 `undefined`. */
export function aggregateAcqHeading(modes: Set<AggHeadingMode>): string | undefined {
  if (modes.size === 0) return undefined;
  if (modes.size === 1 && modes.has("actual")) return AGG_ACTUAL_ACQ_HEADING;
  if (modes.size === 1 && modes.has("estimated")) return "자산별 환산취득가 합계 — 시행령 §163·§176의2②";
  if (modes.size === 1 && modes.has("appraisal")) return "자산별 감정가액 합계 — 시행령 §163⑫·§176의2③2호";
  if (modes.size === 1 && modes.has("salesCase")) return "자산별 매매사례가액 합계 — 시행령 §163⑫·§176의2③1호";
  if (modes.size === 1 && modes.has("bgStandard")) return `자산별 취득가액 합계 — ${BG_STANDARD_LABEL} (시행령 §159①1호)`;
  const names = [
    ...MODE_ORDER.filter((m) => modes.has(m)).map(splitAcqModeLabel),
    ...(modes.has("bgStandard") ? [`부담부증여 ${BG_STANDARD_LABEL}(시행령 §159①1호)`] : []),
  ].join("·");
  return `자산별 취득가액 합계 (산정방식: ${names} — 자산·파트별로 다름, ${MIXED_LAW})`;
}

/** 필요경비 집계 소제목 — 위와 같은 규칙. */
export function aggregateExpenseHeading(modes: Set<AggHeadingMode>): string | undefined {
  if (modes.size === 0) return undefined;
  if (modes.size === 1 && modes.has("actual")) return AGG_ACTUAL_EXPENSE_HEADING;
  // 부담부증여 기준시가 평가의 취득가액도 개산공제(취득시 기준시가 × 채무비율 × 3%)를 쓴다 — 환산과 같은 머리.
  if (modes.size === 1 && (modes.has("estimated") || modes.has("bgStandard"))) return `자산별 개산공제·양도비 합계 — ${NECESSARY_EXPENSE.LUMP_DEDUCTION}·${NECESSARY_EXPENSE.TRANSFER_COST}`;
  const parts: string[] = [];
  if (modes.has("actual")) parts.push("실거래가 파트는 자본적지출·양도비");
  if ([...modes].some((m) => m !== "actual"))
    parts.push(`환산취득가·감정가액·매매사례가액${modes.has("bgStandard") ? `·부담부증여 ${BG_STANDARD_LABEL}` : ""} 파트는 개산공제`);
  return `자산별 필요경비 합계 (${parts.join(", ")} — 소득세법 §97②2호·시행령 §163⑥)`;
}
