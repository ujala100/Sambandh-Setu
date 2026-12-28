/**
 * Setu Guide: what the understanding layer (services/guideUnderstanding.js) says.
 *
 * Each reply reads what the member said in their own terms, offers more than one way of seeing it when the
 * meaning is open, never states a feeling as a fact ("it sounds like", "can"), does not diagnose, does not
 * take sides against someone who is not there, and ends with at most one question. Several wordings exist
 * for the commonest replies so that a conversation does not open the same way twice.
 *
 * Placeholders, filled from the member's own words in this conversation and nothing else:
 *   {by}     who said it, as the member put it ("the people around you", "her", "your family")
 *   {label}  the word they were called, only when it is one of the words listed in LABEL_WORDS
 *   {Subj} {subj} {obj} {poss}   she / he / they for the person the member is talking about
 *   {subj_is} {subj_was} {subj_has}   "she's" / "they're", "she was" / "they were", "she has" / "they have"
 *   {s} {es}  verb endings: "needs" / "need", "does" / "do"
 *   Hinglish: {byH} who said it, {rahi} rahi / raha / rahe, {gayi} gayi / gaya / gaye (from the member's own verb)
 */

const LABELLED = {
    trusting: {
        en: [
            "Being called {label} by {by} can sting, and it's worth a moment before deciding whether it's fair. It could mean a few different things: you may simply trust people more readily than most; the judgement may be unfair; there may be one person or situation behind it that's causing worry; or what you intend may look different from the outside. What usually happens when it's said?",
            "Hearing “{label}” from {by} is hard not to take to heart. Before you accept it or brush it off, it helps to know what's behind it: that you trust people quickly, that you give second chances, or one particular person who may be taking advantage of you. What was going on the last time it was said?"
        ],
        hinglish: ["Jab {byH} aapko “{label}” kehte hain, toh chubhta hai. Iske kai matlab ho sakte hain: shayad aap logon par jaldi bharosa kar lete hain, shayad woh aapko galat samajh rahe hain, ya kisi khaas insaan ko lekar unhe chinta hai. Aapki niyat aur bahar se jo dikhta hai, woh alag bhi ho sakta hai. Woh aisa kis baat par kehte hain?"]
    },
    crazy: {
        en: [
            "Being called {label} by {by} can wear you down, especially if it happens often. People sometimes say it carelessly when you react differently from what they expected, and sometimes it's a way of brushing aside what you feel. A word like that isn't a fair description of a whole person. When does it usually come up: when you're upset, when you disagree, or out of nowhere?"
        ],
        hinglish: ["Baar baar “{label}” sunna thaka deta hai. Kai log yeh shabd laaparwaahi se bol dete hain jab aap unki umeed se alag react karte hain, aur kabhi yeh aapki feelings ko taalne ka tareeka hota hai. Ek shabd poore insaan ko bayaan nahi karta. Yeh aksar kab hota hai: jab aap pareshaan hote hain, jab aap asehmat hote hain, ya bina wajah?"]
    },
    sensitive: {
        en: [
            "Being told you're {label} can feel like being told your feelings are the problem. Feeling things strongly isn't a flaw in itself; it often goes with noticing what others miss. Sometimes, though, the word is used to avoid what you're raising, and sometimes it's a clumsy way of saying your reaction surprised them. What were you reacting to when they said it?"
        ],
        hinglish: ["“{label}” sunkar lag sakta hai ki aapki feelings hi problem hain. Gehraai se mehsoos karna apne aap mein koi kami nahi. Kabhi yeh shabd asli baat se bachne ke liye bola jaata hai, aur kabhi iska matlab bas itna hota hai ki aapka react karna unhe achanak laga. Jab unhone aisa kaha, tab aap kis baat par react kar rahe the?"]
    },
    stupid: {
        en: ["Being called {label} hurts, and hearing it from {by} can make it hard to see yourself clearly. One word said in frustration rarely describes what someone is capable of. Was it about one particular thing, or is it something they say often?"],
        hinglish: ["“{label}” sunna dukh deta hai, khaaskar apno se. Gusse mein bola gaya ek shabd kisi ki kaabiliyat nahi batata. Kya yeh kisi ek baat par tha, ya woh aksar aisa kehte hain?"]
    },
    unkind: {
        en: ["Being called {label} by {by} can be confusing, especially if that isn't how you see yourself. Sometimes it's about one moment where they felt let down, and sometimes it's how they read a boundary you set. Those are worth telling apart. What happened when they said it?"],
        hinglish: ["“{label}” sunkar uljhan ho sakti hai, agar aap khud ko aisa nahi maante. Kabhi yeh kisi ek pal ki baat hoti hai jab unhe bura laga, aur kabhi aapki boundary ko woh aise dekhte hain. Kya hua tha jab unhone aisa kaha?"]
    },
    boring: {
        en: ["Being called {label} can knock your confidence. Often it just means your pace is different from theirs: quieter people tend to open up with the right person and in the right setting. Is this about dates and new people, or about friends and family?"],
        hinglish: ["“{label}” sunkar confidence hil sakta hai. Aksar iska matlab bas itna hota hai ki aapki raftaar unse alag hai. Kya yeh nayi mulaqaton ki baat hai, ya dost aur family ki?"]
    },
    clingy: {
        en: ["Hearing that you're {label} can sting, especially if you were only trying to stay close. Sometimes it means the two of you need different amounts of contact, which is something to talk about together rather than a flaw in one of you. What did you do that made them say it?"],
        hinglish: ["“{label}” sunna chubh sakta hai, jab aap bas kareeb rehna chahte the. Kabhi iska matlab hota hai ki aap dono ko baat-cheet ki alag zaroorat hai, jis par saath baith kar baat ho sakti hai. Aapne kya kiya tha jis par unhone aisa kaha?"]
    },
    stubborn: {
        en: ["Being called {label} by {by} could mean you held your ground on something that matters to you, or that a disagreement got stuck. It's worth working out which. What was the disagreement about?"],
        hinglish: ["“{label}” ka matlab ho sakta hai ki aap kisi zaroori baat par tike rahe, ya baat atak gayi. Dono alag cheezein hain. Baat kis cheez par thi?"]
    },
    worthless: {
        en: ["I'm sorry you're hearing that. Being called {label} is hurtful, and hearing it over and over can start to feel true when it isn't. How are you holding up?"],
        hinglish: ["Yeh sunkar mujhe afsos hai. “{label}” jaisa shabd baar baar sunna dheere dheere sach lagne lagta hai, jabki aisa nahi hai. Aap is sab ke saath kaise sambhal rahe hain?"]
    },
    appearance: {
        en: ["Comments about how you look can stay with you long after they're made. They say more about the other person's taste or manners than about your worth. Is this coming from family, from someone you're dating, or from others?"],
        hinglish: ["Shakal ya sharir par kahi gayi baatein der tak saath rehti hain. Woh kehne waale ki soch batati hain, aapki keemat nahi. Yeh baatein family se aa rahi hain, kisi rishte se, ya doosron se?"]
    },
    other: {
        en: ["Being labelled like that by {by} can be hard to hear. Sometimes a label points to something specific worth looking at, and sometimes it's unfair, or said in the heat of the moment. What do you think they mean by it?"],
        hinglish: ["Jab {byH} aapke baare mein aisa kehte hain, toh sunna mushkil hota hai. Kabhi aisi baat kisi khaas cheez ki taraf ishara karti hai, aur kabhi yeh galat ya gusse mein kahi hoti hai. Aapko kya lagta hai, unka matlab kya hai?"]
    },
    self: {
        en: ["Something must have made you wonder. Being {label} in one situation doesn't make it who you are, and it helps to look at the situation itself. What happened that made you ask?"],
        hinglish: ["Zaroor kuch hua hoga jisse aapko aisa laga. Kisi ek baat mein {label} hona aapki pehchaan nahi banata. Kya hua jisse aapne yeh poocha?"]
    }
};

