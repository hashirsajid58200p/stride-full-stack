import { useEffect, useRef, useState } from "react";
import { ChatBot } from "aptus-ai-chatbot-widget";

const DEFAULT_APTUS_API_URL = "https://aptus-ai.vercel.app/api/v1";
const VISITOR_ID_KEY = "aptus_visitor_id";
const VISITOR_PROFILE_KEY = "aptus_visitor_profile";

export default function Support() {
  const token = (import.meta.env.VITE_APTUS_TOKEN || "").trim();
  const apiUrl = (import.meta.env.VITE_APTUS_API_URL || DEFAULT_APTUS_API_URL).trim();
  const wrapperRef = useRef(null);

  const [ready, setReady] = useState(() => {
    try {
      return !localStorage.getItem(VISITOR_ID_KEY);
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!token || ready) return;

    const controller = new AbortController();

    const verifyActiveSession = async () => {
      try {
        const visitorId = localStorage.getItem(VISITOR_ID_KEY);
        if (!visitorId) return;

        let username = "Website Visitor";
        let email = "visitor@web.local";
        try {
          const saved = JSON.parse(localStorage.getItem(VISITOR_PROFILE_KEY) || "null");
          if (saved?.name?.trim()) username = saved.name.trim();
          if (saved?.email?.trim()) email = saved.email.trim();
        } catch {
          // Ignore malformed profile cache
        }

        const res = await fetch(`${apiUrl}/session/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-chatbot-token": token },
          body: JSON.stringify({ email, username, phone: "", token, visitorId }),
          signal: controller.signal,
        });

        if (res.ok) {
          const data = await res.json();
          const status = data?.session?.status;
          if (status && status !== "active") {
            localStorage.removeItem(VISITOR_ID_KEY);
          }
        }
      } catch (err) {
        if (err.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) {
          setReady(true);
        }
      }
    };

    verifyActiveSession();
    return () => controller.abort();
  }, [token, apiUrl, ready]);

  useEffect(() => {
    const handleOpenChatbot = () => {
      const container = wrapperRef.current;
      if (!container) return;
      const launcher = container.querySelector("button");
      if (launcher) launcher.click();
    };
    window.addEventListener("stride_open_chatbot", handleOpenChatbot);
    return () => window.removeEventListener("stride_open_chatbot", handleOpenChatbot);
  }, []);

  const handleWidgetClickCapture = (e) => {
    if (e.target.closest?.('button[title="Start Fresh New Chat"]')) {
      try {
        localStorage.removeItem(VISITOR_ID_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  };

  if (!token || !ready) {
    return null;
  }

  return (
    <div ref={wrapperRef} onClickCapture={handleWidgetClickCapture}>
      <ChatBot
        token={token}
        apiUrl={apiUrl}
        wantToShowSuggestions={true}
      />
    </div>
  );
}
