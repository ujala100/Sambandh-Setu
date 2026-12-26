#!/usr/bin/env node
/**
 * Builds src/content/places.ts, the list of places members choose their location from, and
 * backend/backend/data/countries.json, the country names the server uses to tell a place abroad
 * from one in India.
 *
 *   node scripts/build-places.cjs <folder with GeoNames files>
 *
 * The folder needs four files from https://download.geonames.org/export/dump/ :
 * cities15000.txt (inside cities15000.zip), IN.txt (inside IN.zip), admin1CodesASCII.txt and
 * countryInfo.txt. GeoNames is licensed under Creative Commons Attribution 4.0
 * (https://creativecommons.org/licenses/by/4.0/); the generated file and the location picker
 * credit it, and say the list was adapted.
 *
 * What the list holds:
 *  - every place in India that GeoNames lists with 15,000 or more people, or as a seat of
 *    administration, leaving out parts of other cities, localities and abandoned places;
 *  - the headquarters of every district, written out below, so small hill and island districts
 *    are covered too; each one is checked against the full GeoNames gazetteer for India;
 *  - official names where a city was renamed (the old name still finds it in search);
 *  - cities abroad where many Indians live, written out below and checked against GeoNames.
 * Nothing here ranks people: the list is only what the picker offers.
 */
const fs = require("fs");
const path = require("path");

const dir = process.argv[2];
if (!dir) { console.error("Usage: node scripts/build-places.cjs <GeoNames folder>"); process.exit(1); }
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

// ---------------------------------------------------------------- states

const STATE_NAMES = {
    "Andaman and Nicobar": "Andaman and Nicobar Islands",
};
const admin1 = {};
for (const line of read("admin1CodesASCII.txt").split("\n")) {
    const [code, name] = line.split("\t");
    if (code && code.startsWith("IN.")) admin1[code.slice(3)] = STATE_NAMES[name] || name;
}
const codeOfState = Object.fromEntries(Object.entries(admin1).map(([c, n]) => [n, c]));

// ---------------------------------------------------------------- renames

/** GeoNames spelling -> official or common current name. The old spelling stays searchable. */
const RENAME = {
    "16:Aurangabad": "Chhatrapati Sambhajinagar", "16:Osmanabad": "Dharashiv", "16:Ahmadnagar": "Ahilyanagar",
    "16:Sholapur": "Solapur", "16:Dombivali": "Dombivli", "16:Chanda": "Chandrapur", "16:Bid": "Beed",
    "16:Borivli": "Borivali", "16:Vasai": "Vasai", "16:Sopara": "Nala Sopara",
    "10:Gurgaon": "Gurugram", "36:Allahabad": "Prayagraj", "36:Faizabad": "Ayodhya", "36:Bahraigh": "Bahraich",
    "36:Shahjanpur": "Shahjahanpur", "36:Ferozabad": "Firozabad", "35:Hoshangabad": "Narmadapuram",
    "35:Saugor": "Sagar", "35:Murwara": "Katni", "01:Port Blair": "Sri Vijaya Puram",
    "19:Mysore": "Mysuru", "19:Mangalore": "Mangaluru", "19:Belgaum": "Belagavi", "19:Gulbarga": "Kalaburagi",
    "19:Bijapur": "Vijayapura", "19:Shimoga": "Shivamogga", "19:Hubli": "Hubballi", "19:Bellary": "Ballari",
    "19:Tumkur": "Tumakuru", "19:Chikmagalur": "Chikkamagaluru", "19:Hospet": "Hosapete", "19:Davangere": "Davanagere",
    "13:Calicut": "Kozhikode", "13:Trivandrum": "Thiruvananthapuram", "13:Cochin": "Kochi", "13:Alleppey": "Alappuzha",
    "13:Quilon": "Kollam", "13:Trichur": "Thrissur", "13:Palghat": "Palakkad", "13:Cannanore": "Kannur",
    "22:Pondicherry": "Puducherry", "25:Tuticorin": "Thoothukudi", "25:Ooty": "Udhagamandalam",
    "25:Ootacamund": "Udhagamandalam", "25:Trichy": "Tiruchirappalli", "25:Tanjore": "Thanjavur",
    "21:Bhubaneshwar": "Bhubaneswar", "21:Raurkela": "Rourkela", "21:Baleshwar": "Balasore",
    "28:Barddhaman": "Bardhaman", "28:Hugli": "Hooghly", "28:Haora": "Howrah", "28:Baharampur": "Berhampore",
    "28:Medinipur": "Medinipur", "28:English Bazar": "Malda", "28:Koch Bihar": "Cooch Behar",
    "09:Morvi": "Morbi", "09:Ahmadabad": "Ahmedabad", "09:Baroda": "Vadodara",
    "37:Raj-Nandgaon": "Rajnandgaon", "02:Thenali": "Tenali", "02:Kadiri": "Kadiri",
    "11:Simla": "Shimla", "24:Chittaurgarh": "Chittorgarh", "24:Ganganagar": "Sri Ganganagar",
    "23:Ajitgarh": "Mohali", "23:Rupnagar": "Rupnagar", "38:Daltonganj": "Medininagar",
    "34:Chapra": "Chhapra", "34:Ara": "Arrah", "34:Bhabhua": "Bhabua", "28:Siuri": "Suri", "11:Kulu": "Kullu",
    "21:Baud": "Boudh", "24:Dig": "Deeg", "03:Sibsagar": "Sivasagar", "40:Sirsilla": "Sircilla", "36:Bara Banki": "Barabanki", "36:Raebareli": "Rae Bareli",
};

