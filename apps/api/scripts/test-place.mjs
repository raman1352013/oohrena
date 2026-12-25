// The cities the test scripts can work in; TEST_CITY=Orai or TEST_CITY=Gwalior chooses one. Orai is the launch city (the
// rehearsal's default), Gwalior the city of the demo data (the campaign's default). The GSTINs are made up, with a right
// check digit; city, district, state, PIN and GSTIN of a place belong together.
const PLACES = {
  Orai: { stateCode: "UP", district: "Jalaun", city: "Orai", area: "Station Road", pin: "285001", lat: 25.9899, lng: 79.4504, gstin: "09ABCDE1234F1ZY" },
  Gwalior: { stateCode: "MP", district: "Gwalior", city: "Gwalior", area: "Phoolbagh", pin: "474001", lat: 26.2183, lng: 78.1828, gstin: "23ABCDE1234F1Z8" },
};

export function testPlace(usual) {
  const city = process.env.TEST_CITY || usual;
  if (!PLACES[city]) throw new Error(`TEST_CITY is ${city}; choose one of ${Object.keys(PLACES).join(", ")}`);
  return PLACES[city];
}
