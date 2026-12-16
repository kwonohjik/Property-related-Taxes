// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 anchor — 집행기준 104의3-168의12-2~4 주택부속토지 「주택의 범위」 안내 (입력 칸 없음 · 2026-12-15)
 *
 * 소득세법 §104의3①5호는 「지방세법」 §106②에 따른 주택부속토지를 가리킨다. 그래서 주택의 범위는 영 §154③(비과세 — 연면적이 적거나 같으면 제외)이 아니라
 * §106②(1구 = 주거용 50% 이상 · 1동 = 주거용 부분만 · 2호의2 = 무허가 50% 이상이면 건물 전체 비주택)로 갈린다. 이 안내가 사라지면
 * 무허가·겸용 건물의 정착면적을 어떻게 넣어야 하는지 화면에 아무 말도 남지 않는다. 계산기가 구분을 판정하지 않는다는 점도 함께 고정한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { HousingLandDetailSection } from "@/components/calc/transfer/nbl/HousingLandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const text = () => {
  const { container } = render(<HousingLandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
  return container.textContent ?? "";
};

describe("주택부속토지 주택의 범위 안내 (집행기준 104의3-168의12-2~4)", () => {
  it("주택의 근거가 「지방세법」 §106②임을 밝힌다", () => {
    expect(text()).toContain("「소득세법」 §104의3①5호가 가리키는 「지방세법」 §106②");
  });

  it("무허가 주택은 포함·컨테이너는 제외를 알린다 (-2)", () => {
    expect(text()).toContain("무허가 주택은 주택에 포함하고 컨테이너는 주택이 아닙니다");
  });

  it("1동은 주거용 부분만·1구는 50% 이상이면 전체를 주택으로 본다 (-3)", () => {
    const t = text();
    expect(t).toContain("1동의 건물이 주거와 주거 외의 용도로 쓰이면 주거용으로 쓰는 부분만 주택");
    expect(t).toContain("주거용 면적이 전체의 50% 이상일 때 건물 전체를 주택으로 봅니다");
  });

  it("1구는 점유의 독립성·합숙소 방 1개·다가구 침실·부엌·출입문 독립을 알린다 (-4)", () => {
    const t = text();
    expect(t).toContain("소유가 아니라 점유의 독립성");
    expect(t).toContain("합숙소·기숙사는 방 1개가 1구");
    expect(t).toContain("침실·부엌·출입문이 독립되어야 1구");
  });

  it("무허가 50% 이상이면 건물 전체 비주택(§106②2호의2)이고 양도세 적용은 확인 필요라고 알린다", () => {
    const t = text();
    expect(t).toContain("§106②2호의2(2022.1.1. 시행)");
    expect(t).toContain("종합합산 토지");
    expect(t).toContain("그대로 적용되는지는 확인 필요입니다");
  });

  it("이 토지 카드가 구분을 판정하지 않는다는 점과 겸용주택은 «건물의 구분» 칸으로 가라는 점을 알린다(PR-B — 겸용 자산에 1동/1구 칸이 생겼다)", () => {
    const t = text();
    expect(t).toContain("토지 자산으로 입력하는 이 카드는 위 구분을 판정하지 않습니다");
    expect(t).toContain("「겸용주택」 자산의 「건물의 구분」 칸에서 1동·1구를 고르고");
    expect(t).not.toContain("이 계산기는 위 구분을 판정하지 않습니다");
  });
});
