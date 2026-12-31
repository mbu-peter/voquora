import Legal from "@/components/marketing/legal";

export const metadata = { title: "Terms of service · Voquora" };

const sections: [string, string][] = [
  ["The service", "Voquora helps businesses collect, understand and act on customer feedback. By creating an account you accept these terms."],
  ["Your account", "Keep your sign-in details safe. You are responsible for what happens in your workspace."],
  ["Your content", "You own the feedback and content in your workspace. You allow us to process it to provide the service. Only collect and publish information you have the right to use."],
  ["Acceptable use", "Do not use Voquora to break the law, send spam, publish misleading reviews or interfere with the service."],
  ["Payment", "Paid plans renew monthly until cancelled. Payments are handled by Paddle, our reseller and merchant of record. You can cancel from the Billing page, and your plan stays active until the paid period ends."],
  ["Availability and liability", "We work to keep Voquora running but cannot promise it will never fail. To the extent the law allows, our liability is limited to what you paid us in the previous three months."],
  ["Changes", "We may update these terms and will tell account owners about significant changes."],
];

export default function Page() {
  return <Legal title="Terms of service" sections={sections} />;
}
