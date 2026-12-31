import LegalPage, { legalName, type Section } from "@/components/legal/legal-page";

export const metadata = { title: "Terms of service · Voquora" };

const sections: Section[] = [
  { heading: "Agreement", text: `Voquora is provided by ${legalName}. By creating an account or using the service, you agree to these terms with ${legalName}.` },
  { heading: "The service", text: "Voquora helps businesses collect, understand and act on customer feedback." },
  { heading: "Your account", text: "Keep your sign-in details safe. You are responsible for what happens in your workspace." },
  { heading: "Your content", text: "You own the feedback and content in your workspace. You allow us to process it to provide the service. Only collect and publish information you have the right to use." },
  { heading: "Acceptable use", text: "You must not use Voquora to:", points: ["Break the law", "Send spam", "Publish misleading reviews", "Interfere with the service"] },
  { heading: "Payment", text: "Paid plans renew monthly until cancelled. Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns. You can cancel from the Billing page, and your plan stays active until the paid period ends." },
  { heading: "Availability and liability", text: "We work to keep Voquora running but cannot promise it will never fail. To the extent the law allows, our liability is limited to what you paid us in the previous three months." },
  { heading: "Changes", text: "We may update these terms and will tell account owners about significant changes." },
];

export default function Page() {
  return <LegalPage path="/terms" title="Terms of service" summary="You own your content, you use Voquora lawfully, and you can cancel a paid plan at any time." sections={sections} />;
}
