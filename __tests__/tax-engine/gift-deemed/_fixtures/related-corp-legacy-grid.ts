/**
 * §45의3 일감몰아주기 — **구(2단계 `intermediaryCorps`) 입력 격자 + 결과 투영**.
 *
 * 다층(3단계 이상) 소유 그래프로 일반화하기 전의 엔진 출력을 고정해 두고, 일반화 후 엔진이
 * **같은 입력에서 byte 동일한 결과**를 내는지 증명하기 위한 공용 픽스처다
 * (`related-corp-legacy-grid.snapshot.test.ts`가 소비).
 *
 * 격자는 결정적 의사난수(LCG)로 만든다 — 시드가 같으면 입력이 같다. 입력이 «말이 되는가»는
 * 묻지 않는다(⑧/⑫가 막는 중복 행·지분 합계 불일치도 섞는다): 엔진의 기존 동작 전부가 보존 대상이다.
 *
 * `legacyProjection`은 **이번 작업이 의도적으로 바꾸는 필드**(⑭2·4호·⑱ 고지·신규 echo)를 뺀다.
 * 그 밖의 필드(금액·비율·사유 문구)는 전부 비교 대상이다.
 */
import { createHash } from "node:crypto";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

/** 의도적으로 바뀌는(또는 새로 생기는) 결과 필드 — 투영에서 제외 */
const EXCLUDED_KEYS = new Set([
  "sec14ScopeNotice",
  "sec18ScopeNotice",
  "sec14UnconfirmedNotice",
  "sec14GroupNotApplied",
  "sec14ScopeInterpretationNotice",
  "sec14Items",
  "sec18Classification",
  // 출자관계별 ⑭ 전환(2026-12-11)으로 새로 생기는 echo — 구 결과에는 없다
  "relations",
  "sec14Clause24Notice",
  "sec14RemainderNotice",
  // 별지 제10호의3서식 재현용 입력 echo(2026-12-13) — 결과에 사실만 더한 필드. 값·세액 변경 0건은 snapshot.v2 재기록 전에
  // «신규 키(relatedCorpForm·relations[].dividend)만 뺀 전체 digest 1,500건이 기존 v2와 byte 동일»로 실측했다
  "relatedCorpForm",
]);

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

type Ratio = { numer: number; denom: number };
const R = (n: number): Ratio => ({ numer: n, denom: 10_000 });

const SEC10 = [
  "sec10_1", "sec10_2", "sec10_3", "sec10_4", "sec10_5", "sec10_5_2", "sec10_5_3", "sec10_6", "sec10_7", "sec10_8",
] as const;

