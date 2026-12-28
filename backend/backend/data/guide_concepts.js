/**
 * Setu Guide: the concepts that the concept reading (services/guideConcepts.js) looks for, and the replies it
 * writes when a combination of them describes a situation that no written pattern caught.
 *
 * A concept is one idea ("family", "marriage", "pressure", "says one thing, does another") in the words members
 * use for it: English as typed in chat, Hinglish, Hindi and Bengali. A situation is a combination of concepts,
 * so "mummy papa roz shaadi ki baat chhed dete hai" and "my parents keep comparing me with my cousin who married
 * at 25" are both read as pressure to marry, from the ideas in them rather than from their exact words.
 *
 * Written by the team from the Guide's own scope (relationships, family, dating safety). Nothing here is learned
 * from members' conversations, and no member's words are copied into it. Every reply asks at most one question,
 * offers a reading rather than a verdict, and never names a diagnosis.
 */

/** Joins the wordings of one concept into one alternation. */
const W = (...parts) => parts.join("|");

const CONCEPTS = {
    family: W("parents?", "family", "families", "mom", "mum", "mother", "mummy", "mumma", "maa", "dad", "father", "papa", "daddy",
        "in-?laws?", "mother-in-law", "father-in-law", "relatives?", "cousins?", "aunty", "aunties", "auntie", "uncles?", "grandparents?",
        "grandfather", "grandmother", "nani", "dadi", "nana", "dada", "chacha", "chachi", "mama ji", "mami", "bua", "mausi",
        "ghar ?wale", "gharwale", "ghar walo", "ghar walon", "ghar waale", "family wale", "saas", "sasur", "sasural", "ladke wale", "ladki wale",
        "ladke ki family", "ladki ki family", "rishtedaar", "rishtedar", "rishta wali aunty", "bhaiya", "didi", "my son", "my daughter", "my kids",
        "baba", "baba ma", "ma baba", "amar ma", "amar baba", "barir lok", "everyone keeps asking", "relatives keep asking", "society", "samaj", "log kya kahenge",
        "माता-पिता", "मम्मी", "पापा", "घर वाले", "घरवाले", "परिवार", "सास", "ससुर", "ससुराल", "माँ", "मां", "पिताजी", "বাবা", "মা", "পরিবার", "শ্বশুর", "শাশুড়ি"),
    marriage: W("marry", "marrying", "married", "marriage", "wedding", "shaadi", "shadi", "vivah", "byah", "biye", "biyer", "nikah", "rishta", "rishtas",
        "rishte", "proposals?", "alliance", "settle down", "settled", "kundli", "kundali", "horoscope", "gotra", "engagement", "engaged", "remarry",
        "remarrying", "remarriage", "matrimony", "matrimonial", "interests from my profile", "sent more interests", "tumhari baari", "your turn",
        "शादी", "रिश्ता", "रिश्ते", "विवाह", "বিয়ে"),
    pressure: W("pressure", "pressuring", "pressurising", "pressurizing", "pushing", "pushes", "pushed", "insists?", "insisting", "keeps? asking",
        "keep on asking", "keeps? sending", "keep bringing", "every (?:call|visit|phone call|time we talk)", "won'?t stop", "keeps? calling", "keep on calling",
        "constantly", "baar baar", "tired of (?:it|this|hearing|being asked)", "nagging", "nags?", "taunts?", "taunting", "comparing", "compares?", "compared", "roz",
        "har roz", "har din", "every day", "every single day", "baat chhed\\w*", "peeche pade", "peeche padi", "chap", "dabav", "dabaav", "majboor",
        "ab tumhari baari", "when is your turn", "age ho gayi", "umar ho gayi", "(?:2[5-9]|3\\d) (?:ki|ka) (?:ho gayi|ho gaya|hu|hoon)",
        "settled hai", "rishta wali aunty", "sent more interests", "दबाव", "ताने", "পীড়াপীড়ি", "চাপ"),
    oppose: W("against", "oppose\\w*", "disapprove\\w*", "said no to (?:him|her|it|us|the match)", "not accept\\w*", "won't accept", "wont accept",
        "refuse\\w*", "don't agree", "not agree\\w*", "nahi maan\\w*", "mana kar\\w*", "rishta khatam", "disown\\w*", "cut (?:me|us) off",
        "baat nahi ki", "won't talk to me", "stopped talking to me", "roommate", "pretend\\w*", "hide (?:it|us|our relationship)", "doesn't even know",
        "don't know about us", "stop seeing (?:her|him)", "wait till", "chhara biye debe na"),
    difference: W("caste", "castes", "religion", "religions", "community", "communities", "muslim", "hindu", "christian", "sikh", "jain", "parsi",
        "buddhist", "dalit", "brahmin", "another state", "different state", "other state", "north indian", "south indian", "bengali", "bangali",
        "marathi", "punjabi", "gujarati", "tamil", "telugu", "malayali", "bihari", "divorced", "divorcee", "widow", "widower", "age gap",
        "both guys", "two women", "two men", "both women", "gay", "lesbian", "queer", "same[- ]sex", "bisexual", "dusri caste", "doosri caste",
        "biradari", "kundli match", "gotra", "तलाकशुदा", "जाति", "धर्म"),
    partner: W("him", "her", "he", "she", "woh", "wo", "boyfriend", "girlfriend", "partner", "relationship", "together", "dating", "love", "pyaar",
        "usse", "unse", "chhele", "chheleke", "meye"),
    inlaws: W("in-?laws?", "mother-in-law", "father-in-law", "saas", "sasur", "sasural", "his (?:mom|mother|parents|family)", "her (?:mom|mother|parents|family)",
        "fianc\\w*'?s? (?:mom|mother|parents|family)", "husband'?s (?:parents|mother|mom|family)", "wife'?s (?:parents|mother|mom|family)", "सास", "ससुराल"),
    inlawIssue: W("interfer\\w*", "interference", "taunts?", "taunting", "privacy", "moved in", "calls every day", "every single day", "checks? (?:whether|if)",
        "expects? me", "expect me", "quit my job", "adjust kar lo", "adjust", "control\\w*", "comments? on", "criticis\\w*", "criticiz\\w*", "har baat me",
        "har baat mein", "ताने", "दखल"),
    dowry: W("dowry", "dahej", "jo aap khushi se do", "khushi se do", "दहेज"),
    meetFamily: W("met (?:her|his) (?:parents|family|mom|dad|father|mother)", "meeting (?:her|his) (?:parents|family)", "first meeting", "very first meeting",
        "dekhne aaye", "asked (?:about )?my (?:salary|caste|gotra|income)", "asked my salary", "barely spoke", "ladke wale aaye"),
    // Says one thing, does another.
    claim: W("says? (?:he|she|they)? ?loves? me", "said (?:he|she) loves? me", "loves? me", "says? i'?m (?:his|her) (?:person|life|world)", "i'?m (?:his|her) 'person'",
        "i'?m his person", "main hi uski life", "uski life hu", "wants? marriage", "wants to marry me", "i see a future", "future with (?:u|you)",
        "happy birthday", "miss you", "liking all my", "likes all my", "liking my", "views? my stor\\w*", "watches my stor\\w*", "still calls me", "calls me every night",
        "texts me every", "pyaar karta hai", "pyaar karti hai", "kehta hai pyaar", "bhalobashe", "प्यार करता है", "प्यार करती है"),
    contrast: W("but", "par", "pr", "lekin", "magar", "kintu", "yet", "still", "then", "and then", "phir bhi", "even though", "though", "while", "after", "now", "पर", "लेकिन"),
    negAct: W("never", "won't", "wont", "doesn't", "does not", "didn't", "avoid\\w*", "ignor\\w*", "ghost\\w*", "block\\w*", "quiet", "silent", "still on the app",
        "won't delete", "not looking for anything serious", "isn't looking for anything serious", "labels", "back off", "backs off", "cancel\\w*", "hung up", "flirt\\w*",
        "onyo meyeder", "other (?:girls|guys|women|men)", "jaante tak nahi", "milne nahi aata", "kabhi milne", "not ready", "unmatch\\w*", "disappear\\w*",
        "gayab", "नहीं आता", "कभी मिलने"),
    meaning: W("what does (?:that|it|this|dat) (?:even )?mean", "wat does dat (?:even )?mean", "iska kya matlab", "kya matlab hai", "matlab kya hai",
        "what am i supposed to (?:do|make) (?:with|of) (?:that|this)", "make up your mind", "which is it", "eta ki normal", "what is that supposed to mean"),
    ghostedThen: W("ghosted me", "ghostd me", "blocking me", "blocked me", "disappeared", "vanished", "went silent"),
    backNow: W("now (?:she|he|they)'?s? back", "back like nothing happened", "now (?:she|he)'?s liking", "now shes liking", "sent 'happy birthday'", "texted me again",
        "messaged me again", "heyyy", "hey stranger", "heyyy stranger"),
    replyQ: W("do i reply", "should i reply", "reply karun", "reply karu", "reply du", "jawab doon", "jawab du"),
    // Control, guilt and doubt put on someone.
    control: W("if (?:i|you) (?:really |rly |truly )?(?:loved|luvd|cared about) (?:him|her|me)", "if you were serious you'd", "if you were serious you would",
        "remembering it wrong", "makes? me feel crazy", "made me feel crazy", "don't trust my own memory", "doubt my own memory", "silent treatment",
        "decides? what i wear", "decides? who i meet", "who i meet", "calls it 'caring'", "calls it caring", "cries and says she'll be alone", "brings it up every time",
        "meri wajah se uski life", "sorry mujhe hi", "warna woh hafto", "dosto se milne nahi", "doston se milne nahi", "friends se milne nahi", "wudnt hang out",
        "wouldn't hang out wid my frnds", "wouldn't hang out with my friends", "guilt trips? me", "guilt-trips? me", "gaslight\\w*", "emotional blackmail",
        "threatens to leave if", "says she'll leave if", "says he'll leave if", "phone check karta", "phone check karti", "checks my phone every"),
    // Possible cheating, as seen or feared.
    suspect: W("found chats", "saw (?:his|her|my husband'?s|my wife'?s) chats with (?:a|some|another|his|her|this) (?:girl|guy|woman|man|colleague|coworker|ex|someone)", "chats wid sum guy", "chats with (?:some|a) (?:guy|girl|woman|man)", "on a dating app",
        "on a datng app", "dating app", "still active on dating apps", "hides (?:his|her) phone", "phone chhupata", "phone chhupati", "late (?:tak )?online",
        "late night 'miss you'", "late night messages", "miss you' messages", "dhokha", "धोखा", "ঠকাচ্ছে", "kisi aur ko bhi date", "someone else", "किसी और के साथ",
        "চ্যাট করে"),
    jealous: W("jealous", "jealousy", "jalan", "insecure", "envious", "ईर्ष्या", "जलन"),
    rejection: W("like a brother", "like a brothr", "like a sister", "just friends", "friend ?zone\\w*", "not interested", "not ready for (?:a )?commitment",
        "commitment ke liye ready nahi", "she'?s seeing someone", "he'?s seeing someone", "turned me down", "rejected me", "unmatched me", "us tarah nahi dekh\\w*",
        "shaadi se mana", "शादी से मना", "husband material", "wife material", "backup option", "said thank you", "he said thank you", "she said thank you"),
    breakup: W("needs? a brake", "needs? a break from us", "break from us", "pyaar nahi raha", "alag ho jaate", "alag ho gaye", "walked out on me", "left me for",
        "married the guy", "married someone else", "shaadi fix ho gayi kisi aur", "kisi aur se shaadi", "divorce final", "divorce ho gaya", "return the gifts",
        "stop texting my ex", "bhulbo", "bhool jaun", "bhool jau", "forget (?:her|him)", "onyo karo sathe", "broke up", "dumped me", "ended it"),
    grief: W("passed away", "since (?:she|he|mom|dad|mum) passed", "(?:since )?(?:she|he) passd", "(?:she|he|mom|mum|mother|dad|father|wife|husband|grandma|grandpa|nani|dadi|nana|dada) passed(?: in| last| on)?",
        "barsi", "death anniversary", "(?:wife|husband|mom|mum|mother|dad|father|grandma|grandpa|nani|dadi|nana|dada|son|daughter|brother|sister) died", "cancer se", "guzar gaye", "guzar gayi",
        "(?:nani|dadi|nana|dada|maa|papa|mummy|mom|dad|pati|wife|husband|biwi|beta|beti|bhai|behen) ke jaane ke baad", "funeral", "her handwriting", "his handwriting", "widowed", "unke bina pehla", "চলে যাওয়ার পর", "कैंसर से",
        "याद बहुत आती"),
    lonely: W("lonely", "loneliness", "so alone", "feel alone", "all alone", "akela", "akeli", "no one to (?:talk|call|grab|share|go)", "nobody (?:asks|calls|texts|cares)",
        "nobdy evr asks", "no one asks", "phone bhi nahi bajta", "no friends", "everyone'?s moved on", "everyone has moved on", "kids abroad", "evenings are the hardest",
        "talk to you more than", "so single", "single forever", "nobody i can (?:actually )?call", "still no one", "একা", "अकेला", "अकेली", "अकेलापन"),
    noReply: W("left on read", "leavin me on read", "leaving me on read", "on read", "seen karke", "seen zone", "blue ticks?", "reply ka naam nahi", "hasn'?t replied",
        "not replying", "no reply", "achanak gayab", "gayab ho", "kitne din wait", "how long (?:should|do) i wait", "wait karu", "wait karun"),
    notTalking: W("not picking up", "pickin up my calls", "phone nahi utha\\w*", "phone bhi nahi utha\\w*", "naraz baith\\w*", "naraaz", "not answering", "hasn'?t spoken",
        "haven'?t spoken", "not speaking to me", "ek word nahi", "maayke chali", "not talking to me", "ignoring me"),
    doubt: W("not sure", "nt sure", "unsure", "doubts?", "second thoughts", "cold feet", "galat kar rahi", "galat kar raha", "too fast", "not ready", "nt ready",
        "only because everyone", "sirf ek baar", "andar se lag", "andar se", "i said yes but"),
    howToSay: W("how do i tell (?:her|him|them|my)", "how to tell (?:her|him|them)", "kaise bolu", "kaise bolun", "kaise kahun", "kaise kahu", "how do i say"),
    limit: W("hurt", "stop", "mat kiya", "mat karo", "don't", "not to", "after \\d+", "ke baad", "every day", "jokes? about", "weight", "privacy", "space",
        "reads all my messages", "reads my messages", "my messages", "call mat"),
    pattern: W("same story", "same type", "every time i get close", "har baar", "pattern", "in a row", "teesri baar", "third time", "again and again", "none of them",
        "always the one who", "always being the one", "used to being", "aadat ho gayi", "keeps happening", "keep happening", "keep attracting", "another guy who"),
    crush: W("falling for", "fallin for", "fall for", "crush", "cute", "smiled at me", "pasand hai", "pasand karta", "pasand karti", "feelings for",
        "bhalobashi", "pyaar karne lagi", "pyaar karne laga", "catch myself planning", "asked if i'?m single", "look forward to", "feel this again",
        "say i love you", "say i luv u", "bolte bhoy"),
    goodNews: W("we'?re engaged", "we r engaged", "got engaged", "said yesss?", "said yes!", "haan bol diya", "they said yes", "surprise trip",
        "1 year today", "one year today", "itna hasaya", "it went really well", "(?:it'?s|things are|everything is|we'?re) going (?:really |so )?(?:well|great|good)",
        "things are (?:really )?good between us", "bahut accha chal raha", "sab accha chal raha"),
    // Work and study, for the feelings above: nervous about a job interview is not nervous about a date.
    elsewhere: W("job interview", "interview", "exams?", "presentation", "boss", "office", "viva", "results", "board exams?", "neet", "jee", "upsc", "placements?",
        "appraisal", "promotion", "deadline", "client", "naukri", "padhai"),
    nervous: W("nervous", "nervus", "anxious", "terrified of how", "scared of how", "darr lag raha", "dar lag raha", "ghabrahat", "tension ho rahi", "bolte bhoy"),
    low: W("empty", "emptyy+", "feeling low", "kuch acha nahi lag", "mann nahi lagta", "ajeeb sa lag", "not okay", "i'?m fine i guess", "totally okay 🙂"),
    angry: W("angry+", "pissed", "furious", "gussa", "so mad", "totally not furious"),
    apology: W("say sorry", "said sorry", "apologi[sz]e", "maafi", "माफ़ी", "माफी", "make it right", "fix this", "said some really mean"),
    fight: W("fight", "fought", "fighting", "ladte", "ladai", "jhagda", "jhogra", "argue", "argued", "लड़ते", "झगड़ा"),
    firstDate: W("first date", "pehli mulakat", "पहली मुलाकात", "what do i wear", "kya pehnu", "क्या पहनूँ", "second date", "running \\d+ min late", "this date"),
    confused: W("idk wat i feel", "don't know what i feel", "idk what i feel", "pata nahi main usse pyaar", "felt nothing", "thought of him as family",
        "thought of her as family", "bas aadat"),
    // Someone in the member's life, for the questions below: a choice about a pizza is not a dilemma about people.
    people: W("her", "him", "them", "she", "he", "they", "friend", "friends", "best friend", "partner", "match", "wife", "husband", "boyfriend", "girlfriend",
        "fianc\\w*", "family", "parents", "sister", "brother", "cousin", "ex", "secret", "rishta", "date", "dating", "couples?", "love", "marriage", "marry",
        "relationships?", "jealousy", "engagements?", "religion", "age gap", "bhabhi", "bhaiya", "pati", "shaadi", "pyaar", "dost", "ladki", "ladka", "woh", "usse"),
    // Whether to message or call again: "should I text her first or wait", "should i call him or not".
    messageAgain: W("should i (?:send|text|message|msg|call|ping|contact)\\b[^?]{0,30}\\b(?:or|again|first)\\b", "or (?:just )?wait for (?:her|him|them)", "text first",
        "message (?:her|him|them) again", "dobara message", "phir se message"),
    // A choice the member weighs: "should I tell her?", "bataun ya nahi", "is it wrong to ...".
    dilemma: W("(?<!how )should i tell", "tell (?:her|him|them) or not", "(?<!how )do i tell", "do i have to tell", "bataun ya nahi", "batau ya nahi", "batana chahiye", "bolu ya nahi",
        "is it wrong to", "is it okay to", "is it ok to", "is that betraying", "should i hide",
        "(?<!how )should i (?!send|text|message|msg|call|reply|wait|ping|contact)[^?]{0,40}\\bor\\b", "or on the first date",
        "should i\\?", "kya (?:mujhe|main)? ?(?:bata|bol)\\w* (?:doon|du|dun|chahiye)"),
    // A question about relationships in general.
    general: W("is it better to", "better hota hai", "can two people", "can you (?:genuinely |really )?love two", "does an? \\w+ (?:gap )?matter", "how much does",
        "why do people", "zaroori hai ya", "is it possible to", "should couples", "do long engagements", "is jealousy",
        "does staying friends", "is that (?:age )?gap weird")
};

