# Clinica AI — Bilingual Voice Booking Backend

A production Google Apps Script backend powering an AI voice agent for dental clinic appointment booking, in Arabic and English, for the Egyptian market. Deployed as a web app and driven by a voice AI platform (VoiceHub) over webhooks.

## What it does

Patients call in and speak naturally in Arabic or English to book, list, reschedule, or cancel appointments. The backend handles the entire booking lifecycle: parsing natural-language dates and times (including Egyptian dialect, day-of-week names, "بعد بكرة", relative dates, time ranges like "بعد الساعة 3"), checking business hours and doctor availability, preventing double-bookings, and sending bilingual SMS confirmations.

## Key features

- **Natural language date/time parsing** — handles Arabic dialect variants (MSA, Egyptian, Levantine, Maghrebi) for days, months, and number words, plus English equivalents, relative dates ("tomorrow", "in 3 days", "next week"), and time ranges/periods ("morning", "after 3", "between 2 and 5")
- **Multi-tenant Firestore backend** — each clinic's data (bookings, patients, call logs, settings) is isolated under its own `clinicId`, so one script deployment can serve many clinics
- **Patient self-service portal** — each booking gets a secure token; patients can cancel or reschedule via an SMS link without calling in
- **Business rules engine** — per-day business hours, clinic closures, per-doctor unavailability (including partial-day time ranges), duplicate booking prevention, and past-time rejection
- **Bilingual SMS** — booking confirmations, 24hr/8hr/3hr/1hr reminders, post-visit thank-you + survey requests, and no-show follow-ups, all with Arabic + English text
- **Analytics dashboard** — call log, booking/cancellation/reschedule stats by day, doctor, service, and hour, surfaced through a dashboard API
- **Admin tools** — add/remove clinics, rotate passwords, and a guided `setupClinic()` onboarding script for spinning up a new clinic in minutes
- **Security** — rate limiting (CacheService-based), input sanitization, SHA-256 hashed passwords, token-based auth for the dashboard, and secret-based auth for the voice webhook

## Architecture

Google Apps Script (JavaScript, V8 runtime) deployed as a web app, backed by Firestore (via its REST API using Apps Script's built-in OAuth) for storage, Google Calendar as the source of truth for appointment slots, and an SMS provider (pluggable — built for Egyptian providers like SMS Misr / Cequens) for patient notifications. The voice AI side is a separate VoiceHub workflow that calls this script's `doGet`/`doPost` endpoints.

## Setup

All credentials are read from Script Properties at runtime — nothing sensitive is hardcoded. To configure:

1. Fill in the `SETUP_*` constants (clinic name, ID, webhook secret, Firestore project, doctors, services, business hours) with your own values.
2. Run `setupClinic()` once from the Apps Script editor — it saves everything to Script Properties and Firestore, and prints the clinic's dashboard login.
3. Deploy → New deployment → Web app (Execute as: Me, Access: Anyone).
4. Point the voice agent's webhook URLs and the dashboard's `API_URL` at the deployed web app URL.

## Tech

Google Apps Script, Firestore (REST API), Google Calendar API, CacheService, PropertiesService, SMS API integration.
