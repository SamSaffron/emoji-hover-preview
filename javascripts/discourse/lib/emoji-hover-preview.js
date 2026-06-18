const EMOJI_SELECTOR = "img.emoji";
const DEFAULT_SHOW_DELAY = 120;
const DEFAULT_HIDE_DELAY = 80;
const VIEWPORT_PADDING = 12;
const TARGET_GAP = 10;

export const DESCRIPTION_OVERRIDE_KEYS = {
  "+1": "thumbs_up",
  "-1": "thumbs_down",
  100: "hundred_points",
  1234: "input_numbers",
  "8ball": "pool_8_ball",
};

export const SKIN_TONE_KEYS = {
  t1: "light",
  t2: "light",
  t3: "medium_light",
  t4: "medium",
  t5: "medium_dark",
  t6: "dark",
};

let tooltipId = 0;

export function normalizeEmojiCode(value) {
  if (!value) {
    return null;
  }

  const rawValue = String(value).trim();
  if (!rawValue) {
    return null;
  }

  if (/^https?:\/\//.test(rawValue) || rawValue.includes("/")) {
    return null;
  }

  const parts = rawValue.split(":").filter(Boolean);
  const base = parts[0] || rawValue.replace(/^:+|:+$/g, "");
  const tone = parts.find((part) => /^t[1-6]$/.test(part));

  if (!base) {
    return null;
  }

  return tone ? `${base}:${tone}` : base;
}

export function emojiCodeFromUrl(url) {
  if (!url) {
    return null;
  }

  let path;
  try {
    path = new URL(url, window.location.origin).pathname;
  } catch {
    return null;
  }

  const segments = path.split("/").filter(Boolean).map(decodeURIComponent);
  const filename = segments.at(-1);
  if (!filename) {
    return null;
  }

  const basename = filename.replace(/\.[^.]+$/, "");
  if (/^[2-6]$/.test(basename) && segments.length > 1) {
    return `${segments.at(-2)}:t${basename}`;
  }

  return basename || null;
}

export function humanizeEmojiCode(
  code,
  fallbackDescription = "",
  options = {}
) {
  const normalizedCode = normalizeEmojiCode(code);
  if (!normalizedCode) {
    return fallbackDescription;
  }

  const descriptionOverrides = options.descriptionOverrides || new Map();
  if (descriptionOverrides.has(normalizedCode)) {
    return descriptionOverrides.get(normalizedCode);
  }

  const [baseCode, toneCode] = normalizedCode.split(":");
  const label = baseCode
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[\W_]+/g, " ")
    .trim()
    .toLowerCase();

  if (!label) {
    return fallbackDescription;
  }

  const description = label.charAt(0).toUpperCase() + label.slice(1);
  const skinTone = options.skinToneDescriptions?.[toneCode];

  return skinTone ? `${description}, ${skinTone}` : description;
}

export function emojiDescriptionFromElement(
  element,
  fallbackDescription,
  options = {}
) {
  const label = [
    options.title,
    element.getAttribute("title"),
    element.getAttribute("alt"),
    element.dataset?.emoji,
    element.getAttribute("aria-label"),
  ]
    .map((value) => normalizeEmojiCode(value))
    .find(Boolean);

  return humanizeEmojiCode(
    label || emojiCodeFromUrl(element.currentSrc || element.src),
    fallbackDescription,
    options
  );
}

export class EmojiHoverPreview {
  constructor(options = {}) {
    this.root = options.root || document;
    this.tooltipParent = options.tooltipParent || document.body;
    this.fallbackDescription = options.fallbackDescription || "";
    this.descriptionOverrides = options.descriptionOverrides || new Map();
    this.skinToneDescriptions = options.skinToneDescriptions || {};
    this.showDelay = options.showDelay ?? DEFAULT_SHOW_DELAY;
    this.hideDelay = options.hideDelay ?? DEFAULT_HIDE_DELAY;
    this.activeEmoji = null;
    this.pendingEmoji = null;
    this.previousDescribedBy = null;
    this.suppressedTitles = new Map();

    this.onPointerOver = this.onPointerOver.bind(this);
    this.onPointerOut = this.onPointerOut.bind(this);
    this.onFocusIn = this.onFocusIn.bind(this);
    this.onFocusOut = this.onFocusOut.bind(this);
    this.onViewportChange = this.onViewportChange.bind(this);
  }

