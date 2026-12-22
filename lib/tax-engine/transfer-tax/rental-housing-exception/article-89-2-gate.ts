/**
 * ⑳ 경로의 「소득세법」 §89② 게이트 (N-01 · 2026-12-22 1주택 판정기 리뷰).
 *
 * 「소득세법 시행령」 §155⑳은 거주주택을 「국내에 1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용한다」 — 1세대1주택 의제일 뿐
 * §89② 본문(조합원입주권·분양권을 보유한 세대의 주택 양도는 §89①3호를 적용하지 않음)의 예외가 아니다. 단서의 예외는 영 §156의2③~⑪ ·
 * §156의3②~⑧뿐이고 장기임대주택 + 일반주택 + 권리를 받는 항은 없다. 사전-2025-법규재산-1048(법규과-2883, 2025.12.11.): ⑳과 §156의2④ 각 호
 * 요건을 함께 갖춰야 한다 · 부동산거래관리과-16(2013.1.11.)·서면-2023-부동산-2439(2024.10.30.) 같은 방향.
 *
 * 종전 계산기 STEP 2.5는 ⑳ 충족이면 §89②를 보지 않고 비과세로 반환했다 — 같은 사실을 판정 메뉴(단계 6.55)는 과세로 판정했다.
 *
 * 판정 입력: STEP 1 판정은 임대주택을 주택 수 밖에 둔 입력이라 그 §89② 결과를 그대로 쓴다. 명부에 「장기임대」 행이 있으면 그 판정은
 * 임대주택을 센 것이라(2주택 + 권리로 읽혀 3년 이내 양도도 배제될 수 있다) 판정 메뉴 단계 6.55와 같이 **그 행을 뺀 입력으로 다시 판정**한다.
 */
import { judgeOneHouseExemptionFromInput } from "../../one-house/judge";
import { rosterRentalRows } from "../../one-house/roster-rental-rows";
import { presaleRightStartDate, type ParsedRates } from "../../transfer-tax-helpers";
import type { Article89Clause2Result } from "../../transfer-tax-89-2-exclusion";
import type { OneHouseJudgment } from "../../one-house/types";
import type { TransferTaxInput } from "../../types/transfer.types";

export type RentalArticle89Clause2Gate = {
  clause2: Article89Clause2Result | undefined;
  /** 그 판정의 본체(§154①)가 §89②를 빼면 통과했는가 — §89② 고지 게이트(`article89Clause2Notices`)에 넘긴다 */
  coreWouldPass: boolean;
};

/** ⑳ 게이트 불성립 사유 — 결과 카드(`gateFailReasons`)와 계산 과정이 같은 문장을 쓴다 */
export const RENTAL_ARTICLE_89_2_GATE_REASON =
  "주택과 조합원입주권·분양권을 함께 보유한 세대라 「소득세법」 §89②에 따라 이 거주주택 특례를 적용하지 않습니다 — 장기임대주택 거주주택 특례(§155⑳)는 " +
  "제154조제1항을 적용하는 의제라 §89② 단서의 예외(§156의2·§156의3 요건)를 따로 갖춰야 합니다(사전-2025-법규재산-1048).";

export function resolveRentalArticle89Clause2Gate(args: {
  /** STEP 1 판정 입력(`exemptionJudgeInput`) — STEP 0.9 주택 수 제외가 반영된 값 */
  judgeInput: TransferTaxInput;
  exemptionResult: Pick<OneHouseJudgment, "article89Clause2" | "coreWouldPass">;
  parsedRates: ParsedRates;
}): RentalArticle89Clause2Gate {
  const { judgeInput, exemptionResult, parsedRates } = args;
  const rows = rosterRentalRows(judgeInput);
  if (rows.length === 0) {
    return { clause2: exemptionResult.article89Clause2, coreWouldPass: exemptionResult.coreWouldPass === true };
  }
  const drop = new Set(rows.map((h) => h.id));
  // STEP 0.9가 이미 주택 수에서 뺀 행은 다시 빼지 않는다(같은 주택은 한 번만 빠진다 — `withoutRosterRows` D-59와 같은 이유).
  const alreadyExcluded = new Set(judgeInput.knownHouseExclusionHouseIds ?? []);
  const counted = rows.filter((h) => !alreadyExcluded.has(h.id)).length;
  const linked = (x: unknown) => {
    const id = (x as { houseId?: string } | undefined)?.houseId;
    return id !== undefined && drop.has(id);
  };
  const stripped: TransferTaxInput = {
    ...judgeInput,
    houses: (judgeInput.houses ?? []).filter((h) => !drop.has(h.id)),
    householdHousingCount: Math.max(judgeInput.householdHousingCount - counted, 1),
    ...(judgeInput.specialHouseExclusions ? { specialHouseExclusions: judgeInput.specialHouseExclusions.filter((e) => !linked(e)) } : {}),
    ...(judgeInput.reductions ? { reductions: judgeInput.reductions.filter((r) => !linked(r)) } : {}),
  };
  const j = judgeOneHouseExemptionFromInput(stripped, parsedRates.oneHouseSpecialRules, presaleRightStartDate(parsedRates));
  return { clause2: j.article89Clause2, coreWouldPass: j.coreWouldPass === true };
}
