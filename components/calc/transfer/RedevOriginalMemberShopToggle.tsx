"use client";

/**
 * RedevOriginalMemberShopToggle — 「재개발/재건축 APT」 자산 종류에서 **토지만 출자한 원조합원 완공APT**가 재건축사업에 상가를 출자했는지 묻는다
 * (위기 취득 특례의 취득 경위 배제 · 집행기준 104-0-9). 주택 갈래의 `SellingHouseOriginBlock` 세 번째 선택지와 짝이다.
 *
 * 🔑 본문은 「주택재건축사업」의 「상가」만 말한다 — 재개발사업이거나 상가가 아닌 토지는 켜지 않는 것이 맞다. 제목·설명이 두 조건을 함께 선언하게 하고
 *    사업 종류 칸은 따로 두지 않는다(켜지 않으면 배제하지 않는다 — 별도 칸은 같은 결론에 14지점 동기화만 늘린다).
 *
 * 🔑 값은 주택 갈래와 같은 필드(`sellingHouseRebuildKind: "original_member_non_house"`)에 둔다 — 자산 종류마다 칸을 따로 만들지 않는다.
 * 🔑 관리처분계획 인가일은 다시 묻지 않는다 — 재개발 카드의 `redevApprovalDate`를 ④가 그대로 읽는다(`sellingOriginalMemberNonHouseFacts`).
 * 🔑 열림 조건은 `redevShopQuestionVisible`(⑤)과 같은 술어다 — 명부 행이나 §155⑳ 카드의 임대 호가 있고 토지만 출자한 원조합원 완공APT. 1주택 판정 메뉴(`hideSurchargeInputs`)는 호출부가 닫는다.
 * 🔴 미러링을 하지 않는다 — 토글을 끄면 onChange에서 값을 함께 비운다(useEffect 아님).
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

interface Props {
  asset: Pick<AssetForm, "sellingHouseRebuildKind" | "redevApprovalDate">;
  onUpdate: (patch: Pick<AssetForm, "sellingHouseRebuildKind">) => void;
}

export function RedevOriginalMemberShopToggle({ asset, onUpdate }: Props) {
  const on = asset.sellingHouseRebuildKind === "original_member_non_house";
  return (
    <ToggleCard
      tone="violet"
      checked={on}
      onCheckedChange={(v) => onUpdate({ sellingHouseRebuildKind: v ? "original_member_non_house" : undefined })}
      title="재건축으로 출자한 토지가 상가였습니다 (원조합원)"
      description="주택재건축사업에서 2009.3.15. 이전 소유 상가를 출자해 2009.3.16.~2012.12.31. 완공된 주택은 위기 취득 특례를 적용하지 않습니다(집행기준 104-0-9). 재개발사업이거나 상가 아닌 토지면 켜지 마세요."
    >
      <p className="text-caption text-muted-foreground" data-testid="redev-shop-approval-note">
        {asset.redevApprovalDate
          ? `관리처분계획 인가일(${asset.redevApprovalDate})은 재개발 카드에 입력한 날짜를 그대로 씁니다. 인가일이 2009.3.15. 이전이면 이전에 소유한 것으로 확정하고, 그 뒤면 모르는 것으로 보아 배제하되 확인 필요를 표시합니다.`
          : "관리처분계획 인가일이 비어 있습니다 — 재개발 카드에 입력하세요. 비어 있으면 상가를 이전에 소유했는지 알 수 없어(모름) 배제하고 확인 필요를 표시합니다."}
      </p>
    </ToggleCard>
  );
}
