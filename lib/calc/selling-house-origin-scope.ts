/**
 * 양도 주택이 **기존주택의 연장**일 때의 §155① 종전주택 취득일 (결정 #43 하위 2 가 · G6-4) — ⑤ 노출·④ 전송·⑧ 검증이 같은 술어를 쓴다.
 *
 * 보유 주택을 헐고 다시 지은 주택, 원조합원 기존주택이 완공된 주택은 새로 취득한 주택이 아니라 기존주택의 연장이다(조심 2016서2731).
 * 양도 주택 「취득일」에 사용승인일·잔금일을 넣으면 헐기 전 주택을 가진 기간 중에 취득한 명부 주택이 「양도 주택보다 먼저 취득」으로
 * 읽혀 신규 주택 후보에서 빠진다. 헐기 전 주택 취득일을 따로 받아 §155① 종전주택 취득일로 쓴다.
 *
 * - 노출·적용: 양도 자산이 `housing`이고 다른 주택이나 분양권·입주권 행이 있을 때.
 *   SR1225-10 — 중과 축(원조합원 기산일 · 상가 출자)은 §155⑳ 카드의 임대 호만 있어도 묻고 싣는다: 호출부가 `houseCount`에 `sellingOriginHouseRows(form)`을
 *   넘긴다. §155① 대체(`sellingHousePreviousDateOverride`)는 명부 행 수를 넘기고(짝이 될 신규 주택은 명부에서 고른다), 1세대1주택 판정 메뉴는
 *   명부 행 + 분양권·입주권 행 수를 넘긴다(카드 임대 호 없음).
 *   재개발 신축(`redevelopment_apt`)은 별도 축(`RedevelopmentFormSlice`)이라 이 질문(헐기 전 주택 취득일)을 받지 않는다.
 *   예외 — 토지만 출자한 원조합원 완공APT는 상가 출자 토글 하나만 받는다(`redevShopQuestionVisible` · 집행기준 104-0-9).
 * - 비운 칸은 「일반 취득」이다 — 취득일 그대로(종전 동작). 갈래만 고르고 날짜를 비우면 ⑧이 막는다.
 * - 이 날짜는 §155① · §156의2 · §156의3의 종전주택 취득일(엔진 `sellingPredecessorHouseOf`)과 (원조합원이면) 다주택 중과 한시 유예 보유기간 기산
 *   (`sellingOriginalMemberHouseDate` — MHS2612-MS-16)에 쓴다.
 *   장기보유특별공제·세율 기산은 그대로 양도 주택 「취득일」을 쓴다. §154①의 보유·거주는 §154⑧1호로 통산한다(`selfRebuiltHousePayload`).
 * - 입력 모델이 둘이다(MHS2612-MS-16): 모델 1 = 「취득일」에 헐기 전 종전주택 취득일을 넣는다(판정 메뉴 Step3 규약 — 같은 날짜를 여기에도),
 *   블록 모델 = 「취득일」에 완공일을 넣고 이 칸에 헐기 전 날짜를 넣는다(계산기 안내). 어느 쪽이든 ⑧은 「헐기 전 날짜 ≤ 취득일」만 막는다.
 */
