# Imperium Maledictum: Mobile Sheet

A Foundry VTT module that gives Warhammer 40,000: Imperium Maledictum players a phone-friendly character sheet. Players open the world's normal Foundry URL on their phone, log in, and get a full-screen, touch-sized sheet for their character. Every Test goes through the `impmal` system's own roll code, so the usual roll dialog opens and the result posts to the game's chat for everyone, exactly like a roll from the desktop sheet.

Built for Foundry VTT v14 and `impmal` 4.x (also declares v13 as the minimum).

## What's on the sheet

- **Stats:** the nine characteristics (tap to roll), Wounds, Criticals, Fate, Corruption, Superiority, Warp Charge and Solars with +/− steppers, plus Initiative and Dodge buttons.
- **Skills:** every skill and its specialisations with targets, a search box, tap to roll.
- **Combat:** weapons (equipped first) with target, damage, range, traits and a magazine counter; trait attacks; psychic powers, Warp and Purge.
- **Gear:** an **Add item** button that searches every item compendium the player can see (or creates a blank item), items that carry their own Test, and the inventory with equip, quantity, details and delete controls.
- **Chat:** the last 25 visible chat messages, so players can see their results without leaving the sheet, plus a button to open the full chat window.

## Installing

1. In Foundry, go to **Add-on Modules → Install Module** and search for *Imperium Maledictum: Mobile Sheet*, or paste this manifest URL: `https://github.com/Lorvanack-Priest/impmal-mobile-sheet/releases/latest/download/module.json`
2. Enable **Imperium Maledictum: Mobile Sheet** in the world's Module Management.
3. Make sure each player's user has their character assigned (User Configuration → Character), or owns exactly one character.

## How mobile mode works

- **Setting "Mobile mode on this device"** (per device): *Auto* turns mobile mode on for touch devices with a phone-sized screen. *Always* forces it (handy to test on a desktop). *Never* keeps the normal interface.
- GMs are skipped by Auto unless the world setting "Use mobile mode for the GM too" is on.
- In mobile mode the Foundry interface and map are hidden, the sheet fills the screen, and roll dialogs and other windows are stretched to the phone's width.
- The ⋮ menu lets players create a new character with the system's character creator, switch character, go back to the desktop view, open the full system sheet, or turn off the map on that device (sets Foundry's own "Disable Game Canvas" client setting; strongly recommended on phones for battery and speed).

## Phone fixes for the normal Foundry interface

On phones (touch screen, small display) the module also:

- hides Foundry's "requires a usable window dimensions of 1024px by 768px" error once the world has loaded. The same warning on the login (join) screen comes from Foundry before any module loads, so it can only be closed with its ✕ there;
- keeps the right-hand sidebar buttons (and the hotbar) fully visible. Foundry fades them out when they aren't hovered, and on a touch screen that happens right after every tap.

The sheet is also registered as an optional actor sheet called **Mobile Sheet**, so anyone can pick it from an actor's Sheet configuration on desktop too.

## API

```js
const api = game.modules.get("impmal-mobile-sheet").api;
api.open(actor);   // open full-screen sheet for an actor
api.enter();       // turn on mobile mode now
api.exit();        // back to the desktop view
```

## Releasing a new version

1. Bump `version` and the tag in `download` in `module.json` and merge to `main` (the workflow also stamps both from the release tag, so the released files are always right).
2. On GitHub, create a release with a tag like `v0.2.0`. The **Release** workflow builds `module.zip` and `module.json` and attaches them to the release.
3. Add the new version on the module's foundryvtt.com package page using the manifest URL above.
