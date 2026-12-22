export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "Missing GEMINI_API_KEY in Vercel Environment Variables."
    });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

    const query = (body.query || body.prompt || "").toString().trim();
    const exclude = Array.isArray(body.exclude) ? body.exclude : [];

    if (!query) {
      return res.status(400).json({ error: "Missing career search query." });
    }

    const systemInstruction = [
      "You are the GuideMe Creative Indian Career Counselor for high-school and college students.",
      "Return ONLY valid JSON with a top-level 'careers' array of 10 distinct, creative, realistic career paths.",
      "Each item must be an object with: title, tagline, whyItFits, keySkills (array of 3-4 short strings), nextSteps (array of 2-3 short strings including Indian exams/degrees/portfolios where relevant)."
    ].join(" ");

    const userPrompt = [
      `Student interest / query: ${query}`,
      exclude.length ? `Do NOT repeat these titles: ${exclude.join(", ")}` : ""
    ]
      .filter(Boolean)
      .join("\n");

    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }]
          }
        ],
        generationConfig: {
          temperature: 0.85,
          responseMimeType: "application/json"
        }
      })
    });

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      return res.status(geminiRes.status).json({
        error: data?.error?.message || "Gemini API request failed."
      });
    }

    const rawText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return res.status(502).json({
        error: "Gemini returned non-JSON output.",
        raw: rawText
      });
    }

    const careers = Array.isArray(parsed?.careers)
      ? parsed.careers
      : Array.isArray(parsed)
        ? parsed
        : [];

    if (!careers.length) {
      return res.status(502).json({ error: "No careers returned by model." });
    }

    return res.status(200).json({ careers, model });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Unexpected server error in /api/career-ai."
    });
  }
}
