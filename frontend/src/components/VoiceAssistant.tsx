import { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, Mic, MicOff, RotateCcw, Send, Volume2, VolumeX, Wrench, XCircle } from "lucide-react";
import { api } from "../api";
import { Renderer } from "@openuidev/react-lang";
import { library } from "../lib/openui";
import type { AgentChatResponse, PendingOrderDraft, PendingPaymentDraft } from "../types";

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: { results: ArrayLike<BrowserSpeechRecognitionResult> }) => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceAssistantProps {
  onOrderUpdated: () => Promise<void>;
  compact?: boolean;
}

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: AgentChatResponse;
}

const LANGUAGES = [
  { code: "te-IN", label: "తెలుగు" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "en-IN", label: "English" },
];

const UI_STRINGS: Record<
  string,
  {
    title: string;
    subtitle: string;
    welcome: string;
    switched: string;
    speak: string;
    stop: string;
    listening: string;
    hearing: string;
    thinking: string;
    placeholder: string;
    confirmOrder: string;
    confirmPayment: string;
    confirm: string;
    cancel: string;
    quickPrompts: string[];
  }
> = {
  "en-IN": {
    title: "Voice Assistant",
    subtitle: "Speak or type in Telugu, Hindi, or English. The orchestrator routes to Order, Inventory, or Payment agents.",
    welcome: "Namaste! Speak or type in Telugu, Hindi, or English. I will route to Order, Inventory, or Payment agents and confirm before saving.",
    switched: "Language switched to English. How can I help you?",
    speak: "Speak",
    stop: "Stop",
    listening: "Listening… speak now",
    hearing: "Hearing",
    thinking: "Thinking…",
    placeholder: "Speak or type command…",
    confirmOrder: "CONFIRM ORDER",
    confirmPayment: "CONFIRM PAYMENT",
    confirm: "Confirm",
    cancel: "Cancel",
    quickPrompts: [
      "Ramesh ki 2 rice bags order cheyyi",
      "Ramesh paid 500 cash",
      "How many rice bags are available?",
      "Check low stock alerts",
    ],
  },
  "te-IN": {
    title: "వాయిస్ అసిస్టెంట్",
    subtitle: "తెలుగు, హిందీ లేదా ఇంగ్లీష్‌లో మాట్లాడండి లేదా టైప్ చేయండి.",
    welcome: "నమస్తే! తెలుగులో మాట్లాడండి లేదా టైప్ చేయండి (ఉదా: “రమేష్ కి 2 రైస్ బ్యాగ్స్ ఆర్డర్ చెయ్యి” లేదా “రమేష్ 500 క్యాష్ కట్టాడు”). సేవ్ చేసే ముందు నేను నిర్ధారణ అడుగుతాను.",
    switched: "భాష తెలుగులోకి మార్చబడింది. ఇప్పుడు మీరు తెలుగులో మాట్లాడవచ్చు లేదా టైప్ చేయవచ్చు.",
    speak: "మాట్లాడండి",
    stop: "ఆపండి",
    listening: "వింటున్నాను… ఇప్పుడు మాట్లాడండి",
    hearing: "వినిపిస్తోంది",
    thinking: "ఆలోచిస్తున్నాను…",
    placeholder: "తెలుగులో టైప్ చేయండి లేదా మాట్లాడండి…",
    confirmOrder: "ఆర్డర్ నిర్ధారించండి",
    confirmPayment: "పేమెంట్ నిర్ధారించండి",
    confirm: "నిర్ధారించు",
    cancel: "రద్దు",
    quickPrompts: [
      "రమేష్ కి 2 రైస్ బ్యాగ్స్ ఆర్డర్ చెయ్యి",
      "రమేష్ 500 క్యాష్ కట్టాడు",
      "రైస్ బ్యాగ్స్ ఎన్ని ఉన్నాయి?",
      "లో స్టాక్ అలర్ట్స్ చూపించు",
    ],
  },
  "hi-IN": {
    title: "वॉइस असिस्टेंट",
    subtitle: "तेलुगु, हिंदी या अंग्रेज़ी में बोलें या टाइप करें।",
    welcome: "नमस्ते! हिंदी में बोलें या टाइप करें (जैसे: “रमेश को 2 राइस बैग ऑर्डर करो” या “रमेश ने 500 कैश दिए”)। सेव करने से पहले मैं आपसे पुष्टि करूँगा।",
    switched: "भाषा हिंदी में बदल दी गई है। अब आप हिंदी में बोल सकते हैं या टाइप कर सकते हैं।",
    speak: "बोलें",
    stop: "रोकें",
    listening: "सुन रहा हूँ… अब बोलें",
    hearing: "सुनाई दे रहा है",
    thinking: "सोच रहा हूँ…",
    placeholder: "हिंदी में टाइप करें या बोलें…",
    confirmOrder: "ऑर्डर की पुष्टि करें",
    confirmPayment: "भुगतान की पुष्टि करें",
    confirm: "पुष्टि करें",
    cancel: "रद्द करें",
    quickPrompts: [
      "रमेश को 2 राइस बैग ऑर्डर करो",
      "रमेश ने 500 कैश दिए",
      "चावल के कितने बैग हैं?",
      "कम स्टॉक अलर्ट दिखाओ",
    ],
  },
};

