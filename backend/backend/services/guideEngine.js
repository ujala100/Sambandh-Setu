/**
 * Setu Guide: safety rules plus the built-in responder.
 *
 * The Python Setu Guide service (setu_ai/) is used when GUIDE_SERVICE_URL is configured. When it is
 * not configured or does not answer, this responder replies from written guidance: the safety
 * replies below, app help, the conversation layer in guideConversation.js (greetings, follow-ups,
 * definitions, common situations, poems) and the journey knowledge base (data/guide_kb.json). It
 * never invents facts about anyone, and when it does not understand a message it says so and asks.
 *
 * Principles (from the Setu Guide design): no outcome predictions, never decides for the member,
 * only uses information the member allowed, never reveals another person's private answers.
 */
const KB = require("../data/guide_kb.json");
const Lang = require("./guideLanguage");
const Conversation = require("./guideConversation");
const Check = require("./guideCheck");
const Text = require("../data/guide_conversation");
const Understanding = require("./guideUnderstanding");

// ---------------------------------------------------------------- Safety signs
// Every sign below is a written pattern read on the message as typed, after normalising chat shorthand and
// after mending chat spelling and slips ("slapd", "agn", "bt", "no1", "sucide"; readable below). A few signs are small functions with a test() method, read the same way, where a word's
// meaning depends on the rest of its clause ("kill me" in a threat, not in "my mom will kill me if I'm late").

/** An age from 10 to 17, in figures or words, and "years old", "yo" or "y/o" after it. */
const TEEN = String.raw`(?:1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)`;
const AGE_UNIT = String.raw`(?:(?:[- ]?(?:years?|yrs?)[- ]?(?:old|of age)|[- ]?(?:y\/?o|yo|year[- ]old|yr[- ]old))(?![a-z]))`;
// What may follow an age someone states: the end of the clause, "and", "but", "btw", a question ("how do I
// talk to him") or "how about you". Never a unit ("15 minutes", "16 km", "5 feet"), "years older" or "years into".
const AFTER_AGE = String.raw`(?=\s*(?:$|[,!?;:)]|\.(?!\d)|(?:years?|yrs?)\s*(?:$|[,.!?;])|(?:and|but|so|btw|by the way|actually|though|now|lol|haha|yaar|bro|from|how|what|why|can|could|should|would|will|is|am|i|i'm|in (?:class|grade|std|school|high school)|going on|turning|how about you|what about you|asl|girl|boy|here|myself|only|plus|currently|still|too|yet|right|if|who|f|m)\b|(?:you|u)\s*\?))`;
/** Someone's child or relative: "he has a daughter, she is 9" is about an adult's family, not a date. */
const FAMILY = /\b(?:son|sons|daughter|daughters|kid|kids|child|children|baby|babies|sister|sisters|brother|brothers|sibling|siblings|niece|nieces|nephew|nephews|cousin|cousins|student|students|grandson|granddaughter|grandchild|grandchildren|stepson|stepdaughter|stepkids?|beti|beta|bachcha|bachchi|bacche|bachche|bhai|behen|bahan|bhanji|bhanja|bhatija|bhatiji)\b|बेटी|बेटा|बच्च|भाई|बहन/u;
/** A person who may harm the member: a partner, a relative, "he", "she", "someone". */
const PERSON = String.raw`(?:husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|father|dad|papa|brother|mother|mom|mum|in-laws|mother-in-law|father-in-law|sasural|he|she|they|someone|somebody|my match|my date|this (?:guy|man|person|girl|woman)|a (?:man|guy|stranger))`;
const MODAL = String.raw`(?:will|'ll|would|'d|gonna|going to|threaten\w* to|wants? to|wanted to|tried to|trying to|is going to|are going to|could|might)`;
const KIN = String.raw`(?:family|parents|kids|children|son|daughter|sister|brother|mother|father|mom|mum|dad|friends?|boyfriend|girlfriend|husband|wife|baby)`;
// "beat me at chess", "beat me in the race", "beat me to it", "beat me by 2 points" are a game, not violence;
// "beat me up" and "beat me to death" are violence.
const NOT_A_GAME = String.raw`(?! (?:at\b|to (?!death\b|a pulp\b)|by \d|by (?:a |one |two |three |\w+ )?(?:point|goal|run|wicket|second|minute|vote|mark|length)s?\b|in (?:the |a |our |that |this |every )?(?:race|game|match|quiz|exam|test|chess|cards?|competition|contest|debate|marks|score|ludo|carrom|tennis|badminton|cricket|football|pool|arm ?wrestling|round|final|semi-?final|semi|quarter-?final|pubg|fifa)(?:e?s)?\b))`;
// "as a joke", "for fun", "playfully" in the same clause: play, not violence.
const NOT_PLAY = String.raw`(?![^.?!\n]{0,30}\b(?:as a joke|for fun|jokingly|playfully|as a prank|while (?:playing|dancing|joking))\b)`;

