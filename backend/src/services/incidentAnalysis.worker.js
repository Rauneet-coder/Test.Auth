import { randomUUID } from "node:crypto";
import config from "../config/config.js";
import SignInEvent from "../models/signInEvent.model.js";
import { analysisTimeoutMs, generateIncidentAnalysis } from "./incidentAnalysis.service.js";

export async function processNextIncident() {
    const now = new Date();
    const leaseId = randomUUID();
    const job = await SignInEvent.findOneAndUpdate({
        expiresAt: { $gt: now },
        $or: [
            { "incident.status": "queued" },
            { "incident.status": "running", "incident.leaseUntil": { $lte: now } }
        ]
    }, {
        $set: {
            "incident.status": "running",
            "incident.leaseUntil": new Date(now.getTime() + analysisTimeoutMs + 30_000),
            "incident.leaseId": leaseId
        }
    }, { sort: { "incident.queuedAt": 1 }, returnDocument: "after" }).lean();

    if (!job) return;

    let analysis;
    try {
        analysis = await generateIncidentAnalysis(job.incident.evidence);
    } catch {
        console.warn("Incident analysis failed");
    }

    // A worker whose lease expired cannot overwrite a newer worker's report.
    await SignInEvent.updateOne({ _id: job._id, "incident.leaseId": leaseId }, {
        $set: analysis
            ? { "incident.status": "complete", "incident.analysis": analysis }
            : { "incident.status": "failed" },
        $unset: { "incident.leaseId": 1, "incident.leaseUntil": 1 }
    });
}

export function startIncidentAnalysisWorker() {
    if (!config.INCIDENT_OLLAMA_MODEL) return;

    const poll = async () => {
        try {
            await processNextIncident();
        } catch {
            console.error("Incident worker could not process the queue");
        } finally {
            setTimeout(poll, 2_000).unref();
        }
    };
    setTimeout(poll, 2_000).unref();
}
