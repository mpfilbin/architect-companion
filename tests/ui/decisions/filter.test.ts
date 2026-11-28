import { describe, expect, it } from "vitest";
import { filterAdrs } from "../../../src/ui/decisions/filter";
import { sampleAdr } from "../../support/fixtures";

const adrs = [
  sampleAdr({ id: "0001", fileName: "0001-a.md", title: "Use Kafka", status: "accepted", tags: ["events"] }),
  sampleAdr({ id: "0003", fileName: "0003-c.md", title: "Pick Postgres", status: "proposed" }),
  sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Drop Redis", status: "superseded" }),
];

describe("filterAdrs", () => {
  it("sorts by id, newest first", () => {
    expect(filterAdrs(adrs, "all", "").map((adr) => adr.id)).toEqual(["0003", "0002", "0001"]);
  });
  it("filters by status", () => {
    expect(filterAdrs(adrs, "accepted", "").map((adr) => adr.id)).toEqual(["0001"]);
  });
  it("searches title, id and tags case-insensitively", () => {
    expect(filterAdrs(adrs, "all", "POST").map((adr) => adr.id)).toEqual(["0003"]);
    expect(filterAdrs(adrs, "all", "0002").map((adr) => adr.id)).toEqual(["0002"]);
    expect(filterAdrs(adrs, "all", "Event").map((adr) => adr.id)).toEqual(["0001"]);
  });
});
