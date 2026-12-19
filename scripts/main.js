/**
 * Imperium Maledictum: Mobile Sheet
 *
 * A touch-first actor sheet for the `impmal` system. Every roll button calls the
 * system's own Test API (actor.setupSkillTest, setupWeaponTest, ...), so the
 * system's roll dialog opens and the result is posted to chat exactly like a roll
 * made from the standard sheet.
 *
 * "Mobile mode" (auto-detected or forced per device) hides the normal Foundry UI
 * and opens this sheet full screen for the player's character.
 */

const MODULE_ID = "impmal-mobile-sheet";
const FULLSCREEN_ID = "impmal-mobile-fullscreen";
const CHAT_LIMIT = 25;

const { HandlebarsApplicationMixin } = foundry.applications.api;
const ActorSheetV2 = foundry.applications.sheets.ActorSheetV2;

const t = (key, data) => (data ? game.i18n.format(`IMM.${key}`, data) : game.i18n.localize(`IMM.${key}`));

/** Localize a config entry that may be a string key or an object with name/label. */
function configLabel(group, key) {
  const entry = game.impmal?.config?.[group]?.[key];
  if (!entry) return key ?? "";
  if (typeof entry === "string") return game.i18n.localize(entry);
  return game.i18n.localize(entry.name ?? entry.label ?? key);
}

function safe(fn, fallback) {
  try {
    const value = fn();
    return value === undefined || value === null || Number.isNaN(value) ? fallback : value;
  } catch {
    return fallback;
  }
}

/* -------------------------------------------- */
/*  The sheet                                   */
/* -------------------------------------------- */

class ImpMalMobileSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static TABS_LIST = ["stats", "skills", "combat", "gear", "chat"];

  /** Remembered per device so the sheet reopens on the same tab. */
  _activeTab = localStorage.getItem(`${MODULE_ID}.tab`) || "stats";
  _skillFilter = "";
  _unread = 0;

  static DEFAULT_OPTIONS = {
    classes: ["impmal-mobile-sheet"],
    position: { width: 420, height: 760 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      switchTab: ImpMalMobileSheet.#onSwitchTab,
      rollCharacteristic: ImpMalMobileSheet.#onRollCharacteristic,
      rollSkill: ImpMalMobileSheet.#onRollSkill,
      rollWeapon: ImpMalMobileSheet.#onRollWeapon,
      rollPower: ImpMalMobileSheet.#onRollPower,
      rollTrait: ImpMalMobileSheet.#onRollTrait,
      useItem: ImpMalMobileSheet.#onUseItem,
      rollDodge: ImpMalMobileSheet.#onRollDodge,
      rollInitiative: ImpMalMobileSheet.#onRollInitiative,
      rollWarp: ImpMalMobileSheet.#onRollWarp,
      purge: ImpMalMobileSheet.#onPurge,
      adjust: ImpMalMobileSheet.#onAdjust,
      adjustMag: ImpMalMobileSheet.#onAdjustMag,
      toggleDetails: ImpMalMobileSheet.#onToggleDetails,
      openMenu: ImpMalMobileSheet.#onOpenMenu,
      openFullChat: ImpMalMobileSheet.#onOpenFullChat,
      addItem: ImpMalMobileSheet.#onAddItem,
      openItem: ImpMalMobileSheet.#onOpenItem,
      deleteItem: ImpMalMobileSheet.#onDeleteItem,
      toggleEquip: ImpMalMobileSheet.#onToggleEquip,
      adjustQuantity: ImpMalMobileSheet.#onAdjustQuantity
    }
  };

  static PARTS = {
    sheet: {
      template: `modules/${MODULE_ID}/templates/mobile-sheet.hbs`,
      scrollable: [".imm-panel"]
    }
  };

  get title() {
    return this.actor.name;
  }

  /* ---------------- Context ---------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const system = actor.system;
    const config = game.impmal?.config ?? {};

    context.actor = actor;
    context.system = system;
    context.editable = this.isEditable;
    context.activeTab = this._activeTab;
    context.unread = this._unread;
    context.isFullscreen = this.id === FULLSCREEN_ID;
    context.tabs = ImpMalMobileSheet.TABS_LIST.map((id) => ({
      id,
      label: t(`Tab.${id}`),
      icon: { stats: "fa-user", skills: "fa-list-check", combat: "fa-crosshairs", gear: "fa-box-open", chat: "fa-comments" }[id],
      active: id === this._activeTab
    }));

    // Characteristics
    context.characteristics = Object.keys(config.characteristics ?? system.characteristics ?? {}).map((key) => ({
      key,
      abbrev: configLabel("characteristicAbbrev", key),
      name: configLabel("characteristics", key),
      total: safe(() => system.characteristics[key].total, 0),
      bonus: safe(() => system.characteristics[key].bonus, 0)
    }));

    // Skills + specialisations
    const specs = actor.itemTypes?.specialisation ?? [];
    context.skills = Object.keys(config.skills ?? system.skills ?? {})
      .filter((key) => system.skills?.[key])
      .map((key) => {
        const skill = system.skills[key];
        const label = configLabel("skills", key);
        const skillSpecs = specs.filter((s) => s.system.skill === key);
        return {
          search: [label, ...skillSpecs.map((s) => s.name)].join(" ").toLowerCase(),
          key,
          label,
          characteristic: configLabel("characteristicAbbrev", skill.characteristic),
          total: safe(() => skill.total, 0),
          advances: skill.advances ?? 0,
          specialisations: skillSpecs.map((s) => ({ id: s.id, name: s.name, total: safe(() => s.system.total, 0), advances: s.system.advances ?? 0 }))
        };
      });

    // Vitals (only those the actor type has)
    const combat = system.combat ?? {};
    const vitals = [];
    const addVital = (label, path, value, max) => {
      if (value === undefined || value === null) return;
      vitals.push({ label, path, value, max, hasMax: max !== undefined && max !== null });
    };
    addVital(game.i18n.localize("IMPMAL.Wounds"), "system.combat.wounds.value", combat.wounds?.value, combat.wounds?.max);
    addVital(t("Criticals"), "system.combat.criticals.value", combat.criticals?.value, combat.criticals?.max);
    addVital(game.i18n.localize("IMPMAL.Fate"), "system.fate.value", system.fate?.value, system.fate?.max);
    addVital(game.i18n.localize("IMPMAL.Corruption"), "system.corruption.value", system.corruption?.value, system.corruption?.max);
    addVital(game.i18n.localize("IMPMAL.Superiority"), "system.combat.superiority", combat.superiority);
    addVital(t("Resolve"), "system.combat.resolve", combat.resolve);
    addVital(t("WarpCharge"), "system.warp.charge", system.warp?.charge, system.warp?.threshold);
    context.vitals = vitals;
    context.initiative = combat.initiative ?? 0;
    context.solars = system.solars;
    context.hasSolars = system.solars !== undefined;

    // Identity line
    context.subtitle = [system.origin?.document?.name, system.faction?.document?.name, system.role?.document?.name]
      .filter(Boolean)
      .join(" · ");

    // Weapons: equipped first
    context.weapons = (actor.itemTypes?.weapon ?? [])
      .map((w) => ({
        id: w.id,
        name: w.name,
        img: w.img,
        equipped: safe(() => w.system.isEquipped, false),
        target: safe(() => w.system.skillTotal, null),
        spec: safe(() => game.i18n.localize(w.system.specialisation), ""),
        damage: safe(() => w.system.damage.value, 0),
        range: w.system.range ? configLabel("ranges", w.system.range) : "",
        traits: safe(() => w.system.traits.displayString, ""),
        isRanged: safe(() => w.system.isRanged, false),
        magCurrent: w.system.mag?.current ?? 0,
        magMax: w.system.mag?.value ?? 0
      }))
      .sort((a, b) => Number(b.equipped) - Number(a.equipped) || a.name.localeCompare(b.name));
    context.hasEquippedWeapons = context.weapons.some((w) => w.equipped);

    // Trait attacks (mostly NPCs, but characters can have them)
    context.traitAttacks = (actor.itemTypes?.trait ?? [])
      .filter((tr) => safe(() => tr.system.attack.enabled, false))
      .map((tr) => ({
        id: tr.id,
        name: tr.name,
        img: tr.img,
        target: safe(() => tr.system.attack.target, null),
        damage: safe(() => tr.system.attack.damage.value, null)
      }));

    // Psychic powers
    context.powers = (actor.itemTypes?.power ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      img: p.img,
      rating: p.system.rating,
      discipline: p.system.discipline ? configLabel("disciplines", p.system.discipline) : "",
      difficulty: p.system.difficulty ? configLabel("difficulties", p.system.difficulty) : "",
      range: p.system.range,
      duration: p.system.duration
    }));
    context.hasPowers = context.powers.length > 0;
    context.warpState = system.warp?.state ?? 0;

    // Items that carry their own Test (talents, gear, traits with tests, ...)
    const skipTypes = new Set(["weapon", "power", "specialisation"]);
    context.usable = actor.items
      .filter((i) => !skipTypes.has(i.type) && safe(() => i.system.test?.isValid, false))
      .map((i) => ({ id: i.id, uuid: i.uuid, name: i.name, img: i.img, label: safe(() => i.system.test.label, "") }));

    // Physical inventory (excluding weapons, shown on the combat tab)
    context.gear = actor.items
      .filter((i) => i.type !== "weapon" && safe(() => i.system.isPhysical, false))
      .map((i) => ({
        id: i.id,
        name: i.name,
        img: i.img,
        type: game.i18n.localize(CONFIG.Item.typeLabels?.[i.type] ?? i.type),
        quantity: i.system.quantity ?? 1,
        equipped: safe(() => i.system.isEquipped, false),
        equippable: i.system.equipped !== undefined
      }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

    context.talents = (actor.itemTypes?.talent ?? []).map((i) => ({ id: i.id, name: i.name, img: i.img }));
    const shown = new Set(["weapon", "power", "specialisation", "talent", "trait"]);
    context.otherItems = actor.items
      .filter((i) => !shown.has(i.type) && !safe(() => i.system.isPhysical, false))
      .map((i) => ({ id: i.id, name: i.name, img: i.img, type: game.i18n.localize(CONFIG.Item.typeLabels?.[i.type] ?? i.type) }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

    // Chat feed (only rendered when the tab is visible, to keep phones fast)
    context.chat = this._activeTab === "chat" ? await this._prepareChat() : [];
    return context;
  }

  async _prepareChat() {
    const messages = game.messages.contents.filter((m) => m.visible).slice(-CHAT_LIMIT).reverse();
    const out = [];
    for (const message of messages) {
      try {
        const el = await message.renderHTML();
        out.push(el.outerHTML);
      } catch (err) {
        console.warn(`${MODULE_ID} | Could not render chat message ${message.id}`, err);
      }
    }
    return out;
  }

  /* ---------------- Render ---------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    const filter = html.querySelector("input.imm-skill-filter");
    if (filter) {
      filter.value = this._skillFilter;
      this._applySkillFilter();
      filter.addEventListener("input", (ev) => {
        this._skillFilter = ev.currentTarget.value;
        this._applySkillFilter();
      });
    }

    // Numeric inputs: select contents on focus so a tap-and-type replaces the value
    html.querySelectorAll("input[type=number]").forEach((input) => input.addEventListener("focus", () => input.select()));
  }

  _applySkillFilter() {
    const q = this._skillFilter.trim().toLowerCase();
    this.element.querySelectorAll(".imm-skill").forEach((row) => {
      row.hidden = q && !row.dataset.search.includes(q);
    });
  }

  /** Called by the chat hook. Re-render only if the feed is visible; otherwise bump the badge. */
  notifyChat() {
    if (!this.rendered) return;
    if (this._activeTab === "chat") return this.render();
    this._unread += 1;
    const badge = this.element.querySelector(".imm-tab[data-tab=chat] .imm-badge");
    if (badge) {
      badge.textContent = this._unread > 9 ? "9+" : String(this._unread);
      badge.hidden = false;
    }
  }

  /* ---------------- Actions ---------------- */

  static #onSwitchTab(event, target) {
    const tab = target.dataset.tab;
    if (!tab || tab === this._activeTab) return;
    this._activeTab = tab;
    localStorage.setItem(`${MODULE_ID}.tab`, tab);
    if (tab === "chat") this._unread = 0;
    this.render();
  }

  static #onRollCharacteristic(event, target) {
    return this.actor.setupCharacteristicTest(target.closest("[data-key]").dataset.key);
  }

  static #onRollSkill(event, target) {
    const row = target.closest("[data-key], [data-item-id]");
    const itemId = row.dataset.itemId;
    const key = row.dataset.key;
    return this.actor.setupSkillTest(itemId ? { itemId } : { key });
  }

  static #onRollWeapon(event, target) {
    return this.actor.setupWeaponTest(target.closest("[data-item-id]").dataset.itemId);
  }

  static #onRollPower(event, target) {
    return this.actor.setupPowerTest(target.closest("[data-item-id]").dataset.itemId);
  }

  static #onRollTrait(event, target) {
    return this.actor.setupTraitTest(target.closest("[data-item-id]").dataset.itemId);
  }

  static #onUseItem(event, target) {
    const row = target.closest("[data-item-id]");
    return this.actor.useItem({ id: row.dataset.itemId, uuid: row.dataset.uuid });
  }

  static #onRollDodge() {
    return this.actor.setupSkillTest({ key: "reflexes", name: game.i18n.localize("IMPMAL.Dodge") });
  }

  static #onRollInitiative() {
    return this.actor.rollInitiative({ createCombatants: true });
  }

  static #onRollWarp() {
    return this.actor.setupSkillTest({ key: "psychic" }, { warp: this.actor.system.warp?.state });
  }

  static #onPurge() {
    return this.actor.purge?.();
  }

  static async #onAdjust(event, target) {
    if (!this.isEditable) return;
    const path = target.dataset.path;
    const delta = Number(target.dataset.delta) || 0;
    const current = Number(foundry.utils.getProperty(this.actor, path)) || 0;
    return this.actor.update({ [path]: Math.max(0, current + delta) });
  }

  static async #onAdjustMag(event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (!item) return;
    const delta = Number(target.dataset.delta) || 0;
    const max = item.system.mag?.value ?? 0;
    const next = Math.clamp((item.system.mag?.current ?? 0) + delta, 0, max || Infinity);
    return item.update({ "system.mag.current": next });
  }

  static #onToggleDetails(event, target) {
    target.closest(".imm-card, .imm-row")?.classList.toggle("expanded");
  }

  static async #onOpenMenu() {
    const noCanvas = game.settings.get("core", "noCanvas");
    const buttons = [];
    if (this.id === FULLSCREEN_ID) {
      buttons.push({ action: "switch", label: t("Menu.SwitchCharacter"), icon: "fa-solid fa-users" });
      buttons.push({ action: "desktop", label: t("Menu.DesktopView"), icon: "fa-solid fa-desktop" });
    }
    buttons.push({
      action: "canvas",
      label: noCanvas ? t("Menu.EnableCanvas") : t("Menu.DisableCanvas"),
      icon: "fa-solid fa-map"
    });
    buttons.push({ action: "fullSheet", label: t("Menu.FullSheet"), icon: "fa-solid fa-file-lines" });
    buttons.push({ action: "chargen", label: t("Menu.NewCharacter"), icon: "fa-solid fa-user-plus" });
    buttons.push({ action: "close", label: game.i18n.localize("Close"), icon: "fa-solid fa-xmark", default: true });

    const choice = await foundry.applications.api.DialogV2.wait({
      window: { title: t("Menu.Title") },
      classes: ["imm-menu-dialog"],
      content: `<p>${t("Menu.Hint")}</p>`,
      buttons,
      rejectClose: false
    });

    switch (choice) {
      case "switch":
        return MobileMode.pickActor({ force: true });
      case "desktop":
        return MobileMode.exit();
      case "canvas":
        await game.settings.set("core", "noCanvas", !noCanvas);
        return foundry.utils.debouncedReload?.() ?? window.location.reload();
      case "chargen":
        return startCharGen();
      case "fullSheet": {
        // Open the system's normal sheet for this actor
        const SheetClass = CONFIG.Actor.sheetClasses?.[this.actor.type]?.["impmal.CharacterSheet"]?.cls
          ?? Object.values(CONFIG.Actor.sheetClasses?.[this.actor.type] ?? {}).find((s) => s.default)?.cls;
        if (SheetClass && SheetClass !== ImpMalMobileSheet) return new SheetClass({ document: this.actor }).render(true);
        return this.actor.sheet.render(true);
      }
    }
  }

  static #onAddItem() {
    if (!this.isEditable) return;
    return new ItemPicker(this.actor).render({ force: true });
  }

  static #onOpenItem(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    return item?.sheet.render(true);
  }

  static async #onDeleteItem(event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: t("DeleteItem") },
      content: `<p>${t("DeleteItemConfirm", { name: foundry.utils.escapeHTML(item.name) })}</p>`,
      rejectClose: false
    });
    if (ok) return item.delete();
  }

  static async #onToggleEquip(event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (!item) return;
    // Characters hold weapons in hands (system sheet uses the same call); everything else uses system.equipped
    const hands = this.actor.system.hands;
    if (item.type === "weapon" && hands?.toggle) {
      const hand = this.actor.system.handed === "left" ? "left" : "right";
      return this.actor.update(hands.toggle(hand, item));
    }
    if (item.system.equipped === undefined) return;
    return item.update({ "system.equipped.value": !item.system.equipped.value });
  }

  static async #onAdjustQuantity(event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (!item) return;
    const next = Math.max(0, (item.system.quantity ?? 1) + (Number(target.dataset.delta) || 0));
    return item.update({ "system.quantity": next });
  }

  static #onOpenFullChat() {
    try {
      if (ui.chat?.renderPopout) return ui.chat.renderPopout();
      return ui.chat?.createPopout?.().render(true);
    } catch (err) {
      console.warn(`${MODULE_ID} | Could not pop out chat`, err);
    }
  }
}

