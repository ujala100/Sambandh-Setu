/**
 * Work that runs after the answer is sent (for example giving back a counted use when a request failed,
 * or a scheduled free access extension that is due). Vercel keeps the function alive for promises passed
 * to waitUntil; elsewhere they simply run. Never throws; tests can await settle().
 */
let vercelWaitUntil = null;
try { vercelWaitUntil = require("@vercel/functions").waitUntil; } catch { vercelWaitUntil = null; }

const pending = new Set();

const background = (work) => {
    const promise = Promise.resolve(work).then(() => undefined, (error) => {
        console.error("Background work failed: code=%s", (error && (error.code || error.name)) || "none");
    });
    pending.add(promise);
    promise.finally(() => pending.delete(promise));
    if (vercelWaitUntil && process.env.VERCEL) {
        try { vercelWaitUntil(promise); } catch { /* not inside a request */ }
    }
    return promise;
};

const settle = async () => { while (pending.size) await Promise.allSettled([...pending]); };

module.exports = { background, settle };
