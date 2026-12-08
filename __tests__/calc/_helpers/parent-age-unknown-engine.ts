/**
 * MHS2612-P10-V2 — 엔진의 동거봉양 직계존속 연령 「모름」 분기(`parentalCareAgeVerdict(undefined)` → 불성립 + 확인 필요)를
 * **직접 호출**로 재는 도구.
 *
 * ⑫가 합가일이 있으면 연령을 필수로 받으므로(사용자 결정 2026-12-08) route로는 그 상태에 닿지 않는다. 엔진 분기는 직접 호출 안전망으로
 * 남으므로, 연령이 있는 본문을 ⑫로 통과시켜 ⑭ 엔진 input을 만든 뒤 `parentAge`만 지워 같은 엔진 함수를 부른다.
 *   - 계산기: route 단계 5-b(기존 단건 경로)와 같은 `buildTransferEngineInput` → `calculateTransferTax`.
 *   - 판정 메뉴: route와 같은 `buildJudgmentEngineInput` → `buildOneHouseExemptionPayload`.
 * 짝 단언(연령을 지우지 않으면 route 결과와 같다)은 호출부가 둔다 — 이 도구가 route와 갈라지지 않았음을 보이는 근거다.
 */
import { expect } from "vitest";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import { buildTransferEngineInput } from "@/app/api/calc/transfer/engine-input";
import {
  buildJudgmentEngineInput,
  buildOneHouseExemptionPayload,
  loadJudgmentRates,
} from "@/app/api/calc/one-house-exemption/judgment-request";
import { resolveJudgmentBaseDate } from "@/lib/api/judgment-base-date";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates } from "../../tax-engine/_helpers/mock-rates";

function parse(body: Record<string, unknown>) {
  const parsed = propertySchema.safeParse(body);
  expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues).slice(0, 400)).toBe(true);
  return parsed.data!;
}

function stripParentAge(input: TransferTaxInput, strip: boolean): TransferTaxInput {
  const m = input.parentalCareMerge;
  expect(m?.parentAge, "연령이 있는 본문을 넘긴다(⑫ 통과)").toBeDefined();
  return strip && m ? { ...input, parentalCareMerge: { mergeDate: m.mergeDate } } : input;
}

/** 계산기 단건 — 연령을 지운 엔진 결과(`strip: false`면 route와 같은 입력 그대로 — 짝 단언용). */
export function calcEngineParentAge(body: Record<string, unknown>, strip = true) {
  const d = parse(body);
  const input = buildTransferEngineInput(
    d,
    toDate(d.transferDate, "transferDate"),
    toDate(d.acquisitionDate, "acquisitionDate"),
    toOptionalDate(d.assetContractDate),
  );
  return calculateTransferTax(stripParentAge(input, strip), makeMockRates());
}

/** 판정 메뉴 — 연령을 지운 판정 응답(`strip: false`면 route와 같은 입력). 판정 기준일은 호출 시점 오늘(호출부가 가짜 시계를 건다). */
export async function judgmentEngineParentAge(body: Record<string, unknown>, strip = true) {
  const { engineInput, transferDate, isRightSale } = buildJudgmentEngineInput(parse(body));
  const rates = await loadJudgmentRates(transferDate, "parent-age-unknown-engine");
  return buildOneHouseExemptionPayload(stripParentAge(engineInput, strip), rates, resolveJudgmentBaseDate(), isRightSale);
}
