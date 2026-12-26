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

// ---- Pieces of the code, money and threat signs (read on lower-case text with straight apostrophes) ----

// A request word, not after "never" or "don't": "Never share your OTP" is advice, not a request. (The
// look back comes after the word, so it is only checked where the word is.)
const NEGATION = String.raw`(?:never|don't|dont|do not|not|won't|wont|shouldn't|should not|can't|cannot|wouldn't|must not|mustn't|no need to|nahi|mat)(?: ever)?`;
const asked = (verbs) => String.raw`\b(?:${verbs})\b(?<!\b${NEGATION} (?:${verbs}))`;

// What a scammer asks for: a one-time code, a password or card details, or a PIN (below).
const SECRET = String.raw`(?:otp|one[- ]?time (?:password|pass ?code|code|pin)|(?:verification|security|login|access|confirmation|authentication|auth|sms|whatsapp|telegram|instagram|facebook|gmail|google) code|(?:[46]|four|six)[- ]?digit (?:otp|code|pin|number)|cvv|cvc|mpin|m-pin|passwords?|net ?banking (?:password|details|id|login)|card (?:number|details|no))`;
const SECRET_KIND = String.raw`(?:(?:atm|debit card|credit card|debit|credit|card|upi|bank|banking|account|net ?banking|gpay|google pay|paytm|phonepe|login|whatsapp|instagram|insta|facebook|fb|gmail|email|telegram|new|latest|secret|security) )?`;
// A PIN: "your ATM pin code", "the UPI PIN" (an ATM, card or UPI "pin code" is the PIN; a postal pin
// code is set aside first, in neutral below), or "your PIN" unless a place or a delivery is mentioned
// ("What's your pin? I'll check if they deliver there"). A bare "the pin" is usually a map pin.
const PIN_KIND = String.raw`(?:atm|debit card|credit card|debit|credit|card|upi|bank|banking|account|net ?banking|mobile banking|gpay|google pay|paytm|phonepe|secret|security)`;
const PIN = String.raw`(?:(?:(?:your|ur) |(?:the|that|this) )?${PIN_KIND} pin(?: ?codes?| numbers?)?\b|(?:your|ur) pin(?: ?codes?| numbers?)?\b(?![^\n]{0,50}\b(?:location|address|area|city|pick (?:you|u) up|reach\w*|maps?|directions?|deliver\w*|courier|post office|order|gift|parcel|send you)\b))`;
// A code for a ride or a delivery person, or the wifi's password, is not the member's own secret.
const NOT_FOR_RIDES = String.raw`(?![^.?!\n]{0,40}\b(?:ride|driver|cab|taxi|auto|rickshaw|uber|ola|rapido|rider|captain|delivery (?:guy|boy|person|man|agent|partner|executive)|guard|watchman)\b)(?! (?:for|of) (?:the |your |my )?(?:wifi|wi-fi|wi fi|netflix|hotstar|prime|router|hotspot|door|gate|locker|lock|building|apartment|flat|room|laptop|pdf|file|zip)\b)`;
const ASK = asked("send|share|tell|give|forward|read out|text|message|provide|pass");

