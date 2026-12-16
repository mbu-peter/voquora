import { newQuestion as q, Question } from "@/lib/forms";

export const templates: { name: string; build: () => Question[] }[] = [
  { name: "Blank form", build: () => [q("text")] },
  {
    name: "Customer experience",
    build: () => [
      q("section", "Your experience"),
      q("rating", "How would you rate your overall experience?"),
      q("multi", "What did we do well?", { options: ["Communication", "Quality", "Speed", "Value"], required: false }),
      q("long_text", "What should we improve?", { required: false }),
    ],
  },
  {
    name: "Project completion",
    build: () => {
      const onTime = q("yes_no", "Was the project delivered on time?");
      return [
        q("section", "Delivery"),
        onTime,
        q("long_text", "What caused the delay, as you saw it?", { show_if: { question: onTime.id, equals: "No" } }),
        q("rating", "Quality of the final work"),
        q("section", "Results"),
        q("long_text", "What difference has the work made?", { required: false }),
      ];
    },
  },
  {
    name: "Customer support",
    build: () => [
      q("yes_no", "Was your issue resolved?"),
      q("rating", "How helpful was our team?"),
      q("dropdown", "How did you contact us?", { options: ["Email", "Phone", "Chat", "In person"] }),
      q("long_text", "Anything else?", { required: false }),
    ],
  },
  {
    name: "Event or training",
    build: () => [
      q("date", "Which date did you attend?"),
      q("rating", "How useful was the session?"),
      q("choice", "Was the pace right?", { options: ["Too slow", "About right", "Too fast"] }),
      q("long_text", "What would you change?", { required: false }),
    ],
  },
];
