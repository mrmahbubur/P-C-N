# M R S — Production Incoming Call Ringing, Browser Wake-Up & Push Notification System

## 1. Main Objective

Implement a genuine WhatsApp-style incoming and outgoing calling notification system in the existing **M R S Private Communication Network** website.

M R S is a browser-based communication platform. Users access it through desktop and mobile browsers, so incoming calls must be detected and presented even when:

- The M R S website is open in the foreground.
- The user is viewing another website tab.
- The browser is minimized or running in the background.
- The user has switched to another mobile application.
- The browser window is not currently displaying M R S.
- The user has installed M R S as a Progressive Web App (PWA), where supported.

Use WebRTC for real-time audio/video communication, authenticated backend signaling, Web Push, browser notifications, and service workers.

Do not create a fake notification, simulated ringing system, or frontend-only calling mechanism.

## 2. Required Technical Architecture

Implement these connected components:

1. **WebRTC:** Real-time one-to-one audio and video communication.
2. **Firebase Authentication:** Verify caller and recipient identities.
3. **Firestore:** Store call invitations, call state, device registrations, and call history.
4. **Secure backend:** Validate invitations, manage call lifecycle, and send push notifications.
5. **Web Push API:** Deliver incoming-call alerts to registered browsers.
6. **Service Worker:** Receive push events and display persistent notifications.
7. **Browser Notifications API:** Display native operating-system notifications.
8. **Realtime signaling:** Deliver offers, answers, ICE candidates, and call-state updates.
9. **PWA support:** Allow users to install the website on supported devices for a more app-like browser experience.

Keep the website as a real web application. Do not convert it into an Android APK, native application, WebView wrapper, or hybrid application.

## 3. First-Time Notification Setup

Create a notification setup process inside M R S.

Add this section:

Settings → Notifications → Incoming Calls

Provide the following controls:

- Enable incoming-call notifications.
- Enable message notifications.
- Enable ringtone.
- Enable vibration where supported.
- Select ringtone.
- Select notification sound volume.
- Test notification.
- Test incoming-call sound.
- Show notification permission status.
- Show registered browser/device sessions.
- Remove an old browser/device subscription.

Add a clear **Enable Notifications** button.

When the user clicks it:

1. Check HTTPS availability.
2. Check browser notification support.
3. Register the service worker.
4. Request notification permission directly from the user's action.
5. If permission is granted, create a Push API subscription.
6. Use the application's VAPID public key for subscription.
7. Send the subscription to the authenticated backend.
8. Associate it with the user's M R S ID and current device session.
9. Store the subscription securely.
10. Verify that the subscription is active.
11. Display a successful setup confirmation.

Never request notification permission automatically when the website first loads.

If the user denies permission, explain how to enable it through browser settings. Do not repeatedly display permission prompts.

## 4. Device Registration and Multi-Device Support

Allow the same M R S account to register multiple browser sessions.

For every registered device/session, maintain:

- M R S user ID.
- Unique device/session ID.
- Push subscription endpoint.
- Encrypted subscription keys.
- Browser identification.
- Registration timestamp.
- Last successful activity.
- Notification permission status.
- Subscription validity.
- Device status.

Security requirements:

- Keep push subscription endpoints and authentication data private.
- Never expose another user's subscriptions.
- Never allow the frontend to send arbitrary push notifications.
- Authenticate every device registration and removal request.
- Remove expired or invalid subscriptions.
- Revoke subscriptions after logout when appropriate.
- Allow users to remove individual registered devices.

When a call arrives, notify all eligible registered sessions belonging to the recipient.

If the recipient answers on one device, cancel the incoming-call notification on the recipient's other sessions.

## 5. Outgoing Call Process

When a user presses the Audio Call or Video Call button:

