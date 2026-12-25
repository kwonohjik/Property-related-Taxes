/**
 * PropertyCardEditor — 선택지 value·게이트 anchor [AT-PCE]
 *
 * ## 왜 이 컴포넌트인가
 *
 * 라디오를 렌더하는 컴포넌트 163개 중 **테스트에서 전이적으로 도달하지 못하는 20개**를
 * 실측으로 추렸는데(테스트 → import 그래프), 19개는 마법사 Step 컨테이너·`page.tsx`라
 * E2E가 맞는 층이었다. **`PropertyCardEditor`만 leaf에 가까웠다** —
 * `PropertyListInput`·`LandParcelEditor`가 소비하는 재사용 편집 폼인데 단위 anchor가 없었다.
 *
 * ## 무엇을 고정하나
 *
 * 이 폼의 라디오 두 축은 **세액을 가른다**:
 * - `s84-*` — §8④ 1세대1주택자 의제 4유형. 의제가 서면 기본공제 12억·세액공제가 달라진다.
 * - `appurtenant-part-*` — §8④1호 소유 부분(토지/건물). 공시가격 안분 방향이 뒤집힌다.
 *
 * ⚠️ **라벨이 아니라 `value`를 본다.** 옵션 `value`가 깨져도 라벨은 그대로 렌더되어
 *    테스트가 초록으로 남는다(전역 뮤테이션 실측: 7,448건 중 50건만 그것을 잡았다).
 *    근거·사용법은 `__tests__/components/_helpers/radio-values.ts` 헤더.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import { radioValues, checkedRadioValue } from "../_helpers/radio-values";

afterEach(cleanup);

const S84 = "s84-";
const PART = "appurtenant-part-";

/** 컴포넌트가 실제로 읽는 필드만 채운다 — 나머지는 렌더 경로에 닿지 않는다 */
function entry(patch: Partial<PropertyEntry> = {}): PropertyEntry {
  return {
    id: "p1",
    assessedValue: "",
    area: "",
    landArea: "",
    location: "non_metro",
    exclusionType: "none",
    section8para4Type: "none",
    newHouseAcquisitionDate: "",
    inheritanceOpenDate: "",
    inheritanceShareRatio: "",
    regionalLowPriceMetroArea: "",
    rateCountExclusionType: "none",
    rateCountAcquisitionDate: "",
    rateCountAcquisitionPrice: "",
    rateCountCompletionDate: "",
    rateCountAcquisitionStdPrice: "",
    rateCountDeclared: false,
    jibun: "",
    road: "",
    building: "",
    dong: "",
    ho: "",
    reductionRate: "",
    ownershipRatio: "100",
    appurtenantSplitEnabled: false,
    appurtenantOwnedPart: "land",
    landStdValue: "",
    buildingStdValue: "",
    priorLandStdValue: "",
    priorBuildingStdValue: "",
    priorAssessedValue: "",
    propertyTaxAmount: "",
    multiFamilyEnabled: false,
    floorUnits: [],
    ...patch,
  } as PropertyEntry;
}

/**
 * 🔴 **고급 옵션은 기본 접힘이다** — `showAdvanced` 초기값이
 * `advancedOptionBadges(property).length > 0`이라, 아무 옵션도 설정되지 않은 엔트리는
 * §8④·소유자 분리 블록이 **아예 렌더되지 않는다**.
 *
 * 이 상태로 「라디오가 없다」를 단언하면 **접혀 있어서** 통과하는 것이지 게이트를 잰 게 아니다.
 * ⇒ 렌더 직후 **항상 펼쳐** 놓고, 그 위에서 게이트를 잰다.
 */
function renderCard(patch: Partial<PropertyEntry> = {}, props: Record<string, unknown> = {}) {
  const onUpdate = vi.fn();
  const r = render(
    <PropertyCardEditor
      property={entry(patch)}
      isCorporate={false}
      capMode="none"
      onUpdate={onUpdate}
      {...props}
    />,
  );
  const expander = r.container.querySelector<HTMLButtonElement>('button[aria-expanded="false"]');
  if (expander) fireEvent.click(expander);
  return { ...r, onUpdate };
}

/** ToggleCard 의 Switch — 제목이 `aria-label`이다 */
function switchByTitle(title: RegExp) {
  return screen.getByRole("switch", { name: title });
}

