/**
 * transfer-multi-house-detail.spec.ts
 *
 * 양도세 마법사 → Step 4(보유 상황) → "다른 보유 주택 목록" 테이블+모달 + 중과 한시 유예 UI E2E
 *
 * 섹션 노출 조건(명부 필수화 PR-1, 2026-10-05 이후): 주(主)자산이 `"housing"`이면 명부 목록이
 * 항상 열려 있다(`houseRosterRendered`, Q-6 — 숫자 칸 버튼 폐지). 보유 상황 단계로 이동만 하면 된다.
 *
 * 셀렉터 전략 (견고성):
 *  - ToggleCard는 <label>이 <Switch role=switch>와 title을 함께 감싼다.
 *    accessible name이 title에 연결되지 않으므로, data-slot="toggle-card" 카드를
 *    title 텍스트(hasText)로 찾아 내부 switch를 클릭한다.
 *  - ON 시 children(상속개시일 등)이 렌더되므로 가시성으로 상태를 검증한다.
 *
 * 실행: E2E_PORT=3103 npx playwright test e2e/transfer-multi-house-detail.spec.ts
 */

import { test, expect, type Page, type Locator } from "@playwright/test";

/** 보유 상황(Step 4)으로 이동 — "housing"은 명부 목록이 항상 열려 있다(PR-1) */
async function gotoHoldingStepWithTwoHouses(page: Page) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  // 스텝퍼 자유 이동(onStepClick=setStep) — Step1 미입력이어도 이동 가능
  await page.getByRole("button", { name: "보유 상황" }).first().click();
  // 명부 필수화(PR-1, 2026-10-05) — "housing"은 "2채" 버튼이 사라졌다(Q-6). 목록은 항상 열려 있다.
  // 섹션 노출 확인 (SectionHeader + 내부 <p> 2곳 매칭 → first)
  await expect(page.getByText("다른 보유 주택 목록", { exact: false }).first()).toBeVisible();
}

/**
 * ToggleCard 토글 — Switch는 aria-labelledby로 "title + description"을 accessible name으로 가진다.
 * title 부분문자열 정규식으로 직접 타게팅(중첩 카드도 정확히 구분).
 */
async function toggleCardByTitle(scope: Locator | Page, title: string) {
  await scope.getByRole("switch", { name: new RegExp(title) }).click();
}

/**
 * 명부 행에 취득일을 채운다(명부 필수화 PR-1 이후 — 엔진 입력 도출 count는 **취득일이 채워진
 * 행 수**로 세어진다, `countedHouseRows`). "취득일" 레이블의 부모 컨테이너로 스코프해 "준공일"의
 * 동일 레이블(연도·월·일)과 구분한다.
 */
async function fillAcquisitionDate(dialog: Locator, ymd: string) {
  const [y, m, d] = ymd.split("-");
  const container = dialog.getByText("취득일", { exact: true }).locator("..");
  await container.getByLabel("연도").fill(y);
  await container.getByLabel("월").fill(m);
  await container.getByLabel("일").fill(d);
}

/** 명부 행 n개(취득일 채움) 추가 — 「보유 상황」 단계에 이미 있다고 가정. 도출 householdHousingCount = 1+n */
async function addHouseRowsHere(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    await page.getByRole("button", { name: /주택 추가/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 3000 });
    await fillAcquisitionDate(dialog, `201${i}-01-01`);
    await dialog.getByRole("button", { name: "완료" }).click();
    await expect(dialog).not.toBeVisible({ timeout: 3000 });
  }
}

/** 보유 상황(Step 4)으로 이동 + 명부 행 n개(취득일 채움) 추가 */
async function addHouseRows(page: Page, count: number) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.getByRole("button", { name: "보유 상황" }).first().click();
  await addHouseRowsHere(page, count);
}

