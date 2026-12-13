#!/bin/sh
# Every commit message must name the task it belongs to, in square brackets:
# "[LNS-22] Add the formatter". Used by the commit-msg hook and by CI.
#
#   scripts/check-commit-messages.sh --file <message-file>   one message (the hook)
#   scripts/check-commit-messages.sh <git-range>             every commit in a range (CI)
#
# Merge commits are exempt, and so is everything up to the commit that
# introduced this rule (earlier history used other styles).
set -eu

KEY='\[[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*\]'

# Reads a message on standard input; succeeds when it carries a task key.
has_key() {
  # Lines starting with "#" are git's own comments, not part of the message.
  grep -v '^#' | grep -Eq "$KEY"
}

explain() {
  echo "Add the task key in square brackets, for example: [LNS-22] Add the formatter" >&2
}

if [ "${1:-}" = "--file" ]; then
  first=$(grep -v '^#' "$2" | sed -n '/./{p;q;}')
  case "$first" in "Merge "*) exit 0 ;; esac
  if ! has_key <"$2"; then
    echo "Commit stopped: the message has no task key." >&2
    explain
    exit 1
  fi
  exit 0
fi

range=${1:?Usage: check-commit-messages.sh --file <message-file> | <git-range>}
# The commit that added this script: it and its ancestors are not checked.
since=$(git log --diff-filter=A --format=%H -- scripts/check-commit-messages.sh | tail -n 1)
failed=0
for commit in $(git rev-list --no-merges "$range"); do
  if [ -n "$since" ] && git merge-base --is-ancestor "$commit" "$since"; then
    continue
  fi
  if ! git log -1 --format=%B "$commit" | has_key; then
    echo "No task key: $(git log -1 --format='%h %s' "$commit")" >&2
    failed=1
  fi
done
if [ "$failed" -ne 0 ]; then
  explain
  exit 1
fi
echo "Every commit message in $range has a task key."