/** The words a member may have been called, read as one of the groups above. Others are not repeated back. */
const LABEL_WORDS = [
    ["trusting", /^(naive|gullible|innocent|too trusting|trusting|too nice|too soft|soft|simple|bhola|bholi|seedha|seedhi|sidha|sidhi|too good|a pushover|pushover|easily fooled|easy to fool|blind|andha|andhi)$/],
    ["crazy", /^(pagal|crazy|mad|psycho|insane|mental|nuts|weird|abnormal|paagal)$/],
    ["sensitive", /^(sensitive|too sensitive|oversensitive|emotional|too emotional|dramatic|a drama queen|drama queen|an overthinker|overthinker|overreacting|rondu|dramebaaz|touchy|moody)$/],
    ["stupid", /^(stupid|dumb|an idiot|idiot|foolish|a fool|fool|bewakoof|bevkoof|bewkoof|buddhu|budhu|slow|not smart|nalayak)$/],
    ["unkind", /^(selfish|rude|arrogant|cold|heartless|mean|matlabi|egoistic|an egoist|egoist|proud|ghamandi|attitude wali|attitude wala)$/],
    ["boring", /^(boring|dull|no fun|not fun|too quiet|quiet|an introvert|introvert|shy)$/],
    ["clingy", /^(clingy|needy|possessive|too attached|obsessed|desperate)$/],
    ["stubborn", /^(stubborn|ziddi|difficult|adamant|controlling|bossy)$/],
    ["worthless", /^(useless|worthless|a failure|failure|nikamma|nikammi|bekaar|good for nothing|a loser|loser)$/],
    ["appearance", /^(ugly|fat|mota|moti|too thin|thin|kaala|kaali|too dark|dark|too short|short|not good looking)$/]
];

