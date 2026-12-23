/**
 * ⑳ 경로의 「소득세법」 §89② 게이트 (N-01 · 2026-12-22 1주택 판정기 리뷰).
 *
 * 「소득세법 시행령」 §155⑳은 거주주택을 「국내에 1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용한다」 — 1세대1주택 의제일 뿐
 * §89② 본문(조합원입주권·분양권을 보유한 세대의 주택 양도는 §89①3호를 적용하지 않음)의 예외가 아니다. 단서의 예외는 영 §156의2③~⑪ ·
 * §156의3②~⑧뿐이고 장기임대주택 + 일반주택 + 권리를 받는 항은 없다. 사전-2025-법규재산-1048(법규과-2883, 2025.12.11.): ⑳과 §156의2④ 각 호
 * 요건을 함께 갖춰야 한다 · 부동산거래관리과-16(2013.1.11.): 권리 취득일부터 3년 이내 양도면 ⑳과 ③을 함께 적용할 수 있다.
 *
 * 종전 계산기 STEP 2.5는 ⑳ 충족이면 §89②를 보지 않고 비과세로 반환했다 — 같은 사실을 판정 메뉴(단계 6.55)는 과세로 판정했다.
 *
 * 판정 입력: STEP 1 판정의 주택 수가 임대주택을 세지 않았으면 그 §89② 결과를 그대로 쓴다. 임대주택을 센 입력이면(2주택 + 권리로 읽혀
 * 3년 이내 양도도 배제될 수 있다) 판정 메뉴 단계 6.55와 같이 **임대주택을 뺀 입력으로 다시 판정**한다 —
 *   · 명부에 「장기임대」 행이 있으면 그 행을 뺀다.
 *   · 명부가 없고 주택 수가 2 이상이면 임대 호수만큼 뺀다(STEP 0.96 · 완공APT `rentalUnitsCounted`와 같은 규칙 — 주택 수 1은 거주주택만 센 값).
 *
 * 한계(확인 필요): 장기임대주택이 관리처분계획 인가로 조합원입주권으로 **전환**된 세대는 ⑳을 적용한다는 회신이 있다(서면-2015-법령해석재산-1821 ·
 * 서면-2017-부동산-0313 · 서면-2021-법규재산-5317 · 서면-2023-법규재산-3394 — 평가셋 E198). 엔진에는 「이 입주권이 ⑳ 임대주택이 전환된 것」을
 * 받는 입력이 없어 그 입주권도 §89②로 판정한다(모름 = 혜택 불성립). 원조합원(또는 경위 모름) 입주권 때문에 막혔으면 확인 필요를 알린다
 * (`convertedRentalRightConfirmNote` — 계산기 경고 · 판정 메뉴 판정 보류).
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

/** ⑳ 게이트 불성립 사유 — 결과 카드(`gateFailReasons`)와 계산 과정이 같은 문장을 쓴다(아래 표1 문장은 결과 카드에만 덧붙는다) */
export const RENTAL_ARTICLE_89_2_GATE_REASON =
  "주택과 조합원입주권·분양권을 함께 보유한 세대라 「소득세법」 §89②에 따라 이 거주주택 특례를 적용하지 않습니다 — 장기임대주택 거주주택 특례(§155⑳)는 " +
  "제154조제1항을 적용하는 의제라 §89② 단서의 예외(조합원입주권은 §156의2, 분양권은 §156의3의 요건)를 따로 갖춰야 합니다" +
  "(조합원입주권 — 사전-2025-법규재산-1048).";

/** Q-9 — 장특 표 축에 임대주택을 센 경우에만 결과 카드 사유에 덧붙인다(임대 0호 B 등 실제 1주택이면 표2 그대로라 붙이지 않는다). */
export const RENTAL_ARTICLE_89_2_TABLE1_REASON =
  "특례를 적용하지 않으므로 임대주택을 세대 주택 수에 넣어 장기보유특별공제 표1로 계산했습니다(같은 세대 1주택 단위인 부수토지도 같다).";

