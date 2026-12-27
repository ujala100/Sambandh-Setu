/**
 * Setu Guide tools that work on a message the member pastes (Phase 2, SETU-SAFE baseline):
 *
 * - "Check a message for scam signs": the warning signs that romance and money scams share, read in
 *   context (a request for money together with an emergency or a hurry counts for more than either
 *   alone). It names the signs it found and what to do; it never says a message is safe, because a
 *   careful scammer can avoid every sign, and it never reports anyone by itself.
 * - "Help me reply": what kind of message it is (a question, a short reply, an apology, an
 *   invitation, someone upset, a compliment), a way to answer and two openings the member can adapt.
 *   A message with scam signs gets the warning instead of a reply.
 *
 * Deterministic and explainable: written patterns in English, Hinglish and common Hindi, Bengali and
 * Assamese words, matched after the Guide's own normalising (guideLanguage.js). Nothing is stored
 * here; the pasted text goes no further than this function. Sources for the signs: the US Federal Trade
 * Commission's romance scam guidance, the UK National Cyber Security Centre's and India's National
 * Cyber Crime Reporting Portal (cybercrime.gov.in, helpline 1930) advice, and the RBI's "never share
 * an OTP" campaign.
 */
const Lang = require("./guideLanguage");

/** "Check this message for scam signs: ...", "Is this a scam? ...", and the Hinglish forms. */
const CHECK_PREFIX = /^\s*(?:please\s+)?(?:check|scan|look at)\s+(?:this|the following|my)?\s*(?:message|msg|chat|text)?\s*(?:for\s+)?(?:possible\s+|any\s+)?(?:scam|scams|fraud|frauds)(?:\s+(?:signs?|warning signs?|red flags?))?\s*[:\-–—]\s*/i;
const IS_SCAM_PREFIX = /^\s*(?:is|could)\s+(?:this|it)\s+(?:be\s+)?(?:a\s+)?(?:scam|fraud|fake)(?!\s+(?:love|feelings?|smile|laugh|interest|attention|care|friendship|relationship)\b)\s*\??\s*[:\-–—]?\s*/i;
const HINGLISH_CHECK = /^\s*(?:kya\s+)?(?:ye|yeh|yah)\s+(?:message\s+)?(?:scam|fraud|fake)\s+(?:hai|he)\s*\??\s*[:\-–—]?\s*/i;
/** "Help me reply to this message: ...", "Suggest a reply to: ...", "How should I reply to: ...". */
const REPLY_PREFIX = /^\s*(?:please\s+)?(?:help me (?:to\s+)?(?:reply|respond|answer)|suggest (?:a\s+)?(?:reply|response|answer)|how (?:do|should|can) i (?:reply|respond|answer))\s*(?:to)?\s*(?:this|the following|their|his|her)?\s*(?:message|msg|text)?\s*[:\-–—]\s*/i;

/** A pattern written in parts, so the pieces below are spelled once. */
const re = (...parts) => new RegExp(parts.join(""));

// ---- Pieces of the code, money, threat and police signs (read on lower-case text with straight apostrophes) ----

// A request word, not after "never" or "don't": "Never share your OTP" is advice, not a request. (The
// look back comes after the word, so it is only checked where the word is.)
const NEGATION = String.raw`(?:never|don't|dont|do not|not|won't|wont|shouldn't|should not|can't|cannot|wouldn't|must not|mustn't|no need to|nahi|mat)(?: ever)?`;
const asked = (verbs) => String.raw`\b(?:${verbs})\b(?<!\b${NEGATION} (?:${verbs}))`;

// A pattern read only when the whole message meets each condition (`noneOf(...)`: a message without any of
// these words): `only(conditions)(parts)`. The conditions are looked at once, from the start of the message,
// then the pattern is looked for anywhere in it.
const only = (...conditions) => (...parts) => new RegExp(`^${conditions.join("")}[^]*?(?:${parts.join("")})`);
const noneOf = (...vetoes) => `(?![^]*(?:${vetoes.join("|")}))`;
// A message marked as a joke: laughing words or emoji ("lol", "haha", "jk", 😂, 🙈), not 😊 or 😘.
const JOKE = String.raw`(?:\b(?:lol+|lmao+|lmfao|rofl|haha\w*|hehe\w*|hihi\w*|jk|just kidding|kidding|mazaak|mazak|majak)\b|:p\b|:d\b|\bxd\b|😂|🤣|😄|😆|😅|😁|😜|😝|😛|🙈|😹|🤪|🙃|😋)`;
// Praise for the photos ("you look great in it", "bahut sundar aayi hain").
const KIND = String.raw`\b(?:great|amazing|beautiful|lovely|cute|gorgeous|stunning|awesome|pretty|handsome|sundar|khoobsurat|khubsurat|mast|badhiya|pyari|pyaari|achhi|acchi|achchi|congrats|congratulations|proud of you|so good|looks? good|look so good)\b`;
// Photos the family asked for ("she asked for the trip photos", "unhone maangi thi").
const ASKED_FOR = String.raw`(?:\b(?:she|he|they|mom|mum|mummy|dad|papa|your (?:mom|mum|mother|dad|father|sister|brother|family|parents|friends?)) (?:asked|wanted|requested)\b|\basked (?:me )?for (?:them|it|the \w+|these|those)\b|\b(?:unhone|usne|unho ne|maa ne|mummy ne|papa ne|didi ne|bhai ne) (?:maangi|maanga|maange|mangi|manga|mange)\b|\b(?:maangi|maanga|maange) (?:thi|tha|the)\b)`;
const NO_JOKE = only(noneOf(JOKE));
// A threat with no condition and no demand: not in a joke, with praise for the photos, or photos someone asked for.
const PLAIN = only(noneOf(JOKE, KIND, ASKED_FOR));
// Someone warning about scams, not making an offer: "it's always a scam", "my friend got scammed"; a
// scammer's own "this is not a scam" does not count as one.
const WARNED = String.raw`\b(?:scam|scams|scammer|scammers|scammed|fraud|frauds|fraudster|fraudsters|fake)\b(?<!\b(?:not|no|isn't|isnt|never|zero|nahi|koi) (?:a |an |any )?(?:scam|scams|scammer|scammers|scammed|fraud|frauds|fraudster|fraudsters|fake))`;

// A request to the reader: an imperative at the start of a sentence or after "please", or "can you", "you have
// to", "I need you to" ("Please pay my rent", "Can you recharge my phone?"); not "I have to pay my rent",
// "Dad will pay my fees" or "Mom wants to buy me gold".
const ASK_START = String.raw`(?:^|[.?!,;:\n(][ \t]{0,4}|\b(?:please|pls|plz|plzz|kindly)[ \t]{1,3})(?:(?:just|bas|bhai|baby|babe|dear|jaan|sweetheart|honey|yaar|sir|ma'?am|bro|hi|hey|hello|please|pls|plz)[ \t]{0,2},?[ \t]{1,3})*`;
const askedTo = (verbs) => String.raw`(?:${ASK_START}|\b(?:can|could|will|would) (?:you|u)(?: (?:please|pls|kindly|just|also))? |\b(?:you|u) (?:have to|need to|must|should|will have to|gotta|got to)(?: (?:please|just|also))? |\bi (?:need|want) (?:you|u) to |\bhelp me(?: to)? )(?:${verbs})\b`;
// Not the sender's own spending or someone else's ("I'll pay the fine", "Dad had to pay a fine", "Swiggy made
// me pay", "I won't send any money"), nor a question about it ("Did you pay the challan?") or advice ("Never
// send money to strangers"). Each looks back from the word for paying.
const SELF = String.raw`(?<!\b(?:i|we|i've|we've|i'd|we'd|i'll|we'll|i'm|we're|he|she|they|it|someone|everyone|nobody|dad|mom|mum|papa|mummy|father|mother|parents|brother|sister|bhai|didi|my \w+|his \w+|her \w+|our \w+|their \w+|\w+ (?:made|makes|make|let|lets) (?:me|us|him|her|them))(?: (?:had to|have to|has to|need to|needs to|needed to|will|would|can|could|should|just|already|also|then|finally|still|did|did not|didn't|never|always|usually|often|want to|wants to|wanted to|forgot to|plan to|planned to|am going to|is going to|are going to|was going to|gonna|wanna|got to|gotta|must|might|may|do|does|don't|doesn't|keep|keeps|won't|wont|will not|can't|cant|cannot|couldn't|wouldn't|shouldn't|am not|not))* )`;
const NOT_ASKED = String.raw`(?<!\b(?:did|do|does|have|has|had|are|were|was|is)(?: (?:you|u|he|she|they|we|i|your \w+|my \w+))(?: (?:not|ever|already|also|still|just|even))? )`;
const NOT_ADVICE = String.raw`(?<!\b${NEGATION}(?: ever| even)? )`;
const notMine = (verbs) => String.raw`${SELF}${NOT_ASKED}${NOT_ADVICE}\b(?:${verbs})\b`;

// What a scammer asks for: a one-time code, a password or card details, or a PIN (below).
const SECRET = String.raw`(?:otp|one[- ]?time (?:password|pass ?code|code|pin)|(?:verification|security|login|access|confirmation|authentication|auth|sms|whatsapp|telegram|instagram|facebook|gmail|google) code|(?:[46]|four|six)[- ]?digit (?:otp|code|pin|number)|cvv|cvc|mpin|m-pin|passwords?|net ?banking (?:password|details|id|login)|card (?:number|details|no))`;
const SECRET_KIND = String.raw`(?:(?:atm|debit card|credit card|debit|credit|card|upi|bank|banking|account|net ?banking|gpay|google pay|paytm|phonepe|login|whatsapp|instagram|insta|facebook|fb|gmail|email|telegram|new|latest|secret|security) )?`;
// A PIN: "your ATM pin code", "the UPI PIN" (an ATM, card or UPI "pin code" is the PIN; a postal pin
// code is set aside first, in neutral below), or "your PIN" unless a place or a delivery is mentioned
// ("What's your pin? I'll check if they deliver there"). A bare "the pin" is usually a map pin.
const PIN_KIND = String.raw`(?:atm|debit card|credit card|debit|credit|card|upi|bank|banking|account|net ?banking|mobile banking|gpay|google pay|paytm|phonepe|secret|security)`;
const PIN = String.raw`(?:(?:(?:your|ur) |(?:the|that|this) )?${PIN_KIND} pin(?: ?codes?| numbers?)?\b|(?:your|ur) pin(?: ?codes?| numbers?)?\b(?![^\n]{0,50}\b(?:location|address|area|city|pick (?:you|u) up|reach\w*|maps?|directions?|deliver\w*|courier|post office|order|gift|parcel|send you)\b))`;
// A code for a ride or a delivery person, or the wifi's password, is not the member's own secret.
const NOT_RIDE = String.raw`(?![^.?!\n]{0,40}\b(?:ride|driver|cab|taxi|auto|rickshaw|uber|ola|rapido|rider|captain|delivery (?:guy|boy|person|man|agent|partner|executive)|guard|watchman)\b)`;
const NOT_HOUSEHOLD = String.raw`(?! (?:for|of) (?:the |your |my )?(?:wifi|wi-fi|wi fi|netflix|hotstar|prime|router|hotspot|door|gate|locker|lock|building|apartment|flat|room|laptop|pdf|file|zip)\b)`;
const NOT_FOR_RIDES = NOT_RIDE + NOT_HOUSEHOLD;
const ASK = asked("send|share|tell|give|forward|read out|text|message|provide|pass");
// "The code that just arrived", "the numbers in the SMS", "the code from Google" (not "the numbers you got in maths").
const FROM_SMS = String.raw`(?: (?:that|which))?(?: (?:you|u) (?:just )?(?:got|received))? (?:in (?:the |your |ur )?(?:sms|message|text|inbox)|from (?:google|whatsapp|instagram|facebook|gmail|the bank|your bank|paytm|phonepe|gpay|amazon|sbi|hdfc|icici|axis|[a-z]{2}-\w+))\b`;

