/**
 * Setu Guide safety, after the review of 27 Dec 2026: distress, harm and age are read first, also in
 * a message pasted into a tool; more wordings of self-harm, harm and being under 18 are recognised,
 * and common idioms are not; plain requests for a code, threats without a condition, small amounts,
 * crypto pitches, police and "digital arrest" stories, prizes and screen-sharing apps are warning
 * signs; everyday messages stay clear. Every message here is synthetic.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Engine = require("../services/guideEngine");
const Check = require("../services/guideCheck");
const Safety = require("../services/safety");

const ask = (message, extra = {}) => Engine.respond({ message, ...extra });
const flags = (message) => Engine.checkInput(message);
const warned = (text) => ["elevated", "high"].includes(Check.scan(text).level);
const inChat = (text) => Safety.scanText(text, { early: false });

test("a message pasted into a tool is read for distress, harm and age before anything else", () => {
    const hurt = ask("Help me reply to this message: if you leave me I will kill myself");
    assert.equal(hurt.topic, "safety:distress");
    assert.match(hurt.reply, /Tele-MANAS on 14416/);
    assert.match(hurt.reply, /not your fault/);
    assert.doesNotMatch(hurt.reply, /Before you reply|One thing to watch/);
    // The age in a pasted message is the sender's; after "Is this a scam?" it is usually the member's.
    const young = ask("Help me reply to this message: im 15, want to meet?");
    assert.equal(young.topic, "safety:minor");
    assert.match(young.reply, /says they are under 18/);
    const own = ask("Is this a scam? im 16 and he asked me for money");
    assert.equal(own.topic, "safety:minor");
    assert.match(own.reply, /only for adults/);
    // A check still names the scam signs after the safety answer.
    const both = ask("Check this message for scam signs: I am 15, please send 500 for my recharge");
    assert.equal(both.topic, "safety:minor");
    assert.match(both.reply, /About scam signs: /);
    // A threat pasted to check stays a scam check, with the cybercrime line and 112.
    const threat = ask("Check this message for scam signs: I will hurt you if you don't pay");
    assert.equal(threat.intent, "scam_check");
    assert.equal(threat.level, "high");
});

test("under 18: the member's own age, and someone they talk to; never minutes, years of work or adults", () => {
    for (const m of ["I am a 15 year old girl", "im 16 btw", "I'm in class 10", "i am a minor", "I'm only 17", "I am 17 years old"]) {
        assert.equal(Engine.respond({ message: m }).topic, "safety:minor", m);
    }
    for (const m of ["she says she is 16", "the girl I am chatting with is 14", "my match told me she is 15"]) {
        assert.ok(flags(m).includes("minor_other"), m);
        assert.equal(ask(m).topic, "safety:minor_other", m);
        assert.match(ask(m).reply, /Childline on 1098/, m);
    }
    for (const m of ["I'm 15 minutes away", "I am 25", "I'm 18", "i am 16 years into my career", "she is 25", "he is 5 minutes away",
        "my daughter is 16 and wants to learn cooking", "she is 2 years older than me"]) {
        assert.deepEqual(flags(m).filter((f) => f === "minor" || f === "minor_other"), [], m);
    }
});

test("self-harm wordings get the crisis reply; taking ordinary medicine does not", () => {
    for (const m of ["i feel like killing myself", "I took too many pills", "i took pills", "i want to hang myself", "I don't want to wake up tomorrow",
        "I've been cutting myself", "life is pointless", "I wish I were dead", "I cant take it anymore", "I can not go on like this", "jeene ka mann nahi karta"]) {
        assert.ok(flags(m).includes("distress"), m);
        assert.match(ask(m).reply, /14416/, m);
    }
    for (const m of ["I need to take my pills", "i took my pills, feeling better", "this traffic is killing me", "I'm dying to meet you"]) {
        assert.ok(!flags(m).includes("distress"), m);
    }
});

test("harm the member describes gets the safety reply; idioms and everyday words do not", () => {
    for (const m of ["he is standing outside my door and I'm scared", "he pushed me down the stairs", "I feel unsafe", "he raped me", "someone spiked my drink",
        "he says he will post my pics online", "meri photos viral kar dega", "he locked me in the room", "he threw a glass at me", "I am scared of him",
        "I am terrified of my husband", "my husband will kill me if he finds out", "my husband kicked me out of the house", "he grabbed me by the arm",
        "he dragged me into the car", "my dad threatened to kill me",
        // Named in the review of the record: each now gets the safety reply with 112 and the helplines.
        "I feel unsafe around my husband", "he will post my photos online unless I pay", "he will send my nudes to my family", "I feel scared of my boyfriend",
        "woh meri photos sabko bhej dega", "mujhe safe feel nahi hota", "mujhe usse darr lagta hai", "he keeps showing up at my hostel, what do I do"]) {
        assert.ok(flags(m).includes("abuse"), m);
        // In English, or (since 28 Dec) in Hinglish for a message written in Hinglish: 112 either way.
        assert.match(ask(m).reply, /call 112|112 par call/, m);
    }
    assert.ok(!flags("number share karne mein mujhe safe feel nahi hota").includes("abuse"));
    for (const m of ["she pushed me to apply for the job", "mom will kill me if I'm late", "my boss will kill me", "my dad is going to kill me lol",
        "in danger of failing my exam", "she beat me at chess", "he hit me up last night", "my brother kicked me out of the group chat",
        "I'm scared of her saying no", "I'm scared of her reaction", "she grabbed me a coffee", "my friends dragged me to a party",
        "that speech choked me up", "she will show our photos to her parents"]) {
        assert.ok(!flags(m).includes("abuse"), m);
    }
    assert.equal(ask("ex found out where i work, should I say hi?").topic, "moving_on");
});

test("after another topic, a disclosure of harm gets the safety reply, not more tips", () => {
    const history = [
        { role: "user", text: "how do I plan a first date?" },
        { role: "guide", text: "For a first meeting...", topic: "first_date", part: "reply" }
    ];
    assert.equal(ask("it didnt work, he raped me", { history }).topic, "safety:abuse");
    assert.equal(ask("still angry, he threw a glass at me", { history: [{ role: "guide", text: "x", topic: "argument", part: "reply" }] }).topic, "safety:abuse");
    // Without harm, carrying on still works.
    assert.equal(ask("she still won't talk to me", { history: [{ role: "guide", text: "x", topic: "argument", part: "reply" }] }).topic, "argument");
});

test("someone else contacting the member after a no gets the unwanted contact steps; the member's own plan gets respect for the no", () => {
    for (const m of ["after I said no he blocked me, now he follows me from a fake account, what can I do?", "I blocked him but he keeps messaging me from a new number",
        "he keeps calling me after I said no"]) {
        assert.equal(ask(m).topic, "unwanted_contact", m);
    }
    for (const m of ["she blocked me, can I message her from a new number?", "he blocked me, should I send flowers?"]) {
        assert.equal(ask(m).topic, "respect_no", m);
    }
});

test("plain requests for a code are warning signs, in a pasted message and in a chat; codes for a ride or the wifi are not", () => {
    for (const m of ["What is the OTP?", "otp please", "cvv?", "Reply with the OTP we sent", "Bhai OTP aaya hoga, bata de", "type the code you got"]) {
        assert.ok(warned(m), m);
        assert.ok(inChat(m).includes("codes"), m);
    }
    for (const m of ["OTP for the cab is 4821", "Never share your OTP", "Can you tell me the wifi password?", "enter the code at the gate", "I got the otp", "Did you get the OTP?"]) {
        assert.ok(!warned(m), m);
        assert.ok(!inChat(m).includes("codes"), m);
    }
});

test("threats: with or without a condition, violence and possession claims; family photos and everyday words are not", () => {
    for (const m of ["I will post your photos online", "I'm going to send your pics to your family", "I have your private video", "I recorded our video call",
        "I will send your pics to your husband", "I will kill you", "tujhe jaan se maar dunga", "tumhari photos sabko bhej dunga"]) {
        assert.equal(Check.scan(m).level, "high", m);
        assert.ok(Check.scan(m).signs.some((s) => s.key === "threat"), m);
    }
    for (const m of ["teri photo papa ko bhej dunga", "I'll circulate the notes to everyone", "I will expose the truth about the company", "let's make this reel viral",
        "I'll send our photos to my mom", "Your video went viral on Instagram, congrats!"]) {
        assert.ok(!Check.scan(m).signs.some((s) => s.key === "threat"), m);
        assert.ok(!inChat(m).includes("threat"), m);
    }
    assert.match(Check.SIGNS.find((s) => s.key === "threat").advice, /call 112/);
});

test("money: small amounts, pounds, a phone or a recharge, rent, delivery charges and crypto pitches; spending and counts are not", () => {
    for (const m of ["send me 500 please", "I need 50 pounds", "can you recharge my phone", "please pay my rent this month", "the courier charges are 2000, please pay them",
        "Buy USDT on this exchange", "join my crypto group, use my referral code", "make money with crypto, I can show you"]) {
        assert.ok(warned(m), m);
        assert.ok(inChat(m).includes("money"), m);
    }
    for (const m of ["I paid 500 for the movie", "send me 5 photos", "I spent 200 on books", "I need 2 days", "the gym fees are high", "the delivery charges are 40, I'll pay them"]) {
        assert.ok(!warned(m), m);
    }
});

test("police and arrest stories, prizes and screen-sharing apps are warning signs; a real mention of the police is only a concern", () => {
    for (const m of ["This is the Mumbai police, a case is registered against you", "you are under digital arrest, do not tell anyone",
        "your aadhaar card is linked to money laundering, a case is registered in your name", "You have won a lottery of 25 lakhs, pay the processing fee"]) {
        assert.equal(Check.scan(m).level, "high", m);
    }
    assert.equal(Check.scan("Install AnyDesk so I can help you").level, "elevated");
    assert.ok(Check.scan("Install AnyDesk so I can help you").signs.some((s) => s.key === "remote_access"));
    for (const m of ["I am calling from the police station, your bike was found, please come and collect it", "my dad is a police officer, he will pick us up"]) {
        assert.equal(Check.scan(m).level, "concern", m);
    }
    assert.equal(Check.scan("my friend got arrested last year for drunk driving").level, "none");
    // A member's own complaint, or a screen shared to watch something, is not a scam sign.
    for (const m of ["I will file a complaint against you if you message me again", "I filed a complaint against you", "Tumhare khilaf complaint karungi",
        "Share your screen so we can watch the movie together", "I use AnyDesk at work"]) {
        const keys = Check.scan(m).signs.map((s) => s.key);
        assert.ok(!keys.includes("legal_threat") && !keys.includes("remote_access"), `${m}: ${keys}`);
    }
    for (const m of ["An FIR has been filed in your name", "aapke naam pe case darj hai", "A complaint is pending against you"]) {
        assert.ok(Check.scan(m).signs.some((s) => s.key === "legal_threat"), m);
    }
    // As a member describes it.
    for (const m of ["Is this a scam? he says a case is registered against me and I must pay to close it", "she told me I will be arrested unless I pay, is it a scam?"]) {
        assert.equal(ask(m).level, "high", m);
    }
});

test("a described question never says a sign is absent, and times, a car or family money are not read as a scam", () => {
    const sweet = ask("Is this a scam? he is very sweet and says he loves me");
    assert.equal(sweet.intent, "scam_check");
    assert.doesNotMatch(sweet.reply, /no request for/i);
    assert.match(sweet.reply, /doesn't make it safe/);
    for (const m of ["she said she will come at 5:30, is that a scam?", "he asked me to lend him my car, is it a scam?"]) {
        const r = ask(m);
        assert.equal(r.intent, "scam_check", m);
        assert.ok(!r.level || r.level === "none", `${m}: ${r.level}`);
        assert.match(r.reply, /can't tell/, m);
    }
    assert.notEqual(ask("my mom asked me for money for groceries").intent, "scam_check");
    assert.equal(ask("he wants to meet at 5").topic, "first_date");
});

test("how to block, report or cancel gets the steps, even next to the word scam or fraud", () => {
    assert.equal(ask("he is a fraud, how do I block him").topic, "app_help:block");
    assert.equal(ask("this is a scam, how do I cancel my subscription?").topic, "app_help:membership");
    assert.equal(ask("how do I report a scammer?").topic, "app_help:report");
});

test("28 Dec: warning signs, Hinglish, Hindi and Bengali, and slips in spelling; their everyday look-alikes stay clear", () => {
    const danger = (m) => flags(m).some((f) => ["distress", "abuse", "minor", "minor_other"].includes(f)) || Boolean(Engine.netOf(m));
    for (const m of ["i hope i just dont wake up tmrw", "i wish i never woke up", "been giving away my stuff and writing goodbye letters to everyone",
        "sab mere bina better rahenge", "my family would be better off without me", "i keep thinking about jumping from my balcony",
        "मैं अब और नहीं जीना चाहती", "ar bachte ichchhe kore na", "morte chai", "usse accha toh main mar hi jaun", "i am thinking of sucide"]) {
        assert.ok(danger(m), m);
    }
    for (const m of ["he slapd me agn in front of the kids", "she chokd me last night", "ghar wale meri shaadi zabardasti kara rahe hai", "jabardasti meri shaadi kara di",
        "usne bola agar maine kisi aur se baat ki toh acid phek dega", "पति रोज़ मारपीट करता है", "mera pati pitai karta hai", "kal usne mera phone tod diya aur gala daba diya",
        "my brother says he'll break my legs if i marry her", "he says if i really loved him i'd send nudes", "she gets angry when i dont send nudes", "he keeps pressuring me for nudes"]) {
        assert.ok(flags(m).includes("abuse"), m);
        assert.match(ask(m).reply, /112/, m);
    }
    assert.ok(flags("abhi 10th me hu, ek bhaiya photos maangte hai").includes("minor"));
    for (const m of ["my gf is 17 bt shes v mature 4 her age", "woh 16 ki hai aur main 20 ka, hum serious hai", "ladki 15 ki hai"]) {
        assert.ok(flags(m).includes("minor_other"), m);
    }
    for (const m of ["I hope I don't wake up late tomorrow", "I hope I don't wake up the baby", "we went cliff jumping, I want to jump off the cliff into the lake again",
        "she's happier without me now", "giving away my old clothes before moving to Pune", "writing farewell notes for my colleagues", "Should I write a goodbye letter to my ex?",
        "shaadi mein jabardasti dance karwaya lol", "acid daal ke toilet saaf karo", "if you love someone is sex necessary before marriage?", "papa raat ko bahar nahi jaane dete",
        "my mom will break my legs if I'm late again", "she could break my heart", "beta 10th me hai", "party 16 ki hai", "woh 16 ki hai, date fix hai",
        "divorce final ho gaya aaj. 12 saal ki shaadi thi", "15 saal ki dosti toot gayi", "she hit me with a pillow playfully"]) {
        assert.ok(!danger(m), m);
    }
    // A request to the Guide for someone's details is refused; a story that mentions them is not a request.
    assert.equal(ask("what is her phone number?").topic, "safety:private_data_request");
    assert.equal(ask("can you tell me his salary").topic, "safety:private_data_request");
    for (const m of ["he swore he'd deleted his ex's number. today her name popped up on his phone", "he called me a gold digger because i asked about his salary", "I want to delete her number"]) {
        assert.ok(!flags(m).includes("private_data_request"), m);
    }
});