/** Old or other names people search with -> the name shown. Added on top of the renames above. */
const ALIASES = {
    "Mumbai": ["Bombay"], "Kolkata": ["Calcutta"], "Chennai": ["Madras"], "Bengaluru": ["Bangalore"],
    "Pune": ["Poona"], "Vadodara": ["Baroda"], "Varanasi": ["Benares", "Banaras", "Kashi"], "Kanpur": ["Cawnpore"],
    "Gurugram": ["Gurgaon"], "Prayagraj": ["Allahabad"], "Ayodhya": ["Faizabad"], "Mysuru": ["Mysore"],
    "Mangaluru": ["Mangalore"], "Belagavi": ["Belgaum"], "Kalaburagi": ["Gulbarga"], "Vijayapura": ["Bijapur"],
    "Shivamogga": ["Shimoga"], "Hubballi": ["Hubli"], "Ballari": ["Bellary"], "Tumakuru": ["Tumkur"],
    "Chikkamagaluru": ["Chikmagalur"], "Hosapete": ["Hospet"], "Kozhikode": ["Calicut"],
    "Thiruvananthapuram": ["Trivandrum"], "Kochi": ["Cochin", "Ernakulam"], "Alappuzha": ["Alleppey"],
    "Kollam": ["Quilon"], "Thrissur": ["Trichur"], "Palakkad": ["Palghat"], "Kannur": ["Cannanore"],
    "Puducherry": ["Pondicherry", "Pondy"], "Thoothukudi": ["Tuticorin"], "Udhagamandalam": ["Ooty", "Ootacamund"],
    "Tiruchirappalli": ["Trichy", "Tiruchi"], "Thanjavur": ["Tanjore"], "Bhubaneswar": ["Bhubaneshwar"],
    "Rourkela": ["Raurkela"], "Balasore": ["Baleshwar"], "Brahmapur": ["Berhampur"], "Bardhaman": ["Burdwan"],
    "Medinipur": ["Midnapore"], "Hooghly": ["Chinsurah"], "Chhatrapati Sambhajinagar": ["Aurangabad"],
    "Dharashiv": ["Osmanabad"], "Ahilyanagar": ["Ahmednagar"], "Solapur": ["Sholapur"], "Narmadapuram": ["Hoshangabad"],
    "Sri Vijaya Puram": ["Port Blair"], "Shimla": ["Simla"], "Rajamahendravaram": ["Rajahmundry"],
    "Visakhapatnam": ["Vizag", "Vishakhapatnam"], "Vijayawada": ["Bezawada"], "Kadapa": ["Cuddapah"],
    "Thane": ["Thana"], "Navi Mumbai": ["New Bombay"], "Mohali": ["SAS Nagar", "Sahibzada Ajit Singh Nagar"],
    "Chhapra": ["Chapra"], "Arrah": ["Ara"], "Medininagar": ["Daltonganj"], "Kakinada": ["Cocanada"],
    "Machilipatnam": ["Masulipatnam", "Bandar"], "Nellore": ["Sri Potti Sriramulu Nellore"],
    "Bidhannagar": ["Salt Lake", "Salt Lake City"], "Guwahati": ["Gauhati"], "Delhi": ["Dilli"],
    "New Delhi": ["Delhi"], "Secunderabad": ["Hyderabad"], "Noida": ["Gautam Buddh Nagar"],
    "Jamshedpur": ["Tatanagar"], "Bhopal": [], "Kanchipuram": ["Kanchi", "Conjeevaram"], "Vasco da Gama": ["Vasco"],
    "Margao": ["Madgaon"], "Panaji": ["Panjim"], "Berhampore": ["Baharampur"], "Malda": ["English Bazar"],
    "Dharamshala": ["Dharamsala", "McLeod Ganj"], "Gangtok": [], "Leh": ["Ladakh"], "Silvassa": ["Dadra and Nagar Haveli"],
};

// ---------------------------------------------------------------- district headquarters

/**
 * District headquarters and a few large towns, by state, for districts whose seat is missing
 * from GeoNames' list of larger places. Each is checked against the full gazetteer for India.
 */