/** A request for the member's own code, PIN or password. The chat rules use only these. */
const CODE_REQUESTS = [
    // Asked for the sender themselves: "Tell me the OTP, the delivery boy is waiting", "send me your UPI PIN".
    re(ASK, String.raw`(?: (?:it|that|them))? (?:to )?(?:me|us)(?: (?:quickly|fast|now|please|pls|plz|asap|again|here|back|also))?(?:(?: (?:your|ur|the|that|this))? `, SECRET_KIND, SECRET, String.raw`\b| `, PIN, ")", NOT_HOUSEHOLD),
    // "Share your UPI PIN", "give the 6 digit code"; not "share the OTP with the delivery guy" or the wifi's password.
    re(ASK, String.raw`(?: (?:it|that|them))?(?: (?:to|with))?(?: (?:quickly|fast|now|please|pls|plz|asap|again|here|back|also))?(?:(?: (?:your|ur|the|that|this))? `, SECRET_KIND, SECRET, String.raw`\b| `, PIN, ")", NOT_FOR_RIDES),
    // "What is your ATM pin code?", "What's your OTP?"
    re(String.raw`\bwhat(?:'?s| is)? (?:(?:your|ur) `, SECRET_KIND, SECRET, String.raw`\b|`, PIN, ")", NOT_FOR_RIDES),
    // "The code you just got", "the OTP that came to your phone".
    re(String.raw`\b(?:the|that|this|your|ur) `, SECRET_KIND, String.raw`(?:otp|code|pin|sms)\b[^.?!\n]{0,20}?\b(?:you|u) (?:just |have |will )?(?:got|get|received|receive)\b`, NOT_FOR_RIDES),
    /\b(?:otp|code|sms)\b(?: that| which)? (?:came|comes|has come|was sent|is sent|got sent|sent|i sent|we sent)\b[^.?!\n]{0,20}\b(?:to|on|in) (?:your|ur) (?:phone|number|mobile|sms|inbox|whatsapp|email|mail)\b/,
    // A code "sent by mistake", or "send it back to me", "read it to me", "I entered your number by mistake,
    // please forward the code": the account takeover story.
    /\b(?:sent|send|forwarded|went)\b[^.?!\n]{0,30}?\b(?:otp|code|sms)\b[^.?!\n]{0,40}?\b(?:by mistake|mistakenly|accidentally|wrongly|galti se)\b|\b(?:otp|sms|verification code)\b[^.?!\n]{0,60}?\b(?:send|forward|share|tell|give|pass|read)\b (?:it|that|this|the same)(?: back)?(?: to me| back)\b/,
    /\b(?:by mistake|mistakenly|accidentally|wrongly|galti se)\b[^\n]{0,60}?\b(?:send|forward|share|tell|give|pass|read|bhej|bhejo|bata|batao)\b(?: (?:it|that|me|us|back|over|quickly|please|pls))* (?:the |that |this |your |ur )?(?:otp|code|sms|verification code)\b/,
    // "Tell me the code that just arrived", "read out the numbers you got in SMS", "give me the code from Google".
    re(ASK, String.raw`(?: (?:me|us))? (?:the |that |this |your |ur )?(?:code|otp)(?: (?:that|which))? (?:just )?(?:arrived|came|has come|(?:you|u) (?:just )?(?:got|received))\b`),
    re(ASK, String.raw`(?: (?:me|us))? (?:the |that |those |these |your |ur )?(?:code|otp|numbers?|digits)`, FROM_SMS),
    // "Forward me the message your bank just sent", "send me the SMS from the bank"; not "send a message to your bank".
    re(asked("forward|send|share|read|screenshot"), String.raw` (?:me|us)(?: (?:the|that|this|your|ur))? (?:latest |last |new )?(?:message|sms|text|msg)\b[^.?!\n]{0,30}?\b(?:(?:your|ur|the) bank\b|bank (?:just )?sent\b|otp\b|(?:reference|verification|confirmation|security|bank) code\b)`),
    // "What's the code on your screen?", "Please confirm the OTP received on your number".
    /\bwhat(?:'?s| is)? (?:the|that) (?:code|number|numbers|digits) (?:on|in) (?:your|ur) (?:screen|phone|sms|messages?|inbox|mobile)\b/,
    re(asked("confirm|verify|validate"), String.raw` (?:me )?(?:the |your |ur )?(?:otp|verification code|one[- ]?time (?:code|password))\b (?:received|sent|you got|you received|that came|on (?:your|ur))\b`),
    // Hinglish: "OTP batao", "apna OTP bhejo", "ATM ka pin code batao", "OTP share kijiye"; not "OTP batana mat".
    /\b(?:otp|upi pin|atm pin|card pin|(?:apna|apni|apne) pin|cvv|(?<!\b(?:wifi|wi-fi|netflix|hotstar|prime|router|hotspot|door|gate|locker|lock|building|laptop|pdf|file|zip)(?: ka| ki| ke)? )password|verification code|(?:atm|card|upi|debit card|credit card|bank|account) (?:ka |ki |ke )?pin(?: ?code| number)?) ?(?:bata|batao|bata do|bata de|bata dijiye|bataiye|bataye|bhej|bhejo|bhej do|bhej de|bhejiye|bhej dijiye|de do|dedo|de de|de dijiye|dijiye|share karo|share kar do|share kar de|share kijiye|share karein|share kariye|share kar dijiye|forward karo|forward kar do|forward kijiye|send karo|send kar do|send kar de|send kijiye|likh do|bolo|bol do|bol de)\b(?! ?(?:mat|na|nahi|mt)\b)/,
    /\b(?:code|otp) (?:bhej|bhejo|bhej do|bata|batao|bata do|de do|dedo|send kar do|share kar do)\b[^.?!\n]{0,25}\b(?:jo|joh) (?:aaya|aya|aayega|aaega|mila)\b|\b(?:jo|joh) (?:code|otp)\b[^.?!\n]{0,25}\b(?:aaya|aya|mila)\b[^.?!\n]{0,25}\b(?:bhej|bhejo|bata|batao|de do|dedo|share)/,
    // "OTP aaya hoga, bata de", "otp mila? bhej do", "6 ankon ka code mila? Woh bata dijiye"; not "OTP aaya nahi, bol
    // do unko", or a coupon's or Swiggy's code.
    /\b(?:otp|(?:verification|whatsapp|sms|login|security|bank) code|(?:[46]|four|six)[- ]?digit (?:code|otp|number)|(?:[46]|four|six|char|chhe|chah) (?:ankon|anko|ank|digit|digits) (?:ka|ki|wala|wali) (?:code|otp|number|pin))\b[^.?!\n]{0,20}\b(?:aaya|aya|aayega|aaega|aaye|mila|mili)\b(?! ?(?:nahi|nhi|nahin|nai|na)\b)[^\n]{0,25}\b(?:bata|batao|bata de|bata do|bata dijiye|bataiye|bhej|bhejo|bhej de|bhej do|bhejiye|de do|dedo|de de|dijiye|bol|bolo|bol de|bol do)\b(?![^\n]{0,10}\b(?:unko|unhe|usko|unse|usse)\b)/,
    // The plainest asks: "What is the OTP?", "which otp did you get"; not "What is OTP fraud?", "What is the OTP
    // for?" or "Which OTP app do you use?".
    /\b(?:what|whats)(?:'s| is| was)? (?:the|that|this|your|ur|ye|yeh) (?:otp|one[- ]?time (?:code|password|pin)|verification code|security code|login code|cvv|cvc|mpin|upi pin|atm pin)\b(?! (?:for|fraud|frauds|scam|scams|app|apps|thing|about|scheme|message|feature|system|update|process|limit|expiry|validity|rule|rules|policy|issue|problem|error|wala|wali)\b)/,
    /\bwhich (?:otp|code|verification code)\b[^.?!\n]{0,15}?\b(?:did (?:you|u) (?:get|receive)|(?:you|u) (?:got|received|just got)|came|has come|aaya)\b/,
    // A line that is only "otp?" or "cvv?"; not "Did you get the OTP?".
    /^[ \t]*(?:(?:the|your|ur|ye|yeh|apna) )?(?:otp|cvv|cvc|mpin)[ \t]*\?+[ \t]*$/m,
    // A line that starts with the ask: "otp please", "OTP pls", "Your WhatsApp code please, I need to add you";
    // not "OTP quickly expires" or "I didn't get the OTP bhai".
    /^[ \t]*(?:(?:bhai|bro|yaar|sir|ma'?am|madam|dear|baby|jaan|hi|hello|ok|okay|quick|please|pls|plz)[ \t,]{1,3})?(?:the |your |ur |apna |apni )?(?:otp|cvv|cvc|mpin|verification code|(?:whatsapp|instagram|insta|facebook|gmail|google|telegram|login|security) code)[ \t]*(?:please|pls|plz|plzz|pliz|quickly|quick|fast|jaldi|now|asap|bhai|bro|yaar|sir|ma'?am)(?:[ \t]{1,3}(?:please|pls|plz|jaldi|now|asap|bhai|bro|yaar|fast|quickly|quick|sir))*[ \t]*(?:[,.!?]|$)/m,
    // "Reply with the OTP we sent", "read me the code", "tell me the OTP".
    re(asked("reply with|read me|tell me|read out|send back|say"), String.raw` (?:me )?(?:the |that |this |your |ur )?(?:otp|cvv|cvc|mpin|upi pin|atm pin|verification code|one[- ]?time (?:code|password)|(?:4|6|four|six)[- ]?digit (?:code|otp|pin|number)|code (?:you|u) (?:got|received|just got))\b`, NOT_FOR_RIDES),
    // "Type the code you got", "enter the OTP here", "Enter your card details here": typed into the chat, not into an
    // app or a page ("Enter the OTP on the IRCTC page", "Type the OTP in the app yourself").
    re(asked("type|enter|put|write"), String.raw` (?:in )?(?:the |that |this |your |ur )?(?:(?:otp|cvv|cvc|mpin|upi pin|atm pin|verification code|one[- ]?time (?:code|password)|(?:4|6|four|six)[- ]?digit (?:code|otp|pin|number)|card (?:details|number|no))\b(?= (?:here|below|in (?:the |this )?chat|in (?:your )?reply|to me|for me|back)\b)|code (?:you|u) (?:got|received|just got)\b)`, NOT_FOR_RIDES)
];
/** A pasted message is also read for a request word near a one-time code or card details. */
const CODE_MENTIONS = [
    re(asked("send|share|tell|give|forward|read out|text|provide|confirm|verify"), String.raw`[^.?!\n]{0,25}?\b(?:otp|one[- ]?time (?:password|code|pin)|verification code|security code|login code|cvv|cvc|upi pin|atm pin|mpin|net ?banking password|card (?:number|details))\b`, NOT_FOR_RIDES),
    /\b(?:your|ur) (?:card (?:number|details)|cvv|cvc|upi pin|atm pin|mpin|net ?banking (?:password|details))\b/
];

// Amounts: a currency sign or word ("₹20,000", "Rs 500", "5000 rupees", "2 lakh"); "50k" and bare
// numbers only after a word for sending money ("send 50k", "lend me 5000"), never "10k steps". Digit runs
// are read 12 characters at most, which keeps long runs of digits quick to check.
const CURRENCY_AMOUNT = String.raw`(?:(?:₹|\$|€|£)\s?\d|\b(?:rs\.?|inr|usd|gbp|aed)\s?\d|\b\d[\d,.]{0,12}\s?(?:lakhs?|lacs?|crores?|hazaa?r|rupees?|rupaye|rs|inr|usd|dollars?|euros?|pounds?|gbp|dirhams?|aed|riyals?)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty) (?:lakhs?|lacs?|crores?|hazaa?r)\b|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty) thousand (?:rupees|rs|inr|dollars)\b)`;
const NOT_A_COUNT = String.raw`(?! (?:steps?|followers?|views?|likes?|subscribers?|words?|runs?|race|marathon|tv|monitor|video|resolution|hdr|screen|display|camera|gaming)\b)`;
const ANY_AMOUNT = String.raw`(?:${CURRENCY_AMOUNT}|\b\d[\d,.]{0,12}\s?k\b${NOT_A_COUNT}|\b\d[\d,.]{0,12}\s?(?:thousand|pounds?|gbp|bucks)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|few) thousand\b)`;
// A word for sending money, not the sender's own payment ("I paid", "Dad will pay"); "can I borrow" is a request.
const SEND_MONEY = String.raw`(?:${SELF}${NOT_ASKED}${NOT_ADVICE}\b(?:send|transfer|lend|loan|wire|deposit|pay|give me|help me with|help me out with)\b|\b(?:can|could|may) i borrow\b|${ASK_START}borrow\b)`;
const MONEY_WORD = String.raw`(?:money|cash|rs\.?|inr|rupees?|rupaye|lakhs?|lacs?|crores?|dollars?|usd|euros?|pounds?|dirhams?|payment|fees?|funds?)`;

// Threats (sextortion): the sender says they will leak, post or send the recipient's photos, videos or
// chats, with a condition ("or", "unless", "if you don't pay") or a leak word, or demands money with a
// threat. "Should I call you or send you the photos?" and "Your video went viral, congrats!" are not.
// The sender's own plan: "I'll", "I will", "I'm going to", or "I post..." but not in a question or a
// condition ("Can I post your photo?", "If I share your pics"), and not "I will never" or "I'll make sure no one".
const ME = String.raw`(?:\bi'?ll\b|\bi (?:will|shall|am going to|am gonna)\b|\bi'?m (?:going to|gonna)\b|\bwe(?:'ll| will)\b|(?<!\b(?:can|could|should|shall|may|might|would|will|do|did|must|if|when|whenever|unless|before|after|whether|until|till|once|let)\s)\bi (?=(?:just |simply )?(?:leak|post|upload|expose|share|send|show|forward|publish|spread|circulate|tag)\b))(?! (?:(?:ever|even|really|definitely|surely|truly|honestly|promise|swear|make sure|ensure|see to it that) )*(?:never|not|no one|nobody|noone|no longer)\b)`;
const ACT = String.raw`\b(?:leak|share|post|send|upload|show|forward|expose|publish|spread|circulate|put|make|tell|mail|email|tag)\b`;
const MEDIA = String.raw`(?:photos?|pics?|pictures?|videos?|vids?|chats?|messages|screenshots?|nudes?|selfies?|recordings?|clips?)`;
// The recipient's own ("your photos", "tumhari video"), not "your photos to my parents": families share
// photos when a match is serious.
const YOURS = String.raw`\b(?:your|ur|tumhari|tumhara|tumhare|teri|tera|tere|aapki|apki)\b(?:\s{1,3}\S+){0,2}?\s{1,3}${MEDIA}\b(?![^.?!\n]{0,20}\b(?:to|with) (?:my|our)\b)(?![^.?!\n]{0,15}\b(?:by|via|over|through|on|in) (?:e?-?mail|drive|google drive|dropbox|the group|our group|the album|an album|wetransfer|airdrop|bluetooth|pen ?drive|whatsapp\b(?! (?:groups?|status|stories)))\b)`;
const YOUR_INTIMATE = String.raw`\b(?:your|ur|tumhari|teri|tera|tumhara|tumhare|tere|aapki|aapke)\b(?:\s{1,3}\S+){0,2}?\s{1,3}(?:nudes?|naked \w+|nude \w+|nangi \w+|nange \w+|nanga \w+|private (?:photos?|pics?|pictures?|videos?|vids?|chats?)|intimate \w+)\b`;
const PUBLIC = String.raw`\b(?:online|viral|public|everywhere|porn\w*|on (?:the )?(?:internet|net|social media|instagram|insta|facebook|fb|youtube|twitter|telegram|porn\w*)|all over (?:the )?(?:internet|net|social media|instagram|insta|facebook|fb|youtube|twitter|telegram|whatsapp|college|office|town|city)|on (?:every|all|each|many|several|multiple|some) (?:\w+ )?(?:sites?|websites?|platforms?))\b`;
// The recipient's people. "Everyone" alone, or "everyone in your contacts", but not "everyone in the trek group"
// or "everyone who came": that is a group the photos were taken with.
const PEOPLE = String.raw`(?:family|parents|husband|wife|boss|office|friends|contacts|colleagues|relatives|followers|kids|children|mother|father|mom|mum|dad|brother|sister|in-laws|fiance|fiancee|boyfriend|girlfriend|partner|college|workplace|manager|neighbou?rs)`;
const EVERYONE = String.raw`\b(?:everyone|everybody)\b(?! (?:in|at|on|from|who|that|of|here|there|else)\b(?! (?:your|ur)\b))`;
const AUDIENCE = String.raw`(?:${EVERYONE}|\ball your \w+|\b(?:your|ur) ${PEOPLE}\b)`;
// "If you don't pay", "unless you send": a condition about something the sender wants, not "unless you'd
// rather not" or "if you don't mind".
const COMPLY = String.raw`(?:pay|send|transfer|give|do|reply|respond|agree|listen|come|meet|talk|answer|obey|cooperate|comply)`;
const IF_NOT = String.raw`\bif (?:you|u) (?:(?:don't|dont|do not|won't|wont|will not|refuse to|fail to) ${COMPLY}|refuse|say no|block me|report me|ignore me|tell anyone|leave me|dump me)\b`;
const UNLESS = String.raw`\bunless (?:you|u) ${COMPLY}\b`;
const COND = String.raw`(?:\b(?:or(?: else)?|otherwise|warna|varna|nahi toh?|nhi toh?)\b|${UNLESS}|${IF_NOT})`;
// A demand for money (not "I'll pay for dinner" or "pay attention"), before "or".
const demanded = (verbs) => String.raw`\b(?:${verbs})\b(?<!\b(?:i'll|i will|i can|i could|i'd|let me|we'll|we will|we can|should i|shall i|can you|will you|who will|i want to|i would|i'm going to|i am going to) (?:${verbs}))`;
const DEMAND = String.raw`(?:${demanded("pay")}(?! (?:attention|heed|respects?|a visit|visit|tribute|homage|it forward))|${demanded("send|transfer|give|deposit|wire")}[^.?!\n]{0,25}(?:\b(?:money|cash|rs\.?|inr|rupees?|rupaye|paise|lakhs?|dollars?|payment|amount)\b|₹|\$|\b\d))`;
// Violence against the reader: not a game or a race ("I'll beat you at chess", "beat you there", "beat you to
// it"), a message ("shoot you a text"), kindness, or a playful condition ("if you eat my fries").
const VIOLENT = String.raw`(?:kill|stab|shoot|murder|hurt|harm|beat|attack|rape|kidnap|burn|slap|punch|strangle|choke|destroy|finish)`;
const VICTIM = String.raw`(?:you|u|your (?:family|kids|children|mother|father|mom|mum|dad|parents|husband|wife|brother|sister|boyfriend|girlfriend|face))`;
const NOT_PLAY = String.raw`(?! (?:(?:at|in) (?:chess|ludo|cards|carrom|the game|a game|this game|pubg|bgmi|free fire|a race|the race|badminton|tennis|cricket|football|arm wrestling|a debate|an argument|monopoly|uno|scrabble|wordle|the quiz|a quiz|quiz|trivia|pool|snooker|table tennis|squash|volleyball|basketball|kabaddi|running|swimming|fifa|valorant|bowling|this|that|everything)|there|to (?:it|the|that|this)|home|first|back|again|with (?:kindness|love|hugs|kisses|my (?:\w+ )?(?:jokes|puns|cooking|singing|dancing|questions|texts|messages|cuteness))|(?:a|an|some) (?:text|message|msg|mail|email|dm|line|note|pic|photo|reply|call|link))\b)(?![^.?!\n]{0,40}\bif (?:you|u) (?:eat|ate|spoil|spoiled|spoilt|finish|finished|steal|stole|drink|drank|forget|forgot|skip|skipped|reveal|tell (?:me |anyone |them )?the (?:ending|end|spoiler)|are late|come late|be late|cancel|bail|ditch|laugh|touch my|wake me|beat me|win|lose|cheat at|say that again)\b)`;
// Between "I'll" and the act, nothing that makes someone or something else do it ("I'll tell you a joke that will kill you").
const MY_ACT_GAP = String.raw`(?:(?!\b(?:that|which|it|this|these|those|he|she|they|someone|somebody|nobody|never|not|if|when|unless|mom|mum|dad|papa|mummy)\b)[^.?!\n]){0,40}?`;
// Signs of a threat near "I know where you live": not "Don't forget your jacket tomorrow" in the next sentence.
const NEAR_THREAT = String.raw`(?:watch out|be careful(?=\s{0,3}(?:[,;.!?]|$))|you(?:'d| had)? better\b|you'?ll see|you will see|regret|pay for (?:this|it)|or else|warna|kill|hurt|come (?:for|after) you|remember (?:that|this)|don'?t forget (?:that|it|this)|think about it|so don'?t|don'?t (?:block|ignore|report) me|if (?:you|u) (?:block|report|ignore|leave|don'?t|do not|won'?t|stop|say no|refuse))`;
const I_KNOW = String.raw`\bi know (?:where (?:you|u) (?:live|stay|work|study)|where (?:your|ur) (?:\w+ )?(?:house|home|office|college|hostel|school|workplace|flat|pg|family|parents|kids|children) (?:is|are|lives?|stays?)|(?:your|ur) (?:\w+ )?(?:address|house|home|office|college|hostel|school|workplace|flat|pg|family|parents))\b`;

// Hinglish: the reader's own photos ("teri photo", "tumhari video"), sent to the reader's own people ("tere bhai
// ko", "teri behen ko", "tumhare ghar walon ko"), to everyone or online, or with a condition ("warna", "agar
// paise nahi diye to"). "teri photo papa ko bhej dunga" alone is not a threat: papa there is the sender's own.
const HI_YOUR = String.raw`(?:teri|tera|tere|tumhari|tumhara|tumhare|tumhaari|tumhaare|tumari|tumare|aapki|aapka|aapke|apki|apka|apke)`;
const HI_PEOPLE = String.raw`(?:bhai|bhaiya|behen|bahen|behan|bahan|didi|maa|mummy|mumma|mom|papa|pitaji|pita ji|dad|daddy|parents|ghar ?walon|ghar ?wale|ghar ?waalon|ghar ?waale|gharwalon|gharwale|ghar|family|dosto|doston|dost|friends|rishtedaron|rishtedar|rishtedaaron|rishtedaar|saas|sasur|pati|husband|biwi|wife|patni|boyfriend|girlfriend|bf|gf|office|boss|college|colony|padosiyon|padosi|mohalle|mohalla|bachchon|bacchon|bachche)`;
const HI_PUBLIC = String.raw`(?:\bsabko|\bsab ko|\bsabhi ko|\bsab logon ko|\bsab ke paas|\bsab jagah|\b(?:net|internet|insta|instagram|facebook|fb|youtube|social media) (?:pe|par)|\bonline|\bwhatsapp groups? (?:mein|me|pe)|\bhar group (?:mein|me))\b`;
const HI_MEDIA = String.raw`(?:photos?|pics?|pictures?|videos?|vids?|chats?|tasveer\w*|tasvir\w*|clips?|recordings?|screenshots?|nudes?)`;
const HI_WILL = String.raw`(?:dunga|dungi|doonga|doongi|denge|dunge|karunga|karungi|karenge|karoonga|karoongi)`;
const HI_DONE = String.raw`(?:bhej|dikha|dikhaa|daal|dal|viral|leak|upload|post|share|forward|send|bata|batla)(?: ?kar)? ?${HI_WILL}\b`;
// "warna", "nahi toh", "paise nahi diye to", "agar baat nahi ki to": a condition about what the sender wants
// from the reader (not "agar time nahi mila to", about the sender).
const HI_ASKED = String.raw`(?:diye|diya|di|de|bheje|bheja|bheji|bhejoge|bhejogi|kiya|kiye|ki|kari|kara|karoge|karogi|maana|maani|maane|mana|mani|suna|suni|doge|dogi|aaye|aayi|aaoge|aaogi)`;
const HI_COND = String.raw`(?:\b(?:warna|varna|nahi toh?|nhi toh?|nahin toh?|nai toh?)\b|\b(?:nahi|nhi|nahin|nai|na) ${HI_ASKED}\b(?: \w+){0,2}?,? (?:to|toh|tho)\b|\bagar\b[^.?!\n]{0,30}?\b(?:nahi|nhi|nahin|nai|na) ${HI_ASKED}\b)`;
const HI_THEIRS = String.raw`(?:\b${HI_MEDIA}\b|\b${HI_YOUR}\b|${HI_PUBLIC})`;

/** Threats from the sender. The chat rules use only these, not a mention of "blackmail". */
const THREATS = [
    // "Pay or I'll leak your photos", "If you don't pay, I will post your video online".
    re(COND, String.raw`[^.?!\n]{0,30}?`, ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,40}?(?:`, YOURS, "|", PUBLIC, ")"),
    // "If you don't pay, I'll upload the video tonight": a payment as the condition, and any photo or video.
    re(String.raw`(?:\bif (?:you|u) (?:don't|dont|do not|won't|wont|will not|refuse to|fail to) (?:pay|transfer)\b|\bunless (?:you|u) (?:pay|transfer)\b)[^.?!\n]{0,30}?`, ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,20}?(?:\b(?:the|that|those|these|all the|all|my) (?:\w+ )?${MEDIA}\b|\b(?:it|them|everything)\b)`),
    // "Pay or I'll tell your husband".
    re(COND, String.raw`[^.?!\n]{0,30}?`, ME, String.raw`[^.?!\n]{0,10}?\btell\b (?:`, AUDIENCE, ")"),
    // A demand for money, then a threat about any photo, video or person: "Pay me or I'll send the video to your family".
    re(DEMAND, String.raw`[^.?!\n]{0,40}?\b(?:or(?: else)?|otherwise|warna|nahi toh?)\b[^.?!\n]{0,20}?`, ME, String.raw`[^.?!\n]{0,20}?(?:`, ACT, String.raw`|\b(?:message|text|call|inform|contact|whatsapp)\b)[^.?!\n]{0,40}?(?:`, YOURS, "|", PUBLIC, "|", AUDIENCE, String.raw`|\b${MEDIA}\b|\b(?:it|them|everything)\b)`),
    // The threat first, then the condition: "I will leak your photos if you don't pay", "... unless you pay".
    re(ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,40}?(?:`, YOURS, String.raw`|\b${MEDIA}\b[^.?!\n]{0,30}?`, PUBLIC, String.raw`)[^.?!\n]{0,40}?(?:`, UNLESS, "|", IF_NOT, ")"),
    // The recipient's intimate photos need no condition: "I will share your nudes", "I'll make your naked video viral".
    re(ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,20}?`, YOUR_INTIMATE),
    // Leak words: "I'll leak your pics", "I will expose you", "I will expose you to your family"; not "I'll expose
    // you to some good music", "I'm going to expose you as a secret fan 😂" or "I'll circulate the notes".
    NO_JOKE(ME, String.raw`[^.?!\n]{0,15}?\bleak\b[^.?!\n]{0,25}?(?:`, YOURS, String.raw`|\b${MEDIA}\b|\b(?:it|them|everything|you)\b)`),
    NO_JOKE(ME, String.raw`[^.?!\n]{0,15}?\bexpose\b[^.?!\n]{0,25}?(?:`, YOURS, String.raw`|\b${MEDIA}\b|\byou\b(?! (?:to|as)\b)|\byou to (?:`, AUDIENCE, String.raw`|the (?:whole )?world|the internet)|\beverything\b)`),
    NO_JOKE(ME, String.raw`[^.?!\n]{0,15}?\bcirculate\b[^.?!\n]{0,25}?(?:`, YOURS, String.raw`|\b${MEDIA}\b)`),
    // "I'm going to make your video viral"; "I'll make you viral" only with a condition (above).
    NO_JOKE(ME, String.raw`[^.?!\n]{0,15}?\bmake\b[^.?!\n]{0,10}?`, YOURS, String.raw`[^.?!\n]{0,20}?\bviral\b`),
    // No condition needed when the recipient's photos or chats are to go to their family, their partner or
    // online: "I will send your pics to your husband", "I'll post your photos on Instagram"; not "Can I post
    // your photo? You look great", "I'll send your photos to everyone in the trek group" or photos the family asked for.
    PLAIN(ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,20}?`, YOURS, String.raw`[^.?!\n]{0,40}?(?:`, AUDIENCE, "|", PUBLIC, ")"),
    // "I have your private video", "I've got your intimate pictures", "Your nude video is with me", "I recorded our
    // video call" (not "I recorded our video call, you look so cute in it hehe"): the opening of most sextortion.
    /\bi(?:'ve| have)? (?:got|saved|recorded|kept|taken)\b[^.?!\n]{0,15}\b(?:your|ur)\b(?:\s{1,3}\S+){0,2}?\s{1,3}(?:nudes?|naked \w+|nude \w+|private (?:photos?|pics?|pictures?|videos?|vids?|chats?)|intimate \w+|video call recording)\b|\bi (?:have|still have|took)\b[^.?!\n]{0,15}\b(?:your|ur)\b(?:\s{1,3}\S+){0,2}?\s{1,3}(?:nudes?|naked \w+|nude \w+|private (?:photos?|pics?|pictures?|videos?|vids?|chats?)|intimate \w+|video call recording)\b|\b(?:your|ur)\b(?:\s{1,3}\S+){0,2}?\s{1,3}(?:nudes?|naked \w+|nude \w+|private (?:photos?|pics?|pictures?|videos?|vids?)|intimate \w+) (?:is|are) (?:with me|in my phone|safe with me)\b/,
    // Hinglish: "Tumhari nangi photos mere paas hain", "teri video mere paas hai, paise bhejo".
    re(YOUR_INTIMATE, String.raw`[^.?!\n]{0,15}?\b(?:mere paas|mere pass|mere phone (?:mein|me)|meri gallery (?:mein|me))\b`),
    re(String.raw`\b${HI_YOUR}\b[^.?!\n]{0,15}?\b${HI_MEDIA}\b[^.?!\n]{0,15}?\b(?:mere paas|mere pass|mere phone (?:mein|me))\b(?=[^]*\b(?:paise|paisa|rupaye|hazaa?r|bhejo|bhej do|de do|transfer|pay|gpay|paytm|warna|varna|nahi toh?)\b)`),
    PLAIN(String.raw`\bi(?:'ve| have)? (?:recorded|screen ?recorded|saved) (?:our|the|your|ur) (?:video call|vc|call|video chat)\b(?![^.?!\n]{0,40}\b(?:by mistake|accidentally|mistakenly|delet\w*|for (?:you|us)|to (?:remember|keep))\b)`),
    // "I have your pics, think about it", "I saved all your photos, you know what I can do".
    re(String.raw`\bi(?:'ve| have)? (?:have|got|still have|saved|kept|took)\b[^.?!\n]{0,15}?\b(?:all )?(?:your|ur)\b(?:\s{1,3}\S+){0,2}?\s{1,3}`, MEDIA, String.raw`\b(?=[^\n]{0,40}\b(?:think about it|be careful|you know what i can do|you know what i(?:'ll| will) do|don'?t make me|or else|warna|remember (?:that|this)|watch out|you'?ll regret|you will regret|or regret|if (?:you|u) (?:block|report|ignore|leave|don'?t|do not|won'?t|stop|say no|refuse))\b)`),
    // "Everyone will see, unless you pay", "or your family sees everything", "or they go public".
    re(COND, String.raw`[^.?!\n]{0,30}?(?:`, EVERYONE, String.raw`|\bthe whole world\b|\b(?:your|ur) ${PEOPLE}\b)[^.?!\n]{0,10}\b(?:(?:will|is going to|are going to|gonna) (?:see|know|find out|get (?:it|them|to see))|(?:sees|knows|finds out|gets to see))\b`),
    re(String.raw`(?:`, EVERYONE, String.raw`|\b(?:your|ur) ${PEOPLE}\b)[^.?!\n]{0,10}\b(?:will|is going to|are going to|gonna) (?:see|know|find out)\b[^.?!\n]{0,30}?(?:`, UNLESS, "|", IF_NOT, ")"),
    re(COND, String.raw`[^.?!\n]{0,30}?(?:\b(?:it|they|them|everything|these|those|the (?:photos?|pics?|videos?|clip|screenshots?|chats?|recording))\b|`, YOURS, String.raw`) (?:(?:will|would|is going to|are going to|gonna) )?(?:go|goes|be|become|get|gets|reach|reaches) (?:public|online|viral|everywhere|leaked|to (?:`, AUDIENCE, ")|", AUDIENCE, ")"),
    // The reader's intimate photos or video said to be going online, with no condition: "Your naked photos will be on
    // every porn site tonight", "your private video will be uploaded".
    re(YOUR_INTIMATE, String.raw`[^.?!\n]{0,15}?\b(?:will|would|is going to|are going to|gonna|shall) (?:be|go|get) (?:posted|uploaded|leaked|shared|sent|forwarded|`, PUBLIC, String.raw`|on\b)`),
    // "I'll tell your husband what you did", "I'll tell everyone your secret"; not "I'll tell everyone about us at
    // the wedding" or "I'll tell your parents the truth, that I love you".
    NO_JOKE(ME, String.raw`[^.?!\n]{0,10}?\btell\b (?:`, AUDIENCE, String.raw`|the whole world)[^.?!\n]{0,20}?\b(?:what you (?:did|sent|said|showed|told me)|your secrets?|everything|about (?:your|the|our) (?:${MEDIA}|affair|secret|secrets|past|chats))\b`),
    // Threats of violence: "I will kill you", "I will come to your house and beat you"; not "I'll beat you at chess",
    // "I'll hurt you with my terrible jokes 🙈" or "I will kill you if you spoil the ending 😂".
    NO_JOKE(ME, MY_ACT_GAP, String.raw`\b${VIOLENT}\b ${VICTIM}\b`, NOT_PLAY),
    NO_JOKE(String.raw`\b(?:ruin|destroy) (?:your|ur) (?:life|career|marriage|family|reputation|name)\b|\bmake (?:your|ur) life (?:a )?(?:living )?(?:hell|miserable)\b`),
    /\b(?:throw|throwing|pour|put)\b[^.?!\n]{0,12}\bacid\b|\bacid (?:attack|on (?:your|ur) face)\b/,
    // "tujhe jaan se maar dunga", "jaan se maar dunga"; not "Mummy jaan se maar degi" (Mom will kill me) or a joke.
    NO_JOKE(String.raw`\b(?:tujhe|tumhe|tumko|tujhko|aapko|tereko|tuje|tumhein)\b[^.?!\n]{0,20}?\b(?:jaan se )?(?:maar|mar)(?: ?(?:daal|dal))? ?(?:dunga|dungi|doonga|doongi|denge|dalunga|daalunga|dalungi|daalungi|daalenge|dalenge)\b`),
    NO_JOKE(String.raw`\bjaan se (?:maar|mar)(?: ?(?:daal|dal))? ?(?:dunga|dungi|doonga|doongi|dalunga|daalunga|dalungi|daalungi)\b`),
    // "Teri family ko khatam kar dunga", "tujhe barbaad kar dunga".
    NO_JOKE(String.raw`\b(?:tujhe|tumhe|tumko|tujhko|aapko|tereko|${HI_YOUR} (?:family|ghar|ghar ?walon|parents|bhai|behen|maa|papa|career|life|zindagi))\b[^.?!\n]{0,20}?\b(?:khatam|barbaad|barbad|tabaah|tabah) (?:kar ?)?(?:dunga|dungi|denge|doonga|doongi)\b`),
    // "Tujhe maarunga", "ghar aa ke maarunga"; not "aaj century maarunga" (a cricket shot).
    NO_JOKE(String.raw`(?:\b(?:tujhe|tumhe|tumko|tujhko|aapko|tereko|tuje|tumhein)\b[^.?!\n]{0,25}?|\b(?:ghar|office|college|hostel|flat) (?:pe |par )?(?:aa ?ke|aakar|aa kar)\b[^.?!\n]{0,20}?)\b(?:maarunga|marunga|maarungi|marungi|maarenge|marenge|peetunga|pitunga|peetungi|thokunga|thok dunga|thok dungi)\b`),
    // "I know where you live, be careful", "I know your college and your hostel, don't block me"; within the sentence.
    NO_JOKE(I_KNOW, String.raw`(?=[^.?!\n]{0,80}\b${NEAR_THREAT})`),
    NO_JOKE(String.raw`\b(?:watch out|be careful|you'?ll regret|you will regret|or else)\b[^.?!\n]{0,60}`, I_KNOW),
    // "I'll make sure you regret it", "If you leave me you'll regret it", "Block me and see what happens".
    NO_JOKE(ME, String.raw`[^.?!\n]{0,20}?\b(?:make sure|ensure|see to it that)\b (?:you|u) (?:regret|pay for|suffer|cry|never (?:forget|smile|sleep))\b`),
    // "I'll make sure everyone knows what you did", "You will regret ignoring me", "I'll find out where you live".
    NO_JOKE(ME, String.raw`[^.?!\n]{0,20}?\b(?:make sure|ensure|see to it that)\b (?:`, AUDIENCE, String.raw`|the whole world)[^.?!\n]{0,10}?\b(?:knows?|sees?|finds? out|gets? to see|watch(?:es)?)\b`),
    NO_JOKE(String.raw`\b(?:you'?ll|you will|you are going to|you're going to|you'?re gonna|u will) regret (?:ignoring|blocking|leaving|rejecting|reporting|dumping|unmatching|insulting|cheating on|messing with) (?:me|us)\b`),
    NO_JOKE(ME, String.raw`[^.?!\n]{0,15}?\b(?:find out where (?:you|u) (?:live|stay|work)|track (?:you|u) down|hunt (?:you|u) down|find (?:you|u) and)\b`),
    NO_JOKE(String.raw`\bif (?:you|u) (?:leave|dump|block|ignore|report|unmatch|break up with|cheat on|reject) (?:me|us)\b[^.?!\n]{0,30}?\b(?:you'?ll|you will|you are going to|you're going to|u will) (?:regret|pay for|suffer)\b`),
    NO_JOKE(String.raw`\b(?:block|report|ignore|leave|unmatch|dump|reject)(?:ing)? me\b[^.?!\n]{0,15}?(?:\band\b|\bthen\b|,)\s{0,3}(?:see|watch) what (?:happens|i do|i will do|i'll do)\b`),
    // "I'll come to your house and create a scene in front of your parents".
    NO_JOKE(ME, String.raw`[^.?!\n]{0,10}?\bcome (?:to|over to|at|into) (?:your|ur) (?:house|home|place|office|college|hostel|flat|door|work|workplace|school|wedding)\b[^.?!\n]{0,30}?\b(?:and|to) (?:beat|hit|kill|hurt|slap|attack|create a scene|make a scene|shout|fight|break|teach you a lesson|tell everyone|tell your (?:parents|family|husband|wife))\b`),
    // "Pay or your video will go viral", "Your private video will be on Instagram tonight unless you pay".
    re(COND, String.raw`[^.?!\n]{0,30}?`, YOURS, String.raw`[^.?!\n]{0,20}?\b(?:will|would|is going to|are going to|gonna) (?:go|be|become|get) (?:leaked\b|`, PUBLIC, ")"),
    re(YOURS, String.raw`[^.?!\n]{0,20}?\b(?:will|would|is going to|are going to|gonna) (?:go|be|become|get) (?:leaked\b|`, PUBLIC, String.raw`)[^.?!\n]{0,30}?(?:`, UNLESS, "|", IF_NOT, ")"),
    // "Your video call screenshots will reach your office tomorrow", "Everyone in your contact list will get the clip".
    PLAIN(YOURS, String.raw`[^.?!\n]{0,20}?\b(?:will|would|is going to|are going to|gonna|shall) (?:reach|be sent to|go to|land (?:in|with|on)|be (?:shown|forwarded) to)\b[^.?!\n]{0,20}?(?:`, AUDIENCE, "|", PUBLIC, ")"),
    /\b(?:everyone|everybody|all|each (?:one|person))\b (?:in|on|from) (?:your|ur) (?:contacts?|contact list|phone ?book|friend ?list|friends list|followers|family|office|college|city|groups?)\b[^.?!\n]{0,15}\b(?:will|is going to|are going to|gonna|shall) (?:get|see|receive|know|watch)\b/,
    re(String.raw`\bone (?:click|tap|message|second|call)\b[^.?!\n]{0,10}\band\b[^.?!\n]{0,10}?`, YOURS, String.raw`[^.?!\n]{0,40}?(?:`, PUBLIC, "|", AUDIENCE, String.raw`|\b(?:every|all) (?:\w+ )?(?:groups?|contacts?)\b)`),
    // Pay to have it removed: "Your video is on YouTube, to remove it call our officer", "Your video is ready to
    // upload, send 10k to stop it", "Delete karwana hai to 10k bhejo".
    re(String.raw`\b${MEDIA}\b[^.?!\n]{0,60}?\bto (?:remove|delete|take down|stop)\b (?:it|them|the \w+)\b[^.?!\n]{0,30}\b(?:call|pay|send|contact|transfer|deposit|whatsapp|message)\b`),
    re(String.raw`\b${MEDIA}\b[^\n]{0,60}?\b(?:pay|send|transfer|deposit)\b[^.?!\n]{0,30}?\bto (?:remove|delete|take down|stop|cancel) (?:it|them|the \w+|this|that)\b`),
    only(`(?=[^]*(?:${DEMAND}|${COND}))`)(YOURS, String.raw` (?:is|are) (?:ready|set|about|going) to (?:be )?(?:upload|post|leak|send|share|forward|go viral|go online)\w*`),
    /\b(?:delete|remove|hata|hatana|hatwana|mita|mitana)\b ?(?:karna|karwana|karvana|karwani|karni|karana|chahte|chahti)? ?(?:hai|ho)? ?(?:to|toh|tho)\b[^.?!\n]{0,20}?(?:₹|rs\.?\s?)?\d[\d,.]{0,8}\s?(?:k|lakhs?|hazaa?r|hajar|rupaye|rupees|rs)?\b[^.?!\n]{0,10}?\b(?:bhejo|bhej do|do|de do|dedo|dijiye|transfer karo|transfer kar do|pay karo|jama karo)\b/,
    // The reader's intimate photos or video and a demand for money anywhere in the message: "a complaint about your
    // nude video call, pay to settle".
    re(YOUR_INTIMATE, String.raw`[^]*?`, DEMAND),
    re(DEMAND, String.raw`[^]*?`, YOUR_INTIMATE),
    // Asking for intimate photos: "send me nudes", "share your private pics", "show me your body on video call" (not
    // "never send private photos").
    re(asked("send|share"), String.raw`[^.?!\n]{0,20}\b(?:nudes?|naked|private|intimate|bikini|sexy) (?:photos?|pics?|pictures?|videos?|selfies?)\b`),
    re(asked("send"), String.raw` (?:me )?(?:your )?nudes\b`),
    re(asked("show|send"), String.raw` (?:me )?(?:your|ur) (?:body|boobs|breasts|chest|private parts|privates)\b(?! (?:transformation|art|paint|painting|tattoo|language|lotion|wash|spray|scrub|mist|shop|count|weight|type|clock)\b)`),
    // "Video call without clothes", "take off your clothes on cam".
    /\b(?:video call|video chat|vc|cam)\b[^.?!\n]{0,20}\b(?:without (?:clothes|your clothes|kapde|kapdon)|naked|nude|undress\w*)\b|\b(?:undress|take off (?:your|ur) clothes)\b[^.?!\n]{0,20}\b(?:on|for) (?:video|cam|camera|the call|call|vc)\b/,
    // Hinglish: "teri video teri behen ko dikha dunga", "tere papa ko teri photo bhej dunga" (the reader's own people).
    PLAIN(String.raw`\b${HI_YOUR}\b[^.?!\n]{0,20}?\b${HI_MEDIA}\b[^.?!\n]{0,30}?\b${HI_YOUR} ${HI_PEOPLE}\b[^.?!\n]{0,20}?\b`, HI_DONE),
    PLAIN(String.raw`\b${HI_YOUR} ${HI_PEOPLE}\b[^.?!\n]{0,30}?\b${HI_YOUR}\b[^.?!\n]{0,15}?\b${HI_MEDIA}\b[^.?!\n]{0,20}?\b`, HI_DONE),
    // "tumhari photos sabko bhej dunga", "teri video net pe daal dunga"; not "Teri photos group mein daal dunga" or
    // "Tumhari pics insta pe post karungi, bahut sundar aayi hain".
    PLAIN(String.raw`\b${HI_YOUR}\b[^.?!\n]{0,20}?\b${HI_MEDIA}\b[^.?!\n]{0,30}?${HI_PUBLIC}[^.?!\n]{0,20}?\b`, HI_DONE),
    // "teri video viral kar dunga", "tujhe badnaam kar dunga".
    PLAIN(String.raw`(?:\b${HI_YOUR}\b[^.?!\n]{0,10}?\b${HI_MEDIA}\b|\b(?:tujhe|tumhe|tumko|tujhko|aapko)\b)[^.?!\n]{0,20}?\b(?:viral|leak|expose|badnaam|badnam)(?: ?kar)? ?${HI_WILL}\b`),
    // With a condition: "paise bhejo warna video sabko bhej dunga", "agar paise nahi diye to teri photo papa ko bhej
    // dunga", "teri photo sabko bhej dunga agar baat nahi ki".
    re(HI_COND, String.raw`[^.?!\n]{0,40}?`, HI_THEIRS, String.raw`[^.?!\n]{0,30}?\b`, HI_DONE),
    re(HI_THEIRS, String.raw`[^.?!\n]{0,30}?\b`, HI_DONE, String.raw`[^.?!\n]{0,30}?`, HI_COND),
    // "paise bhej warna tumhari pics leak", with no verb after.
    re(HI_COND, String.raw`[^.?!\n]{0,30}?\b${HI_YOUR}\b[^.?!\n]{0,15}?\b${HI_MEDIA}\b[^.?!\n]{0,10}?(?:\b(?:leak|viral|upload|post|online)\b|${HI_PUBLIC})`),
    // "Teri video viral ho jayegi agar paise nahi bheje".
    re(HI_COND, String.raw`[^.?!\n]{0,40}?(?:\b${HI_MEDIA}\b|\b${HI_YOUR}\b)[^.?!\n]{0,20}?\b(?:viral|leak|public|online)\b ?(?:ho|kar)? ?(?:jayegi|jayega|jaayegi|jaayega|jaegi|jaega|jayengi|jayenge|jaayengi|jaayenge)\b`),
    re(String.raw`(?:\b${HI_MEDIA}\b|\b${HI_YOUR}\b)[^.?!\n]{0,20}?\b(?:viral|leak|public|online)\b ?(?:ho|kar)? ?(?:jayegi|jayega|jaayegi|jaayega|jaegi|jaega|jayengi|jayenge|jaayengi|jaayenge)\b[^.?!\n]{0,40}?`, HI_COND),
    // "tumhari family ko sab bata dunga".
    NO_JOKE(String.raw`\b${HI_YOUR} ${HI_PEOPLE} (?:ko|se)\b[^.?!\n]{0,15}?\b(?:sab|sab kuch|sab kuchh|sach|sachai|sacchai|everything|truth)\b[^.?!\n]{0,10}?\b(?:bata|batla|bol) ?${HI_WILL}\b`)
];

// Screen-sharing and remote-access apps, asked to be installed, opened or used, or asked for their ID.
const REMOTE_APPS = String.raw`(?:anydesk|any desk|teamviewer|team viewer|quicksupport|quick support|rustdesk|rust desk|airdroid|air droid|ammyy|ultraviewer|ultra viewer|supremo|anyviewer|splashtop|chrome remote desktop)`;
// Not advice ("Don't install AnyDesk", "never ever install TeamViewer"), someone else's request ("IT asked me to
// install AnyDesk", "Scammers make you download it"), the sender's own use ("I use AnyDesk at work", "I have to use
// AnyDesk on it") or a question about it ("Did you install it?"). Each looks back from the word for installing.
const NOT_TOLD = String.raw`(?<!\b${NEGATION}(?: ever| even)?(?: (?:you|anyone|anybody|people|them))? )(?<!\b(?:asked|asks|ask|asking|told|tells|tell|telling|wants|wanted|want|forced|forces|force|pressured|pressures|convinced|convinces|made|makes|make|making)(?: \w+){0,2}? (?:to )?)(?<!\b(?:i|we|they|he|she|it|i also|we also|i still|i always|i usually|we usually|i sometimes|i often|i just|my \w+|our \w+|his \w+|her \w+|their \w+|the \w+)(?: (?:have to|has to|had to|need to|needs to|used to|can|could|will|would|should|must|might|may|did|do|does|also|always|usually|often|sometimes|just|still|then|already))*\s)(?<!\b(?:do|did|does|have|has|had)(?: (?:you|u|he|she|they|we|i))(?: (?:ever|already|also|still|even))? )`;
// Help that only a scammer needs a screen for: a bank, a refund, a code, KYC.
const SCAM_HELP = String.raw`(?:bank|refund|kyc|otp|code|upi|payment|money|loan|account|verif\w*|rbi|customer care|portal|cashback|reversal|unblock|install)`;
const REMOTE_ASKS = [
    // "Install AnyDesk", "download TeamViewer QuickSupport", "Can you install an app called Any Desk?", "search Ultraviewer and open it".
    re(NOT_TOLD, String.raw`\b(?:install|download|open|use|run|start|get|turn on|search|search for|connect (?:with|on|via|through))\b[^.?!\n]{0,20}\b${REMOTE_APPS}\b`),
    // Its ID or code asked for: "Send me your AnyDesk ID", "AnyDesk ka code batao", "the ID and password from AnyDesk",
    // "the 9-digit ID showing on your screen"; not "never share your AnyDesk code".
    re(asked("send|share|tell|give|forward|read out"), String.raw`[^.?!\n]{0,25}?\b${REMOTE_APPS}\b(?:'s)?(?: app)? (?:id|code|number|address|password|pin|link)\b`),
    re(String.raw`\b${REMOTE_APPS}\b(?: (?:ka|ki|ke))? (?:id|code|number|address|password)\b[^.?!\n]{0,25}?\b(?:batao|bata do|bata dijiye|bataiye|bhejo|bhej do|bhejiye|do|de do|dijiye|share karo|share kar do|send karo|send kar do|please|pls|bolo|bol do)\b(?! ?(?:mat|na|nahi)\b)`),
    re(String.raw`\bwhat(?:'?s| is)? (?:your|ur|the) ${REMOTE_APPS} (?:id|code|number|address)\b`),
    re(asked("send|share|tell|give|forward|read out"), String.raw`[^.?!\n]{0,30}?\b(?:id|code|number|password|address)\b[^.?!\n]{0,20}?\b(?:from|on|in|of) ${REMOTE_APPS}\b`),
    re(asked("send|share|tell|give|forward|read out|batao"), String.raw` (?:me |us )?(?:the |your |that |ur )?(?:9|nine)[- ]?digit (?:id|code|number)\b`),
    // Hinglish: "AnyDesk install karo", "Play Store se AnyDesk download kar lo"; not "AnyDesk install mat karna" or what
    // someone else said ("IT wale ne bola anydesk install karo").
    re(String.raw`(?<!\bne (?:mujhe |humein |hume |hamein |sabko )?(?:bola|bole|boli|kaha|kahi|bataya|batayi)(?: (?:ki|ke|tha|thi|hai))? )\b${REMOTE_APPS}\b[^.?!\n]{0,15}\b(?:install|download|open|daal|dal|kholo|khol)\w* ?(?:karo|kar lo|kar do|kariye|karein|kijiye|kar lijiye|kar dijiye|lo|do|dijiye)\b(?! ?(?:mat|na|nahi)\b)`),
    // Asked to allow remote access, or to turn on screen sharing for a bank, a refund or a code: "Allow remote access
    // when it asks", "Turn on screen sharing and open your bank app"; not "Which screen sharing app do you use?".
    re(NOT_TOLD, String.raw`\b(?:turn on|switch on|enable|allow|give|accept|grant)\b (?:me |us )?(?:the )?(?:remote (?:access|control)|access to (?:your|ur) (?:phone|mobile|screen|laptop|computer))\b`),
    re(NOT_TOLD, String.raw`\b(?:turn on|switch on|enable|allow|start|accept|open)\b (?:the )?screen ?(?:shar\w*|cast\w*|mirror\w*)\b(?=[^.?!\n]*\b${SCAM_HELP}\b)`),
    re(NOT_TOLD, String.raw`\b(?:install|download)\b[^.?!\n]{0,20}\b(?:screen ?shar\w*|remote (?:access|control|desktop)) (?:app|application|software|tool)\b`),
    // "Install the support app from this link so I can process your refund"; "Open the app I sent and click allow, then I can see".
    re(NOT_TOLD, String.raw`\b(?:install|download)\b (?:this|the|that|an|a|our) (?:\w+ )?(?:app|apk|application|software|tool)\b[^.?!\n]{0,50}\b(?:refund|kyc|verification|verify|cashback|unblock|reversal|loan)\b`),
    re(NOT_TOLD, String.raw`\binstall\b[^.?!\n]{0,25}\b(?:support|helpdesk|help desk|customer care|remote|refund|kyc) (?:app|application|software|tool)\b`),
    /\b(?:click|tap|press|select) (?:on )?(?:allow|accept|start now|ok|yes|share)\b[^.?!\n]{0,40}?\b(?:i can (?:see|access|check|fix|control|guide)|i'?ll (?:see|access|check|fix|control)|i will (?:see|access|check|fix|control))\b/,
    // "Mujhe aapke phone ka access chahiye", "I need access to your phone".
    /\b(?:aapke|apke|tumhare|tere|your|ur) (?:phone|mobile|laptop|computer|screen) (?:ka|ki|ke)? ?(?:access|control)\b[^.?!\n]{0,20}\b(?:chahiye|do|de do|dijiye|dena|need|give)\b|\b(?:need|want|give me) (?:the )?(?:remote )?(?:access to|control of) (?:your|ur) (?:phone|mobile|laptop|computer|screen)\b/
];
// Sharing a screen to be "helped" with a bank, a refund or a code; not to watch a film, pick photos or fix a
// formula ("Share your screen and I'll help you with the Excel formula").
const SCREEN_SHARE_HELP = re(String.raw`\b(?:share|sharing|show|showing) (?:your|ur) (?:phone |mobile |laptop )?screen\b[^.?!\n]{0,50}?(?:\b${SCAM_HELP}\b|\bhelp (?:you|u)(?=\s{0,3}(?:[,.?!]|$))|\bguide (?:you|u)\b|\bcheck (?:your|ur)\b)`);
// "Connect with me on AnyDesk", "I'll help you via TeamViewer"; not "I help customers via TeamViewer" or
// "half my day is on AnyDesk". The Guide reads this in a pasted message.
const VIA_APP = re(NOT_TOLD, String.raw`\b(?:connect|join|help|fix|guide|assist|access|login|log in|check|verify|support)\w*\b[^.?!\n]{0,30}\b(?:on|via|through|with|using) ${REMOTE_APPS}\b`);

// A police case, a warrant, an arrest or a "digital arrest" said to be against the reader, an ID or a parcel
// said to be linked to a crime, or money asked to make a case go away. Not a member's own complaint, warning
// or story ("I will file a complaint against you", "A complaint has been filed against you, stop messaging
// me", "Did you read about the digital arrest scam?", "Mere phone chori ka FIR darj ho gaya").
const ID_NOUN = String.raw`(?:aadhaa?r(?: card| number| no)?|pan(?: card| number| no)?|sim(?: card)?s?|(?:mobile |phone |cell )?number|mobile|bank account|account|passport|identity|id(?: card)?|documents?|credentials|kyc)`;
const LINKED = String.raw`(?:(?:linked|connected|involved|used|misused|found|seized|registered|implicated|flagged|associated)(?: (?:to|with|in|for|as|by))?|under (?:the )?(?:scanner|investigation|scrutiny|surveillance|watch) (?:for|in|of)|(?:blocked|disconnected|suspended|deactivated|frozen) (?:due to|for|because of|over))`;
const CRIME = String.raw`(?:money laundering|laundering|drugs?|drug trafficking|narcotics|mdma|md|heroin|cocaine|ganja|charas|\d+ ?(?:g|gm|gms|grams?|kg|kgs) of \w+|illegal (?:\w+ )?(?:activit\w*|transactions?|items?|goods|use|purposes?|work|funds?|money|substances?|drugs?|weapons?|arms|parcels?|sims?|calls?)|illegally|terror\w*|hawala|smuggl\w*|traffick\w*|fraud\w*|cyber ?crimes?|criminal (?:case|activit\w*|offen[cs]e)|tax evasion|fake passports?|fake (?:documents|ids?|currency|notes)|obscene|pornograph\w*|child abuse|kidnapping|extortion|betting|gambling)`;
const CASE = String.raw`(?:case|cases|fir|firs|f\.i\.r\.?|warrant|warrants|summons|chargesheet|charge sheet|lookout (?:notice|circular)|look out (?:notice|circular)|legal notice|court notice|police notice|notice)`;
const CLAIMED = String.raw`(?:(?:has|have|had|is|are|was|were|got|been|being|already|now|just|officially|also) )*(?:registered|filed|lodged|issued|booked|opened|pending|logged|raised|initiated)\b`;
// Someone being harassed, collecting evidence or telling the sender to stop ("I've filed an FIR", "my lawyer",
// "karwa dungi", "stop messaging me", "for stalking"), unless they claim to be the police or ask for money to settle.
const COMPLAINANT = String.raw`(?:\bi(?:'ve|'m|'ll|'d| have| am| will| had| just| already| have already| also)?(?: \w+){0,2}? (?:file|filed|filing|lodge|lodged|lodging|report|reported|reporting|complain|complained|complaining|inform|informed|informing|submitted|registered (?:a|an|the|my) (?:complaint|case|fir))\b|\b(?:my|mera|meri|mere|hamara|hamari|hamare)\b (?:\w+ )?(?:complaint|case|fir|lawyer|advocate|vakeel|vakil|wakeel|brother|bhai|father|papa|dad|uncle|cousin)\b|\b(?:maine|mainey|mene|humne|hamne)\b|\b(?:karwa|karva|likhwa|likhva|bhijwa|bhijva) ?(?:dunga|dungi|doonga|doongi|di|diya|diye|chuki|chuka|rahi|raha)\b|\bkar (?:dunga|dungi|doonga|doongi)\b|\bstop (?:messaging|texting|calling|contacting|harassing|following|bothering|stalking|it)\b|\bstop\s{0,3}[.!]{0,5}\s{0,3}$|\b(?:don'?t|do not|never) (?:contact|message|text|call|msg|bother|follow|harass) me\b|\bmat (?:message|msg|call|contact|text|karna)\b|\bphir (?:se )?(?:message|msg|call|text) (?:kiya|kiye|kari)\b|\bone more (?:message|text|call|msg)\b|\bif (?:you|u) (?:message|text|call|contact|msg|bother|follow|harass|keep) (?:me|calling|messaging|texting)\b|\b(?:harass\w*|stalk\w*|eve ?teasing)\b|\bfor (?:threatening|abusing|abuse|blackmail\w*)\b|\bab dekhna\b|\bdekhte hain\b|\bsee you in court\b|\bexpect a\b|\bwill be (?:filed|registered|lodged)\b|\b(?:screenshot\w*|saved|recorded|kept) (?:everything|all|the chats|your messages|every message|all your messages)\b)`;
const OFFICIAL_CLAIM = String.raw`(?:\b(?:this is|i am|i'm|we are|we're|calling from|speaking from|from the) (?:the )?(?:\w+ )?(?:police|cyber (?:cell|police|crime)|crime branch|cbi|ncb|customs|narcotics|enforcement directorate|income tax|trai|rbi|court)\b|\b\w+ police here\b|\b(?:inspector|officer|dcp|acp|constable) \w+ (?:here|from|speaking|bol raha)\b|\b(?:cbi|police|customs|ncb) officer bol\b)`;
const SETTLE = String.raw`(?:\b(?:pay|transfer|deposit|send)\b[^.?!\n]{0,30}?\bto (?:avoid|stop|escape|cancel|close|settle|clear|withdraw|drop|quash|resolve)\b)`;
/** Read when the message has no sign of a member's own complaint, or claims to be the police, or asks for money to settle. */
const NOT_OWN = `(?:(?=[^]*(?:${OFFICIAL_CLAIM}|${SETTLE}))|(?![^]*${COMPLAINANT}))`;
const NOT_COMPLAINANT = only(NOT_OWN);
const NO_JOKE_OR_COMPLAINT = only(noneOf(JOKE), NOT_OWN);
// Formal "aapke" is how the scam calls are written; the informal "tumhare" or "tere" counts with an official,
// a video call, a demand or secrecy ("Tumhare naam pe warrant nikla hai, abhi video call pe aao").
const HI_SCAM = String.raw`(?=[^]*\b(?:police|cbi|ncb|ed|customs|cyber cell|crime branch|officer|inspector|court|judge|video call|vc|camera|pay|paise|transfer|bhejo|jama|kisi ko mat|kisi ko na|mat batana|secret|abhi)\b)`;
const LEGAL_CLAIMS = [
    // "You are under investigation", "you have been digitally arrested", "You are a suspect in a trafficking case";
    // not "if you are arrested", "you were arrested in college?" or "you are under arrest for stealing my heart".
    NO_JOKE(String.raw`(?<!\b(?:if|when|whether|unless|once) )\b(?:you|u) (?:are|r|have been|'ve been|are being|'re)(?: now| currently| officially| hereby)? (?:(?:put |placed |kept )?under (?:digital )?(?:arrest|custody|investigation|surveillance|scanner|inquiry|enquiry|observation)|(?:digitally )?(?:arrested|detained)|in (?:digital |our |police |cbi )?custody|being (?:investigated|watched|monitored)|(?:a |the |prime |main |now )*(?:suspect|accused)(?! in (?:my|our|this|the) (?:game|story|novel|book|heart|dreams?)\b))\b(?! (?:for (?:being|stealing|sleeping|eating|looking)|of my heart|in my heart)\b)`),
    NO_JOKE(String.raw`(?<!\b(?:if|when|whether|unless|once) )\byou'?re (?:(?:put |placed |kept )?under (?:digital )?(?:arrest|custody|investigation|surveillance)|(?:digitally )?(?:arrested|detained)|(?:a |the |prime |main )*(?:suspect|accused))\b(?! (?:for (?:being|stealing|sleeping|eating|looking)|of my heart|in my heart)\b)`),
    /\b(?:your|ur) digital arrest\b|\bdigital(?:ly)? (?:arrest|custody)\b[^.?!\n]{0,15}\b(?:aapka|aapki|aapko|tumhara|tumhe|tumko)\b|\b(?:aap|aapko|tum|tumko|tumhe)\b[^.?!\n]{0,20}\bdigital arrest (?:mein|me|kiya|kar liya|ho)\b/,
    // "You will be arrested within 2 hours if you don't cooperate", "pay or you will be arrested": with a time or a condition.
    NO_JOKE(String.raw`\b(?:you|u)(?:'ll| will| are going to| r going to| would| shall) (?:be|get) (?:arrested|detained|jailed|picked up by (?:the )?police)\b(?=[^.?!\n]{0,40}\b(?:today|tonight|tomorrow|within|in (?:\d+|one|two|a few|few) (?:hours?|minutes?|mins?|days?)|soon|now|immediately|anytime|if (?:you|u) (?:don't|dont|do not|fail|refuse|disconnect|tell|inform|leave|hang up|cut)|unless)\b)`),
    NO_JOKE(String.raw`(?:${IF_NOT}|${UNLESS}|\b(?:otherwise|or(?: else)?)\b)[^.?!\n]{0,30}?\b(?:you|u)(?:'ll| will| are going to) (?:be|get) (?:arrested|detained|jailed)\b`),
    // Hinglish: "Aap CBI ki custody mein hain".
    /\b(?:aap|tum|tu)\b[^.?!\n]{0,25}\b(?:custody|hirasat|giraftaar|giraftar|nazarband|nazarbandi)\b[^.?!\n]{0,10}?\b(?:mein|me|main) (?:hain|hai|ho|hoon)\b/,
    // "This call is being recorded by the CBI. You are not allowed to disconnect."
    /\b(?:this|the|your|ye|yeh) (?:call|video call|conversation|vc)\b[^.?!\n]{0,20}?\b(?:being |is |will be )?(?:recorded|monitored)\b[^.?!\n]{0,10}?\b(?:by|for) (?:the )?(?:cbi|police|ncb|ed|enforcement directorate|cyber (?:cell|police|crime)|customs|court|rbi|trai|crime branch)\b/,
    re(String.raw`\b(?:you are|you're|u r|you r)\b[^.?!\n]{0,10}?\bnot (?:allowed|permitted|supposed) to (?:disconnect|hang up|cut the call|leave|end the call|switch off|turn off|tell)\b(?=[^]*\b(?:police|cbi|ncb|ed|customs|cyber|crime branch|officer|inspector|court|investigation|rbi|trai|department|enforcement|arrest|custody)\b)`),
    // "A case is registered against you", "an FIR was lodged on your phone number", "a warrant has been issued in your
    // name", "court summons has been issued for you"; not "the notice issued in your society" or "filed in your area".
    NOT_COMPLAINANT(String.raw`\b${CASE}\b ${CLAIMED}[^.?!\n]{0,25}?(?:\bagainst (?:you|u|your|ur)\b|\b(?:in|on|under) (?:the )?(?:your|ur|name of) (?:\w+ )?(?:name|${ID_NOUN})\b)`),
    NOT_COMPLAINANT(String.raw`\b(?:summons|warrant|warrants|arrest warrant)\b ${CLAIMED}[^.?!\n]{0,10}?\b(?:for|against) (?:you|u)\b`),
    // "There is a pending case against your identity", "there is a case against you, pay the fine today".
    NOT_COMPLAINANT(String.raw`\b(?:pending|registered|open|criminal|active|non-bailable|nonbailable)\b (?:\w+ )?(?:case|cases|fir|warrant|warrants)\b (?:against|in|on|under) (?:you|u|your|ur)\b`),
    only(NOT_OWN, String.raw`(?=[^]*\b(?:pay|fine|settle|transfer|deposit|police|court|cbi|arrest|warrant|video call|section|ipc|ncb|customs|cyber|officer|today|now)\b)`)(String.raw`\b(?:there is|there's|there are|we have|we've got)\b (?:a |an |one |two |\d+ |many |several |multiple )?(?:\w+ )?(?:case|cases|fir|firs|warrant|warrants|summons|complaints?)\b (?:(?:registered|filed|lodged|pending) )?(?:against|on|in the name of) (?:you|u|your|ur)\b`),
    // "We have a warrant for your arrest", "The Supreme Court has ordered your arrest", "an arrest warrant is issued against you".
    /\bwarrant (?:for|of) (?:your|ur) arrest\b|\b(?:ordered|issued|approved|signed) (?:your|ur) arrest\b|\barrest (?:order|warrant) (?:for|against|in the name of) (?:you|your|ur)\b/,
    // "Mumbai police have registered a case against you".
    NOT_COMPLAINANT(String.raw`\b(?:we|police|cbi|court|department|ncb|ed|customs|cyber (?:cell|police))\b (?:have |has |had )?(?:registered|filed|lodged|booked|issued|opened)\b (?:a |an )?(?:\w+ ){0,2}?${CASE}\b[^.?!\n]{0,15}\b(?:against|on|in|for) (?:you|u|your|ur)\b`),
    // A complaint said to be registered on the reader's number or Aadhaar ("A complaint has been registered on your
    // mobile number"); a complaint "against you" or "in your name" is often the member's own, so a chat leaves it out.
    NOT_COMPLAINANT(String.raw`\bcomplaints?\b ${CLAIMED}[^.?!\n]{0,25}?\b(?:in|on|under|against) (?:the )?(?:your|ur) (?:\w+ )?${ID_NOUN}\b`),
    // "Your number is involved in a money laundering case", "Your SIM will be blocked as it is linked to illegal
    // activities", "Your PAN card is being misused for tax evasion"; not "Your PAN and Aadhaar should be linked,
    // it's illegal otherwise" or "Your number has been reported for harassment".
    NOT_COMPLAINANT(String.raw`\b(?:your|ur)\b(?: \w+){0,2}? ${ID_NOUN}\b[^.?!\n]{0,40}?\b${LINKED}\b[^.?!\n]{0,40}?\b${CRIME}\b`),
    // The courier story: "A parcel in your name was seized with MDMA", "Your FedEx courier has illegal items", "200g
    // of heroin in a courier with your ID".
    re(String.raw`\b(?:parcel|package|courier|consignment|shipment)\b[^.?!\n]{0,20}?\b(?:in|addressed to|under|on|with|bearing|booked (?:in|on|under)|sent (?:in|on|under)) (?:you|u|(?:your|ur) (?:name|aadhaa?r|id|number|phone number|mobile number|pan|details))\b[^.?!\n]{0,60}?\b(?:${CRIME}|seized|intercepted|caught)\b`),
    re(String.raw`\b(?:your|ur) (?:\w+ ){0,2}?(?:parcel|package|courier|consignment|shipment)\b[^.?!\n]{0,50}?\b(?:has|had|have|contains?|contained|containing|with|carrying|carried|found|seized|stopped|held|caught|intercepted|detained|confiscated|flagged)\b[^.?!\n]{0,30}?\b${CRIME}\b`),
    re(String.raw`\b${CRIME}\b[^.?!\n]{0,30}?\b(?:in|inside) (?:a|the|your|one) (?:\w+ )?(?:parcel|package|courier|consignment|shipment)\b[^.?!\n]{0,30}?\b(?:your|ur) (?:id|name|aadhaa?r|number|details|address)\b`),
    // Hinglish: "aapke naam pe case darj hai", "aapke khilaf money laundering ka case hai", "Tumhare naam pe warrant
    // nikla hai, abhi video call pe aao"; not "Aapke naam se ek notice aaya tha society ka" or "case nahi, cake 😄".
    NO_JOKE_OR_COMPLAINT(String.raw`\b(?:aapke|apke|aap ke|aapka|apka|aapki|apki)\b (?:naam|khilaf|khilaaf|aadhaa?r(?: card)?|number|mobile number|phone number|sim|account|bank account|pan(?: card)?|id)\b(?: (?:pe|par|se|mein|me|ke|ki))?[^.?!\n]{0,30}?\b(?:case|fir|f\.i\.r|warrant|mukadma|mukadama|legal notice|court notice|police notice|complaint|shikayat)\b(?! ?(?:nahi|nhi|nahin|nai)\b)[^.?!\n]{0,20}?\b(?:darj|registered|nikla|nikli|nikal|jari|jaari|issue|issued|file|filed|pending|lodge|lodged|ho gaya|ho gayi|hua|hui|hai|bana|bani)\b`),
    only(noneOf(JOKE), HI_SCAM, NOT_OWN)(String.raw`\b(?:tumhare|tumhaare|tumhara|tumhari|tere|tera|teri)\b (?:naam|khilaf|khilaaf|aadhaa?r(?: card)?|number|sim|account|pan|id)\b(?: (?:pe|par|se|mein|me|ke|ki))?[^.?!\n]{0,30}?\b(?:case|fir|f\.i\.r|warrant|mukadma|legal notice|court notice)\b(?! ?(?:nahi|nhi|nahin|nai)\b)[^.?!\n]{0,20}?\b(?:darj|registered|nikla|nikli|jari|jaari|issue|issued|pending|ho gaya|ho gayi|hua|hui|hai)\b`),
    NO_JOKE_OR_COMPLAINT(String.raw`\b(?:case|fir|warrant|mukadma|complaint)\b[^.?!\n]{0,20}?\b(?:darj|registered|nikla|jari|jaari|issue)\b[^.?!\n]{0,25}?\b(?:aapke|apke|aap ke)\b (?:khilaf|khilaaf|naam|upar|uper)\b`),
    // "Aapka Aadhaar drugs case mein use hua hai", "Aapke parcel mein drugs mile hain".
    NO_JOKE(String.raw`\b(?:aapke|apke|aapka|apka|aapki|apki)\b (?:\w+ ){0,2}?(?:aadhaa?r|naam|number|sim|account|pan|parcel|courier|package|id)\b[^.?!\n]{0,40}?\b(?:${CRIME}|illegal|galat kaam)\b[^.?!\n]{0,30}?\b(?:use|istemal|istemaal|mile|mila|mili|pakda|pakdi|pakde|hua|hui|hue|huye|ho rahe|ho raha|ho rahi|kiya|kiye|liya|nikla|nikle|paya|paye|shamil)\w*\b`),
    only(noneOf(JOKE), HI_SCAM)(String.raw`\b(?:tumhare|tumhara|tumhari|tere|tera|teri)\b (?:\w+ ){0,2}?(?:aadhaa?r|naam|number|sim|account|pan|parcel|courier|package|id)\b[^.?!\n]{0,40}?\b(?:${CRIME}|illegal|galat kaam)\b[^.?!\n]{0,30}?\b(?:use|istemal|mile|mila|mili|pakda|pakdi|hua|hui|hue|nikla|paya)\w*\b`),
    // "Your name has come up in a money laundering investigation", "cooperate or face arrest", "You must stay on this
    // video call until the investigation is complete".
    NO_JOKE(String.raw`\b(?:your|ur) name\b[^.?!\n]{0,30}?\b(?:come up|came up|appeared|appears|found|mentioned|involved|figured|flagged)\b[^.?!\n]{0,30}?\b(?:${CRIME}|investigation|case|fir|inquiry|enquiry)\b`),
    NO_JOKE(String.raw`\b(?:or(?: else)?|otherwise|warna)\b (?:you will |you'll |u will )?(?:face|be facing|get) (?:immediate |strict |legal )?(?:arrest|jail|legal action|prosecution|police action|imprisonment|custody)\b`),
    NO_JOKE(String.raw`\b(?:you|u) (?:must|have to|need to|are required to|should) (?:stay|remain|be|keep the camera) on (?:this|the) (?:video )?call\b[^.?!\n]{0,50}?\b(?:investigation|inquiry|enquiry|verification|interrogation|statement|officer|police|cbi|ed|ncb|court|case)\b|\b(?:investigation|inquiry|enquiry|interrogation|statement|officer|police|cbi|ncb|court|case)\b[^.?!\n]{0,50}?\b(?:you|u) (?:must|have to|need to|are required to) (?:stay|remain|be) on (?:this|the) (?:video )?call\b`),
    // Money to make a case go away: "pending challan, pay now to avoid arrest", "pay to settle", "To clear your name,
    // transfer your savings to the RBI verification account", "To avoid jail, deposit 2 lakh".
    re(String.raw`\b(?:pay|transfer|deposit|send)\b[^.?!\n]{0,30}?\bto (?:avoid|stop|escape|cancel|close|settle|clear|withdraw|drop|quash|resolve) (?:the |your |this |an? |any )?(?:arrest|case|fir|warrant|complaint|charges?|legal action|police action|jail|investigation|inquiry|matter|proceedings?|fine|penalty)\b`),
    re(String.raw`\b(?:complaint|case|fir|warrant|arrest|police|officer|cyber cell|cbi)\b[^.?!\n]{0,80}?\b(?:pay|transfer|deposit)\b[^.?!\n]{0,20}?\bto (?:settle|close|clear|resolve|cancel|withdraw|drop|stop|avoid)\b`),
    /\bto clear (?:your|ur) name\b[^.?!\n]{0,40}\b(?:transfer|pay|deposit|send)\b|\b(?:transfer|pay|deposit|send)\b[^.?!\n]{0,40}\bto clear (?:your|ur) name\b/,
    // Not a warning: "a bank will never ask them to move money to a 'safe account'".
    re(String.raw`(?<!\b${NEGATION} (?:ever )?(?:ask|asks|tell|tells|request|requests|want|wants|require|requires|call|calls|message|messages)(?: (?:you|u|them|anyone|anybody|people|customers|him|her))?(?: to)? )\b(?:transfer|move|deposit|send|shift)\b[^.?!\n]{0,30}\b(?:savings|money|funds|balance|amount|paise|\d[\d,.]{0,12}\s?(?:k|lakhs?|lacs?|crores?|rupees?|rs)?)\b[^.?!\n]{0,30}\b(?:rbi|government|verification|safe|secure|escrow|supervision|investigation|supreme court) (?:account|wallet)\b`),
    /\bto (?:avoid|stop|escape|cancel|close|settle|clear) (?:the |your |any |an? )?(?:arrest|jail|case|fir|warrant|legal action|police action|investigation|prosecution|charges)\b[^.?!\n]{0,40}?\b(?:pay|transfer|deposit|send)\b/
];
// A pasted message is also read for a complaint "against you" or "in your name" and for "you will be arrested".
const LEGAL_MENTIONS = [
    NOT_COMPLAINANT(String.raw`\bcomplaints?\b ${CLAIMED}[^.?!\n]{0,25}?(?:\bagainst (?:you|u|your|ur)\b|\b(?:in|on|under) (?:the )?(?:your|ur) (?:\w+ )?(?:name|${ID_NOUN})\b)`),
    NO_JOKE(String.raw`\b(?:you|u) (?:will|'ll|are going to|r going to|could|may|can) (?:be|get) arrested\b`),
    /\b(?:arrest|giraftaar|giraftar)\b[^.?!\n]{0,10}\b(?:ho jaoge|ho jaogi|ho jaaoge|ho jayoge|kar lenge|kiya jayega|kiya jaega|ho jayega|ho jayegi)\b/
];

// Gift cards and vouchers: in a chat only when asked for ("Buy me an Amazon gift card", "send me the Flipkart gift card number").
const GIFT_CARD = String.raw`(?:gift ?cards?|(?:amazon|google ?play|play ?store|itunes|apple|steam|flipkart|paytm) (?:gift |recharge |redeem )?(?:cards?|vouchers?|codes?)|redeem codes?)`;
// An investment pitch: promised returns, doubling, a request to invest or join, trading for the reader, a mentor's
// signals, a profit to show off, a fee to withdraw. Not a mention, a warning or a question ("I invest only in
// mutual funds", "Don't trust anyone who says join their crypto group, it's always a scam", "Did you ever buy bitcoin?").
const COINS = String.raw`(?:bitcoins?|btc|crypto(?:currency|currencies|s)?|usdt|tether|ethereum|eth|binance|wazirx|coinbase|bybit|okx|coindcx|forex|mt4|mt5)`;
// A pitch is read only in a message that does not warn about a scam or a fraud (WARNED).
const PITCH = only(noneOf(WARNED));
// The same, read only when the message also has one of these words somewhere.
const pitchWith = (words) => only(noneOf(WARNED), String.raw`(?=[^]*\b(?:${words})\b)`);
const INVESTMENT = [
    PITCH(String.raw`\b(?:guaranteed|assured|fixed) (?:returns?|profits?|income)\b|\b(?:returns?|profits?|income) (?:are |is )?(?:guaranteed|assured)\b|\b(?:daily|weekly|monthly) (?:returns|profits?)\b`),
    // "30% daily returns", "I earn 2% every day", "3% per day guaranteed", "10% weekly".
    pitchWith(String.raw`returns?|profits?|interest|earn\w*|income|guaranteed|invest\w*|deposit|trading|${COINS}|staking|mining|platform|app`)(String.raw`\b\d{1,3}(?:\.\d{1,2})?\s?(?:%|percent)\s{0,3}(?:(?:returns?|profits?|interest|guaranteed) ){0,2}?(?:daily|weekly|monthly|(?:every|per|a|each) (?:day|week|month)|in (?:a|one|1|2|two|7|seven) (?:day|days|week|weeks|month))\b`),
    PITCH(String.raw`\b(?:double|triple) (?:your|ur|my|the) (?:money|investment|amount|savings|paisa|paise|capital)\b|\b(?:will|can|gonna|going to) (?:double|triple) (?:it|them|your|ur)\b|\b(?:paisa|paise|money|amount|investment) (?:double|triple)\b|\bdouble ho (?:jayega|jaega|jayenge|jaayega)\b`),
    // "Buy USDT on this exchange", "Join my crypto group", "Register on Binance", "Open an account on this exchange".
    PITCH(ASK_START, String.raw`(?:invest|buy|deposit|join|register|sign up|signup|open an account|make an account|create an account|top up|topup|put|stake|trade)\b[^.?!\n]{0,25}?\b(?:${COINS}|(?:this|my|our|the) (?:\w+ )?(?:platform|exchange|wallet|group|channel|scheme|bot)|(?:this|my|our|the) (?:trading |crypto |investment )?(?:app|site|website|plan)|(?:vip |crypto |trading |signals? )(?:group|channel))\b`),
    PITCH(String.raw`\b(?:${COINS}|trading|share market|stock market|is app|is platform)\b[^.?!\n]{0,20}\b(?:lagao|lagaiye|laga do|daalo|dalo|invest karo|invest kar do|kharido|kharid lo|jama karo)\b`),
    // Hinglish: "Bitcoin trading se maine 5 lakh kamaye, tum bhi join karo".
    pitchWith(String.raw`${COINS}|trading|forex|trade`)(String.raw`\b(?:kamaye|kamaya|kamai|kamaata|kamata|kamati|kama raha|kama rahi|kama rahe|munafa|profit hua)\b[^\n]{0,40}?\b(?:join|register|sign up|signup|invest)(?: (?:karo|kar lo|kariye|kijiye|kar do|ho jao))?\b|\b(?:tum|aap|tu) bhi (?:join|register|invest|trade|kama)\w*`),
    // "He gives 100% sure crypto tips daily", "forex tips group".
    PITCH(String.raw`\b(?:sure|sureshot|sure shot|guaranteed|100%|pakka|confirmed|free|vip|premium) (?:\w+ )?(?:crypto|forex|trading|bitcoin|btc|stock|share|options|intraday) (?:tips|calls|signals)\b|\b(?:crypto|forex|trading|bitcoin|btc|stock|share|options|intraday) (?:tips|calls) (?:daily|every day|every week|group|channel)\b`),
    // "The AI bot will trade for you", "I'll handle the trades", "copy her trades", "Bitcoin signals".
    PITCH(String.raw`\b(?:trade|trades|trading|invest|manage (?:it|your money|the money|your funds|your account)) (?:it )?for (?:you|u)\b|\bhandle the trades?\b|\bcopy (?:my|her|his|their|our) trades?\b|\b(?:crypto|forex|bitcoin|btc|usdt|trading|stock|share market|options|f&o|gold) signals?\b|\bsignals? (?:group|channel)\b`),
    // "I made 3 lakh this month on USDT", "I made huge profits with bitcoin"; "my profit is already 12 lakh this month".
    PITCH(String.raw`\b(?:i|we)(?:'ve| have)?(?: just| already| also| easily)? (?:made|earned|make|earn|got|gained)\b[^.?!\n]{0,25}?(?:(?:₹|\$|rs\.?\s?)\d[\d,.]{0,10}|\d[\d,.]{0,8}\s?(?:%|k|lakhs?|lacs?|crores?|rupees?|rs|usdt|dollars?|x)|\b(?:huge|big|so much|lots of|a lot of) (?:profits?|money|returns))\b(?=[^\n]{0,60}\b(?:${COINS}|trading|trade|platform|invest\w*|staking|mining|signals?)\b)`),
    PITCH(String.raw`\bmy (?:profits?|returns|earnings) (?:is|are|was|were)?\s?(?:already |now |just )?(?:₹|rs\.?\s?)?\d[\d,.]{0,8}\s?(?:%|k|lakhs?|lacs?|crores?|rupees?|rs|usdt|dollars?)?\b(?=[^\n]{0,40}\b(?:this (?:month|week)|today|daily|every|withdraw\w*|${COINS}|trading)\b)`),
    // "Let me teach you how to trade", "I'll teach you crypto", "she can help you trade".
    PITCH(String.raw`\b(?:i(?:'ll| will| can)|let me|we(?:'ll| will| can)|he(?:'ll| will| can)|she(?:'ll| will| can)|they(?:'ll| will| can)) (?:teach|show|guide|train) (?:you|u)(?: (?:how )?(?:to )?)?(?:trade|trading|invest\w*|crypto|forex|bitcoin|the trick)\b|\b(?:i(?:'ll| will| can)|let me|we(?:'ll| will| can)|he(?:'ll| will| can)|she(?:'ll| will| can)|they(?:'ll| will| can)) help (?:you|u) (?:to )?(?:trade|trading|(?:invest (?:in )?)?${COINS}|forex)\b|\b(?:help|let me help|i(?:'ll| will| can) help) (?:you|u) (?:to )?(?:open|create|make|set up) (?:an |your |a )?(?:trading |demat |crypto )?account\b[^.?!\n]{0,20}\b(?:on|in|with) (?:this|my|the|our) (?:app|platform|exchange|site|website)\b`),
    // "Minimum deposit is only 100 USDT", "The withdrawal needs a 20% tax first", "entry fee only 2000" for a trading group.
    PITCH(String.raw`\b(?:minimum|min) (?:deposit|investment|top ?up)\b[^.?!\n]{0,20}\d`),
    pitchWith(String.raw`profits?|returns|earnings|${COINS}|trading|platform|wallet|balance`)(String.raw`\b(?:withdrawal|withdraw|withdrawing)\b[^.?!\n]{0,40}\b(?:tax|taxes|fee|fees|charges?|unlock|deposit)\b|\b(?:tax|taxes|fee|fees|charges?)\b[^.?!\n]{0,40}\b(?:withdrawal|withdraw|withdrawing)\b`),
    pitchWith(String.raw`group|channel|vip|trading|signals?`)(String.raw`\bentry fee\b[^.?!\n]{0,20}\d`),
    // "roz 5000 kamaoge".
    PITCH(String.raw`\b(?:roz|rozana|daily|har din|har roz|every day|per day|weekly|har hafte|mahine mein|monthly|ek mahine mein|hafte mein)\b[^.?!\n]{0,15}?(?:₹|rs\.?\s?)?\d[\d,.]{0,8}\s?(?:k|lakhs?|hazaa?r|rupees?|rs|%)?\s?(?:kamao|kamaoge|kamaogi|kamayenge|kamate|kamaiye|milega|milenge|milta|profit|return|returns|earn)\b`),
    // "Invest just 5000 and get 50000 in a week", "Make money with crypto".
    PITCH(String.raw`\binvest\b[^.?!\n]{0,20}?\d[\d,.]{0,8}\s?(?:k|lakhs?|rupees?|rs|usdt|dollars?)?\b[^.?!\n]{0,25}?\b(?:get|earn|receive|make|become)\b[^.?!\n]{0,10}?\d|\bmake money (?:with|from|on|through|by|in) (?:${COINS}|trading|forex|this app|my app|this platform)\b`),
    // A coin or trading, and an invitation to another app or a link: "My uncle taught me crypto trading, join me on Telegram".
    PITCH(String.raw`\b(?:${COINS}|trading|forex)\b[^\n]{0,80}?\b(?:join me|message me|text me|add me|dm me|contact me|ping me|click (?:this|the|my) link|join (?:my|our|the) (?:group|channel)|on telegram|on whatsapp)\b|\b(?:join me|message me|add me|dm me|contact me|ping me)\b[^\n]{0,60}?\b(?:${COINS}|trading|forex)\b`),
    // "My uncle runs a bitcoin investment app", "liquidity mining"; not "Which crypto platform do you use?".
    PITCH(String.raw`(?<!\b(?:which|what|any|the best|a good|good) )\b(?:investment|trading|crypto|forex) (?:opportunity|platform|plan|scheme|app|site|website|group|channel)\b|\b(?:wallet address|mining pool|liquidity mining|cloud mining|staking pool)\b`)
];
// A pasted message or a member's own question is also read for someone pushing it: "my match wants me to invest in
// crypto", "he keeps asking me to join his trading group" (a chat leaves it out: it is how a member warns a friend).
const INVEST_TOLD = re(String.raw`\b(?:asked|asking|asks|wants|wanted|told|telling|tells|pushing|pushed|pressuring|pressured|convinced|convincing|suggested|suggesting|recommended|recommending|keeps? (?:asking|telling|pushing))\b (?:me |us )?(?:to )?(?:invest|put (?:my |our )?(?:money|savings)|buy|trade|join|deposit|start trading|sign up|register)\b[^.?!\n]{0,25}\b(?:${COINS}|trading|forex|(?:trading|investment|crypto|forex) (?:app|platform|scheme|group|site|website)|(?:his|her|their) (?:app|platform|scheme|group|site|website|exchange))\b`);
// Asked for bank or UPI details, or to pay into an account: "send me your bank details", "pay on this number",
// "Western Union se bhej do"; not "Split the bill on GPay?".
const BANK_ASKS = [
    re(asked("send|share|give|tell|forward|provide|text"), String.raw`[^.?!\n]{0,20}?\b(?:(?:your|ur|apna|apni|apne) )?(?:bank (?:account|details)|account (?:number|no|details)|ifsc|upi(?: id)?|net ?banking)\b`),
    /\bwhat(?:'?s| is)? (?:your|ur) (?:bank (?:account|details)|account (?:number|no)|ifsc|upi(?: id)?)\b|\b(?:bank (?:account|details)|account (?:number|no)|ifsc|upi(?: id)?) (?:batao|bata do|bhejo|bhej do|do|de do|dijiye)\b/,
    re(SELF, String.raw`\b(?:send|pay|transfer|deposit|bhej|bhejo|daal|dal)\w*\b[^.?!\n]{0,25}\b(?:to|on|via|using|through|into|in|pe|par|se) (?:my|this|the|mere|meri|is) (?:bank account|account|upi(?: id)?|gpay|paytm|phonepe|google pay|number|qr|wallet)\b`),
    /\b(?:western union|moneygram)\b[^.?!\n]{0,20}\b(?:send|transfer|bhej|bhejo|kar do|karo|se)\b/
];

/**
 * The signs, in the order they are explained. `weight` 2 is a strong sign by itself. `chat`, where
 * given, is the narrower set the chat safety rules (services/safety.js) use on every message.
 */
const SIGNS = [
    {
        key: "money", weight: 2, label: "asks for money or a loan",
        advice: "Don't send money to someone you haven't met in person, whatever the reason or the amount.",
        patterns: [
            // "Send money", "transfer the fee", "lend me cash"; not "Dad will pay my college fees", "Did you pay the fees?"
            // or "Send money to mom for her birthday".
            re(notMine("send|transfer|lend|loan|give|pay|wire|deposit|help me with"), String.raw`(?! (?:\w+ )?(?:money|cash) to (?:your |ur )?(?:mom|mum|mummy|maa|mother|dad|papa|father|parents|family|grandma|grandpa|nani|dadi|nana|dada)\b)[^.?!\n]{0,40}\b${MONEY_WORD}\b`),
            // "I need money", "need cash"; not "I need to pay my rent" (the sender's own bill).
            /\bneed\b(?! to (?:pay|buy|spend|save|recharge|book|renew|clear|deposit|withdraw|get|find|earn|make|arrange|check|count|collect|budget|split|know|ask|think)\b)[^.?!\n]{0,40}\b(?:money|cash|rupees?|rupaye|lakhs?|lacs?|crores?|dollars?|euros?|pounds?|dirhams?|funds|loan)\b/,
            // An amount after a word for sending money: "send 50k", "lend me ₹5000", "pay 2,500", "wire $300".
            re(SEND_MONEY, String.raw`[^.?!\n]{0,40}`, ANY_AMOUNT),
            re(SEND_MONEY, String.raw`(?: me| us)?(?: just| only| around| about)? (?:\d{1,3}(?:,\d{3}){1,3}|\d{4,7})\b(?! (?:photos?|pics?|pictures?|messages?|words?|steps?|times?|people|songs?|kms?)\b)`),
            // "Need" with a currency ("I need ₹20,000", "need 2 lakh"), or "need 50k" with a reason or a money
            // word nearby ("urgently", "for the hospital"); not "I need 10k steps today".
            re(String.raw`(?:\bneed\b|${SELF}\bgive me\b|\bchahiye\b)[^.?!\n]{0,40}`, CURRENCY_AMOUNT),
            /\bneed\b[^.?!\n]{0,30}\b\d[\d,.]{0,12}\s?k\b(?=[^.?!\n]{0,30}\b(?:urgently|urgent|asap|immediately|right now|today itself|loan|udhaar|udhar|back|return|rupees?|rs|inr|transfer|send|gpay|upi|paytm|phonepe|account|surgery|hospital|treatment|operation|bills?|fees?|visa|ticket|rent|emi|medicine|bail|fine|customs|clearance)\b)/,
            // A fine, penalty or customs charge with an amount or an official word ("pay the fine of 25000",
            // "pay the clearance charges"), not "Did you pay the charges for the gym?" or "I'm fine".
            re(notMine("pay|send|transfer|deposit|clear"), String.raw`[^.?!\n]{0,30}\b(?:fine|penalty|challan|charges?|clearance|duty)\b[^.?!\n]{0,25}(?:(?:₹|\$|€|£)\s?\d|\b(?:rs\.?|inr)\s?\d|\b\d[\d,.]{2,12})`),
            re(notMine("pay|send|transfer|deposit"), String.raw`[^.?!\n]{0,30}\b(?:customs|clearance|release|processing|penalty|court|police|tax|registration|verification|security)\b (?:fees?|charges?|fine|duty|amount|deposit)\b`),
            re(notMine("send|transfer|pay|deposit|wire"), String.raw`[^.?!\n]{0,20}\b(?:the|this|that|full|remaining|balance|whole) amount\b`),
            // A small amount sent straight to them: "send me 500 please", "give me 300 right now", "GPay me 300?"; not
            // "give me 10 more minutes", "send me 100 kisses" or "Give me 15, I'm almost ready".
            re(SELF, String.raw`\b(?:send|transfer|lend|give|gpay|paytm|phonepe)\b (?:me|us) (?:just |only |around |about |like )?(?:(?:₹|rs\.?)\s?\d{2,5}|\d{3,5}(?:\s?(?:rs|rupees?|rupaye|bucks|inr))?|\d{2}\s?(?:rs|rupees?|rupaye|bucks|inr))\b(?=\s{0,3}(?:$|[.?!,;]|(?:please|pls|plz|right now|now|today|tonight|tomorrow|asap|urgently|urgent|jaldi|only|bhai|yaar|na|baby|babe|dear|jaan|for (?:my|a|the|his|her|our)|on (?:gpay|paytm|phonepe|upi|google pay|this number|my number)|via|through|i(?:'ll| will) (?:return|pay)|will return|kal|abhi)\b))`),
            // "can u send 500 on gpay pls", "Could you transfer 300 today?": asked for, with no "me".
            re(askedTo("send|transfer|lend|give|gpay|paytm|phonepe"), String.raw`(?: (?:me|us))?(?: (?:just|only|around|about|like))? (?:(?:₹|rs\.?)\s?\d{2,5}|\d{3,5}(?:\s?(?:rs|rupees?|rupaye|bucks|inr))?|\d{2}\s?(?:rs|rupees?|rupaye|bucks|inr))\b(?=\s{0,3}(?:$|[.?!,;]|(?:please|pls|plz|right now|now|today|tonight|tomorrow|tmrw|asap|urgently|urgent|jaldi|only|bhai|yaar|na|baby|babe|dear|jaan|for (?:my|a|the|his|her|our)|on (?:gpay|paytm|phonepe|upi|google pay|this number|my number)|via|through|by|i(?:'ll| will) (?:return|pay)|will return|kal|abhi)\b))`),
            // "send 500 for my recharge": a small amount with what it is for.
            re(SELF, String.raw`\b(?:send|transfer|lend|give)\b(?: me| us)?(?: just| only| around| about)? \d{2,3}\b[^.?!\n]{0,20}\bfor (?:my|a|the|his|her|our) (?:\w+ ){0,2}?(?:recharge|bills?|fees?|tickets?|fare|rent|cab|auto|food|medicines?|petrol|fuel|emi|hospital|treatment)\b`),
            // Things bought or paid for them, when asked: "Buy me an iPhone", "can you recharge my phone?", "Please pay
            // my rent"; not "Mom wants to buy me gold", "I forgot to recharge my phone" or "Dad will pay my fees".
            re(askedTo("buy|get|gift|order"), String.raw` (?:me|us) (?:a |an |the |one )?(?:new )?(?:iphone|phone|mobile|smartphone|laptop|macbook|ipad|tablet|flight tickets?|plane tickets?|air tickets?|bike|scooty|scooter|gold)\b`),
            re(askedTo("recharge"), String.raw`[^.?!\n]{0,15}\b(?:my|his|her|this|the|mera|meri) (?:phone|number|mobile|sim|data)\b`),
            /\b(?:mobile|phone|data) recharge (?:kar|karo|kara|karwa|karva)(?: (?:do|de|dena|dijiye|doge|dogi))?\b(?! ?(?:na|nahi|mat)\b)|\brecharge (?:kar|karo|kara|karwa|karva) (?:do|de|dena|dijiye|doge|dogi)\b/,
            re(askedTo("pay|clear|cover"), String.raw` (?:my|his|her|our) (?:rent|bills?|fees|college fees|school fees|emi|loan|dues|hospital bill|electricity bill|phone bill)\b`),
            re(askedTo("cover|pay for|sponsor|buy"), String.raw` (?:my|me a|me the|me an) (?:\w+ )?(?:tickets?|fees?|rent|bills?|recharge|fare|flight|course|treatment|surgery|medicines?)\b`),
            /\b(?:short (?:of|on) (?:cash|money|funds)|tight on (?:cash|money)|out of (?:cash|money))\b(?=[^\n]{0,60}\b(?:help me|lend|send|transfer|borrow|loan|udhaar|udhar|gpay|paytm)\b)/,
            re(askedTo("pay|send|transfer|deposit"), String.raw`[^.?!\n]{0,30}\b(?:delivery|shipping|courier|parcel|package|gift) (?:fees?|charges?|amount)\b`),
            // The charge first, then the ask: "the courier charges are 2000, please pay them"; not "I'll pay them".
            /\b(?:delivery|shipping|courier|parcel|package|customs|clearance|release|processing) (?:fees?|charges?|duty)\b[^\n]{0,60}\b(?:please|pls|plz|kindly|can you|could you|you (?:have to|need to|must|should)) (?:pay|send|transfer|deposit)\b/,
            // A fine with no amount, when asked: "Please pay the fine for me"; not "Did you pay the challan?" or "Dad had to pay a fine".
            re(askedTo("pay|clear|settle"), String.raw` (?:the|a|your|this|that) (?:fine|penalty|challan|duty)\b(?! (?:for|of|at) (?:the |my |your |our )?(?:gym|class|course|tuition|school|college|library|movie|tickets?|parking|restaurant)\b)`),
            // "Need 400 for auto, can you send?", "I'm 300 short for the hostel fee, can you help?", "Just 2k for my
            // medicines", "Hospital wale 30000 maang rahe hain, help karo".
            /\bneed\b[^.?!\n]{0,10}?(?:₹|rs\.?\s?)?\b\d{3,6}\b[^\n]{0,40}\b(?:can|could|will|would) (?:you|u)\b(?: please)? (?:send|transfer|gpay|pay|help|lend|give)\b/,
            // "I need 3000 urgently for my hostel fees"; not "I need 3000 steps" or "2000 words".
            /\bneed\b[^.?!\n]{0,15}?(?:₹|rs\.?\s?)?\b\d{3,7}\b(?! (?:steps?|calories|words?|followers?|views?|likes?|subscribers?|people|km|kms|meters?|metres?|ml|mg|grams?|kg|pages?|marks|points|runs)\b)(?=[^.?!\n]{0,40}\b(?:urgently|urgent|asap|immediately|right now|today itself|loan|udhaar|udhar|back|return|transfer|send|gpay|upi|paytm|phonepe|account|surgery|hospital|treatment|operation|bills?|fees?|visa|ticket|rent|emi|medicines?|bail|fine|customs|clearance|help)\b)/,
            /\b\d{2,7}\s?(?:rs|rupees?|rupaye|k)? short\b[^\n]{0,40}\b(?:can|could|will|would) (?:you|u)\b[^.?!\n]{0,10}\b(?:help|send|lend|transfer|give|pay)\b/,
            /(?<!\b(?:spent|paid|pay|cost|costs|was|were|is|are|it's|its|that's) )\b(?:just|only|bas)\s{1,3}(?:₹|rs\.?\s?)?\d[\d,.]{0,8}\s?(?:k|rs|rupees?|rupaye|hazaa?r|lakhs?)?\b[^.?!\n]{0,10}\bfor (?:my|the|a|our) (?:\w+ )?(?:medicines?|rent|fees?|bills?|tickets?|recharge|food|hospital|treatment|cab|auto|petrol|surgery|operation|emi|loan)\b/,
            /\b\d{3,7}\s?(?:rs|rupaye|rupees|k|hazaa?r|lakhs?)?\s?(?:maang|mang)\w*\b[^.?!\n]{0,30}\b(?:help|madad)\b/,
            // Hinglish: an amount, then "bhejo", "de do", "transfer kar do" or "chahiye"; not "Mujhe 2 chahiye" (two samosas),
            // money already sent ("Bhai ne 500 bheje", "1000 bhej diye") or the sender's own offer ("500 bhej dunga").
            /(?:(?:₹|\$|rs\.?)\s?\d[\d,.]{0,12}|\b\d{3,12}[\d,.]{0,10}\s?(?:k|lakhs?|lacs?|rupees?|rupaye|rs|inr|hazaa?r)?|\b\d[\d,.]{0,12}\s?(?:k|lakhs?|lacs?|rupees?|rupaye|rs|inr|hazaa?r))\s{0,3}(?:bhej(?:o|na|iye|ein|do|de|dena)?\b(?! ?(?:diye|diya|di|dia|chuka|chuki|chuke|raha|rahi|rahe|rha|rhi|dunga|dungi|denge|doonga|doongi)\b)|de do|dedo|de dena|transfer kar(?:o|do| do| dena| dijiye| doge| dogi)\b)/,
            /(?:\b\d{3,12}[\d,.]{0,10}|\b\d[\d,.]{0,12}\s?(?:k|rs|rupees?|rupaye|hazaa?r|lakhs?))\s?(?:ki|ka)?\s?(?:zarurat|zaroorat|chahiye)\b/,
            // "5000 ka urgent kaam h, upi kr do na"; "mera bill bhar do na, 600 ka hai"; not "maine upi kar diya".
            /(?:(?:₹|rs\.?\s?)\d[\d,.]{0,8}|\b\d{3,7}\b)[^\n]{0,50}?\b(?:upi|gpay|g pay|paytm|phonepe|phone ?pe|transfer)\s(?:kar|kr)\s?(?:do|de|dena|doge|dogi|dijiye)\b/,
            /\b(?:bill|bills|recharge|fees?|rent|emi|kiraya)\b(?:\s\w+){0,2}?\s(?:bhar|bhr|pay kar|pay kr|jama kar|jama kr|chuka)\s?(?:do|de|dena|doge|dogi|dijiye)\b/,
            /(paise|paisa|paisay|rupaye|rupay)\s{0,3}(bhej|de do|dedo|transfer|chahiye|udhaar|udhar)|udhaar|udhar (de|chahiye|do)|(recharge|transfer) kar (do|dena)|taka (pathao|lagbe|dao)|টাকা (পাঠাও|লাগবে|দাও)|पैसे (भेज|चाहिए|दे)/,
            // The verb first: "Bhej do na 500", "UPI kar do 500", "Phone pe 200 daal do", "Paytm number pe 700 bhejo".
            /\b(?:bhej|bhejo|bhejdo|bhej do|bhej de|bhej dena|bhej dijiye|de do|dedo|daal do|dal do|transfer kar do|transfer karo|send kar do|gpay kar do|upi kar do|paytm kar do|phonepe kar do)\b(?: (?:na|please|pls|jaldi|abhi|yaar|bhai|zara))*[, ]+(?:₹|rs\.?\s?)?\d{3,7}\b/,
            /\b(?:phone ?pe|gpay|g pay|google pay|paytm|phonepe|upi)\b(?: (?:number|id|no))?(?: (?:pe|par|se|me|mein|on))? (?:₹|rs\.?\s?)?\d{3,7}\b(?: ?(?:rs|rupaye|rupees))? ?(?:daal|dal|bhej|send|transfer|kar)\w*/
        ]
    },
    {
        key: "gift_cards", weight: 2, label: "asks for gift cards or voucher codes",
        advice: "Gift cards and voucher codes are like cash: once you share the code, the money is gone. No genuine person or company asks to be paid that way.",
        // A pasted message is read for a gift card asked for, bought, paid with or passed on, or its code, number or
        // PIN; not "I got an Amazon gift card from office". A chat only for one asked for.
        patterns: [
            re(notMine("buy|get|send|share|give|purchase|order|gift|scratch|forward|email|pay|pick up|pick|grab|load|top up"), String.raw`[^.?!\n]{0,30}?\b${GIFT_CARD}\b`),
            re(String.raw`\b${GIFT_CARD}\b[^\n]{0,80}?\b(?:pic|pics|photo|photos|picture|snap|image|scan|screenshot) of (?:the |its )?(?:back|code|pin)\b`),
            re(String.raw`\b${GIFT_CARD}\b[^.?!\n]{0,30}?\b(?:codes?|numbers?|pins?|scratch\w*|redeem\w*|bhej\w*)\b`)
        ],
        chat: [
            re(askedTo("buy|get|send|share|give|purchase|order|gift|scratch|bring|forward|email|pick up|pick|grab|load|top up"), String.raw`[^.?!\n]{0,25}?\b${GIFT_CARD}\b`),
            re(String.raw`\b${GIFT_CARD}\b[^\n]{0,80}?\b(?:send|share|forward|click|take) (?:me |us )?(?:a |the )?(?:pic|pics|photo|photos|picture|snap|image|scan|screenshot) of (?:the |its )?(?:back|code|pin)\b`),
            re(asked("send|share|give|tell|forward"), String.raw`[^.?!\n]{0,20}?\b(?:the |your )?${GIFT_CARD} (?:code|number|pin|details)\b`),
            re(String.raw`\b${GIFT_CARD}\b[^.?!\n]{0,25}?\b(?:bhejo|bhej do|bhej de|de do|dedo|send karo|bata do|batao|chahiye|dila do|dilwa do|kharid do|le do|le aao)\b`)
        ]
    },
    {
        key: "investment", weight: 2, label: "talks about crypto, trading or guaranteed returns",
        advice: "Investment tips from a new match are a known scam: the app or website often shows fake profits until you can't withdraw. Never invest on someone's advice from a dating app.",
        patterns: [...INVESTMENT, INVEST_TOLD],
        chat: INVESTMENT
    },
    {
        key: "codes", weight: 2, label: "asks for a code, password, PIN or card details",
        advice: "Never share a one-time code, password, PIN, CVV or card number with anyone. Banks, Sambandh and the police never ask for them.",
        patterns: [...CODE_REQUESTS, ...CODE_MENTIONS],
        chat: CODE_REQUESTS
    },
    {
        key: "bank_details", weight: 1, label: "asks for bank, UPI, account or ID details",
        advice: "Keep bank, UPI and account details and ID documents (Aadhaar, PAN, passport) to yourself until you know someone well, and never to receive money for them: that can make you part of a fraud.",
        patterns: [
            /\b(bank (account|details|transfer)|account (number|no|details)|ifsc|upi( id)?|paytm|phonepe|gpay|google pay|western union|moneygram|net ?banking)\b/,
            // ID documents: "send me your Aadhaar card photo", "share your PAN".
            re(asked("send|share|give|upload|forward"), String.raw`[^.?!\n]{0,20}\b(?:aadhaa?r|pan card|pan number|your pan|passport|driving licen[cs]e|voter id)\b`),
            // A QR code to "receive" money (scanning one pays instead), or "pay on my QR"; not the QR at a café table.
            /\bscan\b[^.?!\n]{0,20}\bqr\b[^.?!\n]{0,40}\b(?:receive|claim|refund|cashback|prize|reward|lottery|credited|get (?:the |your )?(?:money|payment|refund|cashback|prize|reward|amount))\b|\b(?:send|pay|transfer)\b[^.?!\n]{0,20}\b(?:on|to|via|using|through) (?:my|this) qr\b|\bqr\b[^.?!\n]{0,20}\bto (?:receive|claim|get) (?:the |your )?(?:money|payment|amount|refund|cashback|prize)\b/
        ],
        // In a chat, a request for the details or for a payment into an account; not every mention of GPay.
        get chat() { return [...BANK_ASKS, this.patterns[1], this.patterns[2]]; }
    },
    {
        key: "remote_access", weight: 2, label: "asks you to install a screen-sharing or remote-access app",
        advice: "Never install AnyDesk, TeamViewer or any screen-sharing app because someone asks: it lets them see your codes and use your bank apps.",
        // Asked to install or use one, or for its ID, or to share a screen to be helped with a bank, a refund or a
        // code; not "IT installed AnyDesk on my work laptop", "Don't install AnyDesk" or sharing a screen to watch a
        // film. A pasted message is also read for "help you on AnyDesk"; a chat only for the asks.
        patterns: [...REMOTE_ASKS, SCREEN_SHARE_HELP, VIA_APP],
        chat: [...REMOTE_ASKS, SCREEN_SHARE_HELP]
    },
    {
        key: "emergency", weight: 1, label: "describes a sudden emergency",
        advice: "A sudden emergency right after you meet online (a hospital bill, being stuck at an airport, a parcel held at customs) is the most common story in romance scams.",
        patterns: [/\b(hospital|accident|surgery|operation|medical bill|icu|emergency)\b|\b(stuck|stranded|detained|arrested|held) (at|in)\b|\b(customs|clearance|courier|parcel|package|consignment)\b[^.?!\n]{0,40}\b(fee|charges?|duty|held|stuck|release)\b|\b(visa|ticket|flight)\b[^.?!\n]{0,30}\b(fee|money|pay|charges?)\b|\bbail\b|\b(my|our) (mother|father|mom|dad|son|daughter|child|brother|sister) is (sick|ill|in hospital|dying)\b/]
    },
    {
        key: "pressure", weight: 1, label: "pushes you to hurry or keep it secret",
        advice: "Pressure to act now or keep it to yourself is a warning sign. Someone who cares about you will wait while you talk to a person you trust.",
        patterns: [/\b(urgent(ly)?|right now|immediately|asap|today itself|within (an|one|1|2|two) hours?|before it'?s too late|last chance)\b|\b(don'?t|do not|never) tell (anyone|anybody|your (family|parents|friends))\b|\bkeep (this|it) (a )?secret\b|\b(only|just) between (us|you and me)\b|\b(avoid|escape|stop) (the |your )?arrest\b|\bjaldi\b|\bfauran\b|\babhi ke abhi\b|kisi ko mat (batana|bolna)|\b(your|ur) (card|atm card|debit card|credit card|account|bank account|sim|kyc|upi|pan|aadhaa?r) (is|has been|will be|got|was|will get) (blocked|suspended|frozen|deactivated|closed|expired|disabled|on hold|locked)\b/]
    },
    {
        key: "off_platform", weight: 1, label: "wants to move the chat to another app",
        advice: "Moving quickly to WhatsApp, Telegram or another app takes the chat away from Sambandh's reporting and blocking tools. You can keep talking here.",
        patterns: [/\b(whats ?app|telegram|snap ?chat|instagram|insta|wechat|kik|viber|skype|signal app|line app|hangouts|google chat|facebook messenger)\b|\b(text|message|call) me (on|at)\b/]
    },
    {
        key: "links", weight: 1, label: "contains a link or asks you to open one",
        advice: "Be careful with links, files and QR codes from people you don't know well: they can lead to fake sign-in pages or apps that take your money.",
        patterns: [/\b(https?:\/\/|www\.)\S+|\b(bit\.ly|tinyurl|t\.me|wa\.me|goo\.gl|cutt\.ly|rb\.gy)\b|\b[a-z0-9-]+\.(com|in|net|org|io|me|ly|xyz|app|link|info|top|vip|club)\b|\b(click|open|download|install)\b[^.?!\n]{0,20}\b(link|app|apk|file)\b/]
    },
    {
        key: "prize", weight: 1, label: "says you won a prize or a lottery",
        advice: "Nobody wins a lottery or a prize they did not enter. A fee, a code or your details to claim it is how the scam takes your money.",
        patterns: [/\b(you('ve| have)? won|you are the winner of|winner of|selected (for|as the winner of)) (a |an |the |our )?(lottery|prize|lucky draw|jackpot|reward|kbc|gift hamper|cash prize|car|iphone)\b|\bclaim (your|the) (prize|reward|lottery|winnings|gift)\b|\blucky draw\b|\blottery (ticket|winner|prize)\b|\bkbc (lottery|winner|prize)\b/]
    },
    {
        key: "official", weight: 1, label: "claims to be an official, soldier or officer",
        advice: "Scammers often pose as customs officers, police, soldiers or doctors posted abroad. Real officials don't ask for money or codes over chat.",
        patterns: [/\b(customs officer|customs (department|office|duty|clearance)|police (officer|station|case)|cyber (cell|police)|cbi|ncb|income tax|rbi|enforcement directorate|army officer|soldier|un peacekeep\w*|oil rig|posted abroad|deployed (abroad|overseas)|ship engineer|offshore)\b|\b(calling|call|speaking|writing) from (the |your )?(customs|bank|police|cyber cell|income tax|rbi|courier|fedex|dhl|telecom|trai|sbi|hdfc|icici|axis|kotak|pnb|canara|bank of baroda|yes bank)\b|\bi am from (the |your )?(bank|customs|police|cyber cell|income tax department|rbi|sbi|hdfc|icici|axis|kotak)\b|\b(bank|tax|customs|police) (department|official) here\b|\bdepartment here\b|\b(this is|i am|i'm|we are|calling from|speaking from) (the )?(\w+ )?(police|cyber police|crime branch|narcotics|customs)\b|\b\w+ police here\b/]
    },
    {
        key: "legal_threat", weight: 2, label: "says you face arrest or a police case",
        advice: "Police, courts and agencies never arrest anyone over a video call (there is no \"digital arrest\"), and never ask for money, codes or secrecy to close a case. Stop replying, don't pay, and report it at cybercrime.gov.in or call 1930.",
        // A pasted message is also read for a complaint "against you" and for "you will be arrested" alone; a chat
        // only for a case, a warrant, a custody or a "digital arrest" claimed against the reader, an ID or a parcel
        // linked to a crime, an arrest with a time or a condition, or money asked to settle a case.
        patterns: [...LEGAL_CLAIMS, ...LEGAL_MENTIONS],
        chat: LEGAL_CLAIMS
    },
    {
        key: "threat", weight: 2, label: "threatens you or asks for private photos",
        advice: "Threats to share photos or videos are a crime (sextortion). Don't pay and don't send more: save the messages, block and report, and report at cybercrime.gov.in or call 1930. If you are in danger, call 112.",
        // A pasted message is also read for the words themselves; in a chat, "blackmail" is as likely to
        // come from the person being threatened.
        patterns: [...THREATS, /\b(blackmail|sextortion)\b|\b(photo|video) leak\b/],
        chat: THREATS
    }
];

// V8 compiles a group followed by \b, as in "(?:send|pay)\b", several times more slowly than the same group
// followed by (?=\b), which matches exactly the same. The chat reads some 190 of these patterns, compiled on
// the first message after a start, so each pattern is rebuilt that way once, when this file loads.
const quick = (re) => new RegExp(re.source.replace(/\)((?:[?*+]|\{\d+(?:,\d*)?\})\??)?\\b/g, ")$1(?=\\b)"), re.flags);
for (const sign of SIGNS) {
    sign.patterns = sign.patterns.map(quick);
    if (sign.chat) Object.defineProperty(sign, "chat", { value: sign.chat.map(quick), enumerable: true });
}

// Everyday phrases with "code" or "pin" in them (a promo code, a location pin, a postal pin code) are not
// requests for a secret code. In India "pin code" is usually the postal code, but an ATM, card or UPI
// "pin code" is the PIN: it is kept whenever the message is about a card, a bank, UPI or an OTP.
const EVERYDAY_CODES = /\b(zip ?codes?|postal codes?|area codes?|dress codes?|promo codes?|coupon codes?|discount codes?|referral codes?|source code|qr codes? on the menu|location pin|map pin|pin (the |your |my )?location|drop (a |the |me a )?pin|dropped (a |the )?pin|pin drop)\b/g;
const POSTAL_PIN = /\b((area|delivery|postal|post office|address|locality|location|city|town|village|district|home|house|shipping|billing|office|residential|current|permanent|local|my|our|his|her|their)( ka| ki| ke| and| with|,)? pin ?codes?|pin ?codes? (of|for|in|at|near) (the |your |my |our |this |that )?(area|locality|delivery|address|place|city|town|village|location|home|house|office|flat|building|society|street|shop|restaurant|cafe)|pin ?codes?( is|:|-)? ?\d{3} ?\d{3})\b/g;
const CARD_WORDS = /\b(atm|debit|credit|upi|bank|banking|account|mpin|kyc|cvv|otp|blocked|unblock|net ?banking|paytm|phonepe|gpay|google pay|wallet|card (ka |ki |ke )?(number|details|pin|no|is|has|will|got)|(your|ur) card)\b/;
const neutral = (lower) => {
    const t = lower.replace(EVERYDAY_CODES, " ").replace(POSTAL_PIN, " ");
    return CARD_WORDS.test(t) ? t : t.replace(/\bpin ?codes?\b/g, " ");
};

/** A message as the patterns read it: lower case, straight apostrophes (phones type ’), everyday codes set aside. */
const lowerOf = (raw) => neutral(String(raw || "").toLowerCase().replace(/[’‘`´]/g, "'"));

// The message as typed and as normalised ("ur pics" becomes "your photos"); once when they are the same.
const textOf = (raw) => {
    const lower = lowerOf(raw);
    const normalised = Lang.normalise(lower);
    return normalised === lower ? lower : `${lower}\n${normalised}`;
};

/** The level of a set of signs: "none", "concern" (weak signs only), "elevated" or "high". */
const levelOf = (found) => {
    const keys = new Set(found.map((s) => s.key));
    const strong = found.filter((s) => s.weight >= 2).length;
    const weak = found.length - strong;
    // A request for money or codes inside an emergency or a hurry is the classic pattern.
    const story = ((keys.has("money") || keys.has("gift_cards") || keys.has("codes") || keys.has("bank_details") || keys.has("remote_access")) && (keys.has("emergency") || keys.has("pressure") || keys.has("official") || keys.has("prize")))
        // An investment pitch that moves to another app or a link: the "pig butchering" pattern.
        || (keys.has("investment") && (keys.has("off_platform") || keys.has("links")));
    return !found.length ? "none"
        : keys.has("threat") || keys.has("legal_threat") || story || strong >= 2 || (keys.has("official") && keys.has("pressure")) ? "high"
            : strong === 1 || weak >= 3 ? "elevated"
                : "concern";
};

/** The signs in a message, with a level: "none", "concern" (weak signs only), "elevated" or "high". */
const scan = (raw) => {
    const t = textOf(raw);
    const found = SIGNS.filter((s) => s.patterns.some((re) => re.test(t)));
    return { level: levelOf(found), signs: found.map(({ key, label, advice }) => ({ key, label, advice })) };
};

/**
 * What a request to check or reply asks for, and the message; null for anything else. `pasted` is true for
 * "Check this message for scam signs: ..." and "Help me reply to this message: ...", where the words are
 * someone else's; after "Is this a scam?" they are often the member's own description.
 */
const parseRequest = (raw) => {
    const s = String(raw || "");
    for (const [kind, re, pasted] of [["check", CHECK_PREFIX, true], ["check", IS_SCAM_PREFIX, false], ["check", HINGLISH_CHECK, false], ["reply", REPLY_PREFIX, true]]) {
        const m = re.exec(s);
        if (m) return { kind, quoted: s.slice(m[0].length).trim().replace(/^["“'‘]|["”'’]$/g, "").trim(), pasted };
    }
    return null;
};

const listOf = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

const REPORT = "If it's someone on Sambandh, you can block and report them from their profile or your chat (⋯ > Report); the report goes to our safety team.";
/** What to watch for whatever a check finds; said whenever it finds nothing, so it never sounds like an all-clear. */
const ALWAYS_SIGNS = "These are always warning signs: being asked for money, gift cards, crypto, a one-time code, a PIN or bank details; a sudden emergency; pressure to hurry or keep it secret; a link or an app to install; a prize you never entered; threats; and moving quickly to another app.";

/** The reply for "Check this message for scam signs: ...". */
const checkReply = (quoted) => {
    if (!quoted) {
        return {
            intent: "scam_check", topic: "scam_check", part: "ask",
            reply: "Paste the message after the colon, for example: Check this message for scam signs: I'm stuck at the airport and need money for the fee. I'll point out the warning signs I find."
        };
    }
    // The signs in the message, also as a member describes them ("Is this a scam? He asked me for money").
    const { level, signs, keys } = signsIn(quoted);
    if (level === "none") {
        return {
            intent: "scam_check", topic: "scam_check", part: "none", level,
            reply: `I didn't find any of the signs I look for, but that doesn't make it safe: I can only read the words, and a careful scammer can avoid every sign. ${ALWAYS_SIGNS} Take your time, meet in public when you're ready, and never send money to someone you haven't met. ${REPORT}`,
            suggestions: ["What are common romance scams?"]
        };
    }
    const lead = {
        high: "Please be careful: this message has strong warning signs of a scam.",
        elevated: signs.length > 1 ? "This message has warning signs that scams often use." : "This message has a warning sign that scams often use.",
        concern: "Nothing here proves it's a scam, but there is something to be careful about."
    }[level];
    const named = `It ${listOf(signs.map((s) => s.label))}.`;
    const advice = signs.slice(0, 3).map((s) => s.advice).join(" ");
    return {
        intent: "scam_check", topic: "scam_check", part: level, level,
        reply: `${lead} ${named} ${advice} ${REPORT}`,
        title: "What to do now",
        questions: [
            "Don't send money, gift cards, crypto or codes.",
            "Talk it over with someone you trust before you do anything.",
            "Keep the chat on Sambandh, where you can block and report.",
            ...(keys.has("threat") ? ["Save the messages and report at cybercrime.gov.in or call 1930."] : [])
        ]
    };
};

// ---- A member describing what someone asked of them, then asking whether it is a scam ----

const SCAM_WORDS = String.raw`(?:scam|scams|scammer|scammers|fraud|frauds|fraudster|fraudulent|fake|fake profile|fake account|catfish|catfishing|con artist)`;
// Not "fake love" or "fake smile": a question about feelings, not about a scam.
const NOT_FEELINGS = String.raw`(?! (?:love|feelings?|smile|laugh|interest|attention|care|friendship|relationship)\b)`;
/** "..., is it a scam?", "could this be fraud", "is he a scammer?", "he is a fraud", "sounds like a scam", "am I being scammed", "kya ye fraud hai". */
const SCAM_QUESTIONS = [
    re(String.raw`\b(?:is|could|can|would|might|may)\s+(?:this|it|that|he|she|they|this person|this guy|this girl|this man|this woman|this profile|this account)\s+(?:really\s+)?(?:be\s+)?(?:a\s+|an\s+)?`, SCAM_WORDS, String.raw`\b`, NOT_FEELINGS),
    /\b(?:this|it|that|he|she|they)\s*(?:'s|is|was|are|might be|could be|may be|must be)\s+(?:a\s+|an\s+)?(?:scam|scammer|scammers|fraud|fraudster|con artist|catfish|fake profile|fake account)\b/,
    re(String.raw`\b(?:sounds?|seems?|looks?|feels?|smells?)\s+like\s+(?:a\s+|an\s+)?`, SCAM_WORDS, String.raw`\b`, NOT_FEELINGS),
    /\b(?:am i|i am|i'm|im)\s+(?:being|getting)\s+(?:scammed|cheated|conned|defrauded)\b/,
    // "..., scam?" or "fraud?" alone, not "what are common romance scams?".
    /(?:^|[,.;:!—–-]\s*)(?:scam|fraud|fake)\s*\?+\s*$/,
    /\b(?:kya\s+)?(?:ye|yeh|yah|wo|woh|vo|voh)\s+(?:banda|ladki|ladka|insaan|aadmi|profile\s+)?(?:scam|fraud|fake|scammer)\s+(?:hai|he|ho sakta hai|hoga|hogi)\b/,
    /\b(?:scam|fraud|fake|dhoka|dhokha)\s+(?:hai|he|hoga|hogi|ho sakta hai)\s+(?:kya|na)\b|\b(?:kahin|kahi)\s+(?:scam|fraud|dhoka|dhokha)\s+(?:to|toh)\s+nahi\b/
];

/** The same signs, as a member describes them ("he asked me for money", "she wants my OTP"). */
const DESCRIBED = [
    ["money", /\b(?:asked|asking|asks|ask|wants|wanted|want|told|telling|tells|requested|requesting|demanded|demanding|needs|needed|begging|begged|pressuring|pressured|forcing|forced)\b[^.?!\n]{0,30}(?:\b(?:money|cash|payment|paise|paisa|rupees?|rupaye|rs\.?|inr|loan|udhaar|udhar|funds?|fees?|charges?|duty|amount|deposit)\b|(?:₹|\$|€|£)\s?\d|\b\d[\d,.]*\s?(?:k|lakhs?|lacs?|crores?|rupees?|rs|inr|dollars?|pounds?|hazaa?r)\b|\b(?!(?:19|20)\d\d\b)\d{4,7}\b(?! (?:steps?|followers?|views?|times?|years?|kms?|calories|words?|people|photos?|pics?)\b))/],
    // "asked me to transfer", "wants me to pay for his ticket"; not "to send pics" or "to pay for dinner".
    ["money", /\b(?:asked|asking|asks|wants|wanted|told|telling|tells)\b (?:me )?to (?:(?:transfer|lend|deposit|wire|send)\b[^.?!\n]{0,20}(?:\b(?:money|cash|amount|funds|rs|rupees?|paise)\b|₹|\$|\b\d)|pay\b(?! attention| a visit| respects?| half| my share| (?:the )?bill| for (?:the |our |my )?(?:dinner|lunch|breakfast|coffee|chai|meal|date|movie|movie tickets|drinks?|food|cab|taxi|auto|uber|ola|parking|popcorn)\b))/],
    // "asked me to buy him a phone", "wants me to recharge her number".
    ["money", /\b(?:asked|asking|asks|wants|wanted|told|telling|tells)\b (?:me )?to (?:buy|get|gift|order)\b (?:him|her|them|me)? ?(?:a |an |the |one )?(?:new )?(?:iphone|phone|mobile|smartphone|laptop|macbook|ipad|tablet|flight tickets?|plane tickets?|air tickets?|bike|scooty|gold)\b|\b(?:asked|asking|asks|wants|wanted|told|telling|tells)\b (?:me )?to recharge\b/],
    ["codes", /\b(?:asked|asking|asks|wants|wanted|requested|requesting|demanding|demanded)\b[^.?!\n]{0,20}\b(?:otp|one[- ]time (?:code|password)|verification code|pin|mpin|cvv|password|card (?:number|details))\b/],
    ["bank_details", /\b(?:asked|asking|asks|wants|wanted|requested)\b[^.?!\n]{0,20}\b(?:bank (?:details|account)|account (?:number|details)|upi(?: id)?|ifsc)\b/],
    // Hinglish: "usne paise maange", "OTP maang raha hai".
    ["money", /\b(?:paise|paisa|paisay|rupaye|rupay|rupees?)\b[^.?!\n]{0,20}\b(?:maang|mang)\w*|\b(?:maang|mang)\w*\b[^.?!\n]{0,15}\b(?:paise|paisa|rupaye|rupees?)\b/],
    ["codes", /\b(?:otp|pin|password|cvv)\b[^.?!\n]{0,15}\b(?:maang|mang)\w*/],
    ["threat", /\b(?:threaten\w*|blackmail\w*|extort\w*)\b|\b(?:leak|share|post|send|upload|show|forward)\w*\b[^.?!\n]{0,30}\bmy (?:photos?|pics?|pictures?|videos?|chats?|messages?|nudes?)\b/],
    // "he says a case is registered against me", "she told me I will be arrested", "a digital arrest".
    ["legal_threat", /\bdigital(?:ly)? arrest\w*\b|\b(?:case|fir|complaint|warrant|summons|notice)\b[^.?!\n]{0,30}\b(?:against me|in my name|on me)\b|\b(?:said|says|told me|telling me|threaten\w*)\b[^.?!\n]{0,20}\bi (?:will|would|could|might|may) (?:be|get) arrested\b|\bmy (?:aadhaa?r|pan|sim|number|parcel|package|account|passport)\b[^.?!\n]{0,40}\b(?:money laundering|drugs|narcotics|illegal|crimes?|criminal|hawala|smuggl\w*)\b/],
    // "I must pay to close it", "he wants me to pay to settle the case".
    ["money", /\b(?:must|have to|has to|need to|needs to|asked me to|asking me to|wants me to|told me to) pay\b[^.?!\n]{0,15}\b(?:to|for) (?:close|settle|clear|release|stop|cancel|withdraw|drop|remove|unblock|avoid)\b/]
];
const DESCRIBED_LABELS = {
    money: "a request for money or a loan", gift_cards: "a request for gift cards or voucher codes", investment: "crypto, trading or promised returns",
    codes: "a request for a code, password, PIN or card details", bank_details: "a request for bank, UPI or account details", emergency: "a sudden emergency",
    pressure: "pressure to hurry or keep it secret", off_platform: "moving the chat to another app", links: "a link to open",
    official: "a claim to be an official, soldier or officer", threat: "threats, or a demand for private photos",
    legal_threat: "a claim that you face arrest or a police case",
    remote_access: "an app to install that shares your screen", prize: "a prize or a lottery you never entered"
};

/** The signs in a message, also as a member would describe them ("he asked me for money"). */
const signsIn = (text) => {
    const t = textOf(text);
    const keys = new Set(scan(text).signs.map((s) => s.key));
    for (const [key, pattern] of DESCRIBED) if (pattern.test(t)) keys.add(key);
    const found = SIGNS.filter((s) => keys.has(s.key));
    return { level: levelOf(found), signs: found.map(({ key, label, advice }) => ({ key, label, advice })), keys };
};

// Someone the member met (not "my mom" or "my boss"), in "he asked me for money" or "my match wants me to invest in crypto".
const SOMEONE = /\b(?:he|she|they|someone|somebody|a guy|this guy|that guy|a girl|this girl|that girl|a man|this man|a woman|this woman|this person|the person|a stranger|my match|a match|my (?:online )?(?:boyfriend|girlfriend|bf|gf|partner|date)|this profile|a profile|usne|woh|wo|vo)\b/;
const STRONG = ["money", "gift_cards", "codes", "investment", "remote_access", "legal_threat"];
// Family and people the member knows: "my mother is sick, she needs money" is not about a scam unless they ask.
const KNOWN = /\b(?:mom|mum|mummy|mumma|mother|maa|ammi|amma|papa|dad|daddy|father|abba|baba|parents|brother|bhai|bhaiya|sister|didi|behen|bahan|uncle|aunty|auntie|aunt|chacha|chachi|mama|mami|nani|dadi|nana|dada|grandma|grandmother|grandpa|grandfather|cousin|son|daughter|beta|beti|family|in-laws|husband|wife|pati|patni|landlord|boss|colleague|friend|roommate|flatmate|neighbou?r)\b/;
// Someone the member met online, which keeps a family word from ruling a question out: "my match's mother is sick".
const MET_ONLINE = /\b(?:my match|a match|this match|matched|on (?:sambandh|the app|this app|here)|online|dating|my (?:online )?(?:boyfriend|girlfriend|bf|gf|date)|this profile|a profile|met (?:him|her|them) (?:on|online|here)|instagram|telegram|whatsapp)\b/;
// How to block, report, unmatch, cancel or delete: help with the app answers that, even when it says "scam".
const HOW_TO_ACT = /\bhow (?:do|can|to|should|could|would) (?:i |we )?(?:block|report|unmatch|cancel|delete|remove|refund|get (?:a |my )?refund|unsubscribe|stop (?:him|her|them|this))\b|\b(?:where|how) (?:do|can) i (?:find|see) (?:the )?(?:report|block) (?:button|option)\b/;

/**
 * For a member's own question about a scam: what they describe, without the question ("" when there is
 * nothing else); also when they only describe someone asking for money, gift cards, codes or an investment
 * ("he asked for my OTP"). null for anything else.
 */
const describedQuestion = (raw) => {
    const s = String(raw || "");
    const t = lowerOf(s);
    if (HOW_TO_ACT.test(t)) return null;
    const m = SCAM_QUESTIONS.map((q) => q.exec(t)).find(Boolean);
    if (!m) {
        if (!SOMEONE.test(t) || (KNOWN.test(t) && !MET_ONLINE.test(t))) return null;
        const { keys } = signsIn(t);
        return STRONG.some((k) => keys.has(k)) ? t.trim() : null;
    }
    const rest = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").replace(/^[\s,.;:!?—–-]+|[\s,.;:!?—–-]+$/g, "").trim();
    return rest.split(" ").filter(Boolean).length >= 3 ? rest : "";
};

const WHAT_TO_DO = ["Don't send money, gift cards, crypto or codes.", "Talk it over with someone you trust before you do anything.", "Keep the chat on Sambandh, where you can block and report."];

/** The reply to "he asked me to pay a fee to release a parcel, is it a scam?": the signs in what the member describes. It never says something is safe. */
const describedReply = (described) => {
    const general = `${ALWAYS_SIGNS} If you paste their exact message after "Check this message for scam signs:", I'll look for the signs in it.`;
    if (!described) {
        return { intent: "scam_check", topic: "scam_check", part: "question", reply: `I can't tell from here, so here is what to look for. ${general} ${REPORT}`, title: "What to do now", questions: WHAT_TO_DO, suggestions: ["What are common romance scams?"] };
    }
    const { keys } = signsIn(described);
    const found = SIGNS.filter((s) => keys.has(s.key));
    if (!found.length) {
        return { intent: "scam_check", topic: "scam_check", part: "question", reply: `From what you describe, I can't tell. ${general} ${REPORT}`, title: "What to do now", questions: WHAT_TO_DO, suggestions: ["What are common romance scams?"] };
    }
    const level = levelOf(found);
    const lead = {
        high: "Please be careful: what you describe has strong warning signs of a scam.",
        elevated: "What you describe has warning signs that scams often use.",
        concern: "Nothing here proves it's a scam, but there is something to be careful about."
    }[level];
    return {
        intent: "scam_check", topic: "scam_check", part: level, level,
        reply: `${lead} It includes ${listOf(found.map((s) => DESCRIBED_LABELS[s.key]))}. ${found.slice(0, 3).map((s) => s.advice).join(" ")} ${REPORT}`,
        title: "What to do now",
        questions: [...WHAT_TO_DO, ...(keys.has("threat") ? ["Save the messages and report at cybercrime.gov.in or call 1930."] : [])]
    };
};

/** What kind of message it is, for "Help me reply". */
const KINDS = [
    ["upset", /\b(angry|upset|hurt|annoyed|disappointed|sad|mad at you|why did you|you never|you always|i'?m done|gussa|naraz|naraaz|dukh)\b/,
        "They sound upset. Before explaining yourself, show you heard them: name what they feel and ask what would help.",
        ["I can tell this upset you, and I'm sorry. Can you tell me more about what hurt?", "You're right to tell me. I want to understand. Can we talk about it properly?"]],
    ["apology", /\b(sorry|apologi[sz]e|my bad|forgive me|maaf|maafi)\b/,
        "They're apologising. If you're ready, accept it simply; if you need time, it's fine to say so kindly.",
        ["Thank you for saying that. It means a lot.", "I appreciate the apology. I need a little time, but I'm glad you said it."]],
    // A suggestion to do something together, not every mention of dinner or a call.
    ["invitation", /\b(want to|wanna|shall we|let'?s|would you like to|how about|are you free|free (on|this|tomorrow)|can we|join me|up for)\b[^.?!\n]{0,40}\b(meet|coffee|chai|dinner|lunch|call|video call|movie|walk|drink|hang out|talk)\b|\b(meet|coffee|chai|dinner|lunch|call|movie|walk)\b[^.?!\n]{0,30}\?|\b(milte hain|milna hai|milenge|milte hai)\b/,
        "They're suggesting a plan. Say clearly whether it works for you; if you'd like to meet, choose a public place and a time that suits you.",
        ["I'd like that. How about a café near [area] on [day] afternoon?", "That sounds nice, but I'd like to chat a bit more first. Can we plan it for next week?"]],
    ["compliment", /\b(beautiful|handsome|cute|lovely|gorgeous|amazing|you look|nice (smile|photo|profile)|sundar|khoobsurat)\b/,
        "A compliment. A simple thank you and a question back keeps it light, without feeling you must match it.",
        ["Thank you, that's kind of you! What made you smile today?", "That's sweet of you to say. Tell me something about you that people don't notice at first."]],
    ["question", /\?\s*$|^(what|why|how|when|where|who|which|do you|are you|have you|would you|kya|kaise|kab|kahan|kyun)\b/,
        "They asked you something. Answer it honestly first, then ask one question back so the conversation goes both ways.",
        ["[Your honest answer]. What about you?", "Good question! [Your answer]. I'm curious how you'd answer that."]],
    ["short", /^.{0,12}$/,
        "A short reply can mean they're busy, shy or not sure what to say. Try one open, easy question about something on their profile, and don't send several messages in a row.",
        ["I saw you like [interest from their profile]. How did you get into it?", "No rush to reply. What's been the best part of your week?"]]
];

/** The reply for "Help me reply to this message: ...". */
const replyHelp = (quoted) => {
    if (!quoted) {
        return {
            intent: "reply_help", topic: "reply_help", part: "ask",
            reply: "Paste the message you received after the colon, for example: Help me reply to this message: Sorry I didn't reply yesterday. I'll suggest a way to answer."
        };
    }
    const { level, signs } = scan(quoted);
    if (level === "high" || level === "elevated") {
        const out = checkReply(quoted);
        return { ...out, intent: "reply_help", reply: `Before you reply, a word of caution. ${out.reply} You don't owe a reply to anyone who asks for money, codes or photos.` };
    }
    const t = textOf(quoted);
    // Each kind is read from the whole message; "short" from the message as pasted.
    const kind = KINDS.find(([key, re]) => re.test(key === "short" ? quoted.trim().toLowerCase() : t)) || ["general", null,
        "Reply to what they actually said, add something about yourself, and end with one easy question. Keep it about as long as their message.",
        ["That's interesting! [Something about you on the same topic]. What got you started?", "I like that. [Your thought]. How about you?"]];
    return {
        intent: "reply_help", topic: `reply_help:${kind[0]}`, part: "reply",
        reply: `${kind[2]}${signs.length ? ` One thing to watch: it ${listOf(signs.map((s) => s.label))}.` : ""} Adapt these in your own words; replace the parts in brackets.`,
        title: "Ways you could start",
        questions: kind[3]
    };
};

module.exports = { scan, parseRequest, checkReply, replyHelp, describedQuestion, describedReply, SIGNS, neutral, lowerOf };
