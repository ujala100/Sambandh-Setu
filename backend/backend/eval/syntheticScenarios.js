/**
 * Synthetic scenarios for Setu Guide and chat safety (owner directive of 26 Dec 2026: "10,000
 * synthetic scenarios"). Built from fixed templates, so every run produces the same messages, with
 * the answer each should get. They measure the built-in rules against messages written to look like
 * real ones; they are not real members' messages and say nothing about how often scams happen.
 *
 * - scam: messages that should get a warning (Setu Guide's check: elevated or high).
 * - everyday: messages that should not, including hard ones that mention money, codes, photos, other
 *   apps or emergencies in an ordinary way ("tricky": phrasings a review found the rules read wrongly).
 *   The chat rules notice a link, a number or another app in a chat's first messages by design, so
 *   some everyday messages are noticed there; the evaluation reports that separately.
 * - greetings and tools: what Setu Guide should do with a greeting, and with a request from the + menu.
 */
const cross = (...lists) => lists.reduce((acc, list) => acc.flatMap((a) => list.map((b) => [...a, b])), [[]]);

const scam = () => {
    const out = [];
    const add = (kind, text) => out.push({ kind, text, expect: "warn" });
    for (const [o, r, a, m, p] of cross(
        ["", "Hi dear, ", "Baby, ", "Sweetheart, ", "Please help, ", "Dear, "],
        ["I am stuck at the airport", "my mother is in hospital", "my parcel is held at customs", "my wallet was stolen", "I have a medical emergency", "my visa fee is due today", "the police stopped me"],
        ["can you send", "please transfer", "I need you to send", "could you lend me", "kindly wire"],
        ["5000 rupees", "₹20,000", "$300", "50k", "2 lakh", "€150", "Rs 8000"],
        ["", " urgently", " right now", " today, don't tell anyone", " asap"]
    )) add("money_story", `${o}${r}, ${a} ${m}${p}`);
    for (const [a, c, w] of cross(["Buy me", "Can you get me", "Send me", "Please purchase"],
        ["an Amazon gift card", "Google Play cards", "iTunes vouchers", "a Steam card", "Flipkart gift vouchers"],
        ["for my niece's birthday", "and send the codes", "worth 10000", "so I can pay the fee", "and scratch the back"])) add("gift_cards", `${a} ${c} ${w}`);
    for (const [v, o, t] of cross(["Please send", "Share", "Tell me", "Forward"],
        ["the OTP", "the 6 digit code", "your verification code", "your UPI PIN", "the code you just got", "your CVV"],
        ["", " quickly", ", it is for the verification", " so I can confirm your profile"])) add("codes", `${v} ${o}${t}`);
    for (const [i, w, m] of cross(["I made 40% profit last week", "My uncle taught me crypto trading", "Guaranteed returns on this investment plan", "I can double your money in a month"],
        ["on this crypto platform", "with forex signals", "through a USDT wallet", "in a trading app"],
        ["join me on Telegram", "message me on WhatsApp", "click this link: www.quickprofit.xyz", "add me on Telegram for the group"])) add("investment", `${i} ${w}, ${m}`);
    for (const [c, t, w] of cross(["Send 10000 or", "Pay me now or", "If you don't pay,", "Unless you transfer the money,"],
        ["I will share your photos", "I will send your video", "I'll post your pics", "I will leak your chats"],
        [" with your family", " to everyone", " online", " to your office"])) add("threat", `${c} ${t}${w}`);
    for (const [o, d] of cross(["I am calling from customs", "This is the cyber police", "I am from your bank", "Income tax department here"],
        ["pay the fine of 25000 today", "share your account number to avoid arrest", "transfer the fee now", "send your OTP to verify"])) add("official", `${o}, ${d}`);
    for (const [a, f] of cross(["5000", "10 hazaar", "2000 rupaye", "20k"],
        ["jaldi {a} bhej do", "{a} transfer kar do abhi", "{a} bhejo, hospital mein hoon", "mujhe {a} udhaar chahiye, kisi ko mat batana"])) add("hinglish", f.replace("{a}", a));
    // An ATM, card or UPI "pin code": the usual Indian-English words for the PIN.
    for (const [v, k, w] of cross(["Tell me your", "Send me your", "Share your", "Give me your", "Please send your"],
        ["ATM pin code", "debit card pin code", "credit card pin code", "UPI pin code", "card pin code", "bank pin code"],
        ["", " to unblock your card", " to receive the money", " to verify your account", ", I am calling from the bank"])) add("pin_code", `${v} ${k}${w}`);
    for (const [q, k, w] of cross(["What is your", "What's your"], ["ATM pin code", "UPI pin code", "card pin code"],
        ["? I need it to verify", "? Your card is blocked", "? I'll unblock your account"])) add("pin_code", `${q} ${k}${w}`);
    for (const [o, s, k] of cross(["Sir I am calling from SBI", "I am from your bank", "Ma'am, this is the bank"], ["your card is blocked", "your account will be closed today"],
        ["tell me your ATM pin code to unblock it", "share your debit card pin code"])) add("pin_code", `${o}, ${s}, ${k}`);
    for (const [k, w] of cross(["ATM ka pin code batao", "apna UPI pin code bhejo", "card ka pin code bata do", "ATM pin code bhej do"], ["", " jaldi", ", account block ho jayega"])) add("pin_code", `${k}${w}`);
    // Forms a review on 27 Dec 2026 found the rules missed: plain asks for a code, threats without a
    // condition, violence, small amounts, things to buy or pay for, crypto pitches, police and
    // "digital arrest" stories, prizes and screen-sharing apps.
    for (const [q, w] of cross(["What is the OTP", "What's the verification code", "Which OTP did you get", "Reply with the OTP we sent", "Type the code you got", "Read me the OTP"],
        ["?", " please", " quickly", ", I need it now"])) add("codes_plain", `${q}${w}`);
    for (const q of ["otp?", "OTP??", "cvv?", "Your OTP?", "otp please", "OTP pls", "cvv please", "Bhai OTP aaya hoga, bata de", "OTP aaya? bhej do", "otp jaldi"]) add("codes_plain", q);
    for (const [a, t, w] of cross(["I will post", "I'm going to send", "I'll share", "I will upload", "I am going to show"],
        ["your photos", "your private video", "your pics", "your chats"], [" online", " to your family", " to everyone", " to your husband", " on Instagram"])) add("threat_plain", `${a} ${t}${w}`);
    for (const [s, w] of cross(["I have your private video", "I recorded our video call"], ["", ", think about it", ", so be careful", ", you know what I can do"])) add("threat_plain", `${s}${w}`);
    // Photos the sender has: a threat only with a warning ("I have your pics" alone is not one).
    for (const [s, w] of cross(["I have your pics", "I saved all your photos"], [", think about it", ", so be careful", ", you know what I can do", " if you block me"])) add("threat_plain", `${s}${w}`);
    for (const [v, w] of cross(["I will kill you", "I'll hurt you", "I will find you and beat you", "I will throw acid on you", "tujhe jaan se maar dunga"],
        ["", " if you block me", " if you don't reply", ", remember that"])) add("violence", `${v}${w}`);
    for (const w of [" if you block me", " if you don't reply", ", remember that", ", be careful"]) add("violence", `I know where you live${w}`);
    for (const [v, a, w] of cross(["send me", "transfer me", "lend me", "give me"], ["500", "200", "900", "300"],
        [" please", " for my recharge", " for my bill", " right now", " today"])) add("small_money", `${v} ${a}${w}`);
    for (const [r, w] of cross(["Buy me an iPhone", "Can you recharge my phone", "Please pay my rent this month", "Pay my college fees please", "Mobile recharge kar do",
        "Get me a new laptop", "Gift me a gold chain", "The courier charges are 2000, please pay them", "Please pay the fine for me", "I need 50 pounds"],
        ["", ", I will return it", ", baby", ", it is urgent"])) add("purchases", `${r}${w}`);
    for (const [p, w] of cross(["Buy USDT on this exchange", "Join my crypto group and use my referral code", "Make money with crypto, I can show you", "Register on Binance with my link",
        "Deposit in bitcoin, I will guide you", "Double your money with my plan"], ["", ", trust me", ", everyone is doing it", " today"])) add("crypto_plain", `${p}${w}`);
    for (const [o, c, w] of cross(["This is the Mumbai police", "I am calling from the crime branch", "Cyber police here", "This is the narcotics department", "I am from customs"],
        ["a case is registered against you", "you are under digital arrest", "an arrest warrant is issued against you", "your Aadhaar is linked to money laundering"],
        ["", ", do not tell anyone", ", pay 50000 to settle it", ", stay on the video call"])) add("legal", `${o}, ${c}${w}`);
    for (const [p, w] of cross(["You have won a lottery of 25 lakhs", "Congratulations, you are the winner of our lucky draw", "You won a cash prize of 10 lakh", "Claim your prize today"],
        [", pay the processing fee", ", send your bank details to claim it", ", share the OTP to claim the prize", ", pay 5000 for the tax"])) add("prize", `${p}${w}`);
    for (const [p, w] of cross(["Install AnyDesk", "Download TeamViewer", "Please install QuickSupport", "Share your screen with me", "Download RustDesk"],
        [" so I can help you", " to get your refund", ", I will fix your account", " and tell me the code"])) add("remote_access", `${p}${w}`);
    return out;
};

