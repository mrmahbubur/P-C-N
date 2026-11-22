# M R S — COMPLETE PRODUCTION COMMUNICATION PLATFORM
## A-to-Z System Architecture, WhatsApp-Style Features, Advanced Security, Real-Time Backend, Automation and Production Deployment

# MASTER COMMAND — EXISTING PROJECT UPGRADE

Upgrade the existing, published M R S website into a complete, production-grade private communication platform.

**Product name:** M R S  
**Product identity:** PRIVATE COMMUNICATION NETWORK  
**Platform:** Real browser-based website  
**Development environment:** Google AI Studio  
**Deployment:** Existing published website and hosting infrastructure  
**Application type:** Full-stack web communication system

This is a systematic upgrade of the existing application, not a request to create a new project.

The application must become a fully operational communication service for real registered users. Its functionality must be connected to the actual backend, database, authentication service, real-time messaging infrastructure, media storage, notification infrastructure, and communication services.

Do not deliver a mockup, prototype, frontend-only demonstration, simulated backend, or collection of nonfunctional interface elements.

Do not replace the existing working architecture unnecessarily.

Before modifying anything, inspect the entire existing project, identify its architecture, inspect the database and authentication configuration, and understand how the currently published website operates.

Preserve existing users, M R S IDs, conversations, messages, attachments, contacts, status records, and other valid user data.

Use safe migrations, backups, and backward-compatible upgrades.

Do not claim a feature is operational until it has passed its actual backend and real-device acceptance tests.

---

# SECTION 1 — CORE ARCHITECTURE

## 1. Establish a complete production architecture

Build the system using separate but integrated application layers.

### A. Frontend

The existing frontend is responsible for:

- User interface.
- Navigation.
- Account forms.
- Chat rendering.
- Message composition.
- Contact management.
- Call controls.
- Status viewing.
- Profile management.
- User privacy settings.
- Notification preferences.
- Client-side encryption and decryption where applicable.
- Secure interaction with authenticated backend services.

Use the existing React and TypeScript implementation if present.

Keep application components modular. Avoid putting the entire application into one component or duplicating business logic across screens.

### B. Authentication and identity

Responsible for:

- Account registration.
- Login and logout.
- M R S ID resolution.
- Email verification.
- Password recovery.
- Session management.
- Device registration.
- Account protection.
- Authentication authorization.

Use the existing Firebase Authentication implementation if that is the current provider.

### C. Backend services

Implement trusted backend services for:

- Conversation creation.
- Participant verification.
- Message authorization.
- Message persistence.
- Message delivery acknowledgements.
- Contact requests.
- Blocking.
- Status permissions.
- Notification dispatch.
- Call signaling.
- Account recovery.
- Abuse prevention.
- Secure administrative operations.
- Data retention and cleanup.

Use Cloud Functions, Cloud Run, or the existing secure backend infrastructure according to the current project.

Never trust a frontend request merely because the frontend is part of M R S.

### D. Database

Use the existing production database.

If Firestore is already in use, organize its collections and documents consistently.

Implement proper indexes, security rules, data validation, query limits, pagination, and retention policies.

### E. Private media storage

Use private object storage for:

- Profile images.
- Chat attachments.
- Voice messages.
- Status images.
- Status videos.
- Other authorized media.

Do not expose permanent public download URLs for private user content.

### F. Real-time communication

Use:

- Authenticated real-time database subscriptions for chat synchronization.
- WebRTC for audio and video.
- Authenticated signaling for calls.
- Web Push and service workers for background incoming-call notifications.
- Browser Notification API where supported.

### G. Deployment and operations

Connect the existing source repository, production hosting, automated tests, monitoring, backup system, and controlled deployment pipeline.

The website must remain a real website. Do not convert it into a native mobile application or a hybrid application.

A PWA installation option may be provided without changing the underlying platform.

---

# SECTION 2 — USER EXPERIENCE AND COMPLETE DESIGN

## 2. Main application layout

Create a clean, premium, familiar messaging interface inspired by the usability of WhatsApp.

Do not copy its logo, proprietary assets, or trademark identity.

Use the M R S visual identity.

### Desktop layout

Use three logical areas:

**Left area — Navigation and conversations**

- M R S logo.
- User profile.
- Search.
- New chat.
- Chat list.
- Navigation.
- Notification indicators.

**Center area — Active content**

- Selected conversation.
- Calls screen.
- Status screen.
- Contacts screen.
- Settings screen.

**Optional right area**

- Contact information.
- Media, links, and documents.
- Conversation-specific settings.
- Shared attachments.
- Search results.

The right panel should be optional and should not unnecessarily reduce the conversation area.

### Mobile layout

Design for Android Chrome and other modern mobile browsers.

Requirements:

- Single-screen navigation.
- Responsive header.
- Mobile-friendly bottom navigation.
- Full-screen chat.
- Correct virtual keyboard handling.
- Touch-friendly buttons.
- Safe-area support.
- Proper scrolling.
- Responsive media previews.
- Accessible modal dialogs.
- Reliable browser back navigation.

Do not allow the keyboard to cover the message composer.

### 3. Visual design system

Use a professional and consistent design system.

Suggested palette:

- Deep Navy: `#101C35`
- Near Black: `#111827`
- Electric Blue: `#2563EB`
- Cyan: `#22D3EE`
- White: `#FFFFFF`
- Background: `#F8FAFC`
- Secondary Text: `#64748B`
- Borders: `#E2E8F0`
- Success: `#16A34A`
- Warning: `#D97706`
- Error: `#DC2626`

