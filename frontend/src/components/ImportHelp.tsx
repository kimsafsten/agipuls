// Where the template is served from (frontend/public). Its header row has to match
// EntriesController.RequiredColumns; a backend test imports the file to keep them in step.
export const IMPORT_TEMPLATE_PATH = "/anmalningsmall.xlsx";
export const IMPORT_TEMPLATE_FILE_NAME = "anmalningsmall.xlsx";

// The headers are written exactly as the import expects them to be on the first row.
const COLUMNS = [
  { name: "Förarens förnamn", help: "Förarens förnamn." },
  { name: "Förarens efternamn", help: "Förarens efternamn." },
  { name: "Epost", help: "Förarens e-postadress." },
  { name: "Hundens tilltalsnamn", help: "Hundens namn." },
  { name: "Hundens ras (valfri)", help: "Rasen. Kolumnen måste finnas, men cellen kan lämnas tom." },
  {
    name: "Född",
    help: "Hundens födelsedatum, till exempel 2021-05-03 eller 03.05.2021. Bara årtalet (2021) går också.",
  },
  { name: "Hundens storlek", help: "XS, S, M, L eller XL." },
  {
    name: "Klasser",
    help: "Klassens nivå och typ utan storlek, till exempel Hoppklass A. Flera klasser skiljs med komma: Hoppklass A, Agilityklass B. En klass med eget namn skrivs med det namnet, till exempel Veteran A.",
  },
];

export default function ImportHelp() {
  return (
    <details className="mb-6 max-w-3xl rounded border border-gray-300 px-4 py-2 text-sm">
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-purple">Så fungerar importen</summary>

      <div className="pb-2">
        <p>
          Ladda ner mallen, fyll i en rad per hund och välj sedan filen med knappen &quot;Importera från Excel&quot;.
        </p>

        <ul className="mt-3 list-disc pl-5">
          <li>Rubrikerna ska stå på första raden med innehåll i filens första blad. Ordningen spelar ingen roll, och extra kolumner hoppas över.</li>
          <li>Klasserna måste redan finnas i tävlingen. Storleken kommer från kolumnen &quot;Hundens storlek&quot;.</li>
          <li>Filen ska vara en .xlsx-fil på högst 1 MB med högst 2 000 rader.</li>
          <li>En rad som inte går att importera hoppas över. Efteråt visas vilka rader det gällde och varför.</li>
        </ul>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Kolumnerna som filen ska ha</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-1 pr-4 font-medium">
                  Rubrik
                </th>
                <th scope="col" className="py-1 font-medium">
                  Skriv så här
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {COLUMNS.map((column) => (
                <tr key={column.name}>
                  <th scope="row" className="py-1 pr-4 align-top font-medium whitespace-nowrap">
                    {column.name}
                  </th>
                  <td className="py-1 text-gray-700">{column.help}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
