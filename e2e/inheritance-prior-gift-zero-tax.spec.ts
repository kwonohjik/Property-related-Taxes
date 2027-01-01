/**
 * E2E: 상속세 사전증여 — 직접 넣은 기납부 증여세 0원 유지 (2026-12-29)
 *
 * §54 재해손실공제로 증여세가 0원인 회차: 세액 칸에 0을 넣고 다른 사전증여를 더해도 0이 남는다.
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, closePriorGiftModal, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("PGZ-1: 직접 넣은 0원은 다른 사전증여를 더해도 그대로이고 요청에 0으로 실린다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "1" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "400", unitPrice: "10000000" });
  await nextSteps(page, 2);

  const dialog = page.getByTestId("prior-gift-edit-dialog");
  const taxField = dialog.getByLabel(/^기납부 증여세 \(자동/);
  const addGift = async (year: string, amount: string) => {
    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    await expect(dialog).toBeVisible();
    await fillDateAndVerify(page, { year, month: "1", day: "1" }, { scope: dialog });
    await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
    await dialog.locator('input[placeholder="금액 입력"]').nth(0).fill(amount);
  };

  await addGift("2021", "200000000");
  await expect(taxField).toHaveValue("20,000,000");
  // 값이 있는 금액 칸 — 먼저 클릭해 전체 선택이 끝난 뒤 입력한다(바로 fill하면 포커스 때 콤마가 빠지며 선택이 풀려 뒤에 붙는다)
  await taxField.click();
  await expect(taxField).toHaveValue("20000000");
  await taxField.press("ControlOrMeta+a");
  await taxField.fill("0");
  await taxField.blur();
  await expect(taxField).toHaveValue("0");
  await closePriorGiftModal(page);

  await addGift("2023", "100000000");
  await closePriorGiftModal(page);

  await page.getByTestId("prior-gift-table-row-0").click();
  await expect(taxField).toHaveValue("0");
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as { preGiftsWithin10Years: { giftDate: string; giftTaxPaid: number }[] };
  expect(body.preGiftsWithin10Years.find((g) => g.giftDate === "2021-01-01")?.giftTaxPaid).toBe(0);
});

test("PGZ-2: 세액 칸을 지우면 자동값이 다시 채워지고 요청에 실린다(Esc로 닫아도)", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "1" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "400", unitPrice: "10000000" });
  await nextSteps(page, 2);

  const dialog = page.getByTestId("prior-gift-edit-dialog");
  const taxField = dialog.getByLabel(/^기납부 증여세 \(자동/);
  const addGift = async (year: string, amount: string) => {
    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    await expect(dialog).toBeVisible();
    await fillDateAndVerify(page, { year, month: "1", day: "1" }, { scope: dialog });
    await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
    await dialog.locator('input[placeholder="금액 입력"]').nth(0).fill(amount);
  };

  await addGift("2021", "500000000");
  await expect(taxField).toHaveValue("80,000,000");
  const clear = async () => {
    await taxField.click();
    await expect(taxField).toHaveValue("80000000");
    await taxField.press("ControlOrMeta+a");
    await taxField.press("Backspace");
    await expect(taxField).toHaveValue("");
  };
  await clear();
  await taxField.press("Tab");
  await expect(taxField).toHaveValue("80,000,000");

  // 지운 채 칸 아래 토글을 바로 눌러도 한 번에 켜진다(벗어나며 안내문이 생겨도 클릭이 빗나가지 않는다)
  const timeBarred = dialog.getByRole("switch", { name: /부과제척기간 만료/ });
  await clear();
  // 벗어날 때 칸 아래가 밀리면 누르는 도중 토글이 자리를 옮겨 첫 클릭이 사라진다
  const top = async () => (await timeBarred.boundingBox())!.y;
  const before = await top();
  await timeBarred.focus();
  await expect(taxField).toHaveValue("80,000,000");
  expect(await top()).toBe(before);
  await clear();
  await timeBarred.click();
  await expect(timeBarred).toBeChecked();
  await expect(taxField).toHaveValue("80,000,000");
  await timeBarred.click();
  await expect(timeBarred).not.toBeChecked();

  // 칸에 커서를 둔 채 Esc — 다시 열어도, 계산 요청에도 자동값
  await clear();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByTestId("prior-gift-table-row-0").click();
  await expect(taxField).toHaveValue("80,000,000");
  await closePriorGiftModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as { preGiftsWithin10Years: { giftTaxPaid: number }[] };
  expect(body.preGiftsWithin10Years[0].giftTaxPaid).toBe(80_000_000);
});
