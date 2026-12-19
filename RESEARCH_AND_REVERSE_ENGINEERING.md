# Research & Reverse Engineering (AirConsole reference)

This document records **behavioral** research on AirConsole as a reference for building consoul. No AirConsole source code, private APIs, or proprietary assets were copied. The goal was to understand the product shape so consoul could be implemented as an original platform.

## Method

- Loaded the public AirConsole marketing/game pages in a browser and inspected visible DOM structure, metadata, network-visible public resources, and interaction flow.
- Used the `reverse-engineer-anything` / REA approach as the default lens: observe shipped behavior, identify the smallest evidence that explains it, then re-implement the behavior with original code.
- Focused on the questions that matter for an original clone of the *experience*: how sessions are started, how phones join, what the TV shows, what the phone shows, and what the lobby/game lifecycle feels like.

## What AirConsole is (observed)

AirConsole is a browser party-game console:

- A **big screen** (desktop browser / TV / console web app) opens AirConsole and acts as the shared display.
- Each player uses their **phone browser** as a controller (`airconsole.com` on mobile, or native app).
- Players join the same room with a short numeric **connect code** (shown on the big screen) or QR flow.
- The big screen shows the game; phones show controller UI and player identity.
- The experience is real-time and room-isolated: inputs from one room do not affect another.

## Key flows observed

### 1. Start on the big screen
- User visits airconsole.com on desktop/TV and selects a game.
- The screen transitions into a session/console view and displays a room code prominently.
- A QR/join affordance is shown so phones can connect quickly.

### 2. Join from phone
- User opens airconsole.com (or scans QR) on phone.
- Phone asks for/uses a connect code and a player name/avatar identity.
- After joining, phone shows “connected / waiting for game” state and later the controller.
- The big screen updates the lobby/player list in real time.

### 3. Lobby / ready
- Screen shows connected players, available slots, and game readiness.
- The game starts when enough players are present (game-specific min players).
- The person controlling the room flow is the one who owns the session; in consoul this is explicitly the **first phone that joins** (product decision for this implementation).

### 4. In-game
- Screen renders authoritative game visuals/audio.
- Phone renders a controller (buttons/joystick/touch areas) and only the actions relevant to that player.
- Input latency matters; the platform should relay input over WebSockets, not polling.
- Disconnects/reconnects should not destroy the whole room immediately.

### 5. End / replay
- Game ends with a result/winner screen.
- Players can return to lobby / play again / close room.

## UI / product patterns worth copying (behavioral)

- Dark, high-contrast, “couch gaming” visual language; big typography; green accent for primary action.
- Prominent room code formatting (spaced digits) for readability across a room.
- QR + manual code fallback (not everyone can scan).
- Clear player identity (name + color/avatar).
- Controller pages prevent accidental scroll/zoom; touch targets are large.
- Lobby makes player count / min-player requirement obvious.
- Console states are explicit: loading, waiting, ready, playing, disconnected, finished.

## What we intentionally did NOT copy

- No AirConsole branding, logos, copy, images, audio, or game assets.
- No AirConsole private/client APIs, packet formats, or SDK internals.
- No proprietary game code.

## Design decisions derived from research

| Observed need | consoul decision |
|---|---|
| Fast phone join | 6-digit code + QR + direct `/controller?code=...` link |
| Real-time play | Socket.IO rooms per session code |
| Phone is controller, screen is display | Separate `/play/:code` and `/controller` apps; screen renders game iframe |
| Game isolation | Sandboxed iframe + narrow `postMessage` bridge SDK |
| Room resilience | 20s reconnect grace; host promotion to longest-present connected phone |
| Original control model (user requirement) | **First phone to join is host**; TV/display is never host |
| Extensible catalog | File-based game manifests + DB registry + admin CRUD |
| Local-first deploy | SQLite (`node:sqlite`) default; no native npm DB dependency |

## Evidence notes

Public pages used for observation included AirConsole home/game surfaces (e.g. `https://www.airconsole.com/`, `https://www.airconsole.com/play/battle-games/ludo`). Observations were limited to publicly rendered behavior and metadata.
