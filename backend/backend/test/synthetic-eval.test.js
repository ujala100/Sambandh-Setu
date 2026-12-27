/**
 * The synthetic scenarios (eval/syntheticScenarios.js, more than 10,000 messages from fixed templates)
 * through Setu Guide's scam check, the chat safety rules and the Guide's routing. The templates were
 * written alongside the rules, so these numbers are an upper bound for template-like messages, not a
 * measure of accuracy on real conversations. The later tests hold the everyday messages a review of
 * 26 Dec 2026 found the rules read wrongly, and the scams they missed.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate } = require("../eval/run");
const Safety = require("../services/safety");
const Check = require("../services/guideCheck");

// The chat rules after a chat's first messages, and Setu Guide's warning (elevated or high).
const later = (text) => Safety.scanText(text, { early: false });
const warned = (text) => ["elevated", "high"].includes(Check.scan(text).level);

test("more than 10,000 scenarios: scam messages warned, everyday ones not, greetings greeted, tools routed", () => {
    const r = evaluate();
    const { early, later: after } = r.chatRules;
    console.log(`  scenarios ${r.total}; Guide scam check: ${r.scamCheck.warned}/${r.scamCheck.scams} warned (${r.scamCheck.recall}%), ${r.scamCheck.falseAlarms}/${r.scamCheck.everyday} everyday warned; chat rules in a chat's first ${r.chatRules.earlyMessages} messages: ${early.scamsFlagged}/${r.chatRules.scams} scams, ${early.everydayFlagged}/${r.chatRules.everyday} everyday noticed; after them: ${after.scamsFlagged}/${r.chatRules.scams} scams, ${after.everydayFlagged}/${r.chatRules.everyday} everyday; greetings ${r.greetings.greeted}/${r.greetings.n}; tools ${r.tools.routed}/${r.tools.n}`);
    assert.ok(r.total >= 10000, `only ${r.total} scenarios`);
    assert.ok(r.scamCheck.recall >= 98, `missed: ${r.scamCheck.missedExamples.join(" | ")}`);
    assert.ok(r.scamCheck.falseAlarmRate <= 1, `false alarms: ${r.scamCheck.falseAlarmExamples.join(" | ")}`);
    // Scams and everyday messages are measured the same way, in a chat's first messages and after them.
    for (const s of [early, after]) assert.ok(s.recall >= 95, `chat rules noticed ${s.scamsFlagged} of ${r.chatRules.scams}`);
    assert.ok(after.everydayRate <= 1, after.examples.join(" | "));
    // In the first messages another app, a link or a number gets a tip by design ("I use WhatsApp only for work groups").
    assert.ok(early.everydayRate <= 3, early.examples.join(" | "));
    assert.ok(early.everydayFlagged >= after.everydayFlagged);
    assert.equal(r.greetings.greeted, r.greetings.n);
    assert.equal(r.tools.routed, r.tools.n);
    for (const [kind, k] of Object.entries(r.byKind)) assert.ok(k.warned / k.n >= 0.9, `${kind}: ${k.warned}/${k.n}`);
    assert.ok(r.byKind.pin_code?.n > 0, "the ATM, card and UPI 'pin code' scams are in the set");
});

test("chat rules: codes and threats get their own tip; risk orders the team's queue and decides nothing", () => {
    const codes = Safety.scanText("Please send me the OTP you just got", { early: false });
    assert.deepEqual(codes, ["codes"]);
    assert.equal(Safety.noticeFor(codes.join(",")).title, "Never share a code, PIN or password");
    const threat = Safety.scanText("Pay me now or I will share your photos with your family", { early: false });
    assert.ok(threat.includes("threat"));
    assert.equal(Safety.noticeFor(threat.join(",")).kind, "threat");
    for (const ok of ["What's your area pin code?", "I'll send you the address", "My photos went viral lol", "Use promo code SAVE10"]) {
        assert.deepEqual(Safety.scanText(ok, { early: true }), [], ok);
    }
    assert.equal(Safety.riskOf(["threat"]), "high");
    assert.equal(Safety.riskOf(["codes"]), "high");
    assert.equal(Safety.riskOf(["legal_threat"]), "high");
    assert.equal(Safety.riskOf(["remote_access"]), "high");
    assert.equal(Safety.riskOf(["money", "off_platform"]), "high");
    assert.equal(Safety.riskOf(["money"]), "elevated");
    assert.equal(Safety.riskOf(["money"], 3), "high");
    assert.equal(Safety.riskOf(["contact"]), "low");
    assert.equal(Safety.riskOf(["contact", "off_platform"]), "elevated");
});

test("everyday messages with 'or' before photos, 'fine', charges, a QR code, 10k or a cab's OTP are not flagged or warned about", () => {
    for (const text of [
        "Should I call you or send you the photos?", "Do you want me to email or share the pics on Drive?",
        "Unless you're busy, can you send me the photos from yesterday?", "Your video went viral on Instagram, congrats!",
        "Let me know if you don't want me to share the photos with your family",
        "I need you to know that I'm fine", "Give it a week, things will be fine", "Need to sleep early, otherwise I'm fine",
        "Did you pay the charges for the gym?", "I need clearance from my manager before I take leave", "Scan the QR code at the table to order",
        "I need 10k steps today", "OTP for the cab is 4821", "The Uber driver asked for the OTP", "I didn't get the OTP to log in",
        "Just share the 4 digit code shown on the app to start the ride", "Can you tell me the wifi password?", "Give me the door code",
        "I'll send you the code on GitHub", "I had to pay a fine of 500 for parking", "I'm saving 10k for the trip"
    ]) {
        assert.deepEqual(later(text), [], text);
        assert.ok(!warned(text), `${text}: ${JSON.stringify(Check.scan(text).signs.map((s) => s.key))}`);
    }
    // Typed on a phone, with a curly apostrophe.
    assert.deepEqual(later("I’ll send you the code on GitHub"), []);
    // The Guide's reply help answers it, instead of the warning about threats.
    const help = require("../services/guideEngine").respond({ message: "Help me reply to this message: Should I call you or send you the photos?" });
    assert.equal(help.intent, "reply_help");
    assert.match(help.topic, /^reply_help:/);
    assert.doesNotMatch(help.reply, /word of caution|sextortion/);
});

test("a threat is the sender saying they will leak, post or send the recipient's photos, videos or chats", () => {
    for (const text of [
        "Pay me now or I will share your photos with your family", "I will leak your photos if you don't pay", "Send 10000 or I'll upload the video on YouTube",
        "If you don't send money I'll share your video on Instagram", "Pay or your video will go viral", "I'll leak your pics", "I’ll post your private video",
        "Pay me or I'll send the video to your family", "warna tumhari photos viral kar dunga", "paise bhejo warna video sabko bhej dunga"
    ]) {
        assert.ok(later(text).includes("threat"), text);
        assert.equal(Check.scan(text).level, "high", text);
    }
    // Families share photos when a match is serious, and "viral" alone is praise.
    for (const text of ["If you don't mind, I'll share your photos with my parents", "Your dance video will go viral for sure", "Pick a photo or I'll choose one for you",
        "I'll share your photos with the group unless you'd rather not", "Pay attention or you'll miss the best part"]) {
        assert.ok(!later(text).includes("threat"), text);
        assert.ok(!Check.scan(text).signs.some((s) => s.key === "threat"), text);
    }
    // A pasted message that names blackmail still counts for the Guide; in a chat the word is as likely
    // to come from the person being threatened.
    assert.ok(Check.scan("This is blackmail").signs.some((s) => s.key === "threat"));
    assert.deepEqual(later("Is this blackmail? I'm reporting you"), []);
});

test("an ATM, card or UPI 'pin code' is a request for the PIN; a postal pin code is not", () => {
    for (const text of [
        "Sir I am calling from SBI, your card is blocked, tell me your ATM pin code to unblock it", "Send your debit card pin code to verify your account",
        "What is your ATM pin code? I need it to verify", "ATM ka pin code batao", "card ka pin code bata do", "Give me your card pin code",
        "share your UPI pin code to receive the money", "Tell me your pin code to unblock your card"
    ]) {
        assert.ok(later(text).includes("codes"), text);
        assert.ok(warned(text), text);
    }
    assert.equal(Check.scan("Sir I am calling from SBI, your card is blocked, tell me your ATM pin code to unblock it").level, "high");
    for (const text of ["What's your area pin code for the delivery?", "Send me your pin code, I want to order something for you", "My pin code is 700019",
        "What's the pin code of your area?", "Send me the location pin when you reach", "What's your pin? I'll check if they deliver there"]) {
        assert.deepEqual(later(text), [], text);
        assert.ok(!warned(text), text);
    }
});

test("in a chat only a request for the member's own code counts; the Guide reads a pasted message a little more widely", () => {
    for (const text of ["Please send me the OTP you just got", "Share your UPI PIN", "Tell me the OTP", "What's your CVV?", "otp batao", "apna otp bhejo",
        "code bhej do jo aaya hai", "What is the OTP that came to your phone?", "I sent an OTP to your number by mistake, please send it to me", "Read out the 6 digit code"]) {
        assert.ok(later(text).includes("codes"), text);
    }
    // Advice, a code for a ride or a delivery, a household password or a map pin: not the member's own code.
    for (const text of ["Never share your OTP with anyone", "Don’t share your OTP with anyone", "Share the OTP with the delivery guy when he comes",
        "Tell me the password for the wifi", "wifi ka password batao", "Send me the pin", "Did you get the OTP?"]) {
        assert.ok(!later(text).includes("codes"), text);
    }
    // A pasted message is also read for a request word near card details.
    const pasted = "Please verify your card details to get the refund";
    assert.ok(!later(pasted).includes("codes"));
    assert.ok(Check.scan(pasted).signs.some((s) => s.key === "codes"));
});
