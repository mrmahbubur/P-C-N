# M R S — COMPLETE WHATSAPP-STYLE WEBSITE REDESIGN AND SYSTEMATIC PRODUCTION UPGRADE

**Product:** M R S  
**Tagline:** PRIVATE COMMUNICATION NETWORK  
**Platform:** Browser-based communication website  
**Design reference:** WhatsApp Web and WhatsApp mobile user experience  
**Implementation:** Upgrade the existing application, connect all features to the real backend, and prepare for real users.

## 1. MASTER DEVELOPMENT INSTRUCTION

Transform the existing M R S website into a complete, polished, professional communication platform with a familiar WhatsApp-style interface and user experience.

This must be a genuine working product, not a prototype, static design, mockup, demonstration, or simulated application.

### Mandatory development rules

1. Inspect the existing application before making changes.
2. Preserve all existing working features.
3. Preserve existing user accounts, contacts, conversations, and files.
4. Reuse the existing backend, authentication, database, and storage wherever possible.
5. Upgrade the application systematically rather than replacing it unnecessarily.
6. Connect every visible button, icon, menu, setting, and action to its actual function.
7. Implement all required backend operations and authorization.
8. Make all features responsive across mobile, tablet, and desktop browsers.
9. Do not create fake users, demo conversations, or simulated calling.
10. Do not leave unfinished buttons or nonfunctional controls.
11. Do not display technical infrastructure or administration information to ordinary users.
12. Never claim a feature works until its actual functionality has been tested.

If an existing feature is broken, repair its underlying implementation rather than hiding the problem.

---

# 2. WHATSAPP-STYLE VISUAL DESIGN

## 2.1 Overall appearance

Create a realistic, familiar, clean communication interface inspired by WhatsApp's usability, layout, and interaction patterns.

Do not copy proprietary branding, logos, or protected artwork.

The design should include:

- Clean navigation.
- Familiar conversation list.
- Rounded message bubbles.
- Profile avatars.
- Clear timestamps.
- Read and delivery indicators.
- Modern attachment controls.
- Professional calling interface.
- Responsive mobile navigation.
- Subtle animations.
- Comfortable spacing.
- Clear typography.

Use the established M R S brand identity.

### Color system

| Element | Color |
|---|---|
| Primary brand | `#101C35` |
| Main accent | `#2563EB` |
| Secondary accent | `#22D3EE` |
| Light background | `#F8FAFC` |
| White surfaces | `#FFFFFF` |
| Main text | `#111827` |
| Secondary text | `#64748B` |
| Borders | `#E2E8F0` |
| Incoming bubble | `#FFFFFF` |
| Outgoing bubble | `#DBF4E4` |
| Success | `#16A34A` |
| Warning | `#D97706` |
| Error | `#DC2626` |

Provide complete light and dark themes.

## 2.2 Desktop application layout

Use a familiar WhatsApp Web-inspired two-panel layout with an optional contextual panel.

**Left sidebar: approximately 350–400 px**

- Brand logo.
- User profile.
- Navigation icons.
- Search.
- New conversation.
- Conversation filters.
- Recent conversations.
- Unread indicators.
- Contact request indicators.

**Main conversation area: remaining available width**

- Conversation header.
- Contact profile.
- Audio call.
- Video call.
- Conversation search.
- More options.
- Message history.
- Message composer.

**Optional contact information panel**

- Contact profile.
- Shared media.
- Shared documents.
- Search within conversation.
- Mute.
- Archive.
- Block.
- Delete conversation.

Open the contextual panel only when the user requests it.

## 2.3 Mobile application layout

Create a dedicated mobile interface, not a compressed desktop interface.

Main screens:

- Chats.
- Calls.
- Status.
- Contacts.
- Settings.

Mobile requirements:

- Compact header.
- Profile access.
- Search.
- Bottom navigation.
- Full-screen conversation.
- Full-screen calling.
- Back navigation.
- Responsive attachment preview.
- Touch-friendly controls.
- Correct mobile keyboard handling.
- Safe-area spacing.

When a conversation opens, replace the conversation list with the active chat. Provide a clear back button.

---

# 3. MAIN NAVIGATION AND USER EXPERIENCE

