/**
 * 소유 그래프 단위 테스트 — ⑱ 분류(1·2·3호 경계)·경로 열거(모드별 필터·구 입력 호환)·BigInt 분수·입력 검증(G-1~G-7)·문구 포맷터.
 */
import { describe, it, expect } from "vitest";
import {
  classifySec18, enumerateOwnershipPaths, validateOwnershipGraph, sumPathRatios, holdingInBeneficiary,
  splitOversBig, toNumberFrac, applyTwoFractionsBig, RC_GRAPH_MAX_NODES, RC_GRAPH_MAX_PATHS,
} from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import { formatGraphError } from "@/lib/tax-engine/gift-deemed/related-corp-graph-errors";
import { computeIndirectPaths, computeIndirectRatioBig } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import type { RcIntermediaryCorpItem } from "@/lib/tax-engine/gift-deemed/types";
import { pct } from "./_fixtures/related-corp-multilayer-builders";

type N = { id: string; stake?: number; name?: string; owners?: [string, number][]; corpOwners?: [string, number][] };
const nodes = (xs: N[]): RcIntermediaryCorpItem[] =>
  xs.map((n) => ({
    corpShareholderId: n.id,
    ...(n.name ? { name: n.name } : {}),
    stakeInBeneficiary: n.stake ? pct(n.stake) : { numer: 0, denom: 1 },
    owners: (n.owners ?? []).map(([individualId, p]) => ({ individualId, ratio: pct(p) })),
    ...(n.corpOwners ? { corpOwners: n.corpOwners.map(([corpId, p]) => ({ corpId, ratio: pct(p) })) } : {}),
  }));
const sh = (ids: string[], corp: string[] = []) => [
  ...ids.map((id) => ({ id, isCorporate: false })),
  ...corp.map((id) => ({ id, isCorporate: true })),
];

describe("⑱ 분류 경계", () => {
  it("1호: 정확히 30%는 「이상」이라 해당, 29.99%는 아니다", () => {
    expect(classifySec18(nodes([{ id: "A", stake: 10, owners: [["gap", 30]] }]), ["gap"]).c1[0]).toBe(true);
    expect(classifySec18(nodes([{ id: "A", stake: 10, owners: [["gap", 29.99]] }]), ["gap"]).c1[0]).toBe(false);
  });

  it("1호: 지배주주등 «합산» — 갑 20% + 을 10% = 30%", () => {
    expect(classifySec18(nodes([{ id: "A", stake: 10, owners: [["gap", 20], ["eul", 10]] }]), ["gap", "eul"]).c1[0]).toBe(true);
    // 지배주주등이 아닌 사람의 지분은 합산하지 않는다
    expect(classifySec18(nodes([{ id: "A", stake: 10, owners: [["gap", 20], ["x", 10]] }]), ["gap"]).c1[0]).toBe(false);
  });

  it("2호: 지배주주등 + «1호 법인»이 50% 이상 — 49.99%는 아니고 50%는 해당 (2호 법인은 합산 대상이 아니다)", () => {
    const mk = (p: number) =>
      classifySec18(nodes([{ id: "H", owners: [["gap", 40]] }, { id: "C", stake: 10, corpOwners: [["H", p]] }]), ["gap"]);
    expect(mk(49.99).c2[1]).toBe(false);
    expect(mk(50).c2[1]).toBe(true);
    // 2호 법인(H가 1호가 아닐 때)이 보유한 법인은 2호가 아니다 — 재귀 없음
    const nonRecursive = classifySec18(
      nodes([{ id: "H", owners: [["gap", 29]] }, { id: "C", stake: 10, corpOwners: [["H", 100]] }]),
      ["gap"],
    );
    expect(nonRecursive.c1[0]).toBe(false);
    expect(nonRecursive.c2[1]).toBe(false);
  });

  it("3호: 1·2호 법인과 수혜법인 사이에 개재된 법인만 — 수혜법인으로 이어지지 않는 후손·상류 법인은 아니다", () => {
    const g = classifySec18(
      nodes([
        { id: "H", owners: [["gap", 40]] }, // 1호
        { id: "P", stake: 20, corpOwners: [["H", 30]] }, // 개재 → 3호
        { id: "Dead", corpOwners: [["H", 30]] }, // 후손이나 수혜법인에 안 이어짐 → 3호 아님
      ]),
      ["gap"],
    );
    expect([g.c1[0], g.c3[0]]).toEqual([true, false]); // 상류(H)는 3호가 아니다
    expect(g.c3[1]).toBe(true);
    expect(g.c3[2]).toBe(false);
  });

  it("구 2단계 입력(corpOwners 없음)은 분류가 1호뿐이다 — 하위 호환", () => {
    const g = classifySec18(
      nodes([{ id: "A", stake: 30, owners: [["gap", 30]] }, { id: "B", stake: 30, owners: [["gap", 10]] }]),
      ["gap"],
    );
    expect(g.sec18).toEqual([true, false]);
    expect(g.c3).toEqual([false, false]);
  });
});

