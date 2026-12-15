// @vitest-environment jsdom
/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) ⑤ 위젯 anchor — 계획서 `docs/01-plan/features/nbl-revenue-per-parcel.plan.md`.
 * 노출 조건 · 켤 때 빈 행 2건 채움(핸들러에서만) · 켜진 동안 단일 칸 부재 · 행 patch가 다른 행을 보존 · 영위 기간과 배타 · ⑧ 앵커(`nblRevenueParcels.{id}.{칸}`).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { OtherLandDetailSection } from "@/components/calc/transfer/nbl/OtherLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { NblRevenueParcelFormItem } from "@/lib/stores/calc-wizard-asset-nbl-other";
import { REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE } from "@/lib/tax-engine/non-business-land/revenue-parcels-issue";

afterEach(cleanup);

const T = "2024-12-31";
const asset = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "land", acquisitionDate: "2014-01-01", acquisitionArea: "1000", addressJibun: "서울 강남구 테스트동 1",
    nblUseDetailedJudgment: true, nblLandType: "other_land", nblOtherPropertyTaxType: "comprehensive", nblOtherStateHistoryMode: "unchanged",
    nblRevenueBusinessType: "parking_operation",
    ...over,
  }) as AssetForm;
const row = (id: string, over: Partial<NblRevenueParcelFormItem> = {}): NblRevenueParcelFormItem => ({ id, landArea: "", currentRevenue: "", currentLandValue: "", priorRevenue: "", priorLandValue: "", ...over });
const twoRows = [row("a", { landArea: "600", currentRevenue: "6000000", currentLandValue: "100000000" }), row("b", { landArea: "400", currentRevenue: "0", currentLandValue: "100000000" })];

const mount = (a: AssetForm, onChange = vi.fn()) => render(<OtherLandDetailSection asset={a} onAssetChange={onChange} transferDate={T} />);
/** 저장값이 실제로 바뀌는 하네스 — 켜기·편집·추가·삭제 흐름을 끝까지 본다. */
function Harness({ init, spy }: { init: AssetForm; spy: (p: Partial<AssetForm>) => void }) {
  const [a, setA] = useState(init);
  return <OtherLandDetailSection asset={a} onAssetChange={(p) => { spy(p); setA((prev) => ({ ...prev, ...p })); }} transferDate={T} />;
}
const fields = (key: string) => document.querySelectorAll(`[data-field="${key}"]`);
const body = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const toggle = () => screen.getByTestId("nbl-revenue-parcel-toggle");
const sw = () => within(toggle()).getByRole("switch");

describe("노출 조건 — 정밀판정 ON ∧ 기타토지 ∧ 업종 선택", () => {
  it("업종 없음 → 토글 없음", () => {
    mount(asset({ nblRevenueBusinessType: "" }));
    expect(screen.queryByTestId("nbl-revenue-parcel-toggle")).toBeNull();
  });

  it("정밀판정 꺼짐 → 토글 없음 (엔진 술어와 같다)", () => {
    mount(asset({ nblUseDetailedJudgment: false }));
    expect(screen.queryByTestId("nbl-revenue-parcel-toggle")).toBeNull();
  });

  it("업종 선택 → 토글 노출 · 기본 꺼짐 · 행 없음 · OFF에서도 tone(violet) 배경 유지", () => {
    mount(asset());
    expect(toggle().className).toMatch(/bg-violet-50\/70/);
    expect(toggle().textContent).toContain("이 토지의 수입금액을 필지별로 구분할 수 있습니다");
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByTestId("nbl-revenue-parcel-rows")).toBeNull();
    expect(fields("nblRevenuePerParcel")).toHaveLength(1);
  });

  it("토글 라벨 안에 다른 버튼이 없다 — 있으면 라벨 클릭이 그 버튼으로 가고(label.control) 접근성 상태 조회도 그쪽으로 빗나간다", () => {
    mount(asset());
    const label = toggle().querySelector("label")!;
    expect(label.querySelectorAll("button, a")).toHaveLength(0); // Switch 자체는 span[role=switch] — 라벨 클릭이 가는 곳은 Switch뿐이다
  });

  it("업종 선택·OFF — 단일 칸은 모두 그대로 있다", () => {
    mount(asset());
    for (const k of ["nblRevenueCurrentRevenue", "nblRevenueCurrentLandValue", "nblRevenuePriorLandValue"]) expect(fields(k), k).toHaveLength(1);
    expect(body()).toContain("전세금·보증금 간주임대료 (§168의11③1호)");
    expect(body()).toContain("공통수입 안분 (§168의11③2호)");
    expect(body()).toContain("입력 시 (당해+직전) 합산비율과 비교해");
  });
});

