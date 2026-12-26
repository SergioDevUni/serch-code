import { useGT } from "gt-react";
import { APP_BASE_NAME } from "../../branding";
import { SettingsRow } from "./settingsLayout";

export function SerchAboutRow() {
  const gt = useGT();
  return <SettingsRow title={APP_BASE_NAME} description={gt`Unofficial fork of T3 Code`} />;
}
