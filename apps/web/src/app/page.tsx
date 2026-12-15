import {
  ArrowRight,
  ArrowUpRight,
  FilePlus2,
  MessageSquareText,
  Sparkles,
  ClipboardCheck,
  CircleHelp,
  ShieldCheck,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import ProtectedRoute from "@/components/auth/protected-route";

const metrics = [
  {
    label: "Feedback collected",
    value: "�",
    note: "Responses will appear here",
    icon: MessageSquareText,
  },
  {
    label: "Active forms",
    value: "�",
    note: "Create your first form",
    icon: FilePlus2,
  },
  {
    label: "Insights discovered",
    value: "�",
    note: "Waiting for feedback",
    icon: Sparkles,
  },
  {
    label: "Open actions",
    value: "�",
    note: "Track improvements here",
    icon: ClipboardCheck,
  },
];

export default function Home() {
  return (
    <ProtectedRoute>
      <main className="flex min-h-screen bg-[#faf9f6]">
        <div className="hidden lg:block">
          <AppSidebar />
        </div>

        <div className="min-w-0 flex-1">
          <AppHeader />

          <div className="mx-auto max-w-[1450px] px-5 py-9 sm:px-8 lg:px-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[1.7px] text-[#92958f]">
                  WORKSPACE OVERVIEW
                </div>
                <h1 className="font-serif text-[36px] leading-tight tracking-[-1.2px] text-[#202923] sm:text-[42px]">
                  Understand every voice.
                </h1>
                <p className="mt-2 max-w-xl text-[14px] leading-6 text-[#777b76]">
                  Your feedback, insights and improvement activities in one
                  place.
                </p>
              </div>

              <a
                href="#getting-started"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#29483d] px-4 text-[13px] font-medium text-white transition hover:bg-[#203a31]"
              >
                <FilePlus2 size={16} />
                Get started
              </a>
            </div>

            <section className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {metrics.map((metric) => {
                const Icon = metric.icon;
                return (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-[#e9e8e2] bg-white p-5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-[#777b76]">
                        {metric.label}
                      </span>
                      <Icon size={17} className="text-[#89938b]" />
                    </div>
                    <div className="mt-5 text-[30px] font-semibold tracking-[-1px] text-[#29342e]">
                      {metric.value}
                    </div>
                    <div className="mt-1 text-[11px] text-[#999c96]">
                      {metric.note}
                    </div>
                  </div>
                );
              })}
            </section>

            <section className="mt-7 grid grid-cols-1 gap-5 xl:grid-cols-[1.55fr_1fr]">
              <div className="rounded-xl border border-[#e9e8e2] bg-white p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#303630]">
                      Feedback activity
                    </h2>
                    <p className="mt-1 text-xs text-[#92958f]">
                      Your incoming responses over time
                    </p>
                  </div>
                  <span className="rounded-md border border-[#e9e8e2] px-2.5 py-1.5 text-[11px] text-[#92958f]">
                    All time
                  </span>
                </div>

                <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f3ef] text-[#62766b]">
                    <MessageSquareText size={21} />
                  </div>
                  <h3 className="text-sm font-medium text-[#404841]">
                    Your activity will appear here
                  </h3>
                  <p className="mt-2 max-w-xs text-xs leading-5 text-[#92958f]">
                    Once customers start submitting feedback, you will see
                    collection trends and response activity here.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#e9e8e2] bg-white p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#303630]">
                      Feedback intelligence
                    </h2>
                    <p className="mt-1 text-xs text-[#92958f]">
                      What your feedback reveals
                    </p>
                  </div>
                  <Sparkles size={17} className="text-[#89938b]" />
                </div>

                <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f3ef] text-[#62766b]">
                    <Sparkles size={21} />
                  </div>
                  <h3 className="text-sm font-medium text-[#404841]">
                    Insights start with feedback
                  </h3>
                  <p className="mt-2 max-w-xs text-xs leading-5 text-[#92958f]">
                    Voquora will identify recurring themes, customer concerns
                    and satisfaction drivers as responses come in.
                  </p>
                </div>
              </div>
            </section>

            <section
              id="getting-started"
              className="mt-7 rounded-xl border border-[#e5e8e0] bg-[#f0f3ed] p-6 sm:p-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[1.6px] text-[#708076]">
                    YOUR FIRST STEPS
                  </div>
                  <h2 className="mt-2 font-serif text-[27px] tracking-[-0.5px] text-[#293b32]">
                    Let's get your workspace ready.
                  </h2>
                  <p className="mt-2 max-w-lg text-[13px] leading-6 text-[#748078]">
                    A few foundations will help you collect feedback and turn it
                    into useful business information.
                  </p>
                </div>
                <ShieldCheck size={25} className="text-[#718578]" />
              </div>

              <div className="mt-7 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-[#e2e7df] bg-white p-4">
                  <div className="flex items-center gap-2 text-[#597061]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#edf2ed] text-xs font-semibold">
                      1
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider">
                      FOUNDATION
                    </span>
                  </div>
                  <h3 className="mt-4 text-[13px] font-semibold text-[#38443c]">
                    Set up your workspace
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#92958f]">
                    Organization details, team and preferences.
                  </p>
                  <div className="mt-4 flex items-center gap-1 text-[11px] text-[#7a8b7f]">
                    <CircleHelp size={13} /> Not configured
                  </div>
                </div>

                <div className="rounded-lg border border-[#e2e7df] bg-white p-4">
                  <div className="flex items-center gap-2 text-[#597061]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#edf2ed] text-xs font-semibold">
                      2
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider">
                      COLLECTION
                    </span>
                  </div>
                  <h3 className="mt-4 text-[13px] font-semibold text-[#38443c]">
                    Create a feedback form
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#92958f]">
                    Decide what you want to learn from customers.
                  </p>
                  <div className="mt-4 flex items-center gap-1 text-[11px] text-[#7a8b7f]">
                    <CircleHelp size={13} /> Not started
                  </div>
                </div>

                <div className="rounded-lg border border-[#e2e7df] bg-white p-4">
                  <div className="flex items-center gap-2 text-[#597061]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#edf2ed] text-xs font-semibold">
                      3
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider">
                      INTELLIGENCE
                    </span>
                  </div>
                  <h3 className="mt-4 text-[13px] font-semibold text-[#38443c]">
                    Discover your first insight
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#92958f]">
                    Analyze responses and find meaningful patterns.
                  </p>
                  <div className="mt-4 flex items-center gap-1 text-[11px] text-[#7a8b7f]">
                    <CircleHelp size={13} /> Awaiting feedback
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 text-[11px] text-[#748078]">
                <ArrowRight size={14} />
                We will build these capabilities in sequence.
              </div>
            </section>

            <footer className="mt-9 flex flex-wrap items-center justify-between gap-2 border-t border-[#e9e8e2] pt-5 text-[11px] text-[#a0a29c]">
              <span>Voquora � Feedback Intelligence</span>
              <span>Building better decisions from feedback.</span>
            </footer>
          </div>
        </div>
      </main>
    </ProtectedRoute>
  );
}