describe("켜기 — 빈 행 2건 · 단일 칸 숨김", () => {
  it("켜면 한 번의 patch로 켜짐 + 빈 행 2건(고유 id) — 다른 키를 쓰지 않는다", () => {
    const spy = vi.fn();
    mount(asset(), spy);
    fireEvent.click(sw());
    expect(spy).toHaveBeenCalledTimes(1);
    const patch = spy.mock.calls[0][0] as Partial<AssetForm>;
    expect(Object.keys(patch).sort()).toEqual(["nblRevenueParcels", "nblRevenuePerParcel"]);
    expect(patch.nblRevenuePerParcel).toBe(true);
    expect(patch.nblRevenueParcels).toHaveLength(2);
    const ids = patch.nblRevenueParcels!.map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(patch.nblRevenueParcels!.every((r) => r.landArea === "" && r.currentRevenue === "" && r.currentLandValue === "" && r.priorRevenue === "" && r.priorLandValue === "")).toBe(true);
  });

  it("끄면 켜짐만 false로 바꾼다 — 입력한 행은 보존(다시 켜면 복원)", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }), spy);
    fireEvent.click(sw());
    expect(spy).toHaveBeenCalledWith({ nblRevenuePerParcel: false });
  });

  it("켠 상태 — 필지 행 2개 · 단일 칸(당해·직전 금액·간주임대료·공통수입·자동조회) 부재 · 업종·개시일·직전 영위일수는 유지", () => {
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }));
    expect(screen.getByTestId("nbl-revenue-parcel-row-0")).toBeTruthy();
    expect(screen.getByTestId("nbl-revenue-parcel-row-1")).toBeTruthy();
    expect(screen.queryByTestId("nbl-revenue-parcel-row-2")).toBeNull();
    for (const k of ["nblRevenueCurrentRevenue", "nblRevenueCurrentLandValue", "nblRevenuePriorLandValue", "nblRevenueCommonRevenue"]) expect(fields(k), k).toHaveLength(0);
    expect(body()).not.toContain("전세금·보증금 간주임대료 (§168의11③1호)");
    expect(body()).not.toContain("공통수입 안분 (§168의11③2호)");
    expect(body()).not.toContain("입력 시 (당해+직전) 합산비율과 비교해"); // 단일 «직전 수입금액» 칸의 안내(행의 안내는 «합산 비율»)
    expect(body()).toContain("당해 사업개시일");
    expect(body()).toContain("직전 과세기간 영위일수");
    expect(fields("nblRevenueCurrentBusinessStartDate")).toHaveLength(1);
    expect(screen.getByTestId("nbl-revenue-parcel-annualize-note")).toBeTruthy();
    expect(body()).toContain("주차장운영업 (3%)"); // 업종 Select는 유지
  });

  it("미지원 안내(간주임대료·공통수입) · 영위 기간과 배타 안내가 보인다", () => {
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }));
    expect(screen.getByTestId("nbl-revenue-parcel-unsupported-notice").textContent).toMatch(/간주임대료와 공통수입.*끄세요/);
    expect(screen.getByTestId("nbl-revenue-parcel-period-exclusive-notice").textContent).toContain("쓸 수 없습니다");
  });

  it("필지가 1건뿐인 저장 상태 — 엔진이 필지별로 계산하지 않으므로 단일 칸이 그대로 보인다(숨은 칸에 막히지 않는다)", () => {
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: [row("a", { landArea: "1000" })] }));
    expect(fields("nblRevenueCurrentRevenue")).toHaveLength(1);
    expect(fields("nblRevenueCurrentLandValue")).toHaveLength(1);
  });
});

