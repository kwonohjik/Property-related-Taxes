/**
 * E2E: 공익법인 출연 주식 한도(§16②) — 출연받은 사업연도 질문 (별지 제9호 리뷰 N-28)
 *
 * 2020.6.~2020.12./2021 상반기 상속은 비율의 시기가 상속개시일만으로 확정되지 않는다
 * (신고기한까지 출연 — 2021.1.1. 이후 개시 사업연도부터 현행 비율, 법률 제17654호 부칙 §3·§5).
 *
 * 검증:
 *  - 2021-06-01 상속 + 주식 한도 토글 → 사업연도 질문 노출, 유형 선택지는 답하기 전에 없음
 *  - 답하기 전에는 「다음」이 막히고, 단계 표시로 건너뛰어도 「계산하기」가 API를 부르지 않음
 *  - 답(2020.12.31. 이전) → 종전 유형을 고르기 전에도 막힘 → 고르면 계산, request body에 relatedStockBusinessYear
 *
 * 외부 API 없음.
 */

import { test, expect, type Page } from "@playwright/test";
import {
  addHeir,
  addLandAsset,
  calcAndWaitResult,
  fillAndVerify,
  fillDateAndVerify,
  nextSteps,
} from "./_helpers/tax-flow";

async function gotoExemptionStep(page: Page) {
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 — React가 노드에 __react* 키를 붙일 때까지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="연도"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2021", month: "6", day: "1" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "1000", unitPrice: "1000000" });
  await nextSteps(page, 1);
  await expect(page.getByText(/비과세.*불산입 선택/)).toBeVisible();
}

test("N-28: 2021-06-01 상속 — 사업연도를 답하기 전에는 다음·계산이 막히고, 답하면 request body에 실린다", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calcRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/calc/inheritance") && r.method() === "POST") {
      calcRequests.push(r.postData() ?? "");
    }
  });

  await gotoExemptionStep(page);

  await page.getByRole("button", { name: /공익법인 출연/ }).first().click();
  await expect(page.getByText("공익법인 출연 재산")).toBeVisible();
  await fillAndVerify(page.getByPlaceholder("금액 입력").first(), "100000000");

  const limitSwitch = page.getByRole("switch", { name: /특수관계법인 주식 한도/ });
  await limitSwitch.click();
  await expect(limitSwitch).toHaveAttribute("aria-checked", "true");

  const question = page.getByTestId("pi-business-year");
  const typeRadios = page.getByTestId("pi-type-radio").locator('input[name^="pi-type-"]');
  await expect(question).toBeVisible();
  await expect(question.getByRole("radio")).toHaveCount(2);
  await expect(typeRadios).toHaveCount(0);
  await expect(page.getByTestId("sidebar-exempt-needs-input")).toBeVisible();

  await fillAndVerify(page.getByTestId("pi-total-shares").getByRole("textbox"), "10000");
  await fillAndVerify(page.getByTestId("pi-donated-shares").getByRole("textbox"), "1000");
  await fillAndVerify(page.getByTestId("pi-value-per-share").getByRole("textbox"), "100000");
  await expect(page.getByTestId("pi-excess-preview")).toHaveCount(0);

  // ① 「다음」 차단
  const stepError = page.getByTestId("inheritance-step-error");
  await nextSteps(page, 1);
  await expect(stepError).toContainText("2021.1.1. 전에 시작했는지 선택하세요");
  await expect(question).toBeVisible();

  // ② 단계 표시로 마지막 단계에 건너뛰어 「계산하기」 — 최종 검증이 막고 API를 부르지 않는다
  await page.getByRole("button", { name: /공제/ }).first().click();
  await page.getByRole("button", { name: /계산하기/ }).click();
  await expect(stepError).toContainText("2021.1.1. 전에 시작했는지 선택하세요");
  expect(calcRequests).toHaveLength(0);

  // ③ 답 → 그 시기의 유형만 나오고, 유형을 고르기 전에는 여전히 막힌다
  await page.getByRole("button", { name: /비과세/ }).first().click();
  await question.getByRole("radio", { name: /2020\.12\.31\. 이전에 시작/ }).check();
  await expect(typeRadios).toHaveCount(3);
  await nextSteps(page, 1);
  await expect(stepError).toContainText("선택한 사업연도에 맞는 공익법인 유형을 고르세요");

  await page.getByRole("radio", { name: /성실공익법인이 아닌 곳/ }).check();
  // 발행 10,000주 × 5% = 500주 → 초과 500주 × 100,000원
  await expect(page.getByTestId("pi-excess-preview")).toContainText("50,000,000");
  await expect(page.getByTestId("sidebar-exempt-needs-input")).toHaveCount(0);

  await nextSteps(page, 2);
  await calcAndWaitResult(page);

  expect(calcRequests).toHaveLength(1);
  expect(calcRequests[0]).toContain('"relatedStockBusinessYear":"before_2021"');
  expect(calcRequests[0]).toContain('"publicInterestType":"legacy_general"');
});
