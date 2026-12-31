import Legal from "@/components/marketing/legal";

export const metadata = { title: "Refund policy · Voquora" };

const sections: [string, string][] = [
  ["14-day refunds", "If a payment was not what you expected, ask within 14 days of being charged and we will refund it."],
  ["How to ask", "Email us, or use the link in your Paddle receipt. Refunds go back to your original payment method."],
  ["Cancelling", "Cancel any time from the Billing page. You will not be charged again."],
];

export default function Page() {
  return <Legal title="Refund policy" sections={sections} />;
}