/** A touch-first device with a phone-sized (or small tablet) screen. */
function isPhone() {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const small = Math.min(window.screen?.width ?? 9999, window.screen?.height ?? 9999) < 820
    || window.innerWidth < 820;
  return Boolean(coarse && small);
}

/* -------------------------------------------- */
/*  Phone fixes for the normal Foundry UI       */
/*  (apply on phones even outside mobile mode)  */
/* -------------------------------------------- */

const PhoneFixes = {
  /**
   * Foundry v14 raises this from ClientIssues#validateResolution with
   * ui.notifications.error("ERROR.RESOLUTION.Window" | ".Scale" | ".Screen", {permanent: true}).
   * The key is passed unlocalized, so match on it (and on the English text as a fallback).
   */
  isLowRes(message) {
    const text = message instanceof Error ? message.message : String(message ?? "");
    return /^ERROR\.RESOLUTION\./.test(text) || /usable window dimensions/i.test(text);
  },

  /** Drop the low-resolution warning before it is ever shown. */
  patchNotifications() {
    if (this._notifyPatched) return;
    const proto = foundry.applications?.ui?.Notifications?.prototype ?? ui.notifications?.constructor?.prototype;
    if (!proto?.notify) return;
    const original = proto.notify;
    proto.notify = function (message, type, options) {
      if (PhoneFixes.isLowRes(message)) {
        console.info(`${MODULE_ID} | Hid the low-resolution warning on this phone.`);
        return null;
      }
      return original.call(this, message, type, options);
    };
    this._notifyPatched = true;
  },

  /** Remove a warning that was already on screen before the patch ran. */
  removeShownWarnings() {
    const el = ui.notifications?.element ?? document.getElementById("notifications");
    el?.querySelectorAll(".notification").forEach((n) => {
      if (PhoneFixes.isLowRes(n.textContent)) n.remove();
    });
  }
};

