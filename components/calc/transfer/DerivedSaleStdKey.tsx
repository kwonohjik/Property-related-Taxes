"use client";

/**
 * 판매 블록의 일괄양도 안분 키(양도시 기준시가) — 일반건물·상가 (V-2 · 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §5 Q-1·Q-2 a).
 *
 * 종전에는 토지용 「단가 × 면적」 위젯(`StandardPriceInput`)을 그려 조회하면 키가 토지분만이었고, 같은 화면의 일반건물·상가 칸과 따로 놀았다.
 * - 일반건물: ③ 일반건물 카드의 양도시 토지 공시지가 × 토지 면적 + 양도시 건물기준시가(증축이면 + 건물2) — 여기는 읽기 전용 합계만.
 * - 상가: ③ 상가 카드(환산 토글 안)나 ③ 의제취득일 전 환산 칸(의제취득일 전 상속·증여 — V-9 PR-B)에 양도시 ㎡당 호별고시가 칸이 있으면
 *   읽기 전용 합계만. 없으면(실지취득·상속 등) 그 칸(같은 필드 `cbUnitPriceAtTransfer`)을 여기서 받는다 — 합계 = 호별고시가 × (① 전용 + 공유)로
 *   엔진 다목 가액과 같은 식이다. 같은 필드를 두 번 그리지 않는다(같은 사실은 한 칸).
 * 합계는 자산 패치 시점에 `withBuildingStdTotals`가 `standardPriceAtTransfer`에 쓴다(useEffect 미러링 아님). 옛 저장값은 ⑧이 막는다(Q-3 a).
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { round2 } from "@/lib/tax-engine/area-utils";
import { resolveCbEra } from "@/lib/calc/commercial-cb-era";
import { derivedSaleStdExpected } from "@/lib/calc/building-std-two-parts";
import type { DerivedSaleStdKind } from "@/lib/calc/building-std-two-parts";
import { preDeemedConversionFieldShown } from "@/lib/calc/selling-std-price-scope";

/** ③ 상가 카드(`CommercialBuildingBlock`)가 양도시 ㎡당 호별고시가 칸을 그리는가 — 그 블록의 마운트(상속 아님)·환산 토글·취득 시점 판정과 같은 조건. */
function cbUnitFieldInAcqSection(asset: AssetForm): boolean {
  return asset.acquisitionCause !== "inheritance" && !!asset.useEstimatedAcquisition && !!resolveCbEra(asset);
}

/** ③ 의제취득일 전 환산 칸(`PreDeemedConversionFields` → `PreDeemedCbTransferStd`)이 양도시 ㎡당 호별고시가를 받는가 — 그 칸의 노출 술어와 같다. */
function cbUnitFieldInPreDeemedSection(asset: AssetForm): boolean {
  return asset.assetKind === "commercial_building" && preDeemedConversionFieldShown(asset);
}

export function DerivedSaleStdKey(props: {
  kind: DerivedSaleStdKind;
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
  shareNote?: string;
}) {
  const { kind, asset, onAssetChange } = props;
  const expected = derivedSaleStdExpected(asset);
  const stored = parseAmount(asset.standardPriceAtTransfer ?? "");
  const legacy = stored > 0 && String(stored) !== expected;
  const cbPreDeemed = kind === "cb" && cbUnitFieldInPreDeemedSection(asset);
  const cbInput = kind === "cb" && !cbUnitFieldInAcqSection(asset) && !cbPreDeemed;
  const area = round2(parseDecimal(asset.cbExclusiveArea) + parseDecimal(asset.cbSharedArea));
  const rule =
    kind === "gb"
      ? "③ 일반건물 카드의 양도시 토지 공시지가 × 토지 면적 + 양도시 건물기준시가(증축이면 건물2 포함)의 합계입니다 (소득세법 §99①1호 가목·나목)."
      : cbInput
        ? "양도시 ㎡당 호별고시가 × (① 기본정보 전용면적 + 공유면적)입니다 — 토지를 포함한 일괄 고시 가액입니다 (소득세법 §99①1호 다목)."
        : cbPreDeemed
          ? "③ 의제취득일 전 환산 칸의 양도시 ㎡당 호별고시가 × (① 기본정보 전용면적 + 공유면적)입니다 — 토지를 포함한 일괄 고시 가액이고, 환산취득가액의 분모와 같은 값입니다 (소득세법 §99①1호 다목)."
          : "③ 상가 카드의 양도시 ㎡당 호별고시가 × (① 기본정보 전용면적 + 공유면적)입니다 — 토지를 포함한 일괄 고시 가액입니다 (소득세법 §99①1호 다목).";
  return (
    <div className="space-y-2" data-testid="sale-std-price-transfer">
      {cbInput && (
        <FieldCard label="양도시 ㎡당 호별고시가" field="cbUnitPriceAtTransfer" unit="원/㎡" hint="양도일 현재 국세청 고시 상업용 건물·오피스텔 기준시가 (원/㎡)">
          <CurrencyInput
            label=""
            hideUnit
            value={asset.cbUnitPriceAtTransfer}
            onChange={(v) => onAssetChange({ cbUnitPriceAtTransfer: v })}
            data-testid="sale-cb-unit-transfer"
          />
        </FieldCard>
      )}
      {kind === "cb" && (
        <p className="text-xs text-muted-foreground" data-testid="sale-cb-area">
          면적(전용 + 공유): {area > 0 ? `${area.toLocaleString("ko-KR")}㎡` : "① 기본정보에서 전용면적·공유면적을 입력하세요"}
        </p>
      )}
      <div className="flex items-baseline justify-between gap-3 rounded-md border px-3 py-2" data-testid="sale-derived-std-total">
        <span className="text-sm font-medium">양도시 기준시가 합계</span>
        <span className="text-right font-mono tabular-nums whitespace-nowrap text-sm" data-testid="sale-derived-std-total-value">
          {expected ? `${Number(expected).toLocaleString("ko-KR")}원` : "—"}
        </span>
      </div>
      <p className="text-xs text-muted-foreground" data-testid={cbInput ? "sale-derived-std-rule" : "sale-derived-std-elsewhere"}>
        {rule} 이 합계가 안분 비율 분모입니다 (소득세법 시행령 §166⑥ → 부가가치세법 시행령 §64①1호).{props.shareNote ? ` ${props.shareNote}` : ""}
      </p>
      {legacy && (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="sale-derived-std-legacy">
          전에 저장한 양도시 기준시가 {stored.toLocaleString("ko-KR")}원은 위 합계와 달라 계산에 쓰지 않습니다(토지 공시지가 조회가 토지분만 쓴 값일 수 있습니다).
          {kind === "gb" ? " 일반건물 카드의 양도시 건물기준시가" : " 양도시 ㎡당 호별고시가"}를 다시 입력하면 합계를 다시 계산합니다.
        </p>
      )}
    </div>
  );
}
