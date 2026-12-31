"use client";

import type { MixedUseCommercialPart, MixedUseNonBusinessLandPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { fmt, fmtPlain, Row } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";
import { MIXED_USE } from "@/lib/tax-engine/legal-codes/transfer";

/**
 * 1구의 건물(「지방세법」 §106②2호 · 주거 ≥ 50%) — 상가 토지분 양도차익 중 배율 초과 몫을 ④ 비사업용토지로 옮긴 행.
 * 위 «토지분»·«건물분» 행은 옮기기 전 총액이고 «상가 양도차익»·장기보유공제·«양도소득금액»은 옮기고 남은 값이라, 이 행이 둘을 잇는다.
 * 비과세 전용 «주택으로 봄 → 비과세» 행(영 §154③ 본문)과 다르다 — 건물·잔여 토지는 그대로 과세한다.
 */
export function MixedUseUnitCarveRow({ c, site }: { c: MixedUseCommercialPart; site?: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]> }) {
  if (c.nblCarvedLandGain === undefined) return null;
  // 상가 부수토지 기준면적 판정(「지방세법 시행령」 §101①2호·②) — 1구 경로가 아니라 건축물 부속토지의 바닥면적 기준 초과 몫이다.
  if (site) {
    return (
      <Row
        label="  ▸ ④ 비사업용토지로 옮긴 몫"
        value={`△ ${fmt(c.nblCarvedLandGain)}`}
        small
        formula={
          site.unapprovedBuilding
            ? `허가·사용승인을 받지 않은 건축물의 부속토지는 별도합산과세대상이 아니므로(「지방세법 시행령」 §101① 단서) 상가 토지분 양도차익 ${fmtPlain(c.landTransferGain)} 전부를 비사업용 토지로 옮깁니다. 건물분은 그대로 과세`
            : `상가 부수토지 ${fmtPlain(site.landArea)}㎡가 건물 바닥면적 기준(${site.stdPriceTest?.below ? `${fmtPlain(site.allowedLandArea)}㎡ — 건물 시가표준액이 토지 시가표준액의 100분의 2 미달이라 배율 없이 바닥면적까지, 「지방세법 시행령」 §101①2호 나목` : `${fmtPlain(site.allocatedBaseArea)}㎡ × ${site.multiplier}배 = ${fmtPlain(site.allowedLandArea)}㎡, 「지방세법 시행령」 §101①2호·②`})을 ${fmtPlain(site.excessArea)}㎡ 넘어, 상가 토지분 양도차익 ${fmtPlain(c.landTransferGain)} 중 초과 비율만큼을 비사업용 토지로 옮깁니다(원 미만 절사). 건물분과 나머지 토지분은 그대로 과세`
        }
      />
    );
  }
  return (
    <Row
      label="  ▸ ④ 비사업용토지로 옮긴 몫"
      value={`△ ${fmt(c.nblCarvedLandGain)}`}
      small
      formula={`1구의 건물이고 주거용 면적이 전체의 50% 이상이라 건물 전체를 주택으로 보아(「${MIXED_USE.HOUSE_RANGE_106_2_GU}」) 상가 토지분 양도차익 ${fmtPlain(c.landTransferGain)} 중 배율 초과 비율만큼을 비사업용 토지로 옮깁니다(원 미만 절사). 건물분과 나머지 토지분은 그대로 과세합니다`}
    />
  );
}

/**
 * OH-17 · 1동(「지방세법」 §106②1호) — 상가 부분: 건물분·한도 내 토지분은 비과세, **비과세 한도(건물 전체 정착면적 × 배율 — 소득세법 §89①3호)를 넘는 상가 토지분만 과세**한다.
 * 그 몫은 «주택 부속토지»가 아니라 비사업용 토지(+10%p)가 아니다 — 상가 토지로 일반 과세하고 장특은 상가 토지 종전 공제율이다(`limitExcessTaxableLandGain`).
 * 나중에 취득한 토지분(#2141)·증축 증가분은 같은 행 값(`incomeAmount`)에 이미 들어 있어 문구에 덧붙인다.
 */
export function MixedUseLimitExcessRow({
  c,
  laterLandExcluded = false,
  laterLandCause,
  site,
}: {
  c: MixedUseCommercialPart;
  laterLandExcluded?: boolean;
  /** 위 제외의 원인 — 거주요건 미달이면 장특이 0이 아니다 */
  laterLandCause?: "holding" | "residence";
  /** 상가 부수토지 기준면적 판정 echo — OH-17 · 1동에서 한도 초과 몫 중 기준면적도 넘는 몫을 ④로 옮겼으면(`oh17Dong`) 그 몫을 밝힌다(PR-A3). */
  site?: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]>;
}) {
  if (c.limitExcessTaxableLandGain === undefined) return null;
  return (
    <Row
      label="주택으로 봄 → 건물분·한도 내 토지분 비과세 · 한도 초과 토지분 과세"
      value={fmt(c.incomeAmount)}
      highlight
      formula={
        `주택 연면적이 주택 외 연면적보다 커 건물 전부를 주택으로 보고(소득세법 시행령 §154③ 본문) 전체 실지거래가액이 12억 이하라 건물분과 한도 내 토지분은 비과세입니다(§156②). ` +
        (site?.oh17Dong
          ? `비과세는 건물 정착면적 × 배율 이내의 토지에만 미치므로(소득세법 §89①3호) 한도를 넘는 상가 토지분은 과세합니다 — 그중 상가 부수토지 기준면적(${site.stdPriceTest?.below ? "시가표준액 100분의 2 미달이라 건물 바닥면적까지, 「지방세법 시행령」 §101①2호 나목" : "건물 바닥면적 × 배율, 「지방세법 시행령」 §101①2호"})도 넘는 몫 ${fmtPlain(site.carvedGain)}은 ④ 비사업용토지로 옮기고, 나머지 ${fmtPlain(c.limitExcessTaxableLandGain)}은 1동의 건물이라 상가 토지로 일반 과세합니다(「${MIXED_USE.HOUSE_RANGE_106_2_DONG}」)`
          : `비과세는 건물 정착면적 × 배율 이내의 토지에만 미치므로(소득세법 §89①3호) 한도를 넘는 상가 토지분 양도차익 ${fmtPlain(c.limitExcessTaxableLandGain)}은 과세합니다 — ` +
            `1동의 건물이라 비사업용 토지가 아니라 상가 토지로 일반 과세합니다(「${MIXED_USE.HOUSE_RANGE_106_2_DONG}」)`) +
        (laterLandExcluded
          ? laterLandCause === "residence"
            ? " · 나중에 취득한 토지분도 거주요건 미달로 과세"
            : " · 나중에 취득한 토지분도 보유요건 미달로 과세(장특 0)"
          : "") +
        (c.extensionLandGain !== undefined ? ` · 증축으로 늘어난 주택부수토지분 ${fmtPlain(c.extensionLandGain)} 과세` : "") +
        ` · 장기보유특별공제 ${fmtPlain(c.longTermDeductionAmount)} 차감`
      }
    />
  );
}
