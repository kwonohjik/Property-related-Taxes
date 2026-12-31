/**
 * E2E: 별지 제9호서식 부표 4(갑)(을) 사용처 소명 입력 — 교재 「서식의 작성」 예제 3 (상속개시일 2026.12.31.)
 * 유가증권 처분일은 상속개시일 당일이 「상속개시일 전」이 아니어서 12.30.으로 넣는다.
 */
import { test, expect, type Locator } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function fillDate(scope: Locator, iso: string) {
  const [y, m, d] = iso.split("-");
  await scope.getByLabel("연도").fill(y);
  await scope.getByLabel("월", { exact: true }).fill(String(Number(m)));
  await scope.getByLabel("일", { exact: true }).fill(String(Number(d)));
}

type Use = [purpose: string, date: string, amount: string, evidence: string, payee: string];
const ESTATE_ROWS: [name: string, date: string, amount: string, use?: Use][] = [
  ["고양시", "2026-09-06", "180000000", ["전세금상환", "2026-09-06", "150000000", "임대차계약서", "정"]],
  ["인천시", "2026-05-10", "140000000", ["양도세납부", "2026-07-31", "10000000", "납부영수증", "종로세무서장"]],
  ["서울시", "2026-01-10", "70000000", ["부채상환", "2026-01-10", "20000000", "상환내역서", "A은행"]],
  ["서울시 계약금", "2025-10-10", "10000000"],
  ["서울시 중도금", "2025-12-10", "80000000"],
];

test("B4U-1: 교재 예제 3 — 사용처를 입력하면 부표 4(갑)(을)이 채워진다", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/calc/inheritance-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "12", day: "31" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();

  const dialog = page.getByTestId("presumed-edit-dialog");
  const close = async () => {
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();
  };

  // 01 현금·예금·유가증권 — 예금 순인출액은 합계 칸, 주식 처분은 명세
  await page.getByRole("button", { name: /\+ 현금/ }).click();
  await dialog.getByTestId("presumed-row-add").click();
  await dialog.getByLabel("1번째 행 재산명").fill("XX증권 XXX-XXXXX-X");
  await fillDate(dialog.getByTestId("presumed-row-date-0"), "2026-12-30");
  await dialog.getByTestId("presumed-row-amount-0").fill("60000000");
  await dialog.locator("label", { hasText: /^1년 이내$/ }).locator("..").locator("input").fill("120000000");
  await dialog.getByTestId("presumed-lump-detail").locator("summary").click();
  await dialog.getByTestId("presumed-lump-name").fill("XX은행 XXX-XXXXX-X");
  await fillDate(dialog.getByTestId("presumed-lump-date"), "2026-12-31");
  await close();

  // 02 부동산
  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  await expect(dialog.getByTestId("presumed-row-add")).toBeFocused();
  for (const [i, [name, date, amount, use]] of ESTATE_ROWS.entries()) {
    await dialog.getByTestId("presumed-row-add").click();
    await dialog.getByLabel(`${i + 1}번째 행 재산명`).fill(name);
    await fillDate(dialog.getByTestId(`presumed-row-date-${i}`), date);
    await dialog.getByTestId(`presumed-row-amount-${i}`).fill(amount);
    if (!use) continue;
    const [purpose, useDate, useAmount, evidence, payee] = use;
    const id = `presumed-row-uses-${i}`;
    await dialog.getByTestId(`presumed-row-uses-toggle-${i}`).click();
    await dialog.getByTestId(`${id}-add`).click();
    await fillDate(dialog.getByTestId(`${id}-use-0`), useDate);
    await fillAndVerify(dialog.getByTestId(`${id}-use-0-amount`), useAmount);
    await dialog.getByTestId(`${id}-use-0-purpose`).fill(purpose);
    await dialog.getByTestId(`${id}-use-0-evidence`).fill(evidence);
    await dialog.getByTestId(`${id}-use-0-payeeName`).fill(payee);
    await dialog.getByTestId(`${id}-use-0-payeeId`).fill("XXXXX");
    await dialog.getByTestId(`${id}-use-0-payeeRelation`).fill("무관계");
    await expect(dialog.getByTestId(`presumed-row-verified-${i}`)).toBeDisabled();
    if (process.env.SHOT && i === 0) await page.screenshot({ path: `${process.env.SHOT}/edit.png` });
    await dialog.getByTestId(`presumed-row-uses-toggle-${i}`).click();
  }
  await expect(dialog).toContainText("추정상속재산 가산 = 132,000,000");
  await close();
  await nextSteps(page, 3);

  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);

  await page.getByTestId("bp4-toggle").getByRole("button").click();
  await expect(page.getByTestId("bp4-total")).toContainText("132,000,000");
  await expect(page.getByTestId("bp4-gap-02")).toContainText("78,000,000");
  await expect(page.getByTestId("bp4-eul-asset-0")).toContainText("XX은행");
  await expect(page.getByTestId("bp4-eul-asset-2")).toContainText("임대차계약서");
  await expect(page.getByTestId("bp4-eul-asset-4")).toContainText("50,000,000");
  if (process.env.SHOT) {
    await page.getByTestId("bp4-gap").screenshot({ path: `${process.env.SHOT}/gap.png` });
    await page.getByTestId("bp4-eul").screenshot({ path: `${process.env.SHOT}/eul.png` });
    const download = page.waitForEvent("download");
    await expect(page.getByTestId("bp4-pdf-btn")).toHaveText("📄 부표4 PDF", { timeout: 60_000 });
    await page.getByTestId("bp4-pdf-btn").click();
    await (await download).saveAs(`${process.env.SHOT}/bp4.pdf`);
  }
});