/* -------------------------------------------- */
/*  Character creation                          */
/* -------------------------------------------- */

/**
 * The system adds its "Character Creation" button to the Actors sidebar and does not
 * expose the class, so press that button (the sidebar is hidden in mobile mode).
 */
async function startCharGen() {
  const find = () => (ui.actors?.element instanceof HTMLElement ? ui.actors.element : document)
    .querySelector("button.character-creation");
  let button = find();
  if (!button && ui.actors) {
    await ui.actors.render({ force: true });
    button = find();
  }
  if (button) return button.click();
  ui.notifications.warn(t("Notify.NoCharGen"));
}

/* -------------------------------------------- */
/*  Character creation: choose instead of drag   */
/* -------------------------------------------- */

const CHARGEN_STAGES = { OriginStage: "origin", FactionStage: "faction", RoleStage: "role" };

/** All Items of one type the user can see: world Items plus every visible Item compendium. */
async function itemsOfType(type) {
  const out = [];
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || !pack.visible) continue;
    try {
      const index = await pack.getIndex({ fields: ["type", "img"] });
      for (const e of index) if (e.type === type) out.push({ uuid: e.uuid, name: e.name, source: pack.title });
    } catch { /* unreadable pack: skip */ }
  }
  for (const item of game.items) if (item.type === type && item.visible) out.push({ uuid: item.uuid, name: item.name, source: "" });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The system's Origin, Faction and Role steps let you either roll on a table or
 * drag an item in. Dragging doesn't work by touch, and rolling fails when the
 * world has no table set up, so add a "Choose" button that feeds the chosen item
 * to the stage's own drop handler.
 */
