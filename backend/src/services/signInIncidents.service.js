import { Types } from "mongoose";
import SignInEvent from "../models/signInEvent.model.js";

export const SIGN_IN_INCIDENT_RULE = {
    failureThreshold: 3,
    windowMinutes: 10
};

const retentionMs = 7 * 24 * 60 * 60 * 1000;

export async function recordSignInEvent(account, kind) {
    const occurredAt = new Date();
    const event = {
        _id: new Types.ObjectId(),
        account,
        kind,
        occurredAt,
        expiresAt: new Date(occurredAt.getTime() + retentionMs)
    };

    try {
        if (kind === "sign_in_succeeded") {
            const { failureThreshold, windowMinutes } = SIGN_IN_INCIDENT_RULE;
            const previous = await SignInEvent.find({
                account,
                occurredAt: { $gte: new Date(occurredAt.getTime() - windowMinutes * 60_000) },
                $or: [
                    { occurredAt: { $lt: occurredAt } },
                    { occurredAt, _id: { $lt: event._id } }
                ]
            }).select("kind occurredAt").sort({ occurredAt: -1, _id: -1 }).limit(failureThreshold).lean();

            if (previous.length === failureThreshold && previous.every(item => item.kind === "password_rejected")) {
                const lastFailure = previous[0]._id;
                const evidence = [...previous.reverse(), event].map((item, index) => ({
                    id: `E${index + 1}`,
                    kind: item.kind,
                    occurredAt: item.occurredAt
                }));
                event.incident = { evidence, lastFailure };
            }
        }
        try {
            await SignInEvent.create(event);
        } catch (error) {
            if (error.code !== 11000 || !error.keyPattern?.["incident.lastFailure"]) throw error;
            // A concurrent sign-in already opened an incident for this sequence.
            delete event.incident;
            await SignInEvent.create(event);
        }
    } catch {
        console.error("Could not record sign-in telemetry");
    }
}
