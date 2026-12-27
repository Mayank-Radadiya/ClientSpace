import { PLAN_LIMITS } from "@/config/plans";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Comparison } from "@/components/landing/Comparison";
import { ClientActions } from "@/components/landing/ClientActions";
import { FaqSection } from "@/components/landing/FaqSection";
import { Pricing } from "@/components/landing/Pricing";
import { FinalCta } from "@/components/landing/FinalCta";

export default function MarketingPage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <Comparison />
      <ClientActions />
      <Pricing plans={PLAN_LIMITS} />
      <FaqSection />
      <FinalCta />
    </>
  );
}
