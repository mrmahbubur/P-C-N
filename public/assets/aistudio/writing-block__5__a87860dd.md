# M R S — AUTONOMOUS AI MAINTENANCE, REPAIR AND AUTOMATIC DEPLOYMENT SYSTEM

## MASTER OBJECTIVE

Upgrade the existing, published M R S website with a real autonomous maintenance and software improvement system.

The objective is to make M R S capable of monitoring its own operation, detecting errors, diagnosing problems, repairing supported issues, testing improvements, and deploying verified updates automatically without requiring me to repeatedly write instructions or manually press Publish.

This is a production upgrade to the existing website. Do not rebuild the application or replace its existing database, user accounts, authentication, conversations, files, or working features.

The system must work in the actual deployed environment, not only in Google AI Studio preview mode.

## 1. Build an autonomous maintenance architecture

Implement the following connected backend components:

1. Website Health Monitor.
2. Backend and Database Monitor.
3. Error Detection and Diagnostic Engine.
4. AI Maintenance and Repair Agent.
5. Automated Testing Engine.
6. Secure Code Update Manager.
7. Continuous Integration and Deployment Pipeline.
8. Automatic Rollback and Recovery Engine.
9. Maintenance Scheduler.
10. Private Owner Notification Service.

Connect these components to the existing application, hosting provider, source repository, database, and backend services.

Do not create disconnected demonstrations or simulated automation.

## 2. Continuous website monitoring

Monitor the real published website and its backend.

Check:

- Website availability.
- Frontend loading failures.
- Backend API availability.
- Authentication failures.
- Database connectivity.
- Firestore read and write failures, if Firebase is used.
- Message sending and receiving failures.
- Real-time subscription failures.
- Attachment upload and download failures.
- Audio and video calling service health.
- WebRTC signaling and connection failures.
- Notification delivery failures.
- Server errors and unexpected application exceptions.
- Slow responses and resource exhaustion.

Use lightweight scheduled health checks and available hosting-platform monitoring.

Create secure health endpoints that return only the minimum information needed by the monitoring service.

Do not expose diagnostic endpoints, internal errors, database information, server details, or operational information to ordinary website visitors.

## 3. AI-powered error detection and diagnosis

Connect an AI maintenance agent to sanitized application logs, monitoring events, test results, and source-code information.

When an error occurs, the agent must:

1. Identify the error.
2. Determine which component is affected.
3. Examine relevant logs and recent code changes.
4. Identify the likely root cause.
5. Determine whether the problem is temporary, configuration-related, or code-related.
6. Recommend or prepare an appropriate repair.
7. Run relevant tests.
8. Record the result.
9. Notify the owner when necessary.

The AI must not invent successful repairs or report an issue as resolved without verification.

Use AI for reasoning and repair preparation, and use deterministic monitoring and tests to establish whether the application actually works.

## 4. Automatic repair system

Create an approved repair policy with three levels.

### Level A — Automatic operational recovery

Allow automatic recovery for safe, reversible operational problems, including:

- Reconnecting failed real-time listeners.
- Restarting failed background jobs.
- Retrying temporary network requests.
- Recovering expired internal connections.
- Clearing safe, disposable application caches.
- Reinitializing failed non-critical services.
- Restoring scheduled monitoring jobs.
- Recovering interrupted message synchronization.

Use bounded retries, exponential backoff, and duplicate-operation protection.

Do not repeatedly restart healthy services.

### Level B — Automatic code repair and deployment

For verified, low-risk software defects:

1. Retrieve the existing source code from the connected repository.
2. Create an isolated maintenance branch.
3. Ask the AI agent to prepare a minimal targeted repair.
4. Generate a readable code change report.
5. Run formatting, linting, type checking, security checks, and automated tests.
6. Build the complete production application.
7. Run integration tests against an isolated test environment.
8. Check for database migration compatibility.
9. Deploy the tested change to a staging or preview environment.
10. Run post-deployment health and functional tests.
11. Automatically merge and deploy only if the change matches the predefined low-risk policy and every required check passes.

The deployment pipeline must be capable of completing these steps without my manual publishing action.

### Level C — High-risk changes

Do not automatically deploy changes that could:

