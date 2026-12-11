/**
 * §45의3 다층 소유 그래프 + ⑭2호·4호 — ④ API 변환 ↔ ⑧ validate ↔ ⑫ Zod 정합 (계획서 §5.2).
 *
 * 한 술어를 세 층이 공유하는지(3중 패턴)·⑫가 새 필드를 strip하지 않는지·⑧과 ⑫가 같은 그래프 오류를 같은 코드로
 * 판정하는지·구 폼(신규 키 없음)의 ④ 출력이 불변인지를 고정한다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { validateOwnershipGraph } from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import { RC_GRAPH_MAX_NODES } from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import { RC_GRAPH_MAX_PATHS } from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import type { RcGraphErrorCode } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import { isRcGraphVisible, isRcSec14Visible } from "@/lib/calc/gift-deemed-rc-graph-gate";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

/** 테스트 전용 느슨한 JSON 뷰 */
type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Row = DeemedFormState["rcIntermediaryCorps"][number];
type Sales = DeemedFormState["rcSalesPartners"][number];

const owner = (individualId: string, ratioPctStr: string) => ({ individualId, ratioPctStr, dividendIncomeStr: "" });
const facts2 = { holdingCompany: true, beneficiaryIsSubOrGrandchild: true, partnerIsOtherSubOrGrandchild: true };
const facts4 = { childCorpRelation: true, noRulingHolding: true, noCrossHolding: true, noInterveningHolding: true };