/** A request for the member's own code, PIN or password. The chat rules use only these. */
const CODE_REQUESTS = [
    // "Send me the OTP", "share your UPI PIN", "tell me your ATM pin code", "give me the 6 digit code".
    re(ASK, String.raw`(?: (?:it|that|them))?(?: (?:to|with))?(?: (?:me|us))?(?: (?:quickly|fast|now|please|pls|plz|asap|again|here|back|also))?(?:(?: (?:your|ur|the|that|this))? `, SECRET_KIND, SECRET, String.raw`\b| `, PIN, ")", NOT_FOR_RIDES),
    // "What is your ATM pin code?", "What's your OTP?"
    re(String.raw`\bwhat(?:'?s| is)? (?:(?:your|ur) `, SECRET_KIND, SECRET, String.raw`\b|`, PIN, ")", NOT_FOR_RIDES),
    // "The code you just got", "the OTP that came to your phone".
    re(String.raw`\b(?:the|that|this|your|ur) `, SECRET_KIND, String.raw`(?:otp|code|pin|sms)\b[^.?!\n]{0,20}?\b(?:you|u) (?:just |have |will )?(?:got|get|received|receive)\b`, NOT_FOR_RIDES),
    /\b(?:otp|code|sms)\b(?: that| which)? (?:came|comes|has come|was sent|is sent|got sent|sent|i sent|we sent)\b[^.?!\n]{0,20}\b(?:to|on|in) (?:your|ur) (?:phone|number|mobile|sms|inbox|whatsapp|email|mail)\b/,
    // A code "sent by mistake", or "send it back to me": the account takeover story.
    /\b(?:sent|send|forwarded|went)\b[^.?!\n]{0,30}?\b(?:otp|code|sms)\b[^.?!\n]{0,40}?\b(?:by mistake|mistakenly|accidentally|wrongly|galti se)\b|\b(?:otp|sms|verification code)\b[^.?!\n]{0,60}?\b(?:send|forward|share|tell|give|pass)\b (?:it|that|this|the same)(?: back)?(?: to me| back)\b/,
    // Hinglish: "OTP batao", "apna OTP bhejo", "ATM ka pin code batao", "code bhej do jo aaya hai".
    /\b(?:otp|upi pin|atm pin|card pin|(?:apna|apni|apne) pin|cvv|(?<!\b(?:wifi|wi-fi|netflix|hotstar|prime|router|hotspot|door|gate|locker|lock|building|laptop|pdf|file|zip)(?: ka| ki| ke)? )password|verification code|(?:atm|card|upi|debit card|credit card|bank|account) (?:ka |ki |ke )?pin(?: ?code| number)?) ?(?:bata|batao|bata do|bataiye|bataye|bhej|bhejo|bhej do|bhejiye|de do|dedo|share karo|share kar do|forward karo|forward kar do|send karo|send kar do|likh do|bolo|bol do)\b/,
    /\b(?:code|otp) (?:bhej|bhejo|bhej do|bata|batao|bata do|de do|dedo|send kar do|share kar do)\b[^.?!\n]{0,25}\b(?:jo|joh) (?:aaya|aya|aayega|aaega|mila)\b|\b(?:jo|joh) (?:code|otp)\b[^.?!\n]{0,25}\b(?:aaya|aya|mila)\b[^.?!\n]{0,25}\b(?:bhej|bhejo|bata|batao|de do|dedo|share)/
];
/** A pasted message is also read for a request word near a one-time code or card details. */
const CODE_MENTIONS = [
    re(asked("send|share|tell|give|forward|read out|text|provide|confirm|verify"), String.raw`[^.?!\n]{0,25}?\b(?:otp|one[- ]?time (?:password|code|pin)|verification code|security code|login code|cvv|cvc|upi pin|atm pin|mpin|net ?banking password|card (?:number|details))\b`, NOT_FOR_RIDES),
    /\b(?:your|ur) (?:card (?:number|details)|cvv|cvc|upi pin|atm pin|mpin|net ?banking (?:password|details))\b/
];

// Amounts: a currency sign or word ("₹20,000", "Rs 500", "5000 rupees", "2 lakh"); "50k" and bare
// numbers only after a word for sending money ("send 50k", "lend me 5000"), never "10k steps".
const CURRENCY_AMOUNT = String.raw`(?:(?:₹|\$|€|£)\s?\d|\b(?:rs\.?|inr|usd)\s?\d|\b\d[\d,.]*\s?(?:lakhs?|lacs?|crores?|hazaa?r|rupees?|rupaye|rs|inr|usd|dollars?|euros?)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty) (?:lakhs?|lacs?|crores?|hazaa?r)\b|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty) thousand (?:rupees|rs|inr|dollars)\b)`;
const NOT_A_COUNT = String.raw`(?! (?:steps?|followers?|views?|likes?|subscribers?|words?|runs?|race|marathon|tv|monitor|video|resolution|hdr|screen|display|camera|gaming)\b)`;
const ANY_AMOUNT = String.raw`(?:${CURRENCY_AMOUNT}|\b\d[\d,.]*\s?k\b${NOT_A_COUNT}|\b\d[\d,.]*\s?(?:thousand|pounds?|gbp|bucks)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|few) thousand\b)`;
const SEND_MONEY = String.raw`\b(?:send|transfer|lend|loan|borrow|wire|deposit|pay|give me)\b`;
// Not the sender's own bill: "I had to pay a fine of 500", "I'll pay the charges".
const notMine = (verbs) => String.raw`\b(?:${verbs})\b(?<!\b(?:i|we|i've|we've|i'd|we'd|i'll|we'll)(?: (?:had to|have to|will|would|just|already|also|then|finally|still|did|did not|didn't|never|need to))* (?:${verbs}))`;

