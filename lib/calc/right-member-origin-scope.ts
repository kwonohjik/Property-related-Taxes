/**
 * ⑧ 조합원입주권 「취득 경위」(원조합원 / 승계취득) 필수 — 계산기·판정 메뉴 공용.
 *
 * 기존주택 원조합원은 §155① 일시적 2주택, 상가·토지 원조합원·승계취득은 §156의2③·④다
 * (엔진 `one-house/original-member-right.ts`). 주택을 양도해 §89②를 판정할 때만
 * 결론을 가르므로 그때만 요구한다(호출부 게이트 — 계산기 `isOneHouseExemptionAsset` · 판정 메뉴 `judgmentSaleIsHousing`).
 * 칸(⑤ `PresaleRightsSection`)은 조합원입주권 행마다 늘 떠 있어 막다른 오류가 나지 않는다.
 */
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { temporaryTwoHouseEraInputRelevance } from "@/lib/tax-engine/data/temporary-two-house-deadline-era";

/**
 * 행의 「취득 경위」를 판정에 쓰는 값으로 정한다 — ④ payload · ⑤ 칸 노출 · ⑧ 모두 이 함수 하나를 본다.
 *
 * 기존주택 원조합원이라도 입주권이 된 건물을 **세대원이** 소유하고 본인은 토지만 출자했다면(`household_member`)
 * 본인에게는 입주권을 새로 취득한 것과 같아 §156의2③·④(= `original_non_house`)로 본다. 그 밖에는 고른 값 그대로다.
 * 이 행의 날짜 칸은 그때 관리처분계획 인가일이다(`original_non_house`와 같은 의미).
 */
export function effectiveMemberOrigin(
  row: Pick<PresaleRightEntry, "type" | "memberOrigin" | "originalHouseBuildingOwner">,
): PresaleRightEntry["memberOrigin"] {
  if (row.type === "redevelopment_right" && row.memberOrigin === "original_house" && row.originalHouseBuildingOwner === "household_member") {
    return "original_non_house";
  }
  return row.memberOrigin;
}

export function memberOriginErrors(
  rights: readonly PresaleRightEntry[],
): { field: `presaleRights.${number}.memberOrigin`; message: string }[] {
  return rights.flatMap((r, i) =>
    r.type === "redevelopment_right" && !r.memberOrigin
      ? [
          {
            field: `presaleRights.${i}.memberOrigin` as const,
            message: `분양권·입주권 ${i + 1}: 조합원입주권 취득 경위가 원조합원(기존 주택·상가·토지 등)인지 승계취득인지 선택하세요.`,
          },
        ]
      : [],
  );
}

/**
 * ⑤⑧ 기존주택 원조합원 행 — §155①2호 가목·단서(2019-12-17 체제) 칸을 여는가. 일시적 2주택 경로와 같은 술어
 * (`temporaryTwoHouseEraInputRelevance` — 신규 주택 = 기존주택, 취득일 = 행의 기존주택 취득일). 양도일을 모르면 닫는다.
 * 두 주택이 모두 조정대상지역인지는 엔진이 소재지로 판정한다(모르면 두 경우를 모두 계산) — 여기서는 열어 둔다.
 */
export function originalMemberMoveInRelevant(row: PresaleRightEntry, transferDate: string | undefined): boolean {
  if (row.type !== "redevelopment_right" || effectiveMemberOrigin(row) !== "original_house") return false;
  const acq = toOptionalDate(row.acquisitionDate);
  const transfer = toOptionalDate(transferDate);
  if (!acq || !transfer) return false;
  return temporaryTwoHouseEraInputRelevance({ newAcquisitionDate: acq, transferDate: transfer }).moveIn;
}

/**
 * ⑧ 기존주택 원조합원 행의 모순 차단 — 일시적 2주택 경로(`temporaryTwoHouseEraIssues`)와 같은 규칙·문구.
 * 기존 임차인 단서를 켰는데 종료일이 없거나 종료일이 기존주택 취득일 이하면 막는다. 칸이 닫힌 행은 보지 않는다.
 * 기존주택 매매계약일이 기존주택 취득일보다 늦으면 막는다(리뷰 E-3 — 일시적 2주택 경로의 계약일 모순 규칙과 같다).
 */