const rowH = (extra: Partial<Row> = {}): Row =>
  ({ id: "rowH", corpShareholderId: "rowH", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", upperOnly: true, name: "H", owners: [owner("gap", "50"), owner("eul", "20")], corpOwners: [], ...extra }) as Row;
const rowC = (extra: Partial<Row> = {}): Row =>
  ({ id: "rowC", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [], corpOwners: [{ upperRowId: "rowH", ratioPctStr: "100" }], ...extra }) as Row;
const salesB = (extra: Partial<Sales> = {}): Sales =>
  ({ id: "B", name: "B", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [], sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: facts2 }, ...extra }) as Sales;
const salesC: Sales = { id: "X", name: "비특수", salesAmountStr: "3000000000", isRelated: false, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;

/** C-15 손자회사형 폼: 갑→H 50%·을→H 20%, H→C 100%, C→수혜법인 60%, 매출처 B(⑭2호 H 40%) */
function grandchildForm(over: Partial<DeemedFormState> = {}): DeemedFormState {
  return {
    ...INITIAL_DEEMED,
    type: "related_corp",
    giftDate: "2025-12-31",
    rcEnterpriseSize: "small",
    rcTotalSalesStr: "10000000000",
    rcPreTaxAdjOperatingIncomeStr: "2000000000",
    rcTaxableIncomeStr: "2000000000",
    rcCorporateTaxNetStr: "400000000",
    rcShareholders: [
      { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false },
      { id: "eul", name: "을", relation: "relative", directRatioPctStr: "0", isCorporate: false },
      { id: "C", name: "C", relation: "other", directRatioPctStr: "60", isCorporate: true },
      { id: "byung", name: "병", relation: "other", directRatioPctStr: "40", isCorporate: false },
    ],
    rcIntermediaryCorps: [rowH(), rowC()],
    rcSalesPartners: [salesB(), salesC],
    ...over,
  } as unknown as DeemedFormState;
}

const input = (f: DeemedFormState) => buildDeemedGiftInput(f) as unknown as Rec;
const wire = (f: DeemedFormState) => JSON.parse(JSON.stringify(buildDeemedGiftInput(f)));

describe("④ 변환 — 다층 노드·⑭2·4호", () => {
  it("[ML-0] 상위 전용 노드는 name + 직접지분 0/1, corpOwners는 폼 행 id → corpShareholderId로 번역된다", () => {
    const out = input(grandchildForm());
    const [h, c] = out.intermediaryCorps;
    expect(h).toMatchObject({ corpShareholderId: "rowH", name: "H", stakeInBeneficiary: { numer: 0, denom: 1 } });
    expect(h.corpOwners).toBeUndefined();
    expect(c.corpOwners).toEqual([{ corpId: "rowH", ratio: { numer: 10_000, denom: 10_000 } }]);
    expect(c.name).toBeUndefined();
  });

  it("[ML-1] ⑭2호의 via(폼 행 id)는 노드의 corpShareholderId로 번역되고 선언은 그대로(OFF도) 전송된다", () => {
    const f = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: { ...facts2, partnerIsOtherSubOrGrandchild: false } } }), salesC] });
    expect(input(f).salesPartners[0].sec14n2).toEqual({
      viaCorpShareholderId: "rowH",
      stakeInPartner: { numer: 4000, denom: 10_000 },
      facts: { ...facts2, partnerIsOtherSubOrGrandchild: false },
    });
  });

  it("[ML-2] 렌더 게이트 3종 — 특수관계 off · ⑩ 호 선택 · 섹션 3 닫힘이면 sec14n2/n4가 전송되지 않는다", () => {
    expect(input(grandchildForm({ rcSalesPartners: [salesB({ isRelated: false }), salesC] })).salesPartners[0].sec14n2).toBeUndefined();
    expect(input(grandchildForm({ rcSalesPartners: [salesB({ exclusionTypes: ["sec10_5"] }), salesC] })).salesPartners[0].sec14n2).toBeUndefined();
    const closed = grandchildForm({
      rcShareholders: grandchildForm().rcShareholders.map((s) => ({ ...s, isCorporate: false })),
    } as Partial<DeemedFormState>);
    expect(isRcGraphVisible(closed)).toBe(false);
    expect(input(closed).intermediaryCorps).toEqual([]);
    expect(input(closed).salesPartners[0].sec14n2).toBeUndefined();
    // 긍정 짝
    expect(isRcGraphVisible(grandchildForm())).toBe(true);
    expect(isRcSec14Visible(salesB())).toBe(true);
    expect(input(grandchildForm()).salesPartners[0].sec14n2).toBeDefined();
  });

  it("[ML-3] 구 폼(신규 키 없음)의 ④ 출력에는 corpOwners·name·sec14n2·sec14n4 키가 «아예 없다»", () => {
    const legacyRow = { id: "rowC", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [owner("gap", "50")] } as Row;
    const legacySales = { id: "B", name: "B", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;
    const json = JSON.stringify(wire(grandchildForm({ rcIntermediaryCorps: [legacyRow], rcSalesPartners: [legacySales, salesC] })));
    for (const key of ["corpOwners", "\"name\":\"H\"", "sec14n2", "sec14n4", "upperOnly"]) expect(json).not.toContain(key);
  });
});

