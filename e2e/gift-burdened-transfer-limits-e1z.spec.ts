/**
 * E2E: 부담부증여 양도소득세 — E-1 한계(e1z) 입력이 요청 본문에 실린다 (계획서 §9.3 E-1 행)
 *
 * 헬퍼·선택자 정책은 `gift-burdened-transfer.spec.ts`와 같다(`_helpers/gift-burdened-transfer.ts`).
 * 양도세 API는 route intercept로 모킹하고 요청 본문을 본다 — 세액 도달은 route anchor가 고정한다
 * (`__tests__/api/gift-burdened-one-house-limits-e1z.route.anchor.test.ts`).
 */
import { test, expect } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import {
  addApartmentWithDebt,
  chooseActualAcquisition,
  enableBurdenedTransferToggle,
  fillApartmentTransferInfo,
  setupTransferApiMock,
} from "./_helpers/gift-burdened-transfer";

type Page = Parameters<typeof fillDateAndVerify>[0];

async function goToGiftAssets(page: Page, giftDate: { year: string; month: string; day: string }) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, giftDate);
  await page.locator("select").first().selectOption({ index: 1 });
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function calculateAndCapture(page: Page, mock: Awaited<ReturnType<typeof setupTransferApiMock>>) {
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  const transferResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  await transferResponse;
  expect(mock.bodies.length, "양도세 API 호출").toBeGreaterThan(0);
  return mock.bodies[0];
}

