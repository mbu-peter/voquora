import { Suspense } from "react";

import PublicFeedbackForm from "./public-form";

export default function Page() {
  return (
    <main className="min-h-screen bg-[#faf9f6] px-5 py-10">
      <div className="mx-auto max-w-xl">
        <Suspense>
          <PublicFeedbackForm />
        </Suspense>
      </div>
    </main>
  );
}