describe("⑧ validate — 그래프 오류·⑭2·4호", () => {
  it("[ML-4] 정상(손자회사형)은 통과한다", () => {
    expect(validateDeemedInput(grandchildForm())).toBeNull();
  });

  it("[ML-5] G-1 순환 — 위치를 지목하는 문구", () => {
    const f = grandchildForm({
      rcIntermediaryCorps: [rowH({ corpOwners: [{ upperRowId: "rowC", ratioPctStr: "10" }] }), rowC()],
    });
    const msg = validateDeemedInput(f);
    expect(msg).toContain("서로를 보유하는 순환 구조");
    expect(msg).toContain("1번째 간접출자법인 「H」");
    expect(msg).toContain("2번째 간접출자법인 「C」");
  });

  it("[ML-6] G-3 보유자 합계 > 100%, G-5 보유자 없음, G-6 상위 전용 이름 필수, G-4 수혜법인에 안 이어짐, G-2 고아", () => {
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH({ owners: [owner("gap", "70"), owner("eul", "50")] }), rowC()] }))).toContain("보유자 합계가 100%를 넘습니다");
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH({ owners: [] }), rowC()] }))).toContain("1번째 간접출자법인 「H」의 보유자(개인 또는 상위 법인)를 추가하세요");
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH({ name: "  " }), rowC()] }))).toContain("법인 이름을 입력하세요");
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH({ upperOnly: true }), rowC({ corpOwners: [] , owners: [owner("gap", "10")] })] }))).toContain("수혜법인으로 이어지지 않습니다");
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [{ upperRowId: "gone", ratioPctStr: "100" }] })] }))).toContain("가리키는 법인이 간접출자법인 목록에 없습니다");
  });

  it("[ML-7] 행 단위 — 상위 법인 보유자의 선택·지분율 누락", () => {
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [{ upperRowId: "", ratioPctStr: "100" }] })] }))).toContain("상위 법인 보유자를 선택하세요");
    expect(validateDeemedInput(grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [{ upperRowId: "rowH", ratioPctStr: "" }] })] }))).toContain("지분율을 입력하세요");
  });

  it("[ML-8] ⑭2호 — 선언 OFF는 차단하지 않고, 숫자·참조 결함만 차단한다(자동 안분 fallback 금지)", () => {
    const off = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: { holdingCompany: false, beneficiaryIsSubOrGrandchild: false, partnerIsOtherSubOrGrandchild: false } } }), salesC] });
    expect(validateDeemedInput(off)).toBeNull();
    const blank = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "", facts: facts2 } }), salesC] });
    expect(validateDeemedInput(blank)).toContain("⑭2호: 지주회사의 특수관계법인에 대한 주식보유비율을 입력하세요");
    expect(validateDeemedInput(blank)).toContain("§34의3⑭2호");
    const over = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "100.5", facts: facts2 } }), salesC] });
    expect(validateDeemedInput(over)).toContain("100%를 넘을 수 없습니다");
    const orphan = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "gone", stakePctStr: "40", facts: facts2 } }), salesC] });
    expect(validateDeemedInput(orphan)).toContain("목록에 없습니다");
    const self = grandchildForm({ rcSalesPartners: [salesB({ intermediaryCorpShareholderId: "rowH" }), salesC] });
    expect(validateDeemedInput(self)).toContain("자신을 지주회사로 고를 수 없습니다");
  });

  it("[ML-9] ⑭4호 문구는 «간접출자법인»", () => {
    const f = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: undefined, sec14n4: { viaRowId: "rowH", stakePctStr: "", facts: facts4 } }), salesC] });
    expect(validateDeemedInput(f)).toContain("⑭4호: 간접출자법인의 특수관계법인에 대한 주식보유비율을 입력하세요");
  });

  it("[ML-10] 게이트 밖(⑩ 호 선택·섹션 3 닫힘)의 stale sec14 값은 차단하지 않는다 — 화면에 없는 칸을 요구하지 않는다", () => {
    const stale = salesB({ exclusionTypes: ["sec10_5"], sec14n2: { viaRowId: "gone", stakePctStr: "", facts: facts2 } });
    expect(validateDeemedInput(grandchildForm({ rcSalesPartners: [stale, salesC] }))).toBeNull();
  });
});

