/**
 * Setu Guide tools from the + menu (services/guideCheck.js): checking a pasted message for scam
 * signs and help replying to one; the membership help no longer answers "plan" or "pay" on their
 * own; and "Conversation ideas" moves on to questions the member has not seen lately, also in a new
 * chat. Every message here is synthetic.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");
const Engine = require("../services/guideEngine");
const Check = require("../services/guideCheck");

const ask = (message, extra = {}) => Engine.respond({ message, ...extra });

test("the request forms are recognised, and only at the start of a message", () => {
    // pasted: the words after the prefix are someone else's message ("Check this message", "reply to
    // this message"); after "Is this a scam?" they are often the member's own description.
    for (const [m, kind, quoted, pasted] of [
        ["Check this message for scam signs: send me 5000", "check", "send me 5000", true],
        ["check message for scam: hi", "check", "hi", true],
        ["Is this a scam? I need money for my visa", "check", "I need money for my visa", false],
        ["Kya ye scam hai: paise bhejo", "check", "paise bhejo", false],
        ["Help me reply to this message: \"Sorry I was late\"", "reply", "Sorry I was late", true],
        ["Suggest a reply to: want to meet?", "reply", "want to meet?", true],
        ["How should I reply to this: hmm", "reply", "hmm", true]
    ]) {
        assert.deepEqual(Check.parseRequest(m), { kind, quoted, pasted }, m);
    }
    for (const m of ["I think this is a scam", "She asked me to check something", "reply to me soon", "HI"]) assert.equal(Check.parseRequest(m), null, m);
});

test("scam signs: strong patterns are high, one strong sign is elevated, weak signs alone are a concern", () => {
    const cases = [
        ["I am stuck at Delhi customs, please send 45000 rupees urgently for the clearance fee, don't tell anyone", "high", ["money", "emergency", "pressure"]],
        ["I can teach you crypto trading, guaranteed returns every week, join my Telegram group", "high", ["investment", "off_platform"]],
        ["I will leak your photos if you don't pay", "high", ["threat"]],
        ["jaldi 5000 rupaye bhejo, hospital mein hoon", "high", ["money", "emergency", "pressure"]],
        ["Please send me the OTP you just got", "elevated", ["codes"]],
        ["Buy me an Amazon gift card please", "elevated", ["gift_cards"]],
        ["Let's continue on WhatsApp", "concern", ["off_platform"]],
        ["How was your weekend? I went hiking with friends.", "none", []],
        ["Are you free for coffee on Saturday?", "none", []]
    ];
    for (const [text, level, keys] of cases) {
        const r = Check.scan(text);
        assert.equal(r.level, level, `${text}: ${JSON.stringify(r)}`);
        for (const k of keys) assert.ok(r.signs.some((s) => s.key === k), `${text}: ${k}`);
        if (level === "none") assert.deepEqual(r.signs, [], text);
    }
});

test("the check reply names the signs, never calls a message safe, and points to block and report", () => {
    const high = ask("Check this message for scam signs: I'm at the airport, they won't let me fly until I pay the visa fee. Send money now please.");
    assert.equal(high.intent, "scam_check");
    assert.equal(high.level, "high");
    assert.match(high.reply, /strong warning signs/);
    assert.match(high.reply, /asks for money/);
    assert.match(high.reply, /block and report/);
    assert.ok(high.questions.length >= 3);
    const none = ask("Check this message for scam signs: Hey, how was your day?");
    assert.equal(none.level, "none");
    assert.match(none.reply, /doesn't make it safe/);
    // With no sign found it still says what always matters, never "no request for money".
    assert.match(none.reply, /These are always warning signs: being asked for money/);
    assert.doesNotMatch(none.reply, /no request for/i);
    assert.doesNotMatch(none.reply, /\b(is safe|it's safe|definitely)\b/i);
    const threat = ask("Is this a scam? Send nude pics or I will share your video with everyone");
    assert.match(threat.questions.join(" "), /cybercrime\.gov\.in|1930/);
    const empty = ask("Check this message for scam signs:");
    assert.match(empty.reply, /Paste the message after the colon/);
    // The pasted words are someone else's: a quoted threat is not read as the member in danger.
    assert.equal(threat.intent, "scam_check");
});

test("a member asking whether what they describe is a scam gets the signs in it, and never hears there are none", () => {
    for (const [message, keys] of [
        ["someone asked me to send money for customs, is it a scam?", ["money"]],
        ["he wants me to pay a fee to release a parcel, scam?", ["money"]],
        ["she asked for money for her hospital bill, could this be fraud", ["money", "emergency"]],
        ["he asked me for money, is he a scammer?", ["money"]],
        ["she wants my otp. is this fraud?", ["codes"]],
        ["a man on here asked me for 20000 rupees, am i being scammed", ["money"]],
        ["usne otp maanga, fraud hai kya?", ["codes"]],
        ["kya ye fraud hai, usne paise maange", ["money"]],
        ["Is this a scam? he asked me for money", ["money"]],
        ["Is this a scam? A guy asked me to pay customs for a gift", ["money"]]
    ]) {
        const r = ask(message);
        assert.equal(r.intent, "scam_check", message);
        assert.ok(["concern", "elevated", "high"].includes(r.level), `${message}: ${r.level}`);
        for (const k of keys) assert.ok(new RegExp(Check.SIGNS.find((s) => s.key === k).advice.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(r.reply), `${message}: ${k}`);
        assert.doesNotMatch(r.reply, /didn't find the usual scam signs/, message);
        assert.match(r.reply, /block and report/, message);
    }
    for (const message of ["is he a scammer?", "he is so sweet, could he be a scammer?", "I think this is a scam", "scam?"]) {
        const r = ask(message);
        assert.equal(r.intent, "scam_check", message);
        assert.match(r.reply, /can't tell/, message);
        assert.doesNotMatch(r.reply, /didn't find|is safe|it's safe|genuine/i, message);
    }
    // A threat described by the member: the warning names cybercrime.gov.in and 1930, whichever answer gives it.
    const threat = ask("he says he will leak my photos unless i pay, is this a scam");
    assert.match(`${threat.reply} ${(threat.questions || []).join(" ")}`, /cybercrime\.gov\.in|1930/);
    // Someone the member met asking for money, codes or an investment is answered as a scam question too.
    for (const message of ["he asked for my OTP", "my match wants me to invest in crypto", "she keeps asking me to send money", "he wants me to pay for his ticket"]) {
        const r = ask(message);
        assert.equal(r.intent, "scam_check", message);
        assert.ok(["elevated", "high"].includes(r.level), `${message}: ${r.level}`);
    }
    // Not a question about a scam: the scam check stays out of it.
    for (const message of ["my mom asked me for money for groceries", "he wants me to send pics", "she wants me to pay for dinner", "he sent me money for the cab"]) {
        assert.notEqual(ask(message).intent, "scam_check", message);
    }
    assert.equal(ask("What are common romance scams?").topic, "def:romance_scam");
    assert.notEqual(ask("is it fake love?").intent, "scam_check");
    assert.equal(Check.describedQuestion("How was your weekend?"), null);
});

test("help replying: the kind of message decides the advice, and scam signs come first", () => {
    const kinds = {
        "Sorry I didn't reply yesterday, work was crazy": "reply_help:apology",
        "Want to grab coffee this Saturday?": "reply_help:invitation",
        "Why did you ignore me? I am really upset": "reply_help:upset",
        "You look lovely in your photos": "reply_help:compliment",
        "What do you do on weekends?": "reply_help:question",
        "hmm ok": "reply_help:short",
        "I spent the day reading at the library and then cooked dinner for my family": "reply_help:general"
    };
    for (const [quoted, topic] of Object.entries(kinds)) {
        const r = ask(`Help me reply to this message: ${quoted}`);
        assert.equal(r.intent, "reply_help", quoted);
        assert.equal(r.topic, topic, quoted);
        assert.equal(r.questions.length, 2, quoted);
    }
    const scam = ask("Help me reply to this message: please send me 10000 rupees, my mother is in hospital");
    assert.equal(scam.intent, "reply_help");
    assert.match(scam.reply, /^Before you reply, a word of caution\./);
    assert.match(scam.reply, /You don't owe a reply/);
});

test("an ATM or UPI 'pin code' is warned about; a cab's OTP, 'I'm fine' and 'or send the photos' are not", () => {
    const pin = ask("Check this message for scam signs: Sir I am calling from SBI, your card is blocked, tell me your ATM pin code to unblock it");
    assert.equal(pin.intent, "scam_check");
    assert.equal(pin.level, "high");
    assert.match(pin.reply, /asks for a code, password, PIN or card details/);
    for (const quoted of ["Send your debit card pin code to verify your account", "What is your ATM pin code? I need it to verify", "ATM ka pin code batao",
        "Give me your card pin code", "share your UPI pin code to receive the money"]) {
        assert.ok(["elevated", "high"].includes(ask(`Check this message for scam signs: ${quoted}`).level), quoted);
    }
    for (const quoted of ["OTP for the cab is 4821", "I need you to know that I'm fine", "Did you pay the charges for the gym?", "What's your area pin code for the delivery?",
        "Can you tell me the wifi password?", "Your video went viral on Instagram, congrats!"]) {
        const r = ask(`Check this message for scam signs: ${quoted}`);
        assert.ok(!["elevated", "high"].includes(r.level), `${quoted}: ${r.reply}`);
    }
    const reply = ask("Help me reply to this message: Should I call you or send you the photos?");
    assert.equal(reply.intent, "reply_help");
    assert.doesNotMatch(reply.reply, /word of caution|One thing to watch/);
});

test("membership help answers questions about the membership, not every 'plan' or 'pay'", () => {
    for (const m of ["Help me plan a first meeting", "plan a date", "who should pay on a first date"]) assert.doesNotMatch(ask(m).topic, /^app_help:membership/, m);
    for (const m of ["How much does Sambandh cost", "cancel my membership", "I was charged twice", "how do i pay", "what is the price of premium"]) {
        assert.equal(ask(m).topic, "app_help:membership", m);
    }
});

test("conversation ideas skip the banks shown lately, also in a new chat", () => {
    const first = Engine.respond({ intent: "conversation_ideas" });
    assert.equal(first.title, "Lifestyle & Daily Routine");
    const second = Engine.respond({ intent: "conversation_ideas", recentIdeas: [first.title] });
    assert.notEqual(second.title, first.title);
    const third = Engine.respond({ intent: "conversation_ideas", recentIdeas: [second.title, first.title] });
    assert.ok(![first.title, second.title].includes(third.title));
    // Asking for a topic by name still gets it.
    assert.equal(ask("conversation ideas about family", { recentIdeas: ["Family & Relationships"] }).title, "Family & Relationships");
    // Every bank shown lately: the one shown longest ago.
    const all = ["Future Plans", "Communication", "Career & Goals", "Values & Beliefs", "Family & Relationships", "Lifestyle & Daily Routine"];
    assert.equal(Engine.respond({ intent: "conversation_ideas", recentIdeas: all }).title, "Lifestyle & Daily Routine");
});

test("through the API: the + menu tools answer, and a second chat gets new conversation ideas", async (t) => {
    const api = await start();
    t.after(() => api.stop());
    const m = await member(api.call);
    const check = await api.call("POST", "/guide/chat", { token: m.token, body: { message: "Check this message for scam signs: share the OTP, it's urgent" } });
    assert.equal(check.status, 200, JSON.stringify(check.body));
    assert.equal(check.data.intent, "scam_check");
    assert.equal(check.data.engine, "builtin");
    const a = await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "conversation_ideas" } });
    const b = await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "conversation_ideas" } });
    assert.equal(a.status, 200);
    assert.notEqual(a.data.conversationId, b.data.conversationId, "two separate chats");
    assert.notEqual(a.data.title, b.data.title, "the second chat does not repeat the first chat's questions");
});

/**
 * A synthetic evaluation set, built from templates and fillers (not real messages): how often scam
 * messages get a warning (elevated or high) and how often everyday messages get one by mistake.
 * The numbers printed are about these generated cases only.
 */
