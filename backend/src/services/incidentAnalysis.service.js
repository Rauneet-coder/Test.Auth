import { z } from "zod";
import config from "../config/config.js";

const analysisSchema = z.strictObject({
    observation: z.strictObject({
        text: z.string().trim().min(1).max(400),
        evidenceIds: z.array(z.string()).min(2).max(4)
    }),
    uncertainty: z.string().trim().min(1).max(250),
    checks: z.array(z.enum(["confirm_sign_in", "review_active_sessions", "review_nearby_activity"])).min(1).max(3)
});

const outputFormat = z.toJSONSchema(analysisSchema);
export const analysisTimeoutMs = 90_000;

export async function generateIncidentAnalysis(evidence) {
    const events = evidence.map(({ id, kind, occurredAt }) => ({ id, kind, occurredAt }));
    const response = await fetch(new URL("/api/chat", config.INCIDENT_OLLAMA_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(analysisTimeoutMs),
        body: JSON.stringify({
            model: config.INCIDENT_OLLAMA_MODEL,
            messages: [
                {
                    role: "system",
                    content: [
                        "Explain the sign-in sequence in the provided evidence. List every provided event ID exactly once in evidenceIds.",
                        "The recorded events alone cannot establish who signed in or whether the account was compromised.",
                        "Describe that uncertainty and choose relevant follow-up checks from the schema.",
                        "Use only the facts in the evidence. Return JSON matching this schema:",
                        JSON.stringify(outputFormat)
                    ].join("\n")
                },
                { role: "user", content: JSON.stringify(events) }
            ],
            stream: false,
            format: outputFormat,
            options: { temperature: 0, num_predict: 768 }
        })
    });

    if (!response.ok) throw new Error("The model request failed");
    const { message } = await response.json();
    const analysis = analysisSchema.parse(JSON.parse(message.content));
    const citedIds = new Set(analysis.observation.evidenceIds);
    if (citedIds.size !== events.length || events.some(event => !citedIds.has(event.id))) {
        throw new Error("The report did not cite every event in the incident");
    }
    analysis.observation.evidenceIds = events.map(event => event.id);
    analysis.checks = [...new Set(analysis.checks)];
    return { ...analysis, model: config.INCIDENT_OLLAMA_MODEL };
}