describe("행 편집 — patch는 다른 행을 보존한다 · 추가·삭제", () => {
  it("행 0의 수입금액을 고치면 행 1은 그대로 · 같은 id·다른 칸 보존", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }), spy);
    fireEvent.change(screen.getByTestId("nbl-revenue-parcel-row-0-revenue"), { target: { value: "7000000" } });
    expect(spy).toHaveBeenLastCalledWith({ nblRevenueParcels: [{ ...twoRows[0], currentRevenue: "7000000" }, twoRows[1]] });
    fireEvent.change(screen.getByTestId("nbl-revenue-parcel-row-1-area"), { target: { value: "350.5" } });
    expect(spy).toHaveBeenLastCalledWith({ nblRevenueParcels: [twoRows[0], { ...twoRows[1], landArea: "350.5" }] });
    fireEvent.change(screen.getByTestId("nbl-revenue-parcel-row-1-prior-revenue"), { target: { value: "5" } });
    expect(spy).toHaveBeenLastCalledWith({ nblRevenueParcels: [twoRows[0], { ...twoRows[1], priorRevenue: "5" }] });
  });

  it("빈 입력에 가정값을 채우지 않는다 — 비운 칸은 빈 문자열", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }), spy);
    fireEvent.change(screen.getByTestId("nbl-revenue-parcel-row-0-revenue"), { target: { value: "" } });
    expect(spy).toHaveBeenLastCalledWith({ nblRevenueParcels: [{ ...twoRows[0], currentRevenue: "" }, twoRows[1]] });
  });

  it("추가 → 3건(새 고유 id) · 삭제는 3건 이상일 때만 · 2건이면 삭제 버튼 없음(필지별 계산 최소 2건)", () => {
    const spy = vi.fn();
    render(<Harness init={asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows })} spy={spy} />);
    expect(screen.queryByTestId("nbl-revenue-parcel-remove-0")).toBeNull();
    fireEvent.click(screen.getByTestId("nbl-revenue-parcel-add"));
    expect(screen.getByTestId("nbl-revenue-parcel-row-2")).toBeTruthy();
    const added = (spy.mock.calls.at(-1)![0] as Partial<AssetForm>).nblRevenueParcels!;
    expect(added).toHaveLength(3);
    expect(new Set(added.map((r) => r.id)).size).toBe(3);
    fireEvent.click(screen.getByTestId("nbl-revenue-parcel-remove-0"));
    const after = (spy.mock.calls.at(-1)![0] as Partial<AssetForm>).nblRevenueParcels!;
    expect(after.map((r) => r.id)).toEqual(["b", added[2].id]);
    expect(screen.queryByTestId("nbl-revenue-parcel-row-2")).toBeNull();
    expect(screen.queryByTestId("nbl-revenue-parcel-remove-0")).toBeNull();
  });

  it("면적 합 안내 — 같으면 표시만 · 다르면 «같아야 계산할 수 있습니다»", () => {
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }));
    expect(screen.getByTestId("nbl-revenue-parcel-area-sum").textContent).toBe("필지 면적의 합 1,000㎡ / 토지 면적 1,000㎡");
    cleanup();
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: [twoRows[0], row("b", { landArea: "300" })] }));
    expect(screen.getByTestId("nbl-revenue-parcel-area-sum").textContent).toContain("두 값이 같아야 계산할 수 있습니다");
  });

  it("켜기 → 입력 → 끄기 → 다시 켜기 — 행이 복원된다(끌 때 지우지 않는다)", () => {
    const spy = vi.fn();
    render(<Harness init={asset()} spy={spy} />);
    fireEvent.click(sw());
    fireEvent.change(screen.getByTestId("nbl-revenue-parcel-row-0-area"), { target: { value: "600" } });
    fireEvent.click(sw());
    expect(screen.queryByTestId("nbl-revenue-parcel-rows")).toBeNull();
    expect(fields("nblRevenueCurrentRevenue")).toHaveLength(1);
    fireEvent.click(sw());
    expect((screen.getByTestId("nbl-revenue-parcel-row-0-area") as HTMLInputElement).value).toBe("600");
  });
});

