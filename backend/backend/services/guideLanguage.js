/**
 * Setu Guide: reading what a member typed, before the built-in responder looks for meaning.
 *
 * normalise() lowercases, folds Unicode compatibility forms, removes invisible characters, shortens
 * a letter typed three or more times in a row to two ("hiiiii" becomes "hii", "sooo" becomes
 * "soo"), and expands common chat shorthand ("u" becomes "you", "pls" becomes "please", "msg"
 * becomes "message"), so the patterns in guideConversation.js only need one spelling.
 *
 * languageOf() picks the language of the reply:
 *   "hi"        Hindi in Devanagari
 *   "bn"        Bengali script (also romanised Bengali)
 *   "as"        Assamese: Bengali script with ৰ or ৱ, letters Bengali does not use (also romanised Assamese)
 *   "hinglish"  Hindi written in Latin letters, often mixed with English
 *   "en"        everything else
 * Nothing is stored: the language only chooses which written reply is shown.
 */

const EXPANSIONS = {
    u: "you", ur: "your", urs: "yours", r: "are", y: "why", n: "and",
    pls: "please", plz: "please", plss: "please", plzz: "please", pleasee: "please", plis: "please",
    msg: "message", msgs: "messages", msged: "messaged", msging: "messaging", mssg: "message", txt: "text", txted: "texted", txting: "texting",
    rply: "reply", rpl: "reply", replyng: "replying", repling: "replying", replyin: "replying", replie: "reply", replys: "replies",
    wat: "what", wht: "what", wut: "what", whts: "what's", wats: "what's", whats: "what's", abt: "about", bout: "about",
    bcoz: "because", bcz: "because", coz: "because", cuz: "because", cos: "because", becoz: "because", bc: "because",
    gf: "girlfriend", bf: "boyfriend",
    thx: "thanks", thnx: "thanks", thnks: "thanks", tnx: "thanks", thanx: "thanks", thanku: "thank you", thankyou: "thank you", tq: "thank you", ty: "thank you", tysm: "thank you so much",
    gm: "good morning", gn: "good night", hw: "how", hru: "how are you", wbu: "what about you", hbu: "how about you",
    k: "ok", kk: "ok", okk: "ok", okie: "ok", okey: "ok", okay: "ok", oki: "ok",
    luv: "love", wanna: "want to", gonna: "going to", gotta: "got to", lemme: "let me",
    dont: "don't", cant: "can't", wont: "won't", didnt: "didn't", doesnt: "doesn't", isnt: "isn't", arent: "aren't", wasnt: "wasn't",
    hasnt: "hasn't", havent: "haven't", shouldnt: "shouldn't", wouldnt: "wouldn't", couldnt: "couldn't",
    im: "i'm", ive: "i've", youre: "you're", hes: "he's", shes: "she's", theyre: "they're", thats: "that's", whos: "who's",
    idk: "i don't know", btw: "by the way", rn: "right now", tmrw: "tomorrow", tmr: "tomorrow", tomo: "tomorrow", b4: "before",
    bday: "birthday", sry: "sorry", sory: "sorry", sorri: "sorry", ppl: "people", pic: "photo", pics: "photos", pix: "photos",
    hlo: "hello", hllo: "hello", helo: "hello", hullo: "hello", hellow: "hello", hy: "hi",
    brekup: "breakup", breakp: "breakup", brkup: "breakup", brakeup: "breakup", brokeup: "broke up", brockup: "breakup", breckup: "breakup",
    gost: "ghost", gosted: "ghosted", ghostd: "ghosted", ignor: "ignore", ignord: "ignored", ignorng: "ignoring",
    relation: "relationship", relationshp: "relationship", realtionship: "relationship", relashionship: "relationship",
    nhi: "nahi", nai: "nahi", nahin: "nahi", kyu: "kyun", kyon: "kyun", kiu: "kyun", bhot: "bahut", bohot: "bahut", bahot: "bahut",
    pyar: "pyaar", shadi: "shaadi", gharwale: "ghar wale", gharwalo: "ghar walon", muje: "mujhe", mjhe: "mujhe",
    kese: "kaise", kaisey: "kaise", krna: "karna", krni: "karni", kru: "karu", karun: "karu", karoon: "karu", krun: "karu",
    chaiye: "chahiye", chahie: "chahiye", chahye: "chahiye", dubara: "dobara", fir: "phir"
};

