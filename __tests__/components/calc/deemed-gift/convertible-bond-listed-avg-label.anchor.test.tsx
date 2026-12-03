/**
 * anchor: §40 주식전환 — 상장주식 종가평균 칸의 기간 표기 (⑤ 라벨 · ⑧ · ⑫ 메시지)
 *
 * 「상증령」§30⑤1 단서의 비교 대상은 「전환등 **후**의 1주당 평가가액」이다. 상증법 집행기준 40-30-4
 * (서울행정법원 2023구합53355 각주 인용)는 전환 전 = 「전환 전 2개월이 되는 날부터 전환일 전일까지」,
 * 전환 후 = 「전환일 이후 2개월」 평균으로 가른다. 종전 라벨 「전환일 전후 2개월」은 전환 전 시세를
 * 섞어 넣게 만든다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ConvertibleBondFields } from "@/components/calc/deemed-gift/capital-forms";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

afterEach(cleanup);

const LABEL = "전환일 이후 2개월 종가평균";

function cbForm(over: Partial<DeemedFormState> = {}): DeemedFormState {
  return {
    ...INITIAL_DEEMED,
    type: "convertible_bond",
    giftDate: "2023-07-01",
    cbCaseType: "conversion",
    cbPreConvPrice: "9000",
    cbPreConvShares: "1000000",
    cbConversionPrice: "5000",
    cbIncreasedShares: "200000",
    cbIsListed: true,
    cbListedMarketAvg: "",
    ...over,
  };
}

describe("[CBL] §40 전환 후 종가평균 기간 표기", () => {
  it.each(["conversion", "conversion_reverse"] as const)("[CBL-1] ⑤ %s — 라벨은 「전환일 이후 2개월」", (cbCaseType) => {
    const { container } = render(<ConvertibleBondFields form={cbForm({ cbCaseType })} set={() => {}} />);
    expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
    expect(container.textContent).not.toContain("전환일 전후");
  });

  it("[CBL-2] ⑧ 미입력 차단 메시지", () => {
    expect(validateDeemedInput(cbForm())).toBe(`${LABEL}을 입력하세요`);
  });

  it("[CBL-3] ⑫ API 스키마 메시지", () => {
    const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(cbForm()))));
    expect(parsed.success).toBe(false);
    const messages = parsed.error?.issues.map((i) => i.message) ?? [];
    expect(messages).toContain(`${LABEL}이 필요합니다 (상증령 §30⑤1 단서)`);
    expect(messages.join(" ")).not.toContain("전환일 전후");
  });
});
