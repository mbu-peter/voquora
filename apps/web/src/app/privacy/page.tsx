import LegalPage, { legalName, type Section } from "@/components/legal/legal-page";

export const metadata = { title: "Privacy policy · Voquora" };

const sections: Section[] = [
  { heading: "Who we are", text: `${legalName} provides Voquora and is responsible for your account information.` },
  { heading: "What we collect", points: ["Your name, email and workspace details", "Feedback, leads and content collected through your workspace", "Data from accounts you connect", "Basic usage and technical logs"] },
  { heading: "How we use it", text: "To run the service, keep it secure, support you and send service emails. We do not sell personal information." },
  { heading: "Who helps us", text: "These providers may process data outside your country:", points: ["Hosting and database providers", "Email delivery providers", "AI providers that analyse feedback text", "Social platforms you choose to connect", "Paddle, for payments"] },
  { heading: "Your customers", text: "When people answer your forms, you decide why their information is collected. We process it on your behalf." },
  { heading: "Keeping and deleting", text: "We keep data while your account is open. Ask us to access, correct or delete personal information and we will respond." },
  { heading: "Cookies", text: "We use a cookie to keep you signed in. Website tracking features you switch on may collect visit data from your own website." },
];

export default function Page() {
  return <LegalPage path="/privacy" title="Privacy policy" summary="We use your data to run Voquora, we do not sell it, and you can ask us to access, correct or delete it." sections={sections} />;
}
