/**
 * 겸용주택 결과 ② 주택부분 — 고가주택 판정 · 12억 초과 안분 후 과세대상 양도차익 행(`MixedUseCalculationSections.tsx`에서 분리 · 800줄 정책 ·
 * 그 파일이 784줄 위험구간이라 SR1225-136 바꾼 부분 행을 더하기 전에 옮겼다). 엔진 echo를 그대로 읽는다(재도출 금지).
 */
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { MIXED_USE } from "@/lib/tax-engine/legal-codes/transfer-mixed-use";
import { MixedUseExtensionExemptRow } from "@/components/calc/results/mixed-use/MixedUseExtensionLandRows";
import { MixedUseExtensionProratedFormula } from "@/components/calc/results/mixed-use/MixedUseExtensionLandRows";
import { MixedUseExtensionBelowThresholdFormula } from "@/components/calc/results/mixed-use/MixedUseExtensionLandRows";
import { MixedUseUsageChangeExemptRow } from "@/components/calc/results/mixed-use/MixedUseUsageChangeRows";
import { MixedUseUsageChangeProratedFormula } from "@/components/calc/results/mixed-use/MixedUseUsageChangeRows";
import { fmt, fmtPlain, Row, Frac, FLine } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";

export function MixedUseHighValueRows({
  breakdown,
  bgHousingOn,
}: {
  breakdown: MixedUseGainBreakdown;
  /** 부담부증여에서 주택분 양도가 있는가 — 없으면 「해당 없음」 한 줄 */
  bgHousingOn: boolean;
}) {
  const { apportionment: a, housingPart: h } = breakdown;
  return (
    <>
      {/*
        OH-61 — 이 행은 엔진이 **실제로 쓴** 규칙·분모를 읽는다(재도출 금지):
          · 비과세 미적용(`non_one_house_full_taxation`) — 안분 없이 전액이 과세대상이다.
          · 12억 초과 안분 — 분모는 엔진 echo `highValueBase`(공유지분이면 물건 전체 주택분, 영 §156①).
          · L-10 — 판정 분모가 다르면 엔진 echo `highValueJudgmentBase`(건물 전체, 영 §156②)를 따로 그린다.
      */}
      {!bgHousingOn ? (
        <Row label="고가주택 판정: 해당 없음 (주택분 양도 없음)" value="-" />
      ) : h.isExempt && h.usageChangePart ? (
        <MixedUseUsageChangeExemptRow h={h} />
      ) : h.isExempt && h.laterLandExemptExcluded ? (
        // #2141 — 나중에 취득한 부수토지가 보유요건(영 §154①) 미만이면 토지분은 비과세 대상이 아니다. 건물분만 비과세.
        <Row
          label="12억 이하 → 건물분 비과세 · 나중에 취득한 부수토지분 과세"
          value={fmt(h.proratedTaxableGain)}
          formula={`부수토지 양도차익 ${fmtPlain(h.landTransferGain)}${
            h.nonBusinessTransferredGain > 0
              ? ` - 비사업용 이전분 ${fmtPlain(h.nonBusinessTransferredGain)}`
              : ""
          } — 주택보다 나중에 취득해 보유기간이 보유요건(소득세법 시행령 §154①)에 못 미치므로 비과세에서 제외`}
        />
      ) : h.isExempt && h.extensionLandPart ? (
        <MixedUseExtensionExemptRow h={h} />
      ) : h.isExempt ? (
        <Row label="12억 이하 → 전액 비과세" value="0" />
      ) : breakdown.calculationRoute.highValueRule === "non_one_house_full_taxation" ? (
        <Row
          label="1세대1주택 비과세 미적용 → 과세대상 양도차익 (전액)"
          value={fmt(h.proratedTaxableGain)}
          formula={`주택 양도차익 ${fmtPlain(h.transferGain)}${
            h.nonBusinessTransferredGain > 0
              ? ` - 비사업용 이전분 ${fmtPlain(h.nonBusinessTransferredGain)}`
              : ""
          } — 비과세 요건 미충족이라 12억 초과분 안분을 하지 않습니다`}
        />
      ) : (
        (() => {
          const base = h.highValueBase ?? a.housingTransferPrice;
          const baseLabel =
            a.wholeHousingTransferPrice !== undefined ? "물건 전체 주택분 양도가액" : "주택 양도가액";
          // L-10 — 판정(건물 전체, 영 §156②)과 산식(주택 부분, 영 §160① 괄호)의 분모가 다르면 판정 행을 먼저 그린다.
          const judged = h.highValueJudgmentBase;
          return (
            <>
              {judged !== undefined && (
                <Row
                  label="고가주택 판정 — 건물 전체 실지거래가액"
                  value={fmt(judged)}
                  formula={`주택 연면적 > 주택 외 연면적 → 주택 외 부분 포함 12억 초과 → 고가주택 (${MIXED_USE.HIGH_VALUE_WHOLE_BUILDING})`}
                />
              )}
              <Row
                label="12억 초과 안분 후 과세대상 양도차익"
                value={fmt(h.proratedTaxableGain)}
                formula={
                  h.usageChangePart ? (
                    <MixedUseUsageChangeProratedFormula h={h} base={base} baseLabel={baseLabel} />
                  ) : base <= 1_200_000_000 && h.laterLandExemptExcluded ? (
                    // R-c02-03 후속 — L-10(건물 전체로 고가 · 주택분 ≤ 12억)이어도 나중 토지분은 전액 과세(엔진 landProratio = 1), 건물분은 0.
                    `부수토지 양도차익 ${fmtPlain(h.landTransferGain - h.nonBusinessTransferredGain)} 전액${
                      h.nonBusinessTransferredGain > 0 ? ` (비사업용 이전분 ${fmtPlain(h.nonBusinessTransferredGain)} 제외)` : ""
                    } + 건물분 ${fmtPlain(h.buildingTransferGain)} × 0 (${baseLabel} ${fmtPlain(base)} ≤ 12억 → 건물분 12억 초과분 없음 — ${MIXED_USE.HIGH_VALUE_FORMULA_HOUSING_ONLY})`
                  ) : base <= 1_200_000_000 && h.extensionLandPart ? (
                    // RO2612 r2-transfer-new-06 — L-10 + 증축: 증축 증가분은 보유요건 미달로 전액 과세(엔진), 나머지 주택분은 12억 초과분이 없어 0.
                    <MixedUseExtensionBelowThresholdFormula
                      h={h}
                      note={`${baseLabel} ${fmtPlain(base)} ≤ 12억 → 12억 초과분 없음 — ${MIXED_USE.HIGH_VALUE_FORMULA_HOUSING_ONLY}`}
                    />
                  ) : base <= 1_200_000_000 ? (
                    `${baseLabel} ${fmtPlain(base)} ≤ 12억 → 12억 초과분 없음 — 산식은 주택 부분만 (${MIXED_USE.HIGH_VALUE_FORMULA_HOUSING_ONLY})`
                  ) : h.laterLandExemptExcluded ? (
                    // R-c02-03 — 나중에 취득한 부수토지분은 보유요건 미달로 안분하지 않고 전액 과세, 건물분만 안분(엔진 landProratio = 1).
                    <FLine>
                      부수토지 양도차익 {fmtPlain(h.landTransferGain - h.nonBusinessTransferredGain)} 전액
                      {h.nonBusinessTransferredGain > 0 ? ` (비사업용 이전분 ${fmtPlain(h.nonBusinessTransferredGain)} 제외)` : ""}
                      {" "}+ 건물분 {fmtPlain(h.buildingTransferGain)} ×{" "}
                      <Frac top={`${baseLabel} ${fmtPlain(base)} - 12억`} bottom={`${baseLabel} ${fmtPlain(base)}`} />
                    </FLine>
                  ) : h.extensionLandPart ? (
                    <MixedUseExtensionProratedFormula h={h} />
                  ) : h.highValueExcessRuling ? (
                    // 재산세제과-915(2011.10.27.) 회신 방식 — 엔진 echo를 그대로 읽는다(안분 후 값에서 초과분을 한 번만 뺀다).
                    <FLine>
                      기준면적 이내 토지분 [전체 부수토지 양도차익 {fmtPlain(h.highValueExcessRuling.wholeLandGain)} ×{" "}
                      <Frac
                        top={`${baseLabel} ${fmtPlain(base)} - 12억`}
                        bottom={`${baseLabel} ${fmtPlain(base)}`}
                      />
                      {" "}= {fmtPlain(h.highValueExcessRuling.wholeLandProrated)} - 비사업용 이전분 {fmtPlain(h.nonBusinessTransferredGain)}
                      {h.highValueExcessRuling.wholeLandProrated - h.nonBusinessTransferredGain < 0 ? " (음수여서 0)" : ""}
                      {" "}= {fmtPlain(h.highValueExcessRuling.landTaxableGain)}] + 건물분 {fmtPlain(h.buildingTransferGain)} ×{" "}
                      <Frac
                        top={`${baseLabel} ${fmtPlain(base)} - 12억`}
                        bottom={`${baseLabel} ${fmtPlain(base)}`}
                      />
                      {" "}(기획재정부 재산세제과-915, 2011.10.27. 회신 방식)
                    </FLine>
                  ) : (
                    <FLine>
                      (주택 양도차익 {fmtPlain(h.transferGain)}
                      {h.nonBusinessTransferredGain > 0
                        ? ` - 비사업용 이전분 ${fmtPlain(h.nonBusinessTransferredGain)}`
                        : ""}
                      ) ×{" "}
                      <Frac
                        top={`${baseLabel} ${fmtPlain(base)} - 12억`}
                        bottom={`${baseLabel} ${fmtPlain(base)}`}
                      />
                    </FLine>
                  )
                }
              />
            </>
          );
        })()
      )}
    </>
  );
}
