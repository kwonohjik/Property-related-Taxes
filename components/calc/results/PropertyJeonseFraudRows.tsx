"use client";

import { TaxRow, formatKRW } from "./PropertyTaxRow";
import { jeonseFraudPropertyArticle } from "@/lib/tax-engine/legal-codes";
import type { PropertyJeonseFraudReductionEcho } from "@/lib/tax-engine/types/property-jeonse-fraud.types";

/**
 * 재산세 결과 — 전세사기피해주택 경감(지방세특례제한법 §36의4) 행.
 * 경감 판정·금액은 엔진 echo(`jeonseFraudReduction`)를 그대로 보여 준다(이 파일은 계산하지 않는다).
 * 불성립(applied=false)이면 사유는 경고 목록이 보여 주므로 행을 그리지 않는다.
 * 1세대 1주택 특례세율과 겹친 경우(`duplicate`)만 어느 쪽을 적용했는지 한 줄을 남긴다(지방세법 §111의2④).
 */
export function JeonseFraudTaxRows({
  jf,
  determinedTax,
  targetDate,
}: {
  jf: PropertyJeonseFraudReductionEcho | undefined;
  /** 결과의 과세기준일(YYYY-MM-DD) — 항 번호 선택(2026년 과세분까지 ②) */
  targetDate: string;
  /** 경감 후 확정세액 (result.determinedTax) */
  determinedTax: number;
}) {
  const duplicateNote = jf?.duplicate && (
    <p className="px-4 py-2 text-caption text-muted-foreground" data-testid="pt-one-house-duplicate-note">
      {jf.applied ? "1세대 1주택 특례세율 미적용" : "전세사기피해주택 경감 미적용"} — 지방세법 §111의2④ 중복 배제. 재산세(도시지역분
      포함) 특례세율 {formatKRW(jf.duplicate.oneHouseSpecialTax)} · 경감 {formatKRW(jf.duplicate.jeonseReductionTax)} 중 적은 쪽을
      적용했습니다.
    </p>
  );
  if (!jf?.applied || jf.reductionRate == null || jf.reductionAmount == null) return duplicateNote || null;
  const pct = Math.round(jf.reductionRate * 100);
  return (
    <>
      {duplicateNote}
      <TaxRow
        label={`전세사기피해주택 재산세 경감 (${pct}%)`}
        amount={-jf.reductionAmount}
        sub
        note={`${jeonseFraudPropertyArticle(Number(targetDate.slice(0, 4)))} · 전용 ${jf.exclusiveArea}㎡ · 경감기간 ${jf.firstLiabilityYear}~${jf.periodEndYear}년분 · 경감 전 본세 ${formatKRW(jf.determinedTaxBeforeReduction ?? 0)} 에서 차감`}
      />
      <TaxRow label="확정세액 (경감 후)" amount={determinedTax} highlight />
    </>
  );
}

/** 도시지역분 경감 후 행 — 도시지역분을 부과하고 경감했을 때만 */
export function JeonseFraudUrbanRow({
  jf,
  urbanAreaTax,
}: {
  jf: PropertyJeonseFraudReductionEcho | undefined;
  /** 경감 후 도시지역분 (result.surtax.urbanAreaTax) */
  urbanAreaTax: number;
}) {
  if (!jf?.applied || jf.urbanAreaTaxBeforeReduction == null || jf.urbanReductionAmount == null) return null;
  return (
    <TaxRow
      label="도시지역분 경감 후 (전세사기피해주택)"
      amount={urbanAreaTax}
      sub
      note={`경감 전 ${formatKRW(jf.urbanAreaTaxBeforeReduction)} − 경감 ${formatKRW(jf.urbanReductionAmount)} · 도시지역분 경감은 확인 필요`}
    />
  );
}
