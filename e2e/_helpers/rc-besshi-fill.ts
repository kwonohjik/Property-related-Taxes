import { expect, type Locator, type Page } from "@playwright/test";

/**
 * §45의3 별지 제10호의3서식 E2E 공용 입력 — 국세청 「2026년 일감몰아주기 증여세 신고안내」 작성사례 [1]·[2]를 증여의제 입력 폼에 채우고 계산한다.
 * `gift-deemed-related-corp-besshi10-3.spec.ts`(서식 값 대조)와 `…-identity.spec.ts`(PR-4 표시 전용 입력)가 같이 쓴다.
 */

export type Sh = [name: string, rel: "self" | "relative" | "other", pct: string, kind: "person" | "corp"];

export async function openForm(page: Page): Promise<Locator> {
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
  return dialog;
}

export async function fillShareholders(dialog: Locator, rows: Sh[]): Promise<void> {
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

export async function calc(page: Page): Promise<void> {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

/** 책자 사례 1 — ㈜서울(중소). 김일감 직접 30 + 강남 경유 7 + 동작 경유 1(한계보유비율 10% 우선 차감 → 간접 초과 0) / 정배우 직접 10 + 강남 경유 14 */
export async function fillCase1(dialog: Locator): Promise<void> {
  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("20000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("2500000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("1800000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("340000000");
  await fillShareholders(dialog, [
    ["김일감", "self", "30", "person"],
    ["정배우", "relative", "10", "person"],
    ["박기타", "other", "15", "person"],
    ["㈜강남", "other", "35", "corp"],
    ["㈜동작", "other", "10", "corp"],
  ]);
  await dialog.getByTestId("rc-add-intermediary").click();
  await dialog.getByTestId("rc-add-intermediary").click();
  const gn = dialog.getByTestId("rc-int-row-0");
  await gn.getByLabel("간접출자법인 1 법인주주").selectOption({ label: "㈜강남" });
  await gn.getByPlaceholder("수혜법인 지분율").fill("35");
  await gn.getByText("+ 개인소유주 추가").click();
  await gn.getByText("+ 개인소유주 추가").click();
  await gn.getByLabel("간접출자법인 1 소유주 1").selectOption({ label: "김일감" });
  await gn.getByPlaceholder("소유 지분율").nth(0).fill("20");
  await gn.getByLabel("간접출자법인 1 소유주 2").selectOption({ label: "정배우" });
  await gn.getByPlaceholder("소유 지분율").nth(1).fill("40");
  const dj = dialog.getByTestId("rc-int-row-1");
  await dj.getByLabel("간접출자법인 2 법인주주").selectOption({ label: "㈜동작" });
  await dj.getByPlaceholder("수혜법인 지분율").fill("10");
  await dj.getByText("+ 개인소유주 추가").click();
  await dj.getByLabel("간접출자법인 2 소유주 1").selectOption({ label: "김일감" });
  await dj.getByPlaceholder("소유 지분율").nth(0).fill("10");

  // 매출처 — 강남(⑩1호 전액) · 강동(⑭3호 김일감 30%) · 강서(⑩5호 수출) · 강북(비특수)
  const sales: [string, string, "y" | "n", string][] = [
    ["㈜강남", "3000000000", "y", "sec10_1"],
    ["㈜강동", "10000000000", "y", ""],
    ["㈜강서", "2000000000", "y", "sec10_5"],
    ["㈜강북", "5000000000", "n", ""],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related, excl] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption(excl);
  }
  const gd = dialog.getByTestId("rc-sales-row-1");
  await gd.getByText("+ 지배주주등 보유비율 추가").click();
  await gd.getByLabel("매출처 2 §⑭ 주주 1").selectOption({ label: "김일감" });
  await gd.getByPlaceholder("보유비율").fill("30");
}

/** 책자 사례 2 — ㈜광주(일반) 출자관계 3건. 기존 booklet-case2 spec과 같은 입력 */
export async function fillCase2(dialog: Locator): Promise<void> {
  await dialog.getByTestId("rc-size-large").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("600000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("25600000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("24000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("4360000000");
  await fillShareholders(dialog, [
    ["김납세", "self", "35", "person"],
    ["㈜군산", "other", "30", "corp"],
    ["㈜남원", "other", "20", "corp"],
    ["㈜나주", "other", "15", "person"],
    ["김자녀", "relative", "0", "person"],
  ]);
  await dialog.getByTestId("rc-add-intermediary").click();
  await dialog.getByTestId("rc-add-intermediary").click();
  await dialog.getByTestId("rc-add-upper-corp").click();
  const gunsan = dialog.getByTestId("rc-int-row-0");
  await gunsan.getByLabel("간접출자법인 1 법인주주").selectOption({ label: "㈜군산" });
  await gunsan.getByPlaceholder("수혜법인 지분율").fill("30");
  await gunsan.getByText("+ 개인소유주 추가").click();
  await gunsan.getByLabel("간접출자법인 1 소유주 1").selectOption({ label: "김납세" });
  await gunsan.getByPlaceholder("소유 지분율").nth(0).fill("40");
  const namwon = dialog.getByTestId("rc-int-row-1");
  await namwon.getByLabel("간접출자법인 2 법인주주").selectOption({ label: "㈜남원" });
  await namwon.getByPlaceholder("수혜법인 지분율").fill("20");
  await namwon.getByText("+ 개인소유주 추가").click();
  await namwon.getByLabel("간접출자법인 2 소유주 1").selectOption({ label: "김납세" });
  await namwon.getByPlaceholder("소유 지분율").nth(0).fill("30");
  const mokpo = dialog.getByTestId("rc-int-row-2");
  await mokpo.getByLabel("간접출자법인 3 법인 이름").fill("㈜목포");
  await mokpo.getByText("+ 개인소유주 추가").click();
  await mokpo.getByLabel("간접출자법인 3 소유주 1").selectOption({ label: "김자녀" });
  await mokpo.getByPlaceholder("소유 지분율").nth(0).fill("30");
  await dialog.getByTestId("rc-int-corp-owner-add-0").click();
  await gunsan.getByLabel("간접출자법인 1 상위 법인 1").selectOption({ label: "㈜목포" });
  await gunsan.getByPlaceholder("보유 지분율").fill("15");

  for (let i = 0; i < 5; i++) await dialog.getByTestId("rc-add-sales").click();
  const sale = async (i: number, name: string, amount: string, related: "y" | "n"): Promise<Locator> => {
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    return row;
  };
  const rulingStake = async (row: Locator, i: number, pct: string): Promise<void> => {
    await row.getByText("+ 지배주주등 보유비율 추가").click();
    await row.getByLabel(`매출처 ${i + 1} §⑭ 주주 1`).selectOption({ label: "김납세" });
    await row.getByPlaceholder("보유비율").fill(pct);
  };
  const r0 = await sale(0, "㈜군산", "100000000000", "y");
  await r0.getByLabel("매출처 1 간접출자법인").selectOption({ label: "㈜군산" });
  await rulingStake(r0, 0, "40");
  const r1 = await sale(1, "㈜남원", "70000000000", "y");
  await r1.getByLabel("매출처 2 간접출자법인").selectOption({ label: "㈜남원" });
  await rulingStake(r1, 1, "30");
  const r2 = await sale(2, "㈜전주", "30000000000", "y");
  await rulingStake(r2, 2, "30");
  const r3 = await sale(3, "㈜순천", "180000000000", "y");
  await r3.getByLabel("매출처 4 과세제외유형").selectOption("sec10_3");
  await r3.getByTestId("rc-sales-benef-stake-3").fill("30");
  await sale(4, "㈜해남", "220000000000", "n");

  await dialog.getByTestId("rc-dividend-toggle").click();
  await dialog.getByTestId("rc-distributable-profit").fill("14500000000");
  await dialog.getByTestId("rc-div-benef-0").fill("500000000");
  await dialog.getByTestId("rc-corp-distributable-0").fill("5000000000");
  await dialog.getByTestId("rc-div-corp-0-0").fill("400000000");
}

/** 증여의제 결과 → 「증여세 계산하기」 → 마법사(증여자 선택·3단계 이동) → 결과 */
export async function toGiftResult(page: Page): Promise<void> {
  await page.getByTestId("deemed-to-wizard").click();
  await page.waitForURL(/\/calc\/gift-tax/);
  await page.locator("select").first().selectOption("other");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
}
