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
function TerminalIcon() {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="4 17 10 11 4 5"></polyline>
            <line x1="12" y1="19" x2="20" y2="19"></line>
        </svg>
    );
}
function HamburgerIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
    );
}
function CopyIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
    );
}

// ─── Main Component ──────────────────────────────────────────
export default function Chat() {
    // ── Pre-join ──────────────────────────────────────────────
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [joined, setJoined] = useState(false);
    const [token, setToken] = useState(localStorage.getItem("jwtToken") || null);
    const [loginError, setLoginError] = useState("");
    const [connected, setConnected] = useState(false);
    const [msg, setMsg] = useState("");
    const [uploading, setUploading] = useState(false);

    // ── Rooms & DM ───────────────────────────────────────────
    const [rooms, setRooms] = useState([]);           // RoomDto[]
    const [activeRoomId, setActiveRoomId] = useState("general");
    const [roomMessages, setRoomMessages] = useState({});  // { roomId: Message[] }
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newRoomName, setNewRoomName] = useState("");
    const [showDmModal, setShowDmModal] = useState(false);
    const [dmTarget, setDmTarget] = useState("");
    const [availableUsers, setAvailableUsers] = useState([]);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [joinCode, setJoinCode] = useState("");
    const [lastCreatedRoom, setLastCreatedRoom] = useState(null);
    const [copyMessage, setCopyMessage] = useState("");

    // Typing indicator (per-room)
    const [typingUsers, setTypingUsers] = useState(new Set());
    const [onlineCount, setOnlineCount] = useState(0);
    const [showScrollBtn, setShowScrollBtn] = useState(false);

    // ── Feature: reactions — map of messageId → { emoji: [names] }
    const [reactions, setReactions] = useState({});
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [replyTo, setReplyTo] = useState(null);
    const [readIds, setReadIds] = useState(new Set());
    const [hoveredId, setHoveredId] = useState(null);
    const [pickerFor, setPickerFor] = useState(null);
    const [unreadCounts, setUnreadCounts] = useState({}); // { roomId: count }

    // ── Derived room info ──────────────────────────────────────
    const activeRoom = rooms.find(r => r.id === activeRoomId);
    const activeRoomLabel = activeRoom
        ? (activeRoom.type === "DM" ? activeRoom.name : activeRoom.name)
        : activeRoomId;
    const activeRoomType = activeRoom?.type || "ROOM";
    const groupRooms = rooms.filter(r => r.type === "ROOM");
    const dmRooms = rooms.filter(r => r.type === "DM");

    const activeRoomIdRef = useRef(activeRoomId);
    useEffect(() => { activeRoomIdRef.current = activeRoomId; }, [activeRoomId]);

    useEffect(() => {
        if (!copyMessage) return;
        const id = setTimeout(() => setCopyMessage(""), 2000);
        return () => clearTimeout(id);
    }, [copyMessage]);

    const clientRef = useRef(null);
    const messagesEndRef = useRef(null);
    const messagesAreaRef = useRef(null);
    const fileInputRef = useRef(null);
    const typingTimerRef = useRef(null);
    const typingClearRef = useRef({});
    const searchInputRef = useRef(null);
    const inputRef = useRef(null);
    const unreadRef = useRef(0);
    const roomSubsRef = useRef({});  // track per-room STOMP subscriptions

    // Current room's messages
    const messages = roomMessages[activeRoomId] || [];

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
    }, [joined, activeRoomId]);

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

    // ── Helper: subscribe to a room's STOMP topic ─────────────
    const subscribeToRoom = useCallback((client, roomId) => {
        if (roomSubsRef.current[roomId]) return; // already subscribed
        const sub = client.subscribe(`/topic/room/${roomId}`, (stompMsg) => {
            const body = JSON.parse(stompMsg.body);
            const rid = body.roomId || roomId;

            if (body.type === "TYPING") {
                if (body.sender === name) return;
                setTypingUsers(prev => { const n = new Set(prev); n.add(body.sender); return n; });
                clearTimeout(typingClearRef.current[body.sender]);
                typingClearRef.current[body.sender] = setTimeout(() => {
                    setTypingUsers(prev => { const n = new Set(prev); n.delete(body.sender); return n; });
                }, 2500);
                return;
            }
            if (body.type === "JOIN" || body.type === "LEAVE") {
                if (body.users) setOnlineCount(body.users.length);
                body.timestamp = Date.now();
                setRoomMessages(prev => ({ ...prev, [rid]: [...(prev[rid] || []), body] }));
                return;
            }
            if (body.type === "REACTION") {
                const { messageId, emoji, sender } = body;
                setReactions(prev => {
                    const mr = { ...(prev[messageId] || {}) };
                    const voters = new Set(mr[emoji] || []);
                    if (voters.has(sender)) voters.delete(sender);
                    else voters.add(sender);
                    if (voters.size === 0) delete mr[emoji];
                    else mr[emoji] = [...voters];
                    return { ...prev, [messageId]: mr };
                });
                return;
            }
            if (body.type === "READ") {
                if (body.sender !== name) setReadIds(prev => new Set([...prev, body.messageId]));
                return;
            }
            // CHAT / FILE
            body.timestamp = body.timestamp || Date.now();
            setRoomMessages(prev => ({ ...prev, [rid]: [...(prev[rid] || []), body] }));
            if (body.sender !== name && body.type !== "JOIN") {
                if (rid !== activeRoomIdRef.current) {
                    setUnreadCounts(prev => ({ ...prev, [rid]: (prev[rid] || 0) + 1 }));
                }

                if (!document.hasFocus()) {
                    unreadRef.current += 1;
                    document.title = `(${unreadRef.current}) New message — WebSocks`;
                }
                if (document.hidden) playBeep();
            }
        });
        roomSubsRef.current[roomId] = sub;
    }, [name]);

    // ── WebSocket ─────────────────────────────────────────────
    useEffect(() => {
        if (!joined || !name.trim() || !token) return;

        const client = new Client({
            webSocketFactory: () => new SockJs("http://localhost:8080/ws"),
            connectHeaders: { Authorization: `Bearer ${token}` },
            onConnect: async () => {
                setConnected(true);

                // Fetch rooms from API
                try {
                    const res = await fetch("http://localhost:8080/api/rooms", {
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    if (res.ok) {
                        const roomList = await res.json();
                        setRooms(roomList);
                        // Subscribe to each room
                        roomList.forEach(r => subscribeToRoom(client, r.id));
                    }
                } catch (e) { console.error("Failed to fetch rooms", e); }

                // Subscribe to room creation events
                client.subscribe("/topic/rooms", (stompMsg) => {
                    const event = JSON.parse(stompMsg.body);
                    if (event.action === "ROOM_CREATED" && event.room) {
                        const shouldSee = Array.isArray(event.room.members) && event.room.members.includes(name);
                        if (!shouldSee) return;
                        setRooms(prev => {
                            if (prev.find(r => r.id === event.room.id)) return prev;
                            return [...prev, event.room];
                        });
                        subscribeToRoom(client, event.room.id);
                    }
                });

                // Subscribe to Pattern 2 direct messages (/user/queue/messages)
                client.subscribe("/user/queue/messages", (stompMsg) => {
                    const body = JSON.parse(stompMsg.body);

                    // Reconstruct DM ID from sender & recipient to route it to the correct local room state
                    const rid = body.roomId || (
                        body.sender < body.recipient
                            ? `dm-${body.sender}--${body.recipient}`
                            : `dm-${body.recipient}--${body.sender}`
                    );

                    body.roomId = rid; // Ensure it has the roomId locally

                    if (body.type === "TYPING") {
                        if (body.sender === name) return;
                        setTypingUsers(prev => { const n = new Set(prev); n.add(body.sender); return n; });
                        clearTimeout(typingClearRef.current[body.sender]);
                        typingClearRef.current[body.sender] = setTimeout(() => {
                            setTypingUsers(prev => { const n = new Set(prev); n.delete(body.sender); return n; });
                        }, 2500);
                        return;
                    }
                    if (body.type === "REACTION") {
                        const { messageId, emoji, sender } = body;
                        setReactions(prev => {
                            const mr = { ...(prev[messageId] || {}) };
                            const voters = new Set(mr[emoji] || []);
                            if (voters.has(sender)) voters.delete(sender);
                            else voters.add(sender);
                            if (voters.size === 0) delete mr[emoji];
                            else mr[emoji] = [...voters];
                            return { ...prev, [messageId]: mr };
                        });
                        return;
                    }
                    if (body.type === "READ") {
                        if (body.sender !== name) setReadIds(prev => new Set([...prev, body.messageId]));
                        return;
                    }

                    // CHAT / FILE
                    body.timestamp = body.timestamp || Date.now();
                    setRoomMessages(prev => ({ ...prev, [rid]: [...(prev[rid] || []), body] }));
                    if (body.sender !== name) {
                        if (rid !== activeRoomIdRef.current) {
                            setUnreadCounts(prev => ({ ...prev, [rid]: (prev[rid] || 0) + 1 }));
                        }

                        if (!document.hasFocus()) {
                            unreadRef.current += 1;
                            document.title = `(${unreadRef.current}) New message — WebSocks`;
                        }
                        if (document.hidden) playBeep();
                    }
                });

                // Subscribe to incoming DM creations (when someone DMs us)
                client.subscribe("/user/queue/dm-created", (stompMsg) => {
                    const dm = JSON.parse(stompMsg.body);
                    setRooms(prev => {
                        if (prev.find(r => r.id === dm.id)) return prev;
                        return [...prev, dm];
                    });
                    subscribeToRoom(client, dm.id);
                });

                // Send JOIN to the active room
                client.publish({
                    destination: `/app/room/${activeRoomId}`,
                    body: JSON.stringify({ type: "JOIN", messageId: genId() }),
                });
            },
            onDisconnect: () => setConnected(false),
        });

        client.activate();
        clientRef.current = client;

        const sendLeave = () => {
            if (clientRef.current?.connected) {
                clientRef.current.publish({
                    destination: `/app/room/${activeRoomId}`,
                    body: JSON.stringify({ type: "LEAVE", messageId: genId() }),
                });
            }
        };
        window.addEventListener("beforeunload", sendLeave);
        return () => {
            window.removeEventListener("beforeunload", sendLeave);
            sendLeave();
            // Unsubscribe all room subs
            Object.values(roomSubsRef.current).forEach(s => { try { s.unsubscribe(); } catch (_) { } });
            roomSubsRef.current = {};
            client.deactivate();
        };
    }, [joined, name, token]);

    // ── Send message ──────────────────────────────────────────
    const sendMessage = () => {
        if (!msg.trim() || !clientRef.current?.connected) return;
        const msgId = genId();

        const isDm = activeRoom?.type === "DM";
        const dest = isDm ? "/app/private" : `/app/room/${activeRoomId}`;
        const recipient = isDm ? activeRoom.members.find(m => m !== name) : null;

        clientRef.current.publish({
            destination: dest,
            body: JSON.stringify({
                content: msg, type: "CHAT", timestamp: Date.now(),
                messageId: msgId, roomId: activeRoomId,
                recipient,
                replyToSender: replyTo ? replyTo.sender : null,
                replyToContent: replyTo ? replyTo.content : null,
            }),
        });
        setMsg("");
        setReplyTo(null);
        clearTimeout(typingTimerRef.current);
    };

    // ── Typing ────────────────────────────────────────────────
    const handleTyping = (e) => {
        setMsg(e.target.value);
        if (!clientRef.current?.connected) return;

        const isDm = activeRoom?.type === "DM";
        const dest = isDm ? "/app/private" : `/app/room/${activeRoomId}`;
        const recipient = isDm ? activeRoom.members.find(m => m !== name) : null;

        clientRef.current.publish({
            destination: dest,
            body: JSON.stringify({ type: "TYPING", messageId: genId(), roomId: activeRoomId, recipient }),
        });
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = setTimeout(() => { }, 2000);
    };

    // ── Feature: Read receipts
    const markAsRead = useCallback((mId) => {
        if (!mId || readIds.has(mId) || !clientRef.current?.connected) return;
        setReadIds(prev => { const n = new Set(prev); n.add(mId); return n; });

        const isDm = activeRoom?.type === "DM";
        const dest = isDm ? "/app/private" : `/app/room/${activeRoomId}`;
        const recipient = isDm ? activeRoom.members.find(m => m !== name) : null;

        clientRef.current.publish({
            destination: dest,
            body: JSON.stringify({ messageId: mId, type: "READ", roomId: activeRoomId, recipient }),
        });
    }, [readIds, activeRoom, name]);

    // ── File upload ───────────────────────────────────────────
    const handleFileSelect = async (e) => {
        const file = e.target.files[0];
        if (!file || !clientRef.current?.connected) return;
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const res = await fetch("http://localhost:8080/api/files/upload", {
                method: "POST",
                body: formData,
                headers: { "Authorization": `Bearer ${token}` }
            });
            if (!res.ok) throw new Error("Upload failed");
            const data = await res.json();
            const msgId = genId();

            const isDm = activeRoom?.type === "DM";
            const dest = isDm ? "/app/private" : `/app/room/${activeRoomId}`;
            const recipient = isDm ? activeRoom.members.find(m => m !== name) : null;

            clientRef.current.publish({
                destination: dest,
                body: JSON.stringify({
                    content: data.fileName, type: "FILE", messageId: msgId,
                    roomId: activeRoomId, recipient,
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
    const handleReaction = (mId, emoji) => {
        if (!clientRef.current?.connected) return;

        const isDm = activeRoom?.type === "DM";
        const dest = isDm ? "/app/private" : `/app/room/${activeRoomId}`;
        const recipient = isDm ? activeRoom.members.find(m => m !== name) : null;

        clientRef.current.publish({
            destination: dest,
            body: JSON.stringify({ messageId: mId, type: "REACTION", emoji, roomId: activeRoomId, recipient }),
        });
        setPickerFor(null);
    };

    // ── Room management ───────────────────────────────────────
    const createRoom = async () => {
        if (!newRoomName.trim()) return;
        try {
            const res = await fetch("http://localhost:8080/api/rooms", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ name: newRoomName }),
            });
            if (res.ok) {
                const room = await res.json();
                if (clientRef.current?.connected) subscribeToRoom(clientRef.current, room.id);
                setRooms(prev => {
                    const exists = prev.find(r => r.id === room.id);
                    return exists ? prev : [...prev, room];
                });
                setActiveRoomId(room.id);
                setLastCreatedRoom(room);
                setNewRoomName("");
                setShowCreateModal(false);
            }
        } catch (e) { console.error("Create room error:", e); }
    };

    const startDm = async (targetUser) => {
        const target = targetUser || dmTarget.trim();
        if (!target || target === name) return;
        try {
            const res = await fetch(`http://localhost:8080/api/rooms/dm/${target}`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
                const dm = await res.json();
                setRooms(prev => prev.find(r => r.id === dm.id) ? prev : [...prev, dm]);
                if (clientRef.current?.connected) subscribeToRoom(clientRef.current, dm.id);
                setActiveRoomId(dm.id);
                setDmTarget("");
                setShowDmModal(false);
            }
        } catch (e) { console.error("DM error:", e); }
    };

    const openDmModal = async () => {
        setShowDmModal(true);
        try {
            const res = await fetch("http://localhost:8080/api/rooms/users", {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) setAvailableUsers(await res.json());
        } catch (e) { console.error("Fetch users error:", e); }
    };

    const switchRoom = (roomId) => {
        setActiveRoomId(roomId);
        setTypingUsers(new Set());
        setSearchOpen(false);
        setSearchQuery("");
        setReplyTo(null);
        setUnreadCounts(prev => {
            const next = { ...prev };
            delete next[roomId];
            return next;
        });
        // Send JOIN to the new room
        if (clientRef.current?.connected) {
            clientRef.current.publish({
                destination: `/app/room/${roomId}`,
                body: JSON.stringify({ type: "JOIN", messageId: genId(), roomId }),
            });
        }
    };

    // ── Login/Logout ──────────────────────────────────────────
    const handleLogin = async (e) => {
        e.preventDefault();
        setLoginError("");
        try {
            const res = await fetch("http://localhost:8080/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: name, password }),
            });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.message || "Login failed");
            }
            const data = await res.json();
            localStorage.setItem("jwtToken", data.token);
            setToken(data.token);
            setJoined(true);
        } catch (err) {
            console.error("Login error:", err);
            setLoginError(err.message);
        }
    };

    const handleLogout = () => {
        if (clientRef.current?.connected) {
            clientRef.current.publish({
                destination: `/app/room/${activeRoomId}`,
                body: JSON.stringify({ type: "LEAVE", messageId: genId() }),
            });
            clientRef.current.deactivate();
        }
        localStorage.removeItem("jwtToken");
        setToken(null);
        setJoined(false);
        setName("");
        setPassword("");
        setRoomMessages({});
        setRooms([]);
        setActiveRoomId("general");
        setTypingUsers(new Set());
        setOnlineCount(0);
        setReactions({});
        setSearchOpen(false);
        setSearchQuery("");
        setReplyTo(null);
        setReadIds(new Set());
        setHoveredId(null);
        setPickerFor(null);
        setUnreadCounts({});
        setLoginError("");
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
    const remaining = MAX_CHARS - msg.length;
    const charColor = remaining < 20 ? "var(--danger)" : remaining < 60 ? "var(--amber)" : "var(--dust)";

    // ════════════════════════════════════════════════════════
    //  JOIN SCREEN
    // ════════════════════════════════════════════════════════
    if (!joined || !token) {
        return (
            <div className="join-screen">
                <form className="join-card" onSubmit={handleLogin}>
                    <div className="join-logo">WS</div>
                    <p className="join-sub">
                        Welcome back. Identify yourself
                        <span className="join-sub-cursor">_</span>
                    </p>
                    <input
                        className="join-input"
                        autoFocus
                        placeholder="USERNAME / ID"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={20}
                    />
                    <input
                        className="join-input auth-password"
                        type="password"
                        placeholder="PASSWORD"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    {loginError && <div className="join-error" style={{ color: "var(--red)", fontSize: "12px", textAlign: "center", marginTop: "-8px" }}>{loginError}</div>}
                    <button className="join-btn" type="submit" disabled={!name.trim() || !password.trim()}>INITIALIZE CONNECTION</button>
                </form>
            </div>
        );
    }

    // ════════════════════════════════════════════════════════
    //  CHAT VIEW
    // ════════════════════════════════════════════════════════
    return (
        <div className="chat-layout">

            {/* ── Sidebar ── */}
            <div className={`sidebar ${sidebarCollapsed ? "sidebar--collapsed" : ""}`}>
                <div className="sidebar__header">
                    {!sidebarCollapsed && (
                        <>
                            <span className="sidebar__logo">WS</span>
                            <span className="sidebar__title">WebSocks</span>
                        </>
                    )}
                    <button className="sidebar__toggle" onClick={() => setSidebarCollapsed(v => !v)} title={sidebarCollapsed ? "Expand" : "Collapse"}>
                        {sidebarCollapsed ? <HamburgerIcon /> : "←"}
                    </button>
                </div>

                {!sidebarCollapsed && (
                    <>
                        {/* Rooms section */}
                        <div className="sidebar__section">
                            <div className="sidebar__section-head">
                                <span>ROOMS</span>
                                <div style={{ display: "flex", gap: 4 }}>
                                    <button className="sidebar__add-btn" onClick={() => setShowCreateModal(true)} title="Create room">+</button>
                                </div>
                            </div>
                            {copyMessage && (
                                <div className="sidebar__copy-message">
                                    {copyMessage}
                                </div>
                            )}
                            {lastCreatedRoom && (
                                <div className="sidebar__room-created">
                                    <div className="sidebar__room-created-label">room created</div>
                                    <div className="sidebar__room-created-name">{lastCreatedRoom.name}</div>
                                    <div className="sidebar__room-created-code-row">
                                        <span className="sidebar__room-created-code">{lastCreatedRoom.code}</span>
                                        <button
                                            className="sidebar__room-created-copy"
                                            onClick={() => {
                                                if (lastCreatedRoom?.code) {
                                                    navigator.clipboard?.writeText(lastCreatedRoom.code);
                                                }
                                                setLastCreatedRoom(null);
                                                setCopyMessage("Code copied");
                                            }}
                                            title="Copy code"
                                        >
                                            <CopyIcon />
                                        </button>
                                    </div>
                                </div>
                            )}
                            <div className="sidebar__join-row">
                                <input
                                    className="sidebar__join-input"
                                    placeholder="enter room code"
                                    value={joinCode}
                                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                                />
                                <button
                                    className="sidebar__join-btn"
                                    disabled={!joinCode.trim()}
                                    onClick={async () => {
                                        try {
                                            const res = await fetch("http://localhost:8080/api/rooms/join", {
                                                method: "POST",
                                                headers: {
                                                    "Content-Type": "application/json",
                                                    Authorization: `Bearer ${token}`,
                                                },
                                                body: JSON.stringify({ code: joinCode.trim() }),
                                            });
                                            if (res.ok) {
                                                const room = await res.json();
                                                setRooms(prev => {
                                                    const exists = prev.find(r => r.id === room.id);
                                                    return exists ? prev : [...prev, room];
                                                });
                                                if (clientRef.current?.connected) {
                                                    subscribeToRoom(clientRef.current, room.id);
                                                }
                                                setActiveRoomId(room.id);
                                                setJoinCode("");
                                            } else {
                                                // simple feedback via clearing + placeholder hint
                                                setJoinCode("");
                                            }
                                        } catch (e) {
                                            console.error("Join room error", e);
                                            setJoinCode("");
                                        }
                                    }}
                                >
                                    Join
                                </button>
                            </div>
                            {groupRooms.map(r => (
                                <div key={r.id} className="sidebar__item-wrap">
                                    <button
                                        className={`sidebar__item ${r.id === activeRoomId ? "sidebar__item--active" : ""}`}
                                        onClick={() => switchRoom(r.id)}
                                        title={r.code ? `Code: ${r.code}` : r.name}
                                    >
                                        <span className="sidebar__item-icon">#</span>
                                        <span className="sidebar__item-name">{r.name}</span>
                                        {unreadCounts[r.id] > 0 && (
                                            <span className="sidebar__item-badge">{unreadCounts[r.id]}</span>
                                        )}
                                    </button>
                                    {r.code && (
                                        <button
                                            className="sidebar__item-code-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                navigator.clipboard?.writeText(r.code);
                                                setCopyMessage("Code copied");
                                            }}
                                            title={`Copy code ${r.code}`}
                                        >
                                            <CopyIcon />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* DM section */}
                        <div className="sidebar__section">
                            <div className="sidebar__section-head">
                                <span>DIRECT MESSAGES</span>
                                <button className="sidebar__add-btn" onClick={openDmModal} title="New DM">+</button>
                            </div>
                            {dmRooms.map(r => (
                                <button key={r.id}
                                    className={`sidebar__item ${r.id === activeRoomId ? "sidebar__item--active" : ""}`}
                                    onClick={() => switchRoom(r.id)}>
                                    <span className="sidebar__item-icon">@</span>
                                    <span className="sidebar__item-name">{r.name}</span>
                                    {unreadCounts[r.id] > 0 && <span className="sidebar__item-badge">{unreadCounts[r.id]}</span>}
                                </button>
                            ))}
                        </div>
                    </>
                )}

                {/* User info (always at bottom; hide logout when collapsed) */}
                <div className="sidebar__footer">
                    <div className="sidebar__user">
                        <div className="sidebar__user-avatar" style={{ backgroundColor: getAvatarColor(name) }}>
                            {getInitial(name)}
                        </div>
                        <span className="sidebar__user-name">{name}</span>
                    </div>
                    {!sidebarCollapsed && (
                        <button className="sidebar__logout" onClick={handleLogout} title="Logout">✕</button>
                    )}
                </div>
            </div>

            {/* ── Main Chat Area ── */}
            <div className="chat-main">

                {/* ── Header ── */}
                <div className="chat-header">
                    <div className="chat-header__left">
                        <span className="chat-header__room-label">{activeRoomType === "DM" ? "DM /" : "channel /"}</span>
                        <span className="chat-header__room-name">{activeRoomLabel}</span>
                    </div>
                    <div className="chat-header__right">
                        <button className={`header-icon-btn ${searchOpen ? "header-icon-btn--active" : ""}`}
                            onClick={() => { setSearchOpen(v => !v); setSearchQuery(""); }}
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
                                                            onClick={() => handleReaction(msgId, emoji)}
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
                                                            onClick={() => handleReaction(msgId, emoji)}>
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
                            value={msg} onChange={handleTyping} onKeyDown={handleKeyDown}
                            placeholder="transmit message..." autoFocus maxLength={MAX_CHARS} />
                        {msg.length > 0 && (
                            <span className="char-counter" style={{ color: charColor }}>{remaining}</span>
                        )}
                    </div>
                    <button id="chat-send-button" className="chat-input-bar__send" onClick={sendMessage} title="Send">
                        <SendIcon />
                    </button>
                </div>

            </div>{/* end .chat-main */}

            {/* ── Create Room Modal ── */}
            {showCreateModal && (
                <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <h3 className="modal__title">Create Room</h3>
                        <input className="modal__input" autoFocus placeholder="Room name"
                            value={newRoomName} onChange={e => setNewRoomName(e.target.value)}
                            onKeyDown={e => e.key === "Enter" && createRoom()} />
                        <div className="modal__actions">
                            <button className="modal__btn modal__btn--cancel" onClick={() => setShowCreateModal(false)}>Cancel</button>
                            <button className="modal__btn modal__btn--confirm" onClick={createRoom} disabled={!newRoomName.trim()}>Create</button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── New DM Modal ── */}
            {showDmModal && (
                <div className="modal-overlay" onClick={() => setShowDmModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <h3 className="modal__title">New Direct Message</h3>
                        {availableUsers.length === 0 ? (
                            <p style={{ color: "var(--dust)", fontSize: "var(--fs-sm)" }}>No other users found</p>
                        ) : (
                            <div className="dm-user-list">
                                {availableUsers.map(u => (
                                    <button key={u} className="dm-user-list__item" onClick={() => startDm(u)}>
                                        <div className="dm-user-list__avatar" style={{ backgroundColor: getAvatarColor(u) }}>
                                            {getInitial(u)}
                                        </div>
                                        <span>{u}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="modal__actions" style={{ marginTop: "var(--sp-4)" }}>
                            <button className="modal__btn modal__btn--cancel" onClick={() => setShowDmModal(false)}>Cancel</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
