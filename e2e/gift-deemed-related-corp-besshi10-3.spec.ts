import { test, expect, type Locator, type Page } from "@playwright/test";
import { captureSessionHandoff, readSessionHandoff } from "./_helpers/session-handoff";
import { calcAndWaitResult } from "./_helpers/tax-flow";

/**
 * E2E: §45의3 별지 제10호의3서식 본표·부표1·2·3·4·5 — 국세청 「2026년 일감몰아주기 증여세 신고안내」 작성사례 [1]·[2].
 * testid는 현행 서식 칸 번호(`rc-form-main-⑱-direct` …)다 — 책자 본표의 구 번호(⑫ 증여일 …)와 다르다(계획서 F-2).
 * 비율 표기는 책자대로: 본표 ⑲ 항상 둘째 자리 · 본표 ⑳ 정수는 정수 · 부표5 전부 둘째 자리 · 부표4 ⑬⑯ 둘째 자리·⑮ 정수는 정수(60%).
 * 부표4·5는 시트(출자관계 묶음) 단위 — 사례 1은 직접 + ㈜강남 경유가 한 장, 사례 2는 세 장(Q-4). 본표 ⑥ 증여자는 「대표증여자 외 n」(Q-7).
 * 부표1·2·3(PR-3): 부표1 `rc-form-s1-…` · 부표2 `rc-form-s2-{장}-blk{k}-…`(작성 대상일 때만) · 부표3 `rc-form-s3-{장}-…`. ⑲⑳㉑은 해당 칸 전부 ○(Q-10 — 책자는 ⑲만).
 * 서식 작성 순서 본표 → 부표1 → 부표2 → 부표3 → 부표4 → 부표5(DOM 순서도 확인).
 * 화면 앵커: `__tests__/components/related-corp-besshi-10-3-form.test.tsx` · `-schedule4.test.tsx` · `-schedule123.test.tsx` (같은 값을 렌더로 고정).
 *
 * ㉚ 1원 차(사례 2): 책자 1,325,255,310 ↔ 엔진 1,325,255,311. 책자 자신의 ㉖−㉗(1,366,242,588 − 40,987,277)이 …311이라
 * 책자 쪽 1원 오기로 판단(계획서 F-7·Q-5) — 엔진 값을 쓰고 tolerance는 두지 않는다.
 */

type Sh = [name: string, rel: "self" | "relative" | "other", pct: string, kind: "person" | "corp"];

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

