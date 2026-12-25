import { z } from "zod";

/**
 * Indian states and union territories with two-letter codes (ISO 3166-2:IN, 2023 revision).
 * Addresses and vendor territory store the code, never free text, so vendors can later be
 * placed in the Super Vendor territory tree without cleanup.
 */
export const INDIAN_STATES = [
  { code: "AP", name: "Andhra Pradesh" },
  { code: "AR", name: "Arunachal Pradesh" },
  { code: "AS", name: "Assam" },
  { code: "BR", name: "Bihar" },
  { code: "CG", name: "Chhattisgarh" },
  { code: "GA", name: "Goa" },
  { code: "GJ", name: "Gujarat" },
  { code: "HR", name: "Haryana" },
  { code: "HP", name: "Himachal Pradesh" },
  { code: "JH", name: "Jharkhand" },
  { code: "KA", name: "Karnataka" },
  { code: "KL", name: "Kerala" },
  { code: "MP", name: "Madhya Pradesh" },
  { code: "MH", name: "Maharashtra" },
  { code: "MN", name: "Manipur" },
  { code: "ML", name: "Meghalaya" },
  { code: "MZ", name: "Mizoram" },
  { code: "NL", name: "Nagaland" },
  { code: "OD", name: "Odisha" },
  { code: "PB", name: "Punjab" },
  { code: "RJ", name: "Rajasthan" },
  { code: "SK", name: "Sikkim" },
  { code: "TN", name: "Tamil Nadu" },
  { code: "TS", name: "Telangana" },
  { code: "TR", name: "Tripura" },
  { code: "UP", name: "Uttar Pradesh" },
  { code: "UK", name: "Uttarakhand" },
  { code: "WB", name: "West Bengal" },
  { code: "AN", name: "Andaman and Nicobar Islands" },
  { code: "CH", name: "Chandigarh" },
  { code: "DH", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "DL", name: "Delhi" },
  { code: "JK", name: "Jammu and Kashmir" },
  { code: "LA", name: "Ladakh" },
  { code: "LD", name: "Lakshadweep" },
  { code: "PY", name: "Puducherry" },
] as const;

export type StateCode = (typeof INDIAN_STATES)[number]["code"];
export const STATE_CODES = INDIAN_STATES.map((s) => s.code) as [StateCode, ...StateCode[]];
export const stateName = (code: StateCode): string => INDIAN_STATES.find((s) => s.code === code)?.name ?? code;
/** The state a stored text means, by name or code ("Uttar Pradesh", "up"); null when it is neither. */
export function stateCodeOf(text: string | null | undefined): StateCode | null {
  const t = (text ?? "").trim().toLowerCase();
  return INDIAN_STATES.find((s) => s.code.toLowerCase() === t || s.name.toLowerCase() === t)?.code ?? null;
}

export const stateCode = z.enum(STATE_CODES, { error: "Choose a state" });
export const PIN_RE = /^[1-9][0-9]{5}$/;
export const pinCode = z.string().trim().regex(PIN_RE, "Enter a valid 6-digit PIN code");

export type DistrictMaster = {
  district: string;
  cities: readonly string[];
};

export type LocationMasterEntry = {
  locationId?: string | undefined;
  stateCode: StateCode;
  stateName: string;
  zone: string;
  district: string;
  city: string;
  area?: string | undefined;
  source: "builtin" | "custom";
  active: boolean;
};

export type CustomLocationRow = {
  locationId: string;
  stateCode: StateCode;
  zone?: string | undefined;
  district: string;
  city: string;
  area?: string | undefined;
  active: boolean;
};

export const locationMasterCreateInput = z
  .object({
    stateCode,
    zone: z.string().trim().min(2, "Zone must be at least 2 characters").max(80).optional(),
    district: z.string({ error: "District is required" }).trim().min(2, "District is required").max(80),
    city: z.string({ error: "City is required" }).trim().min(2, "City is required").max(80),
    area: z.string().trim().max(120).optional(),
  })
  .strict();

export type LocationMasterCreateInput = z.infer<typeof locationMasterCreateInput>;

export const locationMasterToggleInput = z
  .object({
    active: z.boolean(),
  })
  .strict();

/** Regional zones for major states (data-driven default; Admin can specify any custom zone). */
const DISTRICT_ZONES: Partial<Record<StateCode, Record<string, string>>> = {
  UP: {
    jalaun: "Bundelkhand",
    jhansi: "Bundelkhand",
    lalitpur: "Bundelkhand",
    banda: "Bundelkhand",
    chitrakoot: "Bundelkhand",
    hamirpur: "Bundelkhand",
    mahoba: "Bundelkhand",
    "gautam buddha nagar": "Western UP / NCR",
    ghaziabad: "Western UP / NCR",
    meerut: "Western UP / NCR",
    agra: "Western UP / Braj",
    mathura: "Western UP / Braj",
    lucknow: "Central UP / Awadh",
    "kanpur nagar": "Central UP / Awadh",
    "kanpur dehat": "Central UP / Awadh",
    unnao: "Central UP / Awadh",
    varanasi: "Eastern UP / Purvanchal",
    prayagraj: "Eastern UP / Purvanchal",
    gorakhpur: "Eastern UP / Purvanchal",
    ayodhya: "Eastern UP / Purvanchal",
  },
  MP: {
    gwalior: "Gwalior-Chambal",
    morena: "Gwalior-Chambal",
    bhind: "Gwalior-Chambal",
    datia: "Gwalior-Chambal",
    shivpuri: "Gwalior-Chambal",
    guna: "Gwalior-Chambal",
    ashoknagar: "Gwalior-Chambal",
    sheopur: "Gwalior-Chambal",
    bhopal: "Central MP / Bhopal",
    indore: "Malwa-Nimar",
    ujjain: "Malwa-Nimar",
    jabalpur: "Mahakoshal",
    rewa: "Vindhya",
    satna: "Vindhya",
  },
  MH: {
    "mumbai city": "Konkan / MMR",
    "mumbai suburban": "Konkan / MMR",
    thane: "Konkan / MMR",
    pune: "Western Maharashtra",
    nagpur: "Vidarbha",
    nashik: "North Maharashtra",
  },
  DL: {
    "central delhi": "Delhi NCR",
    "new delhi": "Delhi NCR",
    "south delhi": "Delhi NCR",
    "east delhi": "Delhi NCR",
    "west delhi": "Delhi NCR",
    "north delhi": "Delhi NCR",
  },
};

export function zoneForDistrict(code: StateCode, district: string): string {
  const mapped = DISTRICT_ZONES[code]?.[district.trim().toLowerCase()];
  return mapped ?? `${stateName(code)} General`;
}

/**
 * Built-in India State -> District -> Cities master hierarchy: every district (24 Dec 2026) with its headquarters and
 * larger towns; Uttar Pradesh and Madhya Pradesh town by town. Forms offer only these cities, so somebody from a
 * smaller town chooses the nearest one and writes the town in the address.
 * Admins can add more custom Districts/Cities via Admin Location Masters, which merge with this base.
 */
