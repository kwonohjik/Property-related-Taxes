import { test, expect, type Locator, type Page } from "@playwright/test";
import { captureSessionHandoff, readSessionHandoff } from "./_helpers/session-handoff";
import { waitForCalculationSaved } from "./_helpers/history-seed";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { calc, fillCase1, fillCase2, openForm, toGiftResult } from "./_helpers/rc-besshi-fill";

/**
 * E2E: §45의3 별지 제10호의3서식 PR-4 — 표시 전용 입력(인적사항·번호·관계·특수관계유형·법인구분·개시일·부표5 ①②④⑤)이 서식 칸을 채운다.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §2 Q-9·11·12·13.
 *
 * 불변(브라우저에서만 보이는 것)
 *  - 입력은 접힘 섹션이고, 비워도 계산·결과는 그대로이며 서식 칸만 빈칸 — 안 쓰면 PR-3 화면과 같다(안내 문구까지).
 *  - 계산 요청(/api/calc/gift-deemed · /api/calc/gift) 본문에 주민등록번호·사업자번호·`rcIdentity`·`relatedCorpIdentity`가 없다(Network).
 *  - 증여세 마법사 이관 항목(sessionStorage)에는 표시 전용으로 실린다 — 키는 엔진 입력 행 id이고 화면에는 id가 보이지 않는다.
 *  - 행을 지우면 그 행의 번호가 저장 상태에서도 사라진다(고아 키 정리). 이력(IndexedDB) 재개로 입력이 복원된다.
 *
 * 특수관계유형(부표4 ③) 선택값: 국세청 책자는 사례 1 ㈜강남을 「6호」, ㈜강서를 「7호」로 적었으나 그 근거(영 §2의2① 어느 요건인지)가 책자에 없다(계획서 V-8).
 * 그래서 이 spec은 책자 표기를 단정하지 않고 **임의 선택값**(㈜강남 6호 · ㈜강동 6호 · ㈜강서 7호)으로 «고른 호가 그 행의 칸에 그대로 나오는가»만 본다.
 * 번호 값은 전부 시험용 가짜 값이다.
 */

const RRN_KI = "800101-1234567";
const RRN_JB = "820202-2345678";
const BIZ = (n: number) => `${n}${n}${n}-11-1111${n}`;
const cell = (page: Page, id: string): Locator => page.getByTestId(id);

async function openIdCard(dialog: Locator): Promise<void> {
  await dialog.getByTestId("rc-id-toggle").click();
  await expect(dialog.getByTestId("rc-id-body")).toBeVisible();
}
async function type(dialog: Locator, id: string, value: string): Promise<void> {
  await dialog.getByTestId(id).fill(value);
}
async function pickDate(dialog: Locator, testId: string, y: string, m: string, d: string): Promise<void> {
  const w = dialog.getByTestId(testId);
  await w.getByLabel("연도").fill(y);
  await w.getByLabel("월").fill(m);
  await w.getByLabel("일", { exact: true }).fill(d);
}

