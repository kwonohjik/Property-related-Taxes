/**
 * anchor — 겸용주택 상가 부수토지 판정 화면(PR-A2): ⑤ 위젯 노출·입력·미리보기 · ⑦ 결과 행(④ 섹션 · 옮긴 몫 행)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { MixedUseAreaInputs } from "@/components/calc/transfer/mixed-use/MixedUseAreaInputs";
import { MixedUseNblSection } from "@/components/calc/results/mixed-use/MixedUseNblSection";
import { MixedUseUnitCarveRow } from "@/components/calc/results/mixed-use/MixedUseUnitCarveRow";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MixedUseCommercialPart, MixedUseNonBusinessLandPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);
const TD = "2024-06-01";
/** 주거 150 / 상가 100 · 정착 100 · 토지 400 · 일반주거 — 상가 토지 160㎡ · 상가 몫 바닥면적 = 0.4F */
const asset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), isMixedUseHouse: true, residentialFloorArea: "150", nonResidentialFloorArea: "100", buildingFootprintArea: "100",
    mixedUseTotalLandArea: "400", mixedIsMetropolitanArea: true, mixedZoneType: "general_residential", mixedBuildingUnit: "dong", ...over,
  }) as AssetForm;
const render1 = (a: AssetForm, onChange: (p: Partial<AssetForm>) => void = () => undefined) =>
  render(<MixedUseAreaInputs asset={a} onChange={onChange} transferDate={TD} />);

describe("⑤ 상가 부수토지 판정 위젯 — 판정 경로에서만 보인다", () => {
  it("1동(구분 선택) · 상가 부수토지 있음 → 카드·바닥면적 칸·허가 토글이 보인다", () => {
    const { getByTestId } = render1(asset());
    expect(getByTestId("mixed-commercial-site")).toBeTruthy();
    expect(getByTestId("mixed-commercial-base-area")).toBeTruthy();
    expect(getByTestId("mixed-commercial-unapproved")).toBeTruthy();
  });
  it("1구(주거 ≥ 50% · 구분 칸이 보이는 경우) → 숨는다(건물 전체를 주택으로 봄)", () => {
    const { queryByTestId } = render1(asset({ mixedUseTotalLandArea: "1000", mixedBuildingUnit: "gu" }));
    expect(queryByTestId("mixed-commercial-site")).toBeNull();
  });
  it("상가 부수토지가 0이면 숨는다", () => {
    const { queryByTestId } = render1(asset({ mixedCommercialLandAreaOverride: "0" }));
    expect(queryByTestId("mixed-commercial-site")).toBeNull();
  });
  it("🔑 구분 칸이 숨겨져 있으면(주택 초과 없음 · 바닥면적 입력 전) 남은 `gu`는 무시하고 판정 경로로 본다 — ④가 싣지 않는 값이므로", () => {
    const { queryByTestId } = render1(asset({ mixedUseTotalLandArea: "150", mixedBuildingUnit: "gu" }));
    expect(queryByTestId("mixed-commercial-site")).toBeTruthy();
  });
});

describe("⑤ 입력 · 미리보기", () => {
  it("바닥면적 입력은 store로 전달된다(문자열 그대로)", () => {
    const patches: Partial<AssetForm>[] = [];
    const { getByTestId } = render1(asset(), (p) => patches.push(p));
    fireEvent.change(getByTestId("mixed-commercial-base-area"), { target: { value: "60" } });
    expect(patches.at(-1)).toEqual({ mixedCommercialBaseArea: "60" });
  });
  it("F=60 · 일반주거 4배 → 상가 몫 24㎡(60 × 100 ÷ 250) · 기준 96㎡ · 초과 64㎡(상가 토지 160㎡의 40%)", () => {
    const { getByTestId } = render1(asset({ mixedCommercialBaseArea: "60" }));
    const t = getByTestId("mixed-commercial-site-preview").textContent ?? "";
    expect(t).toContain("24.00 ㎡");
    expect(t).toContain("96.00 ㎡");
    expect(t).toContain("64.00");
    expect(t).toContain("40.0");
  });
  it("용도지역이 표에 없으면(세분 전) 인정 한도를 그리지 않고 선택을 안내한다", () => {
    const { getByTestId } = render1(asset({ mixedCommercialBaseArea: "60", mixedZoneType: "" }));
    const t = getByTestId("mixed-commercial-site-preview").textContent ?? "";
    expect(t).toContain("24.00 ㎡");
    expect(t).toContain("용도지역을 아래");
    expect(t).not.toContain("인정 한도: 상가 몫"); // 한도 행(배율 × 바닥면적)은 그리지 않는다
  });
  it("기준면적 이내(F=250 → 100 × 4 = 400 ≥ 160)면 «사업용» · 허가 미이행이면 바닥면적 칸이 사라지고 «전부 비사업용»", () => {
    const within = render1(asset({ mixedCommercialBaseArea: "250" }));
    expect(within.getByTestId("mixed-commercial-site-preview").textContent).toContain("사업용");
    cleanup();
    const un = render1(asset({ mixedCommercialUnapproved: true }));
    expect(un.queryByTestId("mixed-commercial-base-area")).toBeNull();
    expect(un.getByTestId("mixed-commercial-site").textContent).toContain("전부를 비사업용 토지로 계산");
  });
  it("고지·안내에 엔진·가드·fallback 같은 내부 용어가 없다", () => {
    const { getByTestId } = render1(asset({ mixedCommercialBaseArea: "60" }));
    expect(getByTestId("mixed-commercial-site").textContent).not.toMatch(/엔진|가드|fallback/);
  });
});

