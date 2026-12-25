"use client";

import AuthCard from "../AuthCard";
import SignUpFormFields from "./SignUpFormFields";

export function SignupForm() {
  return (
    <div className="relative z-10 w-full">
      {/* AuthCard owns the card entrance animation */}
      <AuthCard formType="sign-up">
        {/* Sign-up form inputs and submission logic */}
        <SignUpFormFields />
      </AuthCard>
    </div>
  );
}
