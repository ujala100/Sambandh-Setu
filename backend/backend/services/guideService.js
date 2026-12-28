/**
 * Bridge to a Setu Guide model service that speaks the setu_ai contract (POST /v1/guide/chat, the
 * payload below, a reply with `reply`, `intent`, `topic` and `safety`). Returns null when the service is
 * not configured or does not answer in time, so the caller can fall back to the built-in responder.
 * callService is the Python service in setu_ai/ (GUIDE_SERVICE_URL); services/guideProviders.js decides
 * which service, if any, is asked.
 */
const callHttp = async (base, key, payload) => {
    if (!base) return null;
    try {
        const res = await fetch(`${base.replace(/\/+$/, "")}/v1/guide/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(key ? { "X-Guide-Key": key } : {}) },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(Number(process.env.GUIDE_TIMEOUT_MS || 12000))
        });
        if (!res.ok) {
            console.warn("Setu Guide service unavailable: status=%s", res.status);
            return null;
        }
        const body = await res.json();
        return body?.data || body;
    } catch (error) {
        console.warn("Setu Guide service unreachable: name=%s", error.name || "Error");
        return null;
    }
};

const callService = (payload) => callHttp(process.env.GUIDE_SERVICE_URL, process.env.GUIDE_SERVICE_KEY, payload);

module.exports = { callService, callHttp };
