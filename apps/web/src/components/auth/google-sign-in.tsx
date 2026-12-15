"use client";

import Script from "next/script";
import { useRef, useState } from "react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (
            element: HTMLElement,
            options: {
              theme: string;
              size: string;
              width: number;
              text: string;
              shape: string;
            },
          ) => void;
        };
      };
    };
  }
}

interface GoogleSignInProps {
  onCredential: (credential: string) => Promise<void>;
  onError: (message: string) => void;
}

export default function GoogleSignIn({
  onCredential,
  onError,
}: GoogleSignInProps) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);

  function initializeGoogle() {
    const google = window.google;
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

    if (!google || !clientId || !buttonRef.current) {
      onError("Google sign-in could not be initialized.");
      return;
    }

    google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        setLoading(true);

        try {
          await onCredential(response.credential);
        } catch (error) {
          onError(
            error instanceof Error ? error.message : "Google sign-in failed.",
          );
        } finally {
          setLoading(false);
        }
      },
    });

    buttonRef.current.innerHTML = "";

    google.accounts.id.renderButton(buttonRef.current, {
      theme: "outline",
      size: "large",
      width: 320,
      text: "continue_with",
      shape: "rectangular",
    });
  }

  return (
    <div className="relative">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={initializeGoogle}
        onError={() => onError("Unable to load Google sign-in.")}
      />

      <div ref={buttonRef} className="flex min-h-11 justify-center" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center rounded-md bg-white/80 text-sm text-[#243b35]">
          Signing in...
        </div>
      )}
    </div>
  );
}
