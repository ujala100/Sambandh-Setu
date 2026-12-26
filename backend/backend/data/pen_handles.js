/**
 * Starting rules for Pen handles (services/pen/handles.js). The team changes them in the Team console
 * (Pen handles); these only fill an empty table, once.
 *
 * Categories:
 *  - system: words the site uses for its own pages and roles. Never given to a member.
 *  - brand: Sambandh's own names. Never given to a member; "contains" rules also block any handle
 *    that includes the name, so nobody can pose as the team (sambandh_support, realsambandh).
 *  - protected: well-known people and organisations. Kept for them: the team gives one only to the
 *    person or organisation it belongs to, after confirming who they are. Never sold.
 *  - premium: short or much-wanted ordinary words. Members can ask for one and the team decides.
 *    No price is set: charging for a handle needs the owner's decision first (docs/phase-2/REMAINING.md).
 *  - blocked: abusive words. "contains" only for words that do not occur inside ordinary words.
 *
 * Labels are for the team only. The list of protected names follows the practice of large platforms
 * (reserved names for notable people and brands, given out after verification; X, Instagram, GitHub
 * and Bluesky all keep such lists) and is a starting point, not a judgement of who is notable.
 */

const SYSTEM = [
    "admin", "administrator", "api", "app", "about", "account", "accounts", "auth", "billing", "blog", "careers", "collections",
    "concierge", "console", "contact", "dashboard", "dev", "docs", "drafts", "edit", "events", "event", "faq", "feed", "gifts", "guide",
    "help", "home", "inbox", "info", "invitations", "jobs", "legal", "login", "logout", "mail", "me", "media", "members", "membership",
    "messages", "mine", "mod", "moderator", "new", "news", "notifications", "null", "undefined", "anonymous", "official", "owner",
    "payments", "pen", "people", "press", "privacy", "profile", "register", "report", "reports", "root", "safety", "saved", "search",
    "security", "settings", "shop", "signup", "staff", "status", "store", "subscribe", "support", "system", "team", "terms", "topics",
    "user", "users", "verified", "verification", "write", "www", "abuse", "hostmaster", "postmaster", "webmaster", "noc", "sales",
    "marketing", "art", "explore", "discover", "following", "followers", "connections", "chat", "journey", "matching",
    "moderation", "appeals", "superadmin", "super_admin", "sysadmin", "bot", "robot",
];

/** [handle, how it matches]. */
const BRAND = [["sambandh", "contains"], ["sancharan", "contains"], ["setu", "exact"], ["setuguide", "exact"], ["sambandhsetu", "exact"]];

const PREMIUM = [
    "love", "poet", "poetry", "poems", "poem", "writer", "writers", "author", "authors", "stories", "story", "books", "book", "ink",
    "words", "verse", "verses", "shayari", "shayar", "shayri", "kavita", "kavi", "ghazal", "ghazals", "nazm", "dil", "ishq", "pyaar",
    "pyar", "prem", "mohabbat", "music", "life", "india", "bharat", "hindustan", "mumbai", "delhi", "kolkata", "chennai", "bengaluru",
    "bangalore", "hyderabad", "pune", "ceo", "cxo", "founder", "founders", "investor", "investors", "vip", "elite", "prive", "exclusive",
    "royal", "king", "queen", "prince", "princess", "hero", "legend", "star", "superstar", "god", "goddess", "moon", "sun", "rain",
    "monsoon", "heart", "soul", "dream", "dreams", "hope", "peace", "truth", "light", "travel", "food", "cricket", "bollywood", "film",
    "films", "cinema", "quotes", "thoughts", "diary", "journal", "letters", "novel", "novels", "fiction", "romance",
    "friends", "date", "dating", "family", "trust",
];

