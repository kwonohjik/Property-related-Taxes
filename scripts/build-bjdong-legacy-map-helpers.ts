/**
 * 법정동 옛 코드 대응표 생성 — 순수 함수(테스트 대상). 실행 진입점은 `build-bjdong-legacy-map.ts`.
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.1·§6
 *
 * 출처 「법정동코드 전체자료」는 `법정동코드 · 법정동명 · 폐지여부` 세 열뿐이라
 * **옛 코드 → 새 코드 대응 열이 없다.** 그래서 개편 묶음(새 시·군·구 ← 옛 출처 시·군·구)은
 * 이 파일의 상수로 정하고, 묶음 안에서 **동명**으로 짝짓는다(§6.2).
 */
import * as zlib from "node:zlib";

/** ZIP(단일 엔트리, deflate) 최소 파서 — 의존성 추가를 피한다. */
export function readSingleZipEntry(buf: Buffer): Buffer {
  const sig = buf.readUInt32LE(0);
  if (sig !== 0x04034b50) throw new Error(`ZIP 로컬 헤더가 아니다: 0x${sig.toString(16)}`);
  const method = buf.readUInt16LE(8);
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  const body = buf.subarray(start);
  if (method === 0) return body;
  if (method === 8) return zlib.inflateRawSync(body);
  throw new Error(`지원하지 않는 압축 방식: ${method}`);
}

export interface BjdRow {
  /** 법정동코드 10자리 */
  code: string;
  /** 법정동명 (앞뒤 공백 제거) */
  name: string;
  alive: boolean;
}

/** 원본 TSV(머리글 포함) → 행. 10자리가 아닌 행은 버린다. */
export function parseBjdTsv(text: string): BjdRow[] {
  return text
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split("\t"))
    .filter(([code]) => code?.length === 10)
    .map(([code, name, state]) => ({ code, name: (name ?? "").trim(), alive: (state ?? "").trim() === "존재" }));
}

/**
 * **동 코드까지 재부여된** 개편 — 새 시·군·구 → 옛 출처 시·군·구.
 * 시·도 단위로 묶으면 안 된다: 인천 「금곡동」이 옛 동구(→ 제물포구)·옛 서구(→ 검단구)에 하나씩 있다.
 */
export const RENUMBERED_GROUPS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  // 인천 — 「인천광역시 제물포구ㆍ영종구 및 검단구 설치 등에 관한 법률」 시행 2026-07-01
  "28125": ["28110", "28140"], // 제물포구 ← 중구·동구
  "28155": ["28110"], // 영종구 ← 중구
  "28290": ["28260"], // 검단구 ← 서구
  "28275": ["28260"], // 서해구 ← 서구 (서구는 통째로 폐지 — 검단구 밖의 동이 서해구로)
  // 화성 일반구 — 「화성시 구와 읍ㆍ면ㆍ동ㆍ리의 명칭과 관할구역에 관한 조례」 공포 2025-12-31 · 시행 2026-02-01
  "41591": ["41590"],
  "41593": ["41590"],
  "41595": ["41590"],
  "41597": ["41590"],
  // 부천 일반구 — 시행일은 법제처 자치법규에서 확인하지 못했다(계획서 V-1). 설계는 시행일에 의존하지 않는다
  "41192": ["41190"],
  "41194": ["41190"],
  "41196": ["41190"],
});

/**
 * **시·군·구 코드만 바뀐** 개편 — 접두(시·도 2자리 또는 시·군·구 5자리)로 고르고, 시·군·구는 이름(시·도 뒤 부분)이
 * 같은 폐지 코드와 짝짓는다. 읍면동 코드는 그대로라는 전제를 `buildLegacyMap`이 동마다 검사한다(어긋나면 `bjdong`·`exclude`로).
 *
 * 강원·군위는 공시가격 제공처(Vworld NED)가 과거 연도까지 새 코드로 옮겨 놓아 공시지가 조회에는 필요 없지만,
 * 국세청 상업용·오피스텔 기준시가 원본은 고시 당시 코드(2023년분까지 `42`·`47720`)로 남아 있어 그 조회에 필요하다
 * (2026-12-18 `data/stdprice/commercial` 실측 — `51xxx`·`27720` 폴더는 2024년분부터).
 */
export const SIDO_GROUPS: readonly { current: string; legacy: readonly string[] }[] = Object.freeze([
  { current: "52", legacy: ["45"] }, // 전북특별자치도 (2024-01-18)
  { current: "12", legacy: ["29", "46"] }, // 전남광주통합특별시 (2026-07-01)
  { current: "51", legacy: ["42"] }, // 강원특별자치도 (2023-06-11)
  { current: "27720", legacy: ["47720"] }, // 군위군 경북 → 대구 (2023-07-01)
]);

/**
 * **이름까지 바뀐** 법정동 — 동명 짝짓기로는 못 찾아 손으로 잇는다(현행 → 옛 법정동 10자리).
 * 생성 시 옛 코드가 「폐지」로 있는지 검사한다.
 */
export const RENAMED_DONGS: Readonly<Record<string, string>> = Object.freeze({
  // 화성 동탄구 여울동 ← 화성시 오산동. 2026-02-01 구 설치 때 「동탄구 오산동」(4159710400)이었다가
  // 2026-03-01 「여울동」(조례 별표 2 개정 2026-02-27). 실측: 여울동 995-1 = 옛 4159012900…의 2020·2025년분 · 필지면적 987.3㎡ 일치.
  "4159711500": "4159012900",
});

