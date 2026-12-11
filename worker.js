
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "https://ilyha228k-star.github.io",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { ...cors, "Content-Type": "application/json" }
      });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    const url = new URL(request.url);

    // Диагностика доступных Worker bindings и окружения
if (url.pathname === "/debug" && request.method === "GET") {
  return json({
    build: "nexus-debug-2",
    envNames: Object.keys(env),
    looksLikeCtx: typeof env.waitUntil === "function",
    hasKey: Boolean(env.GEMINI_API_KEY)
  });
}

    if (url.pathname === "/health") {
      return json({ status: "healthy" });
    }

    if (url.pathname !== "/chat" || request.method !== "POST") {
      return json({ error: "Not found" }, 404);
    }

    if (!env.GEMINI_API_KEY) {
      return json({ error: "Gemini API key is missing" }, 500);
    }

    try {
      const data = await request.json();

      if (
        typeof data.message !== "string" ||
        !data.message.trim() ||
        data.message.length > 8000
      ) {
        return json({ error: "Invalid message" }, 400);
      }

      const levels = {
        low: "low",
        medium: "medium",
        high: "high"
      };

      const thinkingLevel =
        levels[data.thinking_level] || "medium";

      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            model: "gemini-3.8-flash",
            input: data.message,
            store: false,
            generation_config: {
              thinking_level: thinkingLevel
            }
          })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        return json({
          error: result.error?.message || "Gemini API error",
          google_status: response.status
        }, 502);
      }

      const reply = (result.steps || [])
        .filter(step => step.type === "model_output")
        .flatMap(step => step.content || [])
        .filter(item => item.type === "text")
        .map(item => item.text || "")
        .join("");

      if (!reply) {
        return json({
          error: "Gemini returned an empty response"
        }, 502);
      }

      return json({
        success: true,
        model: result.model,
        reply
      });

    } catch (error) {
      return json({
        error: error.message || "Internal server error"
      }, 500);
    }
  }
};
