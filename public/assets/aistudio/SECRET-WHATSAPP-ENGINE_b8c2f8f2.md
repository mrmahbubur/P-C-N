# SECRET WHATSAPP — ENGINE INSTRUCTIONS (one file)

Paste this whole file into Google AI Studio (Build mode) as the app prompt.
Build ONE complete web app (PWA, mobile-first) named **Secret WhatsApp**.
Use the free tier only: React + Vite + Tailwind, Firebase Spark plan (Auth, Firestore), Web Crypto API. No paid services.

---

## 1. IDENTITY (no phone, no email)
- First launch: generate a random **Secret ID** (12 chars, A-Z 2-9, no confusing letters, shown as XXXX-XXXX-XXXX).
- User picks a display name (optional) and avatar color. Nothing else is collected.
- Use Firebase **Anonymous Auth**. Map uid -> Secret ID in `users/{secretId}`.
- "Add contact" = enter a friend's Secret ID or scan/show their QR code.
- Show my ID with Copy, Share and QR buttons. Allow "Regenerate ID" (wipes all chats after confirm).

## 2. END-TO-END ENCRYPTION (real, client-side)
All crypto runs in the browser with the Web Crypto API. The server only ever sees ciphertext.
1. On first launch generate an **ECDH P-256** key pair. Store the private key in **IndexedDB as a non-extractable CryptoKey**. Publish only the public key (JWK) in `users/{secretId}.publicKey`.
2. For each chat derive a shared secret: `ECDH(myPrivate, theirPublic)` -> HKDF-SHA256 (salt = sorted pair of IDs, info = "SW-chat-v1") -> **AES-256-GCM** key.
3. Every message: random 12-byte IV, encrypt, store `{iv, ciphertext, sender, ts, type}`. Never store plaintext, anywhere.
4. Show a **Safety Number** (SHA-256 of both public keys, shown as 6 groups of 5 digits + QR) so users can verify no one is in the middle. Warn loudly if a contact's public key changes.
5. Forward secrecy upgrade: rotate a per-session ratchet key every 50 messages or 24 hours (simple symmetric ratchet: `next = HKDF(current, "ratchet")`, delete old key).
6. Encrypt media (images, voice notes, files) with a fresh AES-GCM key per file; send that key inside the encrypted message.

## 3. APP LOCK AND LOCAL SECURITY
- Optional **PIN (6 digits)** or biometric (WebAuthn) lock on open and after 1 minute in background.
- Encrypt IndexedDB data at rest with a key derived from the PIN (PBKDF2, 310,000 iterations, SHA-256).
- Wrong PIN 5 times -> 30 s lockout, doubling each time. Optional "wipe after 10 failures".
- **Panic button**: triple-tap logo (or hidden gesture) instantly wipes local keys and chats.
- Block screenshots hint: hide chat content when the tab loses focus (blur overlay). Say honestly that browsers cannot fully prevent screenshots.
- Disguise mode: optional fake "Calculator" or "Notes" screen that opens the app only after secret code.
- No analytics, no trackers, no third-party scripts, strict CSP header, no `eval`, sanitize all rendered text (never use `dangerouslySetInnerHTML`).

## 4. WHATSAPP-LIKE FEATURES (build all)
**Chat list**: avatar, name, last message preview (decrypted locally), time, unread badge, pin, mute, archive, search, swipe actions.
**Chat screen**: bubbles (sent right/green, received left/white), date separators, ticks (sent / delivered / read), typing indicator, online / last seen (toggle to hide), reply-to, forward, copy, delete for me, delete for everyone, edit (15 min), emoji reactions, long-press menu, scroll-to-bottom button, link detection.
**Media**: images (compress client-side to under 300 KB, then encrypt), voice notes (MediaRecorder, waveform, speed 1x/1.5x/2x), small files (under 700 KB), camera capture.
**Security-specific**:
- **Disappearing messages** per chat: Off / 1 hour / 24 hours / 7 days. Delete on both devices and from Firestore (client deletes on read + a scheduled cleanup rule, see section 6).
- **View-once** images and messages.
- **Secret chat lock**: individual chats can be locked behind PIN.
- Block / unblock ID, report none (no moderation server; blocking is local + server-enforced).
- Message requests: unknown IDs must be accepted before chatting.
**Groups** (phase 2): up to 50 members, per-group AES key distributed by encrypting it separately to each member's public key; rekey when someone leaves.
**Calls** (phase 3, optional): WebRTC audio/video using free Google STUN. Signaling through Firestore (encrypted). Tell the user honestly that calls behind strict mobile networks may fail without a paid TURN server.
**Other**: dark/light theme, wallpaper picker, font size, notification sound, PWA install, offline queue (send when back online), export/import encrypted backup file (protected by a passphrase).

