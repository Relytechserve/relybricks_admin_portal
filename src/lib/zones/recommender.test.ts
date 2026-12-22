import assert from "node:assert/strict";
import test from "node:test";
import {
  extractIndianPin,
  missingStarterZones,
  normalizeZoneText,
  recommendZone,
  STARTER_ZONES,
  type ExistingZone,
} from "./recommender";

const existing: ExistingZone[] = STARTER_ZONES.map((starter, index) => ({
  id: `zone-${index + 1}`,
  name: starter.name,
  localities: starter.localities,
}));

test("normalizes Bangalore to Bengaluru and collapses whitespace", () => {
  assert.equal(normalizeZoneText("  Bangalore  "), "bengaluru");
  assert.equal(normalizeZoneText("CHENNAI "), "chennai");
});

test("extracts a 6-digit Indian PIN from a full address", () => {
  assert.equal(extractIndianPin("12 Arcot Road, Porur, Chennai 600116"), "600116");
  assert.equal(extractIndianPin("NO 2/G3, SUDHARASHAN NAGAR 7TH STREET, MADAMBAKKAM"), null);
});

test("matches Marthahalli to Marathahalli with fuzzy area matching", () => {
  const result = recommendZone({ area: "Marthahalli", city: "Bengaluru", full_address: "Marthahalli" }, existing);
  assert.equal(result.confidence, "high");
  assert.equal(result.suggestedZoneName, "Bengaluru");
  assert.equal(result.suggestedZoneId, "zone-6");
  assert.equal(result.isNewStarterZone, false);
});

test("matches Saligrammam to Saligramam", () => {
  const result = recommendZone({ area: "Saligrammam", city: "Chennai" }, existing);
  assert.equal(result.confidence, "high");
  assert.equal(result.suggestedZoneName, "Chennai West (Porur–Arcot Rd)");
});

test("matches Palikkaranai to Pallikaranai", () => {
  const result = recommendZone({ area: "Palikkaranai", city: "Chennai" }, existing);
  assert.equal(result.confidence, "high");
  assert.equal(result.suggestedZoneName, "Chennai OMR & IT Corridor");
});

test("treats uppercase CHENNAI city-only addresses as needs review", () => {
  const result = recommendZone({ city: "CHENNAI ", full_address: "CHENNAI ", area: "" }, existing);
  assert.equal(result.confidence, "needs_review");
  assert.equal(result.suggestedZoneId, null);
  assert.match(result.reason, /Chennai/i);
});

test("recommends Tambaram from a Madambakkam address with no PIN", () => {
  const result = recommendZone(
    {
      full_address: "NO 2/G3, SUDHARASHAN NAGAR 7TH STREET, MADAMBAKKAM",
      area: "",
      city: "Chennai",
    },
    existing,
  );
  assert.equal(result.extractedPin, null);
  assert.equal(result.suggestedZoneName, "Chennai South-West (Tambaram)");
  assert.ok(result.confidence === "high" || result.confidence === "medium");
});

test("falls back to PIN when locality is missing", () => {
  const result = recommendZone(
    { full_address: "Plot 18, Chennai 600024", area: "", city: "Chennai" },
    existing,
  );
  assert.equal(result.extractedPin, "600024");
  assert.equal(result.confidence, "high");
  assert.equal(result.suggestedZoneName, "Chennai Central");
});

test("returns needs_review for blank or null addresses", () => {
  const blank = recommendZone({ full_address: "  ", area: null, city: "" }, existing);
  assert.equal(blank.confidence, "needs_review");
  assert.equal(blank.suggestedZoneName, null);

  const missing = recommendZone({}, existing);
  assert.equal(missing.confidence, "needs_review");
});

test("uses Bengaluru 560 PIN city fallback", () => {
  const result = recommendZone(
    { full_address: "Some layout, Bengaluru 560001", city: "Bangalore" },
    existing,
  );
  assert.equal(result.extractedPin, "560001");
  assert.equal(result.suggestedZoneName, "Bengaluru");
  assert.equal(result.confidence, "high");
});

test("recommends starter zones when the org has not created them yet", () => {
  const result = recommendZone({ area: "Velachery", city: "Chennai" }, []);
  assert.equal(result.suggestedZoneName, "Chennai South & Velachery");
  assert.equal(result.suggestedZoneId, null);
  assert.equal(result.isNewStarterZone, true);
  assert.equal(result.confidence, "high");
  assert.equal(missingStarterZones([]).length, 6);
});

test("prefers an existing org zone over creating a starter zone", () => {
  const result = recommendZone({ area: "Porur", city: "Chennai" }, [
    { id: "custom-west", name: "West Ops", localities: ["Porur", "Saligramam"] },
  ]);
  assert.equal(result.suggestedZoneId, "custom-west");
  assert.equal(result.suggestedZoneName, "West Ops");
  assert.equal(result.isNewStarterZone, false);
});

test("matches Sarjapur Road from the full address", () => {
  const result = recommendZone(
    { full_address: "Villa 9, Sarjapur Road, Bengaluru", city: "Bangalore" },
    existing,
  );
  assert.equal(result.suggestedZoneName, "Bengaluru");
  assert.ok(result.confidence === "high" || result.confidence === "medium");
});
