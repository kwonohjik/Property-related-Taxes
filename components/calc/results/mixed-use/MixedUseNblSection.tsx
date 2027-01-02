"use client";

/**
 * 겸용주택 결과 — ④ 비사업용토지(주택부수토지 배율초과) 섹션.
 *
 * `MixedUseCalculationSections.tsx`에서 분리 (800줄 정책 — 겸용 × 부담부증여 배선으로 735줄이 되어 열린 김에 분리).
 * 동작 무변경 — 순수 이동이다.
 */
import { isNbl2028Era, nblSurchargeText } from "@/lib/tax-engine/data/nbl-surcharge-rate-history";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { lthdExclusionLabel } from "@/lib/tax-engine/legal-codes/transfer-house";
import { nblExclusionBannerText } from "@/components/calc/results/transfer/nbl-surcharge-exclusion-label";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { MIXED_USE } from "@/lib/tax-engine/legal-codes/transfer-mixed-use";
import { HOUSING_MULTIPLIER_SPLIT_EFFECTIVE_DATE } from "@/lib/tax-engine/non-business-land/urban-area";
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  DivRow,
  ResultSection,
  Row,
  fmt,
  fmtPct,
  fmtPlain,
  fmtSqm,
} from "@/components/calc/results/mixed-use/MixedUseResultCardParts";

interface Props {
  nb: NonNullable<MixedUseGainBreakdown["nonBusinessLandPart"]>;
  /** 주택 토지분 양도차익 (`housingPart.landTransferGain`) */
  landTransferGain: number;
  /** 배율초과 비율 (`housingPart.nonBusinessTransferRatio`) */
  nonBusinessTransferRatio: number;
  /** 상가 토지분 양도차익 (`commercialPart.landTransferGain`) — OH-17(§154③ 본문)에서 같은 비율로 이 파트에 옮겨 온 몫의 원값 */
  commercialLandTransferGain?: number;
  /** 미등기(`total.rateBasis === "unregistered"`) — 장기보유특별공제 배제(§95② 본문 괄호, R-c02-02) */
  unregistered?: boolean;
  /** 양도일 `YYYY-MM-DD` — 배율 구분 문구의 시행일 분기(영 §168의12 · 2020.2.11. 대통령령 제30395호 부칙 §39 — 2022.1.1. 전 양도분은 종전 규정) */
  transferDate?: string;
  open: boolean;
  onToggle: () => void;
}

