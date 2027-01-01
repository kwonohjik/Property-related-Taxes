/**
 * 주식 보충적 평가 «방법» 안내 줄 — 순자산가치 단독 · 큰 금액 산식 · 가중치 반전 · 80% 하한.
 *
 * 엔진 echo(`valuationDetail`·`postListingDetail`)만 읽는다. 종전에는 같은 내용이 조문·내부 표시와 섞여
 * 경고(`warnings`)로 나갔다. 산식 카드가 따로 없는 화면(증여 부담부·매매사례 개산공제)도 이 줄을 쓴다.
 */
import type { StockTransferResult, SupplementaryStdBasis } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { netAssetOnlyRuleRef, type NetAssetOnlyBasis } from "@/lib/tax-engine/stock-transfer/net-asset-only-basis";
import { UNLISTED_MESSAGES } from "@/lib/tax-engine/stock-transfer/unlisted-messages";

interface ValuationSideFacts {
  label: string;
  netAssetOnly?: string;
  floorApplied: boolean;
}

interface ValuationBasis {
  sides: ValuationSideFacts[];
  isMax: boolean;
  isReversed: boolean;
}

function sidesOf(result: StockTransferResult): ValuationBasis | undefined {
  const d = result.valuationDetail;
  if (!d) return undefined;
  if (d.method === "post_listing_conversion") {
    const p = result.postListingDetail;
    if (!p) return undefined;
    return {
      sides: [
        { label: "상장일 현재", netAssetOnly: p.netAssetOnlyReason?.listing, floorApplied: p.detail?.floor80Applied?.listing === true },
        { label: "취득일 현재", netAssetOnly: p.netAssetOnlyReason?.acquisition, floorApplied: p.detail?.floor80Applied?.acquisition === true },
      ],
      isMax: p.weightedBasis?.model === "max",
      isReversed: p.weightedBasis?.niWeight === 2,
    };
  }
  const transfer = { label: "양도 당시", netAssetOnly: d.netAssetOnlyReason, floorApplied: d.netAssetFloorApplied };
  const acquisition = {
    label: "취득 당시",
    netAssetOnly: d.acquisitionNetAssetOnlyReason,
    floorApplied: d.acquisitionNetAssetFloorApplied === true,
  };
  const model = { isMax: d.section165_4Model === "max", isReversed: d.isHeavyRE === true };
  switch (d.method) {
    case "weighted_avg":
    case "net_asset_only":
      return { sides: [transfer, acquisition], ...model };
    case "acq_face_value_only":
    case "halt_transfer_conversion": // 양도일만 거래정지 — 취득 당시는 1개월 종가평균이라 보충평가가 없다
      return { sides: [transfer], ...model };
    case "halt_acquisition_conversion":
    case "actual_acquisition": // 매매사례 — 개산공제 기준인 취득 당시 기준시가만 평가한다(실가면 echo가 없어 빈 목록)
      return { sides: [acquisition], ...model };
    default:
      return undefined;
  }
}

/** `includeFloor: false` — 80% 하한 줄을 따로 그리는 카드용 */
export function stockValuationBasisLines(result: StockTransferResult, opts: { includeFloor: boolean }): string[] {
  const basis = sidesOf(result);
  return basis ? linesOf(basis, opts) : [];
}

/** 한 시점 기준시가만 평가한 경우 — 의제취득일 전 매수 건의 ① 매매사례 개산공제 기준 */
export function supplementaryStdBasisLines(label: string, b: SupplementaryStdBasis): string[] {
  return linesOf(
    {
      sides: [{ label, netAssetOnly: b.netAssetOnlyReason, floorApplied: b.floorApplied }],
      isMax: b.section165_4Model === "max",
      isReversed: b.isHeavyRE,
    },
    { includeFloor: true },
  );
}

function linesOf(basis: ValuationBasis, opts: { includeFloor: boolean }): string[] {
  const lines = basis.sides
    .filter((s) => s.netAssetOnly)
    .map((s) => `${s.label} 평가 = 순자산가치 단독 (${netAssetOnlyRuleRef(s.netAssetOnly as NetAssetOnlyBasis)})`);
  if (basis.sides.some((s) => !s.netAssetOnly)) {
    if (basis.isMax) {
      lines.push(`평가액 = 순손익가치·순자산가치 중 큰 금액 (${UNLISTED_MESSAGES.MAX_MODEL_CAPTION})`);
    } else if (basis.isReversed) {
      lines.push(
        `부동산과다보유법인 — 순손익가치와 순자산가치를 2 대 3으로 가중평균 (${STOCK.ENFORCEMENT_DECREE_165_4_1_WEIGHTED_AVG} 괄호)`,
      );
    }
  }
  if (opts.includeFloor) {
    for (const s of basis.sides) {
      if (s.floorApplied) {
        lines.push(
          `80% 하한 적용 (${s.label}) — 가중평균이 순자산가치 × 80%보다 적어 순자산가치 × 80%로 평가 (${STOCK.ENFORCEMENT_DECREE_165_4_1_FLOOR_80})`,
        );
      }
    }
  }
  return lines;
}