/**
 * Q-9(사용자 결정 2026-12-23 — 표1 통일) — 이 게이트가 ⑳을 막으면 임대주택을 세대 주택 수에 넣은 입력으로 장기보유특별공제 표를 고른다.
 *
 * ⑳ 요건이 섰어도 §89②로 특례를 적용받지 못했으면 「1개의 주택을 소유하고 있는 것으로 보아」 의제를 받지 않은 것으로 본다 — 영 §159의4 괄호
 * 「제155조 … 에 따라 1세대 1주택으로 보는 주택」에 들지 않아 표2 대상이 아니다(이 조합을 다룬 해석례는 확인하지 못했다 — 입력 모양마다
 * 표가 갈리던 것을 사용자 결정으로 표1에 맞췄다: 명부 「장기임대」 행 입력은 이미 표1이었다). 이미 임대주택을 센 입력(명부 「장기임대」 행 ·
 * 명부 없이 주택 수 ≥2)은 그대로 두고, 명부에 임대 행이 없고 주택 수 1(STEP 0.96 「임대주택 제외」 전제)인 입력만 카드 호수를 더한다.
 */
export function withRentalUnitsCountedForLthd<T extends TransferTaxInput>(judgeInput: T): T {
  const roster = judgeInput.houses ?? [];
  const alreadyCounted = roster.length > 0 ? rosterRentalRows(judgeInput).length > 0 : judgeInput.householdHousingCount !== 1;
  const units = judgeInput.rentalHousingException?.rentalUnits?.length ?? 0;
  if (alreadyCounted || units === 0) return judgeInput;
  return { ...judgeInput, householdHousingCount: judgeInput.householdHousingCount + units };
}

/** 판정 메뉴 판정 보류(`undetermined`) id — 계산기 경고와 같은 문장 */
export const CONVERTED_RENTAL_RIGHT_UNCONFIRMED_ID = "155-20-converted-rental-right-unconfirmed";

/**
 * ⑳ 요건은 섰는데 §89②로 막혔고, 막은 권리 중 원조합원(또는 경위 모름) 조합원입주권이 있으면 — 그 입주권이 ⑳ 장기임대주택이 전환된 것일 수 있다.
 * 엔진은 그 사실을 받지 않으므로 결론(과세)은 두고 확인 필요만 알린다. 승계취득 입주권·분양권은 임대주택이 전환된 것이 아니라 내지 않는다.
 */
export function convertedRentalRightConfirmNote(
  clause2: Article89Clause2Result | undefined,
  /** §89²를 빼면 본체(§154①)가 통과하는가 — 결론을 가를 때만 고지한다(I-26 계약) */
  coreWouldPass: boolean,
  input: Pick<TransferTaxInput, "presaleRights">,
): string | undefined {
  if (clause2?.status !== "excluded" || !coreWouldPass) return undefined;
  const maybeConverted = (input.presaleRights ?? []).some(
    (r) => r.type === "redevelopment_right" && r.isInherited !== true && (r.memberOrigin === "original_house" || r.memberOrigin === undefined),
  );
  if (!maybeConverted) return undefined;
  return (
    "세대가 보유한 조합원입주권이 이 장기임대주택(§155⑳)이 관리처분계획 인가로 전환된 것이면 거주주택 특례를 적용한다는 회신이 있습니다" +
    "(서면-2015-법령해석재산-1821 · 서면-2021-법규재산-5317 등). 이 계산은 그 사실을 입력받지 않아 「소득세법」 §89②를 적용했습니다(확인 필요)."
  );
}

export function resolveRentalArticle89Clause2Gate(args: {
  /** STEP 1 판정 입력(`exemptionJudgeInput`) — STEP 0.9 주택 수 제외가 반영된 값 */
  judgeInput: TransferTaxInput;
  exemptionResult: Pick<OneHouseJudgment, "article89Clause2" | "coreWouldPass">;
  parsedRates: ParsedRates;
}): RentalArticle89Clause2Gate {
  const { judgeInput, exemptionResult, parsedRates } = args;
  const rows = rosterRentalRows(judgeInput);
  const noRoster = (judgeInput.houses ?? []).length === 0;
  const scalarRentalUnits =
    noRoster && judgeInput.householdHousingCount > 1 ? (judgeInput.rentalHousingException?.rentalUnits?.length ?? 0) : 0;
  if (rows.length === 0 && scalarRentalUnits === 0) {
    return { clause2: exemptionResult.article89Clause2, coreWouldPass: exemptionResult.coreWouldPass === true };
  }
  if (rows.length === 0) {
    const scalar = { ...judgeInput, householdHousingCount: Math.max(judgeInput.householdHousingCount - scalarRentalUnits, 1) };
    const js = judgeOneHouseExemptionFromInput(scalar, parsedRates.oneHouseSpecialRules, presaleRightStartDate(parsedRates));
    return { clause2: js.article89Clause2, coreWouldPass: js.coreWouldPass === true };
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
