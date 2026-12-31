import LegalPage, { type Section } from "@/components/legal/legal-page";

export const metadata = { title: "Refund policy · Voquora" };

const sections: Section[] = [
  { heading: "14-day refunds", text: "You can request a full refund within 14 days of being charged." },
  { heading: "How to ask", text: "Email us, or use the link in your Paddle receipt. Refunds go back to your original payment method." },
  { heading: "Cancelling", text: "Cancel any time from the Billing page. You will not be charged again." },
];

export default function Page() {
  return <LegalPage path="/refunds" title="Refund policy" summary="You can get a refund within 14 days of any charge." sections={sections} />;
}
