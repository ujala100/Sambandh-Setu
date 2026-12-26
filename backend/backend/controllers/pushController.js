/**
 * Push notifications on the member's devices (services/push.js). Signed in, except the service
 * worker's resubscribe call, which proves the old subscription instead (it has no session).
 * Free for everyone: notifications are part of safety and account management.
 */
const Push = require("../services/push");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const endpointOf = (body) => (typeof body?.endpoint === "string" && body.endpoint.length <= 1024 ? body.endpoint : null);

/** POST /push/state { endpoint? }: whether push is available, the public key, the member's devices and this device. */
const state = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Push.state(req.user, endpointOf(req.body)));
};

/** POST /push/subscriptions { subscription }: turns push on for this device. */
const subscribe = async (req, res) => {
    const sub = req.body?.subscription;
    if (!sub || typeof sub !== "object") throw ApiError.badRequest("Missing the push subscription", [{ field: "subscription" }]);
    H.ok(res, await Push.subscribe(req.user, sub, req.get("user-agent")), 201);
};

/** DELETE /push/subscriptions { endpoint }: turns push off for this device. */
const unsubscribe = async (req, res) => {
    const endpoint = endpointOf(req.body);
    if (!endpoint) throw ApiError.badRequest("Missing the device's push address", [{ field: "endpoint" }]);
    await Push.unsubscribe(req.user.id, { endpoint });
    H.ok(res, await Push.state(req.user, null));
};

/** DELETE /push/devices/:id: turns push off for one of the member's devices (Settings lists them). */
const removeDevice = async (req, res) => {
    if (!(await Push.unsubscribe(req.user.id, { id: H.id(req.params.id, "id") }))) throw ApiError.notFound("That device does not get push notifications any more");
    H.ok(res, await Push.state(req.user, endpointOf(req.body)));
};

/** POST /push/test { endpoint }: a test notification to this device. */
const test = async (req, res) => {
    H.ok(res, await Push.sendTest(req.user, endpointOf(req.body)));
};

/** POST /push/resubscribe { oldEndpoint, oldAuth, subscription }: the browser replaced a subscription. */
const resubscribe = async (req, res) => {
    await Push.resubscribe(req.body || {});
    // The same answer whether or not a subscription matched.
    H.ok(res, { received: true });
};

module.exports = { state, subscribe, unsubscribe, removeDevice, test, resubscribe };