1. Confirm the caller is authenticated.
2. Confirm the recipient is an approved contact.
3. Verify neither user is blocked.
4. Check that the recipient has not disabled incoming calls.
5. Check the recipient's availability and active call state.
6. Generate a unique, secure call ID.
7. Create the call invitation on the backend.
8. Record the caller, recipient, call type, creation time, and expiration time.
9. Send the invitation through real-time signaling.
10. Send Web Push notifications to eligible registered recipient devices.
11. Display the outgoing-call screen.
12. Start the calling ringtone locally for the caller.
13. Display a live "Calling..." state.
14. Wait for the recipient to accept, reject, become unavailable, or reach the invitation timeout.

The caller must not receive a false "Ringing" status merely because a push notification was submitted. Distinguish between invitation sent, notification dispatched, recipient alerted where confirmed, and recipient answered.

## 6. Incoming Call Detection and Automatic Ringing

This is the most important component.

Implement three notification layers.

### Layer A: Website Open in Foreground

When the recipient is actively using M R S:

- Receive the call invitation through realtime signaling.
- Immediately display a full-screen or prominent incoming-call interface.
- Start the incoming ringtone, provided audio playback has been unlocked through prior user interaction.
- Display caller name and M R S ID.
- Show caller profile picture if available.
- Display Audio Call or Video Call.
- Show Accept and Decline controls.
- Display an incoming-call animation.
- Keep the notification visible until the call is answered, declined, cancelled, or expired.

### Layer B: Website in Background or Another Tab

When the M R S tab is in the background:

- Receive the incoming invitation through realtime signaling while the page remains connected.
- Show a browser/system notification when permitted.
- Use a persistent notification through the service worker where supported.
- Include caller name, M R S ID, and call type.
- Use the M R S logo as the notification icon.
- Use an appropriate notification title, such as "Incoming M R S Audio Call".
- Provide an Open M R S action.
- Provide Accept and Decline actions only on platforms where they are supported and can be handled securely.
- Bring the user back to the correct incoming-call screen when the notification is activated.

Do not assume that background JavaScript will continue running indefinitely.

### Layer C: Website Not Currently Open

Use Web Push and the registered service worker.

When the backend receives a valid call invitation:

1. Confirm the recipient's account and active notification subscriptions.
2. Send a Web Push message to each eligible subscription.
3. Include only the minimum necessary information, such as call ID, event type, and expiration timestamp.
4. Do not include private message content, encryption keys, or sensitive account information.
5. The service worker receives the push event.
6. Verify the event type and validate the call ID through the authenticated backend.
7. Display a persistent incoming-call notification.
8. Show caller identity only according to the recipient's privacy settings.
9. When the recipient taps the notification, open or focus the M R S website.
10. Navigate to the authenticated incoming-call screen.
11. Revalidate that the call is still active.
12. Display Accept and Decline controls.

Do not attempt to run a continuous background process or maintain a permanent WebSocket inside the service worker.

Use the Push API for background notification delivery.

## 7. Important: Accepting Calls and Automatically Activating Media

A notification must never automatically answer a call.

The correct process is:

1. An incoming call notification arrives.
2. The user opens the notification or incoming-call screen.
3. The user presses Accept.
4. The website verifies that the invitation remains valid.
5. The website requests microphone permission if it has not already been granted.
6. For video calls, it also requests camera permission.
7. The browser activates the permitted media devices.
8. WebRTC establishes the secure connection.
9. The interface changes to the active-call screen.

Never activate a microphone or camera without the user's explicit action and browser permission.

If permission is denied, show a useful explanation and allow the user to retry after changing browser permissions.

## 8. Incoming Call Screen Design

Create a clean, premium, responsive incoming-call interface.

Display:

- M R S branding.
- Caller profile picture.
- Caller display name.
- Caller M R S ID.
- "Incoming Audio Call" or "Incoming Video Call".
- Incoming ringtone state.
- Call invitation status.

Provide two large controls:

- **Accept:** Green, clear, accessible.
- **Decline:** Red, clear, accessible.

For video calls, display the video-call indicator.

For audio calls, display the audio-call indicator.

The interface must work on desktop, tablet, and mobile browsers.

