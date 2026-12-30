import { LegalImprint, LegalPage } from "@/components/legal";
import { LegalMarkdown } from "@/components/legal-markdown";
import { PRICE_TERMS_DATES } from "@/content/legal/meta";
import { BILLING_BODY, BILLING_TITLE } from "@/content/legal/faturalandirma";

/** Künye (adres, vergi bilgisi) Şirket ayarları'ndan her istekte okunur. */
export const dynamic = "force-dynamic";
export const metadata = { title: BILLING_TITLE, alternates: { canonical: "/faturalandirma-politikasi" } };

export default function Billing() {
  return (
    <LegalPage title={BILLING_TITLE} imprint={<LegalImprint dates={PRICE_TERMS_DATES} />}>
      <LegalMarkdown source={BILLING_BODY} />
    </LegalPage>
  );
}
