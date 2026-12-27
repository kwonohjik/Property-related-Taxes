/**
 * 다주택 중과 **한시 유예 경과조치**(§167의3①12의2 나·다목 · §167의10①12의2 나·다목)
 * 입력이 의미를 갖는 범위 — ⑤ UI · ④ 전송 · ⑧ validate **공용 단일 소스**.
 *
 * ## 왜 뽑았나 (2026-09-05 · 코드리뷰 Q03)
 *
 * 세 게이트가 서로 달랐다:
 *
 * | 층 | 종전 조건 |
 * |---|---|
 * | ⑤ 위젯 노출 | `!hideGracePeriod && isOneHousehold && 주택수≥2(MS-04: 주택+권리) && (houses>0 ‖ 분양권>0)` |
 * | ④ 전송 | `housesPayload && form.gracePeriod` — 즉 `isHousingLike(주자산) && (houses>0 ‖ 분양권>0)` |
 * | ⑧ validate | `!graceHidden && **houses.length > 0** && form.gracePeriod` |
 *
 * MHS2612-MS-04 — 아래 표의 「주택수≥2」는 **주택 + 양도일 현재 보유 분양권·조합원입주권 수 ≥ 2**로 바뀌었다
 * (`housingPlusRightsAtTransfer`, 법 §104⑦2호·4호). 기준 자산도 `form.assets[0]`이 아니라 세대 기준 자산이다
 * (`householdFactsAssetOf` — 토지 먼저 함께 양도 묶음에서 ⑤ 뷰와 ④⑧ 원래 폼이 같은 자산을 본다).
 * SR1225-10 — §155⑳ 카드의 임대 호도 주택 수와 「보유 항목」에 든다(`cardRentalSurchargeHouseCount`). 카드만 적은 세대도 ④가 양도 주택 행을 싣는다.
 *
 * 두 갈래로 갈라졌다:
 *
 * 1. **분양권·입주권만 있고 보유 주택이 0건**이면 ⑤는 열리고 ④는 보내는데 ⑧이 **검증하지
 *    않는다** — 매매계약일을 비운 채 계산하면 ⑫ Zod가 `contractDate`를 요구해 **400**이 난다.
 * 2. **한시배제 창 안**(`isMultiHouseSurchargeSuppressed`)에서는 ⑤가 숨고 ⑧이 건너뛰는데
 *    ④에는 그 게이트가 **없다** — 창 밖에서 입력해 둔 값이 남아 있으면 그대로 전송돼
 *    같은 400이 난다.
 *
 * ⇒ 한 술어를 세 층이 공유한다. 조건을 복제하면 같은 방식으로 다시 갈라진다
 *   (memory `feedback_shared_predicate_argument_parity`).
 *
 * ⚠️ 한시배제 창 안에서 이 입력이 **증명 가능한 no-op**이라는 점이 ⑧이 건너뛰던 근거였다 —
 *    `checkGracePeriodExemption`의 가목 우선 게이트가 `gracePeriod` 내용과 무관하게
 *    `suspended: true`를 낸다. 그래서 「창 안 = 범위 밖」은 이 술어에서도 유지한다.
 */

import { isSurchargeSuppressedForPrimary } from "./surcharge-holding-start";
import { isHousingLike } from "./housing-like-asset";
import { householdFactsAssetOf } from "./household-facts-asset";
import { housingPlusRightsAtTransfer } from "./household-house-count";
import { cardRentalSurchargeHouseCount } from "./card-rental-house-count";
import { sellingOriginHouseRows } from "./card-rental-house-count";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

export function gracePeriodInScope(
  form: Pick<
    TransferFormData,
    "transferDate" | "assets" | "assetSplitMode" | "isOneHousehold" | "householdHousingCount" | "houses" | "presaleRights"
  >,
): boolean {
  // MHS2612-MS-04 — 세대 기준 자산으로 판정한다(D-8). 함께 양도 묶음에서 토지가 먼저여도 ⑤(세대 기준 뷰)와 ④⑧(원래 폼)이 같은 자산을 본다.
  const primary = householdFactsAssetOf(form.assets, form.assetSplitMode);
  if (!primary) return false;
  // ④가 `housesPayload`로 이미 요구하던 조건 — 양도 물건이 주택 계열이 아니면 중과 축 자체가 없다.
  if (!isHousingLike(primary.assetKind)) return false;
  // 한시배제 창 안 = 증명 가능한 no-op (위 ⚠️).
  //   보유기간 기산일은 ④ 와이어(원조합원 기존주택 취득일 · 상속개시일 · 이월과세 증여 등기접수일)와 같은 leaf다 — MHS2612-MS-16·MS-24.
  const cardRentalHouses = cardRentalSurchargeHouseCount(form);
  if (isSurchargeSuppressedForPrimary(form.transferDate, primary, sellingOriginHouseRows(form))) return false;
  if (!form.isOneHousehold) return false;
  // MHS2612-MS-04 — 주택 + 양도일 현재 권리 수(D-2·D-3). 종전은 주택만 세어 1+권리 세대의 입력이 ⑤·④·⑧ 모두 닫혔다.
  if (housingPlusRightsAtTransfer(form, primary.assetKind) + cardRentalHouses < 2) return false;
  return (form.houses?.length ?? 0) > 0 || (form.presaleRights?.length ?? 0) > 0 || cardRentalHouses > 0;
}