  install() {
    this.root.addEventListener("pointerover", this.onPointerOver);
    this.root.addEventListener("pointerout", this.onPointerOut);
    this.root.addEventListener("focusin", this.onFocusIn);
    this.root.addEventListener("focusout", this.onFocusOut);
    window.addEventListener("resize", this.onViewportChange);
    window.addEventListener("scroll", this.onViewportChange, true);
  }

  destroy() {
    this.root.removeEventListener("pointerover", this.onPointerOver);
    this.root.removeEventListener("pointerout", this.onPointerOut);
    this.root.removeEventListener("focusin", this.onFocusIn);
    this.root.removeEventListener("focusout", this.onFocusOut);
    window.removeEventListener("resize", this.onViewportChange);
    window.removeEventListener("scroll", this.onViewportChange, true);

    this.clearTimers();
    this.restoreDescribedBy();
    this.restoreSuppressedTitles();
    this.tooltip?.remove();
    this.tooltip = null;
    this.activeEmoji = null;
    this.pendingEmoji = null;
  }

  onPointerOver(event) {
    if (event.pointerType === "touch") {
      return;
    }

    const emoji = this.emojiFromEvent(event);
    if (emoji) {
      this.scheduleShow(emoji);
    }
  }

  onPointerOut(event) {
    if (
      event.target !== this.activeEmoji &&
      event.target !== this.pendingEmoji
    ) {
      return;
    }

    if (
      event.relatedTarget instanceof Node &&
      event.target instanceof Element &&
      event.target.contains(event.relatedTarget)
    ) {
      return;
    }

    if (event.target === this.pendingEmoji && !this.activeEmoji) {
      this.clearTimers();
      this.restoreTitle(this.pendingEmoji);
      this.pendingEmoji = null;
      return;
    }

    this.scheduleHide();
  }

  onFocusIn(event) {
    const emoji = this.emojiFromEvent(event);
    if (emoji) {
      this.scheduleShow(emoji, { immediate: true });
    }
  }

  onFocusOut(event) {
    if (event.target === this.activeEmoji) {
      this.scheduleHide({ immediate: true });
    }
  }

  onViewportChange() {
    if (this.activeEmoji && this.tooltip?.classList.contains("is-visible")) {
      this.positionTooltip(this.activeEmoji);
    }
  }

  emojiFromEvent(event) {
    if (!(event.target instanceof Element)) {
      return null;
    }

    const emoji = event.target.closest(EMOJI_SELECTOR);
    if (!emoji || this.tooltip?.contains(emoji)) {
      return null;
    }

    return emoji;
  }

  scheduleShow(emoji, options = {}) {
    if (
      this.pendingEmoji &&
      this.pendingEmoji !== emoji &&
      this.pendingEmoji !== this.activeEmoji
    ) {
      this.restoreTitle(this.pendingEmoji);
    }

    this.clearTimers();
    this.suppressTitle(emoji);
    this.pendingEmoji = emoji;

    const delay =
      options.immediate || this.tooltip?.classList.contains("is-visible")
        ? 0
        : this.showDelay;

    if (delay === 0) {
      this.show(emoji);
    } else {
      this.showTimer = window.setTimeout(() => this.show(emoji), delay);
    }
  }

  scheduleHide(options = {}) {
    window.clearTimeout(this.showTimer);
    window.clearTimeout(this.hideTimer);

    if (this.pendingEmoji && this.pendingEmoji !== this.activeEmoji) {
      this.restoreTitle(this.pendingEmoji);
    }
    this.pendingEmoji = null;

    const delay = options.immediate ? 0 : this.hideDelay;
    if (delay === 0) {
      this.hide();
    } else {
      this.hideTimer = window.setTimeout(() => this.hide(), delay);
    }
  }

  show(emoji) {
    if (this.activeEmoji) {
      this.restoreDescribedBy();
      this.restoreTitle(this.activeEmoji);
    }

    this.pendingEmoji = null;
    this.activeEmoji = emoji;
    this.ensureTooltip();
    this.updateTooltipContent(emoji);
    this.positionTooltip(emoji);
    this.describeActiveEmoji();

    this.tooltip.setAttribute("aria-hidden", "false");
    this.tooltip.classList.add("is-visible");
  }

