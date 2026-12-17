type Kind = "form_view" | "form_start" | "form_submit" | "cta_click" | "visit";

const starts = new Map<string, number>();
const sent = new Set<string>();

// Fire and forget: analytics must never block or break a respondent's page.
export function track(token: string, kind: Kind) {
  const key = `${token}:${kind}`;
  if (sent.has(key)) return;
  sent.add(key);

  const started = starts.get(token);
  fetch(`${process.env.NEXT_PUBLIC_API_URL}/public/events/${token}`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind,
      ref: new URLSearchParams(window.location.search).get("ref"),
      referrer: document.referrer,
      seconds: kind === "form_submit" && started ? Math.round((Date.now() - started) / 1000) : null,
    }),
  }).catch(() => {});
}

export function startedAt(token: string) {
  if (!starts.has(token)) starts.set(token, Date.now());
  track(token, "form_start");
}
