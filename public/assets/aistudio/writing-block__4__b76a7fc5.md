# M R S — CRITICAL REAL-TIME TEXT MESSAGING REPAIR AND PRODUCTION UPGRADE

**IMPORTANT: Upgrade and repair the existing M R S website. Do not create a new project, replace the existing application, or redesign unrelated features.**

The current messaging system has critical failures:
- Text messages are not sending.
- Incoming messages are not being received.
- Messages are not appearing in the chat conversation.
- The chat interface is not displaying the actual conversation history.

Fix the complete messaging workflow from frontend to backend, database, authentication, and real-time synchronization. This must work for real registered users on separate devices and browsers.

## 1. Inspect and diagnose the existing implementation

Before changing code:

1. Inspect the complete existing messaging architecture.
2. Identify the current database, authentication, message services, API endpoints, security rules, and real-time listeners.
3. Inspect browser console errors, backend logs, network requests, database permissions, and failed API responses.
4. Identify why messages cannot be sent, received, stored, or displayed.
5. Check whether the problem comes from incorrect user IDs, conversation IDs, database paths, missing permissions, failed listeners, invalid queries, or frontend state updates.
6. Fix the underlying causes instead of hiding errors or adding temporary workarounds.

Preserve existing user accounts, contacts, conversations, messages, attachments, and other working features.

## 2. Repair the complete message-sending process

When User A writes a text message and presses Send:

1. Verify that User A is authenticated.
2. Verify that User A is authorized to message User B.
3. Validate the message content and length.
4. Generate a unique message ID.
5. Identify the correct one-to-one conversation ID.
6. Create the message using the authenticated sender identity.
7. Save the message securely to the existing database.
8. Confirm successful database storage.
9. Update the sender's chat interface immediately.
10. Deliver the stored message to User B through the real-time messaging service.
11. Update the conversation's latest message, timestamp, and unread count.
12. Update the sender's message status appropriately.

Do not show a successful sent status before the backend confirms that the message has been saved.

Prevent duplicate messages when users tap Send multiple times or when network requests retry.

## 3. Repair incoming message receiving

When User A sends a message to User B:

- User B must receive the message without manually refreshing the website.
- The correct conversation must update immediately.
- The incoming message must appear in the correct position.
- The sender's name, profile image, message text, and timestamp must display correctly.
- Update unread counts.
- Show a notification when appropriate and permitted.
- Play a notification sound only when the user's notification settings allow it.
- Do not deliver messages to the wrong account or conversation.

Implement a reliable authenticated real-time listener using the existing Firebase Firestore real-time system, or the existing equivalent if the project uses another database.

If Firebase Firestore is used:
- Use `onSnapshot` or the appropriate real-time subscription.
- Subscribe to the authenticated user's authorized conversations.
- Subscribe to the selected conversation's messages.
- Handle initial snapshots and subsequent changes correctly.
- Unsubscribe from previous conversations when switching chats.
- Clean up listeners when components unmount or users log out.
- Handle listener errors and reconnect when connectivity returns.
- Avoid creating duplicate listeners.

Do not use repeated page refreshing or inefficient continuous polling as a replacement for real-time messaging.

## 4. Repair conversation ID and user ID matching

This is a critical requirement.

Use one consistent conversation identification method for every part of the system.

For a one-to-one conversation:
- Use the two authenticated user IDs to generate a deterministic conversation ID.
- Sort the two user IDs consistently before generating the ID.
- Ensure both participants resolve to exactly the same conversation.
- Never use display names as database identity.
- Never mix M R S public IDs with internal authentication UIDs.
- Verify that the sender and recipient are actual participants in the conversation.

The same conversation ID must be used by:
- Message sending.
- Message receiving.
- Chat history.
- Unread counts.
- Read receipts.
- Message notifications.
- Conversation list.
- Message search.

Do not create separate conversation records for the same two users.

## 5. Repair message database structure

Inspect the existing database and establish a consistent structure without destroying existing records.

Each message must support:

- `messageId`
- `conversationId`
- `senderId`
- `recipientId`
- `messageType`
- `text`
- `createdAt`
- `updatedAt`
- `status`
- `deliveredAt`
- `readAt`
- `edited`
- `deleted`
- `replyToMessageId`

Use server-generated timestamps where appropriate.

Use the existing encryption architecture if enabled. If end-to-end encryption is implemented, store ciphertext and the required safe metadata rather than silently storing plaintext.

Ensure the database indexes and security rules support the actual queries used by the application.

## 6. Repair chat history and message display

The chat screen must load real messages from the database.

When a user opens a conversation:

1. Verify authentication and conversation membership.
2. Retrieve the correct conversation history.
3. Display the latest messages in chronological order.
4. Show the newest message at the bottom.
5. Scroll to the latest message when appropriate.
6. Load older messages through pagination when the user scrolls upward.
7. Preserve scroll position when older messages load.
8. Display messages immediately after successful sending.
9. Display incoming messages through the real-time listener.
10. Update edited and deleted messages correctly.

Never display placeholder messages, fabricated conversations, or hardcoded example content.

If a conversation has no messages, display a clean empty-chat state.

If loading fails, show a clear retry option instead of an endlessly loading screen.

## 7. Repair the chat list

The Chats section must display actual conversations belonging to the authenticated user.

For each conversation, show:
- Contact profile image or initials.
- Contact display name.
- Last message preview, subject to privacy and encryption settings.
- Last message time.
- Unread message count.
- Muted indicator where applicable.
- Correct online or last-seen information according to privacy settings.

Update the chat list automatically whenever a new message is sent or received.

Sort conversations by the latest message timestamp.

Do not show conversations belonging to other users.

## 8. Repair sent, delivered, and read statuses

Implement reliable message states:

- Sending: message submission is in progress.
- Sent: backend has confirmed message storage.
- Delivered: recipient device or authenticated client has acknowledged delivery.
- Read: recipient has opened the conversation and the read acknowledgement has been recorded.

Use actual backend events and recipient acknowledgements. Never mark messages delivered or read simply because they were stored.

Respect each user's read-receipt privacy settings.

## 9. Repair Firebase security and backend access

If Firebase is the existing backend:

- Verify Firebase Authentication initialization.
- Verify the authenticated user UID.
- Verify Firestore initialization and correct project configuration.
- Verify database security rules.
- Verify that authenticated conversation participants can read authorized conversation messages.
- Verify that only authorized participants can create messages.
- Prevent users from changing the sender identity to impersonate another user.
- Prevent unauthorized message modification or deletion.
- Validate message fields and permitted message types.
- Verify all required Firestore indexes.
- Verify Storage rules separately for attachments.

Do not solve permission problems by making Firestore or Storage publicly readable or writable.

Do not expose service-account credentials, private API keys, or administrative credentials in frontend code.

## 10. Network and failure recovery

Implement proper handling for:

- Offline devices.
- Slow internet.
- Temporary backend outages.
- Expired authentication sessions.
- Failed message writes.
- Failed real-time subscriptions.
- Duplicate requests.
- Database permission errors.

Provide:
- Sending indicators.
- Retry controls.
- Clear failed-message indicators.
- Automatic reconnection.
- Safe message synchronization after reconnecting.

Do not silently discard unsent messages.

## 11. Mandatory two-user real-device testing

Test with two separate registered M R S accounts on two separate devices or browsers.

**Test A — User A sends to User B**
1. User A opens User B's conversation.
2. User A sends a text message.
3. Verify that the backend stores it.
4. Verify that User A sees the message.
5. Verify that User B receives it without refreshing.
6. Verify that the chat list updates for both users.

**Test B — User B replies**
1. User B replies.
2. Verify that User A receives the reply in real time.
3. Verify that the message appears in the correct conversation.
4. Verify that timestamps and message status are correct.

**Test C — Refresh and reconnect**
1. Refresh both websites.
2. Sign out and sign in again.
3. Temporarily disconnect and reconnect the internet.
4. Reopen the conversation.
5. Verify that all previously stored messages remain visible.
6. Verify that new messages synchronize correctly.

**Test D — Account isolation**
1. Sign in with a third account.
2. Verify that it cannot read either user's private conversation.
3. Verify that it cannot send messages as another user.
4. Verify that unauthorized database requests are rejected.

## 12. Final production acceptance requirements

Do not consider this repair complete until all of these work:

- [ ] Text messages send successfully.
- [ ] Text messages are stored in the backend.
- [ ] Incoming messages arrive in real time.
- [ ] Messages appear immediately in the correct chat.
- [ ] Existing chat history loads correctly.
- [ ] Conversation IDs match for both participants.
- [ ] Chat list updates automatically.
- [ ] Unread counts work.
- [ ] Sent, delivered, and read states work correctly.
- [ ] No duplicate messages.
- [ ] No cross-account message exposure.
- [ ] Messages remain available after refreshing and signing in again.
- [ ] Network failures are handled safely.
- [ ] Existing attachments and other messaging features remain functional.

**FINAL INSTRUCTION:** Work directly on the existing M R S codebase. Repair the actual frontend-to-backend messaging connection, database operations, security rules, and real-time subscriptions. Do not merely redesign the chat screen, change button styles, or simulate a successful message. Do not mark the task complete until two real accounts can exchange text messages successfully on separate devices.

Keep technical implementation and administration details out of the ordinary user interface. Maintain accurate privacy and security disclosures.