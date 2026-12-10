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