// Threats (sextortion): the sender says they will leak, post or send the recipient's photos, videos or
// chats, with a condition ("or", "unless", "if you don't pay") or a leak word, or demands money with a
// threat. "Should I call you or send you the photos?" and "Your video went viral, congrats!" are not.
const ME = String.raw`(?:\bi'?ll\b|\bi (?:will|shall|am going to|am gonna)\b|\bi'?m (?:going to|gonna)\b|\bwe(?:'ll| will)\b|\bi (?=(?:just |simply )?(?:leak|post|upload|expose|share|send|show|forward|publish|spread|circulate)\b))`;
const ACT = String.raw`\b(?:leak|share|post|send|upload|show|forward|expose|publish|spread|circulate|put|make|tell|mail|email)\b`;
const MEDIA = String.raw`(?:photos?|pics?|pictures?|videos?|vids?|chats?|messages|screenshots?|nudes?|selfies?|recordings?|clips?)`;
// The recipient's own ("your photos", "tumhari video"), not "your photos to my parents": families share
// photos when a match is serious.
const YOURS = String.raw`\b(?:your|ur|tumhari|tumhara|tumhare|teri|tera|tere|aapki|apki)\b(?:\s+\S+){0,2}?\s+${MEDIA}\b(?![^.?!\n]{0,20}\b(?:to|with) (?:my|our)\b)(?![^.?!\n]{0,15}\b(?:by|via|over|through|on|in) (?:e?-?mail|drive|google drive|dropbox|the group|our group|the album|an album|wetransfer|airdrop|bluetooth|pen ?drive|whatsapp\b(?! (?:groups?|status|stories)))\b)`;
const PUBLIC = String.raw`\b(?:online|viral|public|everywhere|on (?:the )?(?:internet|net|social media|instagram|insta|facebook|fb|youtube|twitter|telegram|porn\w*))\b`;
const AUDIENCE = String.raw`\b(?:everyone|everybody|all your \w+|(?:your|ur) (?:family|parents|husband|wife|boss|office|friends|contacts|colleagues|relatives|followers|kids|children|mother|father|mom|mum|dad|brother|sister|in-laws|fiance|fiancee))\b`;
// "If you don't pay", "unless you send": a condition about something the sender wants, not "unless you'd
// rather not" or "if you don't mind".
const COMPLY = String.raw`(?:pay|send|transfer|give|do|reply|respond|agree|listen|come|meet|talk|answer|obey|cooperate|comply)`;
const IF_NOT = String.raw`\bif (?:you|u) (?:(?:don't|dont|do not|won't|wont|will not|refuse to|fail to) ${COMPLY}|refuse|say no|block me|report me|ignore me|tell anyone)\b`;
const UNLESS = String.raw`\bunless (?:you|u) ${COMPLY}\b`;
const COND = String.raw`(?:\b(?:or(?: else)?|otherwise|warna|varna|nahi toh?|nhi toh?)\b|${UNLESS}|${IF_NOT})`;
// A demand for money (not "I'll pay for dinner" or "pay attention"), before "or".
const demanded = (verbs) => String.raw`\b(?:${verbs})\b(?<!\b(?:i'll|i will|i can|i could|i'd|let me|we'll|we will|we can|should i|shall i|can you|will you|who will|i want to|i would|i'm going to|i am going to) (?:${verbs}))`;
const DEMAND = String.raw`(?:${demanded("pay")}(?! (?:attention|heed|respects?|a visit|visit|tribute|homage|it forward))|${demanded("send|transfer|give|deposit|wire")}[^.?!\n]{0,25}(?:\b(?:money|cash|rs\.?|inr|rupees?|rupaye|paise|lakhs?|dollars?|payment|amount)\b|₹|\$|\b\d))`;
const HI_WILL = String.raw`(?:dunga|dungi|doonga|doongi|denge|dunge|karunga|karungi|karenge|karoonga|karoongi)`;

