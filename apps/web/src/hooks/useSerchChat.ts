import * as Schema from "effect/Schema";
import { readLocalStorageValue, useLocalStorage } from "./useLocalStorage";

const preference = ["serch-code:chat-and-sidebar", true, Schema.Boolean] as const;

export function serchChatEnabled() {
  return readLocalStorageValue(...preference);
}

export function useSerchChat() {
  return useLocalStorage(...preference);
}