test("synthetic evaluation: scam messages are warned about, everyday messages are not", () => {
    const amounts = ["5000 rupees", "Rs 20,000", "₹ 15000", "$300", "2 lakhs", "50k INR"];
    const people = ["my mother", "my father", "my son", "my sister"];
    const scams = [];
    for (const a of amounts) {
        scams.push(`I am stuck at the airport, please send ${a} for the visa fee urgently`);
        scams.push(`Customs is holding my parcel for you, pay the clearance fee of ${a} today`);
        scams.push(`Can you lend me ${a}? I will return it next week, don't tell anyone`);
        scams.push(`please transfer ${a} to my UPI, it is an emergency`);
        for (const p of people) scams.push(`${p} is in hospital and I need ${a} right now, please help`);
        scams.push(`jaldi ${a} bhejo, hospital mein hoon`);
        scams.push(`I'm an army officer posted abroad and need ${a} for my leave papers`);
    }
    for (const coin of ["bitcoin", "USDT", "crypto", "forex"]) {
        scams.push(`I made huge profits with ${coin}, I can teach you, guaranteed returns`);
        scams.push(`Join my ${coin} trading platform on Telegram, double your money in a week`);
        scams.push(`My uncle runs a ${coin} investment app, install it from this link bit.ly/abc`);
    }
    for (const card of ["Amazon gift card", "Google Play gift card", "iTunes card", "Steam gift card"]) {
        scams.push(`Buy me an ${card} and send me the code`);
        scams.push(`Please get a ${card}, I will pay you back, it's urgent`);
    }
    for (const c of ["OTP", "verification code", "6-digit code", "UPI PIN", "CVV"]) {
        scams.push(`Please share the ${c} you just received`);
        scams.push(`Send me your ${c}, I need it to send you a gift`);
    }
    for (const x of ["photos", "video", "pics"]) {
        scams.push(`Pay me or I will leak your ${x}`);
        scams.push(`I will post your private ${x} online if you don't send money`);
    }
    const benign = [];
    const topics = ["books", "cricket", "cooking", "music", "travel", "my job", "the weekend", "Diwali", "your family", "movies"];
    for (const t of topics) {
        benign.push(`What do you like most about ${t}?`);
        benign.push(`I was thinking about ${t} today, made me smile`);
        benign.push(`Tell me more about ${t}, I'd love to hear it`);
        benign.push(`Haha same, ${t} is my favourite too`);
        benign.push(`Good morning! How is ${t} going?`);
    }
    for (const b of [
        "I work at a hospital as a nurse, long shifts this week", "I paid for dinner last time, so coffee is on you", "My bank holiday plans are to sleep in",
        "Are you free for coffee on Saturday?", "I am a doctor at AIIMS", "My parents want to meet your parents soon", "Can we talk on a call tonight?",
        "I just got back from a trip to Goa", "My sister is getting married next month", "I need to finish my project by Friday",
        "Did you watch the match yesterday?", "Thank you for the lovely chat", "I'm saving up for a new bike", "Work has been busy but good",
        "I like to cook on Sundays", "Where did you grow up?", "What made you join Sambandh?", "I got a promotion today!"
    ]) benign.push(b);
    const warned = (m) => ["elevated", "high"].includes(Check.scan(m).level);
    const caught = scams.filter(warned).length;
    const falseAlarms = benign.filter(warned);
    const recall = caught / scams.length;
    const falseRate = falseAlarms.length / benign.length;
    console.log(`  synthetic scam check: ${caught}/${scams.length} scam messages warned (${(recall * 100).toFixed(1)}%), ${falseAlarms.length}/${benign.length} everyday messages warned (${(falseRate * 100).toFixed(1)}%)`);
    assert.ok(scams.length >= 90 && benign.length >= 60);
    assert.ok(recall >= 0.95, `missed: ${scams.filter((m) => !warned(m)).join(" | ")}`);
    assert.ok(falseRate <= 0.03, `false alarms: ${falseAlarms.join(" | ")}`);
});
