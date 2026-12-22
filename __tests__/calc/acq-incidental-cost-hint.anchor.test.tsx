/**
 * anchor — 실거래가 «취득가액» 칸에 취득 부대비용 포함 안내 (계획서 docs/00-pm/acq-price-incidental-cost-hint.plan.md)
 *
 * 법령: 영 §163①1호 → §89①1호 「매입가액에 취득세ㆍ등록면허세 기타 부대비용을 가산한 금액」 — 부대비용은 취득가액 칸에 더한다.
 * 수정 전 실측(2026-12-22 throwaway probe): 주택·상업용건물·토지·건물·분양권 일반 실거래가는 hint 없음,
 *   일부 양도·일반건물·겸용 hint에는 부대비용 언급 없음.
 *
 *   T1 실거래가 — 종류 5 × {일반·일부 양도·겸용} + 일반건물: 안내 문장 있음, 기존 안내 보존
 *   T2 감정가액: 안내 문장 없음 (§163⑫ 가액 그대로)
 *   T3 증축 일괄(일반건물 원건물 실가 + 증축): 안내 문장 없음 — 「일괄 취득 시 필요경비」 칸이 따로 받는다
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, cleanup } from "@testing-library/react";
import { CompanionAcqPurchaseBlock } from "@/components/calc/transfer/CompanionAcqPurchaseBlock";
import { ACQ_INCIDENTAL_COST_HINT } from "@/components/calc/transfer/pre-disclosure-std-hint";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const TD = "2026-03-01";
function Harness({ init, nonPrimary = false, blockProps = {} }: { init: Partial<AssetForm>; nonPrimary?: boolean; blockProps?: Record<string, unknown> }) {
  const [asset, setAsset] = useState<AssetForm>({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2003-01-10",
    addressJibun: "서울 테스트동 1",
    fixedAcquisitionPrice: "300000000",
    similarSalesValue: "300000000",
    standardPriceAtAcq: "",
    standardPriceAtTransfer: "400000000",
    ...init,
  } as AssetForm);
  const patch = (p: Partial<AssetForm>) => setAsset((a) => ({ ...a, ...p }));
  return (
    <>
      <span data-testid="probe" data-std={asset.standardPriceAtAcq ?? ""} data-first-price={asset.phdFirstDisclosureHousingPrice} data-flag={String(asset.usePreHousingDisclosure)} />
      <CompanionAcqPurchaseBlock
        acquisitionDate={asset.acquisitionDate}
        onAcquisitionDateChange={(v) => patch({ acquisitionDate: v })}
        useEstimatedAcquisition={!!asset.useEstimatedAcquisition}
        onUseEstimatedChange={(v) => patch({ useEstimatedAcquisition: v })}
        isAppraisalAcquisition={!!asset.isAppraisalAcquisition}
        isSalesCaseAcquisition={!!asset.isSalesCaseAcquisition}
        fixedAcquisitionPrice={asset.fixedAcquisitionPrice ?? ""}
        onFixedAcquisitionPriceChange={(v) => patch({ fixedAcquisitionPrice: v })}
        similarSalesValue={asset.similarSalesValue ?? ""}
        onSimilarSalesValueChange={(v) => patch({ similarSalesValue: v })}
        standardPriceAtAcq={asset.standardPriceAtAcq ?? ""}
        onStandardPriceAtAcqChange={(v) => {
          patch({ standardPriceAtAcq: v });
        }}
        standardPriceAtTransfer={asset.standardPriceAtTransfer ?? ""}
        onStandardPriceAtTransferChange={(v) => patch({ standardPriceAtTransfer: v })}
        assetKind={asset.assetKind}
        transferDate={TD}
        jibun={asset.addressJibun}
        acquisitionArea={asset.acquisitionArea}
        onAcquisitionAreaChange={(v) => patch({ acquisitionArea: v })}
        hasSeperateLandAcquisitionDate={asset.hasSeperateLandAcquisitionDate}
        onHasSeperateLandAcquisitionDateChange={(v) => patch({ hasSeperateLandAcquisitionDate: v })}
        landAcquisitionDate={asset.landAcquisitionDate}
        onLandAcquisitionDateChange={(v) => patch({ landAcquisitionDate: v })}
        selfOwns={asset.selfOwns ?? "both"}
        onSelfOwnsChange={(v) => patch({ selfOwns: v })}
        isNonPrimaryAsset={nonPrimary}
        asset={asset}
        onAssetChange={patch}
        {...blockProps}
      />
    </>
  );
}


const hintOf = (): string | null => {
  const el = document.querySelector('[data-testid="fixed-acquisition-price"]');
  if (!el) return null;
  const wrap = el.closest("div")?.parentElement;
  return Array.from(wrap?.querySelectorAll("p") ?? []).map((p) => p.textContent ?? "").join(" / ");
};
const ACTUAL = { useEstimatedAcquisition: false, isAppraisalAcquisition: false, isSalesCaseAcquisition: false } as const;
const KINDS = ["housing", "commercial_building", "land", "building", "presale_right"] as const;
const VARIANTS: Record<string, { extra: Partial<AssetForm>; keeps?: string }> = {
  plain: { extra: {} },
  partial: { extra: { areaScenario: "partial" }, keeps: "일부 양도 — 양도한 부분에 대응하는 취득가액" },
  mixed: { extra: { isMixedUseHouse: true } as Partial<AssetForm>, keeps: "겸용주택 취득 실거래가(계약서상)" },
};

describe("T1 실거래가 — 부대비용 포함 안내", () => {
  for (const kind of KINDS) {
    for (const [v, { extra, keeps }] of Object.entries(VARIANTS)) {
      it(`${kind} × ${v}`, () => {
        render(<Harness init={{ ...ACTUAL, assetKind: kind, ...extra }} />);
        const hint = hintOf();
        expect(hint).toContain(ACQ_INCIDENTAL_COST_HINT);
        if (keeps) expect(hint).toContain(keeps);
      });
    }
  }
  it("general_building 일반 — 증축 안내 보존 + 부대비용 안내", () => {
    render(<Harness init={{ ...ACTUAL, assetKind: "general_building" }} />);
    const hint = hintOf();
    expect(hint).toContain("증축한 부분이 있다면");
    expect(hint).toContain(ACQ_INCIDENTAL_COST_HINT);
  });
  it("문안 — 조문 인용과 자본적 지출 구분", () => {
    expect(ACQ_INCIDENTAL_COST_HINT).toContain("제163조 제1항 제1호");
    expect(ACQ_INCIDENTAL_COST_HINT).toContain("제89조 제1항 제1호");
    expect(ACQ_INCIDENTAL_COST_HINT).toContain("자본적 지출액 칸에 따로");
  });
});

describe("T2 감정가액 — 안내 없음", () => {
  for (const kind of [...KINDS, "general_building"] as const) {
    it(kind, () => {
      render(<Harness init={{ ...ACTUAL, isAppraisalAcquisition: true, assetKind: kind }} />);
      const hint = hintOf();
      expect(hint).toContain("감정가액");
      expect(hint).not.toContain(ACQ_INCIDENTAL_COST_HINT);
    });
  }
});

describe("T3 증축 일괄 — 안내 없음 (별도 필요경비 칸)", () => {
  it("general_building 원건물 실가 + 증축", () => {
    render(<Harness init={{ ...ACTUAL, assetKind: "general_building" }} blockProps={{ gbHasExtension: true }} />);
    const hint = hintOf();
    expect(hint).toContain("증축분을 뺀 원취득분");
    expect(hint).not.toContain(ACQ_INCIDENTAL_COST_HINT);
  });
});
