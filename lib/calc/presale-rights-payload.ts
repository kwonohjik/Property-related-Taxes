/**
 * 세대 보유 분양권·조합원입주권 목록 → ⑬ payload — **단건·다건 공용 단일 소스**.
 *
 * ## 왜 뽑았나 (2026-08-25 · P1-02)
 *
 * 다건 마법사는 단건 마법사(`TransferTaxCalculator`)를 **그대로 임베드**하므로 Step4의
 * 「분양권·입주권」 위젯이 화면에 뜨고 `form.presaleRights`에 저장된다. ⑫ Zod
 * (`propertyBaseShape`)도 이 키를 수락한다. 그런데 다건 ⑬(`buildPropertyPayload`)은
 * `houses`만 싣고 이 키를 **아예 만들지 않았다** — 화면에는 입력된 것으로 보이는데
 * 엔진에는 도달하지 않는 침묵 소실이었다(실측 79,750,000원 과소).
 *
 * 같은 규칙이 두 곳에 복제되면 또 어긋나므로 leaf 하나를 양쪽이 부른다.
 *
 * ## 조문
 *
 * · 「소득세법」 §104⑦2호 — 「1세대가 1주택과 조합원입주권 또는 분양권을 1개 보유한 경우의
 *   해당 주택」 → §55① 세율 + 20%p.
 * · 같은 항 4호 — 「주택과 조합원입주권 또는 분양권을 보유한 경우로서 그 수의 합이 3 이상」 → +30%p.
 * · 「소득세법 시행령」 §167의11②1호 — 산입 제외는 「수도권·광역시·특별자치시 외 지역 +
 *   가액 3억 이하」뿐이다.
 *
 * ⚠️ **취득일 미입력분은 제외한다.** 주택 수 산입 판정이 취득일을 읽으므로 빈 문자열을 그대로
 *    보내면 ⑫에서 400이 나거나 엔진이 Invalid Date를 본다. 「입력 중인 빈 행」은 계산 대상이 아니다.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { isHousingLike } from "@/lib/calc/housing-like-asset";
import { decedentHouseholdEngineBoolean, decedentHouseholdOf } from "@/lib/calc/decedent-household";
import { effectiveMemberOrigin } from "@/lib/calc/right-member-origin-scope";
import { coInheritedRightShareFacts } from "@/lib/calc/inherited-presale-right-facts";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";

/** ⑬ payload의 presaleRights 항목 (⑫ `presaleRightSchema`와 1:1). */
export interface PresaleRightPayloadItem {
  id: string;
  type: PresaleRightEntry["type"];
  acquisitionDate: string;
  region: PresaleRightEntry["region"];
  regionCriteria?: PresaleRightEntry["regionCriteria"];
  rightValue?: number;
  isSpouseOwned?: boolean;
  spouseHeldAtTransfer?: PresaleRightEntry["spouseHeldAtTransfer"];
  regionCode?: string;
  inDesignatedDistrict?: boolean;
  managementDisposalApprovalDate?: string;
  memberOrigin?: PresaleRightEntry["memberOrigin"];
  originalMemberMoveInDate?: string;
  originalMemberTenantLeaseEndDate?: string;
  originalMemberDisposalDelayReason?: string;
  originalMemberDisposalDelayDisposedByThatMethod?: boolean;
  originalMemberContractDate?: string;
  originalMemberPublicInstitutionRelocation?: boolean;
  originalMemberRelocatedSigunguCode?: string;
  isInherited?: boolean;
  nonHeirBequest?: boolean;
  isRankingDisqualifiedInheritedRight?: boolean;
  isCoInherited?: boolean;
  isLargestCoInheritedShareholder?: boolean;
  decedentOwnedHouseAtDeath?: boolean;
  decedentOwnedOtherRightTypeAtDeath?: boolean;
  decedentSameHouseholdAtInheritance?: boolean;
  /** 피상속인 세대를 모름·미답으로 답했다 — 엔진이 불성립 + 확인 필요로 읽는다(주택 행 `decedentHouseholdUnconfirmed`와 같은 규약). */
  decedentHouseholdUnconfirmed?: boolean;
  parentalCareMergeInheritedRight?: boolean;
  decedentAcquisitionDate?: string;
  /** 상속받은 조합원입주권의 상속개시일 — 입주권·상속 행 전용(보유 판정 전용 · 결정 #8). */
  inheritedDate?: string;
}

