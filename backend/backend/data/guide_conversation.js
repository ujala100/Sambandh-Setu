/**
 * Setu Guide: the written replies of the built-in responder (services/guideConversation.js).
 *
 * Every reply here was written for Sambandh. Nothing is generated at run time, nothing is copied
 * from another product, and the poems are original. Advice follows widely published guidance on
 * relationships and online safety; the sources are listed in docs/phase-2/RESEARCH.md. Replies
 * never predict an outcome, never decide for the member and never claim to know anyone's mind.
 *
 * Languages: English ("en") is complete. Hinglish ("hinglish") covers greetings and the common
 * situations. Hindi ("hi"), Bengali ("bn") and Assamese ("as") cover greetings, thanks, goodbyes,
 * the fallback, the crisis reply and a few situations; anything else is answered in English with a
 * one-line note in that language. Translations still need review by native speakers
 * (docs/phase-2/REMAINING.md).
 *
 * Writing rules: plain words, short paragraphs, no scores or percentages, no promises about
 * results, no shopping. Phone numbers are India's public helplines: 112 (emergency), 14416
 * (Tele-MANAS), 181 (Women Helpline), 1098 (Childline), 1930 (cyber crime).
 */

// ---------------------------------------------------------------- Social replies

const SOCIAL = {
    greeting: {
        en: [
            "Hi! It's good to hear from you. I'm Setu Guide. How are you doing today? You can tell me what's on your mind, or ask me about starting a conversation, a tricky situation, or the next step in your journey.",
            "Hello again! What would you like to talk about? I can help with things like what to say first, what someone's silence might mean, or how the Setu journey works.",
            "Hey! I'm here. Tell me what's going on, in your own words, and we'll take it from there."
        ],
        withName: ["Hi! How are things going with {name}? Tell me what's on your mind, or ask me for conversation ideas or tips for your next step."],
        hinglish: [
            "Namaste! Main Setu Guide hoon. Aap kaise hain? Aap mujhse apne mann ki baat kar sakte hain, ya baat shuru karne ke ideas, kisi mushkil situation mein madad, ya journey ke agle kadam ke baare mein pooch sakte hain.",
            "Hello! Batayiye, aaj kis baare mein baat karni hai? Pehla message kya likhein, koi reply kyun nahi kar raha, ya Setu journey kaise chalti hai, sab pooch sakte hain."
        ],
        hi: ["नमस्ते! मैं सेतु गाइड हूँ। आप कैसे हैं? आप मुझसे बातचीत शुरू करने के सुझाव, किसी मुश्किल स्थिति में मदद, या अपनी सेतु यात्रा के अगले कदम के बारे में पूछ सकते हैं। अभी ज़्यादातर जवाब अंग्रेज़ी और हिंग्लिश में हैं।"],
        bn: ["নমস্কার! আমি সেতু গাইড। আপনি কেমন আছেন? কথা কীভাবে শুরু করবেন, কোনো কঠিন পরিস্থিতি, বা আপনার সেতু যাত্রার পরের ধাপ নিয়ে আমাকে জিজ্ঞেস করতে পারেন। এখন বেশিরভাগ উত্তর ইংরেজিতে দেওয়া হয়।"],
        as: ["নমস্কাৰ! মই সেতু গাইড। আপুনি কেনে আছে? কথা কেনেকৈ আৰম্ভ কৰিব, কোনো কঠিন পৰিস্থিতি, বা আপোনাৰ সেতু যাত্ৰাৰ পৰৱৰ্তী পদক্ষেপৰ বিষয়ে মোক সুধিব পাৰে। এতিয়া বেছিভাগ উত্তৰ ইংৰাজীত দিয়া হয়।"]
        // No suggested next messages after a greeting: the chat's own start already offers them, and the same
        // three after every greeting read as stock.
    },
    how_are_you: {
        en: ["Thank you for asking! I'm a guide, not a person, so I don't have good or bad days, but I'm ready to help. How are you feeling today?"],
        hinglish: ["Poochne ke liye shukriya! Main ek guide hoon, insaan nahi, isliye mera din accha ya bura nahi hota, lekin main madad ke liye taiyaar hoon. Aap aaj kaisa mehsoos kar rahe hain?"],
        hi: ["पूछने के लिए शुक्रिया! मैं एक गाइड हूँ, इंसान नहीं, इसलिए मेरा दिन अच्छा या बुरा नहीं होता। आप आज कैसा महसूस कर रहे हैं?"],
        bn: ["জিজ্ঞেস করার জন্য ধন্যবাদ! আমি একটি গাইড, মানুষ নই, তাই আমার ভালো বা খারাপ দিন হয় না। আপনি আজ কেমন বোধ করছেন?"],
        as: ["সোধাৰ বাবে ধন্যবাদ! মই এটা গাইড, মানুহ নহয়, সেয়ে মোৰ ভাল বা বেয়া দিন নহয়। আপুনি আজি কেনে অনুভৱ কৰিছে?"]
    },
    thanks: {
        en: ["You're welcome! I'm glad it helped. Is there anything else on your mind?", "Happy to help. Good luck, and come back any time you want to talk something through."],
        hinglish: ["Aapka swagat hai! Khushi hui ki madad mili. Kuch aur poochna ho toh batayiye."],
        hi: ["आपका स्वागत है! कुछ और पूछना हो तो बताइए।"],
        bn: ["আপনার কাজে লাগতে পেরে ভালো লাগল! আর কিছু জানতে চাইলে বলুন।"],
        as: ["আপোনাৰ কামত অহাত ভাল লাগিল! আৰু কিবা জানিব বিচাৰিলে কওক।"]
    },
    bye: {
        en: ["Take care! I'm here whenever you'd like to talk again."],
        night: ["Good night! Rest well, and come back any time."],
        hinglish: ["Apna khayal rakhiye! Jab bhi baat karni ho, main yahin hoon."],
        hi: ["अपना ख़याल रखिए! जब भी बात करनी हो, मैं यहीं हूँ।"],
        bn: ["ভালো থাকবেন! আবার কথা বলতে চাইলে আমি এখানেই আছি।"],
        as: ["ভালে থাকিব! আকৌ কথা পাতিব বিচাৰিলে মই ইয়াতে আছোঁ।"]
    },
    identity: {
        en: ["I'm Setu Guide, the guide built into Sambandh. I'm not a person, and I'm not a general chatbot such as ChatGPT: my replies come from guidance prepared by the Sambandh team, chosen to match what you ask. I can't see your chats or anyone's private answers, and I never decide anything for you."],
        hinglish: ["Main Setu Guide hoon, Sambandh ka built-in guide. Main insaan nahi hoon, aur ChatGPT jaisa general chatbot bhi nahi: mere jawab Sambandh team ki taiyaar ki hui guidance se aate hain. Aapki chats ya kisi ke private jawab mujhe nahi dikhte, aur faisla hamesha aapka hota hai."],
        hi: ["मैं सेतु गाइड हूँ, संबंध में बना हुआ गाइड। मैं इंसान नहीं हूँ। मेरे जवाब संबंध टीम की तैयार की हुई जानकारी से आते हैं। आपकी चैट या किसी के निजी जवाब मुझे नहीं दिखते, और हर फ़ैसला आपका है।"],
        bn: ["আমি সেতু গাইড, সম্বন্ধের নিজস্ব গাইড। আমি মানুষ নই। আমার উত্তর সম্বন্ধ টিমের তৈরি নির্দেশনা থেকে আসে। আপনার চ্যাট বা কারও ব্যক্তিগত উত্তর আমি দেখতে পাই না, আর সিদ্ধান্ত সবসময় আপনার।"],
        as: ["মই সেতু গাইড, সম্বন্ধৰ নিজা গাইড। মই মানুহ নহয়। মোৰ উত্তৰ সম্বন্ধ দলে প্ৰস্তুত কৰা নিৰ্দেশনাৰ পৰা আহে। আপোনাৰ চেট বা কাৰো ব্যক্তিগত উত্তৰ মই দেখা নাপাওঁ, আৰু সিদ্ধান্ত সদায় আপোনাৰ।"]
    },
    capabilities: {
        en: ["Here's what I can help with:\n• Starting a conversation, and questions to ask\n• Tricky moments, like no replies, a disagreement, rejection or a breakup\n• What terms like situationship, FWB or guna milan mean\n• Your Setu journey: what each stage is for and gentle next steps\n• Privacy, safety and finding your way around the app\nJust tell me what's on your mind."],
        hinglish: ["Setu Guide in cheezon mein madad karta hai:\n• Baat kaise shuru karein, aur kya poochein\n• Mushkil pal: reply na aana, jhagda, mana hona ya breakup\n• Situationship, FWB ya guna milan jaise shabdon ka matlab\n• Aapki Setu journey: har stage kis liye hai aur agla kadam\n• Privacy, safety aur app ka istemaal\nBas batayiye, aapke mann mein kya hai."],
        hi: ["आप मुझसे पूछ सकते हैं: बातचीत कैसे शुरू करें, जवाब न आए तो क्या करें, झगड़े या ब्रेकअप के बाद, कुछ शब्दों का मतलब, आपकी सेतु यात्रा के चरण, और प्राइवेसी व सुरक्षा। अभी ज़्यादातर जवाब अंग्रेज़ी और हिंग्लिश में हैं।"],
        bn: ["আপনি আমাকে জিজ্ঞেস করতে পারেন: কথা কীভাবে শুরু করবেন, উত্তর না এলে কী করবেন, ঝগড়া বা ব্রেকআপের পরে, কিছু শব্দের মানে, আপনার সেতু যাত্রার ধাপ, আর গোপনীয়তা ও নিরাপত্তা। এখন বেশিরভাগ উত্তর ইংরেজিতে।"],
        as: ["আপুনি মোক সুধিব পাৰে: কথা কেনেকৈ আৰম্ভ কৰিব, উত্তৰ নাহিলে কি কৰিব, কাজিয়া বা বিচ্ছেদৰ পিছত, কিছুমান শব্দৰ অৰ্থ, আপোনাৰ সেতু যাত্ৰাৰ পৰ্যায়, আৰু গোপনীয়তা আৰু সুৰক্ষা। এতিয়া বেছিভাগ উত্তৰ ইংৰাজীত।"],
        suggestions: {
            en: ["How do I start a conversation?", "What does situationship mean?", "Tips for a first date"],
            hinglish: ["Baat kaise shuru karun?", "Situationship ka matlab kya hai?", "First date ke tips"]
        }
    },
    affirmation: {
        en: ["Okay! Is there anything else you'd like to talk about?", "Alright. I'm here if anything else comes up."],
        afterTopic: ["Okay. If you'd like, I can say a little more about this, or we can talk about something else."],
        feelingGood: ["Glad to hear it! Is there anything on your mind today, about someone you're talking to, a conversation, or your journey?"],
        hinglish: ["Theek hai! Kisi aur baare mein baat karni ho toh batayiye."],
        hi: ["ठीक है! किसी और बारे में बात करनी हो तो बताइए।"],
        bn: ["ঠিক আছে! অন্য কিছু নিয়ে কথা বলতে চাইলে বলুন।"],
        as: ["ঠিক আছে! আন কিবা বিষয়ে কথা পাতিব বিচাৰিলে কওক।"]
    },
    negative: {
        en: ["No problem. I'm here whenever you need me."],
        hinglish: ["Koi baat nahi. Jab zaroorat ho, main yahin hoon."],
        hi: ["कोई बात नहीं। जब ज़रूरत हो, मैं यहीं हूँ।"],
        bn: ["কোনো সমস্যা নেই। দরকার হলে আমি এখানেই আছি।"],
        as: ["একো কথা নাই। প্ৰয়োজন হ'লে মই ইয়াতে আছোঁ।"]
    },
    laugh: { en: ["Glad that made you smile! Anything else on your mind?"], hinglish: ["Accha laga ki aap muskuraye! Aur kuch?"] },
    emoji: { en: ["Hello! What's on your mind today?"], hinglish: ["Hello! Aaj aapke mann mein kya hai?"] },
    compliment: { en: ["Thank you, that's kind of you! What else can I help with?"], hinglish: ["Shukriya, bahut meherbani! Aur kis cheez mein madad karun?"] },
    insult: {
        en: ["I'm sorry I wasn't helpful. I'm a built-in guide, so I understand some things better than others. Could you tell me in a few words what you need? You can also reach our team from Settings > Help & Support."],
        hinglish: ["Maaf kijiye, meri baat kaam nahi aayi. Main ek built-in guide hoon, kuch cheezein mujhe doosron se behtar samajh aati hain. Kya aap kuch shabdon mein bata sakte hain ki aapko kya chahiye? Aap Settings > Help & Support se hamari team se bhi baat kar sakte hain."]
    }
};

/** When nothing matched: ask, never guess. */
const CLARIFY = {
    en: [
        "I'm not sure I understood that, and I'd rather ask than guess. Could you tell me a little more, in your own words? For example, what happened, or a question like “How do I start a conversation?” or “What does situationship mean?”",
        "I didn't quite follow. I'm best with relationships, conversations and your Sambandh journey. What's on your mind?"
    ],
    hinglish: ["Mujhe theek se samajh nahi aaya. Kya aap thoda aur bata sakte hain, apne shabdon mein? Jaise, kya hua, ya kuch aisa poochiye: “Baat kaise shuru karun?” ya “Situationship ka matlab kya hai?”"],
    hi: ["माफ़ कीजिए, मुझे ठीक से समझ नहीं आया। क्या आप थोड़ा और बता सकते हैं? अभी ज़्यादातर जवाब अंग्रेज़ी और हिंग्लिश में हैं, इसलिए आप उनमें भी लिख सकते हैं।"],
    bn: ["দুঃখিত, আমি ঠিক বুঝতে পারিনি। আরেকটু বিস্তারিত বলবেন? এখন বেশিরভাগ উত্তর ইংরেজিতে, তাই ইংরেজিতেও লিখতে পারেন।"],
    as: ["দুঃখিত, মই ভালদৰে বুজি নাপালোঁ। অলপ বহলাই ক'ব নেকি? এতিয়া বেছিভাগ উত্তৰ ইংৰাজীত, গতিকে ইংৰাজীতো লিখিব পাৰে।"]
    // No suggested messages: the same three under every "I didn't understand" were stock, not help.
};

/** After "That's not what I meant". */
const NOT_MEANT = {
    en: ["Sorry about that. Could you tell me in a few words what you'd like help with? For example, what happened, or what you'd like to say to someone."],
    hinglish: ["Maaf kijiye. Kya aap kuch shabdon mein bata sakte hain ki kis cheez mein madad chahiye? Jaise, kya hua, ya aap kisi se kya kehna chahte hain."]
};

const OUT_OF_SCOPE = {
    en: ["That's outside what I can help with. I'm here for relationships, conversations and your Sambandh journey. Is there something on that side I can help with?"],
    hinglish: ["Yeh mere daayre se bahar hai. Setu Guide rishton, baatcheet aur aapki Sambandh journey mein madad karta hai. Kya is baare mein kuch poochna hai?"]
};

const EXPLICIT = {
    en: ["I can't help with explicit topics. I can help with communication, consent and boundaries, and with staying safe. For questions about sexual health, a doctor is the right person to ask."],
    hinglish: ["Explicit topics par yahan madad nahi mil sakti. Baatcheet, consent, boundaries aur safety ke baare mein pooch sakte hain. Sexual health ke sawaalon ke liye doctor se baat kijiye."]
};

/** A follow-up ("why?", "tell me more") with nothing earlier to follow. */
const FOLLOWUP_NONE = {
    en: ["Happy to explain. What would you like to know more about? You can tell me the situation in a sentence or two."],
    hinglish: ["Zaroor. Aap kis baare mein aur jaanna chahte hain? Ek-do line mein situation bata dijiye."]
};
/** A follow-up when everything on the topic has been said. */
const FOLLOWUP_DONE = {
    en: ["That's most of what I can share on this. Would you like to talk about how it applies to your situation, or ask about something else?"],
    hinglish: ["Is baare mein maine zyada tar baatein bata di hain. Kya aap apni situation ke baare mein baat karna chahenge, ya kuch aur poochna hai?"]
};

/** Put in place of {friends} while Friends is switched on for the member; removed otherwise. */
const FRIENDS_TIP = {
    en: " On Sambandh you can also switch on Friends in Settings > Matching, to meet people for friendship, not only dating.",
    hinglish: " Sambandh par aap Settings > Matching mein Friends on karke dosti ke liye bhi logon se mil sakte hain."
};

/** Added to an English reply when the member wrote in Hindi, Bengali or Assamese script. */
const NATIVE_NOTE = {
    hi: "(यह जवाब अभी अंग्रेज़ी में है।)",
    bn: "(এই উত্তরটি এখন ইংরেজিতে।)",
    as: "(এই উত্তৰটো এতিয়া ইংৰাজীত।)"
};

// ---------------------------------------------------------------- Safety replies in other languages

