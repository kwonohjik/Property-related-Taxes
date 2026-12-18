/**
 * 행정구역 개편 지역의 **옛 법정동 코드 대응표** 생성 — `lib/geo/bjdong-legacy-map.json`.
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §6
 *
 * 왜: 주소검색은 현행 PNU를 주는데, 공시가격 제공처(Vworld NED)는 2024년 이후 개편 지역의
 * 과거 연도를 **옛 PNU로만** 갖고 있다. 가격 조회가 현행 PNU로 못 찾으면 이 표로 옛 PNU를 만든다.
 *
 * 출처: 행정안전부 「법정동코드 전체자료」 `https://www.code.go.kr/etc/codeFullDown.do?codeseId=00002`
 * (무인증 · ZIP · CP949 TSV). 새 개편이 생기면 helpers의 묶음 상수에 한 줄 추가하고 다시 실행한다.
 *
 * 실행: npx tsx scripts/build-bjdong-legacy-map.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { buildLegacyMap, parseBjdTsv, readSingleZipEntry } from "./build-bjdong-legacy-map-helpers";

const SOURCE_URL = "https://www.code.go.kr/etc/codeFullDown.do?codeseId=00002";
const OUT_PATH = path.join(process.cwd(), "lib/geo/bjdong-legacy-map.json");

async function main() {
  const res = await fetch(SOURCE_URL, {
    headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.code.go.kr/stdcode/regCodeL.do" },
  });
  if (!res.ok) throw new Error(`다운로드 실패: HTTP ${res.status}`);
  const zip = Buffer.from(await res.arrayBuffer());
  if (zip.length < 1000) throw new Error(`응답이 너무 작다(${zip.length}B) — 삭제/이동 안내 페이지일 수 있다.`);

  // 원본은 CP949. Node는 기본 지원하지 않아 TextDecoder("euc-kr")로 읽는다.
  const rows = parseBjdTsv(new TextDecoder("euc-kr").decode(readSingleZipEntry(zip)));
  console.log(`법정동코드 전체자료 ${rows.length}행 수신`);

  const { map, report } = buildLegacyMap(rows);
  // 한 항목 한 줄 — 개편 추가 시 diff가 그 줄만 보이게
  const lines = (xs: readonly unknown[]) => xs.map((x) => `  ${JSON.stringify(x)}`).join(",\n");
  const json = [
    "{",
    ` "source": "행정안전부 법정동코드 전체자료 (code.go.kr codeseId=00002)",`,
    ` "generatedAt": "${new Date().toISOString().slice(0, 10)}",`,
    ` "sigungu": [\n${lines(map.sigungu)}\n ],`,
    ` "bjdong": [\n${lines(map.bjdong)}\n ],`,
    ` "exclude": ${JSON.stringify(map.exclude)}`,
    "}",
  ].join("\n");
  JSON.parse(json); // 형식 자가 검사
  fs.writeFileSync(OUT_PATH, `${json}\n`);
  console.log(`시·군·구 ${map.sigungu.length}쌍 · 법정동 ${map.bjdong.length}건 · 제외 ${map.exclude.length}건 → ${OUT_PATH}`);
  for (const m of report.misses) console.log(`  짝 없음(옛 자료에 같은 이름 없음): ${m.code} ${m.name}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
