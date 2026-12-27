#!/bin/bash
# Double-click in Finder. Works offline and never contacts the production database.
set -euo pipefail
umask 077
export TZ=Asia/Kolkata
cd "$(dirname "$0")"
test -d .git || { echo 'Run this from a Git checkout of the tracker.' >&2; exit 1; }
commit=$(git rev-parse --verify HEAD)
short=$(git rev-parse --short=7 HEAD)
stamp=$(date '+%Y-%m-%d_%H-%M-%S_IST')
destination="Backups/${stamp}_${short}_desktop"
mkdir -p Backups
if [[ -e "$destination" ]]; then echo "Already saved in this second. Try again." >&2; exit 1; fi
temp=$(mktemp -d "Backups/.in-progress.XXXXXXXX")
trap 'echo "Backup incomplete. Check the messages above." >&2' ERR

git archive --format=tar.gz -o "$temp/source.tar.gz" "$commit"
git bundle create "$temp/repository.bundle" HEAD --branches --tags
git bundle verify "$temp/repository.bundle" >/dev/null
git log --first-parent --date=format-local:'%Y-%m-%d %H:%M:%S IST' --pretty=format:'%cd  %h  %s%n%b' "$commit" > "$temp/Version history.txt"
git diff --binary "$commit" -- > "$temp/working-tree.patch"
changes='No uncommitted changes to tracked files.'
if [[ -s "$temp/working-tree.patch" ]]; then
  changes='Uncommitted edits to tracked files are in working-tree.patch. Apply it with git apply in a fresh checkout.'
fi
data="${DATA_DIR:-data}/db.json"
modified='No local db.json found. This snapshot contains code only.'
if [[ -f "$data" ]]; then
  cp -p "$data" "$temp/local-data.json"
  chmod 600 "$temp/local-data.json"
  cmp "$data" "$temp/local-data.json"
  modified=$(stat -f '%Sm' -t '%Y-%m-%d %H:%M:%S IST' "$temp/local-data.json")
fi
cat > "$temp/README.txt" <<INFO
Transport Tracker | Desktop backup
Saved in India at $(date '+%Y-%m-%d %H:%M:%S %Z (%z)')
Code version $commit
Commit made $(git show -s --date=format-local:'%Y-%m-%d %H:%M:%S IST' --format=%cd "$commit")
Local data last modified $modified
$changes
The source archive contains the committed code. Other untracked files are excluded.
Local data includes private login information. Store on an encrypted drive.
The live database is separate. Save the owner's dated ZIP alongside this folder.

To check the copy, run shasum -a 256 -c SHA256SUMS inside this folder.
To restore code to a new folder, run git clone repository.bundle restored-tracker
Then run git -C restored-tracker switch --detach $commit
To restore local records, copy local-data.json to restored-tracker/data/db.json.
Create the data folder first. Keep live exports separate from the desktop database.
INFO
(cd "$temp" && shasum -a 256 ./* > SHA256SUMS.tmp.unsaved)
# Save the checksums last so the file does not include itself.
mv "$temp/SHA256SUMS.tmp.unsaved" "$temp/SHA256SUMS"
(cd "$temp" && shasum -a 256 -c SHA256SUMS)
mv "$temp" "$destination"
echo "Saved $PWD/$destination"
echo "$changes"
echo "To include live records, download the dated ZIP from Import / export as owner."
