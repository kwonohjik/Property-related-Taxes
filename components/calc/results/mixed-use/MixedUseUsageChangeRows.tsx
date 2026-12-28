/**
 * ⑦ SR1225-136 — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분을 비과세에서 떼어 과세한 산식 행(부동산거래관리과-1405).
 * 엔진 echo(`housingPart.usageChangePart`)를 그대로 읽는다(재도출 금지) — 증축 증가분 행(`MixedUseExtensionLandRows.tsx`)과 같은 방식.
 * 바꾼 부분은 안분 없이 전액, 나머지(당초 주택분 등)는 그 밖의 과세대상 양도차익이다(엔진 `buildHousingPart`와 같은 순서).
 */
import type { MixedUseHousingPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { fmt, fmtPlain, Row, Frac, FLine } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";
import { mixedUsageChangeLthdRateText } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { mixedUsageChangeLthdSplit } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { mixedPartLthdExpr } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { isLthdExclusionClause4Era } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "@/lib/tax-engine/legal-codes/transfer-amendment-2027";

type Chg = NonNullable<MixedUseHousingPart["usageChangePart"]>;

/** SR1225-136(결정 14) — 바꾼 부분 장특 배제 문구(결과 화면 · 상세명세서 공용). 호 번호는 적지 않는다 — 2주택은 영 §167의10①15호, 3주택 이상은 §167의3①13호 등 세대마다 다르다(D2-R3). */
export function usageChangeSurchargeLthdText(transferDate?: string): string {
  // SR1225-63 — 2028.1.1. 이후 양도는 근거가 §95④ 2호이고 주택분의 공제 이름은 「장기거주 소득공제」다
  const [name, basis] = isLthdExclusionClause4Era(transferDate)
    ? ["장기거주 소득공제", TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE]
    : ["장기보유특별공제", "소득세법 §95② 본문 괄호"];
  return `다주택 중과 대상이라 ${name} 배제(${basis}·§104⑦ — 당초 주택분과 달리 1세대1주택 의제 주택의 중과 배제 없음 · 확인 필요)`;
}

function UsageChangeShareFormula({ h, u }: { h: MixedUseHousingPart; u: Chg }) {
  // 엔진은 부수토지(비사업용 이전분 · 증축 증가분을 뺀 몫)와 건물을 각각 면적 비율로 나눈다
  const landBase = h.landTransferGain - h.nonBusinessTransferredGain - (h.extensionLandPart?.gain ?? 0);
  return (
    <>
      상가에서 주택으로 바꾼 부분 {fmtPlain(u.landGain + u.buildingGain)} = (부수토지 양도차익 {fmtPlain(landBase)} + 건물 양도차익{" "}
      {fmtPlain(h.buildingTransferGain)}) ×{" "}
      <Frac top={`바꾼 면적 ${u.changedArea.toFixed(2)}㎡`} bottom={`양도 때 주택 연면적 ${u.residentialFloorArea.toFixed(2)}㎡`} /> (부수토지분{" "}
      {fmtPlain(u.landGain)} · 건물분 {fmtPlain(u.buildingGain)})
    </>
  );
}

// 엔진(`changedPartMeetsOneHouse`)은 보유 · 거주를 함께 판정한다 — 보유를 채우고 거주만 못 채워도 뗀다(D2-V8). 엔진 고지와 같은 말로 적는다.
const CARVE_BASIS =
  "바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주 — 소득세법 시행령 §154① · ⑤ 단서)을 채우지 못해 비과세에서 제외(부동산거래관리과-1405)";

/** 12억 이하(당초 주택분 비과세) — 바꾼 부분만 과세. */
export function MixedUseUsageChangeExemptRow({ h }: { h: MixedUseHousingPart }) {
  const u = h.usageChangePart;
  if (!u) return null;
  const rest = h.proratedTaxableGain - u.landGain - u.buildingGain;
  return (
    <Row
      label="12억 이하 → 당초 주택분 비과세 · 상가에서 바꾼 부분 과세"
      value={fmt(h.proratedTaxableGain)}
      formula={
        <FLine>
          <UsageChangeShareFormula h={h} u={u} /> — {CARVE_BASIS}
          {rest !== 0 ? ` + 그 밖의 주택분 과세대상 ${fmtPlain(rest)}` : ""}
        </FLine>
      }
    />
  );
}

/** 12억 초과 — 바꾼 부분은 안분 없이 전액, 12억 초과 안분은 당초 주택분에만(판정 가액은 양도 때 주택 부분 전체 — 추가 결정 5). */
export function MixedUseUsageChangeProratedFormula({ h, base, baseLabel }: { h: MixedUseHousingPart; base: number; baseLabel: string }) {
  const u = h.usageChangePart;
  if (!u) return null;
  const changed = u.landGain + u.buildingGain;
  const ext = h.extensionLandPart?.gain ?? 0;
  const original = h.proratedTaxableGain - changed - ext;
  // 나중 취득 토지 · 재산세제과-915 회신 방식이 함께 걸리면 당초 주택분 산식이 달라 값만 적는다
  const plain = !h.laterLandExemptExcluded && !h.highValueExcessRuling;
  return (
    <FLine>
      <UsageChangeShareFormula h={h} u={u} /> 전액({CARVE_BASIS})
      {ext !== 0 ? ` + 증축으로 늘어난 주택부수토지분 ${fmtPlain(ext)} 전액` : ""} + 당초 주택분 12억 초과 안분{" "}
      {plain ? (
        <>
          (주택 양도차익 {fmtPlain(h.transferGain - h.nonBusinessTransferredGain - ext)} - 바꾼 부분 {fmtPlain(changed)}) ×{" "}
          <Frac top={`${baseLabel} ${fmtPlain(base)} - 12억`} bottom={`${baseLabel} ${fmtPlain(base)}`} /> = {fmtPlain(original)}
        </>
      ) : (
        fmtPlain(original)
      )}
    </FLine>
  );
}

/**
 * 장기보유공제 행(D2-V9) — 당초 주택분(표1 또는 표2)과 바꾼 부분(표1 · 취득일부터)을 따로 적는다. 대표 율 하나(「표2, 60%」)로는
 * 바꾼 부분의 표1 공제를 설명하지 못한다. 값은 엔진 echo를 나눈 `mixedUsageChangeLthdSplit`(상세명세서 · 계산 단계와 같은 판정)을 그대로 읽는다.
 * 바꾼 부분 공제 echo가 없는 옛 결과는 undefined(종전 행). 조특법 §97의3 · §97의4 · §98의2 특례는 당초 주택분 항에만 적는다(결정 15).
 */
export function usageChangeLthdDisplay(h: MixedUseHousingPart, pct: (rate: number) => string, transferDate?: string): { label: string; formula: string } | undefined {
  const s = mixedUsageChangeLthdSplit(h);
  if (!s) return undefined;
  const label = `장기보유공제 (${mixedUsageChangeLthdRateText(h, s, pct)})`;
  const term = (gain: number, rate: string, ded: number) => `${fmtPlain(gain)} × ${rate} = ${fmtPlain(ded)}`;
  const { land: cl, building: cb } = s.changed;
  // SR1225-136(결정 14) — 바꾼 부분에만 다주택 중과가 걸리면 그 부분 장특은 배제다
  const changedText = h.usageChangePart?.surchargeLthdExcluded
    ? `바꾼 부분 ${fmtPlain(cl.gain + cb.gain)} — ${usageChangeSurchargeLthdText(transferDate)}`
    : cl.rate === cb.rate
      ? `바꾼 부분 ${term(cl.gain + cb.gain, `표1 ${pct(cl.rate)}`, cl.deduction + cb.deduction)}`
      : `바꾼 부분 토지 ${term(cl.gain, `표1 ${pct(cl.rate)}`, cl.deduction)} + 건물 ${term(cb.gain, `표1 ${pct(cb.rate)}`, cb.deduction)}`;
  const { land: ol, building: ob } = s.original;
  // 12억 이하(당초 주택분 비과세) — 공제는 바꾼 부분에만 있다
  if (ol.gain <= 0 && ob.gain <= 0) return { label, formula: changedText };
  const oe = s.originalEcho;
  const origText = s.special
    ? `당초 주택분 토지 ${mixedPartLthdExpr(oe.land)} + 건물 ${mixedPartLthdExpr(oe.building)} (${s.special} 특례)`
    : ol.rate === ob.rate
      ? `당초 주택분 ${term(ol.gain + ob.gain, `표${h.longTermDeductionTable} ${pct(ol.rate)}`, ol.deduction + ob.deduction)}`
      : `당초 주택분 토지 ${term(ol.gain, pct(ol.rate), ol.deduction)} + 건물 ${term(ob.gain, pct(ob.rate), ob.deduction)}`;
  return { label, formula: `${origText} + ${changedText}` };
}
