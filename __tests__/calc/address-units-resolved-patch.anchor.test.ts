/**
 * anchor — 주소 검색이 세대(동·호) 있음/없음을 판정하면 PHD 패널 주택 종류 라디오도 함께 정한다 (2026-12-22 교재 서현동 아파트 사례)
 *
 * 라디오는 표시 축이다 — 요청 본문에 싣지 않는다(`buildTransferTaxRequestBody` 동일 실측, 세액 무관). 여기서는 patch 모양만 고정한다.
 * 배선(`AssetSectionBasic`의 `onUnitsResolved`)은 아래 소스 단언으로 묶는다.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import { addressUnitsResolvedPatch } from "@/lib/calc/phd-housing-term";

describe("addressUnitsResolvedPatch", () => {
  it("세대 있음 → 동·호 게이트 켬 + 공동주택", () => {
    expect(addressUnitsResolvedPatch(true)).toEqual({ hasAddressUnits: true, phdHousingType: "apartment" });
  });
  it("세대 없음(개별주택·조회 실패) → 게이트 끔 + 단독·다가구(기본값)", () => {
    expect(addressUnitsResolvedPatch(false)).toEqual({ hasAddressUnits: false, phdHousingType: "individual" });
  });
  it("배선 — 자산 기본정보의 주소 검색이 이 patch를 쓴다", () => {
    const src = fs.readFileSync("components/calc/transfer/asset-sections/AssetSectionBasic.tsx", "utf8");
    expect(src).toContain("onUnitsResolved={(hasUnits) => onChange(addressUnitsResolvedPatch(hasUnits))}");
  });
});
