"use client";

/**
 * 재개발 환산 — §164⑦ 산식 괄호 단서(§164⑧ 준용) 카드. 전기 자료가 없으면 안내 + 계산 버튼, 있으면 적용 내역 + 「다시 계산」.
 * 준용 대상이 아니면(합계가 다르거나 최초공시가 취득 다음 연도 말일 뒤) 나타나지 않는다 — 저장된 전기 자료는 남지만 보내지 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { parseAmount } from "@/lib/calc/number-parse";
import { redevPreApprovalAcquisitionDate } from "@/lib/calc/redev-carryover-acq-mode";
import { REDEV_PHD_SAME_SUM_MESSAGE } from "@/lib/calc/redev-phd-same-sum";
import { redevPhdPriorBasisOf } from "@/lib/calc/redev-phd-same-sum";
import { redevPhdProvisoFacts } from "@/lib/calc/redev-phd-same-sum";
import { resolveRedevPhdProviso } from "@/lib/calc/redev-phd-same-sum";
import { Sec164_7ProvisoModal } from "./Sec164_7ProvisoModal";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  isFractionalSplit?: boolean;
}

const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");
const NUM = "font-mono tabular-nums whitespace-nowrap";

export function RedevSec164_8ProvisoCard({ asset, onChange, isFractionalSplit }: Props) {
  const facts = redevPhdProvisoFacts(asset, isFractionalSplit);
  const proviso = resolveRedevPhdProviso(asset, isFractionalSplit);
  if (!facts || proviso.kind === "not_applicable") return null;

  const applied = proviso.kind === "applied" ? proviso.detail : null;
  // 취득일·최초공시일·지번이 바뀌었으면 옛 전기 자료를 모달에 다시 띄우지 않는다.
  const sameBasis = asset.redevPhdPriorBasis === redevPhdPriorBasisOf(asset);
  const stale = !applied && !sameBasis && asset.redevPhdPriorBasis !== "";

  return (
    <ToneCard tone="amber" title={applied ? "§164⑧ 준용 — 전기 기준시가로 산정했습니다" : undefined}>
      {applied ? (
        <p className="text-xs" data-testid="redev-phd-proviso-applied">
          전기 합계 기준시가 <span className={NUM}>{fmt(applied.priorSum)}</span> (토지{" "}
          <span className={NUM}>{fmt(applied.priorLandPricePerSqm)}</span>원/㎡ · 건물{" "}
          <span className={NUM}>{fmt(applied.priorBuildingStdPrice)}</span>) · 보유월수 {applied.holdingMonths} · 조정월수{" "}
          {applied.adjustMonths}
        </p>
      ) : (
        <p className="text-xs" data-testid="redev-phd-same-sum-notice">
          {REDEV_PHD_SAME_SUM_MESSAGE}
        </p>
      )}
      {stale && (
        <p className="text-xs font-medium" data-testid="redev-phd-proviso-stale">
          취득일·최초공시일·소재지가 바뀌어 앞서 적용한 전기 자료를 쓰지 않습니다. 다시 계산하세요.
        </p>
      )}
      {/* 검증 오류 이동 앵커 — 채울 칸이 모달 안에 있어 버튼으로 보낸다. */}
      <div data-field="redevPhdPriorLandPricePerSqm">
        <Sec164_7ProvisoModal
          buttonLabel={applied ? "다시 계산" : "§164⑧ 준용 가액 계산"}
          facts={facts}
          acquisitionDate={redevPreApprovalAcquisitionDate(asset) ?? ""}
          firstDisclosureHousingPrice={parseAmount(asset.redevFirstDisclosureHousingPrice)}
          jibun={asset.addressJibun || undefined}
          address={stdPriceAddressOf(asset)}
          buildingSnapshotKey={`bsp-${asset.assetId}-redev-prior-acq`}
          initial={
            sameBasis
              ? {
                  landPricePerSqm: asset.redevPhdPriorLandPricePerSqm,
                  buildingStdPrice: asset.redevPhdPriorBuildingStdPrice,
                  adjustMonths: asset.redevPhdAdjustMonths,
                }
              : { landPricePerSqm: "", buildingStdPrice: "", adjustMonths: "" }
          }
          // 네 칸을 한 번에 — 나눠 부르면 뒤 patch가 앞 값을 옛 값으로 덮는다.
          onApply={(d) =>
            onChange({
              redevPhdPriorLandPricePerSqm: d.landPricePerSqm,
              redevPhdPriorBuildingStdPrice: d.buildingStdPrice,
              redevPhdAdjustMonths: d.adjustMonths,
              redevPhdPriorBasis: redevPhdPriorBasisOf(asset),
            })
          }
        />
      </div>
    </ToneCard>
  );
}
