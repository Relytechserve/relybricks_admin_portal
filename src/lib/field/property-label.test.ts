import assert from "node:assert/strict";
import test from "node:test";
import {
  occupancyBadge,
  propertyAddressLine,
  propertyHeadline,
  propertyMatchesQuery,
  propertyPrimaryLabel,
  propertySecondaryLine,
  truncateLabel,
} from "./property-label";

test("truncates long property labels to about 40 characters", () => {
  const label = propertyPrimaryLabel({
    full_address: "Flat 12B, Very Long Building Name On East Coast Road, Thiruvanmiyur, Chennai",
    area: "Thiruvanmiyur",
  });
  assert.ok(label.length <= 40);
  assert.match(label, /Flat 12B/);
});

test("keeps a short unit and area as the primary label", () => {
  assert.equal(
    propertyPrimaryLabel({ full_address: "12B, Sea Breeze", area: "Besant Nagar" }),
    "12B · Besant Nagar",
  );
});

test("maps occupancy to rented or vacant pick-mode badges", () => {
  assert.equal(occupancyBadge({ property_status: "Occupied", ops_mode: "rented" }), "Rented");
  assert.equal(occupancyBadge({ property_status: "Vacant", ops_mode: null, needs_mode: true }), "Vacant — pick mode");
  assert.equal(occupancyBadge({ property_status: "Vacant", ops_mode: "care_only_vacant" }), "Vacant");
});

test("searches owner, tenant, area, city, bhk, and full address", () => {
  const property = {
    owner_name: "Meera",
    tenant_name: "Karthik",
    area: "Adyar",
    city: "Chennai",
    full_address: "Flat 4, Lake View Apartments",
    property_bhk: "2",
  };
  assert.equal(propertyMatchesQuery(property, "meera"), true);
  assert.equal(propertyMatchesQuery(property, "karthik"), true);
  assert.equal(propertyMatchesQuery(property, "lake view"), true);
  assert.equal(propertyMatchesQuery(property, "adyar"), true);
  assert.equal(propertyMatchesQuery(property, "chennai"), true);
  assert.equal(propertyMatchesQuery(property, "2"), true);
  assert.equal(propertyMatchesQuery(property, "velachery"), false);
});

test("uses owner and tenant as the picker headline and address as secondary text", () => {
  assert.equal(propertyHeadline({ owner_name: "Meera" }), "Meera");
  assert.equal(propertyHeadline({ owner_name: "Meera", tenant_name: "Karthik" }), "Meera · Tenant: Karthik");
  assert.equal(
    propertyAddressLine({ full_address: "Flat 4, Lake View Apartments", area: "Adyar", city: "Chennai" }),
    "Flat 4, Lake View Apartments · Adyar, Chennai",
  );
});

test("builds a compact secondary line and truncates overflow", () => {
  assert.equal(
    propertySecondaryLine({ owner_name: "Meera", area: "Adyar", city: "Chennai" }),
    "Meera · Adyar, Chennai",
  );
  assert.equal(truncateLabel("abcdefghijklmnopqrstuvwxyz0123456789ABCD", 10), "abcdefghi…");
});
