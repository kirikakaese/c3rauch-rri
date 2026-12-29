#!/bin/sh
# Checks a deployment from the server itself, as root: sh deploy/check.sh [https://host]
# Reads only, sends ten requests, prints no secrets. Exits 1 if a line says FAIL.
# KIPPR_CHECK_BASE=http://127.0.0.1:8787 checks only what the app answers itself (headers, Origin), for a local run.
set -eu

ENV=${KIPPR_ENV_FILE:-/etc/kippr.env}
REPO=${KIPPR_REPO:-/opt/c3rauch-rri}
LOCAL=${KIPPR_CHECK_BASE:-}
bad=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; bad=1; }
skip() { echo "SKIP  $1"; }
ok() { if [ "$1" = 1 ]; then pass "$2"; else fail "$2"; fi; }
# The last line that sets the name wins, as in systemd.
val() { sed -n "s/^$1=//p" "$ENV" 2>/dev/null | tail -n 1; }
# Status and headers of one request, nothing followed. "000" when there is no answer.
head_of() { curl -s -o /dev/null -D - -w 'STATUS %{http_code}\n' --max-time 10 --path-as-is "$@" 2>/dev/null || echo 'STATUS 000'; }
status() { printf '%s\n' "$1" | sed -n 's/^STATUS //p' | tail -n 1; }
has() { printf '%s\n' "$1" | grep -qi "^$2"; }
is() { if [ "$1" = "$2" ]; then echo 1; else echo 0; fi; }

if [ -n "$LOCAL" ]; then
  BASE=${LOCAL%/}
  skip 'local run: env file, /, redirect, hidden files, port, git, systemd and backups are not checked'
else
  # a. the secrets file
  if [ -r "$ENV" ]; then
    ok "$(is "$(stat -c '%a %U' "$ENV")" '600 root')" "$ENV is mode 600 and owned by root"
    ok "$(is "$(val NODE_ENV)" production)" 'NODE_ENV=production'
    key=$(val KIPPR_KEY)
    if printf '%s' "$key" | grep -Eq '^[0-9a-fA-F]{64}$' && ! printf '%s' "$key" | grep -Eq '^0+$'; then pass 'KIPPR_KEY is 64 hex characters and not all zeros'
    else fail 'KIPPR_KEY is 64 hex characters and not all zeros'; fi
    for n in VAPID_PUBLIC VAPID_PRIVATE; do
      if [ -n "$(val $n)" ]; then pass "$n is set"; else fail "$n is set"; fi
    done
    case $(val KIPPR_ORIGIN) in https://?*) pass 'KIPPR_ORIGIN starts with https://' ;; *) fail 'KIPPR_ORIGIN starts with https://' ;; esac
  else
    fail "$ENV can be read (run this as root)"
  fi
  BASE=${1:-$(val KIPPR_ORIGIN)}
  BASE=${BASE%/}
  case $BASE in https://?*) ;; *) echo "FAIL  no https origin: pass it as the first argument"; exit 1 ;; esac
fi
HOST=${BASE#*://}

# b. response headers
pages='/app/'
[ -n "$LOCAL" ] || pages='/ /app/'
for p in $pages; do
  r=$(head_of "$BASE$p")
  ok "$(is "$(status "$r")" 200)" "$p answers 200"
  for h in Content-Security-Policy X-Content-Type-Options Strict-Transport-Security Referrer-Policy; do
    if has "$r" "$h:"; then pass "$p sends $h"; else fail "$p sends $h"; fi
  done
done
r=$(head_of "$BASE/app/api/status")
ok "$(is "$(status "$r")" 200)" '/app/api/status answers 200'
if has "$r" 'cache-control: *no-store'; then pass '/app/api/status sends Cache-Control: no-store'; else fail '/app/api/status sends Cache-Control: no-store'; fi
skip 'session cookie flags (HttpOnly, Secure, SameSite): needs an account, look at Set-Cookie after signing in'

if [ -z "$LOCAL" ]; then
  # c. http goes to https, and nothing private is served
  r=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 10 "http://$HOST/" 2>/dev/null || echo 000)
  case $r in 30[1278]\ https://*) pass 'http:// redirects to https://' ;; *) fail "http:// redirects to https:// (got ${r:-nothing})" ;; esac
  for p in /.git/HEAD /.env /app/../.git/HEAD; do
    s=$(status "$(head_of "$BASE$p")")
    case $s in 200|000) fail "$p is not served (got $s)" ;; *) pass "$p is not served ($s)" ;; esac
  done
  s=$(status "$(head_of "$BASE/app/api/admin/reports")")
  ok "$(is "$s" 401)" "/app/api/admin/reports answers 401 without a session (got $s)"

  # d. Node listens on this machine only
  port=$(val PORT); port=${port:-8787}
  l=$(ss -ltnH 2>/dev/null | awk '{print $4}' | grep ":$port\$" || true)
  if [ -n "$l" ] && [ -z "$(printf '%s\n' "$l" | grep -v "^127\.0\.0\.1:$port\$" || true)" ]; then pass "port $port listens on 127.0.0.1 only"
  else fail "port $port listens on 127.0.0.1 only (got: $(echo ${l:-nothing}))"; fi
fi

# e. writes from another site are refused. This is answered before any rate limit counts.
s=$(status "$(head_of -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/app/api/signin/passkey/options")")
ok "$(is "$s" 403)" "POST without Origin answers 403 (got $s)"
s=$(status "$(head_of -X POST -H 'Content-Type: application/json' -H 'Origin: https://example.invalid' -d '{}' "$BASE/app/api/signin/passkey/options")")
ok "$(is "$s" 403)" "POST with a foreign Origin answers 403 (got $s)"

if [ -z "$LOCAL" ]; then
  # f. what is deployed
  echo "INFO  $REPO is on $(git -c safe.directory="$REPO" -C "$REPO" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?') $(git -c safe.directory="$REPO" -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo '?')"

  # g. services and backups
  for u in kippr kippr-backup.timer; do
    s=$(systemctl is-active "$u" 2>/dev/null || true)
    ok "$(is "$s" active)" "$u is active (${s:-unknown})"
  done
  dir=$(val KIPPR_DATA); dir=${dir:-/var/lib/kippr}/backups
  if [ -n "$(find "$dir" -type f -mmin -1560 2>/dev/null | head -n 1)" ]; then pass "newest backup in $dir is younger than 26 hours"
  else fail "newest backup in $dir is younger than 26 hours"; fi
fi

exit $bad
