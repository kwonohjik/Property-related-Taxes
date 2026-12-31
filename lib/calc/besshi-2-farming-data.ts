/**
 * besshi-2-farming-data — 별지 제2호서식 영농상속공제신고서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제2호서식 <개정 2025. 3. 21.>
 * 가-1·가-2 행은 자동 합산(`suggestFarmingAssetValue`)과 같은 `farmingAssetRows`, ⑩은 세액 계산에 쓴 공제액이다.
 * 저장하지 않는 칸(단가·어선 톤수 등)은 빈칸으로 둔다. 직접 입력한 금액이 행 합계와 다르면 안분하지 않고 주석으로 알린다.
 */
import { farmingAssetRows, type FarmingAssetRow } from "@/lib/calc/farming-asset-value-suggest";
import { estateAddressText } from "@/lib/calc/besshi-buppyo-1-data";
import { allocatedArea } from "@/lib/calc/besshi-buppyo-1-data";
import { extractShares } from "@/lib/calc/stock-valuation-tool";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { resolveNonBusinessAssetLines } from "@/lib/tax-engine/property-valuation-corporate";
import { resolveEffectiveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { resolveFarmingDeductionLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { B2_ASSET_CODE } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import type {
  EstateItem,
  FarmingInheritanceInput,
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** 가-1. 「소득세법」을 적용받는 영농 한 줄 — 단가는 저장하지 않아 칸이 비어 있다 */
export interface Besshi2PersonalRow {
  code: string;
  location?: string;
  quantity?: string;
  amount: number;
}

/** 가-2. 「법인세법」을 적용받는 영농 한 줄 */
export interface Besshi2CorporateRow {
  name: string;
  bizNo?: string;
  shares?: number;
  perShare?: number;
  amount: number;
}

export interface Besshi2Data {
  decedentName?: string;
  decedentResidentNumber?: string;
  heirName?: string;
  heirResidentNumber?: string;
  personalRows: Besshi2PersonalRow[];
  personalTotal: number | null; // ①
  corporateRows: Besshi2CorporateRow[];
  corporateTotal: number | null; // ② = ③
  /** ④~⑦ — 법인 1건이고 총자산가액을 입력한 경우만 */
  corporate: {
    totalAssets: number; // ④
    lines: ReturnType<typeof resolveNonBusinessAssetLines>; // ㉮~㉲
    nonBusinessTotal: number; // ⑤
    businessAssets: number; // ⑥
    ratio: string; // ⑦
  } | null;
  corporateTarget: number | null; // 가-2(③×⑦)
  target: number; // ⑧
  limit: number; // ⑨
  deduction: number; // ⑩
  /** 「신고서 항목 주석」 — 서식 밖에 적는다 */
  notes: string[];
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const sumAmount = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
const positiveAllocations = (item: EstateItem) => (item.heirAllocations ?? []).filter((a) => a.amount > 0);

/** 그 재산 전부를 받는가 — 일부면 전체 수량(면적·주식수)을 적지 않는다 */
function receivesWhole(row: FarmingAssetRow): boolean {
  if (row.qualifiedAllocations) {
    return row.qualifiedAllocations.filter((a) => a.amount > 0).length === positiveAllocations(row.item).length;
  }
  return row.grossValue === row.rawValue;
}

/** 수량(면적) — 면적은 ㎡. 일부만 받으면 받는 사람 배분 면적 합이 있을 때만 */
function personalQuantity(row: FarmingAssetRow): string | undefined {
  const { item } = row;
  const sqm = (area: number) => `${area.toLocaleString("ko-KR")}㎡`;
  if (!receivesWhole(row)) {
    const area = allocatedArea(row.qualifiedAllocations ?? []);
    return area ? sqm(area) : undefined;
  }
  const area = item.areaSqm || allocatedArea(positiveAllocations(item));
  if (area) return sqm(area);
  return item.quantityCount ? item.quantityCount.toLocaleString("ko-KR") : undefined;
}

/** 상속인 칸 — 영농 상속인(자격자) → 영농자산을 받은 상속인 → 상속인이 1명이면 그 사람. 그 밖은 빈칸 */
function farmingHeirs(
  heirs: Heir[],
  farming: FarmingInheritanceInput | undefined,
  deathDate: string | undefined,
  rows: FarmingAssetRow[],
): Heir[] {
  if (heirs.length === 0) return [];
  const statutory = statutoryHeirIds(heirs);
  const pick = (ids: ReadonlySet<string>) => heirs.filter((h) => ids.has(h.id) && statutory.has(h.id));
  const qualified = pick(new Set(farming ? resolveEffectiveQualifiedHeirIds(farming, deathDate) : []));
  if (qualified.length > 0) return qualified;
  const receivers = pick(new Set(rows.flatMap((r) => positiveAllocations(r.item).map((a) => a.heirId))));
  if (receivers.length > 0) return receivers;
  const all = pick(statutory);
  return all.length === 1 ? all : [];
}

/** 영농상속공제액이 없으면 null (요건 미충족·비거주자·재산 없음 포함) */
export function buildBesshi2Data(
  result: InheritanceTaxResult,
  estateItems: EstateItem[] | undefined,
  farming?: FarmingInheritanceInput,
  heirs?: Heir[],
  decedentName?: string,
  decedentResidentNumber?: string,
  deathDate?: string,
): Besshi2Data | null {
  const deduction = result.deductionDetail?.farmingDeduction ?? 0;
  if (deduction <= 0) return null;
  const detail = result.deductionDetail.farmingDetail;

  const items = (estateItems ?? []).map(resolveActiveUnlistedValuation);
  const rows = farmingAssetRows(items, farming, deathDate, heirs).filter((r) => r.grossValue > 0);
  const personal = rows.filter((r) => r.item.farmingCategory !== "corporate_stock");
  const stocks = rows.filter((r) => r.item.farmingCategory === "corporate_stock");

  const personalRows = personal.map((row): Besshi2PersonalRow => ({
    code: B2_ASSET_CODE[row.item.farmingCategory as keyof typeof B2_ASSET_CODE],
    location: estateAddressText(row.item),
    quantity: personalQuantity(row),
    amount: Math.max(0, row.value - row.mortgage),
  }));
  const vrById = new Map(result.valuationResults?.map((v) => [v.estateItemId, v]));
  const corporateRows = stocks.map((row): Besshi2CorporateRow => {
    const { item } = row;
    const v2 = item.unlistedStockValuationV2;
    return {
      name: v2?.corpName?.trim() || item.companyName?.trim() || item.name,
      bizNo: v2?.businessRegistrationNumber || undefined,
      shares: (receivesWhole(row) && extractShares(item)) || undefined,
      perShare: vrById.get(item.id)?.listedStockClosingAvg,
      amount: row.grossValue,
    };
  });

  const personalTotal = personalRows.length > 0 ? sumAmount(personalRows) : null;
  const corporateTotal = corporateRows.length > 0 ? sumAmount(corporateRows) : null;
  const corporateTarget = stocks.length > 0 ? stocks.reduce((s, r) => s + r.value, 0) : null;

  // ④~⑦ 열은 서식에 하나뿐이다
  const totalAssets = stocks.length === 1 ? stocks[0].item.corporateTotalAssets : undefined;
  let corporate: Besshi2Data["corporate"] = null;
  if (totalAssets && totalAssets > 0) {
    const lines = resolveNonBusinessAssetLines(stocks[0].item.corporateNonBusinessAssets, deathDate);
    const nonBusinessTotal = lines.land + lines.rented + lines.loans + lines.excessCash + lines.financial;
    const businessAssets = Math.max(0, totalAssets - nonBusinessTotal);
    const ratio = `${((businessAssets / totalAssets) * 100).toFixed(2)}%`;
    corporate = { totalAssets, lines, nonBusinessTotal, businessAssets, ratio };
  }

  const appliedAssetValue = detail?.appliedAssetValue ?? deduction;
  const limit = detail?.appliedLimit ?? resolveFarmingDeductionLimit(deathDate);
  const target = rows.length > 0 ? (personalTotal ?? 0) + (corporateTarget ?? 0) : appliedAssetValue;

  const notes: string[] = [];
  if (rows.length === 0) {
    notes.push("서식에 적을 영농 분류 재산이 없어 가-1·가-2를 비우고, 직접 입력한 금액을 ⑧에 적었습니다.");
  } else if (appliedAssetValue !== target || deduction !== Math.min(target, limit)) {
    notes.push(
      `⑩은 세액 계산에 쓴 공제액이며, 직접 입력한 영농상속재산가액 ${won(appliedAssetValue)}으로 계산했습니다(⑧과 다릅니다). 가-1·가-2에 없는 재산이 있으면 인쇄 후 적으세요.`,
    );
  }
  if (limit !== 3_000_000_000) {
    notes.push("⑨는 상속개시일 당시 한도입니다(서식 인쇄값은 현행 30억원).");
  }
  if (stocks.length > 1) {
    notes.push(
      `법인 주식이 ${stocks.length}건이라 ④~⑦을 비우고, 가-2(③×⑦)에는 재산별로 계산한 금액의 합계를 적었습니다.`,
    );
  } else if (stocks.length === 1 && !corporate) {
    notes.push("법인 총자산가액을 입력하지 않아 ④~⑦을 비웠습니다.");
  }
  // ⑦은 소수 둘째 자리 표시 — 나누어떨어지지 않으면 ③×⑦ 검산값이 가-2와 다르다
  if (corporate && (BigInt(corporate.businessAssets) * BigInt(10_000)) % BigInt(corporate.totalAssets) !== BigInt(0)) {
    notes.push("⑦은 소수 둘째 자리까지 적은 값이며, 가-2(③×⑦)는 ⑥÷④를 반올림하지 않고 계산한 금액입니다.");
  }
  if (corporateRows.some((r) => r.shares && r.perShare && r.shares * r.perShare !== r.amount)) {
    notes.push("「1주당 가액 등」은 최대주주 할증을 반영하기 전의 종가평균이라, 주식수를 곱한 금액이 가액과 다릅니다.");
  }
  const shareOnly = rows.some((r) => r.value !== r.fullValue || r.grossValue < r.rawValue);
  const mortgaged = rows.some((r) => r.mortgage > 0);
  if (shareOnly || mortgaged) {
    const legalShare = rows.some((r) => r.undivided && r.grossValue < r.rawValue)
      ? " 협의분할을 입력하지 않은 재산은 법정상속분 기준입니다."
      : "";
    const basis = mortgaged ? "받는 몫에서 담보채무를 뺀 금액" : "받는 몫";
    notes.push(`가액은 영농상속인이 ${basis}입니다.${legalShare}`);
  }

  const who = farmingHeirs(heirs ?? [], farming, deathDate, rows);
  return {
    decedentName: decedentName || undefined,
    decedentResidentNumber: decedentResidentNumber || undefined,
    heirName: who.map((h) => h.name).filter(Boolean).join(", ") || undefined,
    heirResidentNumber: who.length === 1 ? who[0].residentNumber || undefined : undefined,
    personalRows,
    personalTotal,
    corporateRows,
    corporateTotal,
    corporate,
    corporateTarget,
    target,
    limit,
    deduction,
    notes,
  };
}
