import { useEffect, useState, useRef, useCallback } from "react";
import SockJs from "sockjs-client";
import { Client } from "@stomp/stompjs";

// ─── Constants ───────────────────────────────────────────────
const MAX_CHARS = 300;
const MAX_VIDEO_INLINE = 25 * 1024 * 1024; // 25 MB
const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

const AVATAR_PALETTE = [
    "#c97b2e", "#b85d3a", "#8aab46", "#4a9e8c",
    "#7a68b5", "#c25e7a", "#3e8abf", "#c8873a",
];

// ─── Helpers ─────────────────────────────────────────────────
function getAvatarColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++)
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}
function getInitial(name) { return name.charAt(0).toUpperCase(); }
function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function isImageType(t) { return t && t.startsWith("image/"); }
function isVideoType(t) { return t && t.startsWith("video/"); }
function getFileIcon(t) {
    if (!t) return "📄";
    if (t.includes("pdf")) return "📕";
    if (t.includes("word") || t.includes("document")) return "📘";
    if (t.includes("sheet") || t.includes("excel")) return "📗";
    if (t.includes("zip") || t.includes("archive") || t.includes("rar")) return "📦";
    if (t.includes("video")) return "🎬";
    if (t.includes("audio")) return "🎵";
    return "📄";
}
function genId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function truncate(str, n) {
    if (!str) return "";
    return str.length > n ? str.slice(0, n) + "…" : str;
}

// ─── Sound ───────────────────────────────────────────────────
function playBeep() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = "sine"; osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.18);
    } catch (_) { }
}

// ─── Icons ───────────────────────────────────────────────────
function PaperclipIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
        </svg>
    );
}
function SendIcon() {
    return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
        </svg>
    );
}
function ChevronDownIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
        </svg>
    );
}
function SearchIcon() {
    return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
    );
}
function CloseIcon() {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
    );
}
function SmileyPlusIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M8 14s1.5 2 4 2 4-2 4-2" />
            <line x1="9" y1="9" x2="9.01" y2="9" strokeWidth="3" />
            <line x1="15" y1="9" x2="15.01" y2="9" strokeWidth="3" />
        </svg>
    );
}
function ReplyIcon() {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 17 4 12 9 7" />
            <path d="M20 18v-2a4 4 0 00-4-4H4" />
        </svg>
    );
}

