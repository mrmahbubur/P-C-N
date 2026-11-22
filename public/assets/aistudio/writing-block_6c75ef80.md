# M R S — Complete WhatsApp-Style Private Communication System
## Production Implementation Instructions for Google AI Studio

### 1. Main Implementation Objective

Upgrade the existing **M R S — PRIVATE COMMUNICATION NETWORK** website into a complete, real-world private communication platform with the core communication capabilities and usability expected from a modern messaging application such as WhatsApp.

This is an extension of the existing, already implemented M R S project.

**Critical implementation rules:**
- Inspect the complete existing project, source code, database structure, authentication, components, routes, and deployed functionality before making changes.
- Extend the current implementation instead of creating a separate application.
- Do not rebuild, replace, or remove working features.
- Do not create a mockup, demonstration, simulation, sample-only interface, or fake functionality.
- Every visible feature must be connected to a functioning backend and real user actions.
- Do not display a successful result until the operation has actually succeeded.
- Preserve existing user accounts, conversations, files, settings, and data.
- Implement features in a modular, maintainable, production-ready architecture.
- Do not use WhatsApp's name, logo, proprietary assets, or copyrighted interface artwork as M R S branding. Create an original M R S identity and interface inspired by familiar messaging conventions.

The result must be a real web-based communication service accessible through modern browsers and installable as a PWA. Do not convert it into an Android application, WebView application, Capacitor application, or hybrid application.

---

# 2. Existing M R S Requirements — Do Not Change

Preserve these established decisions:

| Feature | Required configuration |
|---|---|
| Platform | Real production website |
| Brand | M R S |
| Tagline | PRIVATE COMMUNICATION NETWORK |
| Registration | Manual signup |
| Login | M R S ID + password |
| Contact discovery | M R S ID only |
| Conversations | Private one-to-one |
| Group chats | Not included |
| Communities | Not included |
| Status | 24-hour updates |
| Audio calls | One-to-one |
| Video calls | One-to-one |
| Attachments | Private file sharing |
| Administrator | Privacy-safe role-based access |
| Interface | Responsive desktop and mobile |
| Installation | Optional PWA installation |

Do not introduce group chats, group calls, communities, public user directories, or phone-number-based contact discovery.

---

# 3. Complete Application Layout

Build a consistent, modern messaging interface with a familiar, intuitive layout.

## 3.1 Desktop Layout

Use a three-part application structure:

**Left navigation/sidebar**
- M R S logo.
- Main navigation.
- User profile and availability.
- Settings shortcut.
- New conversation action.

**Middle panel**
- Search bar.
- Conversation list.
- Contact list when selected.
- Status list when selected.
- Call history when selected.
- Filters and unread indicators.

**Right main panel**
- Selected conversation or selected application section.
- Conversation header.
- Message history.
- Message composer.
- Attachment controls.
- Voice-message controls.
- Call controls where applicable.

On the initial authenticated screen, display the conversation list and a clean welcome panel prompting the user to select a contact or start a conversation.

## 3.2 Mobile Layout

Create a dedicated responsive mobile experience.

- Use a compact top header.
- Show the active section as the main screen.
- Provide bottom navigation for Chats, Status, Calls, and Settings.
- Provide access to Contacts through the Chats section and its contact-discovery action.
- Open individual conversations as a full-screen view.
- Add a clear back-navigation control.
- Keep the message composer accessible above the mobile keyboard.
- Respect mobile safe areas and screen dimensions.
- Support portrait and landscape orientations.
- Avoid horizontal overflow, clipped buttons, and overlapping controls.

## 3.3 Main Navigation

Implement these primary sections:

1. Chats
2. Status
3. Calls
4. Contacts
5. Settings

Do not add Groups or Communities.

Use consistent icons, active navigation indicators, unread badges, accessible labels, and responsive behavior.

---

# 4. Account Registration and Login

Implement real authentication.

## Registration

Fields:
- Unique M R S User ID.
- Display name.
- Password.
- Confirm password.
- Optional profile photo.
- Optional profile description.
- Verified recovery email for account recovery.

