import { afterEach, describe, expect, it, vi } from "vitest";
import { generateIncidentAnalysis } from "../../src/services/incidentAnalysis.service.js";

describe("Incident explanation validation", () => {
    const evidence = ["password_rejected", "password_rejected", "password_rejected", "sign_in_succeeded"]
        .map((kind, index) => ({ id: `E${index + 1}`, kind, occurredAt: new Date(Date.UTC(2026, 0, 1, 0, index)) }));

    const observation = "Three rejected passwords preceded a successful sign-in.";
    const validIds = ["E1", "E2", "E3", "E4"];

    function stubReport(evidenceIds, checks = ["confirm_sign_in"]) {
        const content = JSON.stringify({
            observation: { text: observation, evidenceIds },
            uncertainty: "Who signed in remains unknown.",
            checks
        });
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: { content } })));
    }

    afterEach(() => vi.unstubAllGlobals());

    it("normalizes complete citations into timeline order", async () => {
        stubReport([...validIds].reverse());
        const analysis = await generateIncidentAnalysis(evidence);
        expect(analysis.observation).toEqual({ text: observation, evidenceIds: validIds });
    });

    it.each([
        ["missing event", ["E1", "E2", "E4"]],
        ["invented event", ["E1", "E2", "E3", "E9"]],
        ["duplicate event", ["E1", "E2", "E3", "E3"]]
    ])("rejects a report with a %s", async (_scenario, ids) => {
        stubReport(ids);
        await expect(generateIncidentAnalysis(evidence)).rejects.toThrow("The report did not cite every event");
    });

    it("rejects a report outside the allowed follow-up checks", async () => {
        stubReport(validIds, ["revoke_session"]);
        await expect(generateIncidentAnalysis(evidence)).rejects.toThrow();
    });

    it("rejects an unsuccessful provider response", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
        await expect(generateIncidentAnalysis(evidence)).rejects.toThrow("The model request failed");
    });
});
