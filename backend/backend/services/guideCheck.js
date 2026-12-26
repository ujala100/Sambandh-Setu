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
const IS_SCAM_PREFIX = /^\s*(?:is|could)\s+(?:this|it)\s+(?:be\s+)?(?:a\s+)?(?:scam|fraud|fake)\s*\??\s*[:\-–—]?\s*/i;
const HINGLISH_CHECK = /^\s*(?:kya\s+)?(?:ye|yeh|yah)\s+(?:message\s+)?(?:scam|fraud|fake)\s+(?:hai|he)\s*\??\s*[:\-–—]?\s*/i;
/** "Help me reply to this message: ...", "Suggest a reply to: ...", "How should I reply to: ...". */
const REPLY_PREFIX = /^\s*(?:please\s+)?(?:help me (?:to\s+)?(?:reply|respond|answer)|suggest (?:a\s+)?(?:reply|response|answer)|how (?:do|should|can) i (?:reply|respond|answer))\s*(?:to)?\s*(?:this|the following|their|his|her)?\s*(?:message|msg|text)?\s*[:\-–—]\s*/i;

/** The signs, in the order they are explained. `weight` 2 is a strong sign by itself. */
const SIGNS = [
    {
        key: "money", weight: 2, label: "asks for money or a loan",
        advice: "Don't send money to someone you haven't met in person, whatever the reason or the amount.",
        patterns: [
            /\b(send|transfer|lend|loan|borrow|need|give|pay|wire|deposit|help me with)\b[^.?!\n]{0,40}\b(money|cash|rs\.?|inr|rupees?|lakhs?|lacs?|thousand|dollars?|usd|euros?|pounds?|payment|fees?|funds?|amount)\b/,
            /\b(send|transfer|need|pay|give|lend|loan|borrow|wire|deposit)\b[^.?!\n]{0,40}((₹|\$|€|£)\s?\d|\b\d[\d,.]*\s?(k|lakhs?|lacs?|crores?|hazaa?r)\b)/,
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
        patterns: [/\b(bitcoin|btc|crypto(currency)?|usdt|tether|ethereum|binance|forex|wallet address|mining pool)\b|\b(investment|trading|crypto) (opportunity|platform|plan|scheme|app|site|website|account|group)\b|\bdouble your money\b|\bguaranteed (returns?|profits?|income)\b|\b(high|daily|weekly) (returns?|profits?)\b|\bi (can|will) teach you (to|how to) (trade|invest)\b/]
    },
    {
        key: "codes", weight: 2, label: "asks for a code, password, PIN or card details",
        advice: "Never share a one-time code, password, PIN, CVV or card number with anyone. Banks, Sambandh and the police never ask for them.",
        patterns: [/\b(otp|one[- ]time (password|code|pin)|verification code|security code|login code|[46][- ]digit code|cvv|card (number|details)|atm pin|upi pin|net ?banking password)\b|\b(send|share|tell|give|forward)\b[^.?!\n]{0,25}\b(code|password|pin)\b|(otp|code) (bata|bhej|batao|bhejo|de do|dedo)/]
    },
    {
        key: "bank_details", weight: 1, label: "asks for bank, UPI or account details",
        advice: "Keep bank, UPI and account details to yourself until you know someone well, and never to receive money for them: that can make you part of a fraud.",
        patterns: [/\b(bank (account|details|transfer)|account (number|no|details)|ifsc|upi( id)?|paytm|phonepe|gpay|google pay|western union|moneygram|net ?banking|scan (this|the) qr|qr code)\b/]
    },
    {
        key: "emergency", weight: 1, label: "describes a sudden emergency",
        advice: "A sudden emergency right after you meet online (a hospital bill, being stuck at an airport, a parcel held at customs) is the most common story in romance scams.",
        patterns: [/\b(hospital|accident|surgery|operation|medical bill|icu|emergency)\b|\b(stuck|stranded|detained|arrested|held) (at|in)\b|\b(customs|clearance|courier|parcel|package|consignment)\b[^.?!\n]{0,40}\b(fee|charges?|duty|held|stuck|release)\b|\b(visa|ticket|flight)\b[^.?!\n]{0,30}\b(fee|money|pay|charges?)\b|\bbail\b|\b(my|our) (mother|father|mom|dad|son|daughter|child|brother|sister) is (sick|ill|in hospital|dying)\b/]
    },
    {
        key: "pressure", weight: 1, label: "pushes you to hurry or keep it secret",
        advice: "Pressure to act now or keep it to yourself is a warning sign. Someone who cares about you will wait while you talk to a person you trust.",
        patterns: [/\b(urgent(ly)?|right now|immediately|asap|today itself|within (an|one|1|2|two) hours?|before it'?s too late|last chance)\b|\b(don'?t|do not|never) tell (anyone|anybody|your (family|parents|friends))\b|\bkeep (this|it) (a )?secret\b|\b(only|just) between (us|you and me)\b|\bjaldi\b|\bfauran\b|\babhi ke abhi\b|kisi ko mat (batana|bolna)/]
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
        patterns: [/\b(customs officer|police (officer|station|case)|cyber (cell|police)|cbi|ncb|income tax|rbi|enforcement directorate|army officer|soldier|un peacekeep\w*|oil rig|posted abroad|deployed (abroad|overseas)|ship engineer|offshore)\b/]
    },
    {
        key: "threat", weight: 2, label: "threatens you or asks for private photos",
        advice: "Threats to share photos or videos are a crime (sextortion). Don't pay and don't send more: save the messages, block and report, and report at cybercrime.gov.in or call 1930.",
        patterns: [/\b(i will|i'll|or i|else i)\b[^.?!\n]{0,30}\b(leak|share|post|send|upload|viral|expose|tell everyone)\b|\b(send|share)\b[^.?!\n]{0,20}\b(nudes?|naked|private|intimate|bikini|sexy) (photos?|pics?|pictures?|videos?)\b|\b(blackmail|sextortion)\b|(viral kar dunga|viral kar dungi|photo leak|video leak)/]
    }
];

const textOf = (raw) => {
    const lower = String(raw || "").toLowerCase();
    return `${lower}\n${Lang.normalise(lower)}`;
};

/** The signs in a message, with a level: "none", "concern" (weak signs only), "elevated" or "high". */
const scan = (raw) => {
    const t = textOf(raw);
    const found = SIGNS.filter((s) => s.patterns.some((re) => re.test(t)));
    const keys = new Set(found.map((s) => s.key));
    const strong = found.filter((s) => s.weight >= 2).length;
    const weak = found.length - strong;
    // A request for money or codes inside an emergency or a hurry is the classic pattern.
    const story = ((keys.has("money") || keys.has("gift_cards") || keys.has("codes") || keys.has("bank_details")) && (keys.has("emergency") || keys.has("pressure") || keys.has("official")))
        // An investment pitch that moves to another app or a link: the "pig butchering" pattern.
        || (keys.has("investment") && (keys.has("off_platform") || keys.has("links")));
    const level = !found.length ? "none"
        : keys.has("threat") || story || strong >= 2 ? "high"
            : strong === 1 || weak >= 3 ? "elevated"
                : "concern";
    return { level, signs: found.map(({ key, label, advice }) => ({ key, label, advice })) };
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
    const { level, signs } = scan(quoted);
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
            ...(signs.some((s) => s.key === "threat") ? ["Save the messages and report at cybercrime.gov.in or call 1930."] : [])
        ]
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

module.exports = { scan, parseRequest, checkReply, replyHelp, SIGNS };
