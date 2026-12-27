/**
 * 「적용되지 않은 특례」 경고의 조사 — 이름 끝(뒤 괄호를 뺀 마지막 한글 음절)의 받침으로 「을/를」을 고른다.
 * 종전에는 「을」 고정이라 「상속주택 주택 수 제외을」·「미등기 양도자산 — 비과세 배제을」처럼 나왔다.
 */
import { describe, it, expect } from "vitest";
import { unmetExceptionWarning } from "@/lib/tax-engine/transfer-tax-one-house-warnings";

const head = (label: string) => unmetExceptionWarning({ label, reasons: ["사유"] });

describe("unmetExceptionWarning 조사", () => {
  it.each([
    "혼인 합가",
    "동거봉양 합가",
    "장기저당담보주택 동거봉양 합가",
    "상속주택 주택 수 제외",
    "처분기한 내 양도",
    "3년 이내 양도 (§89②)",
    "미등기 양도자산 — 비과세 배제",
    "일시적 2주택 — 종전·신규 주택 취득 순서",
    "일시적 2주택 비과세 특례(소득세법 시행령 §155①)",
    "1세대1주택 비과세(소득세법 시행령 §154①)",
  ])("받침 없음 — %s → 를", (label) => {
    expect(head(label)).toBe(`${label}를 적용하지 않았습니다 — 사유`);
  });

  // 대조 — 받침 있는 이름은 종전 그대로
  it.each(["일시적 2주택", "문화유산 주택", "기한이 지난 요건", "농어촌주택 (§155⑦1호 상속)", "수도권 밖 부득이한 사유 주택 (취학)"])(
    "받침 있음 — %s → 을",
    (label) => {
      expect(head(label)).toBe(`${label}을 적용하지 않았습니다 — 사유`);
    },
  );

  it("notice가 있으면 그대로 쓴다", () => {
    expect(unmetExceptionWarning({ label: "혼인 합가", reasons: [], notice: "완성 문장" })).toBe("완성 문장");
  });
});