export function MixedUseNblSection({ nb, landTransferGain, nonBusinessTransferRatio, commercialLandTransferGain, unregistered, transferDate, open, onToggle }: Props) {
  // V10-BX09 — OH-17(§154③ 본문)이면 한도는 「전체 토지 × 건물 전체 정착면적」, 양도차익은 주택·상가 토지분의 합이다. 문구가 한 가지로 고정되면 값과 어긋난다.
  // 「지방세법」 §106②2호 1구 경로(`basis: "unit_gu_106_2"`)도 한도가 «전체 토지 × 건물 전체 정착면적»이다 — 근거만 다르다(영 §154③ 본문이 아니다).
  const unitGu = nb.excessBasis?.basis === "unit_gu_106_2";
  const unitDong = nb.excessBasis?.basis === "unit_dong_106_2";
  const whole = nb.excessBasis?.wholeBuildingDeemedHouse === true || unitGu;
  const addPct = Math.round(nb.additionalRate * 100);
  // 상가 부수토지 기준면적 판정(「지방세법 시행령」 §101①2호·②) — 주택 배율 초과가 없어도 이 판정만으로 파트가 생길 수 있다.
  const site = nb.commercialSite;
  // R-c02-06 — 배율 구분은 영 §168의12 각 호·목 그대로 적는다. 엔진(`getHousingMultiplier`)과 같은 상수·같은 변환으로 양도일을 가른다.
  const trnDate = toOptionalDate(transferDate);
  const preSplit = trnDate !== undefined && trnDate < HOUSING_MULTIPLIER_SPLIT_EFFECTIVE_DATE;
  // 2028.1.1. 이후 비사업용 토지 — §95④3호 배제(비사업용으로 보지 않는 초과분은 유지).
  const lthdExcluded2028 = isNbl2028Era(transferDate) && !nb.deemedBusiness;
  return (
    <ResultSection
      title={site ? "④ 비사업용토지 (부수토지 기준면적 초과)" : "④ 비사업용토지 (주택부수토지 배율초과)"}
      basis={site ? `${NBL.MAIN} + ${MIXED_USE.LAND_RATIO} + ${NBL.BUILDING_SITE_MULTIPLIER}` : `${NBL.MAIN} + ${MIXED_USE.LAND_RATIO}`}
      open={open}
      onToggle={onToggle}
    >
      {nb.excessArea > 0 && (
        <>
      <Row
        label={`적용 배율`}
        value={`${nb.appliedMultiplier}배`}
        formula={
          preSplit
            ? "도시지역 안의 토지 5배 / 그 밖의 토지 10배 (2022.1.1. 전 양도 — 종전 규정)"
            : "도시지역 안: 수도권 주거·상업·공업지역 3배 / 수도권 녹지지역 5배 / 수도권 밖 5배 · 그 밖의 토지 10배"
        }
      />
      <Row
        label="배율초과 면적"
        value={fmtSqm(nb.excessArea)}
        formula={
          whole && nb.excessBasis
            ? `전체 토지 ${fmtPlain(nb.excessBasis.landArea)}㎡ - (건물 전체 정착면적 ${fmtPlain(nb.excessBasis.footprintArea)}㎡ × ${nb.appliedMultiplier}배) — ${unitGu ? `1구의 건물이고 주거용 면적이 전체의 50% 이상이라 토지 전부가 주택 부수토지(「${MIXED_USE.HOUSE_RANGE_106_2_GU}」)` : "주택 연면적이 더 커 토지 전부가 주택 부수토지(시행령 §154③ 본문)"}`
            : unitDong
              ? `주택부수토지 면적 - (주택 정착면적 × 배율) — 1동의 건물이라 주택 부속토지는 주거용 부분만입니다(「${MIXED_USE.HOUSE_RANGE_106_2_DONG}」). 비과세 한도를 넘는 상가 토지분은 ${site?.oh17Dong ? "아래 상가 부수토지 기준면적 판정으로 나눕니다" : "비사업용 토지가 아니라 상가 토지로 과세합니다"}`
              : "주택부수토지 면적 - (주택 정착면적 × 배율)"
        }
      />
        </>
      )}
      {site && (
        <>
          {site.unapprovedBuilding ? (
            <Row
              label="상가 부수토지 면적 (허가·사용승인 미이행 — 전부 비사업용)"
              value={fmtSqm(site.excessArea)}
              formula={`허가·사용승인을 받지 않은 건축물의 부속토지는 별도합산과세대상이 아니라 상가 부수토지 ${fmtPlain(site.landArea)}㎡ 전부가 비사업용 토지입니다(「지방세법 시행령」 제101조 제1항 단서 · 「소득세법」 제104조의3 제1항 제4호 나목)`}
            />
          ) : (
            <>
              <Row
                label="상가 몫 건축물 바닥면적"
                value={fmtSqm(site.allocatedBaseArea)}
                formula={`건물 전체 바닥면적 ${fmtPlain(site.buildingBaseArea)}㎡ × 상가(주택 외) 연면적이 전체 연면적에서 차지하는 비율 — 복합용도 건축물의 안분(「소득세법 시행령」 제168조의11 제6항 제1호). 이 안분을 직접 다룬 해석례는 확인하지 못했습니다(확인 필요)`}
              />
              {site.stdPriceTest && (
                <Row
                  label="상가 건물과 토지 시가표준액(100분의 2) 비교"
                  value={site.stdPriceTest.below ? "미달" : "미달 아님"}
                  formula={`상가 건물 시가표준액 ${fmtPlain(site.stdPriceTest.buildingStdPrice)}과 상가 부수토지 시가표준액(양도시 개별공시지가 × 상가 부수토지 면적) ${fmtPlain(site.stdPriceTest.landStdPrice)}의 100분의 2를 비교 — ${site.stdPriceTest.below ? "미달이라 바닥면적을 넘는 상가 부수토지는 별도합산과세대상이 아닙니다" : "미달이 아니라 용도지역별 배율을 적용합니다"}(「지방세법 시행령」 제101조 제1항 제2호 나목). 겸용 건물에서 상가 부분끼리 비교한 방식을 직접 다룬 해석례는 확인하지 못했습니다(확인 필요)`}
                />
              )}
              <Row
                label={site.stdPriceTest?.below ? "상가 부수토지 인정 기준면적 (배율 없이 바닥면적까지)" : `상가 부수토지 인정 기준면적 (적용 배율 ${site.multiplier}배)`}
                value={fmtSqm(site.allowedLandArea)}
                formula={
                  site.stdPriceTest?.below
                    ? `상가 몫 바닥면적 ${fmtPlain(site.allocatedBaseArea)}㎡ — 시가표준액 100분의 2 미달이라 배율을 곱하지 않습니다(「지방세법 시행령」 제101조 제1항 제2호 나목)`
                    : `상가 몫 바닥면적 ${fmtPlain(site.allocatedBaseArea)}㎡ × 용도지역별 적용배율 ${site.multiplier}배 (「지방세법 시행령」 제101조 제1항 제2호·제2항)`
                }
              />
              <Row
                label="상가 부수토지 기준면적 초과 면적"
                value={fmtSqm(site.excessArea)}
                formula={`상가 부수토지 ${fmtPlain(site.landArea)}㎡ - 인정 기준면적 ${fmtPlain(site.allowedLandArea)}㎡ (초과 비율 ${fmtPct(site.nonBusinessRatio)})`}
              />
            </>
          )}
          {site.oh17Dong && (
            // OH-17 · 1동(PR-A3) — 비과세 한도 초과분과 기준면적 초과분이 겹친다. 비과세 몫을 기준면적 안쪽에 먼저 두어 작은 쪽만 비사업용(계획서 Q-C ⓐ).
            <Row
              label="비사업용으로 보는 상가 토지분 비율 (두 초과 비율 중 작은 쪽)"
              value={fmtPct(site.oh17Dong.appliedRatio)}
              formula={`비과세 한도(건물 정착면적 × 배율, 소득세법 §89①3호) 초과 비율 ${fmtPct(site.oh17Dong.limitExcessRatio)}와 기준면적 초과 비율 ${fmtPct(site.nonBusinessRatio)} 중 작은 쪽 — 비과세 한도 안의 토지를 기준면적 안쪽에 먼저 둔 계산입니다. 두 한도가 겹칠 때의 배분을 정한 규정·해석례는 확인하지 못했습니다(확인 필요)`}
            />
          )}
        </>
      )}
      <Row
        label="비사업용 양도차익"
        value={fmt(nb.transferGain)}
        formula={
          site
            ? `${nb.excessArea > 0 ? `주택 토지분 양도차익 ${fmtPlain(landTransferGain)} × 배율초과 비율 ${fmtPct(nonBusinessTransferRatio)} + ` : ""}상가 부수토지분 양도차익 ${fmtPlain(commercialLandTransferGain ?? 0)} × ${site.oh17Dong ? `비사업용으로 보는 비율 ${fmtPct(site.oh17Dong.appliedRatio)}` : `상가 초과 비율 ${fmtPct(site.nonBusinessRatio)}`} = ${fmtPlain(site.carvedGain)} (각각 원 미만 절사)`
            : whole && commercialLandTransferGain !== undefined
            ? `주택 토지분 양도차익 ${fmtPlain(landTransferGain)} × 배율초과 비율 ${fmtPct(nonBusinessTransferRatio)} + 상가 부수토지분 양도차익 ${fmtPlain(commercialLandTransferGain)} × 같은 비율 (각각 원 미만 절사)`
            : `주택 토지분 양도차익 ${fmtPlain(landTransferGain)} × 배율초과 비율 ${fmtPct(nonBusinessTransferRatio)}`
        }
      />
      <Row
        label={unregistered || lthdExcluded2028 ? "장기보유공제 (배제)" : `장기보유공제 (표1, ${fmtPct(nb.longTermDeductionRate)})`}
        value={`△ ${fmt(nb.longTermDeductionAmount)}`}
        formula={
          unregistered
            ? lthdExclusionLabel("unregistered", transferDate)
            : lthdExcluded2028
              ? lthdExclusionLabel("non_business_land_2028", transferDate)
              : "토지 보유연수×2% (최대 30%)"
        }
      />
      <DivRow />
      <Row
        label={
          addPct > 0
            ? `비사업용토지 양도소득금액 (+${addPct}%p 가산)`
            : nb.deemedBusiness
              ? "비사업용토지 양도소득금액 (비사업용 토지로 보지 않아 가산 없음)" // NBL2611-C5
              : "비사업용토지 양도소득금액 (위기취득 — 가산 없음)"
        }
        value={fmt(nb.incomeAmount)}
        highlight
        formula={`양도차익 ${fmtPlain(nb.transferGain)} - 장기보유공제 ${fmtPlain(nb.longTermDeductionAmount)} (세율 가산은 합산세액에서 처리)`}
      />
      {/* NBL2611-C5 — 수용 의제(영 §168의14③3호)·유예(①)로 비사업용이 아닌 초과분: 분리·전액 과세는 그대로, +10%p 가산만 없다. */}
      {nb.deemedBusiness && (
        <ToneCard tone="amber" bodyClassName="space-y-1">
          <p data-testid="mixed-nbl-deemed-business">
            {nb.deemedBusiness.detail} — 비사업용 토지로 보지 않아 {nblSurchargeText(transferDate)} 가산을 적용하지 않았습니다 ({nb.deemedBusiness.legalBasis}). 배율 초과분은 비과세 범위가 아니라 과세 대상입니다.
          </p>
        </ToneCard>
      )}
      {nb.surchargeExcludedBy && (
        <ToneCard tone="amber" bodyClassName="space-y-1">
          <p data-testid="mixed-nbl-surcharge-excluded">{nblExclusionBannerText(nb.surchargeExcludedBy, lthdExcluded2028, undefined, isNbl2028Era(transferDate))}</p>
        </ToneCard>
      )}
    </ResultSection>
  );
}