export function originalMemberFactErrors(
  rights: readonly PresaleRightEntry[],
  transferDate: string | undefined,
): {
  field: `presaleRights.${number}.${"originalMemberTenantLeaseEndDate" | "originalMemberContractDate"}`;
  message: string;
}[] {
  return rights.flatMap((r, i) => {
    const contract =
      r.type === "redevelopment_right" &&
      effectiveMemberOrigin(r) === "original_house" &&
      r.originalMemberContractDate &&
      r.acquisitionDate &&
      r.originalMemberContractDate > r.acquisitionDate
        ? [
            {
              field: `presaleRights.${i}.originalMemberContractDate` as const,
              message: `분양권·입주권 ${i + 1}: 기존주택 매매계약 체결·계약금 지급일은 기존주택 취득일보다 늦을 수 없습니다.`,
            },
          ]
        : [];
    return [...contract, ...tenantLeaseErrors(r, i, transferDate)];
  });
}

function tenantLeaseErrors(
  r: PresaleRightEntry,
  i: number,
  transferDate: string | undefined,
): { field: `presaleRights.${number}.originalMemberTenantLeaseEndDate`; message: string }[] {
  if (!originalMemberMoveInRelevant(r, transferDate) || r.originalMemberExistingTenant !== true) return [];
  const field = `presaleRights.${i}.originalMemberTenantLeaseEndDate` as const;
  if (!r.originalMemberTenantLeaseEndDate) {
    return [{ field, message: `분양권·입주권 ${i + 1}: 기존 임차인 특례 — 전 소유자와 임차인 간 임대차계약 종료일을 입력하세요.` }];
  }
  if (r.acquisitionDate && r.originalMemberTenantLeaseEndDate <= r.acquisitionDate) {
    return [
      {
        field,
        message: `분양권·입주권 ${i + 1}: 기존 임차인 특례 — 임대차계약 종료일은 기존주택 취득일 뒤여야 합니다(취득일 현재 거주 중인 임차인).`,
      },
    ];
  }
  return [];
}

/**
 * ⑧ 조합원입주권 행의 취득일 ↔ 관리처분계획 인가일 모순 — **경고**(계산기·판정 메뉴 공용). 인가일은 선택 칸이라 비면 보지 않는다.
 * 날짜 칸의 뜻이 취득 경위마다 달라(기존주택 취득일 · 인가일 · 승계취득일) 어느 쪽이 틀렸는지 알 수 없으므로 막지 않는다.
 * 호출부 게이트는 `memberOriginErrors`와 같다(주택 양도의 §89② 판정에서만 결론을 가른다).
 */
export function rightApprovalOrderWarnings(
  rights: readonly PresaleRightEntry[],
): { field: `presaleRights.${number}.acquisitionDate`; message: string }[] {
  return rights.flatMap((r, i) => {
    const acq = r.acquisitionDate;
    const approval = r.managementDisposalApprovalDate;
    if (r.type !== "redevelopment_right" || !acq || !approval) return [];
    const origin = effectiveMemberOrigin(r);
    const text =
      origin === "original_house" && acq > approval
        ? "기존주택 취득일이 관리처분계획 인가일보다 늦습니다. 인가 뒤에 취득했다면 취득 경위를 「승계취득」으로 고르세요."
        : origin === "original_non_house" && acq !== approval
          ? "입주권 취득일(관리처분계획 인가일)과 아래 관리처분계획 인가일이 다릅니다. 두 칸은 같은 날짜여야 합니다."
          : origin === "successor" && acq < approval
            ? "승계취득일이 관리처분계획 인가일보다 빠릅니다. 인가 전에 부동산을 취득했다면 취득 경위를 「원조합원」으로 고르세요."
            : null;
    return text ? [{ field: `presaleRights.${i}.acquisitionDate` as const, message: `분양권·입주권 ${i + 1}: ${text}` }] : [];
  });
}