describe("⑧ 앵커 — 행 키는 인덱스가 아니라 id", () => {
  it("목록·토글·행 칸 5개·행 식별 앵커", () => {
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }));
    expect(fields("nblRevenuePerParcel")).toHaveLength(1);
    expect(fields("nblRevenueParcels")).toHaveLength(1);
    for (const id of ["a", "b"]) {
      for (const part of ["landArea", "currentRevenue", "currentLandValue", "priorRevenue", "priorLandValue", "id"]) {
        expect(fields(`nblRevenueParcels.${id}.${part}`), `${id}.${part}`).toHaveLength(1);
      }
    }
    expect(fields("nblRevenueParcels.0.landArea")).toHaveLength(0);
  });

  it("행을 지워도 남은 행의 앵커는 그 id를 따라간다", () => {
    const spy = vi.fn();
    render(<Harness init={asset({ nblRevenuePerParcel: true, nblRevenueParcels: [...twoRows, row("c", { landArea: "1" })] })} spy={spy} />);
    fireEvent.click(screen.getByTestId("nbl-revenue-parcel-remove-0"));
    expect(fields("nblRevenueParcels.a.landArea")).toHaveLength(0);
    expect(fields("nblRevenueParcels.b.landArea")).toHaveLength(1);
    expect(fields("nblRevenueParcels.c.landArea")).toHaveLength(1);
  });
});

describe("영위 기간(개시·폐업)과 배타", () => {
  const periodToggle = () => screen.getByTestId("nbl-revenue-period-toggle");

  it("영위 기간 ON → 필지별 토글은 켤 수 없다(disabled + 사유) · 눌러도 patch 없음", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePeriodOn: true }), spy);
    expect(toggle().getAttribute("data-disabled")).toBe("true");
    expect(toggle().textContent).toContain("켠 상태에서는 필지별 계산을 쓸 수 없습니다");
    fireEvent.click(sw());
    expect(spy).not.toHaveBeenCalled();
  });

  it("필지별 ON → 영위 기간 토글은 켤 수 없다(disabled + 사유) · 눌러도 patch 없음", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePerParcel: true, nblRevenueParcels: twoRows }), spy);
    expect(periodToggle().getAttribute("data-disabled")).toBe("true");
    expect(periodToggle().textContent).toContain("켠 상태에서는 쓸 수 없습니다");
    fireEvent.click(within(periodToggle()).getByRole("switch"));
    expect(spy).not.toHaveBeenCalled();
  });

  it("둘 다 OFF → 둘 다 켤 수 있다(disabled 아님)", () => {
    mount(asset());
    expect(toggle().getAttribute("data-disabled")).toBeNull();
    expect(periodToggle().getAttribute("data-disabled")).toBeNull();
  });

  it("저장 상태가 둘 다 켜짐 — 영위 기간이 이긴다: 단일 칸 표시 · 두 토글 모두 끌 수 있다 · 배타 위반 문구(단일 소스)", () => {
    const spy = vi.fn();
    mount(asset({ nblRevenuePeriodOn: true, nblRevenuePerParcel: true, nblRevenueParcels: twoRows }), spy);
    expect(toggle().getAttribute("data-disabled")).toBeNull();
    expect(periodToggle().getAttribute("data-disabled")).toBeNull();
    expect(screen.getByTestId("nbl-revenue-parcel-period-exclusive-notice").textContent).toBe(REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE);
    expect(fields("nblRevenueCurrentLandValue")).toHaveLength(1); // 엔진 술어가 거짓 — 단일 칸이 보인다
    expect(screen.queryByTestId("nbl-revenue-parcel-rows"), "행 입력은 펼치지 않는다(카드가 짧아야 검증 점프가 스위치로 간다)").toBeNull();
    fireEvent.click(sw());
    expect(spy).toHaveBeenLastCalledWith({ nblRevenuePerParcel: false });
    fireEvent.click(within(periodToggle()).getByRole("switch"));
    expect(spy).toHaveBeenLastCalledWith({ nblRevenuePeriodOn: false });
  });
});