Typography: Inter or an equivalent readable font.

Include:

- Light theme.
- Dark theme.
- Consistent spacing.
- Clear visual hierarchy.
- Proper contrast.
- Keyboard accessibility.
- Reduced-motion support.
- Accessible labels.
- Screen-reader-friendly controls.

Use genuine user profile photographs when provided. Otherwise, use initials as a fallback. Do not generate fake user identities or fake conversation content.

---

# SECTION 3 — REGISTRATION, IDENTITY AND AUTHENTICATION

## 4. M R S registration

Every user must create an individual M R S account.

Registration fields:

1. Unique M R S ID.
2. Display name.
3. Password.
4. Confirm password.
5. Recovery email.
6. Email verification.
7. Optional profile image.

Requirements:

- M R S IDs must be unique, case-insensitive.
- Normalize IDs on the backend.
- Validate IDs before account creation.
- Prevent duplicate account creation.
- Prevent automated account abuse.
- Verify recovery email ownership.
- Apply rate limits.
- Validate all inputs server-side.

Maintain a secure mapping between the public M R S ID and the internal authentication UID.

Never use display names as account identifiers.

Never allow users to choose or submit another person's internal UID as their identity.

## 5. Login and logout

Provide:

- M R S ID and password login.
- Secure session handling.
- Session expiration.
- Logout from current device.
- Logout from all devices.
- Session revocation.
- Reauthentication for sensitive changes.
- Login notifications.
- Suspicious login detection.
- Rate limiting.
- Temporary protection against repeated failed attempts.

Use the authentication provider's supported secure password management.

Never store plaintext passwords or create a homemade password authentication system.

## 6. Password recovery

Create a secure recovery workflow.

1. User enters their M R S ID.
2. Backend resolves the account privately.
3. Send a recovery link to the verified recovery email.
4. Use a single-use, time-limited reset token.
5. Verify the token on the backend.
6. Allow the user to set a new password.
7. Invalidate the recovery token.
8. Revoke or refresh sessions as appropriate.
9. Notify the verified recovery email.

Use neutral responses so attackers cannot discover whether an M R S ID exists.

Never reveal recovery email addresses publicly.

## 7. Two-factor authentication

Where supported, provide:

- Authenticator-app TOTP.
- Recovery codes.
- Optional passkey support.
- New-device verification.
- Sensitive-action reauthentication.

Recovery codes must be generated securely and stored as protected hashes or equivalent secure representations.

Do not make SMS the only second-factor option.

## 8. Device and session management

Provide a private security section where users can:

- View their active sessions.
- View registered devices.
- See recent login activity.
- Revoke an individual session.
- Sign out all other devices.
- Remove a trusted device.
- Receive a new-device login notification.

Do not reveal another user's device information.

---

# SECTION 4 — CONTACTS AND USER DISCOVERY

## 9. M R S ID-based contact discovery

Contact discovery must use the exact M R S ID.

Do not require telephone numbers.

Do not create a publicly searchable directory.

Provide:

- Search by exact M R S ID.
- Contact request.
- Accept request.
- Reject request.
- Cancel request.
- Remove contact.
- Block user.
- Unblock user.
- Contact profile.
- Contact privacy settings.

### Contact security

- Apply rate limits to ID lookups.
- Prevent bulk enumeration.
- Do not expose account recovery information.
- Do not expose private user data during lookup.
- Return only the minimum information necessary.
- Enforce authorization on the backend.
- Prevent blocked users from bypassing restrictions using alternate requests.

Use the internal authenticated UID for relationships and authorization.

The M R S ID is the public account identifier, not an authorization credential.

---

# SECTION 5 — PRIVATE ONE-TO-ONE MESSAGING

## 10. Conversation creation

Only approved contacts may initiate normal private conversations.

Create a deterministic conversation ID from the two authenticated user UIDs.

Normalize and sort the two participant identifiers before generating the ID.

Both participants must resolve to exactly the same conversation.

Never create duplicate conversations for the same participant pair.

The backend must verify membership before every protected operation.

No group chats or communities.

## 11. Real-time text messaging

Implement fully operational text messaging.

Features:

- Send text.
- Receive text.
- Emoji.
- Unicode support.
- Message replies.
- Message editing.
- Message deletion.
- Forwarding.
- Message reactions.
- Copy text.
- Message selection.
- Star messages.
- Pin messages.
- Search messages.
- Disappearing messages.
- Unread indicators.
- Read receipts.
- Delivery receipts.
- Message timestamps.
- Retry failed messages.
- Message pagination.

### Message sending workflow

When a user sends a message:

1. Validate authentication.
2. Verify conversation membership.
3. Verify recipient authorization.
4. Validate the message.
5. Generate a unique message ID.
6. Apply encryption if enabled.
7. Persist the message through the authorized backend operation.
8. Confirm successful persistence.
9. Update the sender's UI.
10. Deliver the message through real-time synchronization.
11. Update the recipient's unread count.
12. Record delivery and read acknowledgements separately.

Never display a message as successfully sent before the backend confirms persistence.

Prevent duplicate writes using unique message IDs and idempotency controls.

### Message receiving workflow

When the recipient is online:

- Deliver the new message through the authenticated real-time subscription.
- Update the active conversation.
- Update the chat list.
- Update the unread count.
- Apply read receipts only when appropriate.
- Avoid duplicate rendering.

When the recipient is offline:

- Retain the authorized message on the backend.
- Synchronize it when the recipient reconnects.
- Trigger an appropriate push notification if enabled.
- Never rely on the browser tab remaining open to preserve messages.

## 12. Message status

Implement actual message states:

- Pending.
- Sending.
- Sent.
- Delivered.
- Read.
- Failed.

A sent message means backend persistence has succeeded.

A delivered message requires an authenticated recipient-device acknowledgement.

A read message requires a valid read acknowledgement under the user's privacy settings.

Do not mark messages delivered merely because a database write succeeded.

## 13. Message editing and deletion

Support:

- Edit own messages.
- Delete for self.
- Delete for everyone where policy permits.
- Display edited indicator.
- Display deleted-message placeholder where appropriate.

Maintain necessary integrity and security audit information.

Do not silently rewrite message history.

Apply retention and deletion policies consistently to database records, search indexes, caches, and associated media.

Do not promise that deletion can erase copies already downloaded, exported, screenshotted, or stored on recipient devices.

## 14. Replies, reactions and forwarding

Allow users to:

- Reply to a specific message.
- Preview the replied-to message.
- React with emoji.
- Remove their own reaction.
- Forward an authorized message.
- See the original sender attribution where appropriate.

Forwarding must respect conversation access and encryption boundaries.

Do not forward messages to unauthorized users.

## 15. Disappearing messages

Provide optional disappearing-message durations.

Suggested options:

- 24 hours.
- 7 days.
- 90 days.

Define clearly when the timer begins.

Enforce expiration on the backend and remove expired content according to the retention policy.

Do not rely only on frontend timers.

Inform users that disappearing messages cannot guarantee deletion of external copies.

## 16. Chat organization

Provide:

- Archive.
- Unarchive.
- Pin.
- Unpin.
- Mute.
- Unmute.
- Mark unread.
- Clear conversation for self.
- Conversation search.
- Media and document view.
- Contact-specific settings.

Persist user-specific chat preferences separately from shared conversation data.

## 17. Typing indicators and presence

Provide optional:

- Typing.
- Recording voice message.
- Online.
- Last seen.

Presence information must respect user privacy settings.

Use short-lived presence records and server timestamps.

Do not use typing indicators as a reason to collect keystrokes or message content.

Do not use hidden tracking.

---

# SECTION 6 — MEDIA, DOCUMENTS AND VOICE MESSAGES

## 18. Attachments

Support authorized sharing of:

- PDF.
- DOC and DOCX.
- XLS and XLSX.
- PPT and PPTX.
- TXT.
- ZIP.
- JPG and JPEG.
- PNG.
- WebP.
- MP3.
- WAV.
- MP4.

Validate:

- File type.
- Actual file signature.
- File size.
- Upload permissions.
- Storage ownership.
- Malware scanning where available.
- Download authorization.

Do not trust file extensions alone.

### Attachment functionality

- Select file.
- Preview supported files.
- Upload progress.
- Cancel upload.
- Retry failed upload.
- Download.
- Delete own attachment where permitted.
- Display filename.
- Display file size.
- Display upload status.
- Display upload time.

Store files privately.

Use short-lived authorized download access.

Never make a private attachment publicly accessible by default.

## 19. Image sharing

Provide:

- Image preview.
- Full-screen image viewer.
- Zoom.
- Download.
- Forward.
- Reply.
- Delete where permitted.

Do not silently modify original image files.

Generate thumbnails safely.

Strip unnecessary location metadata from shared image copies where appropriate and clearly explain the behavior.

## 20. Video sharing

Provide:

- Video preview.
- Playback.
- Pause.
- Full-screen.
- Duration.
- Download where permitted.
- Upload progress.

Enforce storage and file-size quotas.

Do not claim unlimited video size or duration.

## 21. Voice messages

Implement actual voice recording.

Requirements:

- Explicit microphone permission.
- Start recording.
- Stop recording.
- Preview recording.
- Cancel.
- Send.
- Playback.
- Pause.
- Seek.
- Playback speed where supported.
- Recording duration.
- Upload progress.
- Retry.

Do not activate the microphone in the background without explicit user action.

Stop microphone tracks after recording or leaving the recording interface.

## 22. Media and storage protection

If end-to-end encryption is enabled, encrypt private media on the client before upload.

Use authenticated key management and secure encryption metadata.

Do not store encryption keys beside ciphertext in a way that allows the storage service to decrypt the files.

Use private storage rules and backend authorization.

---

# SECTION 7 — AUDIO AND VIDEO CALLING

## 23. Real one-to-one audio calls

Implement genuine WebRTC audio calling.

Features:

- Start call.
- Incoming call screen.
- Accept.
- Reject.
- End.
- Mute microphone.
- Unmute microphone.
- Speaker output where supported.
- Call duration.
- Connection state.
- Reconnection.
- Missed-call history.
- Permission error handling.

## 24. Real one-to-one video calls

Features:

- Start video call.
- Accept incoming video call.
- Reject.
- End.
- Enable camera.
- Disable camera.
- Switch front and rear camera where supported.
- Mute and unmute microphone.
- Local preview.
- Remote video.
- Full-screen remote video.
- Picture-in-picture where supported.
- Network-quality indication.
- Reconnection.
- Missed calls.

## 25. Critical two-way video implementation

Do not consider video calling complete merely because the caller can see their own camera.

Implement and test:

