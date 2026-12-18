import { newQuestion, Question, QuestionType } from "@/lib/forms";

export const formKinds = ["Survey", "Questionnaire", "Feedback form", "Evaluation", "Registration", "Poll"];

// [type, label, options or rating scale]
type Spec = [QuestionType, string, (string[] | number)?];

export interface Template {
  name: string;
  kind: string;
  category: string;
  about: string;
  specs: Spec[];
}

const agree = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
const t = (name: string, kind: string, category: string, about: string, specs: Spec[]): Template => ({ name, kind, category, about, specs });

export const templates: Template[] = [
  t("Blank canvas", "Survey", "Start fresh", "Build every question yourself.", [["text", ""]]),
  t("Customer experience", "Feedback form", "Customers", "Ratings, strengths and fixes.", [["rating", "How was your overall experience?"], ["multi", "What did we do well?", ["Communication", "Quality", "Speed", "Value"]], ["long_text", "What should we improve?"]]),
  t("Recommendation score", "Survey", "Customers", "Would they recommend you?", [["rating", "How likely are you to recommend us?", 10], ["long_text", "What is the main reason for your score?"]]),
  t("Support follow-up", "Feedback form", "Customers", "Check a case was really solved.", [["yes_no", "Was your issue resolved?"], ["rating", "How helpful was our team?"], ["dropdown", "How did you contact us?", ["Email", "Phone", "Chat", "In person"]]]),
  t("Project completion", "Evaluation", "Projects", "Delivery, quality and results.", [["section", "Delivery"], ["yes_no", "Was the project delivered on time?"], ["rating", "Quality of the final work"], ["section", "Results"], ["long_text", "What difference has the work made?"]]),
  t("Employee pulse", "Survey", "People", "A quick read on team morale.", [["choice", "I have what I need to do my job well.", agree], ["choice", "My work is recognised.", agree], ["rating", "How manageable is your workload?"], ["long_text", "What one thing would you change?"]]),
  t("Exit interview", "Questionnaire", "People", "Learn why people leave.", [["dropdown", "Main reason for leaving", ["Pay", "Growth", "Management", "Relocation", "Other"]], ["rating", "How was working here?"], ["long_text", "What would have made you stay?"]]),
  t("Course evaluation", "Evaluation", "Education", "Teaching, pace and materials.", [["rating", "How clear was the teaching?"], ["choice", "Was the pace right?", ["Too slow", "About right", "Too fast"]], ["rating", "How useful were the materials?"], ["long_text", "What should change?"]]),
  t("Event registration", "Registration", "Events", "Collect attendee details.", [["text", "Full name"], ["text", "Phone number"], ["number", "How many people are coming?"], ["multi", "Dietary needs", ["Vegetarian", "Halal", "No restrictions"]]]),
  t("Event wrap-up", "Feedback form", "Events", "What landed and what did not.", [["rating", "How was the event?"], ["choice", "Would you attend again?", ["Yes", "Maybe", "No"]], ["long_text", "Which part was most useful?"]]),
  t("Patient visit", "Feedback form", "Health", "Waiting time, care and clarity.", [["range", "How long did you wait?", ["Under 15 min", "15-30 min", "30-60 min", "Over an hour"]], ["rating", "How well were you listened to?"], ["yes_no", "Were the next steps explained?"]]),
  t("Product research", "Questionnaire", "Research", "Needs, habits and budget.", [["range", "What is your age?", ["Under 18", "18-35", "36-50", "51 and above"]], ["long_text", "What problem are you trying to solve?"], ["choice", "How often does it happen?", ["Daily", "Weekly", "Monthly", "Rarely"]], ["range", "Monthly budget", ["Under $10", "$10-49", "$50-199", "$200+"]]]),
  t("Quick poll", "Poll", "Research", "One question, fast answers.", [["choice", "Which option do you prefer?", ["Option A", "Option B"]]]),
  t("Site inspection", "Questionnaire", "Operations", "Checks with a dated record.", [["date", "Inspection date"], ["text", "Site or location"], ["yes_no", "Is safety equipment in place?"], ["long_text", "Issues found"]]),
];

export function buildQuestions(template: Template): Question[] {
  return template.specs.map(([type, label, extra]) =>
    newQuestion(type, label, typeof extra === "number" ? { scale: extra } : extra ? { options: extra } : {}),
  );
}