export const INDIA_GEO_MASTER: Record<StateCode, readonly DistrictMaster[]> = {
  MP: [
    { district: "Agar Malwa", cities: ["Agar", "Susner", "Nalkheda"] },
    { district: "Alirajpur", cities: ["Alirajpur", "Jobat", "Bhabra"] },
    { district: "Anuppur", cities: ["Anuppur", "Kotma", "Amarkantak", "Jaithari"] },
    { district: "Ashoknagar", cities: ["Ashoknagar", "Chanderi", "Mungaoli"] },
    { district: "Balaghat", cities: ["Balaghat", "Baihar", "Wara Seoni", "Katangi"] },
    { district: "Barwani", cities: ["Barwani", "Sendhwa", "Anjad", "Rajpur"] },
    { district: "Betul", cities: ["Betul", "Sarni", "Multai", "Amla"] },
    { district: "Bhind", cities: ["Bhind", "Gohad", "Mehgaon", "Lahar"] },
    { district: "Bhopal", cities: ["Bhopal", "Berasia", "Kolar"] },
    { district: "Burhanpur", cities: ["Burhanpur", "Nepanagar", "Khaknar"] },
    { district: "Chhatarpur", cities: ["Chhatarpur", "Khajuraho", "Nowgong", "Bijawar"] },
    { district: "Chhindwara", cities: ["Chhindwara", "Parasia", "Sausar", "Amarwara"] },
    { district: "Damoh", cities: ["Damoh", "Hatta", "Patharia", "Tendukheda"] },
    { district: "Datia", cities: ["Datia", "Seondha", "Bhander"] },
    { district: "Dewas", cities: ["Dewas", "Sonkatch", "Kannod", "Bagli"] },
    { district: "Dhar", cities: ["Dhar", "Pithampur", "Mandu", "Manawar"] },
    { district: "Dindori", cities: ["Dindori", "Shahpura"] },
    { district: "Guna", cities: ["Guna", "Raghogarh", "Aron", "Chachoda", "Kumbhraj"] },
    { district: "Gwalior", cities: ["Gwalior", "Dabra", "Bhitarwar", "Tekanpur"] },
    { district: "Harda", cities: ["Harda", "Timarni", "Khirkiya"] },
    { district: "Indore", cities: ["Indore", "Mhow", "Sanwer", "Depalpur"] },
    { district: "Jabalpur", cities: ["Jabalpur", "Sihora", "Patan", "Panagar"] },
    { district: "Jhabua", cities: ["Jhabua", "Meghnagar", "Thandla", "Petlawad"] },
    { district: "Katni", cities: ["Katni", "Vijayraghavgarh", "Barhi", "Bahoriband"] },
    { district: "Khandwa", cities: ["Khandwa", "Omkareshwar", "Pandhana", "Harsud"] },
    { district: "Khargone", cities: ["Khargone", "Maheshwar", "Barwaha", "Sanawad"] },
    { district: "Maihar", cities: ["Maihar", "Amarpatan", "Ramnagar"] },
    { district: "Mandla", cities: ["Mandla", "Nainpur", "Niwas", "Bichhiya"] },
    { district: "Mandsaur", cities: ["Mandsaur", "Garoth", "Sitamau", "Shamgarh"] },
    { district: "Mauganj", cities: ["Mauganj", "Hanumana", "Naigarhi"] },
    { district: "Morena", cities: ["Morena", "Ambah", "Porsa", "Sabalgarh", "Joura"] },
    { district: "Narmadapuram", cities: ["Narmadapuram", "Itarsi", "Pipariya", "Sohagpur"] },
    { district: "Narsinghpur", cities: ["Narsinghpur", "Gadarwara", "Kareli", "Gotegaon"] },
    { district: "Neemuch", cities: ["Neemuch", "Manasa", "Jawad"] },
    { district: "Niwari", cities: ["Niwari", "Orchha", "Prithvipur"] },
    { district: "Pandhurna", cities: ["Pandhurna", "Sausar"] },
    { district: "Panna", cities: ["Panna", "Pawai", "Ajaygarh", "Gunnor"] },
    { district: "Raisen", cities: ["Raisen", "Mandideep", "Obedullaganj", "Bareli"] },
    { district: "Rajgarh", cities: ["Rajgarh", "Biaora", "Narsinghgarh", "Sarangpur"] },
    { district: "Ratlam", cities: ["Ratlam", "Jaora", "Alot", "Sailana"] },
    { district: "Rewa", cities: ["Rewa", "Govindgarh", "Sirmour", "Teonthar"] },
    { district: "Sagar", cities: ["Sagar", "Bina", "Khurai", "Rehli"] },
    { district: "Satna", cities: ["Satna", "Nagod", "Chitrakoot (MP)", "Rampur Baghelan"] },
    { district: "Sehore", cities: ["Sehore", "Ashta", "Budni", "Ichhawar"] },
    { district: "Seoni", cities: ["Seoni", "Lakhnadon", "Barghat", "Keolari"] },
    { district: "Shahdol", cities: ["Shahdol", "Beohari", "Burhar", "Jaisinghnagar"] },
    { district: "Shajapur", cities: ["Shajapur", "Shujalpur", "Kalapipal"] },
    { district: "Sheopur", cities: ["Sheopur", "Vijaypur", "Karahal"] },
    { district: "Shivpuri", cities: ["Shivpuri", "Karera", "Pichhore", "Kolaras", "Pohri"] },
    { district: "Sidhi", cities: ["Sidhi", "Churhat", "Majhauli", "Rampur Naikin"] },
    { district: "Singrauli", cities: ["Waidhan", "Singrauli", "Chitrangi", "Deosar"] },
    { district: "Tikamgarh", cities: ["Tikamgarh", "Jatara", "Palera", "Baldeogarh"] },
    { district: "Ujjain", cities: ["Ujjain", "Nagda", "Barnagar", "Mahidpur", "Khachrod"] },
    { district: "Umaria", cities: ["Umaria", "Pali", "Manpur"] },
    { district: "Vidisha", cities: ["Vidisha", "Ganj Basoda", "Sironj", "Kurwai"] },
  ],
  UP: [
    { district: "Agra", cities: ["Agra", "Fatehabad", "Etmadpur", "Kiraoli"] },
    { district: "Aligarh", cities: ["Aligarh", "Khair", "Atrauli", "Iglas"] },
    { district: "Ambedkar Nagar", cities: ["Akbarpur", "Tanda", "Jalalpur"] },
    { district: "Amethi", cities: ["Gauriganj", "Amethi", "Musafirkhana"] },
    { district: "Amroha", cities: ["Amroha", "Gajraula", "Hasanpur"] },
    { district: "Auraiya", cities: ["Auraiya", "Dibiyapur", "Bidhuna"] },
    { district: "Ayodhya", cities: ["Ayodhya", "Faizabad", "Rudauli", "Bikapur"] },
    { district: "Azamgarh", cities: ["Azamgarh", "Mubarakpur", "Phulpur", "Lalganj"] },
    { district: "Baghpat", cities: ["Baghpat", "Baraut", "Khekra"] },
    { district: "Bahraich", cities: ["Bahraich", "Nanpara", "Kaiserganj"] },
    { district: "Ballia", cities: ["Ballia", "Rasra", "Bansdih"] },
    { district: "Balrampur", cities: ["Balrampur", "Utraula", "Tulsipur"] },
    { district: "Banda", cities: ["Banda", "Atarra", "Baberu", "Naraini"] },
    { district: "Barabanki", cities: ["Barabanki", "Nawabganj", "Haidergarh", "Ramsanehighat"] },
    { district: "Bareilly", cities: ["Bareilly", "Aonla", "Baheri", "Faridpur"] },
    { district: "Basti", cities: ["Basti", "Harraiya", "Bhanpur"] },
    { district: "Bhadohi", cities: ["Gyanpur", "Bhadohi", "Aurai"] },
    { district: "Bijnor", cities: ["Bijnor", "Najibabad", "Dhampur", "Nagina"] },
    { district: "Budaun", cities: ["Budaun", "Sahaswan", "Bilsi", "Ujhani"] },
    { district: "Bulandshahr", cities: ["Bulandshahr", "Khurja", "Sikandrabad", "Anupshahr"] },
    { district: "Chandauli", cities: ["Chandauli", "Mughalsarai", "Sakaldiha"] },
    { district: "Chitrakoot", cities: ["Karwi", "Chitrakoot", "Manikpur", "Mau"] },
    { district: "Deoria", cities: ["Deoria", "Salempur", "Rudrapur", "Barhaj"] },
    { district: "Etah", cities: ["Etah", "Aliganj", "Jalesar"] },
    { district: "Etawah", cities: ["Etawah", "Saifai", "Bharthana", "Jaswantnagar"] },
    { district: "Farrukhabad", cities: ["Fatehgarh", "Farrukhabad", "Kaimganj"] },
    { district: "Fatehpur", cities: ["Fatehpur", "Bindki", "Khaga"] },
    { district: "Firozabad", cities: ["Firozabad", "Shikohabad", "Tundla", "Sirsaganj"] },
    { district: "Gautam Buddha Nagar", cities: ["Noida", "Greater Noida", "Dadri", "Jewar"] },
    { district: "Ghaziabad", cities: ["Ghaziabad", "Loni", "Modinagar", "Muradnagar"] },
    { district: "Ghazipur", cities: ["Ghazipur", "Saidpur", "Zamania", "Mohammadabad"] },
    { district: "Gonda", cities: ["Gonda", "Colonelganj", "Mankapur", "Nawabganj"] },
    { district: "Gorakhpur", cities: ["Gorakhpur", "Sahjanwa", "Chauri Chaura", "Bansgaon"] },
    { district: "Hamirpur", cities: ["Hamirpur", "Rath", "Maudaha", "Kurara"] },
    { district: "Hapur", cities: ["Hapur", "Pilkhuwa", "Garhmukteshwar"] },
    { district: "Hardoi", cities: ["Hardoi", "Sandila", "Shahabad", "Bilgram"] },
    { district: "Hathras", cities: ["Hathras", "Sikandra Rao", "Sadabad"] },
    { district: "Jalaun", cities: ["Orai", "Jalaun", "Kalpi", "Konch", "Madhogarh"] },
    { district: "Jaunpur", cities: ["Jaunpur", "Shahganj", "Machhlishahr", "Mariahu"] },
    { district: "Jhansi", cities: ["Jhansi", "Mauranipur", "Babina", "Moth", "Garautha"] },
    { district: "Kannauj", cities: ["Kannauj", "Chhibramau", "Tirwa"] },
    { district: "Kanpur Dehat", cities: ["Akbarpur", "Pukhrayan", "Rura", "Sikandra"] },
    { district: "Kanpur Nagar", cities: ["Kanpur", "Bithoor", "Ghatampur", "Bilhaur"] },
    { district: "Kasganj", cities: ["Kasganj", "Soron", "Patiyali"] },
    { district: "Kaushambi", cities: ["Manjhanpur", "Sirathu", "Chail"] },
    { district: "Kushinagar", cities: ["Padrauna", "Kushinagar", "Kasya", "Hata"] },
    { district: "Lakhimpur Kheri", cities: ["Lakhimpur", "Gola Gokarannath", "Palia Kalan", "Mohammadi"] },
    { district: "Lalitpur", cities: ["Lalitpur", "Talbehat", "Mahroni", "Pali"] },
    { district: "Lucknow", cities: ["Lucknow", "Malihabad", "Mohanlalganj", "Bakshi Ka Talab"] },
    { district: "Maharajganj", cities: ["Maharajganj", "Nautanwa", "Nichlaul"] },
    { district: "Mahoba", cities: ["Mahoba", "Charkhari", "Kulpahar"] },
    { district: "Mainpuri", cities: ["Mainpuri", "Bhongaon", "Karhal"] },
    { district: "Mathura", cities: ["Mathura", "Vrindavan", "Kosi Kalan", "Goverdhan"] },
    { district: "Mau", cities: ["Mau", "Ghosi", "Muhammadabad Gohna"] },
    { district: "Meerut", cities: ["Meerut", "Mawana", "Sardhana", "Modipuram"] },
    { district: "Mirzapur", cities: ["Mirzapur", "Chunar", "Vindhyachal", "Marihan"] },
    { district: "Moradabad", cities: ["Moradabad", "Thakurdwara", "Bilari", "Kanth"] },
    { district: "Muzaffarnagar", cities: ["Muzaffarnagar", "Khatauli", "Budhana", "Jansath"] },
    { district: "Pilibhit", cities: ["Pilibhit", "Bisalpur", "Puranpur"] },
    { district: "Pratapgarh", cities: ["Pratapgarh", "Kunda", "Patti", "Lalganj"] },
    { district: "Prayagraj", cities: ["Prayagraj", "Phulpur", "Naini", "Soraon", "Handia"] },
    { district: "Raebareli", cities: ["Raebareli", "Lalganj", "Salon", "Unchahar"] },
    { district: "Rampur", cities: ["Rampur", "Bilaspur", "Milak", "Suar"] },
    { district: "Saharanpur", cities: ["Saharanpur", "Deoband", "Nakur", "Behat"] },
    { district: "Sambhal", cities: ["Sambhal", "Chandausi", "Bahjoi"] },
    { district: "Sant Kabir Nagar", cities: ["Khalilabad", "Mehdawal", "Dhanghata"] },
    { district: "Shahjahanpur", cities: ["Shahjahanpur", "Tilhar", "Jalalabad", "Powayan"] },
    { district: "Shamli", cities: ["Shamli", "Kairana", "Thana Bhawan"] },
    { district: "Shravasti", cities: ["Bhinga", "Ikauna"] },
    { district: "Siddharthnagar", cities: ["Naugarh", "Bansi", "Domariyaganj", "Shohratgarh"] },
    { district: "Sitapur", cities: ["Sitapur", "Biswan", "Mahmudabad", "Laharpur"] },
    { district: "Sonbhadra", cities: ["Robertsganj", "Renukoot", "Obra", "Anpara"] },
    { district: "Sultanpur", cities: ["Sultanpur", "Kadipur", "Lambhua"] },
    { district: "Unnao", cities: ["Unnao", "Shuklaganj", "Bangarmau", "Purwa"] },
    { district: "Varanasi", cities: ["Varanasi", "Ramnagar", "Pindra", "Sarnath"] },
  ],
  DL: [
    { district: "Central Delhi", cities: ["Connaught Place", "Karol Bagh", "Daryaganj"] },
    { district: "East Delhi", cities: ["Preet Vihar", "Laxmi Nagar", "Mayur Vihar"] },
    { district: "New Delhi", cities: ["New Delhi", "Chanakyapuri", "Vasant Vihar"] },
    { district: "North Delhi", cities: ["Civil Lines", "Model Town", "Alipur"] },
    { district: "North East Delhi", cities: ["Seelampur", "Shahdara"] },
    { district: "North West Delhi", cities: ["Rohini", "Pitampura", "Kanjhawala"] },
    { district: "Shahdara", cities: ["Shahdara", "Dilshad Garden", "Vivek Vihar"] },
    { district: "South Delhi", cities: ["Saket", "Hauz Khas", "Mehrauli", "Greater Kailash"] },
    { district: "South East Delhi", cities: ["Defence Colony", "Kalkaji", "Okhla"] },
    { district: "South West Delhi", cities: ["Dwarka", "Najafgarh", "Kapashera"] },
    { district: "West Delhi", cities: ["Rajouri Garden", "Janakpuri", "Punjabi Bagh"] },
  ],
  MH: [
    { district: "Mumbai City", cities: ["Mumbai", "Dadar", "Lower Parel", "Colaba"] },
    { district: "Mumbai Suburban", cities: ["Andheri", "Bandra", "Borivali", "Goregaon"] },
    { district: "Pune", cities: ["Pune", "Pimpri-Chinchwad", "Baramati", "Lonavala"] },
    { district: "Nagpur", cities: ["Nagpur", "Kamptee", "Hingna", "Katol"] },
    { district: "Thane", cities: ["Thane", "Kalyan", "Dombivli", "Bhiwandi", "Ulhasnagar"] },
    { district: "Nashik", cities: ["Nashik", "Malegaon", "Sinnar", "Igatpuri"] },
    { district: "Chhatrapati Sambhajinagar", cities: ["Aurangabad", "Paithan", "Vaijapur"] },
    { district: "Kolhapur", cities: ["Kolhapur", "Ichalkaranji", "Karvir"] },
    { district: "Solapur", cities: ["Solapur", "Pandharpur", "Barshi"] },
    { district: "Amravati", cities: ["Amravati", "Achalpur", "Warud"] },
    { district: "Raigad", cities: ["Panvel", "Alibaug", "Khopoli"] },
    { district: "Satara", cities: ["Satara", "Karad", "Wai"] },
    { district: "Ahilyanagar", cities: ["Ahilyanagar", "Shirdi", "Sangamner"] },
    { district: "Akola", cities: ["Akola"] },
    { district: "Beed", cities: ["Beed"] },
    { district: "Bhandara", cities: ["Bhandara"] },
    { district: "Buldhana", cities: ["Buldhana", "Khamgaon"] },
    { district: "Chandrapur", cities: ["Chandrapur", "Ballarpur"] },
    { district: "Dharashiv", cities: ["Dharashiv"] },
    { district: "Dhule", cities: ["Dhule", "Shirpur"] },
    { district: "Gadchiroli", cities: ["Gadchiroli"] },
    { district: "Gondia", cities: ["Gondia"] },
    { district: "Hingoli", cities: ["Hingoli"] },
    { district: "Jalgaon", cities: ["Jalgaon", "Bhusawal"] },
    { district: "Jalna", cities: ["Jalna"] },
    { district: "Latur", cities: ["Latur", "Udgir"] },
    { district: "Nanded", cities: ["Nanded"] },
    { district: "Nandurbar", cities: ["Nandurbar"] },
    { district: "Palghar", cities: ["Palghar", "Vasai", "Virar", "Boisar"] },
    { district: "Parbhani", cities: ["Parbhani"] },
    { district: "Ratnagiri", cities: ["Ratnagiri", "Chiplun"] },
    { district: "Sangli", cities: ["Sangli", "Miraj"] },
    { district: "Sindhudurg", cities: ["Oros", "Kudal", "Sawantwadi"] },
    { district: "Wardha", cities: ["Wardha", "Hinganghat"] },
    { district: "Washim", cities: ["Washim"] },
    { district: "Yavatmal", cities: ["Yavatmal"] },
  ],
  RJ: [
    { district: "Jaipur", cities: ["Jaipur", "Shahpura", "Chomu", "Sanganer"] },
    { district: "Jodhpur", cities: ["Jodhpur", "Phalodi", "Bilara"] },
    { district: "Udaipur", cities: ["Udaipur", "Salumbar", "Vallabhnagar"] },
    { district: "Kota", cities: ["Kota", "Ramganj Mandi", "Sangod"] },
    { district: "Ajmer", cities: ["Ajmer", "Pushkar", "Kishangarh", "Beawar"] },
    { district: "Alwar", cities: ["Alwar", "Bhiwadi", "Neemrana", "Behror"] },
    { district: "Bikaner", cities: ["Bikaner", "Nokha", "Lunkaransar"] },
    { district: "Bhilwara", cities: ["Bhilwara", "Shahpura", "Mandalgarh"] },
    { district: "Sikar", cities: ["Sikar", "Fatehpur", "Neem Ka Thana"] },
    { district: "Bharatpur", cities: ["Bharatpur", "Deeg", "Bayana"] },
    { district: "Balotra", cities: ["Balotra"] },
    { district: "Banswara", cities: ["Banswara"] },
    { district: "Baran", cities: ["Baran"] },
    { district: "Barmer", cities: ["Barmer"] },
    { district: "Beawar", cities: ["Beawar"] },
    { district: "Bundi", cities: ["Bundi"] },
    { district: "Chittorgarh", cities: ["Chittorgarh", "Nimbahera"] },
    { district: "Churu", cities: ["Churu", "Sujangarh"] },
    { district: "Dausa", cities: ["Dausa"] },
    { district: "Deeg", cities: ["Deeg"] },
    { district: "Dholpur", cities: ["Dholpur"] },
    { district: "Didwana-Kuchaman", cities: ["Didwana", "Kuchaman City", "Makrana"] },
    { district: "Dungarpur", cities: ["Dungarpur"] },
    { district: "Hanumangarh", cities: ["Hanumangarh"] },
    { district: "Jaisalmer", cities: ["Jaisalmer", "Pokaran"] },
    { district: "Jalore", cities: ["Jalore", "Bhinmal"] },
    { district: "Jhalawar", cities: ["Jhalawar"] },
    { district: "Jhunjhunu", cities: ["Jhunjhunu", "Nawalgarh", "Pilani"] },
    { district: "Karauli", cities: ["Karauli", "Hindaun City"] },
    { district: "Khairthal-Tijara", cities: ["Khairthal", "Tijara"] },
    { district: "Kotputli-Behror", cities: ["Kotputli", "Behror"] },
    { district: "Nagaur", cities: ["Nagaur"] },
    { district: "Pali", cities: ["Pali"] },
    { district: "Phalodi", cities: ["Phalodi"] },
    { district: "Pratapgarh", cities: ["Pratapgarh"] },
    { district: "Rajsamand", cities: ["Rajsamand", "Nathdwara"] },
    { district: "Salumbar", cities: ["Salumbar"] },
    { district: "Sawai Madhopur", cities: ["Sawai Madhopur", "Gangapur City"] },
    { district: "Sirohi", cities: ["Sirohi", "Mount Abu", "Abu Road"] },
    { district: "Sri Ganganagar", cities: ["Sri Ganganagar", "Suratgarh"] },
    { district: "Tonk", cities: ["Tonk", "Newai"] },
  ],
  GJ: [
    { district: "Ahmedabad", cities: ["Ahmedabad", "Sanand", "Dholka", "Viramgam"] },
    { district: "Surat", cities: ["Surat", "Bardoli", "Hazira"] },
    { district: "Vadodara", cities: ["Vadodara", "Karjan", "Padra", "Savli"] },
    { district: "Rajkot", cities: ["Rajkot", "Gondal", "Jetpur"] },
    { district: "Gandhinagar", cities: ["Gandhinagar", "Kalol", "Dehgam"] },
    { district: "Bhavnagar", cities: ["Bhavnagar", "Mahuva", "Palitana"] },
    { district: "Jamnagar", cities: ["Jamnagar", "Dhrol", "Kalavad"] },
    { district: "Kutch", cities: ["Bhuj", "Gandhidham", "Mundra", "Anjar"] },
    { district: "Amreli", cities: ["Amreli", "Savarkundla"] },
    { district: "Anand", cities: ["Anand", "Khambhat"] },
    { district: "Aravalli", cities: ["Modasa"] },
    { district: "Banaskantha", cities: ["Palanpur", "Deesa"] },
    { district: "Bharuch", cities: ["Bharuch", "Ankleshwar"] },
    { district: "Botad", cities: ["Botad"] },
    { district: "Chhota Udaipur", cities: ["Chhota Udaipur"] },
    { district: "Dahod", cities: ["Dahod"] },
    { district: "Dang", cities: ["Ahwa"] },
    { district: "Devbhumi Dwarka", cities: ["Khambhalia", "Dwarka"] },
    { district: "Gir Somnath", cities: ["Veraval", "Kodinar"] },
    { district: "Junagadh", cities: ["Junagadh", "Keshod"] },
    { district: "Kheda", cities: ["Nadiad", "Kheda"] },
    { district: "Mahisagar", cities: ["Lunawada"] },
    { district: "Mehsana", cities: ["Mehsana", "Visnagar"] },
    { district: "Morbi", cities: ["Morbi", "Wankaner"] },
    { district: "Narmada", cities: ["Rajpipla"] },
    { district: "Navsari", cities: ["Navsari", "Bilimora"] },
    { district: "Panchmahal", cities: ["Godhra", "Halol"] },
    { district: "Patan", cities: ["Patan", "Sidhpur"] },
    { district: "Porbandar", cities: ["Porbandar"] },
    { district: "Sabarkantha", cities: ["Himatnagar", "Idar"] },
    { district: "Surendranagar", cities: ["Surendranagar", "Dhrangadhra"] },
    { district: "Tapi", cities: ["Vyara"] },
    { district: "Valsad", cities: ["Valsad", "Vapi"] },
    { district: "Vav-Tharad", cities: ["Tharad"] },
  ],
  KA: [
    { district: "Bengaluru Urban", cities: ["Bengaluru", "Yelahanka", "Anekal"] },
    { district: "Mysuru", cities: ["Mysuru", "Nanjangud", "Hunsur"] },
    { district: "Dakshina Kannada", cities: ["Mangaluru", "Puttur", "Bantwal"] },
    { district: "Dharwad", cities: ["Hubballi", "Dharwad", "Kalghatgi"] },
    { district: "Belagavi", cities: ["Belagavi", "Gokak", "Athani"] },
    { district: "Kalaburagi", cities: ["Kalaburagi", "Sedam", "Aland"] },
    { district: "Bagalkot", cities: ["Bagalkot", "Ilkal"] },
    { district: "Ballari", cities: ["Ballari"] },
    { district: "Bengaluru Rural", cities: ["Devanahalli", "Doddaballapura", "Hosakote", "Nelamangala"] },
    { district: "Bengaluru South", cities: ["Ramanagara", "Channapatna", "Kanakapura"] },
    { district: "Bidar", cities: ["Bidar"] },
    { district: "Chamarajanagar", cities: ["Chamarajanagar", "Kollegal"] },
    { district: "Chikkaballapur", cities: ["Chikkaballapur", "Chintamani"] },
    { district: "Chikkamagaluru", cities: ["Chikkamagaluru", "Kadur"] },
    { district: "Chitradurga", cities: ["Chitradurga", "Hiriyur"] },
    { district: "Davanagere", cities: ["Davanagere", "Harihar"] },
    { district: "Gadag", cities: ["Gadag"] },
    { district: "Hassan", cities: ["Hassan", "Arsikere"] },
    { district: "Haveri", cities: ["Haveri", "Ranebennur"] },
    { district: "Kodagu", cities: ["Madikeri"] },
    { district: "Kolar", cities: ["Kolar", "KGF"] },
    { district: "Koppal", cities: ["Koppal", "Gangavathi"] },
    { district: "Mandya", cities: ["Mandya", "Maddur"] },
    { district: "Raichur", cities: ["Raichur", "Sindhanur"] },
    { district: "Shivamogga", cities: ["Shivamogga", "Bhadravathi"] },
    { district: "Tumakuru", cities: ["Tumakuru", "Tiptur"] },
    { district: "Udupi", cities: ["Udupi", "Manipal", "Kundapura"] },
    { district: "Uttara Kannada", cities: ["Karwar", "Sirsi", "Dandeli"] },
    { district: "Vijayanagara", cities: ["Hosapete", "Hampi"] },
    { district: "Vijayapura", cities: ["Vijayapura"] },
    { district: "Yadgir", cities: ["Yadgir"] },
  ],
  TN: [
    { district: "Chennai", cities: ["Chennai", "Guindy", "Anna Nagar", "T. Nagar"] },
    { district: "Coimbatore", cities: ["Coimbatore", "Pollachi", "Mettupalayam"] },
    { district: "Madurai", cities: ["Madurai", "Melur", "Thirumangalam"] },
    { district: "Tiruchirappalli", cities: ["Tiruchirappalli", "Srirangam", "Manapparai"] },
    { district: "Salem", cities: ["Salem", "Mettur", "Attur"] },
    { district: "Tiruppur", cities: ["Tiruppur", "Avinashi", "Udumalaipettai"] },
    { district: "Ariyalur", cities: ["Ariyalur"] },
    { district: "Chengalpattu", cities: ["Chengalpattu", "Tambaram"] },
    { district: "Cuddalore", cities: ["Cuddalore", "Chidambaram", "Neyveli"] },
    { district: "Dharmapuri", cities: ["Dharmapuri"] },
    { district: "Dindigul", cities: ["Dindigul", "Palani", "Kodaikanal"] },
    { district: "Erode", cities: ["Erode", "Gobichettipalayam"] },
    { district: "Kallakurichi", cities: ["Kallakurichi"] },
    { district: "Kancheepuram", cities: ["Kancheepuram", "Sriperumbudur"] },
    { district: "Kanniyakumari", cities: ["Nagercoil", "Kanniyakumari"] },
    { district: "Karur", cities: ["Karur"] },
    { district: "Krishnagiri", cities: ["Krishnagiri", "Hosur"] },
    { district: "Mayiladuthurai", cities: ["Mayiladuthurai"] },
    { district: "Nagapattinam", cities: ["Nagapattinam"] },
    { district: "Namakkal", cities: ["Namakkal", "Tiruchengode"] },
    { district: "Nilgiris", cities: ["Ooty", "Coonoor"] },
    { district: "Perambalur", cities: ["Perambalur"] },
    { district: "Pudukkottai", cities: ["Pudukkottai"] },
    { district: "Ramanathapuram", cities: ["Ramanathapuram", "Rameswaram"] },
    { district: "Ranipet", cities: ["Ranipet", "Arakkonam"] },
    { district: "Sivaganga", cities: ["Sivaganga", "Karaikudi"] },
    { district: "Tenkasi", cities: ["Tenkasi"] },
    { district: "Thanjavur", cities: ["Thanjavur", "Kumbakonam"] },
    { district: "Theni", cities: ["Theni"] },
    { district: "Thoothukudi", cities: ["Thoothukudi", "Kovilpatti"] },
    { district: "Tirunelveli", cities: ["Tirunelveli"] },
    { district: "Tirupattur", cities: ["Tirupattur", "Ambur", "Vaniyambadi"] },
    { district: "Tiruvallur", cities: ["Tiruvallur", "Avadi"] },
    { district: "Tiruvannamalai", cities: ["Tiruvannamalai", "Arani"] },
    { district: "Tiruvarur", cities: ["Tiruvarur"] },
    { district: "Vellore", cities: ["Vellore"] },
    { district: "Viluppuram", cities: ["Viluppuram", "Tindivanam"] },
    { district: "Virudhunagar", cities: ["Virudhunagar", "Sivakasi", "Rajapalayam"] },
  ],
  TS: [
    { district: "Hyderabad", cities: ["Hyderabad", "Secunderabad", "Banjara Hills", "Hitech City"] },
    { district: "Rangareddy", cities: ["Shamshabad", "LB Nagar", "Rajendranagar"] },
    { district: "Medchal-Malkajgiri", cities: ["Kukatpally", "Uppal", "Alwal"] },
    { district: "Warangal", cities: ["Warangal", "Hanamkonda", "Kazipet"] },
    { district: "Nizamabad", cities: ["Nizamabad", "Bodhan", "Armoor"] },
    { district: "Karimnagar", cities: ["Karimnagar", "Huzurabad"] },
    { district: "Adilabad", cities: ["Adilabad"] },
    { district: "Bhadradri Kothagudem", cities: ["Kothagudem", "Bhadrachalam"] },
    { district: "Hanumakonda", cities: ["Hanamkonda"] },
    { district: "Jagtial", cities: ["Jagtial"] },
    { district: "Jangaon", cities: ["Jangaon"] },
    { district: "Jayashankar Bhupalpally", cities: ["Bhupalpally"] },
    { district: "Jogulamba Gadwal", cities: ["Gadwal"] },
    { district: "Kamareddy", cities: ["Kamareddy"] },
    { district: "Khammam", cities: ["Khammam"] },
    { district: "Kumuram Bheem Asifabad", cities: ["Asifabad", "Kagaznagar"] },
    { district: "Mahabubabad", cities: ["Mahabubabad"] },
    { district: "Mahabubnagar", cities: ["Mahabubnagar"] },
    { district: "Mancherial", cities: ["Mancherial", "Bellampalli"] },
    { district: "Medak", cities: ["Medak"] },
    { district: "Mulugu", cities: ["Mulugu"] },
    { district: "Nagarkurnool", cities: ["Nagarkurnool"] },
    { district: "Nalgonda", cities: ["Nalgonda", "Miryalaguda"] },
    { district: "Narayanpet", cities: ["Narayanpet"] },
    { district: "Nirmal", cities: ["Nirmal", "Bhainsa"] },
    { district: "Peddapalli", cities: ["Peddapalli", "Ramagundam"] },
    { district: "Rajanna Sircilla", cities: ["Sircilla"] },
    { district: "Sangareddy", cities: ["Sangareddy", "Patancheru", "Zaheerabad"] },
    { district: "Siddipet", cities: ["Siddipet"] },
    { district: "Suryapet", cities: ["Suryapet", "Kodad"] },
    { district: "Vikarabad", cities: ["Vikarabad", "Tandur"] },
    { district: "Wanaparthy", cities: ["Wanaparthy"] },
    { district: "Yadadri Bhuvanagiri", cities: ["Bhongir"] },
  ],
  AP: [
    { district: "Visakhapatnam", cities: ["Visakhapatnam", "Bheemunipatnam", "Anakapalle"] },
    { district: "NTR", cities: ["Vijayawada", "Jaggayyapeta", "Nandigama"] },
    { district: "Guntur", cities: ["Guntur", "Tenali", "Mangalagiri"] },
    { district: "Tirupati", cities: ["Tirupati", "Srikalahasti", "Renigunta"] },
    { district: "Kurnool", cities: ["Kurnool", "Adoni", "Yemmiganur"] },
    { district: "East Godavari", cities: ["Rajahmundry", "Kovvur"] },
    { district: "Alluri Sitharama Raju", cities: ["Paderu", "Araku Valley"] },
    { district: "Anakapalli", cities: ["Anakapalle", "Narsipatnam"] },
    { district: "Ananthapuramu", cities: ["Anantapur", "Guntakal", "Tadipatri"] },
    { district: "Annamayya", cities: ["Madanapalle", "Rayachoti"] },
    { district: "Bapatla", cities: ["Bapatla", "Chirala"] },
    { district: "Chittoor", cities: ["Chittoor", "Kuppam"] },
    { district: "Dr. B.R. Ambedkar Konaseema", cities: ["Amalapuram"] },
    { district: "Eluru", cities: ["Eluru", "Nuzvid"] },
    { district: "Kakinada", cities: ["Kakinada", "Tuni", "Pithapuram"] },
    { district: "Krishna", cities: ["Machilipatnam", "Gudivada"] },
    { district: "Markapuram", cities: ["Markapuram"] },
    { district: "Nandyal", cities: ["Nandyal"] },
    { district: "Nellore", cities: ["Nellore", "Kavali"] },
    { district: "Palnadu", cities: ["Narasaraopet", "Chilakaluripet"] },
    { district: "Parvathipuram Manyam", cities: ["Parvathipuram", "Salur"] },
    { district: "Polavaram", cities: ["Rampachodavaram"] },
    { district: "Prakasam", cities: ["Ongole"] },
    { district: "Sri Sathya Sai", cities: ["Puttaparthi", "Hindupur", "Dharmavaram"] },
    { district: "Srikakulam", cities: ["Srikakulam", "Palasa"] },
    { district: "Vizianagaram", cities: ["Vizianagaram", "Bobbili"] },
    { district: "West Godavari", cities: ["Bhimavaram", "Tadepalligudem", "Narasapuram"] },
    { district: "YSR Kadapa", cities: ["Kadapa", "Proddatur"] },
  ],
  WB: [
    { district: "Kolkata", cities: ["Kolkata", "Park Street", "Ballygunge"] },
    { district: "North 24 Parganas", cities: ["Salt Lake", "Barasat", "Barrackpore", "Dum Dum"] },
    { district: "Howrah", cities: ["Howrah", "Uluberia", "Bally"] },
    { district: "Darjeeling", cities: ["Siliguri", "Darjeeling", "Kurseong"] },
    { district: "Paschim Bardhaman", cities: ["Asansol", "Durgapur", "Raniganj"] },
    { district: "Alipurduar", cities: ["Alipurduar"] },
    { district: "Bankura", cities: ["Bankura"] },
    { district: "Birbhum", cities: ["Suri", "Bolpur"] },
    { district: "Cooch Behar", cities: ["Cooch Behar"] },
    { district: "Dakshin Dinajpur", cities: ["Balurghat"] },
    { district: "Hooghly", cities: ["Chinsurah", "Serampore", "Chandannagar"] },
    { district: "Jalpaiguri", cities: ["Jalpaiguri"] },
    { district: "Jhargram", cities: ["Jhargram"] },
    { district: "Kalimpong", cities: ["Kalimpong"] },
    { district: "Malda", cities: ["Malda"] },
    { district: "Murshidabad", cities: ["Baharampur"] },
    { district: "Nadia", cities: ["Krishnanagar", "Kalyani"] },
    { district: "Paschim Medinipur", cities: ["Midnapore", "Kharagpur"] },
    { district: "Purba Bardhaman", cities: ["Bardhaman", "Katwa"] },
    { district: "Purba Medinipur", cities: ["Tamluk", "Haldia"] },
    { district: "Purulia", cities: ["Purulia"] },
    { district: "South 24 Parganas", cities: ["Alipore", "Baruipur", "Diamond Harbour"] },
    { district: "Uttar Dinajpur", cities: ["Raiganj"] },
  ],
  HR: [
    { district: "Gurugram", cities: ["Gurugram", "Sohna", "Manesar", "Pataudi"] },
    { district: "Faridabad", cities: ["Faridabad", "Ballabhgarh"] },
    { district: "Panipat", cities: ["Panipat", "Samalkha"] },
    { district: "Ambala", cities: ["Ambala", "Ambala Cantt", "Naraingarh"] },
    { district: "Hisar", cities: ["Hisar", "Hansi"] },
    { district: "Karnal", cities: ["Karnal", "Gharaunda", "Assandh"] },
    { district: "Rohtak", cities: ["Rohtak", "Meham"] },
    { district: "Sonipat", cities: ["Sonipat", "Ganaur", "Gohana"] },
    { district: "Panchkula", cities: ["Panchkula", "Kalka", "Pinjore"] },
    { district: "Bhiwani", cities: ["Bhiwani"] },
    { district: "Charkhi Dadri", cities: ["Charkhi Dadri"] },
    { district: "Fatehabad", cities: ["Fatehabad", "Tohana"] },
    { district: "Hansi", cities: ["Hansi"] },
    { district: "Jhajjar", cities: ["Jhajjar", "Bahadurgarh"] },
    { district: "Jind", cities: ["Jind", "Narwana"] },
    { district: "Kaithal", cities: ["Kaithal"] },
    { district: "Kurukshetra", cities: ["Kurukshetra", "Pehowa"] },
    { district: "Mahendragarh", cities: ["Narnaul", "Mahendragarh"] },
    { district: "Nuh", cities: ["Nuh"] },
    { district: "Palwal", cities: ["Palwal", "Hodal"] },
    { district: "Rewari", cities: ["Rewari", "Dharuhera"] },
    { district: "Sirsa", cities: ["Sirsa", "Mandi Dabwali"] },
    { district: "Yamunanagar", cities: ["Yamunanagar", "Jagadhri"] },
  ],
  PB: [
    { district: "Ludhiana", cities: ["Ludhiana", "Khanna", "Jagraon"] },
    { district: "Amritsar", cities: ["Amritsar", "Ajnala", "Jandiala Guru"] },
    { district: "Jalandhar", cities: ["Jalandhar", "Nakodar", "Phillaur"] },
    { district: "SAS Nagar", cities: ["Mohali", "Zirakpur", "Kharar", "Derabassi"] },
    { district: "Patiala", cities: ["Patiala", "Rajpura", "Nabha"] },
    { district: "Bathinda", cities: ["Bathinda", "Rampura Phul"] },
    { district: "Barnala", cities: ["Barnala"] },
    { district: "Faridkot", cities: ["Faridkot", "Kotkapura"] },
    { district: "Fatehgarh Sahib", cities: ["Fatehgarh Sahib", "Mandi Gobindgarh", "Sirhind"] },
    { district: "Fazilka", cities: ["Fazilka", "Abohar"] },
    { district: "Firozpur", cities: ["Firozpur"] },
    { district: "Gurdaspur", cities: ["Gurdaspur", "Batala"] },
    { district: "Hoshiarpur", cities: ["Hoshiarpur", "Dasuya"] },
    { district: "Kapurthala", cities: ["Kapurthala", "Phagwara"] },
    { district: "Malerkotla", cities: ["Malerkotla"] },
    { district: "Mansa", cities: ["Mansa"] },
    { district: "Moga", cities: ["Moga"] },
    { district: "Pathankot", cities: ["Pathankot"] },
    { district: "Rupnagar", cities: ["Rupnagar", "Anandpur Sahib"] },
    { district: "Sangrur", cities: ["Sangrur", "Sunam"] },
    { district: "Shahid Bhagat Singh Nagar", cities: ["Nawanshahr", "Banga"] },
    { district: "Sri Muktsar Sahib", cities: ["Sri Muktsar Sahib", "Malout"] },
    { district: "Tarn Taran", cities: ["Tarn Taran"] },
  ],
  BR: [
    { district: "Patna", cities: ["Patna", "Danapur", "Barh", "Bihta"] },
    { district: "Gaya", cities: ["Gaya", "Bodh Gaya", "Sherghati"] },
    { district: "Muzaffarpur", cities: ["Muzaffarpur", "Motipur"] },
    { district: "Bhagalpur", cities: ["Bhagalpur", "Sultanganj", "Naugachhia"] },
    { district: "Darbhanga", cities: ["Darbhanga", "Laheriasarai"] },
    { district: "Purnia", cities: ["Purnia", "Kasba"] },
    { district: "Araria", cities: ["Araria", "Forbesganj"] },
    { district: "Arwal", cities: ["Arwal"] },
    { district: "Aurangabad", cities: ["Aurangabad"] },
    { district: "Banka", cities: ["Banka"] },
    { district: "Begusarai", cities: ["Begusarai", "Barauni"] },
    { district: "Bhojpur", cities: ["Arrah"] },
    { district: "Buxar", cities: ["Buxar", "Dumraon"] },
    { district: "East Champaran", cities: ["Motihari", "Raxaul"] },
    { district: "Gopalganj", cities: ["Gopalganj"] },
    { district: "Jamui", cities: ["Jamui"] },
    { district: "Jehanabad", cities: ["Jehanabad"] },
    { district: "Kaimur", cities: ["Bhabua", "Mohania"] },
    { district: "Katihar", cities: ["Katihar"] },
    { district: "Khagaria", cities: ["Khagaria"] },
    { district: "Kishanganj", cities: ["Kishanganj"] },
    { district: "Lakhisarai", cities: ["Lakhisarai"] },
    { district: "Madhepura", cities: ["Madhepura"] },
    { district: "Madhubani", cities: ["Madhubani"] },
    { district: "Munger", cities: ["Munger", "Jamalpur"] },
    { district: "Nalanda", cities: ["Bihar Sharif", "Rajgir"] },
    { district: "Nawada", cities: ["Nawada"] },
    { district: "Rohtas", cities: ["Sasaram", "Dehri"] },
    { district: "Saharsa", cities: ["Saharsa"] },
    { district: "Samastipur", cities: ["Samastipur"] },
    { district: "Saran", cities: ["Chhapra"] },
    { district: "Sheikhpura", cities: ["Sheikhpura"] },
    { district: "Sheohar", cities: ["Sheohar"] },
    { district: "Sitamarhi", cities: ["Sitamarhi"] },
    { district: "Siwan", cities: ["Siwan"] },
    { district: "Supaul", cities: ["Supaul"] },
    { district: "Vaishali", cities: ["Hajipur"] },
    { district: "West Champaran", cities: ["Bettiah", "Bagaha"] },
  ],
  CG: [
    { district: "Raipur", cities: ["Raipur", "Naya Raipur", "Arang", "Abhanpur"] },
    { district: "Durg", cities: ["Bhilai", "Durg", "Patan"] },
    { district: "Bilaspur", cities: ["Bilaspur", "Takhatpur", "Kota"] },
    { district: "Korba", cities: ["Korba", "Katghora"] },
    { district: "Raigarh", cities: ["Raigarh", "Kharsia"] },
    { district: "Bastar", cities: ["Jagdalpur", "Bastar"] },
    { district: "Balod", cities: ["Balod", "Dalli Rajhara"] },
    { district: "Baloda Bazar", cities: ["Baloda Bazar", "Bhatapara"] },
    { district: "Balrampur-Ramanujganj", cities: ["Balrampur", "Ramanujganj"] },
    { district: "Bemetara", cities: ["Bemetara"] },
    { district: "Bijapur", cities: ["Bijapur"] },
    { district: "Dantewada", cities: ["Dantewada"] },
    { district: "Dhamtari", cities: ["Dhamtari"] },
    { district: "Gariaband", cities: ["Gariaband"] },
    { district: "Gaurela-Pendra-Marwahi", cities: ["Gaurela", "Pendra"] },
    { district: "Janjgir-Champa", cities: ["Janjgir", "Champa"] },
    { district: "Jashpur", cities: ["Jashpur Nagar"] },
    { district: "Kabirdham", cities: ["Kawardha"] },
    { district: "Kanker", cities: ["Kanker"] },
    { district: "Khairagarh-Chhuikhadan-Gandai", cities: ["Khairagarh"] },
    { district: "Kondagaon", cities: ["Kondagaon"] },
    { district: "Koriya", cities: ["Baikunthpur"] },
    { district: "Mahasamund", cities: ["Mahasamund"] },
    { district: "Manendragarh-Chirmiri-Bharatpur", cities: ["Manendragarh", "Chirmiri"] },
    { district: "Mohla-Manpur-Ambagarh Chowki", cities: ["Mohla"] },
    { district: "Mungeli", cities: ["Mungeli"] },
    { district: "Narayanpur", cities: ["Narayanpur"] },
    { district: "Rajnandgaon", cities: ["Rajnandgaon", "Dongargarh"] },
    { district: "Sakti", cities: ["Sakti"] },
    { district: "Sarangarh-Bilaigarh", cities: ["Sarangarh"] },
    { district: "Sukma", cities: ["Sukma"] },
    { district: "Surajpur", cities: ["Surajpur"] },
    { district: "Surguja", cities: ["Ambikapur"] },
  ],
  OD: [
    { district: "Khordha", cities: ["Bhubaneswar", "Jatni", "Khordha"] },
    { district: "Cuttack", cities: ["Cuttack", "Athagarh", "Choudwar"] },
    { district: "Sundargarh", cities: ["Rourkela", "Sundargarh", "Rajgangpur"] },
    { district: "Ganjam", cities: ["Berhampur", "Chhatrapur"] },
    { district: "Sambalpur", cities: ["Sambalpur", "Burla"] },
    { district: "Puri", cities: ["Puri", "Konark"] },
    { district: "Angul", cities: ["Angul", "Talcher"] },
    { district: "Balangir", cities: ["Balangir", "Titlagarh"] },
    { district: "Balasore", cities: ["Balasore", "Jaleswar"] },
    { district: "Bargarh", cities: ["Bargarh"] },
    { district: "Bhadrak", cities: ["Bhadrak"] },
    { district: "Boudh", cities: ["Boudh"] },
    { district: "Deogarh", cities: ["Deogarh"] },
    { district: "Dhenkanal", cities: ["Dhenkanal"] },
    { district: "Gajapati", cities: ["Paralakhemundi"] },
    { district: "Jagatsinghpur", cities: ["Jagatsinghpur", "Paradip"] },
    { district: "Jajpur", cities: ["Jajpur", "Vyasanagar"] },
    { district: "Jharsuguda", cities: ["Jharsuguda", "Brajarajnagar"] },
    { district: "Kalahandi", cities: ["Bhawanipatna"] },
    { district: "Kandhamal", cities: ["Phulbani"] },
    { district: "Kendrapara", cities: ["Kendrapara"] },
    { district: "Kendujhar", cities: ["Kendujhar", "Barbil"] },
    { district: "Koraput", cities: ["Koraput", "Jeypore"] },
    { district: "Malkangiri", cities: ["Malkangiri"] },
    { district: "Mayurbhanj", cities: ["Baripada", "Rairangpur"] },
    { district: "Nabarangpur", cities: ["Nabarangpur"] },
    { district: "Nayagarh", cities: ["Nayagarh"] },
    { district: "Nuapada", cities: ["Nuapada"] },
    { district: "Rayagada", cities: ["Rayagada"] },
    { district: "Subarnapur", cities: ["Sonepur"] },
  ],
  KL: [
    { district: "Ernakulam", cities: ["Kochi", "Aluva", "Kakkanad", "Edappally"] },
    { district: "Thiruvananthapuram", cities: ["Thiruvananthapuram", "Neyyattinkara", "Attingal"] },
    { district: "Kozhikode", cities: ["Kozhikode", "Vadakara", "Koyilandy"] },
    { district: "Thrissur", cities: ["Thrissur", "Guruvayur", "Chalakudy"] },
    { district: "Kollam", cities: ["Kollam", "Karunagappally"] },
    { district: "Alappuzha", cities: ["Alappuzha", "Cherthala", "Kayamkulam"] },
    { district: "Idukki", cities: ["Painavu", "Thodupuzha", "Munnar"] },
    { district: "Kannur", cities: ["Kannur", "Thalassery"] },
    { district: "Kasaragod", cities: ["Kasaragod", "Kanhangad"] },
    { district: "Kottayam", cities: ["Kottayam", "Changanassery"] },
    { district: "Malappuram", cities: ["Malappuram", "Manjeri", "Tirur"] },
    { district: "Palakkad", cities: ["Palakkad", "Ottapalam"] },
    { district: "Pathanamthitta", cities: ["Pathanamthitta", "Thiruvalla"] },
    { district: "Wayanad", cities: ["Kalpetta", "Sulthan Bathery"] },
  ],
  AS: [
    { district: "Kamrup Metropolitan", cities: ["Guwahati", "Dispur"] },
    { district: "Dibrugarh", cities: ["Dibrugarh", "Naharkatiya"] },
    { district: "Cachar", cities: ["Silchar", "Lakhipur"] },
    { district: "Jorhat", cities: ["Jorhat", "Titabor"] },
    { district: "Nagaon", cities: ["Nagaon", "Hojai"] },
    { district: "Bajali", cities: ["Pathsala"] },
    { district: "Baksa", cities: ["Mushalpur"] },
    { district: "Barpeta", cities: ["Barpeta", "Barpeta Road"] },
    { district: "Biswanath", cities: ["Biswanath Chariali"] },
    { district: "Bongaigaon", cities: ["Bongaigaon"] },
    { district: "Charaideo", cities: ["Sonari"] },
    { district: "Chirang", cities: ["Kajalgaon"] },
    { district: "Darrang", cities: ["Mangaldoi"] },
    { district: "Dhemaji", cities: ["Dhemaji"] },
    { district: "Dhubri", cities: ["Dhubri"] },
    { district: "Dima Hasao", cities: ["Haflong"] },
    { district: "Goalpara", cities: ["Goalpara"] },
    { district: "Golaghat", cities: ["Golaghat", "Bokakhat"] },
    { district: "Hailakandi", cities: ["Hailakandi"] },
    { district: "Hojai", cities: ["Hojai", "Lanka"] },
    { district: "Kamrup", cities: ["Amingaon", "Rangia"] },
    { district: "Karbi Anglong", cities: ["Diphu"] },
    { district: "Karimganj", cities: ["Karimganj"] },
    { district: "Kokrajhar", cities: ["Kokrajhar"] },
    { district: "Lakhimpur", cities: ["North Lakhimpur"] },
    { district: "Majuli", cities: ["Garamur"] },
    { district: "Morigaon", cities: ["Morigaon"] },
    { district: "Nalbari", cities: ["Nalbari"] },
    { district: "Sivasagar", cities: ["Sivasagar"] },
    { district: "Sonitpur", cities: ["Tezpur"] },
    { district: "South Salmara-Mankachar", cities: ["Hatsingimari"] },
    { district: "Tamulpur", cities: ["Tamulpur"] },
    { district: "Tinsukia", cities: ["Tinsukia", "Digboi"] },
    { district: "Udalguri", cities: ["Udalguri"] },
    { district: "West Karbi Anglong", cities: ["Hamren"] },
  ],
  JH: [
    { district: "Ranchi", cities: ["Ranchi", "Kanke", "Bundu"] },
    { district: "East Singhbhum", cities: ["Jamshedpur", "Ghatshila"] },
    { district: "Dhanbad", cities: ["Dhanbad", "Jharia", "Sindri"] },
    { district: "Bokaro", cities: ["Bokaro Steel City", "Chas"] },
    { district: "Hazaribagh", cities: ["Hazaribagh", "Barhi"] },
    { district: "Chatra", cities: ["Chatra"] },
    { district: "Deoghar", cities: ["Deoghar", "Madhupur"] },
    { district: "Dumka", cities: ["Dumka"] },
    { district: "Garhwa", cities: ["Garhwa"] },
    { district: "Giridih", cities: ["Giridih"] },
    { district: "Godda", cities: ["Godda"] },
    { district: "Gumla", cities: ["Gumla"] },
    { district: "Jamtara", cities: ["Jamtara"] },
    { district: "Khunti", cities: ["Khunti"] },
    { district: "Koderma", cities: ["Koderma", "Jhumri Telaiya"] },
    { district: "Latehar", cities: ["Latehar"] },
    { district: "Lohardaga", cities: ["Lohardaga"] },
    { district: "Pakur", cities: ["Pakur"] },
    { district: "Palamu", cities: ["Daltonganj"] },
    { district: "Ramgarh", cities: ["Ramgarh"] },
    { district: "Sahibganj", cities: ["Sahibganj"] },
    { district: "Seraikela-Kharsawan", cities: ["Seraikela", "Adityapur"] },
    { district: "Simdega", cities: ["Simdega"] },
    { district: "West Singhbhum", cities: ["Chaibasa", "Chakradharpur"] },
  ],
  UK: [
    { district: "Dehradun", cities: ["Dehradun", "Rishikesh", "Mussoorie", "Vikasnagar"] },
    { district: "Haridwar", cities: ["Haridwar", "Roorkee", "Laksar"] },
    { district: "Nainital", cities: ["Haldwani", "Nainital", "Ramnagar"] },
    { district: "Udham Singh Nagar", cities: ["Rudrapur", "Kashipur", "Kichha"] },
    { district: "Almora", cities: ["Almora", "Ranikhet"] },
    { district: "Bageshwar", cities: ["Bageshwar"] },
    { district: "Chamoli", cities: ["Gopeshwar", "Joshimath"] },
    { district: "Champawat", cities: ["Champawat", "Tanakpur"] },
    { district: "Pauri Garhwal", cities: ["Pauri", "Kotdwar"] },
    { district: "Pithoragarh", cities: ["Pithoragarh"] },
    { district: "Rudraprayag", cities: ["Rudraprayag"] },
    { district: "Tehri Garhwal", cities: ["New Tehri"] },
    { district: "Uttarkashi", cities: ["Uttarkashi"] },
  ],
  HP: [
    { district: "Shimla", cities: ["Shimla", "Rampur", "Rohru"] },
    { district: "Kangra", cities: ["Dharamshala", "Kangra", "Palampur"] },
    { district: "Solan", cities: ["Solan", "Baddi", "Parwanoo"] },
    { district: "Kullu", cities: ["Kullu", "Manali"] },
    { district: "Mandi", cities: ["Mandi", "Sundernagar"] },
    { district: "Bilaspur", cities: ["Bilaspur"] },
    { district: "Chamba", cities: ["Chamba", "Dalhousie"] },
    { district: "Hamirpur", cities: ["Hamirpur"] },
    { district: "Kinnaur", cities: ["Reckong Peo"] },
    { district: "Lahaul and Spiti", cities: ["Keylong", "Kaza"] },
    { district: "Sirmaur", cities: ["Nahan", "Paonta Sahib"] },
    { district: "Una", cities: ["Una"] },
  ],
  GA: [
    { district: "North Goa", cities: ["Panaji", "Mapusa", "Calangute", "Porvorim"] },
    { district: "South Goa", cities: ["Margao", "Vasco da Gama", "Ponda"] },
    { district: "Kushavati", cities: ["Quepem", "Canacona", "Sanguem"] },
  ],
  JK: [
    { district: "Srinagar", cities: ["Srinagar", "Hazratbal"] },
    { district: "Jammu", cities: ["Jammu", "Akhnoor", "RS Pura"] },
    { district: "Udhampur", cities: ["Udhampur", "Katra"] },
    { district: "Anantnag", cities: ["Anantnag", "Pahalgam"] },
    { district: "Bandipora", cities: ["Bandipora"] },
    { district: "Baramulla", cities: ["Baramulla", "Sopore"] },
    { district: "Budgam", cities: ["Budgam"] },
    { district: "Doda", cities: ["Doda"] },
    { district: "Ganderbal", cities: ["Ganderbal"] },
    { district: "Kathua", cities: ["Kathua"] },
    { district: "Kishtwar", cities: ["Kishtwar"] },
    { district: "Kulgam", cities: ["Kulgam"] },
    { district: "Kupwara", cities: ["Kupwara"] },
    { district: "Poonch", cities: ["Poonch"] },
    { district: "Pulwama", cities: ["Pulwama"] },
    { district: "Rajouri", cities: ["Rajouri"] },
    { district: "Ramban", cities: ["Ramban"] },
    { district: "Reasi", cities: ["Reasi"] },
    { district: "Samba", cities: ["Samba"] },
    { district: "Shopian", cities: ["Shopian"] },
  ],
  LA: [
    { district: "Leh", cities: ["Leh", "Nubra"] },
    { district: "Kargil", cities: ["Kargil", "Zanskar"] },
    { district: "Changthang", cities: ["Nyoma"] },
    { district: "Drass", cities: ["Drass"] },
    { district: "Nubra", cities: ["Diskit"] },
    { district: "Sham", cities: ["Khalatse"] },
    { district: "Zanskar", cities: ["Padum"] },
  ],
  CH: [{ district: "Chandigarh", cities: ["Chandigarh", "Manimajra"] }],
  PY: [
    { district: "Puducherry", cities: ["Puducherry", "Oulgaret"] },
    { district: "Karaikal", cities: ["Karaikal"] },
    { district: "Mahe", cities: ["Mahe"] },
    { district: "Yanam", cities: ["Yanam"] },
  ],
  AN: [
    { district: "South Andaman", cities: ["Port Blair", "Sri Vijaya Puram"] },
    { district: "Nicobar", cities: ["Car Nicobar"] },
    { district: "North and Middle Andaman", cities: ["Mayabunder"] },
  ],
  DH: [
    { district: "Dadra and Nagar Haveli", cities: ["Silvassa"] },
    { district: "Daman", cities: ["Daman"] },
    { district: "Diu", cities: ["Diu"] },
  ],
  LD: [{ district: "Lakshadweep", cities: ["Kavaratti", "Agatti"] }],
  TR: [
    { district: "West Tripura", cities: ["Agartala", "Jirania"] },
    { district: "Dhalai", cities: ["Ambassa"] },
    { district: "Gomati", cities: ["Udaipur"] },
    { district: "Khowai", cities: ["Khowai"] },
    { district: "North Tripura", cities: ["Dharmanagar"] },
    { district: "Sepahijala", cities: ["Bishramganj"] },
    { district: "South Tripura", cities: ["Belonia"] },
    { district: "Unakoti", cities: ["Kailashahar"] },
  ],
  MN: [
    { district: "Imphal West", cities: ["Imphal", "Lamphelpat"] },
    { district: "Bishnupur", cities: ["Bishnupur"] },
    { district: "Chandel", cities: ["Chandel"] },
    { district: "Churachandpur", cities: ["Churachandpur"] },
    { district: "Imphal East", cities: ["Porompat"] },
    { district: "Jiribam", cities: ["Jiribam"] },
    { district: "Kakching", cities: ["Kakching"] },
    { district: "Kamjong", cities: ["Kamjong"] },
    { district: "Kangpokpi", cities: ["Kangpokpi"] },
    { district: "Noney", cities: ["Noney"] },
    { district: "Pherzawl", cities: ["Pherzawl"] },
    { district: "Senapati", cities: ["Senapati"] },
    { district: "Tamenglong", cities: ["Tamenglong"] },
    { district: "Tengnoupal", cities: ["Tengnoupal", "Moreh"] },
    { district: "Thoubal", cities: ["Thoubal"] },
    { district: "Ukhrul", cities: ["Ukhrul"] },
  ],
  ML: [
    { district: "East Khasi Hills", cities: ["Shillong", "Cherrapunji"] },
    { district: "East Garo Hills", cities: ["Williamnagar"] },
    { district: "East Jaintia Hills", cities: ["Khliehriat"] },
    { district: "Eastern West Khasi Hills", cities: ["Mairang"] },
    { district: "North Garo Hills", cities: ["Resubelpara"] },
    { district: "Ri Bhoi", cities: ["Nongpoh", "Byrnihat"] },
    { district: "South Garo Hills", cities: ["Baghmara"] },
    { district: "South West Garo Hills", cities: ["Ampati"] },
    { district: "South West Khasi Hills", cities: ["Mawkyrwat"] },
    { district: "West Garo Hills", cities: ["Tura"] },
    { district: "West Jaintia Hills", cities: ["Jowai"] },
    { district: "West Khasi Hills", cities: ["Nongstoin"] },
  ],
  MZ: [
    { district: "Aizawl", cities: ["Aizawl", "Sairang"] },
    { district: "Champhai", cities: ["Champhai"] },
    { district: "Hnahthial", cities: ["Hnahthial"] },
    { district: "Khawzawl", cities: ["Khawzawl"] },
    { district: "Kolasib", cities: ["Kolasib"] },
    { district: "Lawngtlai", cities: ["Lawngtlai"] },
    { district: "Lunglei", cities: ["Lunglei"] },
    { district: "Mamit", cities: ["Mamit"] },
    { district: "Saitual", cities: ["Saitual"] },
    { district: "Serchhip", cities: ["Serchhip"] },
    { district: "Siaha", cities: ["Siaha"] },
  ],
  NL: [
    { district: "Dimapur", cities: ["Dimapur", "Chumoukedima"] },
    { district: "Kohima", cities: ["Kohima"] },
    { district: "Chumoukedima", cities: ["Chumoukedima"] },
    { district: "Kiphire", cities: ["Kiphire"] },
    { district: "Longleng", cities: ["Longleng"] },
    { district: "Mokokchung", cities: ["Mokokchung"] },
    { district: "Mon", cities: ["Mon"] },
    { district: "Niuland", cities: ["Niuland"] },
    { district: "Noklak", cities: ["Noklak"] },
    { district: "Peren", cities: ["Peren"] },
    { district: "Phek", cities: ["Phek"] },
    { district: "Shamator", cities: ["Shamator"] },
    { district: "Tseminyu", cities: ["Tseminyu"] },
    { district: "Tuensang", cities: ["Tuensang"] },
    { district: "Wokha", cities: ["Wokha"] },
    { district: "Zunheboto", cities: ["Zunheboto"] },
  ],
  AR: [
    { district: "Papum Pare", cities: ["Itanagar", "Naharlagun"] },
    { district: "Anjaw", cities: ["Hawai"] },
    { district: "Bichom", cities: ["Napangphung"] },
    { district: "Changlang", cities: ["Changlang", "Miao"] },
    { district: "Dibang Valley", cities: ["Anini"] },
    { district: "East Kameng", cities: ["Seppa"] },
    { district: "East Siang", cities: ["Pasighat"] },
    { district: "Kamle", cities: ["Raga"] },
    { district: "Keyi Panyor", cities: ["Yachuli"] },
    { district: "Kra Daadi", cities: ["Palin"] },
    { district: "Kurung Kumey", cities: ["Koloriang"] },
    { district: "Lepa Rada", cities: ["Basar"] },
    { district: "Lohit", cities: ["Tezu"] },
    { district: "Longding", cities: ["Longding"] },
    { district: "Lower Dibang Valley", cities: ["Roing"] },
    { district: "Lower Siang", cities: ["Likabali"] },
    { district: "Lower Subansiri", cities: ["Ziro"] },
    { district: "Namsai", cities: ["Namsai"] },
    { district: "Pakke-Kessang", cities: ["Lemmi"] },
    { district: "Shi Yomi", cities: ["Tato"] },
    { district: "Siang", cities: ["Boleng"] },
    { district: "Tawang", cities: ["Tawang"] },
    { district: "Tirap", cities: ["Khonsa"] },
    { district: "Upper Siang", cities: ["Yingkiong"] },
    { district: "Upper Subansiri", cities: ["Daporijo"] },
    { district: "West Kameng", cities: ["Bomdila"] },
    { district: "West Siang", cities: ["Aalo"] },
  ],
  SK: [
    { district: "Gangtok", cities: ["Gangtok", "Rangpo"] },
    { district: "Gyalshing", cities: ["Gyalshing"] },
    { district: "Mangan", cities: ["Mangan"] },
    { district: "Namchi", cities: ["Namchi"] },
    { district: "Pakyong", cities: ["Pakyong"] },
    { district: "Soreng", cities: ["Soreng"] },
  ],
};