- Separate local and remote MediaStreams.
- Correct local video attachment.
- Correct remote video attachment.
- `RTCPeerConnection`.
- `ontrack` handling.
- Track association.
- SDP offer and answer.
- `setLocalDescription`.
- `setRemoteDescription`.
- ICE candidate exchange.
- Candidate queueing before remote description is ready.
- Correct signaling authentication.
- Connection-state management.
- Duplicate peer-connection prevention.
- Perfect negotiation or equivalent glare handling.
- ICE restart when necessary.
- Cleanup of old streams and tracks.
- Mobile autoplay and `playsInline` handling.

The remote video element must use the remote MediaStream, not the local camera stream.

Audio and video tracks must be handled correctly even when separate track events arrive.

## 26. STUN and TURN

Use appropriate ICE infrastructure.

STUN may be sufficient for some network conditions.

TURN is necessary for reliable connectivity across many restrictive NATs and firewalls.

Use authenticated, temporary TURN credentials.

Do not expose permanent TURN secrets in frontend code.

Monitor TURN usage and cost.

Do not claim guaranteed calling on every network.

## 27. Incoming-call notifications

Because M R S is a browser-based website, implement:

- Foreground real-time call signaling.
- Web Push.
- Service worker.
- Browser Notification API.
- User-controlled notification permission.
- Incoming-call notification.
- Notification click handling.
- Focus or open the existing M R S website.
- Route authenticated users to the incoming-call screen.

Push payloads must contain minimal non-sensitive information.

Do not place private message content or confidential information in push payloads.

Do not attempt to force a browser tab open or activate a microphone or camera without user consent.

Use a one-time audio permission/unlock interaction because browser autoplay policies may block automatic ringtone playback.

Support multiple registered devices and ensure that accepting a call on one device safely cancels or resolves invitations on the others.

## 28. Call duration and connection limits

Do not impose an arbitrary application-level duration cutoff.

The call may continue while the browser, devices, network, and infrastructure support it.

Communicate technical limits honestly.

Do not advertise unlimited calls without verifying infrastructure capacity, TURN costs, provider limits, and browser behavior.

---

# SECTION 8 — 24-HOUR STATUS SYSTEM

## 29. Status creation

Allow users to publish:

- Text status.
- Image status.
- Video status.

Provide:

- Text editor.
- Background selection.
- Font options.
- Image upload.
- Video upload.
- Preview.
- Publish.
- Delete own status.

## 30. Status privacy

Provide audience settings:

- All approved contacts.
- Selected contacts.
- Exclude selected contacts.

Enforce the audience rules on the backend.

Do not rely only on hiding status items in the frontend.

## 31. Status viewing

Provide:

- Contact status list.
- Status sequence.
- Image viewer.
- Video viewer.
- Text status viewer.
- Progress indicator.
- Pause and resume.
- Reply privately.
- Mute status updates.
- View count.
- Viewer list for the status owner.

Only show viewer information to the authorized owner.

## 32. Status expiration

Status must expire automatically after 24 hours.

Use server timestamps and scheduled backend cleanup.

Remove expired status access and associated media according to the retention policy.

Do not depend on the browser being open to expire content.

---

# SECTION 9 — SEARCH AND DISCOVERY

## 33. Search functionality

Provide secure search for:

- Contacts.
- Conversation names.
- Messages.
- Shared images.
- Shared documents.
- Links.
- Media.

Search must be restricted to conversations the authenticated user is authorized to access.

For end-to-end encrypted messages, use client-side search or another privacy-preserving design.

Do not upload plaintext message indexes to a server that is supposed to be unable to decrypt the messages.

## 34. Chat filters

Provide:

- All.
- Unread.
- Favorites.
- Archived.

Filters must reflect actual stored conversation state.

Do not introduce group or community features.

---

# SECTION 10 — PROFILE AND PERSONALIZATION

## 35. User profile

Allow users to manage:

- Profile photograph.
- Display name.
- About text.
- M R S ID display.
- Profile privacy.
- Notification preferences.

Keep the M R S ID unique and protected.

Do not allow arbitrary identity impersonation.

## 36. Profile privacy

Provide controls for:

- Profile photo visibility.
- About visibility.
- Last-seen visibility.
- Online visibility.
- Read receipts.
- Status audience.
- Contact discovery.

Possible visibility options should be limited to appropriate, enforceable choices such as everyone permitted by the platform, approved contacts, selected contacts, or nobody.

## 37. Theme and accessibility

Provide:

- Light mode.
- Dark mode.
- System theme.
- Font-size controls where practical.
- Reduced motion.
- Keyboard navigation.
- Screen-reader labels.
- Adequate color contrast.

Save preferences securely and restore them after login.

---

# SECTION 11 — NOTIFICATION SYSTEM

## 38. Message notifications

Support:

- Foreground notification.
- Background push notification.
- Sound preferences.
- Browser notification permission.
- Per-contact mute.
- Quiet hours.
- Notification preview privacy.
- Unread badge.

## 39. Notification security

- Use authenticated push subscriptions.
- Validate subscription ownership.
- Remove invalid subscriptions.
- Do not expose subscription credentials.
- Minimize notification payloads.
- Avoid private content in lock-screen notifications by default.
- Support multiple devices.
- Allow users to disable notifications.

A push notification is not proof that a message has been delivered or read.

Maintain separate delivery acknowledgements.

---

# SECTION 12 — HIGH-SECURITY ARCHITECTURE

## 40. Security principles

Implement defense in depth.

Use:

- TLS for all network connections.
- Strict authentication.
- Server-side authorization.
- Least-privilege access.
- Secure session management.
- Input validation.
- Output encoding.
- Rate limiting.
- Abuse detection.
- Secure storage.
- Encrypted backups.
- Audit logging.
- Dependency security checks.
- Secure deployment procedures.

Never rely on hiding frontend elements as a security mechanism.

All permissions must be enforced by trusted backend services and database/storage rules.

## 41. End-to-end encryption

Implement genuine end-to-end encryption for private conversations.

Use an established, independently reviewed protocol or implementation, rather than inventing cryptography.

Requirements:

1. Generate private cryptographic keys on user devices.
2. Generate and manage public keys safely.
3. Establish authenticated contact key relationships.
4. Use a suitable modern protocol for asynchronous one-to-one messaging.
5. Support forward secrecy and post-compromise recovery where supported by the selected protocol.
6. Protect private keys using platform-supported secure storage where available.
7. Encrypt message content on the sender's device.
8. Decrypt messages on the authorized recipient's device.
9. Encrypt media before uploading.
10. Store ciphertext on the server.
11. Support key rotation.
12. Support device verification.
13. Provide a way to identify changed contact security keys.
14. Design safe recovery and multi-device key management.
15. Document what happens when a user loses all trusted devices.

Evaluate a mature protocol implementation such as the Signal Protocol rather than implementing cryptographic primitives independently.

Do not claim Signal-level security merely because the application uses AES or TLS.

Do not claim end-to-end encryption is operational until protocol integration, device-key handling, multi-device behavior, backups, and independent security testing are complete.

## 42. Key management

- Generate keys using cryptographically secure random generation.
- Never transmit private keys in plaintext.
- Never store private keys in ordinary Firestore documents.
- Never hardcode keys in source code.
- Protect local key material.
- Verify identity keys.
- Handle key changes securely.
- Protect backup and recovery flows.
- Prevent unauthorized device enrollment.

Do not give administrators access to user private encryption keys.

## 43. Encryption at rest

Encrypt stored sensitive data and backups.

Use provider-supported encryption and key-management services.

For end-to-end encrypted content, the backend should retain ciphertext rather than plaintext.

Distinguish server-side encryption at rest from genuine end-to-end encryption.

## 44. Secure communication

Use:

- HTTPS.
- Secure WebSocket connections.
- Authenticated API requests.
- Secure call signaling.
- Short-lived access tokens where applicable.
- Proper token validation.
- Origin validation.
- CSRF protection where cookie-based sessions are used.
- Content Security Policy.
- Secure CORS configuration.
- Appropriate security headers.

Do not put credentials, authentication tokens, or private data in URLs.

## 45. Web application protection

Protect against:

- Cross-site scripting.
- Cross-site request forgery.
- SQL injection where SQL is used.
- NoSQL injection.
- IDOR and broken object-level authorization.
- Session theft.
- Replay attacks.
- Brute-force attacks.
- Account enumeration.
- File upload attacks.
- Malicious attachments.
- Unauthorized API requests.
- Excessive resource consumption.
- Dependency supply-chain attacks.

Validate all input on the server.

Use safe rendering and avoid unsafe HTML insertion.

Apply security headers and a restrictive Content Security Policy compatible with required application features.

## 46. Account abuse and user protection

Implement:

- Contact blocking.
- Report user.
- Report content.
- Spam prevention.
- Message request limits.
- Contact request limits.
- Upload limits.
- Login throttling.
- Suspicious activity detection.
- Account suspension workflow.
- Appeal or recovery process where appropriate.

Do not permit blocked users to contact the blocker through alternate application routes.

## 47. Privacy by design

Collect only the minimum information required for the service to function.

Do not implement:

- Hidden keylogging.
- Secret screen recording.
- Secret microphone activation.
- Secret camera activation.
- Unauthorized clipboard reading.
- Hidden tracking of private conversations.
- Unnecessary location collection.
- Undisclosed message monitoring.
- Unnecessary personal-data profiling.

Do not promise that screenshots or external recordings are impossible.

Maintain accurate privacy disclosures that explain what the service stores, what it can access, and what it cannot access.

---

# SECTION 13 — BACKEND DATABASE DESIGN

## 48. Data architecture

Adapt the following logical model to the existing database. Do not create duplicate structures if equivalent collections already exist.

### Users

Store:

- Internal UID.
- Normalized M R S ID.
- Display name.
- Profile image reference.
- About text.
- Verified recovery-email status.
- Account status.
- Created timestamp.
- Updated timestamp.
- Privacy preferences.
- Public key information where applicable.

Never store passwords in the user document.

### Contacts

Store:

- Request ID.
- Requesting UID.
- Target UID.
- Request state.
- Created timestamp.
- Updated timestamp.

### Conversations

Store:

- Conversation ID.
- Participant UIDs.
- Created timestamp.
- Updated timestamp.
- Latest message metadata.
- Per-user chat preferences.

No group participant structure is required.

### Messages

Store:

- Message ID.
- Conversation ID.
- Sender UID.
- Recipient UID.
- Message type.
- Encrypted payload or authorized plaintext if E2EE is not yet implemented.
- Server timestamp.
- Message status metadata.
- Reply reference.
- Edit metadata.
- Deletion metadata.
- Expiration metadata.

Keep private content separate from necessary operational metadata.

### Attachments

Store:

- Attachment ID.
- Conversation ID.
- Sender UID.
- Private storage object reference.
- MIME type.
- Size.
- Encryption metadata.
- Upload timestamp.
- Retention information.

