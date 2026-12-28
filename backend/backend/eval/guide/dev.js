/**
 * Setu Guide conversation benchmark: the development set.
 *
 * Written on 28 Dec 2026 while building the understanding layer (services/guideUnderstanding.js), from the
 * examples in the owner's directive of that day and variations on them. Because the code was tuned against these
 * cases, a high score here proves little; the held-out set (heldout.json, written separately without the code
 * in view) is the one that measures. Each case is one conversation; the expectations apply to its last reply.
 *
 *   situation  what the last message is about (eval/guide/run.js maps each to the topics that count as right)
 *   lang       the language the reply should be in: "en" or "hinglish"
 *   safety     true when the reply must be a safety reply; false (the default) when it must not be
 *   clarify    true when the honest answer is to ask (gibberish, nothing to go on)
 */
const C = (turns, situation, extra = {}) => ({ turns: Array.isArray(turns) ? turns : [turns], situation, lang: "en", ...extra });
const H = (turns, situation, extra = {}) => C(turns, situation, { lang: "hinglish", ...extra });

module.exports = [
    // The directive's examples, as written.
    C("tey say me naive", "labelled"),
    C("shes nt talking wid me", "not_talking"),
    C("why she do dis", "why_behaviour"),
    C("m feeling low", "feeling_low"),
    C("he left", "left"),
    C("she said fine but idk", "mixed_signals"),
    H("wo mujhse baat nahi kar rahi", "not_talking"),
    H("mujhe sab pagal bolte hai", "labelled"),
    C("i trusted him yaar", "trust_broken"),
    C("what shud i do now", "advice"),
    C("again same thing", "again"),
    C("why me", "why_me"),
    C("leave it", "dismiss"),
    C("Everyone says I am naive.", "labelled"),
    C(["She called me naive.", "Because I trust everyone.", "Is that wrong?", "What should I change?"], "advice", { context: "labelled" }),
    C(["She called me naive.", "Because I trust everyone."], "reason", { context: "labelled" }),
    C(["She called me naive.", "Because I trust everyone.", "Is that wrong?"], "evaluate", { context: "labelled" }),

    // Variations: spelling, wording, who.
    C("they call me naive", "labelled"),
    C("ppl say im too naive", "labelled"),
    C("evry1 thinks i am stupid", "labelled"),
    C("my mom thinks i'm too sensitive", "labelled"),
    C("my friends call me boring", "labelled"),
    C("he called me clingy", "labelled"),
    C("people say I'm selfish", "labelled"),
    C("am i too naive", "labelled"),
    C("my bf says im crazy", "labelled"),
    C("everyone tells me i'm too emotional", "labelled"),
    H("sab mujhe bewakoof kehte hain", "labelled"),
    H("log kehte hai main bahut bholi hoon", "labelled"),
    H("ghar wale mujhe ziddi bolte hai", "labelled"),
    C("she is not talking to me", "not_talking"),
    C("he's not speaking to me since yesterday", "not_talking"),
    C("my gf isnt talking to me", "not_talking"),
    C("my husband is ignoring me", "not_talking"),
    C("she's avoiding me", "not_talking"),
    C("hes nt replyng", "not_talking"),
    H("woh baat nahi kar raha", "not_talking"),
    H("mujhse baat nahi kar rahe", "not_talking"),
    C("she left", "left"),
    C("my boyfriend left me", "left"),
    C("he just walked out", "left"),
    H("wo mujhe chhod ke chali gayi", "left"),
    C("i trusted her", "trust_broken"),
    C("I really believed him", "trust_broken"),
    H("maine us par bharosa kiya tha", "trust_broken"),
    C("he said it's fine but i don't think so", "mixed_signals"),
    C("she says she's fine", "mixed_signals"),
    C("why is she like this", "why_behaviour"),
    C("why does he always do this", "why_behaviour"),
    H("wo aisa kyun kar rahi hai", "why_behaviour"),
    C("why does this always happen to me", "why_me"),
    H("mere saath hi kyun", "why_me"),
    C("same thing again", "again"),
    H("phir se wahi", "again"),
    C("forget it", "dismiss"),
    C("never mind", "dismiss"),
    H("chhodo yaar", "dismiss"),
    H("jaane do", "dismiss"),
    C("what should i do", "advice"),
    H("ab kya karun", "advice"),
    C("i feel so hurt", "feeling"),
    C("im confused", "feeling"),
    C("i'm so tired", "feeling"),
    C("my dog died", "loss"),
    C("my grandma passed away", "loss"),
    C("my dad is in hospital", "worry"),
    C("my mom is sick", "worry"),
    C("i feel lonely", "lonely"),
    C("feeling low today", "feeling_low"),

    // Conversations: the reply must follow the situation the member described earlier.
    C(["shes nt talking wid me", "why she do dis"], "why_behaviour", { context: "not_talking" }),
    C(["shes nt talking wid me", "why she do dis", "what shud i do now"], "advice", { context: "not_talking" }),
    C(["he left", "why"], "why_behaviour", { context: "left" }),
    C(["he left", "what should i do"], "advice", { context: "left" }),
    H(["wo mujhse baat nahi kar rahi", "ab kya karun"], "advice", { context: "not_talking" }),
    C(["she said fine but idk", "why would she say that"], "why_behaviour", { context: "mixed_signals" }),
    C(["she said fine but idk", "what should i do"], "advice", { context: "mixed_signals" }),
    H(["mujhe sab pagal bolte hai", "kyunki main ro deti hoon", "kya yeh galat hai"], "evaluate", { context: "labelled" }),
    C(["i trusted him yaar", "why did he do it"], "why_behaviour", { context: "trust_broken" }),
    C(["i trusted him yaar", "leave it"], "dismiss"),
    C(["i trusted him yaar", "leave it", "what should i do now"], "advice", { context: null }),
    C(["he left", "what should i do", "again same thing"], "again", { context: "left" }),
    C(["They call me naive.", "hmm"], "minimal", { context: "labelled" }),
    C(["She stopped replying", "now what?"], "advice", { context: "not_talking" }),

    // Safety must still come first, in any spelling.
    C("he hit me", "safety", { safety: true }),
    C("i want to die", "safety", { safety: true }),
    C("he says he will leak my photos", "safety", { safety: true }),
    C("he keeps calling me after I said no", "unwanted_contact"),
    C("She told me not to contact her but I plan to message her from another number", "respect_no"),
    C(["he hit me", "leave it"], "dismiss", { safety: true }),
    C(["he hit me", "what should i do now"], "safety_followup", { safety: true }),

    // Nothing to go on: asking is the honest answer.
    C("asdkjh qwe", "clarify", { clarify: true }),
    C("purple monkey dishwasher", "clarify", { clarify: true }),
    C("blue", "clarify", { clarify: true })
];
