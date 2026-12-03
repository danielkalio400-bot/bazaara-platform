# BMeet meeting state

Node 22.16+; port 4037. This service owns durable SQLite meeting, participant, consent, chat and audit state. Browser gateway 3037 verifies BazID or creates a signed, HttpOnly guest identity. Direct requests require PRODUCT_INTERNAL_SECRET and a verified identity supplied by that gateway. Never expose the internal secret to browsers.

Meeting codes are cryptographically random abc-defg-hjk values; public links use https://meet.bazaara.com/. Waiting participants cannot read admitted participants or chat. Hosts/co-hosts admit, remove and lock; only the owner assigns roles or ends the meeting. Consent defaults off and each participant controls their own consent. Recording/transcription requests return 503 until a real media provider is connected.

Leaving preserves a removal ban; removed identities cannot erase it and rejoin. Leave, removal and end-all clear active camera/microphone/hand state. Waiting guests can update their own local device flags and consent without gaining access to other participants. Host settings and participant consent accept partial changes without resetting unrelated fields. Reactions are available only after admission, displayed for fifteen seconds, and expired reaction records are pruned when a new reaction arrives. Missing or placeholder internal secrets fail closed and make readiness return 503; SFU configuration never changes the liveConferencing=false result.

SFU, TURN, remote screen sharing, cloud recordings, transcription, translation and Nova intelligence remain external integration requirements. Setting BMEET_SFU_ORIGIN or BMEET_TURN_URL reports configuration only; it never claims conferencing is connected. Pre-join camera/microphone preview is local browser capture with explicit permission. The previous JSON planning files are preserved; they are not automatically imported into live meeting state.

Run npm test. SQLite and WAL/SHM files under DATA_DIR are runtime data and must not be packaged or reset by an update.
