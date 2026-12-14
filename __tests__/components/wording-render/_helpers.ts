import { screen } from "@testing-library/react";

/** 공백·줄바꿈을 한 칸으로 줄인 화면 전체 글자 */
export function bodyText(): string {
  return (document.body.textContent ?? "").replace(/\s+/g, " ");
}

/** 문장이 화면에 실제로 렌더됐는지 — 공백 차이는 무시 */
export function expectRendered(sentence: string): void {
  const want = sentence.replace(/\s+/g, " ");
  if (!bodyText().includes(want)) {
    throw new Error(`화면에 없음: 「${want}」`);
  }
}

/** 이름에 문구가 들어간 버튼을 모두 누른다(펼침 토글용) */
export function clickAllButtons(fire: (el: Element) => void, re: RegExp): number {
  let n = 0;
  for (const b of screen.queryAllByRole("button")) {
    if (re.test(b.textContent ?? "")) {
      fire(b);
      n++;
    }
  }
  return n;
}