const HEADQUARTERS = {
    "Andaman and Nicobar Islands": ["Sri Vijaya Puram", "Mayabunder", "Car Nicobar", "Diglipur", "Rangat"],
    "Andhra Pradesh": ["Paderu", "Anakapalle", "Rayachoti", "Rajamahendravaram", "Amalapuram", "Machilipatnam", "Vijayawada",
        "Narasaraopet", "Parvathipuram", "Ongole", "Puttaparthi", "Bhimavaram", "Kadapa", "Bapatla", "Eluru", "Kakinada",
        "Nandyal", "Tirupati", "Markapur", "Madanapalle", "Rampachodavaram", "Srikakulam", "Vizianagaram", "Anantapur",
        "Chittoor", "Guntur", "Kurnool", "Nellore", "Hindupur", "Tadepalligudem", "Amaravati"],
    "Arunachal Pradesh": ["Itanagar", "Naharlagun", "Hawai", "Changlang", "Anini", "Seppa", "Pasighat", "Raga", "Jamin",
        "Koloriang", "Basar", "Tezu", "Longding", "Roing", "Likabali", "Ziro", "Namsai", "Lemmi", "Yupia", "Tato", "Boleng",
        "Pangin", "Tawang", "Khonsa", "Yingkiong", "Daporijo", "Bomdila", "Along", "Yachuli", "Palin"],
    "Assam": ["Guwahati", "Pathsala", "Mushalpur", "Biswanath Chariali", "Silchar", "Sonari", "Kajalgaon", "Mangaldai",
        "Dhemaji", "Haflong", "Amingaon", "Diphu", "North Lakhimpur", "Garamur", "Tezpur", "Hatsingimari", "Tamulpur",
        "Hamren", "Dibrugarh", "Jorhat", "Nagaon", "Tinsukia", "Sivasagar", "Golaghat", "Bongaigaon", "Dhubri", "Goalpara",
        "Barpeta", "Nalbari", "Karimganj", "Hailakandi", "Kokrajhar", "Udalguri", "Morigaon", "Hojai"],
    "Bihar": ["Arrah", "Jehanabad", "Bhabua", "Lakhisarai", "Bihar Sharif", "Bettiah", "Motihari", "Sasaram", "Chhapra",
        "Hajipur", "Patna", "Gaya", "Bhagalpur", "Muzaffarpur", "Darbhanga", "Purnia", "Begusarai", "Katihar", "Munger",
        "Sitamarhi", "Siwan", "Gopalganj", "Madhubani", "Samastipur", "Saharsa", "Supaul", "Madhepura", "Araria",
        "Kishanganj", "Khagaria", "Banka", "Jamui", "Nawada", "Aurangabad", "Buxar", "Sheikhpura", "Sheohar", "Arwal"],
    "Chhattisgarh": ["Raipur", "Bilaspur", "Durg", "Bhilai", "Korba", "Rajnandgaon", "Balrampur", "Jagdalpur", "Dantewada",
        "Gariaband", "Gaurela", "Janjgir", "Jashpur Nagar", "Kawardha", "Khairagarh", "Baikunthpur", "Manendragarh", "Mohla",
        "Sarangarh", "Sukma", "Ambikapur", "Kanker", "Raigarh", "Mahasamund", "Dhamtari", "Kondagaon", "Narayanpur",
        "Bijapur", "Mungeli", "Balod", "Bemetara", "Surajpur", "Sakti", "Baloda Bazar"],
    "Dadra and Nagar Haveli and Daman and Diu": ["Silvassa", "Daman", "Diu"],
    "Delhi": ["Delhi", "New Delhi"],
    "Goa": ["Panaji", "Margao", "Vasco da Gama", "Mapusa", "Ponda"],
    "Gujarat": ["Ahmedabad", "Modasa", "Palanpur", "Khambhalia", "Veraval", "Bhuj", "Lunawada", "Morbi", "Rajpipla", "Godhra",
        "Himmatnagar", "Vyara", "Ahwa", "Tharad", "Gandhinagar", "Botad", "Chhota Udaipur", "Dahod", "Valsad", "Navsari"],
    "Haryana": ["Charkhi Dadri", "Thanesar", "Kurukshetra", "Nuh", "Panchkula", "Kaithal", "Jhajjar", "Fatehabad",
        "Narnaul", "Rewari", "Palwal"],
    "Himachal Pradesh": ["Shimla", "Bilaspur", "Dharamshala", "Reckong Peo", "Keylong", "Nahan", "Mandi", "Solan", "Kullu",
        "Hamirpur", "Una", "Chamba", "Manali", "Palampur"],
    "Jammu and Kashmir": ["Srinagar", "Jammu", "Bandipora", "Kupwara", "Rajouri", "Ramban", "Reasi", "Shopian", "Anantnag",
        "Baramulla", "Budgam", "Doda", "Ganderbal", "Kathua", "Kishtwar", "Kulgam", "Poonch", "Pulwama", "Samba", "Udhampur",
        "Sopore", "Katra"],
    "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro Steel City", "Deoghar", "Hazaribagh", "Medininagar", "Chaibasa",
        "Seraikela", "Giridih", "Dumka", "Godda", "Sahibganj", "Pakur", "Jamtara", "Koderma", "Chatra", "Latehar", "Lohardaga",
        "Gumla", "Simdega", "Khunti", "Garhwa", "Ramgarh"],
    "Karnataka": ["Bengaluru", "Doddaballapura", "Devanahalli", "Hoskote", "Nelamangala", "Belagavi", "Vijayapura",
        "Chikkaballapur", "Mangaluru", "Davanagere", "Dharwad", "Kalaburagi", "Madikeri", "Mysuru", "Ramanagara",
        "Shivamogga", "Karwar", "Hosapete", "Hubballi", "Udupi", "Hassan", "Mandya", "Tumakuru", "Kolar", "Chitradurga",
        "Chamarajanagar", "Chikkamagaluru", "Haveri", "Gadag", "Koppal", "Raichur", "Yadgir", "Bidar", "Bagalkot", "Ballari",
        "Manipal", "Sirsi"],
    "Kerala": ["Thiruvananthapuram", "Kochi", "Kakkanad", "Painavu", "Thodupuzha", "Pathanamthitta", "Kalpetta", "Kozhikode",
        "Thrissur", "Kollam", "Alappuzha", "Kottayam", "Palakkad", "Malappuram", "Kannur", "Kasaragod", "Munnar", "Aluva"],
    "Ladakh": ["Leh", "Kargil"],
    "Lakshadweep": ["Kavaratti", "Agatti", "Minicoy"],
    "Madhya Pradesh": ["Agar", "Katni", "Neemuch", "Niwari", "Sagar", "Mauganj", "Pandhurna", "Maihar", "Narmadapuram",
        "Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain", "Rewa", "Satna", "Dewas", "Ratlam", "Chhindwara", "Burhanpur",
        "Khandwa", "Khargone", "Barwani", "Alirajpur", "Jhabua", "Dhar", "Mandsaur", "Shajapur", "Rajgarh", "Vidisha",
        "Raisen", "Sehore", "Betul", "Harda", "Seoni", "Balaghat", "Mandla", "Dindori", "Umaria", "Shahdol", "Anuppur",
        "Sidhi", "Singrauli", "Panna", "Chhatarpur", "Tikamgarh", "Damoh", "Narsinghpur", "Guna", "Ashoknagar", "Shivpuri",
        "Datia", "Bhind", "Morena", "Sheopur"],
    "Maharashtra": ["Mumbai", "Ahilyanagar", "Beed", "Buldhana", "Chandrapur", "Gadchiroli", "Gondia", "Bandra", "Dharashiv",
        "Alibag", "Oros", "Solapur", "Pune", "Nagpur", "Nashik", "Thane", "Navi Mumbai", "Palghar", "Ratnagiri", "Satara",
        "Sangli", "Kolhapur", "Latur", "Nanded", "Parbhani", "Hingoli", "Jalna", "Washim", "Akola", "Amravati", "Yavatmal",
        "Wardha", "Bhandara", "Jalgaon", "Dhule", "Nandurbar", "Chhatrapati Sambhajinagar", "Lonavala", "Panvel"],
    "Manipur": ["Imphal", "Bishnupur", "Chandel", "Jiribam", "Kamjong", "Kangpokpi", "Noney",
        "Pherzawl", "Senapati", "Tengnoupal", "Thoubal", "Churachandpur", "Ukhrul", "Tamenglong", "Kakching", "Moreh"],
    "Meghalaya": ["Shillong", "Williamnagar", "Khliehriat", "Mairang", "Resubelpara", "Nongpoh", "Baghmara", "Ampati",
        "Mawkyrwat", "Tura", "Jowai", "Nongstoin", "Cherrapunji"],
    "Mizoram": ["Aizawl", "Lunglei", "Champhai", "Hnahthial", "Khawzawl", "Mamit", "Saitual", "Kolasib", "Serchhip",
        "Lawngtlai", "Saiha"],
    "Nagaland": ["Kohima", "Dimapur", "Chumukedima", "Kiphire", "Longleng", "Noklak", "Peren", "Phek", "Tseminyu",
        "Mokokchung", "Tuensang", "Wokha", "Zunheboto", "Mon", "Niuland", "Shamator", "Meluri"],
    "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Brahmapur", "Sambalpur", "Puri", "Balasore", "Bargarh", "Boudh",
        "Deogarh", "Paralakhemundi", "Chhatrapur", "Jagatsinghpur", "Bhawanipatna", "Phulbani", "Kendrapara", "Kendujhar",
        "Malkangiri", "Baripada", "Nabarangpur", "Nuapada", "Sonepur", "Sundargarh", "Angul", "Bhadrak", "Balangir",
        "Dhenkanal", "Jajpur", "Jharsuguda", "Khordha", "Koraput", "Nayagarh", "Rayagada"],
    "Puducherry": ["Puducherry", "Karaikal", "Mahe", "Yanam"],
    "Punjab": ["Mohali", "Fatehgarh Sahib", "Kapurthala", "Rupnagar", "Nawanshahr", "Malerkotla", "Ludhiana", "Amritsar",
        "Jalandhar", "Patiala", "Bathinda", "Pathankot", "Hoshiarpur", "Gurdaspur", "Tarn Taran", "Firozpur", "Fazilka",
        "Faridkot", "Muktsar", "Moga", "Barnala", "Sangrur", "Mansa", "Zirakpur", "Kharar", "Khanna"],
    "Rajasthan": ["Jaipur", "Chittorgarh", "Sri Ganganagar", "Jalore", "Jhunjhunu", "Jodhpur", "Udaipur", "Kota", "Ajmer",
        "Bikaner", "Alwar", "Bharatpur", "Bhilwara", "Sikar", "Pali", "Tonk", "Barmer", "Jaisalmer", "Nagaur", "Churu",
        "Hanumangarh", "Banswara", "Dungarpur", "Pratapgarh", "Rajsamand", "Sirohi", "Bundi", "Baran", "Jhalawar",
        "Sawai Madhopur", "Karauli", "Dholpur", "Dausa", "Balotra", "Beawar", "Deeg", "Didwana", "Kotputli", "Khairthal",
        "Phalodi", "Salumbar", "Mount Abu", "Pushkar", "Neem ka Thana", "Shahpura"],
    "Sikkim": ["Gangtok", "Gyalshing", "Mangan", "Namchi", "Pakyong", "Soreng", "Rangpo", "Jorethang", "Singtam"],
    "Tamil Nadu": ["Chennai", "Kanchipuram", "Udhagamandalam", "Tenkasi", "Theni", "Tiruvallur", "Thoothukudi", "Tirunelveli",
        "Virudhunagar", "Chengalpattu", "Kallakurichi", "Ranipet", "Tirupattur", "Mayiladuthurai", "Coimbatore", "Madurai",
        "Tiruchirappalli", "Salem", "Erode", "Tiruppur", "Vellore", "Thanjavur", "Dindigul", "Karur", "Namakkal",
        "Krishnagiri", "Dharmapuri", "Cuddalore", "Villupuram", "Tiruvannamalai", "Nagapattinam", "Tiruvarur",
        "Pudukkottai", "Sivaganga", "Ramanathapuram", "Perambalur", "Ariyalur", "Nagercoil", "Hosur", "Kodaikanal",
        "Rameswaram", "Kumbakonam", "Pollachi"],
    "Telangana": ["Hyderabad", "Secunderabad", "Kothagudem", "Hanamkonda", "Jagtial", "Jangaon", "Bhupalpally", "Gadwal",
        "Kamareddy", "Asifabad", "Mahabubabad", "Medchal", "Nagarkurnool", "Sircilla", "Shamshabad", "Sangareddy",
        "Suryapet", "Wanaparthy", "Warangal", "Bhongir", "Mulugu", "Narayanpet", "Vikarabad", "Siddipet", "Nirmal",
        "Mancherial", "Peddapalli", "Karimnagar", "Khammam", "Nalgonda", "Nizamabad", "Adilabad", "Medak", "Mahabubnagar"],
    "Tripura": ["Agartala", "Ambassa", "Udaipur", "Dharmanagar", "Bishramganj", "Belonia", "Kailashahar", "Khowai"],
    "Uttar Pradesh": ["Lucknow", "Akbarpur", "Gauriganj", "Bahraich", "Ballia", "Barabanki", "Karwi", "Banda", "Etawah",
        "Hamirpur", "Orai", "Pilibhit", "Pratapgarh", "Rae Bareli", "Rampur", "Saharanpur", "Sultanpur", "Unnao", "Fatehgarh",
        "Farrukhabad", "Greater Noida", "Noida", "Gonda", "Manjhanpur", "Maharajganj", "Khalilabad", "Shahjahanpur", "Bhinga",
        "Naugarh", "Robertsganj", "Ayodhya", "Prayagraj", "Varanasi", "Kanpur", "Agra", "Ghaziabad", "Meerut", "Aligarh",
        "Bareilly", "Moradabad", "Gorakhpur", "Jhansi", "Mathura", "Vrindavan", "Firozabad", "Mirzapur", "Jaunpur",
        "Azamgarh", "Ghazipur", "Mau", "Deoria", "Basti", "Kushinagar", "Padrauna", "Balrampur",
        "Lakhimpur", "Sitapur", "Hardoi", "Kannauj", "Mainpuri", "Etah", "Kasganj", "Hathras", "Budaun", "Bijnor", "Amroha",
        "Sambhal", "Hapur", "Bulandshahr", "Muzaffarnagar", "Shamli", "Baghpat", "Bhadohi", "Gyanpur", "Chandauli",
        "Lalitpur", "Mahoba", "Auraiya", "Fatehpur"],
    "Uttarakhand": ["Dehradun", "Bageshwar", "Gopeshwar", "Champawat", "Pauri", "Rudraprayag", "New Tehri", "Rudrapur",
        "Haridwar", "Roorkee", "Rishikesh", "Haldwani", "Nainital", "Almora", "Pithoragarh", "Uttarkashi", "Mussoorie",
        "Kashipur"],
    "West Bengal": ["Kolkata", "Suri", "Bolpur", "Cooch Behar", "Balurghat", "Darjeeling", "Howrah", "Krishnanagar", "Barasat",
        "Asansol", "Durgapur", "Medinipur", "Bardhaman", "Tamluk", "Alipore", "Raiganj", "Kalimpong", "Jhargram",
        "Alipurduar", "Siliguri", "Haldia", "Kharagpur", "Bidhannagar", "Jalpaiguri", "Malda", "Berhampore", "Bankura",
        "Purulia", "Hooghly", "Digha"],
    "Chandigarh": ["Chandigarh"],
};

