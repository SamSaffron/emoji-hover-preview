import { themePrefix } from "virtual:theme";
import { apiInitializer } from "discourse/lib/api";
import { i18n } from "discourse-i18n";
import {
  DESCRIPTION_OVERRIDE_KEYS,
  installEmojiHoverPreview,
  SKIN_TONE_KEYS,
} from "../lib/emoji-hover-preview";

let preview;

function translatedMap(keys, prefix) {
  return new Map(
    Object.entries(keys).map(([key, translationKey]) => [
      key,
      i18n(themePrefix(`${prefix}.${translationKey}`)),
    ])
  );
}

function translatedObject(keys, prefix) {
  return Object.fromEntries(
    Object.entries(keys).map(([key, translationKey]) => [
      key,
      i18n(themePrefix(`${prefix}.${translationKey}`)),
    ])
  );
}

export default apiInitializer(() => {
  preview?.destroy();
  preview = installEmojiHoverPreview({
    fallbackDescription: i18n(themePrefix("fallback_description")),
    descriptionOverrides: translatedMap(
      DESCRIPTION_OVERRIDE_KEYS,
      "description_overrides"
    ),
    skinToneDescriptions: translatedObject(SKIN_TONE_KEYS, "skin_tones"),
  });
});
