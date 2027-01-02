/**
 * 양도세 계산기 — sessionStorage(`transfer-tax-wizard`)로 폼을 넣고 「보유 상황」 단계로 간다.
 *
 * 라이브 주소검색(Vworld) 없이 명부 행을 만든다(`transfer-house-editor-address.spec.ts`와 같은 방식).
 * 조특법 주택 수 제외 행 ⑥ spec 4개가 공유한다(`transfer-calc-count-exclusion-row-link.plan.md`).
 */
import type { Page } from "@playwright/test";
import { makeDefaultAsset } from "../../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./residence-direct";
import { seedWithDeclaredRoster } from "./roster-for-declared-count";

export const otherHouse = (id: string, acquisitionDate: string, over: Record<string, unknown> = {}) => ({
  id,
  region: "non_capital",
  // 결정 #43 — 신규 주택으로 도출될 수 있는 행은 취득 경위를 답해야 계산이 진행된다(⑧). 시드는 일반 취득으로 둔다.
  acquisitionOrigin: "general",
  acquisitionDate,
  officialPrice: "150000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: false,
  isOfficetel: false,
  isUnsoldHousing: false,
  ...over,
});

export async function gotoTransferHoldingsStep(
  page: Page,
  opts: {
    houses: Record<string, unknown>[];
    assetOver?: Record<string, unknown>;
    formOver?: Record<string, unknown>;
  },
) {
  const seed = {
    state: {
      formData: {
        assets: [
          {
            ...makeDefaultAsset(1), ...DIRECT_RESIDENCE,
            addressJibun: "강원특별자치도 춘천시 테스트동 1",
            regionCode: "5111010100",
            assetKind: "housing",
            acquisitionCause: "purchase",
            acquisitionDate: "2015-01-01",
            actualSalePrice: "900000000",
            fixedAcquisitionPrice: "300000000",
            noResidenceDeclared: true, // 2028.1.1. 이후 양도는 거주 0이면 「거주한 적 없음」을 밝혀야 계산된다
            ...opts.assetOver,
          },
        ],
        transferDate: "2024-06-01",
        contractTotalPrice: "900000000",
        householdHousingCount: String(1 + opts.houses.length),
        // 명부 필수화(PR-1) — 0행이면 「없음」 확정이 없는 한 ⑧이 차단한다.
        householdNoOtherHousesConfirmed: opts.houses.length === 0,
        // 명부 필수화(PR-D) — 이 헬퍼는 분양권·입주권 목록을 만들지 않으므로 기본 확정한다.
        // `opts.formOver`에서 `presaleRights`를 채우는 호출부는 거기서 함께 override한다.
        householdNoPresaleRightsConfirmed: true,
        isOneHousehold: true,
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
        houses: opts.houses,
        ...opts.formOver,
      },
      pendingMigration: false,
    },
    version: 0,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seedWithDeclaredRoster(seed));
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.getByRole("button", { name: "보유 상황" }).first().click();
}