/** "Because I trust everyone": the reason a member gives, after being called something. */
const REASON = {
    trust_labelled: {
        en: "That helps me understand. Trusting people readily isn't a fault; it's part of being open, and it's how closeness starts. Where it can cost you is when trust is given before someone has shown they've earned it, or kept going after they've shown they haven't. So the useful question may not be whether to trust, but how quickly and how much. Has trusting someone gone badly for you lately?",
        hinglish: "Ab samajh aaya. Logon par bharosa karna koi kami nahi, kareebi isi se shuru hoti hai. Nuksaan tab hota hai jab bharosa kisi ke kuch saabit karne se pehle de diya jaaye, ya unke dhokha dene ke baad bhi chalta rahe. Toh sawaal yeh nahi ki bharosa karein ya nahi, balki kitni jaldi aur kitna. Kya haal mein kisi par bharosa karke nuksaan hua?"
    },
    help_labelled: {
        en: "That helps me understand. Wanting to help people is a good thing. It becomes a problem only when it costs you more than you can give, or when some people come to expect it. Do you find it hard to say no, even when you'd like to?",
        hinglish: "Ab samajh aaya. Logon ki madad karna acchi baat hai. Mushkil tab hoti hai jab isme aapka bahut kuch lag jaaye, ya kuch log ise apna haq maan lein. Kya aapke liye mana karna mushkil hota hai, tab bhi jab aap karna chahte hain?"
    },
    feel_labelled: {
        en: "That helps me understand. Feeling things deeply, and showing it, isn't wrong. What can be worth looking at is what helps you in the moment, and whether the people around you make room for it. What usually happens after you get upset?",
        hinglish: "Ab samajh aaya. Gehraai se mehsoos karna aur use dikhana galat nahi hai. Dekhne layak baat yeh hai ki us waqt aapko kya madad karta hai, aur aas-paas ke log use jagah dete hain ya nahi. Pareshaan hone ke baad aksar kya hota hai?"
    },
    other: {
        en: "That helps me understand it better. {q}",
        hinglish: "Ab thoda behtar samajh aaya. {q}"
    }
};