Requirements:
- M R S IDs must be unique and case-insensitive.
- Validate ID format and availability on the backend.
- Prevent duplicate registrations.
- Validate passwords securely.
- Never store plaintext passwords.
- Use Firebase Authentication or an equivalent secure authentication provider.
- Map M R S IDs to internal authentication identities securely on the backend.
- Never rely on frontend-only authentication checks.
- Provide clear validation and registration results.

## Login

Allow login using:
- M R S User ID.
- Password.

Email must not be required as the login identifier.

Implement:
- Secure session management.
- Rate limiting.
- Brute-force protection.
- Neutral authentication error messages.
- Logout from the current device.
- Session/device management.
- Reauthentication for sensitive account changes.

## Account Recovery

Implement the previously specified secure recovery system:
- User enters M R S ID.
- Backend resolves the verified recovery email privately.
- Send a single-use, time-limited password reset link.
- Do not reveal whether an account exists.
- Reset passwords through the authentication provider.
- Revoke existing sessions where supported.
- Notify the verified recovery address.

Never allow an administrator to view a user's existing password.

---

# 5. Profile and Account Management

Every user should have a private profile containing:

- M R S ID.
- Display name.
- Profile picture.
- About/description.
- Online availability.
- Last-seen preference.
- Account creation information.
- Privacy settings.
- Notification settings.
- Recovery email management.
- Active sessions/devices.

Allow users to:
- Change their display name.
- Update their profile picture.
- Edit their description.
- Change their password.
- Update and verify their recovery email.
- Manage active sessions.
- Log out from selected devices.
- Delete their account through a secure confirmation workflow.

M R S IDs must not be casually changed if they are already used as contact identifiers. If ID changes are supported, implement a carefully controlled migration that preserves existing contact relationships and conversation references.

Do not expose recovery email addresses, private account details, or internal user identifiers to other users.

---

# 6. Contact Discovery and Management

Contacts must be discovered exclusively through exact M R S ID lookup.

Implement:

- Add contact using M R S ID.
- Search by exact ID.
- Send contact request.
- Accept or reject requests.
- Cancel pending requests.
- Remove contacts.
- Block and unblock users.
- Display approved contacts.
- Display pending requests.
- Display recently added contacts.
- Open a private conversation with an approved contact.
- Display contact profile information according to privacy settings.

Privacy requirements:
- No public searchable user directory.
- No phone-number discovery.
- No bulk user lookup.
- No account enumeration.
- No ability to message or call an unapproved user.
- Blocked users must not be able to initiate new conversations or calls.

---

# 7. Complete Private Messaging System

Implement a genuine real-time one-to-one messaging system.

## 7.1 Text Messaging

Support:
- Instant text messaging.
- Emoji.
- Multiline messages.
- Message timestamps.
- Sent status.
- Delivered status.
- Read status.
- Unread message counts.
- Typing indicators.
- Online indicators according to privacy settings.
- Last-seen information according to privacy settings.
- Message replies.
- Message forwarding.
- Message editing.
- Message deletion.
- Message reactions.
- Message copying.
- Pinning important messages.
- Starred messages.
- Conversation archiving.
- Conversation muting.
- Unread conversation marking.
- Disappearing messages.
- Conversation search.

Edited messages should have an appropriate edited indicator.

Message deletion must distinguish between:
- Delete for me.
- Delete for everyone, where supported by the application's message lifecycle rules.

Forwarded messages must identify their forwarded status without exposing unrelated conversation information.

## 7.2 Message Composer

Create a professional message composer with:

- Text input.
- Emoji selector.
- Attachment button.
- Voice-message recording button.
- Send button.
- Reply preview.
- Attachment preview.
- Upload progress.
- Cancel upload.
- Recording state.
- Keyboard-friendly controls.

The send button should become active only when a valid message or attachment is ready.

## 7.3 Conversation Features

Each one-to-one conversation must have:

- Contact name and profile photo.
- M R S ID.
- Online/last-seen state according to privacy settings.
- Audio-call button.
- Video-call button.
- Conversation search.
- Conversation information.
- Shared-media view.
- Starred messages.
- Mute and archive controls.
- Disappearing-message settings.
- Block and report options.

Support paginated message loading. Do not load an entire conversation history into the browser at once.

## 7.4 Message Synchronization

Use reliable real-time synchronization.

