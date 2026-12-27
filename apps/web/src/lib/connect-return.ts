// Remembers that account connection started on Publish, so the user is sent back there.
const KEY = "voquora:connect-from-publish";

export function rememberConnectReturn() {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Storage is blocked: the user simply lands on Reputation & social.
  }
}

export function takeConnectReturn() {
  try {
    const started = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Date.now() - started < 10 * 60 * 1000;
  } catch {
    return false;
  }
}