Use exactly these main navigation sections:

1. Chats
2. Calls
3. Status
4. Contacts
5. Settings

Do not add Groups or Communities.

### Navigation behavior

Each item must open a fully functional screen connected to real application data.

Maintain the user's current navigation state where appropriate.

Display unread indicators and relevant notification badges.

Use consistent icons and active navigation states.

---

# 4. CHATS — COMPLETE WHATSAPP-STYLE EXPERIENCE

## 4.1 Conversation list

Display:

- Contact profile image.
- Contact display name.
- M R S ID.
- Latest message preview.
- Last message timestamp.
- Unread message count.
- Sent/delivered/read indicator where appropriate.
- Muted icon.
- Pinned icon.

Implement:

- Search conversations.
- Start new conversation.
- Pin conversation.
- Unpin conversation.
- Archive.
- Unarchive.
- Mute.
- Unmute.
- Mark unread.
- Delete conversation according to the configured deletion policy.

Every action must update the actual backend or the appropriate persisted account preference.

## 4.2 Conversation header

Display:

- Contact avatar.
- Display name.
- M R S ID.
- Online/last-seen information where permitted.
- Audio call button.
- Video call button.
- Search icon.
- More options.

Do not display a contact's private information without authorization.

## 4.3 Message area

Create familiar incoming and outgoing message bubbles.

Support:

- Text.
- Emojis.
- Replies.
- Reactions.
- Editing.
- Deleting.
- Forwarding.
- Copying.
- Pinning.
- Timestamps.
- Date separators.
- Unread message divider.
- Sent status.
- Delivered status.
- Read status.
- Typing indicators.
- Message search.
- Disappearing messages.

Use pagination and efficient real-time updates.

Do not reload the entire conversation whenever a new message arrives.

## 4.4 Message composer

At the bottom of the chat, provide:

- Emoji button.
- Attachment button.
- Text input.
- Voice recording button.
- Send button.

Support:
- Enter to send on desktop.
- Shift+Enter for new lines.
- Natural mobile keyboard behavior.
- Automatic input resizing.
- Draft preservation where safe.

## 4.5 Message action menu

When a user selects a message, show only actions that are valid for that message and user.

Possible actions:

- Reply.
- React.
- Copy.
- Forward.
- Pin.
- Edit own message.
- Delete own message.
- View message information.

Never show editing or deletion controls that the current user is not authorized to use.

---

# 5. MEDIA AND ATTACHMENTS

## 5.1 Attachment menu

Provide clear attachment options:

- Photos.
- Videos.
- Documents.
- Audio files.
- Other supported files.

Supported formats:

- PDF.
- DOC/DOCX.
- XLS/XLSX.
- PPT/PPTX.
- TXT.
- ZIP.
- JPG/JPEG.
- PNG.
- WebP.
- MP3.
- WAV.
- MP4.

## 5.2 Attachment experience

Display:

- File preview.
- File name.
- File size.
- Upload progress.
- Download progress.
- Cancel upload.
- Retry failed upload.
- Download.
- Open supported preview.
- Delete where authorized.

Use private storage and authenticated access.

Do not create public permanent URLs for private files.

Validate uploads on the backend, not only in the browser.

## 5.3 Image and video viewing

Implement a media viewer with:

- Full-screen viewing.
- Previous/next navigation.
- Image zoom where supported.
- Video playback controls.
- Download where permitted.
- Close button.
- Sender and timestamp.

Do not load all conversation media at once.

---

# 6. VOICE MESSAGES

Implement genuine browser-based voice recording.

Include:

- Microphone permission.
- Start recording.
- Stop recording.
- Cancel.
- Preview.
- Send.
- Playback.
- Pause.
- Playback progress.
- Duration.
- Download where permitted.

Show a recording indicator and elapsed time.

Never access the microphone before explicit user action.

---

# 7. COMPLETE CONTACT SYSTEM

Use M R S ID-based contacts only.

## 7.1 Contact discovery

Allow users to:

- Enter an exact M R S ID.
- Find an eligible account.
- View permitted profile information.
- Send contact request.
- Cancel sent request.
- Accept request.
- Reject request.
- Remove contact.
- Block contact.
- Unblock contact.

