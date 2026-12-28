import { msg } from "gt-i18n";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useSerchLabels } from "../../i18n/serch.ts";
import { PresentedGroup } from "../../navigation/createSheetStackNavigator.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

import { useMessages } from "../../i18n/messages.ts";
import { t3Platform } from "../../platform/native.ts";
import { hideVoicePill, showVoicePill } from "../../ui/uikit.ts";
import { formatVoiceElapsed, resolveVoiceComposerPresentation } from "./voiceInputPresentation.ts";
import { useGlobalVoiceInput } from "./voiceSession.ts";

/**
 * Mirrors apps/mobile's GlobalVoiceInputControl: renders a floating edge-docked dictation pill
 * above all tabs, pushed screens, and sheets whenever dictation is active or errored away from
 * the composer that started it. Does zero native work while idle or while that composer is focused.
 */
export function GlobalVoiceInputControl() {
  const voice = useGlobalVoiceInput();
  const m = useMessages();
  const shownRef = useRef(false);
  const presentation = resolveVoiceComposerPresentation(voice.state, m);
  const visible =
    presentation.statusLabel !== null &&
    !(voice.ownerKey !== null && voice.focusedOwners.has(voice.ownerKey));

  const phase = voice.state.phase;
  const openSettings = phase === "error" && voice.state.errorAction === "settings";
  const label = voice.label ?? m(msg({ context: "noun, the draft being dictated into" })`Draft`);
  const statusLabel =
    voice.rawAudio && phase === "transcribing"
      ? m(msg("Saving…"))
      : (presentation.statusLabel ?? "");
  const elapsedText = formatVoiceElapsed(voice.elapsedSeconds);
  const retryable =
    phase === "error" && voice.state.errorCode !== "no-speech" && (openSettings || voice.canRetry);

  // The hook returns a new object on every level update; the session behind it never changes.
  const { session, ownerKey } = voice;
  const theme = useTheme();
  const labels = useSerchLabels();
  const prompt = useSyncExternalStore(
    session.discard.subscribe,
    session.discard.read,
    session.discard.read,
  );

  useEffect(() => {
    if (!visible) {
      if (shownRef.current) {
        shownRef.current = false;
        hideVoicePill();
      }
      return;
    }
    shownRef.current = true;
    showVoicePill({
      phase,
      label,
      statusLabel,
      elapsedText,
      retryable,
      onCancel: () => {
        if (ownerKey) session.requestDiscard(ownerKey);
      },
      onStop: () => session.stop(),
      onRetry: () => {
        if (openSettings) {
          session.cancel();
          t3Platform().openAppSettings();
          return;
        }
        void session.retry();
      },
    });
  }, [visible, phase, label, statusLabel, elapsedText, retryable, openSettings, session, ownerKey]);

  useEffect(
    () => () => {
      if (shownRef.current) {
        shownRef.current = false;
        hideVoicePill();
      }
    },
    [],
  );
  if (!prompt) return null;
  return (
    <PresentedGroup
      presentation="formSheet"
      detents={[0.4]}
      onDismiss={() => prompt.respond(false)}
    >
      <View
        layout={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
        }}
        style={{ background: theme.screen }}
      >
        <Text fontWeight="semibold" fontSize={18} color={theme.foreground}>
          {labels.discardTitle.replace("{seconds}", String(prompt.elapsedSeconds))}
        </Text>
        <Text fontSize={14} color={theme.secondary}>
          {labels.recordingContinues}
        </Text>
        <Pressable
          layout={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => prompt.respond(false)}
        >
          <Text fontSize={16} fontWeight="semibold" color={theme.primary}>
            {labels.keep}
          </Text>
        </Pressable>
        <Pressable
          layout={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => prompt.respond(true)}
        >
          <Text fontSize={16} color={theme.danger}>
            {labels.discard}
          </Text>
        </Pressable>
      </View>
    </PresentedGroup>
  );
}
