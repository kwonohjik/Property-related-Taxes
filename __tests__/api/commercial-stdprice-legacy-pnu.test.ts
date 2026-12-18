/**
 * CSL-1 ~ CSL-3 — 상가·오피스텔 기준시가 라우트 × 행정구역 개편(읍면동 코드 재부여) (T-6)
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.3
 *
 * 2026-12-18 실측: 부천 원미구 상동(국천빌딩) 현행 PNU `41192…`로 2020-01-01은 `no_notice`, 옛 PNU `41190…`로 `ok`.
 * 부천·인천·화성은 읍면동 코드까지 바뀌어(소사구 범박동 `41194 10300` ← 옛 `41190 11200`)
 * 「시군구 5자리만 치환」으로는 조인되지 않고, 치환하면 **다른 동**(`41190 10300`)을 가리킨다.
 * 파티션 행 코드는 행안부 자료(2026-12-18)의 실제 코드다.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as zlib from "zlib";
import { GET } from "@/app/api/address/commercial-standard-price/route";
import { __resetStdPriceCaches } from "@/lib/stdprice/load-partition";
import type { StdPriceUnit } from "@/lib/stdprice/types";

const ORIG_DIR = process.env.STDPRICE_DATA_DIR;
let tmpDir = "";
const DATE = "2020-01-01";

function unit(b: string, nm: string): StdPriceUnit {
  return { b, s: "0", bn: 1, jn: 20, nm, dg: "1(단일)", fc: 4, fl: "1", ho: "101", p: 2_000_000, ea: 100, sa: 150, k: 1 };
}
function notice(date: string, sigungus: string[]) {
  return {
    date, rows: 0, storedRows: 0, sigunguCount: sigungus.length, sigungus, coverage: "full" as const,
    adopted: [], repairs: { hoRestored: 0 }, skippedRows: 0, unjoinableParcelRows: 0, duplicateKeyRows: 0, conflictingKeyCount: 0,
  };
}
function writePartition(sgg: string, units: StdPriceUnit[]) {
  const dir = path.join(tmpDir, "commercial", sgg);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${DATE}.json.gz`), zlib.gzipSync(Buffer.from(JSON.stringify(units), "utf8")));
}
const lot = "1" + "0001" + "0020"; // 대지 1-20
const req = (pnu: string) =>
  new NextRequest(`http://localhost:3000/api/address/commercial-standard-price?pnu=${pnu}&dates=${DATE}`);

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stdprice-legacy-"));
  process.env.STDPRICE_DATA_DIR = tmpDir;
  fs.writeFileSync(
    path.join(tmpDir, "manifest.json"),
    JSON.stringify({ generatedAt: "2026-12-18T00:00:00.000Z", totalRows: 0, notices: [notice(DATE, ["41190", "28260"])] }),
  );
  // 고시 당시 코드 — 옛 부천시(41190) · 옛 서구(28260). 앞자리 치환이 가리키는 「다른 동」 행도 함께 둔다.
  writePartition("41190", [unit("4119011200", "범박빌딩"), unit("4119010300", "다른동빌딩")]);
  writePartition("28260", [unit("2826011300", "마전빌딩"), unit("2826010300", "검암빌딩")]);
});
afterAll(() => {
  if (ORIG_DIR === undefined) delete process.env.STDPRICE_DATA_DIR;
  else process.env.STDPRICE_DATA_DIR = ORIG_DIR;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
beforeEach(() => __resetStdPriceCaches());

describe("상가 기준시가 — 읍면동까지 재부여된 개편 지역", () => {
  it("CSL-1 부천 소사구 범박동(현행 41194) → 옛 41190 고시분의 범박동 행 · 치환이 가리키는 다른 동은 섞이지 않는다", async () => {
    const json = await (await GET(req(`4119410300${lot}`))).json();
    expect(json.dateStatus[DATE]).toBe("ok");
    expect(json.availableDates).toEqual([DATE]);
    expect(json.units.map((u: { buildingName: string }) => u.buildingName)).toEqual(["범박빌딩"]);
  });

  it("CSL-2 인천 검단구 마전동(현행 28290) → 옛 서구 마전동 · 검암동(앞자리 치환 결과)은 아니다", async () => {
    const json = await (await GET(req(`2829010300${lot}`))).json();
    expect(json.dateStatus[DATE]).toBe("ok");
    expect(json.units.map((u: { buildingName: string }) => u.buildingName)).toEqual(["마전빌딩"]);
  });

  it("CSL-3 개편과 무관한 지역은 종전대로 no_notice", async () => {
    const json = await (await GET(req(`1111010100${lot}`))).json();
    expect(json.dateStatus[DATE]).toBe("no_notice");
    expect(json.availableDates).toEqual([]);
  });
});
