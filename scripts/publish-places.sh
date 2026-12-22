#!/bin/bash
# Used by places.yml: joins the collected parts, commits them and publishes the site.
# With `add` the parts are added to the places already there
set -e
python scripts/places.py "${1:-merge}"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add data/places
git diff --cached --quiet && exit 0
git commit -m 'Update truck places'
git pull --rebase && git push
gh workflow run site.yml
