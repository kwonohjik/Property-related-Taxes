import { test, expect } from "@playwright/test";
import { captureSessionHandoff, readSessionHandoff } from "./_helpers/session-handoff";
import { calcAndWaitResult } from "./_helpers/tax-flow";

/** E2E: §45의3 일감몰아주기 증여의제 — 교재 사례4 종합. 갑 20,520,000 + 을 16,200,000 = 36,720,000. */

test("§45의3 일감몰아주기 사례4 roster 전체 → 36,720,000", async ({ page }) => {
  // handoff payload는 목적지 마운트가 곧바로 소비한다 — 읽기 경합을 없애려면 goto 전에 건다.
  await captureSessionHandoff(page, "giftTaxResumeInput");
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2023");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  // 섹션 1 — 기업규모·재무
  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("20000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("2500000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("1800000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("340000000");

  // 섹션 2 — 주주현황 6행
  const shareholders: [string, string, string, "person" | "corp"][] = [
    ["갑", "self", "20", "person"],
    ["을", "relative", "10", "person"],
    ["병", "other", "25", "person"],
    ["B법인", "other", "30", "corp"],
    ["C법인", "other", "10", "corp"],
    ["기타", "other", "5", "person"],
  ];
  for (let i = 0; i < shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < shareholders.length; i++) {
    const [name, rel, pct, kind] = shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
    await row.getByLabel(`주주 ${i + 1} 유형`).selectOption(kind);
  }

  // 섹션 3 — 간접출자법인 2행
  await dialog.getByTestId("rc-add-intermediary").click();
  await dialog.getByTestId("rc-add-intermediary").click();
  const int0 = dialog.getByTestId("rc-int-row-0");
  await int0.getByLabel("간접출자법인 1 법인주주").selectOption({ label: "B법인" });
  await int0.getByPlaceholder("수혜법인 지분율").fill("30");
  await int0.getByText("+ 개인소유주 추가").click();
  await int0.getByText("+ 개인소유주 추가").click();
  await int0.getByLabel("간접출자법인 1 소유주 1").selectOption({ label: "갑" });
  await int0.getByPlaceholder("소유 지분율").nth(0).fill("30");
  await int0.getByLabel("간접출자법인 1 소유주 2").selectOption({ label: "을" });
  await int0.getByPlaceholder("소유 지분율").nth(1).fill("20");
  const int1 = dialog.getByTestId("rc-int-row-1");
  await int1.getByLabel("간접출자법인 2 법인주주").selectOption({ label: "C법인" });
  await int1.getByPlaceholder("수혜법인 지분율").fill("10");
  await int1.getByText("+ 개인소유주 추가").click();
  await int1.getByLabel("간접출자법인 2 소유주 1").selectOption({ label: "갑" });
  await int1.getByPlaceholder("소유 지분율").nth(0).fill("10");

  // 섹션 4 — 매출처 5행
  const sales: [string, string, "y" | "n", string][] = [
    ["B법인", "3000000000", "y", "sec10_1"],
    ["C법인", "4000000000", "n", ""],
    ["D법인", "10000000000", "y", ""], // §⑭3호 갑30
    ["E법인", "2000000000", "y", "sec10_5"],
    ["기타", "1000000000", "n", ""],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related, excl] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") {
      await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption(excl);
    }
  }
  // D법인(row 2) §⑭3호: 갑 30% 출자
  const dRow = dialog.getByTestId("rc-sales-row-2");
  await dRow.getByText("+ 지배주주등 보유비율 추가").click();
  await dRow.getByLabel("매출처 3 §⑭ 주주 1").selectOption({ label: "갑" });
  await dRow.getByPlaceholder("보유비율").fill("30");

  // 계산
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("36,720,000");
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("20,520,000");

  // §⑭2호·4호는 입력 칸(매출처 카드의 ⑭ 박스)이 있다 — 이 시나리오는 그 호를 **입력하지 않았다**.
  // 입력하지 않은 채 «2·4호가 더 큰 금액이 될 여지»가 남으면(간접출자법인이 있고, ⑭1호가 걸리지 않은 ⑩ 미해당
  // 특수관계 매출처 D법인이 있다) 과세제외매출액 과소 방향이라 침묵하지 않고 확인 고지를 낸다.
  await expect(page.getByTestId("rc-sec14-scope-notice")).toContainText("§34의3⑭");
  await expect(page.getByTestId("rc-sec14-scope-notice")).toContainText("1곳");
  await expect(page.getByTestId("rc-recipient-row-1")).toContainText("16,200,000");

  // ── BFM-1: A4 인쇄물에서 결과 3열이 잘리지 않는다 ─────────────────────────
  //  종전 실측: 컨테이너 scrollWidth 761 / clientWidth 606 → 직접이익·간접이익·소계가
  //  잘려 PDF에 「20,」·「16,」로 찍혔다. 원인은 「거래비율차감후」 칸의 14자리 원시 분수였다.
  await page.emulateMedia({ media: "print" });
  const overflow = await page.getByTestId("rc-recipient-breakdown").evaluate((el) => {
    const box = el.querySelector("div.overflow-x-auto, div.print\\:overflow-visible") as HTMLElement | null;
    const t = (box ?? el).querySelector("table") as HTMLElement | null;
    return { scrollW: t?.scrollWidth ?? 0, clientW: (box ?? el).clientWidth };
  });
  expect(overflow.clientW).toBeGreaterThan(0);
  expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);
  // 퍼센트 표기가 실제로 적용됐는지 (원시 분수가 폭의 원인이었다)
  await expect(page.getByTestId("rc-trade-over-0")).toContainText("%");
  await expect(page.getByTestId("rc-trade-over-0")).not.toContainText("/");
  await page.emulateMedia({ media: "screen" });

  // ── 이관 단위: 수증자 1인 (§45의3① 「각각 증여받은 것으로 본다」) ──────────
  //  종전에는 갑만 이관하고 을을 `simultaneousGifts`(§46①2호 동시증여)에 넣었다.
  //  동시증여는 «동일 수증자» 전제라 갑의 §53 공제가 잘못 안분됐고, §55①2호 합산배제
  //  플래그도 조기반환 분기에서 통째로 소실됐다. 이 축은 E2E에서만 확인 가능하다
  //  (드롭다운 → sessionStorage payload).
  const notice = page.getByTestId("rc-per-donee-notice");
  await expect(notice).toContainText("별도 신고");
  await expect(notice).toContainText("20,520,000");

  const selector = page.getByTestId("rc-donee-selector");
  await expect(selector.locator("option")).toHaveCount(2);
  await selector.selectOption("1");
  await expect(notice).toContainText("16,200,000");

  await page.getByTestId("deemed-to-wizard").click();
  await page.waitForURL(/\/calc\/gift-tax/);
  const payload = JSON.parse(await readSessionHandoff(page, "giftTaxResumeInput"));
  expect(payload.giftItems).toHaveLength(1);
  expect(payload.giftItems[0].marketValue).toBe(16_200_000);
  expect(payload.giftItems[0].isAggregationExcludedGift).toBe(true);
  expect(payload.giftItems[0].aggregationExcludedClass).toBe("deemed_profit");
  expect(payload.simultaneousGifts).toBeUndefined();

  // ── 증여세 결과: 이관 항목(증여의제이익)뿐이라 일반 증여분 별지 제10호는 0원 표 대신 안내 한 줄 ──────
  await page.locator("select").first().selectOption("other");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });
  await expect(page.getByTestId("filing-form-10-empty-notice")).toBeVisible();
  await expect(page.getByTestId("besshi10-0-㊱")).toHaveCount(0);
});

