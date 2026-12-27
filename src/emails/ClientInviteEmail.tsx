import { Body, Container, Head, Html, Text } from "@react-email/components";

type ClientInviteEmailProps = {
  contactName: string;
  companyName: string;
  inviterName: string;
  inviteUrl: string;
  physicalAddress: string;
};

/** Keep the visible copy and single destination consistent across both MIME parts. */
export function clientInviteMessage({
  contactName,
  companyName,
  inviterName,
  inviteUrl,
  physicalAddress,
}: ClientInviteEmailProps) {
  const greeting = `Hi ${contactName},`;
  const invitation = `${inviterName} invited you to the client portal for ${companyName} on ClientSpace.`;
  const action = "Accept your invitation";
  const expiry =
    "This link expires in 72 hours. If you weren’t expecting this invitation, you can ignore this email.";

  return {
    subject: `Client portal invitation from ${inviterName.replace(/[\r\n]+/g, " ")}`,
    text: [
      greeting,
      invitation,
      `${action}\n${inviteUrl}`,
      expiry,
      `ClientSpace\n${physicalAddress}`,
    ].join("\n\n"),
    react: (
      <Html lang="en">
        <Head />
        <Body style={{ fontFamily: "Arial, sans-serif", margin: 0 }}>
          <Container style={{ padding: "16px", overflowWrap: "anywhere" }}>
            <Text>{greeting}</Text>
            <Text>{invitation}</Text>
            <Text>
              <a href={inviteUrl}>{action}</a>
            </Text>
            <Text>{expiry}</Text>
            <Text>
              ClientSpace
              <br />
              {physicalAddress}
            </Text>
          </Container>
        </Body>
      </Html>
    ),
  };
}
