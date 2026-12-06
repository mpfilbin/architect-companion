# Full review 3: domain logic (v0.45.0, master)

**Scope.** I read every file in `src/domain/` except the storage-related ones (`preserve`, `normalize`, `collections`, `folders`, `encoding`, `errors`, `types`). That is `adm`, `adm-view`, `adr`, `architecture`, `gaps`, `catalog`, `change-requests`, `reviews`, `roadmap`, `requirements`, `risks`, `risk-rules`, `scoring`, `quality`, `principles`, `stakeholders`, `vision`, `traceability`, `health`, `checks`, `summary`, `report`, `links`, `notes`, `note-markdown`, `diagrams`, `sketches`, `slug`, `markdown`, `kroki-url`, `format/*`, `diagram-layout`, `sketch-layers` and `tldraw-colors`. I skimmed `normalize.ts`, `ProjectStore.ts` and a few `.svelte` callers to see how the domain functions are used. I did not read `stencils`, `excalidraw-shapes` or `excalidraw-library` in depth, because they are static drawing data.

**Ran.** `npx vitest run tests/domain` passes (39 files, 399 tests). I wrote throwaway scripts under the scratchpad (`.../scratchpad/r3/`, bundled with esbuild) to confirm each finding against the real code. They covered ADR parse and serialize round trips, `projectHealth` on a fixture, requirement qualification, slug and file-name generation, report output, and the diagram formatters on tricky sources. I also checked catalog integrity by script: ratings in 1-5, unique ids, tensions referencing real characteristics, and a blank starter for every syntax. All of that is sound.

**Assessment.** The domain layer is generally tidy and well tested. The risk matrix, scoring arithmetic, gap/roadmap rules, layer ordering and the diagram formatters on their own starter sources are correct. The real problems are concentrated in three places. (1) The ADR reader and writer (`adr.ts`) corrupts or mis-assigns data for inputs that real ADR files contain: fenced code with `##`, capitalised statuses, and non-`NNNN-` file names. (2) Several "health" and "traceability" rules are incomplete or inconsistent: unsorted severity, Governance references never checked, and "Referenced by" missing whole item kinds. (3) Date and slug helpers make locale-blind choices (UTC day, ASCII-only slugs). Nothing found throws on app-reachable input, because `normalize.ts` clamps enums before the domain sees them. The weak tests are `checks.test.ts` (one case), `summary.test.ts` (most counts unasserted) and `health.test.ts` (no ordering or tone test).

Counts: 3 Must fix, 9 Should fix, 9 Nits.

---

## Must fix

### 1. ADR sections split on `## ` inside fenced code, tearing the decision apart on save

**Where:** `src/domain/adr.ts:84-104` (`splitSections`), written back by `serializeAdr` at `adr.ts:157-173`.

**What:** `splitSections` treats every line starting `## ` as a new section heading, without tracking code fences. A Decision, Context or Alternatives body that contains a fenced Markdown or ADR template with a `##` line is cut in half. The first half stays in the section, the heading inside the fence becomes an extra section, and the rest (including the closing fence) lands in that extra section. `serializeAdr` then writes this structure back, so the file on disk is permanently rearranged and the fence is unbalanced.

**How it shows:** Parse this file:

```
## Decision

Use this layout:

```md
## Title
text
```

Then go.

## Consequences
ok
```

Result: `decision === "Use this layout:\n\n```md"` and `extraSections === [{heading:"Title", body:"text\n```\n\nThen go."}]`. After one `serializeAdr` and re-parse, the file has `## Decision` ending in an unclosed fence, and `## Title ... ``` Then go.` appended after `## Notes`. I ran this.

**Fix:** In `splitSections` track fence state (a line matching `^\s{0,3}(`{3,}|~{3,})` opens a fence; the matching closer, with at least as many characters, closes it) and only recognise headings outside fences. `note-markdown.ts` already has `FENCE`/`fenceCloser` that can be shared. Tests to add in `adr.test.ts`: (a) a body with a fenced `## x` stays in its section and round-trips byte for byte; (b) a `~~~` fence; (c) an unclosed fence runs to the end of the body.

