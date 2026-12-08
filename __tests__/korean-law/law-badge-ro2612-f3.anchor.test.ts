/**
 * 결과 화면 법령 배지 파서 anchor — RO2612 F3 (r2-pdf-robust-05·06·07).
 *
 * - 05: 「X 법률 제N호 부칙 제M조」「X 법률 제N호 §K」는 법률 번호(제N호)를 조문으로 읽어
 *   「X 법률 제N조」를 열었다. 공포번호로 특정한 개정본·부칙 인용과 「구 X」 인용은 현행 조문
 *   팝업(/api/law/article = 현행 본문)으로 열 수 없으므로 ref를 만들지 않는다(텍스트 배지·외부 링크).
 * - 06: 상증칙·조특칙·「상증세법 시행규칙」·「조특법 시행령」·자본시장법(·시행령)·
 *   「상속세 및 증여세법 시행령」을 정식명으로 푼다.
 * - 07: 복합 인용의 하이라이트 마커는 첫 ref가 가리키는 조문 범위에서만 모은다.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  parseLawRef,
  parseLawRefsForModal,
  buildLawUrl,
  extractFirstRefClauseMarkers,
} from "@/lib/utils/law-url";
import { resolveLawAlias } from "@/lib/korean-law/aliases";
import { routeQuery } from "@/lib/korean-law/router/query-router";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes/acquisition";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift-valuation";

const lawUrl = (name: string) => `https://www.law.go.kr/법령/${encodeURIComponent(name)}`;

describe("r2-pdf-robust-05 — 공포번호(제N호)·부칙 인용을 조문으로 읽지 않는다", () => {
  it("F3-05a 지방세법 법률 제16855호 부칙 제3조 → ref 없음 · 외부 링크는 지방세법", () => {
    const s = ACQUISITION.HOUSING_RATE_16855_APPLICATION;
    expect(s).toBe("지방세법 법률 제16855호 부칙 제3조");
    expect(parseLawRef(s)).toBeNull();
    expect(buildLawUrl(s)).toBe(lawUrl("지방세법"));
  });

  it("F3-05b 개정본 특정 인용 「지방세법 법률 제16855호 §11④2호」도 현행 조문으로 열지 않는다", () => {
    expect(parseLawRef(ACQUISITION.PRE_17473_FOUR_HOUSE_RATE)).toBeNull();
    expect(buildLawUrl(ACQUISITION.PRE_17473_FOUR_HOUSE_RATE)).toBe(lawUrl("지방세법"));
  });

  it("F3-05c 시행령 공포번호 부칙 — 약칭도 풀어서 외부 링크", () => {
    expect(parseLawRef("상증령 대통령령 제27835호 부칙 §1")).toBeNull();
    expect(buildLawUrl("상증령 대통령령 제27835호 부칙 §1")).toBe(lawUrl("상속세및증여세법 시행령"));
    expect(parseLawRef("지방세법 시행령 대통령령 제36736호 부칙 제2조")).toBeNull();
    expect(parseLawRef("민간임대주택에 관한 특별법 부칙<제13499호> 제3조③3호")).toBeNull();
    expect(parseLawRef("부칙 §12848호 제10조②")).toBeNull();
  });

  it("F3-05d 「제N조」 뒤 「·제M조」 나열도 ref 없음(이름 없는 조각은 원래 skip)", () => {
    expect(parseLawRefsForModal("지방세법 법률 제17473호 부칙 제3조·제7조")).toEqual([]);
  });

  it("F3-05e 같은 문자열의 현행 조문 조각은 그대로 ref — 부칙 조각만 빠진다", () => {
    expect(parseLawRefsForModal("조특법 §69 · 조특법 법률 제6762호 부칙 제29조 ①")).toEqual([
      { lawName: "조세특례제한법", articleNum: "69" },
    ]);
  });

  it("F3-05f 부칙 조각 뒤 단독 「시행령」은 현행 본법에 귀속하지 않는다", () => {
    expect(parseLawRefsForModal("소득세법 §89 · 소득세법 법률 제N호 부칙 제2조 · 시행령 §154")).toEqual([
      { lawName: "소득세법", articleNum: "89" },
    ]);
  });

  it("F3-05g 회귀: 「제N조」 표기·가지번호는 그대로", () => {
    expect(parseLawRef("상속세및증여세법 제19조")).toEqual({ lawName: "상속세및증여세법", articleNum: "19" });
    expect(parseLawRef("소득세법 제168조의14")).toEqual({ lawName: "소득세법", articleNum: "168의14" });
    expect(parseLawRef("소득세법시행령 §168조의14")).toEqual({ lawName: "소득세법 시행령", articleNum: "168의14" });
  });
});

describe("r2-pdf-robust-06 — 약칭·「구」 인용", () => {
  it.each([
    ["상증칙", "상속세및증여세법 시행규칙"],
    ["상증세법 시행규칙", "상속세및증여세법 시행규칙"],
    ["상속세 및 증여세법 시행령", "상속세및증여세법 시행령"],
    ["조특칙", "조세특례제한법 시행규칙"],
    ["조특법 시행령", "조세특례제한법 시행령"],
    ["자본시장법", "자본시장과 금융투자업에 관한 법률"],
    ["자본시장법 시행령", "자본시장과 금융투자업에 관한 법률 시행령"],
  ])("F3-06a %s → %s", (alias, full) => {
    expect(resolveLawAlias(alias)).toBe(full);
  });

  it("F3-06b 신탁이익 증여의제 「상증칙 §19의2」 → 상증법 시행규칙 제19조의2", () => {
    expect(parseLawRef(GIFT.TRUST_BENEFIT_RATE)).toEqual({
      lawName: "상속세및증여세법 시행규칙",
      articleNum: "19의2",
    });
  });

  it("F3-06c 자경농지 법인전환 「조특법 시행령 §66④1호·§66⑦」·「자본시장법 §165의6①3호」", () => {
    expect(parseLawRef(TRANSFER.REDUCTION_SELF_FARMING_INCORP)).toEqual({
      lawName: "조세특례제한법 시행령",
      articleNum: "66",
    });
    expect(parseLawRef(GIFT.CONTRIBUTION_PUBLIC_OFFERING)).toEqual({
      lawName: "자본시장과 금융투자업에 관한 법률",
      articleNum: "165의6",
    });
  });

  it("F3-06d 「구 상증법 §63 ③」 → 현행 조문 팝업 없음 · 외부 링크는 정식명", () => {
    expect(parseLawRef(VALUATION.PREMIUM_10_ERA)).toBeNull();
    expect(buildLawUrl(VALUATION.PREMIUM_10_ERA)).toBe(lawUrl("상속세및증여세법"));
    expect(parseLawRef("구 소득세법 시행령 §167의2")).toBeNull();
  });

  it("F3-06e 게이트: legal-codes 전 문자열의 ref 법령명에 약칭 꼴·공포번호·「구」가 남지 않는다", async () => {
    const dir = path.join(process.cwd(), "lib/tax-engine/legal-codes");
    const strings: string[] = [];
    const walk = (o: unknown) => {
      if (typeof o === "string") strings.push(o);
      else if (o && typeof o === "object") for (const v of Object.values(o)) walk(v);
    };
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      walk(await import(path.join(dir, f)));
    }
    expect(strings.length).toBeGreaterThan(1000);
    const bad = new Set<string>();
    for (const s of strings) {
      for (const r of parseLawRefsForModal(s)) {
        if (
          /^구\s/.test(r.lawName) ||
          /(법|령|칙) (법률|대통령령|총리령|[가-힣]*부령)$|부칙/.test(r.lawName) ||
          // 「상증 평가준칙」은 국세청 훈령(행정규칙) 인용 — 약칭 별칭 문제가 아니라 범위 밖(조문 API는 법령만)
          (/(?<!시행규)칙$/.test(r.lawName) && r.lawName !== "상증 평가준칙") ||
          /^(상증세법|조특법|상증법|자본시장법) 시행(령|규칙)$/.test(r.lawName) ||
          r.lawName === "자본시장법" ||
          r.lawName === "상속세 및 증여세법 시행령"
        ) {
          bad.add(`${r.lawName} ← ${s}`);
        }
      }
    }
    expect([...bad]).toEqual([]);
  });
});

describe("r2-pdf-robust-07 — 하이라이트는 첫 ref 조문 범위만", () => {
  it("F3-07a 농특세 차감 「농어촌특별세법 §5①1호·③, 농어촌특별세법 시행령 §5②」 → ①③ (② 제외)", () => {
    expect(extractFirstRefClauseMarkers(TRANSFER.RURAL_SURTAX_DEDUCTION)).toEqual(["①", "③"]);
  });

  it("F3-07b 「상증법 §39①1호 나목 · 상증령 §29②2호 다목」 → ①", () => {
    expect(extractFirstRefClauseMarkers(GIFT.CS_LEG_NO_RELATION_LOW)).toEqual(["①"]);
  });

  it("F3-07c 같은 조문 이름 없는 반복(§66⑦)은 포함, 다른 조문(§94②)은 제외", () => {
    expect(extractFirstRefClauseMarkers(TRANSFER.REDUCTION_SELF_FARMING_INCORP)).toEqual(["④", "⑦"]);
    expect(extractFirstRefClauseMarkers("소득세법 §89①·§94②")).toEqual(["①"]);
  });

  it("F3-07d 단일 인용 회귀 — 「상증령 §56①④」 → ①④ · 「§63③ 할증」(이름 없음) → 전체 문자열", () => {
    expect(extractFirstRefClauseMarkers("상증령 §56①④")).toEqual(["①", "④"]);
    expect(extractFirstRefClauseMarkers("§63③ 할증평가")).toEqual(["③"]);
  });

  it("F3-07e 앞 조각이 부칙(ref 없음)이면 첫 ref 조각부터 모은다", () => {
    expect(extractFirstRefClauseMarkers("조특법 법률 제6762호 부칙 제29조 ① · 조특법 §69②")).toEqual(["②"]);
  });
});

describe("/law 화면 회귀 — 별칭 추가가 Query Router 조문 조회에 반영된다", () => {
  it.each([
    ["자본시장법 제9조", "자본시장과 금융투자업에 관한 법률", "제9조"],
    ["조특법 시행령 제66조", "조세특례제한법 시행령", "제66조"],
    ["상증칙 제19조의2", "상속세및증여세법 시행규칙", "제19조의2"],
    ["상증법 제22조", "상속세및증여세법", "제22조"],
  ])("F3-LAW %s → get_law_text(%s %s)", (q, lawName, articleNo) => {
    const r = routeQuery(q);
    expect(r.tool).toBe("get_law_text");
    expect(r.params).toEqual({ lawName, articleNo });
  });

  it("F3-LAW 행위시법 경로도 정식명 — 「2022년 당시 자본시장법 9조」", () => {
    const r = routeQuery("2022년 당시 자본시장법 9조");
    expect(r.tool).toBe("applicable_law");
    expect(r.params.lawName).toBe("자본시장과 금융투자업에 관한 법률");
  });
});
