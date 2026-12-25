/**
 * E2E: 상속세 교재 사례(갑) — 배우자 상속포기·동거주택(시가)·추정상속재산·사전증여 컷오프 과세표준 (2026-12-01)
 *
 * 사례(2026.6.6. 사망·거주자, 배우자 75세·아들 35세(동거)·딸 28세, 배우자는 상속 포기):
 *   · 주택 3억(아들과 동거 — §23의2 요건 충족) · 예금 8억
 *   · 생명보험금 6억 — 총납입보험료 1.2억 중 피상속인 부담 8천만 → 6억 × 8천만/1.2억 = 4억 간주(§8). 앱은 안분하지 않아 4억을 입력한다.
 *   · 상속개시 전 처분 (§15, 시행령 §11④⑤ 재산종류별)
 *       부동산: 토지 2026.2.5. 2.5억(1년 내, 용도 2.1억) · 건물 2025.5.12. 4.5억(1~2년, 용도 2.5억)
 *         → 2년 내 7억(5억 이상): 미소명 2.4억 − min(7억 × 20%, 2억) = 1억
 *       현금·예금·유가증권: 주식 2025.7.25. 3억(1년 내, 용도 6천만) → 2.4억 − min(6천만, 2억) = 1.8억
 *   · 사전증여: 아들 2014.11.1. 5천만(10년 밖 → 제외) · 딸 2018.5.12. 7천만(상속인 10년 내 → 합산)
 *              · 친구 2023.3.10. 3천만(비상속인 5년 내 → 합산) — 증여일 시가
 *   · 장례비 1,200만(한도 1,000만) + 봉안시설 700만(한도 500만) = 1,500만
 *
 * 기대값(제 계산 = 엔진 calcInheritanceTax 직접 호출 = 화면, 3자 일치 확인):
 *   상속재산 1,500,000,000 + 추정 280,000,000 − 장례 15,000,000 + 사전증여 100,000,000 → 과세가액 1,865,000,000
 *   상속공제 = 일괄 5억(기초 2억 + 자녀 2 × 5천만 = 3억 < 5억) + 배우자 5억(§19④ 실제 상속액 0)
 *            + 금융재산 2억(예금 8억 + 보험금 4억 = 12억 × 20% → 한도 2억) + 동거주택 3억 = 1,500,000,000
 *   §24 한도 = 1,865,000,000 − (딸 7천만 − 성년 공제 5천만 + 친구 3천만) = 1,815,000,000 → 한도 내
 *   과세표준 = 365,000,000
 *
 * 회귀 대상(2026-12-01 이 사례로 찾은 결함 2건):
 *   ① 배우자 실제 상속액 「0」 → `autoOrManual`이 undefined로 바꿔 요청에서 빠졌고 엔진이 법정상속분 792,857,142로 공제했다.
 *   ② 동거주택 자동 채움이 기준시가만 읽어 시가만 입력한 주택은 0원이었다 — §23의2① 「상속주택가액」(평가액)으로 바꿨다.
 *
 * 법령 근거(KoreanLaw 원문 확인, 시행 2026.1.2./2026.2.27.):
 *   §8(보험금) · §13①(상속인 10년·비상속인 5년) · §14①·시행령 §9②(장례비) · §15·시행령 §11④⑤ ·
 *   §19④(배우자 최소 5억) · §20①1호(자녀 5천만) · §21(일괄 5억) · §22·시행령 §19①(보험금 = 금융재산) · §23의2 · §24
 */

