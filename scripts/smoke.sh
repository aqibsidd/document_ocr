#!/usr/bin/env bash
# End-to-end smoke test per PROJECT_SPEC section 11.
#
# Assumes Postgres is already up and migrated:
#   docker compose down -v && docker compose up -d && (cd api-node && npm run migrate)
# This script starts ocr-service and api-node itself if they aren't
# already running, then exercises the full pipeline against the real
# invoice fixture. Exits non-zero on any failed assertion.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

API_URL="http://localhost:5051"
OCR_URL="http://localhost:8000"
FIXTURE="$REPO_ROOT/storage/fixtures/sample-invoice.png"

PASS=0
FAIL=0
STARTED_OCR_SERVICE=0
STARTED_API_NODE=0

assert() {
  local description="$1"
  local ok="$2"
  if [ "$ok" = "true" ]; then
    echo "PASS: $description"
    PASS=$((PASS + 1))
  else
    echo "FAIL: $description"
    FAIL=$((FAIL + 1))
  fi
}

fatal() {
  echo "FATAL: $1" >&2
  exit 1
}

wait_for_health() {
  local url="$1"
  local name="$2"
  local i
  for i in $(seq 1 30); do
    if curl -sf "$url" > /dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  fatal "$name did not become healthy within 30s ($url)"
}

cleanup() {
  # Re-query at cleanup time rather than trusting a PID captured right
  # after backgrounding — the process may not have bound its port yet at
  # that point, silently leaking it past this script's lifetime.
  if [ "$STARTED_API_NODE" = "1" ]; then
    lsof -ti:5051 2>/dev/null | xargs -r kill 2>/dev/null || true
  fi
  if [ "$STARTED_OCR_SERVICE" = "1" ]; then
    lsof -ti:8000 2>/dev/null | xargs -r kill 2>/dev/null || true
  fi
}
trap cleanup EXIT

if [ ! -f "$FIXTURE" ]; then
  echo "Fixtures missing, generating..."
  python3 scripts/make-fixtures.py || fatal "make-fixtures.py failed"
fi

if ! curl -sf "$OCR_URL/health" > /dev/null 2>&1; then
  echo "Starting ocr-service..."
  (cd ocr-service && .venv/bin/uvicorn app.main:app --port 8000 > /tmp/smoke-ocr-service.log 2>&1 &)
  STARTED_OCR_SERVICE=1
fi
wait_for_health "$OCR_URL/health" "ocr-service"

if ! curl -sf "$API_URL/api/health" > /dev/null 2>&1; then
  echo "Starting api-node..."
  (cd api-node && node src/server.js > /tmp/smoke-api-node.log 2>&1 &)
  STARTED_API_NODE=1
fi
wait_for_health "$API_URL/api/health" "api-node"

echo "Uploading $FIXTURE ..."
UPLOAD_RESPONSE=$(curl -sf -X POST -F "file=@$FIXTURE" "$API_URL/api/documents") \
  || fatal "upload request failed"
DOC_ID=$(echo "$UPLOAD_RESPONSE" | python3 -c "import sys, json; print(json.load(sys.stdin)['id'])")
[ -n "$DOC_ID" ] || fatal "upload response had no document id: $UPLOAD_RESPONSE"
echo "Document id: $DOC_ID"

STATUS=""
for i in $(seq 1 60); do
  STATUS=$(curl -sf "$API_URL/api/documents/$DOC_ID" | python3 -c "import sys, json; print(json.load(sys.stdin)['document']['status'])")
  if [ "$STATUS" = "ready" ] || [ "$STATUS" = "failed" ]; then
    break
  fi
  sleep 2
done
assert "document reaches status=ready (last seen: $STATUS)" "$([ "$STATUS" = "ready" ] && echo true || echo false)"
[ "$STATUS" = "ready" ] || fatal "document never reached ready (last status: $STATUS)"

TEXT=$(curl -sf "$API_URL/api/documents/$DOC_ID/text" | python3 -c "import sys, json; print(json.load(sys.stdin)['text'])")
HAS_INVOICE_STRING="false"
echo "$TEXT" | grep -q "INV-2026-0042" && HAS_INVOICE_STRING="true"
assert "OCR text contains INV-2026-0042" "$HAS_INVOICE_STRING"

FIELDS_JSON=$(curl -sf "$API_URL/api/documents/$DOC_ID")
INVOICE_NUMBER=$(echo "$FIELDS_JSON" | python3 -c "
import sys, json
data = json.load(sys.stdin)
for f in data['fields']:
    if f['field_key'] == 'invoice_number':
        print(f['field_value'] or '')
        break
")
HAS_INVOICE_NUMBER="false"
[ "$INVOICE_NUMBER" = "INV-2026-0042" ] && HAS_INVOICE_NUMBER="true"
assert "invoice_number extracted (got: '$INVOICE_NUMBER')" "$HAS_INVOICE_NUMBER"

SEARCH_JSON=$(curl -sf "$API_URL/api/search?q=ACME%20SUPPLIES&mode=hybrid")
FOUND=$(DOC_ID="$DOC_ID" python3 -c "
import os, sys, json
data = json.load(sys.stdin)
doc_id = os.environ['DOC_ID']
print('true' if any(r['documentId'] == doc_id for r in data['results']) else 'false')
" <<< "$SEARCH_JSON")
assert "search finds the document" "$FOUND"

ASK_BODY=$(curl -sf -N -X POST "$API_URL/api/documents/$DOC_ID/ask" \
  -H 'content-type: application/json' \
  -d '{"question":"What is the invoice total?"}')
ANSWER=$(python3 -c "
import sys, json
answer = ''
for line in sys.stdin:
    line = line.strip()
    if line.startswith('data: '):
        evt = json.loads(line[6:])
        if evt.get('type') == 'token':
            answer += evt['token']
print(answer)
" <<< "$ASK_BODY")
HAS_ANSWER="false"
[ -n "$ANSWER" ] && HAS_ANSWER="true"
assert "ask endpoint streams a non-empty answer (got: '$ANSWER')" "$HAS_ANSWER"

echo ""
echo "=== Smoke test: $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ]
