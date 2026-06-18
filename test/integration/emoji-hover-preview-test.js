import { module, test } from "qunit";
import {
  emojiCodeFromUrl,
  emojiDescriptionFromElement,
  humanizeEmojiCode,
  installEmojiHoverPreview,
  normalizeEmojiCode,
} from "../../discourse/lib/emoji-hover-preview";

const DESCRIPTION_OVERRIDES = new Map([
  ["+1", "Thumbs up"],
  ["-1", "Thumbs down"],
  ["100", "Hundred points"],
  ["1234", "Input numbers"],
  ["8ball", "Pool 8 ball"],
]);

const SKIN_TONE_DESCRIPTIONS = {
  t1: "light skin tone",
  t2: "light skin tone",
  t3: "medium-light skin tone",
  t4: "medium skin tone",
  t5: "medium-dark skin tone",
  t6: "dark skin tone",
};

const DESCRIPTION_OPTIONS = {
  descriptionOverrides: DESCRIPTION_OVERRIDES,
  skinToneDescriptions: SKIN_TONE_DESCRIPTIONS,
};

function createPointerEvent(name, options = {}) {
  if (typeof PointerEvent === "function") {
    return new PointerEvent(name, {
      bubbles: true,
      pointerType: options.pointerType || "mouse",
      relatedTarget: options.relatedTarget || null,
    });
  }

  const event = new Event(name, { bubbles: true });
  Object.defineProperty(event, "pointerType", {
    value: options.pointerType || "mouse",
  });
  Object.defineProperty(event, "relatedTarget", {
    value: options.relatedTarget || null,
  });

  return event;
}

function stubRect(element, rect) {
  element.getBoundingClientRect = () => ({
    width: rect.width,
    height: rect.height,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    left: rect.left,
  });
}

