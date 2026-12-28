import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import AuthProviderWrapper from "@/components/auth/auth-provider-wrapper";

export const metadata: Metadata = {
  title: {
    default: "Voquora | Feedback Intelligence",
    template: "%s | Voquora",
  },
  description:
    "Collect feedback, discover meaningful insights and improve decisions with Voquora.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AuthProviderWrapper>{children}</AuthProviderWrapper>
      </body>
    </html>
  );
}