describe("경로 열거", () => {
  it("구 입력: 법인당 1경로·비율은 owner×stake 미약분 곱·배열 순서 — 구 헬퍼와 동일", () => {
    const ns = nodes([{ id: "A", stake: 40, owners: [["gap", 50]] }, { id: "B", stake: 20, owners: [["gap", 60]] }]);
    const paths = computeIndirectPaths("gap", ns, "ruling");
    expect(paths.map((p) => [p.corpShareholderId, p.numer, p.denom])).toEqual([
      ["A", 5000n * 4000n, 10_000n * 10_000n],
      ["B", 6000n * 2000n, 10_000n * 10_000n],
    ]);
  });

  it("다층: 갑→H 50%→C 100%→수혜법인 60% = 30%, firstHop·사슬 기록", () => {
    const ns = nodes([{ id: "H", name: "H", owners: [["gap", 50]] }, { id: "C", stake: 60, corpOwners: [["H", 100]] }]);
    const [p] = enumerateOwnershipPaths("gap", ns, "ruling");
    expect(p.corpChain).toEqual([0, 1]);
    expect(p.firstHopIndex).toBe(0);
    expect(toNumberFrac(sumPathRatios([p]))).toEqual({ numer: 3, denom: 10 });
  });

  it("수증자 모드는 사슬의 모든 법인이 ⑱여야 한다 — ruling 모드는 ⑱ 불문", () => {
    const ns = nodes([{ id: "Z", stake: 60, owners: [["gap", 20]] }]); // 1호 아님
    expect(enumerateOwnershipPaths("gap", ns, "ruling")).toHaveLength(1);
    expect(enumerateOwnershipPaths("gap", ns, "recipient", ["gap"])).toHaveLength(0);
  });

  it("직접 지분이 있는 상위 법인은 «끝» 경로와 하위로 이어지는 경로를 모두 낸다", () => {
    const ns = nodes([{ id: "H", stake: 20, owners: [["gap", 50]] }, { id: "C", stake: 5, corpOwners: [["H", 100]] }]);
    expect(enumerateOwnershipPaths("gap", ns, "ruling").map((p) => p.corpChain)).toEqual([[0], [0, 1]]);
  });

  it("holdingInBeneficiary — 법인의 직·간접 경로합(⑮2호 분모)", () => {
    const ns = nodes([{ id: "H", stake: 20, owners: [["gap", 50]] }, { id: "C", stake: 5, corpOwners: [["H", 100]] }]);
    expect(toNumberFrac(holdingInBeneficiary(0, ns))).toEqual({ numer: 1, denom: 4 }); // 20% + 100%×5%
    expect(toNumberFrac(holdingInBeneficiary(1, ns))).toEqual({ numer: 1, denom: 20 });
  });

  it("computeIndirectRatioBig(§45의5 공용)는 깊이-1에서 구 구현과 같은 «미약분 곱의 합»을 돌려준다", () => {
    const ns = nodes([{ id: "A", stake: 40, owners: [["gap", 50]] }, { id: "B", stake: 20, owners: [["gap", 60]] }]);
    const { numer, denom } = computeIndirectRatioBig("gap", ns, "ruling");
    // (5000×4000)/1e8 + (6000×2000)/1e8 — 구 sumIndirectPaths(분모 곱 누적)와 같은 비약분 값
    expect(Number(numer) / Number(denom)).toBeCloseTo(0.32, 12);
  });

  it("순환이면 던진다(엔진 방어)", () => {
    const ns = nodes([{ id: "A", stake: 10, owners: [["gap", 50]], corpOwners: [["B", 50]] }, { id: "B", corpOwners: [["A", 50]] }]);
    expect(() => enumerateOwnershipPaths("gap", ns, "ruling")).toThrow(/순환/);
  });
});

describe("BigInt 분수", () => {
  it("한계보유비율 차감을 «작은 것부터» — 합 = 합산 후 초과", () => {
    const ns = nodes([{ id: "H", stake: 20, owners: [["gap", 50]] }, { id: "C", stake: 5, corpOwners: [["H", 100]] }]);
    const paths = enumerateOwnershipPaths("gap", ns, "ruling");
    const { overs, remaining } = splitOversBig(paths, { numer: 10n, denom: 100n });
    expect(overs.map((o) => toNumberFrac(o.over))).toEqual([{ numer: 0, denom: 1 }, { numer: 1, denom: 40 }]);
    expect(remaining.numer).toBe(0n);
  });

  it("applyTwoFractionsBig — 분모 0은 0, 2^53을 넘는 곱도 BigInt로 정확", () => {
    expect(applyTwoFractionsBig(100, { numer: 1, denom: 0 }, { numer: 1, denom: 2 })).toBe(0);
    expect(applyTwoFractionsBig(3_200_000_000, { numer: 1, denom: 5 }, { numer: 99_950_009_999_000_049_999n, denom: 10n ** 20n })).toBe(
      639_680_063, // 6.4e8 × 0.99950009999000049999 = 639,680,063.99…
    );
  });
});

