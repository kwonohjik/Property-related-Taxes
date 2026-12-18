/**
 * anchor — 양도세 자산 카드 접기 섹션 헤더 라벨 요약 (summarizeAssetSections)
 *
 * 계획: docs/00-pm/transfer-asset-input-progressive-disclosure.plan.md §4-3
 * UI:   docs/02-design/features/transfer-asset-input-progressive-disclosure.ui.design.md §4
 *
 * 핵심 계약:
 *  - 헤더 요약은 **라벨 전용, 금액 미포함**(dual-truth 회피 — 금액 합계는 사이드바 computeTransferSummary)
 *  - 8 assetKind × (지분/부담부/환산/특수자산/일괄안분) 분기에서 라벨이 깨지지 않음
 *  - ④ filled 는 자산-수준 금액(>0) 또는 폼-전역 일괄 양도비 활성으로 판정 (자산 transferExpense 기본 "0")
 *  - ⑤ extras 는 land+NBL정밀 / 첫 자산 housing·완공APT, 남은 §155⑳ 선언에서만 non-null
 */
import { describe, it, expect } from "vitest";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { summarizeAssetSections } from "@/components/calc/transfer/asset-section-summary";

function asset(overrides: Partial<AssetForm>): AssetForm {
  return { ...makeDefaultAsset(1), ...overrides };
}

