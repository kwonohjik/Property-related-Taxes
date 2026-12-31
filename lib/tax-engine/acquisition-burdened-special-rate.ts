/**
 * 부담부증여 × 세율특례(「지방세법」 §15①) — 사용자 결정 2026-12-25.
 *
 * 채무 부분을 유상으로 나누는 §7⑫은 「증여자의 채무를 인수하는 부담부 증여」 규정이다.
 * - 재산분할(6호): 증여가 아니라 부부공동재산의 청산이고(대법원 2016두36864) 채무도 분할 대상이다(대법원 2010므4071 전원합의체)
 *   → 채무 부분을 나누지 않고 전체를 무상취득 특례(3.5% − 2% = 1.5%)로 계산한다. 이 경우에 직접 답한 해석례는 없다 → 확인 필요 고지.
 * - 벌채용 입목(7호 · 영 §30①): 표준세율이 취득원인과 무관하게 §12①5호 1천분의 20 → 채무 부분·나머지 모두 0%라 나누지 않는다.
 * - 환매·상속·합병·공유물분할·건축물 이전(1~5호): 증여로 취득하는 경우가 아니라 함께 성립하지 않는다 → 화면·API는 막고, 엔진은 특례를 빼고 계산한다.
 */
import { ACQUISITION } from "./legal-codes";

/** 부담부증여와 함께 성립하지 않는 §15① 사유의 화면 이름 */
const INCOMPATIBLE_LABEL: Record<string, string> = {
  redemption: "환매",
  inheritance_one_house: "상속 1가구 1주택",
  corp_merger: "법인 합병",
  co_ownership_split: "공유물·합유물 분할",
  building_relocation: "건축물 이전",
};

interface Input {
  propertyType: string;
  acquisitionCause: string;
  specialRateType?: string;
}

/** 부담부증여에서 전체를 한 세율로 계산하는 특례 — 재산분할·벌채용 입목. 아니면 undefined */
export function burdenedGiftWholeSpecialRate(p: Input): "divorce_division" | "timber" | undefined {
  if (p.acquisitionCause !== "burdened_gift") return undefined;
  if (p.specialRateType === "divorce_division") return "divorce_division";
  if (p.specialRateType === "timber" && p.propertyType === "standing_tree") return "timber";
  return undefined;
}

/** 부담부증여와 함께 고를 수 없는 세율특례면 이유, 아니면 null — ⑤⑧⑫와 엔진 방어가 같이 쓰는 단일 술어 */
export function burdenedGiftSpecialRateIssue(p: Input): string | null {
  if (p.acquisitionCause !== "burdened_gift" || !p.specialRateType) return null;
  const label = INCOMPATIBLE_LABEL[p.specialRateType];
  if (label) {
    return `세율특례 「${label}」(${ACQUISITION.SPECIAL_RATE})은 증여로 취득하는 경우가 아니라 부담부증여와 함께 적용할 수 없습니다 — 취득원인을 실제 원인으로 바꾸거나 세율특례를 해제하세요.`;
  }
  if (p.specialRateType === "timber" && p.propertyType !== "standing_tree") {
    return `세율특례 「벌채용 입목」(${ACQUISITION.SPECIAL_RATE_TIMBER})은 물건 유형이 입목일 때만 적용합니다 — 물건 유형을 확인하거나 세율특례를 해제하세요.`;
  }
  return null;
}

export const BURDENED_GIFT_WHOLE_SPECIAL_RATE_NOTICE = {
  divorce_division:
    `이혼 재산분할은 증여가 아니라 부부공동재산의 청산이고 채무도 분할 대상이라, 인수한 채무 부분을 유상취득으로 나누지 않고 전체를 무상취득 세율특례(${ACQUISITION.SPECIAL_RATE_DIVORCE_DIVISION})로 계산합니다. ` +
    `채무 인수분에 직접 답한 해석례는 찾지 못했습니다 — 부부공동재산의 청산 범위를 넘거나 분할 비율의 차이를 정산하는 대가에 해당하는 부분은 유상취득이 될 수 있어 확인 필요입니다. ` +
    `취득일과 신고기한도 입력한 증여계약일을 기준으로 계산하므로 확인 필요입니다.`,
  timber:
    `벌채용 입목은 표준세율이 취득원인과 관계없이 1천분의 20(${ACQUISITION.RATE_STANDING_TREE})이라 채무 부분과 나머지의 세율이 같습니다 — 나누지 않고 전체를 2% − 2% = 0%(${ACQUISITION.SPECIAL_RATE_TIMBER})로 계산합니다.`,
} as const;