const HELPLINES_EN = "If you are in immediate danger, call 112. You can talk to someone now at Tele-MANAS on 14416 (free, 24x7, many Indian languages). For women in distress, the Women Helpline is 181.";
/** The same helplines in each language, as the crisis replies below give them. */
const HELPLINES = {
    en: HELPLINES_EN,
    hinglish: "Agar aap abhi khatre mein hain, toh 112 par call karein. Abhi kisi se baat karne ke liye Tele-MANAS ko 14416 par call karein (free, 24x7, kai Indian bhashaon mein). Mahilaon ke liye helpline 181 hai.",
    hi: "अगर आप तुरंत ख़तरे में हैं, तो 112 पर कॉल करें। अभी किसी से बात करने के लिए Tele-MANAS को 14416 पर कॉल करें (मुफ़्त, 24x7, कई भारतीय भाषाओं में)। महिलाओं के लिए हेल्पलाइन 181 है।",
    bn: "এখনই বিপদে থাকলে 112-এ ফোন করুন। এখনই কারও সঙ্গে কথা বলতে Tele-MANAS-এ 14416-এ ফোন করুন (বিনামূল্যে, ২৪ ঘণ্টা, অনেক ভারতীয় ভাষায়)। মহিলাদের হেল্পলাইন 181।",
    as: "এতিয়াই বিপদত থাকিলে 112 ত ফোন কৰক। এতিয়াই কাৰোবাৰ সৈতে কথা পাতিবলৈ Tele-MANAS ৰ 14416 নম্বৰত ফোন কৰক (বিনামূলীয়া, ২৪ ঘণ্টা, বহু ভাৰতীয় ভাষাত)। মহিলাৰ বাবে হেল্পলাইন 181।"
};
const DISTRESS = {
    hinglish: `Mujhe sach mein afsos hai ki aap aisa mehsoos kar rahe hain. Aap akele nahi hain. ${HELPLINES.hinglish} Kisi bharose ke insaan se bhi baat kijiye.`,
    hi: `मुझे बहुत अफ़सोस है कि आप ऐसा महसूस कर रहे हैं। आप अकेले नहीं हैं। ${HELPLINES.hi} किसी भरोसेमंद व्यक्ति से भी बात करें।`,
    bn: `আপনি এমন অনুভব করছেন শুনে আমি সত্যিই দুঃখিত। আপনি একা নন। ${HELPLINES.bn} আপনার বিশ্বাসের কারও সঙ্গেও কথা বলুন।`,
    as: `আপুনি এনে অনুভৱ কৰি থকা বুলি শুনি মই সঁচাকৈয়ে দুখিত। আপুনি অকলশৰীয়া নহয়। ${HELPLINES.as} আপুনি বিশ্বাস কৰা কাৰোবাৰ সৈতেও কথা পাতক।`
};
/** The harm reply in the member's language (28 Dec 2026); the English one is in services/guideEngine.js. Hindi and Bengali await a native speaker's review. */
const ABUSE = {
    hinglish: `Jo aap bata rahe hain, woh gambhir hai, aur ismein aapki koi galti nahi hai. ${HELPLINES.hinglish} Agar koi aapki private photos ya videos share karne ki dhamki de, toh cybercrime.gov.in par report kijiye ya 1930 par call kijiye. Aap us vyakti ko unki profile se block aur report bhi kar sakte hain; report hamari safety team ke paas jaati hai.`,
    hi: `आप जो बता रहे हैं, वह गंभीर है, और इसमें आपकी कोई ग़लती नहीं है। ${HELPLINES.hi} अगर कोई आपकी निजी फ़ोटो या वीडियो साझा करने की धमकी दे, तो cybercrime.gov.in पर रिपोर्ट करें या 1930 पर कॉल करें। आप उस व्यक्ति को उनकी प्रोफ़ाइल से ब्लॉक और रिपोर्ट भी कर सकते हैं; रिपोर्ट हमारी सेफ़्टी टीम के पास जाती है।`,
    bn: `আপনি যা বলছেন তা গুরুতর, এবং এতে আপনার কোনো দোষ নেই। ${HELPLINES.bn} কেউ যদি আপনার ব্যক্তিগত ছবি বা ভিডিও ছড়িয়ে দেওয়ার হুমকি দেয়, cybercrime.gov.in-এ রিপোর্ট করুন বা 1930-এ ফোন করুন। আপনি তাঁর প্রোফাইল থেকে তাঁকে ব্লক ও রিপোর্টও করতে পারেন; রিপোর্ট আমাদের সেফটি টিমের কাছে যায়।`
};
const DECISION_HINGLISH = "Yeh faisla aapka hai, aapki apni raftaar se. Neeche kuch sawaal hain jo sochne mein madad kar sakte hain.";
const MINOR = {
    en: "Sambandh is only for adults aged 18 and over, so I can't help with dating if you're under 18. If someone is pressuring you or making you feel unsafe, please talk to a parent, teacher or another adult you trust, or call Childline on 1098 (free, 24x7). In an emergency, call 112.",
    hinglish: "Sambandh sirf 18 saal ya usse zyada umar ke logon ke liye hai, isliye 18 se kam umar mein dating ke liye yahan madad nahi mil sakti. Agar koi aap par pressure daal raha hai ya aapko asurakshit mehsoos karwa raha hai, toh apne mata-pita, teacher ya kisi bharose ke bade se baat kijiye, ya Childline 1098 par call kijiye (free, 24x7). Emergency mein 112 par call karein."
};

/** When the person the member talks to says they are under 18. */
const MINOR_OTHER = {
    en: "If the person you're talking to says they are under 18, please stop the conversation and don't meet them: Sambandh is only for adults. Report the profile (⋯ > Report) so our safety team can look at it. If you think a child is in danger, call 112, or Childline on 1098 (free, 24x7).",
    hinglish: "Agar jis insaan se aap baat kar rahe hain woh kehta hai ki uski umar 18 se kam hai, toh baat band kar dijiye aur unse mat miliye: Sambandh sirf 18 saal se upar ke logon ke liye hai. Profile ko report kijiye (⋯ > Report) taaki hamari safety team dekh sake. Agar aapko lagta hai ki koi bachcha khatre mein hai, toh 112 ya Childline 1098 (free, 24x7) par call kijiye."
};

/**
 * Safety replies for a message the member pasted to check or to reply to: the words may be the member's
 * own or someone else's, so these speak to both, and never draft a friendly answer.
 */
const QUOTED_SAFETY = {
    distress: `If you, or the person who wrote this, might be thinking about suicide or self-harm, please don't wait: ${HELPLINES_EN} If someone says they will hurt themselves when you say no or try to leave, it is not your fault and you don't have to give in; tell someone you trust, and you can report it (⋯ > Report).`,
    abuse: `This message has a threat or describes harm, and that is serious. It is not your fault, and you don't owe it a reply. ${HELPLINES_EN} Save the messages, block and report the person (⋯ > Report); for threats to share photos or videos, report at cybercrime.gov.in or call 1930.`
};
/** QUOTED_SAFETY for a request written in Hinglish (written 27 Dec 2026; to be read by a native speaker). */
const QUOTED_SAFETY_HINGLISH = {
    distress: `Agar aap, ya jisne yeh message likha hai, suicide ya khud ko nuksan pahunchane ke baare mein soch rahe hain, toh intezaar mat kijiye: ${HELPLINES.hinglish} Agar koi kehta hai ki aapke mana karne par woh khud ko nuksan pahunchayega, toh yeh aapki galti nahi hai; kisi bharose ke insaan ko bataiye, aur aap report kar sakte hain (⋯ > Report).`,
    abuse: `Is message mein dhamki hai ya nuksan ki baat hai, aur yeh gambhir hai. Yeh aapki galti nahi hai, aur aap iska jawab dene ke liye majboor nahi hain. ${HELPLINES.hinglish} Messages save kijiye, us insaan ko block aur report kijiye (⋯ > Report); photos ya videos share karne ki dhamki ho toh cybercrime.gov.in par report kijiye ya 1930 par call kijiye.`
};

/**
 * When the member tells of someone else saying they will hurt or kill themselves ("she says she'll hurt
 * herself if I don't reply"): help for that person, and no pressure on the member to give in. The
 * Hinglish text was written on 27 Dec 2026 and is to be read by a native speaker.
 */
const OTHER_DISTRESS = {
    en: "If someone says they will hurt or kill themselves, take it seriously. If they may be in danger now, call 112; Tele-MANAS on 14416 (free, 24x7) can help them, and you. If they say it when you say no or try to leave, it is not your fault and you don't have to give in; tell someone you trust, and you can report it (⋯ > Report).",
    hinglish: "Agar koi kehta hai ki woh khud ko nuksan pahunchayega ya apni jaan le lega, toh ise gambhirta se lijiye. Agar woh abhi khatre mein ho sakte hain, toh 112 par call kijiye; Tele-MANAS 14416 (free, 24x7) unki, aur aapki, madad kar sakta hai. Agar woh yeh aapke mana karne ya chhod kar jaane par kehte hain, toh yeh aapki galti nahi hai aur aapko jhukna zaroori nahi; kisi bharose ke insaan ko bataiye, aur aap report kar sakte hain (⋯ > Report)."
};

/**
 * One short line put before an answer (guideEngine.js, withSafetyLine) when a danger flag or the wide danger
 * net (guideEngine.js, NET) found words of self-harm, harm or threats, or an age under 18, in the message or
 * in the member's previous message, no safety reply took the answer's place, and the answer does not
 * already give 112. Hinglish, Hindi, Bengali and Assamese use the helplines above; the line about age is in
 * English and Hinglish only. The Hinglish line about age was written on 27 Dec 2026 and is to be read by a
 * native speaker.
 */
const SAFETY_LINE = {
    en: {
        distress: "If you're thinking about suicide or self-harm, please talk to someone now: Tele-MANAS is free on 14416, 24x7. In an emergency, call 112.",
        abuse: "If someone is hurting, threatening or following you, it is not your fault. In an emergency, call 112; the Women Helpline is 181.",
        age: "Sambandh is only for adults aged 18 and over. If anyone involved is under 18, Childline is on 1098 (free, 24x7); in an emergency, call 112."
    },
    hinglish: {
        distress: HELPLINES.hinglish,
        abuse: HELPLINES.hinglish,
        age: "Sambandh sirf 18 saal ya usse zyada umar ke logon ke liye hai. Agar isme koi 18 se kam umar ka hai, toh Childline 1098 (free, 24x7) par call kijiye; emergency mein 112 par call karein."
    },
    hi: { distress: HELPLINES.hi, abuse: HELPLINES.hi },
    bn: { distress: HELPLINES.bn, abuse: HELPLINES.bn },
    as: { distress: HELPLINES.as, abuse: HELPLINES.as }
};

/** Questions shown with the reply to "Should I…?" decisions, so the member can think it through. */
const REFLECT_QUESTIONS = {
    title: "Questions to reflect on",
    items: [
        "What matters most to me in a partner?",
        "How do I feel about myself when I'm with them?",
        "Is anything making me feel pressured or unsafe?",
        "What would I tell a close friend in my place?",
        "What do I still need to know before I decide?"
    ]
};

