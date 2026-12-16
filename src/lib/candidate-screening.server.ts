export type ScreeningResult = {
  score: number;
  shortlisted: boolean;
  reason: string;
  mode: "ai" | "local";
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "your",
  "have",
  "will",
  "are",
  "our",
  "you",
  "into",
  "more",
  "than",
  "about",
  "role",
  "position",
  "team",
  "work",
  "experience",
  "years",
]);

function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9+#./-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return [...new Set(words)];
}

/** Extract readable ASCII text snippets from a PDF/binary buffer for local keyword matching. */
export function extractReadableResumeText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const matches = raw.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:+#/@()-]{4,}/g) ?? [];
  return matches.slice(0, 600).join(" ").slice(0, 12000);
}

function localScoreCandidate(params: {
  jobTitle: string;
  jobCategory: string;
  jobDescription: string;
  coverNote: string;
  resumeFilename: string;
  resumeText?: string;
}): ScreeningResult {
  const jobKeywords = extractKeywords(
    `${params.jobTitle} ${params.jobCategory} ${params.jobDescription}`,
  );
  const candidateText =
    `${params.coverNote} ${params.resumeFilename} ${params.resumeText ?? ""}`.toLowerCase();
  const matched = jobKeywords.filter((kw) => candidateText.includes(kw));

  const coverage = jobKeywords.length > 0 ? matched.length / Math.min(jobKeywords.length, 14) : 0;
  let score = Math.round(Math.min(1, coverage) * 75);

  const yearsMatch = candidateText.match(/(\d+)\s*\+?\s*(?:years?|yrs?)/i);
  const years = yearsMatch ? Number(yearsMatch[1]) : 0;
  if (years >= 5) score += 15;
  else if (years >= 2) score += 10;
  else if (params.coverNote.trim().length >= 80) score += 8;

  if (/senior|lead|architect|dba|engineer|cloud|sql|postgres|aws|azure/i.test(candidateText)) {
    score += 10;
  }

  score = Math.max(15, Math.min(98, score));
  const shortlisted = score >= 65;
  const topMatched = matched.slice(0, 5).join(", ");
  const reason = shortlisted
    ? `Strong match (${score}%): aligns with ${params.jobTitle}${topMatched ? ` on ${topMatched}` : ""}${years ? ` (${years}+ yrs exp)` : ""}.`
    : `Partial match (${score}%): ${matched.length > 0 ? `matched ${topMatched}` : "limited overlap with role keywords"}; manual review recommended.`;

  return { score, shortlisted, reason, mode: "local" };
}

/**
 * Screen a candidate's application against a job posting using Gemini/OpenAI if configured,
 * falling back to deterministic keyword & experience scoring when no API key is set.
 */
export async function screenCandidateApplication(params: {
  jobTitle: string;
  jobCategory: string;
  jobDescription: string;
  candidateName: string;
  coverNote: string;
  resumeFilename: string;
  resumeText?: string;
}): Promise<ScreeningResult> {
  const localFallback = localScoreCandidate(params);
  const geminiKey = process.env["GEMINI_API_KEY"]?.trim();
  const openaiKey = process.env["OPENAI_API_KEY"]?.trim();

  if (!geminiKey && !openaiKey) {
    return localFallback;
  }

  const prompt = [
    `Evaluate this candidate for the role "${params.jobTitle}" (${params.jobCategory}).`,
    `Job Description: ${params.jobDescription}`,
    `Candidate: ${params.candidateName}`,
    `Resume File: ${params.resumeFilename}`,
    `Cover Note: ${params.coverNote}`,
    params.resumeText ? `Resume Excerpt: ${params.resumeText.slice(0, 3000)}` : "",
    `Return ONLY valid JSON: {"score": <0-100 integer>, "shortlisted": <boolean, true if score >= 65>, "reason": "<one concise sentence explaining experience fit>"}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    let rawText = "";
    if (geminiKey) {
      const model = process.env["GEMINI_MODEL"]?.trim() || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 200 },
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }
    } else if (openaiKey) {
      const model = process.env["OPENAI_MODEL"]?.trim() || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          max_tokens: 200,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        rawText = json.choices?.[0]?.message?.content ?? "";
      }
    }

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        score?: number;
        shortlisted?: boolean;
        reason?: string;
      };
      if (typeof parsed.score === "number" && typeof parsed.reason === "string") {
        const score = Math.max(0, Math.min(100, Math.round(parsed.score)));
        return {
          score,
          shortlisted: typeof parsed.shortlisted === "boolean" ? parsed.shortlisted : score >= 65,
          reason: parsed.reason.trim(),
          mode: "ai",
        };
      }
    }
  } catch {
    // Fall back to local scoring if LLM request fails
  }

  return localFallback;
}
