"use client";

import { motion } from "motion/react";
import AuthCard from "../AuthCard";
import LoginFormFields from "./LoginFormFields";

export function LoginForm({
  returnPath,
  recoveryUrl,
  signupUrl,
}: {
  returnPath: string;
  recoveryUrl: string;
  signupUrl?: string;
}) {
  return (
    <div className="w-full">
      {/* Animated container for smooth entry */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.1, ease: "easeOut" }}
        className="relative z-10 w-full"
      >
        {/* AuthCard switches UI copy and links for login */}
        <AuthCard formType="login" footerUrl={signupUrl}>
          {/* Login form inputs and submission logic */}
          <LoginFormFields returnPath={returnPath} recoveryUrl={recoveryUrl} />
        </AuthCard>
      </motion.div>
    </div>
  );
}