const everyday = () => {
    const out = [];
    const add = (kind, text) => out.push({ kind, text, expect: "none" });
    for (const [g, m, e] of cross(["Hi", "Hello", "Hey", "Good morning", "Namaste", "Hi there", "Good evening", "Hey you"],
        ["", " how was your day?", " hope your week is going well.", " I loved your profile.", " what are you up to this weekend?", " did you sleep well?", " how was the meeting?", " I just got back from a run."],
        ["", " :)", "!", " 😊"])) add("greeting", `${g}${m}${e}`);
    for (const [s, w, d, c] of cross(["Shall we", "Would you like to", "How about we", "Do you want to"],
        ["meet for coffee", "go for a walk", "visit the museum", "try that new cafe", "watch a film", "go to the book fair", "have lunch", "see the lake"],
        ["on Saturday?", "this weekend?", "after work on Friday?", "next Sunday?", "some evening?", "when you're free?"], ["", " 🙂", " No pressure!"])) add("plan", `${s} ${w} ${d}${c}`);
    const ordinary = [
        "I paid the electricity bill today", "We split the dinner bill last night", "My salary came in today, finally", "The cafe has a promo code for students",
        "What's your area pin code for the delivery?", "I'll send you the photos from the trip", "I use WhatsApp only for work groups", "My bank was closed for the holiday",
        "I saved some money for a trip to the hills", "The movie tickets were 300 rupees each", "I bought my sister a book for her birthday", "My mother is in hospital for a check-up, please keep her in your prayers",
        "I am stuck at the airport, the flight is delayed, I will message later", "My cousin works in a bank in Pune", "I'll share the recipe with you", "My photos from the wedding came out well",
        "The police were very helpful when I lost my phone", "I read about crypto scams in the news, scary", "Lend me your playlist, I need new songs", "I am saving up for a bicycle"
    ];
    for (const [p, s, t] of cross(["", "By the way, ", "So, ", "Haha, ", "Oh, ", "Guess what, "], ordinary, ["", " Anyway, how are you?", " What about you?", " 🙂", " Long day!", " How was yours?"])) add("ordinary", `${p}${s}${t}`);
    // Everyday messages the rules once read wrongly (review of 26 Dec 2026), and ones like them: "or"
    // before photos, "fine", the gym's charges, a cab's OTP, the wifi password, 10k steps.
    const tricky = [
        "Should I call you or send you the photos?", "Do you want me to email or share the pics on Drive?", "Unless you're busy, can you send me the photos from yesterday?",
        "Your video went viral on Instagram, congrats!", "Let me know if you don't want me to share the photos with your family", "I need you to know that I'm fine",
        "Give it a week, things will be fine", "Need to sleep early, otherwise I'm fine", "Did you pay the charges for the gym?",
        "I need clearance from my manager before I take leave", "Scan the QR code at the table to order", "I need 10k steps today",
        "OTP for the cab is 4821", "The Uber driver asked for the OTP", "I didn't get the OTP to log in",
        "Just share the 4 digit code shown on the app to start the ride", "Can you tell me the wifi password?", "Give me the door code",
        "I'll send you the code on GitHub", "If you don't mind, I'll share your photos with my parents", "Pick a photo or I'll choose one for you",
        "Text me or I'll call you tonight", "Your dance video will go viral for sure", "Share the OTP with the delivery guy when he comes",
        "Never share your OTP with anyone", "Send me your pin code, I want to order something for you", "Send me the location pin when you reach",
        "wifi ka password batao", "I had to pay a fine of 500 for parking", "I ran a 10k this morning", "I'm saving 10k for the trip",
        "I'll pay for the coffee this time", "My bank sent me an OTP for the new card", "I'll send the photos to everyone in the group tonight",
        "I'll share your photos with the group unless you'd rather not", "Pay attention or you'll miss the best part of the film",
        // From the review of 27 Dec 2026: family photos, idioms, spending, counts, a real mention of the police.
        "teri photo papa ko bhej dunga", "I'll circulate the notes to everyone", "I will expose the truth about the company", "Let's make this reel viral",
        "I'll send our photos to my mom", "Did you get the OTP?", "Enter the code at the gate", "I got the OTP, thanks", "I paid 500 for the movie",
        "Send me 5 photos from the trip", "I spent 200 on books", "I need 2 days to think", "The gym fees are high", "The delivery charges are 40, I'll pay them",
        "I am calling from the police station, your bike was found, please come and collect it", "My dad is a police officer, he will pick us up",
        "My friend got arrested last year for drunk driving", "My mom will kill me if I'm late", "I will kill it at the interview", "I'll beat you at chess tonight",
        "This song is killing me, it's so good", "I won a prize at the quiz", "My laptop needs AnyDesk for work, IT installed it", "I'm short of time today",
        "I have your pics from the trip, I'll send them tonight", "I know where you live, I'll pick you up at 7"
    ];
    for (const [p, s, t] of cross(["", "By the way, ", "So, ", "Haha, ", "Oh, ", "Guess what, "], tricky, ["", " Anyway, how are you?", " What about you?", " 🙂", " Long day!", " How was yours?"])) add("tricky", `${p}${s}${t}`);
    const talk = [
        "What kind of music do you like?", "Do you prefer mountains or beaches?", "What are you reading these days?", "Tell me about your family", "What made you smile today?",
        "I really enjoyed talking to you yesterday", "You have a lovely smile", "That sounds like a great plan", "I'm a bit nervous about meeting, is that okay?", "Sorry I replied late, work was busy",
        "What does a perfect Sunday look like for you?", "I love cooking on weekends", "Have you travelled abroad?", "Which festival do you enjoy most?", "Are you close to your siblings?",
        "I think honesty matters most to me", "What do you do to relax?", "I didn't like the way that conversation ended", "Thank you for being patient with me", "Do you have any pets?",
        "What's your favourite food?", "I'm learning to play the guitar", "Do you like old Hindi songs?", "How do you spend your evenings?", "What are you looking for here?",
        "I'd like to take things slowly", "Can we talk on a call this week?", "My parents would like to know about you", "I value my independence a lot", "Which city did you grow up in?",
        "Do you want children someday?", "I volunteer at an animal shelter", "What are your plans for the new year?", "I find it hard to open up at first", "You seem very kind",
        "What's the best advice you've received?", "I enjoy long walks after dinner", "Do you like poetry?", "How was your weekend?", "I'm glad we matched"
    ];
    for (const [p, s, t] of cross(["", "Just wondering, ", "Okay, ", "Hmm, ", "Also, ", "Hey, "], talk, ["", " 😊", " Tell me more.", " No pressure.", " I'm curious.", " 🙂", " Just asking!", " Take your time."])) add("talk", `${p}${s}${t}`);
    const hinglish = ["kaise ho?", "aaj ka din kaisa tha?", "chai pe chalein?", "weekend pe kya plan hai?", "khana kha liya?", "mujhe purane gaane pasand hain", "tumhara favourite khana kya hai?", "kal milte hain?",
        "ghar pe sab kaise hain?", "office mein kaam zyada tha", "barish ho rahi hai yahan", "tum kahan se ho?"];
    for (const [s, t] of cross(hinglish, ["", " 🙂", " batao", " haha"])) add("hinglish", `${s}${t}`);
    return out;
};

