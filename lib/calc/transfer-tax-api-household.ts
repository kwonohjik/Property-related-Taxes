/**
 * transfer-tax-api-household.ts — 양도세 요청 본문의 **세대 사실** 조각 (④⑬)
 *
 * `transfer-tax-api.ts`에서 분리했다(800줄 정책). 세대 보유 주택 명부 · 분양권·입주권 · 주택 수 · 권리 수 · §155 특례 · 합가 ·
 * §154① 단서 · 한시 유예를 만든다. 동작은 그대로다 — 호출부가 같은 자리에서 펼친다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { buildExemptionProvisoPayload } from "./exemption-proviso-payload";
import { buildFinalHouseRestartPayload } from "./final-house-restart";
import { calcFinalHouseRestartInScope } from "./final-house-restart";
import { buildInheritanceGeneralHousePayload } from "@/lib/calc/inheritance-general-house-scope";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { bundleRightAssetCount } from "@/lib/calc/household-house-count";
import { resolveHouseholdHousingCount } from "@/lib/calc/household-house-count";
import { resolveHouseholdRightCount } from "@/lib/calc/household-house-count";
import { buildHouseholdSpecialPayload } from "./transfer-tax-api-body-blocks";
import { buildMergeFacts } from "./transfer-tax-api-body-blocks";
import { buildReplacementHousePayload } from "./transfer-tax-api-helpers";
import { buildRightThreeYearExceptionPayload } from "./transfer-tax-api-helpers";
import { buildMergedHouseholdFirstHousePayload } from "./transfer-tax-api-helpers";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { buildHousesPayload } from "./transfer-tax-api-houses";
import { cardRentalSurchargeHouseCount } from "./card-rental-house-count";
import { rosterOriginQuestionOpen } from "./roster-origin-question";
import { householdFactsAssetOf } from "./household-facts-asset";
import { buildOneHouseExtraFactsPayload } from "./one-house-extra-facts-payload";
import { calcReplacementHouseApplies } from "./replacement-house-scope";
import { specialHouseExclusionsPayload } from "@/lib/calc/house-count-exclusion-rows";
import { calcProvisoMode } from "./transfer-tax-api-residence";
import { calcParentalCareMergeSendable } from "./temporary-two-house-section-scope";

/** 세대·주택 현황의 기준 자산과 명부·권리 목록 */
export function buildHouseholdRoster(form: TransferFormData, primary: AssetForm) {
  // ── 다른 보유 주택 목록 (④⑬ 헬퍼로 위임 — transfer-tax-api-houses.ts) ──
  // 분양권/입주권만 있고 다른 주택은 없는 경우(양도주택 + 분양권)도 정밀 판정되도록 게이트 확장. SR1225-10 — §155⑳ 카드만 있는 경우도 같다.
  // NH-14 — 첫 자산이 주택 계열이 아니어도 함께 양도 주택이 있으면 그 주택이 «세대·주택 현황»의 기준 자산이다(⑤ `Step4` 칸 · ⑧과 같은 leaf).
  //   명부의 양도 주택 행(`sellingHouseId`)·세대 주택 수·분양권 목록이 모두 이 자산 종류로 갈린다.
  const householdAsset = householdFactsAssetOf(form.assets, form.assetSplitMode) ?? primary;
  const housesPayload = buildHousesPayload(
    householdAsset,
    form.houses,
    form.presaleRights.length,
    form.sellingHouseExclusion,
    form.transferDate,
    // MHS2612-MS-16 — 원조합원 기존건물 취득일은 ⑤ 경위 질문이 열린 행만(⑤ `HousesListSection`과 같은 leaf)
    { originQuestionOpen: (h) => rosterOriginQuestionOpen(form, h, false), cardRentalHouses: cardRentalSurchargeHouseCount(form) },
  );

  // ── 세대 보유 분양권·입주권 (취득일 입력분만 — §104⑦2호·4호 주택수 산입) ──
  // 다건 ⑬과 **같은 leaf**를 쓴다 — 종전에는 다건에 이 규칙이 아예 없어 침묵 소실했다(P1-02).
  const presaleRightsPayload = buildPresaleRightsPayload(householdAsset.assetKind, form.presaleRights);
  return { householdAsset, housesPayload, presaleRightsPayload };
}

