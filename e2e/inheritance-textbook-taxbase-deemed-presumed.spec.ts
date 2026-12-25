/**
 * E2E: 상속세 교재 사례(갑) — 간주상속재산·추정상속재산·비과세·사전증여 기간 컷오프 과세가액 (2026-12-01)
 *
 * 사례(2026.3.1. 질병 사망·거주자, 배우자·아들·딸):
 *   · 주택 10억 · 비상장주식(중소기업·최대주주) 5억 · 금융기관예금 5천만(공공단체에 사인증여)
 *   · 생명보험금 2억 — 보험계약자는 상속인, 보험료 절반을 피상속인이 납부 → 1억 간주(§8)
 *   · 퇴직금 1.5억(퇴직소득세 3천만 포함) → 총액에서 퇴직소득세를 뺀 1.2억을 간주상속재산(§10)
 *   · 상속개시 전 처분·인출 (§15, 시행령 §11⑤ 재산종류별)
 *       현금·예금·유가증권: 유가증권 3억(1년 내) + 예금 3억(1~2년) = 6억, 용도확인 3.5억
 *         → 미소명 2.5억 − min(6억 × 20%, 2억) = 1.3억
 *       부동산: 토지 5억(2년 내), 용도확인 3억 → 미소명 2억 − min(5억 × 20%, 2억) = 1억
 *   · 사전증여: 배우자 2018.8.30. 1억(상속인 10년 내 → 합산) / 손자 2017.6.15. 5천만(비상속인 5년 밖 → 제외)
 *   · 금융기관 채무 1억 · 장례비 900만(봉안시설 600만 포함) → 일반 300만은 최소 500만, 봉안은 500만 한도 = 1,000만
 *
 * 기대값(제 계산 = 엔진 calcInheritanceTax 직접 호출 = 화면, 3자 일치 확인):
 *   상속재산 = 주택 1,000 + 주식 500 + 예금 50 + 보험금 100 + 퇴직금 120 = 1,770(백만)
 *     → 결과 카드 «상속재산 평가액» 1,770,000,000 (추정상속재산 제외 · 비과세 차감 전)
 *   + 추정상속재산 230 = 2,000 − 비과세 50 − 채무·장례 110 + 사전증여 100 → 과세가액 1,940,000,000
 *
 * 법령 근거(KoreanLaw 원문 확인, 시행 2026.1.2./2026.2.27.):
 *   §8②(보험금) · §10(퇴직금) · §12①1호(공공단체 유증등 — 사망으로 효력이 발생하는 증여 포함 → 비과세) ·
 *   §13①(상속인 10년·비상속인 5년) · §14①·시행령 §9②(장례비) · §15·시행령 §11④⑤ · §63③(중소기업 최대주주 할증 제외)
 *
 * ⚠️ 사실 가정(법령 근거 없이 사용자 결정으로 확정 — 이 spec의 입력이 곧 그 가정이다):
 *    · 퇴직소득세는 퇴직금 총액에서 공제한 순액(1.2억)을 간주상속재산으로 입력한다. 앱에는 퇴직소득세 칸이 없다.
 *    · 보험금은 피상속인 납부분 안분 후 금액(1억)을 입력한다. 앱은 보험료 안분을 계산하지 않는다.
 * ⚠️ 사이드바(계산 전 미리보기)의 과세가액은 단언하지 않는다 — 사전증여 합산 기간 컷오프를 적용하지 않아
 *    손자 증여 5천만을 더한 값(1,990,000,000)이 보인다(결과 카드는 엔진값 1,940,000,000). 해소 전까지 고정하지 않는다.
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

async function closeEstateDialog(page: Page) {
  const dialog = page.getByTestId("estate-edit-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
}

/**
 * 상속재산 추가 — 선택적으로 간주상속재산 그룹(보험금·퇴직금)을 먼저 고른다.
 * 종류 버튼은 이모지가 접근성 이름에서 빠지므로 텍스트로 지정하고(이미 입력한 행 이름과의 /토지/ 부분 매칭 충돌 방지),
 * 금액 칸은 종류마다 라벨이 달라(`잔액 또는 시가`·`현금 금액`) 라벨로 지정한다. 주택은 `시가` 스위치를 켠다.
 */