export function buildLegacyGrid(count: number, seed = 20261211): RelatedCorpInput[] {
  const rnd = lcg(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const out: RelatedCorpInput[] = [];

  for (let n = 0; n < count; n++) {
    const size = pick(["small", "medium", "large"] as const);
    const totalSales = pick([10_000_000_000, 20_000_000_000, 100_000_000_000]);
    const individualCount = int(1, 3);
    const corpCount = int(0, 3);

    // 직접지분: 합계 10,000(=100%)이 되도록 나눈다(마지막은 비특수 개인 «병»)
    const slots = individualCount + corpCount;
    let remaining = 10_000;
    const directs: number[] = [];
    for (let i = 0; i < slots; i++) {
      const d = i === slots - 1 ? Math.floor(rnd() * remaining * 0.5) : Math.floor(rnd() * remaining * 0.6);
      directs.push(d);
      remaining -= d;
    }

    const individuals = Array.from({ length: individualCount }, (_, i) => ({
      id: `P${i}`,
      name: i === 0 ? "갑" : i === 1 ? "을" : "정",
      relation: i === 0 ? ("self" as const) : pick(["relative", "relative", "other"] as const),
      directRatio: R(directs[i]),
      isCorporate: false,
      ...(rnd() < 0.3 ? { dividendFromBeneficiary: int(1, 50) * 1_000_000 } : {}),
    }));
    const corpRows = Array.from({ length: corpCount }, (_, i) => ({
      id: `C${i}`,
      name: `법인${i}`,
      relation: "other" as const,
      directRatio: R(directs[individualCount + i]),
      isCorporate: true,
    }));
    const lastOther = {
      id: "ZZ", name: "병", relation: "other" as const, directRatio: R(remaining), isCorporate: false,
    };

    const intermediaryCorps = corpRows.flatMap((c) => {
      const owners = individuals
        .filter(() => rnd() < 0.7)
        .map((p) => ({
          individualId: p.id,
          ratio: R(int(200, 9_000)),
          ...(rnd() < 0.25 ? { dividendIncome: int(1, 40) * 1_000_000 } : {}),
        }));
      const row = {
        corpShareholderId: c.id,
        stakeInBeneficiary: c.directRatio,
        ...(rnd() < 0.4 ? { distributableProfit: int(1, 30) * 100_000_000 } : {}),
        owners,
      };
      return rnd() < 0.1 ? [row, row] : [row]; // 중복 행(⑧/⑫가 막는 입력)도 엔진 동작은 보존 대상
    });

    const partnerCount = int(2, 4);
    const salesPartners = Array.from({ length: partnerCount }, (_, i) => {
      const isRelated = rnd() < 0.75;
      const types = isRelated && rnd() < 0.25 ? [pick(SEC10)] : [];
      const stakes =
        isRelated && types.length === 0 && rnd() < 0.5
          ? individuals.filter(() => rnd() < 0.7).map((p) => ({ shareholderId: p.id, ratio: R(int(100, 9_000)) }))
          : undefined;
      return {
        id: `S${i}`,
        name: `매출처${i}`,
        salesAmount: 0, // 아래에서 총매출에 맞춰 배분
        isRelated,
        ...(types.length > 0 ? { exclusionTypes: [...types] } : {}),
        ...(types.includes("sec10_3") ? { beneficiaryStakeInPartner: R(int(500, 4_900)) } : {}),
        ...(isRelated && types.length === 0 && corpRows.length > 0 && rnd() < 0.35
          ? { intermediaryCorpShareholderId: pick(corpRows).id }
          : {}),
        ...(stakes ? { rulingShareholderStakes: stakes } : {}),
      };
    });
    let left = totalSales;
    salesPartners.forEach((p, i) => {
      p.salesAmount = i === partnerCount - 1 ? left : Math.floor(left * (0.2 + rnd() * 0.5));
      left -= p.salesAmount;
    });

    out.push({
      ...(rnd() < 0.85 ? { fiscalYearEndDate: pick(["2025-12-31", "2023-12-31", "2018-12-31", "2017-12-31"]) } : {}),
      enterpriseSize: size,
      totalSales,
      preTaxAdjOperatingIncome: pick([2_500_000_000, -1_000_000_000, 0, 5_000_000_000]),
      taxableIncome: pick([1_800_000_000, 3_000_000_000]),
      corporateTaxNet: pick([340_000_000, 0, 600_000_000]),
      ...(rnd() < 0.5 ? { distributableProfit: int(1, 30) * 100_000_000 } : {}),
      shareholders: [...individuals, ...corpRows, lastOther],
      intermediaryCorps,
      salesPartners,
    });
  }
  return out;
}

function stable(v: unknown, excluded: ReadonlySet<string> = EXCLUDED_KEYS): unknown {
  if (Array.isArray(v)) return v.map((x) => stable(x, excluded));
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k, x]) => !excluded.has(k) && x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, stable(x, excluded)]),
    );
  }
  return v;
}

/** 결과 → (의도 변경 필드 제외 · 키 정렬) 안정 JSON → sha1 앞 16자 */
export function legacyDigest(run: () => unknown): string {
  try {
    const json = JSON.stringify(stable(run()));
    return createHash("sha1").update(json).digest("hex").slice(0, 16);
  } catch (e) {
    return `THROW:${(e as Error).message.slice(0, 60)}`;
  }
}

/** 제외 키 없는 전체 결과 digest — 신 엔진의 회귀 고정(snapshot.v2)용 */
export function fullDigest(run: () => unknown): string {
  try {
    const json = JSON.stringify(stable(run(), new Set<string>()));
    return createHash("sha1").update(json).digest("hex").slice(0, 16);
  } catch (e) {
    return `THROW:${(e as Error).message.slice(0, 60)}`;
  }
}
