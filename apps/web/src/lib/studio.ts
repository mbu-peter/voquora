import { request } from "@/lib/auth";
import { Answer, FeedbackResponse } from "@/lib/responses";

export type Template = "editorial" | "bold" | "night" | "spotlight";
export type Format = "square" | "poster" | "story" | "wide" | "a4" | "infographic" | "banner" | "slide" | "card" | "logo";
export type Attribution = "full" | "first" | "anonymous";

export const templates: Record<Template, string> = {
  editorial: "Editorial",
  bold: "Bold",
  night: "Night",
  spotlight: "Spotlight",
};
export const formats: Record<
  Format,
  { label: string; note: string; size: [number, number] }
> = {
  a4: { label: "A4 poster", note: "Print", size: [1240, 1754] },
  infographic: { label: "Infographic", note: "Tall", size: [1080, 2400] },
  banner: { label: "Banner", note: "3:1", size: [1500, 500] },
  slide: { label: "Slide", note: "16:9", size: [1920, 1080] },
  card: { label: "Business card", note: "3.5 x 2 in", size: [1050, 600] },
  logo: { label: "Logo", note: "1:1", size: [1000, 1000] },
  square: { label: "Square", note: "Feed post", size: [1080, 1080] },
  poster: { label: "Portrait", note: "4:5 feed", size: [1080, 1350] },
  story: { label: "Story", note: "9:16", size: [1080, 1920] },
  wide: {
    label: "Link card",
    note: "Facebook, X, LinkedIn",
    size: [1200, 630],
  },
};
export const palette = [
  "#29483d",
  "#1d4ed8",
  "#6d28d9",
  "#be123c",
  "#b45309",
  "#1f2937",
];

export interface Design {
  quote: string;
  attribution: Attribution;
  author: string;
  rating: number | null;
  show_rating: boolean;
  template: Template;
  format: Format;
  color: string;
  layers?: import("@/lib/editor").Layer[];
}

export interface Asset {
  id: number;
  title: string;
  status: "draft" | "approved";
  response_id: number | null;
  verified: boolean;
  config: Design;
  updated_at: string;
}

export type AssetInput = Design & {
  title: string;
  response_id: number | null;
  status: Asset["status"];
};

export const listAssets = () => request<Asset[]>("/studio/assets");
export const createAsset = (data: AssetInput) =>
  request<Asset>("/studio/assets", {
    method: "POST",
    body: JSON.stringify(data),
  });
export const updateAsset = (id: number, data: AssetInput) =>
  request<Asset>(`/studio/assets/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
export const setAssetStatus = (id: number, status: Asset["status"]) =>
  request<Asset>(`/studio/assets/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });

export async function deleteAsset(id: number) {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}/studio/assets/${id}`,
    { method: "DELETE", credentials: "include" },
  );
  if (!response.ok) throw new Error("Could not delete this design.");
}

// ---- Quotes taken from real, consented responses -------------------------------------------

export interface Quote {
  key: string;
  responseId: number;
  name: string | null;
  text: string;
  question: string;
  form: string;
  rating: number | null;
  date: string;
}

const textOf = (a: Answer) =>
  Array.isArray(a.answer) ? a.answer.join(", ") : a.answer;

export function starsOf(answers: Answer[]): number | null {
  const a = answers.find(
    (x) => x.type === "rating" && /^\d+$/.test(String(x.answer)),
  );
  return a
    ? Math.max(
        1,
        Math.min(5, Math.round((Number(a.answer) / (a.scale ?? 5)) * 5)),
      )
    : null;
}

export function quotesFrom(items: FeedbackResponse[]): Quote[] {
  return items.flatMap((r) =>
    r.consent_publish
      ? r.answers
          .filter(
            (a) =>
              (a.type === "text" || a.type === "long_text") &&
              textOf(a).trim().length >= 20,
          )
          .map((a, i) => ({
            key: `${r.id}-${i}`,
            responseId: r.id,
            name: r.name,
            text: shorten(textOf(a).trim(), 600),
            question: a.question,
            form: r.form_title,
            rating: starsOf(r.answers),
            date: r.submitted_at,
          }))
      : [],
  );
}

export const sourceTextOf = (r: FeedbackResponse) =>
  r.answers.map(textOf).join(" ");

// Keeps whole sentences and marks the cut with an ellipsis, never rewording anything.
export function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const sentences = text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text];
  let out = "";
  for (const s of sentences) {
    if ((out + s).trim().length > max) break;
    out += s;
  }
  return out.trim()
    ? `${out.trim()}${out.trim().length < text.length ? " …" : ""}`
    : `${text.slice(0, max - 2).trim()} …`;
}

const squash = (t: string) =>
  t
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

// Mirrors the server check: a quote may be trimmed (marked with …) but not reworded.
export function isFaithful(quote: string, source: string) {
  const parts = quote
    .split(/…|\.\.\./)
    .map((p) => squash(p).replace(/^[\s.,;:!?"']+|[\s.,;:!?"']+$/g, ""))
    .filter(Boolean);
  const hay = squash(source);
  return parts.length > 0 && parts.every((p) => hay.includes(p));
}

export function authorFor(mode: Attribution, name: string | null) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (mode === "anonymous" || !words.length) return "A customer";
  if (mode === "full" || words.length === 1) return words.join(" ");
  return `${words[0]} ${words.at(-1)![0].toUpperCase()}.`;
}

// ---- Captions ------------------------------------------------------------------------------

export const captionChannels = {
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  x: "X",
  whatsapp: "WhatsApp",
  email: "Email",
} as const;
export type CaptionChannel = keyof typeof captionChannels;
export const X_LIMIT = 280;
const LINK_LENGTH = 23; // X counts every link as 23 characters.

export function caption(
  channel: CaptionChannel,
  d: Design,
  brand: string,
  link: string,
) {
  const q = `“${d.quote.trim()}”`;
  const who = `— ${d.author}`;
  const tag = `#${brand.replace(/[^a-z0-9]/gi, "")}`.replace(/^#$/, "");
  const stars =
    d.show_rating && d.rating
      ? `${"★".repeat(d.rating)}${"☆".repeat(5 - d.rating)}\n\n`
      : "";
  const cta = (label: string) => (link ? `\n\n${label}: ${link}` : "");
  switch (channel) {
    case "instagram":
      return `${stars}${q}\n${who}\n\nThank you for trusting ${brand}. 💚${link ? "\n\nLink in bio." : ""}\n\n${[tag, "#CustomerStories", "#Testimonial"].filter(Boolean).join(" ")}`;
    case "facebook":
      return `${stars}${q}\n${who}\n\nThank you for the kind words. We love hearing from you.${cta("Find out more")}`;
    case "linkedin":
      return `${stars}${q}\n${who}\n\nFeedback like this is why we do what we do at ${brand}. Thank you.${cta("Learn more")}\n\n${[tag, "#CustomerExperience"].filter(Boolean).join(" ")}`;
    case "x":
      return `${q} ${who}${link ? `\n\n${link}` : ""}`;
    case "whatsapp":
      return `${stars}*What our customers say*\n\n_${q}_\n${who}${cta("See more")}`;
    case "email":
      return `Subject: What ${d.author} said about ${brand}\n\n${stars}${q}\n${who}\n\nThank you for the kind words.${cta("Read more")}\n\nWarm regards,\n${brand}`;
  }
}

export const captionLength = (
  channel: CaptionChannel,
  text: string,
  link: string,
) =>
  channel === "x" && link
    ? text.replace(link, "x".repeat(LINK_LENGTH)).length
    : text.length;

export function shareUrl(
  channel: CaptionChannel,
  text: string,
  link: string,
  subject: string,
) {
  const enc = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${enc(text)}`,
    x: `https://twitter.com/intent/tweet?text=${enc(text)}`,
    facebook: link
      ? `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`
      : "",
    linkedin: link
      ? `https://www.linkedin.com/sharing/share-offsite/?url=${enc(link)}`
      : "",
    email: `mailto:?subject=${enc(subject)}&body=${enc(text.replace(/^Subject:.*\n+/, ""))}`,
    instagram: "",
  }[channel];
}