Do not provide public account directory access or phone-number discovery.

Implement backend rate limiting and prevent account enumeration.

## 7.2 Contact management screen

Organize:

- All contacts.
- Pending requests.
- Sent requests.
- Blocked contacts.

Every contact must have functional actions.

## 7.3 Contact profile

Display:

- Profile image.
- Display name.
- M R S ID.
- About information where shared.
- Message.
- Audio call.
- Video call.
- Remove contact.
- Block.

---

# 8. COMPLETE CALLING SYSTEM

## 8.1 Calls screen

Create a dedicated call history interface.

Include:

- All calls.
- Incoming calls.
- Outgoing calls.
- Missed calls.

Each item should display:

- Contact avatar.
- Contact name.
- M R S ID.
- Call type.
- Direction.
- Date and time.
- Duration.
- Missed-call status.

Provide:

- Call back.
- Open contact.
- Delete history entry.
- Clear history.

## 8.2 Audio calling

Implement genuine one-to-one WebRTC audio calling.

Controls:

- Microphone mute/unmute.
- Speaker selection where supported.
- Call duration.
- Connection state.
- End call.

## 8.3 Video calling

Implement genuine two-way WebRTC video.

Display:

- Remote participant video as the primary view.
- Local video preview.
- Contact identity.
- Call duration.
- Connection status.

Controls:

- Camera on/off.
- Microphone mute/unmute.
- Switch camera where supported.
- Fullscreen.
- Speaker controls where supported.
- End call.

### Critical video requirement

Both participants must see and hear each other.

For every call:

- Maintain separate local and remote MediaStreams.
- Correctly handle ontrack events.
- Attach remote tracks to the remote video element.
- Preserve existing remote tracks when additional tracks arrive.
- Apply SDP offer and answer correctly.
- Exchange ICE candidates correctly.
- Handle candidate queueing.
- Prevent duplicate peer connections.
- Handle simultaneous offers.
- Implement connection recovery.
- Clean up media tracks after calls.

Do not show the caller's local video in place of the recipient's remote video.

Do not mark a video call successful until both remote streams have been tested on separate devices.

## 8.4 Incoming call experience

Use Web Push, service workers, browser notifications, and authenticated realtime signaling.

Support incoming call alerts when the browser and operating system permit them.

Show:

- Caller identity.
- Audio/video call type.
- Accept.
- Decline.

Respect notification permissions and browser limitations.

Never automatically answer a call or activate the microphone/camera.

Do not impose arbitrary application-level call-duration limits.

Actual connectivity depends on the user's browser, network, and infrastructure.

---

# 9. STATUS — 24-HOUR SYSTEM

Create a WhatsApp-style status feed.

Support:

- Text status.
- Image status.
- Video status.
- Captions.
- Audience selection.
- View status.
- Next/previous.
- Pause/resume.
- Reply privately.
- Delete own status.

Automatically expire updates after 24 hours.

Display:

- Contact avatar.
- Contact name.
- New/unseen status indicator.
- Time of publication.
- Progress indicator.

Audience controls:

- All approved contacts.
- Selected contacts.
- Exclude selected contacts.

The owner may see their status viewers.

Use private media storage and backend-enforced audience permissions.

---

# 10. PROFILE AND ACCOUNT MANAGEMENT

Create a clean profile screen.

Include:

- Profile image.
- Display name.
- M R S ID.
- About.
- Recovery email management.
- Password change.
- Active sessions.
- Logout.
- Account deletion request.

Support secure signup and login using M R S ID and password.

Require verified recovery email for account recovery.

Never store plaintext passwords.

Never expose existing passwords.

---

# 11. SETTINGS

Create a well-organized settings interface with the following sections.

### Account
- Profile.
- M R S ID.
- Recovery email.
- Password.
- Sessions.
- Logout.
- Account deletion.

### Privacy
- Last seen.
- Online visibility.
- Profile photo visibility.
- About visibility.
- Read receipts.
- Blocked contacts.
- Status audience.
- Notification preview privacy.

### Security
- Active devices.
- Session management.
- Device removal.
- Login alerts.
- Device verification.
- Encryption information.

