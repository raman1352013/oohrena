import { describe, expect, it } from "vitest";
import {
  allMasterCities,
  buildLocationEntries,
  citiesForDistrict,
  districtsForState,
  findLocationByCity,
  INDIA_GEO_MASTER,
  INDIAN_STATES,
} from "./geo.js";

describe("India State -> District -> City master", () => {
  it("provides at least one district and city for every Indian state and UT", () => {
    for (const s of INDIAN_STATES) {
      const districts = districtsForState(s.code);
      expect(districts.length).toBeGreaterThan(0);
      for (const d of districts) {
        const cities = citiesForDistrict(s.code, d);
        expect(cities.length).toBeGreaterThan(0);
      }
      expect(INDIA_GEO_MASTER[s.code].length).toBeGreaterThan(0);
    }
  });

  it("maps MVP pilot cities to their exact state and district", () => {
    expect(findLocationByCity("orai")).toEqual({
      stateCode: "UP",
      district: "Jalaun",
      city: "Orai",
    });
    expect(findLocationByCity("Jhansi")).toEqual({
      stateCode: "UP",
      district: "Jhansi",
      city: "Jhansi",
    });
    expect(findLocationByCity("Gwalior")).toEqual({
      stateCode: "MP",
      district: "Gwalior",
      city: "Gwalior",
    });
    expect(findLocationByCity("Guna")).toEqual({
      stateCode: "MP",
      district: "Guna",
      city: "Guna",
    });
    expect(findLocationByCity("Shivpuri")).toEqual({
      stateCode: "MP",
      district: "Shivpuri",
      city: "Shivpuri",
    });
  });

  it("merges custom admin location rows with built-in entries", () => {
    const merged = buildLocationEntries([
      {
        locationId: "LOC-000001",
        stateCode: "MP",
        district: "Gwalior",
        city: "Murar Cantt",
        active: true,
      },
      {
        locationId: "LOC-000002",
        stateCode: "MP",
        district: "Gwalior",
        city: "Inactive Town",
        active: false,
      },
    ]);

    const gwaliorCities = citiesForDistrict("MP", "Gwalior", merged);
    expect(gwaliorCities).toContain("Gwalior");
    expect(gwaliorCities).toContain("Murar Cantt");
    expect(gwaliorCities).not.toContain("Inactive Town");
    expect(allMasterCities(merged)).toContain("Murar Cantt");
  });
});
