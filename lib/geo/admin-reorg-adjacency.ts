/**
 * 행정구역 개편 전 연접 인정 — 소령 §153③ 본문 괄호
 * 「경작개시 당시에는 당해 지역에 해당하였으나 행정구역의 개편 등으로 이에 해당하지 아니하게 된 지역을 포함한다」
 * (소령 §168의8②가 재촌을 §153③ 농지소재지로 위임 · 집행기준 104의3-168의8-4).
 *
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md
 *
 * ## 방식 — 법령으로 승계 관계가 확인된 사건만 되돌린다
 *
 * 연접 매트릭스(`administrative-district-adjacency.ts`)는 현행 한 벌이다. 과거 경계·폐지일·후속 코드를 담은
 * 공공 자료는 없다(행안부 법정동코드는 코드·이름·폐지 여부뿐). 그래서 **전수 자동 근사는 하지 않고**,
 * 사건별로 법령에서 승계 관계를 확인한 것만 이 표에 둔다.
 *
 * ## 사건 목록 (이 표에 없는 개편은 연접이 안 바뀌었거나 확인하지 못한 것이다)
 *   · 인천 2026.7.1. — 아래 `EVENTS`.
 *   · 군위군 대구 편입(2023.7.1.) · 전남광주 통합(2026.7.1.) — 시·군·구 경계가 그대로라 연접이 바뀌지 않는다(표에 넣지 않는다).
 *   · 그 밖(마산·진해·창원, 청원군, 연기군 등) — 일자·경계를 확인하지 못해 **포함하지 않는다**(한계).
 *
 * ## 정확히 도출되는 범위만 확장한다 (추정 금지)
 *   · `externalDerivable: true` 블록 — 옛 단위 = 승계 코드들의 합집합이라 옛 단위의 연접 = 승계 코드들 연접의 합집합이 **정확**하다.
 *   · `externalDerivable: false` 블록 — 옛 단위 둘(중구·동구)이 새 구 둘에 섞여 승계돼(제물포구 = 중구 일부 + 동구 전역)
 *     새 구의 바깥 이웃이 옛 어느 단위 몫인지 시·군·구 단위 자료로는 가를 수 없다. **블록 안쪽만** 인정하고 바깥은 확장하지 않는다.
 *     이 블록의 토지(제물포구)는 서해·검단 등 바깥 승계 블록과의 연접도 넓히지 않는다 — 옛 동구 몫이면 연접(옛 동구–옛 서구 4.1km)·
 *     옛 중구 몫이면 비연접(해협 0.9km)이라 시·군·구 단위로는 못 가른다.
 *   · `links` — 옛 구 경계 폴리곤으로 **구 단위에서 확정**된 쌍(계획서 §9). 모호 블록의 바깥 이웃 중 한쪽 단위가 한 옛 구에만 속해
 *     (영종구 = 옛 중구) 옛 구끼리 맞닿음이 확정되는 것만 둔다.
 *   · 어느 쪽이든 현행 연접을 **좁히지 않는다**(합집합만).
 */
import jemulpoBjdong from "./incheon-jemulpo-bjdong-old-gu.json";
import { resolveAdjacentUnitCodes, resolveSigunguUnitCode } from "./sigungu-unit";

interface ReorgBlock {
  /** 옛 단위들이 승계된 새 시·군·구 코드(5자리). */
  members: readonly string[];
  /** 블록의 바깥 이웃을 승계 코드들 연접의 합집합으로 도출해도 되는가(옛 단위 = 승계 코드 합집합일 때만 true). */
  externalDerivable: boolean;
}

/**
 * 옛 구 둘이 새 구 하나에 섞인 경우, 법정동으로 옛 구를 가려 바깥 맞닿음을 더한다.
 * 법정동을 모르면(수동 시·군·구 선택·「입력한 주소 그대로」·옛 이력) 확장하지 않는다.
 */
interface DongSplit {
  /** 옛 구가 섞인 새 시·군·구 코드(5자리) */
  unit: string;
  /** 법정동코드(10자리) → 옛 구 코드(5자리) */
  oldGuOf: ReadonlyMap<string, string>;
  /** 옛 구 → 그 옛 구와 맞닿음이 확정된 바깥 새 코드(5자리) — 옛 구 경계 폴리곤 실측(계획서 §9) */
  touches: Readonly<Record<string, readonly string[]>>;
}

interface ReorgEvent {
  id: string;
  dongSplit?: DongSplit;
  /** 경작개시 당시 맞닿았던 것이 확정된 새 코드 쌍(대칭) — 옛 구 경계 폴리곤 실측으로 확정한 것만. */
  links?: ReadonlyArray<readonly [string, string]>;
  /** 새 구역 시행일 — 경작개시일이 이 날 **전**이면 옛 구역을 포함해 연접을 본다. */
  effectiveDate: Date;
  blocks: readonly ReorgBlock[];
}

