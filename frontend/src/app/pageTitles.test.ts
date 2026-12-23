import { describe, expect, it } from "vitest";
import { metadata as competitions } from "./(public)/competitions/page";
import { metadata as results } from "./(public)/results/page";
import { metadata as admin } from "./admin/layout";
import { metadata as secretary } from "./secretary/layout";
import { metadata as privacy } from "./(public)/integritet/page";
import { metadata as notFound } from "./not-found";
import LoginLayout, { metadata as loginLayout } from "./(public)/login/layout";
import RegisterLayout, { metadata as registerLayout } from "./(public)/register/layout";
import ForgotPasswordLayout, { metadata as forgotPasswordLayout } from "./(public)/forgot-password/layout";
import ResetPasswordLayout, { metadata as resetPasswordLayout } from "./(public)/reset-password/layout";
import CompetitionLayout, { metadata as competitionLayout } from "./(public)/competitions/[id]/layout";
import StartListLayout, { metadata as startListLayout } from "./(public)/competitions/[id]/classes/[classId]/layout";
import CompetitionResultsLayout, { metadata as competitionResultsLayout } from "./(public)/competitions/[id]/results/layout";
import ClassResultsLayout, { metadata as classResultsLayout } from "./(public)/competitions/[id]/results/[classId]/layout";
import SettingsLayout, { metadata as settingsLayout } from "./admin/settings/layout";
import NewCompetitionLayout, { metadata as newCompetitionLayout } from "./admin/competitions/new/layout";
import EditCompetitionLayout, { metadata as editCompetitionLayout } from "./admin/competitions/[id]/layout";
import EntriesLayout, { metadata as entriesLayout } from "./admin/competitions/[id]/entries/layout";
import PrintLayout, { metadata as printLayout } from "./admin/competitions/[id]/print/layout";
import CorrectResultsLayout, { metadata as correctResultsLayout } from "./admin/competitions/[id]/results/[classId]/layout";
import SecretaryClassLayout, { metadata as secretaryClassLayout } from "./secretary/[classId]/layout";

const layouts = [
  [LoginLayout, loginLayout],
  [RegisterLayout, registerLayout],
  [ForgotPasswordLayout, forgotPasswordLayout],
  [ResetPasswordLayout, resetPasswordLayout],
  [CompetitionLayout, competitionLayout],
  [StartListLayout, startListLayout],
  [CompetitionResultsLayout, competitionResultsLayout],
  [ClassResultsLayout, classResultsLayout],
  [SettingsLayout, settingsLayout],
  [NewCompetitionLayout, newCompetitionLayout],
  [EditCompetitionLayout, editCompetitionLayout],
  [EntriesLayout, entriesLayout],
  [PrintLayout, printLayout],
  [CorrectResultsLayout, correctResultsLayout],
  [SecretaryClassLayout, secretaryClassLayout],
] as const;

describe("page titles", () => {
  it("gives each page a title of its own, ending in the name of the site", () => {
    const titles = [competitions, results, admin, secretary, privacy, notFound, ...layouts.map(([, metadata]) => metadata)].map(
      (metadata) => metadata.title as string,
    );

    expect(new Set(titles).size).toBe(titles.length);
    for (const title of titles) expect(title).toMatch(/.+ · AgiPuls$/);
  });

  it("titles the competition page Klasser, since it lists the classes with their start lists and results", () => {
    expect(competitionLayout.title).toBe("Klasser · AgiPuls");
  });

  it("shows the page as it is inside the layouts that only name it", () => {
    for (const [Layout] of layouts) expect(Layout({ children: "page" })).toBe("page");
  });
});