/** Threats from the sender. The chat rules use only these, not a mention of "blackmail". */
const THREATS = [
    // "Pay or I'll leak your photos", "If you don't pay, I will post your video online".
    re(COND, String.raw`[^.?!\n]{0,30}?`, ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,40}?(?:`, YOURS, "|", PUBLIC, ")"),
    // A demand for money, then a threat about any photo, video or person: "Pay me or I'll send the video to your family".
    re(DEMAND, String.raw`[^.?!\n]{0,40}?\b(?:or(?: else)?|otherwise|warna|nahi toh?)\b[^.?!\n]{0,20}?`, ME, String.raw`[^.?!\n]{0,20}?(?:`, ACT, String.raw`|\b(?:message|text|call|inform|contact|whatsapp)\b)[^.?!\n]{0,40}?(?:`, YOURS, "|", PUBLIC, "|", AUDIENCE, String.raw`|\b${MEDIA}\b|\b(?:it|them|everything)\b)`),
    // The threat first, then the condition: "I will leak your photos if you don't pay", "... unless you pay".
    re(ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,40}?(?:`, YOURS, String.raw`|\b${MEDIA}\b[^.?!\n]{0,30}?`, PUBLIC, String.raw`)[^.?!\n]{0,40}?(?:`, UNLESS, "|", IF_NOT, ")"),
    // The recipient's intimate photos need no condition: "I will share your nudes", "I'll post your private video".
    re(ME, String.raw`[^.?!\n]{0,20}?`, ACT, String.raw`[^.?!\n]{0,20}?\b(?:your|ur|tumhari|teri)\b(?:\s+\S+){0,2}?\s+(?:nudes?|naked \w+|private (?:photos?|pics?|pictures?|videos?|vids?|chats?)|intimate \w+)\b`),
    // Leak words: "I'll leak your pics", "I will expose you", "I'm going to make your video viral".
    re(ME, String.raw`[^.?!\n]{0,15}?\b(?:leak|expose|circulate)\b[^.?!\n]{0,25}?(?:`, YOURS, String.raw`|\b${MEDIA}\b|\b(?:it|them|everything|you)\b)`),
    re(ME, String.raw`[^.?!\n]{0,15}?\bmake\b[^.?!\n]{0,30}?\bviral\b`),
    // "Pay or your video will go viral", "your pics will be online if you don't pay".
    re(COND, String.raw`[^.?!\n]{0,30}?`, YOURS, String.raw`[^.?!\n]{0,20}?\b(?:will|would|is going to|are going to|gonna) (?:go|be|become|get) (?:viral|leaked|public|online|everywhere)\b`),
    re(YOURS, String.raw`[^.?!\n]{0,20}?\b(?:will|would|is going to|are going to|gonna) (?:go|be|become|get) (?:viral|leaked|public|online|everywhere)\b[^.?!\n]{0,30}?(?:`, UNLESS, "|", IF_NOT, ")"),
    // Asking for intimate photos: "send me nudes", "share your private pics" (not "never send private photos").
    re(asked("send|share"), String.raw`[^.?!\n]{0,20}\b(?:nudes?|naked|private|intimate|bikini|sexy) (?:photos?|pics?|pictures?|videos?|selfies?)\b`),
    re(asked("send"), String.raw` (?:me )?(?:your )?nudes\b`),
    // Hinglish: "viral kar dunga", "tumhari photos sabko bhej dunga", "paise bhejo warna sabko bata dunga".
    re(String.raw`\b(?:viral|leak|expose) ?(?:kar ?)?`, HI_WILL, String.raw`\b`),
    re(String.raw`\b(?:tumhari|tumhara|tumhare|teri|tera|tere|aapki|apki)\b[^.?!\n]{0,20}\b(?:photos?|pics?|videos?|chats?|tasveer\w*)\b[^.?!\n]{0,30}\b(?:sabko|sab ko|sabhi ko|ghar|family|parents|net|internet|online|insta|facebook|bhej|dikha|daal|dal|upload|post|share|forward)\b[^.?!\n]{0,20}`, HI_WILL, String.raw`\b`),
    re(String.raw`\b(?:warna|varna|nahi toh?|nhi toh?)\b[^.?!\n]{0,40}\b(?:viral|leak|bhej|dikha|daal|dal|share|upload|post|bata|forward) ?(?:kar ?)?`, HI_WILL, String.raw`\b`)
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
            /\b(send|transfer|lend|loan|borrow|need|give|pay|wire|deposit|help me with)\b[^.?!\n]{0,40}\b(money|cash|rs\.?|inr|rupees?|rupaye|lakhs?|lacs?|crores?|dollars?|usd|euros?|payment|fees?|funds?)\b/,
            // An amount after a word for sending money: "send 50k", "lend me ₹5000", "pay 2,500", "wire $300".
            re(SEND_MONEY, String.raw`[^.?!\n]{0,40}`, ANY_AMOUNT),
            re(SEND_MONEY, String.raw`(?: me| us)?(?: just| only| around| about)? (?:\d{1,3}(?:,\d{3})+|\d{4,7})\b(?! (?:photos?|pics?|pictures?|messages?|words?|steps?|times?|people|songs?|kms?)\b)`),
            // "Need" with a currency ("I need ₹20,000", "need 2 lakh"), or "need 50k" with a reason or a money
            // word nearby ("urgently", "for the hospital"); not "I need 10k steps today".
            re(String.raw`\b(?:need|give me|chahiye)\b[^.?!\n]{0,40}`, CURRENCY_AMOUNT),
            /\bneed\b[^.?!\n]{0,30}\b\d[\d,.]*\s?k\b(?=[^.?!\n]{0,30}\b(?:urgently|urgent|asap|immediately|right now|today itself|loan|udhaar|udhar|back|return|rupees?|rs|inr|transfer|send|gpay|upi|paytm|phonepe|account|surgery|hospital|treatment|operation|bills?|fees?|visa|ticket|rent|emi|medicine|bail|fine|customs|clearance)\b)/,
            // A fine, penalty or customs charge with an amount or an official word ("pay the fine of 25000",
            // "pay the clearance charges"), not "Did you pay the charges for the gym?" or "I'm fine".
            re(notMine("pay|send|transfer|deposit|clear"), String.raw`[^.?!\n]{0,30}\b(?:fine|penalty|challan|charges?|clearance|duty)\b[^.?!\n]{0,25}(?:(?:₹|\$|€|£)\s?\d|\b(?:rs\.?|inr)\s?\d|\b\d[\d,.]{2,})`),
            re(notMine("pay|send|transfer|deposit"), String.raw`[^.?!\n]{0,30}\b(?:customs|clearance|release|processing|penalty|court|police|tax|registration|verification|security)\b (?:fees?|charges?|fine|duty|amount|deposit)\b`),
            /\b(?:send|transfer|pay|deposit|wire)\b[^.?!\n]{0,20}\b(?:the|this|that|full|remaining|balance|whole) amount\b/,
            // Hinglish: an amount, then "bhejo", "de do" or "transfer kar do".
            /((₹|\$|rs\.?)\s?\d[\d,.]*|\b\d[\d,.]*\s?(k|lakhs?|lacs?|rupees?|rupaye|rs|inr|hazaa?r)?)\s*(bhej|de do|dedo|transfer kar)/,
            /(paise|paisa|paisay|rupaye|rupay)\s*(bhej|de do|dedo|transfer|chahiye|udhaar|udhar)|udhaar|udhar (de|chahiye|do)|(recharge|transfer) kar (do|dena)|taka (pathao|lagbe|dao)|টাকা (পাঠাও|লাগবে|দাও)|पैसे (भेज|चाहिए|दे)/
        ]
    },
    {
        key: "gift_cards", weight: 2, label: "asks for gift cards or voucher codes",
        advice: "Gift cards and voucher codes are like cash: once you share the code, the money is gone. No genuine person or company asks to be paid that way.",
        patterns: [/\bgift ?cards?\b|\b(amazon|google ?play|play ?store|itunes|apple|steam|flipkart|paytm) (gift )?(cards?|vouchers?|codes?|redeem codes?)\b|\bredeem code\b/]
    },
    {
        key: "investment", weight: 2, label: "talks about crypto, trading or guaranteed returns",
        advice: "Investment tips from a new match are a known scam: the app or website often shows fake profits until you can't withdraw. Never invest on someone's advice from a dating app.",
        patterns: [/\b(bitcoin|btc|crypto(currency)?|usdt|tether|ethereum|binance|forex)\b[^.?!\n]{0,40}\b(profits?|returns?|earn\w*|invest\w*|trading|trade|signals?|platform|wallet|double|income|group)\b|\b(invest\w*|trading|trade|profits?|earn\w*)\b[^.?!\n]{0,40}\b(bitcoin|btc|crypto(currency)?|usdt|tether|ethereum|binance|forex)\b|\b(wallet address|mining pool)\b|\b(investment|trading|crypto) (opportunity|platform|plan|scheme|app|site|website|account|group)\b|\bdouble your money\b|\bguaranteed (returns?|profits?|income)\b|\b(high|daily|weekly) (returns?|profits?)\b|\bi (can|will) teach you (to|how to) (trade|invest)\b/]
    },
    {
        key: "codes", weight: 2, label: "asks for a code, password, PIN or card details",
        advice: "Never share a one-time code, password, PIN, CVV or card number with anyone. Banks, Sambandh and the police never ask for them.",
        patterns: [...CODE_REQUESTS, ...CODE_MENTIONS],
        chat: CODE_REQUESTS
    },
    {
        key: "bank_details", weight: 1, label: "asks for bank, UPI or account details",
        advice: "Keep bank, UPI and account details to yourself until you know someone well, and never to receive money for them: that can make you part of a fraud.",
        patterns: [
            /\b(bank (account|details|transfer)|account (number|no|details)|ifsc|upi( id)?|paytm|phonepe|gpay|google pay|western union|moneygram|net ?banking)\b/,
            // A QR code to "receive" money (scanning one pays instead), or "pay on my QR"; not the QR at a café table.
            /\bscan\b[^.?!\n]{0,20}\bqr\b[^.?!\n]{0,40}\b(?:receive|claim|refund|cashback|prize|reward|lottery|credited|get (?:the |your )?(?:money|payment|refund|cashback|prize|reward|amount))\b|\b(?:send|pay|transfer)\b[^.?!\n]{0,20}\b(?:on|to|via|using|through) (?:my|this) qr\b|\bqr\b[^.?!\n]{0,20}\bto (?:receive|claim|get) (?:the |your )?(?:money|payment|amount|refund|cashback|prize)\b/
        ]
    },
    {
        key: "emergency", weight: 1, label: "describes a sudden emergency",
        advice: "A sudden emergency right after you meet online (a hospital bill, being stuck at an airport, a parcel held at customs) is the most common story in romance scams.",
        patterns: [/\b(hospital|accident|surgery|operation|medical bill|icu|emergency)\b|\b(stuck|stranded|detained|arrested|held) (at|in)\b|\b(customs|clearance|courier|parcel|package|consignment)\b[^.?!\n]{0,40}\b(fee|charges?|duty|held|stuck|release)\b|\b(visa|ticket|flight)\b[^.?!\n]{0,30}\b(fee|money|pay|charges?)\b|\bbail\b|\b(my|our) (mother|father|mom|dad|son|daughter|child|brother|sister) is (sick|ill|in hospital|dying)\b/]
    },
    {
        key: "pressure", weight: 1, label: "pushes you to hurry or keep it secret",
        advice: "Pressure to act now or keep it to yourself is a warning sign. Someone who cares about you will wait while you talk to a person you trust.",
        patterns: [/\b(urgent(ly)?|right now|immediately|asap|today itself|within (an|one|1|2|two) hours?|before it'?s too late|last chance)\b|\b(don'?t|do not|never) tell (anyone|anybody|your (family|parents|friends))\b|\bkeep (this|it) (a )?secret\b|\b(only|just) between (us|you and me)\b|\bjaldi\b|\bfauran\b|\babhi ke abhi\b|kisi ko mat (batana|bolna)|\b(your|ur) (card|atm card|debit card|credit card|account|bank account|sim|kyc|upi|pan|aadhaa?r) (is|has been|will be|got|was|will get) (blocked|suspended|frozen|deactivated|closed|expired|disabled|on hold|locked)\b/]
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
        key: "official", weight: 1, label: "claims to be an official, soldier or officer",
        advice: "Scammers often pose as customs officers, police, soldiers or doctors posted abroad. Real officials don't ask for money or codes over chat.",
        patterns: [/\b(customs officer|customs (department|office|duty|clearance)|police (officer|station|case)|cyber (cell|police)|cbi|ncb|income tax|rbi|enforcement directorate|army officer|soldier|un peacekeep\w*|oil rig|posted abroad|deployed (abroad|overseas)|ship engineer|offshore)\b|\b(calling|call|speaking|writing) from (the |your )?(customs|bank|police|cyber cell|income tax|rbi|courier|fedex|dhl|telecom|trai|sbi|hdfc|icici|axis|kotak|pnb|canara|bank of baroda|yes bank)\b|\bi am from (the |your )?(bank|customs|police|cyber cell|income tax department|rbi|sbi|hdfc|icici|axis|kotak)\b|\b(bank|tax|customs|police) (department|official) here\b|\bdepartment here\b/]
    },
    {
        key: "threat", weight: 2, label: "threatens you or asks for private photos",
        advice: "Threats to share photos or videos are a crime (sextortion). Don't pay and don't send more: save the messages, block and report, and report at cybercrime.gov.in or call 1930.",
        // A pasted message is also read for the words themselves; in a chat, "blackmail" is as likely to
        // come from the person being threatened.
        patterns: [...THREATS, /\b(blackmail|sextortion)\b|\b(photo|video) leak\b/],
        chat: THREATS
    }
];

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
    const story = ((keys.has("money") || keys.has("gift_cards") || keys.has("codes") || keys.has("bank_details")) && (keys.has("emergency") || keys.has("pressure") || keys.has("official")))
        // An investment pitch that moves to another app or a link: the "pig butchering" pattern.
        || (keys.has("investment") && (keys.has("off_platform") || keys.has("links")));
    return !found.length ? "none"
        : keys.has("threat") || story || strong >= 2 ? "high"
            : strong === 1 || weak >= 3 ? "elevated"
                : "concern";
};

