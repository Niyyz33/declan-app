// Sellers' account logins get typed into a phone's faults so the buyer can reset it. They stay in the app on
// his iPhone; HQ never receives them, so they can't end up on screen, in an ad or in a text.
export function cleanIssues(issues) {
  if (!issues) return issues;
  let afterEmail = false;
  return String(issues).split(',').map((s) => s.trim()).filter((s) => {
    if (s.includes('@')) { afterEmail = true; return false; }
    const password = (afterEmail && !s.includes(' ')) || (/^\S{6,}$/.test(s) && /[a-z]/i.test(s) && /\d/.test(s));
    afterEmail = false;
    return s && !password;
  }).join(', ');
}
export const tidy = (item) => ({ ...item, issues: cleanIssues(item.issues) });
