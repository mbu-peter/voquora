import Legal from "@/components/marketing/legal";

export const metadata = { title: "Privacy policy · Voquora" };

const sections: [string, string][] = [
  ["What we collect", "Your name, email and workspace details; the feedback, leads and content collected through your workspace; data from accounts you connect; and basic usage and technical logs."],
  ["How we use it", "To run the service, keep it secure, support you and send service emails. We do not sell personal information."],
  ["Who helps us", "Hosting and database providers, email delivery, AI processing providers that analyse feedback text, social platforms you choose to connect, and Paddle for payments. They may process data outside your country."],
  ["Your customers", "When people answer your forms, you decide why their information is collected. We process it on your behalf."],
  ["Keeping and deleting", "We keep data while your account is open. Ask us to access, correct or delete personal information and we will respond."],
  ["Cookies", "We use a cookie to keep you signed in. Website tracking features you switch on may collect visit data from your own website."],
];

export default function Page() {
  return <Legal title="Privacy policy" sections={sections} />;
}
