#!/usr/bin/env bash
# select-test-scope.sh 판정 회귀 테스트.
# 좁히기 오판정은 회귀 안전망을 뚫는 방향이므로, "전체로 가야 하는" 케이스를 특히 두껍게 검증한다.
set -uo pipefail
cd "$(dirname "$0")/.."

PASS=0; FAIL=0
check() { # check <기대> <설명> <<< 파일목록
  local want="$1" desc="$2" got
  got="$(./scripts/select-test-scope.sh --stdin)"
  if [ "$got" = "$want" ]; then
    PASS=$((PASS+1))
  else
    FAIL=$((FAIL+1))
    printf '  ✗ %s\n     기대=%s 실제=%s\n' "$desc" "$want" "$got"
  fi
}

echo "▶ select-test-scope 판정 테스트"

# ── graph (import 그래프로 고름 — 목록은 scripts/test-graph-closure.mjs) ──
check graph "양도세 UI+API변환+테스트 (PR #837 실제 변경분)" <<'EOF'
__tests__/calc/transfer-split-acq-stdprice-gate.test.ts
components/calc/transfer/CompanionAcqPurchaseBlock.tsx
docs/02-design/features/transfer-separate-acq-date-per-part-completion.plan.md
e2e/split-mode-gating.spec.ts
lib/calc/transfer-tax-api.ts
EOF

check graph "엔진 밖 테스트만" <<'EOF'
__tests__/tax-engine/transfer-tax/split-acq-axis-predo.anchor.test.ts
EOF

check graph "취득세 화면 보조 — PR #4552 실제 변경분" <<'EOF'
__tests__/calc/acquisition-local-reduction-inputs.anchor.test.ts
components/calc/acquisition/Step5PopDecline.tsx
docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md
e2e/acquisition-local-reductions.spec.ts
lib/calc/acquisition-local-reduction-fields.ts
lib/calc/acquisition-tax-api-local-reduction.ts
EOF

check graph "두 세목 동시 변경 — 그래프는 세목 경계를 따지지 않는다" <<'EOF'
components/calc/transfer/Foo.tsx
components/calc/gift/Bar.tsx
EOF

check graph "Zod 스키마(lib/api)" <<'EOF'
lib/api/transfer-tax-schema.ts
EOF

check graph "zustand store" <<'EOF'
lib/stores/calc-wizard-asset.ts
EOF

check graph "세목 밖 lib (lib/kiwoom)" <<'EOF'
lib/kiwoom/client.ts
EOF

check graph "hooks" <<'EOF'
hooks/use-hangul-typing.ts
EOF

check graph "E2E 헬퍼 TS — vitest가 import한다(validation-field-jump-cases)" <<'EOF'
e2e/_helpers/validation-field-jump-cases.ts
EOF

check graph "E2E spec + E2E 헬퍼 TS" <<'EOF'
e2e/split-mode-gating.spec.ts
e2e/_helpers/validation-field-jump-cases-acq.ts
EOF

check graph "setup.ts — 그래프 단계가 전체로 돌린다(test-graph-closure.mjs)" <<'EOF'
__tests__/setup.ts
EOF

# ── none ───────────────────────────────────────────────────────
check none "문서만" <<'EOF'
docs/02-design/features/foo.plan.md
README.md
EOF

check none "E2E spec만 (vitest 미실행)" <<'EOF'
e2e/split-mode-gating.spec.ts
EOF

check none "E2E 픽스처·known-failures (vitest 미참조)" <<'EOF'
e2e/_fixtures/law/foo.json
e2e/known-failures.ts
EOF

check none "엔진 폴더 안 문서" <<'EOF'
lib/tax-engine/CLAUDE.md
EOF

# ── 전체로 가야 하는 케이스 (안전망) ─────────────────────────
check test "엔진 — lib/tax-engine/**는 무조건 전체" <<'EOF'
lib/tax-engine/transfer-tax-split-gain.ts
EOF

check test "엔진 타입" <<'EOF'
lib/tax-engine/types/transfer.types.ts
EOF

check test "graph 경로 + 엔진 혼합" <<'EOF'
components/calc/transfer/Foo.tsx
lib/tax-engine/transfer-tax-helpers.ts
EOF

check test "lib 안 JSON 데이터 — import 그래프가 TS만 본다" <<'EOF'
lib/korean-law/sigungu-codes.json
EOF

check test "테스트 fixture(JSON)" <<'EOF'
__tests__/fixtures/foo.json
EOF

check test "E2E 헬퍼 안 TS 아닌 파일" <<'EOF'
e2e/_helpers/law-fixture.json
EOF

check test "CSS" <<'EOF'
app/globals.css
EOF

check test "설정 파일" <<'EOF'
package.json
EOF

check test "vitest 설정" <<'EOF'
vitest.config.ts
EOF

check test "루트 TS(proxy.ts) — 그래프 루트 밖" <<'EOF'
proxy.ts
EOF

check test "훅·스크립트 자체" <<'EOF'
scripts/select-test-scope.sh
EOF

check test "그래프 스크립트 자체" <<'EOF'
scripts/test-graph-closure.mjs
EOF

check test "DB 마이그레이션·data (미분류 → 기본값 전체)" <<'EOF'
supabase/migrations/20261221_foo.sql
data/foo.csv
EOF

echo "  통과 $PASS · 실패 $FAIL"
[ "$FAIL" -eq 0 ]
