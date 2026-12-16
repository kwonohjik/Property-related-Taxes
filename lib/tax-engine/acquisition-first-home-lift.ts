/**
 * 생애최초 감면의 §13의2 중과 배제 × 다른 감면 — 지방세특례제한법 §36의3① · §180
 *
 * §36의3①은 「감면(이 경우 「지방세법」 제13조의2의 세율을 적용하지 아니한다)」이다. 생애최초 감면을 받으면
 * 다주택 중과 없이 기본세율로 산출하지만, 출산·양육(§36의5)·전세사기피해자(§36의4) 감면에는 이 괄호가 없어
 * 그 감면을 고르면 중과세율로 산출한 세액에서 감면한다. 두 시나리오의 감면 뒤 취득세를 견주어 감면되는 세액이
 * 큰 것 하나를 적용한다(§180 — 둘 다 같은 중과 세액에서 줄어든 금액이므로 감면 뒤 취득세가 적은 쪽).
 */
import { ACQUISITION } from "./legal-codes";
import type { AcquisitionTaxResult } from "./types/acquisition.types";

const won = (n: number) => n.toLocaleString("ko-KR");
const afterReduction = (r: AcquisitionTaxResult) => r.acquisitionTax - (r.reductionAmount ?? 0);

/**
 * @param withFirstHome 입력 그대로 계산한 결과 (생애최초 감면이 §13의2 중과를 걷었을 수 있다)
 * @param withoutFirstHome 생애최초 감면을 빼고 계산한 결과 (중과세율 + 다른 감면)
 */
export function chooseFirstHomeLiftScenario(
  withFirstHome: AcquisitionTaxResult,
  withoutFirstHome: AcquisitionTaxResult,
): AcquisitionTaxResult {
  // 중과를 걷지 않았으면(세율이 같으면) 한 계산 안의 후보 비교가 이미 §180이다.
  if (withFirstHome.reductionType !== "first_home" || withoutFirstHome.appliedRate <= withFirstHome.appliedRate) {
    return withFirstHome;
  }
  const other = withoutFirstHome.reductionType;
  if (other !== "birth_childcare" && other !== "jeonse_fraud") return withFirstHome;
  const label = other === "birth_childcare" ? "출산·양육 감면" : "전세사기피해자 감면";
  const fh = afterReduction(withFirstHome);
  const alt = afterReduction(withoutFirstHome);
  const rate = `${(withoutFirstHome.appliedRate * 100).toFixed(0)}%`;
  if (alt < fh) {
    return {
      ...withoutFirstHome,
      warnings: [
        ...withoutFirstHome.warnings,
        `생애최초 감면은 「지방세법」 제13조의2의 세율을 적용하지 않아 감면 뒤 취득세가 ${won(fh)}원이지만, ${label}은 중과세율(${rate})로 산출한 세액에서 감면해도 ${won(alt)}원으로 더 적어 ${label}을 적용합니다 (감면되는 세액이 큰 것 하나만 적용 · ${ACQUISITION.FIRST_HOME_REDUCTION}①).`,
      ],
    };
  }
  return {
    ...withFirstHome,
    warnings: [
      ...withFirstHome.warnings,
      `${label}은 「지방세법」 제13조의2의 중과세율(${rate})로 산출한 세액에서 감면해 감면 뒤 취득세가 ${won(alt)}원 — 생애최초 감면(${won(fh)}원)을 적용합니다 (감면되는 세액이 큰 것 하나만 적용 · ${ACQUISITION.FIRST_HOME_REDUCTION}①).`,
    ],
  };
}
