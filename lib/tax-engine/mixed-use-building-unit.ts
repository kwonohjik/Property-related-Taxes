/**
 * 겸용주택 «건물의 구분» 판정 — 「지방세법」 §106②1호(1동) · 2호(1구). 소득세법 §104의3①5호가 비사업용 토지의 주택부속토지 범위를 이 항으로 정한다.
 *
 * 무의존 leaf — 엔진·술어(`mixed-use-metro-required.ts`·`mixed-use-excess-area.ts`)·화면이 같은 비교를 읽는다.
 * 경계가 영 §154③(비과세)과 다르다: §154③은 «주택 연면적이 주택 외 부분 연면적보다 적거나 같으면 주택 외 부분은 주택이 아니다»(주거 > 비주거만 전부 주택),
 * §106②2호는 «주거용으로 사용되는 면적이 전체의 100분의 50 이상»(주거 ≥ 비주거)이다. 정확히 50%에서 두 판정이 갈린다 — 그래서 `>`를 쓰는 곳과 섞지 않는다.
 */
import { isAreaAtMost } from "./area-limit";

export interface MixedBuildingUnitSource {
  residentialFloorArea: number;
  nonResidentialFloorArea: number;
  /** 사용자 선언 — 미제공 = 종전(1동 방식). */
  buildingUnit?: "dong" | "gu";
}

/**
 * 1구의 건물이고 주거용 면적이 전체의 100분의 50 이상 → 건물 전체가 주택이라 NBL 배율초과를 «전체 토지 × 건물 전체 정착면적»으로 잰다(§106②2호).
 * 정수 정확 비교(`isAreaAtMost`) — `주거 ≥ 비주거` ⇔ `비주거 ≤ 주거` ⇔ 주거 ≥ 전체의 50%.
 */
export function isNblWholeBuildingByUnit(a: MixedBuildingUnitSource): boolean {
  return a.buildingUnit === "gu" && isAreaAtMost(a.nonResidentialFloorArea, a.residentialFloorArea);
}