/** Merge built-in India location master with custom DB entries into a uniform 5-level hierarchy list. */
export function buildLocationEntries(customRows: CustomLocationRow[] = []): LocationMasterEntry[] {
  const map = new Map<string, LocationMasterEntry>();
  const key = (sc: StateCode, district: string, city: string, area?: string) =>
    `${sc}::${district.trim().toLowerCase()}::${city.trim().toLowerCase()}::${(area ?? "").trim().toLowerCase()}`;

  for (const st of INDIAN_STATES) {
    for (const d of INDIA_GEO_MASTER[st.code] ?? []) {
      const zone = zoneForDistrict(st.code, d.district);
      for (const city of d.cities) {
        map.set(key(st.code, d.district, city), {
          stateCode: st.code,
          stateName: st.name,
          zone,
          district: d.district,
          city,
          source: "builtin",
          active: true,
        });
      }
    }
  }

  for (const r of customRows) {
    const area = r.area?.trim() || undefined;
    const zone = r.zone?.trim() || zoneForDistrict(r.stateCode, r.district);
    map.set(key(r.stateCode, r.district, r.city, area), {
      locationId: r.locationId,
      stateCode: r.stateCode,
      stateName: stateName(r.stateCode),
      zone,
      district: r.district.trim(),
      city: r.city.trim(),
      ...(area ? { area } : {}),
      source: "custom",
      active: r.active,
    });
  }

  return [...map.values()].sort(
    (a, b) =>
      a.stateName.localeCompare(b.stateName) ||
      a.zone.localeCompare(b.zone) ||
      a.district.localeCompare(b.district) ||
      a.city.localeCompare(b.city) ||
      (a.area ?? "").localeCompare(b.area ?? ""),
  );
}

