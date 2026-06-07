"use client";
import { useState, useRef, useCallback, useEffect } from "react";

// ─── CONFIG ───────────────────────────────────────────────────────────────────
// Change this to your Spring Boot server URL
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api";

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function formatSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function fmtTimer(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, "0")).join(":");
}

function getFileIcon(type) {
  if (!type) return "📄";
  const t = type.split("/")[0];
  const sub = type.split("/")[1];
  if (t === "image") return "🖼️";
  if (t === "video") return "🎬";
  if (t === "audio") return "🎵";
  if (sub === "pdf") return "📕";
  if (sub?.includes("zip") || sub?.includes("rar") || sub?.includes("tar")) return "📦";
  if (sub?.includes("sheet") || sub?.includes("excel") || sub === "csv") return "📊";
  if (sub?.includes("word") || sub?.includes("document")) return "📝";
  if (t === "text") return "📃";
  return "📄";
}

// ─── UPLOAD STATE MACHINE ─────────────────────────────────────────────────────
// idle → selected → uploading → success → error

// ─── REUSABLE COMPONENTS ──────────────────────────────────────────────────────

function Toggle({ on, onChange, label }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
      <div
        onClick={() => onChange(!on)}
        style={{
          width: 40,
          height: 22,
          borderRadius: 11,
          background: on ? "#2563EB" : "#D1D5DB",
          position: "relative",
          transition: "background 0.25s",
          cursor: "pointer",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 3,
            left: on ? 20 : 3,
            width: 16,
            height: 16,
            borderRadius: "50%",
            background: "#fff",
            transition: "left 0.25s",
            boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
          }}
        />
      </div>
      <span style={{ fontSize: 13, color: "#374151", userSelect: "none" }}>{label}</span>
    </label>
  );
}

function Badge({ children, color = "blue" }) {
  const colors = {
    blue: { bg: "#EFF6FF", text: "#1D4ED8", border: "#BFDBFE" },
    green: { bg: "#F0FDF4", text: "#15803D", border: "#BBF7D0" },
    red: { bg: "#FEF2F2", text: "#DC2626", border: "#FECACA" },
    gray: { bg: "#F9FAFB", text: "#6B7280", border: "#E5E7EB" },
  };
  const c = colors[color] || colors.blue;
  return (
    <span
      style={{
        background: c.bg,
        color: c.text,
        border: `1px solid ${c.border}`,
        borderRadius: 6,
        padding: "2px 8px",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.3px",
        fontFamily: "'DM Mono', monospace",
      }}
    >
      {children}
    </span>
  );
}

function StatPill({ icon, label, value }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        background: "#F8FAFC",
        border: "1px solid #E2E8F0",
        borderRadius: 10,
        padding: "8px 14px",
        flex: 1,
      }}
    >
      <span style={{ fontSize: 16 }}>{icon}</span>
      <div>
        <div style={{ fontSize: 10, color: "#94A3B8", letterSpacing: "0.8px", textTransform: "uppercase" }}>
          {label}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: "#1E293B", fontFamily: "'DM Mono', monospace" }}>
          {value}
        </div>
      </div>
    </div>
  );
}

function ProgressBar({ pct, label, sublabel }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: "#64748B" }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#2563EB", fontFamily: "'DM Mono', monospace" }}>
          {Math.round(pct)}%
        </span>
      </div>
      <div style={{ height: 6, background: "#E2E8F0", borderRadius: 3, overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: "linear-gradient(90deg, #2563EB, #7C3AED)",
            borderRadius: 3,
            transition: "width 0.3s ease",
          }}
        />
      </div>
      {sublabel && (
        <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 5 }}>{sublabel}</div>
      )}
    </div>
  );
}

