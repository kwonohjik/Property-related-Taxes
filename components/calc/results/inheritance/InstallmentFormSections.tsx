/**
 * 연부연납 서식 묶음 — 별지 제11호서식과 납세담보제공서. 결과뷰가 만든 값을 그대로 그린다.
 */

import { Besshi11Section } from "@/components/calc/inheritance/besshi-11";
import { CollateralFormSection } from "@/components/calc/inheritance/collateral-form";
import { PrintSection } from "@/components/calc/results/shared/PrintSection";
import { buildBesshi11Data, type BuildBesshi11Params } from "@/lib/calc/besshi-11-installment-data";
import { buildCollateralFormData, type InstallmentCollateralForm } from "@/lib/calc/collateral-form-data";

export function buildInstallmentForms(params: BuildBesshi11Params, collateral: InstallmentCollateralForm | undefined) {
  const besshi11 = buildBesshi11Data(params);
  return {
    besshi11,
    collateralForm: besshi11 ? buildCollateralFormData(besshi11, collateral, params.deathDate) : null,
    printIds: besshi11 ? ["besshi-11-installment", "collateral-form"] : [],
  };
}

export function InstallmentFormSections({
  forms,
  selectedIds,
  deathDate,
}: {
  forms: ReturnType<typeof buildInstallmentForms>;
  selectedIds: React.ComponentProps<typeof PrintSection>["selectedIds"];
  deathDate?: string;
}) {
  return (
    <>
      {/* 별지 제11호서식 — 연부연납 허가신청서 (A4 세로) */}
      {forms.besshi11 && (
        <PrintSection id="besshi-11-installment" selectedIds={selectedIds}>
          <Besshi11Section data={forms.besshi11} deathDate={deathDate} />
        </PrintSection>
      )}
      {/* 납세담보제공서 — 연부연납 담보 (A4 세로) */}
      {forms.collateralForm && (
        <PrintSection id="collateral-form" selectedIds={selectedIds}>
          <CollateralFormSection data={forms.collateralForm} deathDate={deathDate} />
        </PrintSection>
      )}
    </>
  );
}
