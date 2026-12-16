"use client";

import type { MixedUseCommercialPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { fmt, fmtPlain, Row } from "@/components/calc/results/mixed-use/MixedUseResultCardParts";
import { MIXED_USE } from "@/lib/tax-engine/legal-codes/transfer";

/**
 * 1구의 건물(「지방세법」 §106②2호 · 주거 ≥ 50%) — 상가 토지분 양도차익 중 배율 초과 몫을 ④ 비사업용토지로 옮긴 행.
 * 위 «토지분»·«건물분» 행은 옮기기 전 총액이고 «상가 양도차익»·장기보유공제·«양도소득금액»은 옮기고 남은 값이라, 이 행이 둘을 잇는다.
 * 비과세 전용 «주택으로 봄 → 비과세» 행(영 §154③ 본문)과 다르다 — 건물·잔여 토지는 그대로 과세한다.
 */
export function MixedUseUnitCarveRow({ c }: { c: MixedUseCommercialPart }) {
  if (c.nblCarvedLandGain === undefined) return null;
  return (
    <Row
      label="  ▸ ④ 비사업용토지로 옮긴 몫"
      value={`△ ${fmt(c.nblCarvedLandGain)}`}
      small
      formula={`1구의 건물이고 주거용 면적이 전체의 50% 이상이라 건물 전체를 주택으로 보아(「${MIXED_USE.HOUSE_RANGE_106_2_GU}」) 상가 토지분 양도차익 ${fmtPlain(c.landTransferGain)} 중 배율 초과 비율만큼을 비사업용 토지로 옮깁니다(원 미만 절사). 건물분과 나머지 토지분은 그대로 과세합니다`}
    />
  );
}
