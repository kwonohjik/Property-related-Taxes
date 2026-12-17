import { describe, it, expect } from "vitest";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { caseK } from "../_helpers/unlisted-case-k.fixture";

/**
 * 사례 K 기준 anchor — 교재 종합사례(평가기준일 2025.3.20.)의 해답 칸값을 그대로 넣었을 때의 엔진 결과.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md PR-0a (엔진 무변경).
 *
 * 목적: PDF 자동 입력(PR-0b·0c·0d·3)이 엔진·매핑을 바꾸기 전의 기준선. 이후 PR이 이 값을 움직이면
 * 그 PR이 의도한 변경인지 이 파일에서 드러난다.
 *
 * 교재 대조(별지 제4호 서식 부표3 해답):
 *   제1쪽 ④ 377,183 · ⑤ 153,210 · ㉮ 242,799 · ㉯ 301,746 · ⑥ 301,746 — 엔진과 원 단위 일치.
 *   제5쪽 ①②③ 연도별 순손익액 · 가. 가중평균 1,685,386,380 — 일치.
 *   제4쪽 평가차액 3,785,972,591 — 픽스처 행 합계(자산 3,644,729,331 − 부채 △141,243,260)와 일치.
 *   제2쪽 「다」(= ⑧ − ⑲)만 교재가 41,490,185,111로 적었다. 교재 자신의 ⑧ 55,586,360,723 − ⑲ 14,096,175,652
 *   = 41,490,185,071이므로 교재의 40원 뺄셈 실수다(엔진이 맞다). ④는 어느 값으로 나눠도 377,183이라 1주당 결과는 같다.
 */
describe("사례 K 기준 anchor (PR-0a — 엔진 무변경 기준선)", () => {
  const r = evaluateUnlistedStockV2(caseK());

  it("[CK-1] 제1쪽 — ③ 41,490,185,071(교재 …111은 40원 뺄셈 실수) · ④ 377,183 · ⑤ 153,210 · ㉮ 242,799 · ㉯ 301,746 · ⑥ 301,746", () => {
    expect(r.netAssetTotal).toBe(41_490_185_071);
    expect(r.netAssetPerShare).toBe(377_183);
    expect(r.netIncomePerShare).toBe(153_210);
    expect(r.weightedAvgPerShare).toBe(242_799);
    expect(r.netAssetFloor80).toBe(301_746);
    expect(r.netAssetFloorApplied).toBe(true);
    expect(r.finalPerShareValue).toBe(301_746);
  });

  it("[CK-2] 제5쪽 — 연도별 순손익액 2,013,198,664 · 964,878,335 · 2,142,965,618 · 가중평균 1,685,386,380", () => {
    expect(r.fiscalYearBreakdowns.map((y) => y.finalNetIncome)).toEqual([2_013_198_664, 964_878_335, 2_142_965_618]);
    expect(r.goodwillCalculation?.weightedAvg3y).toBe(1_685_386_380);
  });

  it("[CK-3] 제5쪽 영업권 0 — 나 842,693,190 < 마 4,149,018,507(자기자본 × 10%)", () => {
    expect(r.goodwillCalculation?.weightedAvgHalf).toBe(842_693_190);
    expect(r.goodwillCalculation?.selfCapitalRate).toBe(4_149_018_507);
    expect(r.goodwillCalculation?.goodwillFinal).toBe(0);
  });
});
