"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { adaptScraperV1 } = require("../src/scraper-v1-adapter");

const fixturesDirectory = path.join(__dirname, "fixtures");
const validFixture = fs.readFileSync(
   path.join(fixturesDirectory, "scraper-v1-valid.json"),
   "utf8",
);
const uncertainFixture = fs.readFileSync(
   path.join(fixturesDirectory, "scraper-v1-uncertain-provenance.json"),
   "utf8",
);

function parseFixture(text = validFixture) {
   return JSON.parse(text);
}

function serialize(value) {
   return JSON.stringify(value);
}

test("maps a valid synthetic v1.0 snapshot while preserving strings and source values", () => {
   const result = adaptScraperV1(validFixture);
   assert.equal(result.status, "ready");
   assert.equal(result.data.sourceSchemaVersion, "1.0");
   assert.equal(result.data.ipos.length, 1);
   assert.equal(result.data.ipos[0].identity.sourceIssueId, "0002550");
   assert.equal(typeof result.data.ipos[0].identity.sourceIssueId, "string");
   assert.equal(result.data.ipos[0].metrics.gmp.percent, 12.21);
   assert.equal(result.data.ipos[0].metrics.gmp.amountInr, 42);
   assert.equal(result.data.ipos[0].metrics.subscription.totalTimes, 5.25);
   assert.equal(result.data.ipos[0].provenance.gmp.unofficial, true);
   assert.equal(result.data.listing.rowsRead, 42);
});

test("returns indeterminate for missing current-run listing provenance", () => {
   const result = adaptScraperV1(uncertainFixture);
   assert.equal(result.status, "indeterminate");
   assert.equal(Object.hasOwn(result, "data"), false);
   assert.equal(
      result.issues.some(
         (issue) => issue.code === "missing_listing_retrieval_time",
      ),
      true,
   );
   assert.equal(Object.hasOwn(result, "ipos"), false);
});

test("returns indeterminate when retrieval evidence predates capture without applying an age cutoff", () => {
   const input = parseFixture();
   input.sources[0].retrievedAt = "2026-10-18T05:59:59.000Z";
   const result = adaptScraperV1(serialize(input));
   assert.equal(result.status, "indeterminate");
   assert.equal(
      result.issues.some(
         (issue) => issue.code === "listing_retrieval_predates_capture",
      ),
      true,
   );
   assert.equal(Object.hasOwn(result, "data"), false);
});

test("malformed JSON and non-string inputs are invalid and expose no dataset", () => {
   for (const result of [
      adaptScraperV1("{"),
      adaptScraperV1({ schemaVersion: "1.0" }),
   ]) {
      assert.equal(result.status, "invalid");
      assert.equal(Object.hasOwn(result, "data"), false);
      assert.equal(Object.hasOwn(result, "ipos"), false);
   }
});

test("rejects unsupported schema versions without implicit conversion", () => {
   const input = parseFixture();
   input.schemaVersion = "2.0.0";
   const result = adaptScraperV1(serialize(input));
   assert.equal(result.status, "invalid");
   assert.equal(
      result.issues.some(
         (issue) => issue.code === "unsupported_schema_version",
      ),
      true,
   );
   assert.equal(Object.hasOwn(result, "data"), false);
});

test("rejects duplicate issue IDs without dropping candidates", () => {
   const input = parseFixture();
   input.openIpos.push({ ...input.openIpos[0], name: "Second Synthetic IPO" });
   const result = adaptScraperV1(serialize(input));
   assert.equal(result.status, "invalid");
   assert.equal(
      result.issues.some((issue) => issue.code === "duplicate_issue_id"),
      true,
   );
   assert.equal(Object.hasOwn(result, "data"), false);
});