/** 서식 카드 안 DOM 순서 — 앞 id가 뒤 id보다 문서에서 앞서는가(서식 작성 순서) */
async function inDocumentOrder(page: Page, ids: string[]): Promise<boolean> {
  return page.evaluate((list) => {
    const els = list.map((id) => document.querySelector(`[data-testid="${id}"]`));
    if (els.some((e) => e === null)) return false;
    return els.every((e, i) => i === 0 || (els[i - 1]!.compareDocumentPosition(e!) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
  }, ids);
}

/** 서식 카드 펼침 후 칸 텍스트 */
const cell = (page: Page, id: string): Locator => page.getByTestId(id);

/** 책자 사례 1 — ㈜서울(중소). 김일감 직접 30 + 강남 경유 7 + 동작 경유 1(한계보유비율 10% 우선 차감 → 간접 초과 0) / 정배우 직접 10 + 강남 경유 14 */
async function fillCase1(dialog: Locator): Promise<void> {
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
async function fillCase2(dialog: Locator): Promise<void> {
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
async function toGiftResult(page: Page): Promise<void> {
  await page.getByTestId("deemed-to-wizard").click();
  await page.waitForURL(/\/calc\/gift-tax/);
  await page.locator("select").first().selectOption("other");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
}

test("[책자 작성사례1] 중소 ㈜서울 — 본표 직접 행·간접 행 공란(김일감) / 정배우 선택 시 직접+간접 · 부표5 · 증여세 결과 ㉚ 2,828,520", async ({ page }) => {
  test.setTimeout(180_000);
  await captureSessionHandoff(page, "giftTaxResumeInput");
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await calc(page);

  // 합계 29,160,000(김일감) + 37,800,000(정배우)
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("29,160,000");
  await expect(page.getByTestId("rc-recipient-row-1")).toContainText("37,800,000");

  // 서식 카드 — 기본 접힘, 펼치면 본표·부표5
  const section = page.getByTestId("rc-form-section");
  await section.getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-②")).toHaveText("김일감");
  await expect(cell(page, "rc-form-main-⑪")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  await expect(cell(page, "rc-form-main-⑰")).toHaveText("2025.12.31.");
  await expect(cell(page, "rc-form-main-⑱-direct")).toHaveText("1,296,000,000");
  await expect(cell(page, "rc-form-main-⑲-direct")).toHaveText("8.33%");
  await expect(cell(page, "rc-form-main-⑳-direct")).toHaveText("27%");
  await expect(cell(page, "rc-form-main-㉒-direct")).toHaveText("29,160,000");
  // 간접 행은 공란 — 한계보유비율 10%를 간접 7%가 먼저 흡수해 간접 초과분이 없다
  for (const n of ["⑱", "⑲", "⑳", "㉑", "㉒"]) await expect(cell(page, `rc-form-main-${n}-indirect`)).toHaveText("");
  await expect(cell(page, "rc-form-main-㉒-total")).toHaveText("29,160,000");
  // 세액 칸은 증여세 결과 화면에서 — 여기서는 빈칸
  await expect(cell(page, "rc-form-main-㉚")).toHaveText("");
  // 부표5 [1] 직접출자 — ③ 2,500,000,000 · ⑥ 340,000,000 · ⑦ 1,800,000,000 · ⑧ 60.00% · ⑨ 1,296,000,000 · ⑭ 58.33% · ⑮ 8.33% · ⑰ 30.00% · ⑳ 27.00% · ㊲ 29,160,000
  await expect(cell(page, "rc-form-s5-0-③")).toHaveText("2,500,000,000");
  await expect(cell(page, "rc-form-s5-0-⑥")).toHaveText("340,000,000");
  await expect(cell(page, "rc-form-s5-0-⑦")).toHaveText("1,800,000,000");
  await expect(cell(page, "rc-form-s5-0-⑧")).toHaveText("60.00%");
  await expect(cell(page, "rc-form-s5-0-⑨")).toHaveText("1,296,000,000");
  await expect(cell(page, "rc-form-s5-0-⑭")).toHaveText("58.33%");
  await expect(cell(page, "rc-form-s5-0-⑮")).toHaveText("8.33%");
  await expect(cell(page, "rc-form-s5-0-⑰")).toHaveText("30.00%");
  await expect(cell(page, "rc-form-s5-0-⑳")).toHaveText("27.00%");
  await expect(cell(page, "rc-form-s5-0-㊲")).toHaveText("29,160,000");
  // 부표5 병합(Q-4) — 직접 + ㈜강남 경유가 한 장: ⑱ 7.00% 같은 줄 · ㉑·㉓·㊳ 공란(PR-1의 «0.00%»·«0»이 아니다) · ㊴ 29,160,000
  await expect(page.locator('[data-testid^="rc-form-s5-"][data-testid$="-title"]')).toHaveCount(0);
  await expect(cell(page, "rc-form-s5-1")).toHaveCount(0);
  await expect(cell(page, "rc-form-s5-0-⑱")).toHaveText("7.00%");
  await expect(cell(page, "rc-form-s5-0-㉑")).toHaveText("");
  await expect(cell(page, "rc-form-s5-0-㉓")).toHaveText("");
  await expect(cell(page, "rc-form-s5-0-㊳")).toHaveText("");
  await expect(cell(page, "rc-form-s5-0-㊴")).toHaveText("29,160,000");
  // 부표4 — 한 장: 행 ⑥⑦⑧⑨(책자 944~960행) · ⑩ 소계 · ⑪ ㈜강동 · ⑫ · ⑬ 66.67% · ⑮ 60% · ⑯ 58.33%
  await expect(cell(page, "rc-form-s4-1")).toHaveCount(0);
  await expect(cell(page, "rc-form-main-⑥")).toHaveText("㈜강동");
  for (const [i, name, six, seven, why, adj] of [
    [0, "㈜강남", "3,000,000,000", "", "1호", "0"],
    [1, "㈜강동", "", "3,000,000,000", "3호", "7,000,000,000"],
    [2, "㈜강서", "2,000,000,000", "", "5호", "0"],
  ] as const) {
    await expect(cell(page, `rc-form-s4-0-row${i}-①`)).toHaveText(name);
    await expect(cell(page, `rc-form-s4-0-row${i}-⑥`)).toHaveText(six);
    await expect(cell(page, `rc-form-s4-0-row${i}-⑦`)).toHaveText(seven);
    await expect(cell(page, `rc-form-s4-0-row${i}-⑧`)).toHaveText(why);
    await expect(cell(page, `rc-form-s4-0-row${i}-⑨`)).toHaveText(adj);
    await expect(cell(page, `rc-form-s4-0-row${i}-⑤`)).toHaveText("");
  }
  await expect(cell(page, "rc-form-s4-0-10-④")).toHaveText("15,000,000,000");
  await expect(cell(page, "rc-form-s4-0-10-⑥")).toHaveText("5,000,000,000");
  await expect(cell(page, "rc-form-s4-0-10-⑦")).toHaveText("3,000,000,000");
  await expect(cell(page, "rc-form-s4-0-10-⑨")).toHaveText("7,000,000,000");
  await expect(cell(page, "rc-form-s4-0-11")).toHaveText("㈜강동");
  await expect(cell(page, "rc-form-s4-0-12")).toHaveText("20,000,000,000");
  await expect(cell(page, "rc-form-s4-0-13")).toHaveText("66.67%");
  await expect(cell(page, "rc-form-s4-0-15")).toHaveText("60%");
  await expect(cell(page, "rc-form-s4-0-16")).toHaveText("58.33%");

  // 부표1 — 가: ④ 종료일만(개시일 입력 없음) · ⑤ 중소 / 나 ㉠ 직접 주주 전원 · ⑩ ㈜강남 ○ · 계 ⑨ 공란 / ㉡ 8%·14% / ㉢ 김일감 / 다 / 라
  await expect(cell(page, "rc-form-s1-④")).toHaveText("~ 2025.12.31.");
  await expect(cell(page, "rc-form-s1-⑤")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  for (const [i, name, ratio, max] of [
    [0, "김일감", "30.00%", ""],
    [1, "정배우", "10.00%", ""],
    [2, "박기타", "15.00%", ""],
    [3, "㈜강남", "35.00%", "○"],
    [4, "㈜동작", "10.00%", ""],
  ] as const) {
    await expect(cell(page, `rc-form-s1-row${i}-⑥`)).toHaveText(name);
    await expect(cell(page, `rc-form-s1-row${i}-⑨`)).toHaveText(ratio);
    await expect(cell(page, `rc-form-s1-row${i}-⑩`)).toHaveText(max);
  }
  await expect(cell(page, "rc-form-s1-sum-⑨")).toHaveText("");
  await expect(cell(page, "rc-form-s1-⑪")).toHaveText("㈜강남");
  await expect(cell(page, "rc-form-s1-⑫")).toHaveText("35.00%");
  await expect(cell(page, "rc-form-s1-ind0-⑯")).toHaveText("8%");
  await expect(cell(page, "rc-form-s1-ind1-⑯")).toHaveText("14%");
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김일감");
  await expect(cell(page, "rc-form-s1-proviso-note")).toContainText("단서");
  await expect(cell(page, "rc-form-s1-donee0-⑲")).toHaveText("지배주주");
  for (const [i, direct, indirect, total] of [[0, "30%", "7%", "37%"], [1, "10%", "14%", "24%"]] as const) {
    await expect(cell(page, `rc-form-s1-donee${i}-⑳`)).toHaveText(direct);
    await expect(cell(page, `rc-form-s1-donee${i}-㉑`)).toHaveText(indirect);
    await expect(cell(page, `rc-form-s1-donee${i}-㉒`)).toHaveText(total);
    await expect(cell(page, `rc-form-s1-donee${i}-㉓`)).toHaveText("여");
  }
  await expect(cell(page, "rc-form-s1-㉔")).toHaveText("㈜강동");
  await expect(cell(page, "rc-form-s1-㉗")).toHaveText("15,000,000,000");
  await expect(cell(page, "rc-form-s1-㉘")).toHaveText("0");
  await expect(cell(page, "rc-form-s1-㉙")).toHaveText("5,000,000,000");
  await expect(cell(page, "rc-form-s1-㉚")).toHaveText("66.67%");
  await expect(cell(page, "rc-form-s1-㉛")).toHaveText("여");
  await expect(cell(page, "rc-form-s1-missing-note")).toContainText("개시일");
  // 부표2 — 최대주주가 법인(㈜강남)이고 다른 법인주주(㈜동작)가 있어 작성: 강남 장 7%·14% / 동작 장 1%(책자 869~890행)
  await expect(cell(page, "rc-form-s2-0-title")).toHaveText("[1] ㈜강남");
  await expect(cell(page, "rc-form-s2-1-title")).toHaveText("[2] ㈜동작");
  await expect(cell(page, "rc-form-s2-0-blk0-⑫")).toHaveText("35.00%");
  await expect(cell(page, "rc-form-s2-0-blk0-row0-⑯")).toHaveText("7.00%");
  await expect(cell(page, "rc-form-s2-0-blk0-row1-⑯")).toHaveText("14.00%");
  await expect(cell(page, "rc-form-s2-1-blk0-⑫")).toHaveText("10.00%");
  await expect(cell(page, "rc-form-s2-1-blk0-row0-⑯")).toHaveText("1.00%");
  // 부표3 — 강남 ⑲○ ⑳○(Q-10 — 책자는 ⑲만) ㉑× ㉒○ · ㉕ 7.00%·14.00% / 동작 ⑲~㉒ × · ㉕ 공란(책자 892~943행)
  for (const [k, v] of [["⑲", "○"], ["⑳", "○"], ["㉑", "×"], ["㉒", "○"]] as const) await expect(cell(page, `rc-form-s3-0-${k}-1`)).toHaveText(v);
  for (const k of ["⑲", "⑳", "㉑", "㉒"]) await expect(cell(page, `rc-form-s3-1-${k}-1`)).toHaveText("×");
  await expect(cell(page, "rc-form-s3-0-sum0-㉓")).toHaveText("김일감");
  await expect(cell(page, "rc-form-s3-0-sum0-㉕")).toHaveText("7.00%");
  await expect(cell(page, "rc-form-s3-0-sum1-㉕")).toHaveText("14.00%");
  await expect(cell(page, "rc-form-s3-1-sum0-㉕")).toHaveText("");
  await expect(cell(page, "rc-form-s3-0-blk0-row0-⑥")).toHaveText("7.00%");
  await expect(cell(page, "rc-form-s3-0-q10-note")).toContainText("가장 낮은 호");
  // 서식 작성 순서 — 본표 → 부표1 → 부표2 → 부표3 → 부표4 → 부표5
  expect(await inDocumentOrder(page, ["rc-form-main-⑰", "rc-form-s1", "rc-form-s2-0", "rc-form-s2-1", "rc-form-s3-0", "rc-form-s3-1", "rc-form-s4-0", "rc-form-s5-0"])).toBe(true);

  // Q-2 — 서식은 위의 수증자 선택(rc-donee-selector)을 따른다 → 정배우: 직접+간접 두 줄 · 계 37,800,000
  await page.getByTestId("rc-donee-selector").selectOption("1");
  await expect(cell(page, "rc-form-main-②")).toHaveText("정배우");
  await expect(cell(page, "rc-form-main-⑲-direct")).toHaveText("16.67%");
  await expect(cell(page, "rc-form-main-⑳-direct")).toHaveText("10%");
  await expect(cell(page, "rc-form-main-㉒-direct")).toHaveText("27,000,000");
  await expect(cell(page, "rc-form-main-⑱-indirect")).toHaveText("1,620,000,000");
  await expect(cell(page, "rc-form-main-⑲-indirect")).toHaveText("16.67%");
  await expect(cell(page, "rc-form-main-⑳-indirect")).toHaveText("4%");
  await expect(cell(page, "rc-form-main-㉒-indirect")).toHaveText("10,800,000");
  await expect(cell(page, "rc-form-main-㉒-total")).toHaveText("37,800,000");
  // 정배우의 부표4는 김일감과 따로 — ㈜강동 ⑦ 공란(지분이 없어 ⑭3호 대상 아님) · ⑨ 10,000,000,000 · ⑮ 75% · ⑯ 66.67%. 부표5도 한 장: ⑱ 14.00% · ㉑ 4.00% · ㉓ 10,800,000 · ㊴ 37,800,000
  await expect(cell(page, "rc-form-s4-0-row1-⑦")).toHaveText("");
  await expect(cell(page, "rc-form-s4-0-row1-⑧")).toHaveText("");
  await expect(cell(page, "rc-form-s4-0-row1-⑨")).toHaveText("10,000,000,000");
  await expect(cell(page, "rc-form-s4-0-15")).toHaveText("75%");
  await expect(cell(page, "rc-form-s4-0-16")).toHaveText("66.67%");
  await expect(cell(page, "rc-form-s5-1")).toHaveCount(0);
  await expect(cell(page, "rc-form-s5-0-⑱")).toHaveText("14.00%");
  await expect(cell(page, "rc-form-s5-0-㉑")).toHaveText("4.00%");
  await expect(cell(page, "rc-form-s5-0-㉓")).toHaveText("10,800,000");
  await expect(cell(page, "rc-form-s5-0-㊴")).toHaveText("37,800,000");
  // 부표1·2·3은 수혜법인 공통(수증자와 무관) — 정배우로 바꿔도 그대로
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김일감");
  await expect(cell(page, "rc-form-s1-donee1-㉒")).toHaveText("24%");
  await expect(cell(page, "rc-form-s3-0-sum1-㉕")).toHaveText("14.00%");
  await page.getByTestId("rc-donee-selector").selectOption("0");
  await expect(cell(page, "rc-form-main-②")).toHaveText("김일감");

  // ── 이관 → 증여세 결과: 이관 항목에 서식 echo가 실리고(표시 전용), 계산 요청 본문에는 없다 ──
  await toGiftResult(page);
  const payload = JSON.parse(await readSessionHandoff(page, "giftTaxResumeInput")) as { giftItems: { marketValue: number; relatedCorpForm?: { recipientBreakdown: { recipientName: string }[] } }[] };
  expect(payload.giftItems).toHaveLength(1);
  expect(payload.giftItems[0].marketValue).toBe(29_160_000);
  expect(payload.giftItems[0].relatedCorpForm?.recipientBreakdown.map((r) => r.recipientName)).toEqual(["김일감"]);

  const reqPromise = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/calc/gift" && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift" });
  const body = (await reqPromise).postData() ?? "";
  expect(body).toContain("deemed_profit"); // 이관 항목 자체는 간다
  expect(body).not.toContain("relatedCorpForm"); // 서식 echo는 뗀다(withoutRcForm)
  expect(body).not.toContain("recipientBreakdown");

  const gift = page.getByTestId("rc-form-gift-section");
  await gift.getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-②")).toHaveText("김일감");
  await expect(cell(page, "rc-form-main-㉒-direct")).toHaveText("29,160,000");
  await expect(cell(page, "rc-form-main-㉓")).toHaveText("29,160,000");
  await expect(cell(page, "rc-form-main-㉔")).toHaveText("29,160,000");
  await expect(cell(page, "rc-form-main-㉕")).toHaveText("10%");
  await expect(cell(page, "rc-form-main-㉖")).toHaveText("2,916,000");
  await expect(cell(page, "rc-form-main-㉗")).toHaveText("87,480");
  await expect(cell(page, "rc-form-main-㉚")).toHaveText("2,828,520");
  await expect(cell(page, "rc-form-main-㉝")).toHaveText("2,828,520");
  // 증여세 결과 화면에서도 부표4가 그려진다(이관 항목의 슬림 echo — salesRows 포함) · 병합 부표5 한 장
  await expect(cell(page, "rc-form-main-⑥")).toHaveText("㈜강동");
  await expect(cell(page, "rc-form-s4-0-10-⑨")).toHaveText("7,000,000,000");
  await expect(cell(page, "rc-form-s4-0-15")).toHaveText("60%");
  await expect(cell(page, "rc-form-s5-0-㊴")).toHaveText("29,160,000");
  await expect(cell(page, "rc-form-s5-1")).toHaveCount(0);
  // 증여세 결과 화면에서도 같은 부표1·2·3 (이관 슬림 echo — controller·ownership·sec18Classification 포함)
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김일감");
  await expect(cell(page, "rc-form-s1-donee0-㉒")).toHaveText("37%");
  await expect(cell(page, "rc-form-s1-㉚")).toHaveText("66.67%");
  await expect(cell(page, "rc-form-s2-1-blk0-row0-⑯")).toHaveText("1.00%");
  await expect(cell(page, "rc-form-s3-0-⑲-1")).toHaveText("○");
  await expect(cell(page, "rc-form-s3-1-㉒-1")).toHaveText("×");
  expect(await inDocumentOrder(page, ["rc-form-main-⑰", "rc-form-s1", "rc-form-s2-0", "rc-form-s3-0", "rc-form-s4-0", "rc-form-s5-0"])).toBe(true);
});

test("[책자 작성사례2] 일반 ㈜광주 — 본표 직접 5값·간접(단순평균) 5값·계 · 부표5 3장 · 증여세 결과 ㉚ 1,325,255,311(책자 …310은 1원 오기)", async ({ page }) => {
  test.setTimeout(240_000);
  await captureSessionHandoff(page, "giftTaxResumeInput");
  const dialog = await openForm(page);
  await fillCase2(dialog);
  await calc(page);
  await expect(page.getByTestId("deemed-result-value")).toContainText("3,652,485,176");

  await page.getByTestId("rc-form-section").getByRole("button", { name: /펼치기/ }).click();
  // 본표 — 직접
  await expect(cell(page, "rc-form-main-⑪")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]"); // 일반 규모는 자동으로 채우지 않는다
  await expect(cell(page, "rc-form-main-⑱-direct")).toHaveText("16,850,400,000");
  await expect(cell(page, "rc-form-main-⑲-direct")).toHaveText("48.78%");
  await expect(cell(page, "rc-form-main-⑳-direct")).toHaveText("35%");
  await expect(cell(page, "rc-form-main-㉑-direct")).toHaveText("283,444,137");
  await expect(cell(page, "rc-form-main-㉒-direct")).toHaveText("2,593,513,863");
  // 본표 — 간접(군산·남원 단순평균 / ⑳㉑㉒ 합계)
  await expect(cell(page, "rc-form-main-⑱-indirect")).toHaveText("14,921,100,000");
  await expect(cell(page, "rc-form-main-⑲-indirect")).toHaveText("42.80%");
  await expect(cell(page, "rc-form-main-⑳-indirect")).toHaveText("18%");
  await expect(cell(page, "rc-form-main-㉑-indirect")).toHaveText("79,598,887");
  await expect(cell(page, "rc-form-main-㉒-indirect")).toHaveText("1,058,971,313");
  await expect(cell(page, "rc-form-main-㉒-total")).toHaveText("3,652,485,176");
  await expect(cell(page, "rc-form-main-note-indirect")).toContainText("⑱×⑲×⑳은 ㉒와 다를 수 있음");
  // 부표5 — 3장
  await expect(page.locator('[data-testid^="rc-form-s5-"][data-testid$="-title"]')).toHaveCount(3);
  await expect(cell(page, "rc-form-s5-0-title")).toContainText("[1] 직접출자 관계");
  await expect(cell(page, "rc-form-s5-1-title")).toContainText("㈜군산");
  await expect(cell(page, "rc-form-s5-2-title")).toContainText("㈜남원");
  for (const [i, ratio, profit, over, excl, gain] of [
    [0, "79.33%", "16,850,400,000", "48.78%", "124,000,000,000", "35.00%"],
    [1, "69.33%", "14,726,400,000", "42.12%", "184,000,000,000", "12.00%"],
    [2, "71.17%", "15,115,800,000", "43.48%", "173,000,000,000", "6.00%"],
  ] as const) {
    await expect(cell(page, `rc-form-s5-${i}-⑧`)).toHaveText(ratio);
    await expect(cell(page, `rc-form-s5-${i}-⑨`)).toHaveText(profit);
    await expect(cell(page, `rc-form-s5-${i}-⑮`)).toHaveText(over);
    await expect(cell(page, `rc-form-s5-${i}-⑬`)).toHaveText(excl);
    await expect(cell(page, `rc-form-s5-${i}-${i === 0 ? "⑳" : "㉑"}`)).toHaveText(gain);
  }
  await expect(cell(page, "rc-form-s5-0-㉘")).toHaveText("283,444,137");
  await expect(cell(page, "rc-form-s5-1-㉟")).toHaveText("79,598,887");
  await expect(cell(page, "rc-form-s5-1-㉝")).toHaveText("30.00%");
  await expect(cell(page, "rc-form-s5-1-㉞")).toHaveText("40.00%");
  await expect(cell(page, "rc-form-s5-0-㊲")).toHaveText("2,593,513,863");
  await expect(cell(page, "rc-form-s5-1-㊳")).toHaveText("664,650,713");
  await expect(cell(page, "rc-form-s5-2-㊳")).toHaveText("394,320,600");
  await expect(cell(page, "rc-form-s5-2-㊴")).toHaveText("3,652,485,176");
  await expect(cell(page, "rc-form-s5-0-㊴")).toHaveText("");
  // 본표 ⑥ 증여자(Q-7) — 대표증여자 ㈜순천 + 「외 3」(⑨ > 0인 법인 순천·전주·군산·남원 4곳)
  await expect(cell(page, "rc-form-main-⑥")).toHaveText("㈜순천 외 3");
  // 부표4 [1][2][3] — 책자 1293~1350행
  await expect(page.locator('[data-testid^="rc-form-s4-"][data-testid$="-title"]')).toHaveCount(3);
  await expect(cell(page, "rc-form-s4-0-title")).toContainText("[1] 직접출자 관계");
  await expect(cell(page, "rc-form-s4-1-title")).toContainText("㈜군산");
  await expect(cell(page, "rc-form-s4-2-title")).toContainText("㈜남원");
  // 행은 입력 순서(군산·남원·전주·순천) — 순천은 4번째 행: ⑥ 54,000,000,000 3호 ⑨ 126,000,000,000
  await expect(cell(page, "rc-form-s4-0-row3-①")).toHaveText("㈜순천");
  await expect(cell(page, "rc-form-s4-0-row3-⑥")).toHaveText("54,000,000,000");
  await expect(cell(page, "rc-form-s4-0-row3-⑧")).toHaveText("3호");
  await expect(cell(page, "rc-form-s4-0-row3-⑨")).toHaveText("126,000,000,000");
  await expect(cell(page, "rc-form-s4-0-row0-⑦")).toHaveText("40,000,000,000"); // [1] ㈜군산 ⑦ 3호
  await expect(cell(page, "rc-form-s4-0-row0-⑧")).toHaveText("3호");
  await expect(cell(page, "rc-form-s4-1-row0-⑦")).toHaveText("100,000,000,000"); // [2] ㈜군산 ⑦ 1호
  await expect(cell(page, "rc-form-s4-1-row0-⑧")).toHaveText("1호");
  await expect(cell(page, "rc-form-s4-1-row0-⑨")).toHaveText("0");
  await expect(cell(page, "rc-form-s4-2-row1-⑦")).toHaveText("70,000,000,000"); // [3] ㈜남원 ⑦ 1호
  await expect(cell(page, "rc-form-s4-2-row1-⑧")).toHaveText("1호");
  for (const [i, six, seven, nine, r15, r16] of [
    [0, "54,000,000,000", "70,000,000,000", "256,000,000,000", "79.33%", "53.78%"],
    [1, "54,000,000,000", "130,000,000,000", "196,000,000,000", "69.33%", "47.12%"],
    [2, "54,000,000,000", "119,000,000,000", "207,000,000,000", "71.17%", "48.48%"],
  ] as const) {
    await expect(cell(page, `rc-form-s4-${i}-10-④`)).toHaveText("380,000,000,000");
    await expect(cell(page, `rc-form-s4-${i}-10-⑥`)).toHaveText(six);
    await expect(cell(page, `rc-form-s4-${i}-10-⑦`)).toHaveText(seven);
    await expect(cell(page, `rc-form-s4-${i}-10-⑨`)).toHaveText(nine);
    await expect(cell(page, `rc-form-s4-${i}-11`)).toHaveText("㈜순천");
    await expect(cell(page, `rc-form-s4-${i}-12`)).toHaveText("600,000,000,000");
    await expect(cell(page, `rc-form-s4-${i}-13`)).toHaveText("59.71%");
    await expect(cell(page, `rc-form-s4-${i}-15`)).toHaveText(r15);
    await expect(cell(page, `rc-form-s4-${i}-16`)).toHaveText(r16);
  }

  // 부표1 — 사례 2: ㉡ 비움(최대주주가 개인 김납세) · ㉢ 김납세 · 다 김납세 35/18/53 여 · 김자녀 1.35/1.35 부 · 라 ㈜순천 외 3 · 59.71%(책자 1193~1225행)
  await expect(cell(page, "rc-form-s1-⑤")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
  await expect(cell(page, "rc-form-s1-row0-⑥")).toHaveText("김납세");
  await expect(cell(page, "rc-form-s1-row0-⑩")).toHaveText("○");
  await expect(cell(page, "rc-form-s1-⑪")).toHaveText("");
  await expect(cell(page, "rc-form-s1-ind-note")).toContainText("법인이 아니어서");
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김납세");
  await expect(cell(page, "rc-form-s1-proviso-note")).toHaveCount(0);
  for (const [i, name, direct, indirect, total, yes] of [
    [0, "김납세", "35%", "18%", "53%", "여"],
    [1, "김자녀", "", "1.35%", "1.35%", "부"],
  ] as const) {
    await expect(cell(page, `rc-form-s1-donee${i}-⑰`)).toHaveText(name);
    await expect(cell(page, `rc-form-s1-donee${i}-⑳`)).toHaveText(direct);
    await expect(cell(page, `rc-form-s1-donee${i}-㉑`)).toHaveText(indirect);
    await expect(cell(page, `rc-form-s1-donee${i}-㉒`)).toHaveText(total);
    await expect(cell(page, `rc-form-s1-donee${i}-㉓`)).toHaveText(yes);
  }
  await expect(cell(page, "rc-form-s1-㉔")).toHaveText("㈜순천 외 3");
  await expect(cell(page, "rc-form-s1-㉗")).toHaveText("380,000,000,000");
  await expect(cell(page, "rc-form-s1-㉙")).toHaveText("54,000,000,000");
  await expect(cell(page, "rc-form-s1-㉚")).toHaveText("59.71%");
  await expect(cell(page, "rc-form-s1-㉛")).toHaveText("여");
  // 부표2 — 작성 대상 아님(최대주주가 개인) → 그리지 않는다
  await expect(cell(page, "rc-form-s2-0")).toHaveCount(0);
  // 부표3 — 군산 장(1·2차: ⑤ 40%·15% → ⑥ 12%·4.50% / ⑪ 30% → ⑫ 1.35%) · ⑲⑳㉑㉒ ○(Q-10 — 책자는 ⑲만) · ㉕ 12%·1.35% / 남원 장 6%
  await expect(cell(page, "rc-form-s3-0-title")).toHaveText("[1] ㈜군산");
  await expect(cell(page, "rc-form-s3-1-title")).toHaveText("[2] ㈜남원");
  await expect(cell(page, "rc-form-s3-0-blk0-②")).toHaveText("30.00%");
  await expect(cell(page, "rc-form-s3-0-blk0-row0-⑥")).toHaveText("12.00%");
  await expect(cell(page, "rc-form-s3-0-blk0-row1-③")).toHaveText("㈜목포");
  await expect(cell(page, "rc-form-s3-0-blk0-row1-⑥")).toHaveText("4.50%");
  await expect(cell(page, "rc-form-s3-0-blk1-⑦")).toHaveText("㈜목포");
  await expect(cell(page, "rc-form-s3-0-blk1-row0-⑫")).toHaveText("1.35%");
  for (const k of ["⑲", "⑳", "㉑", "㉒"]) await expect(cell(page, `rc-form-s3-0-${k}-1`)).toHaveText("○");
  await expect(cell(page, "rc-form-s3-0-⑲-2")).toHaveText("○");
  await expect(cell(page, "rc-form-s3-0-⑳-2")).toHaveText("×");
  await expect(cell(page, "rc-form-s3-0-㉒-2")).toHaveText("○");
  await expect(cell(page, "rc-form-s3-0-sum0-㉕")).toHaveText("12.00%");
  await expect(cell(page, "rc-form-s3-0-sum1-㉓")).toHaveText("김자녀");
  await expect(cell(page, "rc-form-s3-0-sum1-㉕")).toHaveText("1.35%");
  await expect(cell(page, "rc-form-s3-1-blk0-row0-⑥")).toHaveText("6.00%");
  await expect(cell(page, "rc-form-s3-1-sum0-㉕")).toHaveText("6.00%");
  expect(await inDocumentOrder(page, ["rc-form-main-⑰", "rc-form-s1", "rc-form-s3-0", "rc-form-s3-1", "rc-form-s4-0", "rc-form-s4-2", "rc-form-s5-0", "rc-form-s5-2"])).toBe(true);

  // ── 증여세 결과 ──
  await toGiftResult(page);
  await calcAndWaitResult(page, { taxType: "gift" });
  await page.getByTestId("rc-form-gift-section").getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-㉓")).toHaveText("3,652,485,176");
  await expect(cell(page, "rc-form-main-㉕")).toHaveText("50%");
  await expect(cell(page, "rc-form-main-㉖")).toHaveText("1,366,242,588");
  await expect(cell(page, "rc-form-main-㉗")).toHaveText("40,987,277");
  await expect(cell(page, "rc-form-main-㉚")).toHaveText("1,325,255,311");
  await expect(cell(page, "rc-form-main-㉝")).toHaveText("1,325,255,311");
  await expect(cell(page, "rc-form-main-⑥")).toHaveText("㈜순천 외 3");
  await expect(cell(page, "rc-form-s4-2-10-⑨")).toHaveText("207,000,000,000");
  await expect(cell(page, "rc-form-s5-2-㊴")).toHaveText("3,652,485,176");
  // 증여세 결과 화면에서도 같은 부표1·3 (부표2는 작성 대상 아님)
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김납세");
  await expect(cell(page, "rc-form-s1-donee1-㉓")).toHaveText("부");
  await expect(cell(page, "rc-form-s3-0-sum0-㉕")).toHaveText("12.00%");
  await expect(cell(page, "rc-form-s3-0-㉑-1")).toHaveText("○");
  await expect(cell(page, "rc-form-s2-0")).toHaveCount(0);
});

test("[Q-6] 마법사에서 이관 금액을 바꾸면 서식 ㉓~㉝ 세액 칸은 빈칸 + 안내 — ㉒ 증여재산가액은 서식 echo 그대로", async ({ page }) => {
  test.setTimeout(180_000);
  await captureSessionHandoff(page, "giftTaxResumeInput");
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await calc(page);
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("29,160,000");

  await page.getByTestId("deemed-to-wizard").click();
  await page.waitForURL(/\/calc\/gift-tax/);
  await page.locator("select").first().selectOption("other");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
  // 이관 항목 금액을 29,160,000 → 30,000,000으로 바꾼다
  await page.getByTestId("estate-table-row-deemed-rc-김일감").click();
  const mv = page.getByLabel("시가 (매매·수용·경매가액)");
  await mv.click();
  await mv.press("ControlOrMeta+a"); // 전체 선택 후 덮어쓴다
  await mv.pressSequentially("30000000");
  await page.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });

  await page.getByTestId("rc-form-gift-section").getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-㉒-direct")).toHaveText("29,160,000"); // 서식 echo 그대로
  for (const n of ["㉓", "㉔", "㉕", "㉖", "㉗", "㉚", "㉝"]) await expect(cell(page, `rc-form-main-${n}`)).toHaveText("");
  await expect(cell(page, "rc-form-main-notes")).toContainText("이관 금액을 바꿔");
  await expect(cell(page, "rc-form-main-notes")).toContainText("30,000,000원");
});