describe("⑫ Zod — 같은 그래프 함수·strip 탐지", () => {
  const parse = (f: DeemedFormState) => deemedGiftInputSchema.safeParse(wire(f));

  it("[ML-11] 정상 입력은 통과하고 새 필드가 strip되지 않는다(엔진 도달)", () => {
    const parsed = parse(grandchildForm());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const data = parsed.data as unknown as Rec;
    expect(data.intermediaryCorps[0].name).toBe("H");
    expect(data.intermediaryCorps[1].corpOwners).toEqual([{ corpId: "rowH", ratio: { numer: 10_000, denom: 10_000 } }]);
    expect(data.salesPartners[0].sec14n2.facts).toEqual(facts2);
  });

  /** ⑧(`validateDeemedInput`)과 ⑫(Zod)가 같은 그래프 오류를 «같은 code»로 판정하는지 — 문구는 같은 `formatGraphError`가 만든다 */
  const graphCode = (f: DeemedFormState) => {
    const w = wire(f);
    return validateOwnershipGraph(w.intermediaryCorps, w.shareholders)?.code;
  };
  const zodMessages = (f: DeemedFormState): string[] => {
    const r = parse(f);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it("[ML-12] ⑧↔⑫ 격자 — G-1·G-3·G-4·G-5·G-6·G-7은 두 층이 «같은 code»·같은 오류 문구 본체로 막는다", () => {
    const manyNodes = (n: number) => {
      const corps = Array.from({ length: n }, (_, i) => ({ id: `K${i}`, name: `K${i}`, relation: "other", directRatioPctStr: "1", isCorporate: true }));
      return grandchildForm({
        rcShareholders: [
          { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false },
          ...corps,
          { id: "byung", name: "병", relation: "other", directRatioPctStr: String(100 - n), isCorporate: false },
        ],
        rcIntermediaryCorps: corps.map((c) => ({ id: `r${c.id}`, corpShareholderId: c.id, stakeInBeneficiaryPctStr: "1", distributableProfitStr: "", owners: [owner("gap", "1")], corpOwners: [] })),
        rcSalesPartners: [salesB({ sec14n2: undefined }), salesC],
      } as unknown as Partial<DeemedFormState>);
    };
    const cases: [string, RcGraphErrorCode, DeemedFormState, string][] = [
      ["순환", "G-1", grandchildForm({ rcIntermediaryCorps: [rowH({ corpOwners: [{ upperRowId: "rowC", ratioPctStr: "10" }] }), rowC()] }), "순환 구조"],
      ["합계>100", "G-3", grandchildForm({ rcIntermediaryCorps: [rowH({ owners: [owner("gap", "70"), owner("eul", "50")] }), rowC()] }), "보유자 합계가 100%를 넘습니다"],
      ["보유자 없음", "G-5", grandchildForm({ rcIntermediaryCorps: [rowH({ owners: [] }), rowC()] }), "보유자(개인 또는 상위 법인)를 추가하세요"],
      ["이름 없음", "G-6", grandchildForm({ rcIntermediaryCorps: [rowH({ name: "" }), rowC()] }), "법인 이름을 입력하세요"],
      ["안 이어짐", "G-4", grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [], owners: [owner("gap", "10")] })] }), "수혜법인으로 이어지지 않습니다"],
      [`노드 ${RC_GRAPH_MAX_NODES + 1}개`, "G-7", manyNodes(RC_GRAPH_MAX_NODES + 1), `간접출자법인이 ${RC_GRAPH_MAX_NODES}개를 넘습니다`],
    ];
    for (const [name, code, f, phrase] of cases) {
      expect(graphCode(f), `${name} code`).toBe(code);
      expect(validateDeemedInput(f), `⑧ ${name}`).toContain(phrase);
      expect(zodMessages(f).join(" | "), `⑫ ${name}`).toContain(phrase);
    }
    // 긍정 짝 — 상한 이하(노드 20개)는 두 층 모두 통과
    expect(validateDeemedInput(manyNodes(RC_GRAPH_MAX_NODES))).toBeNull();
    expect(parse(manyNodes(RC_GRAPH_MAX_NODES)).success).toBe(true);
  });

  it("[ML-12b] G-2 고아 참조 — ⑧은 폼 행 id가 없을 때, ⑫는 wire의 corpId가 노드 목록에 없을 때 같은 G-2 문구로 막는다", () => {
    const orphanForm = grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [{ upperRowId: "gone", ratioPctStr: "100" }] })] });
    expect(validateDeemedInput(orphanForm)).toContain("상위 법인 보유자가 가리키는 법인이 간접출자법인 목록에 없습니다");
    // ④는 해소 실패를 corpId ""로 보내 스키마(min(1))가 먼저 막는다 — 비어 있지 않은 고아 id로 ⑫ refine의 G-2를 직접 확인
    const w = wire(grandchildForm());
    w.intermediaryCorps[1].corpOwners[0].corpId = "NOPE";
    const r = deemedGiftInputSchema.safeParse(w);
    expect(r.success).toBe(false);
    const msgs = r.success ? "" : r.error.issues.map((i) => i.message).join(" | ");
    expect(msgs).toContain("상위 법인 보유자가 가리키는 법인이 간접출자법인 목록에 없습니다");
    expect(validateOwnershipGraph(w.intermediaryCorps, w.shareholders)?.code).toBe("G-2");
    expect(parse(orphanForm).success).toBe(false); // ④ 출력("")도 ⑫가 거부
  });

  it("[ML-12c] G-7 경로 상한 — 층마다 4개 법인이 서로 전부 보유하면 경로 4^k 폭발: ⑧·⑫ 같은 code", () => {
    const layers = 4;
    const width = 4;
    const ids: string[][] = Array.from({ length: layers }, (_, l) => Array.from({ length: width }, (_, w) => `L${l}_${w}`));
    const rows: Row[] = [];
    ids.forEach((layer, l) =>
      layer.forEach((id) => {
        const lastLayer = l === layers - 1;
        rows.push({
          id: `row${id}`,
          corpShareholderId: lastLayer ? id : `row${id}`,
          stakeInBeneficiaryPctStr: lastLayer ? "1" : "",
          distributableProfitStr: "",
          upperOnly: !lastLayer,
          name: id,
          owners: l === 0 ? [owner("gap", "10")] : [],
          corpOwners: l === 0 ? [] : ids[l - 1].map((up) => ({ upperRowId: `row${up}`, ratioPctStr: "10" })),
        } as Row);
      }),
    );
    const lastCorps = ids[layers - 1].map((id) => ({ id, name: id, relation: "other", directRatioPctStr: "1", isCorporate: true }));
    const f = grandchildForm({
      rcShareholders: [
        { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false },
        ...lastCorps,
        { id: "byung", name: "병", relation: "other", directRatioPctStr: "96", isCorporate: false },
      ],
      rcIntermediaryCorps: rows,
      rcSalesPartners: [salesB({ sec14n2: undefined }), salesC],
    } as unknown as Partial<DeemedFormState>);
    expect(graphCode(f)).toBe("G-7");
    expect(validateDeemedInput(f)).toContain(`경로가 ${RC_GRAPH_MAX_PATHS}개를 넘습니다`);
    expect(zodMessages(f).join(" | ")).toContain(`경로가 ${RC_GRAPH_MAX_PATHS}개를 넘습니다`);
  });

  it("[ML-12d] gate off 축 — 법인주주가 없으면(섹션 3 닫힘) 화면에 없는 노드 결함은 ⑧도 ⑫도 막지 않는다", () => {
    const f = grandchildForm({
      rcShareholders: grandchildForm().rcShareholders.map((x) => ({ ...x, isCorporate: false })),
      rcIntermediaryCorps: [rowH({ corpOwners: [{ upperRowId: "rowC", ratioPctStr: "10" }] }), rowC()], // 순환(G-1) 결함이 남은 stale 행
    } as Partial<DeemedFormState>);
    expect(isRcGraphVisible(f)).toBe(false);
    expect(validateDeemedInput(f)).toBeNull();
    expect(parse(f).success).toBe(true);
    // 긍정 짝 — 같은 결함이 섹션 3이 열려 있으면 두 층 모두 막는다
    const open = grandchildForm({ rcIntermediaryCorps: [rowH({ corpOwners: [{ upperRowId: "rowC", ratioPctStr: "10" }] }), rowC()] });
    expect(validateDeemedInput(open)).not.toBeNull();
    expect(parse(open).success).toBe(false);
  });

  it("[ML-12e] 비율 경계 0.004%/0.005% — ⑧의 「입력하세요」 판정이 ④ 변환의 반올림(numer 0)과 일치해 ⑫와 어긋나지 않는다", () => {
    // 변환: Math.round(0.004×100)=0 → numer 0(⑫ 거부) / Math.round(0.005×100)=1 → numer 1(통과). ⑧이 parseDecimal<=0만 보면 0.004가 통과해 400이 났다.
    const sec14 = (pctStr: string) => grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: pctStr, facts: facts2 } }), salesC] });
    expect(validateDeemedInput(sec14("0.004"))).toContain("주식보유비율을 입력하세요");
    expect(parse(sec14("0.004")).success).toBe(false);
    expect(validateDeemedInput(sec14("0.005"))).toBeNull();
    expect(parse(sec14("0.005")).success).toBe(true);
    // 같은 반올림 패턴의 다른 새 비율 칸 — 상위 법인 보유자·개인 보유자·직접지분
    const upper = (pctStr: string) => grandchildForm({ rcIntermediaryCorps: [rowH(), rowC({ corpOwners: [{ upperRowId: "rowH", ratioPctStr: pctStr }] })] });
    expect(validateDeemedInput(upper("0.004"))).toContain("상위 법인 보유자의 지분율을 입력하세요");
    expect(validateDeemedInput(upper("0.005")) ?? "").not.toContain("지분율을 입력하세요");
    const own = (pctStr: string) => grandchildForm({ rcIntermediaryCorps: [rowH({ owners: [owner("gap", pctStr), owner("eul", "20")] }), rowC()] });
    expect(validateDeemedInput(own("0.004"))).toContain("소유주의 지분율을 입력하세요");
    expect(validateDeemedInput(own("0.005")) ?? "").not.toContain("소유주의 지분율을 입력하세요");
    const stake = (pctStr: string) =>
      grandchildForm({
        rcShareholders: grandchildForm().rcShareholders.map((x) =>
          x.id === "C" ? { ...x, directRatioPctStr: pctStr } : x.id === "byung" ? { ...x, directRatioPctStr: (100 - Number(pctStr)).toFixed(3) } : x,
        ),
        rcIntermediaryCorps: [rowH(), rowC({ stakeInBeneficiaryPctStr: pctStr })],
      } as Partial<DeemedFormState>);
    expect(validateDeemedInput(stake("0.004"))).toContain("수혜법인 지분율을 입력하세요");
    expect(validateDeemedInput(stake("0.005")) ?? "").not.toContain("수혜법인 지분율을 입력하세요");
  });

  it("[ML-13] ⑫ sec14 참조·비율·⑩ 동시 — 거부", () => {
    const w = wire(grandchildForm());
    const mutate = (fn: (d: Rec) => void) => {
      const copy = JSON.parse(JSON.stringify(w));
      fn(copy);
      return deemedGiftInputSchema.safeParse(copy);
    };
    expect(mutate((d) => (d.salesPartners[0].sec14n2.viaCorpShareholderId = "NOPE")).success).toBe(false);
    expect(mutate((d) => (d.salesPartners[0].sec14n2.stakeInPartner.numer = 0)).success).toBe(false);
    expect(mutate((d) => (d.salesPartners[0].exclusionTypes = ["sec10_5"])).success).toBe(false);
    expect(mutate(() => undefined).success).toBe(true);
  });
});

