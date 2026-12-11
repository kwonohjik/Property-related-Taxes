import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * E2E: §45의3 일감몰아주기 — 국세청 「2026년 일감몰아주기 증여세 신고안내」 작성사례[2] full-flow.
 * 일반기업 (주)광주(2025.12.31. 증여분) — 김납세는 직접 35% + ㈜군산 경유 12% + ㈜남원 경유 6%의 **출자관계 3건**이다.
 * 기대: 직접 2,593,513,863 · 군산 경유 664,650,713 · 남원 경유 394,320,600 = 3,652,485,176 (신고서 ㊴).
 * 엔진 anchor: `__tests__/tax-engine/gift-deemed/related-corp-per-relation.anchor.test.ts` (같은 값을 인용).
 *
 * 입력 메모 — ㈜나주(15%)는 ⑱ 비해당 주주라 섹션 3에 입력할 정보가 없어 «개인 유형 기타 주주»로 둔다(합계 100% 맞춤).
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
  return dialog;
}

type Sh = [name: string, rel: "self" | "relative" | "other", pct: string, kind: "person" | "corp"];

async function fillShareholders(dialog: Locator, rows: Sh[]): Promise<void> {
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

async function calc(page: Page): Promise<void> {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("[책자 작성사례2] 출자관계 3건 — 합 3,652,485,176 · 관계별 2,593,513,863 / 664,650,713 / 394,320,600", async ({ page }) => {
  test.setTimeout(180_000);
  const dialog = await openForm(page);

  // 섹션 1 — 일반기업·총매출 6,000억·세무조정 후 영업이익 256억·소득금액 240억·법인세 순세액 43.6억(= 산출 48.6억 − 공제감면 5억)
  await dialog.getByTestId("rc-size-large").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("600000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("25600000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("24000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("4360000000");

  // 섹션 2 — 주주현황 5행
  await fillShareholders(dialog, [
    ["김납세", "self", "35", "person"],
    ["㈜군산", "other", "30", "corp"],
    ["㈜남원", "other", "20", "corp"],
    ["㈜나주", "other", "15", "person"],
    ["김자녀", "relative", "0", "person"],
  ]);

  // 섹션 3 — 군산(직접 30%·김납세 40%) · 남원(직접 20%·김납세 30%) · 상위 전용 목포(김자녀 30%) → 군산의 상위 법인 보유자 목포 15%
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

  // 섹션 4 — 매출처 5행 (군산·남원·전주 = ⑭ / 순천 = ⑩3호 / 해남 = 비특수)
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
  // ⑩3호만 고르면 ⑭ 박스가 열린 채 «잔여 매출액에 ⑭ 적용» 안내가 보인다(재산세제과-228)
  await expect(dialog.getByTestId("rc-sec14-remainder-note-3")).toContainText("재산세제과-228");
  await sale(4, "㈜해남", "220000000000", "n");

  // 섹션 5 — §⑮ 배당공제: 수혜법인 배당 5억(배당가능이익 145억) · ㈜군산 배당 4억(배당가능이익 50억)
  await dialog.getByTestId("rc-dividend-toggle").click();
  await dialog.getByTestId("rc-distributable-profit").fill("14500000000");
  await dialog.getByTestId("rc-div-benef-0").fill("500000000");
  await dialog.getByTestId("rc-corp-distributable-0").fill("5000000000");
  await dialog.getByTestId("rc-div-corp-0-0").fill("400000000");

  const reqPromise = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await calc(page);
  const body = JSON.parse((await reqPromise).postData() ?? "{}") as Record<string, unknown> & {
    salesPartners: { name: string; exclusionTypes?: string[]; rulingShareholderStakes?: unknown[]; intermediaryCorpShareholderId?: string }[];
  };
  // Network body — 외국인투자기업 선언은 OFF라 키 자체가 없고, ⑩3호 매출처도 ⑭ 값을 실어 보낸다(게이트 = isRcSec14Candidate)
  expect("beneficiaryForeignExcluded" in body).toBe(false);
  expect(body.salesPartners[3].exclusionTypes).toEqual(["sec10_3"]);
  expect(body.salesPartners[0].intermediaryCorpShareholderId).toBeTruthy();
  expect(body.salesPartners[0].rulingShareholderStakes).toHaveLength(1);

  // 합계 — 신고서 ㊴
  await expect(page.getByTestId("deemed-result-value")).toContainText("3,652,485,176");
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("3,652,485,176");
  await expect(page.getByTestId("rc-recipient-row-1")).toHaveCount(0); // 김자녀(1.35% ≤ 한계 3%)는 수증자가 아니다

  // 출자관계 3건 — 직접 → 군산 경유 → 남원 경유 (노드 입력 순서)
  await expect(page.getByTestId("rc-relations-0")).toContainText("출자관계 3건 (직접 1 · 간접 2)");
  await expect(page.getByTestId("rc-rel-row-0-0")).toContainText("직접 출자관계");
  await expect(page.getByTestId("rc-rel-row-0-1")).toContainText("㈜군산 경유");
  await expect(page.getByTestId("rc-rel-row-0-2")).toContainText("㈜남원 경유");
  await expect(page.getByTestId("rc-rel-net-0-0")).toHaveText("2,593,513,863");
  await expect(page.getByTestId("rc-rel-net-0-1")).toHaveText("664,650,713");
  await expect(page.getByTestId("rc-rel-net-0-2")).toHaveText("394,320,600");
  // 신고서 부표 4 ⑮ 과세매출비율 79.33 / 69.33 / 71.17 %
  await expect(page.getByTestId("rc-rel-taxable-ratio-0-0")).toHaveText("79.33%");
  await expect(page.getByTestId("rc-rel-taxable-ratio-0-1")).toHaveText("69.33%");
  await expect(page.getByTestId("rc-rel-taxable-ratio-0-2")).toHaveText("71.17%");
  // 관계마다 세후영업이익·거래비율이 달라 수증자별 표의 두 칸은 «관계별 상이»
  await expect(page.getByTestId("rc-pretax-profit-0")).toContainText("관계별 상이");
  await expect(page.getByTestId("rc-trade-over-0")).toContainText("관계별 상이");
  // 상세 — 직접 출자관계: 세후영업이익 16,850,400,000 · 배당공제 −283,444,137 (부표 5 ⑨·㉘)
  await expect(page.getByTestId("rc-relation-detail-0-0")).toContainText("16,850,400,000원");
  await expect(page.getByTestId("rc-relation-detail-0-0")).toContainText("−283,444,137원");

  // ⑭ 카드 — ㈜군산 매출처: 직접=⑭3호 · 군산 경유=⑭1호(전액) · 남원 경유=⑭3호
  await expect(page.getByTestId("rc-sec14-rel-0-0-0")).toContainText("⑭3호");
  await expect(page.getByTestId("rc-sec14-rel-0-0-1")).toContainText("⑭1호");
  await expect(page.getByTestId("rc-sec14-rel-0-0-1")).toContainText("100,000,000,000원");
  await expect(page.getByTestId("rc-sec14-rel-0-0-2")).toContainText("⑭3호");
  // 관계별 과세제외매출액 합계 표(⑩ 공통 54,000,000,000 + ⑭ 추가) — 부표 4 ⑥·⑦
  await expect(page.getByTestId("rc-sec14-total-0-0")).toContainText("124,000,000,000원");
  // ⑩3호 잔여 적용(재산세제과-228)은 ⑭3호 상호 적용(순천은 지배주주등 보유가 없어 ⑭ 후보가 없다) — 각주는 ⑭1·2·4호가 잔여에 적용될 때만
  await expect(page.getByTestId("rc-sec14-remainder-notice")).toHaveCount(0);
  await expect(page.getByTestId("rc-sec14-interp-notice")).toHaveCount(0);
});

test("[외국인투자기업 선언] ON → 「수혜법인 제외」 박스·요청 body에 beneficiaryForeignExcluded, OFF 복귀 시 일반 계산", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await openForm(page);
  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("10000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("2000000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("2000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("400000000");
  await fillShareholders(dialog, [["갑", "self", "60", "person"], ["을", "other", "40", "person"]]);
  await dialog.getByTestId("rc-add-sales").click();
  await dialog.getByTestId("rc-add-sales").click();
  const a = dialog.getByTestId("rc-sales-row-0");
  await a.getByPlaceholder("매출처 이름").fill("특관A");
  await a.getByLabel("매출액", { exact: true }).fill("7000000000");
  await a.getByLabel("매출처 1 특수관계").selectOption("y");
  const b = dialog.getByTestId("rc-sales-row-1");
  await b.getByPlaceholder("매출처 이름").fill("일반B");
  await b.getByLabel("매출액", { exact: true }).fill("3000000000");

  // 토글은 섹션 1 맨 위 — 켜면 안내(검증은 종전대로 유지)가 보인다
  const toggle = dialog.getByTestId("rc-foreign-excluded").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(dialog.getByTestId("rc-foreign-on-note")).toContainText("종전대로 검증");
  await expect(dialog.getByTestId("rc-foreign-band-note")).toBeAttached(); // 2025.12.31. → «간접 소유 포함» 안내

  const reqPromise = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await calc(page);
  const body = JSON.parse((await reqPromise).postData() ?? "{}") as { beneficiaryForeignExcluded?: boolean };
  expect(body.beneficiaryForeignExcluded).toBe(true);
  await expect(page.getByTestId("rc-beneficiary-excluded-notice")).toContainText("상증령 §34의3①");
  await expect(page.getByTestId("rc-tax-requirement")).toHaveCount(0); // 「과세요건 미충족」으로 보이지 않는다
  await expect(page.getByTestId("rc-recipient-breakdown")).toHaveCount(0);
  // 수혜법인 제외는 파란 안내 박스가 사유를 전한다 — 붉은 「증여세 미적용」 문단은 겹쳐 내지 않는다(Act 6)
  await expect(page.getByText(/증여세 미적용/)).toHaveCount(0);
});

test("[⑩3호 잔여 게이트] ⑩3호만 고르면 ⑭ 박스가 열린 채 유지되고, ⑩ 전액 호를 고르면 닫힌다", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openForm(page);
  await fillShareholders(dialog, [["갑", "self", "100", "person"]]);
  await dialog.getByTestId("rc-add-sales").click();
  const row = dialog.getByTestId("rc-sales-row-0");
  await row.getByLabel("매출처 1 특수관계").selectOption("y");
  await expect(row.getByLabel("매출처 1 간접출자법인")).toBeVisible(); // ⑩ 없음 → 열림
  await row.getByLabel("매출처 1 과세제외유형").selectOption("sec10_3");
  await expect(row.getByLabel("매출처 1 간접출자법인")).toBeVisible(); // ⑩3호 → 열림(잔여 매출액에 ⑭)
  await expect(row.getByTestId("rc-sec10-holding-note-0")).toContainText("재산세제과-4");
  await row.getByLabel("매출처 1 과세제외유형").selectOption("sec10_2");
  await expect(row.getByLabel("매출처 1 간접출자법인")).toHaveCount(0); // ⑩ 전액 호 → 닫힘
});
