/**
 * 「③ 특례 섹션이 **화면에 있는가**」 — 계산기 ⑤ 렌더 술어.
 *
 * ## 왜 필요한가 — 한 게이트가 세 층에서 서로 달랐다 (2026-09-07 UI 리뷰 보통)
 *
 * ⑤(`Step4.tsx`)는 `isHousingLike(주 자산) && 세대 주택수 ≥ 2`에서만 섹션을 렌더한다.
 * 그런데 ⑧·④는 그 조건을 **모른 채** 각자 다른 술어를 썼고, 어긋남이 **양방향**으로 났다:
 *
 * | 방향 | 조합 | 종전 동작 |
 * |---|---|---|
 * | 화면엔 **없는데** ⑧이 요구 | 2채 → 1채로 정정 후 `replacementHouseSpecial` 잔존 | 「대체주택 특례: 사업시행계획인가일을 입력하세요」 외 **4건**이 계산을 영구 차단. 그 값을 채우거나 토글을 끌 컨트롤이 화면 어디에도 없다 |
 * | 화면엔 **있는데** ⑧이 안 봄 | 입주권·분양권·재개발APT 2채 + 일시적 2주택 ON + 신규 취득일 미입력 | 경고 **0건**. ④가 `temporaryTwoHouse` 키를 만들지 않아 §155① 특례가 **조용히 누락**된다 |
 *
 * ⑧의 종전 술어는 `provisoGate(...).mode === "temporary_two_house"`였는데, 그것은
 * **§154① 단서 카드**의 노출 맥락(1세대 + `assetKind === "housing"` + 정확히 2채)이라
 * 이 섹션의 노출 조건보다 **좁다**. 목적이 다른 게이트를 빌려 쓴 것이 원인이다.
 *
 * ## ④는 건드리지 않았다 — 실측 no-op
 *
 * 섹션이 숨겨진 상태(1채·비주택)에서도 ④는 `temporaryTwoHouse`·`replacementHouse`를
 * **그대로 전송**한다. 다만 그 payload가 세액을 움직이지 않는 것을 라우트 실측으로 확인했다
 * (토지 1채 · 주택 3채 두 조합 모두 총세액 837,028,500으로 **델타 0**) — 엔진이 §155①·
 * §156의2⑤의 자기 요건에서 이미 배제하기 때문이다. 증명된 no-op에 게이트를 새로 다는 것은
 * 범위 밖이라 남겨 둔다. `buildHouseholdSpecialPayload`는 **다건(신고 단위) 경로와 공유**라
 * 여기서 좁히면 그쪽 영향을 따로 재야 한다.
 *
 * ## 근거
 *
 * 「소득세법 시행령」 §155①의 일시적 2주택은 정의상 **종전 주택 + 신규 주택 2채 보유**
 * 상태이고, 양도 대상은 주택 계열 자산이다. 1채 세대·비주택 양도에서는 성립할 수 없다.
 *
 * ## 🔄 ⑧은 더 이상 이 술어를 쓰지 않는다 (P6-b)
 *
 * 계산기 ③은 `mode="calc"`로 **§155⑧ + 합가**만 그리고, 나머지 특례의 입력·검증은 판정
 * 메뉴가 소유한다(`judgmentTemporaryTwoHouseVisible`). 그래서 종전의 3층 공용(⑤·④·⑧)
 * 중 **⑧이 빠졌다** — 위 표의 양방향 어긋남은 이제 화면마다 한 술어씩으로 막는다.
 *
 * ⚠️ 그래도 이 술어를 넓히면 **계산기 ⑤만** 열린다. §155⑧·합가는 2채 이상에서 의미가
 *    있으므로(§167의10①4호는 정확히 2채, §167의3⑨는 3채 이상) 현재 조건이 둘을 함께 덮는다.
 */
import { isHousingLike } from "@/lib/calc/housing-like-asset";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

/**
 * ③ 섹션(§155①·⑦·⑧·⑯·⑱ · §154① 단서 · §156의2⑤)이 노출되는가.
 *
 * ⚠️ 넓히면 ⑤·④·⑧이 **동시에** 열린다. 한쪽만 바꾸면 이 함수를 뽑은 이유가 없어진다.
 */
export function temporaryTwoHouseSectionVisible(args: {
  primaryAssetKind: string | undefined;
  householdHousingCount: string | undefined;
}): boolean {
  return (
    isHousingLike(args.primaryAssetKind) &&
    parseInt(args.householdHousingCount ?? "0", 10) >= 2
  );
}

type CalcMergeForm = Pick<TransferFormData, "assets" | "assetSplitMode" | "householdHousingCount" | "parentalCareParentAge">;

/** 계산기 ③ 섹션 노출 — 세대 기준 자산(NH-14 뷰)으로 부른다. ⑤ `Step4`·⑧ `transfer-tax-validate-step1.ts`와 같은 인자. */
export function calcTemporaryTwoHouseSectionVisible(form: Omit<CalcMergeForm, "parentalCareParentAge">): boolean {
  return temporaryTwoHouseSectionVisible({
    primaryAssetKind: householdFactsFormView(form).assets?.[0]?.assetKind,
    householdHousingCount: form.householdHousingCount,
  });
}

/**
 * ④ 계산기 단건·다건이 동거봉양 합가(`parentalCareMerge`)를 싣는가 — MHS2612-P10-V2(사용자 결정 2026-12-08: ⑫ 차단 + 계산기 ④ 전송 조건).
 *
 * ⑫는 합가일이 있으면 연령을 필수로 받는다. ⑧은 ③ 섹션(합가 칸)이 보일 때만 연령 미선택을 막으므로, 섹션이 숨었고 연령도 없는
 * 합가일(칸이 사라진 뒤 남은 값)을 실으면 「⑧ 통과 ↔ ⑫ 400」 막다른 길이 된다 ⇒ 싣지 않는다.
 * 연령이 있으면 섹션이 숨어도 싣는다 — 판정 메뉴는 계산기 ③보다 넓은 구간(주택 1 + 권리 — `judgmentMergeInputVisible`)에서
 * 합가일·연령을 받아 넘긴다. 실측: 그 인계(주택 1 + 입주권 · 60세 이상)를 빼면 단건 route가 비과세 0원 → 과세 150,766,000원.
 */
export function calcParentalCareMergeSendable(form: CalcMergeForm): boolean {
  return !!form.parentalCareParentAge || calcTemporaryTwoHouseSectionVisible(form);
}
