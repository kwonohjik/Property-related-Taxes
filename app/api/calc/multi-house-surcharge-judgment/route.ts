/**
 * 다주택 중과 **판정** API Route (계획서 `docs/00-pm/multi-house-surcharge-judgment-menu.plan.md` §4.1 · P4)
 *
 * POST /api/calc/multi-house-surcharge-judgment  `{ property, sellingRightValue?, simulation? }`
 *
 * Layer 1 (Orchestrator): Rate limit → Zod(`propertySchema`) → Date 변환 · 엔진 input · 주택 수 명부 도출 → 세율 로드
 *   → 1세대1주택 비과세 요약(D3a) → 양도 예정 주택 정밀 판정 · 행별 판정 · 설명문 · 세율 영향
 *   → (`simulation`이 오면) 세부담 시뮬레이션(D3c — `surcharge-simulation.ts`).
 *
 * 1주택 판정 route와 **같은 전처리**(`../one-house-exemption/judgment-request.ts`)를 쓴다 — 화면은 나누고 엔진은 하나(T1).
 * 본문은 `{ property }`로 감싼다 — 시뮬레이션 입력(취득가액·필요경비 합계)은 판정 사실이 아니라 같은 본문의 `simulation`에 붙는다(P8).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import { TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import { taxCalculationErrorResponse } from "@/lib/api/tax-error-response";
import { finiteJson } from "@/lib/api/non-finite-guard";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { refinePresaleRightValues } from "@/lib/api/transfer-tax-schema-presale-right-refines";
import { rentalTypeRequiredFieldErrors } from "@/lib/api/rental-type-required-guard";
import { resolveJudgmentBaseDate } from "@/lib/api/judgment-base-date";
import {
  buildJudgmentEngineInput,
  buildOneHouseExemptionPayload,
  judgmentRateLimitResponse,
  judgmentZodErrorResponse,
  loadJudgmentRateMap,
  parseJudgmentJson,
} from "../one-house-exemption/judgment-request";
import { buildSurchargeJudgmentPayload } from "./surcharge-judgment-payload";
import { runSurchargeSimulation } from "./surcharge-simulation";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";

export type { MultiHouseSurchargeJudgmentResponse, SurchargeJudgmentScopeReason } from "./surcharge-judgment-payload";
export type { SurchargeSimulation, SurchargeSimulationSide } from "./surcharge-simulation";

const requestSchema = z.object({
  // SR1225-43 — 가액기준 지역 권리의 가액(계산기와 같은 refine · 1주택 판정 메뉴 route는 묻지 않는다)
  property: propertySchema.superRefine(refinePresaleRightValues),
  /**
   * 양도 조합원입주권의 종전 주택의 가격(「도시 및 주거환경정비법」 §74①5호) — 입주권 양도 표(V-5)에서 그 입주권을
   * 보유 권리로 셀 때 영 §167의4②1호·§167의11②1호(가액기준 지역 3억 이하 불산입)를 가른다. 판정 사실이 아니라
   * 이 메뉴의 표 입력이라 `property`(1주택 판정과 같은 본문) 밖에 둔다. 없으면 산입한다.
   */
  sellingRightValue: z.number().int().positive().optional(),
  simulation: z
    .object({
      acquisitionPrice: z.number().int().positive(),
      expenses: z.number().int().nonnegative(),
      /** MHS2612-MS-26 — 공동명의 본인 지분율. 금액은 100% 기준이고 route가 곱한다(계산기와 같은 방식). */
      ownershipRatio: z.number().gt(0).lt(1).optional(),
    })
    .optional(),
});

export async function POST(request: NextRequest) {
  const limited = judgmentRateLimitResponse(request, "multi-house-surcharge-judgment");
  if (limited) return limited;

  const json = await parseJudgmentJson(request);
  if ("response" in json) return json.response;

  const parsed = requestSchema.safeParse(json.body);
  if (!parsed.success) return judgmentZodErrorResponse(parsed.error, "multi-house-surcharge-judgment route");
  // SR1225-12 — 장기임대 선언 행의 유형 필수(계산기 route와 같은 가드 · 1세대1주택 판정 route는 받지 않는다)
  const rentalTypeErrors = rentalTypeRequiredFieldErrors(parsed.data.property.houses, parsed.data.property.transferDate, "property.houses");
  if (rentalTypeErrors) {
    return NextResponse.json({ error: { code: TaxErrorCode.INVALID_INPUT, message: "입력값이 올바르지 않습니다", fieldErrors: rentalTypeErrors } }, { status: 400 });
  }

  try {
    const { engineInput, transferDate, isRightSale } = buildJudgmentEngineInput(parsed.data.property);
    const rateMap = await loadJudgmentRateMap(transferDate, "/api/calc/multi-house-surcharge-judgment");
    const parsedRates = parseRatesFromMap(rateMap);
    // 비과세 요약의 기한 기준일은 오늘, 중과 판정 기준일은 양도일 — 둘 다 응답에 싣는다.
    const judgmentBaseDate = resolveJudgmentBaseDate();
    const exemption = buildOneHouseExemptionPayload(engineInput, parsedRates, judgmentBaseDate, isRightSale);
    const payload = buildSurchargeJudgmentPayload(engineInput, parsedRates, judgmentBaseDate, exemption, parsed.data.sellingRightValue);
    // 판정 범위 밖(2018.4.1. 전·입주권 양도 등)이면 중과 비교가 성립하지 않는다 — 시뮬레이션을 싣지 않는다.
    if (parsed.data.simulation && payload.scope.supported) {
      payload.simulation = runSurchargeSimulation(engineInput, rateMap, parsed.data.simulation);
    }
    return finiteJson({ data: payload }, { status: 200 });
  } catch (err) {
    console.error("[/api/calc/multi-house-surcharge-judgment] engine error:", err);
    if (err instanceof TaxCalculationError) return taxCalculationErrorResponse(err);
    const errMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: { code: "CALCULATION_FAILED", message: errMsg } }, { status: 500 });
  }
}