/** 기존주택 원조합원 행의 §155① 사실(계약일·전입일·기존 임차인 단서·§155⑯·⑱). 그 밖의 행이면 빈 객체. */
function originalMemberFacts(p: PresaleRightEntry): Partial<PresaleRightPayloadItem> {
  if (p.type !== "redevelopment_right" || effectiveMemberOrigin(p) !== "original_house") return {};
  return {
    ...(p.originalMemberContractDate ? { originalMemberContractDate: p.originalMemberContractDate } : {}),
    // §155⑯ — 토글을 끄면 남은 이전지 코드는 싣지 않는다(일시적 2주택 경로 `buildTempTwoHouseDeadlineExceptionFacts`와 같은 규약).
    ...(p.originalMemberPublicInstitutionRelocation
      ? {
          originalMemberPublicInstitutionRelocation: true,
          ...(p.originalMemberRelocatedSigunguCode
            ? { originalMemberRelocatedSigunguCode: p.originalMemberRelocatedSigunguCode }
            : {}),
        }
      : {}),
    ...(p.originalMemberMoveInDate ? { originalMemberMoveInDate: p.originalMemberMoveInDate } : {}),
    ...(p.originalMemberExistingTenant && p.originalMemberTenantLeaseEndDate
      ? { originalMemberTenantLeaseEndDate: p.originalMemberTenantLeaseEndDate }
      : {}),
    ...(p.originalMemberDisposalDelayReason
      ? {
          originalMemberDisposalDelayReason: p.originalMemberDisposalDelayReason,
          ...(p.originalMemberDisposalDelayDisposedByThatMethod
            ? { originalMemberDisposalDelayDisposedByThatMethod: true }
            : {}),
        }
      : {}),
  };
}

/**
 * 세대 보유 분양권·입주권 목록을 ⑬ payload 형태로 변환한다.
 *
 * @returns 게이트를 통과하지 못하면 `undefined` — 호출부가 조건부 spread로 키 자체를 만들지 않는다.
 *          게이트는 통과했으나 취득일 입력분이 없으면 **빈 배열**이다(종전 단건 동작 보존).
 */
export function buildPresaleRightsPayload(
  primaryAssetKind: AssetForm["assetKind"],
  presaleRights: PresaleRightEntry[],
): PresaleRightPayloadItem[] | undefined {
  if (!isHousingLike(primaryAssetKind) || presaleRights.length === 0) return undefined;
  return presaleRights
    .filter((p) => p.acquisitionDate)
    .map((p) => ({
      id: p.id,
      type: p.type,
      acquisitionDate: p.acquisitionDate,
      region: p.region,
      regionCriteria: p.regionCriteria,
      rightValue: p.rightValue ? parseAmount(p.rightValue) || undefined : undefined,
      isSpouseOwned: p.isSpouseOwned,
      spouseHeldAtTransfer: p.spouseHeldAtTransfer,
      regionCode: p.regionCode || undefined,
      inDesignatedDistrict: p.regionCode ? p.inDesignatedDistrict : undefined,
      // §89② 조합원입주권 축 시행일 게이트(법률 제7837호 부칙 §12①) — 빈 문자열은 미입력이다.
      managementDisposalApprovalDate: p.managementDisposalApprovalDate || undefined,
      // 취득 경위는 조합원입주권 전용 — 분양권 행에 남은 값은 싣지 않는다.
      memberOrigin: p.type === "redevelopment_right" ? effectiveMemberOrigin(p) : undefined,
      // 기존주택 원조합원 §155① 사실 — 그 경위일 때만(다른 경위·분양권 행에 남은 값은 싣지 않는다).
      ...originalMemberFacts(p),
      isInherited: p.isInherited,
      // 수유자 권리 — 상속 행일 때만(상속을 해제한 행에 남은 값은 싣지 않는다)
      nonHeirBequest: p.isInherited && p.nonHeirBequest ? true : undefined,
      isRankingDisqualifiedInheritedRight: p.isRankingDisqualifiedInheritedRight,
      isCoInherited: p.isCoInherited,
      // SR1225-06 — 상속 · 수유자 아님 · 공동상속 행의 답만 싣는다(옛 저장분 boolean은 답으로 보지 않는다)
      ...coInheritedRightShareFacts(p),
      decedentOwnedHouseAtDeath: p.decedentOwnedHouseAtDeath,
      decedentOwnedOtherRightTypeAtDeath: p.decedentOwnedOtherRightTypeAtDeath,
      // 피상속인 세대는 한 칸의 3상태다 — 별도세대·동일세대는 boolean으로, 모름·미답은 확인 표시로 싣는다(주택 행 ④와 같은 leaf).
      // 상속 행일 때만 싣는다(상속을 해제한 행에 남은 값이 엔진에 닿지 않게).
      decedentSameHouseholdAtInheritance: p.isInherited ? decedentHouseholdEngineBoolean(p) : undefined,
      decedentHouseholdUnconfirmed: p.isInherited && decedentHouseholdOf(p) === "unknown" ? true : undefined,
      parentalCareMergeInheritedRight: p.parentalCareMergeInheritedRight,
      // 상속 분양권의 피상속인 취득일 — 분양권·상속 행에서만(입주권·상속 해제 행에 남은 값은 싣지 않는다).
      ...(p.type === "presale_right" && p.isInherited && p.decedentAcquisitionDate
        ? { decedentAcquisitionDate: p.decedentAcquisitionDate }
        : {}),
      // 상속 입주권의 상속개시일 — 입주권·상속 행에서만(분양권은 취득일이 상속개시일이라 싣지 않는다 · 상속 해제 행의 stale 값 차단).
      ...(p.type === "redevelopment_right" && p.isInherited && p.inheritedDate ? { inheritedDate: p.inheritedDate } : {}),
    }));
}
