import type { Metadata } from "next";
import { ContractTemplatesClient } from "@/features/contract-templates/components/ContractTemplatesClient";

export const metadata: Metadata = {
  title: "Contract templates | ClientSpace",
};

export default function ContractTemplatesPage() {
  return <ContractTemplatesClient />;
}
