// Bangladesh address picker data: division → district → upazila/thana. All 8 divisions and 64 districts;
// upazilas are listed for the busiest retail districts, other districts take a typed upazila.
export const DIVISIONS: Record<string, string[]> = {
  Dhaka: ["Dhaka", "Gazipur", "Narayanganj", "Narsingdi", "Manikganj", "Munshiganj", "Tangail", "Kishoreganj", "Faridpur", "Gopalganj", "Madaripur", "Rajbari", "Shariatpur"],
  Chattogram: ["Chattogram", "Cox's Bazar", "Cumilla", "Feni", "Noakhali", "Lakshmipur", "Chandpur", "Brahmanbaria", "Rangamati", "Khagrachhari", "Bandarban"],
  Rajshahi: ["Rajshahi", "Bogura", "Pabna", "Sirajganj", "Natore", "Naogaon", "Chapainawabganj", "Joypurhat"],
  Khulna: ["Khulna", "Jashore", "Satkhira", "Bagerhat", "Kushtia", "Jhenaidah", "Magura", "Narail", "Chuadanga", "Meherpur"],
  Barishal: ["Barishal", "Patuakhali", "Bhola", "Pirojpur", "Barguna", "Jhalokati"],
  Sylhet: ["Sylhet", "Moulvibazar", "Habiganj", "Sunamganj"],
  Rangpur: ["Rangpur", "Dinajpur", "Gaibandha", "Kurigram", "Lalmonirhat", "Nilphamari", "Panchagarh", "Thakurgaon"],
  Mymensingh: ["Mymensingh", "Jamalpur", "Netrokona", "Sherpur"],
};

export const UPAZILAS: Record<string, string[]> = {
  Dhaka: ["Dhanmondi", "Gulshan", "Mirpur", "Mohammadpur", "Motijheel", "Uttara", "Tejgaon", "Lalbagh", "Kotwali", "Ramna", "Pallabi", "Badda", "Khilgaon", "Jatrabari", "Savar", "Keraniganj", "Dhamrai", "Nawabganj", "Dohar"],
  Gazipur: ["Gazipur Sadar", "Tongi", "Kaliakair", "Kapasia", "Sreepur", "Kaliganj"],
  Narayanganj: ["Narayanganj Sadar", "Fatullah", "Siddhirganj", "Rupganj", "Sonargaon", "Araihazar", "Bandar"],
  Chattogram: ["Kotwali", "Panchlaish", "Double Mooring", "Pahartali", "Halishahar", "Chandgaon", "Bayazid", "Hathazari", "Patiya", "Sitakunda", "Mirsharai", "Raozan", "Anwara"],
  Cumilla: ["Cumilla Sadar", "Cumilla Sadar Dakshin", "Laksam", "Daudkandi", "Chauddagram", "Debidwar", "Muradnagar"],
  Sylhet: ["Sylhet Sadar", "Beanibazar", "Golapganj", "Bishwanath", "Companiganj", "Zakiganj"],
  Rajshahi: ["Boalia", "Rajpara", "Motihar", "Shah Makhdum", "Paba", "Godagari", "Bagha", "Puthia"],
  Khulna: ["Khulna Sadar", "Sonadanga", "Khalishpur", "Daulatpur", "Dumuria", "Batiaghata", "Rupsha"],
  Bogura: ["Bogura Sadar", "Sherpur", "Shibganj", "Gabtali", "Kahaloo", "Adamdighi"],
  Mymensingh: ["Mymensingh Sadar", "Trishal", "Bhaluka", "Muktagachha", "Gafargaon", "Phulpur"],
  Rangpur: ["Rangpur Sadar", "Mithapukur", "Pirganj", "Badarganj", "Gangachara", "Kaunia"],
  Barishal: ["Barishal Sadar", "Bakerganj", "Babuganj", "Banaripara", "Gournadi", "Mehendiganj"],
  "Cox's Bazar": ["Cox's Bazar Sadar", "Teknaf", "Ukhia", "Ramu", "Chakaria", "Maheshkhali"],
  Jashore: ["Jashore Sadar", "Jhikargachha", "Sharsha", "Chaugachha", "Manirampur", "Keshabpur"],
};

