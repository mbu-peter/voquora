/* eslint-disable @next/next/no-img-element */
import { QrCode, Send, Sparkles, Star } from "lucide-react";
import s from "./stories.module.css";

// Characters: Open Peeps by Pablo Stanley (CC0), generated with DiceBear.
const Peep = ({ who, className = "" }: { who: string; className?: string }) => (
  <img src={`/people/${who}.svg`} alt="" className={`${s.peep} ${className}`} />
);

const moments = [
  ["frustrated", "Needs a reply", "Booked for two. Seated at three.", "Woman frowning at her phone"],
  ["delighted", "Share-worthy", "The bags are full. So is the heart.", "Woman laughing over shopping bags"],
  ["pleased", "Happy", "That little “all good” sign.", "Woman smiling at her phone and making an OK sign"],
] as const;

// Photos: Alex Green, Tim Douglas and SHVETS production on Pexels.
export function Crowd() {
  return (
    <div className={s.moments}>
      {moments.map(([name, mood, caption, alt]) => (
        <figure key={name} className={s[name]}>
          <img src={`/moments/${name}.jpg`} alt={alt} width={640} height={800} />
          <span>{mood}</span>
          <figcaption>{caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export default function Stories() {
  return (
    <>
      <section id="collect" className={`${s.story} ${s.collect}`}>
        <div>
          <h2>Ask while it’s fresh</h2>
          <p>Share a link or a QR code. Customers answer on their own phones.</p>
          <QrCode size={110} strokeWidth={1.2} />
        </div>
        <div className={s.scene}>
          <div className={s.phone}>
            <b>How was it?</b>
            <div className={s.stars}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={28} fill={n < 5 ? "#ffb300" : "none"} />)}</div>
            <p>Friendly staff, long queue.</p>
            <span>Send</span>
          </div>
          <Peep who="amina" className={s.big} />
        </div>
      </section>

      <section id="understand" className={`${s.story} ${s.ask}`}>
        <h2>Ask your customers anything</h2>
        <p>Answers come from your own feedback, with the evidence shown.</p>
        <div className={s.chat}>
          <p className={s.question}>Why are people unhappy this month?</p>
          <p className={s.answer}><Sparkles size={20} /> Mostly waiting time, then parking.</p>
          <div className={s.proof}>
            {[["brian", "“Waited 25 minutes.”"], ["dina", "“Nowhere to park.”"]].map(([who, q]) => (
              <p key={who}><Peep who={who} />{q}</p>
            ))}
          </div>
        </div>
      </section>

      <section id="results" className={`${s.story} ${s.results}`}>
        <div className={s.chart} aria-hidden="true">
          {[["WhatsApp", 100, "#22b573"], ["Instagram", 75, "#e1467c"], ["QR", 56, "#ffb300"], ["Facebook", 37, "#3b6fe0"], ["Email", 26, "#8b5cf6"]].map(([name, h, color]) => (
            <div key={name}><i style={{ height: `${h}%`, background: String(color) }} />{name}</div>
          ))}
        </div>
        <div>
          <h2>See which channel works</h2>
          <p>Visits, responses and leads for each campaign channel, side by side.</p>
        </div>
      </section>

      <section id="share" className={`${s.story} ${s.share}`}>
        <div>
          <h2>Turn praise into posts</h2>
          <p>Pick a customer quote, design it and queue it to publish.</p>
        </div>
        <div className={s.posts}>
          {[["chen", "Will come again."], ["omar", "Great prices!"], ["amina", "Loved the service."]].map(([who, q]) => (
            <figure key={who}><blockquote>{q}</blockquote><Peep who={who} /></figure>
          ))}
        </div>
      </section>

      <section id="campaigns" className={`${s.story} ${s.campaign}`}>
        <h2>Plan it, then send it</h2>
        <div className={s.path}>
          <svg viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"><path d="M20 70 C170 -20 250 140 400 60 S650 0 760 70 S920 100 980 30" /></svg>
          {["Big idea", "Concepts", "Design", "Distribution"].map((name) => <span key={name}>{name}</span>)}
          <Send className={s.plane} size={44} />
        </div>
      </section>
    </>
  );
}
