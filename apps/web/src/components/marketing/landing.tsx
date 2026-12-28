import Image from "next/image";
import Link from "next/link";
import { BarChart3, BookOpen, CalendarClock, Check, Coffee, Dumbbell, GraduationCap, Hotel, ShoppingBag, Stethoscope, ClipboardList, Inbox, Lightbulb, Magnet, Megaphone, MessageCircleQuestion, SendHorizontal, Star, Workflow } from "lucide-react";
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

const features = [
  ["Signals", Inbox, "What customers say, read and ranked for you.", ["Replies, leads and mentions in one feed", "Urgent items stand out"]],
  ["Ask Voquora", MessageCircleQuestion, "Ask a question about your customers in plain words.", ["Answers come from your own feedback", "The evidence is shown with the answer"]],
  ["Automation", Workflow, "Decide what happens the moment feedback arrives.", ["Rules act without someone watching", "Follow what still needs doing in Actions"]],
  ["Reputation inbox", Star, "Bring comments and reviews into one place.", ["Connect your accounts", "Read and answer from the same screen"]],
  ["Lead capture", Magnet, "A small contact form for your website.", ["Connect your domain once", "Publish more widgets without new code"]],
  ["Website performance", BarChart3, "See how people find you and whether visits become enquiries.", ["Daily page views", "Where visitors come from"]],
] as const;

const places = [
  ["Cafés and restaurants", Coffee, "Put a QR code on the table and hear about the meal while people are still there."],
  ["Clinics", Stethoscope, "Ask about waiting times and front-desk care after a visit."],
  ["Hotels", Hotel, "Catch a problem with a room before it turns into a public review."],
  ["Shops", ShoppingBag, "Find out what shoppers looked for and couldn’t find."],
  ["Schools and training", GraduationCap, "Check in with learners or parents at the end of a term."],
  ["Gyms and studios", Dumbbell, "Learn which classes people love and which times don’t work."],
] as const;

const faqs = [
  ["How do people send feedback?", "You build a form and share it as a link or a QR code."],
  ["Do I need a website?", "No. A link or a printed QR code is enough to start. If you have a site, you can also set up lead capture on it."],
  ["What can I do with a good comment?", "Open it in the content studio, design a quote post and add it to your publishing queue."],
  ["Does it guess when I ask a question?", "No. Ask Voquora answers from your own feedback and shows the evidence."],
  ["Can I publish to X?", "Yes. Voquora opens X with your text and link filled in, and you press Post there. X posts aren’t scheduled or tracked."],
  ["Where do I see what needs attention?", "Your overview dashboard brings complaints, new replies and suggested actions together."],
];

const footer = [
  ["Product", [["Apps", "#apps"], ["How it works", "#collect"], ["Features", "#features"], ["Who it’s for", "#places"]]],
  ["Account", [["Sign in", "/login"], ["Create a workspace", "/register"]]],
  ["Help", [["Questions", "#faq"], ["Back to top", "#top"]]],
] as const;

function Screen({ name, width, height, alt }: { name: string; width: number; height: number; alt: string }) {
  return (
    <Frame title="Voquora">
      <Image className={s.screen} src={`/landing/${name}.png`} width={width} height={height} alt={alt} sizes="(max-width: 760px) 100vw, 640px" />
    </Frame>
  );
}

const FormShot = () => <Screen name="form" width={1050} height={565} alt="Voquora form builder with a rating question" />;
const InsightShot = () => <Screen name="ask" width={1065} height={290} alt="Ask Voquora with suggested questions about customer feedback" />;
const CampaignShot = () => <Screen name="campaign" width={1095} height={540} alt="Voquora campaign studio, choosing an objective" />;

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={s.stage}>
      <div className={s.frame}>
        <div className={s.chrome}><i /><i /><i /><span>{title}</span></div>
        {children}
      </div>
    </div>
  );
}

function Dashboard() {
  return (
    <Frame title="Voquora · Overview (sample data)">
      <div className={s.dash}>
        {[["Website sessions", "1,284"], ["Campaign visits", "342"], ["Leads received", "57"], ["Leads converted", "18"]].map(([label, value]) => (
          <p key={label}>{label}<b>{value}</b></p>
        ))}
        <table>
          <thead><tr><th>Channel</th><th>Visits</th><th>Responses</th><th>Leads</th></tr></thead>
          <tbody>
            {[["WhatsApp", 128, 41, 22], ["Instagram", 96, 23, 14], ["Poster & QR", 71, 38, 12], ["Facebook", 47, 11, 9]].map((row) => (
              <tr key={row[0]}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </Frame>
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
  { id: "campaigns", title: "Plan a campaign step by step", text: "Start with the big idea, explore concepts, make the design yours and choose where it goes.", Shot: CampaignShot },
];

export default function Landing() {
  return (
    <main id="top" className={s.page}>
      <header className={s.nav}>
        <strong>Voquora</strong>
        <nav>
          <a href="#apps">Apps</a>
          <a href="#collect">How it works</a>
          <a href="#features">Features</a>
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

      <section className={s.showcase} aria-label="Dashboard preview">
        <Dashboard />
        <small>Dashboard shown with sample data.</small>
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
          <figure><Shot /></figure>
        </section>
      ))}

      <section id="features" className={s.block}>
        <h2>Everything after the form is sent</h2>
        <div className={s.places}>
          {features.map(([name, Icon, text, points]) => (
            <article key={name}>
              <Icon size={32} strokeWidth={1.6} aria-hidden="true" />
              <h3>{name}</h3>
              <p>{text}</p>
              <ul>
                {points.map((point) => <li key={point}><Check size={16} aria-hidden="true" />{point}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className={s.digest}>
        <CalendarClock size={56} strokeWidth={1.4} aria-hidden="true" />
        <div>
          <h2>A Monday email that tells you where to look</h2>
          <p>Owners and admins get a weekly digest: what changed, what is urgent and what your fixes achieved.</p>
        </div>
      </section>

      <section id="places" className={s.block}>
        <h2>Made for places that serve people</h2>
        <div className={s.places}>
          {places.map(([name, Icon, text]) => (
            <article key={name}>
              <Icon size={44} strokeWidth={1.5} aria-hidden="true" />
              <h3>{name}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="faq" className={`${s.block} ${s.faq}`}>
        <h2>Questions people ask</h2>
        {faqs.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>

      <section className={s.end}>
        <h2>Start with one question.</h2>
        <p>Make a form, share it, and see what comes back.</p>
        <Link href="/register" className={s.button}>Start now</Link>
      </section>
      <footer className={s.footer}>
        <div>
          <strong>Voquora</strong>
          <p>Collect feedback, understand it and act on it.</p>
        </div>
        {footer.map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <h3>{title}</h3>
            {links.map(([label, href]) => <Link key={label} href={href}>{label}</Link>)}
          </nav>
        ))}
        <small>© {new Date().getFullYear()} Voquora</small>
      </footer>
    </main>
  );
}