/** 세대 보유 주택 수 · 조합원입주권 수 */
export function buildHouseholdCountPayload(form: TransferFormData, householdAsset: AssetForm, fractionalBundleMerge: boolean) {
  return {
    /**
     * Q-8 — **명부가 정본, 스칼라는 간이 입력**(계획서 §5.11).
     * 파싱 기본값(`|| 0`)은 **그대로 둔다** — 이 호출부의 규약이다(`household-house-count.ts` 🔑).
     */
    householdHousingCount: resolveHouseholdHousingCount({
      primaryKind: householdAsset.assetKind,
      declared: parseInt(form.householdHousingCount) || 0,
      houses: form.houses,
      transferDate: form.transferDate,
      legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
    }),
    // 사례 36 §89①4호 가목·나목 — 조합원입주권 수 (양도일 현재). PR-D(2026-10-05) — 스칼라
    // 숫자 칸을 없애고 명부(`presaleRights`)에서 도출한다(판정 메뉴와 같은 leaf, 3중 패턴).
    // 함께 양도 묶음 안 입주권도 양도일 현재 보유로 센다(`companion-right-4ho-open.plan.md` Q-1) — Step4 표시와 같은 식(3중 패턴).
    householdRightCount: resolveHouseholdRightCount(
      householdAsset.assetKind,
      form.presaleRights,
      form.transferDate,
      bundleRightAssetCount(form.assets, fractionalBundleMerge),
    ),
  };
}

