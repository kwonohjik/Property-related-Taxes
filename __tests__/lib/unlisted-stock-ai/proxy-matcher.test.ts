/**
 * PR-2b — PDF 업로드 route는 proxy를 거치지 않는다(본문 10MB 잘림 — Next 16 proxyClientMaxBodySize).
 * matcher는 정규식 부정 선행 하나뿐이라 같은 패턴을 앵커로 감싸 판정한다.
 */
import { describe, it, expect } from "vitest";
import { config } from "@/proxy";

const re = new RegExp(`^${config.matcher[0]}$`);

describe("PX — proxy matcher", () => {
  it.each([
    ["/api/unlisted-stock-ai/extract", false],
    ["/api/passbook-ai/read", false],
    ["/api/one-house-ai/extract", true],
    ["/api/calc/inheritance", true],
    ["/tools/stock-valuation", true],
    ["/_next/static/x.js", false],
  ])("%s → proxy %s", (path, expected) => {
    expect(re.test(path)).toBe(expected);
  });
});
