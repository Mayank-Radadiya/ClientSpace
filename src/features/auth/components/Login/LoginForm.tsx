"use client";

import AuthCard from "../AuthCard";
import LoginFormFields from "./LoginFormFields";

export function LoginForm() {
  return (
    <div className="relative z-10 w-full">
      {/* AuthCard owns the card entrance animation */}
      <AuthCard formType="login">
        {/* Login form inputs and submission logic */}
        <LoginFormFields />
      </AuthCard>
    </div>
  );
}