describe("⑦ 결과 — ④ 섹션 · 옮긴 몫 행", () => {
  const site: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]> = {
    buildingBaseArea: 100, allocatedBaseArea: 40, landArea: 400, multiplier: 4, allowedLandArea: 160, excessArea: 240, nonBusinessRatio: 0.6, unapprovedBuilding: false, carvedGain: 54_600_000,
  };
  const nb: MixedUseNonBusinessLandPart = {
    excessArea: 0, appliedMultiplier: 3, transferGain: 54_600_000, longTermDeductionRate: 0.06, longTermDeductionAmount: 3_276_000, incomeAmount: 51_324_000, additionalRate: 0.1, commercialSite: site,
  };
  it("제목이 «부수토지 기준면적 초과»로 일반화되고 상가 몫 바닥면적·기준·초과 행이 그려진다 — 주택 배율 초과가 없으면 주택 행은 숨는다", () => {
    const { container } = render(
      <MixedUseNblSection nb={nb} landTransferGain={0} nonBusinessTransferRatio={0} commercialLandTransferGain={91_000_000} open onToggle={() => undefined} />,
    );
    const t = container.textContent ?? "";
    expect(t).toContain("④ 비사업용토지 (부수토지 기준면적 초과)");
    expect(t).toContain("상가 몫 건축물 바닥면적");
    expect(t).toContain("40.00");
    expect(t).toContain("인정 기준면적 (적용 배율 4배)");
    expect(t).toContain("240.00");
    expect(t).not.toContain("배율초과 면적"); // 주택 배율 초과가 없다
  });
  it("옮긴 몫 행 문구: 1구가 아니라 바닥면적 기준 초과 몫이다", () => {
    const c = { landTransferGain: 91_000_000, nblCarvedLandGain: 54_600_000 } as MixedUseCommercialPart;
    const { container } = render(<MixedUseUnitCarveRow c={c} site={site} />);
    const t = container.textContent ?? "";
    expect(t).toContain("④ 비사업용토지로 옮긴 몫");
    expect(t).toContain("건물 바닥면적 기준");
    expect(t).not.toContain("1구의 건물이고");
  });
  it("허가·사용승인 미이행: 전부 비사업용 문구", () => {
    const c = { landTransferGain: 91_000_000, nblCarvedLandGain: 91_000_000 } as MixedUseCommercialPart;
    const { container } = render(<MixedUseUnitCarveRow c={c} site={{ ...site, unapprovedBuilding: true, excessArea: 400, nonBusinessRatio: 1, carvedGain: 91_000_000 }} />);
    expect(container.textContent).toContain("별도합산과세대상이 아니므로");
  });
});

