/**
 * 상속세 계산 API Route (#24)
 *
 * Layer 1 (Orchestrator):
 *   Rate Limit → Zod 검증 → calcInheritanceTax → 결과 반환
 *
 * POST /api/calc/inheritance
 */

import { NextRequest, NextResponse } from "next/server";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import { checkRateLimit, getClientIp, shouldBypassRateLimit } from "@/lib/api/rate-limit";
import { finiteJson } from "@/lib/api/non-finite-guard";
import { injectSavingsAccrualForItems } from "@/lib/api/savings-accrual-route-inject";
import { applyCorporateGiftTaxBase } from "@/lib/calc/prior-gift-auto-tax";
import { withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import {
  inheritanceTaxInputSchema,
} from "@/lib/validators/property-valuation-input";
import {
  calcInheritanceTax,
} from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

export async function POST(req: NextRequest) {
  // ─────────────────────────────────────────────
  // 1. Rate Limiting
  // ─────────────────────────────────────────────
  const ip = getClientIp(req);
  const rateLimitResult = await checkRateLimit(ip, {
    bypass: shouldBypassRateLimit(req),
  });
  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      { error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." },
      { status: 429 },
    );
  }

  // ─────────────────────────────────────────────
  // 2. 입력 파싱
  // ─────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "요청 본문이 올바른 JSON이 아닙니다." },
      { status: 400 },
    );
  }

  // ─────────────────────────────────────────────
  // 3. Zod 입력 검증
  // ─────────────────────────────────────────────
  const parsed = inheritanceTaxInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "입력값이 올바르지 않습니다.",
        details: parsed.error.flatten().fieldErrors,
        issues: parsed.error.issues.map((iss) => ({
          path: iss.path.map((p) => String(p)),
          message: iss.message,
          code: iss.code,
        })),
      },
      { status: 400 },
    );
  }

  // 14지점 ⑭: 명시적 엔진 input 매핑 — 신규 필드(presumedItems·debtItems·heirAllocations 등)
  // spread 누락 방지. Zod 스키마와 InheritanceTaxInput 타입 호환 보증.
  const parsedData = parsed.data;
  const input: InheritanceTaxInput = {
    decedentType: parsedData.decedentType,
    foreignAddressHeir: parsedData.foreignAddressHeir,
    deathDate: parsedData.deathDate,
    // §63④ auto 예금 미수이자 — ④와 같은 leaf·평가기준일(상속개시일)로 주입(API 직접 호출도 같은 값)
    estateItems: injectSavingsAccrualForItems(
      parsedData.estateItems as InheritanceTaxInput["estateItems"],
      parsedData.deathDate,
      "deathDate",
    ),
    funeralExpense: parsedData.funeralExpense ?? 0,
    // §9②2호: 봉안시설·자연장지 별도 금액. undefined이면 엔진이 legacy boolean 경로로 fallback.
    funeralBonganExpense: parsedData.funeralBonganExpense,
    funeralIncludesBongan: parsedData.funeralIncludesBongan ?? false,
    debts: parsedData.debts ?? 0,
    debtItems: parsedData.debtItems as InheritanceTaxInput["debtItems"],
    presumedItems: parsedData.presumedItems as InheritanceTaxInput["presumedItems"],
    exemptions: parsedData.exemptions,
    // 영리법인 행의 과세표준 = 증여재산가액 — ④(InheritanceTaxForm)가 엔진 전달 전에 하는 정제와 같다. API 직접 호출도 같은 값
    // (§53 공제가 없는 영리법인 행에 giftTaxBase가 남으면 §24 3호 공제·영리법인 §28② 한도 분자가 달라진다. 화면 경로 입력은 이미 같은 값이라 불변).
    preGiftsWithin10Years: applyCorporateGiftTaxBase(parsedData.preGiftsWithin10Years as PriorGift[]),
    // 생년월일·성별은 해석되는 주민번호 값으로 — ⑫(heirLacksBirthDateSource)가 주민번호만으로 통과시키는데 엔진은 birthDate·gender만
    // 읽는다. 생년월일 없이 주민번호만 보낸 API 직접 호출이 미성년자·연로자·장애인 공제·§23의2 미성년 기간 제외·§27·§53을 조용히
    // 건너뛰던 경로(실측 결정세액 148,202,143 대 314,002,857 — 사용자 결정 2026-12-16). 화면 경로 입력은 이미 같은 값이라 불변.
    heirs: (parsedData.heirs as InheritanceTaxInput["heirs"]).map(withResidentNumberIdentity),
    // 공제 계산(§20·§23의2)은 이 heirs 사본을 읽는다 — 위와 같은 정규화
    deductionInput: {
      ...(parsedData.deductionInput as InheritanceTaxInput["deductionInput"]),
      heirs: (parsedData.deductionInput.heirs as InheritanceTaxInput["heirs"]).map(withResidentNumberIdentity),
    },
    creditInput:
      parsedData.creditInput as InheritanceTaxInput["creditInput"],
    valuationBaseDate: parsedData.valuationBaseDate,
    isGenerationSkip: parsedData.isGenerationSkip,
    isMinorHeir: parsedData.isMinorHeir,
    generationSkipAssetAmount: parsedData.generationSkipAssetAmount,
    // 감정평가수수료 공제 (§25①2호·§20의3) — ⑭ route 명시 매핑 (누락 시 Zod 통과해도 엔진 미도달)
    appraisalFee: parsedData.appraisalFee,
    // 🔴 G-07 B1 신고불성실가산세 (국세기본법 §47의2·§47의3) — ⑭ 명시 매핑.
    //    여기에 없으면 Zod 를 통과하고도 엔진에 닿지 않아 가산세가 **조용히 0**이 된다.
    filingPenalty: parsedData.filingPenalty,
  };

  // ─────────────────────────────────────────────
  // 4. 순수 엔진 계산
  //    (DB 세율은 기본값 내장 — preloadTaxRates 필요 시 추가)
  // ─────────────────────────────────────────────
  try {
    const result = calcInheritanceTax(input);
    return finiteJson({ success: true, result });
  } catch (err) {
    if (err instanceof TaxCalculationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 422 },
      );
    }
    console.error("[POST /api/calc/inheritance]", err);
    return NextResponse.json(
      { error: "계산 중 오류가 발생했습니다." },
      { status: 500 },
    );
  }
}
