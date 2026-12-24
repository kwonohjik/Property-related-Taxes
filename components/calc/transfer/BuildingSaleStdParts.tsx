"use client";

/**
 * 판매 블록의 양도시 기준시가 — 「건물(토지 제외)」 · 양쪽 소유 · 같은 날 자산 = 토지분 + 건물분.
 * 일괄양도 §166⑥ 단서 안분 키(매수 — PR-1)와 부담부증여 양도시 기준시가(§159 평가·환산 분모 — PR-3)가 같은 모양이다.
 *
 * 판매 블록(`CompanionSaleModeBlock`)은 종전에 `StandardPriceInput`(토지 조회)을 그려 총액 칸에 토지분만 썼다.
 * - ③ 취득 정보에 양도시 두 칸이 이미 있으면(`buildingTransferPartsInAcqSection` — 매수·환산) 같은 폼 필드를 두 번 그리지 않는다:
 *   읽기 전용 합계 + 안내만 둔다(계획서 building-std-land-only-other-paths Q-2 a · P1 — 이 칸의 조회가 ③의 합계를 토지분으로 덮어썼다).
 * - 이월과세 증여자 신축 건물(`donorBuiltBuildingTransferPartsInSection`)도 같다 — 그 칸은 ③ 증여자 신축 카드 (나)가 그린다(단건·구분 기재에서도 그 카드가 유일한 입력 경로다).
 * - 아니면(실지취득 등) 여기서 토지 공시지가 + 건물 기준시가를 받는다(P2). 합계는 `withBuildingStdTotals`가 쓴다(자산 패치 시점).
 */
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { buildingTransferPartsInAcqSection } from "@/lib/calc/building-std-two-parts";
import { buildingTransferStdExpected } from "@/lib/calc/building-std-two-parts";
import { donorBuiltBuildingTransferPartsInSection } from "@/lib/calc/donor-built-scope";
import { BuildingStdTwoPartsTotal } from "./BuildingStdTwoPartsTotal";
import { TransferBuildingStdFields } from "./TransferStdPriceCards";

export function BuildingSaleStdParts(props: {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  shareNote?: string;
  /** 함께 양도하는 두 번째 이후 자산 — 증여자 신축 카드 노출 술어의 위치 인자 */
  isNonPrimary?: boolean;
}) {
  const { asset, onAssetChange } = props;
  const bg = asset.transferType === "burdened_gift";
  const total = (
    <BuildingStdTwoPartsTotal
      label="양도시 기준시가"
      total={asset.standardPriceAtTransfer}
      expected={buildingTransferStdExpected(asset)}
      testId="sale-std-total-transfer"
    />
  );
  // 이월과세 증여자 신축 건물 — 양도 당시 토지분·건물분은 ③ 「증여자가 신축·증축한 건물」 (나) 칸이 받는다(계획서 donor-built-114-2-penalty-land-base PR-2)
  if (donorBuiltBuildingTransferPartsInSection(asset, { transferDate: props.transferDate, isNonPrimary: props.isNonPrimary })) {
    return (
      <div className="space-y-1.5" data-testid="sale-std-price-transfer">
        {total}
        <p className="text-xs text-muted-foreground" data-testid="sale-std-parts-donor-built">
          토지분·건물분은 ③ 취득 정보의 「증여자가 신축·증축한 건물」 (나) 양도 당시 토지·건물 기준시가에서 입력합니다. 이 합계가 안분 비율 분모입니다 (§166⑥ 단서).
          {props.shareNote ? ` ${props.shareNote}` : ""}
        </p>
      </div>
    );
  }
  if (buildingTransferPartsInAcqSection(asset)) {
    return (
      <div className="space-y-1.5" data-testid="sale-std-price-transfer">
        {total}
        <p className="text-xs text-muted-foreground" data-testid="sale-std-parts-elsewhere">
          토지분·건물분은 ③ 취득 정보의 「양도시 기준시가」에서 입력합니다. 이 합계가 안분 비율 분모입니다 (§166⑥ 단서).
          {props.shareNote ? ` ${props.shareNote}` : ""}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2" data-testid="sale-std-price-transfer">
      <LandPriceLookupField
        label="양도시 토지 공시지가"
        data-field="standardPricePerSqmAtTransfer"
        pricePerSqm={asset.standardPricePerSqmAtTransfer}
        onPricePerSqmChange={(v) => onAssetChange({ standardPricePerSqmAtTransfer: v })}
        area={parseDecimal(asset.transferArea) || undefined}
        onAreaChange={(v) => onAssetChange({ transferArea: v })}
        referenceDate={props.transferDate}
        jibun={asset.addressJibun || undefined}
        hint={
          props.shareNote ??
          (bg
            ? "증여일(양도일) 토지분 — 증여가액·양도가액(소득세법 시행령 §159)과 환산 분모의 가목 = 직전 고시 ㎡당 개별공시지가 × 토지 면적"
            : "안분 비율 분모(§166⑥ 단서)의 토지분 = 양도일 직전 고시 ㎡당 개별공시지가 × 토지 면적 (소득세법 §99①1호 가목)")
        }
        landStdPriceTestId="sale-land-std-transfer"
        pricePerSqmTestId="sale-land-std-transfer-persqm"
      />
      <TransferBuildingStdFields asset={asset} onChange={onAssetChange} transferDate={props.transferDate} placement={bg ? "bgTransfer" : "apportion"} />
      {total}
    </div>
  );
}
