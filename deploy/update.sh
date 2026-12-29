#!/bin/sh
# Brings the live server to the current branch. As root, nothing to answer:
#   cd /opt/c3rauch-rri && git fetch origin claude/dazzling-clarke-mf7wdc && git show FETCH_HEAD:deploy/update.sh | sh
# Safe to run again. To go to another branch or back to a commit: ... | KIPPR_BRANCH=<branch or commit> sh
# Stops at the first failure and says whether the old version is still running. Prints no secrets.
set -eu

# Everything is inside main and runs with no input: the script itself arrives on stdin, and git, npm or su would eat the rest of it.
main() {
  BRANCH=${KIPPR_BRANCH:-claude/dazzling-clarke-mf7wdc}
  SCRIPT_BRANCH=claude/dazzling-clarke-mf7wdc
  REPO=${KIPPR_REPO:-/opt/c3rauch-rri}
  ENV=${KIPPR_ENV_FILE:-/etc/kippr.env}
  CADDYFILE=${KIPPR_CADDYFILE:-/etc/caddy/Caddyfile}
  UNITS=${KIPPR_UNIT_DIR:-/etc/systemd/system}
  BUILDER=${KIPPR_BUILD_USER:-kippr-build}
  CHECK=${KIPPR_CHECK:-$REPO/deploy/check.sh}
  MIN_FREE_KB=614400 # 600 MB: node_modules is 200 MB, npm's cache about the same

  step='start'
  running='The old version is still running, nothing was changed.'
  back=''
  trap 'rc=$?; [ "$rc" = 0 ] || { echo; echo "FAILED at: $step"; echo "$running"; [ -z "$back" ] || echo "To go back: $back"; }' EXIT
  say() { step=$1; echo "==> $1"; }
  die() { echo "ERROR: $1" >&2; exit 1; }
  # The last line that sets the name wins, as in systemd.
  val() { sed -n "s/^$1=//p" "$ENV" | tail -n 1; }
  # Git as root, in a tree that belongs to someone else. Reading only.
  rgit() { git -c safe.directory="$REPO" -C "$REPO" "$@"; }
  # Git and npm never run as root, see README.
  build() { su -s /bin/sh "$BUILDER" -c "cd '$REPO' && $1"; }

  # 1. Look before touching anything.
  say 'Checking the server'
  [ "$(id -u)" = 0 ] || die 'run this as root'
  case $BRANCH in ''|-*|*[!A-Za-z0-9._/-]*) die 'KIPPR_BRANCH is not a branch name or a commit' ;; esac
  for t in git npm node caddy systemctl curl su useradd; do command -v "$t" >/dev/null 2>&1 || die "$t is not installed"; done
  [ -d "$REPO/.git" ] || die "$REPO is not a git checkout"
  [ -r "$ENV" ] || die "$ENV cannot be read"
  [ "$(val NODE_ENV)" = production ] || die "$ENV: NODE_ENV must be production"
  key=$(val KIPPR_KEY)
  if ! printf '%s' "$key" | grep -Eq '^[0-9a-fA-F]{64}$' || printf '%s' "$key" | grep -Eq '^0+$'; then die "$ENV: KIPPR_KEY must be 64 hex characters and not all zeros"; fi
  key=''
  for n in VAPID_PUBLIC VAPID_PRIVATE KIPPR_ORIGIN; do [ -n "$(val $n)" ] || die "$ENV: $n is not set"; done
  ! grep -q '^KIPPR_DEV=' "$ENV" || die "$ENV: remove the KIPPR_DEV line, it is for development only and the server refuses to start with it"
  major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 24 ] || die "node is version $major, 24 or newer is needed"
  free=$(df -Pk "$REPO" | awk 'NR==2 { print $4 }')
  [ "$free" -ge "$MIN_FREE_KB" ] || die "only $((free / 1024)) MB free at $REPO, the build needs $((MIN_FREE_KB / 1024)) MB"
  port=$(val PORT); port=${port:-8787}

  # 2. Where we are, and the way back.
  old=$(rgit rev-parse HEAD)
  back="cd $REPO && git fetch origin $SCRIPT_BRANCH && git show FETCH_HEAD:deploy/update.sh | KIPPR_BRANCH=$old sh"
  say 'Looking at what is deployed'
  echo "    now: $(rgit rev-parse --short HEAD) ($(rgit rev-parse --abbrev-ref HEAD))"
  echo "    To go back to it later: $back"
  dirty=$(rgit status --porcelain --untracked-files=no)
  [ -z "$dirty" ] || { echo "$dirty"; die "these files in $REPO were changed by hand. Save or undo the changes first, nothing is thrown away here"; }

  # 3. A copy of the database before anything moves.
  say 'Backing up the database'
  systemctl start kippr-backup.service || die 'the backup failed: journalctl -u kippr-backup -n 20'

  # 4. The tree belongs to the build user. Every time, because the fetch that brought this script ran as root.
  say "Giving $REPO to $BUILDER"
  id -u "$BUILDER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "/var/lib/$BUILDER" --shell /usr/sbin/nologin "$BUILDER"
  chown -R "$BUILDER:" "$REPO"
  # So that the one command above keeps working for root in a tree that is no longer root's.
  git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$REPO" || git config --global --add safe.directory "$REPO"
  running='The old version is still running.'

  # 5. The new code.
  say "Fetching $BRANCH"
  rc=0; build "git ls-remote --exit-code --heads origin '$BRANCH' >/dev/null" || rc=$?
  # 2 means origin answered and has no such branch. Anything else: origin did not answer.
  [ "$rc" = 0 ] || [ "$rc" = 2 ] || die "origin cannot be reached as $BUILDER. If the repository is private: a login saved for root does not count for that user"
  if [ "$rc" = 0 ]; then
    build "git fetch --quiet origin '+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH' && git checkout --quiet -B '$BRANCH' 'origin/$BRANCH'"
  else
    # Not a branch: a commit, to go back. One that was deployed before is already here.
    build "git cat-file -e '$BRANCH^{commit}' 2>/dev/null || git fetch --quiet origin '$BRANCH'" || die "$BRANCH is neither a branch on origin nor a commit"
    build "git checkout --quiet --detach '$BRANCH'"
  fi
  new=$(rgit rev-parse --short HEAD)
  echo "    now at $new"

  # 6. Build in place, as README does.
  say 'Installing packages and building'
  running="The running service was not restarted: it is still the old version in memory. But the files are at $new and app/dist may be incomplete, so pages can look broken until a build succeeds."
  build 'cd app && npm ci --ignore-scripts && npm run build'

  # 7. Caddy and systemd, only what changed.
  running="The app was not restarted: it is still the old version in memory, on the files of $new."
  if cmp -s "$REPO/deploy/Caddyfile" "$CADDYFILE"; then say 'Caddyfile: unchanged'
  else
    say 'Caddyfile: checking the new one'
    caddy validate --adapter caddyfile --config "$REPO/deploy/Caddyfile" >/dev/null 2>&1 || {
      caddy validate --adapter caddyfile --config "$REPO/deploy/Caddyfile" || true
      die "the new Caddyfile is not valid. $CADDYFILE was not touched"
    }
    bak=$CADDYFILE.bak-$(date +%Y%m%d-%H%M%S)
    [ ! -e "$CADDYFILE" ] || cp -p "$CADDYFILE" "$bak"
    cp "$REPO/deploy/Caddyfile" "$CADDYFILE.new" && mv "$CADDYFILE.new" "$CADDYFILE"
    say "Caddyfile: installed, the old one is $bak"
    systemctl reload caddy || {
      [ ! -e "$bak" ] || cp -p "$bak" "$CADDYFILE"
      die "caddy did not take the new Caddyfile, the old one is back in place: journalctl -u caddy -n 20"
    }
  fi
  changed=''
  for u in kippr.service kippr-backup.service kippr-backup.timer; do
    cmp -s "$REPO/deploy/$u" "$UNITS/$u" || { cp "$REPO/deploy/$u" "$UNITS/$u"; changed="$changed $u"; }
  done
  if [ -z "$changed" ]; then say 'systemd units: unchanged'
  else
    say "systemd units: installed$changed"
    systemctl daemon-reload
    case $changed in *kippr-backup.timer*) systemctl restart kippr-backup.timer ;; esac
  fi

  # 8. The moment the new version goes live.
  say 'Restarting kippr'
  running="kippr was restarted on $new and may be down."
  systemctl restart kippr || true
  n=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:$port/app/api/status" 2>/dev/null || true)" = 200 ]; do
    n=$((n + 1))
    [ "$n" -lt 30 ] || { journalctl -u kippr -n 20 --no-pager || true; die "kippr does not answer on port $port after 30 seconds"; }
    sleep 1
  done
  echo "    answers on port $port"
  trap - EXIT

  # 9. The same checks as after an install.
  if [ ! -f "$CHECK" ]; then echo "DEPLOYED $new (this version has no deploy/check.sh, nothing was checked)"; exit 0; fi
  echo '==> Checking the deployment'
  if KIPPR_REPO=$REPO KIPPR_ENV_FILE=$ENV sh "$CHECK"; then echo "DEPLOYED $new"
  else echo 'DEPLOYED WITH FAILED CHECKS'; echo "The new version $new is running. Fix every FAIL above, or go back: $back"; exit 1; fi
}

main </dev/null