describe("[AT-PCE] §1 1세대 1주택 의제 유형 — §8④ 4값과 조특법 2값이 «값으로» 제공된다", () => {
  it("[AT-PCE-01] 여섯 유형이 전부 있다 (라벨이 아니라 value)", () => {
    const { container } = renderCard({ section8para4Type: "temporary_two_house" });
    expect(radioValues(container, S84)).toEqual([
      "temporary_two_house",
      "inherited_house",
      "regional_low_price",
      "appurtenant_land_only",
      "population_decline_71_2",
      "unsold_98_9",
    ]);
  });

  it("[AT-PCE-02] 선택 상태도 값으로 확인한다 (배경색·ring 클래스가 아니라)", () => {
    const { container } = renderCard({ section8para4Type: "inherited_house" });
    expect(checkedRadioValue(container, S84)).toBe("inherited_house");
  });

  it("[AT-PCE-03] 토글을 켜면 §8④2호(일시적 2주택)로 연다", () => {
    const { onUpdate } = renderCard();
    fireEvent.click(switchByTitle(/1세대 1주택 의제/));
    expect(onUpdate).toHaveBeenCalledWith({ section8para4Type: "temporary_two_house" });
  });

  it("[AT-PCE-04] 토글을 끄면 하위 날짜·지분 입력도 함께 지운다 (stale 방지)", () => {
    const { onUpdate } = renderCard({
      section8para4Type: "inherited_house",
      inheritanceOpenDate: "2024-01-01",
      inheritanceShareRatio: "30",
    });
    fireEvent.click(switchByTitle(/1세대 1주택 의제/));
    expect(onUpdate).toHaveBeenCalledWith({
      section8para4Type: "none",
      newHouseAcquisitionDate: "",
      inheritanceOpenDate: "",
      inheritanceShareRatio: "",
      regionalLowPriceMetroArea: "",
      specialActAcquisitionDate: "",
      specialActAcquisitionPrice: "",
      specialActAcquisitionStdPrice: "",
      specialActRegion: "",
      specialActDeclared: false,
    });
  });
});

describe("[AT-PCE] §2 지방 저가주택(§8④4호) — 수도권은 소재 군(령 §4의2③2호 라목)을 고른다", () => {
  /**
   * 시행령 §4의2③2호 라목(2023 귀속~) — 서울 외 수도권 중 칙 §4의6 지역(연천·강화·옹진, 2025.3.21.~ 가평)도
   * 지방 저가주택이다. 예전 화면은 수도권이면 선택지를 잠가 이 4개 군 보유자가 의제를 받을 수 없었다.
   * 요건(연도·공시가격·소재 군)은 ⑧ `validateSection8para4Requirements`·Zod가 판정한다 — 여기는 «고를 수 있는가»와 값 축.
   */
  const AREA = "regional-metro-area-";

  it("[AT-PCE-10] 수도권이어도 regional_low_price 를 고를 수 있다", () => {
    const { container } = renderCard({ section8para4Type: "temporary_two_house", location: "metro" });
    const enabled = Array.from(
      container.querySelectorAll<HTMLInputElement>(`input[type="radio"][name^="${S84}"]`),
    )
      .filter((el) => !el.disabled)
      .map((el) => el.value);
    expect(enabled).toEqual(["temporary_two_house", "inherited_house", "regional_low_price", "appurtenant_land_only", "population_decline_71_2", "unsold_98_9"]);
  });

  it("[AT-PCE-11] 수도권 + 지방 저가주택이면 소재 군 두 값이 «값으로» 제공된다", () => {
    const { container } = renderCard({ section8para4Type: "regional_low_price", location: "metro" });
    expect(radioValues(container, AREA)).toEqual(["yeoncheon_ganghwa_ongjin", "gapyeong"]);
    expect(checkedRadioValue(container, AREA)).toBeUndefined();
  });

  it("[AT-PCE-12] 고른 소재 군이 그 값으로 저장된다", () => {
    const { container, onUpdate } = renderCard({ section8para4Type: "regional_low_price", location: "metro" });
    const gapyeong = container.querySelector<HTMLInputElement>(`input[type="radio"][name^="${AREA}"][value="gapyeong"]`);
    fireEvent.click(gapyeong!);
    expect(onUpdate).toHaveBeenCalledWith({ regionalLowPriceMetroArea: "gapyeong" });
  });

  it("[AT-PCE-13] 〔역방향〕 수도권 밖이면 소재 군 칸이 없다", () => {
    const { container } = renderCard({ section8para4Type: "regional_low_price", location: "non_metro" });
    expect(radioValues(container, AREA)).toEqual([]);
  });

  it("[AT-PCE-14] 〔역방향〕 다른 유형이면 수도권이어도 소재 군 칸이 없다", () => {
    const { container } = renderCard({ section8para4Type: "temporary_two_house", location: "metro" });
    expect(radioValues(container, AREA)).toEqual([]);
  });
});