### Status

Store:

- Status ID.
- Owner UID.
- Content type.
- Private media reference.
- Creation timestamp.
- Expiration timestamp.
- Audience configuration.

### Status viewers

Store:

- Status ID.
- Viewer UID.
- Viewed timestamp.

### Call records

Store only the necessary call history:

- Call ID.
- Initiator UID.
- Recipient UID.
- Call type.
- Call state.
- Start timestamp.
- End timestamp.
- Duration.
- Missed/rejected status.

Do not record call audio or video.

### Devices and sessions

Store:

- Device/session identifier.
- Owner UID.
- Device label where available.
- Registration timestamp.
- Last activity.
- Revocation state.
- Push subscription reference.

Never expose session tokens in ordinary database queries or interfaces.

### Notification preferences

Store:

- Push enabled.
- Sound enabled.
- Quiet hours.
- Preview privacy.
- Per-contact mute settings.

## 49. Database consistency

Use:

- Server-generated timestamps.
- Atomic operations where necessary.
- Transactions for multi-document consistency.
- Idempotent operations.
- Pagination.
- Appropriate composite indexes.
- Safe cleanup jobs.
- Data validation.
- Referential integrity checks.

Avoid unlimited queries and unbounded document growth.

Do not store an entire conversation inside one growing document.

---

# SECTION 14 — FIREBASE IMPLEMENTATION REQUIREMENTS

## 50. Authentication

If Firebase Authentication is already used, retain it.

Use Firebase's supported account, email verification, password recovery, and session mechanisms.

Map M R S IDs to internal UIDs through a trusted backend operation.

Do not expose administrative Firebase credentials in the frontend.

## 51. Firestore

If Firestore is used:

- Use authenticated listeners.
- Use `onSnapshot` for real-time subscriptions.
- Use pagination for message history.
- Use `serverTimestamp()` for server timestamps.
- Use transactions for critical updates.
- Use idempotent message operations.
- Define and verify indexes.
- Validate query paths against actual security rules.
- Clean up listeners on component unmount.
- Handle listener errors.
- Reconnect safely.

A user may read only authorized conversations.

A user may create messages only as themselves and only in a conversation they belong to.

Never solve permission errors by opening the database to public read or write access.

## 52. Firebase Storage

If Firebase Storage is used:

- Keep private attachments protected.
- Verify authenticated ownership and conversation membership.
- Validate file metadata.
- Restrict size.
- Prevent unauthorized downloads.
- Apply retention and deletion policies.
- Use short-lived authorized access where appropriate.

## 53. Cloud Functions or Cloud Run

Use trusted backend execution for sensitive operations.

Examples:

- Account ID resolution.
- Contact request validation.
- Conversation creation.
- Message authorization.
- Push notification dispatch.
- Status expiration.
- Call invitation management.
- Abuse protection.
- Cleanup.
- Security notifications.
- Scheduled maintenance.

Keep secrets in an appropriate secret-management service.

Never put server credentials into frontend environment variables that are exposed to browsers.

---

# SECTION 15 — REAL-TIME RELIABILITY

## 54. Message synchronization

Implement a consistent synchronization model.

When a user opens a conversation:

1. Authenticate the user.
2. Verify conversation membership.
3. Fetch the latest message page.
4. Establish the real-time listener.
5. Reconcile the initial snapshot and live updates.
6. Prevent duplicate rendering.
7. Load older messages on demand.
8. Preserve the user's scroll position.

When switching conversations, unsubscribe from the previous conversation.

When signing out, clean up all listeners and user-specific state.

## 55. Offline behavior

Support temporary connectivity loss.

- Detect online/offline transitions.
- Show connectivity state.
- Retain pending outgoing messages locally in an appropriate protected queue.
- Retry safely.
- Prevent duplicate messages.
- Synchronize missed updates after reconnection.
- Never display unconfirmed messages as delivered.
- Do not expose another user's cached data after account switching.

Define how locally queued encrypted messages are protected and removed on logout or account revocation.

## 56. Error recovery

Handle:

- Expired sessions.
- Network interruptions.
- Permission errors.
- Database outages.
- Storage failures.
- Failed real-time listeners.
- Push subscription expiration.
- WebRTC disconnections.
- Invalid media.
- Upload interruptions.

Show users understandable error messages and useful retry options.

Keep technical diagnostic details out of ordinary user-facing messages.

---

# SECTION 16 — AUTONOMOUS MAINTENANCE AND AUTOMATIC UPDATES

## 57. Background maintenance architecture

Add a secure backend maintenance system that reduces the need for manual intervention.

It should monitor:

- Website availability.
- Authentication.
- Database connectivity.
- Messaging operations.
- Real-time synchronization.
- Attachment operations.
- Calls and signaling.
- Notification delivery.
- Application errors.
- Performance.
- Dependency vulnerabilities.

## 58. Automatic repair levels

### Level 1: Safe operational recovery

Automatically retry or recover safe transient failures.

Examples:

- Reconnect a failed listener.
- Retry a transient network request.
- Restart a failed scheduled job.
- Reinitialize a non-critical service.
- Remove invalid push subscriptions.
- Recover interrupted synchronization.

### Level 2: Verified software repair

For low-risk code defects:

1. Detect the issue.
2. Analyze sanitized logs.
3. Create a separate source-control branch.
4. Prepare a minimal repair.
5. Run linting and type checks.
6. Run unit and integration tests.
7. Build the application.
8. Test in staging.
9. Verify security checks.
10. Deploy automatically only when the change meets the predefined safe-deployment policy.