test.describe("다주택 중과세 세대 보유 주택 상세 입력 UI", () => {
  test("주택 추가 모달: 기본정보·상속·장기임대 섹션 + 신규 필드 렌더", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);

    // 주택 추가 → 모달 자동 오픈
    await page.getByRole("button", { name: /주택 추가/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 3000 });

    // ① 기본정보: 3섹션 헤더 존재
    await expect(dialog.getByText("기본 정보", { exact: false })).toBeVisible();
    await expect(dialog.getByText("상속 정보", { exact: false })).toBeVisible();
    await expect(dialog.getByText("장기임대 정보", { exact: false })).toBeVisible();

    // 지역: 가액기준 선택 (RadioCardGroup label 텍스트 클릭)
    await dialog.getByText("가액기준(3억 이하 불산입)", { exact: true }).click();

    // 조특법 감면주택 chip 토글 → ON (F-11 — 종전 「미분양주택」)
    await toggleCardByTitle(dialog, "조특법 감면주택");

    // ② 상속 토글 ON → 상속개시일 라벨(children) 노출 (exact: 설명문 substring 충돌 회피)
    await toggleCardByTitle(dialog, "상속주택");
    await expect(dialog.getByText("상속개시일", { exact: true })).toBeVisible();

    // ③ 장기임대 토글 ON → 등록사업자 토글 노출
    await toggleCardByTitle(dialog, "장기임대 등록주택");
    await expect(dialog.getByText("임대사업자 정식 등록", { exact: true })).toBeVisible();

    // 등록사업자 ON → 등록일 2종 노출 · 임대기간은 임대개시일로(PR-2 Q-3 — 「임대기간 (년)」 칸 없음)
    await toggleCardByTitle(dialog, "임대사업자 정식 등록");
    await expect(dialog.getByText("임대사업자 등록 신청일", { exact: true })).toBeVisible();
    await expect(dialog.getByText("사업자 등록일", { exact: true })).toBeVisible();
    await expect(dialog.getByText("임대기간 (년)", { exact: true })).toHaveCount(0);

    // 임대개시일 입력 (DateInput — 연/월/일 3칸, 이 행의 임대기간 묶음 안)
    const period = dialog.locator('[data-testid$="-rental-period"]').first();
    await expect(period.getByText("임대개시일", { exact: true })).toBeVisible();
    const startYear = period.getByRole("textbox", { name: "연도" }).first();
    await startYear.fill("2016");
    await period.getByRole("textbox", { name: "월" }).first().fill("1");
    await period.getByRole("textbox", { name: "일" }).first().fill("1");
    await expect(startYear).toHaveValue("2016");

    // 완료 → 모달 닫힘
    await dialog.getByRole("button", { name: "완료" }).click();
    await expect(dialog).not.toBeVisible({ timeout: 3000 });

    // 테이블에 신규 행(편집 버튼) + 특례 배지 표시 — 테이블 스코프로 한정
    const housesTable = page.getByRole("table").first();
    await expect(housesTable.getByRole("button", { name: /편집/ })).toBeVisible();
    await expect(housesTable.getByText("조특법 감면", { exact: true })).toBeVisible();
    await expect(housesTable.getByText("상속", { exact: true })).toBeVisible();
    await expect(housesTable.getByText("장기임대", { exact: true })).toBeVisible();
  });

  test("중과 한시 유예(gracePeriod) 토글 ON → 매매계약일·토지거래허가 노출", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);

    // gracePeriod 노출 조건: 1세대 + 주택수 2 + 보유 항목 1건 이상.
    // 명부 필수화(PR-1) 이후 세대 보유 주택 수(householdHousingCount)는 취득일이 채워진 행
    // 수에서만 도출된다(countedHouseRows) — 취득일을 채워야 스칼라가 "2"로 따라 올라간다.
    await addHouseRowsHere(page, 1);

    // gracePeriod 섹션: 1세대(기본 ON) + 주택수 2 + houses>0 → 노출
    await expect(page.getByText(/중과 경과조치 조건 입력/, { exact: false })).toBeVisible();

    // 토글 ON
    // 제목이 「중과세 한시 유예 조건 입력」에서 바뀌었다(HousesListSection.tsx:230).
    // 헬퍼가 new RegExp(title)로 감싸므로 정규식 메타문자(괄호·§)를 피해 앞부분만 넘긴다.
    await toggleCardByTitle(page, "중과 경과조치 조건 입력");

    // 나·다목 분기 라디오가 선행 단계로 추가됐다 — 「매매계약일」은 isLandPermitTarget이
    // 정해져야 렌더된다(HousesListSection.tsx:300). 나목(허가 대상)을 고르면
    // 「토지거래허가 수령」 토글도 함께 노출된다.
    await page.getByRole("radio", { name: /토지거래허가 대상/ }).click();

    // 세부 조건 노출
    await expect(page.getByText("매매계약일", { exact: false })).toBeVisible();
    // 「토지거래허가구역」 → 나목 4요건 UI로 재구성되며 「토지거래허가 신청일」·
    // 「토지거래허가 수령」으로 바뀌었다(HousesListSection.tsx:278·296).
    await expect(page.getByText("토지거래허가 신청일", { exact: false })).toBeVisible();
    await expect(page.getByRole("switch", { name: /토지거래허가 수령/ })).toBeVisible();
  });

  test("장기임대 9유형 선택(마목) → 유형별 요건 필드 노출", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);
    await page.getByRole("button", { name: /주택 추가/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 3000 });

    // 장기임대 등록주택 ON → rentalType 선택 노출
    await dialog.getByRole("switch", { name: /장기임대 등록주택/ }).click();
    await expect(dialog.getByText("장기임대주택 유형", { exact: false })).toBeVisible();

    // 마목(장기일반 매입임대 10년) 선택 — RadioCardGroup 옵션 텍스트 클릭
    await dialog.getByText("장기일반 매입임대", { exact: false }).click();

    // 마목 유형별 필드 노출: 임대개시 공시가격 · 5%룰 · 결격 사유
    await expect(dialog.getByText("임대개시 당시 공시가격", { exact: false })).toBeVisible();
    await expect(dialog.getByText("임대료 증액 5% 이하 충족", { exact: false })).toBeVisible();
  });

  test("사목(G) 선택 → base 목 selector + base 목 선택 시 요건 필드 동적 노출", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);
    await page.getByRole("button", { name: /주택 추가/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 3000 });

    await dialog.getByRole("switch", { name: /장기임대 등록주택/ }).click();
    await expect(dialog.getByText("장기임대주택 유형", { exact: false })).toBeVisible();

    // 사목(자진말소 후 1년 이내 양도 · SR1225-19) 선택 → base 목 selector + 말소 게이트 노출
    await dialog.getByText("자진말소 후 1년 이내 양도", { exact: false }).click();
    await expect(dialog.getByText("말소 전 근거 목", { exact: false })).toBeVisible();
    await expect(dialog.getByText("자진말소일", { exact: false })).toBeVisible();
    // base 목 미선택 시 base 요건 필드 없음
    await expect(dialog.getByText("임대개시 당시 공시가격", { exact: false })).toHaveCount(0);

    // base 마목 선택 → 마목 "해당 목의 다른 요건"(임대개시 공시가격·5%룰) 동적 노출
    await dialog.getByText("마목(장기일반)", { exact: false }).click();
    await expect(dialog.getByText("임대개시 당시 공시가격", { exact: false })).toBeVisible();
    await expect(dialog.getByText("임대료 증액 5% 이하 충족", { exact: false })).toBeVisible();
  });

  test("모달 ④ 특수 배제 — 부득이한 사유 토글 ON → 거주기간 노출", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);
    await page.getByRole("button", { name: /주택 추가/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 3000 });

    await expect(dialog.getByText("특수 배제 사유", { exact: false })).toBeVisible();
    await dialog.getByRole("switch", { name: /부득이한 사유 취득 주택/ }).click();
    await expect(dialog.getByText("거주기간 (년)", { exact: false })).toBeVisible();
    await expect(dialog.getByText("사유 해소일", { exact: false })).toBeVisible();
  });

  test("양도 주택 자체 배제 특례 — 주택수 3채 시 섹션 노출", async ({ page }) => {
    // 명부 필수화(PR-1) — "3채 이상" 버튼이 사라졌다. 명부 행 2개(취득일 채움)로 도출 3채(1+2).
    await addHouseRows(page, 2);

    // 3채에서는 2주택 전용 섹션(「… (2주택 시)」)도 함께 뜬다 — 제목 전체로 구분한다.
    await expect(page.getByText("양도 주택 중과배제 특례 (주택·입주권·분양권 합 2 이상 시)", { exact: true })).toBeVisible();
    // 사원용 주택 토글 ON → 무상 제공 기간 노출
    await page.getByRole("switch", { name: /사원용 주택/ }).click();
    await expect(page.getByText("무상 제공 기간 (년)", { exact: false })).toBeVisible();
  });

  test("양도 주택 자체 배제 특례 — 주택수 2채(명부 1행)에서도 섹션 노출 (소령 §167의10①2호 준용, 재검증 S14b-2)", async ({ page }) => {
    await addHouseRows(page, 1);

    await expect(page.getByText("양도 주택 중과배제 특례 (주택·입주권·분양권 합 2 이상 시)", { exact: true })).toBeVisible();
    await page.getByRole("switch", { name: /사원용 주택/ }).click();
    await expect(page.getByText("무상 제공 기간 (년)", { exact: false })).toBeVisible();
  });

  test("분양권·입주권 추가 → 종류·취득일·지역 입력 노출", async ({ page }) => {
    await gotoHoldingStepWithTwoHouses(page);

    // 분양권·입주권 섹션 노출 확인
    await expect(page.getByText("분양권·입주권", { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/2021\.1\.1 이후 취득/)).toBeVisible();

    // 추가 (houses "+ 주택 추가"와 구분되는 "+ 추가")
    await page.getByRole("button", { name: "+ 추가", exact: true }).click();

    // 입력 행 노출: 종류 RadioCardGroup 옵션(조합원입주권 — exact: 힌트 문구 substring 충돌 회피)·삭제 버튼
    await expect(page.getByText("조합원입주권", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /분양권·입주권 1 삭제/ })).toBeVisible();
  });
});
