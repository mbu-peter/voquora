import Link from "next/link";
import { BookOpen, Bot, ClipboardList, Inbox, Lightbulb, Magnet, Megaphone, MessageCircleQuestion, QrCode, SendHorizontal, Star, Workflow } from "lucide-react";
import s from "./landing.module.css";

const apps = [
  ["Surveys & forms", ClipboardList, "#0f8a6a"],
  ["Responses", Inbox, "#2563c9"],
  ["Insights", Lightbulb, "#c98a00"],
  ["Ask Voquora", MessageCircleQuestion, "#7a4bd1"],
  ["Reputation", Star, "#d9480f"],
  ["Automation", Workflow, "#0b7285"],
  ["Lead capture", Magnet, "#c2255c"],
  ["Campaigns", Megaphone, "#5f3dc4"],
  ["Publish", SendHorizontal, "#1971c2"],
  ["Content studio", BookOpen, "#2b8a3e"],
] as const;

function FormShot() {
  return (
    <div className={s.shot}>
      <b>How was your visit?</b>
      <div className={s.stars}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={30} fill={n < 5 ? "currentColor" : "none"} />)}</div>
      <p className={s.field}>The staff were lovely, but I waited 25 minutes.</p>
      <span className={s.row}><QrCode size={44} /> Share by link or QR code</span>
    </div>
  );
}

function InsightShot() {
  return (
    <div className={s.shot}>
      <b>What people keep mentioning</b>
      {[["Waiting time", 82], ["Friendly staff", 64], ["Parking", 31]].map(([label, width]) => (
        <div key={label} className={s.bar}><span>{label}</span><i style={{ width: `${width}%` }} /></div>
      ))}
      <span className={s.row}><Bot size={28} /> “Why are ratings lower on Fridays?”</span>
    </div>
  );
}

function ShareShot() {
  return (
    <div className={`${s.shot} ${s.quote}`}>
      <p>“The staff were lovely.”</p>
      <span>A happy customer</span>
      <span className={s.row}><SendHorizontal size={20} /> Ready to publish</span>
    </div>
  );
}

const steps = [
  { id: "collect", title: "Ask while it’s fresh", text: "Build a form, share it as a link or QR code, and watch the answers arrive in one place.", Shot: FormShot },
  { id: "understand", title: "See what keeps coming up", text: "Group feedback into themes, spot complaints and ask questions about your own data in plain words.", Shot: InsightShot },
  { id: "share", title: "Turn praise into posts", text: "Pick a customer quote, design it in the content studio and send it to your publishing queue.", Shot: ShareShot },
];

export default function Landing() {
  return (
    <main className={s.page}>
      <header className={s.nav}>
        <strong>Voquora</strong>
        <nav>
          <a href="#apps">Apps</a>
          <a href="#collect">How it works</a>
          <Link href="/login">Sign in</Link>
          <Link href="/register" className={s.button}>Start now</Link>
        </nav>
      </header>

      <section className={s.hero}>
        <h1>
          Your customers are talking.
          <span className={s.marked}>
            Do something with it.
            <svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
              <path d="M4 14C70 4 190 3 296 10" />
            </svg>
          </span>
        </h1>
        <p>Collect feedback, understand it, reply, and turn the good parts into marketing.</p>
        <Link href="/register" className={s.button}>Create your workspace</Link>
      </section>

      <section id="apps" className={s.apps} aria-label="What’s inside">
        {apps.map(([name, Icon, color]) => (
          <div key={name} className={s.app}>
            <span style={{ color }}><Icon size={34} strokeWidth={1.7} /></span>
            {name}
          </div>
        ))}
      </section>

      {steps.map(({ id, title, text, Shot }) => (
        <section key={id} id={id} className={s.step}>
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
          <figure aria-label={`Example: ${title}`}><Shot /></figure>
        </section>
      ))}

      <section className={s.end}>
        <h2>Start with one question.</h2>
        <p>Make a form, share it, and see what comes back.</p>
        <Link href="/register" className={s.button}>Start now</Link>
      </section>
      <footer className={s.footer}>© Voquora</footer>
    </main>
  );
}