- Deliver messages to the correct recipient.
- Prevent duplicate message creation.
- Handle reconnecting devices.
- Synchronize delivery and read receipts.
- Preserve message order.
- Handle temporary network failures.
- Retry failed operations safely.
- Show pending, failed, and successfully delivered states.
- Avoid displaying a message as sent before backend confirmation.

---

# 8. End-to-End Encrypted Communication

Implement genuine end-to-end encryption for private conversations.

Security must be based on established, audited cryptographic protocols and trusted libraries. Never invent a custom encryption algorithm.

Requirements:
- Secure key generation on user devices.
- Secure key exchange.
- Identity verification and device verification.
- Forward secrecy through an established protocol.
- Secure key rotation.
- Client-side message encryption and decryption.
- Encrypted attachment handling.
- Secure session establishment.
- Protection against replay and message substitution.
- Clear verification status for contacts.
- Secure handling of device changes.
- Safe handling of lost devices and key recovery.

The server should store encrypted message payloads rather than readable message content.

Administrators must not have access to private encryption keys or decrypted messages under the privacy-safe administrator model.

Do not claim that M R S is end-to-end encrypted until the actual cryptographic implementation has been completed, independently tested, and verified.

## Multi-device encryption

If multiple devices are supported:
- Give every device its own cryptographic identity.
- Require secure device linking.
- Verify new devices.
- Protect key synchronization.
- Allow users to revoke individual devices.
- Prevent a newly linked device from silently receiving historical plaintext messages.

Do not create an insecure server-side master key that defeats end-to-end encryption.

---

# 9. Private File and Media Sharing

Implement real attachment sharing in private conversations.

Support:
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

Provide:
- File name and type.
- File size.
- Upload progress.
- Upload cancellation.
- Download controls.
- Image previews.
- Video previews.
- Audio playback.
- Document preview where supported.
- Download confirmation where appropriate.
- Upload failure recovery.

Use private storage with authenticated access and conversation-level authorization.

Encrypt files on the sender's device before uploading when implementing E2EE. Deliver the decryption information securely to authorized recipients.

Never expose permanent public storage URLs for private attachments.

Apply reasonable technical limits for file size, storage quotas, upload frequency, and resource protection. Make the limits configurable and communicate them clearly.

Do not claim that server-side malware scanning can inspect fully encrypted attachments. Explain and implement the security tradeoff accurately.

---

# 10. Voice Messages

Implement actual voice recording and playback.

Features:
- Browser microphone permission.
- Start recording.
- Pause and resume where supported.
- Stop recording.
- Preview before sending.
- Cancel recording.
- Send voice message.
- Play and pause received voice messages.
- Playback progress.
- Duration display.
- Audio waveform visualization.
- Playback speed controls where supported.
- Download option where permitted.

Use the browser's MediaRecorder API or a suitable supported alternative.

Microphone access must occur only after an explicit user action and permission.

Do not record in the background.

---

# 11. Real-Time Audio and Video Calling

Implement actual one-to-one browser-based WebRTC calling.

Do not simulate ringing, connection, video, audio, or call duration.

## Audio Calling
- Start audio call.
- Receive incoming call.
- Accept call.
- Reject call.
- End call.
- Mute/unmute microphone.
- Speaker/device selection where supported.
- Connection state.
- Call duration.
- Reconnection status.
- Missed call history.

## Video Calling
- Start video call.
- Receive incoming video call.
- Accept/reject.
- Enable/disable camera.
- Mute/unmute microphone.
- Switch front/rear camera where supported.
- Fullscreen mode.
- Local and remote video display.
- Connection quality indicator.
- End call.

## Call Infrastructure

Use:
- WebRTC for real-time media.
- Authenticated signaling.
- STUN for connection discovery.
- TURN when required for reliable connectivity.
- ICE candidate exchange.
- Connection recovery.
- Network state monitoring.
- Secure call signaling.

Calls must only be available between approved contacts.

Do not automatically record calls.

## Call Duration

- Do not introduce an arbitrary application-imposed 30-minute, 1-hour, or 2-hour call limit.
- Display an accurate live call-duration counter.
- Continue calls while the connection and infrastructure support them.
- Monitor signaling and media connectivity.
- Attempt ICE restart and safe reconnection after temporary interruptions.
- Reconnect signaling when possible.
- Clean up resources when a call ends.
- Never show a disconnected call as active.
- Do not advertise guaranteed unlimited calling because network, browser, hosting, and TURN infrastructure can impose practical limits.

