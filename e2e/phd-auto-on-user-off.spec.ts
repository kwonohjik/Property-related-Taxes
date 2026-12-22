/**
 * §164⑦ 3-시점 토글 자동 켜짐 — 끈 값이 단계 이동·새로고침 뒤에도 유지(Q-1 a) · 공동주택은 켜지 않음(Q-2 a) (AO-1·AO-2)
 *
 * 계획서: docs/00-pm/phd-auto-on-user-off.plan.md (§1.2 E2E probe 표 반전)
 * 짝 anchor(vitest): __tests__/calc/phd-auto-on-user-off.anchor.test.tsx
 *
 * 수정 전 실측: 끈 뒤 「보유 상황」→「이전」 복귀·새로고침에서 스위치·저장값이 다시 true(단독·공동 모두).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/phd-auto-on-user-off.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { PHD_APARTMENT_TOGGLE_HINT } from "../lib/calc/phd-housing-term";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

function formOf(over: Record<string, unknown>) {
  return {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets: [
      {
        ...makeDefaultAsset(1),
        assetId: "ao1",
        addressJibun: "서울특별시 테스트구 1",
        assetKind: "housing",
        acquisitionCause: "purchase",
        acquisitionDate: "2003-01-10",
        actualSalePrice: "1000000000",
        useEstimatedAcquisition: true,
        ...over,
      },
    ],
    transferDate: "2026-03-01",
    filingDate: "2026-05-31",
    contractTotalPrice: "1000000000",
    householdHousingCount: "1",
    isOneHousehold: true,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    isUnregistered: false,
  };
}

async function waitHydrated(page: Page) {
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

async function seed(page: Page, formData: Record<string, unknown>) {
  // 시드 직후 첫 로드의 지연 persist 가 시드를 덮는 경합 대비 — 자산 id로 확인하고 재시도
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await waitHydrated(page);
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === "ao1") break;
  }
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const phdSwitch = (page: Page) => page.getByRole("switch", { name: /미공시 \(§164/ });
const storedFlag = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.usePreHousingDisclosure);

/** 「보유 상황」으로 갔다가 「이전」으로 돌아와 ③ 취득을 다시 펼친다 — 자산 카드가 다시 마운트된다. */
async function roundTrip(page: Page) {
  await page.getByRole("button", { name: "보유 상황", exact: true }).first().click();
  await expect(page.getByRole("button", { name: /^이전/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /^이전/ }).first().click();
  await expandAssetSection(page, 3);
}

test.describe("§164⑦ 3-시점 토글 자동 켜짐", () => {
  test("AO-1 단독 2003: 자동 켜짐(긍정 짝) → 끔 → 단계 왕복·새로고침 뒤에도 꺼진 채 (수정 전: 다시 켜짐)", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, formOf({}));
    await expandAssetSection(page, 3);
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "true");
    await phdSwitch(page).click();
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => storedFlag(page)).toBe(false);

    await roundTrip(page);
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "false");
    expect(await storedFlag(page)).toBe(false);

    await page.reload();
    await waitHydrated(page);
    await expandAssetSection(page, 3);
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "false");
    expect(await storedFlag(page)).toBe(false);
  });

  test("AO-2 공동주택(동·호) 2003: 처음부터 꺼짐 + 안내 → 사용자가 켜면 단계 왕복 뒤에도 켜진 채", async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, formOf({ phdHousingType: "apartment", addressDong: "101", addressHo: "1001" }));
    await expandAssetSection(page, 3);
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText(PHD_APARTMENT_TOGGLE_HINT)).toBeVisible();
    expect(await storedFlag(page)).toBe(false);

    await phdSwitch(page).click();
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "true");
    await roundTrip(page);
    await expect(phdSwitch(page)).toHaveAttribute("aria-checked", "true");
  });
});