### 2. A hand-written `status: Accepted` (or any case/unknown variant) is silently reset to `proposed` on save

**Where:** `src/domain/adr.ts:134-137` (parse), `adr.ts:158` (`serializeAdr`), `src/storage/ProjectStore.ts:371` (`saveAdr`).

**What:** `status` is matched case-sensitively against `["proposed","accepted","deprecated","superseded"]`. Anything else, including the very common `Accepted` from adr-tools and MADR, `Rejected`, `Approved`, or `accepted ` with trailing text, becomes `"proposed"`. Nothing is shown, and the next save writes `status: proposed` to the file, destroying the original value. The health rule `adrs-stale` then reports the decision as "proposed for over 30 days".

**How it shows:** `parseAdr("0003-x.md", "---\nstatus: Accepted\n---\n...")` gives `adr.status === "proposed"`; `status: rejected` also gives `"proposed"` (I ran both).

**Fix:** Normalise with `scalar(...).trim().toLowerCase()` before the membership test. For a value that still is not one of the four, keep the original text in `extraFrontmatter` (key `status`) and have `serializeAdr` write it back unchanged unless the user picked a status, or surface it through the `problem` return so the UI warns. Tests: `Accepted`, ` accepted `, `Rejected` (parsed to the right value or preserved), plus a round trip showing an unknown status is not rewritten as `proposed`.

### 3. ADR id falls back to the first four characters of the file name, so ids collide and `nextAdrId` jumps

**Where:** `src/domain/adr.ts:133` (`scalar(rawId) || fileName.slice(0, 4)`); duplicated at `ProjectStore.ts:371` (`id || fileName.slice(0, 4)`); consumed by `nextAdrId` at `adr.ts:175`.

**What:** An ADR file without an `id` in its frontmatter gets the first four characters of its file name as its id. That is right for `0001-title.md` and wrong for everything else.

**How it shows (all run):**
- `adr-001-use-postgres.md` and `adr-002-use-kafka.md` both get id `"adr-"`. Links from risks, requirements and quality items (`adrIds: ["adr-"]`) then point at both. `danglingLinks` never fires, `applySupersede` picks the first file, `referencesTo` lists both.
- `2026-01-05-use-x.md` gets id `"2026"`, and then `nextAdrId` returns `"2027"` because `parseInt("2026")` is 2026. log4brains-style `20240105-title.md` files get id `"2024"`, so the next new decision is numbered `2025` instead of `0001`.

**Fix:** Derive the id from the leading digits only when the name matches `^(\d+)-`, using that number padded to 4 (or the digit run as is when longer). Otherwise leave the id empty and treat the decision as "unnumbered": show it, but exclude it from link targets and from `nextAdrId`, or assign `nextAdrId` and write it into the frontmatter on first save. Make `ProjectStore.saveAdr` call the same helper instead of repeating the slice. Tests: `adr-001-x.md` is not `adr-`; `2026-01-05-x.md` does not push `nextAdrId` to `2027`; two unnumbered files do not share an id.

---

## Should fix

### 4. `projectHealth` does not return issues most severe first

**Where:** `src/domain/health.ts:38-283` (the doc comment on line 38 says "most severe first").

**What:** Issues are pushed in the order the checks are written, and tones are interleaved. After the red issue come orange, then yellow, then orange again (`gaps-retired-dependency`, `roadmap-order`, `roadmap-broken`, `stakeholder-links-broken`).

**How it shows:** A project with an unacceptable risk, an unexplained gap, a retired dependency, an uncovered gap and an unheard stakeholder returns `red risks-unacceptable, yellow gaps-unexplained, orange gaps-retired-dependency, yellow gaps-uncovered, yellow stakeholders-unheard` (I ran it). The Overview list and the report's "Needs attention" section both use this order.

