"use client";

/**
 * TransitionalCapRows — ②ⓐ 주택별 「주택 세부담상한 경과조치」 산식 행 (2024~2028 귀속).
 *
 * 영 부칙 제35352호 제6조①: 2024.1.1. 전 과세된 주택은 재산세 부과세액을 종전 지방세법 §122(공시가격 구간별 105/110/130%)로 산출.
 * 단일 진실: 엔진 echo(`properties[i].housingTransitionalCap`) 그대로 — 상한율·상한액을 화면이 다시 계산하지 않는다.
 * echo가 없으면(미입력·0원·연도 밖·직접입력·이력 저장분) 행을 그리지 않는다.
 */

import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import { won, pct, Bullet } from "./payable-calc-helpers";

type Tc = NonNullable<ComprehensiveTaxResult["properties"][number]["housingTransitionalCap"]>;

export function TransitionalCapRows({ tc, indent }: { tc: Tc | undefined; indent: number }) {
  if (!tc) return null;
  return (
    <>
      <Bullet indent={indent}>직전연도 재산세(고지서 본세) : {won(tc.previousYearBaseTax)}</Bullet>
      <Bullet indent={indent}>
        세부담 상한액(종전 지방세법 제122조, 경과조치) : {won(tc.previousYearBaseTax)} × {pct(tc.capRate)} = {won(tc.capLimit)}
      </Bullet>
      <Bullet indent={indent}>
        부과된 재산세액 : {won(tc.determinedTax)} [= {won(tc.calculatedTax)}과 {won(tc.capLimit)} 중 작은 금액]
      </Bullet>
    </>
  );
}