/**
 * §45의3①1호나목2) — 일반기업 「정상거래비율의 3분의 2 초과 + 특수관계법인 매출 1천억원 초과」.
 * 종전에는 거래비율 25%가 정상거래비율 30% 이하라는 이유로 **0원**이 나왔다(과세요건 한 갈래만 판정).
 */
test("§45의3①1호나목2) 일반기업 거래비율 25%·특수관계매출 2,500억 → 3,400,000,000", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2024");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  await dialog.getByTestId("rc-size-large").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("1000000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("100000000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("80000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("15000000000");

  const shareholders: [string, string, string][] = [
    ["갑", "self", "20"],
    ["기타", "other", "80"],
  ];
  for (let i = 0; i < shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < shareholders.length; i++) {
    const [name, rel, pct] = shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
  }

  const sales: [string, string, "y" | "n"][] = [
    ["특수법인", "250000000000", "y"],
    ["기타매출", "750000000000", "n"],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption("");
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("3,400,000,000");
  // 어느 갈래로 충족했는지까지 화면에 밝힌다 (종전엔 「충족/미충족」 두 글자뿐)
  await expect(page.getByTestId("rc-tax-requirement")).toContainText("상증법 §45의3①1호나목2)");
});

/**
 * §34의3⑮1호 배당공제 — 고급 토글이 실제로 세액을 바꾸는지.
 * 종전에는 엔진이 `dividendDeduction = 0` 상수였고 **입력 경로가 아예 없었다**.
 */
test("§34의3⑮1호 배당공제 — 1,200,000,000 → 1,080,000,000", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2025");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("100000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("10000000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("10000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("2000000000");

  const shareholders: [string, string, string][] = [
    ["갑", "self", "60"],
    ["기타", "other", "40"],
  ];
  for (let i = 0; i < shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < shareholders.length; i++) {
    const [name, rel, pct] = shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
  }

  const sales: [string, string, "y" | "n"][] = [
    ["특수법인", "80000000000", "y"],
    ["기타매출", "20000000000", "n"],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption("");
  }

  // §⑮ 고급 토글 ON → 분모(배당가능이익) + 주주별 배당소득
  await dialog.getByTestId("rc-dividend-toggle").click();
  await dialog.getByTestId("rc-distributable-profit").fill("5000000000");
  await dialog.getByTestId("rc-div-benef-0").fill("300000000");

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  // 300,000,000 × 1,200,000,000 ÷ (5,000,000,000 × 60%) = 120,000,000 공제
  await expect(page.getByTestId("deemed-result-value")).toContainText("1,080,000,000");
  await expect(page.getByTestId("rc-dividend-deduction-0")).toContainText("120,000,000");
});

/**
 * X-1-e · RC-6-g — 과세요건 **미충족** 조기반환.
 *
 * `related-corp.ts`의 조기반환 블록은 `applied:false` · `deemedGiftValue:0` ·
 * `aggregationExcluded:true` · `recipientBreakdown:[]`을 독자적으로 구성하고 UI는
 * 「증여세 미적용」 배너를 띄운다. 그런데 이 분기를 밟는 테스트가 **E2E에도 vitest에도 0건**이었다 —
 * §45의3 E2E 3건이 전부 요건을 «충족»하는 입력이었다. 조기반환은 하류 단계를 통째로
 * 건너뛰므로 한 필드만 어긋나도 마법사 이관·합산배제까지 조용히 틀린다.
 *
 * 중소기업 정상거래비율은 50%다 — 특수관계법인 매출 400억 / 총매출 1,000억 = 40% ≤ 50%.
 */
test("§45의3 과세요건 미충족(거래비율 40% ≤ 정상거래비율 50%) → 0원 + 미적용 배너", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-related_corp").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도", { exact: true }).fill("2025");
  await dialog.getByLabel("월", { exact: true }).fill("12");
  await dialog.getByLabel("일", { exact: true }).fill("31");

  await dialog.getByTestId("rc-size-small").click();
  await dialog.getByLabel("총 매출액", { exact: true }).fill("100000000000");
  await dialog.getByPlaceholder(/영업손실 시 음수/).fill("10000000000");
  await dialog.getByLabel("각 사업연도 소득금액", { exact: true }).fill("10000000000");
  await dialog.getByPlaceholder("산출세액 − 공제·감면액 (원)").fill("2000000000");

  const shareholders: [string, string, string][] = [
    ["갑", "self", "60"],
    ["기타", "other", "40"],
  ];
  for (let i = 0; i < shareholders.length; i++) await dialog.getByTestId("rc-add-shareholder").click();
  for (let i = 0; i < shareholders.length; i++) {
    const [name, rel, pct] = shareholders[i];
    const row = dialog.getByTestId(`rc-sh-row-${i}`);
    await row.getByPlaceholder("주주 이름").fill(name);
    await row.getByLabel(`주주 ${i + 1} 관계`).selectOption(rel);
    await row.getByPlaceholder("지분율").fill(pct);
  }

  const sales: [string, string, "y" | "n"][] = [
    ["특수법인", "40000000000", "y"], // 40% — 정상거래비율 50% «이하»
    ["기타매출", "60000000000", "n"],
  ];
  for (let i = 0; i < sales.length; i++) await dialog.getByTestId("rc-add-sales").click();
  for (let i = 0; i < sales.length; i++) {
    const [name, amount, related] = sales[i];
    const row = dialog.getByTestId(`rc-sales-row-${i}`);
    await row.getByPlaceholder("매출처 이름").fill(name);
    await row.getByLabel("매출액", { exact: true }).fill(amount);
    await row.getByLabel(`매출처 ${i + 1} 특수관계`).selectOption(related);
    if (related === "y") await row.getByLabel(`매출처 ${i + 1} 과세제외유형`).selectOption("");
  }

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  // ⚠️ `toContainText("0")`을 쓰지 말 것 — **substring 매칭**이라 「150,000,000」도 통과한다.
  //    이 저장소는 같은 함정으로 PR#1008이 spec을 조용히 무력화시킨 적이 있다(docs/00-pm/ci-pipeline.md).
  //    `deemed-result-value`는 `formatKRW(headValue)` 하나만 담으므로 정확 일치가 가능하다.
  await expect(page.getByTestId("deemed-result-value")).toHaveText("0");
  const banner = page.getByTestId("deemed-exclusion");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("정상거래비율 이하");
  await expect(banner).toContainText("§45의3①1호가목");
});