Test long-duration calls, including a three-hour two-device test.

---

# 12. 24-Hour Status System

Implement private status updates that automatically expire after 24 hours.

Supported content:
- Text status.
- Image status.
- Video status.

Features:
- Create a status.
- Preview before publishing.
- Add text and simple formatting.
- Add captions to images and videos.
- View contacts' statuses.
- View a status in full-screen mode.
- See remaining status time.
- View the list of people who viewed your status.
- Delete your own status.
- Reply privately through one-to-one chat.
- Configure status audience.

Audience options:
1. All approved contacts.
2. Selected contacts.
3. Exclude selected contacts.

Requirements:
- Automatically expire status content after 24 hours.
- Remove expired content from active status listings.
- Enforce audience permissions on the backend.
- Prevent unauthorized media access.
- Do not expose public status browsing.
- Respect the user's privacy settings.

---

# 13. Calls Section and Call History

Create a dedicated Calls screen.

Display:
- Contact name.
- Contact profile photo.
- Incoming/outgoing call indicator.
- Audio/video call type.
- Date and time.
- Duration.
- Missed call status.
- Failed call status.

Actions:
- Call again.
- Open contact profile.
- Open existing conversation.
- Remove an individual call-history entry.
- Clear call history.

Do not display call recordings because calls are not automatically recorded.

---

# 14. Notifications

Implement real notifications for:

- New messages.
- Incoming calls.
- Missed calls.
- Contact requests.
- Accepted contact requests.
- Status replies.
- Security and account events.

Support:
- In-app notifications.
- Browser notifications.
- Web Push notifications where supported.
- Notification permission management.
- Per-conversation mute settings.
- Notification sound preferences.
- Do Not Disturb settings.
- Notification previews according to privacy preferences.

Users must explicitly grant notification permission.

For privacy, allow notification previews to hide message content and show only a generic notification.

Do not depend on a permanently open browser tab for all notifications. Implement an appropriate service worker and push-notification backend where supported.

---

# 15. Search and Organization

Implement search across authorized information.

Search:
- Contacts.
- M R S IDs.
- Conversation names.
- Locally available decrypted message content.
- Shared media metadata.
- Starred messages.

Because of E2EE, private message-content search should operate on authorized client devices after decryption. Do not create a server-side plaintext message index.

Conversation organization:
- Pin chats.
- Archive chats.
- Mute chats.
- Mark as unread.
- Star messages.
- View shared media.
- Filter unread conversations.
- Sort by recent activity.

---

# 16. Privacy and Account Settings

Create a comprehensive settings interface.

## Privacy
- Online visibility.
- Last-seen visibility.
- Profile-photo visibility.
- About visibility.
- Read receipts.
- Typing indicator visibility.
- Status audience.
- Blocked contacts.
- Disappearing messages.
- Notification previews.
- Device management.

## Security
- Change password.
- Recovery email management.
- Active sessions.
- Device verification.
- Security notifications.
- Contact identity verification.
- Account recovery.
- Secure logout.

## Appearance
- Light theme.
- Dark theme.
- System theme.
- Message display preferences.
- Wallpaper or conversation background.
- Font-size controls.
- Accessibility settings.

## Notifications
- Message sounds.
- Call sounds.
- Browser notifications.
- Notification previews.
- Muted conversations.
- Do Not Disturb.

## Storage and Data
- Storage usage.
- Shared media.
- Attachment management.
- Clear locally cached data.
- Manage downloaded files.
- Account deletion.

Do not delete cloud conversation data when a user only clears local cache.

---

# 17. Blocking and Reporting

Implement user-controlled protection.

Users must be able to:
- Block contacts.
- Unblock contacts.
- Report suspicious accounts.
- Report spam or abusive behavior.
- Stop incoming communication from blocked users.
- Remove a contact.

The reporting system must respect E2EE.

If a user voluntarily submits a report, allow them to select and explicitly share the relevant message or evidence with the report. Do not silently decrypt or transmit unrelated private conversations.