### Level 3: Sensitive changes

Require explicit owner approval for changes affecting:

- Authentication.
- Encryption.
- Security rules.
- User permissions.
- Database migrations.
- Account deletion.
- Private data.
- Payment features.
- Major architecture.
- Production secrets.

## 59. Continuous deployment

Connect the existing project to its source repository and current hosting service.

Use the actual supported deployment mechanism, such as GitHub Actions, Cloud Build, or the hosting provider's equivalent.

Requirements:

- Protected production branch.
- Separate maintenance branches.
- Automated build.
- Automated tests.
- Secure deployment identity.
- Staging environment.
- Health checks.
- Immutable deployment revisions.
- Rollback capability.

Do not assume that Google AI Studio's source synchronization automatically publishes changes.

A successful deployment must be verified against the live website.

Do not silently introduce paid services or exceed configured spending limits.

---

# SECTION 17 — USER SETTINGS

## 60. Account settings

Provide:

- Account information.
- Change password.
- Change recovery email.
- Email verification.
- Two-factor authentication.
- Active sessions.
- Registered devices.
- Logout.
- Delete account.

## 61. Privacy settings

Provide:

- Profile visibility.
- Last-seen visibility.
- Online visibility.
- Read receipts.
- Status audience.
- Blocked contacts.
- Contact discovery preferences.

## 62. Chat settings

Provide:

- Default disappearing-message duration.
- Media download preferences.
- Notification preferences.
- Chat backup options, if securely supported.
- Archived chats.
- Muted chats.

## 63. Notification settings

Provide:

- Message notifications.
- Incoming-call notifications.
- Notification sounds.
- Browser push permission status.
- Quiet hours.
- Lock-screen preview preferences.

## 64. Storage and data

Provide:

- Storage usage.
- Media management.
- Large-file listing.
- Clear local cache.
- Export authorized user data.
- Account data deletion request.

Explain what data deletion removes from the service and what copies may remain outside the platform.

---

# SECTION 18 — ACCESSIBILITY AND SMALL DETAILS

## 65. Chat interaction details

Implement:

- Enter to send, if enabled.
- Shift+Enter for a new line.
- Emoji picker.
- Attachment menu.
- Reply preview.
- Message selection.
- Context menu.
- Scroll-to-latest control.
- Date separators.
- Unread-message divider.
- Link previews where safe.
- Copy feedback.
- Upload progress.
- Retry state.
- Empty conversation state.
- Search highlight.
- Correct timezone display.

Make keyboard shortcuts configurable where appropriate.

Do not intercept normal browser behavior unexpectedly.

## 66. Accessibility

Ensure:

- All controls have accessible labels.
- Keyboard users can navigate.
- Focus remains predictable in dialogs.
- Screen readers can identify message status.
- Color is not the only indicator of state.
- Motion can be reduced.
- Text remains readable at enlarged sizes.

## 67. Performance

Optimize:

- Conversation list rendering.
- Message pagination.
- Media thumbnails.
- Lazy loading.
- Image compression for generated previews.
- Database query size.
- Subscription count.
- Bundle size.
- Cache behavior.
- Memory cleanup.

Do not keep unnecessary real-time listeners active.

Do not load the complete message history at once.

---

# SECTION 19 — ADMINISTRATIVE AND OPERATIONAL SECURITY

## 68. Secure internal operations

Keep internal technical operations separate from ordinary user features.

Use restricted roles and least-privilege permissions for authorized maintenance and security personnel.

Do not expose administrative tools, server configuration, credentials, database internals, private logs, or debugging information in ordinary user interfaces.

Maintain accurate privacy documentation.

## 69. Audit and accountability

Record security-relevant operations such as:

- Authentication events.
- Account recovery.
- Device enrollment.
- Permission changes.
- Security incidents.
- Approved data access.
- Account suspension.
- Sensitive configuration changes.
- Production deployment events.

Audit logs must not contain passwords, private keys, access tokens, or unnecessary private message content.

Protect logs from unauthorized alteration.

Define retention periods.

## 70. Security incident response

Implement procedures for:

- Suspicious login.
- Account compromise.
- Unauthorized access.
- Token leakage.
- Data exposure.
- Malicious attachments.
- Encryption key compromise.
- Service outage.

Support session revocation, affected-account notification, investigation, and recovery.

Do not silently conceal material security incidents from affected users where disclosure is required.

---

# SECTION 20 — TESTING AND QUALITY ASSURANCE

## 71. Automated testing

Create tests at multiple levels.

### Unit tests

Test:

- ID normalization.
- Authorization decisions.
- Message validation.
- Conversation ID generation.
- Expiration logic.
- Notification preferences.
- Privacy settings.

### Integration tests

Test:

- Authentication and backend integration.
- Database operations.
- Storage access.
- Message persistence.
- Real-time synchronization.
- Contact requests.
- Push dispatch.
- Call signaling.

### Security tests

Test:

- Unauthorized database access.
- Unauthorized attachment downloads.
- Cross-account data leakage.
- Account enumeration.
- IDOR.
- Permission bypass.
- Replay protection.
- Rate limiting.
- Malicious input.
- Session revocation.

### Browser tests

Test Android Chrome, desktop Chrome, Firefox, Safari, and other supported browsers.

### Real-device tests

Use at least two separate devices and two independent user accounts for messaging and calls.

## 72. Mandatory messaging acceptance test