/** "Is that wrong?" with the situation in mind. */
const EVALUATE = {
    trusting: {
        en: "No, trusting people isn't wrong. Trust is what makes closeness possible. A narrower question is worth asking, though: whether you keep trusting someone after they've let you down, or share important things before you know someone well. If either sounds familiar, that's the part worth adjusting, not your trusting nature. Does either of those sound like you?",
        hinglish: "Nahi, logon par bharosa karna galat nahi hai. Bharose se hi kareebi aati hai. Lekin ek chhoti baat dekhna zaroori hai: kahin aap kisi ke dhokha dene ke baad bhi unpar bharosa toh nahi karte rehte, ya kisi ko achhe se jaanne se pehle zaroori baatein toh nahi bata dete. Agar inmein se kuch sahi lagta hai, toh badalna wahi hai, aapka bharosa karne wala swabhav nahi. Kya inmein se koi baat aap par laagu hoti hai?"
    },
    sensitive: {
        en: "No, feeling things strongly isn't wrong. What's worth looking at is only how it comes out and what you need when it does, so that you're heard rather than brushed off. When you're upset, what would help you most from the people around you?",
        hinglish: "Nahi, gehraai se mehsoos karna galat nahi hai. Dekhne layak baat bas yeh hai ki woh kaise bahar aata hai aur us waqt aapko kya chahiye, taaki aapki baat suni jaaye. Jab aap pareshaan hote hain, tab aas-paas ke logon se aapko sabse zyada kya madad karta hai?"
    },
    general: {
        en: "Not necessarily. It depends on what happened and on what you want from here. Which part are you most unsure about?",
        hinglish: "Zaroori nahi. Yeh is par nirbhar karta hai ki kya hua aur aap aage kya chahte hain. Aapko kis baat par sabse zyada shak hai?"
    },
    none: {
        en: "I'd like to answer that properly. What's the part you're wondering about?",
        hinglish: "Main iska theek se jawab dena chahta hoon. Aap kis baat ke baare mein soch rahe hain?"
    }
};

/** "What should I do now?" / "What should I change?" with the situation in mind. */
const ADVICE = {
    labelled_trusting: {
        en: "You don't need to stop trusting people. A few small changes usually help: let trust grow with what people do, not just what they say; slow down when someone asks for something big early on, such as money, secrets or a big favour; and when a friend says you're being naive about a particular person, ask what they've noticed, then decide for yourself. Which of these feels closest to what's been happening?",
        hinglish: "Aapko logon par bharosa karna chhodne ki zaroorat nahi. Kuch chhote badlaav madad karte hain: bharosa logon ke kaam ke saath badhne dijiye, sirf baaton se nahi; jab koi shuru mein hi badi cheez maange, jaise paise, raaz ya bada ehsaan, toh ruk jaaiye; aur jab koi dost kahe ki aap kisi khaas insaan ko lekar bhole ban rahe hain, toh poochhiye unhone kya dekha, phir khud faisla kijiye. Inmein se kaunsi baat aapke saath ho rahi cheez ke sabse kareeb hai?"
    },
    labelled: {
        en: "You don't have to change who you are because of a label. It can help to ask the person what exactly they've noticed, think about whether it fits that one situation, and keep only what's useful. Would it help to work out how to ask them?",
        hinglish: "Kisi ek label ki wajah se aapko khud ko badalne ki zaroorat nahi. Madad karta hai ki aap us insaan se poochhein ki unhone theek kya dekha, sochein ki kya woh us ek baat par sahi baithta hai, aur jo kaam ka ho bas wahi rakhein. Kya unse kaise poochhein, yeh sochne mein madad karun?"
    },
    not_talking: {
        en: "If {subj_has} gone quiet, one calm message usually works better than several, for example: “I've noticed things have been quiet between us. I'm here whenever you want to talk.” Then give {obj} some time. If it carries on, it's fair to ask {obj} directly whether something's wrong between you. Would you like help with the wording?",
        hinglish: "Agar woh chup ho gaye hain, toh kai messages ke bajaye ek shaant message behtar rehta hai, jaise: “Kuch dino se hamari baat kam ho rahi hai. Jab bhi aap baat karna chahein, main yahin hoon.” Phir unhe thoda waqt dijiye. Agar yeh chalta rahe, toh seedhe poochhna theek hai ki kya aap dono ke beech kuch galat hai. Kya message ke shabd chunne mein madad karun?"
    },
    left: {
        en: "For now, look after the basics: sleep, food, and one or two people you can talk to. Try not to make big decisions or send long messages in the first few days. If there's something you need to say to {obj}, it can wait until you're calmer. Is there something specific you're trying to decide?",
        hinglish: "Abhi ke liye buniyaadi cheezon ka dhyaan rakhiye: neend, khaana, aur ek-do log jinse aap baat kar sakein. Pehle kuch din bade faisle ya lambe messages se bachiye. Agar unse kuch kehna hai, toh woh shaant hone tak ruk sakta hai. Kya aap kisi khaas baat par faisla karne ki koshish kar rahe hain?"
    },
    trusted: {
        en: "That depends on what happened and on what you want now. Some people need an honest conversation, some need distance, and some need both. Before deciding, it may help to ask yourself whether {subj_has} owned what {subj} did. Do you feel you want to talk it through, or to step back?",
        hinglish: "Yeh is par nirbhar karta hai ki kya hua aur aap ab kya chahte hain. Kisi ko seedhi baat chahiye, kisi ko doori, aur kisi ko dono. Faisle se pehle khud se poochhiye ki kya unhone apni galti maani hai. Aapko kya lagta hai, aap baat karna chahte hain ya thoda peechhe hatna?"
    },
    mixed: {
        en: "You could check in gently, once, without pressing: “You said it's fine, but I want to make sure. Is anything on your mind?” If {subj} still say{s} it's fine, take it at face value for now and see how things feel over the next few days. Would you like to talk through how to say it?",
        hinglish: "Aap ek baar pyaar se, bina dabaav ke, pooch sakte hain: “Aapne kaha sab theek hai, par main pakka karna chahta hoon. Kya mann mein kuch hai?” Agar phir bhi woh kahein ki theek hai, toh abhi ke liye maan lijiye aur agle kuch din dekhiye ki kaisa lagta hai. Kya yeh kaise kahein, is par baat karein?"
    },
    loss: {
        en: "There isn't a right way to do this. For now, let yourself feel what you feel, lean on people who knew {what} too, and don't rush to be okay. Would it help to talk about {what}?",
        hinglish: "Iska koi ek sahi tareeka nahi hai. Abhi jo mehsoos ho raha hai, use mehsoos hone dijiye, un logon ke saath rahiye jo bhi unhe jaante the, aur theek hone ki jaldi mat kijiye. Kya unke baare mein baat karna chahenge?"
    },
    none: {
        en: "I'd like to help you work it out. What's going on, and who is it with?",
        hinglish: "Main aapke saath ise samajhna chahta hoon. Kya chal raha hai, aur kiske saath?"
    }
};

