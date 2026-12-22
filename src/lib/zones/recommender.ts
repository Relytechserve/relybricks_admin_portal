export type ZoneConfidence = "high" | "medium" | "needs_review";

export type ZoneRecommendation = {
  suggestedZoneId: string | null;
  suggestedZoneName: string | null;
  isNewStarterZone: boolean;
  confidence: ZoneConfidence;
  reason: string;
  extractedPin: string | null;
};

export type RecommenderProperty = {
  full_address?: string | null;
  area?: string | null;
  city?: string | null;
};

export type ExistingZone = {
  id: string;
  name: string;
  localities?: string[] | null;
};

export type StarterZonePreset = {
  name: string;
  description: string;
  localities: string[];
  pins: string[];
  keywords: string[];
  cityFallback?: "bengaluru";
};

export const STARTER_ZONES: StarterZonePreset[] = [
  {
    name: "Chennai Central",
    description: "Central Chennai localities around Ashok Nagar, Kodambakkam, and Nungambakkam.",
    localities: [
      "Ashok Nagar",
      "Kodambakkam",
      "Choolaimedu",
      "Nungambakkam",
      "Vadapalani",
      "West Mambalam",
      "Rangarajapuram",
      "Gill Nagar",
      "Postal Colony",
    ],
    pins: ["600024", "600026", "600033", "600034", "600083", "600094"],
    keywords: ["ashok nagar", "kodambakkam", "choolaimedu", "nungambakkam", "vadapalani", "west mambalam"],
  },
  {
    name: "Chennai West (Porur–Arcot Rd)",
    description: "West Chennai along Porur and Arcot Road, including Valasaravakkam and Mangadu.",
    localities: ["Porur", "Saligramam", "Valasaravakkam", "Mangadu", "Mangala Nagar", "Janaki Nagar"],
    pins: ["600093", "600116", "600087", "600122"],
    keywords: ["porur", "saligramam", "valasaravakkam", "mangadu", "arcot road", "arcot rd"],
  },
  {
    name: "Chennai South & Velachery",
    description: "South Chennai covering Velachery, Besant Nagar, Thiruvanmiyur, and nearby pockets.",
    localities: ["Besant Nagar", "Velachery", "Thiruvanmiyur", "Adambakkam", "Nanganallur", "Tansi Nagar"],
    pins: ["600090", "600042", "600041", "600088", "600061"],
    keywords: ["besant nagar", "velachery", "thiruvanmiyur", "adambakkam", "nanganallur", "velachery tambaram"],
  },
  {
    name: "Chennai OMR & IT Corridor",
    description: "OMR and IT corridor localities from Perungudi through Kelambakkam.",
    localities: [
      "Perungudi",
      "Pallikaranai",
      "Semmencheri",
      "Kelambakkam",
      "Thalambur",
      "Pudupakkam",
      "Nookampalayam",
      "Thaiyur",
    ],
    pins: ["600096", "600100", "600131", "600119", "603103"],
    keywords: ["perungudi", "pallikaranai", "semmencheri", "kelambakkam", "omr", "it corridor", "old mahabalipuram"],
  },
  {
    name: "Chennai South-West (Tambaram)",
    description: "South-west Chennai around Tambaram, Selaiyur, and Madambakkam.",
    localities: ["Tambaram", "West Tambaram", "Selaiyur", "Madambakkam"],
    pins: ["600045", "600059", "600073", "600126"],
    keywords: ["tambaram", "west tambaram", "selaiyur", "madambakkam"],
  },
  {
    name: "Bengaluru",
    description: "Bengaluru portfolio covering Sarjapur Road, Marathahalli, and nearby localities.",
    localities: [
      "Chikkanayakanahalli",
      "Sarjapur Road",
      "Marathahalli",
      "Amruthahalli",
      "Munnekollal",
      "Byatarayanapura",
    ],
    pins: ["560035", "560037", "560092"],
    keywords: ["sarjapur road", "sarjapur", "marathahalli", "bengaluru", "bangalore", "chikkanayakanahalli"],
    cityFallback: "bengaluru",
  },
];

type CandidateZone = {
  id: string | null;
  name: string;
  localities: string[];
  pins: string[];
  keywords: string[];
  isNewStarterZone: boolean;
  cityFallback?: "bengaluru";
  starterName: string | null;
};

const PIN_RE = /\b[1-9]\d{5}\b/;

export function normalizeZoneText(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\bbangalore\b/g, "bengaluru");
}

export function extractIndianPin(value: string | null | undefined): string | null {
  const match = (value ?? "").match(PIN_RE);
  return match?.[0] ?? null;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let prevDiag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, prevDiag + cost);
      prevDiag = temp;
    }
  }
  return prev[b.length];
}

function namesMatch(a: string, b: string): boolean {
  return normalizeZoneText(a) === normalizeZoneText(b);
}

function starterForName(name: string): StarterZonePreset | undefined {
  return STARTER_ZONES.find((starter) => namesMatch(starter.name, name));
}

function localityOverlap(localities: string[], starter: StarterZonePreset): boolean {
  const needles = new Set(starter.localities.map((item) => normalizeZoneText(item)));
  return localities.some((locality) => needles.has(normalizeZoneText(locality)));
}

