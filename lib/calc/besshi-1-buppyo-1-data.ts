/**
 * besshi-1-buppyo-1-data — 별지 제1호서식 부표 1 가업상속재산명세서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제1호서식 부표 1 <개정 2025. 3. 21.>
 * ①~⑦은 작성방법 1~6대로 자산 카드에서 구하고, ⑪은 세액 계산에 쓴 가업상속공제액이다.
 * 공제액(또는 재산가액)을 직접 입력한 경우 서식 산식과 다를 수 있어 주석으로 알린다(사용자 결정 2026-12-29).
 */

import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { resolveNonBusinessAssetLines, calcCorporateStockAdjustedValue } from "@/lib/tax-engine/property-valuation-corporate";
import { deductFromFamilyBusinessAsset } from "@/lib/tax-engine/deductions/family-business-value";
import { familyBusinessLeasedValue } from "@/lib/tax-engine/deductions/family-business-value";
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";

export type Bfb1AssetKind = "토지" | "건축물" | "기계장치" | "기타";

/** 값을 알 수 없는 칸은 null(빈칸). 추정하지 않는다 */
export interface Besshi1Buppyo1Data {
  /** 가. 소득세법 가업 — 법인가업이면 null */
  individual: { rows: { kind: Bfb1AssetKind; value: number; debt: number; target: number }[]; total: number } | null;
  /** 나. 법인세법 가업 — 개인가업이거나 채울 수 없으면 null */
  corporate: {
    stockValue: number; // ②
    totalAssets: number | null; // ③
    lines: ReturnType<typeof resolveNonBusinessAssetLines> | null; // ㉮~㉲
    nonBusinessTotal: number | null; // ④
    businessAssets: number | null; // ⑤
    ratio: string; // ⑥
    target: number | null; // ⑦
  } | null;
  /** 다. 한도액 — 기업이 둘 이상이면 null */
  limit: { operatingYears: number; target: number; cap: number; deduction: number } | null;
  /** 라. 중견기업 200% — 판정한 경우만 */
  medium: { otherEstate: number; cap200pct: number; difference: number } | null;
  notes: string[];
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

function assetKind(e: EstateItem): Bfb1AssetKind {
  if (e.familyBusinessCategory === "business_equipment") return "기계장치";
  if (e.familyBusinessCategory === "business_real_estate") {
    if (e.category === "real_estate_land") return "토지";
    if (e.category === "real_estate_building") return "건축물";
  }
  return "기타";
}

/** 가업상속공제가 없으면 null — 별지 제1호서식 본체(buildBesshi1Data)와 같은 조건 */
export function buildBesshi1Buppyo1Data(
  result: InheritanceTaxResult,
  estateItems: EstateItem[] | undefined,
  familyBusinessInput?: FamilyBusinessInheritanceInput,
  deathDate?: string,
): Besshi1Buppyo1Data | null {
  const fbd = result.deductionDetail?.familyBusinessDetail;
  if (!fbd || fbd.deduction <= 0 || (result.deductionDetail.familyBusinessDeduction ?? fbd.deduction) <= 0) return null;

  const excluded = new Set(fbd.excludedEstateItemIds);
  const assets = (estateItems ?? []).filter((e) => e.familyBusinessCategory != null && !excluded.has(e.id));
  const shareOf = new Map((fbd.heirShare?.assets ?? []).map((x) => [x.estateItemId, x]));
  const notes: string[] = [];

  /** 자산 1건 중 가업상속인이 받은 몫 — 평가액(빼기 전)·그 자산의 담보채무·대상금액(둘 다 뺀 가액) */
  const received = (e: EstateItem) => {
    const valued =
      result.valuationResults.find((v) => v.estateItemId === e.id)?.valuatedAmount ?? resolveEstateItemValue(e, deathDate);
    // 타인에게 임대한 부분은 가업용 자산의 가액이 아니다(상증령 §15⑤1호) — ㉯에 싣지 않는다
    const debtWhole =
      Math.max(0, valued - familyBusinessLeasedValue(e)) - deductFromFamilyBusinessAsset(e, valued, deathDate);
    const share = shareOf.get(e.id);
    if (!share) return { value: valued, debt: debtWhole, net: deductFromFamilyBusinessAsset(e, valued, deathDate) };
    const ids = share.receiverIds ?? fbd.heirShare!.heirIds;
    const part = ids.reduce((sum, id) => sum + (share.weights[id] ?? 0), 0);
    const ofPart = (n: number) => (part >= share.weightTotal ? n : safeMultiplyThenDivide(n, part, share.weightTotal));
    return {
      value: ofPart(valued),
      debt: ofPart(debtWhole),
      net: ids.reduce((sum, id) => sum + (share.byHeir[id] ?? 0), 0),
    };
  };

  const multiple =
    !!fbd.multipleBusinessDetail || (!fbd.usedDirectInput && (familyBusinessInput?.additionalFamilyBusinesses?.length ?? 0) > 0);
  const stocks = assets.filter((e) => e.familyBusinessCategory === "corporate_stock");
  const isCorporate = (familyBusinessInput?.businessType ?? (stocks.length > 0 ? "corporate" : "individual")) === "corporate";

  let individual: Besshi1Buppyo1Data["individual"] = null;
  let corporate: Besshi1Buppyo1Data["corporate"] = null;

  if (multiple) {
    notes.push("가업이 둘 이상이면 서식은 가업마다 작성합니다. 가·나·다는 비웠으니 인쇄 후 작성합니다.");
  } else if (!isCorporate) {
    const sums = new Map<Bfb1AssetKind, { value: number; debt: number; target: number }>();
    for (const e of assets) {
      const { debt, net } = received(e);
      const s = sums.get(assetKind(e)) ?? { value: 0, debt: 0, target: 0 };
      // ㉮ = 대상금액 + 담보채무 — 안분 끝수가 ㉯에 섞이지 않는다
      sums.set(assetKind(e), { value: s.value + net + debt, debt: s.debt + debt, target: s.target + net });
    }
    const rows = [...sums].map(([kind, s]) => ({ kind, ...s }));
    if (rows.length > 0) individual = { rows, total: rows.reduce((t, r) => t + r.target, 0) };
    else notes.push("가업으로 분류한 자산이 없어 가. 표를 비웠습니다.");
    const leasedTotal = assets.reduce((sum, e) => sum + familyBusinessLeasedValue(e), 0);
    if (leasedTotal > 0) {
      notes.push(
        `가. ㉮ 금액은 타인에게 임대한 부분 가액을 뺀 금액입니다(상증령 §15⑤1호 「가업에 직접 사용」). 입력한 임대 부분 가액 ${won(leasedTotal)}(자산 전체 기준).`,
      );
    }
  } else if (stocks.length === 1) {
    const item = stocks[0];
    const stockValue = received(item).value;
    const total = item.corporateTotalAssets || null;
    const lines = total ? resolveNonBusinessAssetLines(item.corporateNonBusinessAssets, deathDate) : null;
    const nonBusinessTotal = lines ? lines.land + lines.rented + lines.loans + lines.excessCash + lines.financial : null;
    const businessAssets = total && nonBusinessTotal !== null ? Math.max(0, total - nonBusinessTotal) : null;
    corporate = {
      stockValue,
      totalAssets: total,
      lines,
      nonBusinessTotal,
      businessAssets,
      ratio: total && businessAssets !== null ? `${((businessAssets / total) * 100).toFixed(2)}%` : "",
      target: total
        ? calcCorporateStockAdjustedValue(stockValue, total, item.corporateNonBusinessAssets, deathDate).adjustedValue
        : null,
    };
    if (!total) notes.push("재산 입력의 가업 법인 주식에 총자산가액·사업무관자산을 넣으면 ③~⑦이 채워집니다.");
  } else {
    notes.push("가업 법인 주식이 한 건이 아니라 나. 표를 비웠습니다. 인쇄 후 작성합니다.");
  }

  const target = corporate?.target ?? individual?.total ?? fbd.finalValue;
  const limit = multiple
    ? null
    : { operatingYears: fbd.operatingYears, target, cap: fbd.appliedCap, deduction: fbd.deduction };
  if (limit && limit.deduction !== Math.min(limit.target, limit.cap)) {
    notes.push(
      `⑪은 세액 계산에 쓴 공제액 ${won(limit.deduction)}입니다. ⑨와 ⑩ 중 적은 금액(${won(Math.min(limit.target, limit.cap))})과 다릅니다.` +
        (fbd.usedDirectInput || fbd.manualValue !== undefined ? " 직접 입력한 금액으로 계산했습니다." : ""),
    );
  }

  const guard = fbd.mediumGuard?.active ? fbd.mediumGuard : undefined;
  return {
    individual,
    corporate,
    limit,
    medium: guard
      ? { otherEstate: guard.otherEstateNet, cap200pct: guard.cap200pct, difference: guard.otherEstateNet - guard.cap200pct }
      : null,
    notes,
  };
}
