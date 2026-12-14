// @vitest-environment jsdom
/**
 * 부득이한 사유 임대 안내 카드 — 「그 밖의 부득이한 사유」 (소령 §168의8③7호 · 소칙 §83의3③ · 집행기준 104의3-168의8-7)
 *
 * 소칙 §83의3③은 「그 밖에 재정경제부령이 정하는 부득이한 사유」를 「농지법 시행령」 §24①2호에 해당하는 경우로 정한다.
 * 그 2호는 현행(시행 2026-09-18)과 2008.6.22. 시행본 모두 「교도소·구치소 또는 보호감호시설에 수용 중인 경우」다(KoreanLaw MCP 실독 2026-12-14).
 * 종전 안내는 「현행 호수와 맞는지 확인 필요」라고만 적었다. 호수는 안 바뀌었으므로 내용을 직접 적고,
 * 같은 항의 다른 호(부상 3월 치료 등)는 인용 밖이라는 점과 소칙이 2호만 인용한 취지는 확인 필요로 남긴다. 계산은 바뀌지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { FarmlandDetailSection } from "@/components/calc/transfer/nbl/FarmlandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

const text = () => {
  const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
  return (container.textContent ?? "").replace(/\s+/g, " ");
};

describe("[SRC-1] 「그 밖의 부득이한 사유」 = 농지법 시행령 §24①2호의 내용", () => {
  it("2호의 내용(교도소·구치소 또는 보호감호시설에 수용 중인 경우)을 직접 적는다", () => {
    const t = text();
    expect(t).toContain("시행규칙 §83의3③이 「농지법 시행령」 §24①2호");
    expect(t).toContain("교도소·구치소 또는 보호감호시설에 수용 중인 경우");
  });

  it("같은 항의 다른 호는 인용 밖이고, 2호만 인용한 취지는 확인 필요로 남긴다", () => {
    const t = text();
    for (const s of ["부상으로 3월 이상 치료가 필요한 경우", "3월 이상 국외여행", "농업법인 청산 중", "이 인용에 들어 있지 않으며"]) {
      expect(t, s).toContain(s);
    }
    expect(t).toContain("시행규칙이 2호만 인용한 취지는 확인 필요");
  });

  it("종전 문구(호수가 맞는지 확인 필요)는 없다 — 호수 확인은 끝났다", () => {
    expect(text()).not.toContain("현행 호수와 맞는지");
  });
});