/** [handle, label for the team]. Common forms of each name; lookalikes and forms such as "real…", "…official" or "…18" are caught too. */
const PROTECTED = [
    // Cricket and other sport
    ["viratkohli", "Virat Kohli, cricketer"], ["imvkohli", "Virat Kohli, cricketer"], ["sachintendulkar", "Sachin Tendulkar, cricketer"],
    ["msdhoni", "MS Dhoni, cricketer"], ["rohitsharma", "Rohit Sharma, cricketer"], ["jaspritbumrah", "Jasprit Bumrah, cricketer"],
    ["hardikpandya", "Hardik Pandya, cricketer"], ["klrahul", "KL Rahul, cricketer"], ["ravindrajadeja", "Ravindra Jadeja, cricketer"],
    ["shubmangill", "Shubman Gill, cricketer"], ["rishabhpant", "Rishabh Pant, cricketer"], ["suryakumaryadav", "Suryakumar Yadav, cricketer"],
    ["yuvrajsingh", "Yuvraj Singh, cricketer"], ["souravganguly", "Sourav Ganguly, cricketer"], ["sauravganguly", "Sourav Ganguly, cricketer"],
    ["virendersehwag", "Virender Sehwag, cricketer"], ["harbhajansingh", "Harbhajan Singh, cricketer"], ["anilkumble", "Anil Kumble, cricketer"],
    ["rahuldravid", "Rahul Dravid, cricketer"], ["kapildev", "Kapil Dev, cricketer"], ["smritimandhana", "Smriti Mandhana, cricketer"],
    ["mithaliraj", "Mithali Raj, cricketer"], ["harmanpreetkaur", "Harmanpreet Kaur, cricketer"], ["jhulangoswami", "Jhulan Goswami, cricketer"],
    ["neerajchopra", "Neeraj Chopra, athlete"], ["pvsindhu", "PV Sindhu, badminton"], ["sainanehwal", "Saina Nehwal, badminton"],
    ["marykom", "Mary Kom, boxer"], ["abhinavbindra", "Abhinav Bindra, shooter"], ["sunilchhetri", "Sunil Chhetri, footballer"],
    ["viswanathananand", "Viswanathan Anand, chess"], ["dgukesh", "D Gukesh, chess"], ["praggnanandhaa", "R Praggnanandhaa, chess"],
    ["mirabaichanu", "Mirabai Chanu, weightlifter"], ["bajrangpunia", "Bajrang Punia, wrestler"], ["vineshphogat", "Vinesh Phogat, wrestler"],
    ["sakshimalik", "Sakshi Malik, wrestler"], ["leanderpaes", "Leander Paes, tennis"], ["saniamirza", "Sania Mirza, tennis"],
    ["ptusha", "PT Usha, athlete"], ["milkhasingh", "Milkha Singh, athlete"],
    // Film and television
    ["shahrukhkhan", "Shah Rukh Khan, actor"], ["iamsrk", "Shah Rukh Khan, actor"], ["srk", "Shah Rukh Khan, actor"],
    ["amitabhbachchan", "Amitabh Bachchan, actor"], ["srbachchan", "Amitabh Bachchan, actor"], ["salmankhan", "Salman Khan, actor"],
    ["beingsalmankhan", "Salman Khan, actor"], ["aamirkhan", "Aamir Khan, actor"], ["akshaykumar", "Akshay Kumar, actor"],
    ["hrithikroshan", "Hrithik Roshan, actor"], ["ranbirkapoor", "Ranbir Kapoor, actor"], ["ranveersingh", "Ranveer Singh, actor"],
    ["deepikapadukone", "Deepika Padukone, actor"], ["priyankachopra", "Priyanka Chopra, actor"], ["aliabhatt", "Alia Bhatt, actor"],
    ["katrinakaif", "Katrina Kaif, actor"], ["kareenakapoor", "Kareena Kapoor, actor"], ["anushkasharma", "Anushka Sharma, actor"],
    ["kanganaranaut", "Kangana Ranaut, actor"], ["vickykaushal", "Vicky Kaushal, actor"], ["kartikaaryan", "Kartik Aaryan, actor"],
    ["shahidkapoor", "Shahid Kapoor, actor"], ["ajaydevgn", "Ajay Devgn, actor"], ["tigershroff", "Tiger Shroff, actor"],
    ["varundhawan", "Varun Dhawan, actor"], ["sidharthmalhotra", "Sidharth Malhotra, actor"], ["kiaraadvani", "Kiara Advani, actor"],
    ["shraddhakapoor", "Shraddha Kapoor, actor"], ["sonamkapoor", "Sonam Kapoor, actor"], ["madhuridixit", "Madhuri Dixit, actor"],
    ["aishwaryarai", "Aishwarya Rai Bachchan, actor"], ["aishwaryaraibachchan", "Aishwarya Rai Bachchan, actor"],
    ["rajinikanth", "Rajinikanth, actor"], ["kamalhaasan", "Kamal Haasan, actor"], ["thalapathyvijay", "Vijay, actor"],
    ["actorvijay", "Vijay, actor"], ["ajithkumar", "Ajith Kumar, actor"], ["maheshbabu", "Mahesh Babu, actor"], ["alluarjun", "Allu Arjun, actor"],
    ["prabhas", "Prabhas, actor"], ["jrntr", "N. T. Rama Rao Jr., actor"], ["ramcharan", "Ram Charan, actor"],
    ["dulquersalmaan", "Dulquer Salmaan, actor"], ["mammootty", "Mammootty, actor"], ["mohanlal", "Mohanlal, actor"],
    ["fahadhfaasil", "Fahadh Faasil, actor"], ["nayanthara", "Nayanthara, actor"], ["samantharuthprabhu", "Samantha Ruth Prabhu, actor"],
    ["rashmikamandanna", "Rashmika Mandanna, actor"], ["nawazuddinsiddiqui", "Nawazuddin Siddiqui, actor"],
    ["pankajtripathi", "Pankaj Tripathi, actor"], ["manojbajpayee", "Manoj Bajpayee, actor"], ["ayushmannkhurrana", "Ayushmann Khurrana, actor"],
    ["rajkummarrao", "Rajkummar Rao, actor"], ["taapseepannu", "Taapsee Pannu, actor"], ["vidyabalan", "Vidya Balan, actor"],
    ["nanapatekar", "Nana Patekar, actor"], ["anilkapoor", "Anil Kapoor, actor"], ["sanjaydutt", "Sanjay Dutt, actor"],
    ["sunnydeol", "Sunny Deol, actor"], ["dharmendra", "Dharmendra, actor"], ["hemamalini", "Hema Malini, actor"],
    ["jayabachchan", "Jaya Bachchan, actor"], ["abhishekbachchan", "Abhishek Bachchan, actor"], ["saifalikhan", "Saif Ali Khan, actor"],
    ["karanjohar", "Karan Johar, filmmaker"], ["rohitshetty", "Rohit Shetty, filmmaker"], ["sanjayleelabhansali", "Sanjay Leela Bhansali, filmmaker"],
    ["rajkumarhirani", "Rajkumar Hirani, filmmaker"], ["anuragkashyap", "Anurag Kashyap, filmmaker"], ["zoyaakhtar", "Zoya Akhtar, filmmaker"],
    ["farahkhan", "Farah Khan, filmmaker"], ["ssrajamouli", "S. S. Rajamouli, filmmaker"], ["maniratnam", "Mani Ratnam, filmmaker"],
    ["ektakapoor", "Ekta Kapoor, producer"],
    // Music
    ["arrahman", "A. R. Rahman, composer"], ["arijitsingh", "Arijit Singh, singer"], ["shreyaghoshal", "Shreya Ghoshal, singer"],
    ["sonunigam", "Sonu Nigam, singer"], ["nehakakkar", "Neha Kakkar, singer"], ["badshah", "Badshah, rapper"],
    ["yoyohoneysingh", "Yo Yo Honey Singh, musician"], ["honeysingh", "Yo Yo Honey Singh, musician"], ["diljitdosanjh", "Diljit Dosanjh, singer"],
    ["sidhumoosewala", "Sidhu Moose Wala, singer"], ["apdhillon", "AP Dhillon, singer"], ["kumarsanu", "Kumar Sanu, singer"],
    ["uditnarayan", "Udit Narayan, singer"], ["alkayagnik", "Alka Yagnik, singer"], ["shankarmahadevan", "Shankar Mahadevan, singer"],
    ["vishaldadlani", "Vishal Dadlani, musician"], ["amittrivedi", "Amit Trivedi, composer"], ["kailashkher", "Kailash Kher, singer"],
    ["mohitchauhan", "Mohit Chauhan, singer"], ["latamangeshkar", "Lata Mangeshkar, singer"], ["ashabhosle", "Asha Bhosle, singer"],
    ["kishorekumar", "Kishore Kumar, singer"], ["mohammedrafi", "Mohammed Rafi, singer"], ["jagjitsingh", "Jagjit Singh, singer"],
    ["zakirhussain", "Zakir Hussain, musician"], ["anoushkashankar", "Anoushka Shankar, musician"], ["prateekkuhad", "Prateek Kuhad, musician"],
    ["raftaar", "Raftaar, rapper"], ["emiwaybantai", "Emiway Bantai, rapper"],
    // Writers and poets
    ["gulzar", "Gulzar, poet and lyricist"], ["javedakhtar", "Javed Akhtar, poet and lyricist"], ["kumarvishwas", "Kumar Vishwas, poet"],
    ["rahatindori", "Rahat Indori, poet"], ["amishtripathi", "Amish Tripathi, author"], ["chetanbhagat", "Chetan Bhagat, author"],
    ["ruskinbond", "Ruskin Bond, author"], ["arundhatiroy", "Arundhati Roy, author"], ["salmanrushdie", "Salman Rushdie, author"],
    ["vikramseth", "Vikram Seth, author"], ["jhumpalahiri", "Jhumpa Lahiri, author"], ["amitavghosh", "Amitav Ghosh, author"],
    ["sudhamurty", "Sudha Murty, author"], ["sudhamurthy", "Sudha Murty, author"], ["durjoydatta", "Durjoy Datta, author"],
    ["ravindersingh", "Ravinder Singh, author"], ["devduttpattanaik", "Devdutt Pattanaik, author"], ["shashitharoor", "Shashi Tharoor, author and MP"],
    ["piyushmishra", "Piyush Mishra, poet and actor"], ["irshadkamil", "Irshad Kamil, lyricist"], ["prasoonjoshi", "Prasoon Joshi, lyricist"],
    ["harivanshraibachchan", "Harivansh Rai Bachchan, poet"], ["ramdharisinghdinkar", "Ramdhari Singh Dinkar, poet"],
    ["munshipremchand", "Munshi Premchand, author"], ["rabindranathtagore", "Rabindranath Tagore, poet"], ["mirzaghalib", "Mirza Ghalib, poet"],
    ["faizahmadfaiz", "Faiz Ahmad Faiz, poet"], ["amritapritam", "Amrita Pritam, poet"], ["mahadeviverma", "Mahadevi Verma, poet"],
    // Business
    ["ratantata", "Ratan Tata, industrialist"], ["mukeshambani", "Mukesh Ambani, industrialist"], ["nitaambani", "Nita Ambani, businessperson"],
    ["akashambani", "Akash Ambani, businessperson"], ["ishaambani", "Isha Ambani, businessperson"], ["anantambani", "Anant Ambani, businessperson"],
    ["gautamadani", "Gautam Adani, industrialist"], ["anandmahindra", "Anand Mahindra, industrialist"], ["nandannilekani", "Nandan Nilekani, businessperson"],
    ["narayanamurthy", "N. R. Narayana Murthy, businessperson"], ["azimpremji", "Azim Premji, businessperson"],
    ["kumarmangalambirla", "Kumar Mangalam Birla, industrialist"], ["shivnadar", "Shiv Nadar, businessperson"], ["udaykotak", "Uday Kotak, banker"],
    ["kiranmazumdarshaw", "Kiran Mazumdar-Shaw, businessperson"], ["falguninayar", "Falguni Nayar, businessperson"],
    ["deepindergoyal", "Deepinder Goyal, businessperson"], ["vijayshekharsharma", "Vijay Shekhar Sharma, businessperson"],
    ["kunalshah", "Kunal Shah, businessperson"], ["nithinkamath", "Nithin Kamath, businessperson"], ["bhavishaggarwal", "Bhavish Aggarwal, businessperson"],
    ["riteshagarwal", "Ritesh Agarwal, businessperson"], ["harshgoenka", "Harsh Goenka, industrialist"], ["adarpoonawalla", "Adar Poonawalla, businessperson"],
    ["sundarpichai", "Sundar Pichai, businessperson"], ["satyanadella", "Satya Nadella, businessperson"], ["indranooyi", "Indra Nooyi, businessperson"],
    ["elonmusk", "Elon Musk, businessperson"], ["billgates", "Bill Gates, businessperson"], ["jeffbezos", "Jeff Bezos, businessperson"],
    ["markzuckerberg", "Mark Zuckerberg, businessperson"], ["timcook", "Tim Cook, businessperson"], ["samaltman", "Sam Altman, businessperson"],
    ["warrenbuffett", "Warren Buffett, investor"],
    // Public life
    ["narendramodi", "Narendra Modi, Prime Minister"], ["rahulgandhi", "Rahul Gandhi, politician"], ["soniagandhi", "Sonia Gandhi, politician"],
    ["priyankagandhi", "Priyanka Gandhi Vadra, politician"], ["amitshah", "Amit Shah, politician"], ["arvindkejriwal", "Arvind Kejriwal, politician"],
    ["mamatabanerjee", "Mamata Banerjee, politician"], ["yogiadityanath", "Yogi Adityanath, politician"], ["nitishkumar", "Nitish Kumar, politician"],
    ["akhileshyadav", "Akhilesh Yadav, politician"], ["sharadpawar", "Sharad Pawar, politician"], ["uddhavthackeray", "Uddhav Thackeray, politician"],
    ["drsjaishankar", "S. Jaishankar, politician"], ["nirmalasitharaman", "Nirmala Sitharaman, politician"], ["droupadimurmu", "Droupadi Murmu, President"],
    ["mkstalin", "M. K. Stalin, politician"], ["chandrababunaidu", "N. Chandrababu Naidu, politician"], ["revanthreddy", "Revanth Reddy, politician"],
    ["siddaramaiah", "Siddaramaiah, politician"], ["pinarayivijayan", "Pinarayi Vijayan, politician"], ["himantabiswasarma", "Himanta Biswa Sarma, politician"],
    ["bhagwantmann", "Bhagwant Mann, politician"], ["devendrafadnavis", "Devendra Fadnavis, politician"], ["eknathshinde", "Eknath Shinde, politician"],
    ["rajnathsingh", "Rajnath Singh, politician"], ["nitingadkari", "Nitin Gadkari, politician"], ["smritiirani", "Smriti Irani, politician"],
    ["mallikarjunkharge", "Mallikarjun Kharge, politician"], ["asaduddinowaisi", "Asaduddin Owaisi, politician"],
    ["apjabdulkalam", "A. P. J. Abdul Kalam, former President"], ["manmohansingh", "Manmohan Singh, former Prime Minister"],
    ["atalbiharivajpayee", "Atal Bihari Vajpayee, former Prime Minister"], ["mahatmagandhi", "Mahatma Gandhi"], ["drambedkar", "B. R. Ambedkar"],
    ["babasahebambedkar", "B. R. Ambedkar"], ["subhaschandrabose", "Subhas Chandra Bose"], ["bhagatsingh", "Bhagat Singh"],
    ["swamivivekananda", "Swami Vivekananda"], ["joebiden", "Joe Biden, politician"], ["donaldtrump", "Donald Trump, politician"],
    ["barackobama", "Barack Obama, politician"], ["rishisunak", "Rishi Sunak, politician"], ["keirstarmer", "Keir Starmer, politician"],
    ["justintrudeau", "Justin Trudeau, politician"],
    // Spiritual teachers
    ["srisriravishankar", "Sri Sri Ravi Shankar, spiritual teacher"], ["sadhguru", "Sadhguru, spiritual teacher"], ["dalailama", "The Dalai Lama"],
    ["moraribapu", "Morari Bapu, spiritual teacher"], ["babaramdev", "Baba Ramdev, yoga teacher"], ["gaurgopaldas", "Gaur Gopal Das, speaker"],
    ["jayakishori", "Jaya Kishori, speaker"], ["bkshivani", "BK Shivani, speaker"], ["premanandmaharaj", "Premanand Maharaj, spiritual teacher"],
    // Creators
    ["bhuvanbam", "Bhuvan Bam, creator"], ["carryminati", "CarryMinati, creator"], ["ashishchanchlani", "Ashish Chanchlani, creator"],
    ["prajaktakoli", "Prajakta Koli, creator"], ["mostlysane", "Prajakta Koli, creator"], ["kushakapila", "Kusha Kapila, creator"],
    ["dollysingh", "Dolly Singh, creator"], ["ranveerallahbadia", "Ranveer Allahbadia, creator"], ["beerbiceps", "Ranveer Allahbadia, creator"],
    ["dhruvrathee", "Dhruv Rathee, creator"], ["ravishkumar", "Ravish Kumar, journalist"], ["samayraina", "Samay Raina, comedian"],
    ["zakirkhan", "Zakir Khan, comedian"], ["tanmaybhat", "Tanmay Bhat, comedian"], ["kunalkamra", "Kunal Kamra, comedian"],
    ["harshbeniwal", "Harsh Beniwal, creator"], ["amitbhadana", "Amit Bhadana, creator"], ["triggeredinsaan", "Triggered Insaan, creator"],
    ["technicalguruji", "Technical Guruji, creator"], ["elvishyadav", "Elvish Yadav, creator"],
    // International
    ["taylorswift", "Taylor Swift, singer"], ["beyonce", "Beyoncé, singer"], ["rihanna", "Rihanna, singer"], ["cristiano", "Cristiano Ronaldo, footballer"],
    ["cristianoronaldo", "Cristiano Ronaldo, footballer"], ["leomessi", "Lionel Messi, footballer"], ["neymarjr", "Neymar, footballer"],
    ["selenagomez", "Selena Gomez, singer"], ["justinbieber", "Justin Bieber, singer"], ["arianagrande", "Ariana Grande, singer"],
    ["dwaynejohnson", "Dwayne Johnson, actor"], ["therock", "Dwayne Johnson, actor"], ["oprah", "Oprah Winfrey, host"],
    ["emmawatson", "Emma Watson, actor"], ["tomcruise", "Tom Cruise, actor"], ["leonardodicaprio", "Leonardo DiCaprio, actor"],
    ["edsheeran", "Ed Sheeran, singer"], ["billieeilish", "Billie Eilish, singer"], ["shakira", "Shakira, singer"], ["ladygaga", "Lady Gaga, singer"],
    ["zendaya", "Zendaya, actor"], ["blackpink", "Blackpink, band"],
    // Organisations and brands
    ["isro", "ISRO"], ["drdo", "DRDO"], ["bcci", "BCCI"], ["unicef", "UNICEF"], ["unesco", "UNESCO"], ["redcross", "Red Cross"],
    ["indiatoday", "India Today"], ["ndtv", "NDTV"], ["timesofindia", "The Times of India"], ["hindustantimes", "Hindustan Times"],
    ["thehindu", "The Hindu"], ["aajtak", "Aaj Tak"], ["zeenews", "Zee News"], ["bbc", "BBC"], ["cnn", "CNN"], ["reuters", "Reuters"],
    ["tata", "Tata Group"], ["reliance", "Reliance"], ["infosys", "Infosys"], ["wipro", "Wipro"], ["airtel", "Airtel"], ["jio", "Jio"],
    ["flipkart", "Flipkart"], ["amazon", "Amazon"], ["google", "Google"], ["microsoft", "Microsoft"], ["apple", "Apple"], ["meta", "Meta"],
    ["facebook", "Facebook"], ["instagram", "Instagram"], ["whatsapp", "WhatsApp"], ["youtube", "YouTube"], ["netflix", "Netflix"],
    ["spotify", "Spotify"], ["twitter", "Twitter / X"], ["linkedin", "LinkedIn"], ["zomato", "Zomato"], ["swiggy", "Swiggy"], ["paytm", "Paytm"],
    ["phonepe", "PhonePe"], ["razorpay", "Razorpay"], ["uber", "Uber"], ["olacabs", "Ola"], ["nykaa", "Nykaa"], ["myntra", "Myntra"],
    ["zerodha", "Zerodha"], ["hdfcbank", "HDFC Bank"], ["icicibank", "ICICI Bank"], ["sbi", "State Bank of India"], ["axisbank", "Axis Bank"],
    ["lic", "LIC"], ["irctc", "IRCTC"], ["indianrailways", "Indian Railways"], ["airindia", "Air India"], ["indigo", "IndiGo"], ["oyo", "OYO"],
    ["makemytrip", "MakeMyTrip"], ["shaadi", "Shaadi.com"], ["bharatmatrimony", "BharatMatrimony"], ["jeevansathi", "Jeevansathi"],
    ["tinder", "Tinder"], ["bumble", "Bumble"], ["hinge", "Hinge"], ["aisle", "Aisle"],
];

/** Abusive words. [word, how it matches]: "contains" only where the word never sits inside an ordinary one. */
const BLOCKED = [
    ["fuck", "contains"], ["motherfucker", "contains"], ["bitch", "contains"], ["bastard", "contains"], ["asshole", "contains"],
    ["nigger", "contains"], ["nigga", "contains"], ["faggot", "contains"], ["rapist", "exact"], ["pedophile", "contains"],
    ["paedophile", "contains"], ["chutiya", "contains"], ["madarchod", "contains"], ["behenchod", "contains"],
    ["bhenchod", "contains"], ["bhosdike", "contains"], ["bhosda", "contains"], ["gandu", "exact"], ["harami", "contains"],
    ["porn", "contains"], ["xxx", "exact"], ["sex", "exact"], ["rape", "exact"], ["randi", "exact"], ["lund", "exact"], ["cunt", "exact"],
    ["shit", "exact"], ["whore", "contains"], ["slut", "exact"], ["dick", "exact"], ["penis", "exact"], ["vagina", "exact"], ["nude", "exact"],
    ["nudes", "exact"], ["hitler", "contains"],
];

module.exports = { SYSTEM, BRAND, PREMIUM, PROTECTED, BLOCKED, SEED_VERSION: "2026-12-26" };