test("rejects missing required identity, structure, and date fields", () => {
   const mutations = [
      (candidate) => {
         delete candidate.name;
      },
      (candidate) => {
         delete candidate.issueId;
      },
      (candidate) => {
         candidate.issueId = 2550;
      },
      (candidate) => {
         delete candidate.status;
      },
      (candidate) => {
         delete candidate.issueDates.close;
      },
      (candidate) => {
         delete candidate.gmp.percent;
      },
      (candidate) => {
         delete candidate.subscription.totalTimes;
      },
      (candidate) => {
         candidate.issueDates.open = "2026-02-30";
      },
      (candidate) => {
         candidate.issueDates.close = "2026-10-14";
      },
   ];
   for (const mutate of mutations) {
      const input = parseFixture();
      mutate(input.openIpos[0]);
      const result = adaptScraperV1(serialize(input));
      assert.equal(result.status, "invalid");
      assert.equal(Object.hasOwn(result, "data"), false);
   }
});

test("returns indeterminate for unavailable required metrics with valid reasons", () => {
   const mutations = [
      (candidate) => {
         candidate.gmp.percent = null;
         candidate.gmp.unavailableReason =
            "Synthetic GMP percentage not reported.";
         candidate.unavailableFields.push({
            field: "gmp",
            reason: "Synthetic GMP percentage not reported.",
         });
      },
      (candidate) => {
         candidate.subscription.totalTimes = null;
         candidate.subscription.unavailableReason =
            "Synthetic subscription total not reported.";
         candidate.unavailableFields.push({
            field: "subscription",
            reason: "Synthetic subscription total not reported.",
         });
      },
   ];
   for (const mutate of mutations) {
      const input = parseFixture();
      mutate(input.openIpos[0]);
      const result = adaptScraperV1(serialize(input));
      assert.equal(result.status, "indeterminate");
      assert.equal(Object.hasOwn(result, "data"), false);
      assert.equal(Object.hasOwn(result, "ipos"), false);
   }
});

test("an unexplained null metric and malformed unavailable-field reasons are invalid", () => {
   const input = parseFixture();
   input.openIpos[0].gmp.percent = null;
   input.openIpos[0].gmp.unavailableReason = null;
   const result = adaptScraperV1(serialize(input));
   assert.equal(result.status, "invalid");
   assert.equal(
      result.issues.some(
         (issue) => issue.code === "unexplained_unavailable_value",
      ),
      true,
   );

   const malformedReason = parseFixture();
   malformedReason.openIpos[0].unavailableFields = [
      { field: "gmp", reason: "  " },
   ];
   assert.equal(adaptScraperV1(serialize(malformedReason)).status, "invalid");
});

test("rejects wrong numeric types, negative subscription values, and invalid capture metadata", () => {
   const mutations = [
      (input) => {
         input.openIpos[0].gmp.percent = "12.21";
      },
      (input) => {
         input.openIpos[0].subscription.totalTimes = -1;
      },
      (input) => {
         input.capturedAtIst = "2026-10-18T11:30:00Z";
      },
      (input) => {
         input.capturedAt = "2026-10-18T06:00:00";
      },
      (input) => {
         input.capturedAtIst = "2026-10-18T11:31:00+05:30";
      },
   ];
   for (const mutate of mutations) {
      const input = parseFixture();
      mutate(input);
      const result = adaptScraperV1(serialize(input));
      assert.equal(result.status, "invalid");
      assert.equal(Object.hasOwn(result, "data"), false);
   }
});

test("returns an evaluable empty input only when listing provenance is present", () => {
   const input = parseFixture();
   input.openIpos = [];
   const ready = adaptScraperV1(serialize(input));
   assert.equal(ready.status, "ready");
   assert.deepEqual(ready.data.ipos, []);

   input.sources[0].retrievedAt = null;
   const uncertain = adaptScraperV1(serialize(input));
   assert.equal(uncertain.status, "indeterminate");
   assert.equal(Object.hasOwn(uncertain, "data"), false);
   assert.equal(Object.hasOwn(uncertain, "ipos"), false);
});

test("does not derive the GMP percentage from an amount", () => {
   const input = parseFixture();
   input.openIpos[0].gmp.percent = null;
   input.openIpos[0].gmp.unavailableReason =
      "Synthetic displayed percentage was unavailable.";
   input.openIpos[0].unavailableFields.push({
      field: "gmp.percent",
      reason: input.openIpos[0].gmp.unavailableReason,
   });
   const result = adaptScraperV1(serialize(input));
   assert.equal(result.status, "indeterminate");
   assert.equal(Object.hasOwn(result, "data"), false);
});