function starterForExistingZone(zone: ExistingZone): StarterZonePreset | undefined {
  const byName = starterForName(zone.name);
  if (byName) return byName;
  return STARTER_ZONES.find((starter) => localityOverlap(zone.localities ?? [], starter));
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = normalizeZoneText(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

export function buildCandidateZones(existingZones: ExistingZone[]): CandidateZone[] {
  const usedStarterNames = new Set<string>();
  const candidates: CandidateZone[] = existingZones.map((zone) => {
    const starter = starterForExistingZone(zone);
    if (starter) usedStarterNames.add(normalizeZoneText(starter.name));
    return {
      id: zone.id,
      name: zone.name,
      localities: uniqueStrings([...(zone.localities ?? []), ...(starter?.localities ?? [])]),
      pins: starter?.pins ?? [],
      keywords: uniqueStrings([
        zone.name,
        ...(zone.localities ?? []),
        ...(starter?.keywords ?? []),
        ...(starter?.localities ?? []),
      ]),
      isNewStarterZone: false,
      cityFallback: starter?.cityFallback,
      starterName: starter?.name ?? null,
    };
  });

  for (const starter of STARTER_ZONES) {
    if (usedStarterNames.has(normalizeZoneText(starter.name))) continue;
    if (existingZones.some((zone) => namesMatch(zone.name, starter.name))) continue;
    candidates.push({
      id: null,
      name: starter.name,
      localities: starter.localities,
      pins: starter.pins,
      keywords: uniqueStrings([starter.name, ...starter.keywords, ...starter.localities]),
      isNewStarterZone: true,
      cityFallback: starter.cityFallback,
      starterName: starter.name,
    });
  }

  return candidates;
}

export function missingStarterZones(existingZones: ExistingZone[]): StarterZonePreset[] {
  return STARTER_ZONES.filter(
    (starter) => !existingZones.some((zone) => namesMatch(zone.name, starter.name)),
  );
}

function localityEquals(area: string, locality: string): boolean {
  return area === locality;
}

function localityFuzzy(area: string, locality: string): boolean {
  if (area.length < 6 || locality.length < 6) return false;
  return levenshteinDistance(area, locality) <= 2;
}

function localityContained(haystack: string, locality: string): boolean {
  if (!haystack || !locality) return false;
  if (haystack === locality) return true;
  return ` ${haystack} `.includes(` ${locality} `);
}

function matchCandidatesByArea(
  area: string,
  candidates: CandidateZone[],
  mode: "exact" | "fuzzy",
): CandidateZone[] {
  const hits: CandidateZone[] = [];
  for (const candidate of candidates) {
    const matched = candidate.localities.some((locality) => {
      const normalizedLocality = normalizeZoneText(locality);
      if (!normalizedLocality) return false;
      if (mode === "exact") {
        return localityEquals(area, normalizedLocality) || localityContained(area, normalizedLocality);
      }
      return localityFuzzy(area, normalizedLocality);
    });
    if (matched) hits.push(candidate);
  }
  return hits;
}

function findAlignedCandidate(candidates: CandidateZone[], starter: StarterZonePreset): CandidateZone | null {
  const existing = candidates.find(
    (candidate) =>
      !candidate.isNewStarterZone &&
      (namesMatch(candidate.name, starter.name) ||
        candidate.starterName === starter.name ||
        localityOverlap(candidate.localities, starter)),
  );
  if (existing) return existing;
  return candidates.find((candidate) => candidate.isNewStarterZone && namesMatch(candidate.name, starter.name)) ?? null;
}

function pinStarter(pin: string): StarterZonePreset | undefined {
  const exact = STARTER_ZONES.find((starter) => starter.pins.includes(pin));
  if (exact) return exact;
  if (pin.startsWith("560")) {
    return STARTER_ZONES.find((starter) => starter.cityFallback === "bengaluru");
  }
  return undefined;
}

function keywordHits(haystack: string, candidates: CandidateZone[]): Array<{ candidate: CandidateZone; keyword: string }> {
  const hits: Array<{ candidate: CandidateZone; keyword: string }> = [];
  for (const candidate of candidates) {
    let best = "";
    for (const keyword of candidate.keywords) {
      const normalized = normalizeZoneText(keyword);
      if (normalized.length < 4) continue;
      if (localityContained(haystack, normalized) && normalized.length > best.length) {
        best = normalized;
      }
    }
    if (best) hits.push({ candidate, keyword: best });
  }
  return hits;
}

function uniqueByName(candidates: CandidateZone[]): CandidateZone[] {
  const seen = new Set<string>();
  const result: CandidateZone[] = [];
  for (const candidate of candidates) {
    const key = normalizeZoneText(candidate.name);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(candidate);
  }
  return result;
}

function toRecommendation(
  candidate: CandidateZone | null,
  confidence: ZoneConfidence,
  reason: string,
  extractedPin: string | null,
): ZoneRecommendation {
  return {
    suggestedZoneId: candidate?.id ?? null,
    suggestedZoneName: candidate?.name ?? null,
    isNewStarterZone: candidate?.isNewStarterZone ?? false,
    confidence,
    reason,
    extractedPin,
  };
}

function needsReview(reason: string, extractedPin: string | null): ZoneRecommendation {
  return toRecommendation(null, "needs_review", reason, extractedPin);
}

function isBlank(value: string | null | undefined): boolean {
  return !normalizeZoneText(value);
}

function isCityOnlyChennai(property: RecommenderProperty, pin: string | null): boolean {
  const area = normalizeZoneText(property.area);
  const city = normalizeZoneText(property.city);
  const address = normalizeZoneText(property.full_address);
  const cityIsChennai = city === "chennai" || address === "chennai" || address === "chennai tamil nadu";
  const areaEmptyOrCity = !area || area === "chennai";
  return cityIsChennai && areaEmptyOrCity && !pin;
}

export function recommendZone(property: RecommenderProperty, existingZones: ExistingZone[] = []): ZoneRecommendation {
  const extractedPin = extractIndianPin(property.full_address) ?? extractIndianPin(property.area);
  const area = normalizeZoneText(property.area);
  const city = normalizeZoneText(property.city);
  const address = normalizeZoneText(property.full_address);
  const candidates = buildCandidateZones(existingZones);

  if (isBlank(property.full_address) && isBlank(property.area) && isBlank(property.city)) {
    return needsReview("Address is blank, so a zone cannot be recommended.", extractedPin);
  }

  if (area) {
    const exactHits = uniqueByName(matchCandidatesByArea(area, candidates, "exact"));
    if (exactHits.length === 1) {
      const hit = exactHits[0];
      return toRecommendation(
        hit,
        "high",
        `Area "${property.area?.trim()}" matches locality in ${hit.name}.`,
        extractedPin,
      );
    }
    if (exactHits.length > 1) {
      return needsReview(
        `Area "${property.area?.trim()}" matches more than one zone: ${exactHits.map((hit) => hit.name).join(", ")}.`,
        extractedPin,
      );
    }

    const fuzzyHits = uniqueByName(matchCandidatesByArea(area, candidates, "fuzzy"));
    if (fuzzyHits.length === 1) {
      const hit = fuzzyHits[0];
      return toRecommendation(
        hit,
        "high",
        `Area "${property.area?.trim()}" is a close spelling match for a locality in ${hit.name}.`,
        extractedPin,
      );
    }
    if (fuzzyHits.length > 1) {
      return needsReview(
        `Area "${property.area?.trim()}" is a close match for more than one zone.`,
        extractedPin,
      );
    }
  }

  if (extractedPin) {
    const starter = pinStarter(extractedPin);
    if (starter) {
      const candidate = findAlignedCandidate(candidates, starter);
      if (candidate) {
        const fallback = extractedPin.startsWith("560") && !starter.pins.includes(extractedPin);
        return toRecommendation(
          candidate,
          "high",
          fallback
            ? `PIN ${extractedPin} is a Bengaluru city PIN, mapped to ${candidate.name}.`
            : `PIN ${extractedPin} maps to ${candidate.name}.`,
          extractedPin,
        );
      }
    }
  }

  const haystack = [address, area, city].filter(Boolean).join(" ");
  if (haystack) {
    const hits = keywordHits(haystack, candidates);
    if (hits.length > 0) {
      const longest = Math.max(...hits.map((hit) => hit.keyword.length));
      const strongest = uniqueByName(hits.filter((hit) => hit.keyword.length === longest).map((hit) => hit.candidate));
      if (strongest.length === 1) {
        const hit = hits.find((item) => namesMatch(item.candidate.name, strongest[0].name));
        return toRecommendation(
          strongest[0],
          "medium",
          `Address mentions "${hit?.keyword ?? strongest[0].name}", which maps to ${strongest[0].name}.`,
          extractedPin,
        );
      }
      if (strongest.length > 1) {
        return needsReview(
          `Address matches more than one zone: ${strongest.map((item) => item.name).join(", ")}.`,
          extractedPin,
        );
      }
    }
  }

  const bengaluru = STARTER_ZONES.find((starter) => starter.cityFallback === "bengaluru");
  const cityLooksBengaluru =
    city === "bengaluru" ||
    address.includes("bengaluru") ||
    (extractedPin?.startsWith("560") ?? false);
  if (bengaluru && cityLooksBengaluru) {
    const candidate = findAlignedCandidate(candidates, bengaluru);
    if (candidate) {
      return toRecommendation(
        candidate,
        "medium",
        `City or PIN indicates Bengaluru, so ${candidate.name} is the city fallback zone.`,
        extractedPin,
      );
    }
  }

  if (isCityOnlyChennai(property, extractedPin) || city === "chennai" || address === "chennai") {
    return needsReview(
      "Only Chennai city is recorded. Add a locality or PIN so the property can be placed in a corridor zone.",
      extractedPin,
    );
  }

  return needsReview("No locality, PIN, or corridor keyword matched a zone.", extractedPin);
}

export function starterZoneByName(name: string | null | undefined): StarterZonePreset | undefined {
  if (!name) return undefined;
  return starterForName(name);
}
