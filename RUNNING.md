# Nestlings on Mac

Double-click **Play Nestlings.command** in Finder, or [play in the running local server](http://127.0.0.1:5173/). If the server is offline, the launcher serves the last production build. Keep its Terminal window open during play.

Progress stays in your browser profile at http://127.0.0.1:5173/. Use the same browser, profile and address to continue. A previous Google AI Studio save lives at a different address and does not automatically transfer. Avoid private browsing for a lasting save.

## Your first outing

1. Start in the plaza. Hold **Shift + W + A** and approach the orange Flicker by the lamp on the left. Stop when the prompt says **Hold Space**.
2. Hold **Space**. Release as the gold ring crosses the green band and the last chime sounds. If you see **Hold again**, make a fresh press for the next ring. You can retry a miss at this lamp immediately until you have caught a pet.
3. On the catch card, drag to rotate Flicker. Choose **Train at NestGym** to take it straight into a drill. You can also continue into town and walk to NestGym to the right of Café Luma.
4. Try **Rooftop Relay**. Tap Space before a low crate. Hold longer for a stack or a gap. Clear eight obstacles to earn bronze. Finish the round to record the score and receive the reward.

On a touch screen, push the left stick gently to sneak, drag to look around, then hold and release **Catch**. Use the labeled buttons in the gym. You can also jump by touching the course, or aim a spark by dragging.

## NestGym

| Exercise | Stat | Controls and purpose | Bronze / Silver / Gold |
|---|---|---|---|
| Rooftop Relay | Speed | Tap or hold Space to keep your stride as the roofs go by faster. | 8 / 14 / 18 |
| Pod Pop | Attack | Press 1, 2 or 3 to strike high, middle or low when a pod enters the gold strip. Star pods score five. | 15 / 35 / 60 |
| Hold the Nest | Defense | Hold the arrow on the incoming side just before impact. Release to recover. Red cushions need a later brace. | 7 / 14 / 21 |
| Lantern Link | Special Attack | Aim with the pointer and release, or use Up and Down and fire with Space. Bounce a spark to light several lanterns. | 8 / 17 / 27 |
| Quiet Circle | Special Defense | Hold 1, 2 or 3 for Sun, Moon or Star until the matching wave has passed the center line. | 6 / 12 / 18 |

Rounds last 45 seconds. Pod Pop runs for up to 90 seconds or three misses. Switching tabs pauses a round. Escape returns to the exercise list and forfeits an unfinished attempt. A second Escape returns to town.

Bronze, silver and gold grant 15, 25 and 40 creature XP, subject to the pet’s training allowance. Bond XP uses the same medal values up to the bond ceiling. After the last evolution, each medal grants up to 1, 2 or 3 permanent points in the named stat at 200 banked XP per point. Each stat caps at +10. A pet earns 600 training XP per Dubai day and can bank 1,800. A personal best belongs to the player. The rewards belong to the selected pet.

## Town controls

| Action | Keyboard or mouse |
|---|---|
| Walk | WASD or arrows |
| Sneak | Hold Shift or toggle C |
| Sprint | Hold X while standing upright |
| Look around | Drag the view or use Q and R |
| Zoom | Scroll |
| Catch | Hold Space or press the nearby pet and release on green |
| Harvest, visit a nest or train | E when prompted |
| Throw equipped berries | 1, 2, 3 |
| Ask the companion to stay or follow | F |
| Bag, party, journal | B, P, Tab |
| Hide prompts, mute sound | H, M |
| Pause or close | Escape |
| Effects and ambience levels | Menu → Controls |

## Development

This local project is based on bsmsrj/Nestlings at 4efd8ee. The previous Mac build is preserved on the local branch `redesign` at a790a32. The playable redesign is on `golden-hour`. The GitHub repository is unchanged.

The first art pass covers the title, starter plaza, trainer, base Flicker, timing overlay, catch card and five gym exercises. Mossle, Rustle and evolved forms use the previous models. The other districts and secondary menus still have earlier artwork. The project remains a local single-player game with three species. It includes no store package, online service, battles or multiplayer.

Run these commands in Terminal on this Mac. A fresh checkout needs Node 24 and `npm ci` first.

```zsh
source "$HOME/Nestlings-Studio/activate.zsh"
cd "$NESTLINGS_PROJECT"
npm test
npm run lint
npm run build
npm run dev
```

Run the final command only if port 5173 is free. The development pause menu includes Studio tools. The production build hides them. The [asset notes](art/README.md) include the Blender export command, artwork locations and prompts. Look in [previews](previews) for in-game screenshots.
