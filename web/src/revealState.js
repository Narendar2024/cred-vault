export const REVEAL_MS = 30_000;
export const MASKED_PASSWORD = "••••••••";

export function shouldIgnoreReveal({ requestClientId, activeClientId, aborted }) {
  return aborted || requestClientId !== activeClientId;
}

export function displayPassword(revealed, credentialId) {
  if (revealed && revealed.id === credentialId) return revealed.password;
  return MASKED_PASSWORD;
}

export function startRevealTimer(hidePassword, schedule = setTimeout) {
  return schedule(hidePassword, REVEAL_MS);
}
