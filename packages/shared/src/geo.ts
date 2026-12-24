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
 * Built-in India State -> District -> Cities master hierarchy.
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
  ],
  KA: [
    { district: "Bengaluru Urban", cities: ["Bengaluru", "Yelahanka", "Anekal"] },
    { district: "Mysuru", cities: ["Mysuru", "Nanjangud", "Hunsur"] },
    { district: "Dakshina Kannada", cities: ["Mangaluru", "Puttur", "Bantwal"] },
    { district: "Dharwad", cities: ["Hubballi", "Dharwad", "Kalghatgi"] },
    { district: "Belagavi", cities: ["Belagavi", "Gokak", "Athani"] },
    { district: "Kalaburagi", cities: ["Kalaburagi", "Sedam", "Aland"] },
  ],
  TN: [
    { district: "Chennai", cities: ["Chennai", "Guindy", "Anna Nagar", "T. Nagar"] },
    { district: "Coimbatore", cities: ["Coimbatore", "Pollachi", "Mettupalayam"] },
    { district: "Madurai", cities: ["Madurai", "Melur", "Thirumangalam"] },
    { district: "Tiruchirappalli", cities: ["Tiruchirappalli", "Srirangam", "Manapparai"] },
    { district: "Salem", cities: ["Salem", "Mettur", "Attur"] },
    { district: "Tiruppur", cities: ["Tiruppur", "Avinashi", "Udumalaipettai"] },
  ],
  TS: [
    { district: "Hyderabad", cities: ["Hyderabad", "Secunderabad", "Banjara Hills", "Hitech City"] },
    { district: "Rangareddy", cities: ["Shamshabad", "LB Nagar", "Rajendranagar"] },
    { district: "Medchal-Malkajgiri", cities: ["Kukatpally", "Uppal", "Alwal"] },
    { district: "Warangal", cities: ["Warangal", "Hanamkonda", "Kazipet"] },
    { district: "Nizamabad", cities: ["Nizamabad", "Bodhan", "Armoor"] },
    { district: "Karimnagar", cities: ["Karimnagar", "Huzurabad"] },
  ],
  AP: [
    { district: "Visakhapatnam", cities: ["Visakhapatnam", "Bheemunipatnam", "Anakapalle"] },
    { district: "NTR", cities: ["Vijayawada", "Jaggayyapeta", "Nandigama"] },
    { district: "Guntur", cities: ["Guntur", "Tenali", "Mangalagiri"] },
    { district: "Tirupati", cities: ["Tirupati", "Srikalahasti", "Renigunta"] },
    { district: "Kurnool", cities: ["Kurnool", "Adoni", "Yemmiganur"] },
    { district: "East Godavari", cities: ["Rajahmundry", "Kovvur"] },
  ],
  WB: [
    { district: "Kolkata", cities: ["Kolkata", "Park Street", "Ballygunge"] },
    { district: "North 24 Parganas", cities: ["Salt Lake", "Barasat", "Barrackpore", "Dum Dum"] },
    { district: "Howrah", cities: ["Howrah", "Uluberia", "Bally"] },
    { district: "Darjeeling", cities: ["Siliguri", "Darjeeling", "Kurseong"] },
    { district: "Paschim Bardhaman", cities: ["Asansol", "Durgapur", "Raniganj"] },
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
  ],
  PB: [
    { district: "Ludhiana", cities: ["Ludhiana", "Khanna", "Jagraon"] },
    { district: "Amritsar", cities: ["Amritsar", "Ajnala", "Jandiala Guru"] },
    { district: "Jalandhar", cities: ["Jalandhar", "Nakodar", "Phillaur"] },
    { district: "SAS Nagar", cities: ["Mohali", "Zirakpur", "Kharar", "Derabassi"] },
    { district: "Patiala", cities: ["Patiala", "Rajpura", "Nabha"] },
    { district: "Bathinda", cities: ["Bathinda", "Rampura Phul"] },
  ],
  BR: [
    { district: "Patna", cities: ["Patna", "Danapur", "Barh", "Bihta"] },
    { district: "Gaya", cities: ["Gaya", "Bodh Gaya", "Sherghati"] },
    { district: "Muzaffarpur", cities: ["Muzaffarpur", "Motipur"] },
    { district: "Bhagalpur", cities: ["Bhagalpur", "Sultanganj", "Naugachhia"] },
    { district: "Darbhanga", cities: ["Darbhanga", "Laheriasarai"] },
    { district: "Purnia", cities: ["Purnia", "Kasba"] },
  ],
  CG: [
    { district: "Raipur", cities: ["Raipur", "Naya Raipur", "Arang", "Abhanpur"] },
    { district: "Durg", cities: ["Bhilai", "Durg", "Patan"] },
    { district: "Bilaspur", cities: ["Bilaspur", "Takhatpur", "Kota"] },
    { district: "Korba", cities: ["Korba", "Katghora"] },
    { district: "Raigarh", cities: ["Raigarh", "Kharsia"] },
    { district: "Bastar", cities: ["Jagdalpur", "Bastar"] },
  ],
  OD: [
    { district: "Khordha", cities: ["Bhubaneswar", "Jatni", "Khordha"] },
    { district: "Cuttack", cities: ["Cuttack", "Athagarh", "Choudwar"] },
    { district: "Sundargarh", cities: ["Rourkela", "Sundargarh", "Rajgangpur"] },
    { district: "Ganjam", cities: ["Berhampur", "Chhatrapur"] },
    { district: "Sambalpur", cities: ["Sambalpur", "Burla"] },
    { district: "Puri", cities: ["Puri", "Konark"] },
  ],
  KL: [
    { district: "Ernakulam", cities: ["Kochi", "Aluva", "Kakkanad", "Edappally"] },
    { district: "Thiruvananthapuram", cities: ["Thiruvananthapuram", "Neyyattinkara", "Attingal"] },
    { district: "Kozhikode", cities: ["Kozhikode", "Vadakara", "Koyilandy"] },
    { district: "Thrissur", cities: ["Thrissur", "Guruvayur", "Chalakudy"] },
    { district: "Kollam", cities: ["Kollam", "Karunagappally"] },
  ],
  AS: [
    { district: "Kamrup Metropolitan", cities: ["Guwahati", "Dispur"] },
    { district: "Dibrugarh", cities: ["Dibrugarh", "Naharkatiya"] },
    { district: "Cachar", cities: ["Silchar", "Lakhipur"] },
    { district: "Jorhat", cities: ["Jorhat", "Titabor"] },
    { district: "Nagaon", cities: ["Nagaon", "Hojai"] },
  ],
  JH: [
    { district: "Ranchi", cities: ["Ranchi", "Kanke", "Bundu"] },
    { district: "East Singhbhum", cities: ["Jamshedpur", "Ghatshila"] },
    { district: "Dhanbad", cities: ["Dhanbad", "Jharia", "Sindri"] },
    { district: "Bokaro", cities: ["Bokaro Steel City", "Chas"] },
    { district: "Hazaribagh", cities: ["Hazaribagh", "Barhi"] },
  ],
  UK: [
    { district: "Dehradun", cities: ["Dehradun", "Rishikesh", "Mussoorie", "Vikasnagar"] },
    { district: "Haridwar", cities: ["Haridwar", "Roorkee", "Laksar"] },
    { district: "Nainital", cities: ["Haldwani", "Nainital", "Ramnagar"] },
    { district: "Udham Singh Nagar", cities: ["Rudrapur", "Kashipur", "Kichha"] },
  ],
  HP: [
    { district: "Shimla", cities: ["Shimla", "Rampur", "Rohru"] },
    { district: "Kangra", cities: ["Dharamshala", "Kangra", "Palampur"] },
    { district: "Solan", cities: ["Solan", "Baddi", "Parwanoo"] },
    { district: "Kullu", cities: ["Kullu", "Manali"] },
    { district: "Mandi", cities: ["Mandi", "Sundernagar"] },
  ],
  GA: [
    { district: "North Goa", cities: ["Panaji", "Mapusa", "Calangute", "Porvorim"] },
    { district: "South Goa", cities: ["Margao", "Vasco da Gama", "Ponda"] },
  ],
  JK: [
    { district: "Srinagar", cities: ["Srinagar", "Hazratbal"] },
    { district: "Jammu", cities: ["Jammu", "Akhnoor", "RS Pura"] },
    { district: "Udhampur", cities: ["Udhampur", "Katra"] },
  ],
  LA: [
    { district: "Leh", cities: ["Leh", "Nubra"] },
    { district: "Kargil", cities: ["Kargil", "Zanskar"] },
  ],
  CH: [{ district: "Chandigarh", cities: ["Chandigarh", "Manimajra"] }],
  PY: [
    { district: "Puducherry", cities: ["Puducherry", "Oulgaret"] },
    { district: "Karaikal", cities: ["Karaikal"] },
  ],
  AN: [{ district: "South Andaman", cities: ["Port Blair", "Sri Vijaya Puram"] }],
  DH: [
    { district: "Dadra and Nagar Haveli", cities: ["Silvassa"] },
    { district: "Daman", cities: ["Daman"] },
  ],
  LD: [{ district: "Lakshadweep", cities: ["Kavaratti", "Agatti"] }],
  TR: [{ district: "West Tripura", cities: ["Agartala", "Jirania"] }],
  MN: [{ district: "Imphal West", cities: ["Imphal", "Lamphelpat"] }],
  ML: [{ district: "East Khasi Hills", cities: ["Shillong", "Cherrapunji"] }],
  MZ: [{ district: "Aizawl", cities: ["Aizawl", "Sairang"] }],
  NL: [
    { district: "Dimapur", cities: ["Dimapur", "Chumoukedima"] },
    { district: "Kohima", cities: ["Kohima"] },
  ],
  AR: [{ district: "Papum Pare", cities: ["Itanagar", "Naharlagun"] }],
  SK: [{ district: "Gangtok", cities: ["Gangtok", "Rangpo"] }],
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

/** Resolve canonical `{ stateCode, district, city }` from a city name (case-insensitive). */
export function findLocationByCity(
  city: string,
  entries?: readonly LocationMasterEntry[],
): { stateCode: StateCode; district: string; city: string } | undefined {
  const q = city.trim().toLowerCase();
  if (!q) return undefined;
  if (!entries) {
    for (const code of STATE_CODES) {
      for (const d of INDIA_GEO_MASTER[code] ?? []) {
        const hit = d.cities.find((c) => c.toLowerCase() === q);
        if (hit) return { stateCode: code, district: d.district, city: hit };
      }
    }
    return undefined;
  }
  const hit = entries.find((e) => e.active && e.city.toLowerCase() === q);
  return hit ? { stateCode: hit.stateCode, district: hit.district, city: hit.city } : undefined;
}