Account A and Account B must be able to:

1. Register separately.
2. Sign in on different devices.
3. Find each other using exact M R S IDs.
4. Approve the contact relationship.
5. Start a private conversation.
6. Send messages in both directions.
7. Receive messages without refreshing.
8. See accurate message states.
9. Exchange attachments.
10. Reopen the chat after signing out.
11. See previously stored history.
12. Recover synchronization after a network interruption.

## 73. Mandatory video acceptance test

On two separate devices:

- Account A starts a video call.
- Account B receives an incoming call.
- Account B accepts.
- Account A sees Account B's camera.
- Account B sees Account A's camera.
- Both users hear each other.
- Microphone controls work.
- Camera controls work.
- Call termination works.
- Call history is recorded.
- Reconnection works where network conditions permit.

A call must not pass acceptance testing if only one participant's video is visible.

## 74. Mandatory security acceptance test

Verify that:

- User A cannot read User B's unrelated conversations.
- User A cannot impersonate User B.
- An unapproved contact cannot access private conversations.
- A blocked user cannot bypass blocking.
- Unauthorized storage access is denied.
- Authentication cannot be bypassed through frontend manipulation.
- Private encryption keys are not exposed to the backend.
- Public endpoints do not reveal private account information.
- Production credentials are not present in frontend bundles.
- Security rules reject unauthorized writes.

## 75. Production release criteria

Do not mark the upgrade complete until:

- All required features are connected.
- Critical tests pass.
- Security rules are verified.
- Database indexes exist.
- Storage permissions work.
- No critical errors remain.
- Existing users and data remain intact.
- Deployment succeeds.
- Post-deployment health checks pass.
- Rollback is available.
- Actual users can communicate successfully.

---

# SECTION 21 — IMPLEMENTATION ORDER

Implement the upgrade in controlled stages. Do not attempt a destructive all-at-once replacement.

### Phase 1 — Existing application audit

Inspect source code, hosting, authentication, database, security rules, and current features.

Produce a safe upgrade plan.

### Phase 2 — Core identity and access

Repair registration, login, M R S ID resolution, contact authorization, and session management.

### Phase 3 — Messaging foundation

Repair conversation IDs, message storage, sending, receiving, real-time listeners, chat history, and unread counts.

This phase is the highest priority because messaging is the core of M R S.

### Phase 4 — Media and voice

Implement private attachments, media previews, file access controls, and voice messages.

### Phase 5 — Contacts and status

Implement contact relationships, blocking, status publishing, viewing, privacy, and expiration.

### Phase 6 — Audio and video calls

Implement WebRTC, signaling, TURN where necessary, incoming notifications, and two-device testing.

### Phase 7 — Encryption and advanced security

Integrate the selected audited encryption protocol, device verification, key management, security rules, and security testing.

Do not claim end-to-end encryption before this phase is genuinely complete.

### Phase 8 — User settings and interface completion

Complete profile, privacy, notifications, themes, storage, accessibility, and remaining interface details.

### Phase 9 — Reliability and autonomous maintenance

Implement monitoring, safe recovery, backups, automated testing, controlled deployment, and rollback.

### Phase 10 — Production acceptance

Run the complete acceptance suite on the published website.

Release only verified changes.

---

# SECTION 22 — NON-NEGOTIABLE DEVELOPMENT RULES

1. Do not rebuild the application unnecessarily.
2. Do not delete existing user data.
3. Do not replace real backend operations with local demo state.
4. Do not use hardcoded example conversations.
5. Do not create fake users or fabricated message histories.
6. Do not make buttons appear functional when their actions are not implemented.
7. Do not open database or storage permissions publicly.
8. Do not expose server secrets in frontend code.
9. Do not invent custom cryptographic protocols.
10. Do not claim absolute privacy or unlimited calling.
11. Do not activate microphones or cameras without explicit permission.
12. Do not secretly monitor private user activity.
13. Do not introduce group chats or communities.
14. Do not require phone-number-based contact discovery.
15. Do not remove existing working functionality.
16. Do not publish untested code automatically.
17. Do not perform destructive migrations without backup and authorization.
18. Do not silently enable paid infrastructure.
19. Do not display technical debugging information to ordinary users.
20. Do not report a feature as completed until its actual production behavior has been verified.

# FINAL MASTER INSTRUCTION

Work directly inside the existing M R S project.

First inspect the complete current implementation. Then repair and upgrade it in controlled phases using the existing architecture wherever possible.

Build the actual backend connections, database operations, authentication, private storage, real-time communication, WebRTC calling, notification infrastructure, encryption, access control, and production deployment.

Every feature must have its complete working lifecycle, including validation, backend processing, success handling, failure handling, permissions, persistence, and testing.

The final result must be a genuine, production-ready, one-to-one private communication website that real users can register for and use.

Prioritize correct functionality, strong security, reliability, privacy, maintainability, and safe upgrades over visual appearance.

If a feature requires an external service, credentials, infrastructure, billing, or owner authorization, identify the exact requirement instead of pretending it is already operational.

If an existing feature is broken, repair it before adding more features.

Do not stop after generating code or designing screens. Verify the implementation against the real backend and the published website.

**The ultimate acceptance requirement is that two independent real users on separate devices can securely register, discover each other by M R S ID, establish an authorized private connection, exchange messages and files in real time, make two-way audio/video calls, share 24-hour statuses, manage their privacy, and reliably access their conversations again after reconnecting or signing in on another authorized device.**