import { Router } from "express";
import { isObjectIdOrHexString } from "mongoose";
import config from "../config/config.js";
import { AppError } from "../errors/AppError.js";
import { authenticate } from "../middlewares/authenticate.js";
import { createRateLimiter } from "../middlewares/rateLimiter.js";
import SignInEvent from "../models/signInEvent.model.js";
import { SIGN_IN_INCIDENT_RULE } from "../services/signInIncidents.service.js";

const incidentsRouter = Router();
const explanationRateLimiter = createRateLimiter({ windowMs: 60_000, limit: 10 });
const listRateLimiter = createRateLimiter({ windowMs: 60_000, limit: 120 });

incidentsRouter.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

incidentsRouter.get("/", listRateLimiter, authenticate, async (req, res) => {
    const events = await SignInEvent.find({
        account: req.user._id,
        incident: { $exists: true },
        expiresAt: { $gt: new Date() }
    }).select("occurredAt incident.evidence incident.status incident.analysis")
        .sort({ occurredAt: -1, _id: -1 }).limit(10).lean();

    res.json({
        rule: SIGN_IN_INCIDENT_RULE,
        analysisEnabled: Boolean(config.INCIDENT_OLLAMA_MODEL),
        incidents: events.map(({ _id, occurredAt, incident }) => ({
            id: _id,
            occurredAt,
            evidence: incident.evidence,
            status: incident.status,
            analysis: incident.analysis
        }))
    });
});

incidentsRouter.post("/:incidentId/analysis", explanationRateLimiter, authenticate, async (req, res) => {
    const { incidentId } = req.params;
    const notFound = new AppError(404, "RESOURCE_NOT_FOUND", "Incident not found");
    if (!isObjectIdOrHexString(incidentId)) throw notFound;

    const now = new Date();
    const filter = {
        _id: incidentId,
        account: req.user._id,
        incident: { $exists: true },
        expiresAt: { $gt: now }
    };

    if (config.INCIDENT_OLLAMA_MODEL) {
        const queued = await SignInEvent.findOneAndUpdate({
            ...filter,
            "incident.status": { $in: ["ready", "failed"] }
        }, {
            $set: { "incident.status": "queued", "incident.queuedAt": now }
        }, { returnDocument: "after" }).select("incident.status").lean();

        if (queued) return res.status(202).json({ status: queued.incident.status });
    }

    const current = await SignInEvent.findOne(filter).select("incident.status").lean();
    if (!current) throw notFound;
    if (!config.INCIDENT_OLLAMA_MODEL) {
        throw new AppError(503, "INCIDENT_ANALYSIS_UNAVAILABLE", "AI reports are disabled. Configure an Ollama model on the server.");
    }

    const { status } = current.incident;
    res.status(status === "queued" || status === "running" ? 202 : 200).json({ status });
});

export default incidentsRouter;