/** 토지 추가 + 채무 + 양도소득세 토글 + 취득일·개별공시지가(취득시·양도시) — BT-E2E-4와 같은 입력 */
async function addLandWithTransfer(page: Page) {
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder(/강남 아파트|본가 토지/).fill("서울 토지");
  const marketToggle = dialog.getByRole("switch", { name: /^시가 \(매매/ });
  if ((await marketToggle.getAttribute("aria-checked")) !== "true") await marketToggle.click();
  await fillAndVerify(dialog.getByRole("textbox", { name: "시가 (매매·수용·경매가액)" }), "500000000");
  const collateralToggle = dialog.getByRole("switch", { name: /담보·임대/ });
  if ((await collateralToggle.getAttribute("aria-checked")) !== "true") await collateralToggle.click();
  await fillAndVerify(dialog.getByRole("textbox", { name: "수증자 인수 채무액 (§47①)" }), "100000000");
  await fillAndVerify(dialog.getByRole("textbox", { name: "저당권 등에 의해 담보된 채권액" }), "100000000");
  const transferToggle = dialog.getByRole("switch", { name: /양도소득세 함께 계산/ });
  if ((await transferToggle.getAttribute("aria-checked")) !== "true") await transferToggle.click();
  await expect(transferToggle).toHaveAttribute("aria-checked", "true");

  // 취득일(= 상속개시일) 2020-06-01 — 상속 위젯은 꺼져 있어 마지막 날짜 칸이 취득일이다
  const yearInput = dialog.getByRole("textbox", { name: "연도" }).last();
  await yearInput.fill("2020");
  await dialog.getByRole("textbox", { name: "월" }).last().fill("6");
  await dialog.getByRole("textbox", { name: "일" }).last().fill("1");
  await expect(yearInput).toHaveValue("2020");

  const acq = dialog.locator("[data-testid='bg-transfer-acq-stdprice']");
  const area = acq.getByPlaceholder("면적 입력");
  await area.fill("100");
  await area.press("Tab");
  const acqUnit = acq.getByRole("textbox").first();
  await acqUnit.fill("200000");
  await acqUnit.press("Tab");
  await expect(acq.getByRole("textbox").last()).toHaveValue(/20,000,000|20000000/);
  const tr = dialog.locator("[data-testid='bg-transfer-transfer-stdprice-land']");
  const trUnit = tr.getByRole("textbox").first();
  await trUnit.fill("250000");
  await trUnit.press("Tab");
  await expect(tr.getByRole("textbox").last()).toHaveValue(/25,000,000|25000000/);
  // 증여재산을 시가로 평가했으므로 양도소득세도 시가 평가 — 취득가액 산정방식(실지) 선택이 필수다(1h-G1-2)
  await chooseActualAcquisition(dialog);
  return dialog;
}

/**
 * [BT-E2E-13] E-1 한계 G1 — 상속받은 토지(「소득세법」 §104②1호). 주택과 같은 위젯의 비주택 모드가 토지 입력에
 * 뜨고(동일세대 통산 칸 없음), 계산기와 같은 키로 본문에 실린다.
 */
test("[BT-E2E-13] 상속받은 토지 → 요청 본문 acquisitionCause·decedentAcquisitionDate (동일세대 키 없음)", async ({ page }) => {
  test.setTimeout(120_000);
  const mock = await setupTransferApiMock(page);
  await goToGiftAssets(page, { year: "2021", month: "6", day: "1" });
  const dialog = await addLandWithTransfer(page);

  await expect(dialog.getByRole("switch", { name: /상속받은 주택입니다/ })).toHaveCount(0);
  await dialog.getByRole("switch", { name: /상속받은 자산입니다/ }).click();
  await expect(dialog.getByRole("switch", { name: /피상속인과 동일세대/ })).toHaveCount(0);
  await fillDateAndVerify(page, { year: "2010", month: "01", day: "01" }, {
    scope: dialog.getByTestId("one-house-decedent-acq-date"),
  });

  const body = await calculateAndCapture(page, mock);
  expect(body.propertyType).toBe("land");
  expect(body.acquisitionDate).toBe("2020-06-01");
  expect(body.acquisitionCause).toBe("inheritance");
  expect(body.decedentAcquisitionDate).toBe("2010-01-01");
  expect(body).not.toHaveProperty("decedentSameHouseholdBeforeInheritance");
});

/**
 * [BT-E2E-14] E-1 한계 G2 — 「소득세법 시행령」 §155의3 상생임대주택. 판정 메뉴와 같은 위젯
 * (`WinWinRentalSpecialField`)이 1세대 1주택 입력 거주기간 뒤에 뜨고, 계산기와 같은 leaf로 본문에 실린다.
 */
test("[BT-E2E-14] 상생임대주택 → 요청 본문 winWinRentalHouse", async ({ page }) => {
  test.setTimeout(120_000);
  const mock = await setupTransferApiMock(page);
  await goToGiftAssets(page, { year: "2024", month: "6", day: "1" });
  const dialog = await addApartmentWithDebt(page);
  await enableBurdenedTransferToggle(dialog);
  await fillApartmentTransferInfo(dialog); // 1세대 1주택 ON · 거주 120개월

  await dialog.getByRole("switch", { name: /상생임대주택 특례/ }).click();
  await fillDateAndVerify(page, { year: "2022", month: "01", day: "10" }, { scope: dialog.getByTestId("ww-contract-date") });
  await fillAndVerify(dialog.getByTestId("ww-increase-rate"), "0");
  await fillAndVerify(dialog.getByRole("textbox", { name: "직전임대차 임대기간" }), "24");
  await fillAndVerify(dialog.getByRole("textbox", { name: "상생임대차 임대기간" }), "24");

  const body = await calculateAndCapture(page, mock);
  expect(body.winWinRentalHouse).toEqual({
    winWinContractDate: "2022-01-10",
    increaseRatePct: 0,
    priorLeaseMonths: 24,
    winWinLeaseMonths: 24,
  });
});

/**
 * [BT-E2E-15] E-1 한계 G3 — §155⑯ 공공기관 이전 · §155⑱ 처분 지연 사유. 판정 메뉴와 같은 위젯
 * (`TempTwoHouseDeadlineExceptionInputs`)이 부담부증여 일시적 2주택 블록에 뜨고 계산기와 같은 leaf로 실린다.
 */
test("[BT-E2E-15] §155⑯·⑱ → 요청 본문 temporaryTwoHouse.publicInstitutionRelocation·disposalDelayReason", async ({ page }) => {
  test.setTimeout(120_000);
  const mock = await setupTransferApiMock(page);
  await goToGiftAssets(page, { year: "2023", month: "6", day: "1" });
  const dialog = await addApartmentWithDebt(page);
  await enableBurdenedTransferToggle(dialog);
  await fillApartmentTransferInfo(dialog); // 취득 2010-03-15

  const count = dialog.getByTestId("bg-transfer-house-count");
  await count.fill("2");
  await expect(count).toHaveValue("2");
  await dialog.getByTestId("donee-same-household").getByText("별도세대", { exact: true }).click();
  const dateField = (label: string) =>
    dialog.getByText(label, { exact: true }).locator("xpath=ancestor::div[.//input[@aria-label='연도']][1]");
  const fillDate = async (label: string, y: string, m: string, d: string) => {
    const f = dateField(label);
    await f.getByRole("textbox", { name: "연도" }).fill(y);
    await f.getByRole("textbox", { name: "월" }).fill(m);
    await f.getByRole("textbox", { name: "일" }).fill(d);
  };
  // 종전 주택 = 증여 주택 — 입력 칸이 아니라 위 「취득일」(2010-03-15)이 그대로 표시된다(1h-G1-3)
  await expect(dialog.getByTestId("bg-transfer-prev-acq-date")).toHaveText("2010-03-15");
  await fillDate("신규 주택 취득일", "2020", "1", "1");

  await dialog.getByRole("switch", { name: /공공기관·법인 지방이전 특례/ }).click();
  await dialog.getByText("법원 경매 신청", { exact: true }).click();

  const body = await calculateAndCapture(page, mock);
  expect(body.temporaryTwoHouse).toMatchObject({
    previousAcquisitionDate: "2010-03-15",
    newAcquisitionDate: "2020-01-01",
    publicInstitutionRelocation: true,
    disposalDelayReason: "auction",
  });
});

/**
 * [BT-E2E-16] E-1 한계 G4 — §155④⑤ 합가. 계산기와 같은 위젯(`MergeDateSection`)이 세대 2주택 부담부증여 화면에
 * 뜨고 계산기와 같은 leaf(`buildMergeFacts`)로 실린다.
 */
test("[BT-E2E-16] 혼인합가일 · 먼저 양도 → 요청 본문 marriageMerge·isFirstTransferredInMerge", async ({ page }) => {
  test.setTimeout(120_000);
  const mock = await setupTransferApiMock(page);
  await goToGiftAssets(page, { year: "2023", month: "6", day: "1" });
  const dialog = await addApartmentWithDebt(page);
  await enableBurdenedTransferToggle(dialog);
  await fillApartmentTransferInfo(dialog);
  const count = dialog.getByTestId("bg-transfer-house-count");
  await count.fill("2");
  await expect(count).toHaveValue("2");
  await dialog.getByTestId("donee-same-household").getByText("별도세대", { exact: true }).click();

  await fillDateAndVerify(page, { year: "2020", month: "01", day: "01" }, { scope: dialog.getByTestId("merge-date-marriage") });
  await dialog.getByRole("switch", { name: /세대 내 먼저 양도하는 주택/ }).click();

  const body = await calculateAndCapture(page, mock);
  expect(body.marriageMerge).toEqual({ marriageDate: "2020-01-01" });
  expect(body.isFirstTransferredInMerge).toBe(true);
  // 이 화면에는 세대 보유 주택 목록 입력 칸이 없다 — 표식이 빠지면 엔진이 합가 전 구성 「모름」을 불성립으로 읽어
  // 비과세가 조용히 과세로 바뀐다(1h-G1-12). 화면 쪽 ⑬ 누락은 route anchor로 못 잡으므로 요청 본문에서 고정한다.
  expect((body.burdenedGiftInfo as Record<string, unknown>).houseRosterInputUnavailable).toBe(true);
});