describe("[AT-PCE] §3 §8④ 블록 자체의 노출 게이트", () => {
  it("[AT-PCE-20] 법인은 의제 대상이 아니다 — 블록이 없다", () => {
    const { container } = renderCard({ section8para4Type: "temporary_two_house" }, { isCorporate: true });
    expect(radioValues(container, S84)).toEqual([]);
  });

  it("[AT-PCE-21] 합산배제를 신청한 주택도 블록이 없다", () => {
    const { container } = renderCard({
      section8para4Type: "temporary_two_house",
      exclusionType: "existing_rental",
    });
    expect(radioValues(container, S84)).toEqual([]);
  });

  it("[AT-PCE-22] 〔역방향〕 개인 + 합산배제 미신청이면 있다", () => {
    const { container } = renderCard({ section8para4Type: "temporary_two_house" });
    expect(radioValues(container, S84).length).toBe(6);
  });
});

describe("[AT-PCE] §4 §8④1호 소유 부분 — 토지/건물", () => {
  it("[AT-PCE-30] 분리 토글 OFF면 라디오가 없다", () => {
    const { container } = renderCard();
    expect(radioValues(container, PART)).toEqual([]);
  });

  it("[AT-PCE-31] ON이면 land·building 두 값이 나온다", () => {
    const { container } = renderCard({ appurtenantSplitEnabled: true });
    expect(radioValues(container, PART)).toEqual(["land", "building"]);
  });

  it("[AT-PCE-32] 기본 선택은 land — 미설정이어도 안분 방향이 정해진다", () => {
    const { container } = renderCard({ appurtenantSplitEnabled: true, appurtenantOwnedPart: "" });
    expect(checkedRadioValue(container, PART)).toBe("land");
  });

  it("[AT-PCE-33] building 을 고르면 그 값이 선택 상태로 반영된다", () => {
    const { container } = renderCard({
      appurtenantSplitEnabled: true,
      appurtenantOwnedPart: "building",
    });
    expect(checkedRadioValue(container, PART)).toBe("building");
  });
});

describe("[AT-PCE] §4 세율 적용 주택 수 제외(령 §4의3③3호 다목·바목) — 값 축", () => {
  const RC = "rate-count-";
  const switchOf = (title: RegExp) => screen.getByRole("switch", { name: title });

  it("[AT-PCE-30] 켜면 소형 신축으로 시작 · 5개 유형이 «값으로» 제공된다", () => {
    const { onUpdate } = renderCard();
    fireEvent.click(switchOf(/세율 적용 주택 수 제외/));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ rateCountExclusionType: "small_new_build", rateCountDeclared: false }));
    cleanup();
    const { container } = renderCard({ rateCountExclusionType: "small_new_build" });
    expect(radioValues(container, RC)).toEqual(["small_new_build", "unsold_after_completion", "population_decline", "population_interest", "unlicensed_land"]);
    expect(checkedRadioValue(container, RC)).toBe("small_new_build");
  });

  it("[AT-PCE-31] 유형을 바꾸면 요건 칸을 함께 비운다 (stale 방지)", () => {
    const { container, onUpdate } = renderCard({ rateCountExclusionType: "small_new_build", rateCountAcquisitionPrice: "500,000,000", rateCountDeclared: true });
    fireEvent.click(container.querySelector<HTMLInputElement>(`input[type="radio"][name^="${RC}"][value="population_decline"]`)!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ rateCountExclusionType: "population_decline", rateCountAcquisitionPrice: "", rateCountDeclared: false }));
  });

  it("[AT-PCE-32] 법인에게도 보인다 · 합산배제 신청 주택에는 없다", () => {
    const corp = renderCard({ rateCountExclusionType: "unlicensed_land" }, { isCorporate: true });
    expect(radioValues(corp.container, RC)).toHaveLength(5);
    cleanup();
    const excl = renderCard({ rateCountExclusionType: "unlicensed_land", exclusionType: "employee_housing" });
    expect(radioValues(excl.container, RC)).toEqual([]);
  });
});