/** 사례 1(㈜서울·중소) 표시 전용 입력 전 칸 — 주주 0 김일감 · 1 정배우 · 2 박기타 · 3 ㈜강남 · 4 ㈜동작 / 매출처 0 ㈜강남 · 1 ㈜강동 · 2 ㈜강서 · 3 ㈜강북(비특수) */
async function fillCase1Identity(dialog: Locator): Promise<void> {
  await openIdCard(dialog);
  // 중소는 법인구분이 자동 — 고르는 칸이 없다
  await expect(dialog.getByTestId("rc-id-kind-auto")).toBeVisible();
  await expect(dialog.locator('input[name="rc-id-large-kind"]')).toHaveCount(0);
  await type(dialog, "rc-id-beneficiary-name", "㈜서울");
  await type(dialog, "rc-id-beneficiary-bizno", BIZ(1));
  await type(dialog, "rc-id-beneficiary-address", "서울 중구 세종대로");
  await pickDate(dialog, "rc-id-fiscal-start", "2025", "01", "01");
  const sh: [number, string, string, "yes" | "no"][] = [
    [0, RRN_KI, "본인", "yes"],
    [1, RRN_JB, "처", "yes"],
    [2, "", "", "no"],
    [3, BIZ(3), "특수관계", "yes"],
    [4, "", "", "no"],
  ];
  for (const [i, no, rel, flag] of sh) {
    if (no) await type(dialog, `rc-id-sh-${i}-idno`, no);
    if (rel) await type(dialog, `rc-id-sh-${i}-relation`, rel);
    await dialog.getByTestId(`rc-id-sh-${i}-maxholder-${flag}`).check();
  }
  // 수증자 연락처 — 김일감(본인)·정배우(친족)에만 칸이 있다. 박기타(기타)·법인에는 없다
  await expect(dialog.getByTestId("rc-id-sh-2-email")).toHaveCount(0);
  await expect(dialog.getByTestId("rc-id-sh-3-email")).toHaveCount(0);
  await type(dialog, "rc-id-sh-0-email", "kim@example.test");
  await type(dialog, "rc-id-sh-0-address", "서울 강남구");
  await type(dialog, "rc-id-sh-0-phone", "010-1111-2222");
  // 매출처 — 특수관계법인만 칸이 있다(0·1·2). ㈜강북(3)은 비특수관계라 없다
  await expect(dialog.getByTestId("rc-id-sales-3-bizno")).toHaveCount(0);
  const partners: [number, string, string][] = [
    [0, BIZ(5), "6"],
    [1, BIZ(4), "6"],
    [2, BIZ(6), "7"],
  ];
  for (const [i, no, rel] of partners) {
    await type(dialog, `rc-id-sales-${i}-bizno`, no);
    await dialog.getByTestId(`rc-id-sales-${i}-relation`).selectOption(rel);
  }
  await type(dialog, "rc-id-sales-1-address", "경기 성남시");
  await type(dialog, "rc-id-sales-1-phone", "031-111-1111");
  await type(dialog, "rc-id-agent-name", "세무법인 가나");
  await type(dialog, "rc-id-agent-bizno", BIZ(2));
  await type(dialog, "rc-id-agent-mgmtno", "M-77");
  await type(dialog, "rc-id-agent-birth", "1970-01-01");
  await type(dialog, "rc-id-agent-phone", "02-000-0000");
  // 부표5 가 — ① 2,400,000,000 + ②(+) 150,000,000 − ②(−) 50,000,000 = ③ 2,500,000,000 · ④ 400,000,000 − ⑤ 60,000,000 = ⑥ 340,000,000 (엔진 입력과 일치)
  await type(dialog, "rc-id-st-income", "2400000000");
  await type(dialog, "rc-id-st-plus", "150000000");
  await type(dialog, "rc-id-st-minus", "50000000");
  await type(dialog, "rc-id-st-tax", "400000000");
  await type(dialog, "rc-id-st-credit", "60000000");
}