/** Distinct sorted active zones for a given state code. */
export function zonesForState(code: StateCode, entries?: readonly LocationMasterEntry[]): string[] {
  const list = entries ?? buildLocationEntries();
  const set = new Set<string>();
  for (const e of list) {
    if (e.active && e.stateCode === code && e.zone) set.add(e.zone);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Distinct sorted active areas for `(stateCode, district, city)`. */
export function areasForCity(
  code: StateCode,
  district: string,
  city: string,
  entries?: readonly LocationMasterEntry[],
): string[] {
  if (!entries) return [];
  const dTarget = district.trim().toLowerCase();
  const cTarget = city.trim().toLowerCase();
  const set = new Set<string>();
  for (const e of entries) {
    if (!e.active || e.stateCode !== code || !e.area) continue;
    if (e.district.toLowerCase() === dTarget && e.city.toLowerCase() === cTarget) set.add(e.area);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Distinct sorted active districts for a given state code. */
export function districtsForState(code: StateCode, entries?: readonly LocationMasterEntry[]): string[] {
  if (!entries) {
    return [...new Set((INDIA_GEO_MASTER[code] ?? []).map((d) => d.district))].sort((a, b) =>
      a.localeCompare(b),
    );
  }
  const set = new Set<string>();
  for (const e of entries) {
    if (e.active && e.stateCode === code) set.add(e.district);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Distinct sorted active cities for `(stateCode, district)`. If `district` is empty, returns all active cities in the state. */
export function citiesForDistrict(
  code: StateCode,
  district: string,
  entries?: readonly LocationMasterEntry[],
): string[] {
  const target = district.trim().toLowerCase();
  if (!entries) {
    const districts = INDIA_GEO_MASTER[code] ?? [];
    const matched = target
      ? districts.filter((d) => d.district.toLowerCase() === target)
      : districts;
    return [...new Set(matched.flatMap((d) => d.cities))].sort((a, b) => a.localeCompare(b));
  }
  const set = new Set<string>();
  for (const e of entries) {
    if (!e.active || e.stateCode !== code) continue;
    if (!target || e.district.toLowerCase() === target) set.add(e.city);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Distinct sorted active cities for a given state code. */
export function citiesForState(code: StateCode, entries?: readonly LocationMasterEntry[]): string[] {
  return citiesForDistrict(code, "", entries);
}

/** Distinct sorted active cities across India. */
export function allMasterCities(entries?: readonly LocationMasterEntry[]): string[] {
  if (!entries) {
    const set = new Set<string>();
    for (const s of STATE_CODES) {
      for (const d of INDIA_GEO_MASTER[s] ?? []) {
        for (const c of d.cities) set.add(c);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }
  const set = new Set<string>();
  for (const e of entries) {
    if (e.active) set.add(e.city);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/**
 * Resolve canonical `{ stateCode, district, city }` from a city name (case-insensitive). Some names exist in two states
 * (Rampur, Hamirpur): `states` says which ones it can be, e.g. the saved state or `statesForPin(pin)`.
 */
export function findLocationByCity(
  city: string,
  entries?: readonly LocationMasterEntry[],
  states: readonly StateCode[] = [],
): { stateCode: StateCode; district: string; city: string } | undefined {
  const q = city.trim().toLowerCase();
  if (!q) return undefined;
  const hits: { stateCode: StateCode; district: string; city: string }[] = [];
  if (entries) {
    for (const e of entries) {
      if (e.active && e.city.toLowerCase() === q) hits.push({ stateCode: e.stateCode, district: e.district, city: e.city });
    }
  } else {
    for (const code of STATE_CODES) {
      for (const d of INDIA_GEO_MASTER[code] ?? []) {
        const hit = d.cities.find((c) => c.toLowerCase() === q);
        if (hit) hits.push({ stateCode: code, district: d.district, city: hit });
      }
    }
  }
  return hits.find((h) => states.includes(h.stateCode)) ?? hits[0];
}