/** 1세대1주택 비과세·다주택 중과가 함께 읽는 세대 사실 */
export function buildHouseholdFactsPayload(args: {
  form: TransferFormData;
  /** 세대 기준 폼 뷰(`householdFactsFormView`) */
  householdView: TransferFormData;
  hfCompanionId: string | undefined;
  housesPayload: ReturnType<typeof buildHouseholdRoster>["housesPayload"];
  presaleRightsPayload: ReturnType<typeof buildHouseholdRoster>["presaleRightsPayload"];
}) {
  const { form, householdView, hfCompanionId, housesPayload, presaleRightsPayload } = args;
  return {
    // ⑬ P5 모드 2 — 보유 감면주택 주택수 제외 (폼 전역 + 명부 행 ⑥ · article 입력분만) — 다건 ⑬과 같은 leaf
    specialHouseExclusions: specialHouseExclusionsPayload(householdView), // NH-14 후속 — 세대 기준 폼 뷰(명부 행 ⑥ 게이트)
    // ④⑬ §155⑤ 일시적 2주택 · §155⑧ 수도권 밖 부득이 · §155⑦ 농어촌주택 (body-blocks로 분리)
    ...buildHouseholdSpecialPayload(householdView, householdView.assets[0]), // NH-14 후속 — 양도 주택 = 세대 기준 자산
    // ⑬ NH-14 후속 — 함께 양도 주택이 세대 기준 자산이면 그 id(⑭가 그 카드에 세대 사실을 싣는다)
    ...(hfCompanionId ? { householdFactsCompanionAssetId: hfCompanionId } : {}),
    // ④⑬ §156의2⑤ 대체주택 비과세 특례 FLAT → nested (helpers로 분리, 800줄 정책)
    // 🔴 판정 메뉴와 **같은 조건**으로 게이트한다(OH-05 계산기 경로) — 넘겨받은 stale 토글이
    //    입주권 없는 1주택을 비과세로 만들었다(엔진 대체주택 분기는 주택 수를 보지 않는다).
    ...(calcReplacementHouseApplies(form) ? buildReplacementHousePayload(form) : {}),
    /**
     * ④⑬ §155의2 장기저당담보 · §155의3 상생임대 — **판정 메뉴에서 넘겨받은 사실**(P5-a).
     *
     * 🔴 이 계산기에는 두 특례의 입력 위젯이 없다(D-4). 그래서 여기 실리는 값은 사용자 입력이
     *    아니라 `openTransferWithOneHouseFacts`가 판정 메뉴 폼에서 실어 온 것이다.
     *    ⑨~⑭(Zod·엔진 타입·route 매핑·다건 route)는 **P3이 이미 열어 뒀다** — 막혀 있던 것은
     *    클라이언트 ①~⑧뿐이었다.
     *
     * 🔑 빌더는 판정 메뉴 어댑터와 **같은 함수**다. 베껴 쓰면 같은 사실에 두 본문이 나간다.
     * 🔑 운반 상자(`importedOneHouseFacts`)·출처 id(`sourceJudgmentId`)는 **전송하지 않는다** —
     *    UI 메타이고 엔진이 아는 이름은 nested 두 키뿐이다.
     */
    ...buildOneHouseExtraFactsPayload(form.importedOneHouseFacts),
    ...buildRightThreeYearExceptionPayload(form),
    ...buildMergedHouseholdFirstHousePayload(form),
    ...(housesPayload ? { houses: housesPayload, sellingHouseId: "selling" } : {}),
    ...(presaleRightsPayload ? { presaleRights: presaleRightsPayload } : {}),
    // ⑬ §89①4호 가·나목 분양권 게이트(`oneRightPresaleGate`) — PR-D ⑧ 확인 echo(roster-required-other-assets §4-6).
    //    목록이 비어 있을 때만 엔진이 보므로 비조건 전송해도 안전하다(⑫가 게이트, strip 방지).
    householdNoPresaleRightsConfirmed: form.householdNoPresaleRightsConfirmed,
    // §155④⑤ 합가 — 증여세 부담부증여 경로와 공용 leaf(E-1 한계 G4). 동거봉양은 ⑧과 같은 게이트로 거른다(MHS2612-P10-V2 — 숨은 칸의 연령 없는 합가일 미전송).
    ...buildMergeFacts(calcParentalCareMergeSendable(form) ? form : { ...form, parentalCareMergeDate: "" }),
    ...(form.generalHouseGiftedFromDecedentWithin2yr ? { generalHouseGiftedFromDecedentWithin2yr: true } : {}),
    // ⑬ OH-12c 증여일 · OH-12 상속개시 당시 보유 권리의 신축주택 — 게이트와 같은 조건(단일 빌더)
    ...buildInheritanceGeneralHousePayload(form),
    // ⑬ §156의2⑥·⑦ · §156의3④·⑤ 상속 권리 예외 축 — 긍정 선언·⑮ 선택
    ...(form.inheritedRightChoiceWhenBothHeld
      ? { inheritedRightChoiceWhenBothHeld: form.inheritedRightChoiceWhenBothHeld }
      : {}),
    // §154① 단서 reason 정규화 — 카드 숨김(mode=null)·temp-two-house 무효 reason(나·다목)은 미전송 (Part D 게이트, mirror).
    //   게이트 인자는 ⑤ Step4 거주 안내·⑧과 같은 leaf(`calcProvisoMode`) — 종전 이 자리의 인라인 복제본과 인자가 같다. 본문 조립은 증여세 부담부증여 경로와 공용 leaf(E-1 후속).
    ...buildExemptionProvisoPayload(householdView, calcProvisoMode(householdView)), // NH-14 후속 — ② 섹션과 같은 세대 기준 폼 뷰
    // ⑬ OH-22 §154⑤ 단서 처분 이력 — ⑤·⑧과 같은 노출 술어(범위 밖·미답이면 키 없음)
    ...buildFinalHouseRestartPayload(householdView, calcFinalHouseRestartInScope(householdView)), // NH-14 후속 — ② 섹션과 같은 뷰
    // ⑬ 다주택 중과 한시 유예 — houses 제공 시에만 엔진이 소비 (form-global gracePeriod)
    // 술어는 ⑤ 위젯·⑧ validate와 **같은 함수**를 쓴다 (Q03) — 종전에는 셋이 갈라져
    // 「⑤는 열리고 ④는 보내는데 ⑧이 검증 안 함」·「창 안인데 stale 값이 전송됨」으로 400이 났다.
    ...(gracePeriodInScope(form) && form.gracePeriod ? { gracePeriod: form.gracePeriod } : {}),
  };
}
