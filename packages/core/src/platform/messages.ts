// What DevEngine writes to a person about their application, sign-in or closed shop. Texts can be changed in
// Super Admin → Settings → Templates. Messages about bills are in ./billing.ts.

export const PEOPLE_TEMPLATES = ["app_received", "app_docs", "app_approved", "app_rejected", "signin_reset", "deletion_planned"] as const;
export type PeopleTemplateId = (typeof PEOPLE_TEMPLATES)[number];
export type PeopleTemplate = { id: PeopleTemplateId; en: string; bn: string };
export const PEOPLE_TEMPLATE_INFO: Record<PeopleTemplateId, { name: string; when: string; subject: string; subjectBn: string }> = {
  app_received: { name: "Application received", when: "When a shop applies", subject: "We have your application", subjectBn: "আপনার আবেদন পেয়েছি" },
  app_docs: { name: "Documents needed", when: "When you ask for documents", subject: "We need a little more from you", subjectBn: "আরও কিছু তথ্য দরকার" },
  app_approved: { name: "Application approved", when: "When you approve a shop", subject: "Your shop is ready", subjectBn: "আপনার দোকান প্রস্তুত" },
  app_rejected: { name: "Application not approved", when: "When you reject a shop", subject: "Your application was not approved", subjectBn: "আপনার আবেদন অনুমোদিত হয়নি" },
  signin_reset: { name: "Sign-in reset", when: "When you reset somebody's sign-in", subject: "Choose a new password", subjectBn: "নতুন পাসওয়ার্ড দিন" },
  deletion_planned: { name: "Deletion planned", when: "When you plan to delete a closed shop", subject: "Your shop's data will be deleted", subjectBn: "আপনার দোকানের তথ্য মুছে ফেলা হবে" },
};
export const DEFAULT_PEOPLE_TEMPLATES: PeopleTemplate[] = [
  { id: "app_received", en: "{owner}, we have your application for {shop}. We'll check it and write to you.", bn: "{owner}, {shop}-এর আবেদন পেয়েছি। যাচাই করে আপনাকে জানাব।" },
  { id: "app_docs", en: "{shop}: we need a little more to finish your application. {message}", bn: "{shop}: আবেদন শেষ করতে আরও কিছু দরকার। {message}" },
  { id: "app_approved", en: "{owner}, {shop} is approved. Open your shop and start selling.", bn: "{owner}, {shop} অনুমোদিত হয়েছে। দোকান খুলে বিক্রি শুরু করুন।" },
  { id: "app_rejected", en: "{shop}: your application was not approved. {message}", bn: "{shop}: আপনার আবেদন অনুমোদিত হয়নি। {message}" },
  { id: "signin_reset", en: "{owner}, DevEngine reset your sign-in to {shop}. Choose a new password with “Forgot password?”.", bn: "{owner}, {shop}-এ আপনার সাইন-ইন রিসেট করা হয়েছে। “পাসওয়ার্ড ভুলে গেছেন?” থেকে নতুন পাসওয়ার্ড দিন।" },
  { id: "deletion_planned", en: "{shop} is closed and all its data will be deleted on {date}. Write to us before then if you want a copy.", bn: "{shop} বন্ধ আছে, {date} তারিখে সব তথ্য মুছে ফেলা হবে। কপি চাইলে তার আগে আমাদের লিখুন।" },
];
export type PeopleVars = { owner: string; shop: string; message?: string; date?: string };
/** Fills {owner}, {shop}, {message} and {date}. The link is added after the text. */
export const fillPeople = (text: string, v: PeopleVars): string =>
  text.replace(/\{(owner|shop|message|date)\}/g, (_, k: keyof PeopleVars) => v[k] ?? "").replace(/\s+/g, " ").trim();