**Fix:** Stable-sort `issues` by tone rank (`red` 0, `orange` 1, `yellow` 2) before returning. Test: build data that triggers one orange issue after a yellow one and assert the tone sequence is non-decreasing. Also add the missing tests for `quality-no-measure` and `quality-no-decision` (see "Untested").

### 5. The requirement "has a measure" check is defeated by the words `users` and `requests`, and `99.9% reliable` is flagged as vague

**Where:** `src/domain/checks.ts:3-6` (`VAGUE`, `MEASURE`), consumed by `promoteIfQualified` (`requirements.ts`) and `health.ts:233`.

**What:** `MEASURE` accepts `users?` and `requests?` as units, with no number required. `VAGUE` is applied to the statement even when the statement already contains a measure.

**How it shows (all run):**
- `"The system must be responsive for all users"` (non-functional, source set) returns no issues and is auto-promoted from `captured` to `qualified`.
- `"Handle requests under heavy load"` also passes. `"Must integrate with the existing user directory"` (technical constraint) passes as "testable".
- `"99.9% reliable"` is flagged "Wording is vague" and can never be promoted until the user deletes the word `reliable`, even though it carries the measure.

**Fix:** Require a digit (or a spelled number such as "one", "two") for the measure, with units only as a supplement; for example `/\d/` OR a unit word only when a number or "per" is also present. Skip the vague-word finding for a word that sits within a few tokens of a digit, or only flag vague words when `MEASURE` also fails. Tests in `checks.test.ts`: the four sentences above with their expected issue lists, plus an empty statement and a constraint with acceptance criteria. The file currently has a single test.

### 6. Governance references to deleted work packages, blocks and reviews are never reported

**Where:** `src/domain/reviews.ts:67` (`brokenReviewReferences`), `src/domain/change-requests.ts:69` (`brokenChangeReferences`), `src/domain/health.ts:93-111`.

**What:** The two functions exist and are tested, but nothing in `src/` calls them (grep finds only the definitions and the tests). `projectHealth` reports broken references for the roadmap and for stakeholder links, and counts only `decision` kind links for reviews and change requests. So a review that names a deleted work package, a change request that names a deleted review or block, and a review or change request that links a deleted requirement or quality characteristic are all silent. `deleteWorkPackage`, `deleteTransition` and the other delete methods in `ProjectStore.ts` do not cascade. Also not surfaced: principle links of kind `requirement` or `quality`, and `unrecordedFindings` treats a decision link whose target is gone as "recorded".

**How it shows:** Create review REV-001 with `workPackageIds: ["WP-002"]`, delete WP-002; Overview shows nothing, and the report prints `(missing work package)`.

**Fix:** Add `reviews-broken` and `changes-broken` issues to `projectHealth` using the two existing functions (orange), and extend the `links-dangling` collection to all link kinds via `brokenLinks`. Make `unrecordedFindings` use `resolveLink` so a dangling decision link does not count. Tests: one health test per new issue, and `unrecordedFindings` with a dangling decision link.

### 7. Numbered ids are reused after the highest-numbered item is deleted, so stale references silently re-attach

**Where:** every `blank*` generator: `adr.ts:175` (`nextAdrId`), `roadmap.ts:33-37`, `requirements.ts`, `risks.ts:271`, `reviews.ts:31`, `change-requests.ts:34`, `principles.ts`, `stakeholders.ts`. (`ProjectStore` has no cascade on delete.)

**What:** The next id is `max(existing) + 1`. Delete the highest item and the next one created takes its number.

**How it shows:** Review REV-001 points at WP-005 (the highest). Delete WP-005, create a new work package: it is WP-005, and the review now claims to cover the new, unrelated package. Same for `adrIds: ["0005"]` on risks after deleting the newest ADR: the dangling-link health issue disappears the moment a new decision is created. Nothing flags it.

