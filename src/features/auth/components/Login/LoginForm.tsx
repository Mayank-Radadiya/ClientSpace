"use client";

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
    <AuthCard formType="login" footerUrl={signupUrl}>
      <LoginFormFields returnPath={returnPath} recoveryUrl={recoveryUrl} />
    </AuthCard>
  );
}