describe("④→⑫→엔진 end-to-end", () => {
  it("[ML-14] C-15 손자회사형 폼이 21,120,000원(갑 19,200,000 · 을 1,920,000)으로 도달한다", () => {
    const parsed = deemedGiftInputSchema.parse(wire(grandchildForm()));
    const r = calcDeemedGift(parsed as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(21_120_000);
    expect(r.recipientBreakdown?.map((x) => x.subtotal)).toEqual([19_200_000, 1_920_000]);
    // 출자관계별 적용으로 전환(2026-12-11) — 옛 «해석례 미확보» 문구는 생성 중단, 2·4호 적용 고지로 교체
    expect(r.sec14ScopeInterpretationNotice).toBeUndefined();
    expect(r.sec14Clause24Notice).toContain("경유하는 출자관계에만 적용");
  });

  it("[ML-15] 선언 하나 OFF → 가산 없음 70,400,000 + 요건 미확인 고지", () => {
    const f = grandchildForm({ rcSalesPartners: [salesB({ sec14n2: { viaRowId: "rowH", stakePctStr: "40", facts: { ...facts2, holdingCompany: false } } }), salesC] });
    const r = calcDeemedGift(deemedGiftInputSchema.parse(wire(f)) as unknown as DeemedGiftInput);
    expect(r.deemedGiftValue).toBe(70_400_000);
    expect(r.sec14UnconfirmedNotice).toContain("1곳");
  });
});