const NOT_TALKING = {
    en: [
        "It's hard when {subj} stop{s} talking to you, especially when you don't know why. It could be that {subj_is} upset about something specific, that {subj_is} dealing with something that has nothing to do with you, or that {subj} need{s} some space. Did something happen between you before {subj} went quiet?",
        "That kind of silence is hard to sit with. Before guessing at the reason, it helps to know how it started: did {subj} go quiet suddenly, after a particular conversation, or has it been building for a while?"
    ],
    hinglish: ["Jab woh aapse baat nahi kar {rahi}, toh mann pareshaan hona swabhavik hai, khaaskar jab wajah pata na ho. Ho sakta hai kisi khaas baat se naraazgi ho, koi aur pareshaani ho jiska aapse lena-dena nahi, ya unhe thoda waqt chahiye. Kya unke chup hone se pehle aap dono ke beech kuch hua tha?"]
};

const LEFT = {
    en: ["That sounds painful. I'm guessing {subj} ended things between you, but tell me if {subj} walked out after an argument or it was something else. Either way, you don't have to make sense of all of it right now. What happened?"],
    hinglish: ["Yeh sunkar lagta hai bahut chot lagi hai. Mera andaza hai ki woh rishta khatam karke {gayi}, lekin agar jhagde ke baad gusse mein {gayi} ya kuch aur hua, toh bataiye. Abhi sab kuch samajhna zaroori nahi. Kya hua tha?"]
};

const TRUSTED = {
    en: ["It sounds like that trust was broken, and that kind of hurt goes deep, partly because you let yourself rely on {obj}. Having trusted someone who then let you down doesn't make you foolish. Do you want to tell me what {subj} did?"],
    hinglish: ["Lagta hai jis par aapne bharosa kiya tha, usne woh bharosa toda. Aisi chot gehri hoti hai. Kisi par bharosa karna, jo baad mein dil dukhaye, aapko bewakoof nahi banata. Kya hua tha, bataana chahenge?"]
};

const MIXED = {
    en: ["“Fine” can mean a lot of things: actually fine, too tired to talk, or not fine but not ready to say so. If something in how {subj} said it felt off to you, it's worth a gentle check, though it may not be what you fear. What made it feel like it wasn't really fine?"],
    hinglish: ["“Theek hai” ke kai matlab ho sakte hain: sach mein theek, baat karne ka mann nahi, ya theek nahi par abhi batana nahi chahte. Agar kehne ka andaaz aapko alag laga, toh pyaar se ek baar pooch lena theek hai; zaroori nahi ki baat wahi ho jiska aapko darr hai. Aapko kya laga ki sab theek nahi hai?"]
};