Avoid unnecessary animations that reduce performance or delay call acceptance.

## 9. Ringtone and Vibration

Implement a real incoming ringtone system.

- Use an original, royalty-free ringtone.
- Store the audio asset locally.
- Provide ringtone selection.
- Provide ringtone volume settings.
- Provide a mute option.
- Play the ringtone while an incoming call is pending when browser playback policies permit.
- Stop ringing immediately when the invitation is accepted, declined, cancelled, or expired.
- Support vibration where the browser and operating system permit it.
- Never assume a custom ringtone can play from a service worker.
- Use native notification behavior as the background fallback.

Important browser limitation:

A browser may block audio autoplay until the user has interacted with the website. Therefore, create a one-time audio-unlock process when the user taps an Enable Sound or Test Ringtone button. Handle autoplay rejection gracefully.

Do not promise that custom audio will ring when the website is closed or the browser is suspended. In that situation, rely on the operating system's notification behavior where supported.

## 10. Call Invitation Expiration and Synchronization

Use a configurable default incoming-call timeout, such as 40 seconds.

The backend must be the authoritative source of call state.

Supported call states:

- initiating
- ringing
- accepted
- rejected
- cancelled
- missed
- connecting
- connected
- reconnecting
- ended
- failed
- expired

Use atomic backend transactions to prevent two devices from accepting the same incoming invitation.

When the recipient accepts:

- Change the call state to accepted.
- Notify the caller.
- Cancel outstanding incoming notifications.
- Update every recipient session.
- Start WebRTC negotiation.

When the recipient rejects:

- Change the state to rejected.
- Stop ringing everywhere.
- Notify the caller.

When the caller cancels:

- Change the state to cancelled.
- Stop recipient notifications and ringing.

When the invitation expires:

- Mark it expired.
- Record a missed call where appropriate.
- Stop all ringing.
- Prevent late acceptance.

Every device must display the same authoritative call state.

## 11. WebRTC Connection and Recovery

Use genuine WebRTC peer connections.

Implement:

- Authenticated offer/answer exchange.
- ICE candidate signaling.
- STUN configuration.
- Optional TURN relay configuration.
- ICE connection-state monitoring.
- Signaling reconnection.
- ICE restart when appropriate.
- Network change detection.
- Microphone and camera state synchronization.
- Connection quality indicators.
- Proper resource cleanup.

Do not claim that STUN alone guarantees connectivity.

Provide a configurable TURN service for networks where direct connections fail. Explain any external infrastructure costs before enabling a paid service.

Maintain the existing requirement that calls have no arbitrary application-imposed duration cutoff. Actual call duration remains dependent on network, browser, and infrastructure availability.

## 12. Notification Security and Privacy

- Authenticate all call invitations.
- Validate caller and recipient authorization on the backend.
- Prevent forged incoming-call notifications.
- Prevent notification replay attacks.
- Use short-lived call invitation tokens.
- Never put private encryption keys in push payloads.
- Never include message contents in call notifications.
- Use HTTPS and secure push delivery.
- Apply rate limits to outgoing call invitations.
- Prevent unauthorized call-room access.
- Validate all notification actions against current backend call state.
- Do not allow a notification click to bypass authentication.
- Never expose private account information through notification payloads.
- Respect blocked contacts and user notification preferences.

## 13. User Privacy and Availability Settings

Add these settings:

**Incoming Call Preferences**
- Allow calls from approved contacts.
- Mute incoming calls.
- Enable or disable video calls.
- Enable or disable audio calls.
- Enable or disable browser notifications.
- Enable or disable ringtone.
- Choose notification privacy.
- Manage registered devices.

**Notification Privacy**
- Show caller name.
- Show caller M R S ID.
- Show generic incoming-call notification.

If a user is offline, do not falsely show them as online.

Do not reveal a user's browser activity, device activity, or private session information to other contacts.

## 14. Missed Calls and Call History

Create a dedicated Calls screen.