// ─── Main Component ──────────────────────────────────────────
export default function Chat() {
    const [name, setName] = useState("");
    const [joined, setJoined] = useState(false);
    const [connected, setConnected] = useState(false);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [uploading, setUploading] = useState(false);

    // Typing indicator
    const [typingUsers, setTypingUsers] = useState(new Set());

    // Online count (server-driven)
    const [onlineCount, setOnlineCount] = useState(0);

    // Scroll-to-bottom button
    const [showScrollBtn, setShowScrollBtn] = useState(false);

    // ── Feature: reactions — map of messageId → { emoji: [names] }
    const [reactions, setReactions] = useState({});

    // ── Feature: search
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    // ── Feature: reply-to
    const [replyTo, setReplyTo] = useState(null); // { messageId, sender, content }

    // ── Feature: read receipts — set of messageIds that have been read
    const [readIds, setReadIds] = useState(new Set());

    // Hovered message for action bar
    const [hoveredId, setHoveredId] = useState(null);
    // Reaction picker open for which messageId
    const [pickerFor, setPickerFor] = useState(null);

    const clientRef = useRef(null);
    const messagesEndRef = useRef(null);
    const messagesAreaRef = useRef(null);
    const fileInputRef = useRef(null);
    const typingTimerRef = useRef(null);
    const typingClearRef = useRef({});
    const searchInputRef = useRef(null);
    const inputRef = useRef(null);
    const unreadRef = useRef(0);

    // ── Scroll ───────────────────────────────────────────────
    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, []);

    useEffect(() => {
        const area = messagesAreaRef.current;
        if (!area) return;
        const onScroll = () => {
            setShowScrollBtn(area.scrollHeight - area.scrollTop - area.clientHeight > 120);
        };
        area.addEventListener("scroll", onScroll);
        return () => area.removeEventListener("scroll", onScroll);
    }, [joined]);

    useEffect(() => {
        const area = messagesAreaRef.current;
        if (!area) return;
        if (area.scrollHeight - area.scrollTop - area.clientHeight < 200) scrollToBottom();
    }, [messages, scrollToBottom]);

    // Close picker when clicking outside
    useEffect(() => {
        if (!pickerFor) return;
        const handler = () => setPickerFor(null);
        window.addEventListener("click", handler);
        return () => window.removeEventListener("click", handler);
    }, [pickerFor]);

    // Focus search input when opened
    useEffect(() => {
        if (searchOpen) searchInputRef.current?.focus();
    }, [searchOpen]);

    // Tab focus handling
    useEffect(() => {
        const onFocus = () => { unreadRef.current = 0; document.title = "WebSocks"; };
        window.addEventListener("focus", onFocus);
        return () => window.removeEventListener("focus", onFocus);
    }, []);

    // ── WebSocket ─────────────────────────────────────────────
    useEffect(() => {
        if (!joined || !name.trim()) return;

        const client = new Client({
            webSocketFactory: () => new SockJs("http://localhost:8080/ws"),
            onConnect: () => {
                setConnected(true);

                client.subscribe("/topic/channel1", (stompMsg) => {
                    const body = JSON.parse(stompMsg.body);

                    // TYPING
                    if (body.type === "TYPING") {
                        if (body.sender === name) return;
                        setTypingUsers((prev) => { const n = new Set(prev); n.add(body.sender); return n; });
                        clearTimeout(typingClearRef.current[body.sender]);
                        typingClearRef.current[body.sender] = setTimeout(() => {
                            setTypingUsers((prev) => { const n = new Set(prev); n.delete(body.sender); return n; });
                        }, 2500);
                        return;
                    }

                    // USER_LIST
                    if (body.type === "USER_LIST") {
                        setOnlineCount(body.users ? body.users.length : 0);
                        return;
                    }

                    // REACTION
                    if (body.type === "REACTION") {
                        const { messageId, emoji, sender } = body;
                        setReactions((prev) => {
                            const msgReactions = { ...(prev[messageId] || {}) };
                            const voters = new Set(msgReactions[emoji] || []);
                            if (voters.has(sender)) voters.delete(sender); // toggle off
                            else voters.add(sender);
                            if (voters.size === 0) delete msgReactions[emoji];
                            else msgReactions[emoji] = [...voters];
                            return { ...prev, [messageId]: msgReactions };
                        });
                        return;
                    }

                    // READ receipt
                    if (body.type === "READ") {
                        if (body.sender !== name) { // others read my messages
                            setReadIds((prev) => new Set([...prev, body.messageId]));
                        }
                        return;
                    }

                    // LEAVE
                    if (body.type === "LEAVE") {
                        body.timestamp = Date.now();
                        setMessages((prev) => [...prev, body]);
                        return;
                    }

                    // CHAT / FILE / JOIN — add to messages
                    body.timestamp = Date.now();
                    setMessages((prev) => [...prev, body]);

                    // Send READ ack for others' chat/file messages
                    if (body.sender !== name && body.messageId &&
                        (body.type === "CHAT" || body.type === "FILE")) {
                        client.publish({
                            destination: "/app/chat",
                            body: JSON.stringify({ sender: name, type: "READ", messageId: body.messageId }),
                        });
                    }

                    // Sound + tab title for others' non-JOIN messages
                    if (body.sender !== name && body.type !== "JOIN") {
                        if (!document.hasFocus()) {
                            unreadRef.current += 1;
                            document.title = `(${unreadRef.current}) New message — WebSocks`;
                        }
                        playBeep();
                    }
                });

                client.publish({
                    destination: "/app/chat",
                    body: JSON.stringify({ sender: name, content: "joined the chat", type: "JOIN" }),
                });
            },
            onDisconnect: () => setConnected(false),
        });

        client.activate();
        clientRef.current = client;

        const sendLeave = () => {
            if (clientRef.current?.connected) {
                clientRef.current.publish({
                    destination: "/app/chat",
                    body: JSON.stringify({ sender: name, content: "left the chat", type: "LEAVE" }),
                });
            }
        };
        window.addEventListener("beforeunload", sendLeave);
        return () => { window.removeEventListener("beforeunload", sendLeave); sendLeave(); client.deactivate(); };
    }, [joined, name]);

    // ── Send message ──────────────────────────────────────────
    const sendMessage = () => {
        if (!input.trim() || !clientRef.current?.connected) return;
        const msgId = genId();
        clientRef.current.publish({
            destination: "/app/chat",
            body: JSON.stringify({
                sender: name, content: input, type: "CHAT", messageId: msgId,
                replyToSender: replyTo?.sender || null,
                replyToContent: replyTo?.content || null,
            }),
        });
        setInput("");
        setReplyTo(null);
        clearTimeout(typingTimerRef.current);
    };

    // ── Typing ────────────────────────────────────────────────
    const handleInputChange = (e) => {
        setInput(e.target.value);
        if (!clientRef.current?.connected) return;
        clearTimeout(typingTimerRef.current);
        clientRef.current.publish({
            destination: "/app/chat",
            body: JSON.stringify({ sender: name, type: "TYPING" }),
        });
        typingTimerRef.current = setTimeout(() => { }, 2000);
    };

    // ── File upload ───────────────────────────────────────────
    const handleFileSelect = async (e) => {
        const file = e.target.files[0];
        if (!file || !clientRef.current?.connected) return;
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const res = await fetch("http://localhost:8080/api/files/upload", { method: "POST", body: formData });
            if (!res.ok) throw new Error("Upload failed");
            const data = await res.json();
            const msgId = genId();
            clientRef.current.publish({
                destination: "/app/chat",
                body: JSON.stringify({
                    sender: name, content: data.fileName, type: "FILE", messageId: msgId,
                    fileUrl: data.fileUrl, fileName: data.fileName, fileType: data.fileType,
                    fileSize: data.fileSize || 0,
                }),
            });
        } catch (err) { console.error("File upload error:", err); }
        finally { setUploading(false); e.target.value = ""; }
    };

    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
        if (e.key === "Escape") setReplyTo(null);
    };

    // ── Reaction send ─────────────────────────────────────────
    const sendReaction = (messageId, emoji, e) => {
        e.stopPropagation();
        if (!clientRef.current?.connected) return;
        clientRef.current.publish({
            destination: "/app/chat",
            body: JSON.stringify({ sender: name, type: "REACTION", messageId, emoji }),
        });
        setPickerFor(null);
    };

    // ── Message filter (search) ───────────────────────────────
    const visibleMessages = searchQuery.trim()
        ? messages.filter((m) =>
            m.content?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            m.sender?.toLowerCase().includes(searchQuery.toLowerCase()))
        : messages;

    // ── Typing label ──────────────────────────────────────────
    const typingNames = [...typingUsers];
    const typingLabel = typingNames.length === 0 ? null
        : typingNames.length === 1 ? `${typingNames[0]} is typing`
            : typingNames.length === 2 ? `${typingNames[0]} and ${typingNames[1]} are typing`
                : `${typingNames[0]} and ${typingNames.length - 1} others are typing`;

    // ── Char counter ──────────────────────────────────────────
    const remaining = MAX_CHARS - input.length;
    const charColor = remaining < 20 ? "var(--danger)" : remaining < 60 ? "var(--amber)" : "var(--dust)";

    // ════════════════════════════════════════════════════════
    //  JOIN SCREEN
    // ════════════════════════════════════════════════════════
    if (!joined) {
        return (
            <div className="join-screen">
                <div className="join-card">
                    <div className="join-logo"><span className="join-logo__sigil">WS</span></div>
                    <div className="join-logo__sub">websocks / terminal</div>
                    <p className="join-card__prompt">identify yourself</p>
                    <input id="join-name-input" className="join-card__input" value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && name.trim() && setJoined(true)}
                        placeholder="handle" autoFocus maxLength={32} />
                    <button id="join-button" className="join-card__button"
                        disabled={!name.trim()} onClick={() => setJoined(true)}>
                        connect →
                    </button>
                </div>
            </div>
        );
    }

    // ════════════════════════════════════════════════════════
    //  CHAT VIEW
    // ════════════════════════════════════════════════════════
    return (
        <div className="chat-layout">

            {/* ── Header ── */}
            <div className="chat-header">
                <div className="chat-header__left">
                    <span className="chat-header__room-label">channel /</span>
                    <span className="chat-header__room-name">general</span>
                </div>
                <div className="chat-header__right">
                    {/* Search toggle */}
                    <button className={`header-icon-btn ${searchOpen ? "header-icon-btn--active" : ""}`}
                        onClick={() => { setSearchOpen((v) => !v); setSearchQuery(""); }}
                        title="Search messages">
                        <SearchIcon />
                    </button>
                    <div className="chat-header__divider" />
                    <div className="chat-header__online">
                        <span className="chat-header__online-dot" />
                        <span>{onlineCount} online</span>
                    </div>
                    <div className="chat-header__divider" />
                    <div className="chat-header__status">
                        <span className={`chat-header__status-dot ${connected ? "chat-header__status-dot--online" : ""}`} />
                        <span>{connected ? "connected" : "connecting..."}</span>
                    </div>
                </div>
            </div>

            {/* ── Search bar ── */}
            {searchOpen && (
                <div className="search-bar">
                    <SearchIcon />
                    <input ref={searchInputRef} className="search-bar__input" value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="search messages..." />
                    {searchQuery && (
                        <span className="search-bar__count">
                            {visibleMessages.filter(m => m.type === "CHAT" || m.type === "FILE").length} result(s)
                        </span>
                    )}
                    <button className="search-bar__close" onClick={() => { setSearchOpen(false); setSearchQuery(""); }}>
                        <CloseIcon />
                    </button>
                </div>
            )}

            {/* ── Messages ── */}
            <div className="chat-messages" ref={messagesAreaRef}>
                {visibleMessages.length === 0 && !searchQuery ? (
                    <div className="chat-empty">
                        <div className="chat-empty__glyph">{'{ }'}</div>
                        <div className="chat-empty__text">no transmissions yet</div>
                    </div>
                ) : visibleMessages.length === 0 && searchQuery ? (
                    <div className="chat-empty">
                        <div className="chat-empty__glyph">∅</div>
                        <div className="chat-empty__text">no results for "{searchQuery}"</div>
                    </div>
                ) : (
                    visibleMessages.map((m, i) => {
                        if (m.type === "JOIN" || m.type === "LEAVE") {
                            return (
                                <div key={i} className="system-message">
                                    <span className="system-message__text">
                                        {m.sender} {m.type === "JOIN" ? "joined" : "left"}
                                    </span>
                                </div>
                            );
                        }

                        const isOwn = m.sender === name;
                        const msgId = m.messageId || `idx-${i}`;
                        const msgReactions = reactions[msgId] || {};
                        const isRead = readIds.has(msgId);

                        return (
                            <div key={i}
                                className={`message-wrapper ${isOwn ? "message-wrapper--own" : "message-wrapper--other"}`}
                                onMouseEnter={() => setHoveredId(msgId)}
                                onMouseLeave={() => setHoveredId(null)}>

                                <div className={`message ${isOwn ? "message--own" : "message--other"}`}>
                                    <div className="avatar" style={{ backgroundColor: getAvatarColor(m.sender) }}>
                                        {getInitial(m.sender)}
                                    </div>

                                    <div className="msg-col">
                                        {/* Bubble */}
                                        <div className="bubble">
                                            {!isOwn && <div className="bubble__sender">{m.sender}</div>}

                                            {/* Reply-to quote */}
                                            {m.replyToSender && (
                                                <div className="bubble__quote">
                                                    <span className="bubble__quote-sender">{m.replyToSender}</span>
                                                    <span className="bubble__quote-content">{truncate(m.replyToContent, 80)}</span>
                                                </div>
                                            )}

                                            {/* Content */}
                                            {m.type === "FILE" ? (
                                                isImageType(m.fileType) ? (
                                                    <a href={m.fileUrl} target="_blank" rel="noopener noreferrer">
                                                        <img className="bubble__image" src={m.fileUrl} alt={m.fileName} loading="lazy" />
                                                    </a>
                                                ) : isVideoType(m.fileType) && m.fileSize && m.fileSize <= MAX_VIDEO_INLINE ? (
                                                    <div className="bubble__video-wrap">
                                                        <video className="bubble__video" controls preload="metadata">
                                                            <source src={m.fileUrl} type={m.fileType} />
                                                            Your browser does not support the video tag.
                                                        </video>
                                                        <a className="bubble__video-name" href={m.fileUrl} target="_blank" rel="noopener noreferrer">
                                                            {m.fileName}
                                                        </a>
                                                    </div>
                                                ) : (
                                                    <a className="bubble__file" href={m.fileUrl} target="_blank" rel="noopener noreferrer">
                                                        <span className="bubble__file-icon">{getFileIcon(m.fileType)}</span>
                                                        <span className="bubble__file-name">{m.fileName}</span>
                                                    </a>
                                                )
                                            ) : (
                                                <div className="bubble__content">{m.content}</div>
                                            )}

                                            {/* Time + read receipt */}
                                            {m.timestamp && (
                                                <div className="bubble__meta">
                                                    <span className="bubble__time">{formatTime(m.timestamp)}</span>
                                                    {isOwn && (
                                                        <span className={`read-tick ${isRead ? "read-tick--read" : ""}`}>
                                                            {isRead ? "✓✓" : "✓"}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Reaction pills */}
                                        {Object.keys(msgReactions).length > 0 && (
                                            <div className={`reaction-pills ${isOwn ? "reaction-pills--own" : ""}`}>
                                                {Object.entries(msgReactions).map(([emoji, voters]) => (
                                                    <button key={emoji}
                                                        className={`reaction-pill ${voters.includes(name) ? "reaction-pill--mine" : ""}`}
                                                        onClick={(e) => sendReaction(msgId, emoji, e)}
                                                        title={voters.join(", ")}>
                                                        {emoji} {voters.length}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Action bar — after .message, so flex-direction places it on the opposite side */}
                                {hoveredId === msgId && (
                                    <div className="msg-actions"
                                        onClick={(e) => e.stopPropagation()}>
                                        <button className="msg-action-btn"
                                            onClick={(e) => { e.stopPropagation(); setPickerFor((v) => v === msgId ? null : msgId); }}
                                            title="React">
                                            <SmileyPlusIcon />
                                        </button>
                                        {(m.type === "CHAT" || m.type === "FILE") && (
                                            <button className="msg-action-btn"
                                                onClick={() => {
                                                    setReplyTo({ messageId: msgId, sender: m.sender, content: m.content || m.fileName });
                                                    inputRef.current?.focus();
                                                }}
                                                title="Reply">
                                                <ReplyIcon />
                                            </button>
                                        )}
                                        {pickerFor === msgId && (
                                            <div className="emoji-picker" onClick={(e) => e.stopPropagation()}>
                                                {REACTION_EMOJIS.map((emoji) => (
                                                    <button key={emoji} className="emoji-picker__btn"
                                                        onClick={(e) => sendReaction(msgId, emoji, e)}>
                                                        {emoji}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}

                {/* Typing indicator */}
                {typingLabel && (
                    <div className="typing-indicator">
                        <span className="typing-indicator__dots"><span /><span /><span /></span>
                        <span className="typing-indicator__label">{typingLabel}...</span>
                    </div>
                )}

                <div ref={messagesEndRef} />
            </div>

            {/* ── Scroll-to-bottom button ── */}
            {showScrollBtn && (
                <button className="scroll-btn" onClick={scrollToBottom} title="Scroll to bottom">
                    <ChevronDownIcon />
                </button>
            )}

            {/* ── Reply preview bar ── */}
            {replyTo && (
                <div className="reply-bar">
                    <div className="reply-bar__content">
                        <span className="reply-bar__label">replying to </span>
                        <span className="reply-bar__sender">{replyTo.sender}</span>
                        <span className="reply-bar__preview">{truncate(replyTo.content, 60)}</span>
                    </div>
                    <button className="reply-bar__close" onClick={() => setReplyTo(null)} title="Cancel reply">
                        <CloseIcon />
                    </button>
                </div>
            )}

            {/* ── Input Bar ── */}
            <div className="chat-input-bar">
                <input ref={fileInputRef} type="file" className="chat-input-bar__file-input" onChange={handleFileSelect} tabIndex={-1} />
                <button className="chat-input-bar__attach" onClick={() => fileInputRef.current?.click()}
                    disabled={uploading} title="Attach file">
                    {uploading ? <span className="upload-spinner" /> : <PaperclipIcon />}
                </button>
                <div className="chat-input-bar__field">
                    <input ref={inputRef} id="chat-message-input" className="chat-input-bar__input"
                        value={input} onChange={handleInputChange} onKeyDown={handleKeyDown}
                        placeholder="transmit message..." autoFocus maxLength={MAX_CHARS} />
                    {input.length > 0 && (
                        <span className="char-counter" style={{ color: charColor }}>{remaining}</span>
                    )}
                </div>
                <button id="chat-send-button" className="chat-input-bar__send" onClick={sendMessage} title="Send">
                    <SendIcon />
                </button>
            </div>
        </div>
    );
}