**Fix (pick one):** (a) cascade deletes, removing the id from every referencing list; or (b) keep a monotonic counter per collection (a `nextId` field in each document) so numbers are never reused. (a) is simpler and visible to the user: ask before removing references. Tests: delete the highest item, create another, assert the new id differs from the old one (b) or that no reference to the old id remains (a). Also fold the eight copies of the `Number.parseInt(id.split("-")[1])` numbering into one helper.

### 8. "Referenced by" for a decision omits reviews, change requests, stakeholders and work packages

**Where:** `src/domain/traceability.ts:15-52`; used by `DecisionEditor.svelte:69` and `report.ts:472`.

**What:** `referencesTo` lists principles, risks, requirements, quality items and trade-offs. Reviews and change requests (whose `decision` links count towards `unrecordedFindings`, `needingNewCycle` flows and the dangling-link check), stakeholders and work packages can also link a decision, and are not listed. `data` is already typed to include `reviews` and `changeRequests`, so only the loop is missing. The decision therefore shows "nothing references this" while a compliance review depends on it, and the report omits the back-reference.

**How it shows:** A review with `links: [{kind:"decision", id:"0001"}]`: `referencesTo({id:"0001",...}, data)` returns `[]`.

**Fix:** Add loops for `reviews`, `changeRequests`, `stakeholders`, `roadmap.workPackages` using `linkedIds(item.links, "decision")`, and extend `TraceTarget` with `/governance`, `/vision/stakeholders`, `/roadmap` (these exist in `HealthTarget`). Test: one reference per kind. The test in `traceability.test.ts` currently covers only the original five.

### 9. The report omits each risk's description and notes, and ADR section text breaks the report's heading outline

**Where:** `src/domain/report.ts:416-443` (risks), `report.ts:461-471` (ADR sections), `report.ts:556-558` (labeled blocks).

**What:** The Risk register table has no Description or Notes column, so the cause and consequence the user wrote (the field the risk-tips panel tells them to fill in) never reaches the report. Separately, free text is emitted raw, so a `### Option A` line inside an ADR's Alternatives becomes a real Markdown heading at the same level as the ADR's own `### ADR 0001: ...` heading, flattening the outline (the PDF/HTML path escapes it, so Markdown and HTML differ).

**How it shows:** A risk with description "The vendor may disappear and we lose everything" produces a report that does not contain that sentence (I ran it). An ADR with `alternatives: "### Option A\nfoo\n\n### Option B\nbar"` produces two sibling `###` headings after the ADR heading.

**Fix:** Add per-risk Description (and Notes when set) as labeled blocks under the table, or a Description column. For free text in Markdown output, demote or escape headings: prefix lines matching `^\s{0,3}#{1,6}\s` with a zero-width marker or backslash, outside fences. Tests: report contains the risk description; a `### x` line in an ADR section does not appear as a heading line in the Markdown.

### 10. "Today" is the UTC date, and an ADR with no date gets a different date on every read

**Where:** `src/domain/adr.ts:23-25` (`today`); callers `adr.ts:140` (`parseAdr` default date), `ProjectStore.ts:377`, `ProjectStore.ts:824`, `VisionTab.svelte:46`, `DecisionEditor.svelte:40`, `TradeoffCard.svelte:91`, `report.ts:119` and `report.ts:760`.

**What:** `today()` is `toISOString().slice(0, 10)`, which is the UTC date. A user at UTC-8 who records a decision at 5 pm on 6 December gets `2026-12-07`; one at UTC+10 working before 10 am gets yesterday's date. Vision `approvedOn`, note frontmatter `date`, ADR dates and the report's "generated" line are all affected. Separately, `parseAdr` substitutes `today()` for a missing `date`, so a hand-written decision without a date never becomes "stale" (its date is always today) and its displayed date changes each day until it is saved.