describe("summarizeAssetSections — 헤더 라벨 요약 (금액 없음)", () => {
  it("신규 토지 — 전부 미입력", () => {
    const s = summarizeAssetSections(asset({ assetKind: "land" }), {});
    expect(s.basic).toEqual({ label: "단순토지(나대지,농지,임야) · 소재지 미입력", filled: false });
    expect(s.transfer).toEqual({ label: "일반 양도", filled: false });
    expect(s.acquisition).toEqual({ label: "매매 · 실거래가", filled: false });
    expect(s.expense).toEqual({ label: "미입력", filled: false });
    expect(s.extras).toBeNull();
  });

  it("토지 — 소재지·면적·환산·양도가·자본적지출 입력", () => {
    const s = summarizeAssetSections(
      asset({
        assetKind: "land",
        addressJibun: "제주특별자치도 서귀포시 효돈동 628-2",
        transferArea: "2417",
        acquisitionArea: "2417",
        useEstimatedAcquisition: true,
        acquisitionDate: "1988-12-03",
        actualSalePrice: "550000000",
        capitalExpenditure: "5000000",
      }),
      {},
    );
    expect(s.basic).toEqual({
      label: "단순토지(나대지,농지,임야) · 제주특별자치도 서귀포시 효돈동 628-2 · 면적 입력됨",
      filled: true,
    });
    expect(s.transfer).toEqual({ label: "일반 양도", filled: true });
    expect(s.acquisition).toEqual({ label: "매매 · 환산취득가", filled: true });
    expect(s.expense).toEqual({ label: "입력됨", filled: true });
    expect(s.extras).toBeNull();
  });

  it("주택 부담부증여 — §159 자동산정, 상속 취득", () => {
    const s = summarizeAssetSections(
      asset({
        assetKind: "housing",
        transferType: "burdened_gift",
        acquisitionCause: "inheritance",
        acquisitionDate: "2010-05-01",
        buildingName: "래미안",
      }),
      {},
    );
    expect(s.basic).toEqual({ label: "주택 · 래미안", filled: true });
    expect(s.transfer).toEqual({ label: "§159 자동산정", filled: true });
    expect(s.acquisition).toEqual({ label: "상속 · 실거래가", filled: true });
    expect(s.expense.filled).toBe(false);
    // 주택 → 장기임대 거주주택 특례 섹션 노출(미적용)
    expect(s.extras).toEqual({ label: "장기임대 거주주택 특례", filled: false });
  });

  it("일반건물(특수자산) — ③ 방식 대신 원인 라벨만", () => {
    const s = summarizeAssetSections(
      asset({
        assetKind: "general_building",
        acquisitionCause: "purchase",
        useEstimatedAcquisition: true,
        acquisitionDate: "2015-01-01",
      }),
      {},
    );
    expect(s.basic).toEqual({ label: "일반건물(토지+건물 일괄) · 소재지 미입력", filled: false });
    expect(s.acquisition).toEqual({ label: "매매", filled: true });
    expect(s.extras).toBeNull();
  });

  it("함께 양도 토지(자산 2) + 비사업용 정밀판정 → extras 노출(적용)", () => {
    const s = summarizeAssetSections(
      asset({ assetKind: "land", isNonBusinessLand: true, nblUseDetailedJudgment: true }),
      { assetIndex: 1 },
    );
    expect(s.extras).toEqual({ label: "비사업용 토지 정밀판정", filled: true });
  });

  it("함께 양도 토지(자산 2) + 비사업용인데 상세 판정을 접은 상태 → ⑤ 카드는 남는다(렌더 게이트와 같은 조건)", () => {
    // 접는 순간 카드가 사라지면 토글 아래 「판정 도움 필요」 라디오와 지정지역 질문(양도일 유예 요건)이 함께 도달 불가가 된다.
    const s = summarizeAssetSections(
      asset({ assetKind: "land", isNonBusinessLand: true, nblUseDetailedJudgment: false }),
      { assetIndex: 1 },
    );
    expect(s.extras).toEqual({ label: "비사업용 토지", filled: true });
  });

  it("🔑 자산 1 토지 + 비사업용(정밀판정 포함) → ⑤ 없음 — 입력은 보유 상황(Step4) 한 곳 (2026-12-18 중복 제거)", () => {
    for (const nblUseDetailedJudgment of [true, false]) {
      const s = summarizeAssetSections(
        asset({ assetKind: "land", isNonBusinessLand: true, nblUseDetailedJudgment }),
        { assetIndex: 0 },
      );
      expect(s.extras).toBeNull();
    }
  });

  it("재개발·재건축 완공APT → ⑤ 장기임대 거주주택 특례 노출 (거주 문항·거주기간 칸이 여기 있다)", () => {
    expect(summarizeAssetSections(asset({ assetKind: "redevelopment_apt" }), {}).extras).toEqual({ label: "장기임대 거주주택 특례", filled: false });
    expect(summarizeAssetSections(asset({ assetKind: "redevelopment_apt", redevReceiveOnlyMode: "yes" }), {}).extras).toBeNull();
  });

  it("렌더할 내용이 없으면 ⑤ 카드가 없다 — 입주권 · 둘째 자산 · 남은 선언은 안내가 있어 유지", () => {
    const rental = { label: "장기임대 거주주택 특례", filled: false };
    expect(summarizeAssetSections(asset({ assetKind: "right_to_move_in" }), {}).extras).toBeNull();
    expect(summarizeAssetSections(asset({ assetKind: "housing" }), { assetIndex: 0 }).extras).toEqual(rental);
    expect(summarizeAssetSections(asset({ assetKind: "housing" }), { assetIndex: 1 }).extras).toBeNull();
    expect(summarizeAssetSections(asset({ assetKind: "redevelopment_apt" }), { assetIndex: 1 }).extras).toBeNull();
    const stale = { rentalHousingException: { ...asset({}).rentalHousingException, applyException: true } };
    expect(summarizeAssetSections(asset({ assetKind: "housing", ...stale }), { assetIndex: 1 }).extras).toEqual({ ...rental, filled: true });
    expect(summarizeAssetSections(asset({ assetKind: "right_to_move_in", ...stale }), {}).extras).toEqual({ ...rental, filled: true });
  });

  it("토지라도 비사업용이 아니면 ⑤ 카드가 없다 · 비사업용 플래그가 남은 주택도 없다", () => {
    expect(summarizeAssetSections(asset({ assetKind: "land", isNonBusinessLand: false }), {}).extras).toBeNull();
    const h = summarizeAssetSections(asset({ assetKind: "housing", isNonBusinessLand: true }), {});
    expect(h.extras).toEqual({ label: "장기임대 거주주택 특례", filled: false });
  });

  it("NBL2611-R21 — 함께 양도 토지 카드는 표지가 꺼져 있어도 ⑤가 열려 토글이 보인다 · 첫 자산·지분 분할 카드는 아니다", () => {
    const off = asset({ assetKind: "land", isNonBusinessLand: false });
    expect(summarizeAssetSections(off, { assetIndex: 1 }).extras).toEqual({ label: "비사업용 토지 검토 안 함", filled: false });
    expect(summarizeAssetSections(asset({ assetKind: "land", landNature: "appurtenant" }), { assetIndex: 1 }).extras).toEqual({ label: "부수토지 한도 초과분", filled: false });
    expect(summarizeAssetSections(off, { assetIndex: 0 }).extras).toBeNull();
    expect(summarizeAssetSections(off, { assetIndex: 1, isFractionalSplit: true }).extras).toBeNull();
    expect(summarizeAssetSections(asset({ assetKind: "land", isNonBusinessLand: true }), { assetIndex: 1 }).extras).toEqual({ label: "비사업용 토지", filled: true });
  });

  it("④ 일괄 양도비(폼-전역) 활성 시 자산 transferExpense=0 이어도 filled", () => {
    const s = summarizeAssetSections(
      asset({ assetKind: "land", capitalExpenditure: "0", transferExpense: "0" }),
      { totalTransferExpense: "3000000" },
    );
    expect(s.expense).toEqual({ label: "입력됨", filled: true });
  });

  it("8개 assetKind 전부 basic.label 이 종류 라벨로 시작", () => {
    const expected: Record<AssetForm["assetKind"], string> = {
      housing: "주택",
      land: "단순토지(나대지,농지,임야)",
      building: "건물(토지 제외)",
      right_to_move_in: "입주권",
      presale_right: "분양권",
      commercial_building: "상업용건물·오피스텔",
      general_building: "일반건물(토지+건물 일괄)",
      redevelopment_apt: "재개발/재건축 APT",
    };
    (Object.keys(expected) as Array<AssetForm["assetKind"]>).forEach((kind) => {
      const s = summarizeAssetSections(asset({ assetKind: kind }), {});
      expect(s.basic.label.startsWith(expected[kind])).toBe(true);
    });
  });

  it("매매사례가액·감정가액 산정방식 라벨", () => {
    const salesCase = summarizeAssetSections(
      asset({ assetKind: "land", isSalesCaseAcquisition: true, acquisitionDate: "2020-01-01" }),
      {},
    );
    expect(salesCase.acquisition.label).toBe("매매 · 매매사례가액");
    const appraisal = summarizeAssetSections(
      asset({ assetKind: "building", isAppraisalAcquisition: true, acquisitionDate: "2020-01-01" }),
      {},
    );
    expect(appraisal.acquisition.label).toBe("매매 · 감정가액");
  });
});
