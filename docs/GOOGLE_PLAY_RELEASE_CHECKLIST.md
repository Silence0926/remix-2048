# Remix 2048 — Google Play Submission Checklist

**Date:** 2026-12-13  
**Status:** Preparation checklist; no Play submission has been made.

## A. Account and app setup

- [ ] Confirm Play Console developer account is active and verified.
- [ ] Record account type (personal or organization) and account creation date.
- [ ] Confirm publisher identity, legal address/contact and support email.
- [ ] Create the app entry and confirm package ID `com.remix2048.game` is available and reserved for this product.
- [ ] Confirm distribution countries, languages, pricing and free/paid model.
- [ ] Set up role access and secure account recovery / two-step verification.

## B. Android project and build

- [ ] Generate the Android platform project from the approved Remix release branch.
- [ ] Verify app ID, app name, icon, launch screen, orientation and navigation behavior.
- [ ] Set `targetSdkVersion` to at least Android 16 / API 36 for new app submissions from 2026-08-31, or the newer level required on the actual submission date.
- [ ] Set and test minimum supported Android API level based on the device support policy.
- [ ] Verify versionCode increments for every upload and versionName is user-facing.
- [ ] Remove debug settings, development endpoints, test ad IDs and test-only code.
- [ ] Verify HTTPS-only network behavior and no unintended mixed content.
- [ ] Generate signed release Android App Bundle (.aab).
- [ ] Enable Play App Signing and securely retain upload-key backup and recovery instructions.
- [ ] Verify release build installs and launches without Android Studio/debug dependencies.
- [ ] Archive the exact source commit, build environment, AAB checksum and release notes.

Official target API policy: https://support.google.com/googleplay/android-developer/answer/11926878

## C. Real-device test matrix

- [ ] At least two physical Android devices with different OS versions / screen sizes.
- [ ] Fresh install, first launch, restart and upgrade from prior version.
- [ ] Touch/swipe, keyboard where applicable, responsive board and orientation.
- [ ] All themes, modes, board sizes, tools, undo and end-game flows.
- [ ] Audio mute/unmute and interruption behavior.
- [ ] Offline launch, offline play, network loss/recovery and PWA/native cache interactions.
- [ ] Save persistence, export/import, storage unavailable/quota, process death and recovery.
- [ ] Multi-window / multi-tab behavior where relevant.
- [ ] Back button, app background/foreground, screen lock and process recreation.
- [ ] Accessibility: TalkBack, focus order, labels, contrast, text scaling and reduced motion.
- [ ] Performance, memory, battery, crashes and ANRs during extended play.
- [ ] Advertising and purchase flows, including failure, cancel, restore and refund/revocation paths, if monetization is enabled.

## D. Play Console policy declarations

- [ ] Store listing: app name, short/full description, category, contact and website.
- [ ] App icon, feature graphic, phone screenshots and any required tablet assets.
- [ ] Privacy policy URL is public, stable, accessible and matches the shipped app.
- [ ] Privacy policy link/text is also accessible from inside the app.
- [ ] Data safety form matches all app code, SDKs, backend and data processors.
- [ ] Content rating questionnaire completed accurately.
- [ ] Target audience and age group selected accurately.
- [ ] Ads declaration reflects the actual build.
- [ ] App access instructions supplied if any feature is gated.
- [ ] Permissions and sensitive API usage declarations reviewed.
- [ ] Account deletion requirements assessed if account creation is introduced.
- [ ] Intellectual property, branding, third-party assets, fonts, audio and licenses reviewed.
- [ ] App behavior and listing claims are consistent; no misleading screenshots or claims.

Privacy and user data policy: https://support.google.com/googleplay/android-developer/answer/10144311

## E. Monetization

- [ ] Decide whether the initial build is ad-free, ad-supported, or both by region/build.
- [ ] If ads are enabled, validate provider policy, content rating suitability, consent, SDK disclosures and frequency controls.
- [ ] If digital goods/features are sold in the Play app, implement Google Play Billing unless a documented exception applies.
- [ ] Configure products, prices, entitlement handling, purchase acknowledgement, restore and refund behavior.
- [ ] Verify test purchases on an internal/closed track before production.
- [ ] Ensure no test credentials, test product IDs or debug purchase bypasses remain.

Payments policy: https://support.google.com/googleplay/android-developer/answer/9858738  
Ads policy: https://support.google.com/googleplay/android-developer/answer/9857753

## F. Testing track and production access

- [ ] Upload to internal testing and verify distribution/install/update.
- [ ] Complete closed testing and gather actionable feedback.
- [ ] If this is a personal developer account created after 2023-11-13, maintain at least 12 opted-in testers continuously for 14 days before applying for production access.
- [ ] Review and fix Play pre-launch report issues, crashes, ANRs and policy warnings.
- [ ] Complete production-access questionnaire if required.
- [ ] Confirm release countries, rollout percentage, staged rollout and rollback plan.
- [ ] Submit only after all critical/high issues are closed and declarations are accurate.

Official testing requirements: https://support.google.com/googleplay/android-developer/answer/14151465

## G. Release operations

- [ ] Public support channel monitored.
- [ ] Crash/ANR monitoring active.
- [ ] Backend uptime, database backups and restore drill verified.
- [ ] Privacy/data retention/deletion and support process documented.
- [ ] Release notes and known-issues process ready.
- [ ] Rollback/disable procedure tested.
- [ ] First-week review cadence and incident owner assigned.

## Account-specific items to confirm later

The repository cannot reveal:
1. Whether the Play Console account is personal or organization.
2. The account creation date and therefore whether the 12-testers/14-day rule applies.
3. The publisher's legal entity, country and launch territories.
4. Whether the user already has a Play Console account and app listing.

Do not infer these values from repository metadata.


## 2026-12-13 deployment status

The multi-theme Remix candidate is publicly deployed at the site root, and the old single-theme version is preserved at `/legacy/`. This is a web deployment milestone only. No Android App Bundle has been submitted and no Google Play submission has been made.

Before submission, re-check the current Play Console target API requirement, testing-track eligibility, account-specific closed-testing rules, app signing, Data safety declarations, privacy policy, content rating, ads and billing requirements. The target API note in this checklist is a planning baseline and must be verified against Google's policy on the actual submission date.