test("[PR-4 사례 1] 입력 전 칸 → 본표·부표1~5 칸 · 요청 본문에 번호 없음 · 이관 항목에 표시 전용으로 실림 · 증여세 결과 서식", async ({ page }) => {
  test.setTimeout(240_000);
  await captureSessionHandoff(page, "giftTaxResumeInput");
  const dialog = await openForm(page);
  await fillCase1(dialog);
  // 접힘 기본 + 안내(접혀 있을 때도 보인다)는 입력 카드를 열기 전에 확인
  await expect(dialog.getByTestId("rc-id-notice")).toContainText("비워도 계산·결과는 그대로");
  await expect(dialog.getByTestId("rc-id-body")).toHaveCount(0);
  await fillCase1Identity(dialog);

  const deemedReq = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/calc/gift-deemed" && r.method() === "POST");
  await calc(page);
  const deemedBody = (await deemedReq).postData() ?? "";
  // Network — 입력 카드의 값은 계산 요청에 실리지 않는다
  for (const secret of [RRN_KI, RRN_JB, BIZ(1), BIZ(3), BIZ(4), "kim@example.test", "rcIdentity", "relatedCorpIdentity", "maxHolder", "specialRelation"]) {
    expect(deemedBody, secret).not.toContain(secret);
  }

  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("29,160,000"); // 계산은 입력 유무와 무관(책자 일치)
  await page.getByTestId("rc-form-section").getByRole("button", { name: /펼치기/ }).click();

  // 본표 — ③④⑤ 수증자(김일감) · ⑥ 엔진 값 + ⑦⑧ · ⑨⑩⑪ · ⑫~⑯
  await expect(cell(page, "rc-form-main-②")).toHaveText("김일감");
  await expect(cell(page, "rc-form-main-③")).toHaveText(RRN_KI);
  await expect(cell(page, "rc-form-main-④")).toHaveText("kim@example.test");
  await expect(cell(page, "rc-form-main-⑤")).toHaveText("서울 강남구");
  await expect(cell(page, "rc-form-main-donee-phone")).toHaveText("010-1111-2222");
  await expect(cell(page, "rc-form-main-⑥")).toHaveText("㈜강동");
  await expect(cell(page, "rc-form-main-⑦")).toHaveText(BIZ(4));
  await expect(cell(page, "rc-form-main-⑧")).toHaveText("경기 성남시");
  await expect(cell(page, "rc-form-main-provider-phone")).toHaveText("031-111-1111");
  await expect(cell(page, "rc-form-main-⑨")).toHaveText("㈜서울");
  await expect(cell(page, "rc-form-main-⑩")).toHaveText(BIZ(1));
  await expect(cell(page, "rc-form-main-⑪")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  for (const [n, v] of [["⑫", "세무법인 가나"], ["⑬", BIZ(2)], ["⑭", "M-77"], ["⑮", "1970-01-01"], ["⑯", "02-000-0000"]] as const) {
    await expect(cell(page, `rc-form-main-${n}`)).toHaveText(v);
  }
  await expect(cell(page, "rc-form-main-notes")).not.toContainText("입력하지 않아 비워 두었");
  // 수증자를 정배우로 바꾸면 ③④⑤는 정배우의 값(김일감의 값이 섞이지 않는다)
  await page.getByTestId("rc-donee-selector").selectOption("1");
  await expect(cell(page, "rc-form-main-②")).toHaveText("정배우");
  await expect(cell(page, "rc-form-main-③")).toHaveText(RRN_JB);
  await expect(cell(page, "rc-form-main-④")).toHaveText("");
  await page.getByTestId("rc-donee-selector").selectOption("0");

  // 부표1 — 가 ①~⑤ · ㉠ 「포함」 행만(김일감·정배우·㈜강남) + ⑨ 계 75.00% · ㉡ · 다 · 라
  await expect(cell(page, "rc-form-s1-①")).toHaveText("㈜서울");
  await expect(cell(page, "rc-form-s1-②")).toHaveText(BIZ(1));
  await expect(cell(page, "rc-form-s1-③")).toHaveText("서울 중구 세종대로");
  await expect(cell(page, "rc-form-s1-④")).toHaveText("2025.01.01. ~ 2025.12.31.");
  await expect(cell(page, "rc-form-s1-⑤")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  for (const [i, name, no, rel] of [[0, "김일감", RRN_KI, "본인"], [1, "정배우", RRN_JB, "처"], [2, "㈜강남", BIZ(3), "특수관계"]] as const) {
    await expect(cell(page, `rc-form-s1-row${i}-⑥`)).toHaveText(name);
    await expect(cell(page, `rc-form-s1-row${i}-⑦`)).toHaveText(no);
    await expect(cell(page, `rc-form-s1-row${i}-⑧`)).toHaveText(rel);
  }
  await expect(cell(page, "rc-form-s1-row3-⑥")).toHaveText(""); // 박기타·㈜동작은 「포함 안 함」이라 표 밖
  await expect(cell(page, "rc-form-s1-sum-⑨")).toHaveText("75.00%");
  await expect(cell(page, "rc-form-s1-maxholder-note")).toHaveCount(0);
  await expect(cell(page, "rc-form-s1-㉢")).toHaveText("김일감"); // 엔진 판정 그대로
  await expect(cell(page, "rc-form-s1-⑪-bizno")).toContainText(BIZ(3));
  await expect(cell(page, "rc-form-s1-donee0-⑱")).toHaveText(RRN_KI);
  await expect(cell(page, "rc-form-s1-donee0-⑲")).toHaveText("지배주주");
  await expect(cell(page, "rc-form-s1-donee1-⑱")).toHaveText(RRN_JB);
  await expect(cell(page, "rc-form-s1-donee1-⑲")).toHaveText("처");
  await expect(cell(page, "rc-form-s1-㉔")).toHaveText("㈜강동");
  await expect(cell(page, "rc-form-s1-㉕")).toHaveText(BIZ(4));
  await expect(cell(page, "rc-form-s1-㉖")).toHaveText("6호");
  await expect(cell(page, "rc-form-s1-missing-note")).toHaveCount(0); // 모든 종류를 채웠다
  // 부표2·3 — 번호·관계
  await expect(cell(page, "rc-form-s2-0-blk0-⑪-bizno")).toContainText(BIZ(3));
  await expect(cell(page, "rc-form-s2-0-blk0-row0-⑭")).toHaveText(RRN_KI);
  await expect(cell(page, "rc-form-s2-0-blk0-row1-⑭")).toHaveText(RRN_JB);
  await expect(cell(page, "rc-form-s3-0-blk0-①-bizno")).toContainText(BIZ(3));
  await expect(cell(page, "rc-form-s3-0-blk0-row0-④")).toHaveText(RRN_KI);
  await expect(cell(page, "rc-form-s3-0-sum0-㉔")).toHaveText("지배주주");
  await expect(cell(page, "rc-form-s3-0-sum1-㉔")).toHaveText("처");
  // 부표4 — ② 사업자번호 · ③ 특수관계유형(고른 호 그대로 — 책자 표기를 단정하지 않는다) · ⑭ 대표증여자(㈜강동)
  for (const [i, no, rel] of [[0, BIZ(5), "6호"], [1, BIZ(4), "6호"], [2, BIZ(6), "7호"]] as const) {
    await expect(cell(page, `rc-form-s4-0-row${i}-②`)).toHaveText(no);
    await expect(cell(page, `rc-form-s4-0-row${i}-③`)).toHaveText(rel);
  }
  await expect(cell(page, "rc-form-s4-0-14")).toHaveText(BIZ(4));
  // 부표5 — ①②④⑤ 채움 · ③⑥은 엔진 입력값 그대로 · 맞으니 안내 없음
  await expect(cell(page, "rc-form-s5-0-①")).toHaveText("2,400,000,000");
  await expect(cell(page, "rc-form-s5-0-②+")).toHaveText("150,000,000");
  await expect(cell(page, "rc-form-s5-0-②−")).toHaveText("50,000,000");
  await expect(cell(page, "rc-form-s5-0-③")).toHaveText("2,500,000,000");
  await expect(cell(page, "rc-form-s5-0-④")).toHaveText("400,000,000");
  await expect(cell(page, "rc-form-s5-0-⑤")).toHaveText("60,000,000");
  await expect(cell(page, "rc-form-s5-0-⑥")).toHaveText("340,000,000");
  await expect(cell(page, "rc-form-s5-0-income-mismatch")).toHaveCount(0);
  await expect(cell(page, "rc-form-s5-0-tax-mismatch")).toHaveCount(0);

  // ── 이관 → 증여세 결과 ──
  await toGiftResult(page);
  const payload = JSON.parse(await readSessionHandoff(page, "giftTaxResumeInput")) as {
    giftItems: { relatedCorpIdentity?: { beneficiaryName: string; parties: Record<string, { idNo: string }>; partners: Record<string, { bizNo: string }> } }[];
  };
  const id = payload.giftItems[0].relatedCorpIdentity;
  expect(id?.beneficiaryName).toBe("㈜서울");
  // 표시 전용으로 이관 항목에 실린다 — 키는 행 id(입력 순서가 아니다)이고 값은 입력한 그대로
  expect(Object.values(id?.parties ?? {}).map((p) => p.idNo).filter(Boolean).sort()).toEqual([RRN_KI, RRN_JB, BIZ(3)].sort());
  expect(Object.values(id?.partners ?? {}).map((p) => p.bizNo).filter(Boolean).sort()).toEqual([BIZ(4), BIZ(5), BIZ(6)].sort());
  expect(Object.keys(id?.parties ?? {}).every((k) => /^[0-9a-f-]{36}$/.test(k))).toBe(true); // 엔진 입력 행 id(uuid) — 인덱스가 아니다

  const giftReq = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/calc/gift" && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift" });
  const giftBody = (await giftReq).postData() ?? "";
  expect(giftBody).toContain("deemed_profit");
  for (const secret of [RRN_KI, RRN_JB, BIZ(1), BIZ(3), BIZ(4), "kim@example.test", "relatedCorpIdentity", "relatedCorpForm", "세무법인 가나"]) {
    expect(giftBody, secret).not.toContain(secret);
  }

  await page.getByTestId("rc-form-gift-section").getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-③")).toHaveText(RRN_KI);
  await expect(cell(page, "rc-form-main-⑨")).toHaveText("㈜서울");
  await expect(cell(page, "rc-form-main-⑦")).toHaveText(BIZ(4));
  await expect(cell(page, "rc-form-main-⑪")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  await expect(cell(page, "rc-form-s1-④")).toHaveText("2025.01.01. ~ 2025.12.31.");
  await expect(cell(page, "rc-form-s1-sum-⑨")).toHaveText("75.00%");
  await expect(cell(page, "rc-form-s4-0-row2-③")).toHaveText("7호");
  await expect(cell(page, "rc-form-s5-0-①")).toHaveText("2,400,000,000");
  // 세액 칸·Q-6 가드는 입력과 무관 — 책자 값 그대로
  await expect(cell(page, "rc-form-main-㉖")).toHaveText("2,916,000");
  await expect(cell(page, "rc-form-main-㉚")).toHaveText("2,828,520");
});

test("[PR-4 사례 2] 일반 규모 — 법인구분 선택(비움이 기본) · 개시일 비움 · ㉠ 일부 응답이면 계 없음 + 안내 · 부표5 불일치는 안내만", async ({ page }) => {
  test.setTimeout(240_000);
  const dialog = await openForm(page);
  await fillCase2(dialog);
  await openIdCard(dialog);

  // ⑪ — large만 선택 칸. 기본은 「비움」(자동 「일반」이 아니다)
  await expect(dialog.getByTestId("rc-id-kind-auto")).toHaveCount(0);
  await expect(dialog.getByTestId("rc-id-large-kind-none")).toBeChecked();
  await expect(dialog.locator('input[name="rc-id-large-kind"]')).toHaveCount(3);
  await dialog.getByTestId("rc-id-large-kind-general").check();
  await type(dialog, "rc-id-beneficiary-name", "㈜광주");
  // ㉠ — 김납세만 「포함」으로 답한다(일부 응답)
  await type(dialog, "rc-id-sh-0-idno", "700101-1000000");
  await type(dialog, "rc-id-sh-0-relation", "본인");
  await dialog.getByTestId("rc-id-sh-0-maxholder-yes").check();
  // 상위 전용 법인(㈜목포)의 사업자번호 — 주주 행이 없는 노드 키
  await type(dialog, "rc-id-up-0-idno", BIZ(8));
  // 매출처: 0 ㈜군산 · 1 ㈜남원 · 2 ㈜전주 · 3 ㈜순천(⑩3호 · 특수관계) / ㈜해남(비특수)은 칸 없음
  await expect(dialog.getByTestId("rc-id-sales-4-bizno")).toHaveCount(0);
  await type(dialog, "rc-id-sales-3-bizno", BIZ(7));
  await dialog.getByTestId("rc-id-sales-3-relation").selectOption("7");
  // 부표5 — ① 25,500,000,000 + 50,000,000 − 150,000,000 = 25,400,000,000 ≠ ③ 25,600,000,000 · ④ 4,400,000,000 − 30,000,000 = 4,370,000,000 ≠ ⑥ 4,360,000,000
  await type(dialog, "rc-id-st-income", "25500000000");
  await type(dialog, "rc-id-st-plus", "50000000");
  await type(dialog, "rc-id-st-minus", "150000000");
  await type(dialog, "rc-id-st-tax", "4400000000");
  await type(dialog, "rc-id-st-credit", "30000000");

  await calc(page);
  await expect(page.getByTestId("deemed-result-value")).toContainText("3,652,485,176"); // 불일치 입력이 계산을 막지도 바꾸지도 않는다
  await page.getByTestId("rc-form-section").getByRole("button", { name: /펼치기/ }).click();

  await expect(cell(page, "rc-form-main-⑪")).toHaveText("1.상호[ ], 2.일반[○], 3.중견[ ], 4.중소[ ]");
  await expect(cell(page, "rc-form-s1-⑤")).toHaveText("1.상호[ ], 2.일반[○], 3.중견[ ], 4.중소[ ]");
  await expect(cell(page, "rc-form-main-notes")).not.toContainText("일반 규모");
  await expect(cell(page, "rc-form-s1-④")).toHaveText("~ 2025.12.31."); // 개시일을 비우면 종료일만 — 되메우지 않는다
  await expect(cell(page, "rc-form-s1-missing-note")).toContainText("개시일");
  await expect(cell(page, "rc-form-s1-missing-note")).toContainText("입력하지 않아 비워 둔 칸");
  // ㉠ 일부 응답 — 김납세 행만, ⑨ 계 비움 + 안내
  await expect(cell(page, "rc-form-s1-row0-⑥")).toHaveText("김납세");
  await expect(cell(page, "rc-form-s1-row0-⑦")).toHaveText("700101-1000000");
  await expect(cell(page, "rc-form-s1-row1-⑥")).toHaveText("");
  await expect(cell(page, "rc-form-s1-sum-⑨")).toHaveText("");
  await expect(cell(page, "rc-form-s1-maxholder-note")).toContainText("일부 주주만 응답해 계를 적지 않았습니다");
  // 부표4 ③ — 순천만 입력(자동 도출 없음)
  await expect(page.locator('[data-testid^="rc-form-s4-0-row"][data-testid$="-③"]').filter({ hasText: "7호" })).toHaveCount(1);
  // 부표5 — 시트 3장 모두 같은 ①②④⑤ + 불일치 안내(③⑥ 칸은 엔진 입력 그대로)
  for (let i = 0; i < 3; i++) {
    await expect(cell(page, `rc-form-s5-${i}-①`)).toHaveText("25,500,000,000");
    await expect(cell(page, `rc-form-s5-${i}-③`)).toHaveText("25,600,000,000");
    await expect(cell(page, `rc-form-s5-${i}-⑥`)).toHaveText("4,360,000,000");
    await expect(cell(page, `rc-form-s5-${i}-income-mismatch`)).toContainText("25,400,000,000");
    await expect(cell(page, `rc-form-s5-${i}-tax-mismatch`)).toContainText("4,370,000,000");
  }
  // 상위 전용 법인 번호가 부표2·3 어딘가의 법인 칸에 실린다
  await expect(page.getByTestId("rc-form-section")).toContainText(BIZ(8));
});

test("[PR-4] 입력 카드를 안 쓰면 PR-3 화면(안내 문구 포함) 그대로 — 접힘 기본, 열었다 닫아도 변화 없음", async ({ page }) => {
  test.setTimeout(240_000);
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await expect(dialog.getByTestId("rc-id-body")).toHaveCount(0);
  await dialog.getByTestId("rc-id-toggle").click();
  await dialog.getByTestId("rc-id-toggle").click();
  await expect(dialog.getByTestId("rc-id-body")).toHaveCount(0);
  await calc(page);
  await page.getByTestId("rc-form-section").getByRole("button", { name: /펼치기/ }).click();
  await expect(cell(page, "rc-form-main-③")).toHaveText("");
  await expect(cell(page, "rc-form-main-notes")).toContainText("입력하지 않아");
  await expect(cell(page, "rc-form-s1-missing-note")).toContainText("입력하지 않아");
  await expect(cell(page, "rc-form-s1-④")).toHaveText("~ 2025.12.31.");
  await expect(cell(page, "rc-form-s1-row0-⑥")).toHaveText("김일감");
  await expect(cell(page, "rc-form-s1-row3-⑥")).toHaveText("㈜강남"); // ㉠ 후보 전체(응답이 없으면 PR-3 표시)
  await expect(cell(page, "rc-form-s1-sum-⑨")).toHaveText("");
  await expect(cell(page, "rc-form-s5-0-①")).toHaveText("");
});

test("[PR-4] 행을 지우면 그 행의 번호가 저장 상태에서 사라지고(고아 키 정리), 이력(IndexedDB) 재개로 남은 입력이 복원된다", async ({ page }) => {
  test.setTimeout(240_000);
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await dialog.getByTestId("rc-add-shareholder").click(); // 6번째(이름 없음) 주주 행
  await openIdCard(dialog);
  await type(dialog, "rc-id-sh-0-idno", RRN_KI);
  await type(dialog, "rc-id-beneficiary-name", "㈜서울");
  await type(dialog, "rc-id-sh-5-idno", "999999-9999999"); // 곧 지울 행의 번호
  await dialog.getByLabel("주주 6 삭제").click();
  await expect(dialog.getByTestId("rc-id-sh-row-5")).toHaveCount(0);
  await calc(page); // 계산·저장은 이 한 번뿐이라 저장 record도 하나다
  await waitForCalculationSaved(page, "gift_deemed");
  const readSaved = () =>
    page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const req = indexedDB.open("KoreanTaxCalcLocal");
          req.onsuccess = () => {
            const all = req.result.transaction("calculations", "readonly").objectStore("calculations").getAll();
            all.onsuccess = () => {
              const recs = (all.result as { taxType: string; inputData?: { rcIdentity?: unknown } }[]).filter((r) => r.taxType === "gift_deemed");
              resolve(JSON.stringify({ count: recs.length, rcIdentity: recs[0]?.inputData?.rcIdentity ?? null }));
            };
          };
        }),
    );
  await expect.poll(readSaved).toContain(RRN_KI);
  const saved = await readSaved();
  expect(saved).toContain('"count":1');
  expect(saved).toContain("㈜서울");
  expect(saved).not.toContain("999999-9999999");

  await page.goto("/history");
  await page.locator('[data-testid^="resume-"]').first().click();
  await expect(page).toHaveURL(/\/calc\/gift-deemed/);
  await page.getByTestId("deemed-edit-btn").click();
  const re = page.getByTestId("deemed-detail-dialog");
  await openIdCard(re);
  await expect(re.getByTestId("rc-id-sh-0-idno")).toHaveValue(RRN_KI);
  await expect(re.getByTestId("rc-id-beneficiary-name")).toHaveValue("㈜서울");
  await expect(re.getByTestId("rc-id-sh-row-5")).toHaveCount(0);
});