/** Lowercase, compatibility-folded, invisible characters removed, letter runs shortened, shorthand expanded. */
const normalise = (raw) => {
    let t = String(raw || "").normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "").toLowerCase();
    t = t.replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, "-");
    t = t.replace(/(\p{L})\1{2,}/gu, "$1$1");
    t = t.replace(/\s+/g, " ").trim();
    return t.split(" ").map((word) => {
        const m = word.match(/^([^\p{L}\p{N}']*)([\p{L}\p{N}']+)([^\p{L}\p{N}']*)$/u);
        if (!m) return word;
        const exp = Object.prototype.hasOwnProperty.call(EXPANSIONS, m[2]) ? EXPANSIONS[m[2]] : null;
        return exp ? `${m[1]}${exp}${m[3]}` : word;
    }).join(" ");
};

/** The words of a normalised message, without punctuation. */
const words = (t) => String(t || "").replace(/[^\p{L}\p{N}\p{M}'\s]/gu, " ").split(/\s+/).filter(Boolean);

/** A normalised message without punctuation, for whole-message patterns ("why?" reads as "why"). */
const bare = (t) => words(t).join(" ");

const HINGLISH = new Map(Object.entries({
    kya: 1, kyaa: 1, hai: 1, hain: 1, hoon: 1, hu: 0.5, mujhe: 1, mujhko: 1, mujhse: 1, mera: 1, meri: 1, mere: 1, tera: 1, teri: 1, tere: 1,
    usse: 1, usko: 1, unse: 1, unko: 1, uska: 1, uski: 1, unka: 1, unki: 1, inka: 1, inki: 1, baat: 1, karu: 1, karna: 1, karni: 1,
    karte: 1, karti: 1, karta: 1, chahiye: 1, nahi: 1, kaise: 1, kaisa: 1, kaisi: 1, kyun: 1, batao: 1, bataiye: 1, bataye: 1,
    pyaar: 1, yaar: 1, accha: 1, acha: 1, achha: 1, theek: 1, thik: 0.5, haan: 1, dobara: 1, phir: 0.5, wapas: 1, gussa: 1, naraz: 1,
    naraaz: 1, jhagda: 1, jhagra: 1, shaadi: 1, ghar: 0.5, wale: 0.5, samajh: 1, samjhao: 1, matlab: 1, bahut: 1, bhi: 0.5, lekin: 1,
    magar: 1, agar: 1, toh: 1, abhi: 1, kuch: 1, kab: 1, kahan: 1, kitna: 1, kitni: 1, sach: 0.5, dil: 0.5, dost: 1, dosti: 1,
    akela: 1, akeli: 1, raha: 1, rahi: 1, rahe: 1, gaya: 1, gayi: 1, tha: 1, thi: 1, hoga: 1, hogi: 1, mai: 0.5, main: 0.5, hum: 0.5,
    tum: 1, aap: 1, apna: 1, apni: 1, apne: 1, woh: 1, wo: 0.5, yeh: 1, ye: 0.5, wala: 1, wali: 1, kar: 0.5, ho: 0.5, milna: 1, milne: 1,
    kaun: 1, kisko: 1, kaha: 0.5, bol: 0.5, bolu: 1, likhu: 1, puchu: 1, poochu: 1, shukriya: 1, dhanyavaad: 1, dhanyawad: 1,
    namaste: 0.5, haal: 1, ladki: 1, ladka: 1, chhod: 1, chod: 0.5, diya: 1, diye: 1, liya: 1, sakta: 1, sakti: 1, sakte: 1, hota: 1, hoti: 1,
    likho: 1, likhiye: 1, likhna: 1, likhdo: 1, shayari: 1, sunao: 1, sunaiye: 1, dijiye: 1, karo: 1, kijiye: 1, mein: 1, aur: 0.5, ek: 0.5, par: 0.5,
    // Everyday words the 28 Dec review found missing ("kal delhi me mausam kaisa rahega", "usne cheat kiya").
    usne: 1, uske: 1, unhone: 1, unke: 1, iske: 1, kiya: 1, kiye: 1, kal: 0.5, mausam: 1, rahega: 1, rahegi: 1, rahenge: 1, bhai: 0.5, ka: 0.5, ke: 0.5,
    na: 0.5, kara: 0.5, dusri: 1, dusra: 1, mili: 1, mila: 1, kitne: 1, din: 0.5, gaye: 1, hafte: 1, raat: 1, sabse: 1, zyada: 1, jyada: 1, lagta: 1,
    lagti: 1, dekhti: 1, dekhta: 1, rehti: 1, rehta: 1, koi: 1, bola: 1, boli: 1, bhool: 1, bhul: 1, kisi: 1, humara: 1, hamara: 1, humari: 1, hamari: 1,
    saal: 1, pata: 0.5, bataya: 1, manaye: 1, manaaye: 1, dono: 1, kyunki: 1, isliye: 1, sirf: 1, bas: 0.5, waise: 1, ab: 0.5, jab: 1, tab: 0.5
}));
const BENGALI_LATIN = new Set(["ami", "tumi", "apni", "kemon", "acho", "achen", "achis", "bhalo", "valo", "bhalobashi", "bhalobasha", "korbo",
    "korchi", "korche", "korbe", "amar", "tomar", "apnar", "kotha", "bolbo", "keno", "hoyeche", "hobe", "dhonnobad", "ache", "naki", "kintu", "khub", "ekta", "amake", "tomake",
    "kore", "bhulbo", "okey", "oke", "ekhon", "onyo", "sathe", "bujhchi", "bujhte", "parchi", "parbo", "lagche", "hoye", "gelo", "chilo", "theke", "jonno",
    "kichu", "keu", "bolche", "dicche", "korte", "korechi", "hocche", "amra", "tomra", "ora", "eta", "ota", "biye", "chele", "meye", "baba", "bhoy"]);
const ASSAMESE_LATIN = new Set(["kenekua", "kene", "asa", "aso", "moi", "mur", "tumar", "apunar", "bhal", "kiba", "kot", "dhanyabad", "kobo", "kori", "asu", "mok", "tumak"]);

const hinglishScore = (ws) => ws.reduce((s, w) => s + (HINGLISH.get(w) || 0), 0);

/**
 * The reply language for one message: native script first, then romanised Hindi, Bengali and
 * Assamese by their common words, else English.
 */
const languageOf = (t) => {
    const s = String(t || "");
    const deva = (s.match(/[\u0900-\u097f]/g) || []).length;
    const beng = (s.match(/[\u0980-\u09ff]/g) || []).length;
    const latin = (s.match(/[a-z]/gi) || []).length;
    if (deva && deva >= beng && deva * 2 >= latin) return "hi";
    if (beng && beng * 2 >= latin) return /[\u09f0\u09f1]/.test(s) ? "as" : "bn";
    const ws = words(s);
    if (!ws.length) return "en";
    const as = ws.filter((w) => ASSAMESE_LATIN.has(w)).length;
    const bn = ws.filter((w) => BENGALI_LATIN.has(w)).length;
    const hi = hinglishScore(ws);
    if (as >= 2 && as >= bn) return "as";
    if (bn >= 2 && bn >= hi) return "bn";
    if (hi >= 2 || (hi >= 1 && ws.length <= 3 && ws.some((w) => (HINGLISH.get(w) || 0) >= 1))) return "hinglish";
    return "en";
};

module.exports = { normalise, words, bare, languageOf };