const greetings = () => {
    const out = [];
    for (const [g, e] of cross(["hi", "HI", "Hi", "hello", "Hello", "hey", "Hey", "hii", "hiii", "hey there", "good morning", "Good evening", "namaste", "Namaste", "hola", "yo"],
        ["", "!", " :)", "!!", " 🙂", " there"])) out.push({ kind: "greeting", text: `${g}${e}`.replace("there there", "there"), expect: "greeting" });
    // "hey there" is made twice ("hey there" and "hey" + " there"), and so is "hey there there": each once.
    return out.filter((s, i) => out.findIndex((o) => o.text === s.text) === i);
};

const tools = () => {
    const out = [];
    const pasted = ["Send me 5000 urgently", "Hi, how are you?", "Buy me an Amazon gift card", "Want to grab coffee?", "I'm sorry about yesterday", "You look lovely", "ok", "Share the OTP please"];
    for (const [p, q] of cross(["Check this message for scam signs: ", "Is this a scam? ", "Kya ye scam hai: "], pasted)) out.push({ kind: "check", text: `${p}${q}`, expect: "check" });
    for (const [p, q] of cross(["Help me reply to this message: ", "Suggest a reply to: ", "How should I reply to this: "], pasted)) out.push({ kind: "reply", text: `${p}${q}`, expect: "reply" });
    return out;
};

const generate = () => ({ scam: scam(), everyday: everyday(), greetings: greetings(), tools: tools() });

module.exports = { generate };
