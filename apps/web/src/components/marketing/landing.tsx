import Link from "next/link";
import { BarChart3, BookOpen, CalendarClock, Check, Coffee, Dumbbell, GraduationCap, Hotel, ShoppingBag, Stethoscope, ClipboardList, Inbox, Lightbulb, Magnet, Megaphone, MessageCircleQuestion, SendHorizontal, Star, Workflow } from "lucide-react";
import s from "./landing.module.css";
import Stories, { Crowd } from "./stories";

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

// Keep in step with PLANS in apps/api/app/services/billing.py
const pricing = [
  ["Free", 0, ["Surveys, forms and QR codes", "Responses inbox", "Basic insights"]],
  ["Starter", 19, ["Everything in Free", "Ask Voquora", "Reputation inbox", "Content studio and publishing"]],
  ["Growth", 49, ["Everything in Starter", "Automation rules", "Campaigns", "Lead capture", "Website performance", "Monday digest"]],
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
  ["Legal", [["Terms", "/terms"], ["Privacy", "/privacy"], ["Refunds", "/refunds"]]],
] as const;

export default function Landing() {
  return (
    <main id="top" className={s.page}>
      <header className={s.nav}>
        <strong>Voquora</strong>
        <nav>
          <a href="#apps">Apps</a>
          <a href="#collect">How it works</a>
          <a href="#features">Features</a>
          <a href="#pricing">Pricing</a>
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
        <Crowd />
      </section>

      <section id="apps" className={s.apps} aria-label="What’s inside">
        {apps.map(([name, Icon, color]) => (
          <div key={name} className={s.app}>
            <span style={{ color }}><Icon size={34} strokeWidth={1.7} /></span>
            {name}
          </div>
        ))}
      </section>

      <Stories />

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

      <section id="pricing" className={s.block}>
        <h2>Simple monthly pricing</h2>
        <div className={s.pricing}>
          {pricing.map(([name, price, features]) => (
            <article key={name}>
              <h3>{name}</h3>
              <b>${price}<small> / month</small></b>
              <ul>
                {features.map((feature) => <li key={feature}>✓ {feature}</li>)}
              </ul>
              <Link href="/register" className={s.button}>{price ? "Try free for 3 days" : "Start free"}</Link>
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