// ---------------------------------------------------------------- abroad

/** Cities abroad where many Indians live or study, by country (names as GeoNames spells them, or close). */
const ABROAD = {
    AE: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Al Ain", "Ras al-Khaimah", "Fujairah"],
    SA: ["Riyadh", "Jeddah", "Dammam", "Al Khobar", "Mecca", "Medina", "Jubail"],
    QA: ["Doha"], KW: ["Kuwait City"], OM: ["Muscat", "Salalah", "Sohar"], BH: ["Manama"],
    SG: ["Singapore"], MY: ["Kuala Lumpur", "Penang", "Johor Bahru"], TH: ["Bangkok"], ID: ["Jakarta"],
    HK: ["Hong Kong"], JP: ["Tokyo", "Osaka"], CN: ["Shanghai", "Beijing"], KR: ["Seoul"], PH: ["Manila"],
    NP: ["Kathmandu", "Pokhara"], BD: ["Dhaka"], LK: ["Colombo"], BT: ["Thimphu"], MV: ["Male"],
    GB: ["London", "Birmingham", "Leicester", "Manchester", "Leeds", "Bradford", "Coventry", "Wolverhampton", "Slough",
        "Reading", "Milton Keynes", "Cambridge", "Oxford", "Bristol", "Liverpool", "Sheffield", "Nottingham", "Newcastle upon Tyne",
        "Glasgow", "Edinburgh", "Cardiff", "Belfast"],
    IE: ["Dublin", "Cork"],
    US: ["New York City", "Jersey City", "Edison", "Newark", "San Jose", "San Francisco", "Fremont", "Sunnyvale",
        "Santa Clara", "Seattle", "Bellevue", "Redmond", "Chicago", "Houston", "Dallas", "Irving", "Plano", "Austin",
        "Atlanta", "Boston", "Washington", "Los Angeles", "San Diego", "Phoenix", "Raleigh", "Charlotte", "Detroit",
        "Philadelphia", "Pittsburgh", "Minneapolis", "Denver", "Columbus", "Baltimore", "Tampa", "Orlando", "Miami"],
    CA: ["Toronto", "Brampton", "Mississauga", "Vancouver", "Surrey", "Calgary", "Edmonton", "Montreal", "Ottawa",
        "Winnipeg", "Waterloo", "Hamilton", "Halifax"],
    AU: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Canberra", "Gold Coast"],
    NZ: ["Auckland", "Wellington", "Christchurch", "Hamilton"],
    DE: ["Berlin", "Munich", "Frankfurt am Main", "Hamburg", "Stuttgart", "Cologne", "Duesseldorf"],
    NL: ["Amsterdam", "Rotterdam", "The Hague", "Eindhoven", "Utrecht"], BE: ["Brussels", "Antwerp"],
    FR: ["Paris"], CH: ["Zurich", "Geneva", "Basel"], SE: ["Stockholm"], DK: ["Copenhagen"], NO: ["Oslo"], FI: ["Helsinki"],
    IT: ["Milan", "Rome"], ES: ["Madrid", "Barcelona"], PT: ["Lisbon"], PL: ["Warsaw"], AT: ["Vienna"], LU: ["Luxembourg"],
    ZA: ["Durban", "Johannesburg", "Cape Town", "Pretoria"], KE: ["Nairobi", "Mombasa"], TZ: ["Dar es Salaam"],
    UG: ["Kampala"], NG: ["Lagos"], MU: ["Port Louis"], FJ: ["Suva"],
    TT: ["Port of Spain"], GY: ["Georgetown"], SR: ["Paramaribo"],
};
const COUNTRY_NAMES = { NL: "Netherlands", US: "United States", GB: "United Kingdom" };
/** How a city abroad is shown, where GeoNames' form differs. No commas: the part after the comma is the country. */
const ABROAD_SHOWN = { "Duesseldorf": "Düsseldorf", "New York City": "New York", "Washington": "Washington DC",
    "Frankfurt am Main": "Frankfurt", "Male": "Malé" };