describe("validateOwnershipGraph + formatGraphError (⑧·⑫ 공용)", () => {
  const label = (i: number) => `N${i + 1}`;
  const S = sh(["gap"], ["A", "B"]);

  it("정상(구 2단계·손자회사형)은 null", () => {
    expect(validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 50]] }]), S)).toBeNull();
    expect(
      validateOwnershipGraph(nodes([{ id: "H", name: "H", owners: [["gap", 50]] }, { id: "A", stake: 30, corpOwners: [["H", 100]] }]), S),
    ).toBeNull();
  });

  it("G-5 보유자 없음", () => {
    const e = validateOwnershipGraph(nodes([{ id: "A", stake: 30 }]), S);
    expect(e).toMatchObject({ code: "G-5", nodeIndexes: [0] });
    expect(formatGraphError(e!, label)).toContain("N1의 보유자(개인 또는 상위 법인)를 추가하세요");
  });

  it("G-6 상위 전용 법인(shareholders 행 없음)은 이름 필수·직접지분 없음", () => {
    expect(validateOwnershipGraph(nodes([{ id: "U", owners: [["gap", 50]] }, { id: "A", stake: 30, corpOwners: [["U", 100]] }]), S)).toMatchObject({ code: "G-6", nodeIndexes: [0] });
    expect(validateOwnershipGraph(nodes([{ id: "U", name: "U", stake: 5, owners: [["gap", 50]] }]), S)).toMatchObject({ code: "G-6" });
  });

  it("G-2 고아 참조", () => {
    const e = validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 50]], corpOwners: [["NOPE", 10]] }]), S);
    expect(e).toMatchObject({ code: "G-2", nodeIndexes: [0], detail: { ownerIndex: 0 } });
    expect(formatGraphError(e!, label)).toContain("1번째 상위 법인 보유자");
  });

  it("G-3 보유자 합계 > 100% (100%는 통과, 100.01%는 허용오차 경계)", () => {
    const e = validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 70]], corpOwners: [["B", 40]] }, { id: "B", stake: 5, owners: [["gap", 50]] }]), S);
    expect(e).toMatchObject({ code: "G-3", nodeIndexes: [0] });
    expect(formatGraphError(e!, label)).toContain("현재 110.00% = 개인 70.00% + 상위 법인 40.00%");
    expect(validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 70]], corpOwners: [["B", 30]] }, { id: "B", stake: 5, owners: [["gap", 50]] }]), S)).toBeNull();
  });

  it("G-1 순환(자기 참조 포함)", () => {
    const e = validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 50]], corpOwners: [["B", 10]] }, { id: "B", stake: 5, corpOwners: [["A", 10]] }]), S);
    expect(e).toMatchObject({ code: "G-1", nodeIndexes: [0, 1] });
    expect(formatGraphError(e!, label)).toContain("N1, N2이(가) 서로를 보유하는 순환 구조");
    expect(validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 50]], corpOwners: [["A", 10]] }]), S)).toMatchObject({ code: "G-1", nodeIndexes: [0] });
  });

  it("G-4 수혜법인으로 이어지지 않는 노드", () => {
    const e = validateOwnershipGraph(nodes([{ id: "A", stake: 30, owners: [["gap", 50]] }, { id: "B", owners: [["gap", 50]] }]), S);
    expect(e).toMatchObject({ code: "G-4", nodeIndexes: [1] });
    expect(formatGraphError(e!, label)).toContain("수혜법인으로 이어지지 않습니다");
  });

  it(`G-7 노드 ${RC_GRAPH_MAX_NODES}개 초과 · 경로 ${RC_GRAPH_MAX_PATHS}개 초과`, () => {
    const many = nodes(Array.from({ length: RC_GRAPH_MAX_NODES + 1 }, (_, i) => ({ id: `A${i}`, stake: 1, owners: [["gap", 1]] as [string, number][] })));
    const e = validateOwnershipGraph(many, sh(["gap"], many.map((n) => n.corpShareholderId)));
    expect(e).toMatchObject({ code: "G-7", nodeIndexes: [], detail: { count: RC_GRAPH_MAX_NODES + 1, limit: RC_GRAPH_MAX_NODES } });
    expect(formatGraphError(e!, label)).toContain("간접출자법인이 20개를 넘습니다");
    // 경로 폭발: 층마다 4개 법인이 서로 전부 보유 — 4^k 경로
    const layers = 4;
    const width = 4;
    const ns: N[] = [];
    for (let l = 0; l < layers; l++)
      for (let w = 0; w < width; w++)
        ns.push({
          id: `L${l}_${w}`,
          name: `L${l}_${w}`,
          stake: l === layers - 1 ? 5 : 0,
          ...(l === 0 ? { owners: [["gap", 10]] as [string, number][] } : { corpOwners: Array.from({ length: width }, (_, k) => [`L${l - 1}_${k}`, 10] as [string, number]) }),
        });
    const big = validateOwnershipGraph(nodes(ns).slice(0, 16), sh(["gap"], ns.filter((n) => n.stake).map((n) => n.id)));
    expect(big?.code).toBe("G-7");
    expect(formatGraphError(big!, label)).toContain("경로가 200개를 넘습니다");
  });
});
