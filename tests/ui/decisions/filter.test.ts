import { describe, expect, it } from "vitest";
import { filterAdrs } from "../../../src/ui/decisions/filter";
import { sampleAdr } from "../../support/fixtures";

const adrs = () => [
  sampleAdr({ id: "0001", fileName: "0001-a.md", title: "Use Kafka", status: "accepted", tags: ["events"] }),
  sampleAdr({ id: "0003", fileName: "0003-c.md", title: "Pick Postgres", status: "proposed" }),
  sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Drop Redis", status: "superseded" }),
];
const idsFor = (status: Parameters<typeof filterAdrs>[1], query: string) => filterAdrs(adrs(), status, query).map((adr) => adr.id);

describe("Filtering decisions", () => {
  describe("when no filter is set", () => {
    it("sorts by id, newest first", () => {
      expect(idsFor("all", "")).toEqual(["0003", "0002", "0001"]);
    });
  });

  describe("when filtering by status", () => {
    it("keeps only that status", () => {
      expect(idsFor("accepted", "")).toEqual(["0001"]);
    });
  });

  describe("when searching", () => {
    it.each([
      ["POST", "title, ignoring case", ["0003"]],
      ["0002", "id", ["0002"]],
      ["Event", "tags, ignoring case", ["0001"]],
    ])("matches %s by %s", (query, _field, expected) => {
      expect(idsFor("all", query)).toEqual(expected);
    });
  });
});
