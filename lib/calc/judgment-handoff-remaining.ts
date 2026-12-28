/**
 * 판정 메뉴 → 양도소득세 계산기로 넘긴 뒤 계산기에서 **더 넣어야 계산되는 값** (2026-11 리뷰 I-15 · D-49).
 *
 * 종전 안내(「취득가액·필요경비」)는 실측과 달랐다 — 계산기 ⑧이 막는 값은 주택이면 소재지(비웠을 때)·취득가액,
 * 입주권이면 소재지(비웠을 때)·권리가액·인가 전 부분의 종전 주택 취득가액이고, 필요경비·청산금은 ⑧ 필수가 아니다.
 * 이 목록대로 채우면 계산기 ⑧이 0건이다(anchor `judgment-display-pr13`).
 *
 * 공유 지분율은 ⑧이 막지 않는 값이라 이 목록과 따로 「확인할 값」으로 둔다(D-49) — 넘기기는 자산을 통째로 바꿔 지분이 100%가 된다.
 */
import { judgmentSaleIsHousing, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { giftHandoffAsset } from "./gift-household-handoff";

export function handoffRemainingInputs(form: OneHouseJudgmentFormData): string[] {
  const p = form.assets[0];
  const address = !p?.addressRoad?.trim() && !p?.addressJibun?.trim() ? ["소재지"] : [];
  if (!judgmentSaleIsHousing(form)) return [...address, "권리가액", "관리처분계획 인가 전 부분의 종전 주택 취득가액"];
  return [...address, ...acquisitionPriceInputs(p, form.transferDate)];
}

/** N-17 — 취득가액 칸은 넘긴 뒤의 취득 원인마다 다르다. 원인은 넘기기와 같은 leaf(`giftHandoffAsset`)로 정한다. */
function acquisitionPriceInputs(p: AssetForm, transferDate: string): string[] {
  const cause = giftHandoffAsset(p, transferDate).acquisitionCause;
  // 의제취득일 전 상속·증여는 계산기 ⑧의 칸이 따로라 종전 이름으로 둔다
  if (cause !== "carryover_gift" && preDeemedResidenceStart(p)) return ["취득가액"];
  if (cause === "carryover_gift") return ["증여자 취득가액", "증여 당시 평가액"];
  if (cause === "gift") return ["증여 신고가액"];
  if (cause === "inheritance") return ["상속세 신고가액"];
  return ["취득가액"];
}

/**
 * N-14 (결정 Q-5) — 주택을 소재지 없이 넘기면 판정 메뉴의 조정대상지역 토글 답이 쓰였다. 계산기에서 소재지를 넣으면 주소 기준 판정이
 * 그 답을 대신한다(결정 #5 A) — 결과가 달라질 수 있음을 미리 알린다.
 */
export const HANDOFF_ADDRESS_REJUDGE_NOTE = "소재지를 넣으면 조정대상지역이 주소 기준으로 다시 판정됩니다.";

export function handoffNeedsAddressNote(remaining: readonly string[] | undefined): boolean {
  return !!remaining && remaining.includes("소재지") && !remaining.includes("권리가액");
}

/** 폼을 모르는 화면(불러오기 모달)용 — 위 목록의 두 갈래를 한 문장으로. */
export const HANDOFF_REMAINING_INPUTS_SUMMARY =
  "주택은 소재지(비어 있으면)·취득가액(증여는 증여 신고가액, 상속은 상속세 신고가액, 이월과세 대상 증여는 증여자 취득가액과 증여 당시 평가액), 조합원입주권은 소재지(비어 있으면)·권리가액·관리처분계획 인가 전 부분의 종전 주택 취득가액";

/** D-49 — 공동명의 확인 안내(넘기기·불러오기 두 문구 공용). */
// PR-20b 뒤: 판정 메뉴 ②의 공동명의 토글·지분율이 넘기기로 함께 간다 — 켜지 않은 판정은 100%로 넘어간다.
export const HANDOFF_OWNERSHIP_SHARE_NOTE =
  "공동명의라면 판정 메뉴 ②에서 「공동명의(지분)로 소유합니다」를 켜고 본인 지분율을 넣으세요 — 그 지분이 계산기로 함께 넘어갑니다. 켜지 않은 판정은 100%로 넘어가므로 " +
  "계산기의 〈공유 지분율〉을 본인 지분으로 고치고 〈나머지 지분은 타인 소유〉를 켜세요. 판정 메뉴의 금액은 주택 전체(100%) 기준입니다.";
