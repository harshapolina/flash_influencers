import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fail, ok } from "../utils/http.js";

export const aiRouter = Router();
aiRouter.use(requireAuth);

function heuristicAnalysis(role: "brand" | "creator", context: string) {
  const lower = context.toLowerCase();
  const niche =
    lower.includes("beauty")
      ? "Beauty"
      : lower.includes("travel")
        ? "Travel"
        : lower.includes("fitness")
          ? "Fitness"
          : "Lifestyle";
  if (role === "brand") {
    return {
      provider: "heuristic",
      summary: `Prioritise ${niche.toLowerCase()} creators with strong engagement in your city and a clear UGC brief.`,
      bullets: [
        `Match creators tagged ${niche} with ≥5% engagement`,
        "Use Instant for same-day shoots; Schedule for multi-day campaigns",
        "Keep briefs under 120 words with one primary deliverable",
      ],
      score: 78,
    };
  }
  return {
    provider: "heuristic",
    summary: `Strengthen your ${niche.toLowerCase()} positioning and keep Instant availability on during peak booking hours.`,
    bullets: [
      "Add 1–2 recent portfolio samples in your top niche",
      "Turn on Instant availability when you can shoot today",
      "Reply to brand requests within 15 minutes to lift match score",
    ],
    score: 82,
  };
}

aiRouter.post("/analyze", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        role: z.enum(["brand", "creator"]).optional(),
        context: z.string().max(2000).optional().default(""),
      })
      .parse(req.body);
    const role = body.role || req.user!.role;

    if (config.ai.apiKey) {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.ai.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.ai.model,
          temperature: 0.4,
          messages: [
            {
              role: "system",
              content:
                "You are Orbitly's growth analyst for Indian influencer marketing. Reply with concise JSON: {summary, bullets: string[], score: number}.",
            },
            {
              role: "user",
              content: `Role: ${role}. Context: ${body.context || "general onboarding"}`,
            },
          ],
          response_format: { type: "json_object" },
        }),
      });
      if (!response.ok) {
        const fallback = heuristicAnalysis(role, body.context);
        return ok(res, { ...fallback, note: "AI provider error — used heuristic fallback" });
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content || "{}";
      try {
        const parsed = JSON.parse(raw) as {
          summary?: string;
          bullets?: string[];
          score?: number;
        };
        return ok(res, {
          provider: "openai",
          summary: parsed.summary || "Analysis ready",
          bullets: parsed.bullets || [],
          score: parsed.score ?? 80,
        });
      } catch {
        return ok(res, heuristicAnalysis(role, body.context));
      }
    }

    return ok(res, {
      ...heuristicAnalysis(role, body.context),
      note: "AI_API_KEY not set — deterministic heuristic analysis",
    });
  } catch (error) {
    return fail(res, error);
  }
});
