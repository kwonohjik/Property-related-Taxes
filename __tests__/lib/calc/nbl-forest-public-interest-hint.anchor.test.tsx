// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 anchor — 집행기준 104의3-168의9-1·2 공익림 해당·비해당 안내 (입력 칸 없음 · 2026-12-14 사용자 결정)
 *
 * 공익림은 사용자가 켜는 토글 하나로만 판정한다(엔진은 지역을 판정하지 않는다). 영 §168의9①9호는 「군사기지 및 군사시설 보호구역」
 * (군사기지법 §2 6호 통제·제한보호구역)이라 대공방어협조구역(같은 법 §2 9호)은 아니고, 12호는 「홍수관리구역」(하천법 §12 — 하천구역 제외),
 * 13호는 「상수원보호구역」이라 하천구역·수질보전특별대책지역은 해당하지 않는다. 이 안내가 사라지면 해당하지 않는 지역 임야에 토글을 켜
 * 비사업용 임야가 사업용으로 뒤바뀔 수 있다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ForestDetailSection } from "@/components/calc/transfer/nbl/ForestDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const text = () => {
  const { container } = render(<ForestDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
  return container.textContent ?? "";
};

describe("공익림 토글 안내 (집행기준 104의3-168의9-1·2)", () => {
  it("해당하는 호(1·3~14호)를 열거한다", () => {
    const t = text();
    for (const s of ["1호 — 산림보호구역", "3호 — 사찰림·동유림", "5호 — 도시공원", "6호 — 문화유산·자연유산 보호구역",
      "8호 — 개발제한구역", "9호 — 군사기지 및 군사시설 보호구역", "12호 — 홍수관리구역", "13호 — 상수원보호구역", "14호 — 그 밖에 재정경제부령"]) {
      expect(t).toContain(s);
    }
  });

  it("해당하지 않는 3종(대공방어협조구역·하천구역·수질보전특별대책지역)을 알린다", () => {
    const t = text();
    expect(t).toContain("해당하지 않습니다");
    for (const s of ["대공방어협조구역", "하천구역", "수질보전특별대책지역"]) expect(t).toContain(s);
  });

  it("해당하는데 칸을 켜지 않으면 비사업용으로 계산된다는 결과를 알린다", () => {
    expect(text()).toContain("이 칸을 켜지 않으면, 재촌 요건을 채우지 못한 임야는 비사업용 토지로 계산됩니다");
  });

  it("엔진이 지역을 판정하지 않는다는 점을 토글 설명에 남긴다", () => {
    expect(text()).toContain("이 계산기는 지역을 판정하지 않으니");
  });
});