describe("⑤ 숨은 «건물의 구분» 잔재 — 바닥면적을 입력해 구분 질문이 새로 서면 이전 선택을 버린다(카드가 사라지는 함정 방지)", () => {
  // 토지 150: 주택 배율 초과 없음 → 구분 칸 숨김. 이전에 `gu`를 골랐던 잔재가 남아 있다.
  const stale = (over: Partial<AssetForm> = {}) => asset({ mixedUseTotalLandArea: "150", mixedBuildingUnit: "gu", ...over });
  it("바닥면적 입력(상가 몫 초과 가능 — F=20) → 구분 칸이 새로 서므로 patch에 mixedBuildingUnit 초기화가 함께 간다", () => {
    const patches: Partial<AssetForm>[] = [];
    const { getByTestId } = render1(stale(), (p) => patches.push(p));
    fireEvent.change(getByTestId("mixed-commercial-base-area"), { target: { value: "20" } });
    expect(patches.at(-1)).toStrictEqual({ mixedCommercialBaseArea: "20", mixedBuildingUnit: undefined }); // toStrictEqual — undefined 키 존재까지 확인
  });
  it("구분 질문이 서지 않는 입력(F=100 → 상가 몫이 기준 안)이면 잔재를 건드리지 않는다", () => {
    const patches: Partial<AssetForm>[] = [];
    const { getByTestId } = render1(stale(), (p) => patches.push(p));
    fireEvent.change(getByTestId("mixed-commercial-base-area"), { target: { value: "100" } });
    expect(patches.at(-1)).toStrictEqual({ mixedCommercialBaseArea: "100" });
  });
  it("선택값이 없으면(미선택) 초기화 키를 싣지 않는다", () => {
    const patches: Partial<AssetForm>[] = [];
    const { getByTestId } = render1(stale({ mixedBuildingUnit: undefined }), (p) => patches.push(p));
    fireEvent.change(getByTestId("mixed-commercial-base-area"), { target: { value: "20" } });
    expect(patches.at(-1)).toStrictEqual({ mixedCommercialBaseArea: "20" });
  });
});

// ─── PR-A4b — 「지방세법 시행령」 §101①2호 나목(상가 건물 시가표준액 100분의 2) ───
describe("PR-A4b ⑤ 상가 건물 시가표준액 칸 · 미리보기", () => {
  // 상가 토지 160㎡ · 양도시 개별공시지가 1,000,000 → 상가 부수토지 시가표준액 160,000,000 → 100분의 2 = 3,200,000
  const a = (over: Partial<AssetForm>) => asset({ mixedTransferLandPricePerSqm: "1000000", ...over });
  it("상가 부수토지 > 상가 몫 바닥면적일 때만 보인다(F=60 → 24㎡ < 160㎡) · F=400(160㎡)이면 숨는다 · 허가 미이행이면 숨는다", () => {
    expect(render1(a({ mixedCommercialBaseArea: "60" })).queryByTestId("mixed-commercial-local-std-price")).toBeTruthy();
    cleanup();
    expect(render1(a({ mixedCommercialBaseArea: "400" })).queryByTestId("mixed-commercial-local-std-price")).toBeNull();
    cleanup();
    expect(render1(a({ mixedCommercialBaseArea: "60", mixedCommercialUnapproved: true })).queryByTestId("mixed-commercial-local-std-price")).toBeNull();
    cleanup();
    expect(render1(a({})).queryByTestId("mixed-commercial-local-std-price")).toBeNull(); // 바닥면적이 먼저
  });
  it("입력은 store로 전달된다(문자열)", () => {
    const patches: Partial<AssetForm>[] = [];
    const { getByTestId } = render1(a({ mixedCommercialBaseArea: "60" }), (p) => patches.push(p));
    fireEvent.change(getByTestId("mixed-commercial-local-std-price"), { target: { value: "3199999" } });
    expect(patches.at(-1)?.mixedCommercialLocalStdPrice?.replace(/,/g, "")).toBe("3199999");
  });
  it("미달(3,199,999원): 미리보기가 배율 1로 — 기준 24㎡ · 초과 136㎡(85%) · 용도지역을 고르지 않아도 그린다", () => {
    const t = render1(a({ mixedCommercialBaseArea: "60", mixedCommercialLocalStdPrice: "3199999", mixedZoneType: "" })).getByTestId("mixed-commercial-site-preview").textContent ?? "";
    expect(t).toContain("160,000,000원");
    expect(t).toContain("미달 (배율 없이 바닥면적까지만 사업용)");
    expect(t).toContain("× 1 (시가표준액 100분의 2 미달)");
    expect(t).toContain("136.00");
    expect(t).toContain("85.0");
  });
  it("미달 아님(3,200,000원 — 정확히 100분의 2): 4배 미리보기 그대로", () => {
    const t = render1(a({ mixedCommercialBaseArea: "60", mixedCommercialLocalStdPrice: "3200000" })).getByTestId("mixed-commercial-site-preview").textContent ?? "";
    expect(t).toContain("미달 아님");
    expect(t).toContain("× 4배");
    expect(t).toContain("96.00 ㎡");
  });
});