## 5. DATA MODEL (Firestore)
```
users/{secretId}            { uid, displayName, publicKey(JWK), createdAt, lastSeen, avatarColor }
chats/{chatId}              { members:[idA,idB], createdAt, disappearAfter }   // chatId = sorted ids joined by "_"
chats/{chatId}/messages/{m} { sender, iv, ct, type, ts, expireAt, readBy:[], replyTo }
requests/{secretId}/{from}  { from, ts, status }
blocks/{secretId}/{blocked} { ts }
```
Never store names of files, captions or any plaintext in Firestore. Message `type` is the only metadata (text/image/voice/file).

## 6. FIRESTORE SECURITY RULES (write and show these)
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function me() { return get(/databases/$(db)/documents/uidmap/$(request.auth.uid)).data.secretId; }
    match /users/{id} {
      allow read: if request.auth != null;
      allow create, update: if request.auth != null && me() == id;
    }
    match /chats/{chatId} {
      allow read, create: if request.auth != null && me() in resource.data.members;
      match /messages/{m} {
        allow read: if request.auth != null && me() in get(/databases/$(db)/documents/chats/$(chatId)).data.members;
        allow create: if request.auth != null && request.resource.data.sender == me()
                      && request.resource.size() < 800000;
        allow update: if request.auth != null && me() in get(/databases/$(db)/documents/chats/$(chatId)).data.members
                      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['readBy']);
        allow delete: if request.auth != null && (resource.data.sender == me());
      }
    }
  }
}
```
Add TTL policy on `messages.expireAt` in the Firebase console (free) so expired messages auto-delete.
Also enable Firebase **App Check** if available. Rate-limit sending in the client (max 20 msgs / 10 s).

## 7. UI / UX
- Look and feel like WhatsApp: green header, chat wallpaper, rounded bubbles, bottom input bar with emoji, attach, mic.
- Splash name: **Secret WhatsApp** with a lock icon. Tagline: "Only you and your friend can read this."
- Mobile first (360 px), works on desktop with two-pane layout.
- Bengali + English language switch. All strings in one `i18n` object.
- Onboarding in 3 screens: your ID, how encryption works, set PIN.
- Settings: Profile, Privacy (last seen, read receipts, who can message me), Security (PIN, biometric, safety numbers, panic wipe, disguise mode), Chats (theme, wallpaper), Storage, Backup, About.

## 8. AUTOMATION INSIDE THE APP (user has no time to maintain it)
- **Self-healing**: wrap every Firestore call in retry with exponential backoff; on failure queue locally and retry. Global error boundary that shows "Reconnecting..." and recovers without reload.
- **Auto cleanup on every app open**: delete expired messages, orphaned media, stale requests older than 30 days.
- **Auto key repair**: if decrypt fails, re-fetch the contact's public key; if still failing, show "Re-verify safety number" instead of crashing.
- **Remote config without republishing**: read `config/app` from Firestore (feature flags, maintenance banner, max file size, min app version). Change values in the Firebase console and every user gets them instantly. Include a kill-switch flag `readOnly` and a banner message.
- **Auto update**: PWA service worker checks for a new version on each open and refreshes silently.
- **Health self-check screen** (Settings > Diagnostics): tests Firestore connection, key presence, IndexedDB, clock skew, and shows green/red.
- **Optional admin panel** at `#/admin`, only for the admin's Secret ID in `config/app.adminIds`: shows counts of users and chats (numbers only, never content), edit config, toggle flags.

## 9. BUILD ORDER (do in this order, test each)
1. Identity + Firebase anonymous auth + key generation
2. Add contact by ID + message requests
3. E2E text chat with ticks and typing indicator
4. PIN lock, panic wipe, safety numbers
5. Images, voice notes, disappearing and view-once
6. Chat list features, search, themes, i18n
7. Automation and remote config (section 8)
8. Security rules, TTL, CSP, PWA
9. Groups, then calls (optional)

## 10. TESTS THE APP MUST PASS
- Two browsers with different IDs can chat; open Firestore console and confirm every message is unreadable ciphertext.
- Changing one byte of `ct` makes decrypt fail gracefully (GCM auth).
- A third user cannot read chat documents.
- After panic wipe, no keys remain in IndexedDB and old chats cannot be opened.
- Airplane mode: messages queue and send when online.

## 11. HONEST LIMITS (show in About screen)
- Metadata (who talks to whom, when) is visible to the server; content is not.
- If a device is stolen unlocked, chats are readable. Use the PIN.
- Browser apps cannot block screenshots or guarantee deletion on the other person's device.
- This is not audited. Do not use it where lives depend on it.

## 12. OUTPUT RULES FOR THE BUILDER (AI Studio)
- Deliver full working code, not stubs. Single codebase, clear folders: `crypto/`, `firebase/`, `ui/`, `store/`, `i18n/`.
- Put all Firebase keys in one `firebaseConfig` object and tell me exactly where to paste mine, plus the exact console steps (enable Anonymous Auth, create Firestore, paste rules, add TTL).
- Do not invent your own crypto. Use only Web Crypto API primitives named above.
- After building, list what is done, what is partial, and what is missing.