### Notifications
- Messages.
- Calls.
- Missed calls.
- Contact requests.
- Status replies.
- Ringtone.
- Volume.
- Vibration where supported.
- Browser permission.
- Test notification.

### Appearance
- Light mode.
- Dark mode.
- System default.
- Wallpaper.
- Font size.
- Reduced motion.
- Chat density.

### Storage and data
- Storage usage.
- Media usage.
- Cache management.
- Data-saving preferences.

Every setting must save and apply correctly.

---

# 12. SEARCH AND ORGANIZATION

Implement real search across:

- Approved contacts.
- Conversations.
- Messages.
- Shared images.
- Shared documents.
- Shared media.

Provide:

- Search filters.
- Date filtering where supported.
- Pagination.
- Clear search.
- Search-result navigation.

Respect account authorization and conversation access.

Implement chat pinning, archiving, muting, unread filtering, and conversation search.

---

# 13. NOTIFICATION SYSTEM

Implement real notifications for:

- Incoming messages.
- Contact requests.
- Accepted requests.
- Incoming audio calls.
- Incoming video calls.
- Missed calls.
- Status replies.
- Security alerts.

Support:
- In-app notification center.
- Browser notifications.
- Push notifications.
- Read/unread state.
- Click-to-open destination.
- Clear notifications.

Never include decrypted private message content or encryption keys in push payloads.

---

# 14. REALTIME CONNECTION AND BACKEND INTEGRATION

Connect every user-facing feature to the existing backend.

The backend must provide authoritative handling for:

- Authentication.
- Account registration.
- Contact requests.
- Contact relationships.
- Conversations.
- Message persistence.
- Delivery status.
- Read status.
- Attachment authorization.
- Call invitations.
- WebRTC signaling.
- Call lifecycle.
- Push notification delivery.
- Status creation.
- Status expiration.
- Privacy settings.
- Session management.

Use secure backend APIs or existing Firebase services.

Implement:
- Realtime listeners.
- Transaction-safe state updates.
- Idempotent event processing.
- Retry handling.
- Pagination.
- Reconnection.
- Server-authoritative timestamps.
- Access control.
- Input validation.

Do not rely on frontend-only security checks.

---

# 15. PRIVACY AND USER-FACING INFORMATION

Ordinary users should see only the features and information necessary to use M R S.

Do not display internal system information or administrative information in the ordinary user interface.

### Never show ordinary users:

- Backend architecture.
- Database collection names.
- Internal database records.
- API endpoints.
- Server configuration.
- Infrastructure dashboards.
- Internal logs.
- Debug traces.
- Developer diagnostics.
- Administrative dashboards.
- Administrative permissions.
- Internal service health.
- Deployment information.
- Secret keys.
- Push credentials.
- Internal user-management tools.
- Internal security investigation records.

Do not place administrator navigation or administration controls in the ordinary user interface.

### Backend-only operation

Perform technical operations privately in the backend.

Use:
- Server-side authorization.
- Protected API routes.
- Private configuration.
- Secure logging.
- Database access rules.
- Role-based authorization.
- Environment variables and secret management.

Never expose credentials or sensitive backend information in frontend source code.

### Important privacy requirement

Do not use this separation to mislead users about how their data is handled.

Provide accurate public privacy and security documentation describing data handling, encryption, retention, and legitimate access.

Do not claim that administrators cannot access information if the implemented architecture permits such access.

---

# 16. DESIGN AND GRAPHIC DETAILS

Use the approved M R S logo and existing logo assets.

Maintain a consistent visual system.

### Icons

Use a single consistent SVG icon library such as Lucide.

Include:
- Chat.
- Call.
- Video.
- Status.
- Contacts.
- Settings.
- Search.
- Attachment.
- Document.
- Image.
- Microphone.
- Camera.
- Notification.
- Profile.
- Privacy.
- Security.
- Archive.
- Pin.
- Mute.
- Delete.
- Send.

### Avatars

Use actual user-uploaded profile images.

Use initials-based fallback avatars where no image exists.

Never generate fake real-user photographs.

### Backgrounds

Use subtle conversation backgrounds with strong text readability.

Provide optional wallpaper settings.

### Animation

Use subtle animations for:
- Screen transitions.
- Message arrival.
- Typing indicators.
- Incoming-call presentation.
- Status progress.
- Loading states.