export const divisionOf = (district: string) => Object.keys(DIVISIONS).find(d => DIVISIONS[d].includes(district)) ?? "";

/** Bangla names of the 64 districts (for display and for reading pasted Bangla addresses). */
export const DISTRICT_BN: Record<string, string> = {
  Dhaka: "ঢাকা", Gazipur: "গাজীপুর", Narayanganj: "নারায়ণগঞ্জ", Narsingdi: "নরসিংদী", Manikganj: "মানিকগঞ্জ", Munshiganj: "মুন্সিগঞ্জ", Tangail: "টাঙ্গাইল",
  Kishoreganj: "কিশোরগঞ্জ", Faridpur: "ফরিদপুর", Gopalganj: "গোপালগঞ্জ", Madaripur: "মাদারীপুর", Rajbari: "রাজবাড়ী", Shariatpur: "শরীয়তপুর",
  Chattogram: "চট্টগ্রাম", "Cox's Bazar": "কক্সবাজার", Cumilla: "কুমিল্লা", Feni: "ফেনী", Noakhali: "নোয়াখালী", Lakshmipur: "লক্ষ্মীপুর", Chandpur: "চাঁদপুর",
  Brahmanbaria: "ব্রাহ্মণবাড়িয়া", Rangamati: "রাঙ্গামাটি", Khagrachhari: "খাগড়াছড়ি", Bandarban: "বান্দরবান",
  Rajshahi: "রাজশাহী", Bogura: "বগুড়া", Pabna: "পাবনা", Sirajganj: "সিরাজগঞ্জ", Natore: "নাটোর", Naogaon: "নওগাঁ", Chapainawabganj: "চাঁপাইনবাবগঞ্জ", Joypurhat: "জয়পুরহাট",
  Khulna: "খুলনা", Jashore: "যশোর", Satkhira: "সাতক্ষীরা", Bagerhat: "বাগেরহাট", Kushtia: "কুষ্টিয়া", Jhenaidah: "ঝিনাইদহ", Magura: "মাগুরা", Narail: "নড়াইল",
  Chuadanga: "চুয়াডাঙ্গা", Meherpur: "মেহেরপুর",
  Barishal: "বরিশাল", Patuakhali: "পটুয়াখালী", Bhola: "ভোলা", Pirojpur: "পিরোজপুর", Barguna: "বরগুনা", Jhalokati: "ঝালকাঠি",
  Sylhet: "সিলেট", Moulvibazar: "মৌলভীবাজার", Habiganj: "হবিগঞ্জ", Sunamganj: "সুনামগঞ্জ",
  Rangpur: "রংপুর", Dinajpur: "দিনাজপুর", Gaibandha: "গাইবান্ধা", Kurigram: "কুড়িগ্রাম", Lalmonirhat: "লালমনিরহাট", Nilphamari: "নীলফামারী", Panchagarh: "পঞ্চগড়", Thakurgaon: "ঠাকুরগাঁও",
  Mymensingh: "ময়মনসিংহ", Jamalpur: "জামালপুর", Netrokona: "নেত্রকোণা", Sherpur: "শেরপুর",
};
/** Old and common spellings people still type. */
export const DISTRICT_ALIASES: Record<string, string> = {
  chittagong: "Chattogram", ctg: "Chattogram", comilla: "Cumilla", barisal: "Barishal", jessore: "Jashore", bogra: "Bogura",
  "coxs bazar": "Cox's Bazar", "cox bazar": "Cox's Bazar", moulvibazar: "Moulvibazar", "moulvi bazar": "Moulvibazar", chapai: "Chapainawabganj",
  "chapai nawabganj": "Chapainawabganj", netrakona: "Netrokona", jhalakathi: "Jhalokati", "চট্রগ্রাম": "Chattogram", "বগুরা": "Bogura",
};
export const ALL_DISTRICTS = Object.values(DIVISIONS).flat();
/** Upazila/thana → district, for the upazilas we list (Mirpur → Dhaka). */
export const districtOfUpazila = (upazila: string) => Object.keys(UPAZILAS).find(d => UPAZILAS[d].some(u => u.toLowerCase() === upazila.toLowerCase())) ?? "";