Apply proportionate security protections against spam, abuse, account takeover, malicious files, and denial-of-service attacks without introducing private-content surveillance.

---

# 18. Administrator Dashboard — Privacy-Safe Workflow

Implement the previously defined role-based administrator workflow.

## Roles

**Super Administrator**
- Manage administrators and roles.
- Manage platform configuration.
- Approve exceptional security investigations.
- Review security and operational reports.

**Security Administrator**
- Investigate authentication and infrastructure incidents.
- Review relevant security metadata.
- Manage abuse and security reports.

**Account Administrator**
- Manage registration issues.
- Suspend or reactivate accounts.
- Assist with account recovery workflows.
- Manage account support requests.

## Default Administrator Access

Administrators may access necessary operational information, including:
- Account identifiers and account status.
- Registration information required for support.
- Security events.
- Session and device metadata.
- Storage usage.
- Service health.
- System errors.
- User-submitted reports.

Administrators must not have routine access to:
- Private message contents.
- Decrypted attachments.
- Encryption keys.
- Private voice messages.
- Live microphone or camera feeds.
- Call media.
- Private conversation histories.

## Exceptional Investigation

If an exceptional investigation is legally and operationally justified:
- Require a documented reason.
- Identify the specific account or resource.
- Require authorized approval.
- Apply narrowly scoped, time-limited permissions.
- Record all access in append-only audit logs.
- Automatically expire temporary permissions.
- Notify the affected user when appropriate and legally permitted.

Never implement hidden unrestricted access while representing the platform as end-to-end encrypted or inaccessible to administrators.

---

# 19. Security Architecture

Use the existing project architecture where appropriate, with secure production services.

Recommended implementation:
- React and TypeScript frontend if already used.
- Firebase Authentication or equivalent.
- Firestore or an appropriate real-time database.
- Private cloud object storage.
- Trusted backend APIs or server functions.
- WebRTC for calls.
- Secure signaling.
- Service worker for PWA and notifications.
- Established E2EE cryptographic libraries.

Security requirements:
- Enforce authorization on the backend.
- Validate every request.
- Use strict database security rules.
- Use secure session handling.
- Protect against XSS, CSRF, injection, replay, and authorization bypass.
- Apply rate limits.
- Use secure secrets management.
- Keep private keys out of server logs.
- Avoid exposing credentials in frontend code.
- Use HTTPS everywhere.
- Apply secure upload validation.
- Prevent unauthorized access to conversations and attachments.
- Use minimal technical metadata retention.
- Maintain backups and a recovery strategy.
- Test account isolation and cross-user access restrictions.

Do not implement custom cryptography.

---

# 20. Database and Backend Requirements

Use a structured, scalable data model.

Create or extend the necessary collections/tables for:

- Users.
- M R S ID mappings.
- Contact requests.
- Approved contacts.
- Blocked contacts.
- Conversations.
- Conversation membership.
- Encrypted messages.
- Message delivery receipts.
- Message reactions.
- Starred messages.
- Attachments.
- Voice messages.
- Status updates.
- Status viewers.
- Call invitations.
- Call history.
- User notification preferences.
- Push notification subscriptions.
- Device registrations.
- Encryption public-key records.
- User sessions.
- Reports.
- Admin roles.
- Security events.
- Audit logs.

Use unique internal identifiers rather than exposing sensitive database identifiers.

Requirements:
- Enforce access controls at the database and backend layers.
- Use server-side timestamps.
- Create appropriate indexes.
- Use pagination.
- Prevent duplicate operations.
- Use transactions where necessary.
- Apply retention and expiration policies.
- Preserve existing data during schema migration.
- Never use publicly readable database collections for private information.

---

# 21. Reliability, Offline Support, and Synchronization

Implement reliable behavior for real-world network conditions.

- Detect offline and online states.
- Show connection status.
- Preserve unsent drafts.
- Queue appropriate outgoing messages.
- Retry safely after reconnection.
- Prevent duplicate message delivery.
- Synchronize conversation state.
- Recover from temporary database disconnections.
- Handle browser refreshes.
- Handle expired authentication sessions.
- Handle interrupted uploads.
- Handle call reconnection.
- Provide clear error and recovery messages.