Hooks.on("renderChargenStage", (app, html) => {
  const type = CHARGEN_STAGES[app.constructor.name];
  if (!type || typeof app._onDrop !== "function") return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector(".imm-chargen-choose")) return;
  if (app.context?.[type]) return; // already chosen

  const button = document.createElement("button");
  button.type = "button";
  button.className = "imm-chargen-choose";
  button.innerHTML = `<i class="fa-solid fa-list"></i> ${t("Chargen.Choose", { type: game.i18n.localize(CONFIG.Item.typeLabels?.[type] ?? type) })}`;
  button.addEventListener("click", async () => {
    const items = await itemsOfType(type);
    if (!items.length) return ui.notifications.warn(t("Chargen.NoneFound", { type: game.i18n.localize(CONFIG.Item.typeLabels?.[type] ?? type) }));
    const uuid = await foundry.applications.api.DialogV2.wait({
      window: { title: t("Chargen.Choose", { type: game.i18n.localize(CONFIG.Item.typeLabels?.[type] ?? type) }) },
      classes: ["imm-menu-dialog"],
      content: "",
      buttons: items.map((i, n) => ({ action: i.uuid, label: i.source ? `${i.name} (${i.source})` : i.name, default: n === 0 })),
      rejectClose: false
    });
    if (!uuid) return;
    const payload = JSON.stringify({ type: "Item", uuid });
    await app._onDrop({ dataTransfer: { getData: () => payload }, preventDefault() {}, stopPropagation() {} });
  });

  const target = root.querySelector(".stage-details .buttons") ?? root.querySelector(".rolled-item");
  if (target?.classList.contains("buttons")) target.append(button);
  else target?.after(button);
});

