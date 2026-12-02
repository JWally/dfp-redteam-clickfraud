#!/usr/bin/env bash
# cg-proxy-score.sh — test ClickGUARD v1/challenge score/verdict across proxy exits.
#
# Usage: PROXY_USER=... PROXY_PASS=... PROXY_HOST=...:PORT ./cg-proxy-score.sh [label] [proxy args...]
#   or pass curl proxy args directly: ./cg-proxy-score.sh "label" -x "user:pass@host:port"
#
# Findings (2026-12-02): with an UNVALIDATED sitekey, v1/challenge returns a
# constant verdict (score 0.86, "confirmed_bot") regardless of exit IP, UA,
# signals, or sitekey shape. Tested: AWS datacenter, Soax residential (FI/US
# Comcast), Soax US mobile (T-Mobile), Soax Dallas (Starlink), desktop+mobile
# UAs, full+mobile+minimal signal bodies, 11 sitekey shapes — all identical.
# The real scoring model only engages for a valid sitekey (session-init is the
# validator: any fake key -> 404 Unknown sitekey).
set -euo pipefail
LABEL="${1:-proxy}"; shift || true
CAP="${CG_BODY:-/tmp/opencode/smb-trio/cg-full-body.json}"
SID="proxy-$(date +%s%N)"
node -e "const b=JSON.parse(require('fs').readFileSync('$CAP','utf8')); b.session_id='$SID'; console.log(JSON.stringify(b));" > "/tmp/cg-body-$SID.json"
RESP=$(curl -k -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" "$@" -X POST -H "Content-Type: application/json" --data @"/tmp/cg-body-$SID.json" "https://api.clickguard.ai/v1/challenge" --max-time 40 || true)
echo "$RESP" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);const t=j.data&&j.data.token;if(!t){console.log('$LABEL -> NO_TOKEN',d.slice(0,120));return;}const p=JSON.parse(Buffer.from(t.split('.')[0],'base64url').toString());console.log('$LABEL -> action='+j.data.action+' score='+p.score+' verdict='+p.verdict);}catch(e){console.log('$LABEL -> PARSE_ERR',d.slice(0,120));}})"
rm -f "/tmp/cg-body-$SID.json"