const money = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(v || 0);

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:openui(?:-lang)?|txt|text)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  return match ? match[1].trim() : trimmed;
}

function getOpenUIProgram(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = stripCodeFences(raw);
  return /^root\s*=/m.test(cleaned) ? cleaned : null;
}

function extractSpeechText(raw: string): string {
  const program = getOpenUIProgram(raw);
  if (!program) return raw;
  const parts: string[] = [];
  const regex = /(?:TextContent|CardHeader|Callout)\(([^)\n]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(program)) !== null) {
    const strMatches = m[1].match(/"((?:\\.|[^"\\])*)"/g) ?? [];
    for (const quoted of strMatches) {
      try {
        const val = JSON.parse(quoted) as string;
        if (!["info", "warning", "error", "success", "neutral", "small", "default", "large", "small-heavy", "large-heavy"].includes(val)) {
          parts.push(val);
        }
      } catch {
        // Ignore malformed string literal
      }
    }
  }
  return parts.length > 0 ? parts.join(". ") : "";
}

export function VoiceAssistant({ onOrderUpdated, compact = false }: VoiceAssistantProps) {
  const [language, setLanguage] = useState("en-IN");
  const ui = UI_STRINGS[language] ?? UI_STRINGS["en-IN"];
  const [input, setInput] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState(() => `vf-${crypto.randomUUID().slice(0, 8)}`);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "assistant",
      text: UI_STRINGS["en-IN"].welcome,
    },
  ]);
  const [pendingOrder, setPendingOrder] = useState<PendingOrderDraft | null>(null);
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentDraft | null>(null);
  const [payAmountEdit, setPayAmountEdit] = useState("");
  const [payMethodEdit, setPayMethodEdit] = useState<"cash" | "upi" | "bank">("cash");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);

  const speechSupported =
    typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, pendingOrder, pendingPayment]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const speakText = (text: string, lang: string) => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    window.speechSynthesis.speak(utterance);
  };

  const handleLanguageChange = (newLang: string) => {
    setLanguage(newLang);
    const nextUi = UI_STRINGS[newLang] ?? UI_STRINGS["en-IN"];
    setTurns((prev) => {
      if (prev.length === 1 && prev[0].id === "welcome") {
        return [{ id: "welcome", role: "assistant", text: nextUi.welcome }];
      }
      return [...prev, { id: crypto.randomUUID(), role: "assistant", text: nextUi.switched }];
    });
    speakText(nextUi.switched, newLang);
  };

  const resetChat = () => {
    setSessionId(`vf-${crypto.randomUUID().slice(0, 8)}`);
    setPendingOrder(null);
    setPendingPayment(null);
    setStatusMsg(null);
    setTurns([
      {
        id: "welcome",
        role: "assistant",
        text: ui.welcome,
      },
    ]);
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    setInput("");
    setLiveTranscript("");
    setStatusMsg(null);
    setTurns((prev) => [...prev, { id: crypto.randomUUID(), role: "user", text: trimmed }]);
    setLoading(true);
    try {
      const res = await api.agentChat({ message: trimmed, language, session_id: sessionId });
      setTurns((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", text: res.reply, response: res },
      ]);
      if (res.pending_order) {
        setPendingOrder(res.pending_order);
        setPendingPayment(null);
      }
      if (res.pending_payment) {
        setPendingPayment(res.pending_payment);
        setPayAmountEdit(String(res.pending_payment.amount));
        setPayMethodEdit(res.pending_payment.method);
        setPendingOrder(null);
      }
      speakText(res.speech_text || extractSpeechText(res.reply), language);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Agent request failed";
      setTurns((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", text: `Error: ${msg}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SR =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;
    if (!SR) return;

    setStatusMsg(null);
    setLiveTranscript("");
    const rec = new SR();
    rec.lang = language;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onstart = () => setListening(true);
    rec.onend = () => {
      setListening(false);
      setLiveTranscript("");
    };
    rec.onerror = (e) => {
      setListening(false);
      setLiveTranscript("");
      const hint =
        e.error === "not-allowed"
          ? "Microphone permission denied. Allow mic access or type below."
          : e.error === "no-speech"
          ? "No speech detected. Speak closer to the mic or type below."
          : `Voice error (${e.error}). Type your command below.`;
      setStatusMsg(hint);
    };
    rec.onresult = (e) => {
      let combined = "";
      let isFinal = false;
      for (let i = 0; i < e.results.length; i++) {
        combined += e.results[i][0].transcript;
        if (e.results[i].isFinal) isFinal = true;
      }
      setLiveTranscript(combined);
      if (isFinal && combined.trim()) {
        void sendMessage(combined.trim());
      }
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const handleConfirmOrder = async () => {
    if (!pendingOrder) return;
    setConfirmBusy(true);
    try {
      const res = await api.confirmOrder(pendingOrder.order_id);
      const msg = `Order ${res.order_id} confirmed! Remaining stock: ${res.remaining_stock}.`;
      setStatusMsg(msg);
      setPendingOrder(null);
      speakText(msg, language);
      await onOrderUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!pendingOrder) return;
    setConfirmBusy(true);
    try {
      await api.cancelOrder(pendingOrder.order_id);
      setStatusMsg(`Order ${pendingOrder.order_id} cancelled. No stock deducted.`);
      setPendingOrder(null);
      await onOrderUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!pendingPayment) return;
    const amt = Number(payAmountEdit);
    if (!Number.isFinite(amt) || amt <= 0) {
      setStatusMsg("Enter a valid payment amount > 0.");
      return;
    }
    setConfirmBusy(true);
    try {
      const res = await api.recordPayment({
        customer_id: pendingPayment.customer_id,
        amount: amt,
        method: payMethodEdit,
        note: pendingPayment.note,
      });
      const msg = `Payment ${res.payment_id} recorded: ₹${amt.toFixed(2)} (${payMethodEdit.toUpperCase()}) for ${pendingPayment.customer_name}.`;
      setStatusMsg(msg);
      setPendingPayment(null);
      speakText(msg, language);
      await onOrderUpdated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Payment recording failed");
    } finally {
      setConfirmBusy(false);
    }
  };

  const latestSuggestions = turns[turns.length - 1]?.response?.suggested_replies ?? [];

  return (
    <div className={`voice-shell ${compact ? "mobile-card" : ""}`}>
      <div className="voice-hero">
        <div>
          <span className="eyebrow light">MULTI-AGENT ADK VOICE</span>
          <h2>{compact ? ui.title : "Your business. Your language. Your voice."}</h2>
          {!compact && <p>{ui.subtitle}</p>}
        </div>
        <div className="voice-toolbar">
          <select
            aria-label="Voice language"
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="lang-select"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`mic-btn ${listening ? "listening" : ""}`}
            onClick={toggleMic}
            disabled={!speechSupported || loading}
            title={speechSupported ? "Speak command" : "Use Chrome/Edge for voice"}
          >
            {listening ? <MicOff size={15} /> : <Mic size={15} />}
            {listening ? ui.stop : ui.speak}
          </button>
          <button
            type="button"
            className="tts-btn"
            onClick={() => setTtsEnabled((v) => !v)}
            title="Toggle Text-to-Speech"
          >
            {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button type="button" className="tts-btn" onClick={resetChat} title="Reset chat">
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {listening && (
        <div className="listening-bar">
          <span className="pulse-dot" />
          <span>{liveTranscript ? `${ui.hearing}: “${liveTranscript}”` : ui.listening}</span>
        </div>
      )}

      {!compact && (
        <div className="quick-chips">
          {ui.quickPrompts.map((q) => (
            <button key={q} type="button" className="chip-btn" onClick={() => void sendMessage(q)} disabled={loading}>
              “{q}”
            </button>
          ))}
        </div>
      )}

      <div className={`chat-thread ${compact ? "compact-thread" : ""}`} ref={threadRef}>
        {turns.map((t) => (
          <div key={t.id} className={`chat-bubble ${t.role}`}>
            <div className="bubble-head">
              {t.role === "assistant" ? <Bot size={13} /> : null}
              <strong>{t.role === "assistant" ? (t.response?.sub_agent ?? "ADK Agent") : "You"}</strong>
              {t.response && (
                <span className={`mode-pill ${t.response.mode}`}>
                  {t.response.mode === "adk" ? "ADK" : "Smart"}
                </span>
              )}
            </div>
            {(() => {
              const openuiProgram = t.role === "assistant" ? getOpenUIProgram(t.response?.reply ?? t.text) : null;
              return openuiProgram ? (
                <div className="bubble-text openui-response" data-openui-theme="light">
                  <Renderer response={openuiProgram} library={library} />
                </div>
              ) : (
                <p className="bubble-text">{t.text}</p>
              );
            })()}
            {t.response?.tool_calls && t.response.tool_calls.length > 0 && (
              <div className="tool-trace">
                <Wrench size={12} />
                <span>{t.response.tool_calls.map((tc) => tc.name).join(" → ")}</span>
              </div>
            )}
          </div>
        ))}
        {loading && <div className="chat-bubble assistant">{ui.thinking}</div>}
      </div>

      {latestSuggestions.length > 0 && !loading && (
        <div className="suggestion-bar">
          {latestSuggestions.map((s) => (
            <button key={s} type="button" className="chip-btn reply" onClick={() => void sendMessage(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {pendingOrder && (
        <div className="confirm-card">
          <div>
            <span className="eyebrow">{ui.confirmOrder}</span>
            <h3>
              {pendingOrder.customer} · {pendingOrder.quantity} {pendingOrder.unit} {pendingOrder.product}
            </h3>
            <p>
              <strong>{money(pendingOrder.amount)}</strong> · {pendingOrder.payment_mode.toUpperCase()}
            </p>
          </div>
          <div className="confirm-actions">
            <button type="button" className="btn-primary" onClick={handleConfirmOrder} disabled={confirmBusy}>
              <CheckCircle2 size={15} /> {ui.confirm}
            </button>
            <button type="button" className="btn-ghost" onClick={handleCancelOrder} disabled={confirmBusy}>
              <XCircle size={15} /> {ui.cancel}
            </button>
          </div>
        </div>
      )}

      {pendingPayment && (
        <div className="confirm-card payment">
          <div>
            <span className="eyebrow">{ui.confirmPayment}</span>
            <h3>
              {pendingPayment.customer_name} · Due: {money(pendingPayment.current_outstanding)}
            </h3>
            <div className="payment-edit-row">
              <label>
                Amount (₹)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payAmountEdit}
                  onChange={(e) => setPayAmountEdit(e.target.value)}
                />
              </label>
              <label>
                Method
                <select
                  value={payMethodEdit}
                  onChange={(e) => setPayMethodEdit(e.target.value as "cash" | "upi" | "bank")}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank</option>
                </select>
              </label>
            </div>
          </div>
          <div className="confirm-actions">
            <button type="button" className="btn-primary" onClick={handleConfirmPayment} disabled={confirmBusy}>
              <CheckCircle2 size={15} /> {ui.confirm}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setPendingPayment(null);
                setStatusMsg("Payment cancelled.");
              }}
              disabled={confirmBusy}
            >
              <XCircle size={15} /> {ui.cancel}
            </button>
          </div>
        </div>
      )}

      {statusMsg && <div className="status-banner">{statusMsg}</div>}

      <form
        className="chat-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={ui.placeholder}
        />
        <button type="submit" className="btn-primary" disabled={loading || !input.trim()} aria-label="Send">
          <Send size={15} />
        </button>
      </form>
    </div>
  );
}