Offline support must not falsely report that messages have been delivered or read.

Do not cache private decrypted messages or attachments in an insecure shared browser cache. Apply appropriate local-device protection and cache-clearing behavior on logout.

---

# 22. PWA and Browser Experience

Keep M R S as a real website, with optional PWA installation.

Implement:
- Web app manifest.
- Service worker.
- Installable application experience.
- App icons using the approved M R S logo assets.
- Responsive layout.
- Browser back-button support.
- Mobile keyboard handling.
- Appropriate viewport and safe-area support.
- Secure HTTPS access.
- Browser permission handling.
- Graceful unsupported-feature messages.

Support current versions of major desktop and mobile browsers, including Android Chrome.

Do not promise features on browsers that do not support the required APIs.

---

# 23. Performance and Scalability

Optimize the application for real usage.

- Lazy-load application sections.
- Paginate conversations and messages.
- Compress images and thumbnails.
- Stream media where appropriate.
- Avoid unnecessary real-time listeners.
- Clean up unused WebRTC streams.
- Release media tracks after calls.
- Reduce unnecessary frontend re-renders.
- Optimize database queries.
- Monitor backend errors and performance.
- Implement storage quotas and configurable resource limits.
- Design for additional users without exposing private data.

Use free-tier services where practical, but do not pretend that unlimited storage, unlimited TURN traffic, unlimited push delivery, or unlimited hosting is free.

Do not silently switch to a paid service. Explain any required paid infrastructure and obtain approval before introducing mandatory costs.

---

# 24. Visual Design and User Experience

Use the approved M R S logo and branding.

Design direction:
- Professional.
- Minimal.
- Clean.
- Realistic.
- Premium.
- Fast.
- Easy to understand.
- Consistent on desktop and mobile.

Use:
- Deep navy, white, and refined blue accents.
- Clear typography.
- Consistent spacing.
- Subtle borders and shadows.
- Rounded but restrained interface elements.
- Accessible contrast.
- Clear message bubbles.
- Distinct incoming and outgoing messages.
- Readable timestamps.
- Meaningful loading indicators.
- Consistent icons.

Avoid:
- Excessive animation.
- Unnecessary visual effects.
- Cluttered layouts.
- Fake online indicators.
- Fake delivery/read receipts.
- Decorative buttons that do nothing.
- Placeholder functionality presented as complete.

Every screen must include proper empty, loading, error, success, and offline states.

---

# 25. Required Application Screens

Ensure the complete system includes:

1. Signup.
2. Login.
3. Password recovery.
4. Main Chats screen.
5. Individual private conversation.
6. Contact discovery.
7. Contact requests.
8. Contact profile.
9. Status feed.
10. Create status.
11. View status.
12. Status audience settings.
13. Calls screen.
14. Incoming call screen.
15. Outgoing call screen.
16. Active audio call screen.
17. Active video call screen.
18. Shared media screen.
19. Starred messages.
20. Archived chats.
21. Blocked contacts.
22. Notifications.
23. User profile.
24. Privacy settings.
25. Security settings.
26. Appearance settings.
27. Storage settings.
28. Active devices and sessions.
29. Account deletion.
30. Administrator dashboard.
31. Security incident dashboard.
32. Audit log viewer.
33. System health and operational monitoring.

Do not create screens for groups or communities.

---

# 26. Testing and Production Verification

Do not consider the implementation complete merely because the interface renders.

Test using at least two real user accounts and two separate devices or browser sessions.

## Authentication Tests
- Register a new account.
- Prevent duplicate M R S IDs.
- Log in using M R S ID and password.
- Log out.
- Recover a password.
- Revoke a session.
- Verify account isolation.

## Contact Tests
- Search by exact M R S ID.
- Send and accept a contact request.
- Reject a request.
- Remove a contact.
- Block and unblock a contact.
- Verify unauthorized users cannot initiate conversations.

## Messaging Tests
- Send and receive messages in real time.
- Verify timestamps.
- Verify delivery and read receipts.
- Test replies, reactions, editing, deletion, and forwarding.
- Test reconnecting after network interruption.
- Verify messages remain private to authorized participants.