Respect reduced-motion settings and avoid unnecessary battery usage.

---

# 17. RESPONSIVE BROWSER EXPERIENCE

Support modern Android, iOS, desktop, and tablet browsers to the extent that their capabilities permit.

Implement:
- Responsive layouts.
- HTTPS.
- Browser permission handling.
- PWA manifest.
- Service worker.
- Push notifications.
- Camera and microphone permission handling.
- Mobile-safe navigation.
- Correct fullscreen behavior.
- Safe-area support.

Do not promise identical browser background behavior across every operating system.

---

# 18. PERFORMANCE AND ERROR HANDLING

Optimize for real mobile networks.

Implement:
- Lazy loading.
- Pagination.
- Efficient realtime subscriptions.
- Optimized images.
- Code splitting.
- Memory cleanup.
- Media cleanup.
- Connection recovery.
- Upload retries.
- Offline indicators.
- Safe draft preservation.
- Error boundaries.

Provide clear user-facing errors for:

- Failed login.
- Network interruption.
- Message sending failure.
- Upload failure.
- Call failure.
- Permission denial.
- Unsupported browser features.
- Expired session.
- Expired call invitation.

Do not show raw backend errors or internal system traces to users.

Do not falsely mark failed operations as successful.

---

# 19. SYSTEMATIC UPGRADE PROCEDURE

Upgrade the existing system in controlled stages.

### Phase 1 — Existing system audit

Inspect the application and identify existing defects, incomplete features, and data dependencies.

Preserve all existing user data.

### Phase 2 — UI redesign

Implement the WhatsApp-style responsive application shell, navigation, conversation list, active chat layout, themes, and reusable components.

### Phase 3 — Messaging

Connect message display, sending, replies, editing, reactions, deletion, attachments, and delivery status.

### Phase 4 — Contacts

Complete M R S ID search, contact requests, approval, blocking, and contact profiles.

### Phase 5 — Calling

Repair WebRTC two-way video and audio, signaling, ICE, remote media rendering, incoming-call notifications, and call history.

### Phase 6 — Status

Complete publishing, audience permissions, viewing, replies, and automatic 24-hour expiration.

### Phase 7 — Settings

Complete account, privacy, security, notification, appearance, and device preferences.

### Phase 8 — Backend and privacy

Verify authentication, authorization, database security, storage access, push delivery, and privacy enforcement.

### Phase 9 — Real-user testing

Test on two or more accounts and multiple real devices.

### Phase 10 — Production deployment

Run regression tests, verify all existing features, prepare backups and rollback, and deploy the completed upgrade.

---

# 20. FINAL ACCEPTANCE REQUIREMENTS

The application is complete only when all of the following work.

| Feature | Required result |
|---|---|
| Signup | Real account creation |
| Login | M R S ID and password |
| Recovery | Secure verified-email recovery |
| Contacts | Real ID-based contact requests |
| Chat | Real-time private messaging |
| Message status | Correct sent/delivered/read state |
| Attachments | Real protected file transfer |
| Voice messages | Real recording and playback |
| Audio calls | Two-way audio |
| Video calls | Two-way remote video |
| Incoming calls | Real browser notifications where supported |
| Status | Real 24-hour updates |
| Search | Authorized search |
| Settings | Persisted preferences |
| Privacy | Enforced backend access controls |
| Mobile | Fully usable responsive layout |
| Desktop | Complete communication interface |
| PWA | Installable where supported |

For every feature, test both successful and failed operations.

Do not report completion if any required feature is only a visual component.

---

# FINAL INSTRUCTION

Upgrade the existing M R S project into a fully connected, professional, WhatsApp-style browser communication platform for real users.

The ordinary user interface must be clean, familiar, private, and free of internal technical or administrative information.

All technical processing, backend operations, authorization, database handling, security enforcement, and internal administration must remain within their appropriate protected backend environments.

Preserve existing accounts and data. Correct existing bugs. Connect every interface to real services. Test every workflow.

**The final result must be a genuinely usable communication website—not merely a WhatsApp-looking design. Every visible feature must work, every action must connect to its real backend operation, and the complete experience must be tested before release.**