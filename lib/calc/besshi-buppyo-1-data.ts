/**
 * 별지 제9호서식 부표 1 「상속세과세가액계산명세서」 변환 함수.
 *
 * 화면(BesshiBuppyo1Section)과 PDF(InheritanceBuppyo1PdfDocument)가 이 결과만 읽는다.
 * 금액은 다시 계산하지 않는다 — 엔진 결과와 부표 3 값을 옮기고 합산만 한다. 원천이 없는 칸은 빈칸(인쇄 후 손기재).
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §1.1 · §1.2 · §2
 * 서식: 시행규칙 별지 제9호서식 부표 1 <개정 2025. 3. 21.>
 */
import { priorGiftValuationMethodCode } from "@/lib/calc/gift-valuation-besshi";
import {
  estateLocationOrName,
  priorGiftLocationOrName,
  resolveExemptField,
} from "@/lib/calc/besshi-buppyo-2-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import { extractShares } from "@/lib/calc/stock-valuation-tool";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import {
  inferPropertyKindCode,
  estateTypeCodeOf,
  toEstateItemValuationMethodCode,
  toPriorGiftPropertyTypeCode,
} from "@/components/calc/results/inheritance-filing-form-helpers";
import { PRESUMED_CATEGORY_META } from "@/components/calc/inheritance/presumed/presumed-category-meta";
import { round2 } from "@/lib/tax-engine/area-utils";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { isDebtExcessStatutoryEra } from "@/lib/tax-engine/inheritance-debt-excess";
import { LEGACY_CULTURAL_RULE_PREFIX } from "@/lib/tax-engine/inheritance-legacy-cultural-nontaxable";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { INH } from "@/lib/tax-engine/legal-codes";
import type {
  AssetCategory,
  DebtItem,
  EstateItem,
  EstatePropertyKindCode,
  Heir,
  HeirAllocation,
  InheritanceTaxResult,
  PriorGift,
  PropertyValuationResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** 가. 상속받은 총재산명세 한 줄. ③의 국외자산 여부·국가명은 원천이 없어 필드가 없다(서식 빈칸) */
export interface Buppyo1ItemRow {
  key: string;
  source: "estate" | "presumed" | "gift";
  /** ① 재산구분코드 — 상속인·상속인 외를 한 줄로 가를 수 없으면 "" */
  kindCode: EstatePropertyKindCode | "";
  /** ② 재산종류코드 — 모르면 "" */
  typeCode: string;
  /** ③ 소재지·법인명 */
  locationOrName: string;
  /** ④ 사업자등록번호(계좌번호, 지분) */
  bizNo: string;
  /** ⑤ 수량(면적) */
  quantityOrArea: number | null;
  /** ⑥ 단가 */
  unitPrice: number | null;
  /** ⑦ 평가가액 */
  valuatedAmount: number;
  /** ⑧ 평가기준코드 */
  valuationMethodCode: string;
}

/** 나. 상속세 과세가액 계산의 칸 번호 */
export type Buppyo1Box =
  | "10" | "11" | "12" | "13" | "14" | "15" | "16" | "17" | "18" | "19"
  | "20" | "21" | "22" | "23" | "24" | "25" | "26" | "27" | "28" | "29";

export interface Buppyo1Data {
  rows: Buppyo1ItemRow[];
  /** ⑨ 계 — Σ rows.valuatedAmount */
  rowsTotal: number;
  b: Record<Buppyo1Box, number>;
  /** 신고서 항목 주석 */
  notes: string[];
}

export interface BuildBuppyo1Params {
  result: InheritanceTaxResult;
  heirs: readonly Heir[];
  /** estateItems + stockItems (간편평가에 남은 정식평가 값은 여기서 걷는다) */
  estateItems: readonly EstateItem[];
  priorGifts: readonly PriorGift[];
  debtItems?: DebtItem[];
  /** 협의분할 OFF의 장례비·「공과금+채무」 — 부표 3과 같은 인자 */
  legacyFuneralDebt?: LegacyFuneralDebtInput;
  /** 상속개시일 — 없으면 result.appliedLawDate */
  deathDate?: string;
}

const REAL_ESTATE: ReadonlySet<AssetCategory> = new Set([
  "real_estate_land",
  "real_estate_building",
  "real_estate_apartment",
]);

/** 부동산 주소 + 동·호(상세주소). 부동산이 아니거나 주소가 없으면 undefined */
export function estateAddressText(item: EstateItem): string | undefined {
  const address = REAL_ESTATE.has(item.category) ? item.estateAddress : undefined;
  const base = address?.road?.trim() || address?.jibun?.trim();
  if (!base) return undefined;
  const unit = [address?.dong, address?.ho].filter(Boolean).join(" ") || address?.detail?.trim();
  return [base, unit].filter(Boolean).join(" ");
}

/** ③ — 부동산은 주소 + 동·호, 그 밖(과 주소 없는 부동산)은 발행 법인명·재산명 */
function placeOrName(item: EstateItem): string {
  const address = estateAddressText(item);
  if (address) return address;
  // 정식평가 비상장은 법인명이 corpName 에만 있다(간편평가에 남은 V2는 앞에서 걷었다)
  return item.unlistedStockValuationV2?.corpName?.trim() || item.companyName?.trim() || estateLocationOrName(item);
}

/** 배분 면적 합 — 모든 배분에 면적이 있을 때만(전체 수량을 비율로 나누지 않는다) */
export function allocatedArea(allocations: readonly HeirAllocation[]): number | null {
  if (allocations.length === 0 || allocations.some((a) => !a.areaM2)) return null;
  return round2(allocations.reduce((s, a) => s + a.areaM2!, 0));
}

/** ⑤ — 한 줄로 적는 재산 */
function wholeQuantity(item: EstateItem, allocations: readonly HeirAllocation[]): number | null {
  return (
    item.areaSqm ||
    allocatedArea(allocations) ||
    (item.category === "listed_stock" || item.category === "unlisted_stock" ? extractShares(item) : 0) ||
    item.quantityCount ||
    item.cryptoQuantity ||
    null
  );
}

/** 상속재산 1건 → 1행, 상속인과 상속인 외가 나눠 받았으면 2행 */
function estateRows(
  item: EstateItem,
  vr: PropertyValuationResult,
  heirIds: ReadonlySet<string>,
  isLegacyNonTaxable: boolean,
  notes: string[],
): Buppyo1ItemRow[] {
  const allocations = (item.heirAllocations ?? []).filter((a) => a.amount > 0);
  const base = {
    key: item.id,
    source: "estate" as const,
    typeCode: estateTypeCodeOf(item),
    locationOrName: placeOrName(item),
    bizNo: item.category === "unlisted_stock" ? (item.unlistedStockValuationV2?.businessRegistrationNumber ?? "") : "",
    quantityOrArea: wholeQuantity(item, allocations),
    unitPrice: vr.listedStockClosingAvg ?? null,
    valuatedAmount: vr.valuatedAmount,
    valuationMethodCode: toEstateItemValuationMethodCode(item, vr),
  };
  // 구 §12 2호 문화재 — 전액 비과세라 그 재산 행을 B13(비과세 기타)으로 적는다
  if (isLegacyNonTaxable) return [{ ...base, kindCode: "B13" }];

  const byHeir = allocations.filter((a) => heirIds.has(a.heirId));
  const byOthers = allocations.filter((a) => !heirIds.has(a.heirId));
  if (byOthers.length === 0) return [{ ...base, kindCode: "A11" }];
  if (byHeir.length === 0) return [{ ...base, kindCode: "A12" }];

  const sum = (list: readonly HeirAllocation[]) => list.reduce((s, a) => s + a.amount, 0);
  if (sum(allocations) !== vr.valuatedAmount) {
    notes.push(
      `${placeOrName(item)}: 협의분할 합계가 평가가액과 달라 상속인과 상속인 외의 몫을 나누지 않고 ① 재산구분코드를 비웠습니다.`,
    );
    return [{ ...base, kindCode: "" }];
  }
  return (
    [
      ["A11", byHeir],
      ["A12", byOthers],
    ] as const
  ).map(([kindCode, list]) => ({
    ...base,
    key: `${item.id}:${kindCode}`,
    kindCode,
    quantityOrArea: allocatedArea(list),
    valuatedAmount: sum(list),
  }));
}

const BLANK_ROW = { bizNo: "", quantityOrArea: null, unitPrice: null, valuationMethodCode: "" } as const;

/** 화면 표시 조건 = 인쇄 선택 조건 = PDF 조건 (별지 9호와 같다). 배분표가 없으면 null */
export function buildBuppyo1Data(p: BuildBuppyo1Params): Buppyo1Data | null {
  const { result, heirs, priorGifts } = p;
  if (!result.heirAllocationResult || heirs.length === 0) return null;

  const deathDate = p.deathDate || result.appliedLawDate;
  const notes: string[] = [];
  const exemptionResults = result.exemptionDetail?.itemResults ?? [];
  const legacyPrefix = `${LEGACY_CULTURAL_RULE_PREFIX}:`;
  const legacyIds = new Set(
    exemptionResults.filter((r) => r.ruleId.startsWith(legacyPrefix)).map((r) => r.ruleId.slice(legacyPrefix.length)),
  );

  // ── 가. 상속재산 · 추정상속재산 · 가산 증여재산 ──
  const heirIds = statutoryHeirIds([...heirs]);
  const items = p.estateItems.map(resolveActiveUnlistedValuation);
  const vrById = new Map(result.valuationResults.map((v) => [v.estateItemId, v]));
  const propertyRows = items.flatMap((item) => {
    const vr = vrById.get(item.id);
    return vr ? estateRows(item, vr, heirIds, legacyIds.has(item.id), notes) : [];
  });

  const presumedRows: Buppyo1ItemRow[] = (result.presumedInheritanceDetail?.items ?? [])
    .filter((it) => it.addedAmount > 0)
    .map((it, i) => ({
      ...BLANK_ROW,
      key: `presumed:${i}`,
      source: "presumed",
      kindCode: "A13",
      typeCode: "",
      locationOrName: PRESUMED_CATEGORY_META[it.category].label,
      valuatedAmount: it.addedAmount,
    }));

  // 엔진 STEP 4와 같은 §13 기간 판정(특례 증여는 기간 무관)
  const gifts = priorGifts.filter((g) => isWithin13Cutoff(g, deathDate));
  const giftRows: Buppyo1ItemRow[] = gifts.map((g, i) => ({
    ...BLANK_ROW,
    key: `gift:${i}`,
    source: "gift",
    kindCode: inferPropertyKindCode(g),
    typeCode: toPriorGiftPropertyTypeCode(g),
    locationOrName: priorGiftLocationOrName(g),
    valuatedAmount: g.giftAmount,
    // ⑧ — 작성방법 6은 가산 증여재산 행을 빼지 않는다(국세청 작성사례의 현금 가산 행 06). 부표 2 ⑯과 같은 값
    valuationMethodCode: priorGiftValuationMethodCode(g),
  }));
  const rows = [...propertyRows, ...presumedRows, ...giftRows];

  // ── 나. 과세가액 계산 ──
  const exempt = {
    nonTaxableFarmland: 0,
    nonTaxablePublic: 0,
    nonTaxableOther: 0,
    exclusionPublicCorp: 0,
    exclusionPublicTrust: 0,
    exclusionOther: 0,
  };
  for (const r of exemptionResults) exempt[resolveExemptField(r.ruleId)] += r.exemptAmount;
  const nonTaxable = exempt.nonTaxableFarmland + exempt.nonTaxablePublic + exempt.nonTaxableOther;
  const excluded = exempt.exclusionPublicCorp + exempt.exclusionPublicTrust + exempt.exclusionOther;

  const bp3 = buildBuppyo3Data(result, p.debtItems, p.legacyFuneralDebt);
  const deducted = bp3.utilityTotal + bp3.funeralTotal + bp3.debtTotal;

  const giftSum = (type: PriorGift["specialTreatmentType"]) =>
    gifts.filter((g) => g.specialTreatmentType === type).reduce((s, g) => s + g.giftAmount, 0);
  const estateTotal = result.grossEstateValue;
  const presumedTotal = result.presumedInheritanceDetail?.total ?? 0;

  const b: Record<Buppyo1Box, number> = {
    "10": estateTotal,
    "11": presumedTotal,
    "12": estateTotal + presumedTotal,
    "13": nonTaxable,
    "14": exempt.nonTaxableFarmland,
    "15": exempt.nonTaxablePublic,
    "16": exempt.nonTaxableOther,
    "17": excluded,
    "18": exempt.exclusionPublicCorp,
    "19": exempt.exclusionPublicTrust,
    "20": exempt.exclusionOther,
    "21": deducted,
    "22": bp3.utilityTotal,
    "23": bp3.funeralTotal,
    "24": bp3.debtTotal,
    "25": result.priorGiftAggregated,
    "26": giftSum(undefined),
    "27": giftSum("startup"),
    "28": giftSum("family_business"),
    "29": result.taxableEstateValue,
  };

  // ── 신고서 항목 주석 ──
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const difference = b["29"] - (b["12"] - (b["13"] + b["17"] + b["21"]) + b["25"]);
  if (difference !== 0) {
    const head = `㉙는 칸의 산식 [⑫ − (⑬ + ⑰ + ㉑) + ㉕]과 ${won(Math.abs(difference))} 다릅니다. `;
    notes.push(
      (result.debtExcessDisregarded ?? 0) > 0
        ? head +
            (isDebtExcessStatutoryEra(deathDate)
              ? `장례비·공과금·채무 등 중 상속재산가액을 넘는 금액은 없는 것으로 봅니다(${INH.TAXABLE_VALUE_DEBT_EXCESS}).`
              : "2013.1.1. 전 개시분은 상속재산에서 뺀 후 사전증여재산을 더하는 계산 순서(국심2001전2251·국심2004구1464)라, 상속재산가액을 넘는 장례비·공과금·채무 등은 사전증여재산에서 빼지 않습니다.")
        : `${head}산식 값이 0원보다 작으면 0원으로 합니다.`,
    );
  }
  if (bp3.combinedDebtUtilityRow) {
    notes.push("공과금과 채무를 합친 금액으로 입력해 ㉔ 채무에 모두 적었습니다. ㉒ 공과금과의 구분은 인쇄 후 작성합니다.");
  }
  const nonHeirRows = rows.filter((r) => r.kindCode === "A12").reduce((s, r) => s + r.valuatedAmount, 0);
  if ((result.deductionDetail.deductionLimitDetail?.legateeAmountNonHeir ?? 0) > nonHeirRows) {
    notes.push("금액만 입력한 상속인 외 유증은 가. 표에서 A12로 구분되지 않았습니다.");
  }
  if (exemptionResults.some((r) => r.exemptAmount > 0 && !r.ruleId.startsWith(legacyPrefix))) {
    notes.push("비과세·과세가액 불산입 재산도 가. 표에는 상속재산 코드로 적었고, 그 금액은 ⑬~⑳에만 반영했습니다.");
  }
  if (propertyRows.some((r) => r.typeCode === "")) {
    notes.push(
      "주택·상업용 건물의 ② 재산종류코드는 구분(개별주택 04·공동주택 05·오피스텔·상업용건물 06·일반건물 07)을 입력받지 않아 비웠습니다. 인쇄 후 작성합니다.",
    );
  }
  notes.push("③ 국외자산 여부·국가명, ④ 지분·계좌번호 등 입력받지 않는 칸은 비웠습니다. 인쇄 후 작성합니다.");

  return { rows, rowsTotal: rows.reduce((s, r) => s + r.valuatedAmount, 0), b, notes };
}
