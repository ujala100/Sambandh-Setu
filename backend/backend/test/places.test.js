/**
 * Locations and education levels as matching reads them (services/places.js, services/recommender.js):
 * metro areas count as one city for ranking and the "same city" preference, but never widen who sees
 * a member who chose to be shown only in their own city; abroad is told from India by the country
 * name; education levels come from the list or whole words, never loose letters.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const P = require("../services/places");
const Rec = require("../services/recommender");

test("metro areas: Delhi with Gurugram and Noida, Mumbai with Thane; a town of the same name elsewhere is not included", () => {
    assert.equal(P.metroOf("Gurugram, Haryana"), "Delhi NCR");
    assert.equal(P.metroOf("Noida, Uttar Pradesh"), "Delhi NCR");
    assert.equal(P.metroOf("Delhi"), "Delhi NCR");
    assert.equal(P.metroOf("Delhi, NCR"), "Delhi NCR", "the older choice still reads as Delhi");
    assert.equal(P.metroOf("Thane, Maharashtra"), "Mumbai");
    assert.equal(P.metroOf("Mohali, Punjab"), "Chandigarh Tricity");
    assert.equal(P.metroOf("Bali, Rajasthan"), null, "Bali in Rajasthan is not part of Kolkata");
    assert.equal(P.metroOf("Bali, West Bengal"), "Kolkata");
    assert.equal(P.metroOf("Hamilton, Canada"), null);
    assert.equal(P.sameArea("Delhi", "Gurugram, Haryana"), true);
    assert.equal(P.sameCity("Delhi", "Gurugram, Haryana"), false);
});

test("same city needs the same state when both say one: Aurangabad in Bihar is not Aurangabad in Maharashtra", () => {
    assert.equal(P.sameCity("Aurangabad, Bihar", "Aurangabad, Maharashtra"), false);
    assert.equal(P.sameCity("Hyderabad", "Hyderabad, Telangana"), true, "a town typed without its state still matches");
    assert.equal(P.sameCity("", ""), false, "no location is never the same city");
});

test("abroad: by country name, city-states and the older choice; Indian states are never read as countries", () => {
    for (const loc of ["Toronto, Canada", "Dubai, United Arab Emirates", "Singapore", "Outside India", "London, UK", "Austin, USA"]) {
        assert.equal(P.isAbroad(loc), true, loc);
    }
    for (const loc of ["Pune, Maharashtra", "Delhi", "Chandigarh", "Kochi, Kerala", "Delhi, NCR", "Puducherry", "Panaji, Goa", ""]) {
        assert.equal(P.isAbroad(loc), false, loc);
    }
    assert.equal(P.regionOf("Chandigarh"), "chandigarh");
    assert.equal(P.regionOf("Bhubaneswar, Orissa"), "odisha");
    assert.equal(P.regionOf("Toronto, Canada"), "canada");
    assert.equal(P.regionOf("Outside India"), null);
});

test("nearness: city, metro, state, country, and India against abroad", () => {
    assert.equal(P.nearness("Pune, Maharashtra", "Pune, Maharashtra"), 1);
    assert.equal(P.nearness("Mumbai, Maharashtra", "Navi Mumbai, Maharashtra"), 0.9);
    assert.equal(P.nearness("Pune, Maharashtra", "Nagpur, Maharashtra"), 0.6);
    assert.equal(P.nearness("Toronto, Canada", "Brampton, Canada"), 0.6);
    assert.equal(P.nearness("Toronto, Canada", "Pune, Maharashtra"), 0.1);
    assert.equal(P.nearness("Pune, Maharashtra", "Patna, Bihar"), 0.25);
    assert.equal(P.nearness("", "Pune, Maharashtra"), 0.3);
});

test("partner preferences: same city includes the metro area, India only leaves out every place abroad", () => {
    const seeker = (location, pref) => ({ location, preferences: { basic: { location: pref } } });
    assert.equal(Rec.prefFit(seeker("Delhi", "Same city"), { location: "Noida, Uttar Pradesh" }), 1);
    assert.equal(Rec.prefFit(seeker("Delhi", "Same city"), { location: "Jaipur, Rajasthan" }), 0);
    assert.equal(Rec.prefFit(seeker("Pune, Maharashtra", "Same state"), { location: "Nagpur, Maharashtra" }), 1);
    assert.equal(Rec.prefFit(seeker("Pune, Maharashtra", "India only"), { location: "Dubai, United Arab Emirates" }), 0);
    assert.equal(Rec.prefFit(seeker("Pune, Maharashtra", "India only"), { location: "Outside India" }), 0);
    assert.equal(Rec.prefFit(seeker("Pune, Maharashtra", "India only"), { location: "Kochi, Kerala" }), 1);
});

test("education levels: the list and typed words, never loose letters ('Vocational' is not a CA)", () => {
    const wants = (education) => ({ preferences: { basic: { education } } });
    const fit = (pref, edu) => Rec.prefFit(wants(pref), { education: edu });
    assert.equal(fit("Graduate or above", "B.Tech / B.E."), 1);
    assert.equal(fit("Graduate or above", "ITI / Vocational training"), 0);
    assert.equal(fit("Graduate or above", "CA / CS / CMA"), 1);
    assert.equal(fit("Master's degree or higher", "MBA"), 1);
    assert.equal(fit("Master's degree or higher", "B.Com"), 0);
    assert.equal(fit("Master's degree or higher", "MD / MS (Medicine)"), 1);
    assert.equal(fit("Doctorate", "Doctorate (PhD)"), 1);
    assert.equal(fit("Doctorate", "M.Sc"), 0);
    assert.equal(fit("Diploma or above", "Diploma"), 1);
    assert.equal(fit("Diploma or above", "Higher secondary (12th)"), 0);
    assert.equal(fit("Graduate or above", "B.Tech in Computer Science, NIT"), 1, "typed text is read by whole words");
    assert.equal(fit("Graduate or above", "Something else"), null, "when the level cannot be told, the preference is not checked");
    assert.equal(fit("Any", "MBA"), null);
});

test("reasons name the shared city or metro area, only when the candidate shows their location", () => {
    const me = { location: "Delhi", values: [], interests: [], languages: [] };
    const card = (location, sharing = {}) => ({ profile: { location, values: [], interests: [], languages: [] }, settings: { privacy: { sharing } } });
    assert.ok(Rec.explain(me, card("Gurugram, Haryana")).some((r) => r === "You are both in Delhi NCR"));
    assert.ok(Rec.explain(me, card("Delhi")).some((r) => r === "You are both in Delhi"));
    assert.ok(!Rec.explain(me, card("Gurugram, Haryana", { location: false })).some((r) => /You are both in/.test(r)));
    assert.ok(!Rec.explain(me, card("Jaipur, Rajasthan")).some((r) => /You are both in/.test(r)));
});
