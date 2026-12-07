import mongoose from "mongoose";

const eventKinds = ["password_rejected", "sign_in_succeeded"];

const evidenceSchema = new mongoose.Schema({
    id: { type: String, required: true },
    kind: { type: String, enum: eventKinds, required: true },
    occurredAt: { type: Date, required: true }
}, { _id: false });

const incidentSchema = new mongoose.Schema({
    evidence: { type: [evidenceSchema], required: true },
    lastFailure: { type: mongoose.Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ["ready", "queued", "running", "complete", "failed"], default: "ready" },
    queuedAt: Date,
    leaseUntil: Date,
    leaseId: String,
    analysis: mongoose.Schema.Types.Mixed
}, { _id: false });

const signInEventSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, required: true },
    kind: { type: String, enum: eventKinds, required: true },
    occurredAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    incident: { type: incidentSchema, default: undefined }
});

signInEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
signInEventSchema.index({ account: 1, occurredAt: -1, _id: -1 });
signInEventSchema.index({ "incident.lastFailure": 1 }, {
    unique: true,
    partialFilterExpression: { "incident.lastFailure": { $exists: true } }
});
signInEventSchema.index({ "incident.status": 1, "incident.queuedAt": 1 }, {
    partialFilterExpression: { "incident.status": { $exists: true } }
});

export default mongoose.model("SignInEvent", signInEventSchema);
