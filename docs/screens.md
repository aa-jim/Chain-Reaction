# Screen manifest — 38 screens × 3 breakpoints

Figma file `nTUjLnYu80vcNNtxW5epdF`, page `0:1`. Every screen exists at Desktop (1440×900), Tablet (820×1024, taller when content needs it), and Phone (390 wide). Use these node IDs with `get_design_context` / `get_screenshot`.

| # | Screen | Desktop | Tablet | Phone | Built in |
|---|---|---|---|---|---|
| 01 | Cover | `1:2` | `1:933` | `1:1700` | `CoverScreen` |
| 02 | Create room | `1:137` | `1:990` | `1:1756` | `CreateScreen` |
| 03 | Join room | `1:177` | `1:1030` | `1:1789` | `JoinScreen` |
| 04 | Lobby | `1:222` | `1:1075` | `1:1827` | `LobbyScreen` |
| 05 | Write | `1:319` | `1:1172` | `1:1924` | `WriteScreen` |
| 06 | Draw | `1:381` | `1:1234` | `1:1980` | `DrawScreen` |
| 07 | Interpret | `1:489` | `1:1303` | `1:2046` | `InterpretScreen` |
| 08 | Turn submitted | `1:548` | `1:1362` | `1:2105` | `TurnReceiptScreen` |
| 09 | Reveal | `1:598` | `1:1412` | `1:2155` | `RevealScreen` |
| 10 | Secret ballot | `1:702` | `1:1469` | `1:2211` | `BallotScreen` |
| 11 | Leaderboard | `1:776` | `1:1543` | `1:2287` | `LeaderboardScreen` |
| 12 | How to play | `1:875` | `1:1642` | `1:2386` | `HowToPlayScreen` |
| 13 | Room menu | `1:2443` | `1:4341` | `1:6238` | `RoomMenu` (overlay) |
| 14 | Leave room confirmation | `1:2549` | `1:4447` | `1:6344` | `LeaveRoomModal` |
| 15 | Copy code feedback | `1:2655` | `1:4553` | `1:6450` | `LobbyScreen` copy feedback |
| 16 | Copy link feedback | `1:2755` | `1:4653` | `1:6550` | `LobbyScreen` copy feedback |
| 17 | Guest lobby · not ready | `1:2855` | `1:4753` | `1:6650` | `LobbyScreen` non-host state |
| 18 | Lobby · waiting for players | `1:2952` | `1:4850` | `1:6747` | `LobbyScreen` < 4 players |
| 19 | Create form · validation | `1:3049` | `1:4947` | `1:6844` | `CreateScreen` empty-name error |
| 20 | Join · invalid code | `1:3089` | `1:4987` | `1:6877` | `JoinScreen` `invalid_code` |
| 21 | Join · room full | `1:3134` | `1:5032` | `1:6915` | `JoinScreen` `room_full` |
| 22 | Join · round in progress | `1:3179` | `1:5077` | `1:6953` | `JoinScreen` `already_started` |
| 23 | Reconnect in progress | `1:3224` | `1:5122` | `1:6991` | `ReconnectOverlay` reconnecting |
| 24 | Reconnect failed | `1:3292` | `1:5190` | `1:7059` | `ReconnectOverlay` failed |
| 25 | Write · empty | `1:3360` | `1:5258` | `1:7127` | `WriteScreen` empty state |
| 26 | Draw · empty | `1:3422` | `1:5320` | `1:7183` | `DrawScreen` empty state |
| 27 | Brush size menu | `1:3490` | `1:5388` | `1:7248` | `DrawScreen` brush popover |
| 28 | Ink palette menu | `1:3574` | `1:5472` | `1:7329` | `DrawScreen` ink popover |
| 29 | Clear canvas confirmation | `1:3661` | `1:5559` | `1:7413` | `DrawScreen` clear modal |
| 30 | Turn · 10 seconds left | `1:3739` | `1:5637` | `1:7488` | `WriteScreen` / `InterpretScreen` warning |
| 31 | Timer expired · blank pass | `1:3801` | `1:5699` | `1:7550` | `TurnReceiptScreen` auto-passed |
| 32 | Reveal page picker | `1:3851` | `1:5749` | `1:7600` | `RevealScreen` picker open |
| 33 | Ballot · no choice yet | `1:3921` | `1:5818` | `1:7668` | `BallotScreen` empty selection |
| 34 | Ballot · drawing | `1:3995` | `1:5892` | `1:7744` | `BallotScreen` drawing category |
| 35 | Ballot · interpretation | `1:4065` | `1:5962` | `1:7816` | `BallotScreen` interpretation category |
| 36 | Ballot · transformation | `1:4134` | `1:6031` | `1:7887` | `BallotScreen` transformation category |
| 37 | Ballot · submitted | `1:4208` | `1:6105` | `1:7963` | `BallotScreen` sealed state |
| 38 | Replay · guest waiting | `1:4239` | `1:6136` | `1:7994` | `LeaderboardScreen` non-host state |

## Local screenshots

Reference PNGs pulled from Figma live are kept outside the repo (temporary asset URLs expire). Re-pull with `get_screenshot` using the node IDs above.

## Copy notes

All user-facing copy is in `apps/client/src/content/strings.ts`. Where the static mock uses example data ("FOXB12", "Mina", "A frog chef…"), the client renders live room data with the same sentence templates. Placement/example strings used only as input placeholders or sample content (e.g. "A frog chef delivers a birthday cake by UFO.") live in strings too.
