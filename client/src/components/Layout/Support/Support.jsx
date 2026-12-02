import { useEffect, useRef, useState } from "react";
import { getApiUrl } from "../../../utils/apiConfig";

const VISITOR_ID_KEY = "aptus_visitor_id";
const VISITOR_PROFILE_KEY = "aptus_visitor_profile";

export default function Support({ visible = true }) {
  const [proxyApiUrl, setProxyApiUrl] = useState(null);
  const [ChatBotComponent, setChatBotComponent] = useState(null);
  const [ready, setReady] = useState(false);
  const wrapperRef = useRef(null);
  const visibleRef = useRef(visible);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    let cancelled = false;

    const bootstrapSession = async () => {
      try {
        const sessionRes = await fetch(getApiUrl("/api/support/session"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (!sessionRes.ok) return;

        const sessionData = await sessionRes.json();
        if (!sessionData?.enabled || !sessionData?.proxyPath) return;

        const resolvedApiUrl = getApiUrl(sessionData.proxyPath);
        const widgetMod = await import("aptus-ai-chatbot-widget");
        if (cancelled) return;

        setProxyApiUrl(resolvedApiUrl);
        setChatBotComponent(() => widgetMod.ChatBot);

        const visitorId = localStorage.getItem(VISITOR_ID_KEY);
        if (visitorId) {
          let username = "Website Visitor";
          let email = "visitor@web.local";
          try {
            const saved = JSON.parse(localStorage.getItem(VISITOR_PROFILE_KEY) || "null");
            if (saved?.name?.trim()) username = saved.name.trim();
            if (saved?.email?.trim()) email = saved.email.trim();
          } catch {
            // Ignore malformed profile cache
          }

          const res = await fetch(`${resolvedApiUrl}/session/create`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, username, phone: "", token: "proxy", visitorId }),
          });

          if (res.ok) {
            const data = await res.json();
            const status = data?.session?.status;
            if (status && status !== "active") {
              localStorage.removeItem(VISITOR_ID_KEY);
            }
          }
        }
      } catch {
        // Ignore initialization errors so page remains responsive
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    };

    bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleOpenChatbot = () => {
      if (!visibleRef.current) return;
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

  if (!proxyApiUrl || !ChatBotComponent || !ready) {
    return null;
  }

  return (
    <div
      ref={wrapperRef}
      onClickCapture={handleWidgetClickCapture}
      style={visible ? undefined : { display: "none" }}
      aria-hidden={!visible}
    >
      <ChatBotComponent
        token="proxy"
        apiUrl={proxyApiUrl}
        wantToShowSuggestions={true}
      />
    </div>
  );
}