**How it shows:** `today(new Date("2026-12-06T23:30:00-08:00"))` returns `2026-12-07`. A report generated at 23:59 PST on 6 December says `generated 2026-12-07` (I ran both).

**Fix:** Format the local date: `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}` from `getFullYear/getMonth/getDate`, and use that in `report.ts` as well. In `parseAdr` keep `date` as `""` when absent (`serializeAdr` already writes a non-date value as a quoted string; check the editor's date field copes with an empty value) and let `saveAdr` fill it; make `adrs-stale` skip empty dates explicitly. Tests: `today(new Date(2026, 11, 6, 23, 30))` is `2026-12-06` regardless of the TZ environment variable (run the test with `TZ=Pacific/Auckland` and `TZ=America/Los_Angeles`); missing date stays empty on parse.

### 11. `slugify` drops non-ASCII letters, so international titles collapse to `untitled` and lose their name; truncation can leave a trailing `-`

**Where:** `src/domain/slug.ts:15-20`, used by `diagrams.ts:68` (`diagramFileName`), `sketches.ts:43`, `adr.ts:179` (`adrFileName`), `renamedFileName`; titles are re-derived from file names by `diagramTitle` (`diagrams.ts:48`).

**What:** Slugs are `[a-z0-9]` only. Diagram and sketch titles are not stored; they are rebuilt from the file name, so the user's title is lost forever.

**How it shows (all run):** `slugify("Zahlungsüberwachung")` is `zahlungs-berwachung`, listed as "Zahlungs Berwachung". `slugify("Café")` is `caf`. `slugify("支付系统")` and `slugify("Платежи")` are both `untitled`: two diagrams named that way become `untitled.puml` and `untitled-2.puml`, both listed as "Untitled" and "Untitled 2". A title of 59 letters, a space and a word slices to `...aaa-` (trailing dash), giving `...aaa-.puml` and `...aaa--2.puml` on a clash.

**Fix:** The file header says it must stay identical to the desktop app, so change this only if that constraint is dropped; otherwise add the improvement without changing ASCII output: `input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")` before the lower-casing (keeps `café` as `cafe`), and strip trailing `-` after the `slice`. For scripts with no Latin letters, fall back to a code-point based slug rather than `untitled`, or store the title (for example as a sidecar or in the file). Tests in `slug.test.ts`: `Café` gives `cafe`, a 59-letter-plus-word title has no trailing dash, `支付系统` does not equal `untitled`.

### 12. The diagram formatters re-indent the inside of constructs they do not recognise, changing text values

**Where:** `src/domain/format/braces.ts:136-141` (Structurizr rules), `src/domain/format/plantuml.ts:111-116`.

**What:** The formatters promise to change only leading and trailing whitespace, and to copy exactly any line that begins inside a multi-line string, comment or text block. Three real constructs are missing:
- **Structurizr text blocks** (`"""` ... `"""`): `structurizr` has `quotes: ['"']` and no `blockComments`/multi-line string handling for `"""`, so content lines are re-indented and a `{` or `}` inside the text shifts the following lines.
- **PlantUML multi-line bracket descriptions** (`component Foo [` ... `]`) are re-indented line by line, losing relative indentation of the creole text. An inline `yaml`/`json` element inside `@startuml` loses its YAML nesting for the same reason.
- **A file with several `@start...` blocks** (`@startuml` ... `@enduml` then `@startmindmap` ...) is classified by the first block only (`/^[ \t]*@start(\w+)/m`), so the later mind map is re-indented, which changes its structure.

**How it shows (all run):** A Structurizr description `"""\n  line one\n    indented\n"""` comes out with both lines at the same indent and the closing `"""` indented. `component Foo [\n  line one\n    indented creole\n]` loses all indentation. `yaml doe {\n a: b\n c:\n   d: 1 }` comes out flat with `c:` and `d: 1` at the same level. The Kroki validity check in `validate-format.ts` does not catch any of this, because the result is still valid source.

**Fix:** Add `"""` handling to the Structurizr rules (a `until` carry like the D2 block comment; a two-line `until` that is not trim-able), treat PlantUML `[` at end of a line (and `[`-opened descriptions) as a text block ended by a line that is exactly `]`, and in `formatPlantuml` return the source unchanged when it contains more than one `@start` tag or any non-`uml` one. Tests in `diagram-format.test.ts`: each of the three inputs above formats to itself (or only changes outside the text), and formatting is idempotent.

---

## Nits

### 13. Dropped work packages are counted in "N of M done" and in the summary totals

**Where:** `src/domain/adm-view.ts:42,89`, `src/domain/summary.ts:16-17`, `src/domain/roadmap.ts:64,134`.

**What:** `roadmap.ts` defines `live` (not dropped) and uses it for coverage and ordering, but `summarize` and the ADM "F" row count every package, including dropped ones, in the denominator. With one done and two dropped the Overview says "1 of 3 done". `adm-view.ts` also recomputes `done` instead of calling `doneCount`.

**Fix:** Export one `liveCount`/`doneCount` pair from `roadmap.ts`, use them in both places, and test "1 done, 2 dropped" gives 1 of 1.

### 14. `sortedRisks` and the report's ADR order use locale-dependent, non-numeric `localeCompare`

**Where:** `src/domain/risks.ts:301`, `src/domain/report.ts:448`. (`stakeholders.ts:26` correctly passes `{ numeric: true }`.)

**What:** Ids at `RSK-1000` sort before `RSK-999`, and the order can vary by locale. With 3-digit padding this is only reachable past 999 items; ADR ids are numeric strings of equal width until 10000.

**Fix:** Use `{ numeric: true }` in both, or a shared id comparator. Test: `RSK-1000` after `RSK-999`.

### 15. `titleFromFile` and `diagramTitle` strip two extensions

**Where:** `src/domain/adr.ts:27-34`, `src/domain/diagrams.ts:48-55` (and `sketchTitle`).

**What:** `base = fileName.replace(/\.[^.]+$/, "").replace(/\.[^.]+$/, "")` also removes the last dotted part of the stem: `0003-use-v1.5.md` becomes `0003 Use V1`; hand-named `context.v2.puml` and `context.v3.puml` both show as "Context". `titleFromFile` also keeps the number prefix (`0001 Use Postgres`).

**Fix:** Strip only the known extension and, for ADRs, the leading `^\d+-`. Test with a dotted stem.

### 16. `formatJson` (Excalidraw) rewrites numbers and reorders integer-like keys

**Where:** `src/domain/format/index.ts:7-13`.

**What:** `JSON.stringify(JSON.parse(x))` loses integers over 2^53 (`12345678901234567890` becomes `12345678901234567000`) and sorts integer-like object keys ahead of the others (`{"a":1,"10":2,"2":3}` becomes `2, 10, a`). Excalidraw's own files rarely contain either, but the formatter is advertised as layout-only.

**Fix:** Only re-indent when `JSON.stringify(JSON.parse(x))` round-trips the same token stream, or skip the type; at minimum compare `JSON.parse(out)` deep-equal to the input and fall back to the source on a difference. Test with the big-number case.

### 17. `applySupersede` never undoes itself

**Where:** `src/domain/adr.ts:185-190`.

**What:** Saving decision B with `supersedes: A` sets A to `superseded`/`supersededBy: B`. Changing B to supersede C, or clearing the field, or deleting B, leaves A superseded by a decision that no longer says so. A merely `proposed` B also retires an accepted A immediately.

**Fix:** Either compute the superseded status from the links when displaying (so nothing is stored twice), or add the inverse update on change and delete. Tests: change and clear the `supersedes` field.

### 18. Duplicated rules that can drift apart

**Where:** `normalize.ts:151-188` against `risks.ts`/`requirements.ts` (the enum lists `RISK_EFFECTS`, `RISK_FREQUENCIES`, `RISK_CATEGORIES`, `RISK_STATUSES`, `PRIORITIES`, `REQ_STATUSES` are written out again instead of derived from the exported option arrays); `report.ts:71-84` (`REQUIREMENT_TYPE_LABELS`, `PRIORITY_LABELS`) against `requirements.ts:6-26`; `adr.ts:60-73` (`splitFrontmatter`) against `notes.ts:32-38` (a regex that does not accept an empty `---\n---` block that the ADR version does); `adm-view.ts:42` against `roadmap.ts:134`.

**What:** Adding a risk status or requirement type to the domain list without editing the second copy makes `oneOf` quietly reset it to the default, and the report prints the raw id. `oneOf` infers its type from the list, so the compiler does not catch the omission.

**Fix:** Derive the id arrays from `RISK_STATUSES.map(x => x.id)` etc., build the report label maps from the option arrays, and have the two frontmatter splitters share one implementation. A one-line test per enum (`normalize` accepts every id the domain exports) closes the gap.

### 19. `noteFileName` has no length cap, and `slugify`-style safety is not applied to reserved names

**Where:** `src/domain/notes.ts:70-80`.

**What:** Illegal characters are removed, but a 300-character title gives a 303-character file name (the filesystem limit is 255 bytes; the call throws at write time), and `CON.md`, `NUL.md` and similar reserved device names are accepted (invalid on Windows vaults). Slugs elsewhere are capped at 60.

**Fix:** Truncate the base to about 100 characters and reject or suffix the Windows reserved names. Tests for both.

### 20. `stripHidden` treats `%%` and `<!--` inside inline code as comment starts

**Where:** `src/domain/note-markdown.ts:121-146`.

**What:** Fences are protected but inline code spans are not, so a note line such as ``Use `printf("%%d")` here`` loses everything from the first `%%` (and following lines, because the comment stays open) in the report. Obsidian itself does not treat `%%` inside inline code as a comment.

**Fix:** Skip over `` `...` `` spans while scanning. Test with a code span and an unclosed `%%` in it.

### 21. Smaller points

- `tldraw-colors.ts:63-75`: an 8-digit hex colour with alpha `00` (fully transparent) maps to a solid colour, because alpha is ignored; `"transparent"` stroke gives `black`, adding an outline the source did not have (`tldrawStyle`, line 89).
- `notes.ts:52-63`: `parseNotesIndex` silently drops index entries that are not a single wikilink, so the next index write deletes a hand-edited entry; `unrecordedFindings`-style "keep what you cannot read" would be safer.
- `adm-view.ts:53-56` ("N non-compliant") counts outcomes of reviews that are not yet `done` (`nonCompliant` ignores status), while the report prints the outcome only for `done` reviews and `unrecordedFindings` requires `done`. Pick one definition.
- `risk-rules.ts:11-21`: no warning when the residual rating is worse than the initial one, which can only be a data-entry mistake.
- `adr.ts:134`: tags that are YAML numbers are stringified, so `tags: [2024]` becomes `"2024"` on save; acceptable, but note it.

---

## Untested domain behaviour (add tests)

- `projectHealth`: ordering and tones of the full list; `quality-no-measure`; `quality-no-decision` including the case where a trade-off note links an ADR file that exists versus one that was deleted; the stale boundary (exactly 30 days is not stale, 31 is) and an unparseable date (silently never stale).
- `qualifyRequirement`: only one test exists. Add non-functional with and without a measure, each constraint type with and without acceptance criteria, an empty statement, a `must` functional without criteria, and a vague word next to a number.
- `summarize`: only `decisions`, `characteristics`, `requirements`, `risks`, `diagrams`, `sketches`, `notes` and `blocks` are asserted. Not asserted: `gaps`, `workPackages`, `transitions`, `workPackagesDone`, `stakeholders`, `principles`, `reviews`, `changeRequests`, `visionState`, and the "dropped" decision in #13.
- `parseAdr`/`serializeAdr`: capitalised or unknown status, `## ` in a fence, duplicate known headings (second kept as extra), CRLF input, ids derived from file names, missing date, `---` inside a section body.
- `applySupersede` un-supersede paths (#17) and `nextAdrId` with non-numeric or very long ids.
- `plannedTooEarly`: dependency cycles, self-dependency, and a dependency on an unscheduled package (currently flagged, which matches the comment but is untested).
- `blankX` id helpers: ids reused after deleting the highest item (#7).
- Formatters: more than one `@start` block, Structurizr `"""`, PlantUML bracket descriptions, Excalidraw big numbers, CRLF input on a source that needs re-indenting (currently converted to LF, which is documented only in a comment).
- `noteFileName`: long titles and reserved names; `parseNotesIndex` dropping a malformed entry.
- Report: Markdown table cells with a backslash before a pipe, risk description (#9), local-date "generated" line (#10).

## Reviewed and found sound

- **Risk matrix and classification** (`risks.ts:180-234`): the 4x5 TOGAF effect/frequency grid matches the published table; `classify` maps Extremely High and High to Unacceptable, Moderate to Tolerable, Low to Acceptable; `impactRank` is monotonic; `sortedRisks` puts closed last, then by residual impact.
- **Scoring** (`scoring.ts`, `catalog.ts effectiveRatings`): weighted average is correct, unrated characteristics are skipped, null when nothing is rated, integration-pattern adjustments are clamped to 1-5. All 12 styles carry the same 15 rating keys, and every rating is in 1-5 and every cost tier in 1-5 (checked by script).
- **Catalog data integrity**: no duplicate characteristic, style or starter ids; every tension references real characteristics; every starter type is a real diagram type; every offered syntax has a non-empty blank starter.
- **Gaps and roadmap rules** (`gaps.ts`, `roadmap.ts`): baseline/target membership, `gapCounts`, `gapsByDomain` ordering, `uncoveredGaps` ignoring dropped packages, `plannedTooEarly` stage arithmetic, `roadmapColumns` ordering, `moveById` clamping.
- **Quality helpers** (`quality.ts`): `indexAfterDrop` boundary arithmetic, `searchCharacteristics` ranking, `relevantTensions`.
- **Diagram formatters on their own sources**: every `DIAGRAM_STARTERS` source (27) formats without changing any non-whitespace character and is idempotent, including when fully flattened or over-indented first. Mermaid kind detection, PlantUML if/while/switch/fork/repeat/fragment handling, Graphviz multi-line strings and HTML labels, D2 block strings, and XML with CDATA, comments and DOCTYPE all behaved correctly on the inputs I tried.
- **`formatDiagram` wrapper**: returns the original text when the formatter changes nothing, so a CRLF file that needs no change is not converted.
- **`sketch-layers.ts`**: `readLayers` de-duplication, always-present Base layer, `moveLayer`/`removeLayer` edge handling, `stackedOrder` stability and `isStacked`.
- **`diagram-layout.ts`**: share clamping, pointer maths for both layouts, key handling.
- **Enum safety**: `normalize.ts` coerces every enum with `oneOf`, so `impactOf`, `gapCounts`, `ratingTone` and the label look-ups never receive an unknown value from a stored file. I found no function in this area that throws on app-reachable input.
- **`links.ts`**: unknown link kinds from a newer version are kept and not reported as broken.
- **Rename/create name generation**: `diagramFileName`, `sketchFileName` and `noteFileName` all loop to a free name; the callers in `ProjectStore` check collisions on rename and move.
- **`kroki-url.ts`, `markdown.ts fence()`**: correct for the inputs the app produces.
