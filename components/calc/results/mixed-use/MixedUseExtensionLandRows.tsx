/**
 * ⑦ 겸용주택 주택 부분 증축(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §11) — 늘어난 주택부수토지 몫의 산식 행.
 * 엔진 echo(`housingPart.extensionLandPart`)를 그대로 읽는다(재도출 금지). `MixedUseCalculationSections.tsx`가 739줄이라 따로 둔다.
 */
import type { MixedUseCommercialPart, MixedUseHousingPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { fmt, fmtPlain, Row, Frac, FLine } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";

type Ext = NonNullable<MixedUseHousingPart["extensionLandPart"]>;

function ExtensionShareFormula({ h, ext }: { h: MixedUseHousingPart; ext: Ext }) {
  return (
    <>
      증축으로 늘어난 주택부수토지분 {fmtPlain(ext.gain)} = 한도 내 부수토지 양도차익 {fmtPlain(h.landTransferGain - h.nonBusinessTransferredGain)} ×{" "}
      <Frac top={`늘어난 면적 ${ext.addedArea.toFixed(2)}㎡`} bottom={`한도 내 면적 ${ext.withinLimitArea.toFixed(2)}㎡`} />
    </>
  );
}

/** 12억 이하(전액 비과세) — 건물분·나머지 토지분은 비과세, 증축 증가분만 과세. */
export function MixedUseExtensionExemptRow({ h }: { h: MixedUseHousingPart }) {
  const ext = h.extensionLandPart;
  if (!ext) return null;
  return (
    <Row
      label="12억 이하 → 비과세 · 증축으로 늘어난 주택부수토지분 과세"
      value={fmt(h.proratedTaxableGain)}
      formula={
        <FLine>
          <ExtensionShareFormula h={h} ext={ext} /> — 증축일부터 보유요건(소득세법 시행령 §154①)에 못 미쳐 비과세에서 제외(국세청 재일46014-2028)
        </FLine>
      }
    />
  );
}

/** 12억 초과 — 증축 증가분은 안분 없이 전액, 나머지는 12억 초과 안분(엔진 `buildHousingPart`와 같은 순서). */
export function MixedUseExtensionProratedFormula({ h }: { h: MixedUseHousingPart }) {
  const ext = h.extensionLandPart;
  if (!ext) return null;
  return (
    <FLine>
      <ExtensionShareFormula h={h} ext={ext} /> 전액 + 나머지 주택분 12억 초과 안분 {fmtPlain(h.proratedTaxableGain - ext.gain)}
    </FLine>
  );
}

/**
 * L-10(건물 전체로 고가 · 주택분 양도가액 ≤ 12억) — 증축 증가분은 전액 과세, 나머지 주택분은 12억 초과분이 없어 0(엔진 proratio 0 · RO2612 r2-transfer-new-06).
 * `note`는 호출부의 「≤ 12억 → 12억 초과분 없음」 문구(판정 분모·근거 상수 포함)다.
 */
export function MixedUseExtensionBelowThresholdFormula({ h, note }: { h: MixedUseHousingPart; note: string }) {
  const ext = h.extensionLandPart;
  if (!ext) return null;
  return (
    <FLine>
      <ExtensionShareFormula h={h} ext={ext} /> 전액 + 나머지 주택분 × 0 ({note})
    </FLine>
  );
}

/** §154③ 본문으로 주택이 된 상가 부분 — 건물분·나머지 토지분 비과세, 증축 증가분 토지 몫만 과세(장특은 그 상가 토지분 종전 공제율 · Q-11 a). */
export function MixedUseExtensionCommercialRow({
  c,
  ext,
  commercialNbGain = 0,
}: {
  c: MixedUseCommercialPart;
  ext: Ext | undefined;
  /** 상가 토지분 중 배율 초과(비사업용 토지)로 옮긴 몫 — 엔진 echo `nonBusinessLandPart.commercialLandTransferredGain`(OH-17). 엔진은 이 몫을 뺀 토지분에 면적 비율을 곱한다. */
  commercialNbGain?: number;
}) {
  if (c.extensionLandGain === undefined || !ext) return null;
  return (
    <Row
      label="주택으로 봄 → 비과세 · 증축으로 늘어난 주택부수토지분 과세"
      value={fmt(c.incomeAmount)}
      highlight
      formula={
        <FLine>
          주택 연면적이 주택 외 연면적보다 커 건물 전부를 주택으로 봅니다(소득세법 시행령 §154③ 본문). 증축으로 늘어난 주택부수토지분{" "}
          {fmtPlain(c.extensionLandGain)} = 상가 토지분 양도차익 {fmtPlain(c.landTransferGain - commercialNbGain)}
          {commercialNbGain !== 0 ? ` (배율 초과 몫 ${fmtPlain(commercialNbGain)} 제외)` : ""} ×{" "}
          <Frac top={`늘어난 면적 ${ext.addedArea.toFixed(2)}㎡`} bottom={`한도 내 면적 ${ext.withinLimitArea.toFixed(2)}㎡`} /> — 증축일부터 보유요건에
          못 미쳐 과세(국세청 재일46014-1298) · 장기보유특별공제 {fmtPlain(c.longTermDeductionAmount)} 차감
        </FLine>
      }
    />
  );
}