/* -------------------------------------------- */
/*  Item picker: add items from compendiums     */
/* -------------------------------------------- */

const { ApplicationV2 } = foundry.applications.api;

class ItemPicker extends ApplicationV2 {
  static ADDABLE = ["weapon", "protection", "equipment", "ammo", "augmetic", "forceField", "modification", "talent", "power", "specialisation", "trait", "boonLiability", "corruption", "critical", "injury", "pack"];

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.query = "";
    this.type = "";
    this.results = [];
    this.index = null;
  }

  static DEFAULT_OPTIONS = {
    id: "imm-item-picker",
    classes: ["impmal-mobile-sheet", "imm-item-picker"],
    window: { title: "IMM.AddItem", resizable: true },
    position: { width: 420, height: 640 }
  };

  /** Build one searchable list from every Item compendium the user can see, plus world Items. */
  async _loadIndex() {
    if (this.index) return this.index;
    const entries = [];
    for (const pack of game.packs) {
      if (pack.documentName !== "Item" || !pack.visible) continue;
      try {
        const index = await pack.getIndex({ fields: ["type", "img"] });
        for (const e of index) {
          entries.push({ uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, type: e.type, img: e.img, source: pack.title });
        }
      } catch (err) {
        console.warn(`${MODULE_ID} | Could not index ${pack.collection}`, err);
      }
    }
    for (const item of game.items) {
      if (item.visible) entries.push({ uuid: item.uuid, name: item.name, type: item.type, img: item.img, source: game.i18n.localize("DOCUMENT.Items") });
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    this.index = entries;
    return entries;
  }

  _typeLabel(type) {
    return game.i18n.localize(CONFIG.Item.typeLabels?.[type] ?? type);
  }

  async _renderHTML() {
    const index = await this._loadIndex();
    const q = this.query.trim().toLowerCase();
    this.results = index
      .filter((e) => (!this.type || e.type === this.type) && (!q || e.name.toLowerCase().includes(q)))
      .slice(0, 60);
    const esc = foundry.utils.escapeHTML;
    const types = [...new Set(index.map((e) => e.type))].filter((ty) => ItemPicker.ADDABLE.includes(ty) || this.type === ty).sort();
    const el = document.createElement("div");
    el.className = "imm-picker";
    el.innerHTML = `
      <div class="imm-picker-controls">
        <input type="search" class="imm-skill-filter" name="query" placeholder="${esc(t("SearchItems"))}" value="${esc(this.query)}">
        <select name="type" class="imm-picker-type">
          <option value="">${esc(t("AllTypes"))}</option>
          ${types.map((ty) => `<option value="${ty}" ${ty === this.type ? "selected" : ""}>${esc(this._typeLabel(ty))}</option>`).join("")}
        </select>
      </div>
      <ul class="imm-list imm-picker-results">
        ${this.results.map((r) => `
          <li><button type="button" class="imm-row" data-uuid="${esc(r.uuid)}">
            <img src="${esc(r.img ?? "icons/svg/item-bag.svg")}" alt="">
            <span class="imm-row-main"><span class="imm-row-name">${esc(r.name)}</span>
            <span class="imm-row-meta">${esc(this._typeLabel(r.type))} · ${esc(r.source)}</span></span>
            <i class="fa-solid fa-plus imm-dice"></i>
          </button></li>`).join("")}
        ${this.results.length ? "" : `<p class="imm-empty">${esc(t(index.length ? "NoResults" : "NoCompendiums"))}</p>`}
      </ul>
      <button type="button" class="imm-btn imm-picker-blank"><i class="fa-solid fa-file-circle-plus"></i> ${esc(t("CreateBlank"))}</button>`;
    return el;
  }

  _replaceHTML(result, content) {
    const hadFocus = content.querySelector("input[name=query]") === document.activeElement;
    content.replaceChildren(result);
    const input = content.querySelector("input[name=query]");
    if (hadFocus) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const html = this.element;
    const input = html.querySelector("input[name=query]");
    input.addEventListener("input", foundry.utils.debounce((ev) => {
      this.query = ev.target.value;
      this.render();
    }, 250));
    html.querySelector("select[name=type]").addEventListener("change", (ev) => {
      this.type = ev.target.value;
      this.render();
    });
    html.querySelectorAll("button[data-uuid]").forEach((b) => b.addEventListener("click", () => this._add(b.dataset.uuid, b)));
    html.querySelector(".imm-picker-blank").addEventListener("click", () => this._createBlank());
  }

  async _add(uuid, button) {
    const doc = await fromUuid(uuid);
    if (!doc) return;
    button.disabled = true;
    await this.actor.createEmbeddedDocuments("Item", [doc.toObject()]);
    ui.notifications.info(t("Notify.Added", { name: doc.name, actor: this.actor.name }));
    button.disabled = false;
  }

  async _createBlank() {
    const types = ItemPicker.ADDABLE.filter((ty) => CONFIG.Item.dataModels?.[ty] || game.documentTypes?.Item?.includes(ty));
    const item = await Item.implementation.createDialog({}, { parent: this.actor }, { types });
    if (item) {
      this.close();
      item.sheet?.render(true);
    }
  }
}