/** "Why does she do this?": reasons, never one presented as the answer. */
const WHY = {
    not_talking: {
        en: "Only {subj} can say for sure, but people usually go quiet for one of a few reasons: hurt by something that was said, overwhelmed by something else in {poss} life, needing time to think, or less interested than before. Thinking back to the last time you talked, does one of those seem more likely?",
        hinglish: "Pakka toh wahi bata sakte hain, lekin log aksar kuch hi wajahon se chup hote hain: kisi baat se dil dukha ho, zindagi mein kisi aur cheez ka bojh ho, sochne ke liye waqt chahiye ho, ya pehle jitni dilchaspi na rahi ho. Aakhri baar jab aapki baat hui thi, use yaad karke kaunsi wajah zyada lagti hai?"
    },
    mixed: {
        en: "People often say “fine” when they don't want an argument, when they're tired, or when they haven't worked out what they feel yet. It doesn't always mean something is wrong between you. How did things feel the last time you were together?",
        hinglish: "Log aksar “theek hai” tab kehte hain jab jhagda nahi chahte, thake hote hain, ya khud nahi samjhe hote ki kya mehsoos kar rahe hain. Iska matlab hamesha yeh nahi ki aap dono ke beech kuch galat hai. Pichhli baar jab aap saath the, tab kaisa laga tha?"
    },
    left: {
        en: "There may not be one clear reason, and {subj} may not fully know it either. Often it's a mix: things that built up, needs that felt unmet, or something in {poss} own life. Did {subj} say anything when {subj} left?",
        hinglish: "Shayad koi ek saaf wajah na ho, aur unhe bhi poori tarah na pata ho. Aksar yeh kai cheezon ka mel hota hai: dheere dheere jama hui baatein, adhoori zaroortein, ya unki apni zindagi ki koi baat. Jaate waqt unhone kuch kaha tha?"
    },
    trusted: {
        en: "When someone breaks trust, the reasons are usually about them: fear, weakness, selfishness, or not thinking about the cost to you. None of that makes it your fault. Do you know what led to it?",
        hinglish: "Jab koi bharosa todta hai, toh wajah aksar unke andar hoti hai: darr, kamzori, swaarth, ya yeh na sochna ki aap par kya beetegi. Ismein aapki galti nahi. Kya aapko pata hai ki aisa kyun hua?"
    },
    general: {
        en: "I can't know what's in {poss} mind, but I can help you think it through. People pull back, snap or change for many reasons: hurt, stress, feeling misunderstood, or something that has nothing to do with you. What did {subj} do?",
        hinglish: "Unke mann mein kya hai, yeh main nahi jaan sakta, lekin sochne mein madad kar sakta hoon. Log kai wajahon se door hote hain, chidh jaate hain ya badal jaate hain: dil dukhna, tension, galat samjhe jaana, ya kuch aisa jiska aapse koi lena-dena nahi. Unhone kya kiya?"
    }
};

const WHY_ME = {
    en: ["It's exhausting when it feels like these things keep happening to you. It isn't because you deserve it. Sometimes it's bad luck, sometimes it's the kind of people or situations we're drawn to, and sometimes there's a pattern worth looking at gently, without blaming yourself. What happened this time?"],
    hinglish: ["Jab lagta hai ki yeh sab baar baar aapke saath hi hota hai, toh thakaan hoti hai. Aisa isliye nahi ki aap iske laayak hain. Kabhi yeh kismat hoti hai, kabhi hum kuch khaas tarah ke logon ki taraf kheeche chale jaate hain, aur kabhi koi pattern hota hai jise bina khud ko dosh diye dekhna faydemand hai. Is baar kya hua?"]
};