module("Emoji Hover Preview | emoji-hover-preview", function (hooks) {
  hooks.beforeEach(function () {
    this.container = document.createElement("div");
    document.body.append(this.container);
  });

  hooks.afterEach(function () {
    this.preview?.destroy();
    this.container.remove();
  });

  test("normalizes emoji labels", function (assert) {
    assert.strictEqual(
      normalizeEmojiCode(":blonde_woman:t5:"),
      "blonde_woman:t5",
      "skin tone shortcodes are normalized"
    );
    assert.strictEqual(
      normalizeEmojiCode("+1"),
      "+1",
      "symbol shortcodes are preserved"
    );
  });

  test("derives emoji codes from image URLs", function (assert) {
    assert.strictEqual(
      emojiCodeFromUrl("/images/emoji/twitter/man_biking.png?v=12"),
      "man_biking",
      "standard emoji URLs use the filename"
    );
    assert.strictEqual(
      emojiCodeFromUrl("/images/emoji/twitter/blonde_woman/6.png?v=12"),
      "blonde_woman:t6",
      "skin tone emoji URLs use the parent directory and tone filename"
    );
  });

  test("humanizes emoji codes", function (assert) {
    assert.strictEqual(
      humanizeEmojiCode("grinning_face", "Emoji", DESCRIPTION_OPTIONS),
      "Grinning face",
      "underscored names become readable descriptions"
    );
    assert.strictEqual(
      humanizeEmojiCode(":blonde_woman:t5:", "Emoji", DESCRIPTION_OPTIONS),
      "Blonde woman, medium-dark skin tone",
      "skin tone suffixes are described"
    );
    assert.strictEqual(
      humanizeEmojiCode("+1", "Emoji", DESCRIPTION_OPTIONS),
      "Thumbs up",
      "common symbolic names have readable overrides"
    );
  });

  test("uses element attributes for descriptions", function (assert) {
    const emoji = document.createElement("img");
    emoji.className = "emoji";
    emoji.title = ":woman_health_worker:t6:";

    assert.strictEqual(
      emojiDescriptionFromElement(emoji, "Emoji", DESCRIPTION_OPTIONS),
      "Woman health worker, dark skin tone",
      "title attributes are preferred when present"
    );
  });

  test("shows and hides the hover preview", function (assert) {
    const emoji = document.createElement("img");
    emoji.className = "emoji";
    emoji.src = "/images/emoji/twitter/grinning_face.png?v=12";
    emoji.title = ":grinning_face:";
    this.container.append(emoji);

    stubRect(emoji, { top: 100, left: 100, width: 20, height: 20 });

    this.preview = installEmojiHoverPreview({
      root: this.container,
      tooltipParent: this.container,
      fallbackDescription: "Emoji",
      descriptionOverrides: DESCRIPTION_OVERRIDES,
      skinToneDescriptions: SKIN_TONE_DESCRIPTIONS,
      showDelay: 0,
      hideDelay: 0,
      animate: false,
    });

    emoji.dispatchEvent(createPointerEvent("pointerover"));

    assert
      .dom(".emoji-hover-preview", this.container)
      .hasClass("is-visible", "the tooltip is shown");
    assert
      .dom(".emoji-hover-preview__description", this.container)
      .hasText("Grinning face", "the readable description is shown");
    assert
      .dom(".emoji-hover-preview__image", this.container)
      .hasAttribute(
        "src",
        /grinning_face/,
        "the large preview uses the emoji image"
      );
    assert
      .dom(emoji)
      .doesNotHaveAttribute(
        "title",
        "the native browser tooltip is suppressed while the preview is visible"
      );
    assert
      .dom(emoji)
      .hasAttribute(
        "aria-describedby",
        /^emoji-hover-preview-/,
        "the emoji references the tooltip while it is visible"
      );

    emoji.dispatchEvent(createPointerEvent("pointerout"));

    assert.false(
      this.container
        .querySelector(".emoji-hover-preview")
        .classList.contains("is-visible"),
      "the tooltip is hidden"
    );
    assert
      .dom(emoji)
      .doesNotHaveAttribute(
        "aria-describedby",
        "aria-describedby is restored when hidden"
      );
    assert
      .dom(emoji)
      .hasAttribute(
        "title",
        ":grinning_face:",
        "the native title is restored when hidden"
      );
  });

  test("cancels delayed previews when hover ends quickly", function (assert) {
    const done = assert.async();
    const emoji = document.createElement("img");
    emoji.className = "emoji";
    emoji.src = "/images/emoji/twitter/grinning_face.png?v=12";
    emoji.title = ":grinning_face:";
    this.container.append(emoji);

    this.preview = installEmojiHoverPreview({
      root: this.container,
      tooltipParent: this.container,
      fallbackDescription: "Emoji",
      showDelay: 10,
      hideDelay: 0,
      animate: false,
    });

    emoji.dispatchEvent(createPointerEvent("pointerover"));
    assert
      .dom(emoji)
      .doesNotHaveAttribute(
        "title",
        "the native browser tooltip is suppressed during the show delay"
      );

    emoji.dispatchEvent(createPointerEvent("pointerout"));

    window.setTimeout(() => {
      assert
        .dom(".emoji-hover-preview", this.container)
        .doesNotExist("the tooltip never appears after the emoji is left");
      assert
        .dom(emoji)
        .hasAttribute(
          "title",
          ":grinning_face:",
          "the native title is restored when the delayed preview is canceled"
        );
      done();
    }, 20);
  });

  test("does not show on touch hover events", function (assert) {
    const emoji = document.createElement("img");
    emoji.className = "emoji";
    emoji.src = "/images/emoji/twitter/grinning_face.png?v=12";
    this.container.append(emoji);

    this.preview = installEmojiHoverPreview({
      root: this.container,
      tooltipParent: this.container,
      fallbackDescription: "Emoji",
      showDelay: 0,
      hideDelay: 0,
      animate: false,
    });

    emoji.dispatchEvent(
      createPointerEvent("pointerover", { pointerType: "touch" })
    );

    assert
      .dom(".emoji-hover-preview", this.container)
      .doesNotExist("touch pointer events do not create a hover tooltip");
  });
});
