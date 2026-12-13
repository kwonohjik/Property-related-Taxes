import { test, expect } from "@playwright/test";

/**
 * E2E: §45의4 별지 제10호의4서식(본표·부표) 인쇄(A4) — 표가 잘리지 않아야 한다.
 * 인쇄에서는 가로 스크롤이 없다: `overflow-x-auto` 래퍼 안의 `min-w-[Npx]` 표가 A4 본문폭(≈660px)을
 * 넘으면 오른쪽 열이 잘린다. §45의3 서식에서 같은 결함을 고쳤다(PR #4282).
 */
test("[인쇄] A4 폭 — §45의4 서식 표가 잘리지 않는다(overflow 풀림·min-w 해제)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 718, height: 1000 });
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-business_opportunity").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill("2024");
  await giftDate.getByLabel("월").fill("12");
  await giftDate.getByLabel("일", { exact: true }).fill("31");
  for (const id of ["bo-provider-related", "bo-provision-method"]) {
    const sw = dialog.getByTestId(id).getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
  }
  await dialog.getByTestId("bo-division-profit").fill("1000000000");
  await dialog.getByTestId("bo-group-ratio").fill("40");
  await dialog.getByTestId("bo-donee-ratio").fill("40");
  await dialog.getByTestId("bo-corp-tax-computed").fill("200000000");
  await dialog.getByTestId("bo-corp-tax-credits").fill("0");
  await dialog.getByTestId("bo-corp-income").fill("2000000000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
  const form = page.getByTestId("bo104-section");
  await form.getByRole("button", { name: /펼치기/ }).click();
  await expect(form.getByTestId("bo104b-21")).toHaveText("900,000,000");

  await page.emulateMedia({ media: "print" });
  const report = await form.evaluate((root) =>
    [...root.querySelectorAll("table")].map((t) => {
      const wrap = t.parentElement as HTMLElement;
      return { label: t.getAttribute("aria-label") ?? "", wrapOverflowX: getComputedStyle(wrap).overflowX, tableW: t.scrollWidth, wrapW: wrap.clientWidth };
    }),
  );
  expect(report.length).toBeGreaterThan(5);
  for (const t of report) {
    expect(t.tableW, `${t.label}: 표 폭 ${t.tableW} > 래퍼 ${t.wrapW}`).toBeLessThanOrEqual(t.wrapW + 1);
    if (t.tableW > t.wrapW) expect(t.wrapOverflowX).toBe("visible");
  }
});
