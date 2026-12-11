#!/usr/bin/env bash
# select-ci-scope.sh 판정 회귀 테스트 — CI `scope` job이 판정 전에 먼저 돌린다.
# 좁히기 오판정은 CI가 돌려야 할 job을 건너뛰는 방향이므로, "전체로 가야 하는" 케이스를 두껍게 검증한다.
set -uo pipefail
cd "$(dirname "$0")/.."

PASS=0; FAIL=0
check() { # [CHECK_WANT=skip] check <기대 vitest> <기대 e2e> <기대 e2e_specs> <설명> <<< 파일목록
  local want="vitest=$1|e2e=$2|e2e_specs=$3|check=${CHECK_WANT:-run}" desc="$4" got
  got="$(./scripts/select-ci-scope.sh --stdin | paste -sd'|' -)"
  if [ "$got" = "$want" ]; then
    PASS=$((PASS+1))
  else
    FAIL=$((FAIL+1))
    printf '  ✗ %s\n     기대=%s\n     실제=%s\n' "$desc" "$want" "$got"
  fi
}

echo "▶ select-ci-scope 판정 테스트"

# ── 좁히기 허용 ──────────────────────────────────────────────
check full skip "" "vitest 테스트만 (#3976 형태) → E2E 생략" <<'EOF'
__tests__/tax-engine/inheritance/cross-holding-case1-beta.anchor.test.ts
EOF

check full skip "" "vitest 테스트 + 문서 → E2E 생략" <<'EOF'
__tests__/calc/foo.test.ts
docs/00-pm/recent-completions.md
CLAUDE.md
EOF

check skip specs "e2e/split-mode-gating.spec.ts" "E2E spec 하나만 → vitest 생략, 그 spec만" <<'EOF'
e2e/split-mode-gating.spec.ts
EOF

check full specs "e2e/mixed-use-asset-major-commercial-modal.spec.ts e2e/split-mode-gating.spec.ts" "vitest 테스트 + E2E spec 둘" <<'EOF'
e2e/split-mode-gating.spec.ts
__tests__/calc/foo.test.ts
e2e/mixed-use-asset-major-commercial-modal.spec.ts
EOF

check skip specs "e2e/split-mode-gating.spec.ts" "삭제된 spec은 목록에서 뺀다" <<'EOF'
e2e/split-mode-gating.spec.ts
e2e/zz-deleted-does-not-exist.spec.ts
EOF

check skip skip "" "spec 삭제만 → 둘 다 생략" <<'EOF'
e2e/zz-deleted-does-not-exist.spec.ts
EOF

check skip specs "e2e/split-mode-gating.spec.ts" "e2e/CLAUDE.md는 문서" <<'EOF'
e2e/split-mode-gating.spec.ts
e2e/CLAUDE.md
EOF

# ── 전체로 가야 하는 케이스 (안전망) ─────────────────────────
check full full "" "앱 코드" <<'EOF'
components/calc/transfer/Foo.tsx
EOF

check full full "" "엔진 + 테스트" <<'EOF'
lib/tax-engine/transfer-tax.ts
__tests__/tax-engine/transfer/foo.test.ts
EOF

check full full "" "E2E 헬퍼 — vitest도 import한다(validation-field-jump-cases)" <<'EOF'
e2e/_helpers/validation-field-jump-cases.ts
EOF

check full full "" "E2E 픽스처" <<'EOF'
e2e/_fixtures/law/foo.json
EOF

check full full "" "known-failures 목록" <<'EOF'
e2e/known-failures.ts
EOF

check full full "" "playwright 설정 — vitest가 import한다(e2e-config)" <<'EOF'
playwright.config.ts
EOF

check full full "" "vitest 설정" <<'EOF'
vitest.config.ts
__tests__/calc/foo.test.ts
EOF

check full full "" "워크플로·스크립트 자체" <<'EOF'
.github/workflows/ci.yml
scripts/select-ci-scope.sh
EOF

check full full "" "package.json·lockfile" <<'EOF'
package-lock.json
EOF

check full full "" "e2e 하위 폴더의 spec(최상위 spec이 아님)" <<'EOF'
e2e/sub/foo.spec.ts
EOF

check full full "" "spec 이름에 셸 특수문자" <<'EOF'
e2e/foo;rm -rf x.spec.ts
EOF

check full full "" "변경 목록이 비면 전체(판정 불가)" <<'EOF'
EOF

# ── 문서만 → 전부 생략(typecheck + lint 포함) ─────────────────
# 워크플로 paths-ignore를 없앴다 — 필수 체크 「CI 통과」가 보고되려면 워크플로가 돌아야 한다.
CHECK_WANT=skip check skip skip "" "문서만 → 전부 생략" <<'EOF'
docs/foo.md
EOF

CHECK_WANT=skip check skip skip "" "루트·하위 md와 .claude/ → 전부 생략" <<'EOF'
CLAUDE.md
e2e/CLAUDE.md
.claude/agents/foo.md
.claude/settings.json
EOF

check full full "" "문서 + 앱 코드 한 줄이라도 → 전체" <<'EOF'
docs/foo.md
lib/tax-engine/transfer-tax.ts
EOF

check full full "" "LICENSE는 문서로 보지 않는다(안전측)" <<'EOF'
LICENSE
EOF

# spec이 많으면 job 하나보다 12샤드가 빠르다 → 전체
MANY="$(ls e2e/*.spec.ts | head -41)"
check skip full "" "spec 41개 이상 → 12샤드 전체" <<EOF
$MANY
EOF

echo "  통과 $PASS · 실패 $FAIL"
[ "$FAIL" -eq 0 ]
