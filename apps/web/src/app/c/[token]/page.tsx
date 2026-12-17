import { Suspense } from "react";

import CampaignLanding from "./landing";

export default function Page() {
  return (
    <Suspense>
      <CampaignLanding />
    </Suspense>
  );
}