describe("PR-A4b ⑦ 결과 — 나목 비교 행 · 기준면적 행 문구", () => {
  const nbOf = (site: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]>): MixedUseNonBusinessLandPart => ({
    excessArea: 0, appliedMultiplier: 3, transferGain: site.carvedGain, longTermDeductionRate: 0.06, longTermDeductionAmount: 0, incomeAmount: 0, additionalRate: 0.1, commercialSite: site,
  });
  const below: NonNullable<MixedUseNonBusinessLandPart["commercialSite"]> = {
    buildingBaseArea: 100, allocatedBaseArea: 40, landArea: 400, multiplier: 1, allowedLandArea: 40, excessArea: 360, nonBusinessRatio: 0.9, unapprovedBuilding: false, carvedGain: 81_900_000,
    stdPriceTest: { buildingStdPrice: 7_999_999, landStdPrice: 400_000_000, below: true },
  };
  it("미달: «100분의 2 비교 = 미달» 행 · 기준면적 행은 «배율 없이 바닥면적까지» · 확인 필요 · 내부 용어·나눗셈 기호 없음", () => {
    const t = render(<MixedUseNblSection nb={nbOf(below)} landTransferGain={0} nonBusinessTransferRatio={0} commercialLandTransferGain={91_000_000} open onToggle={() => undefined} />).container.textContent ?? "";
    expect(t).toContain("상가 건물과 토지 시가표준액(100분의 2) 비교");
    expect(t).toContain("상가 건물 시가표준액 7,999,999과 상가 부수토지 시가표준액(양도시 개별공시지가 × 상가 부수토지 면적) 400,000,000의 100분의 2");
    expect(t).toContain("인정 기준면적 (배율 없이 바닥면적까지)");
    expect(t).toContain("확인 필요");
    expect(t).not.toMatch(/엔진|가드|fallback|÷/);
  });
  it("미달 아님: 비교 행은 «미달 아님» · 기준면적 행은 «적용 배율 4배» · 입력이 없던 결과(stdPriceTest 없음)는 비교 행 없음", () => {
    const notBelow = { ...below, multiplier: 4, allowedLandArea: 160, excessArea: 240, nonBusinessRatio: 0.6, carvedGain: 54_600_000, stdPriceTest: { ...below.stdPriceTest!, buildingStdPrice: 8_000_000, below: false } };
    const t = render(<MixedUseNblSection nb={nbOf(notBelow)} landTransferGain={0} nonBusinessTransferRatio={0} commercialLandTransferGain={91_000_000} open onToggle={() => undefined} />).container.textContent ?? "";
    expect(t).toContain("미달 아님");
    expect(t).toContain("인정 기준면적 (적용 배율 4배)");
    cleanup();
    const { stdPriceTest: _omit, ...legacy } = notBelow;
    void _omit;
    const t2 = render(<MixedUseNblSection nb={nbOf(legacy)} landTransferGain={0} nonBusinessTransferRatio={0} commercialLandTransferGain={91_000_000} open onToggle={() => undefined} />).container.textContent ?? "";
    expect(t2).not.toContain("토지 시가표준액(100분의 2) 비교");
  });
  it("옮긴 몫 행: 미달이면 «배율 없이 바닥면적까지 · 나목»", () => {
    const c = { landTransferGain: 91_000_000, nblCarvedLandGain: 81_900_000 } as MixedUseCommercialPart;
    const t = render(<MixedUseUnitCarveRow c={c} site={below} />).container.textContent ?? "";
    expect(t).toContain("배율 없이 바닥면적까지");
    expect(t).toContain("§101①2호 나목");
  });
});

describe("PR-A4b ⑤ 숨은 시가표준액 — 미리보기가 읽지 않는다(④와 같은 조건)", () => {
  it("F=400(상가 몫 160㎡ = 상가 토지) · 남은 미달 값(3,199,999) → 칸 숨김 · 미리보기 배율은 4배(× 1 아님)", () => {
    const { queryByTestId, getByTestId } = render1(asset({ mixedTransferLandPricePerSqm: "1000000", mixedCommercialBaseArea: "400", mixedCommercialLocalStdPrice: "3199999" }));
    expect(queryByTestId("mixed-commercial-local-std-price")).toBeNull();
    const t = getByTestId("mixed-commercial-site-preview").textContent ?? "";
    expect(t).toContain("× 4배");
    expect(t).not.toContain("100분의 2");
  });
});