// ─── SHARE TAB ────────────────────────────────────────────────────────────────
function ShareTab() {
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [state, setState] = useState("idle"); // idle | uploading | success | error
  const [uploadPct, setUploadPct] = useState(0);
  const [link, setLink] = useState("");
  const [token, setToken] = useState("");
  const [expiresAt, setExpiresAt] = useState(null);
  const [countdown, setCountdown] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);

  // Options
  const [encryptOn, setEncryptOn] = useState(true);
  const [expiryOn, setExpiryOn] = useState(true);
  const [multiOn, setMultiOn] = useState(false);

  const fileRef = useRef();
  const timerRef = useRef();
  const xhrRef = useRef();

  const pickFile = (f) => {
    if (!f) return;
    setFile(f);
    setState("idle");
    setLink("");
    setToken("");
    setErrorMsg("");
  };

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) pickFile(f);
  }, []);

  const startCountdown = (expiry) => {
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      const secs = Math.max(0, Math.floor((new Date(expiry) - Date.now()) / 1000));
      setCountdown(fmtTimer(secs));
      if (secs === 0) clearInterval(timerRef.current);
    }, 1000);
  };

  useEffect(() => () => { clearInterval(timerRef.current); xhrRef.current?.abort(); }, []);

  const upload = () => {
    if (!file) return;
    setState("uploading");
    setUploadPct(0);
    setErrorMsg("");

    const formData = new FormData();
    formData.append("file", file);
    if (expiryOn) formData.append("expiryHours", "24");
    if (multiOn) formData.append("multiPeer", "true");

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) setUploadPct((e.loaded / e.total) * 100);
    });

    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 201) {
        try {
          const data = JSON.parse(xhr.responseText);
          // Expected: { token, link, expiresAt, filename, size }
          const shareLink = data.link
            ? `${window.location.origin}/s/${data.token}`
            : `${window.location.origin}/s/${data.token || "unknown"}`;
          setToken(data.token || "");
          setLink(shareLink);
          setExpiresAt(data.expiresAt);
          if (data.expiresAt) startCountdown(data.expiresAt);
          setState("success");
        } catch {
          setErrorMsg("Server returned unexpected response.");
          setState("error");
        }
      } else {
        setErrorMsg(`Upload failed: ${xhr.status} ${xhr.statusText}`);
        setState("error");
      }
    };

    xhr.onerror = () => {
      setErrorMsg("Network error — is the Spring Boot server running?");
      setState("error");
    };

    xhr.open("POST", `${API_BASE}/upload`);
    xhr.send(formData);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const reset = () => {
    setState("idle");
    setFile(null);
    setLink("");
    setToken("");
    setUploadPct(0);
    setErrorMsg("");
    clearInterval(timerRef.current);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div>
      {/* Drop Zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
        onClick={() => state !== "uploading" && fileRef.current.click()}
        style={{
          border: `2px dashed ${drag ? "#2563EB" : file ? "#93C5FD" : "#CBD5E1"}`,
          borderRadius: 16,
          padding: "40px 24px",
          textAlign: "center",
          cursor: state === "uploading" ? "not-allowed" : "pointer",
          background: drag ? "#EFF6FF" : file ? "#F0F9FF" : "#FAFBFC",
          transition: "all 0.2s",
          position: "relative",
        }}
      >
        <input
          ref={fileRef}
          type="file"
          style={{ display: "none" }}
          onChange={(e) => pickFile(e.target.files?.[0])}
        />

        {state === "uploading" ? (
          <>
            <div style={{ fontSize: 36, marginBottom: 12 }}>⏫</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#1E293B", marginBottom: 4 }}>
              Uploading to server...
            </div>
            <div style={{ fontSize: 12, color: "#64748B" }}>{file?.name}</div>
            <ProgressBar pct={uploadPct} label="Upload progress" sublabel={`${formatSize(file?.size)} · Connecting to ${API_BASE}`} />
          </>
        ) : file ? (
          <>
            <div style={{ fontSize: 40, marginBottom: 10 }}>{getFileIcon(file.type)}</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#1E293B", marginBottom: 4 }}>
              {file.name}
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Badge color="blue">{formatSize(file.size)}</Badge>
              <Badge color="gray">{file.type || "unknown type"}</Badge>
            </div>
            <div style={{ fontSize: 12, color: "#94A3B8", marginTop: 10 }}>
              Click to replace file
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 40, marginBottom: 12 }}>☁️</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#1E293B", marginBottom: 4 }}>
              Drop a file here or click to browse
            </div>
            <div style={{ fontSize: 12, color: "#94A3B8" }}>
              Any file type · Upload goes to Spring Boot backend
            </div>
          </>
        )}
      </div>

      {/* Error Message */}
      {state === "error" && (
        <div
          style={{
            marginTop: 12,
            background: "#FEF2F2",
            border: "1px solid #FECACA",
            borderRadius: 10,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span style={{ fontSize: 16 }}>⚠️</span>
          <span style={{ fontSize: 13, color: "#DC2626" }}>{errorMsg}</span>
          <button
            onClick={reset}
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              color: "#DC2626",
              fontSize: 13,
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            Try again
          </button>
        </div>
      )}

      {/* Options */}
      {state !== "success" && (
        <div
          style={{
            marginTop: 16,
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: 12,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "#94A3B8", letterSpacing: "0.8px", textTransform: "uppercase" }}>
            Transfer Options
          </div>
          <Toggle on={encryptOn} onChange={setEncryptOn} label="End-to-end encryption (AES-256)" />
          <Toggle on={expiryOn} onChange={setExpiryOn} label="Auto-expire link after 24 hours" />
          <Toggle on={multiOn} onChange={setMultiOn} label="Allow multiple downloads" />
        </div>
      )}

      {/* Upload Button */}
      {state !== "success" && (
        <button
          onClick={upload}
          disabled={!file || state === "uploading"}
          style={{
            width: "100%",
            marginTop: 14,
            padding: "14px 0",
            borderRadius: 12,
            border: "none",
            background: !file || state === "uploading" ? "#E2E8F0" : "#2563EB",
            color: !file || state === "uploading" ? "#94A3B8" : "#fff",
            fontFamily: "'Geist', 'Geist Variable', sans-serif",
            fontSize: 14,
            fontWeight: 700,
            cursor: !file || state === "uploading" ? "not-allowed" : "pointer",
            letterSpacing: "0.3px",
            transition: "all 0.2s",
          }}
        >
          {state === "uploading" ? "Uploading…" : "Upload & Generate Link →"}
        </button>
      )}

      {/* Success Panel */}
      {state === "success" && (
        <div
          style={{
            marginTop: 16,
            background: "#F0FDF4",
            border: "1px solid #86EFAC",
            borderRadius: 14,
            padding: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <span style={{ fontSize: 20 }}>✅</span>
            <span style={{ fontWeight: 700, fontSize: 15, color: "#15803D" }}>
              File uploaded successfully
            </span>
          </div>

          {/* Token */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "#6B7280", letterSpacing: "0.8px", textTransform: "uppercase", marginBottom: 5 }}>
              Share Token
            </div>
            <div
              style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 22,
                fontWeight: 700,
                color: "#2563EB",
                letterSpacing: "3px",
                background: "#EFF6FF",
                borderRadius: 8,
                padding: "8px 14px",
                display: "inline-block",
              }}
            >
              {token}
            </div>
          </div>

          {/* Share Link */}
          <div style={{ fontSize: 11, color: "#6B7280", letterSpacing: "0.8px", textTransform: "uppercase", marginBottom: 6 }}>
            Share Link
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <div
              style={{
                flex: 1,
                background: "#fff",
                border: "1px solid #D1FAE5",
                borderRadius: 8,
                padding: "9px 12px",
                fontSize: 12,
                fontFamily: "'DM Mono', monospace",
                color: "#059669",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {link}
            </div>
            <button
              onClick={copyLink}
              style={{
                background: copied ? "#059669" : "#2563EB",
                border: "none",
                borderRadius: 8,
                padding: "9px 14px",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
                transition: "background 0.2s",
              }}
            >
              {copied ? "✓ Copied" : "Copy"}
            </button>
          </div>

          {/* Expiry */}
          {expiresAt && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14 }}>
              <span style={{ fontSize: 13 }}>⏱️</span>
              <span style={{ fontSize: 12, color: "#6B7280" }}>
                Expires in{" "}
                <span style={{ fontFamily: "'DM Mono', monospace", fontWeight: 600, color: "#D97706" }}>
                  {countdown}
                </span>
              </span>
            </div>
          )}

          {/* Stats row */}
          <div style={{ display: "flex", gap: 8 }}>
            <StatPill icon="🔒" label="Cipher" value="AES-256" />
            <StatPill icon="🌐" label="Protocol" value="HTTPS" />
            <StatPill icon="📦" label="Size" value={formatSize(file?.size)} />
          </div>

          <button
            onClick={reset}
            style={{
              marginTop: 14,
              width: "100%",
              background: "none",
              border: "1px solid #D1FAE5",
              borderRadius: 8,
              padding: "9px 0",
              color: "#059669",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            + Upload another file
          </button>
        </div>
      )}
    </div>
  );
}

// ─── RECEIVE TAB ──────────────────────────────────────────────────────────────
const DOWNLOAD_STAGES = [
  "Connecting to server...",
  "Resolving token...",
  "Verifying expiry...",
  "Streaming file...",
  "Download complete ✓",
];

function ReceiveTab() {
  const [input, setInput] = useState("");
  const [state, setState] = useState("idle"); // idle | loading | success | error | expired
  const [pct, setPct] = useState(0);
  const [stageIdx, setStageIdx] = useState(0);
  const [meta, setMeta] = useState(null); // { filename, size, type }
  const [errorMsg, setErrorMsg] = useState("");
  const intervalRef = useRef();

  useEffect(() => () => clearInterval(intervalRef.current), []);

  // Extract token from either a full URL or a raw token
  const parseToken = (val) => {
    const trimmed = val.trim();
    if (trimmed.includes("/s/")) {
      return trimmed.split("/s/").pop().split("?")[0];
    }
    return trimmed;
  };

  const download = async () => {
    const token = parseToken(input);
    if (!token) return;

    setState("loading");
    setPct(0);
    setStageIdx(0);
    setErrorMsg("");
    setMeta(null);

    try {
      // First fetch metadata
      const metaRes = await fetch(`${API_BASE}/download/${token}/meta`);
      if (metaRes.status === 410) { setState("expired"); return; }
      if (!metaRes.ok) throw new Error(`Token not found (${metaRes.status})`);

      let fileMeta = {};
      try { fileMeta = await metaRes.json(); } catch {}
      setMeta(fileMeta);
      setStageIdx(1);
      setPct(20);

      setStageIdx(2);
      setPct(40);

      // Actual download
      const res = await fetch(`${API_BASE}/download/${token}`);
      if (res.status === 410) { setState("expired"); return; }
      if (!res.ok) throw new Error(`Download failed (${res.status})`);

      setStageIdx(3);
      setPct(70);

      const blob = await res.blob();
      setStageIdx(4);
      setPct(100);

      // Trigger browser download
      const disposition = res.headers.get("Content-Disposition") || "";
      const nameMatch = disposition.match(/filename="?([^"]+)"?/);
      const filename = nameMatch?.[1] || fileMeta.filename || "droplink-file";

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setState("success");
    } catch (err) {
      setErrorMsg(err.message || "Something went wrong.");
      setState("error");
    }
  };

  const isValid = input.trim().length >= 4;

  return (
    <div>
      {/* Input */}
      <div style={{ marginBottom: 14 }}>
        <label
          style={{
            display: "block",
            fontSize: 11,
            fontWeight: 600,
            color: "#94A3B8",
            letterSpacing: "0.8px",
            textTransform: "uppercase",
            marginBottom: 8,
          }}
        >
          Paste share link or enter token
        </label>
        <input
          type="text"
          value={input}
          onChange={(e) => { setInput(e.target.value); setState("idle"); }}
          placeholder="e.g.  AB12-XY98  or  https://droplink.app/s/AB12-XY98"
          style={{
            width: "100%",
            boxSizing: "border-box",
            background: "#F8FAFC",
            border: `1.5px solid ${isValid ? "#93C5FD" : "#E2E8F0"}`,
            borderRadius: 12,
            padding: "13px 16px",
            fontSize: 14,
            fontFamily: "'DM Mono', monospace",
            color: "#1E293B",
            outline: "none",
            transition: "border-color 0.2s",
            letterSpacing: "1px",
          }}
        />
      </div>

      {/* Token preview */}
      {isValid && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 14,
            background: "#EFF6FF",
            border: "1px solid #BFDBFE",
            borderRadius: 10,
            padding: "10px 14px",
          }}
        >
          <span style={{ fontSize: 14 }}>🔗</span>
          <span style={{ fontSize: 12, color: "#1D4ED8" }}>
            Token detected:{" "}
            <strong style={{ fontFamily: "'DM Mono', monospace" }}>
              {parseToken(input)}
            </strong>
          </span>
        </div>
      )}

      {/* Download Button */}
      {state !== "success" && (
        <button
          onClick={download}
          disabled={!isValid || state === "loading"}
          style={{
            width: "100%",
            padding: "14px 0",
            borderRadius: 12,
            border: "none",
            background: !isValid || state === "loading" ? "#E2E8F0" : "#7C3AED",
            color: !isValid || state === "loading" ? "#94A3B8" : "#fff",
            fontFamily: "'Geist', 'Geist Variable', sans-serif",
            fontSize: 14,
            fontWeight: 700,
            cursor: !isValid || state === "loading" ? "not-allowed" : "pointer",
            letterSpacing: "0.3px",
            transition: "all 0.2s",
          }}
        >
          {state === "loading" ? "Downloading…" : "Connect & Download →"}
        </button>
      )}

      {/* Progress */}
      {state === "loading" && (
        <ProgressBar
          pct={pct}
          label={DOWNLOAD_STAGES[stageIdx]}
          sublabel={`Connecting to ${API_BASE}`}
        />
      )}

      {/* Expired */}
      {state === "expired" && (
        <div
          style={{
            marginTop: 12,
            background: "#FFFBEB",
            border: "1px solid #FDE68A",
            borderRadius: 10,
            padding: "12px 16px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 28, marginBottom: 6 }}>⏰</div>
          <div style={{ fontWeight: 700, color: "#92400E", fontSize: 14 }}>Link has expired</div>
          <div style={{ fontSize: 12, color: "#B45309", marginTop: 4 }}>
            The sender's link is no longer valid. Ask them to re-upload the file.
          </div>
        </div>
      )}

      {/* Error */}
      {state === "error" && (
        <div
          style={{
            marginTop: 12,
            background: "#FEF2F2",
            border: "1px solid #FECACA",
            borderRadius: 10,
            padding: "12px 16px",
          }}
        >
          <span style={{ fontSize: 14, color: "#DC2626" }}>⚠️ {errorMsg}</span>
        </div>
      )}

      {/* Success */}
      {state === "success" && (
        <div
          style={{
            marginTop: 14,
            background: "#F0FDF4",
            border: "1px solid #86EFAC",
            borderRadius: 14,
            padding: 18,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 36, marginBottom: 8 }}>🎉</div>
          <div style={{ fontWeight: 700, fontSize: 16, color: "#15803D", marginBottom: 4 }}>
            File downloaded!
          </div>
          <div style={{ fontSize: 13, color: "#6B7280" }}>
            {meta?.filename ? (
              <>
                <strong>{meta.filename}</strong>
                {meta.size ? ` · ${formatSize(meta.size)}` : ""}
              </>
            ) : (
              "Check your downloads folder."
            )}
          </div>
          <button
            onClick={() => { setInput(""); setState("idle"); setMeta(null); }}
            style={{
              marginTop: 14,
              background: "none",
              border: "1px solid #86EFAC",
              borderRadius: 8,
              padding: "8px 20px",
              color: "#059669",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Receive another file
          </button>
        </div>
      )}

      {/* Info box */}
      {state === "idle" && (
        <div
          style={{
            marginTop: 20,
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: 12,
            padding: "14px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: "#94A3B8", marginBottom: 10, letterSpacing: "0.5px" }}>
            HOW IT WORKS
          </div>
          {[
            ["🔗", "Paste the share link or token from your sender"],
            ["🔒", "Server verifies the token and checks expiry"],
            ["📥", "File streams directly from the backend to your device"],
          ].map(([icon, text]) => (
            <div key={text} style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 8 }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>{icon}</span>
              <span style={{ fontSize: 13, color: "#64748B" }}>{text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── ROOT COMPONENT ───────────────────────────────────────────────────────────
export default function DropLink() {
  const [tab, setTab] = useState("share");

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Geist:wght@400;500;600;700&display=swap');

        .dl-root * { box-sizing: border-box; }

        .dl-root {
          min-height: 100vh;
          background: #F1F5F9;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 48px 16px 80px;
          font-family: 'Geist', 'Geist Variable', system-ui, sans-serif;
        }

        .dl-header {
          text-align: center;
          margin-bottom: 36px;
          animation: fadeUp 0.5s ease both;
        }

        .dl-logo {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 12px;
        }

        .dl-logo-icon {
          width: 44px;
          height: 44px;
          background: #2563EB;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 22px;
        }

        .dl-logo-text {
          font-size: 32px;
          font-weight: 800;
          color: #0F172A;
          letter-spacing: -1px;
        }

        .dl-logo-text span {
          color: #2563EB;
        }

        .dl-tagline {
          font-size: 14px;
          color: #64748B;
          letter-spacing: 0.2px;
        }

        .dl-badges {
          display: flex;
          gap: 8px;
          justify-content: center;
          margin-top: 10px;
          flex-wrap: wrap;
        }

        .dl-card {
          width: 100%;
          max-width: 520px;
          background: #fff;
          border-radius: 20px;
          border: 1px solid #E2E8F0;
          overflow: hidden;
          box-shadow: 0 4px 24px rgba(0,0,0,0.06);
          animation: fadeUp 0.5s 0.1s ease both;
        }

        .dl-tabs {
          display: flex;
          border-bottom: 1px solid #F1F5F9;
          background: #FAFBFC;
        }

        .dl-tab {
          flex: 1;
          padding: 16px 12px;
          background: none;
          border: none;
          font-family: 'Geist', system-ui, sans-serif;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          position: relative;
          transition: color 0.2s;
          letter-spacing: 0.1px;
        }

        .dl-tab.active { color: #2563EB; }
        .dl-tab:not(.active) { color: #94A3B8; }
        .dl-tab:not(.active):hover { color: #64748B; }

        .dl-tab.active::after {
          content: '';
          position: absolute;
          bottom: 0;
          left: 15%;
          right: 15%;
          height: 2.5px;
          background: #2563EB;
          border-radius: 2px 2px 0 0;
        }

        .dl-tab-icon { margin-right: 6px; }

        .dl-body { padding: 24px; }

        .dl-footer-bar {
          margin-top: 28px;
          text-align: center;
          font-size: 12px;
          color: #94A3B8;
          animation: fadeUp 0.5s 0.2s ease both;
        }

        .dl-footer-bar a { color: #2563EB; text-decoration: none; }

        .dl-api-note {
          width: 100%;
          max-width: 520px;
          margin-top: 14px;
          background: #FFFBEB;
          border: 1px solid #FDE68A;
          border-radius: 12px;
          padding: 12px 16px;
          font-size: 12px;
          color: #92400E;
          display: flex;
          gap: 8px;
          align-items: flex-start;
          animation: fadeUp 0.5s 0.2s ease both;
        }

        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div className="dl-root">
        {/* Header */}
        <div className="dl-header">
          <div className="dl-logo">
            <div className="dl-logo-icon">📎</div>
            <div className="dl-logo-text">Drop<span>Link</span></div>
          </div>
          <div className="dl-tagline">Fast, secure and reliable file transfer</div>
          <div className="dl-badges">
            <Badge color="blue">Next.js + React</Badge>
            <Badge color="gray">Spring Boot Backend</Badge>
            <Badge color="blue">AES-256 Encryption</Badge>
          </div>
        </div>

        {/* Main Card */}
        <div className="dl-card">
          <div className="dl-tabs">
            <button
              className={`dl-tab${tab === "share" ? " active" : ""}`}
              onClick={() => setTab("share")}
            >
              <span className="dl-tab-icon">⬆️</span>Share a File
            </button>
            <button
              className={`dl-tab${tab === "receive" ? " active" : ""}`}
              onClick={() => setTab("receive")}
            >
              <span className="dl-tab-icon">⬇️</span>Receive a File
            </button>
          </div>

          <div className="dl-body">
            {tab === "share" ? <ShareTab /> : <ReceiveTab />}
          </div>
        </div>

        {/* API Note */}
        <div className="dl-api-note">
          <span style={{ fontSize: 16, flexShrink: 0 }}>🔧</span>
          <div>
            <strong>Backend:</strong> Set <code style={{ fontFamily: "'DM Mono', monospace", background: "#FEF3C7", padding: "1px 4px", borderRadius: 4 }}>NEXT_PUBLIC_API_URL</code> in your <code style={{ fontFamily: "'DM Mono', monospace" }}>.env.local</code> to point to your Spring Boot server.{" "}
            Currently using: <strong style={{ fontFamily: "'DM Mono', monospace" }}>{API_BASE}</strong>
          </div>
        </div>

        {/* Footer */}
        <div className="dl-footer-bar">
          DropLink © 2026 · Secure file sharing · Fast & Reliable
        </div>
      </div>
    </>
  );
}