import { test, expect, type Page } from "@playwright/test";
import { allocateCohabitHouseToHeir } from "./_helpers/cohabit-allocation";
import { addHeir, closeHeirEditModal, fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

async function closeEstateDialog(page: Page) {
  const dialog = page.getByTestId("estate-edit-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
}

/** 상속재산 추가 — 금액 칸은 종류마다 라벨이 달라 라벨로 지정, 주택은 `시가` 스위치를 켠다. */
async function addEstateItem(
  page: Page,
  opts: {
    group?: RegExp;
    kind: RegExp | string;
    name: string;
    value: string;
    amountLabel?: string;
    /** 동거주택 지정 + 협의분할로 이 순서의 상속인에게 전액 분배 */
    cohabitHeirIndex?: number;
  },
) {
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  if (opts.group) await page.getByRole("button", { name: opts.group }).first().click();
  await page.getByRole("button", { name: opts.kind }).first().click();
  const dialog = page.getByTestId("estate-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill(opts.name);
  if (opts.amountLabel) {
    await fillAndVerify(dialog.getByLabel(opts.amountLabel), opts.value);
  } else {
    await dialog.getByRole("switch", { name: /^시가 \(매매/ }).click();
    await fillAndVerify(dialog.getByPlaceholder("금액 입력").first(), opts.value);
  }
  if (opts.cohabitHeirIndex !== undefined) {
    // §23의2 동거주택 공제 대상 토글은 「담보·임대」 섹션 안에 있다
    await dialog.getByRole("switch", { name: /담보·임대/ }).click();
    await dialog.getByRole("switch", { name: /동거주택 공제 대상/ }).click();
    // 공제는 요건 충족 상속인의 지분 상당액 — 동거한 아들이 주택을 상속(교재 사례)
    await allocateCohabitHouseToHeir(dialog, opts.cohabitHeirIndex, Number(opts.value).toLocaleString("ko-KR"));
  }
  await closeEstateDialog(page);
}

/** §15 추정상속재산 모달 — 입력칸 3개 = [1년 이내, 1년 초과~2년 이내, 사용처 확인 금액] */
async function addPresumed(page: Page, button: RegExp, amounts: [string, string, string], expected: string) {
  await page.getByRole("button", { name: button }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed).toBeVisible();
  for (let i = 0; i < 3; i++) {
    if (amounts[i] !== "") await presumed.getByPlaceholder("0").nth(i).fill(amounts[i]);
  }
  await expect(presumed).toContainText(`추정상속재산 가산 = ${expected}`);
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
}

/** 결과 요약 카드의 «라벨 → 값» 행 값 칸. SummaryRow는 testid가 없어 `라벨 span + 값 span` 구조로 집는다. */
function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

test.describe("상속세 교재 사례(갑) — 배우자 상속포기·동거주택 시가·추정상속재산", () => {
  test("SW-1: 과세표준 365,000,000 (배우자 실제 상속액 0 → 5억 · 동거주택 시가 3억 자동 채움)", async ({ page }) => {
    test.setTimeout(150_000);

    await page.goto("/calc/inheritance-tax");
    // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });

    // Step0: 2026.6.6. 사망 · 배우자(75세) · 아들(35세, 동거) · 딸(28세)
    await fillDateAndVerify(page, { year: "2026", month: "6", day: "6" });
    await addHeir(page, "heir", "spouse", { residentNumber: "510101-2000000" });
    await addHeir(page, "heir", "child", { residentNumber: "910101-1000000", keepModalOpen: true });
    await page.getByRole("switch", { name: /동거주택 상속공제 해당/ }).click();
    await closeHeirEditModal(page);
    await addHeir(page, "heir", "child", { residentNumber: "980101-2000000" });
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step1: 주택 시가 3억(동거주택) · 보험금 4억(§8) · 예금 8억
    await addEstateItem(page, { kind: /^🏠 주택/, name: "주택", value: "300000000", cohabitHeirIndex: 1 });
    await addEstateItem(page, {
      group: /보험금 \(§8\)/,
      kind: "예금·펀드·채권·공제금",
      name: "생명보험금",
      value: "400000000",
      amountLabel: "잔액 또는 시가",
    });
    await addEstateItem(page, {
      kind: "예금·펀드·채권·공제금",
      name: "예금",
      value: "800000000",
      amountLabel: "잔액 또는 시가",
    });
    await addPresumed(page, /\+ 현금·예금·유가증권 인출·처분액/, ["300000000", "", "60000000"], "180,000,000");
    await addPresumed(page, /\+ 부동산 및 부동산권리 처분/, ["250000000", "450000000", "460000000"], "100,000,000");
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step2: 장례비(한도 적용 전 금액)
    await fillAndVerify(page.getByLabel("① 일반 장례비(식대·제수 등) · 500만~1,000만"), "12000000");
    await fillAndVerify(page.getByLabel("② 봉안시설·자연장지 비용"), "7000000");
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step3: 사전증여 — 수증자 select: 0 선택 안 함 · 1 배우자 · 2 아들 · 3 딸
    const gifts: Array<{ y: string; m: string; d: string; donee?: number; amount: string }> = [
      { y: "2014", m: "11", d: "1", donee: 2, amount: "50000000" },
      { y: "2018", m: "5", d: "12", donee: 3, amount: "70000000" },
      { y: "2023", m: "3", d: "10", amount: "30000000" }, // 친구 — 비상속인·비친족
    ];
    for (const g of gifts) {
      await page.getByRole("button", { name: /사전증여 추가/ }).click();
      const gift = page.getByTestId("prior-gift-edit-dialog");
      await expect(gift).toBeVisible();
      await fillDateAndVerify(page, { year: g.y, month: g.m, day: g.d }, { scope: gift });
      if (g.donee !== undefined) {
        await gift.locator("select").nth(0).selectOption({ index: g.donee });
      } else {
        await gift.getByRole("switch", { name: "상속인에게 증여" }).click();
        await expect(gift.getByRole("switch", { name: "상속인에게 증여" })).toHaveAttribute("aria-checked", "false");
        await gift.locator("select").nth(1).selectOption("none");
      }
      await fillAndVerify(gift.getByLabel("증여재산가액"), g.amount);
      await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
      await expect(gift).toBeHidden();
    }
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step4: 배우자 상속포기 → 실제 상속액 0 (§19④ 5억). 금융재산·상속주택가액은 자동 채움을 그대로 쓴다.
    await page.getByRole("button", { name: /상속공제 — 배우자·금융재산/ }).click();
    const spouseActual = page.getByLabel(/^배우자 실제 상속액/);
    // 칸을 비워 두면 협의분할에서 정한 자동값이 보인다 — 사람처럼 클릭 → 전체 선택된 뒤 0을 친다.
    //   fill은 포커스 때 콤마가 빠지는 리렌더보다 먼저 글자를 넣어 자동값 뒤에 0이 붙는다.
    await expect(spouseActual).not.toHaveValue("");
    await spouseActual.click();
    await expect
      .poll(() => spouseActual.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart! === el.value.length))
      .toBe(true);
    await page.keyboard.type("0");
    await expect(spouseActual).toHaveValue("0");
    await expect(page.getByLabel(/^순 금융재산/)).toHaveValue("1,200,000,000");
    // 회귀 ②: 시가만 입력한 동거주택도 평가액 3억이 자동으로 채워진다(종전: 빈칸 → 공제 0)
    await expect(page.getByPlaceholder("자산 카드 동거주택 체크 또는 직접 입력")).toHaveValue("300,000,000");

    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: /계산하기/ }).click();
    const resp = await calcResponse;
    expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
    // 회귀 ①: 명시 0이 요청 body에 남는다(종전: 빠져서 법정상속분 792,857,142로 공제)
    const deductionInput = resp.request().postDataJSON()?.deductionInput;
    expect(deductionInput?.spouseActualAmount).toBe(0);
    expect(deductionInput?.cohabitHouseStdPrice).toBe(300_000_000);
    await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });

    await expect(summaryValue(page, "상속재산 평가액")).toHaveText("1,500,000,000");
    await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 15,000,000");
    // 아들 2014년 증여는 10년 밖이라 빠지고 딸 7천만 + 친구 3천만만 합산
    await expect(summaryValue(page, "사전증여재산 합산")).toHaveText("+ 100,000,000");
    await expect(summaryValue(page, "상속세 과세가액")).toHaveText("1,865,000,000");
    await expect(summaryValue(page, "상속공제 합계")).toHaveText("- 1,500,000,000");
    await expect(summaryValue(page, "과세표준")).toHaveText("365,000,000");
  });
});
