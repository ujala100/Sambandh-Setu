/**
 * Every guide written with the code, synced into the database by services/discovery/pages.js.
 * Static requires, so the files are bundled with the serverless function.
 */
module.exports = [
    ...require("./hubs"),
    ...require("./marriage"),
    ...require("./dating"),
    ...require("./more"),
    ...require("./astrology"),
    ...require("./review"),
    ...require("./relationship-modes"),
    ...require("./professions-tech-research"),
    ...require("./professions-business"),
    ...require("./professions-creative-public"),
    ...require("./career-stages"),
    ...require("./interests-events"),
    ...require("./professions-care-law")
];
