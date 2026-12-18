/**
 * anchor — 자산 1(주 자산)의 비사업용 토지 입력은 **보유 상황(Step4) 한 곳**에만 그린다 (2026-12-18).
 *
 * 2026-04-25 정밀판정 UI를 자산 카드(`AssetSectionExtras`)와 Step4(`SpecialSituationSection`) 두 곳에 함께 배선한 뒤,
 * 자산 1에서 「판정 도움 필요」를 고르면 자산 목록 ⑤와 보유 상황에 같은 입력 화면(같은 자산·같은 값)이 두 번 떴다.
 * 지정지역 질문(2009.3.16.~2015.12.31. 양도분)도 양쪽에 있었다. 자산 2 이후(컴패니언)는 자산 카드가 유일한 입력처라 그대로 둔다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SpecialSituationSection } from "@/app/calc/transfer-tax/steps/step4-sections/SpecialSituationSection";
import { AssetSectionExtras } from "@/components/calc/transfer/asset-sections/AssetSectionExtras";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { withPrimary } from "../../../e2e/_helpers/validation-field-jump-cases";

afterEach(cleanup);

const TRANSFER = "2012-06-01"; // 지정지역 질문이 뜨는 기간
const land = (detailed: boolean): AssetForm =>
  ({ ...makeDefaultAsset(1), assetKind: "land", isNonBusinessLand: true, nblUseDetailedJudgment: detailed }) as AssetForm;
const formOf = (a: AssetForm): TransferFormData =>
  ({ ...createDefaultTransferFormData(), assets: [a], transferDate: TRANSFER }) as TransferFormData;

const containerCount = () => screen.queryAllByText("비사업용 토지 정밀 판정").length;
const restartButtonCount = () => screen.queryAllByText("+ 상세 판정 시작").length;
const designatedCount = () => document.querySelectorAll('[data-testid^="nbl-designated-area-question-"]').length;

describe("자산 1 — 비사업용 입력은 보유 상황 한 곳", () => {
  for (const detailed of [true, false]) {
    it(`판정 ${detailed ? "도움 필요" : "완료"} — 자산 목록 ⑤에는 아무것도 없고 보유 상황에만 있다`, () => {
      const a = land(detailed);
      render(
        <>
          <AssetSectionExtras asset={a} assetIndex={0} onChange={() => {}} transferDate={TRANSFER} />
          <SpecialSituationSection form={formOf(a)} onChange={() => {}} primaryKind="land" showFormLevelUnregistered={false} />
        </>,
      );
      expect(containerCount()).toBe(detailed ? 1 : 0);
      expect(restartButtonCount()).toBe(0); // 「판정 완료」의 복귀 수단은 Step4 라디오
      expect(designatedCount()).toBe(1);
      expect(screen.getByTestId("nbl-designated-area-question-primary")).toBeTruthy();
    });
  }

  it("자산 목록 ⑤ 단독 렌더 — 자산 1은 비사업용 입력을 그리지 않는다", () => {
    const { container } = render(
      <AssetSectionExtras asset={land(true)} assetIndex={0} onChange={() => {}} transferDate={TRANSFER} />,
    );
    expect(container.textContent).toBe("");
  });

  it("자산 2(컴패니언)는 종전대로 자산 카드에 정밀판정·지정지역 질문이 있다", () => {
    render(<AssetSectionExtras asset={land(true)} assetIndex={1} onChange={() => {}} transferDate={TRANSFER} />);
    expect(containerCount()).toBe(1);
    expect(screen.getByTestId("nbl-designated-area-question-companion-1")).toBeTruthy();
  });
});

describe("검증 — 자산 1 정밀판정 오류는 보유 상황(step 1)이 낸다", () => {
  // 0~3단계 무오류 바탕(오류 이동 E2E 케이스와 같은 바탕) + 농지 정밀판정
  const nblLand = (patch: Record<string, unknown> = {}) => ({
    assetKind: "land", landNature: "farmland", acquisitionArea: "1000", transferArea: "1000",
    isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "farmland", nblZoneType: "agriculture_forest", nblFarmingSelf: true,
    ...patch,
  });
  const formOfAssets = (...patches: Record<string, unknown>[]) => {
    const f = withPrimary(patches[0]) as unknown as TransferFormData;
    const extra = patches.slice(1).map((p, k) => ({ ...f.assets[0], ...p, assetId: `extra-${k}` }));
    return { ...f, assets: [f.assets[0], ...extra] } as TransferFormData;
  };
  const nblMsg = /비사업용 토지 정밀판정을 선택했습니다\. 지목을/;

  it("바탕(정밀판정 완비)은 step 0·1 무오류", () => {
    const f = formOfAssets(nblLand());
    expect(collectStepIssues(0, f)).toEqual([]);
    expect(collectStepIssues(1, f)).toEqual([]);
  });

  it("자산 1 지목 미입력 → step 0에는 없고 step 1에 자산 카드 밖 오류로 나온다", () => {
    const f = formOfAssets(nblLand({ nblLandType: "" }));
    expect(collectStepIssues(0, f)).toEqual([]);
    const hit = collectStepIssues(1, f).find((i) => nblMsg.test(i.message));
    expect(hit).toMatchObject({ step: 1, field: "nblLandType" });
    expect(hit?.assetIndex).toBeUndefined();
  });

  it("자산 1 토지 면적 미입력은 칸이 자산 카드 ①이라 step 0 · 자산 1에 남는다", () => {
    const f = formOfAssets(nblLand({ acquisitionArea: "", transferArea: "" }));
    const hit = collectStepIssues(0, f).find((i) => /비사업용 토지 판정을 위해 토지 면적/.test(i.message));
    expect(hit).toMatchObject({ step: 0, assetIndex: 0, field: "acquisitionArea" });
    expect(collectStepIssues(1, f).some((i) => /토지 면적/.test(i.message))).toBe(false);
  });

  it("자산 2(컴패니언) 지목 미입력은 종전대로 step 0 · 자산 2 카드", () => {
    // 함께 양도(2건)는 안분용 양도시 기준시가가 필요하다 — 정밀판정 오류만 보이도록 채운다
    const f = formOfAssets(nblLand({ standardPriceAtTransfer: "100000000" }), nblLand({ standardPriceAtTransfer: "100000000", nblLandType: "" }));
    const hit = collectStepIssues(0, f).find((i) => nblMsg.test(i.message));
    expect(hit).toMatchObject({ step: 0, assetIndex: 1, field: "nblLandType" });
    expect(collectStepIssues(1, f).some((i) => nblMsg.test(i.message))).toBe(false);
  });
});