const AGAIN = {
    known: {
        en: "The same thing again, after you've already been through it once, is tiring. When something keeps repeating, it helps to look at what's the same each time: what happens just before, what you each do, how it ends. That's usually where something can change. What happened this time?",
        hinglish: "Phir se wahi hona, jab aap pehle bhi isse guzar chuke hain, thaka deta hai. Jab koi baat baar baar hoti hai, toh yeh dekhna madad karta hai ki har baar kya same hota hai: pehle kya hota hai, aap dono kya karte hain, aur kaise khatam hota hai. Wahin kuch badal sakta hai. Is baar kya hua?"
    },
    unknown: {
        en: "That sounds tiring, the same thing coming round again. What happened this time?",
        hinglish: "Phir se wahi baat, yeh thaka dene wala hai. Is baar kya hua?"
    }
};

const DISMISS = {
    en: ["Okay, we can leave it there. If you want to come back to it, just say so.", "Sure, no need to go into it. You can pick it up again whenever you like."],
    hinglish: ["Theek hai, ise yahin chhodte hain. Jab mann ho, phir baat kar lenge."]
};

/** "hmm" after Setu Guide said something that needed thinking about. */
const MINIMAL = {
    en: ["Take your time. Does any of that fit, or is it something else?", "No rush. Is that close to how it is, or did I get it wrong?"],
    hinglish: ["Aaraam se. Kya inmein se kuch sahi lagta hai, ya baat kuch aur hai?"]
};

const FEELING = {
    hurt: { en: "That sounds like it really hurt. Do you want to tell me what happened?", hinglish: "Lagta hai bahut bura laga. Kya hua tha, bataana chahenge?" },
    confused: { en: "It's hard when you can't tell what's going on. What's the part that's confusing you most?", hinglish: "Jab samajh na aaye ki kya ho raha hai, toh mushkil hoti hai. Sabse zyada uljhan kis baat ki hai?" },
    angry: { en: "It sounds like something has really got to you. What happened?", hinglish: "Lagta hai kisi baat ne bahut pareshaan kiya hai. Kya hua?" },
    guilty: { en: "Feeling guilty usually means something matters to you. What happened?", hinglish: "Guilt aksar isliye hota hai kyunki koi baat aapke liye maayne rakhti hai. Kya hua?" },
    lost: { en: "Feeling lost can make everything else harder to think about. Is it about one relationship, or about where things are going more generally?", hinglish: "Jab sab kuch bikhra sa lage, toh baaki cheezein sochna bhi mushkil hota hai. Kya yeh kisi ek rishte ki baat hai, ya zindagi ki disha ki?" },
    tired: { en: "That sounds draining. What's been taking the most out of you?", hinglish: "Yeh thaka dene wala lagta hai. Sabse zyada kis baat ne thakaya hai?" }
};

const LOSS = {
    en: ["I'm so sorry about {what}. That's a real loss, and it's okay if it hits harder than people expect. Do you want to tell me about {what_obj}?"],
    hinglish: ["{whatH} ke baare mein sunkar bahut afsos hua. Yeh sach mein bada nuksaan hai, aur agar yeh logon ki umeed se zyada chubhe toh bhi theek hai. Kya unke baare mein kuch bataana chahenge?"]
};

const WORRY = {
    en: ["That sounds worrying. I hope {what} gets better soon. How are you holding up with it?"],
    hinglish: ["Yeh sunkar chinta hoti hai. Umeed hai jaldi theek ho jaayenge. Aap khud kaise sambhal rahe hain?"]
};

/** Nothing matched, but the message is about someone: what it seems to be about, and one question. */
const ABOUT_SOMEONE = {
    en: [
        "It sounds like something's going on with {obj}. Tell me a bit more about what happened, and I'll think it through with you.",
        "I'd like to understand what's happening with {obj}. What did {subj} say or do?"
    ],
    hinglish: ["Lagta hai unke saath kuch chal raha hai. Thoda aur bataiye kya hua, phir saath mein sochte hain."]
};

/** "No, I meant ...": an acknowledgement before the reply to the corrected message. */
const CORRECTED = { en: "Thanks for putting me right.", hinglish: "Batane ke liye shukriya." };

module.exports = { LABELLED, LABEL_WORDS, REASON, EVALUATE, ADVICE, NOT_TALKING, LEFT, TRUSTED, MIXED, WHY, WHY_ME, AGAIN, DISMISS, MINIMAL, FEELING, LOSS, WORRY, ABOUT_SOMEONE, CORRECTED };
