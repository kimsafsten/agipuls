import type { Metadata } from "next";

export const metadata: Metadata = { title: "Guide · AgiPuls" };

// The button and field names below are the ones on screen, so that the guide can be followed by
// looking for them. Change them here when the text in the app changes.
const linkStyle = "text-purple underline";

function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    // The admin's part starts on a new sheet, so that each part fits one paper to keep at the table.
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="mt-10 scroll-mt-4 print:mt-0 print:break-inside-avoid print:break-before-page first-of-type:print:break-before-auto"
    >
      <h2 id={`${id}-title`} className="font-heading text-2xl font-extrabold text-navy print:text-xl">
        {title}
      </h2>
      <ol className="mt-4 space-y-4 print:space-y-2 print:text-sm">{children}</ol>
    </section>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="ml-5 list-decimal pl-1 marker:font-bold marker:text-navy">
      <h3 className="font-bold text-navy">{title}</h3>
      <div className="mt-1 space-y-1">{children}</div>
    </li>
  );
}

function Name({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold">{children}</strong>;
}

export default function GuidePage() {
  return (
    <div>
      <h1 className="font-heading text-3xl font-extrabold text-navy print:text-2xl">Guide till AgiPuls</h1>
      <p className="mt-2 text-gray-700 print:text-sm">
        Namn på knappar och fält står i <Name>fetstil</Name> så att du kan leta efter dem på skärmen.
      </p>
      <p className="mt-2 text-sm text-gray-600 print:hidden">
        Gå direkt till{" "}
        <a href="#sekreterare" className={linkStyle}>
          sekreteraren
        </a>{" "}
        eller{" "}
        <a href="#administrator" className={linkStyle}>
          administratören
        </a>
        . Guiden går att skriva ut, och varje del får en egen sida.
      </p>

      <Part id="sekreterare" title="Sekreteraren: poängsätt en klass">
        <Step title="Välj klass">
          <p>
            Logga in med sekreterarkontot du fått av administratören. Under <Name>Välj tävling</Name> väljer du
            tävlingen och sedan klassen. Är klassen inte startbar säger sidan att administratören först måste
            publicera startlistan.
          </p>
        </Step>
        <Step title="Starta klassen">
          <p>
            Fyll i <Name>Banlängd (meter)</Name> och <Name>Referenstid (sekunder)</Name>, tryck <Name>Starta klassen</Name>{" "}
            och bekräfta med <Name>Ja, starta klassen</Name>. Referenstiden du skriver in nu är preliminär.
          </p>
        </Step>
        <Step title="Poängsätt varje ekipage">
          <p>
            Välj ekipaget i listan, eller tryck <Name>Nästa</Name>. Ställ in <Name>Vägringar</Name> och{" "}
            <Name>5-fel</Name> med plus och minus, skriv <Name>Tid (sekunder)</Name> och tryck <Name>Spara tid</Name>.
            Allt sparas direkt, det finns ingen spara-knapp för hela klassen.
          </p>
          <p>
            Tar klassen ingen tid trycker du <Name>Markera som klar</Name> i stället. <Name>Disk</Name> diskvalificerar
            ekipaget, och för många vägringar gör det av sig själv. Kom hunden inte till start, tryck{" "}
            <Name>Markera ej ankommen</Name>.
          </p>
        </Step>
        <Step title="Fastställ referenstiden">
          <p>
            När 5 hundar har gått i mål visas <Name>5 hundar har gått i mål. Fastställ referenstiden.</Name> Tryck{" "}
            <Name>Fastställ referenstid</Name> och bekräfta med <Name>Ja, fastställ</Name>. Behöver tiden ändras gör du
            det först, med <Name>Ändra referenstid</Name>. En fastställd tid går inte att ångra. Tiden fastställs
            senast när du avslutar klassen, och tidsfelen räknas om när den ändras. Gäller inte klasser där
            regelsetet inte använder referenstid.
          </p>
        </Step>
        <Step title="Rätta ett misstag">
          <p>
            Minska räknaren med minus. <Name>Ta bort disk</Name> och <Name>Ångra klar</Name> tar tillbaka det du
            tryckte. Visas <Name>Ingen anslutning</Name> är ändringen inte bekräftad: titta på antalet innan du trycker
            igen.
          </p>
        </Step>
        <Step title="En enhet i taget">
          <p>
            Bara en enhet kan ändra en klass åt gången. Öppnar du klassen på en annan enhet får du frågan{" "}
            <Name>Ja, ta över</Name>, och den första enheten kan då inte längre ändra något.
            Lämnar du klassen släpps den så att en annan enhet kan ta över. Guiden i menyn öppnas i en ny flik, så att
            klassen ligger kvar.
          </p>
        </Step>
        <Step title="Avsluta klassen">
          <p>
            När alla är klara trycker du <Name>Avsluta klassen</Name> och bekräftar med{" "}
            <Name>Ja, avsluta klassen</Name>. Är referenstiden inte fastställd än fastställs den samtidigt, och
            dialogen visar vilken tid det blir: är den fel, tryck <Name>Avbryt</Name> och ändra den först. Knappen visar hur många ekipage som saknar resultat. Alla måste ha ett
            resultat, vara diskvalificerade eller markerade som ej ankomna. Resultaten låses och det går inte att ångra. Hittar du
            ett fel efteråt får administratören rätta det.
          </p>
        </Step>
      </Part>

      <Part id="administrator" title="Administratören: förbered och leda tävlingen">
        <Step title="Skapa konto och tävling">
          <p>
            Klubben skapar ett konto via länken på inloggningssidan, <Name>Skapa konto för din förening</Name>. Det kräver en inbjudningskod från
            den som driver AgiPuls. Under <Name>Tävlingar</Name> väljer du <Name>Ny tävling</Name> och sparar med{" "}
            <Name>Skapa</Name>.
          </p>
        </Step>
        <Step title="Skapa klasser">
          <p>
            Tryck <Name>+ Ny klass</Name>, välj <Name>Typ</Name>, <Name>Nivå</Name> och <Name>Regelset</Name>, och
            ange eventuellt <Name>Domare</Name>. <Name>Skapa klass</Name> lägger till alla fem storlekar, XS till XL,
            på en gång. Storlekar utan ekipage kan tas bort.
          </p>
        </Step>
        <Step title="Lägg in anmälningar">
          <p>
            Under <Name>Anmälningar</Name> väljer du <Name>Importera från Excel</Name>. Utgå från{" "}
            <a href="/anmalningsmall.xlsx" className={linkStyle}>
              mallen
            </a>
            , klasserna måste redan finnas, och rader som inte går att importera visas efteråt med skälet. Enstaka
            anmälningar läggs till med <Name>+ Lägg till anmälan</Name>. <Name>Stryk</Name> tar bort ett ekipage ur
            tävlingen men sparar anmälan så att avgiften kan betalas tillbaka. Det går att ångra.
          </p>
        </Step>
        <Step title="Lotta och publicera startlistan">
          <p>
            Tryck <Name>Lotta startordning</Name> per klass och storlek. Lottningen går bara att göra en gång, så vänta
            tills anmälningarna är inne, och ekipage som anmäls efteråt hamnar sist. Lottningen ger startnumren. Ändra
            ordningen om du behöver, välj pris och rosett (ett antal eller avböj) och tryck{" "}
            <Name>Publicera startlista</Name>. Först då kan sekreteraren starta klassen.
          </p>
        </Step>
        <Step title="Skriv ut listor">
          <p>
            Under <Name>Skriv ut listor →</Name> kryssar du i <Name>Startlistor</Name>, <Name>Sekretariatslistor</Name>{" "}
            eller <Name>Resultatlistor</Name> och väljer klasser. Resultatlistor går att välja när en klass är avslutad.
          </p>
        </Step>
        <Step title="Sekreterarkonton">
          <p>
            Under <Name>Sekreterarkonton</Name> skapar du konton för dem som ska poängsätta, med användarnamn och
            lösenord. Där kan du också byta lösenord.
          </p>
        </Step>
        <Step title="Rätta efter att klassen är avslutad">
          <p>
            Vid klassen på tävlingens sida finns <Name>Rätta resultat</Name>. Bara administratören kan ändra en
            avslutad klass.
          </p>
        </Step>
      </Part>
    </div>
  );
}
