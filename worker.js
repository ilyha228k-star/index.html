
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
    // Build stateless Gemini conversation history
    const buildInteractionInput = (history, currentMessage) => {
      if (!Array.isArray(history)) history = [];

      let remaining = 12000;
      const normalized = [];

      for (const item of history.slice(-10).reverse()) {
        if (!item || !["user", "assistant"].includes(item.role)) continue;
        if (typeof item.text !== "string") continue;

        let text = item.text.trim();
        if (!text || remaining <= 0) continue;

        if (text.length > 3000) {
          text = text.slice(0, 3000) + " [truncated]";
        }

        if (text.length > remaining) {
          text = text.slice(0, Math.max(0, remaining - 12)) + " [truncated]";
        }

        remaining -= text.length;

        normalized.unshift({
          type: item.role === "user" ? "user_input" : "model_output",
          content: [{ type: "text", text }]
        });
      }

      normalized.push({
        type: "user_input",
        content: [{ type: "text", text: currentMessage }]
      });

      return normalized;
    };
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    const url = new URL(request.url);

    // Диагностика доступных Worker bindings и окружения
    if (url.pathname === "/debug" && request.method === "GET") {
      return json({
        build: "nexus-debug-3",
        envNames: Object.keys(env),
        looksLikeCtx: typeof env.waitUntil === "function",
        hasKey: Boolean(env.GEMINI_API_KEY),
        hasOpenRouterKey: Boolean(env.OPENROUTER_API_KEY)
      });
    }
    if (url.pathname === "/health") {
      return json({ status: "healthy" });
    }
    // ===== Streaming: ответ приходит по частям (SSE) =====
    if (url.pathname === "/chat-stream" && request.method === "POST") {
      if (!env.GEMINI_API_KEY) {
        return json({ error: "Gemini API key is missing" }, 500);
      }

      let data;
      try {
        data = await request.json();
      } catch (e) {
        return json({ error: "Invalid JSON" }, 400);
      }

      if (
        typeof data.message !== "string" ||
        !data.message.trim() ||
        data.message.length > 8000
      ) {
        return json({ error: "Invalid message" }, 400);
      }

      const streamLevels = { low: "low", medium: "medium", high: "high" };
      const streamThinking = streamLevels[data.thinking_level] || "medium";

      let upstream;
      try {
        upstream = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": env.GEMINI_API_KEY
            },
            body: JSON.stringify({
              model: "gemini-3.8-flash",
              input: buildInteractionInput(data.history, data.message),
              store: false,
              stream: true,
              generation_config: { thinking_level: streamThinking }
            })
          }
        );
      } catch (e) {
        return json({ error: e.message || "Network error" }, 502);
      }

      if (!upstream.ok || !upstream.body) {
        const errBody = await upstream.json().catch(() => ({}));
        return json({
          error: (errBody.error && errBody.error.message) || "Gemini API error",
          google_status: upstream.status
        }, 502);
      }

      const enc = new TextEncoder();
      const dec = new TextDecoder();
      let reader;

      const stream = new ReadableStream({
        async start(controller) {
          const send = obj =>
            controller.enqueue(enc.encode("data: " + JSON.stringify(obj) + "\n\n"));

          const handleLine = line => {
            if (!line.startsWith("data:")) return;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") return;

            let ev;
            try { ev = JSON.parse(payload); } catch (e) { return; }

            if (
              ev.event_type === "step.delta" &&
              ev.delta &&
              ev.delta.type === "text" &&
              ev.delta.text
            ) {
              send({ t: ev.delta.text });
            } else if (ev.event_type === "error") {
              send({
                error: (ev.error && ev.error.message) || "Gemini stream error"
              });
            }
          };

          try {
            reader = upstream.body.getReader();
            let buf = "";

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;

              buf += dec.decode(value, { stream: true });

              let nl;
              while ((nl = buf.indexOf("\n")) >= 0) {
                const line = buf.slice(0, nl).trim();
                buf = buf.slice(nl + 1);
                handleLine(line);
              }
            }

            buf += dec.decode();

let nl;
while ((nl = buf.indexOf("\n")) >= 0) {
  const line = buf.slice(0, nl).trim();
  buf = buf.slice(nl + 1);
  handleLine(line);
}

if (buf.trim()) handleLine(buf.trim());
            send({ done: true });
          } catch (e) {
            try { send({ error: e.message || "Stream error" }); } catch (_) {}
          }

          try { controller.close(); } catch (_) {}
        },
        cancel() {
          try { if (reader) reader.cancel(); } catch (_) {}
        }
      });

      return new Response(stream, {
        headers: {
          ...cors,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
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
            input: buildInteractionInput(data.history, data.message),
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
