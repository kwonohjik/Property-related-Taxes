/**
 * anchor — 판정 메뉴 400 메시지에 와이어 경로를 내지 않는다 (리뷰 I-12)
 *
 * 실제 배관(④ 본문 → route → ⑬ 메시지)으로 400을 만든다. 행 번호는 화면(폼) 순서여야 한다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { callOneHouseExemptionAPI } from "@/lib/calc/one-house-exemption-api";
import { formatJudgmentFieldErrors } from "@/lib/calc/one-house-exemption-error-format";
import { POST } from "@/app/api/calc/one-house-exemption/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";

const form = (over: Record<string, unknown> = {}) =>
  ({
    ...createInitialOneHouseJudgmentForm(),
    assets: [{ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01" }],
    transferDate: "2024-06-01",
    contractTotalPrice: "900000000",
    isOneHousehold: true,
    houses: [],
    presaleRights: [],
    ...over,
  }) as unknown as OneHouseJudgmentFormData;

/** 화면과 같은 호출 — fetch만 실제 route로 잇는다. */
async function errorMessage(f: OneHouseJudgmentFormData): Promise<string> {
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    POST(
      new NextRequest(`http://localhost${url}`, {
        method: "POST",
        headers: { ...(init.headers as Record<string, string>), [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: init.body as string,
      }),
    ),
  );
  try {
    await callOneHouseExemptionAPI(f);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("400이 나지 않았다");
}

afterEach(() => vi.unstubAllGlobals());

describe("I-12 판정 메뉴 400 메시지", () => {
  it("보유 주택 행 오류는 화면 번호와 칸 이름으로 낸다", async () => {
    const house = (id: string, acquisitionDate: string) => ({
      id,
      region: "capital",
      acquisitionDate,
      officialPrice: "300000000",
      isInherited: false,
      isLongTermRental: false,
    });
    const msg = await errorMessage(form({ houses: [house("h1", "2018-01-01"), house("h2", "2018-13-45")] }));
    expect(msg).toContain("• 보유 주택 2번 취득일: ");
    expect(msg).not.toMatch(/houses\.\d/);
  });

  it("본문에서 앞 행이 빠져도 폼의 번호를 따른다", () => {
    const f = form({ presaleRights: [{ id: "a" }, { id: "b" }] });
    const msg = formatJudgmentFieldErrors(f, { presaleRights: [{ id: "b" }] }, { "presaleRights.0.region": ["Invalid option: expected one of \"capital\""] }, "오류");
    expect(msg).toBe("오류\n• 분양권·입주권 2번 지역: 선택값이 올바르지 않습니다");
  });

  it("이름 없는 경로도 영문 경로를 내지 않는다", () => {
    const msg = formatJudgmentFieldErrors(form(), {}, { "temporaryTwoHouse.someNewKey": ["Required"], someNewTopKey: ["Required"] }, "오류");
    expect(msg).toBe("오류\n• 일시적 2주택: 필수 입력입니다\n• 기타 입력 항목: 필수 입력입니다");
  });
});
