import { expect, type Page } from "@playwright/test";

/**
 * 종부세 Step1 「과세연도」 드롭다운에서 연도를 고른다.
 *
 * - 이미 그 연도면 누르지 않는다(라디오 `.check()`가 이미 선택된 항목에서 하던 것과 같다).
 * - 옵션은 방금 연 listbox 안에서 찾는다 — 전역 `getByRole("option")`은 다른 포털에 걸린다(e2e/CLAUDE.md §6-3).
 * - 트리거 textContent에는 `Select.Icon`의 기본 글리프(▼)가 섞여 들어와 정확 일치가 깨진다 — 연도 앞부분만 맞춘다.
 * - 옵션 이름은 「2027년 현재」처럼 배지가 붙을 수 있어 앞부분만 맞춘다.
 */
export async function selectAssessmentYear(page: Page, year: number | string): Promise<void> {
  const trigger = page.getByRole("combobox", { name: "과세연도" });
  await expect(trigger).toBeVisible();
  const picked = new RegExp(`^${year}년`);
  if (picked.test((await trigger.innerText()).trim())) return;
  await trigger.click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: new RegExp(`^${year}년`) }).click();
  await expect(trigger).toHaveText(picked);
}