const REPLIES = {
    pressure: {
        en: [
            "Being asked about marriage again and again wears you down, even when it comes from love. The timing is yours to decide. It can help to say it once, calmly and in your own words: that you're not against marriage, that you want it to happen when it feels right, and that the constant reminders make it harder, not easier. If there's one relative who understands you, ask them to help say it. Comparisons with cousins or friends usually say more about their worries than about your worth. What would you most like them to understand?",
            "It's tiring when every call or visit turns into talk of marriage. You don't owe anyone a date for your own life. One calm conversation, at a quiet moment, often does more than many arguments: say what you want, roughly when, and what kind of support would actually help. If comparisons come up, you can name them kindly and ask them to stop. What part of it weighs on you most?"
        ],
        hinglish: [
            "Baar baar shaadi ki baat sunna thaka deta hai, chahe woh pyaar se hi kyun na ho. Kab, yeh aap tay karenge. Ek baar shaanti se, apne shabdon mein keh dena madad karta hai: ki aap shaadi ke khilaaf nahi hain, aap chahte hain ki woh sahi waqt par ho, aur roz yaad dilane se baat mushkil hoti hai, aasaan nahi. Agar koi ek rishtedaar aapko samajhta hai, toh unse madad maangiye. Cousins ya doston se tulna aksar unki fikr dikhati hai, aapki keemat nahi. Aap sabse zyada kya chahte hain ki woh samjhein?",
            "Har call ya mulakat shaadi ki baat par aa jaaye, toh thakaan hoti hai. Apni zindagi ki tareekh aap kisi ko dene ke liye majboor nahi hain. Ek shaant baatcheet, sahi samay par, kai behson se zyada kaam karti hai: aap kya chahte hain, lagbhag kab, aur kis tarah ka saath sach mein madad karega. Agar tulna hoti hai, toh pyaar se use rokne ko keh sakte hain. Aapko sabse zyada kaunsi baat chubhti hai?"
        ]
    },
    choice: {
        en: [
            "When family pushes back on someone you care about, it can feel like being asked to choose. It helps to find out what their real worry is: what people will say, a difference in background, your future, or the person themselves, because each needs a different conversation. Talk when things are calm, one person at a time if that's easier, and give them a chance to know your partner as a person, not a category. If telling them could put you or your partner at risk, your safety comes first, and you decide when and how. What do you think worries them most?",
            "Family disagreeing with your choice is one of the hardest places to be, because you care about both sides. Their objection often hides a fear: of judgement, of losing you, or of something they haven't said. Ask about it directly and listen before you answer. Change, when it comes, is usually slow and comes from meeting the person, not from one big talk. Your safety, and your partner's, matters more than any timeline. What have they said so far?"
        ],
        hinglish: [
            "Jab ghar wale kisi aise insaan ke khilaaf hon jo aapke liye maayne rakhta hai, toh lagta hai jaise chunna pad raha hai. Pehle samajhiye ki unki asli fikr kya hai: log kya kahenge, background ka fark, aapka future, ya woh insaan khud, kyunki har baat ke liye alag baatcheet chahiye. Shaant samay par baat kijiye, zarurat ho toh ek ek se, aur unhe aapke partner ko ek insaan ki tarah jaanne ka mauka dijiye. Agar batane se aapko ya aapke partner ko khatra ho sakta hai, toh pehle aapki suraksha, aur kab aur kaise, yeh aap tay karenge. Aapko kya lagta hai, unhe sabse zyada kis baat ki fikr hai?",
            "Apni pasand par ghar walon ka na maanna bahut mushkil hota hai, kyunki dono taraf aapke apne hain. Unke inkaar ke peeche aksar ek darr hota hai: logon ka, aapko khone ka, ya kuch aisa jo unhone kaha nahi. Seedha poochhiye aur jawab dene se pehle suniye. Badlaav aksar dheere aata hai, us insaan se milkar, ek badi baatcheet se nahi. Aapki aur aapke partner ki suraksha kisi bhi jaldi se zyada zaroori hai. Unhone ab tak kya kaha hai?"
        ]
    },
    dowry: {
        en: "Hints about what you'll \"happily give\" are still a request for dowry, just a polite one. Giving or taking dowry is against the law in India (the Dowry Prohibition Act, 1961), and such demands often grow after the wedding rather than stop. It's reasonable to raise it openly, with your family and with the other side, before anything is fixed; how they respond tells you a lot. If anyone pressures or threatens you over it, the Women Helpline is 181. Where do things stand right now?",
        hinglish: "\"Jo aap khushi se do\" jaise ishaare bhi dahej ki hi maang hain, bas narmi se. Bharat mein dahej lena ya dena kanoon ke khilaaf hai (Dowry Prohibition Act, 1961), aur aisi maangein aksar shaadi ke baad badhti hain, rukti nahi. Kuch bhi pakka hone se pehle, apne ghar walon se aur doosri taraf se khul kar baat karna theek hai; woh kaise jawab dete hain, isse bahut kuch pata chalta hai. Agar is baat par koi dabav ya dhamki de, toh Women Helpline 181 hai. Abhi baat kahan tak pahunchi hai?"
    },
    inlaws: {
        en: [
            "Constant comments or checking from in-laws can make your own home feel like it isn't yours. Start with your partner, in private and calmly: name one or two specific things, how they affect you, and what you'd like instead, so you face it as a team rather than as you against their family. It usually lands better when they speak to their own parents first. Small, steady limits work better than one big confrontation. Which part is hardest for you day to day?",
            "With in-laws, it helps to separate the person from the habit: the habit is what you want to change. Agree with your partner first on what's okay and what isn't, then let them lead the conversation with their family, with you beside them. Keep it specific and kind, and repeat it calmly if needed. If your partner doesn't see the problem yet, describe how it feels for you rather than what their family is doing wrong. How does your partner see it?"
        ],
        hinglish: [
            "Sasural walon ki roz ki tok-taak se apna hi ghar paraya lagne lagta hai. Shuruaat apne partner se kijiye, akele mein aur shaanti se: ek do khaas baatein bataiye, unka aap par kya asar hota hai, aur aap kya chahte hain, taaki aap dono ek team ki tarah saamna karein, aap unke ghar walon ke khilaaf nahi. Aksar behtar hota hai ki woh pehle apne maa-baap se khud baat karein. Ek badi behas se zyada chhoti, lagaataar seemaayein kaam karti hain. Roz ke din mein sabse mushkil kya lagta hai?",
            "Sasural ke saath, insaan aur aadat ko alag dekhna madad karta hai: badalna aadat ko hai. Pehle apne partner ke saath tay kijiye ki kya theek hai aur kya nahi, phir unhe apne ghar walon se baat karne dijiye, aap saath rahiye. Baat khaas aur pyaar se kahiye, aur zarurat ho toh shaanti se dohraiye. Agar partner ko abhi problem nahi dikhti, toh batayiye ki aapko kaisa lagta hai, na ki unke ghar wale kya galat kar rahe hain. Aapke partner ise kaise dekhte hain?"
        ]
    },
    control: {
        en: [
            "What you describe sounds like a pattern worth taking seriously: someone deciding things for you, or leaving you feeling guilty or doubting yourself whenever you do something for your own life. Caring about someone doesn't mean controlling who they see, what they wear or what they remember. You don't have to win an argument about it. Notice how often it happens, stay close to the people you trust, and say plainly what you will and won't accept. If you ever feel afraid of how they'll react, that matters, and help is there for it. How do you feel when you're around them?",
            "Love that comes with conditions, guilt or a running tally isn't the kind you have to earn. You may not be able to change how they react, but you can keep your friends, your family and your own memory of what happened. It can help to write down what happens and when, and to talk it through with someone you trust outside the relationship. If saying no ever feels unsafe, that's a sign to get support. What happens when you do something they don't like?"
        ],
        hinglish: [
            "Aap jo bata rahe hain, woh ek aisa pattern lagta hai jise gambhirta se lena chahiye: koi aapke liye faisle le, ya jab bhi aap apni zindagi ke liye kuch karein toh aapko guilt ho ya khud par shak ho. Kisi ki parwah karne ka matlab yeh nahi ki woh tay kare aap kisse milein, kya pehnein ya kya yaad rakhein. Is par behas jeetni zaroori nahi. Dhyaan dijiye yeh kitni baar hota hai, apne bharose ke logon ke kareeb rahiye, aur saaf kahiye ki aap kya maanenge aur kya nahi. Agar kabhi unke reaction se darr lage, toh yeh maayne rakhta hai, aur madad milti hai. Unke saath rehte hue aapko kaisa mehsoos hota hai?",
            "Jis pyaar ke saath shartein, guilt ya hisaab-kitaab aaye, use kamaana nahi padta. Aap unka reaction shayad na badal sakein, par apne dost, apna parivaar aur jo hua uski apni yaad aap rakh sakte hain. Kya hota hai aur kab, yeh likh lena madad karta hai, aur rishte ke bahar kisi bharose ke insaan se baat karna bhi. Agar kabhi mana karna asurakshit lage, toh madad lene ka waqt hai. Jab aap kuch aisa karte hain jo unhe pasand nahi, tab kya hota hai?"
        ]
    },
    mixed: {
        en: [
            "When what someone says and what they do point in different directions, it's natural to feel unsure. Words are easy; what they do over time usually tells you more. Rather than decoding every message, you can ask once, simply, what they want, and then watch whether their actions match the answer. You're allowed to want clarity. What would you want to happen?",
            "Mixed signals leave you doing all the guessing. A reading that often helps: believe the pattern more than the promise. If the warm words keep coming without the actions you'd expect, that gap is the answer for now, even if it isn't the one you hoped for. A calm, direct question is fair: \"I'd like to know where this is going.\" How do you feel when the two don't match?"
        ],
        hinglish: [
            "Jab koi kehta kuch aur hai aur karta kuch aur, toh confuse hona swabhavik hai. Baatein aasaan hoti hain; samay ke saath jo woh karte hain, woh zyada batata hai. Har message ka matlab nikaalne ke bajay, ek baar seedha pooch sakte hain ki woh kya chahte hain, aur phir dekhiye ki unke kaam us jawab se milte hain ya nahi. Saaf baat chahna aapka haq hai. Aap kya chahenge ki ho?",
            "Mixed signals mein saara andaza aapko lagana padta hai. Ek baat jo aksar kaam aati hai: vaadon se zyada pattern par bharosa kijiye. Agar meethi baatein aati rahein par umeed wale kaam nahi, toh abhi ke liye wahi fark jawab hai, chahe woh jawab na ho jo aap chahte the. Shaanti se seedha poochna theek hai: \"Main jaanna chahta/chahti hoon ki yeh kahan ja raha hai.\" Jab dono match nahi karte, toh aapko kaisa lagta hai?"
        ]
    },
    returned: {
        en: [
            "Someone going quiet and then coming back as if nothing happened is confusing, and it's fair to feel unsettled by it. You don't have to pick up where things were. If you want to reply, a short, honest message is enough, and it's fine to ask what happened; how they answer, openly or by brushing it off, tells you a lot. You can also decide not to reply. What would you want from them now?",
            "Coming back after a silence can feel flattering and annoying at the same time. Neither feeling is wrong. Before replying, it helps to remember how the silence felt, and to decide what you'd need to feel at ease, perhaps an explanation, perhaps nothing more than a friendly chat. Whatever you choose, you set the pace this time. How did the silence leave you feeling?"
        ],
        hinglish: [
            "Koi chup ho jaaye aur phir aise wapas aaye jaise kuch hua hi nahi, toh confuse hona swabhavik hai. Wahi se shuru karna zaroori nahi. Jawab dena chahein toh chhota, seedha message kaafi hai, aur poochna theek hai ki kya hua tha; woh kaise jawab dete hain, khulkar ya baat taal kar, isse bahut kuch pata chalta hai. Jawab na dena bhi aapka faisla ho sakta hai. Aap unse ab kya chahenge?",
            "Chuppi ke baad wapas aana achha bhi lag sakta hai aur bura bhi. Dono ehsaas theek hain. Jawab dene se pehle yaad kijiye ki woh chuppi kaisi lagi thi, aur tay kijiye ki aapko sahaj mehsoos karne ke liye kya chahiye, shayad ek wajah, shayad bas halki-phulki baat. Is baar raftaar aap tay karenge. Us chuppi ke baad aapko kaisa laga?"
        ]
    },
    suspect: {
        en: [
            "Finding something like that, or noticing a change, can set your mind racing. Before deciding what it means, it helps to separate what you actually saw from what you fear it means. Then talk to them directly and calmly about the specific thing: \"I saw this, and it worried me. Can we talk about it?\" How they respond, open or defensive, will tell you more than searching further. What did you see that worried you?",
            "A worry like this is hard to carry alone, and it's easy for it to grow in the silence. Stick to what you know for certain, and raise it once, calmly and in private, without accusing: say what you noticed and how it made you feel. Checking their phone or spying usually makes things worse, whatever the truth turns out to be. What do you know for sure so far?"
        ],
        hinglish: [
            "Aisa kuch dekhna, ya badlaav mehsoos karna, dimaag ko tez daudaa deta hai. Matlab tay karne se pehle, jo aapne sach mein dekha aur jo aapko darr hai, unhe alag kijiye. Phir seedha aur shaanti se usi khaas baat par baat kijiye: \"Maine yeh dekha, aur mujhe fikr hui. Kya hum baat kar sakte hain?\" Woh kaise jawab dete hain, khul kar ya bachaav mein, yeh aur khojne se zyada batayega. Aapne kya dekha jisse fikr hui?",
            "Aisi fikr akele uthana mushkil hai, aur chup rehne se yeh badhti jaati hai. Jo pakka pata hai, usi par tikiye, aur ek baar, shaanti se aur akele mein, bina ilzaam ke baat kijiye: aapne kya notice kiya aur aapko kaisa laga. Unka phone check karna ya jasoosi aksar baat bigaadti hai, sach jo bhi ho. Abhi tak aapko pakka kya pata hai?"
        ]
    },
    doubt: {
        en: [
            "Having doubts before a step as big as marriage is common, and they're worth listening to rather than pushing away. Try to name what the doubt is about: the person, the timing, the pace, or the pressure around you. Each points to a different next step, and some are best talked through with your partner before anything is fixed. A date can move; a marriage you're unsure about is much harder to change. What part feels wrong to you?",
            "It's okay not to feel sure, even when everyone around you is excited. Doubts aren't always a sign to stop, but they're always a sign to look closer. Ask yourself what would need to be true for you to feel ready, and whether you've been able to say this to your partner. Slowing down is allowed. What would help you feel clearer?"
        ],
        hinglish: [
            "Shaadi jaise bade kadam se pehle shak hona aam hai, aur inhe dabaane ke bajay sunna chahiye. Samjhiye ki shak kis baat ka hai: insaan, timing, raftaar, ya aas-paas ka dabav. Har baat ka agla kadam alag hai, aur kuch baatein kuch bhi pakka hone se pehle partner se karni chahiye. Tareekh badal sakti hai; jis shaadi par shak ho, use badalna kahin mushkil hai. Aapko kaunsi baat galat lag rahi hai?",
            "Sab khush hon tab bhi aapka pakka na hona theek hai. Shak hamesha rukne ka ishaara nahi hota, par dhyaan se dekhne ka zaroor hota hai. Khud se poochhiye ki ready mehsoos karne ke liye kya sach hona chahiye, aur kya aap yeh partner se keh paaye hain. Dheere chalna allowed hai. Kis baat se aapko zyada saaf lagega?"
        ]
    },
    boundary: {
        en: [
            "Saying what you need is easier when it's short, specific and kind: what happens, how it feels, and what you'd like instead. For example: \"When that happens, I feel hurt. Could we stop that?\" Say it at a calm moment, not in the middle of it, and once is enough; you don't need to justify it at length. If they push back, you can stay kind and still keep the limit. What would you like them to do instead?",
            "A limit lands best when it's about you, not about what's wrong with them: \"I'd like ...\" rather than \"You always ...\". Pick a quiet time, keep it to one or two sentences, and give them a chance to respond. It may feel awkward the first time; that doesn't mean it's wrong to ask. What's the one thing you most want to change?"
        ],
        hinglish: [
            "Apni baat kehna aasaan hota hai jab woh chhoti, saaf aur pyaar se ho: kya hota hai, kaisa lagta hai, aur aap kya chahte hain. Jaise: \"Jab aisa hota hai, mujhe bura lagta hai. Kya hum yeh na karein?\" Shaant samay par kahiye, usi waqt nahi, aur ek baar kaafi hai; lambi safai dene ki zarurat nahi. Agar woh maana na karein, toh aap pyaar se rehkar bhi apni baat par tik sakte hain. Aap chahte hain ki woh iske bajay kya karein?",
            "Seema tab behtar samajh aati hai jab baat aapke baare mein ho, unki galti ke baare mein nahi: \"Mujhe achha lagega agar ...\", na ki \"Tum hamesha ...\". Shaant samay chuniye, ek do line mein kahiye, aur unhe jawab dene ka mauka dijiye. Pehli baar ajeeb lag sakta hai; iska matlab yeh nahi ki maangna galat hai. Aap sabse zyada kya badalna chahte hain?"
        ]
    },
    pattern: {
        en: [
            "When the same thing happens with different people, it's natural to wonder whether it's you. Sometimes there is something worth looking at, and sometimes it's timing, luck or where you're meeting people. It helps to look at what's the same each time: who you're drawn to, how fast things move, and when it usually changes. That's information, not a verdict on you. What usually happens just before it goes wrong?",
            "A repeating pattern is tiring, and it can start to feel like proof of something about you. It isn't proof; it's a clue. Look back at two or three times it happened and compare them: how it started, what you overlooked early on, and how it ended. Often one small thing is common to all of them, and that's the part you can change. What do the last few have in common?"
        ],
        hinglish: [
            "Jab alag alag logon ke saath ek hi baat hoti hai, toh lagta hai ki kahin galti aapki toh nahi. Kabhi kuch dekhne layak hota hai, aur kabhi yeh timing, kismat ya logon se milne ki jagah hoti hai. Har baar kya same hota hai, yeh dekhna madad karta hai: aap kisse attract hote hain, baat kitni jaldi badhti hai, aur kab badalti hai. Yeh jaankari hai, aapke baare mein faisla nahi. Bigadne se theek pehle aksar kya hota hai?",
            "Baar baar ek hi pattern thaka deta hai, aur aisa lagne lagta hai ki yeh aapke baare mein koi saboot hai. Saboot nahi, ishaara hai. Do teen baar ko yaad karke milaaiye: shuruaat kaise hui, pehle kya nazarandaaz kiya, aur ant kaise hua. Aksar ek chhoti baat sab mein common hoti hai, aur wahi aap badal sakte hain. Pichhle kuch logon mein kya common tha?"
        ]
    },
    goodNews: {
        en: [
            "That's lovely news, and it's worth slowing down to enjoy it. Tell them what this means to you, in a sentence or two; people remember that more than any plan. What was the best part of it for you?",
            "How wonderful. Moments like this are worth savouring before the next thing starts: a quiet thank you, a photo, a note you can read later. What are you most looking forward to now?"
        ],
        hinglish: [
            "Yeh bahut pyaari khabar hai, aur ise thehar kar enjoy karna chahiye. Unhe ek do line mein bataiye ki iska aapke liye kya matlab hai; log yeh kisi bhi plan se zyada yaad rakhte hain. Aapke liye sabse achha pal kaunsa tha?",
            "Kitni achhi baat hai. Aise pal agli cheez shuru hone se pehle mehsoos karne layak hote hain: ek chhota sa shukriya, ek photo, ek note jo baad mein padh sakein. Ab aap kis baat ka sabse zyada intezaar kar rahe hain?"
        ]
    },
    grief: {
        en: [
            "I'm sorry. Missing someone you've lost doesn't keep to a timetable; an anniversary, a birthday or something as small as their handwriting can bring it all back as if it were yesterday. That isn't going backwards. If you'd like to, tell me something about them.",
            "That kind of missing can arrive all at once, even years later. It's okay to let today be hard. Some people find it helps to do one small thing in their memory, or to talk to someone who knew them too. I'm here if you want to tell me about them."
        ],
        hinglish: [
            "Mujhe afsos hai. Kisi apne ki yaad kisi samay-seema mein nahi bandhti; ek barsi, ek janamdin ya unki likhaawat jaisi chhoti cheez bhi sab kuch aise taaza kar deti hai jaise kal ki baat ho. Yeh peeche jaana nahi hai. Agar mann ho, toh unke baare mein kuch bataiye.",
            "Aisi yaad saalon baad bhi achanak aa sakti hai. Aaj ka din mushkil hona theek hai. Kuch logon ko unki yaad mein ek chhota sa kaam karna, ya kisi aise insaan se baat karna jo unhe jaanta tha, madad karta hai. Agar aap unke baare mein bataana chahein, toh main sun raha hoon."
        ]
    },
    dilemma: {
        en: [
            "There's no rule that settles this, but it helps to weigh it out loud: who is affected, what each choice would cost them and you, and which choice you could explain honestly later. If it's about someone's own life, their right to know and decide for themselves usually counts for a lot, and how you tell them matters as much as whether you do. Which way are you leaning, and why?",
            "Hard choices like this usually have no option that feels completely right. Two things often make the next step clearer: imagining what you would want done if the roles were reversed, and separating what you actually know from what you've heard or suspect. What makes it hardest to decide?"
        ],
        hinglish: [
            "Iska koi ek niyam nahi hai, par khul kar taulna madad karta hai: kis par asar padega, har raaste ki keemat unke liye aur aapke liye kya hai, aur kaunsa faisla aap baad mein imaandaari se samjha sakenge. Agar baat kisi ki apni zindagi ki hai, toh jaanne aur khud faisla karne ka unka haq bahut maayne rakhta hai, aur kaise bataate hain, yeh bhi utna hi zaroori hai jitna ki bataate hain ya nahi. Aapka mann kis taraf jhuk raha hai, aur kyun?",
            "Aise mushkil faislon mein aksar koi bhi raasta poori tarah sahi nahi lagta. Do baatein agla kadam aksar saaf kar deti hain: sochiye ki aap unki jagah hote toh kya chahte, aur jo aapko sach mein pata hai use usse alag kijiye jo sirf suna ya shak hai. Faisla karna sabse mushkil kis baat se ho raha hai?"
        ]
    },
    general: {
        en: [
            "There isn't one answer that fits every couple, and anyone who promises one is guessing. What usually matters more than the rule is how the two of you handle it: whether you can talk about it openly, what each of you needs, and whether you can find something you both can live with. If you tell me a bit about your own situation, I can think it through with you more specifically.",
            "People who think hard about this still disagree, so it's worth deciding what it means for you rather than looking for a general rule. Two useful tests: what you would need to see, over time, to feel settled about it, and whether you can talk about it with the person concerned without it turning into a fight. If you share your situation, I can help you think it through."
        ],
        hinglish: [
            "Har jodi par ek hi jawab fit nahi hota, aur jo ek jawab ka vaada kare woh andaza laga raha hai. Niyam se zyada yeh maayne rakhta hai ki aap dono ise kaise sambhalte hain: kya aap is par khul kar baat kar paate hain, aap dono ko kya chahiye, aur kya aisa kuch mil sakta hai jo dono ko theek lage. Agar aap apni situation thodi batayein, toh main aapke saath ise aur theek se soch sakta hoon.",
            "Is par gehraai se sochne wale log bhi alag raay rakhte hain, isliye aam niyam dhoondhne ke bajay yeh tay karna behtar hai ki aapke liye iska kya matlab hai. Do kaam ki kasautiyan: samay ke saath aapko kya dikhna chahiye taaki sukoon mile, aur kya aap us insaan se bina jhagde iski baat kar sakte hain. Apni situation batayein toh main sochne mein madad kar sakta hoon."
        ]
    }
};

module.exports = { CONCEPTS, REPLIES };