## Attachment Tests
- Upload and download supported files.
- Verify previews.
- Test interrupted uploads.
- Test unauthorized file access.
- Verify encrypted storage and secure delivery.

## Calling Tests
- Test audio calls.
- Test video calls.
- Test incoming call acceptance and rejection.
- Test microphone and camera permissions.
- Test network interruptions.
- Test TURN relay connectivity.
- Test extended calls.
- Verify accurate call history.

## Status Tests
- Publish text, image, and video statuses.
- Test audience restrictions.
- Verify viewer lists.
- Test replies.
- Verify automatic 24-hour expiration.
- Verify unauthorized users cannot access status media.

## Security Tests
- Test database authorization.
- Test cross-account access attempts.
- Test session expiration.
- Test brute-force protection.
- Test attachment authorization.
- Verify administrators cannot access private conversation content under the default privacy model.
- Verify audit logs.
- Verify encryption implementation and device verification.

## Browser Tests
- Test Android Chrome.
- Test desktop Chrome.
- Test mobile responsive layout.
- Test PWA installation.
- Test notification permissions.
- Test browser refresh and back navigation.
- Test offline and reconnection behavior.

Fix all critical and high-severity issues before production deployment.

---

# 27. Deployment and Real-World Operation

Deploy the existing M R S website as a real production service.

Requirements:
- Production HTTPS domain.
- Production authentication configuration.
- Production database.
- Private storage.
- Secure backend deployment.
- Correct environment variables.
- Secure secrets.
- Database indexes.
- Database security rules.
- Storage access rules.
- PWA manifest.
- Service worker.
- Notification backend.
- WebRTC signaling.
- TURN configuration where necessary.
- Monitoring and error reporting.
- Backup and recovery procedures.

Separate development, staging, and production environments.

Never expose development credentials or test data in production.

Before applying database migrations, back up existing data and verify the migration process.

---

# 28. Implementation Procedure

Follow this order to protect the existing system:

**Phase 1 — Inspection and protection**
- Inspect the current implementation.
- Identify existing working features.
- Back up important data and configuration.
- Identify missing backend services.
- Prepare a safe migration plan.

**Phase 2 — Core platform**
- Authentication.
- User profiles.
- Contact discovery.
- Contact requests.
- Private conversation creation.
- Real-time messaging.

**Phase 3 — Messaging capabilities**
- Receipts.
- Typing indicators.
- Replies.
- Reactions.
- Editing and deletion.
- Forwarding.
- Search.
- Attachments.
- Voice messages.

**Phase 4 — Communication features**
- Audio calls.
- Video calls.
- Call history.
- 24-hour status.
- Status audience permissions.

**Phase 5 — Privacy and security**
- E2EE.
- Device verification.
- Privacy settings.
- Session management.
- Blocking and reporting.
- Privacy-safe administration.

**Phase 6 — User experience**
- Responsive layouts.
- Notifications.
- PWA.
- Themes.
- Accessibility.
- Offline handling.

**Phase 7 — Production**
- Full integration testing.
- Security testing.
- Performance optimization.
- Deployment.
- Monitoring.
- Backup and recovery verification.

Each phase must integrate with the existing system and preserve previously completed work.

---

# 29. Mandatory Completion Rules

For every feature:

1. Build the actual frontend interface.
2. Implement the real backend operation.
3. Connect the feature to the correct authenticated user.
4. Enforce permissions on the server.
5. Handle success and failure states.
6. Test it using separate real user accounts.
7. Verify that private information is not exposed to unauthorized users.
8. Verify that existing features still work.

If a feature requires an external service, API key, domain, infrastructure, or paid plan, identify the dependency and explain the setup requirements. Never substitute a fake implementation.

If a capability cannot be completed in the current environment, clearly identify what remains incomplete and what is required to finish it.

Do not mark unfinished features as completed.

# FINAL EXPECTED RESULT

Transform the existing M R S website into a complete, real-world private communication platform with professional messaging, private file sharing, voice messages, one-to-one audio/video calls, 24-hour status, contact management, notifications, privacy settings, device management, and secure administration.

The system must be genuinely usable by real registered users across supported browsers and devices.

**Preserve the established M R S identity and requirements. Extend the existing implementation, test every feature, and deliver working functionality—not a demonstration of what the system might look like.**