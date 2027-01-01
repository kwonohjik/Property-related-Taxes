/**
 * anchor: 수입금액비율 «필지별 계산» UI 도입 전후 — 필지별 토글이 **꺼진** 입력의 마크업은 도입 전(HEAD 7e4d1ff6e) 바이트와 같다.
 *
 * 해시는 UI(⑤) 변경 **전** 코드에서 떴다(NblSectionContainer · transferDate 2024-05-01 · `makeDefaultAsset(0)` + `assetId: "asset-fixed-0"` · 같은 입력 두 번 렌더 동일).
 *  - 업종 있는 3건(주차장·도소매·영위 기간 ON)은 토글 카드(`nbl-revenue-parcel-toggle`)가 새로 생긴다 — 그 한 노드를 떼고 비교한다(떼고 남은 마크업 = 도입 전).
 *  - 업종 없는 2건은 토글이 노출되지 않으므로(적용 술어 거짓) 떼지 않고 그대로 같아야 한다.
 * 2026-12-16 재생성: 무조건 사업용 «공익사업으로 협의매수·수용» 토글 제목·설명 변경(집행기준 104의3-168의14-35·36)으로 모든 케이스가 같은 +212자 — 그 파일만 되돌리면 종전 해시와 일치함을 확인했다.
 * 2027-01-01 재생성: 재산세 분류 칸의 혼재 고지서 안내 문구 변경(「허가·사용승인 미이행 건축물」 토글 안내)으로 모든 케이스가 같은 +27자 — 그 문구만 되돌리면 종전 해시와 일치함을 확인했다.
 * 도입 전 값과 계획 단계(master 기준) 실측값은 앞 3건이 일치했다. 4번째(다필지 ON · 업종 없음)는 계획 단계 입력을 재현하지 못해(정확한 필지 값 미상) 같은 뜻의 두 입력을 새로 떴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { createHash } from "node:crypto";
import { NblSectionContainer } from "@/components/calc/transfer/nbl/NblSectionContainer";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

function land(o: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(0),
    assetId: "asset-fixed-0",
    assetKind: "land",
    isNonBusinessLand: true,
    nblUseDetailedJudgment: true,
    acquisitionDate: "2015-03-01",
    addressJibun: "서울 강남구 테스트동 1-1",
    acquisitionArea: "1000",
    ...o,
  } as AssetForm;
}

/** `useId`·Base UI id(`_r_N_`)는 렌더 순서의 전역 카운터 — 처음 등장한 순서대로 다시 매긴다(기존 baseline 테스트와 같다). */
function normalizeIds(html: string): string {
  const seen = new Map<string, string>();
  return html.replace(/_r_[0-9a-z]+_/g, (m) => {
    if (!seen.has(m)) seen.set(m, `_r_${seen.size}_`);
    return seen.get(m) as string;
  });
}

function markup(a: AssetForm): string {
  const { container, unmount } = render(<NblSectionContainer asset={a} onAssetChange={() => {}} transferDate="2024-05-01" />);
  container.querySelector('[data-testid="nbl-revenue-parcel-toggle"]')?.remove();
  const html = normalizeIds(container.innerHTML);
  unmount();
  return html;
}

const digest = (html: string) => ({ length: html.length, sha256: createHash("sha256").update(html).digest("hex") });

const base = { nblLandType: "other_land", nblZoneType: "commercial" } as const;
const parcel = (id: string, landArea: string, acquisitionDate: string, hasBuilding: boolean, buildingFootprintArea: string) => ({ id, landArea, acquisitionDate, hasBuilding, buildingFootprintArea });
const revenueRows = ["p1", "p2"].map((id, i) => ({ id, landArea: i === 0 ? "600" : "400", currentRevenue: "", currentLandValue: "", priorRevenue: "", priorLandValue: "" }));

const CASES: Record<string, { asset: AssetForm; expected: { length: number; sha256: string } }> = {
  "업종=주차장 · 필지별 OFF": {
    asset: land({ ...base, nblRevenueBusinessType: "parking_operation" }),
    expected: { length: 88696, sha256: "c08b0034b19f4eb1157b2151ed522b78b7e1689194e335b2f031d79e3c38464f" },
  },
  "업종=도소매 · 필지별 OFF": {
    asset: land({ ...base, nblRevenueBusinessType: "wholesale_retail" }),
    expected: { length: 91450, sha256: "685f12d351873c6ca4e91bce2908388eb3baa0514e82d56ec8f7c0bbc67ab9a4" },
  },
  "업종=주차장 + 영위 기간 ON · 필지별 OFF": {
    asset: land({ ...base, nblRevenueBusinessType: "parking_operation", nblRevenuePeriodOn: true }),
    expected: { length: 111069, sha256: "7921883391fb006eff8c955ef089d664807a38b2685ca060211e70d3422242db" },
  },
  "업종 없음 · 필지별 ON 2필지(토글 비노출)": {
    asset: land({ ...base, nblRevenuePerParcel: true, nblRevenueParcels: revenueRows }),
    expected: { length: 70665, sha256: "d09334b2dc63a1f2fd0ef52b032880e68e312f3e69d286d4507cec3cbd12d06a" },
  },
  "업종 없음 · §168의11⑤ 연접 다필지 2필지": {
    asset: land({ ...base, nblOtherUseParcels: true, nblOtherParcels: [parcel("p1", "600", "2015-03-01", true, "100"), parcel("p2", "400", "2016-03-01", false, "")] }),
    expected: { length: 76338, sha256: "ea8edfa7f84156665a64c9684873b0c511ef346e9bbd23ac517623783b5c8789" },
  },
};

describe("수입금액비율 필지별 계산 UI — 토글 OFF 마크업 불변(도입 전 해시)", () => {
  for (const [name, c] of Object.entries(CASES)) {
    it(`${name}: 도입 전 마크업과 동일`, () => {
      const html = markup(c.asset);
      expect(digest(html)).toEqual(c.expected);
      expect(markup(c.asset)).toBe(html); // 같은 입력 두 번 렌더 동일(비결정 요소 없음)
    });
  }
});
