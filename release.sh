#!/bin/bash
# One command to ship an update: tests, stamps a fresh version (so phones never run stale code),
# commits and pushes to GitHub Pages. Usage: ./release.sh "what changed"
set -e
cd "$(dirname "$0")"
node deductions.test.js
node va-core.test.js
node statement.test.js
node consoles.test.js
node deals-rule.test.js
node deals-ui.test.js
node hq-plus.test.js
node match.test.js
node clean.test.js
node --check app.js && node --check sw.js && node --check va.js && node --check deals-ui.js && node --check consoles.js && node --check hq-plus.js && node --check desktop.js && node --check phoneart.js
bash supabase/functions/notify/build-lib.sh
bash supabase/functions/deals/build-lib.sh
cp supabase/functions/deals/drive.ts supabase/functions/drive/drive.ts
V="$(date +%Y.%m.%d.%H%M)"
sed -i '' "s/APP_VERSION: '[^']*'/APP_VERSION: '$V'/" config.js
sed -i '' "s/declan-app-[A-Za-z0-9.]*'/declan-app-$V'/" sw.js
git add -A
git commit -m "${1:-Update} (v$V)" -m "Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>"
git push origin main
echo "Released v$V"
