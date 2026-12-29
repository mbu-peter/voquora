import { Suspense } from "react";

import PublicFeedbackForm from "./public-form";

export default function Page() {
  return (
    <main className="min-h-screen bg-[#f4f5f7] px-4 py-6 sm:py-14">
      <div className="mx-auto max-w-xl">
        <Suspense>
          <PublicFeedbackForm />
        </Suspense>
      </div>
    </main>
  );
}