import { toDate } from "@/lib/api/date-coerce";
import { maxPriorResidenceMonthsBetween } from "@/lib/tax-engine/one-house/gift-household-basis";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { householdBuildingCarryoverApplied } from "@/lib/calc/redev-field-scope";
import { landContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import { primaryAcquisitionDateOf } from "@/lib/calc/transfer-tax-api-carryover";

type SellingAsset = Partial<AssetForm>;

/**
 * 헐기 전 주택 취득일을 받는 갈래인가 — 기존주택의 연장(자가 재건축·원조합원 기존주택)이다. 상가·토지 출자 원조합원(`original_member_non_house`)은 아니다:
 * 그 주택은 새로 취득한 주택이라 §155① 종전주택 취득일·보유기간 기산을 바꾸지 않고, 날짜 칸은 관리처분계획 인가일(`sellingHouseApprovalDate`)뿐이다.
 */
function extendsExistingHouse(kind: SellingAsset["sellingHouseRebuildKind"]): boolean {
  return kind === "self_rebuild" || kind === "original_member_house";
}

/**
 * ⑤ — 양도 주택의 취득 경위 질문을 여는가. 겸용주택은 블록을 그리지 않으므로(`HousesListSection`) 닫혀 있다 — 남은 옛 값은 화면에서 볼 수도
 * 지울 수도 없어 ④⑤⑧ 어디서도 읽지 않는다.
 */
export function sellingHouseOriginQuestionVisible(
  primary: Partial<Pick<AssetForm, "assetKind" | "isMixedUseHouse">> | undefined,
  houseCount: number | undefined,
): boolean {
  return primary?.assetKind === "housing" && !primary.isMixedUseHouse && (houseCount ?? 0) > 0;
}

/**
 * §155① 종전주택 취득일의 **대체값** — 기존주택의 연장이면 헐기 전 주택 취득일, 아니면 `undefined`(호출부가 제 기준 취득일을 그대로 쓴다).
 * 질문이 닫혀 있으면 남아 있는 옛 값(stale)은 읽지 않는다. 호출부마다 기준 취득일의 규약이 달라(`primaryAcquisitionDateOf` 등) 값을 합치지 않고 대체만 돌려준다.
 *
 * 승계조합원 완공APT는 질문과 무관하게 **준공일(사용승인서 교부일)** 이다(F-1 Q-1 (c)) — 영 §162①4호 · 서면-2022-부동산-0565
 * (승계 입주권으로 취득한 주택의 취득시기 = 사용승인서 교부일). 엔진 판정 번역(`translateRedevAptForHousingJudgment`)과 같은 날짜다.
 * 본문 `acquisitionDate`(입주권 승계일)는 §166 산식·명부 양도 행에 그대로 쓴다. 준공일이 비면 대체하지 않는다(⑧이 먼저 막는다).
 * 사용승인 전에 취득한 명부 주택은 이 날짜보다 먼저라 신규 주택 후보에서 빠진다 — 양도 주택이 나중에 취득한 주택이기 때문이다.
 *
 * 토지만 출자한 원조합원 완공APT도 준공일이다(F-1 Q-3 사용자 결정 2026-10-25 — 영 §162①4호 문언). 본문 `acquisitionDate`
 * (토지 취득일)는 그대로다. 세대원 건물 출자 통산(#12)을 적용 중이면 **세대원 건물 취득일**이다 — 세대가 그 주택을 가진 날
 * (Q-B1 사용자 결정 2026-10-26). 준공일이 비면 엔진 helper(`householdBuildingCarryover`)가 통산하지 않으므로 대체하지 않는다 — 엔진 번역과 같은 조건이다.
 *
 * 주택을 출자한 원조합원 완공APT는 대체하지 않는다 — 재건축주택은 기존주택의 연장이라 본문 `acquisitionDate`(멸실 전 주택 취득일)가
 * 종전주택 취득일이다(부동산납세과-777 · 대법원 2008두16261 심리불속행 · F-1 Q-2).
 */
export function sellingHousePreviousDateOverride(primary: SellingAsset | undefined, houseCount: number | undefined): string | undefined {
  if (
    primary?.assetKind === "redevelopment_apt" &&
    primary.redevIsSuccessorMember === "yes" &&
    (primary.redevSubject || "apt") === "apt"
  ) {
    return primary.redevCompletionDate || undefined;
  }
  if (primary?.assetKind === "redevelopment_apt") {
    const asset = primary as AssetForm;
    if (landContributedOriginalApt(asset)) {
      if (householdBuildingCarryoverApplied(asset) && asset.redevHouseholdBuildingAcquisitionDate) {
        return asset.redevCompletionDate ? asset.redevHouseholdBuildingAcquisitionDate : undefined;
      }
      return asset.redevCompletionDate || undefined;
    }
  }
  if (!primary || !sellingHouseOriginQuestionVisible(primary, houseCount)) return undefined;
  if (!extendsExistingHouse(primary.sellingHouseRebuildKind) || !primary.sellingHouseExistingAcquisitionDate) return undefined;
  return primary.sellingHouseExistingAcquisitionDate;
}

/**
 * MHS2612-MS-16 — 12의2·구 12호 「법 §95④ 보유기간」 기산에 쓸 원조합원 기존주택 취득일(양도 행). ④ 전송(`buildHousesPayload` sellingHouse)과
 * 클라이언트 게이트 leaf(`surchargeHoldingStartOfPrimary`)가 같은 함수를 읽는다 — 엔진 leaf `resolveSurchargeHoldingStart` 우선순위 2와 같은 술어
 * (갈래가 원조합원 ∧ 날짜가 양도 행 취득일 이전). 갈래가 자가 재건축이면 괄호 밖이라 싣지 않는다. 질문이 닫혀 있으면 옛 값(stale)은 읽지 않는다.
 */
export function sellingOriginalMemberHouseDate(primary: SellingAsset | undefined, houseCount: number | undefined): string | undefined {
  if (!primary || !sellingHouseOriginQuestionVisible(primary, houseCount)) return undefined;
  if (primary.sellingHouseRebuildKind !== "original_member_house" || !primary.sellingHouseExistingAcquisitionDate) return undefined;
  const acquisition = primaryAcquisitionDateOf(primary as AssetForm);
  if (!acquisition || primary.sellingHouseExistingAcquisitionDate > acquisition) return undefined;
  return primary.sellingHouseExistingAcquisitionDate;
}

/**
 * SR1225-144 (결정 Q-52) — 위기 취득 특례 판정일로 쓸 자가 재건축 주택의 헐기 전 종전주택 취득일(양도 행). 원조합원 날짜(`sellingOriginalMemberHouseDate`)와 같은 게이트
 * (질문이 열려 있고 날짜가 양도 행 취득일 이전)다. 12의2·구 12호 기산은 바꾸지 않는다 — 엔진이 판정일에만 쓴다.
 */
export function sellingSelfRebuildHouseDate(primary: SellingAsset | undefined, houseCount: number | undefined): string | undefined {
  if (!primary || !sellingHouseOriginQuestionVisible(primary, houseCount)) return undefined;
  if (primary.sellingHouseRebuildKind !== "self_rebuild" || !primary.sellingHouseExistingAcquisitionDate) return undefined;
  const acquisition = primaryAcquisitionDateOf(primary as AssetForm);
  if (!acquisition || primary.sellingHouseExistingAcquisitionDate > acquisition) return undefined;
  return primary.sellingHouseExistingAcquisitionDate;
}

/**
 * ④⑬ 집행기준 104-0-9 — 양도 주택이 (재건축에) 상가를 출자한 원조합원의 완공 주택이면 엔진 양도 행에 싣는 사실(`originalMemberNonHouse` · `originalMemberApprovalDate`).
 * 위기 취득 특례(2009.3.16.~2012.12.31. 취득)의 취득 경위 배제만 읽는다 — 기산일(12의2·구 12호)은 바꾸지 않는다(건물 취득일 칸이 없다).
 * 인가일은 선택이다 — 비면 상가를 그 이전에 소유했는지 알 수 없어(모름) 배제 + 확인 필요로 읽힌다(엔진 `resolveCrisisOriginBar`). 질문이 닫혀 있으면 옛 값(stale)은 읽지 않는다.
 */
export function sellingOriginalMemberNonHouseFacts(
  primary: SellingAsset | undefined,
  houseCount: number | undefined,
): { originalMemberNonHouse: true; originalMemberApprovalDate?: string } | undefined {
  if (!primary || primary.sellingHouseRebuildKind !== "original_member_non_house") return undefined;
  // 재개발/재건축 APT — 인가일은 재개발 카드의 `redevApprovalDate`를 그대로 읽는다(같은 사실을 두 번 묻지 않는다).
  let approval: string | undefined;
  if (redevShopQuestionVisible(primary, houseCount)) approval = primary.redevApprovalDate;
  else if (sellingHouseOriginQuestionVisible(primary, houseCount)) approval = primary.sellingHouseApprovalDate;
  else return undefined;
  return { originalMemberNonHouse: true, ...(approval ? { originalMemberApprovalDate: approval } : {}) };
}

/**
 * SR1225-35 — 상속개시일과 관리처분계획 인가일로 출자 자산(토지 · 상가)을 상속받았는지 가린다. 인가일 앞이면 `"yes"`, 인가일이 비면 판정할 수 없어 `"unknown"`,
 * 인가일 이후면 조합원입주권을 상속받은 것이라(영 §155② 괄호) 싣지 않는다. 상속개시일이 비면 싣지 않는다(종전 동작).
 */
export function inheritedAsNonHouseOf(inheritedDate: string | undefined, approvalDate: string | undefined): "yes" | "unknown" | undefined {
  if (!inheritedDate) return undefined;
  if (!approvalDate) return "unknown";
  return inheritedDate < approvalDate ? "yes" : undefined;
}

/**
 * ④⑬ SR1225-35 — 양도 행. 토지만 출자한 원조합원 완공 APT(인가일 = 재개발 카드 `redevApprovalDate`)와 「주택」의 상가 출자 원조합원 갈래
 * (인가일 = `sellingHouseApprovalDate` · 질문이 열려 있을 때만)를 본다. 1주택 본문에도 싣는다(비과세 결론이 함께 바뀐다).
 */
export function sellingInheritedAsNonHouse(
  primary: SellingAsset | undefined,
  houseCount: number | undefined,
  inheritedDate: string | undefined,
): "yes" | "unknown" | undefined {
  if (!primary || !inheritedDate) return undefined;
  if (landContributedOriginalApt(primary as AssetForm)) return inheritedAsNonHouseOf(inheritedDate, primary.redevApprovalDate);
  if (primary.sellingHouseRebuildKind === "original_member_non_house" && sellingHouseOriginQuestionVisible(primary, houseCount)) {
    return inheritedAsNonHouseOf(inheritedDate, primary.sellingHouseApprovalDate);
  }
  return undefined;
}

/**
 * ⑤ 집행기준 104-0-9 — 「재개발/재건축 APT」 자산 종류에서 상가·토지 출자 질문을 여는가. **토지만 출자한 원조합원 완공APT**(`landContributedOriginalApt`)이고 명부 행이나 카드 임대 호가 있을 때만이다.
 * 승계조합원(입주권을 사서 취득)·주택 출자 원조합원(기존주택의 연장 — 취득 경위가 막지 않는다)·입주권 양도는 이 사실이 결론을 가르지 않아 묻지 않는다.
 * 값은 주택 갈래와 같은 필드(`sellingHouseRebuildKind: "original_member_non_house"`)를 쓴다 — 두 자산 종류가 한 필드를 나눠 갖고, 인가일만 재개발 카드(`redevApprovalDate`)에서 읽는다.
 */
export function redevShopQuestionVisible(primary: SellingAsset | undefined, houseCount: number | undefined): boolean {
  return !!primary && (houseCount ?? 0) > 0 && landContributedOriginalApt(primary as AssetForm);
}

/**
 * ⑧ — 갈래를 골랐는데 헐기 전 주택 취득일이 비었거나 양도 주택 취득일보다 늦다.
 * `memberToggleShown` — 다른 주택·권리가 없어도 원조합원 토글이 화면에 있는가(다주택 중과 판정 메뉴에는 없다).
 *   첫 자산이 주택이 아닌 함께 양도도 토글이 있다 — ⑤는 세대 기준 폼 뷰(`householdFactsFormView`)의 맨 앞 주택에 그린다.
 *   토글이 있으면 빈 날짜를 막는다. 자가 재건축 토글은 종전대로 막지 않는다.
 */
export function sellingHouseOriginIssue(
  primary: SellingAsset | undefined,
  houseCount: number | undefined,
  memberToggleShown = true,
): { field: string; message: string } | null {
  if (primary?.assetKind !== "housing" || primary.isMixedUseHouse || !extendsExistingHouse(primary.sellingHouseRebuildKind)) return null;
  const rows = sellingHouseOriginQuestionVisible(primary, houseCount);
  const existing = primary.sellingHouseExistingAcquisitionDate;
  if (!existing && (rows || (memberToggleShown && primary.sellingHouseRebuildKind === "original_member_house"))) {
    return {
      field: "sellingHouseExistingAcquisitionDate",
      message: `양도 주택이 기존주택을 헐고 다시 지은 주택이면 헐기 전(기존) 주택 취득일을 입력하세요 — 해당하지 않으면 ${rows ? "「일반 취득」을 고르세요" : "토글을 끄세요"}.`,
    };
  }
  if (rows && existing && primary.acquisitionDate && existing > primary.acquisitionDate) {
    return {
      field: "sellingHouseExistingAcquisitionDate",
      message: "헐기 전 주택 취득일은 양도 주택의 취득일보다 늦을 수 없습니다 — 취득일 칸에 헐기 전 날짜를 넣었다면 같은 날짜를 넣으세요.",
    };
  }
  return null;
}

/**
 * 원조합원이 「취득일」에 헐기 전 날짜를 넣은 입력(판정 메뉴 규약) — 「거주기간」 칸이 전 기간을 받으므로 「헐린 주택에서 거주한 개월」은 통산하지 않는다.
 */
export function memberAcquisitionHoldsOldDate(primary: SellingAsset | undefined): boolean {
  if (primary?.sellingHouseRebuildKind !== "original_member_house") return false;
  const previous = primary.sellingHouseExistingAcquisitionDate;
  const completion = primaryAcquisitionDateOf(primary as AssetForm);
  return !!previous && !!completion && previous >= completion;
}

/**
 * ④⑬ §154⑧1호 — 자가 재건축·원조합원 기존주택 양도의 헐린 주택 사실. 다른 주택·권리가 없어도 싣는다(보유·거주 통산은 주택 수와 무관).
 * 자산 종류가 「주택」이고 갈래가 그 둘일 때만 — 그 밖의 값(stale)은 읽지 않는다. 겸용주택은 대상이 아니다.
 * 원조합원은 헐기 전 취득일이 「취득일」(사용승인일)보다 앞일 때만 싣는다 — 「취득일」에 헐기 전 날짜를 넣은 입력(판정 메뉴 규약)은 이미 그날부터 센다.
 */
export function selfRebuiltHousePayload(primary: (SellingAsset & SelfRebuildExtra) | undefined) {
  if (primary?.assetKind !== "housing" || primary.isMixedUseHouse || !extendsExistingHouse(primary.sellingHouseRebuildKind)) return {};
  const previous = primary.sellingHouseExistingAcquisitionDate;
  if (!previous) return {};
  const member = primary.sellingHouseRebuildKind === "original_member_house";
  if (member && (!primaryAcquisitionDateOf(primary as AssetForm) || memberAcquisitionHoldsOldDate(primary))) return {};
  const months = parseInt(primary.selfRebuildPriorResidenceMonths ?? "", 10);
  return {
    selfRebuiltHouse: {
      previousAcquisitionDate: previous,
      ...(member ? { originalMember: true as const } : {}),
      ...(!member && primary.selfRebuildDemolitionDate ? { demolitionDate: primary.selfRebuildDemolitionDate } : {}),
      ...(months > 0 ? { previousResidenceMonths: months } : {}),
    },
  };
}

/**
 * ⑤ — 거주요건 기준일이 헐기 전 주택 취득일인가. 그때는 「취득 당시」를 상속의 「동일세대 보유 개시」로 부르지 않는다
 * (계산기 Step4·판정 메뉴 Step3 공용).
 */
export function isRebuildJudgmentDate(asset: (SellingAsset & SelfRebuildExtra) | undefined, judgmentDate: string): boolean {
  return !!judgmentDate && judgmentDate === selfRebuiltHousePayload(asset).selfRebuiltHouse?.previousAcquisitionDate;
}

/**
 * ⑧ — 「헐린 주택에서 거주한 개월」 칸의 값이 거주기간에 통산되는 입력인가(거주 상한 오류에 그 칸을 안내). 원조합원이 「취득일」에 헐기 전 날짜를 넣었으면
 * (판정 메뉴 규약) 「거주기간」 칸이 이미 전 기간을 받으므로 안내하지 않는다.
 */
export function selfRebuildPriorResidenceHintOpen(primary: SellingAsset | undefined): boolean {
  if (primary?.assetKind !== "housing" || primary.isMixedUseHouse || !extendsExistingHouse(primary.sellingHouseRebuildKind)) return false;
  if (primary.sellingHouseRebuildKind !== "original_member_house") return true;
  const previous = primary.sellingHouseExistingAcquisitionDate;
  return !!previous && previous < (primaryAcquisitionDateOf(primary as AssetForm) ?? "");
}

type SelfRebuildExtra = Partial<Pick<AssetForm, "selfRebuildDemolitionDate" | "selfRebuildPriorResidenceMonths">>;

/** ⑧ — 헐고 다시 지은 주택의 날짜·거주 개월 모순. 비운 멸실일은 막지 않는다(통산하지 않고 결과에 확인 필요). */
export function selfRebuildIssue(primary: (SellingAsset & SelfRebuildExtra) | undefined): { field: string; message: string } | null {
  // 원조합원 — 헐기 전 날짜가 「취득일」보다 늦으면 ④가 싣지 않는다. 다른 주택·권리가 없어 취득 경위 ⑧(`sellingHouseOriginIssue`)이 닫혀 있어도 막는다.
  if (
    primary?.assetKind === "housing" && !primary.isMixedUseHouse && primary.sellingHouseRebuildKind === "original_member_house" &&
    primary.sellingHouseExistingAcquisitionDate && primary.acquisitionDate && primary.sellingHouseExistingAcquisitionDate > primary.acquisitionDate
  ) {
    return {
      field: "sellingHouseExistingAcquisitionDate",
      message: "헐기 전 주택 취득일은 양도 주택의 취득일보다 늦을 수 없습니다 — 취득일 칸에 헐기 전 날짜를 넣었다면 같은 날짜를 넣으세요.",
    };
  }
  if (
    primary?.assetKind === "housing" && !primary.isMixedUseHouse && memberAcquisitionHoldsOldDate(primary) &&
    parseInt(primary.selfRebuildPriorResidenceMonths ?? "", 10) > 0
  ) {
    return {
      field: "selfRebuildPriorResidenceMonths",
      message: "「취득일」에 헐기 전 주택 취득일을 넣었으면 헐린 주택에서 거주한 기간은 「거주기간」에 합쳐 넣고 「헐린 주택에서 거주한 개월」은 비우세요.",
    };
  }
  const f = selfRebuiltHousePayload(primary).selfRebuiltHouse;
  if (!f) return null;
  if (f.originalMember) {
    const completion = primaryAcquisitionDateOf(primary as AssetForm);
    const max = maxPriorResidenceMonthsBetween(toDate(f.previousAcquisitionDate, "previousAcquisitionDate"), toDate(completion, "acquisitionDate"));
    return (f.previousResidenceMonths ?? 0) > max
      ? { field: "selfRebuildPriorResidenceMonths", message: "헐린 주택에서 거주한 개월이 취득일부터 새 주택 사용승인일까지의 기간보다 깁니다." }
      : null;
  }
  const date = f.demolitionDate;
  if (date && (date < f.previousAcquisitionDate || (primary?.acquisitionDate && date > primary.acquisitionDate))) {
    return {
      field: "selfRebuildDemolitionDate",
      message: "헐린 주택의 멸실일은 헐기 전 주택 취득일 이후, 새 주택 취득일(사용승인일) 이전이어야 합니다.",
    };
  }
  if (date && (f.previousResidenceMonths ?? 0) > maxPriorResidenceMonthsBetween(toDate(f.previousAcquisitionDate, "previousAcquisitionDate"), toDate(date, "demolitionDate"))) {
    return { field: "selfRebuildPriorResidenceMonths", message: "헐린 주택에서 거주한 개월이 취득일부터 멸실일까지의 기간보다 깁니다." };
  }
  return null;
}