/* -------------------------------------------- */
/*  Mobile mode                                 */
/* -------------------------------------------- */

class MobileMode {
  static active = false;
  static sheet = null;

  static shouldActivate() {
    const mode = game.settings.get(MODULE_ID, "mode");
    if (mode === "always") return true;
    if (mode === "never") return false;
    return isPhone();
  }

  static enter() {
    this.active = true;
    document.body.classList.add("impmal-mobile-active");

    // Keep notifications visible: they normally live inside #interface, which mobile mode hides.
    const notes = ui.notifications?.element;
    if (notes && notes.parentElement !== document.body) document.body.append(notes);

    // A viewport meta tag that lets the phone render at device width
    let meta = document.querySelector("meta[name=viewport]");
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "viewport";
      document.head.append(meta);
    }
    meta.content = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";

    return this.pickActor();
  }

  static async exit() {
    this.active = false;
    document.body.classList.remove("impmal-mobile-active");
    await this.sheet?.close();
    this.sheet = null;
    ui.notifications.info(t("Notify.DesktopView"));
  }

  static ownedActors() {
    return game.actors.filter((a) => a.isOwner && ["character", "npc"].includes(a.type))
      .sort((a, b) => (a.type === "character" ? -1 : 1) - (b.type === "character" ? -1 : 1) || a.name.localeCompare(b.name));
  }

  static async pickActor({ force = false } = {}) {
    let actor = force ? null : (game.user.character ?? null);
    const lastId = localStorage.getItem(`${MODULE_ID}.actor`);
    if (!actor && !force && lastId) actor = game.actors.get(lastId)?.isOwner ? game.actors.get(lastId) : null;

    if (!actor) {
      const owned = this.ownedActors();
      if (owned.length === 1 && !force) actor = owned[0];
      else if (owned.length === 0) {
        const create = await foundry.applications.api.DialogV2.confirm({
          window: { title: t("PickActor") },
          classes: ["imm-menu-dialog"],
          content: `<p>${t("Notify.NoActor")}</p>`,
          yes: { label: t("Menu.NewCharacter"), icon: "fa-solid fa-user-plus" },
          no: { label: game.i18n.localize("Cancel") },
          rejectClose: false
        });
        if (create) startCharGen();
        return null;
      } else {
        const id = await foundry.applications.api.DialogV2.wait({
          window: { title: t("PickActor") },
          classes: ["imm-menu-dialog"],
          content: `<p>${t("PickActorHint")}</p>`,
          buttons: owned.map((a, i) => ({ action: a.id, label: a.name, icon: "fa-solid fa-user", default: i === 0 })),
          rejectClose: false
        });
        actor = id ? game.actors.get(id) : null;
      }
    }
    if (!actor) return null;
    return this.open(actor);
  }

  static async open(actor) {
    localStorage.setItem(`${MODULE_ID}.actor`, actor.id);
    if (this.sheet) await this.sheet.close({ animate: false });
    this.sheet = new ImpMalMobileSheet({
      document: actor,
      id: FULLSCREEN_ID,
      classes: ["imm-fullscreen"],
      window: { frame: false, positioned: false }
    });
    await this.sheet.render({ force: true });
    return this.sheet;
  }
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

