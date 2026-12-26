/**
 * SR1225-140 — 소유 구분 버튼 라벨이 「토지만 본인 소유 (건물은 타인)」에서 「본인 양도분은 토지뿐 (건물은 타인 소유이거나 이번에 팔지 않음)」으로 바뀌자
 * 화면으로 「토지만 양도」를 고르는 e2e spec 3건의 `getByRole("button", { name: /토지만/ })`가 아무것도 잡지 못해 4분 타임아웃으로 실패했다(브라우저 확인 실측).
 * e2e는 CI에서만 돌아 늦게 드러나므로, 「건물도 함께 양도」 질문에 답하는 spec이 그 앞에서 누르는 버튼 이름 정규식이 지금 라벨과 맞는지 소스로 대조한다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { render, screen, cleanup } from "@testing-library/react";
import { AssetOwnershipSplitSection } from "@/components/calc/transfer/AssetOwnershipSplitSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => cleanup());

const E2E = path.join(process.cwd(), "e2e");
const ANSWER = "land-only-building-sold-together-yes";

/** 질문에 답하기 전 마지막으로 이름으로 누르는 버튼 = 소유 구분 「토지만 양도」 버튼 */
function ownerButtonPatterns(): [string, RegExp][] {
  return readdirSync(E2E)
    .filter((f) => f.endsWith(".spec.ts"))
    .flatMap((f): [string, RegExp][] => {
      const src = readFileSync(path.join(E2E, f), "utf8");
      const at = src.indexOf(ANSWER);
      if (at < 0) return [];
      const before = [...src.slice(0, at).matchAll(/getByRole\("button", \{ name: \/([^/]+)\/ \}\)/g)];
      return before.length ? [[f, new RegExp(before[before.length - 1][1])]] : [];
    });
}

describe("e2e 소유 구분 버튼 셀렉터 ↔ 화면 라벨", () => {
  it("「건물도 함께 양도」에 답하는 spec이 누르는 버튼 이름이 「토지만 양도」 버튼 하나만 잡는다", () => {
    const asset = { ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", selfOwns: "land_only" } as AssetForm;
    render(<AssetOwnershipSplitSection asset={asset} onChange={vi.fn()} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    const patterns = ownerButtonPatterns();
    expect(patterns.map(([f]) => f).sort()).toEqual([
      "inherit-gift-owner-split-residue.spec.ts",
      "land-only-household-merge-date.spec.ts",
      "owner-split-residue-followups.spec.ts",
    ]);
    for (const [f, re] of patterns) {
      expect(names.filter((n) => re.test(n)), f).toEqual(["본인 양도분은 토지뿐 (건물은 타인 소유이거나 이번에 팔지 않음)"]);
    }
  });
});
