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
});