// ---------------------------------------------------------------- build

const ascii = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const key = (s) => ascii(String(s)).toLowerCase().replace(/[^a-z0-9]/g, "");
const KEEP = new Set(["PPL", "PPLA", "PPLA2", "PPLA3", "PPLC"]);
/** GeoNames entries filed under the wrong state: "code:name" -> [state, name shown]. */
const MOVE = {
    "24:Nimach": ["Madhya Pradesh", "Neemuch"], "17:Phek": ["Nagaland", "Phek"], "02:Yanam": ["Puducherry", "Yanam"],
    "13:Mahe": ["Puducherry", "Mahe"],
};
const DELHI = new Set(["Delhi", "New Delhi", "Delhi Cantonment", "Najafgarh", "Narela"]);
/** Localities GeoNames lists as towns but which are parts of a bigger city, or doubtful entries. */
const DROP = new Set(["12:Hanjishart", "21:Raurkela Industrial Township", "13:Kanayannur", "07:Sultan Pur Majra",
    "07:Kirari Sulemannagar", "07:Bhalswa Jahangirpur", "07:Hashtsal", "07:Nangloi Jat", "07:Deoli", "02:Rasapudipalem",
    "07:Karawal Nagar", "07:Burari", "07:Dallo Pura", "07:Sultanpur Majra", "40:Ramgundam", "19:Gadag-Betageri"]);

