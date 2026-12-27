"use client";

import AuthCard from "../AuthCard";
import SignUpFormFields from "./SignUpFormFields";

export function SignupForm() {
  return (
    <AuthCard formType="sign-up">
      <SignUpFormFields />
    </AuthCard>
  );
}
