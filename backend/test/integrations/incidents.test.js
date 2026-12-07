import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import app from "../../src/app.js";
import config from "../../src/config/config.js";
import SignInEvent from "../../src/models/signInEvent.model.js";
import User from "../../src/models/user.model.js";
import { processNextIncident } from "../../src/services/incidentAnalysis.worker.js";

describe("Sign-in incident investigation", () => {
    const ownerEmail = "incidents.owner@example.com";
    const otherEmail = "incidents.other@example.com";
    const password = "ValidPassword123!";
    const originalModel = config.INCIDENT_OLLAMA_MODEL;
    let ownerId;

    const login = (email, candidate = password) => request(app).post("/api/auth/login").send({ email, password: candidate });
    const list = token => request(app).get("/api/incidents").auth(token, { type: "bearer" });
    const explain = (token, id) => request(app).post(`/api/incidents/${id}/analysis`).auth(token, { type: "bearer" });

    const report = {
        observation: {
            text: "Three passwords were rejected before a successful sign-in.",
            evidenceIds: ["E1", "E2", "E3", "E4"]
        },
        uncertainty: "The record does not identify who signed in.",
        checks: ["confirm_sign_in"]
    };

    function modelResponse(analysis) {
        return Response.json({ message: { content: JSON.stringify(analysis) } });
    }

    async function triggerIncident() {
        for (let attempt = 0; attempt < 3; attempt++) {
            await login(ownerEmail, "WrongPassword456!").expect(400);
        }
        const { body: { accessToken } } = await login(ownerEmail).expect(200);
        const { body: { incidents: [incident] } } = await list(accessToken).expect(200);
        return { accessToken, incident };
    }

    async function seedEvents(kinds, minutesAgo) {
        const start = Date.now() - minutesAgo * 60_000;
        await SignInEvent.insertMany(kinds.map((kind, index) => ({
            account: ownerId,
            kind,
            occurredAt: new Date(start + index),
            expiresAt: new Date(start + 7 * 24 * 60 * 60 * 1000)
        })));
    }

    beforeAll(async () => {
        await SignInEvent.init();
        const hashed = await bcrypt.hash(password, 4);
        const [owner] = await User.create([
            { username: "incidentowner", email: ownerEmail, password: hashed, verified: true },
            { username: "incidentother", email: otherEmail, password: hashed, verified: true }
        ]);
        ownerId = owner._id;
    });

    beforeEach(async () => {
        await SignInEvent.deleteMany({});
        config.INCIDENT_OLLAMA_MODEL = "test-model";
    });

    afterEach(() => {
        config.INCIDENT_OLLAMA_MODEL = originalModel;
        vi.unstubAllGlobals();
    });

    it.each([
        { scenario: "ordinary password typo", kinds: ["password_rejected"], minutesAgo: 1, expected: 0 },
        { scenario: "older failure burst", kinds: Array(3).fill("password_rejected"), minutesAgo: 11, expected: 0 },
        { scenario: "successful sign-in separated the failures", kinds: ["password_rejected", "sign_in_succeeded", "password_rejected", "password_rejected"], minutesAgo: 1, expected: 0 },
        { scenario: "three recent consecutive failures", kinds: Array(3).fill("password_rejected"), minutesAgo: 1, expected: 1 }
    ])("classifies $scenario", async ({ kinds, minutesAgo, expected }) => {
        await seedEvents(kinds, minutesAgo);
        const { body: { accessToken } } = await login(ownerEmail).expect(200);
        const { body } = await list(accessToken).expect(200);
        expect(body.incidents).toHaveLength(expected);
    });

    it("keeps the timeline account-scoped and available without a model", async () => {
        config.INCIDENT_OLLAMA_MODEL = "";
        const { accessToken, incident } = await triggerIncident();
        const { body: mine, headers } = await list(accessToken).expect(200);
        expect(headers["cache-control"]).toBe("no-store");
        expect(mine.analysisEnabled).toBe(false);
        expect(mine.incidents).toEqual([{
            id: incident.id,
            occurredAt: expect.any(String),
            status: "ready",
            evidence: ["password_rejected", "password_rejected", "password_rejected", "sign_in_succeeded"]
                .map((kind, index) => ({ id: `E${index + 1}`, kind, occurredAt: expect.any(String) }))
        }]);
        await explain(accessToken, incident.id).expect(503);
        await request(app).get("/api/incidents").expect(401);
        await request(app).post(`/api/incidents/${incident.id}/analysis`).expect(401);

        const { body: { accessToken: otherToken } } = await login(otherEmail).expect(200);
        const { body } = await list(otherToken).expect(200);
        expect(body.incidents).toEqual([]);
        await explain(otherToken, incident.id).expect(404);
    });

    it("uses one report job for concurrent requests and sends only the evidence", async () => {
        const { accessToken, incident } = await triggerIncident();
        const fetchMock = vi.fn().mockImplementation(() => modelResponse(report));
        vi.stubGlobal("fetch", fetchMock);

        await Promise.all([explain(accessToken, incident.id).expect(202), explain(accessToken, incident.id).expect(202)]);
        await Promise.all([processNextIncident(), processNextIncident()]);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url.pathname).toBe("/api/chat");
        const input = JSON.parse(options.body);
        expect(input.model).toBe("test-model");
        expect(JSON.parse(input.messages.find(message => message.role === "user").content)).toEqual(incident.evidence);
        expect(options.body).not.toContain(ownerEmail);
        expect(options.body).not.toContain(String(ownerId));
        expect(options.body).not.toContain(accessToken);

        const completed = await list(accessToken).expect(200);
        expect(completed.body.incidents[0]).toMatchObject({
            status: "complete",
            analysis: { ...report, model: "test-model" }
        });
        await explain(accessToken, incident.id).expect(200, { status: "complete" });
    });

    it("rejects unknown citations and supports retry after a failed report", async () => {
        const { accessToken, incident } = await triggerIncident();
        const invalidReport = { ...report, observation: { ...report.observation, evidenceIds: ["E1", "E2", "E3", "E99"] } };
        const fetchMock = vi.fn()
            .mockImplementationOnce(() => modelResponse(invalidReport))
            .mockImplementationOnce(() => modelResponse(report));
        vi.stubGlobal("fetch", fetchMock);

        await explain(accessToken, incident.id).expect(202);
        await processNextIncident();
        const failed = await list(accessToken).expect(200);
        expect(failed.body.incidents[0].status).toBe("failed");
        expect(failed.body.incidents[0]).not.toHaveProperty("analysis");

        await explain(accessToken, incident.id).expect(202);
        await processNextIncident();
        const completed = await list(accessToken).expect(200);
        expect(completed.body.incidents[0].status).toBe("complete");
    });

    it("recovers a job after a worker lease expires", async () => {
        const { accessToken, incident } = await triggerIncident();
        const fetchMock = vi.fn().mockImplementation(() => modelResponse(report));
        vi.stubGlobal("fetch", fetchMock);

        await explain(accessToken, incident.id).expect(202);
        await SignInEvent.updateOne({ _id: incident.id }, { $set: {
            "incident.status": "running",
            "incident.leaseId": "previous-worker",
            "incident.leaseUntil": new Date(Date.now() - 1000)
        } });
        await processNextIncident();
        const completed = await list(accessToken).expect(200);
        expect(completed.body.incidents[0].status).toBe("complete");
        expect(fetchMock).toHaveBeenCalledOnce();
    });
});