Display:

- Caller or recipient name.
- M R S ID.
- Profile image.
- Audio/video call indicator.
- Incoming/outgoing indicator.
- Missed-call indicator.
- Date and time.
- Call duration where applicable.
- Call status.

Allow users to call back directly from call history.

Keep call history private and accessible only to the relevant account.

## 15. Browser Compatibility and Fallback

Implement feature detection rather than assuming all browsers support the same capabilities.

- HTTPS is mandatory for production service workers, push notifications, and media capture.
- Use persistent service-worker notifications for supported mobile browsers.
- Use regular browser notifications where appropriate on desktop.
- Provide in-app incoming-call alerts when push is unavailable.
- Show a notification setup warning when permission is denied.
- Show a browser compatibility warning when required features are unavailable.
- If a browser cannot support background notifications, clearly explain that the website must remain open for reliable incoming-call alerts.
- Never display a false notification-delivery success message.

Provide a supported-browser test matrix for Android Chrome, desktop Chrome, Edge, Firefox, and Safari where applicable. Test installed PWA behavior separately from ordinary browser-tab behavior.

## 16. Backend Data Structure

Create secure collections or equivalent backend records:

**callInvitations**
- callId
- callerUserId
- recipientUserId
- callType
- callState
- createdAt
- expiresAt
- acceptedAt
- endedAt
- failureReason

**deviceSubscriptions**
- subscriptionId
- userId
- deviceSessionId
- pushEndpoint
- encryptedSubscriptionKeys
- browserInfo
- permissionStatus
- createdAt
- lastActiveAt
- subscriptionStatus

**callHistory**
- callId
- participantUserIds
- callType
- finalStatus
- startedAt
- endedAt
- durationSeconds

Apply strict database security rules and backend validation. Never allow clients to directly modify privileged call states or another user's subscription records.

## 17. Testing Requirements Before Production

Test all of the following with two separate M R S accounts and real devices:

1. Both users have M R S open in the foreground.
2. Recipient is on another browser tab.
3. Recipient is using another mobile application.
4. Recipient has minimized the browser.
5. Recipient has closed the M R S tab but the browser and push subscription remain available.
6. Recipient has installed M R S as a PWA.
7. Recipient has denied notification permission.
8. Recipient has revoked notification permission after registration.
9. Recipient has disabled ringtone.
10. Recipient has multiple registered devices.
11. Recipient accepts on one device while another device is showing the incoming notification.
12. Caller cancels before the recipient answers.
13. Recipient declines the call.
14. Recipient does not respond before timeout.
15. Recipient loses internet connectivity.
16. WebRTC connection fails and reconnects.
17. User logs out while an incoming notification is pending.
18. User removes an old device subscription.
19. Browser restarts and the user receives another incoming call.
20. The website is opened from a notification after authentication expires.

Verify that no stale incoming-call screen, duplicate ringtone, duplicate call, or incorrect online status remains after each test.

## 18. Final Implementation Rules

- Integrate this into the existing M R S system.
- Do not rebuild the application.
- Do not remove or break existing chat, contacts, status, authentication, security, or calling features.
- Do not introduce group calling or group chats.
- Do not use simulated push notifications.
- Do not claim background calling works on browsers that do not support the required capabilities.
- Do not automatically answer calls or activate media devices.
- Do not depend only on a continuously open WebSocket.
- Use actual server-side Web Push delivery and service-worker event handling.
- Keep all sensitive call data protected.
- Use production error handling, monitoring, logging without private media/content, and recovery mechanisms.

### Expected Final Result

M R S must behave as closely as a modern messaging application can within browser capabilities:

When one approved contact calls another, the recipient should receive an incoming-call alert even if they are viewing another tab or using another application, provided their browser, device, permissions, and push subscription support it. The recipient can open the notification, accept the call, and begin a genuine WebRTC audio/video conversation.

The website must remain a browser-based platform, with transparent handling of browser limitations and no false promises of native-app-level background behavior.