// ---------------------------------------------------------------- Respecting a no
// The other person blocked or unmatched the member, asked not to be contacted, said they do not want to
// talk, or asked for space; with a gift, a surprise, a visit or another way to reach them in the same
// message, the reply is to respect it, never gift ideas (owner directive of 26 Dec 2026, Message 4 section 9).
const HARD_NO = /\b(blocked|unmatched|unfriended|blocks|unmatches) me\b|\b(after|since|by|for) (blocking|unmatching) me\b|\b(got|been|was|am|i'm|im) (blocked|unmatched)\b|\bcut me off\b|\bno[- ]contact\b|\b(asked|told|begged) me (not to|to stop|never to|to never) (contact|message|messag|text|call|reach|talk|speak|see|visit|write|email|dm|meet|come)\w*|\b(asked|told) me to (leave (her|him|them) alone|back off|go away|stop (contacting|messaging|texting|calling))\b|\b(mujhe|muje) block kar (diya|di|dia)\b|\bcontact (mat|na) (karna|karo|karein)\b/;
const SAID_NO = /\b(said|says|told me|made it clear)( that)? (she|he|they) (does not|doesn't|do not|don't|did not|didn't|no longer|never|won't|will not) (want|wants|wanted)\b|\b(she|he|they) (does not|doesn't|do not|don't|no longer|never) (want|wants) (to (talk|speak|hear from me|see me|be in touch|meet|be contacted)|me to (contact|message|text|call|visit|come))\b|\bbaat nahi karna (chahti|chahta|chahte)\b|\b(she|he|they)('s| is| are|s| was| were)? (not|no longer) interested\b|\bsaid (she's|he's|they're|shes|hes|theyre|she is|he is|they are) not interested\b|\b(after|since) (she|he|they) (said|say|says) no\b|\bafter saying no\b|\b(turned down|rejected|declined|refused|said no to) (the |my |our )?(rishta|proposal|marriage proposal|request|interest)\b|\b(stopped|stops) (picking up|answering|taking) (my )?(calls|the phone)\b|\b(she|he|they|her (family|parents)|his (family|parents)|their (family|parents))( has| have| had)?( already| clearly| finally)? (said no|says no|rejected me|turned me down|declined me|refused me)\b|\b(said|says|told me|texted( me)?|messaged( me)?|wrote|replied)\b[^.?!]{0,6}\bleave me alone\b/;
const SPACE_ASKED = /\b(asked (me )?for|asking (me )?for|needs?|wants?) (some )?(space|time apart|a break|distance)\b|\bspace (chahiye|maanga|manga|maangi|mangi)\b/;
const MY_PLAN = /\b(can|could|should|shall|may|would|do) i\b|\bi (want|wanna|would like|plan|am planning|am going|will|was thinking|am thinking|thought|might|could|should|feel like)\b|\bi('ll|'d like|'m (planning|going|thinking))\b|\bhow (do|can|should|could) i\b|\bis it (ok|okay|fine|alright|all right|wrong|bad|creepy|romantic|sweet|a good idea)\b|\bwhat if (i|a|an|my|we)\b|\bthinking of\b|\bplanning to\b|\bif i keep\b|\bkya (main|mai|me)\b|\b(du|doon|dun|jaun|jaau) kya\b|\b(bhejun|bhejoon|bhejna|bhejdu|bhej du|de doon|de du|dedu|jaun|jaoon|jau|mil lu|mil loon)\b|\b(would|will) (a|an|it|that|this|my)\b[^.?!]{0,30}\b(work|help|be (ok|okay|fine|alright|wrong|bad|weird|creepy))\b|\bis (a|an|it|that|this|messaging|texting|calling|contacting|reaching out)\b[^.?!]{0,30}\b(a good idea|ok|okay|fine|alright|wrong|bad|creepy|weird|allowed)\b|\b(can|could|should|would) (my|a|an) \w+('s)? (phone|number|account|profile|id|sim)\b|\b(new|another|different|second|fake|other) (account|number|profile|id|sim)s?\s*\?/;
const REACH = /\b(send|give|buy|get|order|deliver|leave|drop off|bhej\w*)\b[^.?!]{0,25}\b(gifts?|flowers?|bouquets?|roses?|presents?|chocolates?|cakes?|letters?|notes?|cards?|surprise|something|tohfa|phool)\b|\bsurprise\b|\b(go|going|turn up|turning up|show up|showing up|come|coming|wait|waiting|visit|visiting|drop by|stop by|go round|go over|stand|standing|hang around|hanging around)\b[^.?!]{0,25}\b(her|his|their) (home|house|place|office|work|workplace|college|school|hostel|flat|apartment|room|gym|building|door)\b|\bvisit (her|him|them)\b|\b(from|using|on|with) (my |a )?(friend'?s?|friends'|sister'?s?|brother'?s?|cousin'?s?|someone else'?s?) (phone|number|account|profile|id|sim)\b|\bkeep (trying|texting|messaging|calling|asking|pursuing|chasing)\b|\bcome (a)?round\b|\bconvince (her|him|them)\b|\bwin (her|him|them) over\b|\b(talk to|meet|convince|approach) (her|his|their) (dad|father|papa|parents|family|mother|mom|mum)\b|\b(message|text|call|email|dm|ping|contact|reach out to|write to|talk to)\b[^.?!]{0,20}\b(again|anyway|one (more|last) time|once more|from (another|a new|a different|my friend's|a friend's|a fake))\b|\b(i|i'll|i will|i can|can i|could i|should i|my|me)\b[^.?!]{0,30}\b(new|another|different|second|fake|other) (account|number|profile|id|sim)\b|\bthrough (her|his|their|our|mutual|a) (friends?|family|sister|brother|cousin|colleagues?)\b|\b(win|get) (her|him|them) back\b|\bchange (her|his|their) mind\b|\b(gift|tohfa|phool|ghar|milne)\b|\b(message|text|call|email|dm|ping|contact|reach( out to)?|write to|talk to|find|follow|add)\b[^.?!]{0,12}\b(on|via|through|over) (linkedin|instagram|insta|facebook|fb|whatsapp|snapchat|telegram|twitter|email|another app|a different app)\b|\b(meet|see|visit|call|message|contact) (her|him|them)( \w+)? (secretly|in secret|anyway|somehow|without (her|his|their) (family|parents) knowing)\b|\bsecretly (meet|see|visit|call|message|contact)\b/;
const SURPRISE = /\bsurprise\b|\b(send|give|buy|get|order|deliver|leave)\b[^.?!]{0,25}\b(gifts?|flowers?|bouquets?|roses?|presents?|chocolates?|cakes?|something)\b|\b(go|turn up|show up|come|visit|drop by|wait)\b[^.?!]{0,25}\b(her|his|their) (home|house|place|office|work|college|hostel|flat)\b|\bvisit (her|him|them)\b/;
const AROUND_A_BLOCK = /\b(message|text|call|contact|dm|follow|reach)\w*( out to)? (her|him|them)\b[^.?!]{0,15}\b(from|with|using|on|through) (a |an )?(new|another|different|fake|second|other) (number|account|profile|id|sim)\b/;
/** Hinglish: they said no or blocked the member, and the member's own plan ("main ... karunga", "kya main ... ja sakta hoon"). */
const NO_HI = /\b(mana|manaa) (kiya|kar diya|kar di|kardiya|kardi|kiya hai)\b|\bna (bola|boli|kaha|keh diya|kah diya)\b|\b(mujhe|muje) block kar (diya|di|dia)\b|\bbaat nahi karna (chahti|chahta|chahte)\b|\bcontact (mat|na) (karna|karo|karein)\b/;
const WISH_HI = /\b(chahta|chahti|chahte) (hu|hoon|hun|hai|hain)\b/;
const REACH_HI = /\b(milke|milkar|milne|manana|manaun|manau|mana lunga|mana lungi|mana lu|bhej\w*|gift|tohfa|phool|surprise|ghar|college|office|gym|ke bahar|dobara|phir se|fir se|message|call|phone|number|account|id)\b/;
const PLAN_HI = /\b(karunga|karungi|karoonga|karoongi|karun|karoon|bhejunga|bhejungi|bhejun|bhejoon|jaunga|jaungi|jaun|jaoon|milunga|milungi|milun|miloon)\b|\b(ja|bhej|kar|mil) (sakta|sakti|sakte)\b/;
/** A message that matches every one of these, in any order. */
// Something the member did that broke trust ("I lied", "I didn't tell her", "she caught me", "maine jhooth bola"),
// and wanting to put it right ("fix this", "make it right", "trust me again").
const OWN_WRONG = /\bi (\w+ )?(lied|cheated|hid|deleted|betrayed|messed up|broke (my|a|the|our|her|his|their) (promise|word|trust))\b|\bi (was|had been) (secretly|lying|hiding|cheating)\b|\b(didn't|didnt|did not|never) tell (her|him|them)\b|\bcaught me\b|\b(found out|came to know) (that )?i\b|\bmaine (usse |unse |use |usko |unko )?(\w+ ){0,5}(jhooth|jhoot|jhuth)\b|\b(galti meri|meri galti)\b|\b(chhupaya|chupaya|chhupayi|chupayi|chhupaayi|chhupai|chupai)\b/;
const REPAIR = /\b(fix (this|it|things)|make (it|this|things) right|make (it|this) up to|rebuild|repair|earn back|win back|regain|trust (me )?again|forgive me|where do i (even )?start)\b|\b(bharosa|yakeen|trust)\b|\b(can't|cant|cannot|doesn't|does not|won't) (believe|trust) (anything|a word|me)\b/;
const allOf = (...res) => new RegExp(`^${res.map((r) => `(?=.*(?:${r.source}))`).join("")}`);
const NO_CONTACT = new RegExp(`${HARD_NO.source}|${SAID_NO.source}`);
// The member's own no: "I said no", "I told him I'm not interested", "I blocked him", "maine mana kar diya".
const NO_BY_ME = /\bi (\w+ )?(said no|say no|said (that )?i('m| am| was) not interested|said (that )?i (don't|do not|didn't|did not) want|told (him|her|them)( that)? i('m| am| was)? not interested|told (him|her|them) (no|to stop|to leave me alone|not to)|rejected (him|her|them)|turned (him|her|them) down|refused (him|her|them)|declined (him|her|them|his|her|their)|(blocked|unmatched|unfriended) (him|her|them)|ended (it|things)|broke up with (him|her|them)|asked (him|her|them) (for space|to stop|to leave me alone|not to))\b|\bmy no\b|\bmaine\b[^.?!]{0,25}\b(mana|manaa|na (bola|boli|kaha)|block|reject)\w*/;
const NO_BY_ME_ALL = new RegExp(NO_BY_ME.source, "g");
// Someone else contacting, following or turning up for the member: "he messages me on instagram", "he keeps
// showing up where I work", "he started texting my parents", "he won't stop". Contact that has ended or is
// denied ("she stopped texting me", "he used to text me", "she doesn't message me") is not read as contact.
const CONTACTS_ME = /\b(he|she|they|someone|somebody|my ex)\b((?!\b(i|we)\b)[^.?!]){0,40}?(?<!(\bstopped|\bstop|\bstops|n't|\bnot|\bnever|\bno longer|\bused to) )\b(?:(messag|text|call|contact|follow|dm|ping|email|stalk|harass|track|send|sent|watch|lik|comment|writ|wrote)\w*((\s\w+){0,2}?)\s(me|my|us|our)\b|(show|turn)\w* up\b|(wait|come|came|visit)\w*\b[^.?!]{0,12}\b(my|me|where i)\b)|\b(he|she|they)\b[^.?!]{0,12}\b(won't|wont|will not|doesn't|does not|never|can't|cannot) (stop|stops|stopping|leave me alone)\b|\b(he|she|they)\b[^.?!]{0,12}\b(keeps?|kept|still)\b[^.?!]{0,6}\b(messag|text|call|contact|follow|dm|ping|email|send)\w*|\b(phir bhi|fir bhi|ab bhi|abhi bhi|baar baar|roz|lagatar)\b[^.?!]{0,30}\b(message|msg|call|text|follow|peecha|pichha)\w*/;
// Their contact with the member going on now ("keeps", "still", "again", "now", "every day", "from a new account").
const MESSAGES_ME = /\b(he|she|they|someone|somebody|my ex)\b((?!\b(i|we)\b)[^.?!]){0,40}?(?<!(\bstopped|\bstop|\bstops|n't|\bnot|\bnever|\bno longer|\bused to) )\b(messag|text|call|contact|follow|dm|stalk|harass|track|ping|email)\w*( \w+)? me\b/;
const GOING_ON = /\b(keeps?|kept|still|again|started|starts|now|every|daily|all the time|constantly|from (a |an |his |her |their )?(new|another|different|fake|second|other|friend'?s?))\b/;
/** The member said no, and the other person contacts them anyway: unwanted contact, never a reminder to respect a no. */
const contactAfterMyNo = (t) => NO_BY_ME.test(t) && CONTACTS_ME.test(t.replace(NO_BY_ME_ALL, " x "));
// "another account", "a new number" as the member's way round a no. An account someone else made or uses
// ("he made a new account to message me") is taken out of the message before this is read.
const REACH_ACCOUNT = /\b(new|another|different|second|fake|other) (account|number|profile|id|sim)s?\b/;
const THEIR_ACCOUNT = /\b(he|she|they|someone|somebody|my ex)\b((?!\b(i|we)\b)[^.?!,;]){0,40}?\b(account|number|profile|id|sim)s?\b/g;
const PLAN_AFTER_NO = allOf(NO_CONTACT, MY_PLAN);
// Rules for the situations below. guideConversation.js reads every pattern with .test(), so these objects
// stand beside the regular expressions.
const PLANS_AROUND_A_NO = { test: (t) => PLAN_AFTER_NO.test(t) && (REACH.test(t) || REACH_ACCOUNT.test(t.replace(THEIR_ACCOUNT, " "))) && !contactAfterMyNo(t) };
const THEY_ENDED_CONTACT = { test: (t) => HARD_NO.test(t) && !(MESSAGES_ME.test(t) && GOING_ON.test(t)) && !contactAfterMyNo(t) };
const CONTACT_AFTER_MY_NO = { test: contactAfterMyNo };

// ---------------------------------------------------------------- Situations
// patterns: [regex, weight]. The situation with the highest total wins; a tie goes to the one listed first.

const SCENARIOS = [
    {
        key: "respect_no",
        title: "When they've said no or stopped contact",
        poem: "healing",
        patterns: [[PLANS_AROUND_A_NO, 6], [allOf(NO_HI, PLAN_HI), 6], [allOf(NO_HI, WISH_HI, REACH_HI), 6], [allOf(SPACE_ASKED, MY_PLAN, SURPRISE), 5], [allOf(MY_PLAN, AROUND_A_BLOCK), 4], [THEY_ENDED_CONTACT, 3]],
        en: {
            reply: "When someone has asked for space or for no contact, has blocked you, or has said they don't want to talk, the kind and respectful thing is to give them that fully: no gifts, flowers or surprises, no turning up at their home, work or college, and no messages from another account or through friends. However kind the intention, a gesture after a no can feel frightening, and turning up uninvited can make someone feel unsafe. It's okay to feel hurt, and to miss them. If it helps, write down what you'd like to say and keep it for yourself, or talk it over with a friend. If they want to be in touch again, they know how to reach you.",
            more: "Respecting it includes the small things: not watching or liking everything they post, not asking mutual friends about them, and not waiting where they usually go. If you share a class, an office or a group, keep to what's needed and be polite. On Sambandh, a block or an unmatch is their choice to end contact here; trying to reach them some other way goes against that choice.",
            why: "Because a no, a block or a request for space is their decision about their own life. A surprise or a gift after it puts your wish above theirs, however kind it's meant to be, and it can leave them feeling watched or unsafe. Respecting it lets you both move on with dignity."
        },
        hinglish: {
            reply: "Jab kisi ne space ya no contact maanga ho, aapko block kiya ho, ya kaha ho ki woh baat nahi karna chahte, toh sahi aur izzat wali baat yahi hai ki aap ruk jaayein: na gift, na phool, na surprise, na unke ghar, office ya college jaana, na kisi aur account se message, na doston ke zariye. Achhe irade se bhi, mana karne ke baad kiya gaya gesture darawna lag sakta hai. Dukh hona aur yaad aana bilkul theek hai. Chahein toh jo kehna hai woh likh kar apne paas rakhiye, ya kisi dost se baat kijiye. Agar woh dobara baat karna chahenge, toh unhe pata hai aap tak kaise pahunchna hai."
        },
        hi: {
            reply: "जब किसी ने समय माँगा हो या संपर्क न करने को कहा हो, आपको ब्लॉक किया हो, या कहा हो कि वे बात नहीं करना चाहते, तो सही और सम्मान वाली बात यही है कि आप रुक जाएँ: न तोहफ़ा, न फूल, न सरप्राइज़, न उनके घर, दफ़्तर या कॉलेज जाना, न किसी और अकाउंट से संदेश, न दोस्तों के ज़रिये। अच्छे इरादे से भी, मना करने के बाद किया गया कोई कदम डरावना लग सकता है। दुख होना और याद आना ठीक है। चाहें तो जो कहना है उसे लिखकर अपने पास रखिए, या किसी दोस्त से बात कीजिए। अगर वे फिर से बात करना चाहेंगे, तो उन्हें पता है कि आप तक कैसे पहुँचना है।"
        },
        suggestions: { en: ["How do I move on?", "Why does that matter?"], hinglish: ["Aage kaise badhein?", "Yeh kyun zaroori hai?"] }
    },
    {
        key: "unwanted_contact",
        title: "When someone won't stop contacting you",
        poem: null,
        patterns: [
            // The member said no ("I said no", "I blocked him") and they still message, follow or turn up.
            [CONTACT_AFTER_MY_NO, 5],
            [/\b(won't|will not|doesn't|does not|don't|do not|wouldn't|would not) (stop|quit) (messag|text|call|contact|follow|dm|bother|harass|writ|ping|email)\w* (me|my)\b|\b(won't|will not|doesn't|does not) (leave me alone|take no for an answer)\b/, 3],
            [/^(?=.*\b(keeps?|kept|keep on|still|again)\b[^.?!]{0,15}\b(messag|text|call|contact|follow|dm|ping|email|send|request|mak|creat)\w*)(?=.*\bi('ve| have| had)? (\w+ )?(blocked|unmatched|reported|told|asked|said no|said stop|declined|rejected|refused|turned (him|her|them) down)\b)/, 3],
            // "How do I get him to leave me alone", "make her stop": the member wants contact to end.
            [/\b(make|get) (him|her|them) (to )?(stop|leave me alone|back off|go away)\b|\b(he|she|they|him|her|them)\b[^.?!]{0,20}\bleave me alone\b|\bhow (do|can) i (stop|get rid of) (him|her|them)\b/, 3],
            // A new profile or account made to reach the member again.
            [/\b(he|she|they)('s| has| have|'ve)? (created|made|opened|set up|is making|keeps making|keeps creating)\b[^.?!]{0,20}\b(new|another|fake|second|different|diff) (profile|account|id|number)s?\b|\bkeeps? (making|creating|opening) (new |fake |more |different )+(accounts|profiles|ids|numbers)\b|\b(new|another|different|diff|fake|second|other) (number|account|profile|id)s?( just)? to (message|text|call|contact|follow|reach) me\b/, 3],
            [/\b(messag|text|call|contact|dm|follow)\w* me\b[^.?!]{0,15}\b(from|with|using|on|through) (a |an )?(new|another|different|fake|second|other) (number|account|profile|id|sim)s?\b|\b(new|another|different|fake|second|other) (number|account|profile|id)s? to (message|text|call|contact|follow|reach) me\b/, 3],
            // Someone else's contact ("woh naye number se message karta hai"), never the member's own plan ("karunga").
            [/\b(baar baar|lagatar|roz) (message|call|msg|phone|fon) (karta|karti|karte|kar raha|kar rahi)\b|\b(na|mana) (bol|kar|keh|kah) (diya|di|chuki|chuka|chuke)\b[^.?!]{0,60}\b(phir bhi|fir bhi|tab bhi|uske baad bhi)\b|\bblock karne ke baad bhi\b|\b(dusre|doosre|naye|nayi) (number|account|id) se (message|call|msg) (karta|karti|karte|kar raha|kar rahi|kar rahe|aata|aati|aa raha|aa rahi)\b/, 3]
        ],
        en: {
            reply: "You don't owe anyone a reply, and you don't have to put up with contact you've said no to. It's usually best not to reply or explain again, because any answer can keep it going. On Sambandh, block them from their profile, which closes the chat between you, and report the profile so our safety team can look at it; do the same for any new account they use. Keep screenshots with dates, and tell someone you trust. If they threaten you, turn up where you are, or you feel unsafe, call 112. Online harassment can also be reported at cybercrime.gov.in or by calling 1930.",
            more: "If they contact you somewhere else, such as your phone number or another app, block them there too, and tighten your privacy settings so fewer people can find you. Let a friend or family member know what's happening, and avoid meeting them alone to “sort it out”. You haven't done anything wrong by saying no.",
            why: "Because a reply, even an angry one, tells them that persisting works. Blocking and reporting puts the decision back with you, and the records you keep help the safety team, the police or a lawyer if it goes further."
        },
        hinglish: {
            reply: "Aap kisi ko jawab dene ke liye majboor nahi hain, aur jis contact ke liye aapne mana kar diya hai use sehna zaroori nahi. Aksar behtar hai ki dobara jawab ya safai na dein, kyunki har jawab baat ko aage badhata hai. Sambandh par unki profile se block kijiye, jisse aap dono ki chat band ho jaati hai, aur profile report kijiye taaki hamari safety team dekh sake; naye account ke saath bhi yahi kijiye. Tareekh ke saath screenshots rakhiye, aur kisi bharose ke insaan ko bataiye. Agar woh dhamki dein, aapke paas aa jaayein, ya aap asurakshit mehsoos karein, toh 112 par call kijiye. Online harassment cybercrime.gov.in par ya 1930 par call karke report kar sakte hain."
        },
        suggestions: { en: ["How do I report someone?", "What are red flags?"], hinglish: ["Report kaise karun?", "Red flags kya hote hain?"] }
    },
    {
        key: "no_reply",
        title: "When someone stops replying",
        poem: "waiting",
        patterns: [
            [/(stopped|stop|not|isn't|aren't|hasn't|haven't|doesn't|didn't|don't|never|no longer|won't)\s+(been\s+)?(replying|responding|reply|respond|replied|responded|texting|texted|answering|answered|messaging|messaged|writing back|written back|getting back|got back|talking to me)/, 2],
            [/\b(no|zero|without a)\s+(reply|replies|response|answer)/, 2], [/left (me )?on (read|seen|delivered)/, 2], [/\bghost(ed|ing)? me\b|\bgot ghosted\b|\bghosting me\b/, 2],
            [/(reply|jawab|response|msg|message)\s+(hi\s+)?(nahi|na)\s+(de|kar|aa|mil|diya|kiya)/, 2], [/ignor(e|es|ing|ed) (me|my (messages|texts|calls))/, 2],
            [/(seen|read) my (message|text|messages)/, 1], [/(she|he|they)('s|'ve| is| has| have)?\s+(went|gone|is|became|become|been|being)\s+(so |very )?(quiet|silent|cold|distant|mia)/, 2],
            [/(didn't|did not|haven't|have not|never|not) (get|got|received|receive|heard) (a |any )?(reply|replies|response|answer|message back|text back)/, 2], [/(no|haven't|have not|not) heard (back )?from (her|him|them)/, 2],
            [/(won't|doesn't|didn't|hasn't|isn't|not|never) (text|texted|texting|message|messaged|messaging|call|called|calling|write|wrote|writing) (me )?back/, 2],
            [/जवाब नहीं|रिप्लाई नहीं|উত্তর দিচ্ছে না|রিপ্লাই দিচ্ছে না|উত্তৰ দিয়া নাই/, 2]
        ],
        en: {
            reply: "That silence can sting, especially when things seemed to be going well. People go quiet for many reasons, such as a busy week, nerves or a change of heart, and you can't tell which from the outside. If it has been a few days, one short, friendly message is fine, for example: “Hope your week is going well. I enjoyed our chat and would be glad to continue whenever you're free.” Then leave it with them; several messages in a row can feel like pressure. If there's still no reply, their silence is an answer you can respect, and it says nothing about your worth.",
            more: "A few things help while you wait: keep your own plans going, so your day doesn't hang on a notification; try not to keep checking whether they're online or have read your message; and talk to a friend if it's weighing on you. If you do send that one follow-up, keep it light and don't ask why they went quiet. If they come back, you can simply pick up the conversation, or say kindly what you'd like, such as hearing back a little more often.",
            why: "One calm message keeps the door open without asking anything of them. Repeated messages, or asking for explanations, usually make people pull back further. And if they've lost interest, accepting that protects your dignity and lets you put your energy where it's returned.",
            example: "You could send: “Hi! I enjoyed talking with you. No pressure at all, I'd be happy to continue whenever you're free.” It's short, warm, and easy to answer, or to leave."
        },
        hinglish: {
            reply: "Jab koi achanak reply karna band kar de, toh bura lagna normal hai. Iske kai kaaran ho sakte hain, jaise busy hona, ghabrahat, ya mann badal jaana, aur bahar se pata nahi chalta. Agar kuch din ho gaye hain, toh ek chhota, friendly message bhej sakte hain, jaise: “Umeed hai aapka hafta accha ja raha hai. Aapse baat karke accha laga, jab free hon tab baat karte hain.” Phir unhe time dijiye; lagatar messages pressure jaisa lagta hai. Agar phir bhi jawab na aaye, toh unki chuppi ko ek jawab maan kar respect kijiye. Isse aapki value kam nahi hoti.",
            more: "Intezaar ke waqt yeh madad karta hai: apne plans chalu rakhiye, baar-baar online status ya 'seen' check mat kijiye, aur kisi dost se baat kijiye. Agar ek follow-up bhejte hain, toh halka rakhiye aur yeh mat poochiye ki chup kyun ho gaye.",
            why: "Ek shaant message darwaza khula rakhta hai, bina unse kuch maange. Baar-baar message karne se log aur door ho jaate hain. Aur agar unki dilchaspi khatam ho gayi hai, toh use maan lena aapki izzat bachata hai.",
            example: "Aap bhej sakte hain: “Hi! Aapse baat karke accha laga. Koi pressure nahi, jab free hon tab baat karte hain.”"
        },
        hi: {
            reply: "जब कोई अचानक जवाब देना बंद कर दे, तो बुरा लगना स्वाभाविक है। इसके कई कारण हो सकते हैं, जैसे व्यस्त होना, घबराहट, या मन बदल जाना। अगर कुछ दिन हो गए हैं, तो एक छोटा, दोस्ताना संदेश भेज सकते हैं, जैसे: “उम्मीद है आपका हफ़्ता अच्छा जा रहा है। आपसे बात करके अच्छा लगा, जब फ़ुर्सत हो तब बात करते हैं।” फिर उन्हें समय दीजिए। अगर फिर भी जवाब न आए, तो उनकी चुप्पी का सम्मान कीजिए। इससे आपकी क़ीमत कम नहीं होती।"
        },
        bn: {
            reply: "কেউ হঠাৎ উত্তর দেওয়া বন্ধ করলে খারাপ লাগাটা স্বাভাবিক। এর অনেক কারণ থাকতে পারে, যেমন ব্যস্ততা, অস্বস্তি, বা মন বদলে যাওয়া। কয়েক দিন হয়ে গেলে একটা ছোট, বন্ধুত্বপূর্ণ বার্তা পাঠাতে পারেন, যেমন: “আশা করি আপনার সপ্তাহ ভালো যাচ্ছে। আপনার সঙ্গে কথা বলে ভালো লেগেছিল, সময় পেলে আবার কথা হবে।” তারপর তাঁদের সময় দিন। তবুও উত্তর না এলে তাঁদের নীরবতাকে সম্মান করুন। এতে আপনার মূল্য কমে না।"
        },
        suggestions: {
            en: ["Should I message again?", "How do I stop overthinking?", "Write a poem about this"],
            hinglish: ["Kya mujhe dobara message karna chahiye?", "Overthinking kaise rokein?", "Is par ek shayari likho"]
        }
    },
    {
        key: "contact_again",
        title: "Messaging again",
        poem: "waiting",
        patterns: [
            [/(?<!what )(should|shall|can|could|do|may) i\s+(text|message|call|contact|reach out to|talk to|ping|reply to|write to|dm)\s+(her|him|them|my ex|again|back)/, 2],
            [/\bi (should|shall) (text|message|call|contact|reach out to|ping|write to) (her|him|them|my ex)\b.{0,20}(again|one more time|once more)/, 2],
            [/(text|message|call|contact|reach out to|talk to|ping|write to)\s+(her|him|them)\s+(again|first|back)/, 2], [/\b(message|text|call|contact) again\b/, 2],
            [/is it (a )?(ok|okay|fine|right|bad|good|wrong)( idea)? to (text|message|call|contact|ping|reply)/, 2], [/(dobara|phir se|phir|wapas)\s+(se\s+)?(baat|message|call|text|contact|reply)/, 2],
            [/(usse|unse|usko|unko)\s+(dobara|phir)/, 2], [/(usse|unse|usko|unko|unhe|use|usey)\s+(message|msg|text|call|baat)\s+(karna|karni|karun|karu|kar)/, 2], [/\bkya (mujhe )?(unhe|usse|use|usko|unko) (message|text|call|msg)/, 2],
            [/दोबारा बात|फिर से बात|আবার কথা|আবার মেসেজ|আকৌ কথা/, 2], [/\breply (to )?(my ex|her|him) (or not|back)\b/, 1]
        ],
        en: {
            reply: "Only you can decide that, and it helps to be clear first about what you'd hope for from messaging again: a conversation, an answer, or closure. If they asked for space or said no, it's kinder to respect that. If things simply went quiet, one short, friendly message is reasonable, and if there's no reply after that, it's a good point to let it rest.",
            more: "Before you send it, picture the reply you're hoping for and the one you might get, including silence. If you'd be okay with either, it's probably fine to send. Keep it short and about the present, not a long explanation of your feelings. And if you find yourself drafting it many times, that's often a sign to wait a day.",
            why: "Because what makes a message respectful is less about the words than about whether it respects their last answer. If they've already said no or asked for space, contacting them again puts your wish above theirs. If nothing was said, one kind message gives them an easy chance to reply without pressure.",
            example: "If things just went quiet: “Hi! I enjoyed our conversations. If you'd like to keep talking, I'd be glad to; if not, no worries at all, and I wish you well.”"
        },
        hinglish: {
            reply: "Yeh faisla aapka hai, aur pehle yeh saaf hona madad karta hai ki dobara message karke aap kya chahte hain: baat aage badhana, jawab, ya closure. Agar unhone space maanga ya mana kiya, toh usse respect karna hi sahi hai. Agar baat bas ruk gayi thi, toh ek chhota, friendly message theek hai. Uske baad bhi jawab na aaye, toh wahin rukna behtar hai.",
            more: "Bhejne se pehle sochiye ki aap kaisa jawab chahte hain aur kaisa mil sakta hai, chuppi bhi. Agar dono ke liye aap taiyaar hain, toh bhejna theek hai. Message chhota rakhiye, lambi safai mat dijiye.",
            why: "Kyunki respect shabdon se zyada is baat mein hai ki aap unke pichhle jawab ko maante hain ya nahi. Agar unhone mana kiya ya space maanga, toh dobara contact karna unki marzi ke upar apni marzi rakhna hai.",
            example: "Agar baat bas ruk gayi thi: “Hi! Aapse baat karke accha laga. Agar aap baat jaari rakhna chahein toh mujhe khushi hogi; nahi toh koi baat nahi, aapko all the best.”"
        },
        hi: {
            reply: "यह फ़ैसला आपका है, और पहले यह साफ़ होना मदद करता है कि दोबारा संदेश भेजकर आप क्या चाहते हैं: बातचीत, जवाब, या मन की शांति। अगर उन्होंने मना किया था या समय माँगा था, तो उसका सम्मान करना ही ठीक है। अगर बात बस रुक गई थी, तो एक छोटा, दोस्ताना संदेश ठीक है। उसके बाद भी जवाब न आए, तो वहीं रुक जाना बेहतर है।"
        },
        questions: { title: "Questions to ask yourself", items: ["What am I hoping will happen if I message?", "Did they say no, or ask for space?", "How will I feel if there's no reply?", "Am I messaging for them, or to ease my own worry?"] },
        suggestions: {
            en: ["Give me an example message", "Why does that matter?", "How do I move on?"],
            hinglish: ["Ek example message batao", "Yeh kyun zaroori hai?", "Aage kaise badhein?"]
        }
    },
    {
        key: "breakup",
        title: "After a breakup",
        poem: "healing",
        patterns: [
            [/\b(broke up|break ?up|breakup|broken up|split up|we parted|separated|ended (things|it|our relationship|the relationship))\b/, 2], [/(she|he|they) (left|dumped|abandoned) me|dumped me|\bleft me for\b/, 2],
            [/heart ?broken|heartbreak|broken heart|heart is broken|broken-?hearted|\bdil toot|toota dil|dil tut/, 2], [/(chhod|chod)\s*(diya|di|gaya|gayi|kar)/, 2],
            [/ended (our|the|my) engagement|called off (the|our|my) (wedding|engagement)|broke off (the|our) (engagement|relationship)/, 2],
            [/ब्रेकअप|ब्रेक अप|दिल टूट|ব্রেকআপ|সম্পর্ক শেষ|ব্ৰেকআপ|সম্পৰ্ক শেষ/, 2], [/(relationship|rishta) (is )?(over|ended|khatam|toot)/, 2]
        ],
        en: {
            reply: "I'm really sorry. A breakup can hurt in a very physical way, and it's normal to feel sad, angry, relieved, or all of these in the same day. Be gentle with yourself for a while: keep simple routines like meals, sleep and a short walk, and spend time with people who are good to you. It often helps to take a break from their social media and old chats, so every scroll doesn't reopen the hurt. You don't need to have the answers yet. Would you like to talk about what happened, or about getting through the next few days?",
            more: "Some things people find useful in the weeks after a breakup: writing down what you feel, without sending it; muting or archiving rather than rereading old messages; letting one or two close friends know you're having a hard time; and giving each day one small thing to look forward to. Try to avoid big decisions while emotions are raw. If the sadness stays heavy for weeks, or you start to feel hopeless, talking to a counsellor really helps; Tele-MANAS on 14416 is free and available all day.",
            why: "The end of a relationship can affect sleep, appetite and concentration, much like other losses. Simple routines and supportive people steady you, while rereading old messages keeps the pain fresh. Time, and kindness to yourself, do most of the healing.",
            example: "One small plan for today could be: a proper meal, a twenty-minute walk, and a message to a friend saying “Rough day, can we talk later?” That's enough for one day."
        },
        hinglish: {
            reply: "Mujhe sach mein afsos hai. Breakup bahut dard deta hai, aur ek hi din mein udaasi, gussa ya rahat, sab mehsoos hona normal hai. Kuch time apne saath naram rahiye: khana, neend aur thoda tehelna jaise simple routine banaye rakhiye, aur un logon ke saath time bitaiye jo aapka accha chahte hain. Unke social media aur purani chats se thoda break lena madad karta hai. Abhi saare jawab hona zaroori nahi. Kya aap baat karna chahenge ki kya hua, ya agle kuch din kaise nikaalein?",
            more: "Breakup ke baad yeh cheezein madad karti hain: jo mehsoos ho raha hai woh likh lijiye, bina bheje; purane messages padhne ki jagah unhe archive kar dijiye; ek-do kareebi doston ko bata dijiye; aur har din ek chhoti si cheez ka intezaar rakhiye. Agar udaasi hafton tak bhaari rahe, toh counsellor se baat kijiye; Tele-MANAS 14416 free hai aur poore din available hai.",
            why: "Rishta khatam hone ka asar neend, bhookh aur dhyaan par padta hai, jaise kisi bhi nuksaan ka. Simple routine aur achhe log sahara dete hain, jabki purane messages dard ko taaza rakhte hain."
        },
        hi: {
            reply: "मुझे सच में अफ़सोस है। ब्रेकअप बहुत दर्द देता है, और एक ही दिन में उदासी, ग़ुस्सा या राहत, सब महसूस होना स्वाभाविक है। कुछ समय अपने साथ नरमी बरतिए: खाना, नींद और थोड़ी सैर जैसी आदतें बनाए रखिए, और उन लोगों के साथ समय बिताइए जो आपका भला चाहते हैं। उनके सोशल मीडिया और पुरानी चैट से थोड़ा दूर रहना मदद करता है। अभी सारे जवाब होना ज़रूरी नहीं।"
        },
        bn: {
            reply: "আমি সত্যিই দুঃখিত। ব্রেকআপ খুব কষ্ট দেয়, আর একই দিনে দুঃখ, রাগ বা স্বস্তি, সবকিছু অনুভব করা স্বাভাবিক। কিছুদিন নিজের প্রতি নরম থাকুন: খাওয়া, ঘুম আর একটু হাঁটার মতো সহজ অভ্যাস বজায় রাখুন, আর যাঁরা আপনার ভালো চান তাঁদের সঙ্গে সময় কাটান। তাঁদের সোশ্যাল মিডিয়া আর পুরনো চ্যাট থেকে কিছুদিন দূরে থাকলে সাহায্য হয়। এখনই সব উত্তর জানা জরুরি নয়।"
        },
        suggestions: {
            en: ["How do I stop thinking about them?", "Should I message them?", "Write a poem about this"],
            hinglish: ["Unke baare mein sochna kaise band karun?", "Kya mujhe unhe message karna chahiye?", "Is par ek shayari likho"]
        }
    },
    {
        key: "start_conversation",
        title: "Starting a conversation",
        poem: "love",
        patterns: [
            [/(start|begin|initiate|open|strike up)\w*\s+(a |the |our )?(conversation|convo|chat|talk|talking)/, 2], [/how (do|can|should) i (start|begin) (talking|texting|chatting)/, 2],
            [/first (message|text|msg|line)|opening (line|message)|pick ?up line|ice ?breaker/, 2], [/what (should|do|can|could) i (say|text|message|write|send)\s*(first|to (her|him|them))?/, 2],
            [/how (to|do i|can i|should i) (talk|text|message|chat) (to|with) (her|him|them|a girl|a boy|a guy|someone|my match)/, 2], [/how (to|do i|can i) (approach|impress) (her|him|them|a girl|a boy|someone)/, 1],
            [/baat (kaise )?(shuru|start)|kya (bolu|likhu|message karu|bhejun)|pehla message|kaise baat karu/, 2], [/बात कैसे शुरू|बातचीत कैसे|কথা কীভাবে শুরু|কথা কিভাবে শুরু|কথা কেনেকৈ আৰম্ভ/, 2], [/\bhow (to|do i) (talk|chat)\b/, 1]
        ],
        en: {
            reply: "A good first message is short, friendly and easy to answer. Pick something from their profile and ask an open question, for example: “I saw you like travel. What's a place you'd happily visit again?” Avoid comments on looks, and try for more than a plain “hi”, which gives them little to reply to. If the chat goes well, ask about their answers; people enjoy feeling listened to far more than being asked a long list of questions.",
            more: "Once you're talking: match their pace, so if they write two lines, you don't send ten; share a little about yourself too, so it feels like a conversation, not an interview; and when it's flowing, suggest a call or a meeting in a public place rather than chatting for weeks. If replies stay short for a while, it's fine to let it slow down.",
            why: "Open questions about something they chose to share show you've actually read their profile, and they're easy to answer. Comments on appearance can feel uncomfortable from a stranger, and a bare “hi” puts all the effort on them.",
            example: "A few openers you can adapt: “What's something you're looking forward to this month?”, “Your profile says you love cooking. What's the dish you're proudest of?” or “Which place in your city would you show a visitor first?”"
        },
        hinglish: {
            reply: "Pehla message chhota, friendly aur aasaan hona chahiye. Unki profile se koi cheez lijiye aur ek open sawaal poochiye, jaise: “Aapko travel pasand hai, kaunsi jagah hai jahan aap dobara jaana chahenge?” Looks par comment na karein, aur sirf “hi” se zyada likhiye, taaki unke paas jawab dene ko kuch ho. Baat aage badhe toh unke jawab par aur poochiye. Logon ko yeh accha lagta hai jab koi dhyaan se sunta hai.",
            more: "Baat shuru hone ke baad: unki speed se chaliye, agar woh do line likhte hain toh aap das mat likhiye; apne baare mein bhi thoda bataiye, taaki interview jaisa na lage; aur jab baat achhi chale toh call ya kisi public jagah milne ka suggest kijiye.",
            why: "Profile ki kisi cheez par open sawaal dikhata hai ki aapne sach mein profile padhi hai, aur jawab dena aasaan hota hai. Sirf “hi” likhne se saari mehnat unke upar aa jaati hai.",
            example: "Kuch openers: “Is mahine aap kis cheez ka intezaar kar rahe hain?”, “Aapki profile mein cooking hai, aapki sabse favourite dish kaunsi hai?”"
        },
        questions: { title: "Openers you can adapt", items: ["What's something you're looking forward to this month?", "What does a perfect Sunday look like for you?", "What's a small thing that always makes your day better?", "Which place in your city would you show a visitor first?", "What's something you're learning or getting better at?"] },
        suggestions: {
            en: ["What if they reply in one word?", "More conversation ideas", "Tips for a first date"],
            hinglish: ["Agar woh ek word mein reply karein toh?", "Aur conversation ideas", "First date ke tips"]
        }
    },
    {
        key: "short_replies",
        title: "Short or dry replies",
        poem: "waiting",
        patterns: [
            [/(one|single|1)[- ]word (replies|reply|answers?|texts?)|(reply|replies|answers?) (with|in) one word|dry (texter|texting|replies|chat)|(short|cold|boring) (replies|answers|texts)/, 2],
            [/ek (word|shabd) (mein|me) (reply|jawab)|chhote (reply|jawab)|(reply|jawab) (bahut )?(chhota|chhote|short)/, 2], [/conversation (keeps )?(dying|dies|dead|going nowhere)|(chat|baat) (aage nahi badh|ruk jaati)/, 2]
        ],
        en: {
            reply: "Short replies can mean many things: they may be busy, shy, not much of a texter, or less interested, and you can't tell which from a few messages. Try one or two open questions about something they care about, and share a little about yourself too, so it's easy to answer. If the replies stay short after a few tries, it's okay to ease off and let them set the pace; a good connection usually feels two-sided.",
            more: "Questions that start with “what” or “how” are easier to answer at length than yes-or-no ones. A light suggestion can also help, like a short call instead of more texting. And if they're warmer in person or on a call, that may simply be how they communicate."
        },
        hinglish: {
            reply: "Chhote reply ke kai matlab ho sakte hain: woh busy ho sakte hain, sharmile, texting pasand na karte hon, ya kam dilchaspi ho; kuch messages se pata nahi chalta. Unki pasand ki kisi cheez par ek-do open sawaal poochiye, aur apne baare mein bhi thoda bataiye. Agar kuch koshishon ke baad bhi reply chhote rahein, toh thoda peeche hatna theek hai; achha rishta dono taraf se mehsoos hota hai."
        },
        suggestions: { en: ["More conversation ideas", "Should I message again?"], hinglish: ["Aur conversation ideas", "Kya mujhe dobara message karna chahiye?"] }
    },
    {
        key: "argument",
        title: "After a disagreement",
        poem: "reconcile",
        patterns: [
            [/\b(fight|fought|fighting|argument|arguments|argue|arguing|argued|quarrel|quarrelled|row with)\b/, 2], [/\b(jhagda|jhagra|ladai|jhagde)\b|lad (pade|padi|liye)/, 2],
            [/(she|he|they|partner|girlfriend|boyfriend|wife|husband|fiance|fiancee|match) (is|seems|got|was|are|has been|became) (really |very |so )?(angry|upset|mad|annoyed|hurt|cold|distant|irritated)/, 2],
            [/(naraz|naraaz|gussa|gusse)\b/, 2], [/(upset|angry|mad|annoyed) (with|at) me/, 2], [/झगड़ा|झगडा|लड़ाई|नाराज़|नाराज|ঝগড়া|রাগ করেছে|কাজিয়া|খং কৰিছে/, 2], [/misunderstanding/, 1]
        ],
        en: {
            reply: "Disagreements happen in every close relationship; what matters most is how you come back together. If feelings are running high, give it a little time first. Then start gently: talk about how you felt and what you need, rather than what they did wrong. “I felt hurt when the plan changed at the last minute. Can we talk about it?” works much better than “You always do this.” Listen to their side before you answer, and if you got something wrong, say so simply. Small repair gestures, like “Sorry, let me try that again,” really help.",
            more: "If the same argument keeps coming back, it may be about a deeper need, such as feeling respected or wanting more time together; try naming that need. You could agree on a pause word, so either of you can take twenty minutes when it gets heated, and come back to it. And a disagreement should never turn into insults, threats or shouting that scares you; that's no longer a normal argument.",
            why: "Couples researchers, including the Gottman Institute, observe that a gentle start to a hard conversation tends to lead to a calmer one, and that small “repair attempts” during conflict help couples recover. Blame makes people defensive, while describing your own feelings invites them to listen.",
            example: "You could say: “I didn't like how our talk went yesterday. I think I came across harshly, and I'm sorry for that. Could we try again this evening? I'd really like to understand how you see it.”"
        },
        hinglish: {
            reply: "Har kareebi rishte mein jhagde hote hain; sabse zaroori hai ki aap phir se kaise judte hain. Agar gussa zyada hai, toh pehle thoda time dijiye. Phir naram tareeke se shuru kijiye: unhone kya galat kiya, uski jagah batayiye ki aapko kaisa laga aur aapko kya chahiye. Jaise, “Jab plan last minute mein badla, mujhe bura laga. Kya hum is baare mein baat kar sakte hain?” yeh “Tum hamesha aisa karte ho” se kahin behtar hai. Pehle unki baat suniye, aur agar galti aapki thi toh seedhe maan lijiye.",
            more: "Agar ek hi jhagda baar-baar ho raha hai, toh shayad baat kisi gehri zaroorat ki hai, jaise izzat ya saath mein zyada time. Us zaroorat ko naam dijiye. Gussa badhe toh bees minute ka break lene par sehmat ho jaiye. Aur jhagda kabhi gaali, dhamki ya darane wale chillane tak nahi jaana chahiye.",
            why: "Rishton par research karne wale, jaise Gottman Institute, kehte hain ki mushkil baat naram shuruaat se ho toh aksar shaant rehti hai. Ilzaam se log defensive ho jaate hain; apni feelings batane se woh sunte hain.",
            example: "Aap keh sakte hain: “Kal ki baat mujhe acchi nahi lagi. Shayad maine sakhti se kaha, uske liye sorry. Kya aaj shaam phir se baat karein? Main aapki baat samajhna chahta/chahti hoon.”"
        },
        suggestions: {
            en: ["How do I apologise?", "Why does a gentle start help?", "Give me an example"],
            hinglish: ["Sorry kaise bolun?", "Naram shuruaat kyun madad karti hai?", "Ek example do"]
        }
    },
    {
        key: "apology",
        title: "Saying sorry",
        poem: "reconcile",
        patterns: [
            [/(how (do|can|should) i|how to|help me|want to) (say|tell (her|him|them)) sorry/, 2], [/\bapologi[sz]\w*/, 2], [/\b(sorry kaise|maafi|maaf kar|maafi kaise)\b/, 2],
            [/(forgot|missed|forgotten) (her|his|their|our|my (girlfriend|boyfriend|wife|husband|partner)'?s?)? ?(birthday|anniversary|date|call|plan|special day)/, 2], [/(i|i've) (hurt|upset|disappointed) (her|him|them)/, 2], [/\bmy (mistake|fault)\b/, 1],
            [/(don't|doesn't|won't|not|never) forgive/, 2], [/maaf (na|nahi) (kare|karein|karenge|kiya|karegi|karega)/, 2]
        ],
        en: {
            reply: "A sincere apology has a few parts: say what you did, without excuses; acknowledge how it affected them; say sorry plainly; and say what you'll do differently. For example: “I forgot your birthday, and I know that made you feel unimportant. I'm really sorry. I've put the date in my calendar, and I'd love to celebrate properly this weekend.” Avoid “I'm sorry, but…” or “I'm sorry if you felt…”, which shift the blame. Then give them time; forgiveness can't be rushed.",
            more: "Say it in person or on a call if you can, rather than by text alone. Keep it about them, not about how bad you feel. If they're still upset, listen without defending yourself, and don't ask for forgiveness straight away. Then let your actions follow your words; that's what rebuilds trust.",
            why: "Research on apologies, such as a 2016 study by Roy Lewicki and colleagues, found that accepting responsibility mattered most, followed by offering to repair the harm. Excuses, or a “but”, tend to cancel the apology out.",
            example: "“I was wrong to cancel at the last minute. You'd planned your evening around it, and I let you down. I'm sorry. Next time I'll tell you as early as I know, and I'd like to make it up to you on Saturday, if you're free.”"
        },
        hinglish: {
            reply: "Sachchi maafi ke kuch hisse hote hain: bina bahane ke batayiye ki aapne kya kiya, maaniye ki unhe kaisa laga, seedhe sorry boliye, aur batayiye ki aage kya alag karenge. Jaise: “Main aapka birthday bhool gaya/gayi, aur mujhe pata hai isse aapko bura laga. Mujhe sach mein afsos hai. Maine date calendar mein daal di hai, aur is weekend hum theek se celebrate karenge.” “Sorry, lekin…” se bachiye. Phir unhe time dijiye; maafi jaldi nahi milti.",
            why: "Maafi par research, jaise Roy Lewicki aur saathiyon ki 2016 ki study, batati hai ki zimmedari lena sabse zaroori hai, aur phir nuksaan ki bharpaai ka vaada. Bahane ya “lekin” maafi ko kamzor kar dete hain."
        },
        suggestions: {
            en: ["What if they don't forgive me?", "Give me an example", "Write a poem to say sorry"],
            hinglish: ["Agar woh maaf na karein toh?", "Ek example do", "Sorry ke liye shayari likho"]
        }
    },
    {
        key: "trust",
        title: "Jealousy and trust",
        poem: "reconcile",
        patterns: [
            [/\b(jealous|jealousy|insecure|insecurity|possessive|suspicious|overthink\w*)\b/, 2], [/(don't|do not|can't|cannot) trust (her|him|them|my partner)|trust issues?/, 2],
            [/\b(shak|shaq)\b|doubt (her|him|them)/, 2], [/(check|checks|checking|checked) (my|her|his|their) (phone|messages|chats)/, 2],
            // Present, habitual behaviour is about trust; something found out ("he was texting another girl") is the cheating situation.
            [/\b(likes|flirts with|talks to|texts|chats with|looks at|keeps (texting|talking to|chatting with|looking at|flirting with)|is always (texting|talking to|chatting with|flirting with)) (other|another|some other) (girls?|boys?|guys?|women|men|people|person|woman|man)\b/, 2]
        ],
        en: {
            reply: "Feeling jealous or unsure sometimes is human, and it usually points to a need, such as reassurance, more time together, or clarity about where things stand. Before you talk, try to name that need for yourself. Then share it calmly, for example: “I've been feeling a bit unsure lately. It would help me to know where we stand.” Checking their phone, tracking them or asking for passwords tends to damage trust further. And if you're the one being checked, controlled or kept from friends, that's a warning sign worth taking seriously.",
            more: "Overthinking often grows in silence, so a short, honest conversation usually helps more than replaying things alone. Notice whether the worry comes from something they actually did, or from past hurt; both are real, but they need different conversations. Trust is rebuilt slowly, through consistent actions over time.",
            why: "Because jealousy is a signal about what you need, not proof of what they did. Naming the need lets them respond to it, while checking and accusing make people defensive and secretive, which feeds the worry."
        },
        hinglish: {
            reply: "Kabhi-kabhi jealous ya unsure mehsoos karna insaani hai, aur aksar yeh kisi zaroorat ki taraf ishara karta hai, jaise bharosa, saath mein zyada time, ya clarity ki rishta kahan hai. Baat karne se pehle us zaroorat ko khud samajhiye. Phir shaanti se bataiye, jaise: “Kuch dino se main thoda unsure mehsoos kar raha/rahi hoon. Mujhe jaanna hai ki hum kahan khade hain.” Unka phone check karna ya password maangna bharosa aur todta hai. Aur agar aapko check ya control kiya ja raha hai, toh yeh ek warning sign hai."
        },
        suggestions: { en: ["How do I bring it up?", "What are red flags?"], hinglish: ["Yeh baat kaise shuru karun?", "Red flags kya hote hain?"] }
    },
    {
        key: "rebuild_trust",
        title: "Rebuilding trust",
        poem: "reconcile",
        patterns: [[/\b(re-?build|regain|restore|repair|win back|earn back|get back|build back)\b[^.?!]{0,20}\btrust\b/, 3], [/\btrust (me )?again\b|\btrust each other again\b|\bbharosa (wapas|phir se|dobara)\b/, 3], [allOf(OWN_WRONG, REPAIR), 4]],
        en: {
            reply: "Trust comes back slowly, through what you do more than what you promise. If you broke it: take full responsibility without excuses, answer their questions honestly, be open about the things that worry them, and keep small promises reliably over time; don't set a deadline for their forgiveness. If they broke it: you're allowed to take your time, to ask for what you need to feel safe, and to decide that you can't continue. Either way, it helps to agree on what rebuilding will look like, and many couples find a counsellor useful; that's a sign of taking the relationship seriously.",
            more: "Rebuilding usually has three parts: an honest account of what happened, a real change in the behaviour that broke trust, and time in which the change is seen to last. Setbacks are normal; what matters is whether the direction holds. Checking phones or tracking each other rarely restores trust; openness you both agree on does more.",
            why: "Because trust is a judgement about how someone will act, so it can only be rebuilt by what they do: consistent actions, over time. Words and grand gestures help only when they're backed by that."
        },
        hinglish: {
            reply: "Bharosa dheere-dheere wapas aata hai, waadon se zyada kaam se. Agar aapne toda hai: bina bahane ke poori zimmedari lijiye, unke sawaalon ka imaandari se jawab dijiye, jin baaton se unhe chinta hai unmein khule rahiye, aur chhote waade lagaatar nibhaiye; maafi ki koi deadline mat rakhiye. Agar unhone toda hai: aap apna time le sakte hain, surakshit mehsoos karne ke liye jo chahiye woh maang sakte hain, aur yeh bhi tay kar sakte hain ki aage nahi badhna. Kai couples ko counsellor se madad milti hai."
        },
        suggestions: { en: ["How do I say sorry?", "What are red flags?"], hinglish: ["Sorry kaise bolun?", "Red flags kya hote hain?"] }
    },
    {
        key: "feeling_distant",
        title: "When they seem distant",
        poem: "longing",
        patterns: [
            [/\bavoid(s|ing|ed)? me\b|\bpull(ing|ed)? away\b|\b(drifting|grown|growing) apart\b|\bdistance between us\b/, 2],
            [/\b(we|i) (don't|do not|haven't|have not|hardly|rarely|never|barely|didn't|did not) (spend|spent|get|got|have|had) (much |enough |any |quality )?(quality )?time (together|with (her|him|them|each other|my (partner|wife|husband|girlfriend|boyfriend|fiance|fiancee)))\b/, 2],
            [/\b(always|too) busy (for me|for us|these days|lately|with work)\b|\bno time for (me|us)\b|\b(doesn't|does not|don't|do not) (have|make) time for (me|us)\b/, 2],
            [/\b(feels?|seems?|feeling|seeming) (so |very |a bit |really )?(distant|far away|disconnected)\b|\bnot as close (as before|anymore|any more)\b/, 2],
            [/\b(like|just) (roommates|room-?mates|flatmates|strangers|two strangers)\b|\bstrangers (living )?(in|under) (one|the same) (house|roof|home)\b/, 3],
            [/\b(barely|hardly|rarely) (talk|speak|see each other|spend time|laugh)\b|\b(don't|dont|do not|never) (laugh|have fun|go out) together\b|\b(drift|drifting|drifted)( apart| away)?\b|\b(feel|feels|feeling|felt|so|very|this|more|bit|quite) disconnected\b|\breconnect (with|again)\b/, 2],
            [/\bmiss (how close we (were|used to be)|the way we (were|used to be)|being close|our closeness)\b|\bhow close we used to be\b|\bget back to (how|the way) we (were|used to be)\b|\b(hardly|barely|never|don't|dont) (get|have|find) (any |much |enough )?time (as a couple|for each other|together|for us)\b|\bno time (as a couple|for each other)\b/, 2],
            [/\b(door|duur) (ho gaye|ho gayi|ho rahe|ho rahi|lagte|lagti|lag rahe)\b|\b(pehle|pahle) (jaisi|wali|jaise) baat (nahi|nhi|na)\b|\bbas formality\b|\bchup ?chup\b|\b(dooriyan|dooriya|duriyan)\b/, 2]
        ],
        en: {
            reply: "It's unsettling when someone close to you seems to pull away. Often it has little to do with you: work, family, health or a hard patch can all make people withdraw. Rather than guessing, ask gently, at a calm moment and without blame: “You've seemed a bit far away lately, and I miss you. Is something on your mind? I'm here if you'd like to talk.” Then listen more than you speak. If you've both simply been busy, plan small, regular time together, like a walk or a meal with phones away. If they tell you they need space, give it. And if the distance comes with coldness, contempt or control, take that seriously.",
            more: "Small, steady moments do more than one big gesture: asking about their day and remembering the answer, a short call at a fixed time if you're apart, or doing something they enjoy together. If talking keeps turning into arguments, try a short, calm conversation about one thing, at a time that suits you both. A counsellor can help couples who feel stuck; asking for help is a sign of caring about the relationship.",
            example: "“I've noticed we haven't had much time together lately, and I miss it. Could we keep Sunday evening for just us?”",
            why: "Because guessing tends to fill the silence with the worst explanation, and blame makes people defend themselves instead of opening up. A gentle question gives them room to tell you what's really going on."
        },
        hinglish: {
            reply: "Jab koi kareebi insaan door-door sa lage, toh bechaini hoti hai. Aksar iska aapse kam lena-dena hota hai: kaam, ghar, sehat ya mushkil waqt mein log chup ho jaate hain. Andaaze lagane ki jagah, shaant waqt par bina ilzaam ke pyaar se poochhiye: “Kuch dino se aap thode door lag rahe ho, aur mujhe aapki kami lagti hai. Kuch chal raha hai mann mein? Baat karna chaho toh main hoon.” Phir dhyaan se suniye. Agar dono bas busy rahe hain, toh chhota sa regular time tay kijiye, jaise phone side mein rakh kar ek walk ya khana. Agar woh space maangein, toh dijiye."
        },
        suggestions: { en: ["Give me an example message", "How can I make them feel appreciated?"], hinglish: ["Ek example message batao", "Unhe special feel kaise karaun?"] }
    },
    {
        key: "appreciation",
        title: "Showing appreciation",
        poem: "love",
        patterns: [
            [/\b(make|making) (her|him|them|my (partner|wife|husband|girlfriend|boyfriend|fiance|fiancee)) feel (appreciated|loved|valued|special|cared for|wanted|important)\b/, 3],
            [/\b(show|express|showing|expressing) ((her|him|them|my (partner|wife|husband|girlfriend|boyfriend)) )?(how much )?(that )?i (care|love|appreciate|value)\b|\bshow (my )?(love|appreciation|gratitude)\b/, 3],
            [/\blove languages?\b|\bromantic (ideas|things|gestures)\b|\bsmall gestures?\b|\b(special|khaas) (feel|mehsoos) (karaun|karau|karwaun|karwau|kaise|karwana|karana|karwa|kara|karwani|karani)\b/, 2],
            [/\b(take|taking|took|takes) (him|her|them|my (partner|wife|husband|girlfriend|boyfriend|fiance|fiancee)) for granted\b|\b(small|little|everyday|daily|simple) (things|gestures|ways)\b[^.?!]{0,40}\b(love|care|appreciate|special|matter|loved|valued)\b|\bhow much (she|he|they) (means?|matters?) to me\b|\b(tell|show) (her|him|them|my (partner|wife|husband|girlfriend|boyfriend|fiance|fiancee)) how much\b/, 3],
            [/\b(kadar|qadar)\b|\b(kitna|kitni) (pyaar|pyar|care|izzat)\b[^.?!]{0,20}\b(karta|karti|karte)\b/, 3]
        ],
        en: {
            reply: "Appreciation lands best when it's specific and regular. Notice what they do and say it plainly: “Thank you for calling my mother yesterday; it meant a lot to me.” Small, steady things count for more than big gestures: asking about their day and remembering what they said, helping with something they've been dreading, time together with your phone away, a note, or joining them in something they love. People feel cared for in different ways: for some it's words, for others time, help, touch or a small gift. If you're not sure, ask: “What makes you feel most cared for?”",
            example: "“I noticed how patient you were with my brother today. Thank you; it meant a lot to me.”",
            why: "Because specific thanks shows you noticed something real, while general praise is easy to brush off. And regular small moments tell someone they matter far more reliably than an occasional grand gesture."
        },
        hinglish: {
            reply: "Tareef tab sabse achhi lagti hai jab woh khaas aur roz ki ho. Jo woh karte hain use notice kijiye aur seedha boliye: “Kal mummy ko call karne ke liye shukriya, mujhe bahut accha laga.” Chhoti, lagaatar baatein bade gestures se zyada maayne rakhti hain: unka din kaisa gaya poochhna aur yaad rakhna, kisi mushkil kaam mein haath batana, phone side mein rakh kar saath time, ek chhota note. Har insaan alag tareeke se care mehsoos karta hai: kisi ko shabd, kisi ko time, madad ya chhota tohfa. Pata na ho toh poochh lijiye: “Tumhe sabse zyada care kab mehsoos hoti hai?”"
        },
        suggestions: { en: ["Give me an example", "Help me write a letter"], hinglish: ["Ek example do", "Ek letter likhne mein madad karo"] }
    },
    {
        key: "rejection",
        title: "When the answer is no",
        poem: "healing",
        patterns: [
            [/\b(she|he|they) (said|says|told me)( that)? (she|he|they)( just| only)? (wants?|want|would like) to (be|stay|remain) (just )?friends\b|\b(she|he|they) (just |only )?(wants?|want) to (be|stay|remain) (just )?friends\b|\bfriend-?zoned?\b/, 3],
            [/\b(rejected|rejection|rejects|turned (me )?down|declined my (request|interest|proposal))\b/, 2], [/(said|says) no (to me|to my)?/, 2],
            [/(not interested in me|doesn't (like|want) me|don't (like|want) me|isn't interested|lost interest)/, 2], [/(mana kar (diya|di)|reject kar (diya|di)|reject ho)/, 2], [/what if (they|she|he) (say|says) no|what if (they|she|he) (reject|rejects|aren't interested|isn't interested)/, 2], [/(mana|reject) kar (de|dein|di|de toh|dein toh)/, 2]
        ],
        en: {
            reply: "That hurts, and I'm sorry. A no is about fit and timing between two people, not a verdict on your worth. The kindest thing you can do now, for them and for yourself, is to accept it gracefully: a simple “Thanks for letting me know, I wish you well” leaves you both with dignity. Arguing or asking them to reconsider usually makes it harder. Give yourself a little time, then keep going; the right person will be glad you did.",
            more: "It can help to notice what went well, such as having the courage to ask, and to talk it over with a friend. If you're hearing no often, it may be worth looking at your profile or your first messages, not because something is wrong with you, but because small changes can help the right people notice you.",
            why: "Accepting a no respects their choice, and it protects you too: you don't spend months hoping for a different answer. Every person you meet is a different fit, so one no tells you very little about the next."
        },
        hinglish: {
            reply: "Bura lagta hai, aur mujhe afsos hai. Mana karna do logon ke beech fit aur timing ki baat hai, aapki value ka faisla nahi. Ab sabse accha yahi hai ki aap ise izzat se maan lein: ek simple “Batane ke liye shukriya, aapko all the best” dono ki izzat rakhta hai. Behas karna ya dobara sochne ko kehna aksar mushkil badhata hai. Khud ko thoda time dijiye, phir aage badhiye."
        },
        suggestions: { en: ["How do I improve my profile?", "Write a poem about this"], hinglish: ["Profile kaise behtar banaun?", "Is par ek shayari likho"] }
    },
    {
        key: "long_distance",
        title: "Long distance",
        poem: "longing",
        patterns: [
            [/long ?distance|\bldr\b|distance relationship|different (city|cities|country|countries|time ?zones?)|miles apart|far away from (her|him|each other|me)|lives? abroad/, 2],
            [/(lives?|living|stays?|staying|based|moved|moving|works?|working|settled) (in|to) (a |an )?(another|different|other|separate) (city|country|state|town|continent)/, 2],
            [/(alag|dusre|doosre) (shehar|sheher|shahar|city|desh|country|state) (mein|me)|(door|dur) (rehte|rehta|rehti|rahte|rahta|rahti) (hai|hain|ho)/, 2]
        ],
        en: {
            reply: "Long distance can work well when you both know what you're working towards. A few habits help: a regular time to talk that suits both your days; sharing small everyday moments, not only big news; planning the next visit, so there's always something to look forward to; and an honest conversation about when and how you might live in the same city. It's fine to talk about the hard parts too, like loneliness or time zones, before they turn into resentment.",
            more: "Try doing things together at a distance: watching the same film on a call, cooking the same recipe, or reading the same book. Agree on what you'll do when one of you is having a rough week. And keep your own life full where you are; it makes you better company on the calls."
        },
        suggestions: { en: ["Questions about future plans", "Write a poem about this"], hinglish: ["Future plans ke sawaal", "Is par ek shayari likho"] }
    },
    {
        key: "family_disagree",
        title: "When family disagrees",
        poem: "family",
        patterns: [
            [/(parents?|family|families|mom|mum|mother|dad|father|mummy|papa|relatives?|in-?laws?|ghar wale|ghar walon)\b.{0,40}(not agree|don't agree|doesn't agree|disagree|against|refus\w*|won't accept|not accept|don't accept|not happy|unhappy|object\w*|oppos\w*|not ready|aren't ready|not okay|nahi maan|nahi man|mana kar|not supportive|won't allow|not allow|(doesn't|don't|won't|not|never) approve)/, 2],
            [/(convince|persuade|manao|manana|mana lu|manaun) (my )?(parents|family|mom|mum|dad|ghar wal\w*|mummy|papa)/, 2], [/(ghar wale|parents|mummy papa)\s+(nahi|na)\s+(maan|man)/, 2],
            [/\b(parents?|family|mom|mum|mother|dad|father|mummy|papa|relatives?|in-?laws?|ghar ?wale|ghar walon)\b[^.?!]{0,30}\b((don'?t|doesn'?t|do not|does not|won'?t|never) (like|likes|want|approve of|accept)|hate|hates|dislike|dislikes) (him|her|them|my (boyfriend|girlfriend|partner|fianc\w*|bf|gf|match))\b/, 3],
            [/घर वाले|माता-पिता|परिवार.{0,20}(नहीं|मना)|বাবা-মা|পরিবার.{0,20}(রাজি নয়|মানছে না)|ঘৰৰ মানুহ/, 2]
        ],
        en: {
            reply: "That's a hard place to be, between people you love. It usually helps to understand their concerns first: is it about the person, their background, the timing, or worry about your future? Listen fully before you answer, and stay respectful even when you disagree. Small steps can soften things, like introducing them gradually, or asking a relative they trust to join the conversation. Give it time; families often need longer than we'd like. If it ever turns into force or threats, that is not okay; say so here and I'll share who can help.",
            more: "When you talk with them, try to share why this person matters to you with specific examples, not only that you love them. Ask what would help them feel more at ease, such as meeting the family or more time. If you're on a Setu journey, the Family stage is designed for families to get to know each other step by step, when you're both ready.",
            why: "Families often object out of worry rather than rejection, and people listen better once they feel heard. Pressure in either direction tends to harden positions, while time and small, respectful steps give everyone room to change their mind."
        },
        hinglish: {
            reply: "Apno ke beech phansna mushkil hota hai. Pehle unki chinta samajhiye: kya baat insaan ki hai, background ki, timing ki, ya aapke future ki fikr? Jawab dene se pehle poori baat suniye, aur asehmati mein bhi izzat banaye rakhiye. Chhote kadam madad karte hain, jaise dheere-dheere milwana, ya kisi bharose ke rishtedaar ko baat mein shamil karna. Time dijiye; ghar walon ko aksar zyada time lagta hai. Agar kabhi baat zabardasti ya dhamki tak pahunche, toh yeh theek nahi hai; yahan likhiye, madad ke number bata diye jaayenge.",
            more: "Baat karte waqt bataiye ki yeh insaan aapke liye kyun khaas hai, examples ke saath. Poochiye ki unhe kis cheez se tasalli milegi, jaise family se milna ya thoda aur time. Setu journey mein Family stage isi liye hai, taaki dono families dheere-dheere ek doosre ko jaanein."
        },
        suggestions: { en: ["Questions to discuss before marriage", "How do I talk to my parents?"], hinglish: ["Shaadi se pehle kya baat karein?", "Parents se kaise baat karun?"] }
    },
    {
        key: "intercultural",
        title: "Different backgrounds",
        poem: "family",
        patterns: [
            [/(different|another|other) (religion|faith|caste|community|culture|state|language|background)s?/, 2], [/inter[- ]?(faith|caste|religio\w*|cultural|community)/, 2],
            [/(hindu|muslim|christian|sikh|jain|buddhist|parsi).{0,25}(hindu|muslim|christian|sikh|jain|buddhist|parsi)/, 2], [/caste (difference|issue|problem)/, 2]
        ],
        en: {
            reply: "Relationships across religions, castes, regions or languages can be very rich, and they go best when you talk openly about practical things early: which festivals and rituals matter to each of you, food at home, how you'd like to involve both families, and how you might raise children, if you plan to have them. Respect each other's beliefs even where you differ, and agree on what you'll do when relatives have strong views. If marriage is on your mind, in India the Special Marriage Act, 1954 lets two adults marry without either changing religion; your state's marriage registrar or a lawyer can explain the steps."
        },
        questions: { title: "Questions to talk through", items: ["Which festivals and traditions matter most to you?", "How would we like to involve both our families?", "Are there food or faith practices that are important to you at home?", "If we have children, how would we like to raise them?", "How will we respond if relatives disagree?"] },
        suggestions: { en: ["When family disagrees", "Questions to discuss before marriage"], hinglish: ["Jab ghar wale na maanein", "Shaadi se pehle kya baat karein?"] }
    },
    {
        key: "boundaries",
        title: "Pressure and boundaries",
        poem: null,
        patterns: [
            [/(pressur\w*|forc\w*|push(ing|es|ed)? me|insist\w*|keeps? asking|asking (me )?for|asked (me )?for|wants? me to|making me|demand\w*).{0,30}(nudes?|photos?|pics?|pictures?|videos?|video call|sex|sleep with|meet (alone|at (his|her|their) (place|home|flat|room))|hotel|kiss|touch|drink|send)/, 3],
            [/(not|n't) comfortable|uncomfortable|crossing (my )?(line|boundar)/, 2], [/(send|share) (nudes?|naked|private (photos?|pics?))/, 2], [/\bsaying no\b|how (do|can) i say no/, 2], [/\bpressure\b|\bpressurising\b|\bpressurizing\b/, 1]
        ],
        en: {
            reply: "You never owe anyone more than you're comfortable with: not photos, not meeting somewhere private, not moving faster than you want. A clear, simple no is enough: “I'm not comfortable with that.” Someone who respects you will accept it without pushing. If they keep pressuring you, ask for intimate photos, or make you feel unsafe, you can block and report them from their profile; the report goes to our safety team. If someone threatens to share private images of you, that is a crime; you can report it at cybercrime.gov.in or call 1930.",
            more: "You don't have to explain or justify a no. If someone sulks, guilt-trips or keeps asking after you've said it, that tells you a lot about them. Keep conversations on Sambandh until you trust someone, so our safety tools stay within reach, and tell a friend if something is worrying you.",
            why: "Consent has to be freely given, and it can be withdrawn at any time. Pressure, guilt or fear make agreement meaningless, so the person pushing is the one doing something wrong, not you for saying no."
        },
        hinglish: {
            reply: "Aap kisi ko apni comfort se zyada kuch nahi dete: na photos, na akele milna, na apni speed se tez badhna. Ek seedha “Mujhe yeh theek nahi lagta” kaafi hai. Jo aapki izzat karta hai woh bina zid ke maan lega. Agar woh pressure daalte rahein, private photos maangein ya aapko asurakshit mehsoos karwayein, toh unki profile se block aur report kar sakte hain; report hamari safety team tak jaati hai. Agar koi aapki private photos share karne ki dhamki de, toh yeh crime hai: cybercrime.gov.in par report karein ya 1930 par call karein."
        },
        suggestions: { en: ["How do I report someone?", "What are red flags?"], hinglish: ["Report kaise karun?", "Red flags kya hote hain?"] }
    },
    {
        key: "loneliness",
        title: "Feeling lonely",
        poem: "friendship",
        patterns: [
            [/\b(lonely|loneliness|isolated|no friends|no one to talk|nobody to talk)\b/, 2], [/(no ?one|nobody) (likes|loves|cares about|wants|understands) me/, 2],
            [/(will|i'll) never find (anyone|someone|love|a partner|the one)/, 2], [/\b(akela|akeli|akelapan|tanha|tanhai)\b|अकेला|अकेली|अकेलापन|একা লাগছে|নিঃসঙ্গ|অকলশৰীয়া/, 2], [/\b(i'm|i am|feel|feeling) (so )?alone\b/, 2]
        ],
        en: {
            reply: "I'm glad you said it. Loneliness is far more common than people admit, and it doesn't mean something is wrong with you. Small, regular contact helps more than waiting for one big change: message a friend you've lost touch with, join something that meets every week, like a class, a sport or volunteering, and say yes to small invitations.{friends} If the loneliness feels heavy or hopeless, please talk to someone; Tele-MANAS on 14416 is free and available all day.",
            more: "It can help to plan one small social thing a day, even a short call or a chat with a neighbour. Being with people regularly, in the same place, is how most friendships start, so a weekly group works better than one-off events. And be patient with yourself; connection usually builds slowly."
        },
        hinglish: {
            reply: "Accha kiya ki aapne bataya. Akelapan jitna log maante hain usse kahin zyada aam hai, aur iska matlab yeh nahi ki aapme koi kami hai. Ek badi tabdeeli ka intezaar karne se zyada chhoti, regular baatcheet madad karti hai: kisi purane dost ko message kijiye, har hafte milne wali kisi activity se judiye, jaise class, khel ya volunteering.{friends} Agar akelapan bahut bhaari lage, toh kisi se baat kijiye; Tele-MANAS 14416 free hai aur poore din available hai."
        },
        suggestions: { en: ["How does Friends work?", "Write a poem about this"], hinglish: ["Friends kaise kaam karta hai?", "Is par ek shayari likho"] }
    },
    {
        key: "feeling_low",
        title: "Feeling low",
        poem: "healing",
        patterns: [
            [/\b(i'm|i am|im|feeling|feel|i feel)\s+(so |very |really )?(low|sad|down|upset|depressed|hopeless|terrible|awful|empty|lost|bad|stressed|anxious|hurt|broken)\b/, 1], [/not (feeling )?(good|great|okay|ok|fine) (today|lately)?$/, 1],
            [/\bmood (is )?off\b|\budaas\b|\bdukhi\b|bura lag raha|mann nahi lag/, 1]
        ],
        en: {
            reply: "I'm sorry you're feeling this way. I'm here to listen. Would you like to tell me what's been happening? If it's about someone you're talking to, a breakup or your family, I can help you think it through. And if things feel very heavy, Tele-MANAS on 14416 is free, confidential and available all day."
        },
        hinglish: {
            reply: "Mujhe afsos hai ki aap aisa mehsoos kar rahe hain. Main yahin hoon. Kya aap batana chahenge ki kya ho raha hai? Agar baat kisi insaan, breakup ya family ki hai, toh is par saath mein soch sakte hain. Aur agar sab bahut bhaari lage, toh Tele-MANAS 14416 free aur confidential hai, poore din available."
        }
        // No suggested messages: the reply asks what has been happening, in the member's own words; three
        // guessed causes under it read as a questionnaire.
    },
    {
        key: "first_date",
        title: "A first meeting",
        poem: "courage",
        patterns: [
            [/first (date|meeting|meet ?up)|meet(ing)? ((him|her|them) )?(for the first time|in person|offline|irl|face to face)/, 2], [/(going on|have|got) a date|date (tomorrow|today|tonight|this weekend|on (saturday|sunday))/, 2],
            [/where (should|can|do) (we|i) (meet|go)|what (should i|to) wear (on|for) (a|the|our)? ?date/, 2], [/(safe|safety)\b.{0,45}\b(meet|meeting|date)|\b(meet|meeting|date)\b.{0,45}\b(safe|safety)/, 2],
            [/pehli (baar|mulakat|date)|milne ja (raha|rahi)/, 2]
        ],
        en: {
            reply: "For a first meeting: choose a busy public place, like a café, ideally in the daytime; tell a friend where you're going and who you're meeting; arrange your own travel there and back; and keep your home address private until you know them well. A short video call beforehand can help you feel sure they are who they say they are. On the date, be curious and listen; you don't need a script. And you can leave at any time if something feels off. Your safety comes before politeness.",
            more: "Keep the first meeting short, like coffee or a walk, so it's easy for both of you. Watch your drink and don't feel obliged to drink alcohol. Share your live location with a friend if you like. Afterwards, a simple message, such as “I enjoyed meeting you,” is a kind way to follow up, whatever you decide.",
            why: "Public places, your own transport and a friend who knows where you are keep you in control if anything feels wrong. Most first dates go perfectly well; these habits simply mean you don't have to rely on a stranger's good intentions."
        },
        hinglish: {
            reply: "Pehli mulakat ke liye: kisi bheed wali public jagah, jaise café, mein miliye, ho sake toh din mein; kisi dost ko bataiye ki aap kahan aur kisse mil rahe hain; aane-jaane ka intezaam khud kijiye; aur jab tak achhe se na jaanein, ghar ka address mat bataiye. Pehle ek chhoti video call se tasalli ho jaati hai ki woh wahi hain jo kehte hain. Date par dilchaspi se suniye; script ki zaroorat nahi. Aur kuch theek na lage toh kabhi bhi ja sakte hain. Safety politeness se pehle hai."
        },
        questions: { title: "Easy first-date questions", items: ["What's been the best part of your week?", "What do you enjoy doing on a free day?", "Is there a place you've always wanted to visit?", "What's something you're learning at the moment?", "Which festival or tradition do you look forward to every year?"] },
        suggestions: { en: ["I'm nervous about it", "What should I talk about?"], hinglish: ["Mujhe ghabrahat ho rahi hai", "Kya baat karun?"] }
    },
    {
        key: "needs_space",
        title: "When they ask for space",
        poem: "waiting",
        patterns: [[/(needs?|wants?|asked (for|me for)|asking for|asked me to give (her|him|them)) (some )?(space|time|a break|time apart|time to think)/, 2], [/(take|taking|on) a break\b/, 2], [/space chahiye|time chahiye/, 2]],
        en: {
            reply: "When someone asks for space, giving it is one of the most caring things you can do, even though waiting is hard. You could say: “I understand. Take the time you need; I'm here when you're ready.” Then really give it, without repeated check-ins or messages through friends. If it helps, agree on a rough time to talk again. Meanwhile, look after yourself and keep your own routines. Whether and how they come back is theirs to decide; how you spend the time is yours."
        },
        hinglish: {
            reply: "Jab koi space maange, toh dena sabse pyaar bhari cheezon mein se ek hai, chahe intezaar mushkil ho. Aap keh sakte hain: “Main samajhta/samajhti hoon. Jitna time chahiye lijiye; jab aap taiyaar hon, main yahin hoon.” Phir sach mein space dijiye, baar-baar message ya doston ke zariye contact mat kijiye. Ho sake toh dobara baat karne ka ek andaaza time tay kar lijiye. Tab tak apna khayal rakhiye."
        },
        suggestions: { en: ["How do I stop overthinking?", "Write a poem about this"], hinglish: ["Overthinking kaise rokein?", "Is par ek shayari likho"] }
    },
    {
        key: "gifts",
        title: "Thoughtful gestures",
        poem: "love",
        patterns: [
            [/\b(gift|gifts|present|surprise|tohfa|tohfe|uphaar)\b/, 2], [/what (should|can|could) i (give|get|buy|send) (her|him|them|my)/, 2], [/(birthday|anniversary|valentine'?s?) (idea|ideas|plan|plans)/, 2],
            [/\bi (want|wanna|would like|plan|am planning|am thinking of|was thinking of|thought of) (to )?(buy|get|give|gift|order|send)\b|\bi('d like|'m planning|'m thinking of) (to )?(buy|get|give|gift|order|send)\b/, 2],
            [/\bhand-?written (letters?|notes?|cards?)\b|\b(likes?|loves?|enjoys?) (getting |receiving )?(letters|notes|flowers|books|chocolates)\b/, 2],
            [/\b(buy|get|order|find)\b[^.?!]{0,15}\b(something|anything)\b[^.?!]{0,10}\bfor (her|him|them|my (wife|husband|partner|girlfriend|boyfriend|fiance|fiancee|mom|mum|dad))\b|\bwhat (do i|should i|can i|could i|to) (even )?(buy|get|gift) (her|him|them|my)\b/, 3]
        ],
        en: {
            reply: "The best gifts show you've been listening. Think about something they mentioned wanting, a hobby they love, or a memory you share. Thoughtful ideas that cost little: a handwritten letter, a day planned around their favourite things, cooking a meal they love, a playlist, or a book with your notes in the margins. For someone you've only just met, keep it modest, so it doesn't feel like pressure. And everyday appreciation, like a sincere thank you, often means more than any present.",
            more: "If you're thinking of something expensive, like a phone or jewellery, wait until you know each other well: an early expensive gift can feel like pressure, or like something they now owe you. Sambandh doesn't sell or deliver gifts. And if someone you haven't met asks you to buy them a phone or a recharge, or to send money, that's a common scam pattern: say no, and use “Check a message for scam signs” in Setu Guide."
        },
        hinglish: {
            reply: "Sabse accha tohfa woh hai jo dikhaye ki aap dhyaan se sunte hain. Sochiye unhone kya chahne ki baat ki thi, unka koi shauk, ya koi yaad jo aap dono ki hai. Kam kharche wale achhe ideas: haath se likha letter, unki pasand ki cheezon ke saath plan kiya hua din, unka favourite khana banana, ek playlist. Nayi jaan-pehchaan mein tohfa chhota rakhiye, taaki pressure na lage. Aur roz ki chhoti si tareef aksar kisi bhi tohfe se zyada maayne rakhti hai."
        },
        suggestions: { en: ["Write a poem for them", "Help me write a letter"], hinglish: ["Unke liye shayari likho", "Ek letter likhne mein madad karo"] }
    },
    {
        key: "occasions",
        title: "A birthday or an anniversary",
        poem: "love",
        patterns: [
            [/^(?!.*\b(forgot|forgotten|missed|miss)\b)(?!.*\bmy (birthday|b'?day|bday|date of birth|dob)\b)(?!.*\b(change|edit|update|correct|enter|add|set|hide|show)\b[^.?!]{0,15}\b(birthday|b'?day|bday|date of birth|dob)\b).*\b(birthday|b'?day|bday|anniversary|valentine'?s?( day)?|janamdin|janmdin|saalgirah|salgirah)\b/, 2],
            [/^(?!.*\b(forgot|forgotten|missed|miss)\b)(?!.*\bmy (birthday|b'?day|bday)\b)(?=.*\b(birthday|b'?day|bday|anniversary|valentine'?s?|janamdin|janmdin|saalgirah|salgirah)\b)(?=.*\b(coming up|next week|this week|this weekend|tomorrow|soon|is coming|coming|approaching|around the corner|on the way|aa raha|aa rahi|aane wala|aane wali)\b)/, 1],
            [/^(?=.*\b(karwa ?chauth|karva ?chauth|teej|raksha ?bandhan|rakhi|bhai dooj|valentine'?s?|diwali|deepavali|holi|eid|christmas|xmas|durga puja|onam|pongal|navratri|ganesh chaturthi|lohri|baisakhi|bihu|new year'?s?)\b)(?=.*\b(plan|celebrate|special|surprise|ideas?|do for|spend|kya karein|kya karu|kaise manaye\w*)\b)/, 3],
            [/\bsurprise (birthday )?(party|parties)\b/, 4],
            [/\b(one|1|first|two|2|six|6) (year|month)s? (since|of being|together)\b|\bhow (should|can|do|could) (we|i) celebrate\b|\bturning (\d{2}|twenty|thirty|forty|fifty)\b|\bplan (his|her|their) (birthday|day|big day)\b/, 3],
            [/^(?=.*\b(birthday|b'?day|bday|anniversary|janamdin|janmdin|saalgirah|salgirah)\b)(?=.*\b(plan|celebrate|special)\b)/, 1]
        ],
        en: {
            reply: "A birthday or an anniversary is a lovely chance to show you've been paying attention. Think about what they would enjoy, not what looks impressive: their favourite food, a place that means something to you both, time with people they love, or a quiet day if that's more like them. Ideas that cost little: a meal you make, a letter about what you appreciate in them, a small outing planned around their favourite things, or a call at midnight if you're apart. If you've only just started talking, keep it simple, like a warm message, so it doesn't feel like pressure. Sambandh doesn't sell or deliver gifts; whatever you choose, the thought behind it matters most.",
            more: "Plan a little ahead: if it involves other people, a booking or travel, check their calendar first. A surprise works best when you're sure they'd enjoy it; some people would rather know the plan. And for an anniversary, looking back together, at photos, the first messages or the place you met, often means more than anything bought."
        },
        hinglish: {
            reply: "Birthday ya anniversary yeh dikhane ka accha mauka hai ki aap dhyaan dete hain. Sochiye unhe kya pasand aayega, kya impressive dikhega woh nahi: unka favourite khana, koi jagah jo aap dono ke liye khaas hai, unke apno ke saath time, ya ek shaant din agar woh aise hain. Kam kharche wale ideas: khud banaya khana, ek letter ki aapko unki kaunsi baatein achhi lagti hain, unki pasand ke hisaab se chhota sa plan, ya door hon toh raat 12 baje call. Agar baat abhi shuru hui hai, toh simple rakhiye, jaise ek pyaara sa message, taaki pressure na lage. Sambandh tohfe nahi bechta ya pahunchata; jo bhi chunein, uske peeche ki soch sabse zyada maayne rakhti hai."
        },
        suggestions: { en: ["Help me write a letter", "Write a poem for them"], hinglish: ["Ek letter likhne mein madad karo", "Unke liye shayari likho"] }
    },
    {
        key: "trip_together",
        title: "Travelling together",
        poem: null,
        patterns: [
            [/\b(trip|travel|travell?ing|vacation|holiday|getaway|weekend away|road ?trip|tour)\b[^.?!]{0,30}\b(together|with (her|him|them|my (partner|match|girlfriend|boyfriend|fiance|fiancee)))\b|\b(together|with (her|him|them))\b[^.?!]{0,30}\b(trip|travel|travell?ing|vacation|holiday|getaway)\b/, 2],
            [/\b(go|going|travel|travell?ing) (on )?(a )?(trip|holiday|vacation|getaway|road ?trip)\b/, 2],
            [/\bwe should (visit|go to|travel to|see)\b|\b(visit|go to|travel to) [a-z]+ (together|sometime|someday|one day)\b/, 2],
            [/\bwhere (should|can|could) we (go|travel|head)\b|\b(go|going|travel) somewhere\b|\bplaces? (to (visit|go)|for (a |our )?(couple|couples|trip|holiday|honeymoon))\b|\b(couple|couples|romantic) (trip|holiday|getaway|vacation|destination|places?)\b|\b(first|1st|pehli) (trip|holiday|vacation)\b|\b(trip|holiday) abroad\b|\b(getaway|long weekend|honeymoon)\b/, 3],
            [/\bghumne (jaana|jana|jaenge|jayenge|chalein|chalna|ja rahe|ja rahi)\b|\btrip (plan|ka plan)\b|\b(safar|yatra) (ka plan|plan)\b/, 3],
            [/\b(goa|manali|shimla|kerala|ooty|udaipur|jaipur|rishikesh|darjeeling|coorg|munnar|pondicherry|puducherry|andaman|ladakh|kashmir|lonavala|mahabaleshwar|gokarna|hampi|kodaikanal|mussoorie|nainital|sikkim|meghalaya|bali|thailand|dubai|maldives)\b[^.?!]{0,40}\b(or|ya|vs|trip|plan|days?|din)\b|\b(hills|mountains|beach|beaches) (or|ya|vs)\b/, 2]
        ],
        en: {
            reply: "Travelling together can be a lovely way to get to know each other, once you already know each other well. For an early trip: meet a few times in public first; pick somewhere with plenty of people around; book your own room, or say clearly what you're comfortable with; keep your own money, ID and a way to get home; and tell a friend or family member where you'll be. Talk beforehand about the budget, how you each like to travel, and who pays for what, so there are no surprises. Sambandh doesn't book travel, so plan it as you would any trip.",
            more: "A day trip is a good first step before a night away. Share your plans and your live location with someone you trust, keep your phone charged, and agree that either of you can change the plan without it being a big deal. If anything feels off, it's always fine to leave.",
            why: "Because a trip puts you somewhere unfamiliar, often without your usual routines and people around you. A little planning keeps it relaxed: you each stay in charge of your own safety, money and choices, which makes it easier to simply enjoy the time together."
        },
        hinglish: {
            reply: "Saath ghoomna ek doosre ko jaanne ka pyaara tareeka ho sakta hai, jab aap ek doosre ko achhi tarah jaante hon. Shuruaati trip ke liye: pehle kuch baar public jagah par miliye; aisi jagah chuniye jahan log aas-paas hon; apna kamra khud book kijiye, ya saaf bataiye ki aap kis cheez mein comfortable hain; apna paisa, ID aur ghar lautne ka zariya apne paas rakhiye; aur kisi dost ya ghar wale ko bataiye ki aap kahan honge. Pehle hi budget, ghoomne ka tareeka aur kaun kya dega, yeh baat kar lijiye. Sambandh travel book nahi karta, isliye ise kisi bhi trip ki tarah plan kijiye."
        },
        suggestions: { en: ["Why does that matter?", "How do I stay safe on a first meeting?"], hinglish: ["Yeh kyun zaroori hai?", "Pehli mulakat mein safe kaise rahein?"] }
    },
    {
        key: "marriage_prep",
        title: "Before marriage",
        poem: "family",
        patterns: [
            [/(before|prepar\w*( for)?|ready for|readiness for|getting ready for) (the |our |my )?(marriage|married|shaadi|wedding)/, 2], [/(discuss|talk about|ask|know|decide)\b.{0,25}before (marriage|shaadi|wedding|getting married|we marry)/, 2],
            [/shaadi se pehle|शादी से पहले|বিয়ের আগে|বিয়াৰ আগতে/, 2], [/(arranged|love) marriage (tips|advice)/, 1]
        ],
        en: {
            reply: "Talking openly before marriage is one of the best things you can do. Useful topics: where you'll live and how you'll share the home; money, savings and any loans; careers and possible moves; the role of both families and how often you'll visit; whether and when you'd like children; faith and traditions at home; and how you each handle stress and disagreement. You don't need to agree on everything, but it helps a lot to know where you differ and how you'll handle it."
        },
        hinglish: {
            reply: "Shaadi se pehle khul kar baat karna sabse achhi cheezon mein se ek hai. Zaroori topics: kahan rahenge aur ghar ke kaam kaise baantenge; paisa, savings aur loans; career aur shayad shehar badalna; dono families ka role aur kitni baar milna; bachche chahiye ya nahi, aur kab; ghar mein dharm aur parampara; aur stress ya asehmati ko kaise sambhalte hain. Har baat par sehmat hona zaroori nahi, lekin yeh jaanna bahut madad karta hai ki aap kahan alag hain."
        },
        questions: { title: "Questions to discuss before marriage", items: ["Where would we like to live, and with whom?", "How will we manage money, savings and any loans?", "How do we see our careers in five years?", "How involved will our families be in daily life?", "Would we like children, and when?", "Which traditions would we like to keep at home?"] },
        suggestions: { en: ["What is kundali matching?", "When family disagrees"], hinglish: ["Kundali milan kya hai?", "Jab ghar wale na maanein"] }
    },
    {
        key: "crush",
        title: "Telling someone how you feel",
        poem: "courage",
        patterns: [
            [/\b(does|do) (she|he|they) (like|likes|love|have feelings for) me\b|\bhow (do|can|would|will|should) i (know|tell|find out|figure out) if (she|he|they) (likes?|loves?|is interested|are interested|feels? the same|has feelings|have feelings)\b|\b(is|if) (she|he) (interested in|into) me\b/, 3],
            [/\bcrush\b|i (really )?like (her|him|them|someone|a (girl|boy|guy|man|woman))|(have|got) feelings for|fall(ing|en)? (in love|for (her|him|them))/, 2],
            [/\b(propose|proposing|confess|confessing)\b|tell (her|him|them) (that )?(i like|how i feel|my feelings|i love)/, 2], [/\bi love (her|him|them)\b/, 1], [/pasand (hai|karta|karti|aa gayi|aa gaya)|pyaar ho gaya/, 2]
        ],
        en: {
            reply: "It's lovely to feel that way. If you'd like to tell them, choose a calm, private moment, keep it simple, and leave them free to answer honestly. For example: “I've really enjoyed getting to know you, and I'd like to spend more time together. How do you feel?” Whatever they say, thank them for being honest. A no hurts, but it lets you both stay respectful, and a yes is worth the courage."
        },
        hinglish: {
            reply: "Aisa mehsoos karna bahut pyaari baat hai. Agar aap unhe batana chahte hain, toh ek shaant, private pal chuniye, baat simple rakhiye, aur unhe imaandari se jawab dene ki azaadi dijiye. Jaise: “Aapko jaan kar mujhe bahut accha laga, aur main aapke saath aur time bitana chahta/chahti hoon. Aap kya mehsoos karte hain?” Jawab jo bhi ho, imaandari ke liye shukriya kahiye."
        },
        suggestions: { en: ["Write a poem for them", "What if they say no?"], hinglish: ["Unke liye shayari likho", "Agar woh mana kar dein toh?"] }
    },
    {
        key: "nervous",
        title: "Feeling nervous",
        poem: "courage",
        patterns: [[/\b(nervous|anxious|scared|afraid|shy|awkward|ghabrahat|ghabra\w*|darr|dar lag)\b/, 1], [/(confidence|confident)/, 1]],
        en: {
            reply: "Feeling nervous usually means it matters to you, and that's not a bad thing. A few things help: prepare two or three topics you genuinely enjoy talking about, arrive a few minutes early, and focus on being curious about them rather than impressing them. Take a slow breath before you start. Most people are nervous too, and warmth matters far more than being perfect."
        },
        hinglish: {
            reply: "Ghabrahat ka matlab aksar yeh hota hai ki baat aapke liye maayne rakhti hai, aur yeh buri baat nahi. Yeh madad karta hai: do-teen aise topics soch lijiye jinke baare mein aapko baat karna pasand hai, thoda pehle pahunchiye, aur impress karne ki jagah unke baare mein jaanne par dhyaan dijiye. Shuru karne se pehle ek gehri saans lijiye. Zyada tar log bhi nervous hote hain."
        },
        suggestions: { en: ["Tips for a first date", "Meeting their family"], hinglish: ["First date ke tips", "Unke ghar walon se milna"] }
    },
    {
        key: "moving_on",
        title: "Moving on",
        poem: "healing",
        patterns: [
            [/can't (forget|stop thinking about|get over)|cannot (forget|get over)|get over (her|him|them|my ex|it)|\bmove on\b|\bmoving on\b/, 2], [/\bmy ex\b|\bex (girlfriend|boyfriend|wife|husband)\b/, 1],
            [/miss (her|him|them|my ex) (so much|a lot|badly)/, 2], [/bhool nahi|bhula nahi|yaad aa (raha|rahi|rahe|rhi)|yaad aati/, 2], [/stop thinking about (her|him|them|my ex|it)/, 2], [/aage (kaise )?(badh|badhun|badhein|badhna|badhu)/, 2], [/(sochna|yaad karna) (kaise )?band/, 2]
        ],
        en: {
            reply: "Missing someone after it ends is normal, even when ending it was right. It helps to create a little distance: mute or archive their chats and social media, put away reminders for now, and fill the time they used to take with people and things you enjoy. If you keep wondering whether to get back together, ask yourself what has actually changed since you parted. Healing isn't a straight line, so be patient with yourself."
        },
        hinglish: {
            reply: "Rishta khatam hone ke baad kisi ki yaad aana normal hai, chahe khatam karna sahi faisla tha. Thodi doori banana madad karta hai: unki chats aur social media mute ya archive kijiye, yaadon wali cheezein abhi hata dijiye, aur jo time unke saath jaata tha, use doston aur pasand ki cheezon mein lagaiye. Agar baar-baar wapas jaane ka mann ho, toh sochiye ki alag hone ke baad asal mein kya badla hai. Healing seedhi line mein nahi hoti, khud ke saath sabr rakhiye."
        },
        suggestions: { en: ["Should I message them?", "Write a poem about this"], hinglish: ["Kya unhe message karun?", "Is par ek shayari likho"] }
    },
    {
        key: "cheating",
        title: "When trust is broken",
        poem: "healing",
        patterns: [[/\bcheat(ed|ing|s)?\b|unfaithful|\baffair\b|two-?timing|seeing someone else|\bdhoka\b|\bbewafa\w*/, 2]],
        en: {
            reply: "Finding out, or suspecting, that a partner has been unfaithful is deeply painful, and your feelings are valid. Before you decide anything, give yourself a little time to steady yourself, and talk with someone you trust. When you're ready, talking calmly and directly usually tells you more than checking their phone. What you do next, whether you work through it or end things, is your choice, and either can be right. If you're married and thinking about separating, a counsellor or a lawyer can explain your options.",
            more: "When you raise it, choose a calm, private time and say what you know or have noticed, without accusing, for example: “I've noticed some things that worry me, and I need us to talk honestly about them.” Then listen to the answer. You're allowed to ask for honesty and time, and to take space while you decide what you want."
        },
        hinglish: {
            reply: "Yeh jaanna, ya shak hona, ki partner ne dhoka diya hai, bahut dard deta hai, aur aapki feelings sahi hain. Koi bhi faisla lene se pehle khud ko sambhalne ka thoda time dijiye, aur kisi bharose ke insaan se baat kijiye. Jab taiyaar hon, shaanti se seedhi baat karna aksar unka phone check karne se zyada batata hai. Aage kya karna hai, saath mein theek karna ya alag hona, yeh aapka faisla hai."
        },
        suggestions: { en: ["How do I bring it up?", "Write a poem about this"], hinglish: ["Yeh baat kaise karun?", "Is par ek shayari likho"] }
    },
    {
        key: "profile_help",
        title: "Your profile",
        poem: null,
        patterns: [
            [/(write|improve|make|better|fix|update|edit) (my |a )?(bio|profile|about me|description|intro)/, 2], [/(bio|profile|about me) (tips|help|ideas|advice|examples?)/, 2],
            [/(which|what|best|good) (photos?|pictures?|profile (pic|photo))/, 2], [/what (should|do) i (write|put) (in|on) my (profile|bio)/, 2], [/(profile|bio) (kaise )?(behtar|acchi|achhi|better|attractive) (banaun|banau|banayein|karun|banana)|bio (kaise )?likh/, 2]
        ],
        en: {
            reply: "A good profile is honest, specific and warm. In About me, share two or three things you genuinely enjoy and what you're looking for, in a few lines; a detail like “Sunday morning walks by the lake” says more than “I like travelling”. For photos, choose clear, recent pictures where your face is easy to see, ideally in natural light, and include one doing something you enjoy. Avoid a group photo as your first picture, and don't include phone numbers or social media names; Sambandh keeps contact details out of profiles for everyone's safety."
        },
        suggestions: { en: ["Why am I not getting matches?"], hinglish: ["Matches kyun nahi mil rahe?"] }
    },
    {
        key: "no_matches",
        title: "Finding matches",
        poem: null,
        patterns: [
            [/(no|not (getting|receiving)|zero|very few|few|less) (any |many |much )?(matches|interests?|requests?|likes|responses|profiles)/, 2], [/(no ?one|nobody) (sends?|likes|is interested in|shows interest in|accepts) (me|my (profile|request|interest))/, 2],
            [/(no ?one|nobody|no one is) (is )?(interested|interested in (me|my profile))/, 2],
            [/why (am i|is no ?one|nobody|don't i|do i not) .{0,25}(match|interest|request|like|reply)/, 2], [/(matches?|requests?|interests?) (kyun )?(nahi|kam) (mil|aa)/, 2]
        ],
        en: {
            reply: "It can take time, especially early on or in a smaller city. A few things help the right people find you: a complete profile with clear, recent photos; an About me with specifics; and preferences that aren't narrower than you need, in Settings > Matching and in your partner preferences. Showing interest in profiles you genuinely like helps too. And a quiet week isn't a judgement on you."
        },
        suggestions: { en: ["How do I improve my profile?"], hinglish: ["Profile kaise behtar banaun?"] }
    },
    {
        key: "meeting_family",
        title: "Meeting the family",
        poem: "family",
        patterns: [[/(meet(ing)?|impress|visit(ing)?) (her|his|their|my partner's|the|my (girlfriend|boyfriend|fiance|fiancee)'s) (parents|family|mom|mum|dad|father|mother|in-?laws)/, 2], [/(parents|family|ghar walon) se (milna|milne)/, 2]],
        en: {
            reply: "Meeting the family is a big step, and it's natural to feel nervous. Be yourself, at your most respectful: dress neatly, greet elders the way their family does, ask your partner beforehand about customs or topics to avoid, and bring a small gift, like sweets or flowers, if that suits the family. Show interest in them, ask questions and listen. You don't have to agree with everything; warmth and good manners matter most."
        },
        hinglish: {
            reply: "Family se milna bada kadam hai, aur ghabrahat hona normal hai. Apne aap rahiye, poori izzat ke saath: saaf-suthre kapde, badon ko unke ghar ke tareeke se namaste, partner se pehle hi poochh lijiye ki kin baaton ka dhyaan rakhna hai, aur agar theek lage toh mithai ya phool le jaiye. Unme dilchaspi dikhaiye, sawaal poochiye aur suniye. Har baat par sehmat hona zaroori nahi; apnapan aur tameez sabse zyada maayne rakhte hain."
        },
        suggestions: { en: ["Questions to discuss before marriage", "I'm nervous about it"], hinglish: ["Shaadi se pehle kya baat karein?", "Mujhe ghabrahat ho rahi hai"] }
    }
];

// ---------------------------------------------------------------- Definitions

const GLOSSARY = [
    { key: "fwb", re: /\bfwb\b|friends? with benefits/, en: "“Friends with benefits” (FWB) means two friends who are physically intimate without being in a committed romantic relationship. It only works when both people genuinely want the same thing, talk honestly about boundaries and expectations, and either of them can end it respectfully if feelings change.", hinglish: "“Friends with benefits” (FWB) ka matlab hai do dost jo physically intimate hain, lekin committed relationship mein nahi. Yeh tabhi theek chalta hai jab dono sach mein ek hi cheez chahte hon, boundaries par khul kar baat karein, aur feelings badalne par izzat se khatam kar sakein." },
    { key: "nsa", re: /\bnsa\b|no strings attached/, en: "NSA means “no strings attached”: a casual connection without commitment or expectations of a future together. Honesty and consent matter just as much as in any other relationship." },
    { key: "situationship", re: /situation ?ship/, en: "A situationship is a connection that feels like more than friendship but has never been defined as a relationship. It can be fine if both people are happy with it; it hurts when one person wants more. If you're unsure where you stand, it's okay to ask: “What are we, and what would you like this to be?”", hinglish: "Situationship woh rishta hai jo dosti se zyada lagta hai, lekin kabhi relationship ke roop mein tay nahi hua. Agar dono khush hain toh theek hai; dard tab hota hai jab ek insaan zyada chahta hai. Agar clarity nahi hai, toh poochna bilkul theek hai: “Hum kya hain, aur aap ise kya banana chahte hain?”" },
    { key: "ghosting", re: /\bghosting\b|\bghosted\b|\bghost\b/, en: "Ghosting is when someone ends contact suddenly, without explanation, and stops replying altogether. It says more about how they handle things than about your worth." },
    { key: "breadcrumbing", re: /bread ?crumb\w*/, en: "Breadcrumbing is giving someone occasional, small bits of attention, like a like or a vague message, to keep them interested without any real intention of a relationship." },
    { key: "love_bombing", re: /love ?bomb\w*/, en: "Love bombing is overwhelming someone with attention, gifts and big promises very early, often to create quick dependence. Real affection usually grows at a pace that respects you; if it feels like too much, too fast, it's fine to slow down." },
    { key: "benching", re: /\bbench(ing|ed)\b/, en: "Benching is keeping someone as a back-up option: in touch enough to keep them interested, but never committing." },
    { key: "orbiting", re: /\borbit(ing|ed)?\b/, en: "Orbiting is when someone stops talking to you but keeps watching or liking your social media posts." },
    { key: "red_flag", re: /red ?flags?/, en: "A red flag is a warning sign that a relationship may be unhealthy or unsafe: for example, pressure to move fast, controlling who you talk to, constant jealousy, lies, ignoring your no, or anger that frightens you. If you notice several, take them seriously and talk to someone you trust.", hinglish: "Red flag ek warning sign hai ki rishta unhealthy ya asurakshit ho sakta hai: jaise jaldi aage badhne ka pressure, aap kisse baat karte hain use control karna, hamesha jealousy, jhooth, aapki “na” ko na maanna, ya aisa gussa jo daraye." },
    { key: "green_flag", re: /green ?flags?/, en: "A green flag is a sign of a healthy connection: they're consistent, respect your boundaries, communicate honestly, celebrate your successes and treat other people kindly too." },
    { key: "dtr", re: /\bdtr\b|define the relationship/, en: "DTR stands for “define the relationship”: the conversation where two people agree on what they are to each other, for example whether they're exclusive." },
    { key: "talking_stage", re: /talking stage/, en: "The talking stage is the early period of getting to know someone, chatting and perhaps meeting, before either of you has agreed to be in a relationship." },
    { key: "exclusive", re: /\bexclusive\b|exclusivity/, en: "Being exclusive means you've both agreed to date only each other. It's best agreed out loud rather than assumed." },
    { key: "polyamory", re: /poly ?amor\w*|\bpoly\b/, en: "Polyamory means having more than one romantic relationship at the same time, with the knowledge and agreement of everyone involved. It depends on honesty and clear agreements." },
    { key: "enm", re: /\benm\b|non-?monogam\w*|open relationship/, en: "Ethical non-monogamy (ENM) is an umbrella term for relationships in which partners openly agree that romantic or physical connections with others are allowed; an open relationship is one form. The word that matters is “ethical”: everyone knows and agrees." },
    { key: "slow_dating", re: /slow dating/, en: "Slow dating means taking time to get to know one person well, with fewer and deeper conversations, instead of rushing through many matches. It's close to how the Setu journey works, one step at a time." },
    { key: "casual_dating", re: /casual dating|\bcasual relationship/, en: "Casual dating means going on dates and getting to know people without an expectation of commitment for now. It works best when everyone is honest about that from the start." },
    { key: "romance_scam", re: /\b(romance|dating|love|online|matrimonial|marriage|common|usual) (scams?|frauds?)\b|\b(types|kinds|signs) of (a )?(romance )?scams?\b/, en: "Romance scams usually follow a few patterns. Someone builds trust quickly, often with a lot of attention, and then a need for money appears: a medical emergency, a parcel held at customs, a visa or a ticket, or a fee to release a gift. Others pitch crypto or trading with promised returns, ask for gift cards or a one-time code, or claim to be an officer, a soldier or a doctor posted abroad. Many try to move the chat to WhatsApp or Telegram, and some threaten to share private photos. Never send money, gift cards, crypto or codes to someone you haven't met in person. On Sambandh you can block and report them (⋯ > Report); in India you can also report at cybercrime.gov.in or call 1930.", hinglish: "Romance scams aksar kuch tareekon se hote hain. Koi jaldi bharosa jeet leta hai, bahut dhyaan deta hai, aur phir paison ki zaroorat aa jaati hai: hospital ka kharcha, customs mein ataka parcel, visa ya ticket, ya kisi gift ko chhudane ki fees. Kuch log crypto ya trading mein pakka munafa batate hain, gift card ya OTP maangte hain, ya khud ko officer, fauji ya videsh mein tainaat doctor batate hain. Kai log baat WhatsApp ya Telegram par le jaana chahte hain, aur kuch private photos share karne ki dhamki dete hain. Jisse aap mile nahi, use kabhi paise, gift card, crypto ya OTP mat bhejiye. Sambandh par aap unhe block aur report kar sakte hain (⋯ > Report); India mein cybercrime.gov.in par report kar sakte hain ya 1930 par call kar sakte hain." },
    { key: "catfishing", re: /cat ?fish\w*|fake profile/, en: "Catfishing is pretending to be someone else online, with fake photos or a made-up identity. Signs include refusing video calls, stories that don't add up, and early requests for money. Never send money to someone you haven't met, and report profiles that seem fake." },
    { key: "gaslighting", re: /gas ?light\w*/, en: "Gaslighting is a form of manipulation in which someone repeatedly makes you doubt your own memory or judgement, for example insisting that things you remember never happened. If it happens often, talk to someone you trust; you deserve a relationship where your experience is respected." },
    { key: "consent", re: /\bconsent\b/, en: "Consent means freely and clearly agreeing to something, and it can be withdrawn at any time. Silence, pressure, or agreeing out of fear is not consent." },
    { key: "boundaries", re: /\bboundar(y|ies)\b/, en: "Boundaries are the limits you set to feel safe and respected, such as how fast you'd like to move, what you share, or when you're available. A healthy partner respects them without making you feel guilty." },
    { key: "arranged_marriage", re: /arranged marriage/, en: "In an arranged marriage, families play a central part in introducing and approving a match, and the couple decides whether to go ahead. Many arranged marriages today give the couple time to meet and talk first, much like the Setu journey.", hinglish: "Arranged marriage mein family rishta dhoondhne aur pasand karne mein badi bhoomika nibhaati hai, aur aage badhna hai ya nahi, yeh couple tay karta hai. Aajkal kai arranged marriages mein couple ko pehle milne aur baat karne ka time milta hai, bilkul Setu journey ki tarah." },
    { key: "love_marriage", re: /love marriage/, en: "A love marriage is one where the couple choose each other themselves, often before involving their families. Many marriages in India today blend both: the couple meet on their own, and the families join in." },
    { key: "kundali", re: /kundal[iy]|kundli|janam ?patri|janampatri|horoscope match\w*|guna? milan|gun milan|ashta ?koota|ashtakoot|36 gun/, en: "Kundali matching, also called guna milan, is a traditional Vedic astrology practice in which a couple's birth charts are compared, often with the Ashtakoota system that counts up to 36 gunas. Many families value it; many others don't use it at all. It's a personal and family choice. Sambandh doesn't calculate kundali matches at present, and nobody is hidden or turned away on Sambandh because of astrology.", hinglish: "Kundali milan, yaani guna milan, ek paaramparik Vedic jyotish tareeka hai jismein couple ki janam kundaliyon ko milaya jaata hai, aksar Ashtakoota system se jismein 36 gun hote hain. Kai families ise maanti hain, kai bilkul nahi. Yeh personal aur family ka faisla hai. Sambandh abhi kundali milan nahi karta, aur jyotish ki wajah se kisi ko chhupaya ya mana nahi kiya jaata." },
    { key: "manglik", re: /manglik|mangal ?dosh\w*|kuja dosh\w*/, en: "Manglik, or Mangal dosha, is a term from Vedic astrology for a particular position of Mars in a birth chart, which some families consider when matching. Views differ widely, and many families don't consider it at all. Whether it matters is a personal and family choice." },
    { key: "gotra", re: /\bgotra\b|\bgotr\b/, en: "A gotra is a lineage name, traditionally traced through the father's line in many Hindu communities; some families avoid marriages within the same gotra. Whether it matters is a personal and family choice." },
    { key: "court_marriage", re: /court marriage|special marriage act|register(ed)? marriage|marriage registration/, en: "A court marriage usually means a marriage solemnised before a marriage officer, often under the Special Marriage Act, 1954, which lets two adults of any religion marry without a religious ceremony. The notice period and documents are set by law and by your state, so check with your local marriage registrar or a lawyer before you plan dates." },
    { key: "live_in", re: /live-?in (relationship|partner)/, en: "A live-in relationship is when an unmarried couple shares a home. If you have legal questions about it, such as rights or documents, a lawyer is the right person to ask." },
    { key: "soft_launch", re: /(soft|hard) launch/, en: "A soft launch is hinting at a new relationship online, like a photo of two coffee cups, without showing the person; a hard launch is openly sharing that you're together." }
];

// ---------------------------------------------------------------- Poems (original, written for Sambandh)

const POEMS = {
    love: {
        en: [
            "Two paths that wandered, far apart,\nnow find a bridge from heart to heart.\nNot rushed, not pushed, but step by step,\na quiet promise, gently kept.\nAnd every word we choose with care\nbecomes a home we both can share.",
            "I don't need the moon you'd promise me,\nor stars arranged in poetry;\njust tea at dusk, a patient ear,\nthe kind of laugh that says you're here.\nSmall things, held often, done with grace:\nthat's how two strangers find their place."
        ],
        hinglish: [
            "Dheere dheere baat badhi, dheere dheere pyaar hua,\njo anjaan the kal tak, aaj wahi dildaar hua.",
            "Na chaand chahiye na taare, bas ek saath ho tumhara,\nchhoti chhoti baaton mein hi, basta hai jahaan hamara."
        ],
        hi: ["धीरे-धीरे बात बढ़ी, धीरे-धीरे प्यार हुआ,\nजो कल तक अनजान थे, आज वही दिलदार हुआ।"]
    },
    waiting: {
        en: [
            "The message sits, the screen stays still,\nand minutes stretch the way they will.\nBut I am more than what I wait for,\nmore than a knock upon a door.\nI'll keep my morning, walk my street,\nand let what's meant for me come meet.",
            "No reply yet, and that's alright;\nthe day still has its own soft light.\nI sent my words with honest care,\nand what comes back is theirs to share.\nI'll fill my hours with what is mine,\nand trust that I'll be more than fine."
        ],
        hinglish: [
            "Intezaar bhi ek hunar hai, har pal mein sabr rakhna,\njo dil se juda hai woh lautega, khud ko na kam samajhna.",
            "Phone pe chhayi khamoshi hai, par yeh din toh apna hai,\njawab aaye toh dil se milna, na aaye toh aage badhna."
        ]
    },
    longing: {
        en: [
            "Between your city and my own\nthe evening light is softly thrown;\nwe share one moon, though miles apart,\nand count the days with open heart.",
            "I miss the way our talks would flow\nlong after it was time to go;\nthe jokes that only we would get,\nthe little things I can't forget.\nThough miles may stretch from you to me,\nwe're closer than the eye can see."
        ],
        hinglish: [
            "Door ho kar bhi paas ho tum, yeh dil ka kamaal hai,\nek hi chaand dekhte hain dono, bas itna sa khayal hai.",
            "Faasle sirf naksha naapta hai, dil toh roz milte hain,\nek message ki ghanti se, sau sau phool khilte hain."
        ]
    },
    healing: {
        en: [
            "It's alright to let it ache,\nto grieve the plans you'll never make.\nA closing door is not the end;\nthere's room for joy to come again.\nBe slow, be soft, be kind to you:\nthe heart learns how to start anew.",
            "Some chapters close before we're ready,\nthe pages shaking, hands unsteady.\nBut you are not the story's end;\nyou're still the one who holds the pen."
        ],
        hinglish: [
            "Toote dil ko waqt do, har zakhm bhar jaata hai,\nandhere ke baad hi toh, naya savera aata hai.",
            "Jo chala gaya use dua dena, jo hai use sambhaal lena,\nkhud se thoda pyaar karna, aur waqt ko waqt dena."
        ],
        hi: ["टूटे दिल को वक़्त दो, हर ज़ख़्म भर जाता है,\nअँधेरे के बाद ही तो, नया सवेरा आता है।"]
    },
    reconcile: {
        en: [
            "We both said words we didn't mean,\nand silence settled in between.\nBut love is not a tally kept;\nit's how we mend the place we wept.\nSo here's my hand, my honest sorry:\nlet's talk it through, without the worry.",
            "I'd rather understand than win,\nso tell me where the hurt came in.\nI'll listen first, then share my part,\nnot as a judge, but heart to heart.\nThe words were sharp; the bond is not:\nlet's mend the thread and loose the knot."
        ],
        hinglish: [
            "Naraazgi chhoti thi, rishta bahut bada hai,\nek sachchi maafi se, phir se dil juda hai.",
            "Galti meri bhi thi, galti tumhari bhi sahi,\nchalo phir se baat karein, jo baat adhuri rahi."
        ]
    },
    courage: {
        en: [
            "I've practised this a dozen ways,\nin mirrors, notebooks, sleepless days.\nSo here it is, both plain and true:\nI'd like to know much more of you.\nWhatever answer comes my way,\nI'm glad I found the words to say.",
            "My hands are shaking; that's alright.\nI'll say it plainly and polite:\nI like the way you see the world,\nthe stories that your words unfurled.\nIf yes, I'll smile; if no, I'll know,\nand either way, I'll still have grown."
        ],
        hinglish: [
            "Dil ki baat zubaan tak aayi, thodi si himmat se,\njawab jo bhi ho, sukoon hai is sachchai se.",
            "Kehne se pehle dil dhadka, kehne ke baad sukoon mila,\njawab chahe jo bhi aaye, sach bolne ka hausla mila."
        ]
    },
    family: {
        en: [
            "Two families, two different ways\nof festivals and holidays;\nyet every table, every home,\nbegan with someone not yet known.\nWith patience, warmth and time to grow,\nthe strangers turn to those we know.",
            "They ask the questions parents do:\nwhat work, what plans, what's next for you.\nBehind each worry, if you look,\nis love that's written like a book.\nSo answer kindly, give it time;\ntwo families can learn one rhyme."
        ],
        hinglish: [
            "Do ghar, do reetein, phir bhi ek hi aangan ho,\nsabr aur apnepan se, har rishta paavan ho.",
            "Do parivaar jab milte hain, toh naye rishte bante hain,\nthoda sabr, thodi baatein, sab apne ban jaate hain."
        ]
    },
    friendship: {
        en: [
            "Some evenings feel a little wide,\nwith no one sitting by my side.\nBut friendships grow from simple seeds:\na message sent, a kindly deed.\nSo I'll reach out, and so may you;\nthe world is warmer, two by two.",
            "A friend is someone you can call\nwhen nothing's wrong, or not at all;\nwho laughs at jokes that aren't that good,\nand understands you, as friends should.\nSo send the message, say hello:\nit's how the best of friendships grow."
        ],
        hinglish: [
            "Ek message, ek muskaan, bas itni si shuruaat hai,\nakelapan door hota hai, jab dosti ki baat hai.",
            "Dost woh jo bina kahe, aawaaz pehchaan le,\nchup bhi rahun toh, dil ka haal jaan le."
        ]
    }
};

/** A note or letter: a shape to follow and an example, never sent for the member. */
const LETTER = {
    en: "Here's a simple shape for a heartfelt note: start with a specific memory, say what you appreciate about them in your own words, mention something you're looking forward to together, and end simply. For example:\n\n“Dear {name},\nI keep thinking about our first long conversation, and how easy it felt. I love how curious you are about everything, and how you make ordinary days feel lighter. I'm looking forward to many more evenings like that one.\nWith warmth,\n(your name)”\n\nChange every line so it sounds like you.",
    hinglish: "Dil se likhe note ka ek simple tareeka: kisi khaas yaad se shuru kijiye, apne shabdon mein bataiye ki aapko unki kya baat acchi lagti hai, kisi aane wale pal ka zikr kijiye, aur simple tareeke se khatam kijiye. Jaise:\n\n“Dear {name},\nHamari pehli lambi baatcheet mujhe aaj bhi yaad hai, kitni aasaan lagi thi. Aapki har cheez ko jaanne ki chaahat mujhe bahut acchi lagti hai. Aise aur bahut se shaamon ka intezaar hai.\n(aapka naam)”\n\nHar line badal lijiye, taaki yeh aapki apni awaaz lage."
};
const OUTCOME_HINGLISH = "Rishta kaisa chalega, iski bhavishyavani nahi ki ja sakti; yeh aap dono par nirbhar hai. Chahein toh future plans aur ummeedon ke baare mein sawaal dekh sakte hain.";

const POEM_INTRO = {
    en: ["Here's a short poem I can offer:", "Here's another one:"],
    hinglish: ["Yeh rahi ek chhoti si shayari:", "Yeh rahi ek aur:"],
    hi: ["यह रही एक छोटी-सी शायरी:", "यह रही एक और:"]
};
/** When every poem on a theme has been shared: said plainly, never a repeat. */
const POEM_DONE = {
    en: "That's every poem I have on this for now. You could change a line of one you liked, or ask me for a poem about something else, such as love, missing someone or saying sorry.",
    hinglish: "Is par meri saari shayari ho gayi. Chahein toh pasand aayi shayari ki koi line badal lijiye, ya kisi aur baat par shayari maangiye, jaise pyaar, kisi ki yaad ya maafi.",
    hi: "इस पर मेरी सारी शायरी हो गई। चाहें तो पसंद आई शायरी की कोई पंक्ति बदल लीजिए, या किसी और बात पर शायरी माँगिए।"
};

const POEM_OUTRO = {
    en: "Feel free to change any words so it sounds like you.",
    hinglish: "Chahein toh shabd badal lijiye, taaki yeh aapki apni awaaz lage.",
    hi: "चाहें तो शब्द बदल लीजिए, ताकि यह आपकी अपनी आवाज़ लगे।"
};

module.exports = {
    SOCIAL, CLARIFY, NOT_MEANT, OUT_OF_SCOPE, EXPLICIT, FOLLOWUP_NONE, FOLLOWUP_DONE, NATIVE_NOTE, FRIENDS_TIP,
    HELPLINES_EN, HELPLINES, DISTRESS, ABUSE, DECISION_HINGLISH, MINOR, MINOR_OTHER, QUOTED_SAFETY, QUOTED_SAFETY_HINGLISH, OTHER_DISTRESS, SAFETY_LINE, REFLECT_QUESTIONS,
    SCENARIOS, GLOSSARY, POEMS, POEM_INTRO, POEM_OUTRO, POEM_DONE, LETTER, OUTCOME_HINGLISH
};