  hide() {
    this.tooltip?.classList.remove("is-visible");
    this.tooltip?.setAttribute("aria-hidden", "true");
    this.restoreDescribedBy();
    this.restoreTitle(this.activeEmoji);
    this.activeEmoji = null;
  }

  ensureTooltip() {
    if (this.tooltip) {
      return;
    }

    tooltipId += 1;
    this.tooltip = document.createElement("div");
    this.tooltip.className = "emoji-hover-preview";
    this.tooltip.id = `emoji-hover-preview-${tooltipId}`;
    this.tooltip.role = "tooltip";
    this.tooltip.setAttribute("aria-hidden", "true");

    this.image = document.createElement("img");
    this.image.className = "emoji-hover-preview__image";
    this.image.alt = "";
    this.image.setAttribute("aria-hidden", "true");

    this.description = document.createElement("span");
    this.description.className = "emoji-hover-preview__description";

    this.tooltip.append(this.image, this.description);
    this.tooltipParent.append(this.tooltip);
  }

  updateTooltipContent(emoji) {
    this.image.src = emoji.currentSrc || emoji.src;
    this.description.textContent = emojiDescriptionFromElement(
      emoji,
      this.fallbackDescription,
      {
        title: this.suppressedTitles.get(emoji),
        descriptionOverrides: this.descriptionOverrides,
        skinToneDescriptions: this.skinToneDescriptions,
      }
    );
  }

  positionTooltip(emoji) {
    const targetRect = emoji.getBoundingClientRect();
    const tooltipRect = this.tooltip.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let top = targetRect.top - tooltipRect.height - TARGET_GAP;
    if (top < VIEWPORT_PADDING) {
      top = targetRect.bottom + TARGET_GAP;
    }

    const maxTop = Math.max(
      VIEWPORT_PADDING,
      viewportHeight - tooltipRect.height - VIEWPORT_PADDING
    );
    top = Math.min(Math.max(top, VIEWPORT_PADDING), maxTop);

    const maxLeft = Math.max(
      VIEWPORT_PADDING,
      viewportWidth - tooltipRect.width - VIEWPORT_PADDING
    );
    const left = Math.min(
      Math.max(
        targetRect.left + targetRect.width / 2 - tooltipRect.width / 2,
        VIEWPORT_PADDING
      ),
      maxLeft
    );

    const direction = getComputedStyle(document.documentElement).direction;
    const inlineStart =
      direction === "rtl" ? viewportWidth - left - tooltipRect.width : left;

    this.tooltip.style.setProperty(
      "--emoji-hover-preview-x",
      `${inlineStart}px`
    );
    this.tooltip.style.setProperty("--emoji-hover-preview-y", `${top}px`);
  }

  describeActiveEmoji() {
    if (!this.activeEmoji) {
      return;
    }

    this.previousDescribedBy =
      this.activeEmoji.getAttribute("aria-describedby");

    const describedBy = [this.previousDescribedBy, this.tooltip.id]
      .filter(Boolean)
      .join(" ");
    this.activeEmoji.setAttribute("aria-describedby", describedBy);
  }

  restoreDescribedBy() {
    if (!this.activeEmoji) {
      return;
    }

    if (this.previousDescribedBy) {
      this.activeEmoji.setAttribute(
        "aria-describedby",
        this.previousDescribedBy
      );
    } else {
      this.activeEmoji.removeAttribute("aria-describedby");
    }

    this.previousDescribedBy = null;
  }

  suppressTitle(emoji) {
    if (!emoji?.hasAttribute("title") || this.suppressedTitles.has(emoji)) {
      return;
    }

    this.suppressedTitles.set(emoji, emoji.getAttribute("title"));
    emoji.removeAttribute("title");
  }

  restoreTitle(emoji) {
    if (!emoji || !this.suppressedTitles.has(emoji)) {
      return;
    }

    emoji.setAttribute("title", this.suppressedTitles.get(emoji));
    this.suppressedTitles.delete(emoji);
  }

  restoreSuppressedTitles() {
    for (const [emoji, title] of this.suppressedTitles) {
      emoji.setAttribute("title", title);
    }

    this.suppressedTitles.clear();
  }

  clearTimers() {
    window.clearTimeout(this.showTimer);
    window.clearTimeout(this.hideTimer);
  }
}

export function installEmojiHoverPreview(options = {}) {
  const preview = new EmojiHoverPreview(options);
  preview.install();
  return preview;
}
