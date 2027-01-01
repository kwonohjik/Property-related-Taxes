/** 전용 글자 크기(`app/globals.css`의 text-caption · text-micro)를 색으로 보면 같은 줄의 글자색이 지워진다 — 다건 자산 탭의 완성도 배지가 안 읽혔다. */
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn — 전용 글자 크기", () => {
  it.each(["text-caption", "text-micro"])("%s가 글자색을 지우지 않는다", (size) => {
    expect(cn("text-primary-foreground", size)).toBe(`text-primary-foreground ${size}`);
  });

  it("다른 글자 크기와는 뒤의 것이 남는다", () => {
    expect(cn("text-xs", "text-micro")).toBe("text-micro");
    expect(cn("text-caption", "text-sm")).toBe("text-sm");
  });
});