- Delete or modify user accounts.
- Change authentication or recovery procedures.
- Change database structures without a verified migration.
- Alter encryption, cryptographic keys, or privacy controls.
- Change access permissions or security rules.
- Expose private messages or attachments.
- Change payment or financial functionality.
- Disable existing features.
- Introduce new paid services.
- Change major application architecture.

Prepare the proposed fix, tests, and explanation, but require explicit owner approval before production deployment.

## 5. Connect the existing project to GitHub

Use the existing Google AI Studio GitHub integration.

First inspect whether the project is already connected to a GitHub repository.

If not, prepare the integration and explain the one-time connection required.

Requirements:

- Synchronize the complete existing source code.
- Preserve the current production version.
- Use a protected production branch.
- Create separate maintenance branches.
- Record all changes in Git history.
- Keep secrets, passwords, API keys, and service-account credentials out of source control.
- Never overwrite production code without a verified backup and rollback point.

Use GitHub as the source of truth for version-controlled application changes.

Do not assume that pushing code from AI Studio automatically deploys it. Configure an actual continuous deployment pipeline.

## 6. Automatic deployment without manual publishing

Configure the hosting provider to deploy approved code changes automatically.

Preferred deployment arrangement, if the existing site is already hosted on Google Cloud Run:

- GitHub repository: source control.
- GitHub Actions or Cloud Build: automated build and testing.
- Google Cloud authentication: secure deployment identity.
- Cloud Run: production application hosting.
- Cloud Monitoring and Cloud Logging: operational monitoring.
- Cloud Scheduler: scheduled maintenance and diagnostic tasks.
- Cloud Run Jobs or secured backend workers: background maintenance tasks.

Use workload identity federation or another secure short-lived deployment authentication mechanism where supported.

Do not store permanent Google Cloud administrator credentials in frontend code or repository files.

If the existing website uses another hosting provider, inspect its deployment capabilities and configure the equivalent automatic deployment process. Do not migrate the live website unnecessarily.

Automatic deployment must happen when an approved change reaches the protected production deployment branch and passes all required checks.

I must not need to open Google AI Studio and press Publish for every approved maintenance update.

## 7. Autonomous maintenance scheduler

Implement a backend scheduler that performs recurring maintenance.

Suggested schedule:

- Every 5 minutes: lightweight website availability and critical endpoint checks.
- Every 15 minutes: review new critical errors and failed background tasks.
- Every 6 hours: check application health trends and service reliability.
- Daily: run a maintenance review and inspect recurring failures.
- Weekly: check dependency security advisories and application compatibility.
- Before every deployment: run the complete required test suite.
- After every deployment: verify production health and core application functions.

Make the schedule configurable and avoid overlapping maintenance jobs.

Do not run expensive AI analysis when there are no meaningful new errors or changes.

Use AI API requests only when needed. Respect API quotas, rate limits, and configured spending limits.

## 8. Automatically test the real application

Create a permanent automated testing suite for the actual M R S features.

Include:

**Authentication**
- Signup.
- Login.
- Logout.
- Recovery.
- Session expiration.
- Access control.

**Messaging**
- Send text.
- Receive text.
- Load chat history.
- Real-time synchronization.
- Message delivery and read states.
- Conversation isolation.

**Contacts**
- Find users by exact M R S ID.
- Send and accept contact requests.
- Block and unblock contacts.

**Calls**
- Start and receive calls.
- Audio transmission.
- Two-way video transmission.
- Call acceptance and rejection.
- Connection recovery.

**Status**
- Create status.
- View authorized status.
- Apply audience restrictions.
- Expire status after 24 hours.

**Attachments**
- Upload.
- Download.
- Access authorization.
- File validation.

Run regression tests after relevant code changes. A new repair must not silently break existing functionality.

Never use real users' private conversations as test data. Use dedicated test accounts and isolated test data.

## 9. Database protection and automatic backups

Before any risky deployment or database migration:

- Verify a recent recoverable backup.
- Create a backup where supported.
- Test migrations against an isolated database.
- Use backward-compatible migration strategies.
- Keep existing user records intact.
- Never delete production records as part of automated code repair.
- Verify data integrity after deployment.

Database restoration must require explicit authorization unless a documented, tested recovery procedure specifically permits an automatic reversible action.

## 10. Automatic rollback

If a production deployment causes serious failures:

1. Detect the regression.
2. Stop further deployments.
3. Restore the previous known-good application revision.
4. Verify website availability.
5. Verify authentication and core application functions.
6. Record the failed deployment and its cause.
7. Notify the owner.