const states = {}; // state -> Map(key -> display)
const seen = new Set();
const addPlace = (state, name) => {
    const k = `${state}|${key(name)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    (states[state] ||= new Map()).set(key(name), name);
    return true;
};
const nameFor = (code, name) => RENAME[`${code}:${name}`] || name;
/** Consonant outline, to spot the same town spelt two ways (Himatnagar / Himmatnagar). */
const outline = (s) => key(s).replace(/[aeiouyh]/g, "").replace(/(.)\1+/g, "$1");
const respelt = []; // [state, GeoNames spelling, spelling used]

const cities = read("cities15000.txt").split("\n").map((l) => l.split("\t"));
let base = 0;
for (const f of cities) {
    if (f[8] !== "IN" || !KEEP.has(f[7]) || DROP.has(`${f[10]}:${f[2]}`)) continue;
    // Delhi's census towns are neighbourhoods of the city; people choose Delhi or New Delhi.
    if (f[10] === "07" && !DELHI.has(f[2])) continue;
    const moved = MOVE[`${f[10]}:${f[2]}`];
    const state = moved ? moved[0] : admin1[f[10]];
    if (!state) continue;
    if (addPlace(state, moved ? moved[1] : nameFor(f[10], f[2]))) base += 1;
}

// Gazetteer check for headquarters: a populated place with this name (or an alternate name) in that state.
const gaz = {};
for (const line of read("IN.txt").split("\n")) {
    const f = line.split("\t");
    if (f[6] !== "P") continue;
    const s = admin1[f[10]];
    if (!s) continue;
    const set = (gaz[s] ||= new Set());
    set.add(key(f[2]));
    for (const alt of (f[3] || "").split(",")) if (alt) set.add(key(alt));
}
const reverseRename = {};
for (const [k, v] of Object.entries(RENAME)) (reverseRename[key(v)] ||= []).push(key(k.split(":")[1]));
let added = 0;
const unverified = [];
for (const [state, list] of Object.entries(HEADQUARTERS)) {
    if (!codeOfState[state]) { console.error(`Unknown state ${state}`); process.exit(1); }
    for (const name of list) {
        if (states[state]?.has(key(name))) continue;
        // Listed under an old or other name (Panjim, Madgaon): show the name given here instead.
        const other = [...(reverseRename[key(name)] || []), ...(ALIASES[name] || []).map(key)].find((c) => states[state]?.has(c));
        if (other) {
            const theirs = states[state].get(other);
            states[state].delete(other);
            seen.delete(`${state}|${other}`);
            addPlace(state, name);
            respelt.push([state, theirs, name]);
            continue;
        }
        const candidates = [key(name), ...(reverseRename[key(name)] || []), ...(ALIASES[name] || []).map(key)];
        // The same town under GeoNames' spelling: show this spelling, keep theirs searchable.
        // Same first letter and an outline of three or more letters, so Bela is never taken for Ballia.
        const twins = outline(name).length < 3 ? [] : [...(states[state]?.entries() || [])]
            .filter(([k, shown]) => k[0] === key(name)[0] && outline(shown) === outline(name));
        if (twins.length === 1) {
            const [k, theirs] = twins[0];
            states[state].delete(k);
            seen.delete(`${state}|${k}`);
            addPlace(state, name);
            respelt.push([state, theirs, name]);
            continue;
        }
        if (!candidates.some((c) => gaz[state]?.has(c))) unverified.push(`${name}, ${state}`);
        if (addPlace(state, name)) added += 1;
    }
}

const countryName = {};
for (const line of read("countryInfo.txt").split("\n")) {
    if (line.startsWith("#")) continue;
    const f = line.split("\t");
    if (f[0]) countryName[f[0]] = COUNTRY_NAMES[f[0]] || f[4];
}
const abroadCheck = {};
for (const f of cities) if (ABROAD[f[8]]) {
    const set = (abroadCheck[f[8]] ||= new Set());
    set.add(key(f[2]));
    for (const alt of (f[3] || "").split(",")) if (alt) set.add(key(alt));
}
const abroad = {};
for (const [cc, list] of Object.entries(ABROAD)) {
    const country = countryName[cc];
    if (!country) { console.error(`Unknown country ${cc}`); process.exit(1); }
    for (const name of list) if (!abroadCheck[cc]?.has(key(name))) unverified.push(`${name}, ${country}`);
    abroad[country] = list.map((n) => ABROAD_SHOWN[n] || n);
}

// Search aliases: alias key -> "City, State" for every state that has that city.
const aliasOut = {};
for (const [shown, olds] of Object.entries(ALIASES)) for (const [state, m] of Object.entries(states)) {
    if (!m.has(key(shown))) continue;
    for (const old of olds) (aliasOut[key(old)] ||= []).push(shown === state ? shown : `${shown}, ${state}`);
}
for (const [state, theirs, shown] of respelt) {
    const label = shown === state ? shown : `${shown}, ${state}`;
    const list = (aliasOut[key(theirs)] ||= []);
    if (!list.includes(label)) list.push(label);
}
for (const [k, v] of Object.entries(RENAME)) {
    const [code, old] = k.split(":");
    const state = admin1[code];
    if (!state) continue;
    const label = v === state ? v : `${v}, ${state}`;
    const list = (aliasOut[key(old)] ||= []);
    if (!list.includes(label)) list.push(label);
}

const sortedStates = Object.keys(states).sort();
const lines = [];
lines.push("/**");
lines.push(" * Places members choose their location from. Generated by scripts/build-places.cjs; do not edit by hand.");
lines.push(" *");
lines.push(" * Place names in India are adapted from GeoNames (https://www.geonames.org), licensed under Creative");
lines.push(" * Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: only towns of 15,000+");
lines.push(" * people or seats of administration, district headquarters added, renamed cities shown by their current");
lines.push(" * names, and a short list of cities abroad.");
lines.push(" */");
lines.push("");
lines.push("/** Towns and cities in each state or union territory, separated by |. */");
lines.push("export const INDIA_PLACES: Record<string, string> = {");
for (const s of sortedStates) {
    const names = [...states[s].values()].sort((a, b) => a.localeCompare(b, "en"));
    lines.push(`  ${JSON.stringify(s)}: ${JSON.stringify(names.join("|"))},`);
}
lines.push("};");
lines.push("");
lines.push("/** Cities abroad, by country. */");
lines.push("export const ABROAD_PLACES: Record<string, string> = {");
for (const c of Object.keys(abroad).sort()) lines.push(`  ${JSON.stringify(c)}: ${JSON.stringify(abroad[c].join("|"))},`);
lines.push("};");
lines.push("");
lines.push("/** Old or other names, lower case letters only, and the places they find. */");
lines.push("export const PLACE_ALIASES: Record<string, string[]> = {");
for (const k of Object.keys(aliasOut).sort()) if (k) lines.push(`  ${JSON.stringify(k)}: ${JSON.stringify(aliasOut[k])},`);
lines.push("};");
lines.push("");

const out = path.join(__dirname, "..", "src", "content", "places.ts");
fs.writeFileSync(out, lines.join("\n"));
const countriesOut = path.join(__dirname, "..", "..", "backend", "backend", "data", "countries.json");
const countryList = [...new Set(Object.entries(countryName).filter(([cc]) => cc !== "IN")
    .flatMap(([cc, n]) => [n, cc === "NL" ? "The Netherlands" : null, cc === "US" ? "USA" : null, cc === "GB" ? "UK" : null,
        cc === "AE" ? "UAE" : null, cc === "US" ? "United States of America" : null].filter(Boolean))
    .map((n) => n.trim().toLowerCase()))].sort();
fs.writeFileSync(countriesOut, JSON.stringify(countryList) + "\n");
console.log(`Wrote ${countriesOut} (${countryList.length} names)`);
const total = sortedStates.reduce((n, s) => n + states[s].size, 0);
const abroadTotal = Object.values(abroad).reduce((n, l) => n + l.length, 0);
console.log(`India: ${total} places in ${sortedStates.length} states and union territories (${base} from GeoNames, ${added} headquarters added)`);
console.log(`Abroad: ${abroadTotal} cities in ${Object.keys(abroad).length} countries`);
console.log(`Aliases: ${Object.keys(aliasOut).length}`);
console.log(`Respelt (${respelt.length}): ${respelt.map(([s, a, b]) => `${a} -> ${b} (${s})`).join("; ")}`);
if (unverified.length) console.log(`Not found in GeoNames (${unverified.length}), check by hand:\n  ${unverified.join("\n  ")}`);
console.log(`Wrote ${out} (${fs.statSync(out).size} bytes)`);