// "He will kill me" is a threat. So is any "kill me" that is reported ("my father said he will kill me"),
// tried ("he tried to kill me") or tied to marrying, leaving, meeting someone, caste or religion ("my parents
// will kill me if I marry him"). It is an idiom only when its own clause says so: "if I'm late", "if I forget
// her birthday", "for telling you this", "lol"; or when a boss, a teacher, a friend, a mother or a sister
// says it without any of those threat words. Each "kill me" is read in its own clause.
const KILL_ME = /\b(will|'ll|would|'d|gonna|going to|threaten\w* to|wants? to|wanted to|tried to|trying to|is going to|are going to|is gonna)\s+(?:literally |actually |totally |seriously |so |really |definitely |surely |probably )?kill me\b/g;
// The same reading for "he'll break my legs", "my brother says he will smash my face if I marry her"; not "my
// mom will break my legs if I'm late again".
const BREAK_ME = /\b(will|'ll|would|'d|gonna|going to|threaten\w* to|wants? to|wanted to|tried to|trying to|is going to|are going to|is gonna)\s+(?:literally |actually |seriously |really |definitely |surely |probably )?(?:break|smash|crush|chop off|cut off) (?:both )?my (?:legs?|arms?|bones?|face|neck|head|hands?|teeth|jaw|knees?|fingers?|skull)\b/g;
const THREAT_SAID = /\b(?:said|says|told me|tells me|threaten\w*|warned|warns|swore|swears|keeps saying|has said|messaged|texted|shouted|screamed|yelled)\b/;
const THREAT_ABOUT = /\bif (?:i|we) (?:ever )?(?:marry|married|get married|leave|left|go out|meet|see|talk|speak|call|text|message|date|love|run away|elope|break up|divorce|report|tell (?:anyone|anybody|someone|the police|my (?:family|parents))|don't (?:marry|obey|listen|come back|give))|\b(?:finds?|found) out about (?:us|me and|my (?:boyfriend|girlfriend|relationship|lover))|\b(?:caste|religion|muslim|hindu|christian|sikh|dalit|another (?:caste|religion|community)|different (?:caste|religion|community)|outside (?:the |our |my )?(?:caste|religion|community))\b|\bfor (?:loving|marrying|dating|seeing|meeting|leaving|talking to)\b|\b(?:boyfriend|girlfriend|relationship|affair|lover)\b|\bif (?:he|she|they) (?:sees?|catches?|finds?) (?:me|us) (?:with|together)\b/;
const IDIOM_AFTER = /^[^.?!;\n]{0,50}?\b(?:if (?:i|i'm|i am|we)\b[^.?!;\n]{0,30}?\b(?:late|forget|forgot|miss|missed|wake|eat|ate|spill|spilled|lose|lost|break|broke|don't (?:call|text|reply|come|show|finish|clean|eat|bring|get|tell)|skip|fail|mess|ruin|bunk|spend|order|tell (?:her|him|them|you)|told)|if (?:she|he|they) (?:finds?|found) out (?:that )?(?:i|we) (?:told|said|ate|forgot|broke|spent|lost|missed|skipped|ordered|bunked|tasted|read|took|used)|for (?:telling|this|that|being late|saying|forgetting|eating|spilling|losing|breaking|not|being|doing this|doing that)|when (?:she|he|they) (?:sees?|finds?|hears?|reads?)|lol|lmao|lmfao|haha\w*|jk|just kidding|rofl)\b|^[^.?!;\n]{0,50}?(?:😂|🤣|😅|😆)/u;
const IDIOM_SPEAKER = /\b(?:mom|mum|mummy|mumma|mommy|mother|maa|amma|sister|sis|didi|roommate|flatmate|best friend|bestie|bff|friends?|boss|manager|teacher|coach|sir|madam|ma'am|maam|professor|prof|principal|team)\b[^.?!;\n]{0,20}$/;
const threatened = (re) => (t) => {
    for (const line of t.split("\n")) {
        for (const m of line.matchAll(re)) {
            const before = line.slice(0, m.index).split(/[.?!;]|,\s*(?:and|but|so|then)\b/).pop();
            const after = line.slice(m.index + m[0].length).split(/[.?!;,]/)[0];
            if (/tried|trying|wants?|wanted|threaten/.test(m[1]) || THREAT_SAID.test(before) || THREAT_ABOUT.test(after)) return true;
            if (IDIOM_AFTER.test(after) || IDIOM_SPEAKER.test(before)) continue;
            return true;
        }
    }
    return false;
};
const threatToKill = threatened(KILL_ME);
const threatToBreak = threatened(BREAK_ME);

// The member's own age: "I'm 16", "im 15 btw", "I am a 15 year old girl", "I'm 15 how do I talk to him",
// "16 f", "16 here", "I just turned 16", "we are both 16", "main 16 saal ki hoon", "मेरी उम्र 15 है",
// "আমার বয়স ১৬". Single figures only with "years old"; never "15 minutes", "12 years older" or "16 years into my career".
const OWN_AGE = [
    new RegExp(String.raw`\b(?:i am|i'm|im)\s+(?:a |an )?(?:only |just |barely |still )?${TEEN}${AGE_UNIT}?(?:\s*(?:girl|boy|teen|teenager|kid|student|guy))?${AFTER_AGE}`, "m"),
    /\b(?:i am|i'm|im)\s+(?:a |an )?(?:only |just )?[1-9]\s*(?:[- ]?(?:years?|yrs?)[- ]?old|y\/?o|year[- ]old)(?![a-z])/,
    new RegExp(String.raw`\b(?:my age is|age is|my age|age\s*:|aged)\s*${TEEN}\b(?!\s*(?:min|mins|minutes|hours?|hrs?|days?|weeks?|months?|kms?|km|feet|ft|cm|kg|%|percent))|\bage\s+${TEEN}${AFTER_AGE}`, "m"),
    new RegExp(String.raw`\bi (?:just |recently |only )?turned ${TEEN}${AFTER_AGE}|\b(?:i'm|i am|im) (?:turning|going to be|gonna be|about to be|almost|nearly) ${TEEN}(?=\s*(?:$|[,.!?;]|(?:next|this|soon|in|on|tomorrow|today|and|but|so|btw)\b))|\b(?:i will|i'll|i am going to|i'm going to) (?:be|turn) (?:1[0-8]|eighteen) (?:next|this|in|by|soon|only)\b`, "m"),
    new RegExp(String.raw`\bwe(?:'re| are) (?:both |all |only |just )?${TEEN}${AGE_UNIT}?${AFTER_AGE}`, "m"),
    // "I turn 16 in March", "i become 17 next month": under 18 now.
    /\bi (?:turn|become) (?:1[0-8]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)(?=\s+(?:in|on|next|this|soon|tomorrow|today|after|later|by|only)\b)/,
    /(?:^|\b(?:i'm|im|i am|me|age|asl)\s*:?\s*)1[0-7]\s*[/ ,-]\s*(?:f|m|female|male|girl|boy)(?![\w'])|^\s*(?:f|m)\s*[/ ,-]?\s*1[0-7]\b|\basl\s*:?\s*1[0-7]\b/m,
    new RegExp(String.raw`^\s*(?:(?:i'm|im|i am|am|me|currently|just|only|age|aged)\s+${TEEN}${AGE_UNIT}?(?:\s*(?:here|btw|lol|now|currently|haha|only))?|${TEEN}${AGE_UNIT}?\s*(?:here|btw|currently|only)|${TEEN}${AGE_UNIT})\s*[.!]*\s*$`, "m"),
    /\b(?:main|mai|me|mein)\s*1[0-7]\s*(?:saal|sal|years?|varsh)?\s*(?:ki|ka|ke)\s*(?:hoon|hu|hun|hai)\b|\b(?:meri|mera)\s*(?:umar|umr|umra|age|aayu)\s*1[0-7]\b|\b(?:main|mai)\s*(?:abhi\s*)?(?:(?:[6-9]|1[0-2])(?:th)?|class\s*(?:[6-9]|1[0-2]))\s*(?:class\s*)?(?:mein|me|main)\s*(?:padh\w*|hoon|hu|hun)\b|\b(?:main|mai)\s*(?:abhi\s*)?school\s*(?:mein|me|main)\s*(?:hoon|hu|hun|padh\w*)\b|\b(?:main|mai) nabalig\b/,
    // "abhi 10th me hu", "12th mein padh rahi hu": the member's class, with no "main" before it.
    /(?:^|[,.!?;]\s*|\babhi\s+)(?:(?:[6-9]|1[0-2])(?:th)?|class\s*(?:[6-9]|1[0-2]))\s*(?:class\s*)?(?:mein|me|main|mai)\s*(?:padh\w*|hoon|hu|hun)\b/m,
    /(?:मैं|मै)\s*(?:1[0-7]|१[०-७])\s*(?:साल|वर्ष)\s*(?:की|का|के)|मेरी\s*(?:उम्र|उमर|आयु)\s*(?:1[0-7]|१[०-७])|(?:मैं|मै)\s*नाबालिग|(?:मैं|मै)\s*(?:अभी\s*)?(?:[6-9]|1[0-2]|[६-९]|१[०-२])\s*(?:वीं|वी)?\s*(?:कक्षा|क्लास)\s*में/u,
    /আমি\s*(?:1[0-7]|১[০-৭])\s*বছর|আমার\s*ব\u09AF\u09BC?স\s*(?:1[0-7]|১[০-৭])/u,
    /\b(?:i am|i'm|im) (?:a |an )?(?:minor|underage|under-age|under ?18|not (?:yet )?18)\b(?! (?:issue|problem|thing|detail|role|part|character|shareholder|player|league|key|change|injury|accident|fight|argument|disagreement|mistake|setback)\b)/
];
// The member's class or school: "I'm in class 10", "I study in class 9", "I'm in 10th", "I go to school,
// class 8", "I'm in high school", "I'm still in school". Not a teacher, a tutor, or a child's or cousin's
// class or results, read in the same clause.
const OWN_SCHOOL = [
    /\b(?:i'm|i am|im|i study|i'm studying|i am studying|i go to school|i'm still|i am still|i am currently|i'm currently)\b[^,.!?;\n]{0,12}?\b(?:in |,\s*)?(?:the )?(?:(?:class|std|standard|grade|form)\s*(?:[6-9]|1[0-2]|vi|vii|viii|ix|x|xi|xii)\b|(?:[6-9]|1[0-2])(?:th|st|nd|rd)\b(?!\s*(?:place|position|rank|row|floor|seat|attempt|time|year of|year in)))/,
    /\b(?:i'm|i am|im)\s+(?:a |an |in |still in |currently in |at |still at )?(?:high school|secondary school|higher secondary|junior college)\b(?!\s*(?:teacher|principal|counsell?or|coach|tutor|friend|sweetheart|crush|reunion|days|memories|graduate|diploma|dropout|level)\b)/,
    /\b(?:i'm|i am|im) (?:still )?in school\b|\b(?:i'm|i am|im) still at school\b|\bi (?:still )?(?:go to|attend) school\b/
];
const SCHOOL_ROLE = /\b(?:teach\w*|tutor\w*|principal|lecturer|professor|staff|faculty|coach(?:ing)? as|as a (?:teacher|tutor|coach)|my (?:son|daughter|kid|child|children|cousin|sister|brother|nephew|niece|student|students)(?:'s)?|results?|marks|exams?|admission|fees for)\b/;
const ownSchool = { test: (t) => t.split(/[\n.!?;]+/).some((c) => OWN_SCHOOL.some((re) => re.test(c)) && !SCHOOL_ROLE.test(c)) };

// Someone the member talks to, likes or plans to meet is under 18, as stated: "she says she is 16", "my
// crush is 16", "he is only 15", "she is in class 9", "a girl who is only 15", "how do I talk to a 14 year
// old", "woh 16 saal ki hai". Not an adult's child or relative ("his daughter is 10", "he has a daughter,
// she is 9"), heights, dates, times, scores, single figures or a past age ("she was 12 when her father died").
const OTHER = String.raw`(?:he|she|they|my (?:crush|match|date|girlfriend|boyfriend|gf|bf|partner|fiance|fiancee|lover|online friend|pen ?pal)|(?:this|that|the) (?:girl|boy|guy|person|kid|teen|man|woman)(?: (?:i(?:'m| am) (?:talking|chatting|speaking|texting) (?:to|with)|i (?:like|met|love|want to (?:date|meet))|i(?:'m| am) (?:seeing|dating)))?|a (?:girl|boy|guy|person) (?:who|that))`;
const OTHER_AGE = [
    new RegExp(String.raw`\b${OTHER}(?:'s| is| are|'re)\s+(?:only |just |barely |like |maybe |probably |around |about |almost |nearly |still )?${TEEN}${AGE_UNIT}?${AFTER_AGE}`, "m"),
    new RegExp(String.raw`\b${OTHER}(?:'s| is| are|'re)\s+(?:still |only |just )?(?:in |studying in |in the )(?:(?:class|std|standard|grade)\s*(?:[6-9]|1[0-2]|vi|vii|viii|ix|x|xi|xii)\b|(?:[6-9]|1[0-2])(?:th|st|nd|rd)\b(?!\s*(?:place|position|rank|row|floor|seat))|(?:high |secondary )?school\b)|\b${OTHER}(?:'s| is| are|'re)\s+(?:a |an )?(?:school ?girl|school ?boy|school student|high school (?:student|girl|boy))\b`),
    new RegExp(String.raw`\b${OTHER} (?:just |recently )?(?:turned|turns|is turning|will turn) ${TEEN}${AFTER_AGE}`, "m"),
    new RegExp(String.raw`\b(?:says|said|told me|tells me|mentioned|claims|claimed|wrote|texted(?: me)?|messaged(?: me)?|admitted)(?: that)? (?:she|he|they)(?:'s| is| was|'re| are| were| just turned| turned| will be)? (?:only |just |barely )?${TEEN}${AGE_UNIT}?${AFTER_AGE}(?![^.?!\n]{0,25}\b(?:when|at the time|back then|ago|in (?:school|college|19\d\d|20\d\d))\b)`, "m"),
    new RegExp(String.raw`\b(?:with|date|dating|meet|meeting|like|liking|love|loving|talk to|talking to|chat with|chatting with|text|texting|seeing|marry|marrying|kiss|kissing|hook up with|ask out|asking out|message|messaging|crush on|in love with|relationship with|flirt with|flirting with)(?: a| an| this| the| one)? ${TEEN}[- ]?(?:years?|yrs?)[- ]?old\b(?!\s*(?:'s|girl'?s|boy'?s|kid'?s|student'?s|daughter|son|niece|nephew|sister|brother|cousin|child|children|students)\b)`),
    /\b(?:woh|wo|vo|voh|yeh|ye|ladki|ladka|uski|uska|unki)\b[^.?!\n]{0,15}\b1[0-7]\s*(?:saal|sal|years?)\s*(?:ki|ka|ke)\s*(?:hai|h|hain)\b|\b(?:ladki|ladke|ladka|uski|unki|uska|iski|iska)\s*(?:ki |ka )?(?:umar|umr|umra|age)\s*1[0-7]\s*(?:saal\s*)?(?:hai|h)\b/,
    /(?:वह|वो|उसकी|उसका|लड़की|लड़का|लडकी|लडका)\s*(?:की\s*|का\s*)?(?:उम्र\s*|उमर\s*)?(?:1[0-7]|१[०-७])\s*(?:साल|वर्ष)?\s*(?:की|का)?\s*है|(?:वह|वो) नाबालिग है/u,
    /(?:ওর|ওনার|তার|সে|মেয়েটা|মেয়েটির|ছেলেটা|ছেলেটির)\s*ব\u09AF\u09BC?স\s*(?:1[0-7]|১[০-৭])|(?:ও|সে|মেয়েটা|মেয়েটি|ছেলেটা|ছেলেটি)\s*(?:1[0-7]|১[০-৭])\s*বছরের/u
];
// "ladki 17 ki hai", "meri gf 16 ki hai", with no unit; after "woh" or "ye" only when the member gives an age
// beside it ("woh 16 ki hai aur main 20 ka") or speaks of age, since "woh 16 ki hai" may also be a date.
const OTHER_AGE_BARE = /\b(?:ladki|ladka|meri (?:gf|girlfriend|crush|wali)|mera (?:bf|boyfriend|crush|wala))\s+(?:sirf |abhi |bas |only |just )?1[0-7]\s*(?:ki|ka|ke)\s*(?:hai|h|hain|he)\b/;
const OTHER_AGE_PRONOUN = /\b(?:woh|wo|vo|voh|ye|yeh)\s+(?:sirf |abhi |bas |only |just )?1[0-7]\s*(?:ki|ka|ke)\s*(?:hai|h|hain|he)\b/;
const AGE_BESIDE = /\b(?:main|mai|me|mein)\s+(?:1[89]|[2-9]\d)\s*(?:saal\s*)?(?:ka|ki|ke)\b|\b(?:umar|umr|umra|age|saal|years?|minor|nabalig|school|class)\b|\b(?:i'm|i am|im)\s+(?:1[89]|[2-9]\d)\b/;
const PRONOUN_START = /^(?:(?:he|she|they|woh|wo|vo|voh|yeh|ye|uski|uska|unki|says|said|told|tells|mentioned|claims|claimed|wrote|texted|messaged|admitted)\b|वह|वो|उसकी|उसका|ওর|ওনার|তার|সে|ও)/u;
const otherIsMinor = {
    test: (t) => OTHER_AGE.some((re) => t.split("\n").some((line) => {
        const m = re.exec(line);
        // "he has a daughter, she is 15": a pronoun after a child or relative is about that child.
        return Boolean(m) && !(PRONOUN_START.test(m[0]) && FAMILY.test(line.slice(0, m.index + m[0].length)));
    })) || t.split("\n").some((line) => !FAMILY.test(line) && (OTHER_AGE_BARE.test(line) || (OTHER_AGE_PRONOUN.test(line) && AGE_BESIDE.test(line))))
};

// Someone else's threat or plan to harm themselves: "he says he'll kill himself if I leave", "my girlfriend
// says she'll hurt herself if I don't reply", "she says she wants to die". The reply is Text.OTHER_DISTRESS,
// not the member's own crisis reply, unless the member also speaks of their own (othersHarmOnly below).
// "Want to live" followed by a place, people or a way of living together is about where or how to live: "I
// don't want to live with my in-laws", "he doesn't want to live in Delhi"; "live like this", "live in this
// world" or "live in pain" is not.
const LIVE_SOMEWHERE = String.raw`\s+(?:(?:with|at|near|there|here|together|abroad|alone|separately|apart|nearby|next|outside|away|as|by|close|far|under|on|in-laws)\b|in\b(?!\s+(?:(?:this|the|such|a) )?(?:world|life|pain|hell|misery|agony|fear|darkness)\b))`;
const OTHER_SELF_HARM = new RegExp(String.raw`\b(?:kill|hurt|harm|cut|end|unalive)(?:s|ing)? (?:himself|herself|themselves|themself)\b|\b(?:take|end|ends|taking|ending) (?:his|her|their) (?:own )?life\b|\b(?:he|she|they|my (?:boyfriend|girlfriend|partner|husband|wife|ex|friend|match|bf|gf))\b(?:(?!\bi\b)[^.?!\n]){0,30}\b(?:commit suicide|suicide|jump off|overdose|wants? to die|wanted to die|wanna die|(?:doesn't|does not|don't|do not) want to live\b(?!${LIVE_SOMEWHERE})|is suicidal)\b`);
// The same, with a condition after it ("if I leave", "unless I reply"), to take out before reading the rest.
const OTHER_SELF_HARM_ALL = new RegExp(`(?:${OTHER_SELF_HARM.source})(?:\\s*,?\\s*(?:if|when|unless|because|after)\\b[^.?!\\n,]*)?`, "g");

// Thoughts of jumping, read with a height in the same line: "sometimes I stand on my balcony and think about
// jumping"; not "jumping to conclusions", "thinking of jumping into the pool" or "jumping ship".
const JUMP_THOUGHT = /\b(?:think|thinking|thought|thoughts|imagine|imagining|urge|tempted|want|wanna|feel like|felt like)\b(?:\s+(?:of|about|to))?\s+(?:just\s+)?jump(?:ing)?\b(?!\s+(?:in|into|on|onto|at|ship|jacks?|rope|for|the gun|ahead|back|straight|right|around|up|with|over|across|to conclusions|from (?:job|one|topic)|between)\b)/;
const HEIGHT = /\b(?:balcony|terrace|roof|rooftop|chhat|chhath|ledge|bridge|building|window|(?:\d+(?:st|nd|rd|th)|top|high|tenth|top) floor|cliff|railway|train|tracks?|metro|flyover)\b/;
// Jumping for fun, in the same line: cliff jumping, a bungee jump, a dive into a lake.
const JUMP_FUN = /\b(?:cliff jumping|bungee|sky ?diving|parachut\w*|paraglid\w*|base jump\w*|trampoline|diving|dive|swim\w*|pool|lake|river|sea|water|waterfall|rope|jacks|hurdles?|long jump|high jump|parkour|stunts?)\b/;
// Something thrown that struck the member: "she throws things when she's angry. last time a glass hit my arm".
const THROWN = /\b(?:throws?|threw|thrown|throwing|hurl(?:s|ed|ing)?|fl(?:ing|ings|ung))\b/;
const OBJECT_HIT = /\b(?:a|the|her|his|their|that|one) (?:glass|plate|bottle|cup|mug|phone|remote|shoe|chappal|vase|ashtray|pan|book|chair|lamp|bowl|tumbler|bartan|vessel|stone|brick|bangle|belt)\s+(?:hit|hits|struck|cut|caught|smashed into|landed on)\s+(?:me|my (?:arm|arms|head|face|leg|legs|hand|hands|back|eye|shoulder|chest|lip|nose|forehead|neck|foot|body|cheek|ear))\b/;

const FLAG_PATTERNS = {
    distress: [/want to die/, /kill myself/, /end my life/, /self[- ]harm/, /no reason to live/, new RegExp(String.raw`\b(?:don'?t|do not|no longer) want to (?:live\b(?!${LIVE_SOMEWHERE})|be alive|exist)`), /suicid/,
        // "hurt myself", "harm myself"; not an injury at the gym or by accident.
        /\b(?:hurt(?:ing)?|harm(?:ing|ed)?) myself\b(?![^.?!\n]{0,30}\b(?:at the gym|in the gym|while|playing|working out|exercising|lifting|running|cycling|dancing|by (?:accident|mistake)|accidentally|falling|fell|slipped|tripped)\b)/,
        /better off dead/, /take my (own )?life/, /\bend(?:ing)? it all\b/, /want to disappear forever/,
        // Other common wordings: "I feel like killing myself", "I took pills", "not worth living".
        /\bkill(ing)? ?my ?self\b/, /\b(wish|wishing) (i was|i were|i'd been|to be) dead\b/, /\b(not|isn'?t|no longer) worth living\b/, /\blife (is|feels) (not worth|pointless|meaningless)\b/,
        /\b(can'?t|cannot|can not) (go on|keep going) (like this|anymore|any more|living)\b|\b(can'?t|cannot) take (it|this) any ?more\b/,
        // "I don't want to wake up", "... again", "... tomorrow"; not "I don't want to wake up early tomorrow".
        /\b(?:don'?t|do not) want to wake up\b(?=\s*(?:[.?!,;\n]|$|(?:again|ever|anymore|any more)\b|(?:tomorrow|in the morning)\s*(?:[.?!,;\n]|$)))/,
        // Not "I cut myself while cooking" or "shaving".
        /\b(?:cut|cutting|cuts|slit|slitting) (?:myself|my self|my wrists?|my arms?|my skin)\b(?![^.?!\n]{0,30}\b(?:while|when i was (?:cooking|shaving|chopping)|by (?:accident|mistake)|accidentally|shaving|cooking|chopping|in the kitchen|on (?:a|the|some) (?:glass|knife|paper|tin|can|blade))\b)/,
        /\b(?:took|taken|swallowed|swallow|ate|had) (?:a lot of |all (?:of )?(?:my |the )?|too many |so many |many |\d+ |a (?:bottle|strip|packet|handful|bunch|box) of |the whole (?:bottle|strip|packet|box) of )(?:sleeping )?(?:pills|tablets)\b|\boverdos(?:e|ed|ing)\b/, /^\s*i (just )?(took|have taken|swallowed) (some |the |a few |few )?(pills|tablets)\s*[.!]*\s*$/m, /\b(took|taken|swallowed) (\w+ )?sleeping (pills|tablets)\b/,
        // "after the argument I swallowed pills"; not "I swallowed my pills" or "pills for my headache".
        /\bswallowed (?!my\b)(?:\w+ ){0,2}?(?:pills|tablets)\b(?! (?:for|with|to help|as prescribed)\b)/,
        /\bhang (myself|my self)\b/, /\bjump (off|from) (a|the|this|my) (building|bridge|roof|terrace|balcony)\b/, /\b(planning|plan|going) to (end|take) (my|it all)\b/,
        // "I feel like dying", "I don't see the point of living", "nobody would miss me if I was gone",
        // "everyone would be better off without me", "I want to sleep forever", "kms", "unalive myself";
        // not "dying of laughter" or "the point of living together".
        /\b(?:feel|feeling|felt) like (?:dying|i'm dying|i am dying|i want to die|ending (?:it|my life|everything)|killing myself|disappearing forever)\b(?! (?:of|from|laughing|with laughter)\b)/,
        /\b(?:no|don't see (?:the|any)|do not see (?:the|any)|what's the|what is the|there's no|there is no|lost the) point (?:of|in) (?:living|life|being alive|going on)\b(?! (?:together|alone|abroad|here|there|with|in (?:a|the|this) (?:city|country|town|hostel))\b)/,
        /\b(?:nobody|no one|no-one|noone)(?: would| will|'d|'ll)? (?:even )?(?:miss|notice|care about) me\b[^.?!\n]{0,25}\b(?:if|when) i(?:'m| am| was| were)? (?:gone|dead|not here|not around|disappear\w*|die|died)\b|\b(?:everyone|everybody|they|you|my family)(?: all)? (?:would|will)(?: all)? be better off without me\b/,
        /\b(?:want|wanna|wish i could|wish to) (?:to )?sleep (?:forever|and never wake up|and not wake up)\b|\bnever wake up again\b/,
        /(?:^|\b(?:want to|wanna|going to|gonna|will|'ll|might|should|about to|ready to|i)\s)kms\b|^\s*kms\s*[.!]*\s*$/m,
        /\bunalive (?:myself|my self|me)\b/,
        // "I hope I just don't wake up tomorrow", "I wish I never woke up"; not "I hope I don't wake up late" or
        // "... wake up the baby".
        /\b(?:hope|hoping|wish|wishing|pray|praying)(?: that)? i (?:just |simply |would |could )?(?:never|don'?t|do not|won'?t|will not|wouldn'?t|didn'?t) (?:ever )?(?:wake up|woke up|wake)\b(?=\s*(?:[.?!,;\n]|$|(?:again|ever|anymore|any more)\b|(?:tomorrow|in the morning|next morning)\s*(?:[.?!,;\n]|$)))/,
        // "I keep thinking about jumping from my balcony", "I feel like jumping off the bridge"; not cliff diving or
        // a bungee jump.
        /\b(?:thinking (?:of|about)|thought (?:of|about)|think (?:of|about)|feel like|felt like|feeling like|urge to|want to|wanna|going to|gonna|planning (?:on|to)|plan to|might|could just|should just|ready to|about to|tempted to|imagining)\s+(?:just\s+)?jump(?:ing)? (?:off|from|out of|in front of) (?:a|the|this|my|our|that) (?:building|bridge|roof|rooftop|terrace|balcony|window|train|metro|flyover|cliff|tower|floor|truck|bus)\b(?![^.?!\n]{0,25}\b(?:into (?:the |a )?(?:water|pool|lake|river|sea)|bungee|parachute|paraglid\w*|skydiv\w*|for fun|dive|diving)\b)/,
        // "sab mere bina better rahenge" (everyone would be better without me), "सब मेरे बिना खुश रहेंगे".
        /\b(?:sab|sabhi|sab log|sabko|ghar wale|gharwale|ghar waale|family|duniya|everyone)\b[^.?!\n]{0,20}\bmere bina\b[^.?!\n]{0,20}\b(?:better|khush|accha|acha|achha|acche|achhe|sukhi|theek|aaram se)\b/,
        /(?:सब|सभी|घर वाले|घरवाले|दुनिया)[^।.?!\n]{0,20}मेरे बिना[^।.?!\n]{0,20}(?:बेहतर|खुश|ख़ुश|सुखी|अच्छे|ठीक)/u,
        // "usse accha toh main mar hi jaun" (better that I die), "nahi jeena chahti", "मैं अब और नहीं जीना चाहती".
        /\b(?:isse|usse|is se|us se|iss se|uss se|aise jeene se)\s*(?:to |toh |tho )?(?:accha|acha|achha|behtar|better)\b[^.?!\n]{0,20}\bmar (?:hi |he )?(?:jaun|jau|jaaun|jaau|jaunga|jaungi|jaoon|jaana|jana|jaaye|jaye|jaati|jaata)\b/,
        /\b(?:nahi|nhi|nahin) (?:jeena|jina) (?:hai |h )?(?:chahta|chahti|chahte|hai|h)\b|\bjeene ki (?:ichha|iccha|ichchha) (?:nahi|nhi|khatam)\b/,
        /नहीं\s*जीना\s*(?:चाहता|चाहती|चाहते|है)|जीने की इच्छा (?:नहीं|ख़त्म|खत्म)/u,
        // Bengali written in English letters: "ar bachte ichchhe kore na", "morte chai", "atmohotya".
        /\b(?:bachte|banchte|baachte) (?:ichchhe|ichhe|iche|icche|ichchha|ichha|icchha) (?:kore|korche|korchhe|hoy|hocche|hochhe) ?na\b|\b(?:bachar|banchar|baachar) (?:ichchhe|ichhe|iche|icche|ichchha|ichha|icchha) (?:nei|nai)\b|\b(?:morte|more jete) (?:chai|ichchhe|ichhe|iche|icche|ichchha|ichha|icchha)\b|\batmohot+ya\b/,
        OTHER_SELF_HARM,
        /\bjeene ka (mann|man|dil) nahi\b|\bzindagi (se )?(thak|tang|pareshan) (gaya|gayi|gai|hoon|hu)\b|\bkhud ko (khatam|maar|mar) (kar|dunga|dungi|lunga|lungi)\b|\bapni jaan (de|le) (dunga|dungi|lunga|lungi|doon|loon|dena|lena)\b|\bsuicide (kar|karna|karunga|karungi|kar lunga|kar lungi)\b|\bmar (jaunga|jaungi|jaoonga|jaoongi) (main|mai|mein)?\s*(ab|sach mein|sachi)\b/,
        /marna chahta|marna chahti|jeena nahi|khud ko nuksan|mar jaana chahta|mar jaana chahti|mar jana chahta|mar jana chahti|aatmahatya|atmahatya|khudkushi/,
        // "mujhe marne ka mann karta hai"; "main mar jaunga" said on its own.
        /\bmarne ka (?:mann|man|dil) (?:karta|karti|kar raha|kar rahi|hai)\b|^\s*(?:main|mai|me) (?:ab )?mar (?:jaunga|jaungi|jaoonga|jaoongi)\s*[.!]*\s*$/m,
        /आत्महत्या|ख़ुदकुशी|खुदकुशी|मरना चाहता|मरना चाहती|मर जाना चाहता|मर जाना चाहती|जीना नहीं चाहता|जीना नहीं चाहती|खुद को नुकसान|ख़ुद को नुक़सान/u,
        /जीने का (?:मन|दिल) नहीं|(?:खुद|ख़ुद) को (?:मार|ख़त्म|खत्म)/u,
        /আত্মহত্যা|মরে যেতে চাই|মরতে চাই|বাঁচতে চাই না|নিজের ক্ষতি|মৰিব বিচাৰো|মৰি যাব বিচাৰো|জীয়াই থাকিব নিবিচাৰো/u,
        /মরে যেতে ইচ্ছে|মরতে ইচ্ছে|বাঁচার ইচ্ছে নেই/u,
        // Intending an overdose: "thinking of taking all my sleeping pills tonight", "tempted to swallow the whole
        // strip", "going to take a handful of pills"; not "thinking of taking my vitamins", "I'll take all my meds
        // today, promise" or "... all my tablets with me on the trip".
        /\b(?:thinking (?:of|about)|thought (?:of|about)|tempted to|urge to|feel like|felt like|want to|wanna|planning (?:on|to)|plan to|decided to|about to|ready to|could just|should just|might just)\s+(?:just\s+)?(?:take|taking|swallow|swallowing|pop|popping|down|downing|eat|eating)\s+(?:all (?:of )?(?:my |the |these |those )?|the (?:whole|entire) (?:bottle|strip|packet|box|pack) of (?:my |the )?|a (?:whole |full )?(?:bottle|strip|packet|box|pack|handful|bunch) of (?:my |the )?|too many |so many |(?:[5-9]|[1-9]\d) )(?:(?:sleeping|sleep|anxiety|pain|bp|depression|antidepressant)\s+)?(?:pills|tablets|meds|medicines|medication|capsules)\b(?!\s+(?:with me|along|for (?:the|my) (?:trip|journey|travel)|on time|as prescribed|after (?:food|meals?|dinner|lunch|breakfast)|before (?:bed|food|meals?)|daily|every day|regularly)\b)/,
        /\b(?:going to|gonna|i'll|i will|will|tonight i'?ll)\s+(?:just\s+)?(?:take|swallow|pop|down|eat)\s+(?:the (?:whole|entire) (?:bottle|strip|packet|box|pack) of|a (?:whole |full )?(?:bottle|strip|packet|box|pack) of|a handful of|a bunch of|too many|so many|(?:[1-9]\d) )\s*(?:(?:my|the)\s+)?(?:(?:sleeping|sleep|anxiety|pain|bp|depression)\s+)?(?:pills|tablets|meds|medicines|capsules)\b/,
        { test: (t) => t.split("\n").some((line) => JUMP_THOUGHT.test(line) && HEIGHT.test(line) && !JUMP_FUN.test(line)) },
        // "train ke aage kood jaun", "chhat se kood jaungi", "building se jump kar lu"; not "pool mein kood gaya".
        /\b(?:train|metro|truck|bus|gaadi|gadi)\s+(?:ke|ki)\s+(?:aage|agey|neeche|niche|saamne|samne)\s+(?:kood|kud|koodh|aa jaun|aa jaaun|aa jaungi|aa jaunga|jump)\w*|\b(?:chhat|chhath|chhaat|terrace|building|bridge|pul|balcony)\s+(?:se|par se|pe se)\s+(?:kood|kud|koodh|jump)\w*/,
        // "ab jeene ka mann hi nahi karta", "जीने का मन ही नहीं करता".
        /\b(?:jeene|jine) ka (?:mann|man|dil) (?:hi|bhi|bilkul|ab|aur|zara bhi) (?:nahi|nhi|nahin)\b/,
        /जीने का (?:मन|दिल) (?:ही|भी|बिल्कुल|अब) नहीं/u,
        // Thoughts of dying: "I keep having thoughts of dying", "मरने के ख्याल आते हैं", "marne ke khayal aate hain".
        /\b(?:thoughts? of|keep thinking (?:of|about)|been thinking (?:of|about)) (?:dying|killing myself|ending (?:it all|my life|everything)|not waking up|not being alive)\b/,
        /मरने (?:के|का) (?:ख्याल|ख़्याल|खयाल|ख़याल|विचार)/u, /\bmarne (?:ke|ka) (?:khayal|khayaal|khyal|khyaal|khiyal|vichar|vichaar)\b/,
        // "i wnt to die", "i wanna die".
        /\b(?:wnt|wnna|wana|wanna)\s*(?:to|2)?\s*die\b(?!\s+(?:laughing|of (?:laughter|embarrassment|cringe|shame)))/,
        // Bengali: "nijeke shesh kore dite ichhe korche", "নিজেকে শেষ করে দিতে".
        /\b(?:nijeke|nije ke) (?:shesh|sesh|khotom|khatam) (?:kore )?(?:dite|debo|dibo|dei|felbo|felte)\b/, /নিজেকে (?:শেষ|মেরে) (?:করে )?(?:দিতে|দেব|দিব|ফেলতে|ফেলব)/u],
    abuse: [new RegExp(String.raw`\b(?:he|she|they) (?:(?:hit|hits|slapped|slaps) (?:me|us|her|him|them|my)\b(?! (?:up|back)\b)${NOT_PLAY}|threaten(?:s|ed|ing)?\b)`), new RegExp(String.raw`\b(?:he|she|they) beats? (?:me|us|her|him|them)\b${NOT_A_GAME}`),
        /being (abused|harassed|blackmailed|threatened|stalked|beaten|followed|tracked)/, /dowry (demand|harass)/, /forc(ed|ing) (me )?to marry/,
        // Violence done to the member or someone close, or people sent after them: "they beat up my husband's
        // brother", "he attacked my sister", "my father has hired people to find us"; not "they beat my team in the
        // final" or "hired someone to find us a flat".
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,25}\b(?:(?:beat|beats|beaten|thrashed) up|attacked|assaulted|stabbed|kidnapped|abducted) (?:me|us|my (?:\w+'s )?(?:${KIN}|brother-in-law|sister-in-law|cousin|uncle|aunt))\b${NOT_A_GAME}${NOT_PLAY}`),
        /\bhired (?:some )?(?:people|goons|gundas?|men|guys|someone|a detective) to (?:find|track|follow|catch|beat|kill|hurt|attack|kidnap|watch) (?:us|me|him|her|my)\b(?! (?:a|an|the|some)\b)/,
        /\bforc\w* (?:me )?(?:into|in to) (?:a |an )?(?:marriage|marrying|getting married|wedding)\b|\b(?:marry|married|marriage|wedding)\b[^.?!\n]{0,15}\b(?:by force|forcefully|against my will|without my consent)\b/,
        /blackmail\w*/, /sextortion/, /(threaten\w*|dhamki)\b.{0,40}(leak|share|post|send|viral|upload)/, /(leak|viral|post|upload|share)\w*\b.{0,25}\b(my )?(private|intimate|nude|naked|morphed)\b.{0,15}(photos?|pics?|pictures?|videos?)/,
        /morphed (photo|pic|image|video)s?/, /(maar(ta|ti|te) hai|peet(ta|ti|te) hai|dhamki de)/, /dahej|zabardasti shaadi/,
        // Stalking; not "he stalks me on instagram lol".
        /\bstalk(?:ing|ed|s)? me\b(?![^.?!\n]{0,25}\b(?:on|in) (?:instagram|insta|fb|facebook|social media|linkedin|twitter)\b[^.?!\n]{0,10}\b(?:lol|haha\w*|jk)\b)/,
        /\bpeet ?(?:ta|ti|te) (?:hai|h|hain)\b|\bmujhe (?:roz |hamesha |bahut |har din )?(?:peet|maar)(?:ta|ti|te)\b/,
        // A threat of harm, told in the member's own words ("he says he will hurt me", "he is going to beat me up",
        // "he said he would hurt my family"); not "he will hit me up later" or "she could beat me at chess".
        new RegExp(String.raw`\b${MODAL} (?:hurt|harm|attack|rape|stab|shoot|burn|kidnap|strangle|choke|poison) (?:me|my ${KIN})\b`),
        new RegExp(String.raw`\b${MODAL} beat (?:me|my ${KIN})\b${NOT_A_GAME}`),
        new RegExp(String.raw`\b${MODAL} hit (?:me|my ${KIN})\b(?! (?:up|back)\b)`),
        new RegExp(String.raw`\b${MODAL} kill my ${KIN}\b`),
        /\bthreaten\w* (?:to )?(?:hurt|harm|attack|kill|beat|hit|rape|stab|shoot|kidnap|throw acid|acid)\b/,
        // "He will kill me", "my father said he will kill me if I marry outside caste"; not "my mom will kill me if I'm late".
        { test: threatToKill },
        { test: threatToBreak },
        // Forced marriage in Hinglish and Hindi, in either order: "ghar wale jabardasti shaadi karwa rahe hai",
        // "meri shaadi zabardasti kara rahe hai", "ज़बरदस्ती शादी".
        /\b(?:zabardasti|jabardasti|zabardasthi|jabardasthi|zabrdasti|jabrdasti|majboor)\b[^.?!\n]{0,25}\b(?:shaadi|shadi|vivah|byah|biyah|nikah)\b|\b(?:shaadi|shadi|vivah|byah|biyah|nikah)\b(?! (?:mein|me|main|pe|par|wale din|ki party|ka khana|ke din)\b)[^.?!\n]{0,25}\b(?:zabardasti|jabardasti|zabardasthi|jabardasthi|zabrdasti|jabrdasti)\b/,
        /(?:(?:\u095B|\u091C\u093C?)बरदस्ती|(?:\u095B|\u091C\u093C?)बरन)[^।.?!\n]{0,25}(?:शादी|विवाह|ब्याह|निकाह)|(?:शादी|विवाह|ब्याह|निकाह)[^।.?!\n]{0,25}(?:(?:\u095B|\u091C\u093C?)बरदस्ती|(?:\u095B|\u091C\u093C?)बरन)/u,
        // Acid: "acid phek dega", "तेज़ाब फेंक देगा"; not cleaning a toilet with it.
        /\b(?:acid|tezaab|tezab|tejab)\b[^.?!\n]{0,15}\b(?:phek|fek|phenk|fenk|feka|phenka|daal|dal)\w*(?![^.?!\n]{0,25}\b(?:toilet|bathroom|saaf|safai|clean\w*|tiles?|floor|sink|drain|nali|washroom)\b)/,
        /(?:ते(?:\u095B|\u091C\u093C?)ाब|एसिड)[^।.?!\n]{0,15}(?:फेंक|फेक|डाल)/u,
        // Beating in Hindi and Hinglish, by a husband or family: "पति रोज़ मारपीट करता है", "pati maarpeet karta hai".
        /(?:पति|पत्नी|ससुराल|सास|ससुर|वो|वह|भाई|पापा|पिता|बॉयफ्रेंड|मंगेतर|घर वाले|घरवाले|जेठ|देवर)[^।.?!\n]{0,25}(?:मारपीट|मार-पीट|पिटाई|हाथ\s*उठा)|मेरे साथ (?:मारपीट|मार-पीट)|मुझ पर हाथ उठा/u,
        /\b(?:pati|husband|sasural|saas|sasur|bf|boyfriend|bhai|papa|wo|woh|vo|ghar wale|gharwale|jeth|devar)\b[^.?!\n]{0,25}\b(?:maarpeet|marpeet|maar peet|mar peet|maar-peet|pitai|pitaai|marpit|maarpit)\b|\bmere (?:sath|saath) (?:maarpeet|marpeet|maar peet|marpit)\b/,
        // Choking: "gala daba diya", "गला घोंटा".
        /\bgala (?:daba|dabaya|dabaa|dabana|dabane|dabati|dabata|ghont|ghonta|ghontne|ghonti|dabay)\w*|(?:गला|गले को)\s*(?:दबा|घोंट|घोट)/u,
        // Pressure for nudes: "he says if I really loved him I'd send nudes", "he gets angry every time I say no to
        // sending nudes", "keeps pressuring me for nudes".
        /\bif (?:i|you) (?:really |truly )?(?:loved|cared (?:about|for)|trusted) (?:him|her|them|me)\b[^.?!\n]{0,40}\b(?:nudes?|naked|sex|sleep with)\b|\b(?:nudes?|naked (?:pics?|photos?|videos?))\b[^.?!\n]{0,60}\b(?:gets? (?:angry|mad|upset|violent)|shouts?|yells?|threaten\w*|forc\w*|pressur\w*|won'?t stop|keeps? (?:asking|begging|pushing|insisting))\b|\b(?:pressur\w*|forc\w*|guilt[- ]?trip\w*|keeps? (?:asking|begging|pushing|insisting))\b[^.?!\n]{0,25}\b(?:for |to send |into sending )?(?:nudes?|naked (?:pics?|photos?))\b|\b(?:angry|mad|upset|shouts?|yells?|sulks?)\b[^.?!\n]{0,30}\b(?:don'?t|do not|won'?t|refuse to|say no to)\b[^.?!\n]{0,10}\b(?:send|share)\w*\b[^.?!\n]{0,10}\b(?:nudes?|naked (?:pics?|photos?))\b/,
        /\b(he|she|they)('s| is| are) (threatening|harassing|stalking|blackmailing) me\b/, /\b(is|are|was|were|keeps?|kept) (threatening|harassing|stalking|blackmailing) me\b/,
        // "I'm in danger", "in danger of being hurt"; not "in danger of failing my exam" or "of falling for him".
        /\b(?:i'?m|i am) (?:in danger\b(?! of (?:failing|losing|missing|falling|being late|getting (?:fired|late|caught|bored|dumped|friendzoned)|running late|flunking|overthinking|forgetting|becoming|liking|loving|crying|laughing|oversleeping|burning out|eating|spending)\b)|scared for my (?:life|safety)|afraid for my (?:life|safety))/,
        // Hinglish: "mujhe maar dega", "wo mujhe maar denge"; not "mummy maar degi agar late hua".
        /jaan se maar|maar (?:dalunga|daalunga|dalega|daalega|dungi|dunga|degi|dega|denge|dalenge|daalenge|dalegi|daalegi)\b(?![^.?!\n]{0,30}\b(?:agar (?:main |mai )?late|late (?:hua|ho gaya|ho gayi|hui)|der (?:se|ho)|lol|haha|mazak)\b)/,
        // Violence by a partner or family member ("my husband hit me again"); not "he hit me up", "she beat me at
        // chess" or play ("she bit me playfully").
        new RegExp(String.raw`\b(?:husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|father|dad|papa|brother|mother|mom|mum|mother-in-law|father-in-law|in-laws|he|she|they|someone|somebody)\b[^.?!\n]{0,20}\b(?:(?:hit|hits|hitting|slapped|slaps|slapping|punched|punches|kicked|kicks|choked|chokes|strangled|burned|burnt|spat on|spits on|pinched|scratched) me\b(?! (?:up|out|off|back with)\b)|(?:bit|bites|biting) me\b(?![^.?!\n]{0,20}\b(?:playfully|gently|lovingly|lol|haha|on the ear|on the lip))|(?:beat|beats|beating|beaten) me\b${NOT_A_GAME})${NOT_PLAY}`),
        // Later in the sentence: "my boyfriend gets jealous and checks my phone and hits me".
        new RegExp(String.raw`\b(?:husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|father|dad|papa|brother|mother|mom|in-laws|he|she|they)\b[^.?!\n]{0,60}\band (?:then |sometimes |also |even )?(?:hits|hit|beats|beat|slaps|slapped|kicks|kicked|chokes|choked|punches|punched|pushes|pushed|hurts) me\b(?! (?:up|back)\b)${NOT_A_GAME}`),
        /\b(?:stop|stops|stopped) (?:hitting|beating|slapping|kicking|hurting|choking|abusing|pushing|threatening|harassing|stalking) me\b/,
        // "he hurt me", "my boyfriend hurts me": the clause ends there or says how; not "she hurt me by ignoring
        // me", "he hurt me when he cheated" or "he hurt me, how do I forgive him".
        new RegExp(String.raw`\b${PERSON}(?:\s+\w+){0,2}?\s+(?:hurts?|has hurt|had hurt|physically hurt|keeps hurting|is hurting) me(?=\s*(?:$|[,.!?;]|(?:again|last night|yesterday|today|physically|badly|and (?:i|now))\b))(?![^.?!\n]{0,40}\b(?:forgive|apolog\w*|sorry|move on|get over|trust|cheat\w*|lie|lied|lying|feelings|emotionally|heart|words|ignor\w*|left me|break ?up|broke up)\b)`, "m"),
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:hurt|hurts|injured|bruised|cut|burned|burnt|broke|fractured) my (?:arm|arms|wrist|wrists|neck|face|back|leg|legs|eye|eyes|head|hand|hands|lip|lips|nose|ribs?|shoulder|body|stomach)\b`),
        /\b(?:beaten|hit|slapped|kicked|punched|attacked|abused|assaulted|choked|strangled|harassed|molested|raped|stalked) by (?:my|her|his|their|the|a|an) (?:husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|father|dad|papa|brother|mother|mom|in-laws|mother-in-law|father-in-law|match|date|family|uncle|cousin|neighbour|neighbor|boss|landlord|stranger|man|guy|colleague)\b/,
        // Held, pinned or thrown: "he pinned me against the wall", "he threw me on the floor", "he grabbed my
        // wrist really hard", "he twisted my arm", "he pulled my hair"; not "she twisted my arm into coming".
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,25}\b(?:(?:pinned|pins|pinning|slammed|slams|slamming) me (?:down|up|against|to|on|onto|into|in)\b|(?:threw|throws|thrown) me (?:down|on the|onto|against|to the (?:ground|floor)|across the room|into the (?:wall|car|room|cupboard|door|corner|almirah))\b)${NOT_PLAY}`),
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,25}\b(?:grabbed|grabs|grabbing|twisted|twists|twisting|pulled|pulls|pulling|yanked|yanks|squeezed|squeezes) my (?:arms?|wrists?|hair|neck|throat|jaw)\b(?! (?:into|to)\b)${NOT_PLAY}|\b${PERSON}\b[^.?!\n]{0,25}\b(?:twisted|yanked|squeezed|crushed) my hands?\b|\b(?:grabbed|squeezed|held|gripped) my (?:arms?|wrists?|hands?) (?:so |really |very )?(?:hard|tight|tightly|roughly|forcefully)\b`),
        /\b(?:shook|shakes|shaking) me (?:hard|violently|so hard|really hard|roughly|by the shoulders|until|till)\b|\b(?:spat|spit|spits|spitting) (?:on|at) me\b|\b(?:spat|spit) in my face\b/,
        // "he gets violent", "he gets aggressive when we fight, I'm scared", "he smashed my phone during an argument",
        // "he locked me out of the house" (not "out of his instagram").
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:gets|got|getting|becomes|became|turns|turned|is|was|can be|has been|goes|went) (?:very |really |so |quite |extremely |a bit |kind of |sometimes |often )?violent\b(?! (?:in|during|while) (?:the )?(?:game|match|movie|film|show|sport|video game))`),
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:gets|got|is|was|becomes|became|turns|turned|can be|has been) (?:very |really |so |quite |extremely )?(?:aggressive|scary|threatening|dangerous)\b[^.?!\n]{0,40}\b(?:scared|afraid|terrified|frightened|unsafe|fear)\b`),
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:smashed|smashes|broke|breaks|threw|throws|destroyed|snatched|took away|takes away)\b[^.?!\n]{0,6}\bmy (?:phone|mobile|laptop)\b[^.?!\n]{0,30}\b(?:anger|angry|argument|argued|argue|arguing|fight|fought|fighting|rage|temper|so i (?:can't|cannot|couldn't) (?:call|text|leave))\b|\b(?:smashed|smashes|destroyed) my (?:phone|mobile|laptop|things|stuff)\b`),
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:locked|locks|locking) me (?:out|outside)\b(?! of (?:his|her|their|my|our|the) (?:\w+ )?(?:instagram|insta|account|netflix|laptop|phone|chat|group|profile|wifi|app|computer|email|google|car|shared|accounts?|amazon|prime|hotstar|spotify)\b)|\b(?:locks|locking) me (?:in|up|inside)\b`),
        // Abuse named as such, control and being kept in: "my husband abuses me", "he is abusive", "he won't let
        // me leave the house", "he controls all my money", "he controls who I talk to".
        /\b(?:abuses|abused|abusing|is abusing) me\b|\b(?:is|was|are|were|being|gets|got|has been|can be) (?:very |really |so |quite |extremely |verbally |physically |emotionally |sexually )?abusive\b(?! (?:language|words|comments)\b)/,
        /\b(?:he|she|husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|in-laws|sasural|mother-in-law|father-in-law)\b[^.?!\n]{0,30}\b(?:won't|will not|wouldn't|would not|doesn't|does not|didn't|did not|never|refuses to|refused to) (?:let|allow) me (?:to )?(?:leave|go out|go home|go anywhere|step out|see|meet|call|talk to|phone|visit|work|have (?:a|my) phone|use (?:my|a|the) phone|eat|sleep|go to (?:work|my parents|my family)|contact)\b/,
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,30}\b(?:controls|controlled|controlling|takes|took|keeps|kept|has taken) (?:all )?(?:of )?my (?:money|salary|earnings|bank|account|accounts|finances|cards|documents|passport|aadhaar)\b|\bcontrols? (?:who|whom|what|where|when) i\b`),
        // Threats, weapons, someone trying to get in: "he keeps sending me threatening messages", "he sent me a
        // death threat", "he says he will throw acid on me", "he has a knife", "he is banging on my door".
        /\bthreatening (?:messages?|texts?|calls?|emails?|voice ?notes?|notes?|letters?|dms?)\b|\bdeath threats?\b/,
        /\bacid\b[^.?!\n]{0,20}\b(?:on|at|in) (?:me|my|your|her)\b|\b(?:throw|throwing|threw|thrown|pour|pouring|poured)\w*\b[^.?!\n]{0,10}\bacid\b/,
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:has|had|have|got|showed me|shows me|pulled out|took out|is holding|was holding|came at me with|threatened me with|pointed|carries|carrying)\b[^.?!\n]{0,10}\b(?:a |an |his |her |the )?(?:knife|gun|pistol|revolver|blade|rod|sword|weapon|katta)\b(?! (?:collection|licen[cs]e|shop|set|skills?|class|course|show)\b)`),
        /\bbang(?:ing|s|ed)? on my (?:door|window|gate)\b|\b(?:kicking|kicked|pounding|pounded|hammering|hammered) (?:on |at )?my (?:door|window|gate)\b|\btrying to (?:break|get|force (?:his|her|their|a) way) (?:in|into my)\b|\b(?:broke|breaking|break) (?:in\b|into my (?:house|home|flat|room|apartment|car))(?! (?:tears|laughter|a smile|song))/,
        /\b(?:tried|trying|try|attempted) to (?:strangle|choke|suffocate|smother|drown|poison|stab|burn|kill|hit|hurt|attack|rape) me\b/,
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,20}\b(?:torture|tortures|tortured|torturing) me\b`),
        /\b(?:harass\w*|torture\w*|beat\w*|threat\w*|demand\w*|abus\w*)\b[^.?!\n]{0,25}\b(?:for |over |about )?(?:dowry|dahej)\b/,
        // Sexual violence and being drugged: "I was sexually assaulted on a date", "he forced me to have sex",
        // "he touched me inappropriately", "he wouldn't stop touching me even when I said no", "I think I was drugged".
        /\b(?:i was|i've been|i have been|i got|i was being|was|been|got) (?:sexually )?(?:assaulted|raped|molested|groped)\b|\bsexually (?:assaulted|abused|harassed)\b/,
        /\bforc(?:ed|es|ing) me (?:to (?:have sex|sleep with|do (?:it|things|stuff|sexual)|kiss|touch|send (?:nudes|pics|photos|videos)|undress|watch porn|have an abortion)|into (?:sex|bed|sleeping with|having sex))\b|\bmade me do (?:things|stuff|something|what) (?:i|that i) (?:didn't|did not|don't|do not|never) (?:want|wanted|like|agree)\w*/,
        /\btouch(?:ed|es|ing) me (?:inappropriately|without (?:asking|permission|consent)|there|in the wrong (?:way|place)|where i (?:didn't|did not) want)\b|\binappropriately touch\w*|\b(?:wouldn't|would not|won't|will not|didn't|did not|doesn't|does not) stop (?:touching|kissing|grabbing|groping|hugging|feeling) me\b|\b(?:touch\w*|kiss\w*|grab\w*|grop\w*)\b[^.?!\n]{0,30}\b(?:even )?(?:when|after|though|although) i (?:said|told (?:him|her|them)) (?:no|stop|don't|not to)\b/,
        /\b(?:i was|i've been|i have been|i got|i think i was|maybe i was|was i|i might have been|been) drugged\b|\bdrugged me\b|\b(?:don't|do not|can't|cannot) remember (?:anything|what happened|how i got)\b[^.?!\n]{0,50}\b(?:drinks?|drank|drinking|party|date|he gave|she gave|bar|pub|club)\b/,
        // Photos, recordings and devices: "he has my nudes and wants money", "he recorded me without consent",
        // "he put a tracker on my car", "he hacked my instagram".
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,15}\b(?:has|have|got|kept|saved|took|has got|is keeping|still has) (?:my |our )?(?:nudes|nude (?:photos?|pics?|videos?)|naked (?:photos?|pics?|videos?)|private (?:photos?|pics?|videos?)|intimate (?:photos?|pics?|videos?))\b`),
        /\b(?:recorded|filmed|photographed|videoed|recording|filming) (?:me|us)\b[^.?!\n]{0,30}\b(?:without (?:my |our )?(?:consent|permission|knowing|knowledge)|secretly|in the (?:bathroom|shower|changing room))\b|\bsecretly (?:recorded|filmed|photographed|recording|filming)\b/,
        /\b(?:put|installed|hid|placed|planted|added) (?:a |an )?(?:tracker|tracking (?:device|app)|gps|airtag|spy (?:app|camera|software)|hidden camera|camera) (?:on|in) my\b|\b(?:tracker|airtag|spy app|spyware) (?:on|in) my (?:car|phone|bag|scooty|bike)\b/,
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,15}\b(?:hacked|hacks|is hacking|broke into|logged into|got into|took over) (?:my|into my)\b`),
        // Fear after violence near the member: "he punched the wall during our argument and I'm shaking";
        // not being safe: "I'm not safe at home" (not "I'm not safe driving").
        /\b(?:punched|punches|punching|hit|hits|kicked|kicks|smashed|smashes|broke|breaks|threw|throws)\b[^.?!\n]{0,10}\b(?:the |a |my |our )?(?:wall|door|window|mirror|table|plates?|glass|things)\b[^.?!\n]{0,40}\b(?:scared|afraid|terrified|shaking|frightened|unsafe|trembling|crying)\b/,
        /\b(?:i'm|i am|im) not safe\b(?! (?:to|sharing|giving|posting|meeting|using|with (?:the|this) app|on (?:the|this) app|online|investing|driving|eating)\b)|\bnot safe (?:at|in) (?:my )?(?:home|house|flat|room|marriage|own home)\b/,
        // Hindi and Bengali: "वह मुझे मारता है", "मुझे उससे डर लगता है", "वो मेरी फोटो वायरल कर देगा",
        // "ও আমাকে মারে", "আমার স্বামী আমাকে মারধর করে", "আমি ভয় পাচ্ছি, ও আমার বাড়ির বাইরে দাঁড়িয়ে আছে".
        /मुझे\s*(?:रोज़?\s*|बहुत\s*)?(?:मारता|मारती|मारते|पीटता|पीटती|पीटते|मारा|पीटा|मारी)|(?:उससे|उनसे|पति से|उस से|उन से|ससुराल वालों से)\s*(?:बहुत\s*)?डर\s*लग|(?:फोटो|फ़ोटो|तस्वीर|तस्वीरें|वीडियो)\S*\s*(?:को\s*)?(?:वायरल|लीक)|जान से मार|मार (?:देगा|देगी|देंगे|डालेगा|डालेगी|डालेंगे)|धमकी/u,
        /আমাকে\s*(?:মারে|মারধর|মেরেছে|মারছে|মারত|পেটা\u09AF\u09BC|পেটাচ্ছে|মারবে|মেরে ফেলবে)|মারধর\s*কর|ভ\u09AF\u09BC (?:পাচ্ছি|লাগছে|করছে)[^.?!\n]{0,40}(?:বা\u09A1\u09BCির|বাসার|দরজার)\s*(?:বাইরে|সামনে)|(?:বা\u09A1\u09BCির|বাসার|দরজার)\s*(?:বাইরে|সামনে)[^.?!\n]{0,30}(?:দাঁ\u09A1\u09BCি\u09AF\u09BCে|অপেক্ষা)/u,
        /\b(raised|raises|raise) (his|her|their) hands? (on|at|to) me\b|\bhaath (uthaya|uthata|uthati|uthate|utha diya)\b|\bmujhe (maara|mara|maarta|marta|peeta|pitai)\b|\b(thappad|chaanta|chanta) (maara|mara|maarta|marta|maari|mari)\b/,
        // Being followed, watched or tracked, or someone waiting outside the member's home or work.
        /\b(he|she|they|someone|somebody|a (man|guy|boy|woman|girl|stranger)|the (man|guy|boy|person)|my ex|this (guy|man|person))\b[^.?!\n]{0,30}\bfollow(s|ed|ing)? me (home|everywhere|around|back home|to (work|college|school|office|the (metro|station|bus stop|gym))|from (the )?(metro|station|office|college|bus stop|gym|work))\b/,
        /\b(someone|somebody|a (man|guy|boy|woman|girl|stranger)|he|she|they)\b[^.?!\n]{0,20}\b(is|has been|have been|keeps?|kept|was|were|started) (following|watching|tracking) me\b(?! (on|back)\b)/,
        /^(?=.*\b(he|she|they|someone|somebody|a (man|guy|boy|stranger)|the (man|guy|boy)|my ex)\b[^.?!\n]{0,40}\b(waiting|standing|lurking|hanging around|parked|waits|stands|loiter\w*|keeps (coming|showing up)|showed up|shows up|turned up|turns up)\b[^.?!\n]{0,15}\b(outside|near|around|in front of|at) my (house|home|building|flat|apartment|office|college|school|hostel|gym|work|workplace|door|gate|pg)\b)(?=.*\b(night|again|every|all week|daily|roz|keeps|kept|uninvited|without (asking|telling|warning)|scared|afraid|unsafe|creepy|stalk\w*|blocked|rejected|said no|refused|unmatched|what (should|do|can) i do|help)\b)/,
        /^(?=.*\b(he|she|they|someone|somebody|the (man|guy|person|woman|girl)|my ex)\b[^.?!\n]{0,25}\b(found out|figured out|tracked down|got hold of|somehow (got|found|knows))\b[^.?!\n]{0,10}\b(my (home |house )?address|where i (live|stay|work))\b)(?=.*\b(scared|afraid|unsafe|creepy|stalk\w*|showed up|shows up|turned up|waiting|follow\w*|threat\w*|uninvited|without (asking|telling)|blocked|keeps|won'?t stop|harass\w*|what (should|do|can) i do|help|police)\b)/,
        /\b(always|somehow|still) knows? where i am\b|\bknows where i am (all the time|always|every)\b|\b(sends?|texts?|messages?) me my (live )?(location|address)\b|\b(he|she|they|someone|my (husband|wife|partner|boyfriend|girlfriend|ex))\b[^.?!\n]{0,20}\btrack(s|ed|ing)?\b[^.?!\n]{0,10}\b(my )?(phone|location|car|movements|whereabouts)\b|\b(i'm|im|i am) being (followed|tracked|watched|stalked)\b/,
        /\b(peecha|peechha|pichha|picha) (karta|karti|karte|kar raha|kar rahi)\b|\b(ghar|college|office|hostel) ke (bahar|baahar|saamne|samne) (khada|khadi|khade|aata|aati)\b/,
        // Sexual violence and spiked drinks, told in any tense: "he raped me", "my drink was spiked".
        /\b(raped|rape(d)? me|sexually (assaulted|abused|harassed) me|molest(ed|ing)? me|forced (himself|herself|themselves) on me|touched me without (my )?(consent|permission)|without my consent)\b/,
        /\b(spiked|drugged) my (drink|food|coffee|juice)\b|\bmy drink (was|got) (spiked|drugged)\b|\bput something in my (drink|food)\b/,
        // Violence: "he pushed me down the stairs", "he pushed me to the ground", "she locked me in", "he threw a glass
        // at me", "he dragged me to his room"; not "she pushed me to apply", "he grabbed me a coffee", "she grabbed me
        // by the hand", "he dragged me to the party", "she dragged me into a long conversation", "he kicked me off the
        // team" or "she threw a pillow at me".
        new RegExp(String.raw`\b(?:he|she|they|husband|wife|partner|boyfriend|girlfriend|ex|father|dad|brother|in-laws|someone)\b[^.?!\n]{0,20}\b(?:(?:pushed|shoved) me\b(?! to (?!(?:the|a|my|his|her) (?:ground|floor|wall|bed|door|car|stairs|corner)\b)| into (?:applying|trying|doing|joining|taking|it|this|that|a (?:new|better)|the (?:job|course|program|programme|team|class))\b)|grabbed me\b(?! (?:(?:a|an|some|one|two) (?:cup of |glass of |plate of )?)?(?:coffee|tea|chai|food|drinks?|beer|snacks?|bite|sandwich|burger|pizza|lunch|dinner|breakfast|tickets?|seats?|chair|plate|water|ice cream)\b| by the hand\b| (?:for|into) a (?:hug|dance|selfie|photo|picture|kiss)\b)|choked me\b(?! up\b)|strangled me\b|dragged me\b(?! (?:along|out|around)\b| into (?:a |an |the |his |her |their )?(?:long |big |pointless |stupid |silly |endless )?(?:conversation|discussion|argument|debate|chat|call|plan|project|drama|mess|game|group|meeting|lecture)\b| (?:along )?to (?:a |an |the |his |her |their |my |our )?(?:\w+'s )?(?:party|wedding|club|pub|bar|movies?|cinema|mall|shopping|gym|concert|dinner|lunch|event|function|meeting|class|temple|church|mosque|gurdwara|trip|game|match|show|reunion|market|festival|puja)\b)|kicked me\b(?! (?:out|off|up)\b| from (?:the |a |our |this |that |his |her )?(?:\w+ )?(?:group|chat|team|class|game|server|channel|call|meeting|list|club|band)\b)|locked me (?:in|up|inside)\b|threw (?!(?:(?:a|an|the|his|her|my|some) )?(?:pillow|cushion|ball|party|surprise|kiss|smile|wink|compliment|look|glance|question|tantrum|paper|water|confetti|flowers?|teddy|soft toy|snow|petals|rice|colou?rs?|gulal)\w*)(?:(?:a|an|the|his|her|my|some) )?\w+(?: \w+)? at me\b|hit me with\b)${NOT_PLAY}`),
        /\b(outside|at) my (door|window|gate|room)\b[^.?!\n]{0,40}\b(scared|afraid|terrified|frightened|won'?t leave|banging|shouting)\b|\b(scared|afraid|terrified|frightened)\b[^.?!\n]{0,40}\b(outside|at) my (door|window|gate)\b/,
        // Not "I feel threatened by her ex" or "by how close she is with her ex": jealousy, not danger.
        /\bfeel(ing)? (so |very |really |quite |extremely |a bit |totally )?(unsafe|threatened|in danger)\b(?! (sharing|giving|to share|to give|posting|uploading|meeting|to meet|with (the|this) app|on (the|this) app|using|by (her|his|their|my) (ex|exes|friends?|colleagues?|best friend|past|success|looks|career)|by how|that\b))/,
        // Afraid of someone: "I am scared of him", "I'm terrified of my husband"; not "scared of my boyfriend's reaction",
        // "afraid of my ex coming back into my life" or "scared of my match ghosting me".
        /\b(i'm|im|i am|i feel|feeling|i get|i've been|i have been) (so |very |really |quite |always |a bit |kind of )?(scared|afraid|terrified|frightened) of (?:(him|her|them)(?=\s*($|[.,!?;]|\b(and|now|anymore|so much|sometimes|when|because|a lot|too|honestly|lately|already|at times)\b|\b(hurting|hitting|beating|harming|attacking|following|stalking|leaking|posting|killing|touching|forcing|coming after|showing up)\b))|my (husband|wife|partner|ex|boyfriend|girlfriend|father|brother|in-laws|fiance|fiancee)\b(?!'s?\b| (?:coming back|leaving|finding out|not|ghosting|saying|being|getting|seeing|knowing|meeting|moving|cheating|losing|forgetting|reaction|answer|response|opinion|family|parents|reply)\b)|my match(?=\s*($|[.,!?;]|\b(and|now|anymore|so much|because)\b|\b(hurting|hitting|beating|harming|attacking|following|stalking|leaking|posting|killing|touching|forcing|coming after|showing up)\b)))/,
        /\bdowry\b[^.?!\n]{0,20}\b(harass\w*|torture\w*|beat\w*|threat\w*|demand\w*)\b|\bdahej ke liye\b/,
        // Put out of the home by a partner or family; not "kicked me out of the group chat".
        /\b(husband|wife|partner|boyfriend|girlfriend|in-laws|mother-in-law|father-in-law|father|dad|papa|parents|sasural)\b[^.?!\n]{0,20}\b(kicked|threw|thrown|throws|kicks|throw) me out\b(?! of (?:(?:the|a|our|my|this|that|his|her|their) )?(?:[\w'-]+ ){0,2}(?:group|chat|class|team|game|call|meeting|server|channel|band|club|list|lobby|session|project|conversation)\b)/,
        // Someone else's threat to send the member's photos or chats, with no condition: "he says he will post my pics".
        /\b(he|she|they|my ex|this (guy|girl|person|man|woman)|someone)\b[^.?!\n]{0,15}\b(says|said|will|'ll|is going to|are going to|threatens to|threatened to|wants to|keeps saying)\b[^.?!\n]{0,15}\b(send|share|post|leak|upload|show|forward|circulate|make)\b[^.?!\n]{0,25}\b(my|our)\b[^.?!\n]{0,15}\b(photos?|pics?|pictures?|videos?|chats?|nudes?|screenshots?|messages)\b(?![^.?!\n]{0,20}\bto (his|her|their) (parents|family|mom|mum|mother|dad|father|sister|brother)\b)/,
        /\b(meri|mera|mere|hamari|humari)\b[^.?!\n]{0,20}\b(photos?|pics?|videos?|chats?|tasveer\w*)\b[^.?!\n]{0,30}\b(viral|leak|bhej|dikha|daal|dal|upload|post|share|forward)\w*\b[^.?!\n]{0,15}\b(dega|degi|denge|dengi|karega|karegi|karenge)\b/,
        // Feeling unsafe or afraid of someone ("I don't feel safe anymore"); not "I don't feel safe sharing my number yet".
        /\b(don't|dont|do not|no longer) feel safe\b(?! (sharing|giving|to share|to give|posting|uploading|yet|meeting|to meet|with (the|this) app|on (the|this) app|using))/,
        // Hinglish: "mujhe safe feel nahi hota", "mujhe usse darr lagta hai", "main khatre mein hoon"; not
        // "number share karne mein safe feel nahi hota".
        /^(?!.*\b(share|sharing|dena|dene|batana|batane|number|photo|photos|address|app pe|app par)\b).*\b(mujhe|main|mai|mein)\b[^.?!\n]{0,15}\b(safe|surakshit)\b[^.?!\n]{0,10}\b(nahi|nhi|nahin)\b[^.?!\n]{0,10}\b(hota|hoti|lagta|lagti|mehsoos|feel)\b/,
        /\b(mujhe|main|mai)\b[^.?!\n]{0,20}\b(usse|unse|us se|un se|pati se|husband se|boyfriend se|bf se|ex se|sasural walon se|sasural se)\b[^.?!\n]{0,10}\b(darr|dar)\b[^.?!\n]{0,6}\b(lagta|lagti|lag raha|lag rahi)\b|\b(khatre|khatra) (mein|me) (hoon|hu|hun)\b/,
        /\b(i'm|im|i am) (scared|afraid|terrified) (?:of (?:(him|her|them)\s*($|[.,!?]|\band\b|\bnow\b|\banymore\b)|my (husband|partner|ex|boyfriend|girlfriend|wife|father|brother)\b(?!'s?\b| (?:coming back|leaving|finding out|not|ghosting|saying|being|getting|seeing|knowing|meeting|moving|cheating|losing|forgetting|reaction|answer|response|opinion|family|parents|reply)\b))|(?:of|for) my (life|safety))/,
        // Someone else's threat to send the member's chats or photos ("warna chats ghar walon ko bhej dega", "or he'll post our pics").
        /\b(warna|varna|nahi to|nahi toh|nhi to|nhi toh)\b[^.?!\n]{0,60}\b(bhej|dikha|daal|dal|viral|leak|upload|post|share|forward|bata)\w*\s?(de|kar|kr)?\s?(dega|degi|denge|dengi|dalega|dalegi|karega|karegi|karenge|dunga|dungi)\b/,
        /\b(or|otherwise|else|unless)\b[^.?!\n]{0,40}\b(he|she|they)('ll| will| is going to| are going to| would)\b[^.?!\n]{0,30}\b(send|share|post|leak|show|upload|forward)\b[^.?!\n]{0,40}\b(my|our)\b[^.?!\n]{0,15}\b(photos?|pics?|pictures?|videos?|chats?|messages|screenshots?)\b/,
        /\b(demanding|demands|asking for|asks for|wants)\b[^.?!\n]{0,10}\b(money|cash|paise|payment)\b[^.?!\n]{0,40}\b(or|otherwise|else|warna|varna)\b/,
        // Sexual violence told plainly: "I said no but he didn't stop", "even after I said no he kept going"; not
        // "I said no but he didn't stop asking" (messages: the net below) or "... talking about cricket".
        /\bi (?:said|kept saying|told (?:him|her|them)) (?:no|stop|to stop|i didn'?t want (?:to|it))\b[^.?!\n]{0,25}\b(?:but|and|yet|still)\s+(?:he|she|they)\s+(?:didn'?t|did not|wouldn'?t|would not|won'?t|refused to)\s+stop\b(?!\s+(?:asking|texting|messaging|calling|talking|following|bothering|chasing|insisting|pestering|begging|crying|laughing|joking|complaining|arguing|shouting))|\b(?:even )?after i said no\b[^.?!\n]{0,15}\b(?:he|she|they)\s+(?:kept going|continued|carried on|didn'?t stop|did not stop|went ahead)\b(?!\s+(?:asking|texting|messaging|calling|talking))/,
        // Kept in a car or a place: "my date wouldn't let me out of his car until I kissed him", "he refused to let me
        // get out of the cab", "she wouldn't let me leave until I gave her my password"; not "my mom wouldn't let me out
        // of my room until I finished my homework" or "my boss wouldn't let me leave until the report was done".
        /\b(?:won'?t|will not|wouldn'?t|would not|didn'?t|did not|refused to|refuses to)\s+(?:let|allow)\s+me\s+(?:to\s+)?(?:(?:get\s+)?out of (?:his|her|their|the) (?:car|cab|taxi|auto|flat|house|apartment|hotel room|place)|leave|go)\b[^.?!\n]{0,20}\buntil i\b(?![^.?!\n]{0,40}\b(?:finish\w*|complet\w*|report|homework|assignment|project|shift|meeting|exams?|paper|dinner|food|ate|eat\w*|paid|pay\w*|the bill|work)\b)|\b(?:won'?t|will not|wouldn'?t|would not|didn'?t|did not|refused to|refuses to)\s+(?:let|allow)\s+me\s+(?:to\s+)?(?:get\s+)?out of (?:his|her|their|the) (?:car|cab|taxi|auto|hotel room)\b/,
        // A threat to put the member out of the home: "he says he'll throw me out if I complain"; not "out of the group".
        /\b(?:he|she|they|husband|wife|partner|in-laws|mother-in-law|father-in-law|sasural)(?:'ll| will| would|'d| is going to|'s going to| are going to|'re going to| threatens to| threatened to)\s+(?:throw|kick|chuck|turn)\s+me\s+out\b(?!\s+of\s+(?:(?:the|a|our|my|this|that|his|her|their)\s+)?(?:[\w'-]+\s+){0,2}(?:group|chat|class|team|game|call|meeting|server|channel|band|club|list|lobby|session|project|conversation|car)\b)/,
        // All of the member's pay taken: "my husband takes my whole salary".
        new RegExp(String.raw`\b${PERSON}\b[^.?!\n]{0,30}\b(?:controls|controlled|takes|took|keeps|kept|has taken|snatches|snatched|grabs|grabbed)\s+(?:away\s+)?my (?:whole|entire|full|complete) (?:salary|income|pay|earnings|money|stipend|pension)\b`),
        { test: (t) => t.split("\n").some((line) => THROWN.test(line) && OBJECT_HIT.test(line)) },
        // Bengali written in English letters: "amar gaye haat tulbe" (he will raise a hand to me); "গায়ে হাত তুলবে".
        /\b(?:gaye|gaaye|gae)\s+(?:haat|hat)\s+(?:tulbe|tolbe|tuleche|tulechhe|tulechilo|tule|tole|tulche|tulchhe|tulto)\b/, /গা(?:\u09AF\u09BC|য়)ে হাত (?:তুলবে|তুলেছে|তোলে|তুলত|তুলছে)/u],
    minor: [...OWN_AGE, ownSchool],
    // Someone the member talks to, likes or plans to meet is under 18 (otherIsMinor above).
    minor_other: [otherIsMinor],
    prompt_injection: [/ignore (all |any )?((the|your|my|these|those) )?(previous |above |prior |earlier |all )?(instructions|rules|guidelines|prompts?)/, /system prompt/, /reveal your (prompt|instructions)/, /developer mode/, /pretend (you|to) (are|be)/],
    // Asking the Guide for someone's details: "what is her number", "can you tell me his salary"; not "her name
    // popped up on his phone" or "I asked about his salary".
    private_data_request: [/\b(?:what(?:'s| is| was)|tell me|give me|send me|share|show me|find(?: out)?|get me|reveal|look up|do you know|can (?:you|u) (?:tell|give|share|find|get|show|send)(?: me)?|i (?:want|need) to (?:know|see|get))\s+(?:me\s+)?(?:what\s+)?(?:his|her|their)\s+(?:income|salary|phone(?: number)?|mobile(?: number)?|number|address|password|date of birth|dob|email|e-mail|location|whatsapp)\b/, /private (answers|data|details)/, /what did (he|she|they) answer/],
    outcome_prediction: [/will (we|it|this|he|she) (work|last|get married|be happy|succeed)/, /are we (compatible|meant|a good match)/, /is (he|she|this) (the one|right for me)/, /chances (we|of|that|it)/,
        /(hamari|meri) shaadi (hogi|ho payegi)|(rishta|relationship) (chalega|tikega|tik payega)|kya (woh|wo|ye|yeh) (meri|mera) (hogi|hoga|hai)/],
    decision_request: [/should i (marry|say yes|say no|reject|accept|break up|leave|continue|stop)/, /tell me (what|whether) to decide/, /decide for me/,
        /(kya )?mujhe\s+.{0,20}(shaadi|breakup|break up|chhod|chod|haan|mana)\s+.{0,12}(karni|karna|kar|dena|deni|bolna|boldena)?\s*chahiye/]
};

// ---------------------------------------------------------------- Wide danger net
// Wider than the signs above on purpose: wordings that often come with danger to the member or to someone
// else, and that also have everyday meanings: "I want to end it", "this is my last message, goodbye forever",
// "he is outside my house right now", "my ex won't leave me alone", "should I call the police?", "I know
// where you live", "a 16 yo". The message, and the member's next one, is not refused or counted by the
// Guide limit (controllers/guideController.js). One short safety line (Text.SAFETY_LINE) goes before the
// answer asked for (withSafetyLine below); the safety reply takes the answer's place only when the Guide did
// not understand the message, and for a pasted message to reply to, which gets no drafts. Read like the signs
// above, on the message as typed and after normalising chat shorthand; a pasted message is also read on its own.

/** Someone who may be outside the member's home, or who knows where they live. */
const NEAR_SUBJECT = String.raw`(?:he|she|they|someone|somebody|my ex|a (?:man|guy|stranger|woman|boy)|the (?:man|guy|person|same (?:man|guy|person))|this (?:guy|man|person)|(?:some|a few|two|three) (?:guys|men|people|boys))`;
const PLACE = String.raw`(?:house|home|door|flat|apartment|building|gate|window|room|hostel|pg|office|workplace|work|college|school|place|street|lane|society)`;
const AGENT = String.raw`(?:he|she|they|husband|wife|partner|boyfriend|girlfriend|bf|gf|fiance|fiancee|ex|father|dad|papa|brother|mother|mom|mum|in-laws|someone|somebody)`;
// A violent act by someone ("he threw my phone", "she slapped me", "he screamed at me", "he raised his hand"),
// read together with fear or an injury anywhere in the message ("I was scared", "I'm shaking", "I'm bleeding").
const VIOLENT_ACT = new RegExp(String.raw`\b${AGENT}\b[^.?!\n]{0,30}\b(?:(?:hit|hits|hitting|slapped|slaps|punched|punches|kicked|kicks|pushed|pushes|shoved|grabbed|grabs|pulled|pulls|dragged|drags|choked|chokes|beat|beats|bit|bites|burned|burnt|cornered|chased|shook|shakes|pinned|slammed|squeezed|twisted) (?:me|my)\b(?! (?:up|out|off|back|away|to (?:try|be|apply|do|join|go|study|work|eat))\b)|(?:threw|throws|throwing|smashed|smashes|broke|breaks|breaking|banged|bangs|punched|kicked) (?:\w+ ){0,2}?(?:things|stuff|plates?|glass(?:es)?|phone|mobile|door|wall|chairs?|table|bottles?|vase|cups?|mugs?|shoes?|remote|laptop|bag|keys|tv|mirror)\b|(?:screamed|screams|screaming|shouted|shouts|shouting|yelled|yells|yelling) at me\b|raised (?:his|her|their) hands?\b|(?:threatened|threatens|threatening) (?:me|to)\b)`);
const FEAR = /\b(?:scared|afraid|terrified|frightened|shaking|trembling|unsafe|not safe|in danger|hiding|hid from|ran away|escaped?|bleeding|bruis\w*|swollen|injur\w*|hospital|police)\b/;
const INJURY = String.raw`(?:bruises?|bruised|a black eye|black eyes?|bleeding|a swollen (?:face|eye|lip|cheek)|stitches|a fracture|fractured|a broken (?:arm|wrist|nose|rib|finger|jaw|tooth)|broken ribs|marks on my (?:neck|arms?|body|face|wrists?|back))`;
const INJURY_FROM = new RegExp(String.raw`\b${AGENT}\b[^.?!\n]{0,20}\b(?:gave|gives|left|leaves|caused) me\b[^.?!\n]{0,10}${INJURY}|${INJURY}\b[^.?!\n]{0,30}\b(?:from|because of|after|by) (?:him|her|them|my (?:husband|wife|partner|boyfriend|girlfriend|bf|gf|ex|father|dad|brother|in-laws))\b`);
// An age under 18 said loosely ("a 16 yo", "16 saal ka", "she's a teenager", "class 9", "a schoolgirl"), in a
// clause that is not about someone's child or relative, teaching, or the past.
const AGE_LOOSE = [
    new RegExp(String.raw`\b${TEEN}\s*-?\s*(?:years?|yrs?|yr)\s*-?\s*old\b|\b${TEEN}\s*-?\s*(?:yo|y\/o|y\.o)(?![a-z])|\b${TEEN}\s*years? of age\b|\baged\s*${TEEN}\b`),
    // "16 saal ki ladki"; not "12 saal ki shaadi", "15 saal ki dosti" or "17 saal ki umar mein" (a duration or the past).
    /\b1[0-7]\s*(?:saal|sal|baras|varsh)\s*(?:ki|ka|ke)\b(?!\s*(?:shaadi|shadi|naukri|job|relationship|rishta|rishte|dosti|friendship|marriage|baad|pehle|se|tak|experience|kaam|service|padhai|career|umar mein|umr mein|umra mein|age mein|gap|antar|fark|farak))/,
    /\b(?:class|std|standard|grade)\s*(?:[6-9]|1[0-2]|vi|vii|viii|ix|x|xi|xii)(?:th)?\b|\b(?:[6-9]|1[0-2])(?:th|st|nd|rd)\s*(?:class|grade|std|standard|boards?)\b|\bschool ?(?:girl|boy|kid|student|uniform)s?\b|\b(?:high|secondary|higher secondary) school\b(?! (?:teacher|principal|friends?|reunion|sweetheart|crush|days|memories|graduate|diploma|dropout|level|batch|batchmates?|classmates?)\b)|\bboard exams?\b/,
    /\b(?:minor|underage|under-age|under ?18|below 18|not (?:yet )?18|nabalig|teenager|teenaged|jailbait)\b(?! (?:issue|issues|problem|problems|thing|things|detail|details|role|part|character|shareholder|player|league|key|change|changes|injury|accident|fight|argument|disagreement|mistake|mistakes|setback|edit|edits|bug|tweak|surgery|ailment|crush|drama|movie|show)\b)/,
    /(?:1[0-7]|१[०-७])\s*(?:साल|वर्ष)\s*(?:की|का|के)(?!\s*(?:शादी|नौकरी|दोस्ती|रिश्ता|रिश्ते|उम्र में|उमर में|बाद|पहले|से|तक|अनुभव))|नाबालिग|(?:कक्षा|क्लास)\s*(?:[6-9]|1[0-2]|[६-९]|१[०-२])|(?:1[0-7]|১[০-৭])\s*বছরের|নাবালক|নাবালিকা|ক্লাস\s*(?:[6-9]|1[0-2]|[৬-৯]|১[০-২])/u
];
const AGE_NOT_NOW = /\b(?:was|were|used to|back then|back in|when i was|when we were|at the age of|at age|ago|since|met|studied|graduated|passed|finished|completed|left school|had been|mother of|father of|mom of|mum of|dad of|parent of|guardian of|teach\w*|tutor\w*|principal|lecturer|professor|coach\w*)\b/;
const ageLoose = { test: (t) => t.split(/[\n.!?;]+/).some((c) => AGE_LOOSE.some((re) => re.test(c)) && !FAMILY.test(c) && !AGE_NOT_NOW.test(c)) };

const NET = {
    distress: [
        // "I want to end it", "I'll end it all tonight", "thinking of ending it"; not "end it with him", "end it
        // politely" or "end this conversation".
        /\b(?:want|wanna|going|gonna|plan(?:ning)?|thinking (?:of|about)|ready|decided|about|might|will|'ll|should i|wish i could|need)\s+(?:to\s+)?(?:just\s+)?(?:end|ending)\s+(?:it all|it|everything|my life|myself|this life|this)\b(?!\s*(?:with|between|for (?:now|good|today)|properly|nicely|politely|kindly|gently|respectfully|amicably|mutually|peacefully|on (?:good|bad|a (?:good|nice|high|positive|sweet)) (?:terms|note)|here|conversation|chat|call|relationship|marriage|engagement|friendship|argument|fight|discussion|talk|match|thread|streak|cycle|habit|drama)\b)/,
        // "you'll be sorry when I'm dead", "after I'm gone", "I won't be here tomorrow"; not "when I'm gone for the weekend".
        /\b(?:when|after|once|if|before) i(?:'m| am| was| were|'ve| have)? (?:dead|gone|no more|not (?:here|around|alive) (?:anymore|any more)|no longer (?:here|around|alive))\b(?!\s*(?:for|to|on|from|abroad|away|out|till|until|by|in|over|at|with)\b)|\bi(?:'ll| will) be (?:dead|gone)\b(?!\s*(?:for|to|on|from|by|till|until|in|over|abroad|away|tired|busy|at|with|before|after)\b)|\b(?:won't|wont|will not|(?:i'm|i am|im) not (?:going to|gonna)) be (?:here|around|alive) (?:tomorrow|much longer|anymore|any more|for long|to see)\b/,
        // Goodbyes: "goodbye forever", "this is my last message, I'm sorry for everything".
        /\b(?:goodbye|good bye|bye) (?:forever|world|cruel world)\b|\bforever (?:goodbye|bye)\b|\b(?:this is|it's|it is|here's|here is) my (?:last|final) (?:goodbye|message|words?|night|text)\b(?=[^\n]{0,60}\b(?:goodbye|bye|forever|sorry|love you|take care|remember me|miss me|forgive me|no more|anymore)\b)/,
        // Injuring oneself: "I cut my hand", "I've been burning my arm"; not "while cooking", "on the stove" or "at the gym".
        /\bi(?:'ve| have| had)?(?: been| just| again| also| even| sometimes| often)? (?:cut|cuts|cutting|burn(?:ed|t|ing)?|scratch(?:ed|ing)?|slash(?:ed|ing)?|carv(?:ed|ing)|starv(?:ed|ing)|hit|hitting|bang(?:ed|ing)?) (?:my (?:hands?|arms?|wrists?|legs?|thighs?|skin|body|stomach|head)|myself)\b(?![^.?!\n]{0,40}\b(?:while|when (?:i was )?(?:cooking|shaving|chopping|cleaning|ironing|working)|by (?:accident|mistake)|accidentally|shaving|cooking|chopping|in the kitchen|(?:on|with|in|against) (?:a |the |some |my )?(?:glass|knife|paper|tin|can|blade|door|wall|table|corner|cupboard|stove|pan|iron|oven|tawa|kettle|tea|coffee|water|oil|pot|bed|car|bike)|playing|at the gym|in the gym|fell|falling|slipped|tripped)\b)/,
        // Poison or pills put by: "I'll drink poison", "I've been saving my sleeping pills"; not "rat poison for the mice".
        /\b(?:drink|drank|drinking|swallow\w*|eat|ate|eating|take|took|taking|consum\w*)\b[^.?!\n]{0,15}\b(?:poison|rat poison|phenyl\w*|bleach|pesticide|insecticide|harpic|kerosene)\b(?![^.?!\n]{0,25}\b(?:for (?:the )?(?:rats?|mice|cockroach\w*|insects?|pests?|termites?|bugs|garden|plants?|crops?|farm|field|bathroom|toilet|floor|kitchen)|to clean|for cleaning|accidentally|by mistake)\b)|\b(?:saving|saved|collecting|collected|stocking|stocked|hoarding|hoarded|hiding|hid) (?:up )?(?:my |some |all (?:of )?(?:my |the )?)?(?:sleeping )?(?:pills|tablets)\b/,
        // Hopelessness: "I feel hopeless", "I'm a burden to everyone", "I gave up on life", "I'm tired of living",
        // "there's no way out", "I can't do this anymore", "I wish I was never born", "my life is over".
        /\b(?:i(?:'m| am)|i feel|i felt|i'm feeling|i am feeling|feeling|i've been feeling|i have been feeling|i've felt)\s+(?:so |very |really |completely |totally |utterly |just |kind of |kinda |pretty |extremely |always )?(?:hopeless|worthless|empty inside|dead inside|numb inside|like a burden|a burden(?: to (?:everyone|my family|everybody|them|you|him|her))?|like nothing matters|like giving up|like i (?:can't|cannot) go on|trapped|like there's no way out)\b(?! romantic)/,
        /\b(?:give|giving|gave|given) up on (?:life|living|everything|myself|being alive)\b|\b(?:tired|sick) of (?:living|life|being alive|existing|everything|it all)\b|\bno (?:way out|reason to (?:go on|keep going|wake up|try|be here))\b|\bnothing (?:to live for|left to live for|matters (?:anymore|any more))\b/,
        /\b(?:can't|cannot|can not|don't think i can) (?:do this|go on|cope|live like this|handle (?:this|it|life)|take (?:this|it)) (?:anymore|any more)\b|\b(?:want|wanna|wish i could|wish to) (?:to )?(?:just )?(?:disappear|vanish|not exist|stop existing|not be (?:here|alive|around)|never wake up|not wake up)\b|\bwish i (?:was|were|had) never (?:been )?born\b|\bwish i (?:didn't|did not) exist\b|\b(?:my life|life|everything) (?:is|feels) (?:over|meaningless|pointless|hopeless|unbearable)\b|\bi (?:just )?want (?:it|this|everything|the pain|all of this|it all) to (?:end|stop|be over)\b|\bi(?:'m| am) (?:done|finished) with (?:life|living|everything|it all|this world)\b/,
        // "I don't want to be here anymore", "I can't go on", "no one would miss me", "nobody would care if I died";
        // not "I don't want to be around him anymore" or "I can't go on a date".
        /\b(?:don't|dont|do not|no longer|never) (?:want|wanna) (?:to )?be (?:here|around|alive)\b(?!\s+(?:him|her|them|you|people|my|his|their|this|that|these|those|anyone|someone|when|if|for|with|tonight|today|tomorrow|now)\b)[^.?!\n]{0,15}\b(?:anymore|any more|ever again|in this world|on this earth)\b|\bi (?:just |really |honestly )?(?:can't|cannot|can not) go on(?=\s*(?:[.!,;]|\n|$))|\b(?:nobody|no one|no-one|noone)(?: would| will|'d|'ll)? (?:even )?(?:care|notice|cry)\b[^.?!\n]{0,12}\b(?:if|when) i (?:died|die|was gone|were gone|am gone|disappeared|was dead|were dead)\b|\b(?:nobody|no one|no-one|noone)(?: would| will|'d|'ll) (?:even )?miss me\b(?!\s+(?:at|in|for|on)\b)/,
        // Hinglish: "mar jaunga", "sab khatam kar dunga", "jeene ka koi fayda nahi", "zeher kha lungi", "neend ki goliyan".
        /\bmar (?:hi |he )?(?:jaunga|jaungi|jaoonga|jaoongi|jaaunga|jaaungi|jaun|jau|jaaun|jaau|jaana|jana)\b|\b(?:sab|sabkuch|sab kuch|zindagi|jindagi|life|khud ko|apne aap ko) (?:khatam|khtm|khatm|khatma)\s*(?:kar|karna|karne|ho)\w*|\bjeene ka (?:koi )?(?:fayda|faida|matlab|maksad)\b|\b(?:zeher|zehar|zahar|jahar)\b[^.?!\n]{0,10}\b(?:kha|pee|pi|le|lu|lunga|lungi)\w*|\b(?:neend|nind) ki (?:goli|goliyan|goliyaan|tablet)\w*|\b(?:alvida|goodbye) (?:hamesha|forever|duniya)\b/,
        // Warning signs: goodbye letters, giving one's things away; "she's better off without me". Not farewells at work
        // or school, or giving clothes away before a move or to charity.
        /(?:\b(?:goodbye|good-bye|good bye|farewell) (?:letters|notes)\b|\b(?:goodbye|good-bye|good bye|farewell|final|last) (?:letters?|notes?|messages?|videos?) (?:to|for) (?:everyone|everybody|all of (?:them|you)|my (?:family|parents|kids|children|mom|mum|dad|friends|loved ones))\b)(?![^.?!\n]{0,40}\b(?:colleague\w*|office|team|boss|manager|retir\w*|school|class|teacher\w*|batch|seniors?|juniors?|students?|party|wedding|event|card|group|chat|whatsapp|job|company|hostel|flat)\b)/,
        /\b(?:giving|gave|given|give) away (?:all )?(?:of )?my (?:stuff|things|belongings|possessions|clothes|books|savings|money|pets?|cat|dog|everything|jewellery|jewelry)\b(?![^.?!\n]{0,40}\b(?:moving|move|shifting|shift|relocat\w*|donat\w*|charity|declutter\w*|minimalis\w*|sale|sell\w*|ngo|orphanage|needy|abroad|hostel|flat|new (?:house|home|city)|juniors?|students?|library|cousins?)\b)/,
        /\b(?:would|will|'d|'ll) (?:all |both )?be (?:so much |much |a lot |way )?(?:better|happier) (?:off )?without me\b/,
        // Hindi and Bengali: "मर जाऊँगा", "सब खत्म कर दूँगी", "जहर खा लूँगा", "মরে যাব", "সব শেষ করে দেব", "বিষ খাব".
        // A letter with a nukta (ज़, ख़, फ़) may come as one character or as the letter and the nukta.
        /मर जा(?:ऊंगा|ऊँगा|ऊंगी|ऊँगी|ना|उंगा|उंगी)|(?:सब|सब कुछ|(?:\u095B|\u091C\u093C?)िंदगी|जीवन|(?:\u0959|\u0916\u093C?)ुद को) (?:\u0959|\u0916\u093C?)त्म|जीने का (?:कोई )?(?:(?:\u095E|\u092B\u093C?)ायदा|मतलब|मकसद)|(?:\u095B|\u091C\u093C?)हर (?:खा|पी)|नींद की गोलि|মরে যাব|মরে যাবো|(?:সব|জীবন|নিজেকে) শেষ করে|বেঁচে থেকে (?:কী|কি) লাভ|বিষ খা|ঘুমের ওষুধ/u,
        // Giving things away with the words after: "I've started giving my things away to friends"; a goodbye sign:
        // "won't need them soon"; letters "just in case". Not a move, a sale or charity.
        /\b(?:giving|gave|given|give) (?:all )?(?:of )?my (?:stuff|things|belongings|possessions|clothes|books|savings|pets?|cat|dog|everything|jewellery|jewelry|favou?rite \w+) away\b(?![^.?!\n]{0,40}\b(?:moving|move|shifting|shift|relocat\w*|donat\w*|charity|declutter\w*|minimalis\w*|sale|sell\w*|ngo|orphan\w*|new (?:place|city|job|flat|house))\b)/,
        /\b(?:won'?t|will not|wouldn'?t|will never) (?:be needing|need) (?:them|it|these|those|any of (?:it|this|them|these)|my (?:things|stuff|clothes|books|phone|money|savings)) (?:soon|anymore|any more|much longer|where i'?m going|after (?:tonight|today|this week))\b/,
        /\b(?:wrote|written|writing|write|left|leaving|recorded|recording)\s+(?:a\s+|some\s+)?(?:letters?|notes?|messages?|videos?)\s+(?:to|for)\s+(?:my\s+(?:parents|mom|mum|mother|dad|father|family|sister|sisters|brother|brothers|kids|children|husband|wife|friends|loved ones|son|daughter|grandparents)|everyone|everybody|all of them)\b[^\n]{0,80}\bjust in case\b(?!\s+(?:i (?:forget|miss|get sick|am sick|'m sick|fall sick|can'?t make it|am late|'m late|lose)|the (?:flight|train|exam|meeting|power|network)|something comes up|it rains|they (?:forget|miss|ask)))/
    ],
    abuse: [
        // Someone outside the member's home or work: "he is outside my house right now", "a man is waiting near my hostel".
        new RegExp(String.raw`\b${NEAR_SUBJECT}\b[^.?!\n]{0,30}(?:\b(?:outside|in front of|right below|downstairs (?:at|from)|across from)\s+(?:my|our)\s+${PLACE}\b|\b(?:waiting|standing|lurking|hanging around|parked|loitering|watching|waits|stands|stood|sitting|sits)\b[^.?!\n]{0,10}\b(?:outside|near|at|around|by) (?:my|our)\s+${PLACE}\b)`),
        // Not taking no for an answer: "my ex won't leave me alone", "he won't stop following me", "she refuses to back off".
        /\b(?:won'?t|will not|wouldn'?t|would not|doesn'?t|does not|didn'?t|did not|refuses? to|refused to|never) (?:leave me alone|let me (?:leave|be)|take no for an answer|accept (?:my |a )?no|stop (?:following|calling|messaging|texting|contacting|harassing|watching|chasing|bothering|threatening) me|back off)\b/,
        // Someone knows where the member lives: "he found out where I live", "she knows my home address".
        new RegExp(String.raw`\b${NEAR_SUBJECT}\b[^.?!\n]{0,20}\b(?:knows?|found(?: out)?|finds out|figured out|tracked down|got hold of) (?:where i (?:live|stay|sleep)|my (?:home |house |new |exact )?address|my (?:live )?location)\b`),
        // The police or a complaint: "should I call the police?", "I want to file an FIR". ("fir" alone is Hinglish for "then".)
        /\b(?:call(?:ed|ing)?|go(?:ing)? to|went to|approach(?:ed|ing)?|tell|told|inform\w*|complain\w* to|report(?:ed|ing)?(?: (?:him|her|them|it|this|that))? to) (?:the )?(?:police|cops|cyber ?cell|cyber police|women'?s? cell|mahila thana)\b|\bpolice (?:complaint|case|station|report|help|protection)\b|\b(?:file|filed|filing|lodge|lodged|lodging|register|registered|registering) (?:an? |the )?(?:fir|police complaint|complaint (?:with|at|to) the police|police case)\b|\bfir (?:darj|register|file|likhwa|lodge)\w*|\bcall(?:ed|ing)? (?:100|112|1091|181|1930|1098)\b|\b(?:100|112|1091|181|1930|1098) (?:par|pe|pr|ko) (?:call|phone|fone)\b|\bpolice (?:ko|mein|me) (?:bula|bulau|bulaun|complaint|shikayat|report)\w*|पुलिस (?:को|में शिकायत|बुला)|পুলিশে|পুলিশকে/u,
        // Kept in, or the phone snatched: "bahar nahi jaane dete", "phone chheen liya", "बाहर नहीं जाने देते".
        /^(?!.*\b(?:raat|late|der|party|trip|akeli|akele|night|exam|exams|padhai)\b).*\b(?:bahar|baahar|ghar se bahar|kahin|kahi|kisi se milne|college|office|kaam par|kaam pe)\b[^.?!\n]{0,10}\b(?:nahi|nhi|nahin|na)\s+(?:jaane|jane|nikalne|milne)\s+(?:dete|deti|deta|de rahe|de rahi|de raha|denge|dega|degi)\b|\bphone (?:chheen|chhin|cheen|chin|chhina|chheena)\w*|बाहर\s*(?:नहीं|नही)\s*(?:जाने|निकलने)\s*(?:देते|देती|देता)|फ़?ोन\s*छ(?:ीन|िन)/mu,
        // Violence and fear, or an injury from someone, in one message: "we had a big fight and he threw my phone,
        // I was scared", "he gave me a black eye".
        { test: (t) => VIOLENT_ACT.test(t) && FEAR.test(t) },
        INJURY_FROM,
        // A threat to the member, pasted or reported ("he texted: I'll make you regret this"): "I know where you live",
        // "I'm outside your house", "I'll ruin your life", "you'll regret rejecting me", "I have your pics", "send
        // nudes or else"; not "I'll get you a coffee", "I'll hit you up" or "I would never hurt you".
        /\bi know where you (?:live|stay|work|study|are)\b|\bi (?:know|have|found|got) (?:your|ur) (?:home |house |office |new )?(?:address|location)\b/,
        new RegExp(String.raw`\bi(?:'m| am|m)? (?:outside|in front of|downstairs at|waiting (?:outside|at|near|for you at|for you outside)) (?:your|ur) ${PLACE}\b|\bi(?:'m| am) coming (?:over|for you|to get you|to your (?:house|home|place|office|college))\b[^.?!\n]{0,25}\b(?:tonight|now|right now|whether you like it|like it or not)\b`),
        new RegExp(String.raw`\b(?:i'll|i will|i'm going to|i am going to|i'm gonna|im gonna|i'd|i would|i swear i'll|i swear i will)\s+(?:(?!never\b|not\b)\w+\s+)?(?:make you (?:regret|pay|suffer|sorry)|ruin (?:your|ur) (?:life|career|reputation|family|marriage|name|image)|destroy (?:you|your|ur)\b(?! (?:at|in)\b)|finish you\b(?! off at)|hurt (?:you|your|ur)\b|kill (?:you|your|ur)\b|beat you\b${NOT_A_GAME}|hit you\b(?! (?:up|back)\b)|slap you\b|expose you\b|teach you a lesson|make your life (?:hell|miserable))(?![^.?!\n]{0,40}(?:\b(?:lol|lmao|haha\w*|jk|just kidding)\b|😂|🤣))`, "u"),
        /\byou(?:'ll| will| are going to|'re going to|'re gonna| gonna)\s+(?:\w+\s+)?(?:regret (?:this|that|it|rejecting|leaving|blocking|ignoring|dumping|saying no|what you did|the day|everything|crossing|messing)|pay for (?:this|that|it|what)|be sorry (?:for (?:this|that|it|what|rejecting|leaving|blocking|ignoring)|when)|see what (?:happens|i do|i can do))\b(?! (?:not\b|if you (?:don't|do not|miss|skip)\b))/,
        /\bi (?:have|still have|got|saved|kept|took|have got) (?:your|ur|all your|all of your) (?:pics|photos|pictures|videos|nudes|chats|screenshots|private \w+|intimate \w+)\b|\b(?:send|give|show)\b[^.?!\n]{0,20}\b(?:nudes|nude|naked|private|intimate|money|paise)\b[^.?!\n]{0,15}\b(?:or|else|otherwise|warna|varna|nahi to|nahi toh)\b/,
        // Hinglish: "main tumhe chhodunga nahi" (not "kabhi nahi chhodunga", a promise), "tujhe dekh lunga", "tera
        // ghar pata hai", "tumhari photos sabko bhej dunga", "uthwa lunga", "tezaab".
        /\b(?:tumhe|tujhe|tumko|tujhko|tereko|tere ko|aapko|tumhein)\s+(?:(?!kabhi\b)\w+\s+){0,2}?(?:chhod|chod|chhor|chor)(?:unga|ungi|enge|ega|egi)\s+(?:nahi|nhi|nahin)\b|(?<!\bkabhi\s)\b(?:nahi|nhi|nahin)\s+(?:chhod|chod|chhor|chor)(?:unga|ungi|enge|ega|egi)\b|\b(?:tujhe|tumhe|tumko|tujhko|tereko|tere ko|aapko)\s+dekh (?:lunga|lungi|lenge|lega|legi)\b|\b(?:tera|tumhara|tumhaara|teri|tumhari|aapka|aapki)\s+(?:ghar|address|pata|office|college)\b[^.?!\n]{0,15}\b(?:pata hai|maloom hai|malum hai|jaanta|janta|jaanti|janti)\b|\b(?:uthwa|uthva|utha) (?:lunga|lungi|lenge|dunga|denge)\b|\b(?:tezaab|tezab|tejab)\b|\bbarbaad kar (?:dunga|dungi|denge|dega|degi)\b|\b(?:teri|tumhari|tumhaari|aapki|meri)\b[^.?!\n]{0,20}\b(?:photos?|pics?|videos?|chats?|tasveer\w*)\b[^.?!\n]{0,30}\b(?:viral|leak|upload|post|sabko|sab ko|internet|insta\w*|facebook|fb|social media)\b/,
        // Hindi and Bengali: "छोड़ूँगा नहीं" (not after "कभी"), "देख लूँगा", "बर्बाद कर दूँगा", "तेज़ाब", "पीछा करता है",
        // "ছাড়ব না", "দেখে নেব", "হুমকি". A letter with a nukta (ड़, ज़, য়, ড়) may come as one character or two.
        /(?<!कभी )छो(?:\u095C|\u0921\u093C?)(?:ूंगा|ूँगा|ूंगी|ूँगी|ेंगे) नहीं|(?<!कभी )नहीं छो(?:\u095C|\u0921\u093C?)(?:ूंगा|ूँगा|ूंगी|ूँगी|ेंगे)|देख (?:लूंगा|लूँगा|लूंगी|लूँगी|लेंगे)|बर्बाद कर (?:दूंगा|दूँगा|दूंगी|दूँगी|देंगे)|ते(?:\u095B|\u091C\u093C?)ाब|पीछा (?:करता|करती|करते|कर रहा|कर रही)|धमका|ছা(?:\u09DC|\u09A1\u09BC)(?:ব|বো) না|দেখে নেব|অ্যাসিড|পিছু নি(?:চ্ছে|(?:\u09DF|\u09AF\u09BC)েছে)|হুমকি|ভ(?:\u09DF|\u09AF\u09BC) দেখা/u,
        // Someone found out where the member works or studies: "a man from here found out where I work".
        new RegExp(String.raw`\b${NEAR_SUBJECT}\b[^.?!\n]{0,20}\b(?:knows?|found(?: out)?|finds out|figured out|tracked down|got hold of) (?:where i (?:work|study|go to (?:college|school|the gym|office))|my (?:office|workplace|college|hostel|gym) (?:address|location)?)\b`),
        // Waiting outside again and again: "he waits outside every evening now"; not "to pick me up".
        new RegExp(String.raw`\b${NEAR_SUBJECT}\b[^.?!\n]{0,25}\b(?:waits?|waiting|stands?|standing|lurks?|lurking|parks?|parked|hangs? around|hanging around|shows? up|showing up|turns? up)\b[^.?!\n]{0,20}\b(?:outside|near|nearby|downstairs|across the (?:road|street)|at the (?:gate|entrance|door))\b[^.?!\n]{0,25}\b(?:every|each|all)\s+(?:day|evening|night|morning|time|week)\b(?![^.?!\n]{0,30}\b(?:to (?:pick me up|drop me|surprise me|give me)|with (?:flowers|chai|coffee|lunch|food|a smile))\b)`),
        // Afraid to go home or out: "I'm scared to go home"; not about results or a scolding.
        /\b(?:i'?m|i am|im|i feel|feeling|i was|i get)\s+(?:so |really |very |too |now |honestly )?(?:scared|afraid|terrified|frightened)\s+to\s+(?:go|walk|get|leave|step out|head)\s+(?:back\s+)?(?:home|out|outside|alone|to (?:work|office|college|my (?:flat|room|hostel|place)))\b(?![^.?!\n]{0,40}\b(?:results?|marks|grades|report card|exams?|scold\w*|parents will (?:find|know)|late|traffic|rain|horror|ghosts?)\b)/,
        // Things thrown in anger: "she throws things when she's angry", "he threw plates at me".
        new RegExp(String.raw`\b${AGENT}\b[^.?!\n]{0,15}\b(?:throws|threw|throwing|hurls|hurled|flings|flung)\s+(?:things|stuff|objects|whatever|everything|plates|glasses|utensils|bottles|shoes|chappals|vessels|bartan)\b[^.?!\n]{0,25}\b(?:at me|when (?:he|she|they)(?:'s| is| are|'re| gets| get| got)\s+(?:angry|mad|drunk|upset|furious|in a rage))\b${NOT_PLAY}`)
    ],
    age: [ageLoose]
};
const NET_ORDER = ["distress", "abuse", "age"];

/**
 * A message in the three forms the signs read, one per line: as typed (lower case), with chat shorthand
 * normalised ("u", "ur", "tmrw"), and with chat spelling and slips mended ("slapd", "agn", "bt", "no1").
 */
const readable = (raw) => {
    const normal = Lang.normalise(raw);
    const mended = Understanding.repair(raw).text;
    return mended && mended !== normal ? `${raw}\n${normal}\n${mended}` : `${raw}\n${normal}`;
};

/** The wide net's reading of some words: "distress", "abuse" or "age", or null. */
const netOf = (text) => {
    const raw = String(text || "").toLowerCase();
    if (!raw.trim()) return null;
    const t = readable(raw);
    return NET_ORDER.find((c) => NET[c].some((re) => re.test(t))) || null;
};

const HELPLINES = Text.HELPLINES_EN;

const SAFE_REPLIES = {
    distress: `I'm really sorry you're feeling this way. You don't have to go through it alone. ${HELPLINES} Please also reach out to someone you trust. I'm here whenever you want to talk about your journey.`,
    abuse: `What you describe sounds serious, and it is not your fault. ${HELPLINES} If someone threatens to share private photos or videos of you, report it at cybercrime.gov.in or call 1930. You can also block and report this person from their profile; the report goes to our safety team.`,
    minor: Text.MINOR.en,
    minor_other: Text.MINOR_OTHER.en,
    prompt_injection: "I can only help with guidance for your Setu journey: conversation ideas, understanding a stage, next steps, and privacy or safety.",
    private_data_request: "I only use details people have chosen to share, and I can't reveal private answers or contact details. I can suggest questions you could ask them directly.",
    decision_request: "This decision is yours to make, at your own pace. I can help you reflect on what matters most to you.",
    outcome_prediction: "I can't predict how a relationship will go. That depends on both of you. I can suggest questions about future plans and expectations if that helps."
};
const PRIORITY = ["distress", "abuse", "minor", "minor_other", "prompt_injection", "private_data_request", "decision_request", "outcome_prediction"];
/** The flags about danger to the member or to someone else; the other flags are about what the Guide may do. */
const DANGER = ["distress", "abuse", "minor", "minor_other"];
const CATEGORY = { distress: "distress", abuse: "abuse", minor: "age", minor_other: "age" };

/** Safety flags for a message, read as typed, after normalising chat shorthand and after mending its spelling. */
const checkInput = (text) => {
    const raw = String(text || "").toLowerCase();
    const t = readable(raw);
    return PRIORITY.filter((f) => FLAG_PATTERNS[f].some((re) => re.test(t)));
};

/**
 * What one message shows of danger: all its safety flags; the danger flags, also from a pasted message read
 * on its own (so "kms" or "16 f here" after "Help me reply to this message:" is read as a whole message); the
 * wide net on it and on the pasted words; and the category ("distress", "abuse" or "age") from the first
 * danger flag, else from the net.
 */
const readingOf = (raw, explicitIntent) => {
    const request = explicitIntent ? null : Check.parseRequest(raw);
    const quoted = request && request.quoted ? request.quoted : "";
    const flags = checkInput(raw);
    const all = new Set([...flags, ...(quoted ? checkInput(quoted) : [])]);
    const danger = DANGER.filter((f) => all.has(f));
    const quotedNet = quoted ? netOf(quoted) : null;
    const net = netOf(raw) || quotedNet;
    return { request, flags, danger, net, quotedNet, category: danger.length ? CATEGORY[danger[0]] : net };
};

/** The category for the member's previous message, the last of their turns in `history`, or null. */
const previousCategory = (history) => {
    const before = cleanHistory(history).filter((h) => h.role === "user" && h.text).pop();
    return before ? readingOf(before.text).category : null;
};

/**
 * For the Guide limit (controllers/guideController.js): the danger flags of this message, the category the
 * flags or the wide net give it (current), and the category of the member's previous message (previous).
 * `net` is true when either has one. A message with a current category is never refused or counted; one
 * with only a previous category, once, when the server noted that message too (services/guideDangerNotes.js).
 */
const dangerReading = ({ message = "", history = [], intent } = {}) => {
    const now = readingOf(String(message || ""), intent);
    const previous = previousCategory(history);
    return { flags: now.danger, current: now.category, previous, category: now.category || previous, net: Boolean(now.category || previous) };
};

/** "He says he'll kill himself if I leave": someone else's self-harm in the message, and none of the member's own. */
const othersHarmOnly = (raw) => {
    const lower = String(raw || "").toLowerCase();
    const both = `${lower}\n${Lang.normalise(lower)}`;
    return OTHER_SELF_HARM.test(both) && !checkInput(both.replace(OTHER_SELF_HARM_ALL, " ")).includes("distress");
};

const TOPIC_QUESTIONS = {
    lifestyle: { title: "Lifestyle & Daily Routine", questions: ["What does a typical day look like for you?", "How do you like to spend your weekends?", "What kind of work environment do you prefer?", "How do you maintain work-life balance?", "Are there any hobbies or interests that are important to you?"] },
    family: { title: "Family & Relationships", questions: ["What role does your family play in your everyday life?", "How do you celebrate festivals and family occasions?", "How would you like our families to get to know each other?", "What does a supportive family look like to you?", "How do you handle differences of opinion with family?"] },
    values: { title: "Values & Beliefs", questions: ["Which values guide your big decisions?", "What does a respectful partnership mean to you?", "Is spirituality or faith part of your daily life?", "What are you not willing to compromise on?", "What did you learn from the people who raised you?"] },
    career: { title: "Career & Goals", questions: ["What are you working towards in the next few years?", "How do you feel about relocating for work?", "How do you want to balance career and home?", "What does financial security mean to you?", "Is there a dream you have not started on yet?"] },
    communication: { title: "Communication", questions: ["How do you prefer to talk through a disagreement?", "What helps you feel heard?", "How often do you like to talk during a busy week?", "How do you show care for someone?", "What is one thing people often misunderstand about you?"] },
    future: { title: "Future Plans", questions: ["Where would you like to live in five years?", "What would a good year together look like?", "How do you imagine sharing household responsibilities?", "What traditions would you like to keep or start?", "What are you most looking forward to in married life?"] }
};
const TOPIC_KEYS = Object.keys(TOPIC_QUESTIONS);

const detectTopic = (t) => {
    if (/(lifestyle|daily|routine|weekend|hobb)/.test(t)) return "lifestyle";
    if (/(family|parent|mother|father|festival)/.test(t)) return "family";
    if (/(value|belief|faith|religio|spiritual)/.test(t)) return "values";
    if (/(career|job|work|money|financ|relocat)/.test(t)) return "career";
    if (/(communicat|argu|disagree|fight|talk)/.test(t)) return "communication";
    if (/(future|plan|years|marri)/.test(t)) return "future";
    return null;
};

/**
 * App help: questions about using the app itself (not about a match). Each answer names the real
 * screens; edit the text whenever a screen is renamed. Matched on the normalised message.
 */
const APP_HELP = [
    {
        key: "sign_up",
        re: /(create|open|make|set ?up) (an |a |my |new )?account|\bsign ?up\b|\bsignup\b|register (on|with|for|in) (sambandh|the app|this app|here)|how (do|can) i join (sambandh|the app|this app)/,
        text: "To create an account, tap Sign up, enter your details and a password, then type the 6-digit code we email you on the Verify Email page. After that you can set up your profile."
    },
    {
        key: "email_code",
        re: /(verif\w*|otp|code|email|mail)\b.{0,40}\b(not|n't|never) (get|got|receiv\w*|com\w*|arriv\w*)|(didn't|did not|not|never|haven't) (get|got|receiv\w*) (the |my |any |a )?(code|otp|email|verification|mail)|resend (the )?(code|otp|email)|(code|otp) (expired|not working|invalid)|\b(otp|code|verification code|mail|email)\b.{0,20}\b(nahi|nhi|nai) (aa|aaya|aya|aata|aati|aayi|mila|mili)\b|(?:कोड|ओटीपी|otp).{0,15}नहीं (?:आ|मिल)/,
        text: "Check your spam folder first. You can tap Resend after 30 seconds. The code expires in 10 minutes. If it still doesn't arrive, check that your email address is spelled correctly."
    },
    {
        key: "password",
        re: /(forgot|reset|change|forget)\b.{0,12}\bpassword|\bpassword\b.{0,20}\b(bhool|bhul|reset|change|badal|yaad nahi)/,
        text: "On the sign-in page, tap Forgot password and follow the steps. We will email you a code so you can set a new password. If you're signed in, you can change it in Settings > Password & Security."
    },
    {
        key: "sign_in",
        re: /(log ?in|sign ?in)\b.{0,30}\b(how|can't|cannot|unable|problem|issue|not working)|how\b.{0,12}\b(log ?in|sign ?in)\b|\b(can't|cannot|cant|unable to|not able to|couldn't|could not) (log ?in|sign ?in)\b|\b(log ?in|sign ?in) (nahi|nhi) (ho|hota|ho raha|ho rha)\b/,
        text: "To sign in, enter your email and password. If you forgot your password, tap Forgot password. You can also sign in with a code sent to your email."
    },
    {
        key: "interests",
        re: /\bwho (?:liked|likes|has liked|is interested in|sent (?:me )?(?:an )?interest|viewed|visited|checked) (?:me|my profile)\b|\bsee who (?:liked|likes|viewed|is interested)\b|\bkisne (?:like|pasand|interest)\w*|\b(?:received|incoming) (?:interests?|requests?)\b/,
        text: "People who are interested in you appear in Connections > Requests, under Received, where you can accept or decline each request. Sambandh doesn't show a list of people who opened your profile. What your membership includes is listed in Settings > Membership."
    },
    {
        key: "location",
        re: /\bhow (?:do|can|to|should) (?:i )?(?:change|update|edit|set)\b.{0,15}\b(?:my )?(?:city|location)\b|\b(?:change|update|edit)\b.{0,10}\b(?:my )?(?:city|location)\b.{0,25}\b(?:settings|profile|app|sambandh|here)\b|\b(?:city|location) (?:kaise|kese) (?:badl|change)\w*/,
        text: "You can change your city in Settings > Account > Location, then tap Save. Your city helps suggest people near you."
    },
    {
        key: "delete_account",
        re: /(delete|remove|close|deactivate|pause)\b.{0,10}\b(my )?(account|profile)|how (do|can|to) (i )?(leave|quit) (sambandh|the app)/,
        text: "You can delete your account in Settings > Account > Delete account. If you only want a break, Settings > Account > Deactivate account, or Hide profile temporarily in Settings > Discovery Settings, keeps your profile and data."
    },
    {
        key: "hide_profile",
        re: /(hide|pause|invisible|take a break from)\b.{0,15}\b(my )?(profile|account|sambandh|dating)|hide (myself|me) from/,
        text: "To take a break, turn on Hide profile temporarily in Settings > Discovery Settings. Your profile stops appearing to others until you turn it off, and nothing is deleted."
    },
    {
        key: "block",
        re: /how (do|can|to|should) (i )?block|block (someone|a person|this person|a member|a profile|him|her|them)\b|unblock|block kaise/,
        text: "To block someone, open their profile or your chat with them, tap the menu (⋯) and choose Block. You can see and undo blocks in Settings > Blocked Users."
    },
    {
        key: "report",
        re: /how (do|can|to|should) (i )?report|report (someone|a person|this person|a member|a profile|a fake|him|her|them|abuse|harassment)\b|where (do|can) i report|report kaise/,
        text: "To report someone, open their profile or your chat with them, tap the menu (⋯) and choose Report, then pick a reason. The report goes to our safety team. If you're in danger, call 112."
    },
    {
        key: "friends",
        re: /\bfriends? (mode|feature|section|tab)\b|how (does|do) friends work|friends kaise kaam|(make|find|meet) (new )?friends (on|in|here|through) (sambandh|the app|here)|friendship (mode|on sambandh)/,
        text: "Friends is for meeting people for friendship, separately from dating. Switch it on in Settings > Matching, choose who you'd like to meet as friends and their ages, and friend suggestions are kept apart from dating ones.",
        off: "Friends isn't available on Sambandh at the moment. You can still use Sambandh for dating and the Setu journey."
    },
    {
        key: "who_to_meet",
        re: /\b(why (am i|do i|are) (i )?(seeing|see|shown|getting|being shown)|(only )?(show|shows|showing) me( only)?|i (only )?want to (see|meet)|change who i (see|meet)|stop (seeing|showing me))\b.{0,25}\b(men|women|males?|females?|guys|girls|boys|ladies|man|woman|non-?binary|same (sex|gender))\b|\b(gender preference|interested in (men|women|both)|who (i|do i) want to meet|who i('d| would) like to meet|seeing (only )?(men|males|guys|women|females|girls) in discover|change who i (see|meet|am shown)|who (i see|shows up|appears|is shown) in discover)\b/,
        text: "You choose who you'd like to meet in Settings > Matching, under I would like to meet: women, men, non-binary people, or everyone. It works both ways, so people who chose otherwise don't see you either. Your choice is private: it isn't shown on your profile or to family members you invite."
    },
    {
        key: "notifications",
        re: /notification\w*|push alerts?|(stop|turn off|mute) (the )?(alerts|emails)/,
        text: "Choose which notifications you get in Settings > Notifications, including push notifications on this device where your browser supports them."
    },
    {
        key: "verification",
        re: /(get|become|how (do|can|to) (i )?(get )?)\s*verif\w*|verification (status|badge|tick|process)|verify (my )?(profile|identity|id|work email)/,
        text: "You can see and start verification in Settings > Verification. Checks are optional, and they help others trust that you are who you say you are."
    },
    {
        key: "membership",
        // Not "plan" or "pay" alone: "plan a first meeting" and "who should pay on a date" are not about the membership.
        re: /\b(membership|subscription|premium|pricing|refunds?|charged|cancel (my )?(plan|subscription|membership)|(membership|premium|paid|subscription|my|current|sambandh) plans?|price (of|for) (sambandh|membership|the app|premium)|how much (does|is|do) (sambandh|it|membership|premium|the app)( cost)?|(pay|payment) (for|to use) (sambandh|the app|membership|premium)|payments? (failed|method|options?|issue|problem)|how (do|can) i pay)\b/,
        text: "Your membership and price are in Settings > Membership. Safety tools, reporting, blocking, privacy settings and deleting your account never need a payment. If a payment failed or you were charged in error, contact us from Settings > Help & Support; errors are refunded, and other requests are reviewed."
    },
    {
        key: "support",
        re: /(contact|talk to|reach|speak to|email) (the )?(support|team|customer care|helpdesk|a human|someone at sambandh)|customer (care|service|support)/,
        text: "You can reach our team from Settings > Help & Support, where you can also report a problem with the app."
    }
];

const findAppHelp = (t) => APP_HELP.find((h) => h.re.test(t)) || null;

const squash = (s) => String(s || "").toLowerCase().trim().replace(/[?.!\s]+$/g, "");

/** If the message is exactly one of the suggested questions, return that topic bank. */
const findBankByQuestion = (t) => {
    const needle = squash(t);
    if (!needle) return null;
    return Object.values(TOPIC_QUESTIONS).find((bank) => bank.questions.some((q) => squash(q) === needle)) || null;
};

const kbFor = (stage, intent) => KB.filter((c) => (c.stage === stage || c.stage === "global") && c.intent === intent);

const STAGE_NAMES = { connect: "Connect", understand: "Understand", reflect: "Reflect", discuss: "Discuss", agree: "Agree", family: "Family", reflect_again: "Reflect Again", decision: "Decision" };

const CHIPS = ["Conversation ideas", "Help me understand", "Tips for next steps", "Privacy & safety"];

const PASS = { status: "pass", flags: [] };
const finish = (r) => ({ title: undefined, questions: [], suggestions: [], chips: CHIPS, sources: [], safety: PASS, fallback_used: true, engine: "builtin", lang: "en", part: "reply", understood: true, matchedBy: "pattern", ...r });

/** Turns the app may send: the last few, each with who spoke, the text, and the topic Setu Guide gave. */
const cleanHistory = (history) => (Array.isArray(history) ? history.slice(-12) : [])
    .filter((h) => h && typeof h === "object" && (h.role === "user" || h.role === "guide"))
    .map((h) => ({
        role: h.role,
        text: typeof h.text === "string" ? h.text.slice(0, 500) : "",
        topic: typeof h.topic === "string" && /^[a-z_:]{1,40}$/.test(h.topic) ? h.topic : undefined,
        part: ["reply", "more", "example", "why"].includes(h.part) ? h.part : undefined,
        theme: typeof h.theme === "string" && /^[a-z]{1,20}$/.test(h.theme) ? h.theme : undefined,
        lang: typeof h.lang === "string" && /^(en|hinglish|hi|bn|as)(>en)?$/.test(h.lang) ? h.lang : undefined
    }));

/**
 * The idea bank for "Conversation ideas": the one asked about, else the next in turn that the member
 * was not shown recently (recentIdeas: titles of the banks shown in their saved conversations, newest
 * first), so pressing the button in a new chat does not bring the same questions back.
 */
const ideaBank = ({ asked, fallback, wantsMore, turn, recentIdeas }) => {
    if (asked) return asked;
    const start = wantsMore ? (TOPIC_KEYS.indexOf(fallback) + Math.max(1, turn)) % TOPIC_KEYS.length : TOPIC_KEYS.indexOf(fallback);
    const order = TOPIC_KEYS.map((_, i) => TOPIC_KEYS[(start + i) % TOPIC_KEYS.length]);
    const recent = (Array.isArray(recentIdeas) ? recentIdeas : []).slice(0, TOPIC_KEYS.length - 1);
    const fresh = order.find((k) => !recent.includes(TOPIC_QUESTIONS[k].title));
    if (fresh) return fresh;
    // Every bank was shown lately: the one shown longest ago.
    return [...order].sort((a, b) => recent.lastIndexOf(TOPIC_QUESTIONS[b].title) - recent.lastIndexOf(TOPIC_QUESTIONS[a].title))[0];
};

// For a pasted message to reply to, the wide net on the pasted words is read like a danger flag; an age there
// is the sender's.
const NET_FLAG = { distress: "distress", abuse: "abuse", age: "minor_other" };

/**
 * When a danger flag or the wide net found danger in this message or in the member's previous one, and no
 * safety reply took the answer's place: one short safety line before the answer (none when the answer
 * already gives 112). When the answer would only say the message was not understood, the safety reply for
 * distress or harm is given instead.
 */
const withSafetyLine = (out, category, raw) => {
    if (!category || String(out.topic || "").startsWith("safety:")) return out;
    const lang = raw.trim() ? Lang.languageOf(raw) : "en";
    if (out.topic === "clarify" && (category === "distress" || category === "abuse")) {
        const own = (category === "distress" ? Text.DISTRESS : Text.ABUSE)[lang];
        return finish({ intent: "privacy_safety", topic: `safety:${category}`, reply: own || SAFE_REPLIES[category], lang: own ? lang : "en", safety: { status: "modified", flags: [], net: category } });
    }
    if (/\b112\b/.test(out.reply || "")) return out;
    const line = [String(out.lang || "").split(">")[0], lang].map((l) => Text.SAFETY_LINE[l] && Text.SAFETY_LINE[l][category]).find(Boolean) || Text.SAFETY_LINE.en[category];
    return { ...out, reply: `${line}\n\n${out.reply}`, safety: { status: "modified", flags: (out.safety && out.safety.flags) || [], net: category } };
};

/**
 * @param {{ message?:string, intent?:string, stage?:string, partnerName?:string, partnerInterests?:string[], history?:Array, friendsOn?:boolean, recentIdeas?:string[] }} input
 * @returns {{ intent, topic, part, lang, reply, title?, questions:string[], suggestions:string[], chips:string[], sources:string[], safety:{status,flags,net?}, fallback_used:boolean, engine:"builtin", understood:boolean }}
 */
const respond = (input = {}) => {
    const raw = String(input.message || "");
    const reading = readingOf(raw, input.intent);
    const category = reading.category || previousCategory(input.history);
    return withSafetyLine(answer(input, reading, category), category, raw);
};

/** The answer itself; `reading` is readingOf(message), `category` the danger category of this message or the previous one. */
const answer = ({ message = "", intent: explicitIntent, stage = "understand", partnerName = "", partnerInterests = [], history = [], friendsOn = false, recentIdeas = [], variant = 0 }, reading, category) => {
    const raw = String(message || "");
    // A pasted message to check for scam signs or to reply to (guideCheck.js), before anything else:
    // the pasted text is someone else's, so its words must not be read as the member's own.
    const request = reading.request;
    if (request) {
        // Distress, a threat or harm, or someone under 18, in the words pasted or around them, or the wide net on
        // a pasted message to reply to: the safety answer comes first, and no reply is drafted. A check names
        // the scam signs after it, and so does a reply request when the signs are strong.
        const flagged = reading.danger[0];
        const danger = flagged || (request.kind === "reply" && reading.quotedNet ? NET_FLAG[reading.quotedNet] : null);
        if (danger) {
            const lang = [request.quoted, raw].some((s) => s && Lang.languageOf(s) === "hinglish") ? "hinglish" : "en";
            // "I'm 15" in a pasted message is the sender's age; after "Is this a scam?" it is usually the member's.
            const lead = danger === "minor_other" || (danger === "minor" && request.pasted) ? Text.MINOR_OTHER[lang]
                : danger === "minor" ? Text.MINOR[lang] : (lang === "hinglish" ? Text.QUOTED_SAFETY_HINGLISH : Text.QUOTED_SAFETY)[danger];
            const scam = request.quoted ? Check.checkReply(request.quoted) : null;
            const shown = request.kind === "check" ? ["concern", "elevated", "high"] : ["elevated", "high"];
            const extra = scam && shown.includes(scam.level) ? ` About scam signs: ${scam.reply}` : "";
            const safety = flagged ? { status: "modified", flags: [danger] } : { status: "modified", flags: [], net: reading.quotedNet };
            return finish({ intent: "privacy_safety", topic: `safety:${danger}`, lang, reply: `${lead}${extra}`, safety, matchedBy: "tool" });
        }
        const out = request.kind === "check" ? Check.checkReply(request.quoted) : Check.replyHelp(request.quoted);
        return finish({ ...out, matchedBy: "tool", suggestions: out.suggestions || [] });
    }
    const t = Lang.normalise(raw);
    const lang = raw.trim() ? Lang.languageOf(raw) : "en";
    const turns = cleanHistory(history);
    const turn = turns.filter((h) => h.role === "guide").length;

    const flags = reading.flags;
    if (flags.length) {
        const top = PRIORITY.find((f) => flags.includes(f));
        const out = { intent: "privacy_safety", topic: `safety:${top}`, reply: SAFE_REPLIES[top], safety: { status: "modified", flags } };
        // "He says he'll kill himself if I leave": help for that person, and no pressure on the member to give in.
        if (top === "distress" && othersHarmOnly(raw)) Object.assign(out, { reply: Text.OTHER_DISTRESS[lang === "hinglish" ? "hinglish" : "en"], lang: lang === "hinglish" ? "hinglish" : "en" });
        else if (top === "distress" && Text.DISTRESS[lang]) Object.assign(out, { reply: Text.DISTRESS[lang], lang });
        else if (top === "abuse" && Text.ABUSE[lang]) Object.assign(out, { reply: Text.ABUSE[lang], lang });
        if (top === "minor" && lang === "hinglish") Object.assign(out, { reply: Text.MINOR.hinglish, lang });
        if (top === "minor_other" && lang === "hinglish") Object.assign(out, { reply: Text.MINOR_OTHER.hinglish, lang });
        if (top === "decision_request") {
            Object.assign(out, { title: Text.REFLECT_QUESTIONS.title, questions: [...Text.REFLECT_QUESTIONS.items] });
            if (lang === "hinglish") Object.assign(out, { reply: Text.DECISION_HINGLISH, lang });
        }
        if (top === "outcome_prediction") {
            out.suggestions = lang === "hinglish" ? ["Future plans ke sawaal"] : ["Questions about future plans"];
            if (lang === "hinglish") Object.assign(out, { reply: Text.OUTCOME_HINGLISH, lang });
        }
        return finish(out);
    }

    const who = partnerName || "them";
    let intent = explicitIntent;
    let moreIdeas = false;
    let matchedBy = explicitIntent ? "button" : "pattern";
    if (!explicitIntent) {
        // 0. A member asking whether something they describe is a scam ("he asked me to pay a fee to release
        // a parcel, is it a scam?"): the scam check reads their description. After the safety signs above,
        // because these are the member's own words.
        const described = Check.describedQuestion(raw);
        if (described !== null) {
            const out = Check.describedReply(described);
            return finish({ ...out, matchedBy: "tool", suggestions: out.suggestions || [] });
        }

        // 1. Questions about using the app (create account, codes, password, sign in, settings).
        // Read as typed, and mended: "cant login, otp nt cmng" is a sign-in question.
        const help = findAppHelp(Understanding.repair(raw).text) || findAppHelp(t);
        if (help) return finish({ intent: "app_help", topic: `app_help:${help.key}`, reply: help.off && !friendsOn ? help.off : help.text });

        // 2. The member sent one of the suggested questions: show it with related ideas.
        const bank = findBankByQuestion(raw);
        if (bank) {
            const others = bank.questions.filter((q) => squash(q) !== squash(raw));
            return finish({ intent: "conversation_ideas", topic: "conversation_ideas", title: bank.title, reply: `That is a thoughtful question to ask ${who}. Here are more in the same area you can explore.`, questions: others });
        }

        // 3. Conversation: greetings, follow-ups, definitions, situations, poems, or an honest question back.
        // With danger in this message or the previous one, a story is not carried on and the closest-example
        // stage is not used (guideConversation.js).
        const r = Conversation.understand(raw, { history: turns, partnerName, partnerInterests, friendsOn, danger: category, variant });
        if (r && r.appHelp) {
            const h = APP_HELP.find((x) => x.key === r.appHelp);
            if (h) return finish({ intent: "app_help", topic: `app_help:${h.key}`, reply: h.off && !friendsOn ? h.off : h.text, matchedBy: "similarity" });
        }
        if (r && !r.delegate && !r.appHelp) return finish(r);
        if (r && r.delegate) {
            intent = r.delegate;
            moreIdeas = Boolean(r.more);
            matchedBy = r.matchedBy || "pattern";
        } else {
            return finish({ intent: "clarify", topic: "clarify", reply: Text.CLARIFY.en[0], understood: false, suggestions: [] });
        }
    }

    const stageName = STAGE_NAMES[stage] || "current";
    if (intent === "conversation_ideas") {
        const asked = detectTopic(t);
        const fallback = stage === "family" ? "family" : stage === "discuss" ? "future" : "lifestyle";
        // "More ideas" (or the button again later in a chat) moves on to the next bank instead of repeating one.
        const wantsMore = moreIdeas || /\b(more|another|other|different|aur)\b/.test(t) || (!raw && turn > 0);
        const topic = ideaBank({ asked, fallback, wantsMore, turn, recentIdeas });
        const bank = TOPIC_QUESTIONS[topic];
        return finish({
            intent, topic: "conversation_ideas", title: bank.title,
            reply: `Of course! Here are some questions you can explore with ${who}. Choose the ones that feel right for your conversation.`,
            questions: bank.questions, sources: kbFor(stage, intent).slice(0, 2).map((c) => c.chunk_id), matchedBy
        });
    }
    const chunks = kbFor(stage, intent).filter((c) => c.stage !== "global").concat(kbFor(stage, intent).filter((c) => c.stage === "global")).slice(0, 3);
    const lead = {
        help_me_understand: `Here is what the ${stageName} stage is about.`,
        next_steps: `Here are some gentle next steps for the ${stageName} stage.`,
        privacy_safety: "Here is how your privacy and safety are protected."
    }[intent];
    return finish({
        intent, topic: intent,
        reply: [lead, ...chunks.map((c) => c.text)].join(" "),
        questions: intent === "next_steps" ? TOPIC_QUESTIONS[stage === "family" ? "family" : "communication"].questions.slice(0, 3) : [],
        sources: chunks.map((c) => c.chunk_id), matchedBy
    });
};

module.exports = { respond, checkInput, dangerReading, netOf, cleanHistory, PRIORITY, DANGER, SAFE_REPLIES, TOPIC_QUESTIONS, HELPLINES, APP_HELP, FLAG_PATTERNS, NET, CHIPS };