export interface SigunguPair {
  current: string;
  legacy: string;
  /** 옛 시·군·구 전체 이름 — 조회 결과 `ldCodeNm` 앞부분 검증용 */
  legacyName: string;
}
export interface BjdongPair {
  current: string;
  legacy: string;
  /** 옛 법정동 전체 이름 — 조회 결과 `ldCodeNm`과 같아야 받아들인다 */
  legacyName: string;
}
export interface LegacyMap {
  sigungu: SigunguPair[];
  bjdong: BjdongPair[];
  /** 시·군·구 치환이 **다른 동**이나 없는 동을 가리키는 현행 법정동 — 후보를 내지 않는다 */
  exclude: string[];
}
export interface LegacyMapReport {
  /** 옛 자료에 같은 이름이 없는 현행 법정동 (예: 신설 동) */
  misses: { code: string; name: string }[];
}

const isSigunguCode = (c: string) => c.endsWith("00000") && !c.endsWith("00000000");
const isDongCode = (c: string) => !c.endsWith("00000");

/** 같은 이름의 옛 코드가 둘 이상일 때 — ① 읍면동 5자리가 같은 것 ② 읍면동 첫 숫자 `0`(옛 형식, 자료 없음 실측) 제외 */
function pickTwin(current: string, cands: string[]): string | "ambiguous" | null {
  if (cands.length === 0) return null;
  if (cands.length === 1) return cands[0];
  const same = cands.filter((c) => c.slice(5) === current.slice(5));
  if (same.length === 1) return same[0];
  const modern = cands.filter((c) => c[5] !== "0");
  if (modern.length === 1) return modern[0];
  return "ambiguous";
}

export interface LegacyGroups {
  renumbered: Readonly<Record<string, readonly string[]>>;
  sido: readonly { current: string; legacy: readonly string[] }[];
  renamed?: Readonly<Record<string, string>>;
}

export function buildLegacyMap(
  rows: readonly BjdRow[],
  groups: LegacyGroups = { renumbered: RENUMBERED_GROUPS, sido: SIDO_GROUPS, renamed: RENAMED_DONGS },
): { map: LegacyMap; report: LegacyMapReport } {
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const sigunguName = (five: string) => byCode.get(`${five}00000`)?.name;
  /** 시·군·구 뒤 이름 — 「인천광역시 중구 내동」 → 「내동」 */
  const tailOf = (r: BjdRow) => {
    const s = sigunguName(r.code.slice(0, 5));
    if (!s || !r.name.startsWith(s)) throw new Error(`시·군·구 이름을 뗄 수 없다: ${r.code} ${r.name}`);
    return r.name.slice(s.length).trim();
  };
  const dongsOf = (five: string, alive: boolean) =>
    rows.filter((r) => r.code.startsWith(five) && isDongCode(r.code) && r.alive === alive);

  const map: LegacyMap = { sigungu: [], bjdong: [], exclude: [] };
  const report: LegacyMapReport = { misses: [] };

  /** 새 시·군·구 하나를 옛 출처들과 동명으로 짝짓는다. */
  const pairDongs = (current: string, legacies: readonly string[]) => {
    const byTail = new Map<string, string[]>();
    for (const o of legacies.flatMap((l) => dongsOf(l, false))) {
      const t = tailOf(o);
      byTail.set(t, [...(byTail.get(t) ?? []), o.code]);
    }
    return dongsOf(current, true).map((n) => {
      const twin = pickTwin(n.code, byTail.get(tailOf(n)) ?? []);
      if (twin === "ambiguous") throw new Error(`옛 코드 후보가 둘 이상: ${n.code} ${n.name} → ${byTail.get(tailOf(n))}`);
      const renamed = groups.renamed?.[n.code];
      if (twin === null && renamed) {
        const old = byCode.get(renamed);
        if (!old || old.alive) throw new Error(`이름 변경 대응의 옛 코드가 폐지 코드로 없다: ${n.code} → ${renamed}`);
        return { current: n, legacy: renamed };
      }
      return { current: n, legacy: twin };
    });
  };

  for (const [current, legacies] of Object.entries(groups.renumbered)) {
    if (!byCode.get(`${current}00000`)?.alive) throw new Error(`현행 시·군·구가 없다: ${current}`);
    for (const { current: n, legacy } of pairDongs(current, legacies)) {
      if (legacy === null) report.misses.push({ code: n.code, name: n.name });
      else map.bjdong.push({ current: n.code, legacy, legacyName: byCode.get(legacy)!.name });
    }
  }

  for (const g of groups.sido) {
    const rest = (r: BjdRow) => r.name.split(" ").slice(1).join(" ");
    const currents = rows.filter((r) => r.alive && isSigunguCode(r.code) && r.code.startsWith(g.current));
    for (const cur of currents) {
      const olds = rows.filter(
        (r) => !r.alive && isSigunguCode(r.code) && g.legacy.some((l) => r.code.startsWith(l)) && rest(r) === rest(cur),
      );
      if (olds.length !== 1) throw new Error(`옛 시·군·구가 하나가 아니다: ${cur.code} ${cur.name} → ${olds.map((o) => o.code)}`);
      const old = olds[0];
      const five = cur.code.slice(0, 5);
      const oldFive = old.code.slice(0, 5);
      map.sigungu.push({ current: five, legacy: oldFive, legacyName: old.name });
      for (const { current: n, legacy } of pairDongs(five, [oldFive])) {
        const swapped = oldFive + n.code.slice(5);
        if (legacy === swapped) continue; // 치환이 곧 짝 — 표에 넣지 않는다
        map.exclude.push(n.code);
        if (legacy === null) report.misses.push({ code: n.code, name: n.name });
        else map.bjdong.push({ current: n.code, legacy, legacyName: byCode.get(legacy)!.name });
      }
    }
  }

  map.sigungu.sort((a, b) => a.current.localeCompare(b.current));
  map.bjdong.sort((a, b) => a.current.localeCompare(b.current));
  map.exclude.sort();
  return { map, report };
}
