import devEngineLandscapeImg from "../../asstes/images/devengine_pos_landscape.png";
import devEngineLandscapeWhiteImg from "../../asstes/images/devengine_pos_landscape_white.png";
import devEnginePortraitImg from "../../asstes/images/devengine_pos_portrait.png";
import devEnginePortraitWhiteImg from "../../asstes/images/devengine_pos_portrait_white.png";
import logoLandscapeBlackImg from "../../asstes/images/logo_landscape_black.png";
import logoLandscapeWhiteImg from "../../asstes/images/logo_landscape_white.png";

export type AuthScreen = "login" | "forgot" | "loading" | "error" | "network" | "pending" | "disabled" | "unauthorized" | "setup";

export function AuthCard({ children }: { children: React.ReactNode }) {
  return <div className="w-full max-w-[460px] bg-[var(--background)] border border-[var(--border)] rounded-[28px] shadow-[0_24px_70px_rgba(15,23,42,0.12)] px-7 py-8 sm:px-10 sm:py-10">{children}</div>;
}
export function AuthBrand() {
  return (
    <div className="auth-brand-reveal mb-9 text-center">
      <DevEnginePortraitLogo tone="dark" className="mx-auto mb-5 w-[132px]" />
      <div className="text-[24px] font-bold tracking-[0.035em] text-[var(--foreground)]">DEVENGINE POS</div>
      <div className="mt-2 text-[15px] text-[var(--muted-foreground)]">The operating system for growing businesses.</div>
    </div>
  );
}

export type PublicPage = "about" | "blog" | "contact" | "support" | "pricing" | "privacy" | "terms" | "cookies" | "accessibility";
export type GuestAppConfig = { playStoreUrl: string; appStoreUrl: string; unavailableMessage: string };

export const publicPageContent: Record<PublicPage, { eyebrow: string; title: string; lead: string; summary: string; points: string[] }> = {
  about: { eyebrow: "About DevEngine POS", title: "Retail technology that powers independent businesses.", lead: "DevEngine POS is the connected operating system for ambitious retailers and multi-branch teams, created by DevEngine.", summary: "DevEngine POS brings the critical moments of a retail business into one secure platform: the sale at the counter, the product in the stockroom, and the decision behind the next move.", points: ["One platform for independent retail businesses", "Built around real operations, not busy dashboards", "Designed to grow from one store to many"] },
  blog: { eyebrow: "DevEngine POS insights", title: "Better retail thinking, one practical note at a time.", lead: "Guides, product updates and practical perspectives for businesses building healthier retail operations with DevEngine POS.", summary: "The DevEngine POS Journal shares playbooks for inventory discipline, customer service, sales performance and scalable business systems.", points: ["Retail operations playbooks", "DevEngine POS product releases", "Stories from growing businesses"] },
  contact: { eyebrow: "Contact DevEngine POS", title: "A helpful conversation starts here.", lead: "Talk with the DevEngine POS team about plans, your business workspace, customer-app add-ons or your next operational challenge.", summary: "For product, billing and account questions, reach the DevEngine POS support team. We will route your request to the right specialist.", points: ["Email: hello@devenginepos.com", "Support: support@devenginepos.com", "Dhaka, Bangladesh"] },
  pricing: { eyebrow: "Pricing", title: "A plan that meets your business where it is.", lead: "Start with one store, then add branches, people and advanced controls as your operation becomes more connected.", summary: "Starter, Growth and Scale plans are designed around practical retail capacity: locations, registers, team access and operational support.", points: ["14-day trial with no payment required", "Clear branch and team capacity", "Upgrade paths managed from your workspace"] },
  support: { eyebrow: "DevEngine POS support", title: "Help when your business needs it.", lead: "Find guidance for launching your workspace, managing a subscription and resolving operational questions.", summary: "DevEngine POS support keeps product guidance current for every subscribed business and its workspace members.", points: ["Business onboarding and workspace setup", "Subscription, billing and access help", "Sales, inventory and payment guidance"] },
  privacy: { eyebrow: "DevEngine POS privacy", title: "Privacy built into the platform.", lead: "We respect information entrusted to DevEngine POS and use it only to operate, support and improve the service for each independent business.", summary: "This policy explains how DevEngine POS collects, protects and processes platform information, while keeping each business workspace separated.", points: ["Clear data-use practices", "Tenant and role-based safeguards", "Privacy requests handled by DevEngine POS support"] },
  terms: { eyebrow: "DevEngine POS terms of service", title: "Clear terms for a dependable platform.", lead: "These terms explain the responsibilities that keep DevEngine POS useful, secure and fair for every subscribed business.", summary: "The final legal terms cover account ownership, subscriptions, accepted use, service availability and product updates.", points: ["Business account responsibilities", "Subscription and payment obligations", "Platform and support expectations"] },
  cookies: { eyebrow: "DevEngine POS cookie notice", title: "Simple choices about cookies.", lead: "Cookies help DevEngine POS keep the platform secure, remember preferences and understand product performance.", summary: "This notice explains the categories used across DevEngine POS public pages and business workspaces, plus how visitors can control optional cookies.", points: ["Essential security cookies", "Preference and performance choices", "No surprises in tracking"] },
  accessibility: { eyebrow: "DevEngine POS accessibility", title: "A platform designed for more people.", lead: "We aim to make DevEngine POS clear, usable and considerate across devices and assistive technologies.", summary: "Accessibility feedback and improvement requests can be sent directly to the DevEngine POS support team and tracked from the platform.", points: ["Keyboard and focus support", "Motion-reduction support", "A clear feedback path"] },
};

