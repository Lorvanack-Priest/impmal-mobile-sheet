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
      openFullChat: ImpMalMobileSheet.#onOpenFullChat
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
        equipped: safe(() => i.system.isEquipped, false)
      }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

    context.talents = (actor.itemTypes?.talent ?? []).map((i) => ({ id: i.id, name: i.name, img: i.img }));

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
      case "fullSheet": {
        // Open the system's normal sheet for this actor
        const SheetClass = CONFIG.Actor.sheetClasses?.[this.actor.type]?.["impmal.CharacterSheet"]?.cls
          ?? Object.values(CONFIG.Actor.sheetClasses?.[this.actor.type] ?? {}).find((s) => s.default)?.cls;
        if (SheetClass && SheetClass !== ImpMalMobileSheet) return new SheetClass({ document: this.actor }).render(true);
        return this.actor.sheet.render(true);
      }
    }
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
  /** Matches Foundry's "requires a usable window dimensions of 1024px by 768px" error. */
  lowResPattern: /usable window dimensions|1024\s*px\s*by\s*7\d\dpx/i,

  isLowRes(message) {
    const text = message instanceof Error ? message.message : String(message ?? "");
    if (this.lowResPattern.test(text)) return true;
    // Non-English clients: compare against Foundry's own (localized) string, if the key resolves
    for (const key of ["ERROR.LowResolution", "ERROR.LowResolutionScale"]) {
      if (text === key) return true;
      const localized = game.i18n?.has?.(key) ? game.i18n.localize(key) : null;
      const head = localized?.split("{")[0]?.trim();
      if (head && head.length > 20 && text.startsWith(head)) return true;
    }
    return false;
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
  },

  /**
   * Foundry collapses the right-hand sidebar when you tap the button of the tab
   * that is already open. On a phone that hides the panel by accident, so a tap on
   * a tab button never collapses it. The dedicated collapse arrow still works.
   */
  patchSidebar() {
    const sidebar = ui.sidebar;
    if (!sidebar || sidebar._immPatched) return;
    const root = sidebar.element instanceof HTMLElement ? sidebar.element : sidebar.element?.[0];
    if (!root) return;

    let tabTap = false;
    root.addEventListener("pointerdown", (ev) => {
      const button = ev.target.closest("button, a, [data-tab], [data-action]");
      const isCollapseControl = button?.matches?.(
        "[data-action=toggleState], [data-action=collapse], [data-action=toggleCollapse], .collapse, [data-tooltip*=ollapse], [aria-label*=ollapse]"
      );
      tabTap = Boolean(button && !isCollapseControl && (button.dataset.tab || button.dataset.action === "tab"));
    }, true);
    root.addEventListener("click", () => setTimeout(() => (tabTap = false), 0));

    const blocked = () => tabTap;
    const wrap = (name, isCollapsing) => {
      const original = sidebar[name];
      if (typeof original !== "function") return;
      sidebar[name] = function (...args) {
        if (blocked() && isCollapsing.call(this, ...args)) {
          tabTap = false;
          return this.expanded ?? true;
        }
        return original.apply(this, args);
      };
    };
    // v13/v14 ApplicationV2 sidebar
    wrap("toggleExpanded", function (expanded) { return (expanded ?? !this.expanded) === false; });
    wrap("collapse", () => true);
    // Older API name, harmless if absent
    wrap("toggleCollapsed", function (collapsed) { return collapsed ?? !this._collapsed; });

    sidebar._immPatched = true;
  }
};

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
        ui.notifications.warn(t("Notify.NoActor"));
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
  if (isPhone()) PhoneFixes.patchNotifications();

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
    PhoneFixes.patchNotifications();
    PhoneFixes.removeShownWarnings();
    PhoneFixes.patchSidebar();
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
