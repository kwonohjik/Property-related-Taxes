/**
 * 2026-11 리뷰 I-06 — 판정 메뉴 ④ → ⑫ 「무손실」 계약.
 *
 * 판정 메뉴 본문은 `propertySchema`(⑫)를 지난다. Zod는 모르는 키를 **조용히 버리므로**, ④가 싣는 칸이 ⑫에 없으면 오류 없이
 * 엔진에 닿지 않는다. 해석례 평가셋 전 시료 + 손 시료로 「본문의 모든 값 경로가 파싱 결과에 남는다」와
 * 「⑧ 오류 0 ⇒ ⑫ 성공」을 두 메뉴에서 단언한다.
 *
 * ⚠️ 시료가 채우지 않은 새 필드는 여기서 잡히지 않는다 — 판정 메뉴에 칸을 더하면 `RICH`에도 채운다.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { propertyBaseShape } from "@/lib/api/transfer-tax-schema-base-shape";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const DIR = join(__dirname, "one-house-rulings/cases");
const CASES: RulingCase[] = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as RulingCase[]);
/** 폼을 적은 시료만 — `referenceForm`(표현 불가 사례의 근사 폼)도 본문 모양의 시료로 쓴다. */
const SAMPLES = CASES.flatMap((c) =>
  (["form", "referenceForm"] as const).filter((w) => c[w]).map((w) => ({ c, w })),
);

/** 평가셋에 없는 칸 — 장기저당·증여받은 일반주택·상속 입주권 선택·지정 지구 선언. */
const RICH: RulingCase[] = [
  {
    id: "rich-housing",
    today: "2026-06-01",
    form: {
      transferDate: "2026-05-01",
      contractTotalPrice: "1500000000",
      generalHouseGiftedFromDecedentWithin2yr: "yes",
      generalHouseGiftDate: "2025-01-01",
      inheritedRightChoiceWhenBothHeld: "presale_right",
      asset: {
        assetKind: "housing",
        acquisitionDate: "2015-01-01",
        regionCode: "1168010100",
        regionInDesignatedDistrict: true,
        longTermMortgageHouse: true,
      },
      houses: [{ id: "h1", acquisitionOrigin: "general", isInherited: true, inheritedDate: "2020-01-01" }],
    },
  } as unknown as RulingCase,
];

/** 값이 있는 경로만 — 배열은 첨자를 포함한다. `undefined`는 JSON 왕복에서 사라진다. */
function leafPaths(v: unknown, prefix = ""): string[] {
  if (v === null || typeof v !== "object") return [prefix];
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => leafPaths(x, prefix ? `${prefix}.${k}` : k));
}
const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const MENUS = [
  { name: "1주택", body: buildOneHouseExemptionApiBody, validate: validateAllSteps },
  { name: "중과", body: (f: Parameters<typeof buildMultiHouseSurchargeApiBody>[0]) => buildMultiHouseSurchargeApiBody(f).property, validate: validateAllSurchargeSteps },
] as const;

beforeAll(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => vi.useRealTimers());

describe.each(MENUS)("I-06 $name 메뉴 ④ → ⑫", ({ body, validate }) => {
  it("본문 값 경로가 파싱 결과에 모두 남고, ⑧ 오류 0이면 ⑫가 성공한다", () => {
    const lost: string[] = [];
    const blockedByZod: string[] = [];
    let parsedCount = 0;
    for (const { c, w } of [...SAMPLES, ...RICH.map((c) => ({ c, w: "form" as const }))]) {
      vi.setSystemTime(new Date(`${c.today}T03:00:00Z`));
      const form = buildCaseForm(c, w);
      const sent = roundTrip(body(form));
      const parsed = propertySchema.safeParse(sent);
      if (!parsed.success) {
        if (validate(form).every((e) => e.severity !== "error")) blockedByZod.push(`${c.id}: ${parsed.error.issues[0]?.path.join(".")}`);
        continue;
      }
      parsedCount++;
      const kept = new Set(leafPaths(roundTrip(parsed.data)));
      lost.push(...leafPaths(sent).filter((p) => p && !kept.has(p)).map((p) => `${c.id}: ${p}`));
    }
    expect(lost).toEqual([]);
    expect(blockedByZod).toEqual([]);
    expect(parsedCount).toBeGreaterThan(SAMPLES.length * 0.95);
  }, 60_000);
});

describe("I-06 가드 자체의 구별력", () => {
  it("⑫에서 키 하나를 빼면 그 값이 사라진 것으로 잡힌다", () => {
    vi.setSystemTime(new Date("2026-06-01T03:00:00Z"));
    const sent = roundTrip(buildOneHouseExemptionApiBody(buildCaseForm(RICH[0])));
    const { transferDate: _dropped, ...rest } = propertyBaseShape;
    const kept = new Set(leafPaths(roundTrip(z.object(rest).parse(sent))));
    expect(leafPaths(sent).filter((p) => !kept.has(p))).toContain("transferDate");
  });
});
