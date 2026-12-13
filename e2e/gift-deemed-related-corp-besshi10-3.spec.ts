import { test, expect, type Locator, type Page } from "@playwright/test";
import { captureSessionHandoff, readSessionHandoff } from "./_helpers/session-handoff";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { calc, fillCase1, fillCase2, openForm, toGiftResult } from "./_helpers/rc-besshi-fill";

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
  // 부표3 — 강남 ⑲○ ⑳○(Q-10 — 책자는 ⑲만) ㉑× ㉒○ · ㉕ 7.00%·14.00% / 동작 ⑲㉒ × ⑳㉑ 공란 · ㉕ 공란(책자 892~943행)
  for (const [k, v] of [["⑲", "○"], ["⑳", "○"], ["㉑", "×"], ["㉒", "○"]] as const) await expect(cell(page, `rc-form-s3-0-${k}-1`)).toHaveText(v);
  // 동작(㉒ 비해당) 장 — ⑲·㉒만 ×, ⑳·㉑은 책자 기재례대로 공란
  for (const [k, v] of [["⑲", "×"], ["⑳", ""], ["㉑", ""], ["㉒", "×"]] as const) await expect(cell(page, `rc-form-s3-1-${k}-1`)).toHaveText(v);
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

// 인쇄(A4 세로, 본문 190mm ≈ 718px) — 표가 쪽 폭에 맞춰 줄어들고 잘리지 않는다 · 부표는 새 쪽에서 시작한다.
// 종전(PR-1~4): 표 래퍼 `overflow-x-auto`·`min-w-[640px]`가 인쇄에서도 그대로라 본표 ㉒ 증여재산가액 열·부표4·5 오른쪽 열이 잘렸다(2026-12-13 PDF 육안 확인).
test("[인쇄] A4 폭 — 서식 표가 잘리지 않고(overflow 풀림·min-w 해제) 부표1~5는 새 쪽에서 시작한다", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 718, height: 1000 });
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await calc(page);
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("29,160,000");
  await page.emulateMedia({ media: "print" });
  const report = await page.getByTestId("rc-form-section").evaluate((root) => {
    const tables = [...root.querySelectorAll("table")].map((t) => {
      const wrap = t.parentElement as HTMLElement;
      return { label: t.getAttribute("aria-label") ?? "", wrapOverflowX: getComputedStyle(wrap).overflowX, tableW: t.scrollWidth, wrapW: wrap.clientWidth };
    });
    const boxes = [...root.querySelectorAll("div.border-2")].map((b) => getComputedStyle(b).breakBefore);
    return { tables, boxes };
  });
  expect(report.tables.length).toBeGreaterThan(8);
  for (const t of report.tables) {
    expect(t.wrapOverflowX, `${t.label}: 인쇄에서 overflow가 풀려야 한다`).toBe("visible");
    expect(t.tableW, `${t.label}: 표 폭 ${t.tableW} > 래퍼 ${t.wrapW}`).toBeLessThanOrEqual(t.wrapW + 1);
  }
  // 본표(첫 박스)는 앞 카드에 이어 붙고, 부표 박스는 모두 새 쪽(break-before: page)
  expect(report.boxes[0]).not.toBe("page");
  for (const b of report.boxes.slice(1)) expect(b).toBe("page");
});

test("[PDF] 증여의제 결과 서식 카드의 「서식 PDF」 버튼이 별지 제10호의3서식 PDF를 실제로 내려받는다(파일명 = 사업연도 종료일)", async ({ page }) => {
  test.setTimeout(240_000);
  // 폰트 CDN은 E2E 우회 헤더가 CORS에 걸려 route에서 뗀다(정산 §45의4 PDF E2E와 같은 방식)
  await page.route("https://cdn.jsdelivr.net/**", async (r) => {
    const h = { ...r.request().headers() };
    for (const k of Object.keys(h)) if (k.startsWith("x-e2e")) delete h[k];
    await r.continue({ headers: h });
  });
  const dialog = await openForm(page);
  await fillCase1(dialog);
  await calc(page);
  await expect(page.getByTestId("rc-recipient-row-0")).toContainText("29,160,000");
  const btn = page.getByTestId("rc-form-pdf-button");
  await expect(btn).toHaveText("📄 서식 PDF (세액 ㉓~㉝ 제외)", { timeout: 180_000 });
  await expect(btn).toHaveAttribute("href", /^blob:/); // 주소가 붙은 뒤에만 눌러야 내려받아진다
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), btn.click()]);
  expect(download.suggestedFilename()).toBe("별지제10호의3_일감몰아주기_2025-12-31.pdf");
});
