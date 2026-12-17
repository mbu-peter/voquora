"use client";

import { Bookmark, CheckCheck, Heart, MessageCircle, Repeat2, Send, Share2, ThumbsUp } from "lucide-react";

import { Artwork } from "@/components/campaigns/artwork";
import { Brief } from "@/lib/campaigns";

interface Props {
  channel: string;
  brief: Brief;
  text: string;
  poster: string;
  link: string;
  by: string;
}

function Avatar({ by, color }: { by: string; color: string }) {
  return (
    <span style={{ background: color }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white">
      {by.charAt(0).toUpperCase()}
    </span>
  );
}

const frame = "mx-auto flex flex-col w-full max-w-[420px] overflow-hidden rounded-xl border border-[#dddfe2] bg-white text-left text-[14px] text-[#111] shadow-lg";
const body = "px-4 pb-3 leading-5 break-words whitespace-pre-wrap";

export function Mockup({ channel, brief, text, poster, link, by }: Props) {
  const header = (meta: string) => (
    <div className="flex items-center gap-3 p-4">
      <Avatar by={by} color={brief.color} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{by}</p>
        <p className="text-xs text-[#65676b]">{meta}</p>
      </div>
    </div>
  );
  const actions = (items: [typeof Heart, string][]) => (
    <div className="flex justify-around border-t border-[#e4e6eb] py-2.5 text-xs font-medium text-[#65676b]">
      {items.map(([Icon, label]) => <span key={label} className="flex items-center gap-1.5"><Icon size={16} /> {label}</span>)}
    </div>
  );
  const art = (format: "square" | "wide") => (
    <Artwork format={format} brief={format === "square" ? { ...brief, style: "quote" } : brief} by={by} download />
  );

  if (channel === "poster") {
    return <div className={frame}><Artwork format="poster" brief={brief} by={by} text={poster} link={link} download /></div>;
  }

  if (channel === "instagram") {
    return (
      <div className={frame}>
        <div className="flex items-center gap-3 p-3"><Avatar by={by} color={brief.color} /><b className="truncate">{by}</b></div>
        {art("square")}
        <div className="flex items-center gap-4 px-4 py-3"><Heart size={22} /><MessageCircle size={22} /><Send size={22} /><Bookmark size={22} className="ml-auto" /></div>
        <p className={body}><b>{by}</b> {text}</p>
      </div>
    );
  }

  if (channel === "facebook" || channel === "linkedin") {
    return (
      <div className={frame}>
        {header(channel === "facebook" ? "Just now · Public" : "Now · Anyone")}
        <p className={body}>{text}</p>
        {art("wide")}
        {actions(channel === "facebook" ? [[ThumbsUp, "Like"], [MessageCircle, "Comment"], [Share2, "Share"]] : [[ThumbsUp, "Like"], [MessageCircle, "Comment"], [Repeat2, "Repost"], [Send, "Send"]])}
      </div>
    );
  }

  if (channel === "x") {
    return (
      <div className={`${frame} !flex-row gap-3 p-4`}>
        <Avatar by={by} color={brief.color} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{by} <span className="font-normal text-[#536471]">· now</span></p>
          <p className="mt-1 mb-3 break-words whitespace-pre-wrap">{text}</p>
          <div className="overflow-hidden rounded-2xl border border-[#cfd9de]">{art("wide")}</div>
          <div className="mt-3 flex justify-between text-[#536471]"><MessageCircle size={17} /><Repeat2 size={17} /><Heart size={17} /><Share2 size={17} /></div>
        </div>
      </div>
    );
  }

  if (channel === "email") {
    const subject = text.match(/^Subject:\s*(.*)/)?.[1] ?? brief.name;
    return (
      <div className={`${frame} !max-w-[520px]`}>
        <p className="border-b border-[#e5e7eb] px-5 py-4 text-lg font-semibold break-words">{subject}</p>
        {header("to you")}
        <p className={`${body} px-5 pb-6`}>{text.replace(/^Subject:.*\n+/, "")}</p>
      </div>
    );
  }

  const whatsapp = channel === "whatsapp";
  return (
    <div className={frame}>
      <div className={`flex items-center gap-3 p-3 ${whatsapp ? "bg-[#075e54] text-white" : "border-b border-[#e5e7eb] bg-[#f6f6f6]"}`}>
        <Avatar by={by} color={brief.color} /><b className="truncate">{by}</b>
      </div>
      <div className={`min-h-[360px] p-4 ${whatsapp ? "bg-[#e5ddd5]" : "bg-white"}`}>
        <div className={`max-w-[90%] rounded-2xl p-3 shadow-sm ${whatsapp ? "ml-auto rounded-tr-sm bg-[#dcf8c6]" : "rounded-bl-sm bg-[#e9e9eb]"}`}>
          <p className="break-words whitespace-pre-wrap">{text}</p>
          {whatsapp && <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-[#667781]">now <CheckCheck size={14} className="text-[#53bdeb]" /></p>}
        </div>
      </div>
    </div>
  );
}
