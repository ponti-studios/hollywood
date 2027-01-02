import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getSource } from "../registry.js";
import { WgaAdapter } from "./wga.js";
import type { DbRow } from "../../db/index.js";

function textRecord(fixture: string, writerName: string): DbRow {
  return {
    id: fixture,
    payload_type: "browser_text",
    content_path: fileURLToPath(new URL(`./__fixtures__/wga/${fixture}`, import.meta.url)),
    metadata_json: JSON.stringify({ writer_id: fixture, writer_name: writerName }),
  } as unknown as DbRow;
}

describe("WgaAdapter", () => {
  const adapter = new WgaAdapter(getSource("wga"));

  it("turns summary and table sections into titles and credits", async () => {
    const bundle = await adapter.normalizeRawRecords("run1", [textRecord("ben_montanio.txt", "Ben Montanio")]);

    const titles = bundle.entities.filter((e) => e.entityType === "title");
    const babyDaddy = titles.find((e) => e.name === "Baby Daddy");
    expect(JSON.parse(babyDaddy!.metadataJson).category).toBe("Series");
    expect(bundle.credits.find((c) => c.titleEntityId === babyDaddy!.entityId)).toMatchObject({
      role: "writer_credit_summary",
      billing: 13,
    });

    const afterShock = titles.find((e) => e.name === "After Shock");
    const roles = bundle.credits.filter((c) => c.titleEntityId === afterShock!.entityId).map((c) => c.role);
    // The teleplay line on this project names other writers.
    expect(roles).toEqual(["story"]);
    expect(bundle.credits).toHaveLength(20);
  });

  it("reads a table-only profile", async () => {
    const bundle = await adapter.normalizeRawRecords("run1", [textRecord("benedict_fitzgerald_deceased.txt", "Benedict Fitzgerald (DECEASED)")]);

    expect(bundle.credits.map((c) => c.role)).toEqual(["teleplay", "teleplay", "written"]);
  });

  it("reads films and 'Writers :' rows, keeping only the writer's own role", async () => {
    const bundle = await adapter.normalizeRawRecords("run1", [textRecord("aaron_matthew_lee.txt", "Aaron Matthew Lee")]);

    const rolesOn = (title: string) => {
      const entity = bundle.entities.find((e) => e.entityType === "title" && e.name === title);
      return bundle.credits.filter((c) => c.titleEntityId === entity?.entityId).map((c) => c.role);
    };
    expect(rolesOn("Scary Movie")).toEqual(["additional_material"]);
    expect(rolesOn("The Comedy Central Roast of Bob Saget")).toEqual(["written"]);
    expect(rolesOn("Comedy Central Roast of David Hasselhoff")).toEqual(["additional_material"]);
    expect(rolesOn("TV's Greatest Moments 2003")).toEqual(["special_material"]);
    // 9 series summaries, 12 table rows, 1 film.
    expect(bundle.credits).toHaveLength(22);
  });

  it("records representation with the agency, address and phone", async () => {
    const bundle = await adapter.normalizeRawRecords("run1", [
      textRecord("aaron_matthew_lee.txt", "Aaron Matthew Lee"),
      textRecord("ben_montanio.txt", "Ben Montanio"),
      textRecord("benedict_fitzgerald_deceased.txt", "Benedict Fitzgerald (DECEASED)"),
    ]);

    expect(bundle.representations).toHaveLength(2);
    const [agency, manager] = bundle.representations;
    const byId = (id?: string) => bundle.entities.find((e) => e.entityId === id)!;
    expect(byId(agency!.repEntityId).name).toBe("Blake Fronstin");
    expect(byId(agency!.repCompanyEntityId)).toMatchObject({ name: "WME Entertainment" });
    expect(JSON.parse(byId(agency!.repCompanyEntityId).metadataJson)).toEqual({
      company_type: "agency",
      address: "9601 Wilshire Blvd Fl 3, Beverly Hills, CA, 90210-5219",
    });
    expect(agency).toMatchObject({ repType: "agency", title: "Agency", phone: "(310)285-9000" });

    expect(byId(manager!.repEntityId).name).toBe("Steve Simons");
    expect(byId(manager!.repCompanyEntityId).name).toBe("Shuman Company, The");
    expect(manager).toMatchObject({ repType: "manager", phone: "(310)841-4344" });
  });

  it("reads a company-only agency entry and a law firm", async () => {
    const text = [
      "Some Writer",
      "Representation",
      "Agency",
      "\tCreative Artists Agency, LLC",
      "\t2000 Avenue of the Stars",
      "Los Angeles, CA, 90067-4700",
      "\t",
      "(424)288-2000",
      "Law Firm",
      "\tYorn Levine Barnes",
      "Gregg Gellman",
      "\t1999 Avenue of the Stars Fl 4",
      "Los Angeles, CA, 90067-6022",
      "\t",
      "(310)319-3900",
      "Feature Writing Credits",
    ].join("\n");
    const { parseWgaRepresentation } = await import("./wga-representation.js");
    expect(parseWgaRepresentation(text)).toEqual([
      { label: "Agency", company: "Creative Artists Agency, LLC", name: null, address: "2000 Avenue of the Stars, Los Angeles, CA, 90067-4700", phone: "(424)288-2000" },
      { label: "Law Firm", company: "Yorn Levine Barnes", name: "Gregg Gellman", address: "1999 Avenue of the Stars Fl 4, Los Angeles, CA, 90067-6022", phone: "(310)319-3900" },
    ]);
  });
});
