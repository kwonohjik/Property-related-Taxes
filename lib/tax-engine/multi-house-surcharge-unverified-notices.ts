/**
 * 다주택 중과 판정에서 정면으로 답한 해석이 없어 결론은 바꾸지 않고 알리기만 하는 고지(`determineMultiHouseSurcharge`가 부른다).
 *
 * - SR1225-40(사용자 결정 Q-20 (가)) — 주택 1 + 조합원입주권·분양권만 있는 합 3 이상 세대. 영 §167의4③4호(「제1호 및 제2호에 해당하는 주택을
 *   제외하고 1개의 주택만 소유하고 있는 경우 해당 주택」)에 해당할 수 있으나 권리만 남은 세대를 직접 다룬 해석이 없어 중과로 계산한다.
 * - SR1225-97(사용자 결정 Q-43 (가)) — 10호(「1개의 주택만 소유」)가 섰는데 §167의3①12호에 해당해 주택 수에 넣지 않은 주택이 따로 있다.
 *   그 주택이 있어도 「1개의 주택만 소유」로 보는지 직접 해석이 없다.
 */
import { MULTI_HOUSE } from "./legal-codes";
import type { ExclusionReason } from "./types/multi-house-surcharge.types";

/** SR1225-40 — 중과가 남는 경로에서만 부른다. 산입한 권리 ≥ 1 · 유효 수 ≥ 3 · 양도 주택 말고 산입한 주택 0채일 때 고지 */
export function rightsOnlyThreePlusNotice(p: {
  countedRightCount: number;
  effectiveHouseCount: number;
  otherCountedHouseCount: number;
}): string | undefined {
  if (p.countedRightCount < 1 || p.effectiveHouseCount < 3 || p.otherCountedHouseCount > 0) return undefined;
  return (
    `양도 주택 말고 주택 수에 넣은 다른 주택이 없고 조합원입주권·분양권만 ${p.countedRightCount}개입니다. ` +
    `${MULTI_HOUSE.HOUSE_RIGHT_3PLUS_ONLY_GENERAL}에 해당할 수 있으나 직접 해석이 없어 중과로 계산했습니다 — 확인이 필요합니다.`
  );
}

/** 12호로 주택 수에서 뺀 사유(`countEffectiveHouses`) — 가·나목 소형 신축·미분양 · 다·라목 세컨드홈 */
const TWELVE_HO_REASONS: ReadonlySet<string> = new Set(["small_new_house", "population_decline_second_home"]);

/** SR1225-97 — 10호(2주택 `only_general_two_house` · 3주택 이상 `only_one_remaining`)로 배제했고 산입한 권리가 없는데 12호로 뺀 다른 주택이 있으면 고지 */
export function twelveHoSideHouseNotice(p: {
  exclusionReasons: ReadonlyArray<Pick<ExclusionReason, "type">>;
  countedRightCount: number;
  excludedHouses: ReadonlyArray<{ houseId: string; reason: string }>;
  sellingHouseId: string;
}): string | undefined {
  const tenHo = p.exclusionReasons.find((r) => r.type === "only_general_two_house" || r.type === "only_one_remaining");
  if (!tenHo || p.countedRightCount > 0) return undefined;
  const n = p.excludedHouses.filter((e) => e.houseId !== p.sellingHouseId && TWELVE_HO_REASONS.has(e.reason)).length;
  if (n === 0) return undefined;
  const basis = tenHo.type === "only_general_two_house" ? MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL : MULTI_HOUSE.THREE_HOUSE_EXCLUSION_SOLE;
  return (
    `소득세법 시행령 §167의3①12호에 해당해 주택 수에 넣지 않은 주택 ${n}채가 따로 있습니다. ` +
    `이때도 「1개의 주택만 소유」(${basis})로 보는지 직접 해석이 없습니다 — 확인이 필요합니다.`
  );
}
