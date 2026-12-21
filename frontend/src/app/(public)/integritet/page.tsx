import type { Metadata } from "next";

export const metadata: Metadata = { title: "Integritet · AgiPuls" };

// What this page says must match what the system does: see docs/personal-data.md. The ten days
// are HandlerAnonymizer.RetentionDays in the backend.
const CONTACT_EMAIL = "agility4evigt@gmail.com";

const linkStyle = "text-purple underline";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 space-y-3">
      <h2 className="font-heading text-xl font-bold text-navy">{title}</h2>
      {children}
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-heading text-3xl font-extrabold text-navy">Integritet och personuppgifter</h1>
      <p className="mt-2 text-sm text-gray-600">Senast uppdaterad 21 december 2026.</p>

      <Section title="Vem ansvarar för dina uppgifter?">
        <p>
          Arrangören av tävlingen ansvarar för uppgifterna om dig som tävlar. Arrangörens e-postadress står på
          tävlingens sida. AgiPuls drivs av Kim Säfsten, som behandlar uppgifterna åt arrangören.
        </p>
        <p>För arrangörers och sekreterares konton ansvarar Kim Säfsten.</p>
        <p>
          Kontakt:{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkStyle}>
            {CONTACT_EMAIL}
          </a>
        </p>
      </Section>

      <Section title="Vilka uppgifter sparas?">
        <ul className="list-disc space-y-1 pl-6">
          <li>Förarens namn och e-postadress.</li>
          <li>Hundens namn, ras och födelsedatum.</li>
          <li>Vilka klasser ekipaget är anmält till, startnummer och resultat.</li>
          <li>Domarens namn.</li>
          <li>
            För arrangörer och sekreterare: namn eller användarnamn, arrangörens e-postadress och lösenordet, som bara
            sparas som en kontrollsumma och inte går att läsa.
          </li>
        </ul>
        <p>
          Uppgifterna om dig som tävlar läggs in av arrangören utifrån din anmälan. Utan dem går det inte att anmäla
          sig.
        </p>
      </Section>

      <Section title="Varför, och med vilken rätt?">
        <ul className="list-disc space-y-1 pl-6">
          <li>För att hantera din anmälan och genomföra tävlingen (avtalet med arrangören).</li>
          <li>
            För att publicera startlistor och resultat, så att deltagare och publik kan följa tävlingen (arrangörens
            berättigade intresse).
          </li>
          <li>För att arrangörer och sekreterare ska kunna logga in (avtal).</li>
        </ul>
      </Section>

      <Section title="Vem kan se uppgifterna?">
        <p>
          Alla kan se förarens namn, hundens namn och ras, startnummer, resultat, domarens namn och arrangörens
          e-postadress. Din e-postadress och hundens födelsedatum visas bara för arrangören. Den som driver AgiPuls kan
          komma åt alla uppgifter för att sköta systemet.
        </p>
        <p>
          Databasen finns hos Neon i Frankfurt. Neon ägs av ett amerikanskt företag, och om uppgifter skulle föras över
          utanför EU skyddas de av EU:s standardavtalsklausuler. AgiPuls körs på en hyrd server, där säkerhetskopior av
          databasen sparas.
        </p>
      </Section>

      <Section title="Hur länge sparas de?">
        <p>
          <strong>10 dagar efter tävlingen</strong> ersätts förarens namn med initialer, till exempel ”A.A.”, och
          e-postadressen raderas. Säkerhetskopior kan innehålla namnet och e-postadressen i ungefär en månad till.
        </p>
        <p>
          Initialer, hundens namn, ras, födelsedatum och resultat sparas för att resultatlistorna ska vara kompletta.
          Med hundens namn kan det fortfarande gå att känna igen dig.
        </p>
        <p>
          Domarens namn och arrangörens e-postadress sparas tillsammans med tävlingen. Konton sparas så länge de
          används.
        </p>
        <p>
          Det här gäller uppgifterna i AgiPuls. Arrangörens egna anmälningsformulär, listor och utskrifter ansvarar
          arrangören för.
        </p>
      </Section>

      <Section title="Dina rättigheter">
        <p>
          Du kan begära att få veta vilka uppgifter som finns om dig och få en kopia av dem, få fel rättade, få
          uppgifter raderade, begränsa hur de används, få ut dem för att flytta dem och invända mot att ditt namn
          publiceras. Du behöver inte vänta i 10 dagar för att få visas med initialer.
        </p>
        <p>
          Kontakta arrangören eller skriv till adressen ovan. Du får svar inom en månad. Är du inte nöjd kan du klaga
          hos{" "}
          <a href="https://www.imy.se" className={linkStyle}>
            Integritetsskyddsmyndigheten (IMY)
          </a>
          .
        </p>
        <p>Har du skyddade personuppgifter? Be arrangören att anmäla dig med ett annat namn.</p>
      </Section>

      <Section title="Kakor och loggar">
        <p>
          AgiPuls använder inga kakor och spårar inte besökare. När arrangörer och sekreterare loggar in sparas
          inloggningen i webbläsarens lokala lagring. Vid inloggning och registrering används IP-adressen tillfälligt
          för att begränsa antalet försök.
        </p>
      </Section>
    </div>
  );
}