async function addEstateItem(
  page: Page,
  opts: { group?: RegExp; kind: RegExp | string; name: string; value: string; amountLabel?: string },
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
  await closeEstateDialog(page);
}

/** 결과 요약 카드의 «라벨 → 값» 행 값 칸. SummaryRow는 testid가 없어 `라벨 span + 값 span` 구조로 집는다. */
function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

test.describe("상속세 교재 사례(갑) — 간주·추정상속재산·비과세·사전증여 컷오프", () => {
  test("DP-1: 과세가액 1,940,000,000 (퇴직금 순액 1.2억·추정 2.3억·공공단체 비과세·손자 증여 컷오프)", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });

    // Step0: 상속개시일 2026.3.1. + 상속인(배우자·자녀 2)
    await fillDateAndVerify(page, { year: "2026", month: "3", day: "1" });
    await addHeir(page, "heir", "spouse");
    await addHeir(page, "heir", "child");
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step1: 상속재산 — 주택 · 금융기관예금(공공단체 사인증여) · 보험금(§8) · 퇴직금(§10, 순액)
    await addEstateItem(page, { kind: /^🏠 주택/, name: "주택", value: "1000000000" });
    await addEstateItem(page, {
      kind: "예금·펀드·채권·공제금",
      name: "예금(공공단체 사인증여)",
      value: "50000000",
      amountLabel: "잔액 또는 시가",
    });
    await addEstateItem(page, {
      group: /보험금 \(§8\)/,
      kind: "예금·펀드·채권·공제금",
      name: "보험금",
      value: "100000000",
      amountLabel: "잔액 또는 시가",
    });
    await addEstateItem(page, {
      group: /퇴직금 등 \(§10\)/,
      kind: "현금",
      name: "퇴직금",
      value: "120000000",
      amountLabel: "현금 금액",
    });

    // 비상장주식 — 회사가치 10억 × 500/1000주 = 5억. §63③ 최대주주 할증은 «중소기업»이라 0%(대기업이면 6억).
    // 간편 입력이 없어 정식 산식으로 맞춘다: 연 순손익 1억(×3+×2+×1)/6/10% = 10억, 순자산 10억 → (3·10억 + 2·10억)/5 = 10억.
    await page.getByRole("button", { name: /\+ 주식·지분 추가/ }).click();
    await page.getByRole("button", { name: /비상장주식/ }).first().click();
    const stock = page.getByRole("dialog").first();
    await expect(stock).toBeVisible();
    await stock.getByLabel(/회사명/).fill("갑 주식회사");
    await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(0), "1000");
    await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(1), "500");
    await fillAndVerify(stock.getByLabel(/직전 1사업연도 순손익액/), "100000000");
    await fillAndVerify(stock.getByLabel(/직전 2사업연도 순손익액/), "100000000");
    await fillAndVerify(stock.getByLabel(/직전 3사업연도 순손익액/), "100000000");
    await fillAndVerify(stock.getByLabel(/순자산가치 \(회사 전체/), "1000000000");
    await stock.getByRole("switch", { name: /§63③ 최대주주/ }).click();
    await stock.getByText("중소기업", { exact: true }).first().click();
    // 최대주주로 답했으므로 금융재산공제의 최대주주 여부도 골라야 계산된다 (상증법 §22②)
    await stock.getByTestId(/^section22-question-/).getByRole("radio", { name: /^해당 금융재산/ }).click();
    await stock.getByRole("button", { name: "닫기" }).click();
    await expect(stock).toBeHidden();

    // 추정상속재산 §15 — 입력칸 3개 = [1년 이내, 1년 초과~2년 이내, 사용처 확인 금액]
    await page.getByRole("button", { name: /\+ 현금·예금·유가증권 인출·처분액/ }).click();
    let presumed = page.getByTestId("presumed-edit-dialog");
    await expect(presumed).toBeVisible();
    await presumed.getByPlaceholder("0").nth(0).fill("300000000"); // 유가증권 2025.6.30.
    await presumed.getByPlaceholder("0").nth(1).fill("300000000"); // 예금 2025.2.10.(1년 밖)
    await presumed.getByPlaceholder("0").nth(2).fill("350000000");
    // 재산종류별 합산 6억(2년 내 5억 이상): 미소명 2.5억 − min(6억 × 20%, 2억) = 1.3억
    await expect(presumed).toContainText("추정상속재산 가산 = 130,000,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(presumed).toBeHidden();

    await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
    presumed = page.getByTestId("presumed-edit-dialog");
    await expect(presumed).toBeVisible();
    await presumed.getByPlaceholder("0").nth(1).fill("500000000"); // 토지 2024.10.15.
    await presumed.getByPlaceholder("0").nth(2).fill("300000000");
    // 2년 내 5억 «이상» 경계값: 미소명 2억 − min(5억 × 20%, 2억) = 1억
    await expect(presumed).toContainText("추정상속재산 가산 = 100,000,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(presumed).toBeHidden();
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step2: 비과세 §12①1호(공공단체 사인증여 예금 5천만) + 장례비(한도 적용 전 금액) + 금융기관 채무
    await page.getByText("국가·지자체 유증", { exact: true }).first().click();
    await fillAndVerify(page.getByPlaceholder("금액 입력").first(), "50000000");
    await fillAndVerify(page.getByLabel("① 일반 장례비(식대·제수 등) · 500만~1,000만"), "3000000");
    await fillAndVerify(page.getByLabel("② 봉안시설·자연장지 비용"), "6000000");
    await fillAndVerify(page.getByLabel("공과금 + 채무 합계 (§14①1·3호)"), "100000000");
    await page.getByRole("button", { name: /^다음/ }).click();

    // Step3: 사전증여 — ① 배우자(상속인) 2018.8.30. 1억 ② 손자(비상속인) 2017.6.15. 5천만
    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    let gift = page.getByTestId("prior-gift-edit-dialog");
    await expect(gift).toBeVisible();
    await fillDateAndVerify(page, { year: "2018", month: "8", day: "30" }, { scope: gift });
    await gift.locator("select").nth(0).selectOption({ index: 1 }); // 0 선택 안 함 · 1 배우자 · 2 자녀
    await fillAndVerify(gift.getByLabel("증여재산가액"), "100000000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(gift).toBeHidden();

    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    gift = page.getByTestId("prior-gift-edit-dialog");
    await expect(gift).toBeVisible();
    await fillDateAndVerify(page, { year: "2017", month: "6", day: "15" }, { scope: gift });
    // 수증자 미지정 + «상속인에게 증여» 끔(기본 켜짐) + 관계 직계비속 — 비상속인은 5년 이내만 합산
    await gift.getByRole("switch", { name: "상속인에게 증여" }).click();
    await expect(gift.getByRole("switch", { name: "상속인에게 증여" })).toHaveAttribute("aria-checked", "false");
    await gift.locator("select").nth(1).selectOption("lineal_descendant");
    await fillAndVerify(gift.getByLabel("증여재산가액"), "50000000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(gift).toBeHidden();
    await page.getByRole("button", { name: /^다음/ }).click(); // Step4

    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: /계산하기/ }).click();
    const resp = await calcResponse;
    expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
    await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });

    // 결과 요약 카드 — 주택 10억 + 주식 5억 + 예금 5천만 + 보험금 1억 + 퇴직금 1.2억 = 17.7억
    // (주식에 §63③ 할증이 붙었다면 18.7억이 된다)
    await expect(summaryValue(page, "상속재산 평가액")).toHaveText("1,770,000,000");
    await expect(summaryValue(page, "비과세 차감")).toHaveText("- 50,000,000");
    await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 110,000,000");
    // 손자 증여 5천만은 5년 밖이라 합산에서 빠진다(배우자 1억만)
    await expect(summaryValue(page, "사전증여재산 합산")).toHaveText("+ 100,000,000");
    await expect(summaryValue(page, "상속세 과세가액")).toHaveText("1,940,000,000");
  });
});