Use immutable deployment revisions and health-based rollback conditions.

Do not automatically roll back database migrations that are destructive or irreversible.

## 11. AI maintenance decision engine

Give the AI agent a permanent maintenance policy rather than requiring a new instruction for every error.

The agent must prioritize:

1. Security and privacy.
2. Account and database integrity.
3. Messaging and communication availability.
4. Audio and video calling reliability.
5. Application stability.
6. Performance.
7. Compatibility.
8. Minor UI and usability improvements.

The agent must not:

- Rewrite the entire application unnecessarily.
- Replace working features without reason.
- Modify private user content.
- Access passwords or private encryption keys.
- Disable security protections to make a test pass.
- Deploy untested code.
- Install paid services without approval.
- Introduce new features that change user data or permissions without approval.
- Change the website's public identity or branding without authorization.

Every automated change must have a reason, a source-code revision, a test result, and a deployment record.

## 12. Private owner notifications

Send concise notifications through a securely configured owner notification channel.

Notify the owner about:

- Critical website outages.
- Unresolved messaging failures.
- Authentication or security incidents.
- Failed deployments.
- Automatic rollbacks.
- High-risk changes requiring approval.
- Repeated failures that the agent cannot safely repair.

Send a short daily maintenance summary only when configured.

Do not expose maintenance information in ordinary user chats, public pages, contact lists, or website navigation.

Do not include private messages, passwords, access tokens, or sensitive user information in notifications.

## 13. Maintenance control and safety

The maintenance system must have secure backend-only controls.

Use:
- Least-privilege service identities.
- Restricted repository access.
- Separate staging and production environments.
- Protected production deployment branch.
- Secret management.
- Rate limits and execution limits.
- Audit records.
- Backup and recovery procedures.
- Deployment locks to prevent simultaneous conflicting changes.

The maintenance agent must never have unrestricted access to user accounts or private conversations.

Keep the ordinary M R S interface clean. Do not add technical dashboards, administration panels, server information, deployment details, or debugging information to ordinary user screens.

## 14. Free-tier and cost-control mode

Design the system to use existing Google Cloud, Firebase, GitHub, and AI Studio resources wherever possible.

Prioritize:
- Existing hosting.
- Existing database.
- Existing authentication.
- GitHub Actions or available native CI/CD.
- Lightweight scheduled checks.
- Event-triggered diagnosis.
- Low-cost AI inference only when necessary.

Set configurable limits for AI calls, background jobs, log retention, monitoring frequency, and deployment frequency.

If a service requires billing, paid credentials, a quota increase, or an external subscription, stop before enabling it and report the requirement.

Never assume that all monitoring, scheduled execution, AI usage, storage, deployment, and networking will remain free.

## 15. Required implementation and verification

Before implementation, inspect the actual project and identify:

- Current hosting provider.
- Existing deployment method.
- Existing source repository.
- Database and authentication services.
- Available scheduled execution facilities.
- Existing monitoring and logging facilities.
- Existing AI API integration.
- Required permissions and secrets.

Reuse existing infrastructure whenever possible.

Implement the architecture in phases, beginning with monitoring and safe recovery, followed by GitHub synchronization, automated testing, and controlled deployment.

Do not disable or replace the live site during implementation.

### FINAL ACCEPTANCE TEST

The system is complete only when:

1. The live website is monitored automatically.
2. Real errors are detected.
3. The AI agent can diagnose a genuine test failure.
4. A safe test repair can be generated in an isolated branch.
5. Automated tests can verify that repair.
6. An approved low-risk change can be deployed automatically.
7. Production health is verified after deployment.
8. A failed deployment can trigger a successful rollback.
9. High-risk changes remain protected by approval.
10. No manual Google AI Studio Publish action is needed for changes that pass the authorized automatic deployment policy.

**FINAL COMMAND:** Build a real autonomous maintenance and deployment capability into the existing M R S project. Connect it to the actual published website and its existing infrastructure. Do not merely create a maintenance dashboard or an AI chatbot that tells me what to fix. The system must perform the authorized monitoring, diagnosis, testing, repair, and deployment operations itself.

If a required external connection or one-time owner authorization is missing, identify exactly what is needed. Never pretend that automatic deployment, repair, or monitoring is active until it has been successfully configured and tested.