/** The signs in a message, with a level: "none", "concern" (weak signs only), "elevated" or "high". */
const scan = (raw) => {
    const t = textOf(raw);
    const found = SIGNS.filter((s) => s.patterns.some((re) => re.test(t)));
    return { level: levelOf(found), signs: found.map(({ key, label, advice }) => ({ key, label, advice })) };
};

/** What a request to check or reply asks for, and the pasted message; null for anything else. */
const parseRequest = (raw) => {
    const s = String(raw || "");
    for (const [kind, re] of [["check", CHECK_PREFIX], ["check", IS_SCAM_PREFIX], ["check", HINGLISH_CHECK], ["reply", REPLY_PREFIX]]) {
        const m = re.exec(s);
        if (m) return { kind, quoted: s.slice(m[0].length).trim().replace(/^["“'‘]|["”'’]$/g, "").trim() };
    }
    return null;
};

const listOf = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

const REPORT = "If it's someone on Sambandh, you can block and report them from their profile or your chat (⋯ > Report); the report goes to our safety team.";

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
            reply: "I didn't find the usual scam signs in this message: no request for money, gift cards, codes or bank details, no investment pitch, no emergency or pressure, no link. That doesn't prove it's genuine, so keep the usual care: take your time, meet in public when you're ready, and never send money to someone you haven't met.",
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
    ["money", /\b(?:asked|asking|asks|ask|wants|wanted|want|told|telling|tells|requested|requesting|demanded|demanding|needs|needed|begging|begged|pressuring|pressured|forcing|forced)\b[^.?!\n]{0,30}\b(?:money|cash|payment|paise|paisa|rupees?|rupaye|rs\.?|inr|loan|udhaar|udhar|funds?|fees?|charges?|duty|amount|deposit|\d[\d,.]*\s?(?:k|lakhs?|lacs?|crores?)?)\b/],
    // "asked me to transfer", "wants me to pay for his ticket"; not "to send pics" or "to pay for dinner".
    ["money", /\b(?:asked|asking|asks|wants|wanted|told|telling|tells)\b (?:me )?to (?:transfer|lend|deposit|wire|pay\b(?! attention| a visit| respects?| half| my share| (?:the )?bill| for (?:the |our |my )?(?:dinner|lunch|breakfast|coffee|chai|meal|date|movie|drinks?|food)\b))/],
    ["codes", /\b(?:asked|asking|asks|wants|wanted|requested|requesting|demanding|demanded)\b[^.?!\n]{0,20}\b(?:otp|one[- ]time (?:code|password)|verification code|pin|mpin|cvv|password|card (?:number|details))\b/],
    ["bank_details", /\b(?:asked|asking|asks|wants|wanted|requested)\b[^.?!\n]{0,20}\b(?:bank (?:details|account)|account (?:number|details)|upi(?: id)?|ifsc)\b/],
    // Hinglish: "usne paise maange", "OTP maang raha hai".
    ["money", /\b(?:paise|paisa|paisay|rupaye|rupay|rupees?)\b[^.?!\n]{0,20}\b(?:maang|mang)\w*|\b(?:maang|mang)\w*\b[^.?!\n]{0,15}\b(?:paise|paisa|rupaye|rupees?)\b/],
    ["codes", /\b(?:otp|pin|password|cvv)\b[^.?!\n]{0,15}\b(?:maang|mang)\w*/],
    ["threat", /\b(?:threaten\w*|blackmail\w*|extort\w*)\b|\b(?:leak|share|post|send|upload|show|forward)\w*\b[^.?!\n]{0,30}\bmy (?:photos?|pics?|pictures?|videos?|chats?|messages?|nudes?)\b/]
];
const DESCRIBED_LABELS = {
    money: "a request for money or a loan", gift_cards: "a request for gift cards or voucher codes", investment: "crypto, trading or promised returns",
    codes: "a request for a code, password, PIN or card details", bank_details: "a request for bank, UPI or account details", emergency: "a sudden emergency",
    pressure: "pressure to hurry or keep it secret", off_platform: "moving the chat to another app", links: "a link to open",
    official: "a claim to be an official, soldier or officer", threat: "threats, or a demand for private photos"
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
const STRONG = ["money", "gift_cards", "codes", "investment"];

/**
 * For a member's own question about a scam: what they describe, without the question ("" when there is
 * nothing else); also when they only describe someone asking for money, gift cards, codes or an investment
 * ("he asked for my OTP"). null for anything else.
 */
const describedQuestion = (raw) => {
    const s = String(raw || "");
    const t = lowerOf(s);
    const m = SCAM_QUESTIONS.map((q) => q.exec(t)).find(Boolean);
    if (!m) {
        if (!SOMEONE.test(t)) return null;
        const { keys } = signsIn(t);
        return STRONG.some((k) => keys.has(k)) ? t.trim() : null;
    }
    const rest = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").replace(/^[\s,.;:!?—–-]+|[\s,.;:!?—–-]+$/g, "").trim();
    return rest.split(" ").filter(Boolean).length >= 3 ? rest : "";
};

const WHAT_TO_DO = ["Don't send money, gift cards, crypto or codes.", "Talk it over with someone you trust before you do anything.", "Keep the chat on Sambandh, where you can block and report."];

/** The reply to "he asked me to pay a fee to release a parcel, is it a scam?": the signs in what the member describes. It never says something is safe. */
const describedReply = (described) => {
    const general = "These are always warning signs: being asked for money, gift cards, crypto or codes; a sudden emergency; pressure to hurry or keep it secret; and moving quickly to another app. If you paste their exact message after \"Check this message for scam signs:\", I'll look for the signs in it.";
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