export function LandscapeLogo({ tone = "dark", size = "standard", className = "" }: { tone?: "dark" | "light"; size?: "hero" | "standard" | "footer" | "panel"; className?: string }) {
  if (size === "panel") return <div className={`flex h-[52px] w-[180px] items-center px-1 ${className}`}><DevEngineLogo tone={tone} className="w-[155px]" /></div>;
  const sizes = {
    hero: { frame: "h-[128px] w-full max-w-[520px] sm:h-[148px]", image: "w-[920px] -translate-x-[56%] sm:w-[1040px]" },
    standard: { frame: "h-[76px] w-[270px]", image: "w-[540px] -translate-x-[56%]" },
    footer: { frame: "h-[76px] w-[320px]", image: "w-[560px] -translate-x-[58%]" },
    panel: { frame: "h-[52px] w-[180px]", image: "w-[360px] -translate-x-[56%]" },
  }[size];
  return <div className={`relative shrink-0 overflow-hidden ${sizes.frame} ${className}`}><img src={tone === "light" ? logoLandscapeWhiteImg : logoLandscapeBlackImg} alt="Selim Electronics" className={`absolute left-1/2 top-1/2 max-w-none -translate-y-1/2 ${sizes.image}`} /></div>;
}

export function DevEngineLogo({ tone = "dark", sharpnessLoop = false, className = "" }: { tone?: "dark" | "light"; sharpnessLoop?: boolean; className?: string }) {
  const src = tone === "light" ? devEngineLandscapeWhiteImg : devEngineLandscapeImg;
  const img = <img src={src} alt="DevEngine POS" className={`h-auto w-[178px] object-contain ${sharpnessLoop ? "devengine-logo-sharpness" : ""} ${className}`} />;
  if (!sharpnessLoop) return img;
  return (
    <span className="devengine-logo-sharpness-wrap">
      {img}
      <span
        aria-hidden="true"
        className="devengine-logo-glint"
        style={{ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` }}
      />
    </span>
  );
}

export function DevEnginePortraitLogo({ tone = "dark", className = "" }: { tone?: "dark" | "light"; className?: string }) {
  return <img src={tone === "light" ? devEnginePortraitWhiteImg : devEnginePortraitImg} alt="DevEngine POS" className={`h-auto w-[124px] object-contain ${className}`} />;
}

export function DevEnginePosWordmark({ tone = "dark", sharpnessLoop = true }: { tone?: "dark" | "light"; sharpnessLoop?: boolean }) {
  return <div className="flex items-center" aria-label="DevEngine POS"><DevEngineLogo tone={tone} sharpnessLoop={sharpnessLoop} className="w-[190px]" /></div>;
}

