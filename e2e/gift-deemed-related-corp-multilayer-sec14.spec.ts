import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * E2E: §45의3 일감몰아주기 — 다층(3단계) 출자 구조 + 상증령 §34의3⑭2호 (손자회사형 full-flow).
 *
 * 엔진 계획서 C-15: 갑→H 50%·을→H 20%, H→C 100%, C→수혜법인 60%(수혜법인 직접 주주는 C·병뿐 — H는 직접 주주가 아니다),
 * 매출처 B(7,000,000,000, H의 다른 자회사, H→B 40%) · 비특수 3,000,000,000.
 * 기대: ⑭2호 적용 → 갑 19,200,000 · 을 1,920,000 · 합 21,120,000 / 사실 확인 1칸 OFF → 불성립 합 70,400,000.
 * (값은 `__tests__/tax-engine/gift-deemed/related-corp-sec14-2-4.test.ts` C-1·C-15 anchor와 같다.)
 */

async function openForm(page: Page): Promise<Locator> {
  await page.goto("/calc/gift-deemed");
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="deemed-type-related_corp"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("연도", { exact: true }).fill("2025");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");
  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("10000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("2000000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("2000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("400000000");
  return dialog;
}

/** 주주 4행 — 갑(본인 0%)·을(친족 0%)·C법인(법인 60%)·병(기타 40%) */
async function fillShareholders(dialog: Locator): Promise<void> {
  const rows: [string, string, string, "person" | "corp"][] = [
    ["갑", "self", "0", "person"],
    ["을", "relative", "0", "person"],
    ["C법인", "other", "60", "corp"],
    ["병", "other", "40", "person"],
  ];
  for (let i = 0; i < rows.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < rows.length; i++) {
    const [name, rel, pct, kind] = rows[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
    await row.getByLabel(`주주 ${i + 1} 유형`).selectOption(kind);
  }
}

/** 섹션 3 — 상위 전용 H(갑 50·을 20) + 직접 주주 C(수혜법인 60%, 상위 법인 H 100%) */
async function fillNodes(dialog: Locator): Promise<void> {
  await dialog.getByTestId("rc-add-upper-corp").click();
  const h = dialog.getByTestId("rc-int-row-0");
  await expect(dialog.getByTestId("rc-int-kind-0")).toHaveText("상위 전용 법인");
  await h.getByLabel("간접출자법인 1 법인 이름").fill("지주H");
  // 상위 전용 법인에는 수혜법인 직접지분 칸이 없다
  await expect(h.getByPlaceholder("수혜법인 지분율")).toHaveCount(0);
  await h.getByText("+ 개인소유주 추가").click();
  await h.getByText("+ 개인소유주 추가").click();
  await h.getByLabel("간접출자법인 1 소유주 1").selectOption({ label: "갑" });
  await h.getByPlaceholder("소유 지분율").nth(0).fill("50");
  await h.getByLabel("간접출자법인 1 소유주 2").selectOption({ label: "을" });
  await h.getByPlaceholder("소유 지분율").nth(1).fill("20");

  await dialog.getByTestId("rc-add-intermediary").click();
  const c = dialog.getByTestId("rc-int-row-1");
  await expect(dialog.getByTestId("rc-int-kind-1")).toHaveText("수혜법인 직접 주주");
  await c.getByLabel("간접출자법인 2 법인주주").selectOption({ label: "C법인" });
  await c.getByPlaceholder("수혜법인 지분율").fill("60");
  await dialog.getByTestId("rc-int-corp-owner-add-1").click();
  await c.getByLabel("간접출자법인 2 상위 법인 1").selectOption({ label: "지주H" });
  await c.getByPlaceholder("보유 지분율").fill("100");
}

/** 섹션 4 — B(특수관계 7,000,000,000, ⑭2호 H·40%) + 비특수 3,000,000,000 */
async function fillSales(dialog: Locator, factOff?: string): Promise<void> {
  for (let i = 0; i < 2; i++) await dialog.getByTestId("rc-add-sales").click();
  const b = dialog.getByTestId("rc-sales-row-0");
  await b.getByPlaceholder("매출처 이름").fill("B법인");
  await b.getByLabel("매출액", { exact: true }).fill("7000000000");
  await b.getByLabel("매출처 1 특수관계").selectOption("y");
  await b.getByLabel("매출처 1 ⑭2호 지주회사").selectOption({ label: "지주H" });
  await b.getByTestId("rc-s14n2-stake-0").fill("40");
  for (const k of ["holdingCompany", "beneficiaryIsSubOrGrandchild", "partnerIsOtherSubOrGrandchild"]) {
    if (k === factOff) continue;
    const toggle = b.getByTestId(`rc-s14n2-fact-0-${k}`).getByRole("switch");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  }
  const x = dialog.getByTestId("rc-sales-row-1");
  await x.getByPlaceholder("매출처 이름").fill("비특수");
  await x.getByLabel("매출액", { exact: true }).fill("3000000000");
}

async function calc(page: Page, dialog: Locator): Promise<void> {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  void dialog;
}

test("[E-1] 손자회사형 ⑭2호 — 갑 19,200,000 · 을 1,920,000 · 합 21,120,000, 요청 body에 corpOwners·sec14n2", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openForm(page);
  await fillShareholders(dialog);
  await fillNodes(dialog);
  await fillSales(dialog);

  const reqPromise = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await calc(page, dialog);
  const body = JSON.parse((await reqPromise).postData() ?? "{}") as {
    intermediaryCorps: { corpShareholderId: string; name?: string; stakeInBeneficiary: { numer: number; denom: number }; corpOwners?: { corpId: string }[] }[];
    salesPartners: { sec14n2?: { viaCorpShareholderId: string; stakeInPartner: { numer: number }; facts: Record<string, boolean> } }[];
  };
  // Network 요청 body — 상위 전용 노드는 name + 0/1, corpOwners 는 노드 id 로 번역, ⑭2호 via 도 노드 id
  const upper = body.intermediaryCorps[0];
  expect(upper.name).toBe("지주H");
  expect(upper.stakeInBeneficiary).toEqual({ numer: 0, denom: 1 });
  expect(body.intermediaryCorps[1].corpOwners?.[0].corpId).toBe(upper.corpShareholderId);
  expect(body.salesPartners[0].sec14n2?.viaCorpShareholderId).toBe(upper.corpShareholderId);
  expect(body.salesPartners[0].sec14n2?.stakeInPartner.numer).toBe(4000);
  expect(body.salesPartners[0].sec14n2?.facts).toEqual({
    holdingCompany: true,
    beneficiaryIsSubOrGrandchild: true,
    partnerIsOtherSubOrGrandchild: true,
  });

  await expect(page.getByTestId("deemed-result-value")).toContainText("21,120,000");
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("19,200,000");
  await expect(page.getByTestId("rc-recipient-row-1")).toContainText("1,920,000");

  // ⑱ 분류 표 — 지주H = ⑱1호(지배주주등 합계 70%), C법인 = ⑱2호(지주H가 100% 출자)
  await expect(page.getByTestId("rc-sec18-row-0")).toContainText("지주H");
  await expect(page.getByTestId("rc-sec18-row-0")).toContainText("⑱1호");
  await expect(page.getByTestId("rc-sec18-row-1")).toContainText("C법인");
  await expect(page.getByTestId("rc-sec18-row-1")).toContainText("⑱2호");
  await expect(page.getByTestId("rc-sec18-counted-1")).toHaveText("반영");
  // ⑭ 카드 — 한국어 풀어쓰기 산식 + 출자관계별 적용 고지(「해석례 미확보」 고지는 생성 중단 — 책자 근거)
  await expect(page.getByTestId("rc-sec14-item-0-0")).toContainText("지주회사 「지주H」의 특수관계법인에 대한 주식보유비율 40.00%");
  await expect(page.getByTestId("rc-sec14-item-0-0")).toContainText("2,800,000,000원");
  await expect(page.getByTestId("rc-sec14-clause24-notice")).toContainText("경유하는 출자관계에만 적용");
  await expect(page.getByTestId("rc-sec14-interp-notice")).toHaveCount(0);
  await expect(page.getByTestId("rc-sec14-unconfirmed-notice")).toHaveCount(0);
});

test("[E-1b] 사실 확인 1칸 OFF → 불성립 + 확인 필요 고지 (합 70,400,000)", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openForm(page);
  await fillShareholders(dialog);
  await fillNodes(dialog);
  await fillSales(dialog, "holdingCompany");
  await calc(page, dialog);
  await expect(page.getByTestId("deemed-result-value")).toContainText("70,400,000");
  await expect(page.getByTestId("rc-sec14-unconfirmed-notice")).toContainText("요건 확인이 끝나지 않은 매출처 1곳");
  await expect(page.getByTestId("rc-sec14-clause24-notice")).toHaveCount(0);
  await expect(page.getByTestId("rc-sec14-interp-notice")).toHaveCount(0);
  await expect(page.getByTestId("rc-sec14-skip-0-0-2")).toContainText("⑭2호 미적용");
});

test("[E-2] 순환은 UI로 만들 수 없고, 보유자 합계 100% 초과는 계산 시 위치를 지목해 차단된다", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openForm(page);
  await fillShareholders(dialog);
  await fillNodes(dialog);
  await fillSales(dialog);

  // 지주H(1번째)의 상위 법인 보유자 후보에는 자기도, 자기가 보유한 C법인도 없다 → 순환 불가
  await dialog.getByTestId("rc-int-corp-owner-add-0").click();
  const sel = dialog.getByLabel("간접출자법인 1 상위 법인 1");
  await expect(sel.locator("option")).toHaveText(["-- 상위 법인 선택 --"]);
  await dialog.getByLabel("상위 법인 1 삭제").first().click();
  await expect(dialog.getByLabel("간접출자법인 1 상위 법인 1")).toHaveCount(0);

  // C법인에 개인 보유자 갑 30% 추가 → 보유자 합계 130% (개인 30 + 상위 법인 100)
  const c = dialog.getByTestId("rc-int-row-1");
  await c.getByText("+ 개인소유주 추가").click();
  await c.getByLabel("간접출자법인 2 소유주 1").selectOption({ label: "갑" });
  await c.getByPlaceholder("소유 지분율").fill("30");
  await expect(dialog.getByTestId("rc-int-holder-sum-1")).toContainText("130.00%");

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await expect(page.getByTestId("deemed-detail-error")).toContainText("2번째 간접출자법인 「C법인」의 보유자 합계가 100%를 넘습니다");
});

test("[E-3] 노드 삭제 → 그 노드를 가리키던 상위 법인 보유자 행과 ⑭2호 선택이 같이 정리된다", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openForm(page);
  await fillShareholders(dialog);
  await fillNodes(dialog);
  await fillSales(dialog);

  await expect(dialog.getByLabel("매출처 1 ⑭2호 지주회사")).toHaveValue(/.+/);
  await dialog.getByLabel("간접출자법인 1 삭제").click();
  // 지주H 가 사라졌다 → C법인(이제 1번째)의 상위 법인 보유자 행도, ⑭2호 via 선택도 «해당 없음»으로
  await expect(dialog.getByTestId("rc-int-row-1")).toHaveCount(0);
  await expect(dialog.getByLabel("간접출자법인 1 상위 법인 1")).toHaveCount(0);
  await expect(dialog.getByLabel("매출처 1 ⑭2호 지주회사")).toHaveValue("");
  await expect(dialog.getByTestId("rc-s14n2-stake-0")).toHaveCount(0);
});
