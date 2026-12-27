import { PLAN_LIMITS } from "@/config/plans";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Comparison } from "@/components/landing/Comparison";
import { FeatureShowcase } from "@/components/landing/FeatureShowcase";
import { FaqSection } from "@/components/landing/FaqSection";
import { Pricing } from "@/components/landing/Pricing";
import { FinalCta } from "@/components/landing/FinalCta";

export default function MarketingPage() {
  return (
    <>
      <Hero />
      <FeatureShowcase />
      <HowItWorks />
      <Comparison />
      <Pricing plans={PLAN_LIMITS} />
      <FaqSection />
      <FinalCta />
    </>
  );
}
