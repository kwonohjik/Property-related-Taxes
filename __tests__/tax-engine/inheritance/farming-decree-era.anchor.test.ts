/**
 * 영농상속 시행령 번호 — 상속개시일 시행본 (표시 전용).
 * 본문 확인: 상증령 MST 171442(2016.1.1.) §16 · MST 229469(2021) §15·§16 · 상증법 MST 177183·224835 §18.
 */
import { describe, it, expect } from "vitest";
import { farmingDecreeText, farmingPostMgmtDecree } from "@/lib/tax-engine/data/farming-decree-article";
import { evaluateFarmingEligibility } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const EARLY = "2016-02-04";

describe("farmingDecreeText — 2016.2.5. 전 상속의 §16", () => {
  it.each([
    ["§16⑤ 본문", "구 §16① 본문"],
    ["(시행령 §16⑤)", "(구 시행령 §16①)"],
    ["상증령 §16⑤1호마목", "구 상증령 §16①1호마목"],
    ["§16⑤2호", "구 §16①2호"],
    ["§16⑤바목", "구 §16①1호바목"],
    ["§16② 단서", "구 §16②2호 단서"],
    ["§16②1호가 — 미충족", "구 §16② — 미충족"],
    ["§16②1호나 — 미충족", "구 §16②1호 — 미충족"],
    ["(§16②1호나 단서)", "(구 §16②1호가목)"],
    ["(상증령 §16②1호나·③1호나)", "(구 상증령 §16②1호·③1호)"],
    ["§16③1호가", "구 §16③"],
    ["§16③1호나", "구 §16③1호"],
    ["§16③2호가", "구 §16③"],
    ["§16③2호나", "구 §16③2호"],
    ["§16⑥6호 가·나목", "구 §16④6호 가·나목"],
    ["§16④ 단서", "구 §16⑥ 단서"],
    ["나목(§15⑧3호 각 목)", "나목(구 §15⑥3호 각 목)"],
    ["종전 시행령 §16⑤1호에는", "구 시행령 §16①1호에는"],
    ["상속세및증여세법 시행령 §16⑤", "구 상속세및증여세법 시행령 §16①"],
  ])("%s → %s", (now, then) => {
    expect(farmingDecreeText(now, EARLY)).toBe(then);
  });

  it("이미 「구」 번호인 글·같은 번호·염전(2020 신설)은 그대로 둔다", () => {
    for (const s of ["구 상증령 §16⑥ 단서", "구 상증령 §16①", "§16②2호", "§16③ (18세)", "§16⑭2호", "상증령 §16⑤1호사목"]) {
      expect(farmingDecreeText(s, EARLY)).toBe(s);
    }
  });

  it("2016.2.5.~2018.2.12.: §16은 현행 번호, §15⑧3호만 구 §15⑥3호", () => {
    expect(farmingDecreeText("§16⑤1호 · §15⑧3호", "2018-02-12")).toBe("§16⑤1호 · 구 §15⑥3호");
    expect(farmingDecreeText("§16⑤1호 · §15⑧3호", "2018-02-13")).toBe("§16⑤1호 · §15⑧3호");
  });

  it("상속개시일이 비었거나 2023 이후면 그대로", () => {
    for (const date of [undefined, "", "2023-01-01", "2026-12-31"]) {
      expect(farmingDecreeText("§16⑤ §16②1호나 §15⑧3호", date)).toBe("§16⑤ §16②1호나 §15⑧3호");
    }
  });
});

describe("farmingPostMgmtDecree — 추징 율·이자·정당한 사유", () => {
  it.each([
    [undefined, { rate: "§16⑦", interest: "상증령 §16⑧", justified: "§16⑥" }],
    ["2023-01-01", { rate: "§16⑦", interest: "상증령 §16⑧", justified: "§16⑥" }],
    ["2022-12-31", { rate: "구 §15⑮", interest: "구 상증령 §16⑦", justified: "§16⑥" }],
    ["2020-02-11", { rate: "구 §15⑮", interest: "구 상증령 §16⑦", justified: "§16⑥" }],
    ["2020-02-10", { rate: "구 §15⑬", interest: "구 상증령 §16⑦", justified: "§16⑥" }],
    ["2018-02-13", { rate: "구 §15⑬", interest: "구 상증령 §16⑦", justified: "§16⑥" }],
    ["2018-02-12", { rate: "구 §15⑪", interest: undefined, justified: "§16⑥" }],
    ["2016-02-05", { rate: "구 §15⑪", interest: undefined, justified: "§16⑥" }],
    ["2016-02-04", { rate: "구 §15⑪", interest: undefined, justified: "구 §16④" }],
  ])("%s", (date, expected) => {
    expect(farmingPostMgmtDecree(date)).toEqual(expected);
  });
});

describe("계산 결과의 영농 시행령 번호", () => {
  const input = { type: "personal" } as FarmingInheritanceInput;

  it("2016.2.5. 전 상속의 미충족 사유는 바뀐 번호를 「구」 번호로 낸다", () => {
    const text = evaluateFarmingEligibility(input, EARLY).reasons.join(" / ");
    expect(text).toContain("구 §16②");
    expect(text).not.toMatch(/§16②1호[가나] —|§16③[12]호[가나]/);
  });

  it("2023 이후 상속의 사유는 그대로다", () => {
    const { reasons } = evaluateFarmingEligibility(input, "2024-03-01");
    expect(reasons.join(" ")).not.toContain("구 ");
    expect(reasons.join(" ")).toContain("§16③1호");
  });
});
