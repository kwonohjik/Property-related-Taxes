/**
 * standard-price-legacy-pnu-note.spec.ts — 행정구역 개편 전 PNU로 조회된 공시지가의 화면 안내 (T-7)
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.2 화면 · §7 T-7
 *
 * 경로: 양도세 → 단순토지 → 환산취득가 → 취득일 1997-02-03 → 취득시 「공시가격 조회」(StandardPriceInput · useStandardPriceLookup)
 * 외부 API는 전부 mock(e2e/CLAUDE.md §5): 주소검색은 빈 결과(「입력한 주소 그대로 사용」),
 * `/api/address/standard-price`는 라우트가 옛 PNU로 찾았을 때의 응답(SPL-1과 같은 값)을 돌려준다.
 *
 * 실행: E2E_PORT=<포트> npx playwright test e2e/standard-price-legacy-pnu-note.spec.ts
 */
import { test, expect } from "@playwright/test";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { setupAddress } from "./_helpers/fill-address";

const JIBUN = "인천광역시 제물포구 내동 6-20";

test("개편 전 PNU로 채운 취득시 공시지가에 「개편 전 행정구역(…)」 안내가 붙는다", async ({ page }) => {
  test.setTimeout(120_000);
  const requested: string[] = [];
  await page.route("**/api/address/standard-price*", async (route) => {
    const url = new URL(route.request().url());
    const year = url.searchParams.get("year") ?? "";
    requested.push(year);
    const body =
      year === "1996"
        ? {
            pnu: "2812514000100060020", priceType: "land_price", price: 614000, year: "1996",
            announcedDate: "1996-06-29", ldCodeNm: "인천광역시 중구 내동", area: 314.1,
            message: "1996년 개별공시지가 (원/㎡)",
            legacyPnu: "2811013300100060020", legacyLdCodeNm: "인천광역시 중구 내동",
          }
        : {
            // 당해분 확인 조회(1997) — 공시일이 취득일보다 늦어 채우지 않는다
            pnu: "2812514000100060020", priceType: "land_price", price: 637000, year: "1997",
            announcedDate: "1997-06-30", ldCodeNm: "인천광역시 중구 내동",
            message: "1997년 개별공시지가 (원/㎡)",
            legacyPnu: "2811013300100060020", legacyLdCodeNm: "인천광역시 중구 내동",
          };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, undefined, { timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

  await page.getByTestId("transfer-date").getByLabel("연도").fill("2026");
  await page.getByTestId("transfer-date").getByLabel("월").fill("02");
  await page.getByTestId("transfer-date").getByLabel("일").fill("18");

  await expandAssetSection(page, 1);
  await setupAddress(page, undefined, JIBUN);
  await expandAssetSection(page, 2);
  await expandAssetSection(page, 3);

  await page.getByRole("button", { name: "단순토지" }).click();
  await page.getByText("독립 나대지", { exact: true }).click();
  await page.getByPlaceholder("면적 입력").first().fill("314.1");
  await page.getByRole("radio", { name: "매매", exact: true }).click();
  await page.getByRole("radio", { name: "환산취득가" }).click();
  await page.getByLabel("연도", { exact: true }).nth(2).fill("1997");
  await page.getByLabel("월", { exact: true }).nth(2).fill("02");
  await page.getByLabel("일", { exact: true }).nth(2).fill("03");

  // 취득시 블록의 조회 버튼 = 첫 번째(transfer-nbl-academy-land.spec.ts의 「공시지가 단가」 first()와 같은 순서)
  await page.getByRole("button", { name: "공시가격 조회" }).first().click();

  await expect(page.getByPlaceholder("공시지가 단가").first()).toHaveValue("614,000");
  await expect(page.getByText(/1996년 개별공시지가 \(원\/㎡\): 614,000 — 개편 전 행정구역\(인천광역시 중구 내동\)의 자료로 조회했습니다\./)).toBeVisible();
  expect(requested).toContain("1996");
});