/**
 * 인천 2026.7.1. — 「인천광역시 제물포구ㆍ영종구 및 검단구 설치 등에 관한 법률」 §2 (법령ID 014604, 2026-12-14 본문 확인).
 *   · 서구 → 서해구(개칭) + 검단구(§2② 서구 일부 · §2③ 서구 관할에서 검단구 제외) — 블록 1.
 *   · 중구·동구 → 제물포구(중구 일부 + 동구 전역) + 영종구(중구 중 제물포구 제외) — 블록 2.
 *
 * links — 영종구(= 옛 중구 전부) ↔ 미추홀구(= 옛 남구): 옛 중구와 옛 남구가 4.7km(통계청 2018 시·군·구 경계, 2013판 5.0km) 맞닿는다
 *   (계획서 §9 · 같은 방법으로 현행 매트릭스의 인천 미변경 쌍 전부가 재현됨을 확인). 영종구↔서해·검단은 옛 중구–옛 서구가
 *   해협 0.7~0.9km로 안 맞닿아(두 판 모두) 확장하지 않는 것이 정답이다.
 */
const EVENTS: readonly ReorgEvent[] = [
  {
    id: "incheon-2026-07-01",
    effectiveDate: new Date("2026-07-01"),
    links: [["28155", "28177"]],
    // 제물포구 = 옛 중구 법정동 44개(설치법 §2② 열거) + 옛 동구 전역 7개. 옛 동구–옛 서구는 4.1km 맞닿고 옛 중구–옛 서구는 해협 0.9km로 안 맞닿는다.
    dongSplit: {
      unit: "28125",
      oldGuOf: new Map(jemulpoBjdong.map((r) => [r.code, r.oldGu])),
      touches: { "28140": ["28275", "28290"] },
    },
    blocks: [
      { members: ["28275", "28290"], externalDerivable: true },
      { members: ["28125", "28155"], externalDerivable: false },
    ],
  },
];

/**
 * 토지 소재지의 **자치단체 단위** 연접 코드 — 현행 연접에, 경작개시 당시 연접이었던 지역을 더한다.
 *
 * @param code            토지 소재지 코드(5자리 또는 10자리)
 * @param cultivationStart 경작개시일(가장 이른 자경 기간 행 시작일). 모르면(`undefined`) 확장하지 않는다 — 자동 추정 금지.
 * @param resolveRaw      원본 매트릭스 조회 — 입력과 같은 자릿수 코드로 호출된다
 */
export function resolveAdjacentUnitCodesAsOf(
  code: string,
  cultivationStart: Date | undefined,
  resolveRaw: (sigunguCode: string) => readonly string[],
): string[] {
  const base = resolveAdjacentUnitCodes(code, resolveRaw);
  if (!cultivationStart) return base;
  const own = resolveSigunguUnitCode(code);
  const pad = code.length > 5 ? "0".repeat(code.length - 5) : "";

  const out = new Set(base);
  for (const event of EVENTS) {
    if (cultivationStart.getTime() >= event.effectiveDate.getTime()) continue;
    const ambiguous = new Set(event.blocks.filter((b) => !b.externalDerivable).flatMap((b) => b.members));
    for (const block of event.blocks) {
      if (own !== undefined && block.members.includes(own)) {
        for (const m of block.members) if (m !== own) out.add(m);
        if (!block.externalDerivable) continue;
        for (const m of block.members) {
          for (const raw of resolveRaw(m + pad)) {
            const unit = resolveSigunguUnitCode(raw);
            if (unit && unit !== own && !ambiguous.has(unit)) out.add(unit);
          }
        }
      } else if (
        block.externalDerivable &&
        !(own !== undefined && ambiguous.has(own)) &&
        block.members.some((m) => base.includes(m))
      ) {
        for (const m of block.members) if (m !== own) out.add(m);
      }
    }
  }
  for (const event of EVENTS) {
    if (cultivationStart.getTime() >= event.effectiveDate.getTime()) continue;
    for (const [a, b] of event.links ?? []) {
      if (own === a) out.add(b);
      else if (own === b) out.add(a);
    }
  }
  return [...out];
}

/**
 * 법정동으로 가른 연접 — 제물포구 토지(또는 거주)가 옛 동구 몫이면 옛 서구(서해·검단)와 연접.
 * `resolveAdjacentUnitCodesAsOf`(시·군·구 단위)로는 못 가르는 쌍만 다룬다. 모름 = false(확장 안 함).
 *
 * @param landBjdong      토지 법정동코드(10자리) — 주소 검색 PNU 앞 10자리
 * @param residenceBjdong 거주지 법정동코드(10자리) — 거주 이력 주소 검색 PNU 앞 10자리
 */
export function isAdjacentByReorgBjdong(args: {
  landUnit?: string;
  landBjdong?: string;
  residenceUnit?: string;
  residenceBjdong?: string;
  cultivationStart?: Date;
}): boolean {
  const { cultivationStart } = args;
  if (!cultivationStart) return false;
  const land = resolveSigunguUnitCode(args.landUnit);
  const res = resolveSigunguUnitCode(args.residenceUnit);
  if (!land || !res) return false;
  for (const event of EVENTS) {
    const split = event.dongSplit;
    if (!split || cultivationStart.getTime() >= event.effectiveDate.getTime()) continue;
    const touches = (unit: string, bjdong: string | undefined, other: string): boolean => {
      if (unit !== split.unit || !bjdong) return false;
      const oldGu = split.oldGuOf.get(bjdong);
      return oldGu !== undefined && (split.touches[oldGu] ?? []).includes(other);
    };
    if (touches(land, args.landBjdong, res) || touches(res, args.residenceBjdong, land)) return true;
  }
  return false;
}