Hooks.once("init", () => {
  // Hide Foundry's "window too small" error on phones (it can't be fixed by the player)
  if (isPhone()) {
    PhoneFixes.patchNotifications();
    // Lets the CSS keep the sidebar tab buttons fully visible (see styles/mobile.css)
    document.body.classList.add("imm-phone");
  }

  game.settings.register(MODULE_ID, "mode", {
    name: "IMM.Settings.Mode.Name",
    hint: "IMM.Settings.Mode.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      auto: "IMM.Settings.Mode.Auto",
      always: "IMM.Settings.Mode.Always",
      never: "IMM.Settings.Mode.Never"
    },
    default: "auto",
    requiresReload: true
  });

  game.settings.register(MODULE_ID, "gmAuto", {
    name: "IMM.Settings.GMAuto.Name",
    hint: "IMM.Settings.GMAuto.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, MODULE_ID, ImpMalMobileSheet, {
    types: ["character", "npc"],
    makeDefault: false,
    label: "IMM.SheetLabel"
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== "impmal") {
    console.warn(`${MODULE_ID} | This module only works with the Imperium Maledictum system.`);
    return;
  }

  game.modules.get(MODULE_ID).api = {
    open: (actor) => MobileMode.open(actor ?? game.user.character),
    enter: () => MobileMode.enter(),
    exit: () => MobileMode.exit(),
    SheetClass: ImpMalMobileSheet
  };

  if (isPhone()) {
    document.body.classList.add("imm-phone");
    PhoneFixes.patchNotifications();
    PhoneFixes.removeShownWarnings();
    Hooks.once("canvasReady", () => PhoneFixes.removeShownWarnings());
  }

  const isGM = game.user.isGM;
  const forced = game.settings.get(MODULE_ID, "mode") === "always";
  if (MobileMode.shouldActivate() && (!isGM || forced || game.settings.get(MODULE_ID, "gmAuto"))) {
    MobileMode.enter();
  }
});

Hooks.on("createChatMessage", () => {
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof ImpMalMobileSheet) app.notifyChat();
  }
});

Hooks.on("updateChatMessage", () => {
  // Test results get updated in place (e.g. opposed results, damage applied): refresh visible feeds
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof ImpMalMobileSheet && app._activeTab === "chat" && app.rendered) app.render();
  }
});

Hooks.on("deleteChatMessage", () => {
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof ImpMalMobileSheet && app._activeTab === "chat" && app.rendered) app.render();
  }
});

// A character made with the system's character creator: open it if mobile mode has nothing open yet
Hooks.on("createActor", (actor) => {
  if (!MobileMode.active || game.user.isGM || actor.type !== "character") return;
  if (MobileMode.sheet?.rendered) return;
  // Ownership may arrive a moment after creation when a GM created it on the player's behalf
  setTimeout(() => { if (actor.isOwner && !MobileMode.sheet?.rendered) MobileMode.open(actor); }, 500);
});
